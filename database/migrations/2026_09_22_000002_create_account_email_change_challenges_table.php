<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('account_email_change_challenges', function (Blueprint $table) {
            $table->id();
            $table->foreignId('user_id')->unique()->constrained()->cascadeOnDelete();
            $table->string('purpose', 32)->default('email_change');
            $table->string('current_email');
            $table->string('new_email');
            $table->string('token_hash', 64)->unique();
            $table->string('otp_hash');
            $table->string('auth_binding', 64);
            $table->string('password_state_fingerprint', 64);
            $table->dateTime('reauthenticated_at');
            $table->unsignedInteger('failed_attempts')->default(0);
            $table->unsignedInteger('send_count')->default(0);
            $table->dateTime('expires_at');
            $table->dateTime('resend_at');
            $table->dateTime('absolute_expires_at')->index();
            $table->timestamps();
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('account_email_change_challenges');
    }
};
