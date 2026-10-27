<?php

namespace App\Http\Controllers\Api;

use App\Exceptions\InsufficientOrderStockException;
use App\Exceptions\CheckoutStockUnavailableException;
use App\Http\Controllers\Controller;
use App\Models\ActivityLog;
use App\Models\Order;
use App\Models\OrderItem;
use App\Models\Product;
use App\Models\ProductVariant;
use App\Services\OrderStockService;
use App\Services\PayWayQrPaymentService;
use App\Services\PaymentTransactionService;
use App\Services\TelegramOrderNotifier;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Log;

class OrderController extends Controller
{
    public function __construct(
        private TelegramOrderNotifier $telegramOrderNotifier,
        private OrderStockService $orderStockService,
        private PaymentTransactionService $paymentTransactionService,
        private PayWayQrPaymentService $payWayQrPaymentService
    )
    {
    }

    private function actorLabel(Request $request): string
    {
        $user = $request->user();

        if (!$user) {
            return 'System';
        }

        $name = $user->name ? "{$user->name} " : '';

        return trim("{$name}<{$user->email}> (#{$user->id}, {$user->role})");
    }

    private function logOrderAction(Request $request, Order $order, string $action, string $description): void
    {
        ActivityLog::create([
            'admin_id' => $request->user()?->id,
            'target_user_id' => $order->user_id,
            'action' => $action,
            'description' => $description,
        ]);
    }

    public function index(Request $request)
    {
        $user = $request->user();

        $query = Order::with(['items', 'items.variant'])->latest();

        // Customer can see only own orders
        if ($user->role === 'customer') {
            $query->where('user_id', $user->id);

            return response()->json($query->get()
                ->map(fn (Order $order) => $this->customerSafeOrder($order))
                ->values());
        }

        // Admin and staff can see all orders
        return response()->json($query->get());
    }

    public function show(Request $request, $id)
    {
        $order = Order::with(['items', 'items.variant'])->findOrFail($id);

        if ($request->user()->role === 'customer' && (int) $order->user_id !== (int) $request->user()->id) {
            return response()->json([
                'message' => 'Unauthorized',
            ], 403);
        }

        if ($request->user()->role === 'customer') {
            return response()->json($this->customerSafeOrder($order));
        }

        return response()->json($order);
    }

    private function customerSafeOrder(Order $order): array
    {
        return [
            'id' => $order->id,
            'user_id' => $order->user_id,
            'order_type' => $order->order_type,
            'customer_name' => $order->customer_name,
            'customer_phone' => $order->customer_phone,
            'customer_email' => $order->customer_email,
            'telegram_number' => $order->telegram_number,
            'address_detail' => $order->address_detail,
            'province' => $order->province,
            'district_khan' => $order->district_khan,
            'commune_sangkat' => $order->commune_sangkat,
            'village' => $order->village,
            'delivery_note' => $order->delivery_note,
            'delivery_location' => $order->delivery_location,
            'shipping_method' => $order->shipping_method,
            'locale' => $order->locale,
            'shipping_fee' => $order->shipping_fee,
            'payment_method' => $order->payment_method,
            'subtotal_amount' => $order->subtotal_amount,
            'discount_amount' => $order->discount_amount,
            'total_amount' => $order->total_amount,
            'status' => $order->status,
            'created_at' => $order->created_at,
            'updated_at' => $order->updated_at,
            'items' => $order->items->map(fn (OrderItem $item) => [
                'id' => $item->id,
                'order_id' => $item->order_id,
                'product_id' => $item->product_id,
                'product_variant_id' => $item->product_variant_id,
                'product_name' => $item->product_name,
                'product_code' => $item->product_code,
                'quantity' => $item->quantity,
                'selected_color' => $item->selected_color,
                'selected_size' => $item->selected_size,
                'price' => $item->price,
                'original_unit_price' => $item->original_unit_price,
                'line_discount_amount' => $item->line_discount_amount,
                'variant' => $item->variant ? [
                    'id' => $item->variant->id,
                    'variant_sku' => $item->variant->variant_sku,
                    'color' => $item->variant->color,
                    'size' => $item->variant->size,
                    'size_type' => $item->variant->size_type,
                ] : null,
            ])->values(),
        ];
    }

    public function store(Request $request)
    {
        if ($request->user()?->role !== 'customer') {
            return response()->json([
                'message' => 'Admin and staff users must use the walk-in sale flow.',
                'error_code' => 'customer_checkout_only',
            ], 403);
        }

        $request->validate([
            'customer_name' => 'required|string|max:255',
            'customer_phone' => [
                'required',
                'regex:/^0[0-9\-\s]{8,12}$/'
            ],
            'customer_email' => 'nullable|email|max:255',
            'telegram_number' => 'nullable|string|max:50',
            'address_detail' => 'nullable|string',
            'delivery_location' => 'required|string|max:255',
            'province' => 'required|string|max:255',
            'district_khan' => 'required|string|max:255',
            'commune_sangkat' => 'required|string|max:255',
            'village' => 'required|string|max:255',
            'delivery_note' => 'nullable|string',
            'shipping_method' => 'required|in:VET,J&T Express',
            'locale' => 'nullable|in:EN,KH,CN',
            'shipping_fee' => 'nullable|numeric|min:0',
            'payment_method' => 'nullable|in:ABA,ACLEDA,KHQR',
            'cart' => 'required|array|min:1',
            'cart.*.id' => 'required|integer|exists:products,id',
            'cart.*.product_variant_id' => 'nullable|integer|exists:product_variants,id',
            'cart.*.quantity' => 'required|integer|min:1',
            'cart.*.options' => 'nullable|array',
            'cart.*.options.color' => 'nullable|string|max:255',
            'cart.*.options.size' => 'nullable|string|max:255',
        ]);

        $cleanPhone = preg_replace('/\D/', '', $request->customer_phone);
        $paymentMethod = $request->input('payment_method', 'KHQR');

        DB::beginTransaction();

        try {
            DB::table('users')
                ->where('id', $request->user()->id)
                ->lockForUpdate()
                ->value('id');

            $subtotalAmount = 0;
            $shoeQuantity = 0;
            $stockIssues = [];

            foreach ($request->cart as $item) {
                $orderedQty = (int) $item['quantity'];
                $product = Product::with('category')->find($item['id']);
                if (! $product) {
                    $stockIssues[] = [
                        'product_id' => (int) $item['id'],
                        'variant_id' => $item['product_variant_id'] ?? null,
                        'product_name' => null,
                        'product_code' => null,
                        'variant_label' => null,
                        'requested_quantity' => $orderedQty,
                        'available_quantity' => 0,
                        'reason' => 'product_unavailable',
                    ];
                    continue;
                }

                $variantId = $item['product_variant_id'] ?? null;
                $variant = null;
                if ($variantId) {
                    $variant = ProductVariant::whereKey($variantId)
                        ->where('product_id', $product->id)
                        ->first();
                    if (! $variant || ! $variant->is_active) {
                        $stockIssues[] = [
                            'product_id' => $product->id,
                            'variant_id' => (int) $variantId,
                            'product_name' => $product->name,
                            'product_code' => $product->product_code,
                            'variant_label' => $variant ? $this->checkoutVariantLabel($variant) : null,
                            'requested_quantity' => $orderedQty,
                            'available_quantity' => 0,
                            'reason' => 'variant_unavailable',
                        ];
                        continue;
                    }
                } elseif ($product->variants()->exists()) {
                    throw new \RuntimeException('Please select a product variant');
                }

                $availableQty = (int) ($variant?->stock_quantity ?? $product->stock);
                if ($availableQty < $orderedQty) {
                    $stockIssues[] = [
                        'product_id' => $product->id,
                        'variant_id' => $variant?->id,
                        'product_name' => $product->name,
                        'product_code' => $product->product_code,
                        'variant_label' => $variant ? $this->checkoutVariantLabel($variant) : null,
                        'requested_quantity' => $orderedQty,
                        'available_quantity' => $availableQty,
                        'reason' => $availableQty === 0 ? 'out_of_stock' : 'insufficient_stock',
                    ];
                    continue;
                }

                $unitPrice = $variant?->selling_price ?? $product->selling_price;
                $subtotalAmount += $unitPrice * $orderedQty;
                $shoeQuantity += $this->isShoeProduct($product) ? $orderedQty : 0;
            }

            if ($stockIssues) {
                throw new CheckoutStockUnavailableException($stockIssues);
            }

            $discountAmount = 0.0;

            if ($request->user()->role === 'customer') {
                $previousCompletedOrders = Order::where('user_id', $request->user()->id)
                    ->where('status', 'completed')
                    ->lockForUpdate()
                    ->count();
                $discountAmount = min(
                    $this->repeatCustomerOfferAmount($previousCompletedOrders + 1),
                    (float) $subtotalAmount
                );
            }
            $shippingMethod = $request->input('shipping_method');
            $locale = $this->normalizeLocale($request->input('locale'));
            $shippingFee = $this->calculateShippingFee($request->province, $shoeQuantity);
            $totalAmount = max(0, $subtotalAmount - $discountAmount) + $shippingFee;
            $addressDetail = trim((string) $request->input('address_detail', ''));

            $order = Order::create([
                'user_id' => $request->user()->id,
                'order_type' => 'online',
                'customer_name' => $request->customer_name,
                'customer_phone' => $cleanPhone,
                'customer_email' => $request->customer_email,
                'telegram_number' => $request->telegram_number,
                'address_detail' => $addressDetail,
                'province' => $request->province,
                'district_khan' => $request->district_khan,
                'commune_sangkat' => $request->commune_sangkat,
                'village' => $request->village,
                'delivery_note' => $request->delivery_note,
                'delivery_location' => $request->delivery_location,
                'shipping_method' => $shippingMethod,
                'locale' => $locale,
                'shipping_fee' => $shippingFee,
                'payment_method' => $paymentMethod,
                'subtotal_amount' => $subtotalAmount,
                'discount_amount' => $discountAmount,
                'total_amount' => $totalAmount,
                'status' => 'pending',
            ]);

            foreach ($request->cart as $item) {
                $product = Product::findOrFail($item['id']);
                $variant = $this->resolveVariant($item['product_variant_id'] ?? null, $product);
                $orderedQty = (int) $item['quantity'];
                $options = $this->normalizeOptions($item['options'] ?? []);
                $unitPrice = $variant?->selling_price ?? $product->selling_price;
                $discountSnapshot = $this->discountSnapshot($product, $variant, (float) $unitPrice, $orderedQty);

                OrderItem::create([
                    'order_id' => $order->id,
                    'product_id' => $product->id,
                    'product_variant_id' => $variant?->id,
                    'product_name' => $product->name,
                    'product_code' => $product->product_code,
                    'price' => $unitPrice,
                    'original_unit_price' => $discountSnapshot['original_unit_price'],
                    'line_discount_amount' => $discountSnapshot['line_discount_amount'],
                    'quantity' => $orderedQty,
                    ...$options,
                ]);

            }

            $paymentTransaction = null;

            if ($request->user()->role === 'customer' && $paymentMethod === 'ABA') {
                $paymentTransaction = $this->paymentTransactionService->createAttempt(
                    $order,
                    'aba_payway',
                    'ABA',
                    $totalAmount,
                    'USD',
                    $request->user()
                );
            }

            DB::commit();

            $paymentSimulator = $paymentTransaction ? [
                'redirect_url' => "/payment-simulator/{$paymentTransaction->merchant_tran_id}",
                'merchant_tran_id' => $paymentTransaction->merchant_tran_id,
            ] : null;
            $paymentGateway = null;

            if ($paymentTransaction && filter_var(config('payway.enabled'), FILTER_VALIDATE_BOOLEAN)) {
                $qrResult = $this->payWayQrPaymentService->create($order->load(['items']), $paymentTransaction);
                $paymentTransaction = $qrResult['payment_transaction'];

                if (! $qrResult['successful']) {
                    return response()->json([
                        'message' => 'ABA payment could not be initialized.',
                        'error_code' => 'payway_qr_failed',
                        'order' => $order->load(['items', 'items.variant']),
                        'payment_transaction' => $paymentTransaction,
                    ], 422);
                }

                $paymentSimulator = null;
                $paymentGateway = $qrResult['payment_gateway'];
            }

            return response()->json([
                'message' => 'Order placed successfully',
                'order' => $order->load(['items', 'items.variant']),
                'payment_transaction' => $paymentTransaction,
                'payment_simulator' => $paymentSimulator,
                'payment_gateway' => $paymentGateway,
            ], 201);
        } catch (\Throwable $e) {
            DB::rollBack();

            if ($e instanceof CheckoutStockUnavailableException) {
                return response()->json([
                    'message' => 'One or more cart items are unavailable in the requested quantity.',
                    'code' => 'checkout_stock_unavailable',
                    'stock_issues' => $e->issues(),
                ], 422);
            }

            Log::error('Checkout failed', [
                'user_id' => $request->user()?->id,
                'payment_method' => $request->input('payment_method'),
                'exception' => get_class($e),
                'error' => $e->getMessage(),
            ]);

            $statusCode = $e instanceof \RuntimeException ? 422 : 500;

            return response()->json([
                'message' => 'Checkout failed',
                'error' => $e->getMessage(),
            ], $statusCode);
        }
    }

    public function storeWalkIn(Request $request)
    {
        if (!in_array($request->user()->role, ['admin', 'staff'])) {
            return response()->json([
                'message' => 'Unauthorized',
            ], 403);
        }

        $request->validate([
            'customer_name' => 'nullable|string|max:255',
            'customer_phone' => 'nullable|string|max:50',
            'customer_email' => 'nullable|email|max:255',
            'telegram_number' => 'nullable|string|max:50',
            'locale' => 'nullable|in:EN,KH,CN',
            'payment_method' => 'required|in:Cash,ABA,ACLEDA,KHQR',
            'cart' => 'required|array|min:1',
            'cart.*.id' => 'required|integer|exists:products,id',
            'cart.*.product_variant_id' => 'nullable|integer|exists:product_variants,id',
            'cart.*.quantity' => 'required|integer|min:1',
            'cart.*.options' => 'nullable|array',
            'cart.*.options.color' => 'nullable|string|max:255',
            'cart.*.options.size' => 'nullable|string|max:255',
        ]);

        DB::beginTransaction();

        try {
            $subtotalAmount = 0;

            foreach ($request->cart as $item) {
                $product = Product::findOrFail($item['id']);
                $variant = $this->resolveVariant($item['product_variant_id'] ?? null, $product);
                $orderedQty = (int) $item['quantity'];
                $unitPrice = $variant?->selling_price ?? $product->selling_price;
                $subtotalAmount += $unitPrice * $orderedQty;
            }

            $order = Order::create([
                'user_id' => null,
                'order_type' => 'walk_in',
                'customer_name' => trim((string) $request->input('customer_name', '')) ?: 'Walk-in Customer',
                'customer_phone' => trim((string) $request->input('customer_phone', '')),
                'customer_email' => $request->input('customer_email'),
                'telegram_number' => $request->input('telegram_number'),
                'address_detail' => null,
                'province' => null,
                'district_khan' => null,
                'commune_sangkat' => null,
                'village' => null,
                'delivery_note' => null,
                'delivery_location' => null,
                'shipping_method' => null,
                'locale' => $this->normalizeLocale($request->input('locale')),
                'shipping_fee' => 0,
                'payment_method' => $request->input('payment_method'),
                'subtotal_amount' => $subtotalAmount,
                'discount_amount' => 0,
                'total_amount' => $subtotalAmount,
                'status' => 'pending',
            ]);

            foreach ($request->cart as $item) {
                $product = Product::findOrFail($item['id']);
                $variant = $this->resolveVariant($item['product_variant_id'] ?? null, $product);
                $orderedQty = (int) $item['quantity'];
                $options = $this->normalizeOptions($item['options'] ?? []);
                $unitPrice = $variant?->selling_price ?? $product->selling_price;
                $discountSnapshot = $this->discountSnapshot($product, $variant, (float) $unitPrice, $orderedQty);

                OrderItem::create([
                    'order_id' => $order->id,
                    'product_id' => $product->id,
                    'product_variant_id' => $variant?->id,
                    'product_name' => $product->name,
                    'product_code' => $product->product_code,
                    'price' => $unitPrice,
                    'original_unit_price' => $discountSnapshot['original_unit_price'],
                    'line_discount_amount' => $discountSnapshot['line_discount_amount'],
                    'quantity' => $orderedQty,
                    ...$options,
                ]);
            }

            $order->load(['items', 'items.variant']);
            $this->deductOrderStock($request, $order);
            $order->status = 'completed';
            $order->save();

            $this->logOrderAction(
                $request,
                $order,
                'create_walk_in_sale',
                $this->actorLabel($request) . " created walk-in sale #{$order->id} (customer: {$order->customer_name}, total: $" . number_format((float) $order->total_amount, 2) . ")"
            );

            DB::commit();

            return response()->json([
                'message' => 'Walk-in sale created successfully',
                'order' => $order->load(['items', 'items.variant']),
            ], 201);
        } catch (\Throwable $e) {
            DB::rollBack();

            if ($e instanceof InsufficientOrderStockException) {
                return response()->json([
                    'message' => 'Walk-in sale failed',
                    'error_code' => 'insufficient_stock',
                    'stock_error' => $e->details(),
                ], 422);
            }

            Log::error('Walk-in sale failed', [
                'user_id' => $request->user()?->id,
                'payment_method' => $request->input('payment_method'),
                'exception' => get_class($e),
                'error' => $e->getMessage(),
            ]);

            $statusCode = $e instanceof \RuntimeException ? 422 : 500;

            return response()->json([
                'message' => 'Walk-in sale failed',
                'error' => $e->getMessage(),
            ], $statusCode);
        }
    }

    public function updateStatus(Request $request, $id)
    {
        if (!in_array($request->user()->role, ['admin', 'staff'])) {
            return response()->json([
                'message' => 'Unauthorized'
            ], 403);
        }

        $request->validate([
            'status' => 'required|in:pending,completed,cancelled'
        ]);

        DB::beginTransaction();

        try {
            $order = Order::with(['items', 'items.variant'])->findOrFail($id);

            $oldStatus = $order->status;
            $newStatus = $request->status;

            if ($oldStatus !== 'completed' && $newStatus === 'completed') {
                $this->deductOrderStock($request, $order);
            }

            if ($oldStatus === 'completed' && $newStatus !== 'completed') {
                $this->restoreOrderStock($request, $order);
            }

            $order->status = $newStatus;
            $order->save();

            $this->logOrderAction(
                $request,
                $order,
                'update_order_status',
                $this->actorLabel($request) . " changed order #{$order->id} status: {$oldStatus} -> {$newStatus} (customer: {$order->customer_name}, phone: {$order->customer_phone}, total: $" . number_format((float) $order->total_amount, 2) . ")"
            );

            DB::commit();

            if ($oldStatus !== 'completed'
                && $newStatus === 'completed'
                && $order->order_type === 'online') {
                $this->telegramOrderNotifier->sendOrderPreparationNotification($order);
            }

            return response()->json([
                'message' => 'Order status updated',
                'order' => $order->load(['items', 'items.variant']),
            ]);
        } catch (\Throwable $e) {
            DB::rollBack();

            if ($e instanceof InsufficientOrderStockException) {
                return response()->json([
                    'message' => 'Failed to update order status',
                    'error_code' => 'insufficient_stock',
                    'stock_error' => $e->details(),
                ], 422);
            }

            $statusCode = $e instanceof \RuntimeException ? 422 : 500;

            return response()->json([
                'message' => 'Failed to update order status',
                'error' => $e->getMessage(),
            ], $statusCode);
        }
    }

    public function markChecked(Request $request, $id)
    {
        if (!in_array($request->user()->role, ['admin', 'staff'])) {
            return response()->json([
                'message' => 'Unauthorized'
            ], 403);
        }

        $order = Order::with('items')->findOrFail($id);

        $order->is_checked = true;
        $order->checked_at = now();
        $order->checked_by = $request->user()->id;
        $order->save();

        $this->logOrderAction(
            $request,
            $order,
            'check_order',
            $this->actorLabel($request) . " checked order #{$order->id} (customer: {$order->customer_name}, phone: {$order->customer_phone}, total: $" . number_format((float) $order->total_amount, 2) . ")"
        );

        return response()->json([
            'message' => 'Order checked',
            'order' => $order->load(['items', 'items.variant']),
        ]);
    }

    private function deductOrderStock(Request $request, Order $order): void
    {
        $this->orderStockService->deductOrderStock($order, $request->user());
    }

    private function restoreOrderStock(Request $request, Order $order): void
    {
        $this->orderStockService->restoreOrderStock($order, $request->user());
    }

    private function normalizeLocale(?string $locale): string
    {
        $locale = strtoupper(trim((string) $locale));

        return in_array($locale, ['EN', 'KH', 'CN'], true) ? $locale : 'EN';
    }

    private function calculateShippingFee(?string $province, int $shoeQuantity): float
    {
        if ($shoeQuantity >= 2) {
            return 0.00;
        }

        return $this->isBanteayMeanchey($province) ? 2.00 : 3.00;
    }

    private function isBanteayMeanchey(?string $province): bool
    {
        $normalized = strtolower(trim((string) $province));
        $normalized = preg_replace('/[^a-z]/', '', $normalized);

        return in_array($normalized, [
            'banteaymeanchey',
            'bmc',
        ], true) || str_contains((string) $province, 'បន្ទាយមានជ័យ')
            || str_contains((string) $province, '班迭棉吉');
    }

    private function isShoeProduct(Product $product): bool
    {
        $categoryName = strtolower((string) $product->category?->name);

        return str_contains($categoryName, 'shoe')
            || str_contains($categoryName, 'shoes')
            || str_contains($categoryName, 'ស្បែកជើង')
            || str_contains($categoryName, '鞋');
    }

    private function normalizeOptions(array $options): array
    {
        return [
            'selected_color' => $this->cleanOption($options['color'] ?? null),
            'selected_size' => $this->cleanOption($options['size'] ?? null),
        ];
    }

    private function checkoutVariantLabel(ProductVariant $variant): ?string
    {
        $parts = array_values(array_filter([
            trim((string) $variant->color),
            filled($variant->size) ? 'Size '.trim((string) $variant->size) : null,
        ]));

        return $parts ? implode(' / ', $parts) : null;
    }

    private function resolveVariant($variantId, Product $product): ?ProductVariant
    {
        if (!$variantId) {
            if ($product->variants()->exists()) {
                throw new \RuntimeException('Please select a product variant');
            }

            return null;
        }

        $variant = ProductVariant::findOrFail($variantId);

        if ((int) $variant->product_id !== (int) $product->id) {
            throw new \RuntimeException('Selected variant does not belong to this product');
        }

        if (!$variant->is_active) {
            throw new \RuntimeException('Selected variant is not available');
        }

        return $variant;
    }

    private function discountSnapshot(Product $product, ?ProductVariant $variant, float $soldUnitPrice, int $quantity): array
    {
        $referencePrice = $variant?->original_price ?? $product->original_price ?? $soldUnitPrice;
        $originalUnitPrice = (float) $referencePrice;

        if ($originalUnitPrice <= $soldUnitPrice) {
            $originalUnitPrice = $soldUnitPrice;
        }

        return [
            'original_unit_price' => $originalUnitPrice,
            'line_discount_amount' => round(max(0, $originalUnitPrice - $soldUnitPrice) * $quantity, 2),
        ];
    }

    private function repeatCustomerOfferAmount(int $purchaseNumber): float
    {
        return match (true) {
            $purchaseNumber <= 1 => 0.0,
            $purchaseNumber === 2 => 2.0,
            $purchaseNumber === 3 => 3.0,
            $purchaseNumber === 4 => 4.0,
            default => 10.0,
        };
    }

    private function cleanOption($value): ?string
    {
        $value = is_string($value) ? trim($value) : null;
        return $value === '' ? null : $value;
    }
}
