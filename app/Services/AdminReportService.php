<?php

namespace App\Services;

use App\Models\Customer;
use App\Models\Order;
use App\Models\Product;
use App\Models\StockMovement;
use Illuminate\Support\Collection;

class AdminReportService
{
    public function rows(string $report, array $filters = []): Collection
    {
        return match ($report) {
            'sales_daily' => $this->salesDaily($filters),
            'sales_monthly' => $this->salesMonthly($filters),
            'best_seller' => $this->bestSellers($filters),
            'stock' => $this->stock($filters),
            'customer' => $this->customers($filters),
            'profit' => $this->profit($filters),
            'stock_in' => $this->stockIn($filters),
            default => collect(),
        };
    }

    private function completedOrders(array $filters): Collection
    {
        return $this->orders($filters)
            ->where('status', 'completed')
            ->values();
    }

    private function orders(array $filters): Collection
    {
        $query = Order::with(['items', 'items.variant']);

        if (!empty($filters['date_from'])) {
            $query->whereDate('created_at', '>=', $filters['date_from']);
        }

        if (!empty($filters['date_to'])) {
            $query->whereDate('created_at', '<=', $filters['date_to']);
        }

        if (!empty($filters['status']) && $filters['status'] !== 'all') {
            $query->where('status', $filters['status']);
        }

        return $query->get();
    }

    private function salesDaily(array $filters): Collection
    {
        return $this->salesGrouped($filters, fn (Order $order) => $order->created_at?->timezone('Asia/Phnom_Penh')->format('Y-m-d'));
    }

    private function salesMonthly(array $filters): Collection
    {
        return $this->salesGrouped($filters, fn (Order $order) => $order->created_at?->timezone('Asia/Phnom_Penh')->format('Y-m'));
    }

    private function salesGrouped(array $filters, callable $keyResolver): Collection
    {
        return $this->completedOrders($filters)
            ->groupBy($keyResolver)
            ->map(function (Collection $orders, string $key) {
                $payments = $orders
                    ->groupBy(fn (Order $order) => $order->payment_method ?: 'N/A')
                    ->map->count();

                $gross = $orders->sum(fn (Order $order) => $this->orderGrossSales($order));
                $productDiscounts = $orders->sum(fn (Order $order) => $this->orderProductDiscounts($order));
                $orderDiscounts = $orders->sum(fn (Order $order) => (float) ($order->discount_amount ?? 0));
                $net = $orders->sum(fn (Order $order) => $this->orderNetSales($order));
                $onlineSales = $orders
                    ->reject(fn (Order $order) => $order->order_type === 'walk_in')
                    ->sum(fn (Order $order) => $this->orderNetSales($order));
                $walkInSales = $orders
                    ->filter(fn (Order $order) => $order->order_type === 'walk_in')
                    ->sum(fn (Order $order) => $this->orderNetSales($order));

                return [
                    'period' => $key,
                    'orders' => $orders->count(),
                    'items_sold' => $orders->sum(fn (Order $order) => $order->items->sum('quantity')),
                    'gross_sales' => round($gross, 2),
                    'product_discounts' => round($productDiscounts, 2),
                    'order_discounts' => round($orderDiscounts, 2),
                    'discounts' => round($productDiscounts + $orderDiscounts, 2),
                    'net_sales' => round($net, 2),
                    'online_sales' => round($onlineSales, 2),
                    'walk_in_sales' => round($walkInSales, 2),
                    'payment_methods' => $payments,
                ];
            })
            ->sortByDesc('period')
            ->values();
    }

    private function bestSellers(array $filters): Collection
    {
        $productMap = Product::with('category')->get()->keyBy('id');

        return $this->completedOrders($filters)
            ->flatMap(fn (Order $order) => $order->items)
            ->filter(function ($item) use ($filters, $productMap) {
                $product = $productMap->get($item->product_id);

                if (!empty($filters['category_id']) && (int) ($product?->category_id) !== (int) $filters['category_id']) {
                    return false;
                }

                $search = strtolower(trim($filters['search'] ?? ''));
                if ($search === '') {
                    return true;
                }

                return str_contains(strtolower(implode(' ', [
                    $item->product_name,
                    $item->product_code,
                    $product?->name,
                    $product?->product_code,
                    $item->variant?->variant_sku,
                ])), $search);
            })
            ->groupBy('product_id')
            ->map(function (Collection $items, int|string $productId) use ($productMap) {
                $product = $productMap->get($productId);
                $variants = $items
                    ->groupBy(fn ($item) => $item->product_variant_id ?: 'product_level')
                    ->map(function (Collection $variantItems, string|int $variantId) {
                        $variant = $variantItems->first()->variant;

                        return [
                            'variant_id' => $variantId === 'product_level' ? null : (int) $variantId,
                            'variant_sku' => $variant?->variant_sku,
                            'color' => $variant?->color,
                            'size' => $variant?->size,
                            'size_type' => $variant?->size_type,
                            'quantity_sold' => (int) $variantItems->sum('quantity'),
                            'sales_amount' => round($variantItems->sum(fn ($item) => (float) $item->price * (int) $item->quantity), 2),
                        ];
                    })
                    ->sortByDesc('quantity_sold')
                    ->values();

                return [
                    'product_id' => (int) $productId,
                    'product' => $items->first()->product_name ?: $product?->name,
                    'product_code' => $items->first()->product_code ?: $product?->product_code,
                    'category' => $product?->category?->name,
                    'quantity_sold' => (int) $items->sum('quantity'),
                    'sales_amount' => round($items->sum(fn ($item) => (float) $item->price * (int) $item->quantity), 2),
                    'variants' => $variants,
                ];
            })
            ->sortByDesc('quantity_sold')
            ->values()
            ->map(fn (array $row, int $index) => ['rank' => $index + 1, ...$row]);
    }

    private function stock(array $filters): Collection
    {
        $products = Product::with(['category', 'variants'])->get();

        return $products->flatMap(function (Product $product) use ($filters) {
            if (!empty($filters['category_id']) && (int) $product->category_id !== (int) $filters['category_id']) {
                return [];
            }

            if ($product->variants->isEmpty()) {
                $stock = (int) $product->stock;

                return [[
                    'product_id' => $product->id,
                    'product' => $product->name,
                    'product_code' => $product->product_code,
                    'category' => $product->category?->name,
                    'variant_id' => null,
                    'variant_sku' => null,
                    'color' => null,
                    'size' => null,
                    'size_type' => null,
                    'stock_quantity' => $stock,
                    'stock_status' => $stock <= 0 ? 'out_of_stock' : ($stock <= 5 ? 'low_stock' : 'in_stock'),
                    'purchase_cost' => $product->purchase_cost,
                    'selling_price' => $product->selling_price,
                    'stock_value' => $product->purchase_cost === null ? null : round((float) $product->purchase_cost * $stock, 2),
                    'is_active' => (bool) $product->is_active,
                ]];
            }

            return $product->variants
                ->where('is_active', true)
                ->map(function ($variant) use ($product) {
                    $stock = (int) $variant->stock_quantity;

                    return [
                        'product_id' => $product->id,
                        'product' => $product->name,
                        'product_code' => $product->product_code,
                        'category' => $product->category?->name,
                        'variant_id' => $variant->id,
                        'variant_sku' => $variant->variant_sku,
                        'color' => $variant->color,
                        'size' => $variant->size,
                        'size_type' => $variant->size_type,
                        'stock_quantity' => $stock,
                        'stock_status' => $stock <= 0 ? 'out_of_stock' : ($stock <= (int) ($variant->low_stock_threshold ?? 5) ? 'low_stock' : 'in_stock'),
                        'purchase_cost' => $variant->purchase_cost,
                        'selling_price' => $variant->selling_price ?? $product->selling_price,
                        'stock_value' => $variant->purchase_cost === null ? null : round((float) $variant->purchase_cost * $stock, 2),
                        'is_active' => (bool) $variant->is_active,
                    ];
                });
        })->values();
    }

    private function customers(array $filters): Collection
    {
        $orders = $this->orders($filters);
        $profiles = Customer::with('user:id,name,email')->get()->keyBy('user_id');

        return $orders
            ->groupBy(fn (Order $order) => $order->user_id ?: $order->customer_email ?: $order->customer_phone ?: $order->id)
            ->map(function (Collection $customerOrders, string|int $key) use ($profiles) {
                $first = $customerOrders->first();
                $profile = $profiles->get($first->user_id);
                $completed = $customerOrders->where('status', 'completed');

                return [
                    'customer' => $profile?->user?->name ?: $first->customer_name,
                    'email' => $profile?->user?->email ?: $first->customer_email,
                    'phone' => $profile?->phone ?: $first->customer_phone,
                    'orders' => $customerOrders->count(),
                    'items_purchased' => $completed->sum(fn (Order $order) => $order->items->sum('quantity')),
                    'total_purchased_amount' => round($completed->sum('total_amount'), 2),
                    'last_order_date' => optional($customerOrders->sortByDesc('created_at')->first()?->created_at)->toISOString(),
                ];
            })
            ->values();
    }

    private function profit(array $filters): Collection
    {
        return $this->saleMovements($filters)
            ->map(function (StockMovement $movement) {
                $item = $movement->order?->items
                    ->first(fn ($orderItem) =>
                        (int) $orderItem->product_id === (int) $movement->product_id &&
                        (string) ($orderItem->product_variant_id ?? '') === (string) ($movement->product_variant_id ?? '')
                    );
                $quantity = abs((int) $movement->quantity_change);
                $purchaseCost = $movement->purchase_cost;
                $reliable = $movement->product_variant_id && $item && $purchaseCost !== null;

                return [
                    'date' => optional($movement->created_at)->toISOString(),
                    'order_id' => $movement->order_id,
                    'product' => $movement->product?->name,
                    'variant_sku' => $movement->variant?->variant_sku,
                    'quantity_sold' => $quantity,
                    'revenue' => $reliable ? round((float) $item->price * $quantity, 2) : null,
                    'cost' => $reliable ? round((float) $purchaseCost * $quantity, 2) : null,
                    'profit' => $reliable ? round(((float) $item->price - (float) $purchaseCost) * $quantity, 2) : null,
                    'cost_available' => (bool) $reliable,
                ];
            })
            ->values();
    }

    private function stockIn(array $filters): Collection
    {
        return $this->stockMovements($filters)
            ->whereIn('type', ['initial_stock', 'add_stock'])
            ->map(function (StockMovement $movement) {
                $quantity = max(0, (int) $movement->quantity_change);

                return [
                    'date' => optional($movement->created_at)->toISOString(),
                    'product' => $movement->product?->name,
                    'product_code' => $movement->product?->product_code,
                    'category' => $movement->product?->category?->name,
                    'variant_sku' => $movement->variant?->variant_sku,
                    'color' => $movement->variant?->color,
                    'size' => $movement->variant?->size,
                    'size_type' => $movement->variant?->size_type,
                    'quantity_added' => $quantity,
                    'purchase_cost' => $movement->purchase_cost,
                    'total_purchase_cost' => $movement->purchase_cost === null ? null : round((float) $movement->purchase_cost * $quantity, 2),
                    'stock_before' => $movement->stock_before,
                    'stock_after' => $movement->stock_after,
                    'user' => $movement->user?->name,
                    'movement_type' => $movement->type,
                    'note' => $movement->note,
                ];
            })
            ->values();
    }

    private function saleMovements(array $filters): Collection
    {
        return $this->stockMovements($filters)->where('type', 'sale')->values();
    }

    private function stockMovements(array $filters): Collection
    {
        $query = StockMovement::with(['product.category', 'variant', 'user:id,name', 'order.items']);

        if (!empty($filters['date_from'])) {
            $query->whereDate('created_at', '>=', $filters['date_from']);
        }

        if (!empty($filters['date_to'])) {
            $query->whereDate('created_at', '<=', $filters['date_to']);
        }

        if (!empty($filters['category_id'])) {
            $query->whereHas('product', fn ($productQuery) => $productQuery->where('category_id', $filters['category_id']));
        }

        if (!empty($filters['search'])) {
            $search = trim($filters['search']);
            $query->where(function ($movementQuery) use ($search) {
                $movementQuery
                    ->where('note', 'like', "%{$search}%")
                    ->orWhereHas('product', function ($productQuery) use ($search) {
                        $productQuery
                            ->where('name', 'like', "%{$search}%")
                            ->orWhere('product_code', 'like', "%{$search}%");
                    })
                    ->orWhereHas('variant', function ($variantQuery) use ($search) {
                        $variantQuery
                            ->where('variant_sku', 'like', "%{$search}%")
                            ->orWhere('color', 'like', "%{$search}%")
                            ->orWhere('size', 'like', "%{$search}%");
                    });
            });
        }

        return $query->get();
    }

    private function orderSubtotal(Order $order): float
    {
        if ($order->subtotal_amount !== null) {
            return (float) $order->subtotal_amount;
        }

        return (float) $order->items->sum(fn ($item) => (float) $item->price * (int) $item->quantity);
    }

    private function orderGrossSales(Order $order): float
    {
        return (float) $order->items->sum(function ($item) {
            $unitPrice = $item->original_unit_price === null
                ? (float) $item->price
                : (float) $item->original_unit_price;

            return $unitPrice * (int) $item->quantity;
        });
    }

    private function orderProductDiscounts(Order $order): float
    {
        return (float) $order->items->sum(fn ($item) => (float) ($item->line_discount_amount ?? 0));
    }

    private function orderNetSales(Order $order): float
    {
        return max(0, $this->orderSubtotal($order) - (float) ($order->discount_amount ?? 0));
    }
}
