<?php

namespace Tests\Feature;

use App\Mail\RegistrationVerification;
use App\Models\ExternalIdentity;
use App\Models\TelegramAccountLink;
use App\Models\TelegramIdentity;
use App\Models\User;
use App\Services\TelegramAccountLinkService;
use App\Services\TelegramMembershipWriter;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Mail;
use Illuminate\Support\Facades\Schema;
use Laravel\Sanctum\PersonalAccessToken;
use Tests\TestCase;

class TelegramMultiAccountLinkIntegrationTest extends TestCase
{
    protected function setUp(): void
    {
        parent::setUp();
        config(['services.telegram.bot_token' => 'fake-token', 'services.telegram.mini_app_auth_max_age' => 300]);
        foreach (['0001_01_01_000000_create_users_table', '2026_10_20_000000_add_is_active_to_users_table', '2026_04_22_084445_add_role_to_users_table',
            '2026_04_09_131325_create_personal_access_tokens_table', '2026_09_22_000000_create_registration_challenges_table',
            '2026_09_22_000001_create_external_identities_table', '2026_10_01_000000_create_telegram_identities_table',
            '2026_10_01_000001_create_telegram_account_links_table'] as $migration) {
            (require database_path('migrations/'.$migration.'.php'))->up();
        }
        Schema::create('customers', function (Blueprint $table) {
            $table->id();
            $table->foreignId('user_id')->unique()->constrained();
            $table->timestamps();
        });
    }

    private function customer(bool $eligible = true): User
    {
        $user = User::create(['name' => 'Customer '.(User::count() + 1), 'email' => 'customer'.(User::count() + 1).'@example.test', 'password' => 'test-password', 'role' => 'customer']);
        if ($eligible) {
            $user->forceFill(['email_verified_at' => now()])->save();
            DB::table('customers')->insert(['user_id' => $user->id]);
        }

        return $user;
    }

    private function signed(string $subject = '123'): string
    {
        $fields = ['auth_date' => (string) now()->timestamp, 'user' => json_encode(['id' => $subject])];
        $fields['hash'] = hash_hmac('sha256', 'auth_date='.$fields['auth_date']."\nuser=".$fields['user'], hash_hmac('sha256', 'fake-token', 'WebAppData', true));

        return http_build_query($fields, '', '&', PHP_QUERY_RFC3986);
    }

    private function link(User $user, string $subject = '123'): TelegramAccountLink
    {
        $this->postJson('/api/telegram-mini-app/link-existing', [
            'init_data' => $this->signed($subject), 'email' => $user->email, 'password' => 'test-password',
        ])->assertOk()->assertExactJson(['linked' => true]);

        return TelegramAccountLink::where('user_id', $user->id)->sole();
    }

    public function test_password_second_and_third_accounts_are_stable_new_only_and_do_not_switch(): void
    {
        $a = $this->customer();
        $first = $this->link($a)->getAttributes();
        ExternalIdentity::create(['provider' => 'telegram', 'provider_subject' => '123', 'user_id' => $a->id]);
        $history = ExternalIdentity::sole()->getAttributes();
        $token = $a->createToken('telegram-mini-app', ['*'], now()->addDay());
        $tokenBefore = $token->accessToken->fresh()->getAttributes();
        $b = $this->customer();
        $second = $this->link($b)->getAttributes();
        $c = $this->customer();
        $third = $this->link($c)->getAttributes();
        $this->travel(10)->seconds();
        foreach ([[$a, $first], [$b, $second], [$c, $third]] as [$user, $before]) {
            $this->assertSame($before, $this->link($user)->getAttributes());
        }
        $this->assertSame(1, TelegramIdentity::count());
        $this->assertSame(3, TelegramAccountLink::count());
        $this->assertSame(3, TelegramAccountLink::pluck('public_id')->unique()->count());
        $this->assertSame($history, ExternalIdentity::sole()->getAttributes());
        $this->assertSame($tokenBefore, $token->accessToken->fresh()->getAttributes());
        $this->assertSame(1, PersonalAccessToken::count());
        $this->assertSame(0, DB::table('external_identities as e')->where('provider', 'telegram')->whereNotExists(function ($query) {
            $query->selectRaw('1')->from('telegram_account_links as l')->join('telegram_identities as t', 't.id', '=', 'l.telegram_identity_id')
                ->whereColumn('l.user_id', 'e.user_id')->whereColumn('t.provider_subject', 'e.provider_subject');
        })->count());
    }

    public function test_service_created_memberships_support_link_status_login_selection_accounts_and_switch(): void
    {
        $a = $this->customer();
        $b = $this->customer();
        $first = $this->link($a);
        $second = $this->link($b);
        $this->postJson('/api/telegram-mini-app/link-status', ['init_data' => $this->signed()])->assertOk()
            ->assertJsonPath('linked', true)->assertJsonPath('requires_account_selection', true)->assertJsonCount(2, 'accounts');
        $this->postJson('/api/telegram-mini-app/login', ['init_data' => $this->signed()])
            ->assertStatus(409)->assertJsonPath('code', 'telegram_account_selection_required');
        $this->assertSame(0, PersonalAccessToken::count());
        $selected = $this->postJson('/api/telegram-mini-app/login', ['init_data' => $this->signed(), 'link_id' => $second->public_id])
            ->assertOk()->assertJsonPath('user.id', $b->id)->json('token');
        $token = $this->postJson('/api/telegram-mini-app/login', ['init_data' => $this->signed(), 'link_id' => $first->public_id])
            ->assertOk()->assertJsonPath('user.id', $a->id)->json('token');
        app('auth')->forgetGuards();
        $this->withToken($token)->postJson('/api/telegram-mini-app/accounts', ['init_data' => $this->signed()])
            ->assertOk()->assertJsonPath('current_account.link_id', $first->public_id)->assertJsonCount(2, 'accounts')
            ->assertJsonPath('accounts.1.link_id', $second->public_id)->assertJsonPath('accounts.1.is_current', false);
        app('auth')->forgetGuards();
        $switched = $this->withToken($token)->postJson('/api/telegram-mini-app/switch-account', ['init_data' => $this->signed(), 'link_id' => $second->public_id])
            ->assertOk()->assertJsonPath('switched', true)->assertJsonPath('user.id', $b->id)->json('token');
        $this->assertNull(PersonalAccessToken::findToken($token));
        $this->assertNotNull(PersonalAccessToken::findToken($selected));
        app('auth')->forgetGuards();
        $this->withToken($switched)->postJson('/api/telegram-mini-app/restore-session', ['init_data' => $this->signed()])
            ->assertOk()->assertJsonPath('user.id', $b->id);
        app('auth')->forgetGuards();
        $this->withToken($switched)->postJson('/api/logout')->assertOk();
        $this->assertNull(PersonalAccessToken::findToken($switched));
        $this->assertSame(2, TelegramAccountLink::count());
        $this->assertSame(0, ExternalIdentity::count());
    }

    public function test_ineligible_added_account_does_not_prevent_single_eligible_login(): void
    {
        $a = $this->customer();
        $b = $this->customer(false);
        $this->link($a);
        $second = $this->link($b);
        $this->postJson('/api/telegram-mini-app/link-status', ['init_data' => $this->signed()])->assertOk()->assertJsonCount(2, 'accounts');
        $this->postJson('/api/telegram-mini-app/login', ['init_data' => $this->signed()])->assertOk()->assertJsonPath('user.id', $a->id);
        $this->postJson('/api/telegram-mini-app/login', ['init_data' => $this->signed(), 'link_id' => $second->public_id])->assertForbidden();
        $this->assertSame(1, PersonalAccessToken::count());
        $this->assertSame(2, TelegramAccountLink::count());
    }

    public function test_registration_requires_verification_then_explicit_connection_and_never_switches(): void
    {
        Mail::fake();
        $a = $this->customer();
        $this->link($a);
        $token = $a->createToken('telegram-mini-app', ['*'], now()->addDay());
        $before = $token->accessToken->fresh()->getAttributes();
        $challenge = $this->postJson('/api/register', ['name' => 'New customer', 'email' => 'new@example.test', 'password' => 'test-password', 'password_confirmation' => 'test-password'])->assertStatus(202)->json('challenge_token');
        $this->assertSame(1, User::count());
        $code = Mail::sent(RegistrationVerification::class)->last()->code;
        $this->postJson('/api/register/verify', ['challenge_token' => $challenge, 'code' => $code])->assertCreated();
        $this->assertSame(2, User::count());
        $this->assertSame(1, TelegramAccountLink::count());
        $this->assertSame(1, PersonalAccessToken::count());
        $b = User::where('email', 'new@example.test')->sole();
        $this->assertNotNull($b->email_verified_at);
        $this->assertDatabaseHas('customers', ['user_id' => $b->id]);
        $this->link($b);
        $this->assertSame(2, TelegramAccountLink::count());
        $this->assertSame(0, ExternalIdentity::count());
        $this->assertSame($before, $token->accessToken->fresh()->getAttributes());
        $this->assertSame(1, PersonalAccessToken::count());
    }

    public function test_interleaved_distinct_user_adds_recover_shared_identity_unique_race(): void
    {
        $a = $this->customer();
        $b = $this->customer();
        $winner = null;
        $injected = false;
        // Deterministic interleave after the empty identity read. This exercises
        // the actual unique constraint/savepoint recovery, not MariaDB scheduling.
        DB::listen(function ($query) use ($b, &$winner, &$injected) {
            if (! $injected && str_starts_with($query->sql, 'select * from "telegram_identities"')) {
                $injected = true;
                $winner = DB::transaction(fn () => app(TelegramMembershipWriter::class)->ensure('123', $b->id))->fresh();
            }
        });
        app(TelegramAccountLinkService::class)->link('123', $a->email, 'test-password');
        $this->assertTrue($injected);
        $this->assertSame(1, TelegramIdentity::count());
        $this->assertSame(2, TelegramAccountLink::count());
        $this->assertSame($winner->getAttributes(), $winner->fresh()->getAttributes());
        $this->assertSame(2, TelegramAccountLink::pluck('public_id')->unique()->count());
        $this->assertSame(0, ExternalIdentity::count());
    }
}
