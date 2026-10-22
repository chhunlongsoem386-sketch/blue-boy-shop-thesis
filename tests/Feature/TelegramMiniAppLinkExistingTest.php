<?php

namespace Tests\Feature;

use App\Models\TelegramAccountLink;
use App\Models\TelegramIdentity;
use App\Services\TelegramMembershipService;
use App\Services\TelegramMembershipWriter;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Database\UniqueConstraintViolationException;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Event;
use Illuminate\Support\Facades\Hash;
use Illuminate\Support\Facades\RateLimiter;
use Illuminate\Support\Facades\Schema;
use PHPUnit\Framework\Attributes\DataProvider;
use Tests\TestCase;

class TelegramMiniAppLinkExistingTest extends TestCase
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
            $t->string('email')->unique();
            $t->string('password');
            $t->string('role');
            $t->timestamp('email_verified_at')->nullable();
        });
        (require base_path('database/migrations/2026_09_22_000001_create_external_identities_table.php'))->up();
        Schema::create('personal_access_tokens', function (Blueprint $t) {
            $t->id();
        });
        Schema::create('customers', function (Blueprint $t) {
            $t->id();
            $t->foreignId('user_id')->unique()->constrained();
        });
        foreach (['2026_10_01_000000_create_telegram_identities_table', '2026_10_01_000001_create_telegram_account_links_table'] as $migration) {
            (require database_path('migrations/'.$migration.'.php'))->up();
        }
        DB::table('users')->insert(['id' => 1, 'name' => 'Customer', 'email' => 'customer@example.com', 'password' => Hash::make('correct-password'), 'role' => 'customer', 'email_verified_at' => now()]);
        DB::table('customers')->insert(['user_id' => 1]);
    }

    protected function tearDown(): void
    {
        Carbon::setTestNow();
        parent::tearDown();
    }

    private function signed(string $id = '123'): string
    {
        $fields = ['auth_date' => (string) now()->timestamp, 'user' => json_encode(['id' => $id])];
        $check = 'auth_date='.$fields['auth_date']."\nuser=".$fields['user'];
        $fields['hash'] = hash_hmac('sha256', $check, hash_hmac('sha256', 'fake-token', 'WebAppData', true));

        return http_build_query($fields, '', '&', PHP_QUERY_RFC3986);
    }

    private function requestLink(array $overrides = [])
    {
        return $this->postJson('/api/telegram-mini-app/link-existing', array_replace([
            'init_data' => $this->signed(), 'email' => 'customer@example.com', 'password' => 'correct-password',
        ], $overrides));
    }

    private function mapping(string $id = '123', int $user = 1): void
    {
        DB::table('external_identities')->insert(['user_id' => $user, 'provider' => 'telegram', 'provider_subject' => $id]);
    }

    public function test_link_is_minimal_idempotent_and_does_not_log_in(): void
    {
        for ($i = 0; $i < 2; $i++) {
            $this->requestLink(['email' => ' customer@example.com ', 'telegram_user_id' => '999'])
                ->assertOk()->assertExactJson(['linked' => true])->assertHeader('Cache-Control', 'no-store, private');
        }
        $this->assertSame(0, DB::table('external_identities')->count());
        $this->assertSame(1, TelegramAccountLink::sole()->user_id);
        $this->assertSame('123', TelegramIdentity::sole()->provider_subject);
        $this->assertSame(1, DB::table('users')->count());
        $this->assertSame(1, DB::table('customers')->count());
        $this->assertSame(0, DB::table('personal_access_tokens')->count());
        $this->assertGuest();
    }

    public function test_wrong_password_and_unknown_email_have_identical_errors(): void
    {
        foreach ([['password' => 'wrong'], ['email' => 'unknown@example.com']] as $input) {
            $this->requestLink($input)->assertUnauthorized()->assertExactJson(['message' => 'Invalid email or password.']);
        }
        $this->assertSame(0, DB::table('external_identities')->count());
    }

    public function test_roles_are_checked_only_after_password(): void
    {
        foreach (['admin', 'staff'] as $role) {
            DB::table('users')->where('id', 1)->update(['role' => $role]);
            $this->requestLink(['password' => 'wrong'])->assertUnauthorized()->assertExactJson(['message' => 'Invalid email or password.']);
            $this->requestLink()->assertForbidden()->assertExactJson(['message' => 'A customer account is required.']);
        }
        $this->assertSame(0, DB::table('external_identities')->count());
    }

    public function test_invalid_telegram_is_rejected_before_credentials(): void
    {
        Hash::shouldReceive('check')->never();
        $this->requestLink(['init_data' => 'bad'])->assertUnauthorized()->assertExactJson(['message' => 'Telegram session could not be verified. Reopen the Mini App.']);
        $this->assertSame(0, DB::table('external_identities')->count());
    }

    public function test_target_conflict_preserves_membership_and_other_customer_can_be_added(): void
    {
        $identity = TelegramIdentity::create(['provider_subject' => '456']);
        $link = $identity->accountLinks()->create(['user_id' => 1])->fresh();
        $this->mapping('456');
        $legacy = DB::table('external_identities')->get()->toJson();
        $this->requestLink()->assertStatus(409)->assertExactJson(['message' => 'This BBS account is already linked to another Telegram account.']);
        DB::table('users')->insert(['id' => 2, 'name' => 'Other', 'email' => 'other@example.com', 'password' => Hash::make('correct-password'), 'role' => 'customer']);
        $this->requestLink(['init_data' => $this->signed('456'), 'email' => 'other@example.com'])->assertOk();
        $this->assertSame($link->getAttributes(), $link->fresh()->getAttributes());
        $this->assertSame(2, TelegramAccountLink::count());
        $this->assertSame($legacy, DB::table('external_identities')->get()->toJson());
    }

    public function test_legacy_rows_are_neither_authorization_nor_repaired(): void
    {
        Schema::disableForeignKeyConstraints();
        $this->mapping('123', 999);
        Schema::enableForeignKeyConstraints();
        $before = DB::table('external_identities')->get()->toJson();
        $this->requestLink()->assertOk();
        $this->assertSame($before, DB::table('external_identities')->get()->toJson());
        $this->assertSame(1, TelegramAccountLink::sole()->user_id);
    }

    public function test_ip_limiter(): void
    {
        for ($i = 0; $i < 10; $i++) {
            $this->requestLink(['init_data' => 'bad'])->assertUnauthorized();
        }
        $this->requestLink()->assertStatus(429)->assertExactJson(['message' => 'Too many attempts. Please try again later.']);
    }

    public function test_email_budget_survives_new_telegram_identity_and_session(): void
    {
        for ($i = 0; $i < 5; $i++) {
            $this->requestLink(['password' => 'wrong', 'init_data' => $this->signed((string) (200 + $i))])->assertUnauthorized();
        }
        $key = 'telegram-link-email:'.hash('sha256', 'customer@example.com');
        $this->assertSame(5, RateLimiter::attempts($key));
        Carbon::setTestNow(now()->addSeconds(61));
        $this->requestLink(['email' => 'CUSTOMER@example.com', 'init_data' => $this->signed('999')])->assertStatus(429);
    }

    public function test_telegram_budget_survives_new_email_and_session(): void
    {
        for ($i = 0; $i < 5; $i++) {
            $this->requestLink(['email' => "unknown{$i}@example.com"])->assertUnauthorized();
        }
        Carbon::setTestNow(now()->addSeconds(61));
        $this->requestLink()->assertStatus(429);
        Carbon::setTestNow(now()->addSeconds(900));
        $this->requestLink()->assertOk();
    }

    public function test_success_clears_failed_attempt_counters(): void
    {
        $this->requestLink(['password' => 'wrong'])->assertUnauthorized();
        $this->requestLink()->assertOk();
        $this->assertSame(0, RateLimiter::attempts('telegram-link-email:'.hash('sha256', 'customer@example.com')));
        $this->assertSame(0, RateLimiter::attempts('telegram-link-identity:'.hash('sha256', '123')));
    }

    public function test_unique_race_rechecks_and_accepts_exact_pair(): void
    {
        $this->raceWith('123');
        $this->requestLink()->assertOk()->assertExactJson(['linked' => true]);
        $this->assertSame(1, TelegramAccountLink::count());
        $this->assertSame(0, DB::table('external_identities')->count());
    }

    public function test_unique_race_rechecks_and_rejects_conflict(): void
    {
        $this->raceWith('456');
        $this->requestLink()->assertStatus(409)->assertExactJson(['message' => 'This BBS account is already linked to another Telegram account.']);
        $this->assertSame('456', TelegramAccountLink::sole()->telegramIdentity->provider_subject);
    }

    private function raceWith(string $winner): void
    {
        // Inject a unique-constraint race; the winner is visible on the fresh retry.
        $connection = DB::connection();
        DB::partialMock()->shouldReceive('transaction')->once()->andReturnUsing(function () use ($connection, $winner) {
            $connection->transaction(fn () => app(TelegramMembershipWriter::class)->ensure($winner, 1));
            throw new UniqueConstraintViolationException('sqlite', 'insert', [], new \Exception('simulated unique conflict'));
        });
        DB::shouldReceive('transaction')->once()->andReturnUsing(fn ($callback) => $connection->transaction($callback));
        DB::shouldReceive('connection')->andReturn($connection);
        DB::shouldReceive('table')->andReturnUsing(fn ($table) => $connection->table($table));
    }

    public function test_bounded_inputs_and_raw_data(): void
    {
        foreach ([['email' => 'bad'], ['password' => str_repeat('x', 4097)], ['init_data' => str_repeat('x', 16385)]] as $input) {
            $this->requestLink($input)->assertStatus(422);
        }
        $this->requestLink(['init_data' => $this->signed().' '])->assertUnauthorized();
    }

    public function test_existing_membership_is_idempotent_and_legacy_rows_remain_frozen(): void
    {
        $this->requestLink()->assertOk();
        $this->mapping();
        $link = TelegramAccountLink::sole();
        $this->assertSame('123', $link->telegramIdentity->provider_subject);
        $this->assertSame(1, $link->user_id);
        $before = $link->getAttributes();
        $this->requestLink()->assertOk();
        $this->assertSame($before, TelegramAccountLink::sole()->getAttributes());
        $this->assertSame(1, DB::table('external_identities')->count());
        // Removing history in this isolated fixture does not change link authority.
        DB::table('external_identities')->delete();
        $this->requestLink()->assertOk();
        $this->assertSame($before, TelegramAccountLink::sole()->getAttributes());
        $this->assertSame(0, DB::table('external_identities')->count());
    }

    public function test_membership_conflict_preserves_existing_pair_regardless_of_legacy(): void
    {
        $identity = TelegramIdentity::create(['provider_subject' => '456']);
        $link = $identity->accountLinks()->create(['user_id' => 1])->fresh();
        $this->requestLink()->assertStatus(409)->assertExactJson(['message' => 'This BBS account is already linked to another Telegram account.']);
        $this->assertSame(0, DB::table('external_identities')->count());
        $this->assertSame(1, TelegramIdentity::count());
        $this->assertSame($link->getAttributes(), TelegramAccountLink::sole()->getAttributes());
        $this->mapping();
        $this->requestLink()->assertStatus(409);
        $this->assertSame('123', DB::table('external_identities')->sole()->provider_subject);
    }

    #[DataProvider('nonLoginCustomers')]
    public function test_password_link_keeps_previous_eligibility_while_login_remains_strict(bool $verified, bool $profile): void
    {
        if (! $verified) {
            DB::table('users')->where('id', 1)->update(['email_verified_at' => null]);
        }
        if (! $profile) {
            DB::table('customers')->delete();
        }
        $this->requestLink()->assertOk()->assertExactJson(['linked' => true]);
        $link = TelegramAccountLink::sole();
        $this->assertSame(1, $link->user_id);
        $this->assertSame('123', $link->telegramIdentity->provider_subject);
        $this->assertSame(0, DB::table('external_identities')->count());
        $this->requestLink()->assertOk();
        $this->assertSame($link->public_id, TelegramAccountLink::sole()->public_id);
        $this->assertSame(0, DB::table('external_identities')->count());
        $this->assertCount(0, app(TelegramMembershipService::class)->listEligibleLinksForSubject('123'));
        $this->postJson('/api/telegram-mini-app/login', ['init_data' => $this->signed()])
            ->assertForbidden()->assertExactJson(['message' => 'Telegram login could not be completed.']);
        $this->assertSame(0, DB::table('personal_access_tokens')->count());
        $this->assertSame($profile ? 1 : 0, DB::table('customers')->count());
        $this->assertSame($verified, DB::table('users')->where('id', 1)->value('email_verified_at') !== null);
        $this->assertGuest();
    }

    public static function nonLoginCustomers(): array
    {
        return ['unverified' => [false, true], 'missing profile' => [true, false], 'both' => [false, false]];
    }

    public function test_membership_insert_failure_rolls_back_both_models_and_is_safe(): void
    {
        Event::listen('eloquent.created: '.TelegramAccountLink::class, function () {
            throw new \RuntimeException('private membership failure');
        });
        $this->requestLink()->assertStatus(503)->assertExactJson(['message' => 'Account linking could not be completed.']);
        $this->assertSame(0, DB::table('external_identities')->count());
        $this->assertSame(0, TelegramIdentity::count());
        $this->assertSame(0, TelegramAccountLink::count());
    }
}
