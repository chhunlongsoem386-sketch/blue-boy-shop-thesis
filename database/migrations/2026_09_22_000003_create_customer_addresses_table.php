<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('customer_addresses', function (Blueprint $table) {
            $table->id();
            $table->foreignId('customer_id')->constrained()->cascadeOnDelete();
            $table->string('label', 80);
            $table->string('recipient_name');
            $table->string('phone', 20);
            $table->string('telegram_facebook', 50)->nullable();
            foreach (['province_code', 'district_code', 'commune_code', 'village_code'] as $column) {
                $table->string($column, 16);
            }
            $table->text('address_detail')->nullable();
            $table->boolean('is_default')->default(false);
            $table->timestamps();
            $table->index(['customer_id', 'is_default']);
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('customer_addresses');
    }
};
