<?php

namespace Tests\Feature;

use App\Models\TelegramAccountLink;
use App\Models\TelegramIdentity;
use App\Models\User;
use App\Services\TelegramAccountSessionService;
use App\Services\TelegramMembershipService;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Event;
use Illuminate\Support\Facades\Schema;
use Laravel\Sanctum\Events\TokenAuthenticated;
use Laravel\Sanctum\PersonalAccessToken;
use PHPUnit\Framework\Attributes\DataProvider;
use Tests\TestCase;

class TelegramAccountSessionTest extends TestCase
{
    private array $links = [];

    private string $token;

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
        (require database_path('migrations/2026_10_01_000000_create_telegram_identities_table.php'))->up();
        (require database_path('migrations/2026_10_01_000001_create_telegram_account_links_table.php'))->up();
        foreach ([1, 2, 3, 4] as $id) {
            DB::table('users')->insert(['id' => $id, 'name' => 'Customer '.$id, 'email' => $id.'@example.com', 'role' => 'customer', 'password' => 'never-return', 'email_verified_at' => now()]);
            DB::table('customers')->insert(['user_id' => $id]);
            $identity = TelegramIdentity::firstOrCreate(['provider_subject' => $id === 4 ? '456' : '123']);
            $this->links[$id] = TelegramAccountLink::create(['telegram_identity_id' => $identity->id, 'user_id' => $id]);
        }
        $this->token = User::find(1)->createToken('telegram-mini-app', ['*'], now()->addDay())->plainTextToken;
    }

    protected function tearDown(): void
    {
        PersonalAccessToken::flushEventListeners();
        Carbon::setTestNow();
        parent::tearDown();
    }

    private function signed(string $subject = '123', int $age = 0): string
    {
        $fields = ['auth_date' => (string) (now()->timestamp - $age), 'user' => json_encode(['id' => $subject])];
        $fields['hash'] = hash_hmac('sha256', 'auth_date='.$fields['auth_date']."\nuser=".$fields['user'], hash_hmac('sha256', 'fake-token', 'WebAppData', true));

        return http_build_query($fields, '', '&', PHP_QUERY_RFC3986);
    }

    private function callEndpoint(string $action = 'accounts', ?array $body = null, ?string $token = null)
    {
        // Sanctum guards are request-scoped in production; do not reuse a cached
        // authenticated user between requests made inside the same test process.
        app('auth')->forgetGuards();

        return $this->withToken($token ?? $this->token)->postJson('/api/telegram-mini-app/'.$action,
            $body ?? ['init_data' => $this->signed(), ...($action === 'switch-account' ? ['link_id' => $this->links[2]->public_id] : [])]);
    }

    private function account(int $id): array
    {
        return ['link_id' => $this->links[$id]->public_id, 'name' => 'Customer '.$id, 'email' => $id.'@example.com'];
    }

    private function snapshot(): array
    {
        return array_map(fn ($table) => DB::table($table)->orderBy('id')->get()->toJson(), ['users', 'customers', 'external_identities', 'telegram_identities', 'telegram_account_links']);
    }

    public function test_accounts_are_safe_deterministic_read_only_and_new_model_only(): void
    {
        $before = $this->snapshot();
        DB::enableQueryLog();
        DB::flushQueryLog();
        $this->callEndpoint()->assertOk()->assertExactJson([
            'current_account' => $this->account(1),
            'accounts' => [...array_map(fn ($id) => [...$this->account($id), 'is_current' => $id === 1], [1, 2, 3])],
        ])->assertHeader('Cache-Control', 'no-store, private');
        foreach (DB::getQueryLog() as $query) {
            $this->assertMatchesRegularExpression('/^select\b/i', $query['query']);
            $this->assertStringNotContainsString('external_identities', $query['query']);
        }
        DB::disableQueryLog();
        $this->assertSame($before, $this->snapshot());
        $this->assertNull(PersonalAccessToken::findToken($this->token)->last_used_at);
    }

    public function test_switch_rotates_only_current_token_with_login_contract_and_no_account_data_mutation(): void
    {
        $others = [User::find(1)->createToken('telegram-mini-app', ['*'], now()->addDay())->plainTextToken,
            User::find(1)->createToken('auth-token')->plainTextToken,
            User::find(2)->createToken('telegram-mini-app', ['*'], now()->addDay())->plainTextToken];
        $before = $this->snapshot();
        DB::enableQueryLog();
        DB::flushQueryLog();
        $response = $this->callEndpoint('switch-account')->assertOk()->assertHeader('Cache-Control', 'no-store, private');
        $response->assertExactJson([
            'switched' => true, 'token' => $response->json('token'), 'expires_at' => now()->addDay()->toISOString(),
            'user' => ['id' => 2, 'name' => 'Customer 2', 'email' => '2@example.com', 'role' => 'customer', 'email_verified_at' => now()->toISOString(), 'profile_photo_url' => null],
            'account' => $this->account(2),
        ]);
        foreach (DB::getQueryLog() as $query) {
            if (! preg_match('/^select\b/i', $query['query'])) {
                $this->assertMatchesRegularExpression('/^(insert into|delete from) ["`]personal_access_tokens["`]/i', $query['query']);
            }
        }
        DB::disableQueryLog();
        $new = PersonalAccessToken::findToken($response->json('token'));
        $this->assertSame(2, (int) $new->tokenable_id);
        $this->assertSame('telegram-mini-app', $new->name);
        $this->assertSame(['*'], $new->abilities);
        $this->assertTrue($new->expires_at->equalTo(now()->addDay()));
        $this->assertNull(PersonalAccessToken::findToken($this->token));
        foreach ($others as $other) {
            $this->assertNotNull(PersonalAccessToken::findToken($other));
        }
        $this->assertSame(4, PersonalAccessToken::count());
        $this->assertSame($before, $this->snapshot());
    }

    public function test_inactive_target_cannot_receive_switched_token_and_current_session_survives(): void
    {
        DB::table('users')->where('id', 2)->update(['is_active' => false]);
        $before = $this->snapshot();
        $this->callEndpoint('switch-account')->assertForbidden()->assertJsonPath('code', 'telegram_account_selection_invalid');
        $this->assertNotNull(PersonalAccessToken::findToken($this->token));
        $this->assertSame($before, $this->snapshot());
        $this->assertSame(1, PersonalAccessToken::count());
    }

    public function test_same_account_is_noop_without_plaintext_token_or_any_writes(): void
    {
        DB::enableQueryLog();
        DB::flushQueryLog();
        $this->callEndpoint('switch-account', ['init_data' => $this->signed(), 'link_id' => $this->links[1]->public_id])
            ->assertOk()->assertExactJson(['switched' => false, 'account' => $this->account(1)]);
        foreach (DB::getQueryLog() as $query) {
            $this->assertMatchesRegularExpression('/^select\b/i', $query['query']);
        }
        DB::disableQueryLog();
        $this->assertSame(1, PersonalAccessToken::count());
        $this->assertNotNull(PersonalAccessToken::findToken($this->token));
    }

    public function test_current_unverified_customer_can_list_and_switch_but_is_not_an_eligible_target(): void
    {
        DB::table('users')->where('id', 1)->update(['email_verified_at' => null]);
        $this->callEndpoint()->assertOk()->assertJsonPath('current_account', $this->account(1))->assertJsonCount(2, 'accounts');
        $this->callEndpoint('switch-account')->assertOk()->assertJsonPath('user.id', 2);
    }

    public function test_ineligible_targets_are_excluded_and_cannot_be_selected_without_deleting_links(): void
    {
        DB::table('users')->where('id', 2)->update(['email_verified_at' => null]);
        DB::table('customers')->where('user_id', 3)->delete();
        $this->callEndpoint()->assertOk()->assertJsonCount(1, 'accounts')->assertJsonPath('accounts.0.is_current', true);
        foreach ([2, 3, 4] as $id) {
            $this->callEndpoint('switch-account', ['init_data' => $this->signed(), 'link_id' => $this->links[$id]->public_id])
                ->assertForbidden()->assertExactJson(['code' => 'telegram_account_selection_invalid', 'message' => 'Unable to manage BBS accounts. Please try again.']);
        }
        $this->assertSame(4, TelegramAccountLink::count());
        $this->assertSame(1, PersonalAccessToken::count());
    }

    public function test_foreign_and_unknown_selector_have_identical_errors_and_preserve_current_token(): void
    {
        $before = $this->snapshot();
        foreach ([$this->links[4]->public_id, str_repeat('Z', 64)] as $selector) {
            $this->callEndpoint('switch-account', ['init_data' => $this->signed(), 'link_id' => $selector])
                ->assertForbidden()->assertExactJson(['code' => 'telegram_account_selection_invalid', 'message' => 'Unable to manage BBS accounts. Please try again.']);
        }
        $this->assertNotNull(PersonalAccessToken::findToken($this->token));
        $this->assertSame(1, PersonalAccessToken::count());
        $this->assertSame($before, $this->snapshot());
    }

    #[DataProvider('malformedSelectors')]
    public function test_malformed_selector_is_rejected_without_mutation(mixed $selector): void
    {
        $this->callEndpoint('switch-account', ['init_data' => $this->signed(), 'link_id' => $selector])->assertStatus(422);
        $this->assertSame(1, PersonalAccessToken::count());
    }

    public static function malformedSelectors(): array
    {
        return array_map(fn ($value) => [$value], [null, '', [], 1, 'x', str_repeat('x', 65), str_repeat('!', 64), str_repeat('A', 64).' ', str_repeat('A', 64)."\n"]);
    }

    #[DataProvider('actions')]
    public function test_exact_current_ownership_required_without_legacy_fallback(string $action): void
    {
        $body = ['init_data' => $this->signed('456'), ...($action === 'switch-account' ? ['link_id' => $this->links[4]->public_id] : [])];
        $this->callEndpoint($action, $body)->assertForbidden()->assertJsonPath('code', 'telegram_account_mismatch');
        DB::table('external_identities')->insert(['user_id' => 1, 'provider' => 'telegram', 'provider_subject' => '123']);
        $this->links[1]->delete();
        $this->callEndpoint($action)->assertForbidden()->assertJsonPath('code', 'telegram_account_mismatch');
        $this->assertSame(1, PersonalAccessToken::count());
    }

    public static function actions(): array
    {
        return [['accounts'], ['switch-account']];
    }

    #[DataProvider('actions')]
    public function test_fresh_signed_data_is_required_and_unknown_request_fields_rejected(string $action): void
    {
        $extra = $action === 'switch-account' ? ['link_id' => $this->links[2]->public_id] : [];
        foreach (['bad', $this->signed('123', 301), $this->signed().' '] as $raw) {
            $this->callEndpoint($action, ['init_data' => $raw, ...$extra])->assertUnauthorized()->assertJsonPath('code', 'telegram_session_unverified');
        }
        foreach (['user_id', 'target_user_id', 'telegram_id', 'identity_id'] as $key) {
            $this->callEndpoint($action, ['init_data' => $this->signed(), ...$extra, $key => 2])->assertStatus(422);
        }
        $this->assertSame(1, PersonalAccessToken::count());
    }

    #[DataProvider('actions')]
    public function test_auth_customer_role_and_current_profile_are_required(string $action): void
    {
        $this->callEndpoint($action, null, 'invalid')->assertUnauthorized();
        foreach (['admin', 'staff'] as $role) {
            DB::table('users')->where('id', 1)->update(['role' => $role]);
            $this->callEndpoint($action)->assertForbidden();
        }
        DB::table('users')->where('id', 1)->update(['role' => 'customer']);
        DB::table('customers')->where('user_id', 1)->delete();
        $this->callEndpoint($action)->assertForbidden()->assertJsonPath('code', 'telegram_account_mismatch');
        $this->assertSame(1, PersonalAccessToken::count());
    }

    public function test_website_token_cannot_switch_and_expired_token_cannot_authenticate(): void
    {
        $website = User::find(1)->createToken('auth-token')->plainTextToken;
        $this->callEndpoint('switch-account', null, $website)->assertForbidden()->assertJsonPath('code', 'telegram_session_unavailable');
        PersonalAccessToken::findToken($this->token)->forceFill(['expires_at' => now()->subSecond()])->save();
        $this->callEndpoint('switch-account')->assertUnauthorized();
        $this->assertSame(2, PersonalAccessToken::count());
        $this->assertNotNull(PersonalAccessToken::findToken($website));
    }

    #[DataProvider('actions')]
    public function test_existing_ip_throttle_applies(string $action): void
    {
        for ($i = 0; $i < 10; $i++) {
            $this->callEndpoint($action, ['init_data' => 'bad', ...($action === 'switch-account' ? ['link_id' => $this->links[2]->public_id] : [])])->assertUnauthorized();
        }
        $this->callEndpoint($action)->assertStatus(429)->assertHeader('Retry-After');
    }

    public function test_target_role_change_is_rejected(): void
    {
        foreach (['admin', 'staff'] as $role) {
            DB::table('users')->where('id', 2)->update(['role' => $role]);
            $this->callEndpoint('switch-account')->assertForbidden()->assertJsonPath('code', 'telegram_account_selection_invalid');
        }
        $this->assertSame(1, PersonalAccessToken::count());
    }

    public function test_creation_or_revocation_failure_rolls_back_the_entire_switch(): void
    {
        PersonalAccessToken::created(function () {
            throw new \RuntimeException('never disclose token internals');
        });
        $this->callEndpoint('switch-account')->assertStatus(503)->assertExactJson(['code' => 'telegram_accounts_unavailable', 'message' => 'Unable to manage BBS accounts. Please try again.']);
        $this->assertNotNull(PersonalAccessToken::findToken($this->token));
        $this->assertSame(1, PersonalAccessToken::count());
        PersonalAccessToken::flushEventListeners();
        PersonalAccessToken::deleted(function () {
            throw new \RuntimeException('revocation failed');
        });
        $this->callEndpoint('switch-account')->assertStatus(503);
        $this->assertNotNull(PersonalAccessToken::findToken($this->token));
        $this->assertSame(1, PersonalAccessToken::count());
    }

    public function test_two_requests_authenticated_with_same_token_cannot_both_switch(): void
    {
        $winner = null;
        // Deterministic race: request C passes Sanctum authentication, then a
        // concurrent B request consumes A before C reaches its transaction.
        Event::listen(TokenAuthenticated::class, function ($event) use (&$winner) {
            if ($winner !== null) {
                return;
            }
            $winner = app(TelegramAccountSessionService::class)->switchAccount(User::find(1), $event->token, '123', $this->links[2]->public_id);
        });
        $this->callEndpoint('switch-account', ['init_data' => $this->signed(), 'link_id' => $this->links[3]->public_id])
            ->assertUnauthorized()->assertJsonPath('code', 'telegram_session_unavailable');
        $this->assertTrue($winner['switched']);
        $this->assertSame(2, $winner['user']['id']);
        $this->assertSame(1, PersonalAccessToken::count());
        $this->assertSame(2, (int) PersonalAccessToken::first()->tokenable_id);
        $this->assertNull(PersonalAccessToken::findToken($this->token));
    }

    public function test_token_expiry_after_authentication_is_rechecked_under_lock(): void
    {
        Event::listen(TokenAuthenticated::class, function ($event) {
            $event->token->forceFill(['expires_at' => now()->subSecond()])->save();
        });
        $this->callEndpoint('switch-account')->assertUnauthorized()->assertJsonPath('code', 'telegram_session_unavailable');
        $this->assertSame(1, PersonalAccessToken::count());
    }

    public function test_switched_token_me_restore_and_logout_and_revoked_token_rejection(): void
    {
        $newToken = $this->callEndpoint('switch-account')->assertOk()->json('token');
        app('auth')->forgetGuards();
        $this->withToken($newToken)->getJson('/api/me')->assertOk()->assertJsonPath('id', 2);
        $this->callEndpoint('restore-session', ['init_data' => $this->signed('123', 1200)], $newToken)->assertOk()->assertJsonPath('user.id', 2)->assertJsonMissingPath('token');
        $this->callEndpoint('restore-session', ['init_data' => $this->signed()])->assertUnauthorized();
        app('auth')->forgetGuards();
        $this->withToken($newToken)->postJson('/api/logout')->assertOk();
        $this->assertSame(0, PersonalAccessToken::count());
        $this->assertSame(4, TelegramAccountLink::count());
    }

    public function test_cancelled_token_creation_does_not_revoke_current_token(): void
    {
        PersonalAccessToken::creating(fn () => false);
        $this->callEndpoint('switch-account')->assertStatus(503);
        $this->assertSame(1, PersonalAccessToken::count());
        $this->assertNotNull(PersonalAccessToken::findToken($this->token));
    }

    public function test_removed_target_is_rechecked_before_rotation(): void
    {
        $this->app->bind(TelegramMembershipService::class, fn () => new class extends TelegramMembershipService
        {
            public function findEligibleLinkByPublicIdForSubject(string $subject, string $selector, bool $lock = false): ?TelegramAccountLink
            {
                return $lock ? null : parent::findEligibleLinkByPublicIdForSubject($subject, $selector);
            }
        });
        $this->callEndpoint('switch-account')->assertForbidden()->assertJsonPath('code', 'telegram_account_selection_invalid');
        $this->assertSame(1, PersonalAccessToken::count());
        $this->assertNotNull(PersonalAccessToken::findToken($this->token));
    }

    public function test_cookie_or_transient_session_cannot_switch_even_with_a_bearer_header(): void
    {
        $this->actingAs(User::find(1), 'web');
        $this->withToken($this->token)->postJson('/api/telegram-mini-app/switch-account', [
            'init_data' => $this->signed(), 'link_id' => $this->links[2]->public_id,
        ])->assertForbidden()->assertJsonPath('code', 'telegram_session_unavailable');
        $this->assertSame(1, PersonalAccessToken::count());
    }
}
