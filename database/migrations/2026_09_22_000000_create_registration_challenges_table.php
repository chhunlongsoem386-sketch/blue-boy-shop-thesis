<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('registration_challenges', function (Blueprint $table) {
            $table->id();
            $table->string('token_hash', 64)->unique();
            $table->string('name');
            $table->string('email')->index();
            $table->string('password_hash');
            $table->string('otp_hash');
            $table->unsignedInteger('failed_attempts')->default(0);
            $table->unsignedInteger('send_count')->default(1);
            // Explicit application-managed deadlines avoid legacy MySQL/MariaDB
            // TIMESTAMP auto-defaults and zero dates under strict SQL modes.
            $table->dateTime('expires_at')->index();
            $table->dateTime('resend_at');
            $table->dateTime('registration_expires_at')->index();
            // Laravel makes both audit timestamps nullable, so they are safe
            // even when explicit_defaults_for_timestamp is disabled.
            $table->timestamps();
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('registration_challenges');
    }
};
