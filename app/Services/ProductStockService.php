<?php

namespace App\Services;

use App\Models\Product;

class ProductStockService
{
    public function syncProductStockFromActiveVariants(Product $product): Product
    {
        $totalStock = (int) $product->variants()
            ->where('is_active', true)
            ->sum('stock_quantity');

        $product->stock = $totalStock;
        $product->save();

        return $product->refresh();
    }

    public function hasVariants(Product $product): bool
    {
        return $product->variants()->exists();
    }
}
