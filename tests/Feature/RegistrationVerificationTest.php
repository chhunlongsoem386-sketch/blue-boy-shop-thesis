<?php

namespace Tests\Feature;

use App\Mail\RegistrationVerification;
use App\Models\RegistrationChallenge;
use App\Models\User;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Hash;
use Illuminate\Support\Facades\Mail;
use Illuminate\Support\Facades\Schema;
use Tests\TestCase;

class RegistrationVerificationTest extends TestCase
{
    protected function setUp(): void
    {
        parent::setUp();
        $this->assertSame(':memory:', config('database.connections.sqlite.database'));
        $this->assertSame('sqlite', config('database.default'));
        (require database_path('migrations/0001_01_01_000000_create_users_table.php'))->up();
        (require database_path('migrations/2026_10_20_000000_add_is_active_to_users_table.php'))->up();
        (require database_path('migrations/2026_04_22_084445_add_role_to_users_table.php'))->up();
        (require database_path('migrations/2026_04_09_131325_create_personal_access_tokens_table.php'))->up();
        (require database_path('migrations/2026_09_22_000000_create_registration_challenges_table.php'))->up();
        Schema::create('customers', function (Blueprint $table) {
            $table->id();
            $table->foreignId('user_id')->unique()->constrained();
            $table->timestamps();
        });
        Mail::fake();
    }

    private function payload(array $overrides = []): array
    {
        return [...['name' => 'Test Customer', 'email' => 'customer@example.test', 'password' => 'password123', 'password_confirmation' => 'password123'], ...$overrides];
    }

    private function register(): array
    {
        $response = $this->postJson('/api/register', $this->payload())->assertStatus(202);

        return [$response->json('challenge_token'), Mail::sent(RegistrationVerification::class)->last()->code];
    }

    private function verify(string $token, string $code)
    {
        return $this->postJson('/api/register/verify', ['challenge_token' => $token, 'code' => $code]);
    }

    public function test_registration_sends_mail_but_creates_no_account_or_token_and_keeps_only_hashes(): void
    {
        [$token, $code] = $this->register();
        $this->assertDatabaseCount('users', 0);
        $this->assertDatabaseCount('customers', 0);
        $this->assertDatabaseCount('personal_access_tokens', 0);
        $challenge = RegistrationChallenge::firstOrFail();
        $this->assertTrue(Hash::check('password123', $challenge->password_hash));
        $this->assertTrue(Hash::check($code, $challenge->otp_hash));
        $this->assertSame(hash('sha256', $token), $challenge->token_hash);
        $this->assertNotSame($code, $challenge->otp_hash);
        $this->assertArrayNotHasKey('otp_hash', $challenge->toArray());
        Mail::assertSent(RegistrationVerification::class, fn ($mail) => $mail->hasTo('customer@example.test'));
        $response = $this->postJson('/api/register', $this->payload(['email' => 'second@example.test']));
        $this->assertSame(['challenge_token', 'retry_after', 'expires_in'], array_keys($response->json()));
    }

    public function test_valid_verification_creates_one_verified_customer_and_cannot_be_replayed(): void
    {
        [$token, $code] = $this->register();
        $this->verify($token, $code)->assertCreated()->assertExactJson(['code' => 'verificationSuccess']);
        $user = User::firstOrFail();
        $this->assertSame('customer', $user->role);
        $this->assertNotNull($user->email_verified_at);
        $this->assertTrue(Hash::check('password123', $user->password));
        $this->assertDatabaseHas('customers', ['user_id' => $user->id]);
        $this->assertDatabaseCount('personal_access_tokens', 0);
        $this->assertDatabaseCount('registration_challenges', 0);
        $this->verify($token, $code)->assertStatus(422);
        $this->assertDatabaseCount('users', 1);
        $this->assertDatabaseCount('customers', 1);
    }

    public function test_wrong_code_and_maximum_attempts(): void
    {
        [$token, $code] = $this->register();
        $wrong = $code === '000000' ? '111111' : '000000';
        for ($i = 0; $i < 4; $i++) {
            $this->verify($token, $wrong)->assertStatus(422)->assertJsonPath('code', 'verificationInvalidCode');
        }
        $this->verify($token, $wrong)->assertStatus(429)->assertJsonPath('code', 'verificationAttemptsExceeded');
        $this->verify($token, $code)->assertStatus(429);
        $this->travel(61)->seconds();
        $this->postJson('/api/register/resend', ['challenge_token' => $token])->assertStatus(429);
        $this->assertDatabaseCount('users', 0);
    }

    public function test_expired_code_is_rejected_but_can_be_resent_within_registration_lifetime(): void
    {
        [$token, $code] = $this->register();
        $this->travel(11)->minutes();
        $this->verify($token, $code)->assertStatus(422)->assertJsonPath('code', 'verificationExpired');
        $this->postJson('/api/register/resend', ['challenge_token' => $token])->assertStatus(202);
        $this->assertDatabaseCount('users', 0);
    }

    public function test_resend_cooldown_invalidates_old_token_and_code_and_retains_attempts(): void
    {
        [$token, $code] = $this->register();
        $wrong = $code === '000000' ? '111111' : '000000';
        $this->verify($token, $wrong)->assertStatus(422);
        $this->postJson('/api/register/resend', ['challenge_token' => $token])->assertStatus(429)->assertJsonPath('code', 'verificationCooldown');
        $this->travel(61)->seconds();
        $response = $this->postJson('/api/register/resend', ['challenge_token' => $token])->assertStatus(202);
        $newToken = $response->json('challenge_token');
        $newCode = Mail::sent(RegistrationVerification::class)->last()->code;
        $this->assertNotSame($token, $newToken);
        $this->assertNotSame($code, $newCode);
        $this->assertSame(1, RegistrationChallenge::first()->failed_attempts);
        $this->verify($token, $code)->assertStatus(422);
        $this->verify($newToken, $code)->assertStatus(422);
        $this->verify($newToken, $newCode)->assertCreated();
    }

    public function test_change_email_invalidates_old_challenge_and_creates_only_corrected_email(): void
    {
        [$token, $code] = $this->register();
        $this->travel(61)->seconds();
        $response = $this->postJson('/api/register/change-email', ['challenge_token' => $token, 'email' => 'correct@example.test'])->assertStatus(202);
        $this->assertDatabaseCount('users', 0);
        $this->verify($token, $code)->assertStatus(422);
        $newCode = Mail::sent(RegistrationVerification::class)->last()->code;
        $this->verify($response->json('challenge_token'), $code)->assertStatus(422);
        $this->verify($response->json('challenge_token'), $newCode)->assertCreated();
        $this->assertDatabaseHas('users', ['email' => 'correct@example.test']);
        $this->assertDatabaseMissing('users', ['email' => 'customer@example.test']);
    }

    public function test_duplicate_email_is_checked_at_submission_change_and_final_verification(): void
    {
        [$token, $code] = $this->register();
        User::create(['name' => 'Existing', 'email' => 'customer@example.test', 'password' => 'other-password', 'role' => 'admin']);
        $this->postJson('/api/register', $this->payload())->assertStatus(422);
        $this->postJson('/api/register/change-email', ['challenge_token' => $token, 'email' => 'customer@example.test'])->assertStatus(422);
        $this->verify($token, $code)->assertStatus(422)->assertJsonPath('code', 'verificationEmailTaken');
        $this->assertDatabaseCount('users', 1);
        $this->assertSame('admin', User::first()->role);
        $this->assertDatabaseCount('customers', 0);
    }

    public function test_mail_failure_returns_recoverable_challenge_without_creating_user(): void
    {
        Mail::shouldReceive('to')->once()->andReturnSelf();
        Mail::shouldReceive('send')->once()->andThrow(new \RuntimeException('Transport unavailable'));
        $response = $this->postJson('/api/register', $this->payload())->assertStatus(503)->assertJsonPath('code', 'verificationDeliveryFailed');
        $this->assertNotEmpty($response->json('challenge_token'));
        $this->assertDatabaseCount('users', 0);
        $this->assertTrue(RegistrationChallenge::first()->expires_at->lessThanOrEqualTo(now()));
    }

    public function test_legacy_customer_admin_staff_and_user_login_still_work_without_verified_email(): void
    {
        foreach (['customer', 'admin', 'staff', 'user'] as $role) {
            $user = User::create(['name' => $role, 'email' => "$role@example.test", 'password' => 'password123', 'role' => $role]);
            $this->assertNull($user->email_verified_at);
            $this->postJson('/api/login', ['email' => $user->email, 'password' => 'password123'])->assertOk()->assertJsonPath('user.role', $role)->assertJsonStructure(['token']);
            app('auth')->forgetGuards();
        }
    }

    public function test_validation_does_not_send_mail_or_create_challenge(): void
    {
        foreach ([['name' => ''], ['email' => 'invalid'], ['password' => '123'], ['password_confirmation' => 'different']] as $invalid) {
            $this->postJson('/api/register', $this->payload($invalid))->assertStatus(422);
        }
        $this->assertDatabaseCount('registration_challenges', 0);
        Mail::assertNothingSent();
    }

    public function test_email_and_ip_rate_limits(): void
    {
        for ($i = 0; $i < 5; $i++) {
            $this->postJson('/api/register', $this->payload())->assertStatus(202);
        }
        $this->postJson('/api/register', $this->payload())->assertStatus(429);
        for ($i = 0; $i < 9; $i++) {
            $this->postJson('/api/register/verify', [])->assertStatus(422);
        }
        $this->postJson('/api/register/verify', [])->assertStatus(429)->assertJsonPath('code', 'verificationRateLimited');
    }

    public function test_failed_resend_can_be_retried_and_old_code_stays_invalid(): void
    {
        [$token, $code] = $this->register();
        $this->travel(61)->seconds();
        Mail::shouldReceive('to')->once()->andReturnSelf();
        Mail::shouldReceive('send')->once()->andThrow(new \RuntimeException('Unavailable'));
        $response = $this->postJson('/api/register/resend', ['challenge_token' => $token])->assertStatus(503);
        $replacement = $response->json('challenge_token');
        $this->verify($token, $code)->assertStatus(422);
        $this->verify($replacement, $code)->assertStatus(422)->assertJsonPath('code', 'verificationExpired');
        Mail::swap(new \Illuminate\Mail\MailManager($this->app));
        Mail::fake();
        $this->travel(61)->seconds();
        $retry = $this->postJson('/api/register/resend', ['challenge_token' => $replacement])->assertStatus(202);
        $this->verify($retry->json('challenge_token'), Mail::sent(RegistrationVerification::class)->last()->code)->assertCreated();
    }

    public function test_send_budget_survives_email_changes_and_resends(): void
    {
        [$token] = $this->register();
        for ($i = 0; $i < 4; $i++) {
            $this->travel(61)->seconds();
            $response = $this->postJson('/api/register/change-email', ['challenge_token' => $token, 'email' => "changed{$i}@example.test"])->assertStatus(202);
            $token = $response->json('challenge_token');
        }
        $this->travel(61)->seconds();
        $this->postJson('/api/register/resend', ['challenge_token' => $token])->assertStatus(429);
        $this->assertDatabaseCount('users', 0);
    }

    public function test_two_challenges_for_same_email_cannot_create_duplicate_accounts(): void
    {
        [$firstToken, $firstCode] = $this->register();
        [$secondToken, $secondCode] = $this->register();
        $this->verify($firstToken, $firstCode)->assertCreated();
        $this->verify($secondToken, $secondCode)->assertStatus(422)->assertJsonPath('code', 'verificationEmailTaken');
        $this->assertDatabaseCount('users', 1);
        $this->assertDatabaseCount('customers', 1);
    }

    public function test_exact_expiry_boundary_and_leading_zero_code(): void
    {
        [$token] = $this->register();
        RegistrationChallenge::first()->update(['otp_hash' => Hash::make('012345')]);
        $this->verify($token, '012345')->assertCreated();
        $response = $this->postJson('/api/register', $this->payload(['email' => 'boundary@example.test']))->assertStatus(202);
        $challenge = RegistrationChallenge::firstOrFail();
        $this->travelTo($challenge->expires_at);
        $this->verify($response->json('challenge_token'), Mail::sent(RegistrationVerification::class)->last()->code)->assertStatus(422);
    }

    public function test_absolute_expiry_and_cleanup_only_remove_temporary_registrations(): void
    {
        [$token, $code] = $this->register();
        $user = User::create(['name' => 'Existing', 'email' => 'existing@example.test', 'password' => 'password123', 'role' => 'customer']);
        $this->travel(61)->minutes();
        $this->verify($token, $code)->assertStatus(422);
        $this->postJson('/api/register/resend', ['challenge_token' => $token])->assertStatus(422);
        $this->artisan('registration:prune')->assertSuccessful();
        $this->assertDatabaseCount('registration_challenges', 0);
        $this->assertDatabaseHas('users', ['id' => $user->id]);
    }
}
