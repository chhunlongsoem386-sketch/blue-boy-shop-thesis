<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('telegram_identities', function (Blueprint $table) {
            $table->id();
            $subject = $table->string('provider_subject', 255);
            if (Schema::getConnection()->getDriverName() === 'mysql') {
                $subject->collation('utf8mb4_bin');
            }
            $table->unique('provider_subject');
            $table->timestamps();
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('telegram_identities');
    }
};
