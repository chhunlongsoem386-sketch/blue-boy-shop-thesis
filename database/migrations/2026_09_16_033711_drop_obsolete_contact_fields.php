<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    /**
     * Run the migrations.
     */
    public function up(): void
    {
        $columns = array_filter([
            Schema::hasColumn('orders', 'telegram_username') ? 'telegram_username' : null,
            Schema::hasColumn('orders', 'facebook_contact') ? 'facebook_contact' : null,
        ]);

        if ($columns === []) {
            return;
        }

        Schema::table('orders', function (Blueprint $table) use ($columns) {
            $table->dropColumn($columns);
        });
    }

    /**
     * Reverse the migrations.
     */
    public function down(): void
    {
        if (! Schema::hasColumn('orders', 'telegram_username')) {
            Schema::table('orders', function (Blueprint $table) {
                $table->string('telegram_username')->nullable()->after('telegram_number');
            });
        }

        if (! Schema::hasColumn('orders', 'facebook_contact')) {
            Schema::table('orders', function (Blueprint $table) {
                $table->string('facebook_contact')->nullable()->after('telegram_username');
            });
        }
    }
};
