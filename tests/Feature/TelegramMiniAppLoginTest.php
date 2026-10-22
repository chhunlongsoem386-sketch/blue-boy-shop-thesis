<?php

namespace Tests\Feature;

use App\Models\TelegramAccountLink;
use App\Models\TelegramIdentity;
use App\Services\TelegramMembershipService;
use Illuminate\Database\Eloquent\Collection;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Hash;
use Illuminate\Support\Facades\Schema;
use Laravel\Sanctum\PersonalAccessToken;
use Tests\TestCase;

class TelegramMiniAppLoginTest extends TestCase
{
    protected function setUp(): void
    {
        parent::setUp();
        config(['services.telegram.bot_token' => 'fake-token', 'services.telegram.mini_app_auth_max_age' => 300]);
        Carbon::setTestNow(Carbon::createFromTimestamp(1800000000));
        Schema::create('users', function (Blueprint $t) {
            $t->boolean('is_active')->default(true);
            $t->id();
            $t->string('name');
            $t->string('email');
            $t->string('password');
            $t->string('role');
            $t->timestamp('email_verified_at')->nullable();
            $t->string('profile_photo')->nullable();
            $t->rememberToken();
            $t->timestamps();
        });
        Schema::create('customers', function (Blueprint $t) {
            $t->id();
            $t->unsignedBigInteger('user_id');
        });
        // No uniqueness/FK here so malformed legacy relationships can be tested.
        Schema::create('external_identities', function (Blueprint $t) {
            $t->id();
            $t->unsignedBigInteger('user_id');
            $t->string('provider');
            $t->string('provider_subject');
            $t->timestamps();
        });
        Schema::create('personal_access_tokens', function (Blueprint $t) {
            $t->id();
            $t->morphs('tokenable');
            $t->string('name');
            $t->string('token', 64)->unique();
            $t->text('abilities')->nullable();
            $t->timestamp('last_used_at')->nullable();
            $t->timestamp('expires_at')->nullable();
            $t->timestamps();
        });
        DB::table('users')->insert(['id' => 1, 'name' => 'Customer', 'email' => 'customer@example.com', 'password' => Hash::make('password'), 'role' => 'customer', 'email_verified_at' => now()]);
        DB::table('customers')->insert(['user_id' => 1]);
        DB::table('external_identities')->insert(['user_id' => 1, 'provider' => 'telegram', 'provider_subject' => '123']);
        (require database_path('migrations/2026_10_01_000000_create_telegram_identities_table.php'))->up();
        (require database_path('migrations/2026_10_01_000001_create_telegram_account_links_table.php'))->up();
        $identity = TelegramIdentity::create(['provider_subject' => '123']);
        TelegramAccountLink::create(['telegram_identity_id' => $identity->id, 'user_id' => 1]);
    }

    protected function tearDown(): void
    {
        PersonalAccessToken::flushEventListeners();
        Carbon::setTestNow();
        parent::tearDown();
    }

    private function signed(int $offset = 0): string
    {
        $fields = ['auth_date' => (string) (now()->timestamp + $offset), 'user' => '{"id":123}'];
        $check = 'auth_date='.$fields['auth_date']."\nuser=".$fields['user'];
        $fields['hash'] = hash_hmac('sha256', $check, hash_hmac('sha256', 'fake-token', 'WebAppData', true));

        return http_build_query($fields, '', '&', PHP_QUERY_RFC3986);
    }

    private function loginTelegram(?array $input = null)
    {
        return $this->postJson('/api/telegram-mini-app/login', $input ?? ['init_data' => $this->signed()]);
    }

    public function test_safe_token_response_name_expiry_and_multiple_sessions(): void
    {
        $first = $this->loginTelegram()->assertOk()->assertHeader('Cache-Control', 'no-store, private');
        $first->assertExactJson([
            'token' => $first->json('token'),
            'user' => ['id' => 1, 'name' => 'Customer', 'email' => 'customer@example.com', 'role' => 'customer', 'email_verified_at' => now()->toISOString(), 'profile_photo_url' => null],
            'expires_at' => now()->addHours(24)->toISOString(),
        ]);
        $token = PersonalAccessToken::findToken($first->json('token'));
        $this->assertNotNull($token);
        $this->assertSame('telegram-mini-app', $token->name);
        $this->assertSame(['*'], $token->abilities);
        $this->assertTrue($token->expires_at->equalTo(now()->addHours(24)));
        $this->assertGuest();
        $second = $this->loginTelegram()->assertOk();
        $this->assertNotSame($first->json('token'), $second->json('token'));
        $this->assertSame(2, PersonalAccessToken::count());
        $this->assertSame(1, DB::table('users')->count());
        $this->assertSame(1, DB::table('customers')->count());
    }

    public function test_inactive_customer_cannot_receive_telegram_token(): void
    {
        DB::table('users')->where('id', 1)->update(['is_active' => false]);
        $this->loginTelegram()->assertForbidden();
        $this->assertSame(0, PersonalAccessToken::count());
    }

    public function test_no_link(): void
    {
        TelegramAccountLink::query()->delete();
        TelegramIdentity::query()->delete();
        $this->assertSame(1, DB::table('external_identities')->count());
        $this->loginTelegram()->assertForbidden()->assertExactJson(['message' => 'Link an existing BBS customer account first.']);
        $this->assertSame(0, PersonalAccessToken::count());
    }

    public function test_invalid_stale_and_malformed_requests(): void
    {
        foreach (['bad', $this->signed(-301), $this->signed().' '] as $raw) {
            $this->loginTelegram(['init_data' => $raw])->assertUnauthorized()->assertExactJson(['message' => 'Telegram session could not be verified. Reopen the Mini App.']);
        }
        foreach ([[], ['init_data' => []], ['init_data' => str_repeat('x', 16385)], ['init_data' => $this->signed(), 'user_id' => 1]] as $input) {
            $this->loginTelegram($input)->assertStatus(422);
        }
        $this->assertSame(0, PersonalAccessToken::count());
    }

    public function test_missing_user_and_disallowed_roles(): void
    {
        foreach (['admin', 'staff'] as $role) {
            DB::table('users')->update(['role' => $role]);
            $this->loginTelegram()->assertForbidden()->assertExactJson(['message' => 'Telegram login could not be completed.']);
        }
        DB::table('users')->delete();
        $this->loginTelegram()->assertForbidden();
        $this->assertSame(0, PersonalAccessToken::count());
    }

    public function test_email_and_profile_requirements_without_repair(): void
    {
        DB::table('users')->update(['email_verified_at' => null]);
        $this->loginTelegram()->assertForbidden();
        DB::table('users')->update(['email_verified_at' => now()]);
        DB::table('customers')->delete();
        $this->loginTelegram()->assertForbidden();
        $this->assertSame(0, DB::table('customers')->count());
        $this->assertSame(0, PersonalAccessToken::count());
    }

    public function test_legacy_inconsistency_does_not_override_new_read_authority(): void
    {
        DB::table('external_identities')->insert(['user_id' => 1, 'provider' => 'telegram', 'provider_subject' => '456']);
        $this->loginTelegram()->assertOk()->assertJsonPath('user.id', 1);
        $this->assertSame(2, DB::table('external_identities')->count());
        $this->assertSame(1, PersonalAccessToken::count());
    }

    public function test_ip_limit(): void
    {
        for ($i = 0; $i < 10; $i++) {
            $this->loginTelegram(['init_data' => 'bad'])->assertUnauthorized();
        }
        $this->loginTelegram()->assertStatus(429)->assertHeader('Retry-After')->assertJsonStructure(['message', 'retry_after']);
    }

    public function test_identity_minute_and_hour_limits_survive_new_launches(): void
    {
        for ($minute = 0; $minute < 6; $minute++) {
            for ($i = 0; $i < 5; $i++) {
                $this->loginTelegram()->assertOk();
            }
            if ($minute === 0) {
                $this->loginTelegram()->assertStatus(429)->assertHeader('Retry-After');
            }
            Carbon::setTestNow(now()->addSeconds(61));
        }
        $this->loginTelegram()->assertStatus(429)->assertHeader('Retry-After');
        $this->assertSame(30, PersonalAccessToken::count());
    }

    public function test_token_failure_rolls_back_insert(): void
    {
        PersonalAccessToken::created(function () {
            throw new \RuntimeException('secret internal failure');
        });
        $this->loginTelegram()->assertStatus(503)->assertExactJson(['message' => 'Telegram login could not be completed.']);
        $this->assertSame(0, PersonalAccessToken::count());
    }

    public function test_bearer_account_is_not_used_and_password_tokens_unchanged(): void
    {
        DB::table('users')->insert(['id' => 2, 'name' => 'Other', 'email' => 'other@example.com', 'password' => Hash::make('password'), 'role' => 'customer']);
        $web = $this->postJson('/api/login', ['email' => 'other@example.com', 'password' => 'password'])->assertOk();
        $token = PersonalAccessToken::findToken($web->json('token'));
        $this->assertSame('auth-token', $token->name);
        $this->assertNull($token->expires_at);
        $this->assertSame(['*'], $token->abilities);
        $this->withHeader('Authorization', 'Bearer '.$web->json('token'))->loginTelegram()->assertOk()->assertJsonPath('user.id', 1);
        $this->assertNotNull(PersonalAccessToken::findToken($web->json('token')));
    }

    private function addMembership(int $id, string $subject = '123'): TelegramAccountLink
    {
        DB::table('users')->insert(['id' => $id, 'name' => 'Customer '.$id, 'email' => $id.'@example.com', 'password' => 'unused', 'role' => 'customer', 'email_verified_at' => now()]);
        DB::table('customers')->insert(['user_id' => $id]);
        $identity = TelegramIdentity::firstOrCreate(['provider_subject' => $subject]);

        return TelegramAccountLink::create(['telegram_identity_id' => $identity->id, 'user_id' => $id]);
    }

    public function test_new_only_single_membership_explicit_selector_issues_same_token_contract(): void
    {
        DB::table('external_identities')->delete();
        $link = TelegramAccountLink::first();
        $response = $this->loginTelegram(['init_data' => $this->signed(), 'link_id' => $link->public_id])->assertOk()->assertJsonPath('user.id', 1);
        $this->assertSame(1, (int) PersonalAccessToken::findToken($response->json('token'))->tokenable_id);
        $this->assertSame(0, DB::table('external_identities')->count());
    }

    public function test_multi_without_selector_requires_selection_and_never_issues_token(): void
    {
        $first = TelegramAccountLink::first();
        $second = $this->addMembership(2);
        $third = $this->addMembership(3);
        $this->addMembership(4, '456');
        $this->loginTelegram()->assertStatus(409)->assertExactJson([
            'message' => 'Choose a BBS account to continue.',
            'code' => 'telegram_account_selection_required',
            'accounts' => [
                ['link_id' => $first->public_id, 'name' => 'Customer', 'email' => 'customer@example.com'],
                ['link_id' => $second->public_id, 'name' => 'Customer 2', 'email' => '2@example.com'],
                ['link_id' => $third->public_id, 'name' => 'Customer 3', 'email' => '3@example.com'],
            ],
        ])->assertHeader('Cache-Control', 'no-store, private');
        $this->assertSame(0, PersonalAccessToken::count());
    }

    public function test_each_multi_selector_issues_only_its_own_user_token(): void
    {
        $links = [TelegramAccountLink::first(), $this->addMembership(2), $this->addMembership(3)];
        foreach ($links as $link) {
            $response = $this->loginTelegram(['init_data' => $this->signed(), 'link_id' => $link->public_id])->assertOk()->assertJsonPath('user.id', $link->user_id)->assertJsonMissingPath('accounts');
            $this->assertSame($link->user_id, (int) PersonalAccessToken::findToken($response->json('token'))->tokenable_id);
        }
        $this->assertSame(3, PersonalAccessToken::count());
    }

    public function test_foreign_and_nonexistent_selectors_have_identical_safe_errors(): void
    {
        $foreign = $this->addMembership(2, '456');
        foreach ([$foreign->public_id, str_repeat('Z', 64)] as $selector) {
            $this->loginTelegram(['init_data' => $this->signed(), 'link_id' => $selector])->assertForbidden()->assertExactJson(['message' => 'Telegram login could not be completed.']);
        }
        $this->assertSame(0, PersonalAccessToken::count());
    }

    public function test_malformed_selectors_and_user_id_are_not_accepted(): void
    {
        foreach ([null, '', [], 1, str_repeat('A', 63), str_repeat('A', 65), str_repeat('!', 64)] as $selector) {
            $this->loginTelegram(['init_data' => $this->signed(), 'link_id' => $selector])->assertStatus(422);
        }
        $this->loginTelegram(['init_data' => $this->signed(), 'link_id' => TelegramAccountLink::first()->public_id, 'user_id' => 1])->assertStatus(422);
        $this->assertSame(0, PersonalAccessToken::count());
    }

    public function test_ineligible_extra_membership_does_not_require_selection_or_get_deleted(): void
    {
        $link = $this->addMembership(2);
        DB::table('users')->where('id', 2)->update(['email_verified_at' => null]);
        $this->loginTelegram()->assertOk()->assertJsonPath('user.id', 1);
        $this->loginTelegram(['init_data' => $this->signed(), 'link_id' => $link->public_id])->assertForbidden();
        $this->assertSame(2, TelegramAccountLink::count());
        $this->assertSame(1, PersonalAccessToken::count());
    }

    public function test_disappearing_membership_is_rechecked_before_token_creation(): void
    {
        $calls = 0;
        $this->app->bind(TelegramMembershipService::class, function () use (&$calls) {
            return new class($calls) extends TelegramMembershipService
            {
                public function __construct(private int &$calls) {}

                public function listEligibleLinksForSubject(string $subject, bool $lock = false): Collection
                {
                    $this->calls++;

                    return $lock ? new Collection : parent::listEligibleLinksForSubject($subject);
                }
            };
        });
        $this->loginTelegram()->assertForbidden();
        $this->assertSame(2, $calls);
        $this->assertSame(0, PersonalAccessToken::count());
    }
}
