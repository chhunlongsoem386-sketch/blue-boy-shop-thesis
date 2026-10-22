<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('telegram_google_link_intents', function (Blueprint $table) {
            $table->id();
            $table->char('public_id', 64)->unique();
            $table->char('secret_hash', 64);
            $table->string('purpose', 32)->default('telegram-link');
            $table->string('telegram_provider_subject', 255)->index();
            $table->char('oauth_attempt_hash', 64)->nullable();
            $table->string('google_provider_subject', 255)->nullable();
            $table->foreignId('user_id')->nullable()->constrained()->nullOnDelete();
            $table->string('status', 32)->default('pending');
            $table->unsignedTinyInteger('password_attempts')->default(0);
            $table->timestamp('expires_at')->index();
            $table->timestamp('consumed_at')->nullable();
            $table->timestamps();
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('telegram_google_link_intents');
    }
};
