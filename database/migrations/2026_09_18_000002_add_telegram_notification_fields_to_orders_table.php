<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('orders', function (Blueprint $table) {
            $table->string('telegram_chat_id')->nullable()->after('checked_by');
            $table->unsignedBigInteger('telegram_message_id')->nullable()->after('telegram_chat_id');
            $table->timestamp('telegram_notified_at')->nullable()->after('telegram_message_id');
        });
    }

    public function down(): void
    {
        Schema::table('orders', function (Blueprint $table) {
            $table->dropColumn([
                'telegram_chat_id',
                'telegram_message_id',
                'telegram_notified_at',
            ]);
        });
    }
};
