<?php

namespace Tests\Feature;

use App\Mail\AccountEmailChangeVerification;
use App\Models\AccountEmailChangeChallenge as Challenge;
use App\Models\User;
use Illuminate\Database\MySqlConnection;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Database\Schema\Grammars\MySqlGrammar;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Hash;
use Illuminate\Support\Facades\Mail;
use Illuminate\Support\Facades\Schema;
use Tests\TestCase;

class CustomerEmailChangeTest extends TestCase
{
    private User $customer;

    private string $bearer;

    protected function setUp(): void
    {
        parent::setUp();
        $this->assertSame('sqlite', config('database.default'));
        $this->assertSame(':memory:', config('database.connections.sqlite.database'));
        foreach (['0001_01_01_000000_create_users_table.php', '2026_10_20_000000_add_is_active_to_users_table.php', '2026_04_22_084445_add_role_to_users_table.php', '2026_04_09_131325_create_personal_access_tokens_table.php', '2026_09_21_000000_add_profile_photo_to_users_table.php', '2026_04_09_094353_create_password_otps_table.php', '2026_04_10_095128_add_attempts_to_password_otps_table.php', '2026_09_22_000001_create_external_identities_table.php', '2026_09_22_000002_create_account_email_change_challenges_table.php'] as $file) {
            (require database_path('migrations/'.$file))->up();
        }
        Mail::fake();
        $this->customer = User::factory()->create(['email' => 'old@example.test', 'role' => 'customer', 'password' => Hash::make('known-password')]);
        $this->bearer = $this->customer->createToken('current')->plainTextToken;
    }

    private function callApi(string $action, array $payload, ?string $bearer = null)
    {
        app('auth')->forgetGuards();

        return $this->withToken($bearer ?? $this->bearer)->postJson('/api/me/email-change/'.$action, $payload);
    }

    private function start(array $extra = [])
    {
        return $this->callApi('start', array_replace(['current_password' => 'known-password', 'new_email' => 'new@example.test'], $extra));
    }

    private function issue(): array
    {
        $response = $this->start()->assertStatus(202);

        return ['challenge_token' => $response->json('challenge_token'), 'code' => Mail::sent(AccountEmailChangeVerification::class)->last()->code];
    }

    public function test_authorization_validation_and_duplicates(): void
    {
        foreach (['start', 'resend', 'verify'] as $action) {
            app('auth')->forgetGuards();
            $this->withHeaders(['Authorization' => ''])->postJson('/api/me/email-change/'.$action, [])->assertUnauthorized();
            foreach (['admin', 'staff', 'user'] as $role) {
                $other = User::factory()->create(['role' => $role]);
                $this->callApi($action, [], $other->createToken('other')->plainTextToken)->assertForbidden();
            }
        }
        foreach ([['user_id' => 1], ['customer_id' => 1], ['role' => 'admin'], ['email_verified_at' => now()], ['new_email' => 'invalid']] as $extra) {
            $this->start($extra)->assertUnprocessable()->assertJsonPath('code', 'invalidInput');
        }
        Cache::flush();
        $this->start(['current_password' => 'wrong'])->assertJsonPath('code', 'incorrectPassword');
        $this->start(['new_email' => 'OLD@example.test'])->assertJsonPath('code', 'sameEmail');
        User::factory()->create(['email' => 'Taken@example.test']);
        $this->start(['new_email' => 'taken@example.test'])->assertJsonPath('code', 'taken');
        $this->assertDatabaseCount('account_email_change_challenges', 0);
        Mail::assertNothingSent();
    }

    public function test_creation_hashing_and_resend_rotation(): void
    {
        $input = $this->issue();
        $row = Challenge::first();
        $this->assertSame('old@example.test', $this->customer->fresh()->email);
        $this->assertTrue(Hash::check($input['code'], $row->otp_hash));
        $this->assertSame(hash('sha256', $input['challenge_token']), $row->token_hash);
        $this->assertEqualsWithDelta(600, now()->diffInSeconds($row->expires_at, false), 3);
        Mail::assertSent(AccountEmailChangeVerification::class, fn ($mail) => $mail->hasTo('new@example.test') && ! $mail->hasTo('old@example.test'));
        $this->callApi('resend', ['challenge_token' => $input['challenge_token']])->assertStatus(429)->assertJsonPath('code', 'cooldown');
        $this->travel(61)->seconds();
        $res = $this->callApi('resend', ['challenge_token' => $input['challenge_token']])->assertStatus(202);
        $this->assertNotSame($input['code'], Mail::sent(AccountEmailChangeVerification::class)->last()->code);
        $this->callApi('verify', $input)->assertJsonPath('code', 'expired');
        $this->callApi('verify', ['challenge_token' => $res->json('challenge_token'), 'code' => $input['code']])->assertJsonPath('code', 'invalidCode');
    }

    public function test_limits_cannot_be_reset_by_restarting(): void
    {
        $input = $this->issue();
        $deadline = Challenge::first()->absolute_expires_at;
        $input['code'] = $input['code'] === '000000' ? '111111' : '000000';
        for ($i = 0; $i < 5; $i++) {
            $this->callApi('verify', $input)->assertStatus($i === 4 ? 429 : 422);
        }
        $this->travel(61)->seconds();
        $this->start(['new_email' => 'different@example.test'])->assertStatus(429)->assertJsonPath('code', 'limited');
        $this->assertEquals($deadline, Challenge::first()->absolute_expires_at);
    }

    public function test_send_budget_and_absolute_deadline_survive_restarts(): void
    {
        $old = $this->issue();
        $deadline = Challenge::first()->absolute_expires_at;
        for ($i = 0; $i < 4; $i++) {
            $this->travel(61)->seconds();
            $this->start(['new_email' => "new$i@example.test"])->assertStatus(202);
        }
        $this->callApi('verify', $old)->assertJsonPath('code', 'expired');
        $this->travel(61)->seconds();
        $this->start()->assertStatus(429);
        $this->assertEquals($deadline, Challenge::first()->absolute_expires_at);
        $this->assertSame(5, Challenge::first()->send_count);
    }

    public function test_expiry_binding_tampering_and_account_changes(): void
    {
        $input = $this->issue();
        $other = User::factory()->create(['role' => 'customer']);
        $this->callApi('verify', $input, $other->createToken('other')->plainTextToken)->assertJsonPath('code', 'expired');
        $this->callApi('verify', $input, $this->customer->createToken('second')->plainTextToken)->assertJsonPath('code', 'expired');
        $this->callApi('verify', array_replace($input, ['challenge_token' => str_repeat('f', 64)]))->assertJsonPath('code', 'expired');
        $this->callApi('verify', $input + ['new_email' => 'evil@example.test'])->assertJsonPath('code', 'invalidInput');
        $hash = $this->customer->password;
        $this->customer->forceFill(['password' => Hash::make('changed-password')])->save();
        $this->callApi('verify', $input)->assertJsonPath('code', 'expired');
        $this->customer->forceFill(['password' => $hash, 'email' => 'changed@example.test'])->save();
        $this->callApi('verify', $input)->assertJsonPath('code', 'expired');
        $this->customer->forceFill(['email' => 'old@example.test'])->save();
        $this->travel(11)->minutes();
        $this->callApi('verify', $input)->assertJsonPath('code', 'expired');
        $this->travel(20)->minutes();
        $this->callApi('resend', ['challenge_token' => $input['challenge_token']])->assertJsonPath('code', 'expired');
    }

    public function test_taken_at_verification_and_unique_index_race(): void
    {
        $input = $this->issue();
        $other = User::factory()->create(['email' => 'new@example.test']);
        $this->callApi('verify', $input)->assertJsonPath('code', 'taken');
        $other->delete();
        Cache::flush();
        $input = $this->issue();
        // Insert after the service availability check, immediately before UPDATE.
        User::updating(function ($user) {
            if ($user->isDirty('email')) {
                DB::table('users')->insert(['name' => 'race', 'email' => 'new@example.test', 'password' => 'unused', 'role' => 'customer']);
            }
        });
        $this->callApi('verify', $input)->assertUnprocessable()->assertJsonPath('code', 'taken');
        $this->assertSame('old@example.test', $this->customer->fresh()->email);
        $this->assertDatabaseCount('account_email_change_challenges', 1);
    }

    public function test_mail_failure_invalidates_code_without_changing_email(): void
    {
        Mail::shouldReceive('to')->once()->with('new@example.test')->andReturnSelf();
        Mail::shouldReceive('send')->once()->andThrow(new \RuntimeException('test transport failure'));
        $this->start()->assertStatus(503)->assertJsonPath('code', 'deliveryFailed')->assertDontSee('transport');
        $this->assertFalse(Challenge::first()->expires_at->isFuture());
        $this->assertSame('old@example.test', $this->customer->fresh()->email);
    }

    public function test_migration_compiles_mysql_sql_without_connecting_to_a_database(): void
    {
        $connection = new MySqlConnection(fn () => throw new \RuntimeException('No live connection allowed'), 'schema_validation');
        $connection->setSchemaGrammar(new MySqlGrammar($connection));
        $sql = '';
        Schema::shouldReceive('create')->once()->andReturnUsing(function ($table, $callback) use ($connection, &$sql) {
            $blueprint = new Blueprint($connection, $table);
            $blueprint->create();
            $callback($blueprint);
            $sql = implode("\n", $blueprint->toSql());
        });
        (require database_path('migrations/2026_09_22_000002_create_account_email_change_challenges_table.php'))->up();
        foreach (['reauthenticated_at', 'expires_at', 'resend_at', 'absolute_expires_at'] as $column) {
            $this->assertStringContainsString("`$column` datetime not null", $sql);
        }
        foreach (['created_at', 'updated_at'] as $column) {
            $this->assertStringContainsString("`$column` timestamp null", $sql);
        }
        $this->assertStringContainsString('foreign key (`user_id`) references `users` (`id`) on delete cascade', $sql);
    }

    public function test_endpoint_throttle_and_pruning(): void
    {
        for ($i = 0; $i < 10; $i++) {
            $this->start(['current_password' => 'wrong'])->assertUnprocessable();
        }
        $this->start()->assertStatus(429)->assertJsonPath('code', 'limited');
        $this->travel(61)->seconds();
        $this->issue();
        $this->artisan('account-email-change:prune')->assertSuccessful();
        $this->assertDatabaseCount('account_email_change_challenges', 1);
        $this->travel(31)->minutes();
        $this->artisan('account-email-change:prune')->assertSuccessful();
        $this->assertDatabaseCount('account_email_change_challenges', 0);
    }

    public function test_success_cleanup_replay_tokens_and_password_login(): void
    {
        $input = $this->issue();
        $second = $this->customer->createToken('second')->plainTextToken;
        foreach (['old@example.test', 'new@example.test'] as $email) {
            DB::table('password_otps')->insert(['email' => $email, 'code' => 'stale', 'expires_at' => now()->addMinutes(5)]);
            DB::table('password_reset_tokens')->insert(['email' => $email, 'token' => 'stale']);
        }
        $this->callApi('verify', $input)->assertOk()->assertJsonPath('user.email', 'new@example.test');
        $this->assertNotNull($this->customer->fresh()->email_verified_at);
        foreach (['account_email_change_challenges', 'password_otps', 'password_reset_tokens'] as $table) {
            $this->assertDatabaseCount($table, 0);
        }
        $this->callApi('verify', $input)->assertJsonPath('code', 'expired');
        foreach ([$this->bearer, $second] as $token) {
            app('auth')->forgetGuards();
            $this->withToken($token)->getJson('/api/me')->assertOk();
        }
        foreach (['old@example.test' => 401, 'new@example.test' => 200] as $email => $status) {
            app('auth')->shouldUse('web');
            app('auth')->forgetGuards();
            $this->postJson('/api/login',['email' => $email, 'password' => 'known-password'])->assertStatus($status);
        }
    }
}
