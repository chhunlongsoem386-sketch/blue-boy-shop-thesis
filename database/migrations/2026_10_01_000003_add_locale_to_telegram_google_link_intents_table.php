<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('telegram_google_link_intents', function (Blueprint $table) {
            $table->string('locale', 2)->nullable();
        });
    }

    public function down(): void
    {
        Schema::table('telegram_google_link_intents', function (Blueprint $table) {
            $table->dropColumn('locale');
        });
    }
};
