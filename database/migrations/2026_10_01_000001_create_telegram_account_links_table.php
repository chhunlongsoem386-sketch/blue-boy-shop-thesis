<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('telegram_account_links', function (Blueprint $table) {
            $table->id();
            $publicId = $table->char('public_id', 64);
            if (Schema::getConnection()->getDriverName() === 'mysql') {
                $publicId->collation('utf8mb4_bin');
            }
            $table->unique('public_id');
            $table->foreignId('telegram_identity_id')->constrained()->cascadeOnDelete();
            $table->foreignId('user_id')->unique()->constrained()->cascadeOnDelete();
            $table->timestamps();
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('telegram_account_links');
    }
};
