<?php

namespace App\Services;

use App\Exceptions\ProductVariantBatchException;
use App\Models\Product;
use App\Models\StockMovement;
use App\Support\ProductVariantData;
use Illuminate\Support\Facades\DB;

class ProductVariantBatchService
{
    public function __construct(private ProductStockService $productStockService) {}

    public function create(Product $product, array $rows, int $actorId): array
    {
        return DB::transaction(function () use ($product, $rows, $actorId) {
            $lockedProduct = Product::whereKey($product->id)->lockForUpdate()->firstOrFail();
            $existing = $lockedProduct->variants()->orderBy('id')->lockForUpdate()->get();

            foreach ($existing as $variant) {
                if (ProductVariantData::nullableText($variant->color) === null
                    && ProductVariantData::nullableText($variant->size) === null) {
                    throw new ProductVariantBatchException(
                        'variant_compatibility_conversion_required',
                        'This product has a no-option variant. Review its conversion before adding generated variants.',
                    );
                }
            }

            if ($existing->isEmpty() && (int) $lockedProduct->stock > 0) {
                throw new ProductVariantBatchException(
                    'variant_stock_conversion_required',
                    'Existing product stock must be reviewed and transferred before adding generated variants.',
                );
            }

            $combinations = [];
            $skus = [];
            foreach ($existing as $variant) {
                $combinations[ProductVariantData::combinationKey($variant->color, $variant->size)] = true;
                $sku = ProductVariantData::comparisonText($variant->variant_sku);
                if ($sku !== null) {
                    $skus[$sku] = true;
                }
            }

            $errors = [];
            foreach ($rows as $index => $row) {
                if (isset($combinations[ProductVariantData::combinationKey($row['color'], $row['size'])])) {
                    $errors["variants.{$index}.color"][] = 'This color and size combination already exists. Reload the product to review its variants.';
                }
                $sku = ProductVariantData::comparisonText($row['variant_sku']);
                if ($sku !== null && isset($skus[$sku])) {
                    $errors["variants.{$index}.variant_sku"][] = 'This SKU already belongs to a variant of this product.';
                }
            }
            if ($errors !== []) {
                throw new ProductVariantBatchException(
                    'variant_batch_conflict',
                    'The batch conflicts with existing variants. Reload the product and review the batch.',
                    $errors,
                );
            }

            $created = [];
            foreach ($rows as $row) {
                $clientKey = $row['client_key'];
                unset($row['client_key']);
                $variant = $lockedProduct->variants()->create($row);
                $openingStock = (int) $variant->stock_quantity;

                if ($openingStock > 0) {
                    // Same opening-stock convention as the single-variant endpoint.
                    StockMovement::create([
                        'product_id' => $lockedProduct->id,
                        'product_variant_id' => $variant->id,
                        'user_id' => $actorId,
                        'order_id' => null,
                        'type' => 'initial_stock',
                        'quantity_change' => $openingStock,
                        'stock_before' => 0,
                        'stock_after' => $openingStock,
                        'purchase_cost' => $variant->purchase_cost ?? $lockedProduct->purchase_cost,
                        'note' => "Opening stock recorded for variant #{$variant->id} of product #{$lockedProduct->id}: {$lockedProduct->name}",
                    ]);
                }

                $created[] = ['client_key' => $clientKey, ...ProductVariantData::payload($variant)];
            }

            $this->productStockService->syncProductStockFromActiveVariants($lockedProduct);

            return $created;
        }, 3);
    }
}
