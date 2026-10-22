<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('order_items', function (Blueprint $table) {
            if (! Schema::hasColumn('order_items', 'original_unit_price')) {
                $table->decimal('original_unit_price', 10, 2)->nullable()->after('price');
            }

            if (! Schema::hasColumn('order_items', 'line_discount_amount')) {
                $table->decimal('line_discount_amount', 10, 2)->default(0)->after('original_unit_price');
            }
        });
    }

    public function down(): void
    {
        Schema::table('order_items', function (Blueprint $table) {
            if (Schema::hasColumn('order_items', 'line_discount_amount')) {
                $table->dropColumn('line_discount_amount');
            }

            if (Schema::hasColumn('order_items', 'original_unit_price')) {
                $table->dropColumn('original_unit_price');
            }
        });
    }
};
