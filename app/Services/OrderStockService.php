<?php

namespace App\Services;

use App\Exceptions\InsufficientOrderStockException;
use App\Models\Order;
use App\Models\Product;
use App\Models\ProductVariant;
use App\Models\StockMovement;
use App\Models\User;

class OrderStockService
{
    public function __construct(
        private readonly ProductStockService $productStockService,
    ) {
    }

    public function deductOrderStock(Order $order, ?User $actor = null): void
    {
        $order->loadMissing(['items', 'items.variant']);

        foreach ($order->items as $item) {
            $product = Product::whereKey($item->product_id)->lockForUpdate()->first();

            if (! $product) {
                continue;
            }

            if ($item->product_variant_id) {
                $variant = ProductVariant::whereKey($item->product_variant_id)->lockForUpdate()->first();

                if (! $variant || (int) $variant->product_id !== (int) $product->id) {
                    throw new \RuntimeException('Variant no longer matches product: ' . $product->name);
                }

                if ($variant->stock_quantity < $item->quantity) {
                    throw new InsufficientOrderStockException($this->stockErrorDetails($product, $item, $variant));
                }

                $stockBefore = (int) $variant->stock_quantity;
                $quantity = (int) $item->quantity;
                $variant->stock_quantity = $stockBefore - $quantity;
                $variant->save();
                $this->productStockService->syncProductStockFromActiveVariants($product);
                $product->refresh();

                $this->recordStockMovement(
                    $order,
                    $product,
                    'sale',
                    -$quantity,
                    $stockBefore,
                    (int) $variant->stock_quantity,
                    "Stock deducted for order #{$order->id}: {$product->name}",
                    $variant,
                    $actor
                );

                continue;
            }

            if ($product->stock < $item->quantity) {
                throw new InsufficientOrderStockException($this->stockErrorDetails($product, $item));
            }

            $stockBefore = (int) $product->stock;
            $quantity = (int) $item->quantity;
            $product->stock -= $item->quantity;
            $product->save();

            $this->recordStockMovement(
                $order,
                $product,
                'sale',
                -$quantity,
                $stockBefore,
                (int) $product->stock,
                "Stock deducted for order #{$order->id}: {$product->name}",
                null,
                $actor
            );
        }
    }

    public function restoreOrderStock(Order $order, ?User $actor = null): void
    {
        $order->loadMissing(['items', 'items.variant']);

        foreach ($order->items as $item) {
            $product = Product::whereKey($item->product_id)->lockForUpdate()->first();

            if (! $product) {
                continue;
            }

            if ($item->product_variant_id) {
                $variant = ProductVariant::whereKey($item->product_variant_id)->lockForUpdate()->first();

                if (! $variant || (int) $variant->product_id !== (int) $product->id) {
                    throw new \RuntimeException('Variant no longer matches product: ' . $product->name);
                }

                $stockBefore = (int) $variant->stock_quantity;
                $quantity = (int) $item->quantity;
                $variant->stock_quantity = $stockBefore + $quantity;
                $variant->save();
                $this->productStockService->syncProductStockFromActiveVariants($product);
                $product->refresh();

                $this->recordStockMovement(
                    $order,
                    $product,
                    'restore',
                    $quantity,
                    $stockBefore,
                    (int) $variant->stock_quantity,
                    "Stock restored from order #{$order->id}: {$product->name}",
                    $variant,
                    $actor
                );

                continue;
            }

            $stockBefore = (int) $product->stock;
            $quantity = (int) $item->quantity;
            $product->stock += $item->quantity;
            $product->save();

            $this->recordStockMovement(
                $order,
                $product,
                'restore',
                $quantity,
                $stockBefore,
                (int) $product->stock,
                "Stock restored from order #{$order->id}: {$product->name}",
                null,
                $actor
            );
        }
    }

    private function recordStockMovement(
        Order $order,
        Product $product,
        string $type,
        int $quantityChange,
        int $stockBefore,
        int $stockAfter,
        ?string $note = null,
        ?ProductVariant $variant = null,
        ?User $actor = null
    ): void {
        StockMovement::create([
            'product_id' => $product->id,
            'product_variant_id' => $variant?->id,
            'user_id' => $actor?->id,
            'order_id' => $order->id,
            'type' => $type,
            'quantity_change' => $quantityChange,
            'stock_before' => $stockBefore,
            'stock_after' => $stockAfter,
            'purchase_cost' => $variant?->purchase_cost ?? $product->purchase_cost,
            'note' => $note,
        ]);
    }

    private function stockErrorDetails(Product $product, $item, ?ProductVariant $variant = null): array
    {
        return [
            'product_id' => $product->id,
            'product_code' => $item->product_code ?: $product->product_code,
            'product_name' => $item->product_name ?: $product->name,
            'product_variant_id' => $variant?->id,
            'variant_sku' => $variant?->variant_sku,
            'selected_color' => $item->selected_color ?: $variant?->color,
            'selected_size' => $item->selected_size ?: $variant?->size,
            'required_quantity' => (int) $item->quantity,
            'available_stock' => (int) ($variant?->stock_quantity ?? $product->stock),
        ];
    }
}
