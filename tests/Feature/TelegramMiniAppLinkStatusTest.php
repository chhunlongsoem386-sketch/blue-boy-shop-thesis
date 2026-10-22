<?php

namespace Tests\Feature;

use App\Models\TelegramAccountLink;
use App\Models\TelegramIdentity;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;
use Tests\TestCase;

class TelegramMiniAppLinkStatusTest extends TestCase
{
    protected function setUp(): void
    {
        parent::setUp();
        config(['services.telegram.bot_token' => 'fake-token', 'services.telegram.mini_app_auth_max_age' => 300]);
        Carbon::setTestNow(Carbon::createFromTimestamp(1800000000));
        // Isolated in-memory fixtures only. Omit constraints to exercise corrupt relationships.
        Schema::create('users', function (Blueprint $table) {
            $table->boolean('is_active')->default(true);
            $table->id();
            $table->string('name');
            $table->string('email');
            $table->string('role');
            $table->string('password');
        });
        Schema::create('external_identities', function (Blueprint $table) {
            $table->id();
            $table->unsignedBigInteger('user_id');
            $table->string('provider');
            $table->string('provider_subject');
        });
        (require database_path('migrations/2026_10_01_000000_create_telegram_identities_table.php'))->up();
        // Deliberately omit only the user FK to test an orphaned membership.
        Schema::create('telegram_account_links', function (Blueprint $table) {
            $table->id();
            $table->char('public_id', 64)->unique();
            $table->unsignedBigInteger('telegram_identity_id');
            $table->unsignedBigInteger('user_id')->unique();
            $table->timestamps();
        });
    }

    protected function tearDown(): void
    {
        Carbon::setTestNow();
        parent::tearDown();
    }

    private function signed(?string $user = '{"id":123}', int $date = 1800000000): string
    {
        $fields = ['auth_date' => (string) $date];
        if ($user !== null) {
            $fields['user'] = $user;
        }
        $check = implode("\n", array_map(fn ($key) => $key.'='.$fields[$key], array_keys($fields)));
        $fields['hash'] = hash_hmac('sha256', $check, hash_hmac('sha256', 'fake-token', 'WebAppData', true));

        return http_build_query($fields, '', '&', PHP_QUERY_RFC3986);
    }

    private function fixture(string $role = 'customer'): void
    {
        DB::table('users')->insert(['id' => 1, 'name' => 'Customer', 'email' => 'test@example.com', 'role' => $role, 'password' => 'secret-never-return']);
        DB::table('external_identities')->insert(['user_id' => 1, 'provider' => 'telegram', 'provider_subject' => '123']);
        $identity = TelegramIdentity::create(['provider_subject' => '123']);
        TelegramAccountLink::create(['telegram_identity_id' => $identity->id, 'user_id' => 1]);
    }

    private function check(string $raw)
    {
        DB::enableQueryLog();
        DB::flushQueryLog();
        $response = $this->postJson('/api/telegram-mini-app/link-status', ['init_data' => $raw, 'telegram_user_id' => '999']);
        foreach (DB::getQueryLog() as $query) {
            $this->assertMatchesRegularExpression('/^select\b/i', $query['query']);
        }
        DB::disableQueryLog();
        $this->assertGuest();

        return $response;
    }

    public function test_unlinked_and_other_provider_are_not_linked(): void
    {
        DB::table('external_identities')->insert(['user_id' => 99, 'provider' => 'google', 'provider_subject' => '123']);
        $this->check($this->signed())->assertOk()->assertExactJson(['valid' => true, 'linked' => false]);
    }

    public function test_customer_response_is_allowlisted_and_lookup_is_read_only(): void
    {
        $this->fixture();
        $this->check($this->signed())->assertOk()->assertExactJson([
            'valid' => true, 'linked' => true, 'account' => ['name' => 'Customer', 'email' => 'test@example.com'],
            'accounts' => [['link_id' => TelegramAccountLink::first()->public_id, 'name' => 'Customer', 'email' => 'test@example.com']],
            'requires_account_selection' => false,
        ])->assertHeader('Cache-Control', 'no-store, private');
    }

    public function test_admin_staff_and_missing_user_are_rejected(): void
    {
        $this->fixture('admin');
        foreach (['admin', 'staff'] as $role) {
            DB::table('users')->where('id', 1)->update(['role' => $role]);
            $this->check($this->signed())->assertForbidden()->assertExactJson(['valid' => false, 'message' => 'Telegram account check failed.']);
        }
        DB::table('users')->delete();
        $this->check($this->signed())->assertForbidden()->assertExactJson(['valid' => false, 'message' => 'Telegram account check failed.']);
    }

    public function test_legacy_relationships_do_not_override_new_authority(): void
    {
        $this->fixture();
        DB::table('external_identities')->insert(['user_id' => 1, 'provider' => 'telegram', 'provider_subject' => '456']);
        $this->check($this->signed())->assertOk()->assertJsonPath('linked', true);
        $this->assertSame(2, DB::table('external_identities')->count());
    }

    public function test_invalid_stale_missing_user_and_raw_whitespace_fail(): void
    {
        foreach (['bad', $this->signed(null), $this->signed('{"id":123}', 1799999699), $this->signed().' ', str_replace('123', '456', $this->signed())] as $raw) {
            $this->check($raw)->assertUnauthorized()->assertExactJson(['valid' => false, 'message' => 'Telegram account check failed.']);
        }
        $this->postJson('/api/telegram-mini-app/link-status', ['telegram_user_id' => '123'])->assertStatus(422);
    }

    public function test_legacy_only_is_unlinked_and_new_only_is_linked(): void
    {
        $this->fixture();
        TelegramAccountLink::query()->delete();
        $this->check($this->signed())->assertExactJson(['valid' => true, 'linked' => false]);
        DB::table('external_identities')->delete();
        TelegramAccountLink::create(['telegram_identity_id' => TelegramIdentity::first()->id, 'user_id' => 1]);
        // No verified-email column or customer profile table exists in this fixture.
        $this->check($this->signed())->assertOk()->assertJsonPath('linked', true);
    }

    public function test_multiple_customer_links_are_safe_deterministic_and_subject_scoped(): void
    {
        $this->fixture();
        $first = TelegramAccountLink::first();
        foreach ([2, 3, 4] as $id) {
            DB::table('users')->insert(['id' => $id, 'name' => 'Customer '.$id, 'email' => $id.'@example.com', 'role' => 'customer', 'password' => 'secret']);
        }
        $second = TelegramAccountLink::create(['telegram_identity_id' => $first->telegram_identity_id, 'user_id' => 2]);
        $third = TelegramAccountLink::create(['telegram_identity_id' => $first->telegram_identity_id, 'user_id' => 3]);
        $other = TelegramIdentity::create(['provider_subject' => '456']);
        TelegramAccountLink::create(['telegram_identity_id' => $other->id, 'user_id' => 4]);
        $this->check($this->signed())->assertOk()->assertExactJson([
            'valid' => true, 'linked' => true, 'requires_account_selection' => true,
            'accounts' => [
                ['link_id' => $first->public_id, 'name' => 'Customer', 'email' => 'test@example.com'],
                ['link_id' => $second->public_id, 'name' => 'Customer 2', 'email' => '2@example.com'],
                ['link_id' => $third->public_id, 'name' => 'Customer 3', 'email' => '3@example.com'],
            ],
        ])->assertJsonMissingPath('account');
    }
}
