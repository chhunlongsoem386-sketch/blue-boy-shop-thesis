<?php

namespace Tests\Feature;

use App\Models\TelegramAccountLink;
use App\Models\TelegramIdentity;
use Illuminate\Database\QueryException;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;
use Illuminate\Support\Str;
use PHPUnit\Framework\Attributes\DataProvider;
use RuntimeException;
use Tests\TestCase;

class TelegramAccountSchemaBackfillTest extends TestCase
{
    private const IDENTITY = '2026_10_01_000000_create_telegram_identities_table.php';

    private const LINKS = '2026_10_01_000001_create_telegram_account_links_table.php';

    private const BACKFILL = '2026_10_01_000002_backfill_telegram_account_links.php';

    protected function setUp(): void
    {
        parent::setUp();
        Schema::enableForeignKeyConstraints();
        Schema::create('users', function (Blueprint $table) {
            $table->boolean('is_active')->default(true);
            $table->id();
            $table->string('role');
            $table->string('name')->default('Customer');
            $table->string('email')->default('customer@example.test');
        });
        $this->migration('2026_09_22_000001_create_external_identities_table.php')->up();
        $this->migration(self::IDENTITY)->up();
        $this->migration(self::LINKS)->up();
        Schema::create('personal_access_tokens', function (Blueprint $table) {
            $table->id();
            $table->string('token');
        });
        DB::table('personal_access_tokens')->insert(['token' => 'isolated-test-sentinel']);
        foreach ([1, 2, 3] as $id) {
            DB::table('users')->insert(['id' => $id, 'role' => 'customer']);
        }
    }

    protected function tearDown(): void
    {
        Str::createRandomStringsNormally();
        parent::tearDown();
    }

    private function migration(string $name): object
    {
        return require database_path('migrations/'.$name);
    }

    private function legacy(int $user = 1, ?string $subject = '123', string $provider = 'telegram'): void
    {
        DB::table('external_identities')->insert([
            'user_id' => $user, 'provider' => $provider, 'provider_subject' => $subject,
            'created_at' => '2026-09-22 01:02:03', 'updated_at' => '2026-09-29 04:05:06',
        ]);
    }

    private function identity(string $subject = '123'): TelegramIdentity
    {
        return TelegramIdentity::create(['provider_subject' => $subject]);
    }

    private function link(TelegramIdentity $identity, int $user = 1): TelegramAccountLink
    {
        return $identity->accountLinks()->create(['user_id' => $user]);
    }

    private function sourceSnapshot(): array
    {
        return [
            DB::table('external_identities')->orderBy('id')->get()->toJson(),
            DB::table('users')->orderBy('id')->get()->toJson(),
            DB::table('personal_access_tokens')->get()->toJson(),
        ];
    }

    public function test_one_identity_supports_three_customers_and_model_relationships(): void
    {
        $identity = $this->identity();
        foreach ([1, 2, 3] as $user) {
            $link = $this->link($identity, $user);
            $this->assertSame($identity->id, $link->telegramIdentity->id);
            $this->assertSame($user, $link->user->id);
            $this->assertMatchesRegularExpression('/\A[A-Za-z0-9]{64}\z/', $link->public_id);
            $this->assertSame($link->public_id, $link->fresh()->public_id);
            $this->assertArrayNotHasKey('user_id', $link->toArray());
        }
        $this->assertCount(3, $identity->accountLinks);
        $this->assertSame(3, $identity->accountLinks->pluck('public_id')->unique()->count());
        $this->assertArrayNotHasKey('provider_subject', $identity->toArray());
    }

    public function test_subject_is_unique(): void
    {
        $this->identity();
        $this->expectException(QueryException::class);
        $this->identity();
    }

    public function test_user_cannot_belong_to_two_identities(): void
    {
        $this->link($this->identity());
        $other = $this->identity('456');
        $this->expectException(QueryException::class);
        $this->link($other);
    }

    public function test_public_id_is_unique(): void
    {
        $identity = $this->identity();
        $first = $this->link($identity);
        $this->expectException(QueryException::class);
        DB::table('telegram_account_links')->insert([
            'public_id' => $first->public_id, 'telegram_identity_id' => $identity->id, 'user_id' => 2,
        ]);
    }

    #[DataProvider('missingForeignKeys')]
    public function test_foreign_keys_are_enforced(int $identityId, int $userId): void
    {
        $this->identity();
        $this->expectException(QueryException::class);
        DB::table('telegram_account_links')->insert([
            'public_id' => Str::random(64), 'telegram_identity_id' => $identityId, 'user_id' => $userId,
        ]);
    }

    public static function missingForeignKeys(): array
    {
        return ['identity' => [999, 1], 'user' => [1, 999]];
    }

    public function test_required_columns_reject_null(): void
    {
        foreach (['provider_subject'] as $column) {
            try {
                DB::table('telegram_identities')->insert([$column => null]);
                $this->fail('Null subject accepted.');
            } catch (QueryException) {
                $this->assertSame(0, DB::table('telegram_identities')->count());
            }
        }
        $identity = $this->identity();
        foreach (['public_id', 'telegram_identity_id', 'user_id'] as $column) {
            try {
                DB::table('telegram_account_links')->insert(array_replace([
                    'public_id' => Str::random(64), 'telegram_identity_id' => $identity->id, 'user_id' => 1,
                ], [$column => null]));
                $this->fail('Null required link column accepted.');
            } catch (QueryException) {
                $this->assertSame(0, DB::table('telegram_account_links')->count());
            }
        }
    }

    public function test_deleting_identity_cascades_links_without_deleting_users_or_legacy_rows(): void
    {
        $this->legacy();
        $snapshot = $this->sourceSnapshot();
        $identity = $this->identity();
        $this->link($identity);
        $this->link($identity, 2);
        $identity->delete();
        $this->assertSame(0, DB::table('telegram_account_links')->count());
        $this->assertSame($snapshot, $this->sourceSnapshot());
    }

    public function test_deleting_user_cascades_only_its_link_and_preserves_identity(): void
    {
        $identity = $this->identity();
        $this->link($identity);
        $this->link($identity, 2);
        DB::table('users')->where('id', 1)->delete();
        $this->assertSame(1, $identity->accountLinks()->count());
        $this->assertSame(1, TelegramIdentity::count());
        $this->assertSame(2, TelegramAccountLink::sole()->user_id);
    }

    public function test_backfill_preserves_timestamps_old_rows_google_users_and_tokens(): void
    {
        $this->legacy();
        $this->legacy(1, 'google-subject', 'google');
        $before = $this->sourceSnapshot();
        $this->migration(self::BACKFILL)->up();
        $identity = TelegramIdentity::sole();
        $link = TelegramAccountLink::sole();
        $this->assertSame('123', $identity->provider_subject);
        $this->assertSame(1, $link->user_id);
        $this->assertSame($identity->id, $link->telegram_identity_id);
        foreach ([$identity, $link] as $record) {
            $this->assertSame('2026-09-22 01:02:03', $record->getRawOriginal('created_at'));
            $this->assertSame('2026-09-29 04:05:06', $record->getRawOriginal('updated_at'));
        }
        $this->assertSame($before, $this->sourceSnapshot());
    }

    public function test_multiple_legacy_pairs_match_counts_and_rerun_preserves_selectors(): void
    {
        foreach ([1 => '123', 2 => '456', 3 => '789'] as $user => $subject) {
            $this->legacy($user, $subject);
        }
        $migration = $this->migration(self::BACKFILL);
        $migration->up();
        $before = DB::table('telegram_account_links')->orderBy('id')->get()->toJson();
        $identities = DB::table('telegram_identities')->orderBy('id')->get()->toJson();
        $migration->down();
        $migration->up();
        $this->assertSame($before, DB::table('telegram_account_links')->orderBy('id')->get()->toJson());
        $this->assertSame($identities, DB::table('telegram_identities')->orderBy('id')->get()->toJson());
        $this->assertSame(DB::table('external_identities')->where('provider', 'telegram')->count(), TelegramAccountLink::count());
        $this->assertSame(DB::table('external_identities')->where('provider', 'telegram')->distinct()->count('provider_subject'), TelegramIdentity::count());
        foreach (TelegramAccountLink::with('telegramIdentity')->get() as $link) {
            $this->assertSame(DB::table('external_identities')->where('user_id', $link->user_id)->value('provider_subject'), $link->telegramIdentity->provider_subject);
        }
    }

    public function test_empty_telegram_source_leaves_new_tables_empty_and_google_untouched(): void
    {
        $this->legacy(1, 'google-only', 'google');
        $before = $this->sourceSnapshot();
        $this->migration(self::BACKFILL)->up();
        $this->assertSame(0, TelegramIdentity::count());
        $this->assertSame(0, TelegramAccountLink::count());
        $this->assertSame($before, $this->sourceSnapshot());
    }

    private function corruptibleLegacyTable(): void
    {
        Schema::drop('external_identities');
        // Test-only corrupt historical snapshot; production constraints remain intact.
        Schema::create('external_identities', function (Blueprint $table) {
            $table->id();
            $table->unsignedBigInteger('user_id')->nullable();
            $table->string('provider');
            $table->string('provider_subject')->nullable();
            $table->timestamps();
        });
    }

    #[DataProvider('invalidSubjects')]
    public function test_invalid_subject_fails_preflight_without_copying_valid_earlier_row(?string $subject): void
    {
        $this->corruptibleLegacyTable();
        $this->legacy();
        $this->legacy(2, $subject);
        $this->assertBackfillRejected();
    }

    public static function invalidSubjects(): array
    {
        return array_map(fn ($value) => [$value], [null, '', ' ', 'abc', '0', '-1', '01', '123 ', '9223372036854775808']);
    }

    #[DataProvider('badMappings')]
    public function test_bad_mapping_fails_closed(string $kind): void
    {
        $this->corruptibleLegacyTable();
        $this->legacy();
        if ($kind === 'subject') {
            $this->legacy(2);
        } elseif ($kind === 'user') {
            $this->legacy(1, '456');
        } elseif ($kind === 'duplicate') {
            $this->legacy();
        } elseif ($kind === 'missing') {
            $this->legacy(999, '456');
        } else {
            DB::table('users')->where('id', 2)->update(['role' => $kind]);
            $this->legacy(2, '456');
        }
        $this->assertBackfillRejected();
    }

    public static function badMappings(): array
    {
        return array_map(fn ($kind) => [$kind], ['subject', 'user', 'duplicate', 'missing', 'admin', 'staff']);
    }

    private function assertBackfillRejected(): void
    {
        $before = $this->sourceSnapshot();
        $writes = [];
        DB::listen(function ($query) use (&$writes) {
            if (preg_match('/^insert into ["`]?telegram_/', $query->sql)) {
                $writes[] = $query->sql;
            }
        });
        try {
            $this->migration(self::BACKFILL)->up();
            $this->fail('Invalid legacy data accepted.');
        } catch (RuntimeException $error) {
            $this->assertStringStartsWith('Telegram link backfill stopped:', $error->getMessage());
        }
        $this->assertSame([], $writes);
        $this->assertSame(0, TelegramIdentity::count());
        $this->assertSame(0, TelegramAccountLink::count());
        $this->assertSame($before, $this->sourceSnapshot());
    }

    public function test_destination_conflict_rolls_back_earlier_copies_without_transfer(): void
    {
        $this->legacy();
        $this->legacy(2, '456');
        $other = $this->identity('999');
        $existing = $this->link($other, 2);
        $before = $this->sourceSnapshot();
        try {
            $this->migration(self::BACKFILL)->up();
            $this->fail('Destination conflict accepted.');
        } catch (RuntimeException $error) {
            $this->assertStringContainsString('conflicting destination mapping', $error->getMessage());
        }
        $this->assertSame(1, TelegramIdentity::count());
        $this->assertSame($existing->public_id, TelegramAccountLink::sole()->public_id);
        $this->assertSame($before, $this->sourceSnapshot());
    }

    public function test_selector_collision_is_retried_by_backfill_and_model(): void
    {
        $this->legacy();
        $this->legacy(2, '456');
        Str::createRandomStringsUsingSequence([str_repeat('a', 64), str_repeat('a', 64), str_repeat('b', 64)]);
        $this->migration(self::BACKFILL)->up();
        $this->assertSame([str_repeat('a', 64), str_repeat('b', 64)], TelegramAccountLink::orderBy('id')->pluck('public_id')->all());
        Str::createRandomStringsUsingSequence([str_repeat('a', 64), str_repeat('c', 64)]);
        $link = $this->link(TelegramIdentity::first(), 3);
        $this->assertSame(str_repeat('c', 64), $link->public_id);
    }

    public function test_collision_exhaustion_rolls_back_all_backfill_data(): void
    {
        $this->legacy();
        $this->legacy(2, '456');
        Str::createRandomStringsUsing(fn () => str_repeat('a', 64));
        try {
            $this->migration(self::BACKFILL)->up();
            $this->fail('Collision exhaustion accepted.');
        } catch (RuntimeException $error) {
            $this->assertStringContainsString('unable to allocate account selector', $error->getMessage());
        }
        $this->assertSame(0, TelegramIdentity::count());
        $this->assertSame(0, TelegramAccountLink::count());
        $this->assertSame(2, DB::table('external_identities')->count());
    }

    public function test_link_status_reads_new_mapping_after_reader_cutover(): void
    {
        config(['services.telegram.bot_token' => 'test-only-token']);
        $this->legacy();
        // After Step 18D the new membership, not the legacy mapping, is authoritative.
        $this->link($this->identity(), 2);
        $this->link($this->identity('456'), 3);
        foreach (['123' => true, '456' => true] as $subject => $linked) {
            $fields = ['auth_date' => (string) now()->timestamp, 'user' => json_encode(['id' => (string) $subject])];
            $fields['hash'] = hash_hmac('sha256', 'auth_date='.$fields['auth_date']."\nuser=".$fields['user'], hash_hmac('sha256', 'test-only-token', 'WebAppData', true));
            $response = $this->postJson('/api/telegram-mini-app/link-status', ['init_data' => http_build_query($fields, '', '&', PHP_QUERY_RFC3986)]);
            $expected = ['valid' => true, 'linked' => $linked];
            if ($linked) {
                $expected['account'] = ['name' => 'Customer', 'email' => 'customer@example.test'];
            }
            $response->assertOk()->assertJson($expected)->assertJsonPath('requires_account_selection', false);
            $link = TelegramIdentity::where('provider_subject', (string) $subject)->first()->accountLinks()->first();
            $response->assertJsonPath('accounts.0.link_id', $link->public_id);
        }
        $this->assertSame(1, DB::table('personal_access_tokens')->count());
    }

    #[DataProvider('providers')]
    public function test_legacy_provider_subject_uniqueness_is_unchanged(string $provider): void
    {
        $this->legacy(1, '123', $provider);
        $this->expectException(QueryException::class);
        $this->legacy(2, '123', $provider);
    }

    #[DataProvider('providers')]
    public function test_legacy_user_provider_uniqueness_is_unchanged(string $provider): void
    {
        $this->legacy(1, '123', $provider);
        $this->expectException(QueryException::class);
        $this->legacy(1, '456', $provider);
    }

    public static function providers(): array
    {
        return [['telegram'], ['google']];
    }

    public function test_schema_rollback_drops_only_new_tables_and_can_be_reapplied(): void
    {
        $this->legacy();
        $before = $this->sourceSnapshot();
        $this->migration(self::BACKFILL)->up();
        $this->migration(self::BACKFILL)->down();
        $this->migration(self::LINKS)->down();
        $this->migration(self::IDENTITY)->down();
        $this->assertFalse(Schema::hasTable('telegram_account_links'));
        $this->assertFalse(Schema::hasTable('telegram_identities'));
        $this->assertSame($before, $this->sourceSnapshot());
        $this->migration(self::IDENTITY)->up();
        $this->migration(self::LINKS)->up();
        $this->migration(self::BACKFILL)->up();
        $this->assertSame(1, TelegramAccountLink::count());
    }
}
