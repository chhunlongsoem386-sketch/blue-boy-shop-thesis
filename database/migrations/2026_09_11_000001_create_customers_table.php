<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('customers', function (Blueprint $table) {
            $table->id();
            $table->foreignId('user_id')->unique()->constrained()->cascadeOnDelete();
            $table->string('phone')->nullable();
            $table->string('telegram_number')->nullable();
            $table->string('telegram_username')->nullable();
            $table->text('default_billing_address')->nullable();
            $table->text('default_shipping_address')->nullable();
            $table->string('city')->nullable();
            $table->string('province')->nullable();
            $table->string('postal_code', 50)->nullable();
            $table->timestamps();
        });

        $now = now();

        DB::table('users')
            ->where('role', 'customer')
            ->orderBy('id')
            ->get(['id'])
            ->each(function ($user) use ($now) {
                $latestOrder = DB::table('orders')
                    ->where('user_id', $user->id)
                    ->latest('created_at')
                    ->first([
                        'customer_phone',
                        'telegram_number',
                        'telegram_username',
                        'billing_address',
                        'shipping_address',
                        'city',
                        'province',
                        'postal_code',
                    ]);

                DB::table('customers')->updateOrInsert(
                    ['user_id' => $user->id],
                    [
                        'phone' => $latestOrder?->customer_phone,
                        'telegram_number' => $latestOrder?->telegram_number,
                        'telegram_username' => $latestOrder?->telegram_username,
                        'default_billing_address' => $latestOrder?->billing_address,
                        'default_shipping_address' => $latestOrder?->shipping_address,
                        'city' => $latestOrder?->city,
                        'province' => $latestOrder?->province,
                        'postal_code' => $latestOrder?->postal_code,
                        'created_at' => $now,
                        'updated_at' => $now,
                    ]
                );
            });
    }

    public function down(): void
    {
        Schema::dropIfExists('customers');
    }
};
