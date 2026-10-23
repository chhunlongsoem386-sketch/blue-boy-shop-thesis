<?php

namespace Tests\Feature;

use App\Models\ExternalIdentity;
use App\Models\TelegramAccountLink;
use App\Models\TelegramGoogleLinkIntent;
use App\Models\TelegramIdentity;
use App\Models\User;
use App\Services\TelegramAccountLinkService;
use App\Services\TelegramMembershipWriter;
use Firebase\JWT\JWT;
use GuzzleHttp\Client;
use GuzzleHttp\Handler\MockHandler;
use GuzzleHttp\HandlerStack;
use GuzzleHttp\Psr7\Response;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Event;
use Illuminate\Support\Facades\Schema;
use Laravel\Socialite\Facades\Socialite;
use PHPUnit\Framework\Attributes\DataProvider;
use Tests\TestCase;

class TelegramGoogleLinkIntentTest extends TestCase
{
    private MockHandler $http;

    private static $privateKey;

    private static array $jwk;

    protected function setUp(): void
    {
        parent::setUp();
        $this->assertSame('sqlite', config('database.default'));
        $this->assertSame(':memory:', config('database.connections.sqlite.database'));
        config(['services.telegram.bot_token' => 'fake-telegram-token', 'services.telegram.mini_app_auth_max_age' => 300, 'services.telegram.google_link_ttl_seconds' => 900]);
        config(['session.driver' => 'array', 'services.google' => [
            'client_id' => 'test-client', 'client_secret' => 'test-secret',
            'redirect' => 'https://api.example.test/auth/google/callback',
            'frontend_url' => 'https://shop.example.test',
        ]]);
        foreach (['0001_01_01_000000_create_users_table', '2026_10_20_000000_add_is_active_to_users_table', '2026_04_22_084445_add_role_to_users_table', '2026_04_09_131325_create_personal_access_tokens_table', '2026_09_22_000001_create_external_identities_table', '2026_09_30_000000_create_telegram_google_link_intents_table', '2026_10_01_000000_create_telegram_identities_table', '2026_10_01_000001_create_telegram_account_links_table', '2026_10_01_000003_add_locale_to_telegram_google_link_intents_table'] as $migration) {
            (require database_path("migrations/{$migration}.php"))->up();
        }
        Schema::create('customers', function (Blueprint $table) {
            $table->id();
            $table->foreignId('user_id')->unique()->constrained();
            $table->timestamps();
        });
        if (! self::$privateKey) {
            self::$privateKey = openssl_pkey_new(['private_key_bits' => 2048, 'private_key_type' => OPENSSL_KEYTYPE_RSA]);
            $details = openssl_pkey_get_details(self::$privateKey);
            $encode = fn ($value) => rtrim(strtr(base64_encode($value), '+/', '-_'), '=');
            self::$jwk = ['kty' => 'RSA', 'alg' => 'RS256', 'kid' => 'test-key', 'n' => $encode($details['rsa']['n']), 'e' => $encode($details['rsa']['e'])];
        }
        $this->http = new MockHandler;
        $client = new Client(['handler' => HandlerStack::create($this->http)]);
        Socialite::shouldReceive('buildProvider')->andReturnUsing(function ($class, $config) use ($client) {
            return (new $class(request(), $config['client_id'], $config['client_secret'], $config['redirect']))->setHttpClient($client);
        });
    }

    private function queueIdentity(array $parameters, array $overrides = [], bool $invalidSignature = false): void
    {
        $claims = array_merge([
            'iss' => 'https://accounts.google.com', 'aud' => 'test-client',
            'sub' => '123456789', 'email' => 'customer@gmail.com', 'email_verified' => true,
            'name' => 'Google Customer', 'nonce' => $parameters['nonce'],
            'iat' => time() - 10, 'exp' => time() + 600,
        ], $overrides);
        $key = $invalidSignature ? openssl_pkey_new(['private_key_bits' => 2048, 'private_key_type' => OPENSSL_KEYTYPE_RSA]) : self::$privateKey;
        $jwt = JWT::encode($claims, $key, 'RS256', 'test-key');
        $this->http->append(
            new Response(200, [], json_encode(['access_token' => 'provider-token-test-only', 'id_token' => $jwt, 'token_type' => 'Bearer'])),
            new Response(200, [], json_encode(['sub' => $claims['sub']])),
            new Response(200, [], json_encode(['keys' => [self::$jwk]])),
        );
    }

    private function signed(string $subject = '123', ?int $date = null, ?string $language = null): string
    {
        $fields = ['auth_date' => (string) ($date ?? now()->timestamp), 'user' => json_encode(['id' => $subject, ...($language === null ? [] : ['language_code' => $language])])];
        $fields['hash'] = hash_hmac('sha256', 'auth_date='.$fields['auth_date']."\nuser=".$fields['user'], hash_hmac('sha256', 'fake-telegram-token', 'WebAppData', true));

        return http_build_query($fields, '', '&', PHP_QUERY_RFC3986);
    }

    private function intent(string $subject = '123', ?string $locale = null): array
    {
        return $this->postJson('/api/telegram-mini-app/google-link/start', ['init_data' => $this->signed($subject), ...($locale === null ? [] : ['locale' => $locale])])
            ->assertCreated()->assertHeader('Cache-Control', 'no-store, private')->json();
    }

    private function credentials(array $intent, string $subject = '123'): array
    {
        return ['init_data' => $this->signed($subject), 'challenge_id' => $intent['challenge_id'], 'challenge_secret' => $intent['challenge_secret']];
    }

    private function check(array $intent, string $subject = '123')
    {
        return $this->postJson('/api/telegram-mini-app/google-link/status', $this->credentials($intent, $subject));
    }

    private function confirm(array $intent, array $overrides = [])
    {
        return $this->postJson('/api/telegram-mini-app/google-link/confirm', array_replace($this->credentials($intent), $overrides));
    }

    private function begin(array $intent): array
    {
        $path = parse_url($intent['browser_start_url'], PHP_URL_PATH);
        $locale = TelegramGoogleLinkIntent::where('public_id', $intent['challenge_id'])->value('locale') ?? 'en';
        $this->get($path)->assertOk()->assertSee(__('telegram-google-link.continue_google', [], $locale))->assertDontSee($intent['challenge_secret']);
        $response = $this->post($path.'/start')->assertRedirect();
        parse_str(parse_url($response->headers->get('Location'), PHP_URL_QUERY), $parameters);
        $this->assertNotEmpty($parameters['state']);
        $this->assertNotEmpty($parameters['nonce']);
        $this->assertSame('S256', $parameters['code_challenge_method']);
        $this->assertNotEmpty($parameters['code_challenge']);
        $this->assertSame('https://api.example.test/auth/google/callback', $parameters['redirect_uri']);
        $this->assertStringNotContainsString($intent['challenge_secret'], $response->headers->get('Location'));

        return $parameters;
    }

    private function google(array $intent, array $claims = [])
    {
        $parameters = $this->begin($intent);
        $this->queueIdentity($parameters, $claims);

        return $this->get('/auth/google/callback?code=mock-code&state='.urlencode($parameters['state']));
    }

    private function customer(string $email = 'customer@gmail.com', string $role = 'customer', bool $verified = true): User
    {
        $user = User::create(['name' => 'Existing Customer', 'email' => $email, 'password' => 'existing-password', 'role' => $role]);
        $user->forceFill(['email_verified_at' => $verified ? now() : null])->save();

        return $user;
    }

    private function completed(): array
    {
        $intent = $this->intent();
        $this->google($intent)->assertOk()->assertSee('Google sign-in completed');

        return $intent;
    }

    private function noLogin(): void
    {
        $this->assertDatabaseCount('personal_access_tokens', 0);
        $this->assertGuest();
    }

    public function test_start_creates_only_a_minimal_hashed_short_lived_intent(): void
    {
        $intent = $this->intent();
        $this->assertSame(['challenge_id', 'challenge_secret', 'browser_start_url', 'expires_in'], array_keys($intent));
        $this->assertSame(900, $intent['expires_in']);
        $this->assertMatchesRegularExpression('/\A[a-f0-9]{64}\z/', $intent['challenge_id']);
        $this->assertNotSame($intent['challenge_id'], $intent['challenge_secret']);
        $this->assertSame('https://api.example.test/auth/google/telegram/'.$intent['challenge_id'], $intent['browser_start_url']);
        $row = TelegramGoogleLinkIntent::sole();
        $this->assertSame(hash('sha256', $intent['challenge_secret']), $row->secret_hash);
        $this->assertSame('telegram-link', $row->purpose);
        $this->assertSame('123', $row->telegram_provider_subject);
        $this->assertSame('pending', $row->status);
        $this->assertEqualsWithDelta(now()->addSeconds(900)->timestamp, $row->expires_at->timestamp, 1);
        $this->assertArrayNotHasKey('password', $row->getAttributes());
        $stored = json_encode($row->getAttributes());
        foreach ([$this->signed(), $intent['challenge_secret'], 'fake-telegram-token', 'existing-password', 'access_token', 'init_data'] as $secret) {
            $this->assertStringNotContainsString($secret, $stored);
        }
        $this->assertDatabaseCount('users', 0);
        $this->assertDatabaseCount('customers', 0);
        $this->assertDatabaseCount('external_identities', 0);
        $this->noLogin();
    }

    public function test_configured_three_hundred_second_ttl_is_used_for_new_intents(): void
    {
        config(['services.telegram.google_link_ttl_seconds' => 300]);

        $response = $this->postJson('/api/telegram-mini-app/google-link/start', ['init_data' => $this->signed()])
            ->assertCreated()->assertJsonPath('expires_in', 300);
        $intent = TelegramGoogleLinkIntent::where('public_id', $response->json('challenge_id'))->firstOrFail();

        $this->assertEqualsWithDelta(300, now()->diffInSeconds($intent->expires_at, false), 1);
    }

    public function test_updating_other_intent_fields_does_not_change_expiry(): void
    {
        $response = $this->intent();
        $intent = TelegramGoogleLinkIntent::where('public_id', $response['challenge_id'])->firstOrFail();
        $expiry = $intent->expires_at->timestamp;

        $intent->forceFill(['oauth_attempt_hash' => str_repeat('a', 64)])->save();

        $this->assertSame($expiry, $intent->fresh()->expires_at->timestamp);
    }

    public function test_invalid_stale_or_missing_signed_data_cannot_start_an_intent(): void
    {
        foreach (['invalid', $this->signed('123', now()->timestamp - 301), $this->signed().'x'] as $data) {
            $this->postJson('/api/telegram-mini-app/google-link/start', ['init_data' => $data])->assertUnauthorized();
        }
        $this->postJson('/api/telegram-mini-app/google-link/start', [])->assertStatus(422);
        $this->assertDatabaseCount('telegram_google_link_intents', 0);
        $this->noLogin();
    }

    public function test_missing_google_configuration_fails_without_creating_an_intent(): void
    {
        config(['services.google.client_secret' => null]);
        $this->postJson('/api/telegram-mini-app/google-link/start', ['init_data' => $this->signed()])->assertStatus(503);
        $this->assertDatabaseCount('telegram_google_link_intents', 0);
    }

    public function test_already_linked_telegram_can_start_another_intent_without_changing_links(): void
    {
        $user = $this->customer();
        ExternalIdentity::create(['provider' => 'telegram', 'provider_subject' => '123', 'user_id' => $user->id]);
        app(TelegramAccountLinkService::class)->link('123', $user->email, 'existing-password');
        $before = TelegramAccountLink::sole()->getAttributes();
        $this->postJson('/api/telegram-mini-app/google-link/start', ['init_data' => $this->signed()])->assertCreated();
        $this->assertSame($before, TelegramAccountLink::sole()->getAttributes());
        $this->assertDatabaseCount('telegram_google_link_intents', 1);
        $this->assertDatabaseCount('external_identities', 1);
    }

    public function test_pending_status_is_read_only_and_confirm_requires_google_completion(): void
    {
        $intent = $this->intent();
        $writes = [];
        DB::listen(function ($query) use (&$writes) {
            if (preg_match('/\A\s*(insert|update|delete)/i', $query->sql)) {
                $writes[] = $query->sql;
            }
        });
        $this->check($intent)->assertOk()->assertExactJson(['status' => 'pending'])->assertHeader('Cache-Control', 'no-store, private');
        $this->assertSame([], $writes);
        $this->confirm($intent)->assertStatus(409)->assertJsonPath('code', 'telegramGoogleNotReady');
        $this->assertDatabaseCount('external_identities', 0);
        $this->noLogin();
    }

    public function test_new_google_customer_is_verified_profiled_but_not_telegram_linked_or_logged_in(): void
    {
        $intent = $this->completed();
        $user = User::sole();
        $this->assertSame('customer', $user->role);
        $this->assertNotNull($user->email_verified_at);
        $this->assertNotEmpty($user->password);
        $this->assertDatabaseHas('customers', ['user_id' => $user->id]);
        $this->assertDatabaseHas('external_identities', ['provider' => 'google', 'provider_subject' => '123456789', 'user_id' => $user->id]);
        $this->assertDatabaseCount('external_identities', 1);
        $this->assertSame('google_completed', TelegramGoogleLinkIntent::sole()->status);
        $writes = [];
        DB::listen(function ($query) use (&$writes) {
            if (preg_match('/\A\s*(insert|update|delete)/i', $query->sql)) {
                $writes[] = $query->sql;
            }
        });
        $response = $this->check($intent)->assertOk()->assertExactJson(['status' => 'google_completed', 'account' => ['name' => 'Google Customer', 'email' => 'customer@gmail.com']]);
        $this->assertSame([], $writes);
        foreach (['user_id', 'role', 'subject', 'secret', 'token', 'hash', 'password'] as $field) {
            $this->assertStringNotContainsString($field, $response->getContent());
        }
        $this->noLogin();
    }

    public function test_workspace_customer_creation_preserves_the_existing_domain_rule(): void
    {
        $intent = $this->intent();
        $this->google($intent, ['email' => 'person@business.example', 'hd' => 'business.example'])->assertOk();
        $this->assertNotNull(User::sole()->email_verified_at);
        $this->assertDatabaseCount('customers', 1);
        $this->noLogin();
    }

    public function test_google_cannot_create_a_customer_for_an_arbitrary_third_party_mailbox(): void
    {
        $intent = $this->intent();
        $this->google($intent, ['email' => 'person@example.test'])->assertStatus(422);
        $this->assertDatabaseCount('users', 0);
        $this->check($intent)->assertOk()->assertExactJson(['status' => 'failed']);
        $this->noLogin();
    }

    public function test_existing_google_customer_resolves_by_subject_without_password_or_email_overwrite(): void
    {
        $user = $this->customer('renamed@example.test');
        ExternalIdentity::create(['provider' => 'google', 'provider_subject' => '123456789', 'user_id' => $user->id]);
        $intent = $this->completed();
        $this->assertSame($user->id, TelegramGoogleLinkIntent::sole()->user_id);
        $this->assertSame('renamed@example.test', $user->fresh()->email);
        $this->assertDatabaseCount('users', 1);
        $this->assertDatabaseCount('customers', 1);
        $this->check($intent)->assertJsonPath('account.email', 'renamed@example.test');
        $this->noLogin();
    }

    public function test_password_account_requires_explicit_existing_ownership_proof_in_browser(): void
    {
        $user = $this->customer();
        $intent = $this->intent();
        $this->google($intent)->assertOk()->assertSee('Confirm account ownership')->assertSee('name="_token"', false);
        $this->assertDatabaseCount('external_identities', 0);
        $this->check($intent)->assertExactJson(['status' => 'pending']);
        $this->post('/auth/google/telegram/complete', ['password' => 'wrong'])->assertStatus(422)->assertSee('Unable to verify this password');
        $this->assertSame(1, TelegramGoogleLinkIntent::sole()->password_attempts);
        $this->post('/auth/google/telegram/complete', ['password' => 'existing-password'])->assertOk()->assertSee('Google sign-in completed');
        $this->assertDatabaseHas('external_identities', ['provider' => 'google', 'user_id' => $user->id]);
        $this->assertDatabaseCount('external_identities', 1);
        $this->assertNull(session('telegram_google_proof'));
        $this->assertStringNotContainsString('existing-password', json_encode(session()->all()));
        $this->confirm($intent)->assertExactJson(['linked' => true]);
        $this->noLogin();
    }

    public function test_browser_password_attempts_are_bounded_and_cannot_overwrite_a_google_link(): void
    {
        $this->customer();
        $intent = $this->intent();
        $this->google($intent)->assertOk();
        for ($i = 0; $i < 5; $i++) {
            $this->post('/auth/google/telegram/complete', ['password' => 'wrong'])->assertStatus(422);
        }
        $this->post('/auth/google/telegram/complete', ['password' => 'existing-password'])->assertStatus(422);
        $this->assertSame('failed', TelegramGoogleLinkIntent::sole()->status);
        $this->assertDatabaseCount('external_identities', 0);
        $this->noLogin();
    }

    public function test_existing_different_google_mapping_cannot_be_replaced(): void
    {
        $user = $this->customer();
        ExternalIdentity::create(['provider' => 'google', 'provider_subject' => 'other-google', 'user_id' => $user->id]);
        $intent = $this->intent();
        $this->google($intent)->assertOk()->assertSee('Confirm account ownership');
        $this->post('/auth/google/telegram/complete', ['password' => 'existing-password'])->assertStatus(422);
        $this->assertSame('other-google', ExternalIdentity::sole()->provider_subject);
        $this->noLogin();
    }

    public function test_admin_staff_and_existing_unverified_customers_are_rejected_without_role_details(): void
    {
        foreach (['admin', 'staff', 'customer'] as $index => $role) {
            $user = $this->customer('role'.$index.'@gmail.com', $role, false);
            $subject = (string) (700 + $index);
            ExternalIdentity::create(['provider' => 'google', 'provider_subject' => $subject, 'user_id' => $user->id]);
            $intent = $this->intent((string) (800 + $index));
            $this->google($intent, ['sub' => $subject, 'email' => $user->email])->assertStatus(422)->assertDontSee($role);
            $this->assertNull($user->fresh()->email_verified_at);
            $this->check($intent, (string) (800 + $index))->assertExactJson(['status' => 'failed']);
        }
        $this->assertDatabaseCount('customers', 0);
        $this->assertSame(0, ExternalIdentity::where('provider', 'telegram')->count());
        $this->noLogin();
    }

    public function test_status_and_confirm_require_matching_subject_secret_and_valid_signature(): void
    {
        $intent = $this->completed();
        $this->check($intent, '999')->assertForbidden();
        $wrong = [...$intent, 'challenge_secret' => str_repeat('f', 64)];
        $this->check($wrong)->assertForbidden();
        $this->confirm($wrong)->assertForbidden();
        $this->confirm($intent, ['init_data' => $this->signed('999')])->assertForbidden();
        $stale = $this->signed('123', now()->timestamp - 301);
        $this->postJson('/api/telegram-mini-app/google-link/status', [...$this->credentials($intent), 'init_data' => $stale])->assertOk()->assertJsonPath('status', 'google_completed');
        $invalidSignature = str_replace('user=', 'user=x', $this->signed());
        $this->postJson('/api/telegram-mini-app/google-link/status', [...$this->credentials($intent), 'init_data' => $invalidSignature])->assertUnauthorized();
        $this->confirm($intent, ['init_data' => $invalidSignature])->assertUnauthorized();
        $this->assertDatabaseCount('external_identities', 1);
        $this->assertNull(TelegramGoogleLinkIntent::sole()->consumed_at);
        $this->noLogin();
    }

    public function test_stale_init_data_is_accepted_only_for_the_valid_existing_google_link_challenge(): void
    {
        $intent = $this->completed();
        $stale = $this->signed('123', now()->timestamp - 301);
        $this->postJson('/api/telegram-mini-app/google-link/status', [...$this->credentials($intent), 'init_data' => $stale])
            ->assertOk()->assertJsonPath('status', 'google_completed');
        $this->confirm($intent, ['init_data' => $stale])->assertOk()->assertExactJson(['linked' => true]);
        $this->confirm($intent)->assertStatus(409)->assertJsonPath('code', 'telegramGoogleConsumed');
    }

    public function test_confirm_links_once_consumes_and_rejects_replay_without_tokens(): void
    {
        $intent = $this->completed();
        $this->confirm($intent)->assertOk()->assertExactJson(['linked' => true])->assertHeader('Cache-Control', 'no-store, private');
        $row = TelegramGoogleLinkIntent::sole();
        $this->assertSame('consumed', $row->status);
        $shadow = TelegramAccountLink::sole();
        $this->assertSame($row->user_id, $shadow->user_id);
        $this->assertSame('123', $shadow->telegramIdentity->provider_subject);
        $this->assertNotNull($row->consumed_at);
        $this->assertSame(0, ExternalIdentity::where('provider', 'telegram')->count());
        $this->confirm($intent)->assertStatus(409)->assertJsonPath('code', 'telegramGoogleConsumed');
        $this->check($intent)->assertExactJson(['status' => 'consumed']);
        $this->assertDatabaseCount('external_identities', 1);
        $this->noLogin();
    }

    public function test_consume_failure_rolls_back_the_new_link_in_the_same_transaction(): void
    {
        $intent = $this->completed();
        Event::listen('eloquent.updating: '.TelegramGoogleLinkIntent::class, function ($intent) {
            if ($intent->status === 'consumed') {
                throw new \RuntimeException('private database failure');
            }
        });
        $this->confirm($intent)->assertStatus(503)->assertDontSee('private database failure');
        $this->assertSame('google_completed', TelegramGoogleLinkIntent::sole()->status);
        $this->assertNull(TelegramGoogleLinkIntent::sole()->consumed_at);
        $this->assertDatabaseCount('external_identities', 1);
        $this->assertSame(0, TelegramIdentity::count());
        $this->assertSame(0, TelegramAccountLink::count());
        $this->noLogin();
    }

    public function test_expiry_is_server_enforced_even_with_fresh_telegram_data_and_rows_retained(): void
    {
        $intent = $this->completed();
        $this->travel(901)->seconds();
        $before = TelegramGoogleLinkIntent::sole()->getAttributes();
        $this->check($intent)->assertExactJson(['status' => 'expired']);
        $this->confirm($intent)->assertStatus(410)->assertJsonPath('code', 'telegramGoogleExpired');
        $this->assertSame($before, TelegramGoogleLinkIntent::sole()->getAttributes());
        $this->assertDatabaseCount('external_identities', 1);
        $this->noLogin();
    }

    public function test_google_adds_second_account_and_freezes_legacy_without_switching(): void
    {
        $other = $this->customer('other@gmail.com');
        DB::table('customers')->insert(['user_id' => $other->id]);
        app(TelegramAccountLinkService::class)->link('123', $other->email, 'existing-password');
        ExternalIdentity::create(['provider' => 'telegram', 'provider_subject' => '123', 'user_id' => $other->id]);
        $legacy = ExternalIdentity::where('provider', 'telegram')->sole()->getAttributes();
        $first = TelegramAccountLink::sole()->getAttributes();
        $token = $other->createToken('telegram-mini-app', ['*'], now()->addDay());
        $tokenBefore = $token->accessToken->fresh()->getAttributes();
        $intent = $this->completed();
        $google = ExternalIdentity::where('provider', 'google')->sole()->getAttributes();
        $this->confirm($intent)->assertOk()->assertExactJson(['linked' => true]);
        $this->assertSame($first, TelegramAccountLink::where('user_id', $other->id)->sole()->getAttributes());
        $this->assertSame($legacy, ExternalIdentity::where('provider', 'telegram')->sole()->getAttributes());
        $this->assertSame($google, ExternalIdentity::where('provider', 'google')->sole()->getAttributes());
        $this->assertSame(2, TelegramAccountLink::count());
        $this->assertSame(1, TelegramIdentity::count());
        $this->assertSame($tokenBefore, $token->accessToken->fresh()->getAttributes());
        $this->assertDatabaseCount('personal_access_tokens', 1);
        $this->assertNotNull(TelegramGoogleLinkIntent::sole()->consumed_at);
        $memberships = TelegramAccountLink::orderBy('id')->get()->toJson();
        $again = $this->completed();
        $this->confirm($again)->assertOk();
        $this->assertSame($memberships, TelegramAccountLink::orderBy('id')->get()->toJson());
        $this->assertSame($legacy, ExternalIdentity::where('provider', 'telegram')->sole()->getAttributes());
        $this->assertSame($tokenBefore, $token->accessToken->fresh()->getAttributes());
        $this->assertDatabaseCount('personal_access_tokens', 1);
    }

    public function test_customer_conflict_does_not_replace_their_other_telegram_identity(): void
    {
        $intent = $this->completed();
        DB::transaction(fn () => app(TelegramMembershipWriter::class)->ensure('999', User::sole()->id));
        $this->confirm($intent)->assertStatus(409);
        $this->assertSame('999', TelegramAccountLink::sole()->telegramIdentity->provider_subject);
        $this->assertSame(0, ExternalIdentity::where('provider', 'telegram')->count());
        $this->assertNull(TelegramGoogleLinkIntent::sole()->consumed_at);
    }

    public function test_matching_existing_link_can_consume_without_duplicating_it(): void
    {
        $intent = $this->completed();
        DB::transaction(fn () => app(TelegramMembershipWriter::class)->ensure('123', User::sole()->id));
        $before = TelegramAccountLink::sole()->getAttributes();
        $this->confirm($intent)->assertOk()->assertExactJson(['linked' => true]);
        $this->assertDatabaseCount('external_identities', 1);
        $this->assertSame($before, TelegramAccountLink::sole()->getAttributes());
        $this->assertNotNull(TelegramGoogleLinkIntent::sole()->consumed_at);
        $this->assertSame(User::sole()->id, TelegramAccountLink::sole()->user_id);
        $this->assertSame('123', TelegramIdentity::sole()->provider_subject);
        $this->noLogin();
    }

    public function test_frontend_identity_fields_cannot_override_backend_resolution(): void
    {
        $this->postJson('/api/telegram-mini-app/google-link/start', ['init_data' => $this->signed(), 'user_id' => 1])->assertStatus(422);
        $intent = $this->completed();
        foreach (['status', 'confirm'] as $action) {
            $this->postJson('/api/telegram-mini-app/google-link/'.$action, [...$this->credentials($intent), 'customer_id' => 999])->assertStatus(422);
        }
        $this->assertDatabaseCount('external_identities', 1);
        $this->noLogin();
    }

    public function test_changed_google_mapping_or_account_state_is_rechecked_at_confirmation(): void
    {
        $intent = $this->completed();
        ExternalIdentity::where('provider', 'google')->update(['provider_subject' => 'different-google']);
        $this->check($intent)->assertExactJson(['status' => 'failed']);
        $this->confirm($intent)->assertForbidden();
        ExternalIdentity::where('provider', 'google')->update(['provider_subject' => '123456789']);
        User::query()->update(['role' => 'staff']);
        $this->confirm($intent)->assertForbidden();
        User::query()->update(['role' => 'customer', 'email_verified_at' => null]);
        $this->confirm($intent)->assertForbidden();
        $this->assertDatabaseCount('external_identities', 1);
        $this->noLogin();
    }

    public function test_wrong_purpose_is_not_a_link_credential(): void
    {
        $intent = $this->completed();
        TelegramGoogleLinkIntent::query()->update(['purpose' => 'website-login']);
        $this->check($intent)->assertForbidden();
        $this->confirm($intent)->assertForbidden();
        $this->assertDatabaseCount('external_identities', 1);
    }

    public function test_oauth_state_failure_and_callback_replay_never_link_or_create_accounts(): void
    {
        $intent = $this->intent();
        $parameters = $this->begin($intent);
        $this->get('/auth/google/callback?code=mock-code&state=wrong')->assertStatus(422);
        $this->get('/auth/google/callback?code=mock-code&state='.$parameters['state'])->assertStatus(422);
        $this->assertSame(0, $this->http->count());
        $this->assertDatabaseCount('users', 0);
        $this->check($intent)->assertExactJson(['status' => 'failed']);
        $this->noLogin();
    }

    public function test_invalid_google_nonce_does_not_record_a_resolved_user(): void
    {
        $intent = $this->intent();
        $this->google($intent, ['nonce' => 'attacker-nonce'])->assertStatus(422);
        $this->assertNull(TelegramGoogleLinkIntent::sole()->user_id);
        $this->assertDatabaseCount('users', 0);
    }

    public function test_expired_intent_cannot_complete_google_or_extend_its_deadline(): void
    {
        $intent = $this->intent();
        $parameters = $this->begin($intent);
        $this->travel(901)->seconds();
        $this->get('/auth/google/callback?code=mock-code&state='.$parameters['state'])->assertStatus(422);
        $this->assertSame(0, $this->http->count());
        $this->assertDatabaseCount('users', 0);
        $this->check($intent)->assertExactJson(['status' => 'expired']);
    }

    public function test_external_completion_requires_manual_return_without_confirming_or_exposing_secrets(): void
    {
        $intent = $this->intent();
        $response = $this->google($intent)->assertOk()->assertSee('Google sign-in completed')
            ->assertSee('Your Google account was verified successfully.')
            ->assertSee('Please switch back to the Blue Boy Shop Mini App in Telegram to finish connecting your account.')
            ->assertDontSee('<button', false)->assertDontSee('<a ', false)
            ->assertDontSee('t.me', false)->assertDontSee('http-equiv="refresh"', false)
            ->assertDontSee('Open Blue Boy Shop')->assertDontSee('Return to Telegram')
            ->assertDontSee('location.href', false)->assertDontSee('window.location', false)
            ->assertDontSee('Your account is connected')
            ->assertDontSee('account connected')->assertDontSee('Your account has been connected')
            ->assertDontSee('startapp', false)->assertDontSee('tg://', false)
            ->assertDontSee('<script', false)->assertDontSee('window.close', false)
            ->assertHeader('Cache-Control', 'no-store, private')->assertHeader('Referrer-Policy', 'no-referrer')
            ->assertHeader('X-Frame-Options', 'DENY')
            ->assertHeader('Content-Security-Policy', "default-src 'none'; style-src 'unsafe-inline'; form-action 'self' https://accounts.google.com; base-uri 'none'; frame-ancestors 'none'");
        foreach ([$intent['challenge_id'], $intent['challenge_secret'], 'provider-token-test-only', 'mock-code', 'user_id', 'auth-token', 'existing-password', 'test-secret', 'customer@gmail.com', 'challenge_secret', 'access_token', 'code='] as $secret) {
            $response->assertDontSee($secret);
        }
        preg_match_all('/href="([^"]+)"/', $response->getContent(), $links);
        $this->assertSame([], $links[1]);
        $this->assertSame(0, substr_count($response->getContent(), 'http-equiv="refresh"'));
        $this->assertSame(2, substr_count($response->getContent(), '<p>'));
        $this->assertSame('google_completed', TelegramGoogleLinkIntent::sole()->status);
        $this->assertDatabaseCount('telegram_account_links', 0);
        $this->assertNull(session('telegram_google_proof'));
        $this->assertNull(session('telegram_google_attempt'));
        $this->noLogin();
    }

    public function test_other_browser_states_keep_secure_forms_and_never_auto_return(): void
    {
        foreach (['start', 'password', 'failed', 'expired'] as $state) {
            $view = $this->view('auth.telegram-google-link', [
                'state' => $state, 'publicId' => str_repeat('a', 64), 'email' => 'customer@example.test',
            ])->assertDontSee('http-equiv="refresh"', false)
                ->assertDontSee('<script', false)->assertDontSee('window.close', false)
                ->assertDontSee('Check Status')->assertDontSee('Mini App already open');
            if ($state === 'start') {
                $view->assertSee('Continue with Google to connect your BBS account to Telegram.')
                    ->assertSee('Continue with Google')->assertSee('/auth/google/telegram/'.str_repeat('a', 64).'/start', false)
                    ->assertSee('method="post"', false)->assertSee('name="_token"', false)->assertDontSee('<a ', false);
            } elseif ($state === 'password') {
                $view->assertSee('Confirm account ownership')->assertSee('name="password"', false)
                    ->assertSee('/auth/google/telegram/complete', false)->assertSee('name="_token"', false);
            } else {
                $view->assertSee('href="https://t.me/minishopappcambo_bot/blueboyshop"', false)
                    ->assertDontSee('Google sign-in completed');
                if ($state === 'failed') $view->assertSee('Google sign-in could not be completed.')->assertSee('Try Again')->assertSee('Return to Telegram');
                else $view->assertSee('This connection request has expired.')->assertSee('Please return to Telegram and try again.')->assertSee('Open Blue Boy Shop');
            }
        }
    }

    public static function locales(): array
    {
        return [
            ['en', 'Google sign-in completed', 'Your Google account was verified successfully.'],
            ['km', 'ការចូលតាម Google បានបញ្ចប់។', 'គណនី Google របស់អ្នកត្រូវបានផ្ទៀងផ្ទាត់ដោយជោគជ័យ។'],
            ['zh', 'Google 登录已完成。', '您的 Google 账号已验证成功。'],
        ];
    }

    #[DataProvider('locales')]
    public function test_saved_locale_follows_browser_flow_and_keeps_manual_return(string $locale, string $completed, string $verified): void
    {
        $intent = $this->intent(locale: $locale);
        $this->assertSame($locale, TelegramGoogleLinkIntent::sole()->locale);
        $this->assertNull(parse_url($intent['browser_start_url'], PHP_URL_QUERY));
        $response = $this->google($intent)->assertOk()->assertSee('lang="'.$locale.'"', false)
            ->assertSee($completed)->assertSee($verified)
            ->assertDontSee('<a ', false)->assertDontSee('<button', false)
            ->assertDontSee('t.me', false)->assertDontSee('http-equiv="refresh"', false)
            ->assertSee(__('telegram-google-link.return_manual', [], $locale))
            ->assertDontSee('startapp', false)
            ->assertDontSee('<script', false)->assertDontSee('window.close', false);
        foreach ([$intent['challenge_secret'], $intent['challenge_id'], 'customer@gmail.com', 'provider-token-test-only'] as $secret) {
            $response->assertDontSee($secret);
        }
        if ($locale !== 'en') {
            $response->assertDontSee('Google sign-in completed')->assertDontSee('Open Blue Boy Shop');
        }
        $this->noLogin();
        $this->assertDatabaseCount('telegram_account_links', 0);
        $this->check($intent)->assertJsonPath('status', 'google_completed');
        $this->confirm($intent)->assertOk();
    }

    #[DataProvider('locales')]
    public function test_localized_password_error_expired_and_invalid_pages_keep_forms(string $locale): void
    {
        $this->customer();
        $intent = $this->intent(locale: $locale);
        $this->google($intent)->assertOk()->assertSee(__('telegram-google-link.password', [], $locale))
            ->assertSee('method="post"', false)->assertSee('name="_token"', false)
            ->assertSee('/auth/google/telegram/complete', false)->assertSee('name="password"', false);
        $this->post('/auth/google/telegram/complete', ['password' => 'wrong-password'])
            ->assertStatus(422)->assertSee(__('telegram-google-link.password_error', [], $locale));
        $this->post('/auth/google/telegram/complete', ['password' => 'existing-password'])
            ->assertOk()->assertSee(__('telegram-google-link.completed', [], $locale));
        $second = $this->intent('456', $locale);
        $path = parse_url($second['browser_start_url'], PHP_URL_PATH);
        $this->post($path.'/start', ['unknown' => 'value'])->assertStatus(422)
            ->assertSee(__('telegram-google-link.failed', [], $locale))->assertDontSee('http-equiv="refresh"', false);
        $this->travel(901)->seconds();
        $this->get($path)->assertStatus(410)->assertSee(__('telegram-google-link.expired', [], $locale))
            ->assertSee(__('telegram-google-link.open_shop', [], $locale))->assertDontSee('http-equiv="refresh"', false);
        $this->noLogin();
    }

    public static function invalidLocales(): array
    {
        return [['EN'], ['fr'], [''], [null], [['en']], ['en<script>']];
    }

    #[DataProvider('invalidLocales')]
    public function test_invalid_locale_cannot_create_intent(mixed $locale): void
    {
        $this->postJson('/api/telegram-mini-app/google-link/start', ['init_data' => $this->signed(), 'locale' => $locale])->assertStatus(422);
        $this->assertDatabaseCount('telegram_google_link_intents', 0);
    }

    public function test_locale_is_allowlisted_start_only_and_unknown_fields_still_rejected(): void
    {
        $this->postJson('/api/telegram-mini-app/google-link/start', ['init_data' => $this->signed(), 'locale' => 'en', 'other' => 'x'])->assertStatus(422);
        $this->assertDatabaseCount('telegram_google_link_intents', 0);
        $intent = $this->intent(locale: 'km');
        foreach (['status', 'confirm'] as $action) {
            $this->postJson('/api/telegram-mini-app/google-link/'.$action, [...$this->credentials($intent), 'locale' => 'zh'])->assertStatus(422);
        }
        $this->assertSame('km', TelegramGoogleLinkIntent::sole()->locale);
    }

    public function test_missing_locale_uses_verified_telegram_hint_then_app_fallback(): void
    {
        config(['app.locale' => 'en']);
        foreach (['km' => 'km', 'zh-Hant' => 'zh', 'en' => 'en', 'fr' => 'en'] as $hint => $expected) {
            $intent = $this->postJson('/api/telegram-mini-app/google-link/start', ['init_data' => $this->signed($hint === 'km' ? '123' : '456', language: $hint)])
                ->assertCreated()->json();
            $this->assertSame($expected, TelegramGoogleLinkIntent::where('public_id', $intent['challenge_id'])->value('locale'));
        }
        $intent = $this->postJson('/api/telegram-mini-app/google-link/start', ['init_data' => $this->signed(language: 'km'), 'locale' => 'zh'])->assertCreated()->json();
        $this->assertSame('zh', TelegramGoogleLinkIntent::where('public_id', $intent['challenge_id'])->value('locale'));
    }

    public function test_nullable_migration_preserves_legacy_intent_and_fallback_rendering(): void
    {
        $intent = $this->intent();
        $migration = require database_path('migrations/2026_10_01_000003_add_locale_to_telegram_google_link_intents_table.php');
        $migration->down();
        $before = TelegramGoogleLinkIntent::sole()->getAttributes();
        $migration->up();
        $after = TelegramGoogleLinkIntent::sole()->getAttributes();
        $this->assertNull($after['locale']);
        unset($after['locale']);
        $this->assertSame($before, $after);
        config(['app.locale' => 'en']);
        $this->google($intent)->assertOk()->assertSee('Google sign-in completed')->assertSee('Your Google account was verified successfully.');
        $this->noLogin();
        config(['app.locale' => 'km']);
        $this->get('/auth/google/telegram/'.str_repeat('f', 64))->assertStatus(410)
            ->assertSee(__('telegram-google-link.failed', [], 'km'));
    }

    public function test_browser_attempt_is_single_use_and_correlation_cannot_be_swapped(): void
    {
        $first = $this->intent();
        $second = $this->intent('456');
        $parameters = $this->begin($first);
        $attempt = session('telegram_google_attempt');
        $this->post(parse_url($first['browser_start_url'], PHP_URL_PATH).'/start')->assertStatus(422);
        // Restore the first session attempt but tamper its public ID: DB correlation must reject it.
        $this->withSession(['telegram_google_attempt' => [...$attempt, 'public_id' => $second['challenge_id']], 'telegram_google_flow' => true]);
        $this->get('/auth/google/callback?code=mock-code&state='.$parameters['state'])->assertStatus(422);
        $this->assertDatabaseCount('users', 0);
        $this->check($second, '456')->assertExactJson(['status' => 'pending']);
    }

    public function test_website_start_after_telegram_attempt_retains_the_website_token_flow(): void
    {
        $intent = $this->intent();
        $this->begin($intent);
        $verifier = str_repeat('a', 64);
        $response = $this->get('/auth/google/redirect?challenge='.hash('sha256', $verifier))->assertRedirect();
        parse_str(parse_url($response->headers->get('Location'), PHP_URL_QUERY), $parameters);
        $this->queueIdentity($parameters);
        $callback = $this->get('/auth/google/callback?code=mock&state='.$parameters['state'])->assertRedirect();
        parse_str(parse_url($callback->headers->get('Location'), PHP_URL_FRAGMENT), $fragment);
        $this->postJson('/api/auth/google/complete', ['handoff' => $fragment['handoff'], 'verifier' => $verifier])
            ->assertOk()->assertJsonStructure(['token', 'user']);
        $this->assertDatabaseHas('personal_access_tokens', ['name' => 'auth-token']);
        $this->assertDatabaseCount('personal_access_tokens', 1);
        $this->assertSame('pending', TelegramGoogleLinkIntent::sole()->status);
        $this->assertSame(0, ExternalIdentity::where('provider', 'telegram')->count());
    }

    public function test_intent_creation_and_status_are_rate_limited(): void
    {
        $first = $this->intent();
        for ($i = 0; $i < 4; $i++) {
            $this->intent((string) (900 + $i));
        }
        $this->postJson('/api/telegram-mini-app/google-link/start', ['init_data' => $this->signed()])->assertStatus(429);
        for ($i = 0; $i < 30; $i++) {
            $this->check($first)->assertOk();
        }
        $this->check($first)->assertStatus(429);
        $this->noLogin();
    }

    public function test_browser_start_and_password_completion_enforce_csrf_outside_test_bypass(): void
    {
        $intent = $this->intent();
        $this->app->instance('env', 'csrf-check');
        try {
            $this->post(parse_url($intent['browser_start_url'], PHP_URL_PATH).'/start')->assertStatus(419);
            $this->post('/auth/google/telegram/complete', ['password' => 'private'])->assertStatus(419);
        } finally {
            $this->app->instance('env', 'testing');
        }
        $this->assertNull(TelegramGoogleLinkIntent::sole()->oauth_attempt_hash);
        $this->assertDatabaseCount('users', 0);
        $this->noLogin();
    }

    public function test_missing_profile_or_deleted_user_cannot_be_confirmed(): void
    {
        $intent = $this->completed();
        DB::table('customers')->delete();
        $this->confirm($intent)->assertForbidden();
        User::sole()->delete();
        $this->confirm($intent)->assertForbidden();
        $this->check($intent)->assertExactJson(['status' => 'failed']);
        $this->assertNull(TelegramGoogleLinkIntent::sole()->user_id);
        $this->assertNull(TelegramGoogleLinkIntent::sole()->consumed_at);
        $this->noLogin();
    }

    public function test_google_recording_failure_rolls_back_account_and_profile_creation(): void
    {
        $intent = $this->intent();
        Event::listen('eloquent.updating: '.TelegramGoogleLinkIntent::class, function ($intent) {
            if ($intent->status === 'google_completed') {
                throw new \RuntimeException('private database failure');
            }
        });
        $this->google($intent)->assertStatus(422)->assertDontSee('private database failure');
        $this->assertDatabaseCount('users', 0);
        $this->assertDatabaseCount('customers', 0);
        $this->assertDatabaseCount('external_identities', 0);
        $this->check($intent)->assertExactJson(['status' => 'failed']);
        $this->noLogin();
    }

    public function test_cancel_and_provider_failure_are_safe_without_credentials_or_accounts(): void
    {
        $intent = $this->intent();
        $parameters = $this->begin($intent);
        $this->get('/auth/google/callback?error=access_denied&state='.$parameters['state'])->assertStatus(422);
        $this->check($intent)->assertExactJson(['status' => 'failed']);
        $second = $this->intent('456');
        $parameters = $this->begin($second);
        $this->http->append(new \RuntimeException('secret provider-token request URL'));
        $this->get('/auth/google/callback?code=mock&state='.$parameters['state'])->assertStatus(422)->assertDontSee('secret provider-token');
        $this->check($second, '456')->assertExactJson(['status' => 'failed']);
        $this->assertDatabaseCount('users', 0);
        $this->noLogin();
    }

    public function test_google_signature_and_verified_email_are_required_for_the_new_flow(): void
    {
        $intent = $this->intent();
        $parameters = $this->begin($intent);
        $this->queueIdentity($parameters, [], true);
        $this->get('/auth/google/callback?code=mock&state='.$parameters['state'])->assertStatus(422);
        $second = $this->intent('456');
        $this->google($second, ['email_verified' => false])->assertStatus(422);
        $this->assertDatabaseCount('users', 0);
        $this->assertDatabaseCount('external_identities', 0);
        $this->noLogin();
    }

    public function test_final_confirmation_is_rate_limited_and_missing_browser_proof_is_rejected(): void
    {
        $intent = $this->intent();
        for ($i = 0; $i < 5; $i++) {
            $this->confirm($intent)->assertStatus(409);
        }
        $this->confirm($intent)->assertStatus(429)->assertHeader('Cache-Control', 'no-store, private');
        $this->post('/auth/google/telegram/complete', ['password' => 'anything', 'user_id' => 999])->assertStatus(422);
        $this->assertDatabaseCount('external_identities', 0);
        $this->assertDatabaseCount('users', 0);
        $this->noLogin();
    }

    public function test_google_membership_conflict_keeps_intent_unconsumed(): void
    {
        $intent = $this->completed();
        $identity = TelegramIdentity::create(['provider_subject' => '999']);
        $link = $identity->accountLinks()->create(['user_id' => User::sole()->id])->fresh();
        $google = ExternalIdentity::where('provider', 'google')->sole()->getAttributes();
        $this->confirm($intent)->assertStatus(409)->assertJsonPath('code', 'telegramGoogleConflict');
        $this->assertSame(0, ExternalIdentity::where('provider', 'telegram')->count());
        $this->assertSame($google, ExternalIdentity::where('provider', 'google')->sole()->getAttributes());
        $this->assertSame($link->getAttributes(), TelegramAccountLink::sole()->getAttributes());
        $this->assertSame(1, TelegramIdentity::count());
        $this->assertSame('google_completed', TelegramGoogleLinkIntent::sole()->status);
        $this->assertNull(TelegramGoogleLinkIntent::sole()->consumed_at);
    }

    public function test_google_confirmation_reuses_existing_membership_selector(): void
    {
        $intent = $this->completed();
        $identity = TelegramIdentity::create(['provider_subject' => '123']);
        $link = $identity->accountLinks()->create(['user_id' => User::sole()->id])->fresh();
        $google = ExternalIdentity::where('provider', 'google')->sole()->getAttributes();
        $this->confirm($intent)->assertOk();
        $this->assertSame($link->getAttributes(), TelegramAccountLink::sole()->getAttributes());
        $this->assertSame($google, ExternalIdentity::where('provider', 'google')->sole()->getAttributes());
        $this->confirm($intent)->assertStatus(409)->assertJsonPath('code', 'telegramGoogleConsumed');
        $this->assertSame($link->public_id, TelegramAccountLink::sole()->public_id);
    }
}
