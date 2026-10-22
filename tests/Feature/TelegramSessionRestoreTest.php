<?php

namespace Tests\Feature;

use App\Models\TelegramAccountLink;
use App\Models\TelegramIdentity;
use App\Models\User;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Hash;
use Illuminate\Support\Facades\Schema;
use Laravel\Sanctum\PersonalAccessToken;
use Tests\TestCase;

class TelegramSessionRestoreTest extends TestCase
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

    public function test_stale_restore_without_new_token_and_strict_flows_reject(): void
    {
        $token = User::find(1)->createToken('test', ['*'], now()->addDay())->plainTextToken;
        $this->withToken($token)->postJson('/api/telegram-mini-app/restore-session', ['init_data' => $this->signed(-1200)])
            ->assertOk()->assertJsonPath('restored', true)->assertJsonPath('user.id', 1)->assertJsonMissingPath('token');
        $this->assertSame(1, PersonalAccessToken::count());
        foreach (['validate', 'link-status', 'login', 'link-existing'] as $route) {
            $this->postJson('/api/telegram-mini-app/'.$route, array_merge(['init_data' => $this->signed(-1200)], $route === 'link-existing' ? ['email' => 'customer@example.com', 'password' => 'password'] : []))->assertUnauthorized();
        }
    }

    public function test_missing_auth_rejected(): void
    {
        $this->postJson('/api/telegram-mini-app/restore-session', ['init_data' => $this->signed()])->assertUnauthorized();
    }

    public function test_signature_mismatch_roles_and_profile_rejected(): void
    {
        $user = User::find(1);
        $this->actingAs($user, 'sanctum')->postJson('/api/telegram-mini-app/restore-session', ['init_data' => $this->signed().'x'])->assertForbidden();
        TelegramIdentity::query()->update(['provider_subject' => '999']);
        $this->postJson('/api/telegram-mini-app/restore-session', ['init_data' => $this->signed()])->assertForbidden();
        foreach (['staff', 'admin'] as $role) {
            $user->role = $role;
            $this->actingAs($user, 'sanctum')->postJson('/api/telegram-mini-app/restore-session', ['init_data' => $this->signed()])->assertForbidden();
        }
    }

    public function test_fresh_restore_missing_profile_and_extra_identity_fields(): void
    {
        $this->actingAs(User::find(1), 'sanctum');
        $this->postJson('/api/telegram-mini-app/restore-session', ['init_data' => $this->signed()])->assertOk();
        $this->postJson('/api/telegram-mini-app/restore-session', ['init_data' => $this->signed(), 'user_id' => 1])->assertStatus(422);
        DB::table('customers')->delete();
        $this->postJson('/api/telegram-mini-app/restore-session', ['init_data' => $this->signed()])->assertForbidden();
        $this->assertSame(0, PersonalAccessToken::count());
    }

    private function addMembership(int $id, string $subject = '123'): TelegramAccountLink
    {
        DB::table('users')->insert(['id' => $id, 'name' => 'Customer '.$id, 'email' => $id.'@example.com', 'password' => 'unused', 'role' => 'customer', 'email_verified_at' => now()]);
        DB::table('customers')->insert(['user_id' => $id]);
        $identity = TelegramIdentity::firstOrCreate(['provider_subject' => $subject]);

        return TelegramAccountLink::create(['telegram_identity_id' => $identity->id, 'user_id' => $id]);
    }

    public function test_multiple_memberships_restore_only_the_existing_token_account(): void
    {
        $this->addMembership(2);
        $this->addMembership(3);
        $token = User::find(2)->createToken('telegram-mini-app', ['*'], now()->addDay())->plainTextToken;
        $before = DB::table('personal_access_tokens')->first();
        $this->withToken($token)->postJson('/api/telegram-mini-app/restore-session', ['init_data' => $this->signed(-3600)])
            ->assertOk()->assertExactJson(['restored' => true, 'user' => [
                'id' => 2, 'name' => 'Customer 2', 'email' => '2@example.com', 'role' => 'customer',
                'email_verified_at' => now()->toISOString(), 'profile_photo_url' => null,
            ]]);
        $this->assertSame(1, PersonalAccessToken::count());
        $after = DB::table('personal_access_tokens')->first();
        foreach (['id', 'tokenable_id', 'token', 'abilities', 'expires_at'] as $field) {
            $this->assertSame($before->$field, $after->$field);
        }
    }

    public function test_foreign_token_user_cannot_restore_against_another_telegram_subject(): void
    {
        $this->addMembership(2, '456');
        $token = User::find(2)->createToken('telegram-mini-app', ['*'], now()->addDay())->plainTextToken;
        $this->withToken($token)->postJson('/api/telegram-mini-app/restore-session', ['init_data' => $this->signed()])
            ->assertForbidden()->assertExactJson(['restored' => false, 'code' => 'telegram_account_mismatch']);
        $this->assertSame(1, PersonalAccessToken::count());
    }

    public function test_legacy_only_mapping_is_not_a_restore_fallback(): void
    {
        TelegramAccountLink::query()->delete();
        $this->actingAs(User::find(1), 'sanctum')->postJson('/api/telegram-mini-app/restore-session', ['init_data' => $this->signed()])
            ->assertForbidden()->assertExactJson(['restored' => false, 'code' => 'telegram_account_mismatch']);
        $this->assertSame(1, DB::table('external_identities')->count());
        $this->assertSame(0, PersonalAccessToken::count());
    }

    public function test_new_only_membership_restores_without_requiring_verified_email(): void
    {
        DB::table('external_identities')->delete();
        DB::table('users')->update(['email_verified_at' => null]);
        $this->actingAs(User::find(1), 'sanctum')->postJson('/api/telegram-mini-app/restore-session', ['init_data' => $this->signed(-1200)])
            ->assertOk()->assertJsonPath('user.id', 1)->assertJsonPath('user.email_verified_at', null)->assertJsonMissingPath('token');
        $this->assertSame(0, PersonalAccessToken::count());
    }
}
