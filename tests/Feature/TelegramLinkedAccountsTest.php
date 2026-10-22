<?php

namespace Tests\Feature;

use App\Models\TelegramAccountLink;
use App\Models\TelegramGoogleLinkIntent;
use App\Models\TelegramIdentity;
use App\Models\User;
use App\Services\TelegramAccountLinkService;
use App\Services\TelegramAccountSessionService;
use App\Services\TelegramGoogleLinkService;
use App\Services\TelegramMembershipService;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Event;
use Illuminate\Support\Facades\Hash;
use Illuminate\Support\Facades\Http;
use Illuminate\Support\Facades\Schema;
use Laravel\Sanctum\Events\TokenAuthenticated;
use Laravel\Sanctum\PersonalAccessToken;
use PHPUnit\Framework\Attributes\DataProvider;
use Tests\TestCase;

class TelegramLinkedAccountsTest extends TestCase
{
    private array $links = [];

    private string $token;

    protected function setUp(): void
    {
        parent::setUp();
        Http::preventStrayRequests();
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
        (require database_path('migrations/2026_09_30_000000_create_telegram_google_link_intents_table.php'))->up();
        (require database_path('migrations/2026_10_01_000003_add_locale_to_telegram_google_link_intents_table.php'))->up();
        foreach ([1, 2, 3, 4] as $id) {
            DB::table('users')->insert(['id' => $id, 'name' => 'Customer '.$id, 'email' => $id.'@example.com', 'role' => 'customer', 'password' => Hash::make('test-password'), 'email_verified_at' => now()]);
            DB::table('customers')->insert(['user_id' => $id]);
            $identity = TelegramIdentity::firstOrCreate(['provider_subject' => $id === 4 ? '456' : '123']);
            $this->links[$id] = TelegramAccountLink::create(['telegram_identity_id' => $identity->id, 'user_id' => $id])->fresh();
        }
        $this->token = User::find(1)->createToken('telegram-mini-app', ['*'], now()->addDay())->plainTextToken;
    }

    protected function tearDown(): void
    {
        TelegramGoogleLinkIntent::flushEventListeners();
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

    private function callEndpoint(string $action = 'linked-accounts', ?array $body = null, ?string $token = null)
    {
        // Sanctum guards are request-scoped in production; do not reuse a cached
        // authenticated user between requests made inside the same test process.
        app('auth')->forgetGuards();

        return $this->withToken($token ?? $this->token)->postJson('/api/telegram-mini-app/'.$action,
            $body ?? ['init_data' => $this->signed(), ...(in_array($action, ['switch-account', 'disconnect-account'], true) ? ['link_id' => $this->links[2]->public_id] : [])]);
    }

    private function account(int $id): array
    {
        return ['link_id' => $this->links[$id]->public_id, 'name' => 'Customer '.$id, 'email' => $id.'@example.com'];
    }

    private function snapshot(): array
    {
        return array_map(fn ($table) => DB::table($table)->orderBy('id')->get()->toJson(), ['users', 'customers', 'external_identities', 'telegram_identities', 'telegram_account_links']);
    }

    public function test_list_includes_ineligible_customers_without_broadening_switch_list_or_writing(): void
    {
        DB::table('users')->where('id', 2)->update(['email_verified_at' => null]);
        DB::table('customers')->where('user_id', 3)->delete();
        // Timestamp then ID ordering, rather than sorting by user or public ID.
        $this->links[3]->forceFill(['created_at' => now()->subDay()])->save();
        $before = $this->snapshot();
        DB::enableQueryLog();
        DB::flushQueryLog();
        $this->callEndpoint()->assertOk()->assertExactJson([
            'current_account' => $this->account(1),
            'accounts' => array_map(fn ($id) => [...$this->account($id), 'is_current' => $id === 1], [3, 1, 2]),
        ])->assertHeader('Cache-Control', 'no-store, private');
        foreach (DB::getQueryLog() as $query) {
            $this->assertMatchesRegularExpression('/^select\b/i', $query['query']);
            $this->assertStringNotContainsString('external_identities', $query['query']);
        }
        DB::disableQueryLog();
        $this->callEndpoint('accounts')->assertOk()->assertJsonCount(1, 'accounts')->assertJsonPath('accounts.0.link_id', $this->links[1]->public_id);
        $this->assertSame($before, $this->snapshot());
        $this->assertNull(PersonalAccessToken::findToken($this->token)->last_used_at);
        $this->callEndpoint('disconnect-account')->assertOk();
        $this->callEndpoint('disconnect-account', ['init_data' => $this->signed(), 'link_id' => $this->links[3]->public_id])->assertOk();
    }

    public function test_noncurrent_disconnect_preserves_all_data_and_other_sessions(): void
    {
        // Isolated data fixtures with cascading user ownership detect accidental
        // user deletion as well as explicit child-table writes.
        foreach (['carts', 'cart_items', 'customer_addresses', 'orders', 'order_items', 'payment_transactions'] as $table) {
            Schema::create($table, function (Blueprint $t) {
                $t->id();
                $t->foreignId('user_id')->constrained()->cascadeOnDelete();
                $t->string('evidence');
            });
            DB::table($table)->insert(['user_id' => 2, 'evidence' => 'preserve-'.$table]);
        }
        DB::table('external_identities')->insert([
            ['user_id' => 2, 'provider' => 'google', 'provider_subject' => 'google-two'],
            ['user_id' => 2, 'provider' => 'telegram', 'provider_subject' => '123'],
        ]);
        $tables = ['users', 'customers', 'carts', 'cart_items', 'customer_addresses', 'orders', 'order_items', 'payment_transactions', 'external_identities', 'telegram_identities'];
        $snapshot = fn () => array_map(fn ($t) => DB::table($t)->orderBy('id')->get()->toJson(), $tables);
        $before = $snapshot();
        $targetTokens = [$this->makeToken(2), $this->makeToken(2)];
        $preserved = [$this->token, $this->makeToken(1), $this->makeToken(2, 'auth-token'), $this->makeToken(2, 'api'), $this->makeToken(2, 'Telegram-mini-app'), $this->makeToken(4)];
        $tokenSnapshots = array_map(fn ($t) => PersonalAccessToken::findToken($t)->getAttributes(), $preserved);
        DB::enableQueryLog();
        DB::flushQueryLog();
        $this->callEndpoint('disconnect-account')->assertOk()->assertExactJson(['disconnected' => true, 'current_account_disconnected' => false])->assertHeader('Cache-Control', 'no-store, private');
        foreach (DB::getQueryLog() as $query) {
            if (! preg_match('/^select\b/i', $query['query'])) {
                $this->assertMatchesRegularExpression('/^delete from ["`](telegram_account_links|personal_access_tokens)["`]/i', $query['query']);
            }
        }
        DB::disableQueryLog();
        foreach ($targetTokens as $t) {
            $this->assertNull(PersonalAccessToken::findToken($t));
        }
        $this->assertSame($tokenSnapshots, array_map(fn ($t) => PersonalAccessToken::findToken($t)->getAttributes(), $preserved));
        $this->assertSame($before, $snapshot());
        $this->assertDatabaseMissing('telegram_account_links', ['id' => $this->links[2]->id]);
        foreach ([1, 3, 4] as $id) {
            $this->assertSame($this->links[$id]->getAttributes(), $this->links[$id]->fresh()->getAttributes());
        }
        $this->callEndpoint()->assertOk();
    }

    public function test_current_disconnect_revokes_all_current_telegram_tokens_without_switching(): void
    {
        $otherA = $this->makeToken(1);
        $website = $this->makeToken(1, 'auth-token');
        $b = $this->makeToken(2);
        $before = DB::table('users')->get()->toJson();
        $this->callEndpoint('disconnect-account', ['init_data' => $this->signed(), 'link_id' => $this->links[1]->public_id])
            ->assertOk()->assertExactJson(['disconnected' => true, 'current_account_disconnected' => true]);
        foreach ([$this->token, $otherA] as $token) {
            $this->assertNull(PersonalAccessToken::findToken($token));
        }
        $this->assertSame(2, PersonalAccessToken::count());
        foreach ([$website, $b] as $token) {
            $this->assertNotNull(PersonalAccessToken::findToken($token));
        }
        $this->assertSame($before, DB::table('users')->get()->toJson());
        $this->assertNotNull($this->links[2]->fresh());
        // Lost response cannot recover/reuse A's revoked token.
        $this->callEndpoint()->assertUnauthorized()->assertHeader('Cache-Control', 'no-store, private');
    }

    public function test_last_link_keeps_identity_and_legacy_history_and_becomes_unlinked(): void
    {
        TelegramAccountLink::whereIn('user_id', [2, 3])->delete();
        DB::table('external_identities')->insert(['user_id' => 1, 'provider' => 'telegram', 'provider_subject' => '123']);
        $identity = TelegramIdentity::where('provider_subject', '123')->sole()->getAttributes();
        $this->callEndpoint('disconnect-account', ['init_data' => $this->signed(), 'link_id' => $this->links[1]->public_id])->assertOk();
        $this->assertSame($identity, TelegramIdentity::where('provider_subject', '123')->sole()->getAttributes());
        $this->assertSame(0, TelegramAccountLink::where('telegram_identity_id', $identity['id'])->count());
        $this->postJson('/api/telegram-mini-app/link-status', ['init_data' => $this->signed()])->assertOk()->assertExactJson(['valid' => true, 'linked' => false]);
        $this->assertDatabaseHas('external_identities', ['provider' => 'telegram', 'provider_subject' => '123', 'user_id' => 1]);
        $this->assertSame(4, User::count());
    }

    public function test_removed_account_disappears_from_all_lists_and_cannot_restore_or_login(): void
    {
        $oldB = $this->makeToken(2);
        $websiteB = $this->makeToken(2, 'auth-token');
        $this->callEndpoint('disconnect-account')->assertOk();
        foreach (['accounts', 'linked-accounts'] as $action) {
            $this->callEndpoint($action)->assertOk()->assertJsonCount(2, 'accounts')->assertJsonMissing(['link_id' => $this->links[2]->public_id]);
        }
        $this->postJson('/api/telegram-mini-app/link-status', ['init_data' => $this->signed()])->assertOk()->assertJsonCount(2, 'accounts')->assertJsonMissing(['link_id' => $this->links[2]->public_id]);
        $this->postJson('/api/telegram-mini-app/login', ['init_data' => $this->signed()])->assertStatus(409)->assertJsonCount(2, 'accounts')->assertJsonMissing(['link_id' => $this->links[2]->public_id]);
        $this->postJson('/api/telegram-mini-app/login', ['init_data' => $this->signed(), 'link_id' => $this->links[2]->public_id])->assertForbidden();
        $this->callEndpoint('restore-session', ['init_data' => $this->signed()], $oldB)->assertUnauthorized();
        // A still-valid website bearer cannot restore a removed membership either.
        $this->callEndpoint('restore-session', ['init_data' => $this->signed()], $websiteB)->assertForbidden()->assertJsonPath('code', 'telegram_account_mismatch');
        $this->callEndpoint('restore-session', ['init_data' => $this->signed()])->assertOk()->assertJsonPath('user.id', 1);
    }

    private function makeToken(int $id, string $name = 'telegram-mini-app'): string
    {
        return User::find($id)->createToken($name, ['*'], now()->addDay())->plainTextToken;
    }

    public static function actions(): array
    {
        return [['linked-accounts'], ['disconnect-account']];
    }

    #[DataProvider('actions')]
    public function test_requires_fresh_unmodified_signed_input_and_rejects_unknown_fields(string $action): void
    {
        $extra = $action === 'disconnect-account' ? ['link_id' => $this->links[2]->public_id] : [];
        $before = $this->snapshot();
        foreach (['forged', $this->signed('123', 301), $this->signed().' '] as $raw) {
            $this->callEndpoint($action, ['init_data' => $raw, ...$extra])->assertUnauthorized()->assertJsonPath('code', 'telegram_session_unverified')->assertHeader('Cache-Control', 'no-store, private');
        }
        foreach (['user_id', 'target_user_id', 'telegram_id', 'email', 'identity_id'] as $field) {
            $this->callEndpoint($action, ['init_data' => $this->signed(), ...$extra, $field => 'override'])->assertStatus(422);
        }
        $this->assertSame($before, $this->snapshot());
    }

    #[DataProvider('actions')]
    public function test_requires_real_telegram_bearer_customer_and_current_profile(string $action): void
    {
        $this->callEndpoint($action, null, 'invalid')->assertUnauthorized()->assertHeader('Cache-Control', 'no-store, private');
        $this->callEndpoint($action, null, $this->makeToken(1, 'auth-token'))->assertForbidden();
        foreach (['admin', 'staff'] as $role) {
            DB::table('users')->where('id', 1)->update(['role' => $role]);
            $this->callEndpoint($action)->assertForbidden();
        }
        DB::table('users')->where('id', 1)->update(['role' => 'customer']);
        DB::table('customers')->where('user_id', 1)->delete();
        $this->callEndpoint($action)->assertForbidden()->assertJsonPath('code', 'telegram_account_mismatch');
        $this->assertSame(4, TelegramAccountLink::count());
    }

    #[DataProvider('actions')]
    public function test_current_unverified_customer_remains_allowed(string $action): void
    {
        DB::table('users')->where('id', 1)->update(['email_verified_at' => null]);
        $this->callEndpoint($action)->assertOk();
    }

    #[DataProvider('actions')]
    public function test_cookie_auth_even_with_bearer_header_is_rejected(string $action): void
    {
        $this->actingAs(User::find(1), 'web');
        $this->withToken($this->token)->postJson('/api/telegram-mini-app/'.$action, ['init_data' => $this->signed(), ...($action === 'disconnect-account' ? ['link_id' => $this->links[2]->public_id] : [])])->assertForbidden();
    }

    #[DataProvider('actions')]
    public function test_missing_or_foreign_current_membership_never_uses_legacy_fallback(string $action): void
    {
        $extra = $action === 'disconnect-account' ? ['link_id' => $this->links[4]->public_id] : [];
        $this->callEndpoint($action, ['init_data' => $this->signed('456'), ...$extra])->assertForbidden()->assertJsonPath('code', 'telegram_account_mismatch');
        DB::table('external_identities')->insert(['user_id' => 1, 'provider' => 'telegram', 'provider_subject' => '123']);
        $this->links[1]->delete();
        $this->callEndpoint($action)->assertForbidden()->assertJsonPath('code', 'telegram_account_mismatch');
    }

    public function test_foreign_unknown_removed_and_noncustomer_targets_share_generic_not_found(): void
    {
        $this->links[2]->delete();
        DB::table('users')->where('id', 3)->update(['role' => 'staff']);
        foreach ([$this->links[4]->public_id, $this->links[2]->public_id, $this->links[3]->public_id, str_repeat('X', 64)] as $selector) {
            $this->callEndpoint('disconnect-account', ['init_data' => $this->signed(), 'link_id' => $selector])->assertNotFound()->assertExactJson([
                'code' => 'telegram_account_not_found', 'message' => 'Unable to manage BBS accounts. Please try again.',
            ])->assertHeader('Cache-Control', 'no-store, private');
        }
        $this->assertNotNull(PersonalAccessToken::findToken($this->token));
    }

    #[DataProvider('malformedSelectors')]
    public function test_selector_is_exact_untrimmed_opaque_string(mixed $selector): void
    {
        $this->callEndpoint('disconnect-account', ['init_data' => $this->signed(), 'link_id' => $selector])->assertStatus(422);
        $this->assertSame(4, TelegramAccountLink::count());
    }

    public static function malformedSelectors(): array
    {
        return array_map(fn ($v) => [$v], [null, '', [], 2, 'email@example.com', str_repeat('x', 63), str_repeat('x', 65), str_repeat('!', 64), str_repeat('A', 64).' ', str_repeat('A', 64)."\n"]);
    }

    #[DataProvider('actions')]
    public function test_throttle_applies_without_any_mutation(string $action): void
    {
        for ($i = 0; $i < 10; $i++) {
            $this->callEndpoint($action, ['init_data' => 'bad', ...($action === 'disconnect-account' ? ['link_id' => $this->links[2]->public_id] : [])])->assertUnauthorized();
        }
        $this->callEndpoint($action)->assertStatus(429)->assertHeader('Retry-After')->assertHeader('Cache-Control', 'no-store, private');
        $this->assertSame(4, TelegramAccountLink::count());
    }

    public function test_list_rejects_link_selector_and_missing_init_data(): void
    {
        $this->callEndpoint('linked-accounts', ['init_data' => $this->signed(), 'link_id' => $this->links[2]->public_id])->assertStatus(422);
        $this->callEndpoint('linked-accounts', [])->assertStatus(422);
    }

    public function test_double_disconnect_and_password_reconnect_cannot_reuse_old_selector(): void
    {
        $this->callEndpoint('disconnect-account')->assertOk();
        $this->callEndpoint('disconnect-account')->assertNotFound();
        app(TelegramAccountLinkService::class)->link('123', '2@example.com', 'test-password');
        $replacement = TelegramAccountLink::where('user_id', 2)->sole();
        $this->assertNotSame($this->links[2]->public_id, $replacement->public_id);
        $before = $replacement->getAttributes();
        $this->callEndpoint('disconnect-account')->assertNotFound();
        $this->assertSame($before, $replacement->fresh()->getAttributes());
        $this->assertNotNull(PersonalAccessToken::findToken($this->token));
        $this->callEndpoint('disconnect-account', ['init_data' => $this->signed(), 'link_id' => $replacement->public_id])->assertOk();
        app(TelegramAccountLinkService::class)->link('456', '2@example.com', 'test-password');
        $other = TelegramAccountLink::where('user_id', 2)->sole();
        $this->assertNotSame($replacement->public_id, $other->public_id);
        $this->assertSame($this->links[4]->telegram_identity_id, $other->telegram_identity_id);
        $this->callEndpoint('disconnect-account', ['init_data' => $this->signed(), 'link_id' => $other->public_id])->assertNotFound();
    }

    public function test_password_link_finishing_before_disconnect_is_removed(): void
    {
        app(TelegramAccountLinkService::class)->link('123', '2@example.com', 'test-password');
        $this->assertSame($this->links[2]->public_id, TelegramAccountLink::where('user_id', 2)->sole()->public_id);
        $this->callEndpoint('disconnect-account')->assertOk();
        $this->assertDatabaseMissing('telegram_account_links', ['user_id' => 2]);
    }

    public function test_disconnect_wins_after_switch_authentication_before_switch_transaction(): void
    {
        $ran = false;
        Event::listen(TokenAuthenticated::class, function ($event) use (&$ran) {
            if ($ran) {
                return;
            }
            $ran = true;
            app(TelegramAccountSessionService::class)->disconnectAccount(User::find(1), $event->token, '123', $this->links[2]->public_id, $this->signed());
        });
        $this->callEndpoint('switch-account')->assertForbidden()->assertJsonPath('code', 'telegram_account_selection_invalid');
        $this->assertDatabaseMissing('telegram_account_links', ['user_id' => 2]);
        $this->assertSame(0, User::find(2)->tokens()->count());
        $this->assertNotNull(PersonalAccessToken::findToken($this->token));
    }

    public function test_switch_wins_before_disconnect_with_another_current_device_token(): void
    {
        $switchToken = PersonalAccessToken::findToken($this->makeToken(1));
        $winner = null;
        Event::listen(TokenAuthenticated::class, function () use (&$winner, $switchToken) {
            if ($winner === null) {
                $winner = app(TelegramAccountSessionService::class)->switchAccount(User::find(1), $switchToken, '123', $this->links[2]->public_id);
            }
        });
        $this->callEndpoint('disconnect-account')->assertOk();
        $this->assertTrue($winner['switched']);
        $this->assertNull(PersonalAccessToken::findToken($winner['token']));
        $this->assertDatabaseMissing('telegram_account_links', ['user_id' => 2]);
        $this->assertNotNull(PersonalAccessToken::findToken($this->token));
    }

    public function test_switch_consuming_presented_token_prevents_disconnect(): void
    {
        $winner = null;
        Event::listen(TokenAuthenticated::class, function ($event) use (&$winner) {
            if ($winner === null) {
                $winner = app(TelegramAccountSessionService::class)->switchAccount(User::find(1), $event->token, '123', $this->links[2]->public_id);
            }
        });
        $this->callEndpoint('disconnect-account')->assertUnauthorized()->assertJsonPath('code', 'telegram_session_unavailable');
        $this->assertNotNull($this->links[2]->fresh());
        $this->assertNotNull(PersonalAccessToken::findToken($winner['token']));
    }

    public function test_token_expiry_and_launch_freshness_are_rechecked_after_authentication(): void
    {
        Event::listen(TokenAuthenticated::class, function ($event) {
            $event->token->forceFill(['expires_at' => now()->subSecond()])->save();
        });
        $this->callEndpoint('disconnect-account')->assertUnauthorized();
        $this->assertNotNull($this->links[2]->fresh());
    }

    public function test_launch_expiring_during_transaction_prevents_removal(): void
    {
        $ran = false;
        DB::listen(function ($query) use (&$ran) {
            if (! $ran && str_contains($query->sql, 'telegram_google_link_intents')) {
                $ran = true;
                Carbon::setTestNow(now()->addSeconds(301));
            }
        });
        $this->callEndpoint('disconnect-account')->assertUnauthorized()->assertJsonPath('code', 'telegram_session_unverified');
        $this->assertNotNull($this->links[2]->fresh());
        $this->assertNotNull(PersonalAccessToken::findToken($this->token));
    }

    public function test_revocation_failure_rolls_back_membership_tokens_and_intents(): void
    {
        $b = $this->makeToken(2);
        $intent = app(TelegramGoogleLinkService::class)->start('123')['intent'];
        $before = $this->snapshot();
        PersonalAccessToken::deleted(function () {
            throw new \RuntimeException('never expose bindings or token internals');
        });
        $this->callEndpoint('disconnect-account')->assertStatus(503)->assertExactJson(['code' => 'telegram_accounts_unavailable', 'message' => 'Unable to manage BBS accounts. Please try again.']);
        $this->assertSame($before, $this->snapshot());
        $this->assertNotNull(PersonalAccessToken::findToken($b));
        $this->assertSame('pending', $intent->fresh()->status);
    }

    private function completedGoogleIntent(string $subject = '123'): array
    {
        $proof = app(TelegramGoogleLinkService::class)->start($subject);
        DB::table('external_identities')->insertOrIgnore(['user_id' => 2, 'provider' => 'google', 'provider_subject' => 'google-two']);
        $proof['intent']->forceFill(['user_id' => 2, 'google_provider_subject' => 'google-two', 'status' => 'google_completed'])->save();

        return $proof;
    }

    public function test_live_google_intents_cancelled_but_consumed_expired_and_foreign_history_unchanged(): void
    {
        $google = app(TelegramGoogleLinkService::class);
        $pending = $google->start('123');
        $browser = $google->beginBrowser($pending['intent']->public_id);
        $completed = $this->completedGoogleIntent();
        $history = $this->completedGoogleIntent();
        $google->confirm($history['intent']->public_id, $history['secret'], '123');
        $expired = $google->start('123')['intent'];
        $expired->forceFill(['expires_at' => now()->subSecond()])->save();
        $foreign = $google->start('456')['intent'];
        $preserved = [$history['intent']->fresh(), $expired->fresh(), $foreign->fresh()];
        $snapshots = array_map(fn ($i) => $i->getAttributes(), $preserved);
        $this->callEndpoint('disconnect-account')->assertOk();
        foreach ([$pending, $completed] as $proof) {
            $this->assertSame('failed', $proof['intent']->fresh()->status);
            $this->assertSame(['status' => 'failed'], $google->status($proof['intent']->public_id, $proof['secret'], '123'));
            try {
                $google->confirm($proof['intent']->public_id, $proof['secret'], '123');
                $this->fail('Cancelled intent must not reconnect.');
            } catch (\DomainException $e) {
                $this->assertSame(409, $e->getCode());
            }
        }
        try {
            $google->browserAttempt($browser);
            $this->fail('Cancelled browser attempt must not complete.');
        } catch (\DomainException $e) {
            $this->assertSame(409, $e->getCode());
        }
        $this->assertSame($snapshots, array_map(fn ($i) => $i->fresh()->getAttributes(), $preserved));
        $this->assertDatabaseMissing('telegram_account_links', ['user_id' => 2]);
        $this->assertDatabaseHas('external_identities', ['provider' => 'google', 'user_id' => 2]);
        // Explicit new proof after removal is allowed and gets a new selector.
        $new = $this->completedGoogleIntent();
        $google->confirm($new['intent']->public_id, $new['secret'], '123');
        $this->assertNotSame($this->links[2]->public_id, TelegramAccountLink::where('user_id', 2)->sole()->public_id);
        $this->callEndpoint('disconnect-account')->assertNotFound();
    }

    public function test_completed_google_proof_for_another_account_remains_usable(): void
    {
        $google = app(TelegramGoogleLinkService::class);
        $proof = $google->start('123');
        DB::table('external_identities')->insert(['user_id' => 3, 'provider' => 'google', 'provider_subject' => 'google-three']);
        $proof['intent']->forceFill(['user_id' => 3, 'google_provider_subject' => 'google-three', 'status' => 'google_completed'])->save();
        $before = $proof['intent']->fresh()->getAttributes();
        $this->callEndpoint('disconnect-account')->assertOk();
        $this->assertSame($before, $proof['intent']->fresh()->getAttributes());
        $google->confirm($proof['intent']->public_id, $proof['secret'], '123');
        $this->assertSame('consumed', $proof['intent']->fresh()->status);
        $this->assertDatabaseMissing('telegram_account_links', ['user_id' => 2]);
        $this->assertNotNull($this->links[3]->fresh());
    }

    public function test_google_confirm_winning_after_authentication_is_then_removed(): void
    {
        $proof = $this->completedGoogleIntent();
        $ran = false;
        Event::listen(TokenAuthenticated::class, function () use ($proof, &$ran) {
            if (! $ran) {
                $ran = true;
                app(TelegramGoogleLinkService::class)->confirm($proof['intent']->public_id, $proof['secret'], '123');
            }
        });
        $this->callEndpoint('disconnect-account')->assertOk();
        $this->assertSame('consumed', $proof['intent']->fresh()->status);
        $this->assertDatabaseMissing('telegram_account_links', ['user_id' => 2]);
    }

    public function test_double_disconnect_after_both_requests_authenticated_removes_only_once(): void
    {
        $ran = false;
        Event::listen(TokenAuthenticated::class, function ($event) use (&$ran) {
            if (! $ran) {
                $ran = true;
                app(TelegramAccountSessionService::class)->disconnectAccount(User::find(1), $event->token, '123', $this->links[2]->public_id, $this->signed());
            }
        });
        $this->callEndpoint('disconnect-account')->assertNotFound();
        $this->assertSame(3, TelegramAccountLink::count());
        $this->assertNotNull(PersonalAccessToken::findToken($this->token));
    }

    public function test_removed_target_is_rechecked_under_lock(): void
    {
        $this->app->bind(TelegramMembershipService::class, fn () => new class extends TelegramMembershipService
        {
            public function findCustomerLinkByPublicIdForSubject(string $subject, string $selector, bool $lock = false): ?TelegramAccountLink
            {
                return $lock ? null : parent::findCustomerLinkByPublicIdForSubject($subject, $selector);
            }
        });
        $this->callEndpoint('disconnect-account')->assertNotFound();
        $this->assertNotNull(PersonalAccessToken::findToken($this->token));
        $this->assertSame(4, TelegramAccountLink::count());
    }

    public function test_intent_invalidation_failure_rolls_back_removal_and_all_revocations(): void
    {
        $b = $this->makeToken(2);
        $intent = app(TelegramGoogleLinkService::class)->start('123')['intent'];
        TelegramGoogleLinkIntent::updating(fn () => false);
        $this->callEndpoint('disconnect-account')->assertStatus(503);
        $this->assertNotNull($this->links[2]->fresh());
        $this->assertNotNull(PersonalAccessToken::findToken($b));
        $this->assertSame('pending', $intent->fresh()->status);
    }

    public function test_failed_authorization_does_not_cancel_live_google_intents(): void
    {
        $intent = app(TelegramGoogleLinkService::class)->start('123')['intent']->fresh();
        $before = $intent->getAttributes();
        $this->callEndpoint('disconnect-account', ['init_data' => $this->signed(), 'link_id' => $this->links[4]->public_id])->assertNotFound();
        $this->assertSame($before, $intent->fresh()->getAttributes());
    }

    #[DataProvider('actions')]
    public function test_expired_and_missing_bearer_are_rejected(string $action): void
    {
        $this->postJson('/api/telegram-mini-app/'.$action, ['init_data' => $this->signed()])->assertUnauthorized()->assertHeader('Cache-Control', 'no-store, private');
        PersonalAccessToken::findToken($this->token)->forceFill(['expires_at' => now()->subSecond()])->save();
        $this->callEndpoint($action)->assertUnauthorized()->assertHeader('Cache-Control', 'no-store, private');
        $this->assertSame(4, TelegramAccountLink::count());
    }
}
