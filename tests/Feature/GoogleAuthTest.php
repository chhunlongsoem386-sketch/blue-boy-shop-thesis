<?php

namespace Tests\Feature;

use App\Models\ExternalIdentity;
use App\Models\User;
use Firebase\JWT\JWT;
use GuzzleHttp\Client;
use GuzzleHttp\Handler\MockHandler;
use GuzzleHttp\HandlerStack;
use GuzzleHttp\Psr7\Response;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Hash;
use Illuminate\Support\Facades\Schema;
use Laravel\Socialite\Facades\Socialite;
use Tests\TestCase;

class GoogleAuthTest extends TestCase
{
    private MockHandler $http;

    private static $privateKey;

    private static array $jwk;

    protected function setUp(): void
    {
        parent::setUp();
        $this->assertSame('sqlite', config('database.default'));
        $this->assertSame(':memory:', config('database.connections.sqlite.database'));
        config(['session.driver' => 'array', 'services.google' => [
            'client_id' => 'test-client', 'client_secret' => 'test-secret',
            'redirect' => 'https://api.example.test/auth/google/callback',
            'frontend_url' => 'https://shop.example.test',
        ]]);
        foreach (['0001_01_01_000000_create_users_table', '2026_10_20_000000_add_is_active_to_users_table', '2026_04_22_084445_add_role_to_users_table', '2026_04_09_131325_create_personal_access_tokens_table', '2026_09_22_000001_create_external_identities_table'] as $migration) {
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

    private function start(): array
    {
        $verifier = str_repeat('a', 64);
        $response = $this->get('/auth/google/redirect?challenge='.hash('sha256', $verifier))->assertRedirect();
        parse_str(parse_url($response->headers->get('Location'), PHP_URL_QUERY), $parameters);
        $this->assertNotEmpty($parameters['state']);
        $this->assertNotEmpty($parameters['nonce']);
        $this->assertSame('S256', $parameters['code_challenge_method']);
        $this->assertNotEmpty($parameters['code_challenge']);

        return [$verifier, $parameters];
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

    private function handoff(array $overrides = []): array
    {
        [$verifier, $parameters] = $this->start();
        $this->queueIdentity($parameters, $overrides);
        $response = $this->get('/auth/google/callback?code=test-code&state='.urlencode($parameters['state']))->assertRedirect();
        $url = $response->headers->get('Location');
        $this->assertStringStartsWith('https://shop.example.test/auth/google/complete#handoff=', $url);
        $this->assertStringNotContainsString('provider-token', $url);
        parse_str(parse_url($url, PHP_URL_FRAGMENT), $fragment);

        return ['verifier' => $verifier, 'handoff' => $fragment['handoff']];
    }

    private function customer(string $role = 'customer'): User
    {
        return User::create(['name' => 'Existing Customer', 'email' => 'customer@gmail.com', 'password' => 'existing-password', 'role' => $role]);
    }

    public function test_configuration_exposes_only_the_public_backend_redirect_address(): void
    {
        $this->getJson('/api/auth/google/config')->assertOk()->assertExactJson([
            'redirect_url' => 'https://api.example.test/auth/google/redirect',
        ]);
        config(['services.google.client_secret' => null]);
        $this->getJson('/api/auth/google/config')->assertStatus(503)->assertExactJson(['code' => 'googleUnavailable']);
    }

    public function test_oauth_cookie_is_host_only_secure_http_only_and_lax_on_https(): void
    {
        $response = $this->get('https://api.example.test/auth/google/redirect?challenge='.str_repeat('a', 64))->assertRedirect();
        $cookies = collect($response->headers->getCookies())->keyBy(fn ($cookie) => $cookie->getName());
        $cookie = $cookies->get('bbs_google_oauth');
        $this->assertNotNull($cookie);
        $this->assertTrue($cookie->isSecure());
        $this->assertTrue($cookie->isHttpOnly());
        $this->assertSame('lax', $cookie->getSameSite());
        $this->assertNull($cookie->getDomain());
    }

    public function test_customer_google_endpoints_are_rate_limited(): void
    {
        for ($i = 0; $i < 15; $i++) {
            $this->postJson('/api/auth/google/complete', [])->assertStatus(422);
        }
        $this->postJson('/api/auth/google/complete', [])->assertStatus(429)->assertJsonPath('code', 'googleBusy');
    }

    public function test_google_cancel_does_not_create_an_account(): void
    {
        [, $parameters] = $this->start();
        $this->get('/auth/google/callback?error=access_denied&state='.$parameters['state'])->assertRedirect('https://shop.example.test/auth/google/complete#error=googleRestart');
        $this->assertDatabaseCount('users', 0);
        $this->assertDatabaseCount('personal_access_tokens', 0);
    }

    public function test_verified_new_customer_is_created_only_at_completion_and_handoff_is_single_use(): void
    {
        $handoff = $this->handoff();
        $this->assertDatabaseCount('users', 0);
        $response = $this->postJson('/api/auth/google/complete', $handoff)->assertOk()->assertJsonPath('user.role', 'customer')->assertJsonStructure(['token', 'user']);
        $user = User::firstOrFail();
        $this->assertNotNull($user->email_verified_at);
        $this->assertNotEmpty($user->password);
        $this->assertDatabaseCount('customers', 1);
        $this->assertDatabaseHas('external_identities', ['user_id' => $user->id, 'provider_subject' => '123456789']);
        $this->assertArrayNotHasKey('password', $response->json('user'));
        $this->assertStringNotContainsString('provider-token', $response->getContent());
        $this->postJson('/api/auth/google/complete', $handoff)->assertStatus(422)->assertJsonPath('code', 'googleRestart');
        $this->assertDatabaseCount('users', 1);
        $this->assertDatabaseCount('personal_access_tokens', 1);
    }

    public function test_existing_email_requires_explicit_link_and_password_without_overwriting_profile(): void
    {
        $user = $this->customer();
        $before = $user->fresh()->getAttributes();
        $handoff = $this->handoff();
        $this->postJson('/api/auth/google/complete', $handoff)->assertOk()->assertJsonPath('status', 'link_required');
        $this->assertDatabaseCount('external_identities', 0);
        $this->assertDatabaseCount('personal_access_tokens', 0);
        $this->postJson('/api/auth/google/complete', [...$handoff, 'link' => true, 'password' => 'wrong'])->assertStatus(422)->assertJsonPath('code', 'googleLinkPasswordInvalid');
        $this->postJson('/api/auth/google/complete', [...$handoff, 'link' => true, 'password' => 'existing-password'])->assertOk()->assertJsonPath('user.id', $user->id);
        $this->assertSame($before, $user->fresh()->getAttributes());
        $this->assertDatabaseCount('users', 1);
        $this->assertDatabaseCount('customers', 1);
    }

    public function test_google_subject_not_email_identifies_returning_customer(): void
    {
        $user = $this->customer();
        ExternalIdentity::create(['user_id' => $user->id, 'provider' => 'google', 'provider_subject' => '123456789']);
        $this->postJson('/api/auth/google/complete', $this->handoff(['email' => 'changed@gmail.com']))->assertOk()->assertJsonPath('user.id', $user->id)->assertJsonPath('user.email', 'customer@gmail.com');
        $this->assertDatabaseCount('users', 1);
    }

    public function test_linked_google_login_after_verified_bbs_email_change(): void
    {
        foreach (['2026_09_21_000000_add_profile_photo_to_users_table.php','2026_04_09_094353_create_password_otps_table.php','2026_04_10_095128_add_attempts_to_password_otps_table.php','2026_09_22_000002_create_account_email_change_challenges_table.php'] as $file) (require database_path('migrations/'.$file))->up();
        \Illuminate\Support\Facades\Mail::fake();
        $user = $this->customer();
        $identity = ExternalIdentity::create(['user_id'=>$user->id,'provider'=>'google','provider_subject'=>'123456789']);
        $token = $user->createToken('current')->plainTextToken;
        $start = $this->withToken($token)->postJson('/api/me/email-change/start',['current_password'=>'existing-password','new_email'=>'changed@example.test'])->assertStatus(202);
        $code = \Illuminate\Support\Facades\Mail::sent(\App\Mail\AccountEmailChangeVerification::class)->last()->code;
        app('auth')->forgetGuards();
        $this->withToken($token)->postJson('/api/me/email-change/verify',['challenge_token'=>$start->json('challenge_token'),'code'=>$code])->assertOk();
        app('auth')->shouldUse('web'); app('auth')->forgetGuards();
        $this->withHeaders(['Authorization'=>''])->postJson('/api/auth/google/complete',$this->handoff())->assertOk()->assertJsonPath('user.id',$user->id)->assertJsonPath('user.email','changed@example.test');
        $this->assertSame($user->id,$identity->fresh()->user_id);
        $this->assertSame('123456789',$identity->fresh()->provider_subject);
        $this->assertDatabaseCount('users',1);
        $this->assertDatabaseCount('external_identities',1);
    }

    public function test_inactive_customer_cannot_receive_google_token(): void
    {
        $user = $this->customer();
        $user->is_active = false;
        $user->save();
        ExternalIdentity::create(['user_id' => $user->id, 'provider' => 'google', 'provider_subject' => '123456789']);
        $this->postJson('/api/auth/google/complete', $this->handoff())->assertStatus(422)->assertJsonPath('code', 'googleFailed');
        $this->assertDatabaseCount('personal_access_tokens', 0);
        $this->assertFalse($user->fresh()->is_active);
    }

    public function test_non_customer_roles_are_never_linked_or_logged_in(): void
    {
        foreach (['admin', 'staff', 'user'] as $role) {
            $user = $this->customer($role);
            $handoff = $this->handoff();
            $this->postJson('/api/auth/google/complete', $handoff)->assertStatus(422)->assertJsonPath('code', 'googleCustomerOnly');
            $this->assertSame($role, $user->fresh()->role);
            $this->assertDatabaseCount('external_identities', 0);
            $this->assertDatabaseCount('personal_access_tokens', 0);
            $user->delete();
        }
    }

    public function test_linked_user_promoted_to_staff_cannot_use_google(): void
    {
        $user = $this->customer('staff');
        ExternalIdentity::create(['user_id' => $user->id, 'provider' => 'google', 'provider_subject' => '123456789']);
        $this->postJson('/api/auth/google/complete', $this->handoff())->assertStatus(422)->assertJsonPath('code', 'googleCustomerOnly');
        $this->assertDatabaseCount('personal_access_tokens', 0);
    }

    public function test_callback_rejects_wrong_state_and_replay_before_google_exchange(): void
    {
        [, $parameters] = $this->start();
        $this->get('/auth/google/callback?code=test&state=wrong')->assertRedirect('https://shop.example.test/auth/google/complete#error=googleFailed');
        $this->get('/auth/google/callback?code=test&state='.$parameters['state'])->assertRedirect('https://shop.example.test/auth/google/complete#error=googleRestart');
        $this->assertDatabaseCount('users', 0);
    }

    public function test_invalid_oidc_claims_and_signature_are_rejected(): void
    {
        foreach ([['aud' => 'other-app'], ['iss' => 'https://attacker.test'], ['exp' => time() - 60], ['nonce' => 'wrong'], ['email_verified' => false], ['email' => ''], ['sub' => '']] as $claims) {
            [, $parameters] = $this->start();
            $this->queueIdentity($parameters, $claims);
            $response = $this->get('/auth/google/callback?code=test&state='.$parameters['state'])->assertRedirect();
            $this->assertStringContainsString('#error=', $response->headers->get('Location'));
        }
        $this->travel(61)->seconds();
        [, $parameters] = $this->start();
        $this->queueIdentity($parameters, [], true);
        $this->get('/auth/google/callback?code=test&state='.$parameters['state'])->assertRedirect('https://shop.example.test/auth/google/complete#error=googleFailed');
        $this->assertDatabaseCount('users', 0);
    }

    public function test_handoff_is_browser_bound_and_expires(): void
    {
        $handoff = $this->handoff();
        $this->postJson('/api/auth/google/complete', [...$handoff, 'verifier' => str_repeat('b', 64)])->assertStatus(422);
        $this->travel(181)->seconds();
        $this->postJson('/api/auth/google/complete', $handoff)->assertStatus(422);
        $this->assertDatabaseCount('users', 0);
    }

    public function test_registration_race_requires_link_instead_of_overwriting_existing_account(): void
    {
        $handoff = $this->handoff();
        $user = $this->customer();
        $this->postJson('/api/auth/google/complete', $handoff)->assertOk()->assertJsonPath('status', 'link_required');
        $this->assertTrue(Hash::check('existing-password', $user->fresh()->password));
        $this->assertDatabaseCount('users', 1);
    }

    public function test_untrusted_third_party_mailbox_requires_existing_email_flow(): void
    {
        $this->postJson('/api/auth/google/complete', $this->handoff(['email' => 'person@example.test']))->assertStatus(422)->assertJsonPath('code', 'googleEmailRequired');
        $this->assertDatabaseCount('users', 0);
    }

    public function test_link_attempt_budget_and_identity_conflict(): void
    {
        $user = $this->customer();
        $handoff = $this->handoff();
        for ($i = 0; $i < 5; $i++) {
            $this->postJson('/api/auth/google/complete', [...$handoff, 'link' => true, 'password' => 'wrong'])->assertStatus(422);
        }
        $this->postJson('/api/auth/google/complete', [...$handoff, 'link' => true, 'password' => 'existing-password'])->assertStatus(429);
        $this->assertDatabaseCount('external_identities', 0);
        ExternalIdentity::create(['user_id' => $user->id, 'provider' => 'google', 'provider_subject' => '999']);
        $this->postJson('/api/auth/google/complete', [...$this->handoff(), 'link' => true, 'password' => 'existing-password'])->assertStatus(422)->assertJsonPath('code', 'googleLinkConflict');
    }
}
