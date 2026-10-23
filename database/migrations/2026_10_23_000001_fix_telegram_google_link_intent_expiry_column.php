<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Support\Facades\DB;

return new class extends Migration
{
    public function up(): void
    {
        if (DB::connection()->getDriverName() !== 'mysql') {
            // SQLite and other supported test drivers do not implement MySQL's
            // TIMESTAMP ON UPDATE behavior that this migration corrects.
            return;
        }

        DB::statement('ALTER TABLE `telegram_google_link_intents` MODIFY COLUMN `expires_at` TIMESTAMP NOT NULL');
    }

    public function down(): void
    {
        throw new LogicException(
            'This corrective migration is intentionally irreversible; reverting it would restore automatic expiry updates.'
        );
    }
};
