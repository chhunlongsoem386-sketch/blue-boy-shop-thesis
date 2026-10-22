<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('order_items', function (Blueprint $table) {
            $table->string('product_code')->nullable()->after('product_name');
        });

        DB::table('order_items')
            ->join('products', 'order_items.product_id', '=', 'products.id')
            ->whereNull('order_items.product_code')
            ->update(['order_items.product_code' => DB::raw('products.model')]);
    }

    public function down(): void
    {
        Schema::table('order_items', function (Blueprint $table) {
            $table->dropColumn('product_code');
        });
    }
};
