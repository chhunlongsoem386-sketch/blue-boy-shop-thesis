<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\Product;
use App\Models\ProductVariant;
use App\Models\StockMovement;
use App\Services\ProductStockService;
use App\Support\ProductVariantData;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;

class ProductVariantController extends Controller
{
    public function __construct(private ProductStockService $productStockService) {}

    public function store(Request $request, Product $product)
    {
        $variant = DB::transaction(function () use ($request, $product) {
            $variant = $product->variants()->create($this->validatedData($request, true));
            $openingStock = (int) $variant->stock_quantity;

            if ($openingStock > 0) {
                StockMovement::create([
                    'product_id' => $product->id,
                    'product_variant_id' => $variant->id,
                    'user_id' => $request->user()?->id,
                    'order_id' => null,
                    'type' => 'initial_stock',
                    'quantity_change' => $openingStock,
                    'stock_before' => 0,
                    'stock_after' => $openingStock,
                    'purchase_cost' => $variant->purchase_cost ?? $product->purchase_cost,
                    'note' => "Opening stock recorded for variant #{$variant->id} of product #{$product->id}: {$product->name}",
                ]);
            }

            $this->productStockService->syncProductStockFromActiveVariants($product);

            return $variant;
        });

        return response()->json([
            'message' => 'Variant created',
            'variant' => $this->variantPayload($variant),
        ], 201);
    }

    public function update(Request $request, Product $product, ProductVariant $variant)
    {
        $this->ensureVariantBelongsToProduct($product, $variant);

        $variant->update($this->validatedData($request));
        $this->productStockService->syncProductStockFromActiveVariants($product);

        return response()->json([
            'message' => 'Variant updated',
            'variant' => $this->variantPayload($variant->fresh()),
        ]);
    }

    public function destroy(Product $product, ProductVariant $variant)
    {
        $this->ensureVariantBelongsToProduct($product, $variant);

        if ($product->variants()->count() <= 1) {
            return response()->json([
                'message' => 'A product must keep at least one variant',
            ], 422);
        }

        $variant->delete();
        $this->productStockService->syncProductStockFromActiveVariants($product);

        return response()->json([
            'message' => 'Variant deleted',
        ]);
    }

    private function validatedData(Request $request, bool $includeStock = false): array
    {
        return ProductVariantData::normalize(
            $request->validate(ProductVariantData::rules($includeStock)),
            $includeStock,
        );
    }

    private function ensureVariantBelongsToProduct(Product $product, ProductVariant $variant): void
    {
        if ((int) $variant->product_id !== (int) $product->id) {
            abort(response()->json([
                'message' => 'Selected variant does not belong to this product',
            ], 422));
        }
    }

    private function variantPayload(ProductVariant $variant): array
    {
        return ProductVariantData::payload($variant);
    }
}
