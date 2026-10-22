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
        Schema::table('orders', function (Blueprint $table) {
            $table->string('customer_email')->nullable()->after('customer_address');
            $table->string('telegram_number')->nullable()->after('customer_email');
            $table->text('billing_address')->nullable()->after('telegram_number');
            $table->text('shipping_address')->nullable()->after('billing_address');
            $table->string('city')->nullable()->after('shipping_address');
            $table->string('province')->nullable()->after('city');
            $table->string('postal_code', 50)->nullable()->after('province');
            $table->text('delivery_note')->nullable()->after('postal_code');
            $table->text('order_notes')->nullable()->after('delivery_note');
            $table->string('shipping_method')->nullable()->after('order_notes');
            $table->decimal('shipping_fee', 10, 2)->default(0)->after('shipping_method');
            $table->string('payment_method')->nullable()->after('shipping_fee');
            $table->decimal('subtotal_amount', 10, 2)->default(0)->after('payment_method');
        });
    }

    /**
     * Reverse the migrations.
     */
    public function down(): void
    {
        Schema::table('orders', function (Blueprint $table) {
            $table->dropColumn([
                'customer_email',
                'telegram_number',
                'billing_address',
                'shipping_address',
                'city',
                'province',
                'postal_code',
                'delivery_note',
                'order_notes',
                'shipping_method',
                'shipping_fee',
                'payment_method',
                'subtotal_amount',
            ]);
        });
    }
};
