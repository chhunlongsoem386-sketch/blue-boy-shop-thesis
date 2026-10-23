<?php

namespace Tests\Feature;

use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;
use Tests\TestCase;

class TelegramGoogleLinkExpiryMigrationTest extends TestCase
{
    public function test_corrective_migration_preserves_rows_and_removes_mysql_timestamp_automation(): void
    {
        if (! app()->environment('testing')) {
            $this->fail('This schema test may run only in the isolated test environment.');
        }
        if (DB::connection()->getDriverName() !== 'mysql') {
            $this->markTestSkipped('MySQL TIMESTAMP default/update behavior is specific to MySQL.');
        }
        if (Schema::hasTable('telegram_google_link_intents')) {
            $this->markTestSkipped('This test requires an isolated MySQL test database without the intent table.');
        }

        DB::statement(<<<'SQL'
            CREATE TABLE `telegram_google_link_intents` (
                `id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
                `status` VARCHAR(32) NOT NULL,
                `expires_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
            )
        SQL);

        try {
            $expiry = now()->addSeconds(900)->format('Y-m-d H:i:s');
            DB::table('telegram_google_link_intents')->insert(['status' => 'pending', 'expires_at' => $expiry]);
            $before = DB::table('telegram_google_link_intents')->value('expires_at');

            $migration = require database_path('migrations/2026_10_23_000001_fix_telegram_google_link_intent_expiry_column.php');
            $migration->up();

            $column = DB::selectOne(
                'SELECT IS_NULLABLE, COLUMN_DEFAULT, EXTRA FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = ? AND COLUMN_NAME = ?',
                ['telegram_google_link_intents', 'expires_at']
            );
            $this->assertSame('NO', $column->IS_NULLABLE);
            $this->assertNull($column->COLUMN_DEFAULT);
            $this->assertStringNotContainsString('on update', strtolower($column->EXTRA));
            $this->assertSame($before, DB::table('telegram_google_link_intents')->value('expires_at'));

            DB::table('telegram_google_link_intents')->update(['status' => 'google_completed']);
            $this->assertSame($before, DB::table('telegram_google_link_intents')->value('expires_at'));
        } finally {
            Schema::dropIfExists('telegram_google_link_intents');
        }
    }
}
