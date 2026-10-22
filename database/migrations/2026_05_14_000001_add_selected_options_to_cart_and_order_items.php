<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('cart_items', function (Blueprint $table) {
            $table->index(['cart_id', 'product_id'], 'cart_items_cart_product_lookup_index');
            $table->dropUnique(['cart_id', 'product_id']);

            $table->string('selected_color')->nullable()->after('quantity');
            $table->string('selected_size')->nullable()->after('selected_color');
            $table->string('selected_cm')->nullable()->after('selected_size');
            $table->string('selected_storage')->nullable()->after('selected_cm');
            $table->string('selected_ram')->nullable()->after('selected_storage');
            $table->string('selected_screen_size')->nullable()->after('selected_ram');

        });

        Schema::table('order_items', function (Blueprint $table) {
            $table->string('selected_color')->nullable()->after('quantity');
            $table->string('selected_size')->nullable()->after('selected_color');
            $table->string('selected_cm')->nullable()->after('selected_size');
            $table->string('selected_storage')->nullable()->after('selected_cm');
            $table->string('selected_ram')->nullable()->after('selected_storage');
            $table->string('selected_screen_size')->nullable()->after('selected_ram');
        });
    }

    public function down(): void
    {
        Schema::table('order_items', function (Blueprint $table) {
            $table->dropColumn([
                'selected_color',
                'selected_size',
                'selected_cm',
                'selected_storage',
                'selected_ram',
                'selected_screen_size',
            ]);
        });

        Schema::table('cart_items', function (Blueprint $table) {
            $table->dropIndex('cart_items_cart_product_lookup_index');
            $table->dropColumn([
                'selected_color',
                'selected_size',
                'selected_cm',
                'selected_storage',
                'selected_ram',
                'selected_screen_size',
            ]);

            $table->unique(['cart_id', 'product_id']);
        });
    }
};
