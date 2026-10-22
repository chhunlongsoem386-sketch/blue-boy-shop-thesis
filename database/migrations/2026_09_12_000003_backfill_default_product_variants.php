<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('product_variants', function ($table) {
            $table->dropUnique('product_variants_variant_sku_unique');
            $table->index('variant_sku', 'product_variants_variant_sku_index');
        });

        $now = now();

        DB::table('products')
            ->select([
                'products.id',
                'products.model',
                'products.purchase_cost',
                'products.price',
                'products.original_price',
                'products.stock',
                'products.is_active',
            ])
            ->leftJoin('product_variants', 'products.id', '=', 'product_variants.product_id')
            ->whereNull('product_variants.id')
            ->orderBy('products.id')
            ->chunkById(100, function ($products) use ($now) {
                $rows = $products->map(function ($product) use ($now) {
                    $sku = is_string($product->model) ? trim($product->model) : null;

                    return [
                        'product_id' => $product->id,
                        'variant_sku' => $sku !== '' ? $sku : null,
                        'color' => null,
                        'size' => null,
                        'size_type' => null,
                        'purchase_cost' => $product->purchase_cost,
                        'selling_price' => $product->price,
                        'original_price' => $product->original_price,
                        'stock_quantity' => (int) $product->stock,
                        'low_stock_threshold' => null,
                        'is_active' => (bool) $product->is_active,
                        'sort_order' => 0,
                        'created_at' => $now,
                        'updated_at' => $now,
                    ];
                })->all();

                if ($rows !== []) {
                    DB::table('product_variants')->insert($rows);
                }
            }, 'products.id', 'id');
    }

    public function down(): void
    {
        DB::table('product_variants')
            ->whereNull('color')
            ->whereNull('size')
            ->whereNull('size_type')
            ->whereNull('low_stock_threshold')
            ->where('sort_order', 0)
            ->delete();

        Schema::table('product_variants', function ($table) {
            $table->dropIndex('product_variants_variant_sku_index');
            $table->unique('variant_sku');
        });
    }
};
