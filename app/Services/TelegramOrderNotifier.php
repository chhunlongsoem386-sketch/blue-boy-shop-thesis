<?php

namespace App\Services;

use App\Models\Order;
use App\Models\Product;
use Illuminate\Contracts\Cache\LockTimeoutException;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\Http;
use Illuminate\Support\Facades\Log;

class TelegramOrderNotifier
{
    private const TELEGRAM_MEDIA_SETTLE_MICROSECONDS = 250000;
    private const PREPARATION_MAX_IMAGES = 10;
    private const PREPARATION_LOCK_TTL_SECONDS = 120;
    private const PREPARATION_LOCK_WAIT_SECONDS = 10;

    public function sendOrderPreparationNotification(Order $order): void
    {
        try {
            $lock = Cache::lock(
                'telegram:order-preparation:' . $order->id,
                self::PREPARATION_LOCK_TTL_SECONDS
            );

            try {
                $lock->block(self::PREPARATION_LOCK_WAIT_SECONDS, function () use ($order): void {
                    $freshOrder = Order::query()->find($order->id);

                    if (!$freshOrder
                        || $freshOrder->order_type !== 'online'
                        || $freshOrder->status !== 'completed'
                        || $freshOrder->telegram_preparation_notified_at !== null) {
                        return;
                    }

                    $botToken = config('services.telegram.bot_token');
                    $chatId = config('services.telegram.orders_chat_id');

                    if (!$botToken || !$chatId) {
                        Log::warning('Telegram order preparation notification skipped because its destination is not configured', [
                            'order_id' => $freshOrder->id,
                        ]);

                        return;
                    }

                    $freshOrder->loadMissing('items');
                    $productGroups = $this->productGroups($freshOrder);
                    $sentOrderImages = $this->sendOrderImages($freshOrder, $productGroups, $botToken, $chatId);

                    if ($sentOrderImages) {
                        $this->waitForTelegramMediaOrdering();
                    }

                    if ($this->sendTelegramMessage(
                        $freshOrder,
                        $botToken,
                        $chatId,
                        $this->buildMessage($freshOrder),
                        $this->buildReplyMarkup($freshOrder)
                    )) {
                        Order::query()
                            ->whereKey($freshOrder->id)
                            ->whereNull('telegram_preparation_notified_at')
                            ->update(['telegram_preparation_notified_at' => now()]);
                    }
                });
            } catch (LockTimeoutException) {
                $freshOrder = Order::query()->find($order->id);

                if (!$freshOrder
                    || $freshOrder->order_type !== 'online'
                    || $freshOrder->status !== 'completed'
                    || $freshOrder->telegram_preparation_notified_at !== null) {
                    return;
                }

                Log::warning('Telegram order preparation notification not sent because its lock wait expired while the order remained eligible and unnotified', [
                    'order_id' => $freshOrder->id,
                ]);
            }
        } catch (\Throwable $e) {
            Log::warning('Telegram order preparation notification error', [
                'order_id' => $order->id,
                'message' => $e->getMessage(),
            ]);
        }
    }

    private function buildMessage(Order $order): string
    {
        $order->loadMissing('items');
        $locale = $this->locale($order);
        $items = $order->items
            ->values()
            ->map(fn ($item, int $index) => $this->preparationItemText($item, $locale, $index + 1))
            ->implode("\n\n");
        $deliveryAddress = $this->deliveryAddress($order);

        return implode("\n\n", array_filter([
            '<b>📦 ' . $this->escape($this->label($locale, 'order')) . ' #' . (int) $order->id . '</b>',
            '<b>👤 ' . $this->escape($this->label($locale, 'customer_delivery')) . '</b>',
            filled($order->customer_name) ? $this->textFieldLine($locale, 'customer', $order->customer_name) : null,
            filled($order->customer_phone) ? $this->textFieldLine($locale, 'phone', $order->customer_phone) : null,
            filled($order->shipping_method) ? $this->textFieldLine($locale, 'delivery_method', $order->shipping_method) : null,
            $deliveryAddress ? $this->textFieldLine($locale, 'delivery_address', $deliveryAddress) : null,
            filled($order->delivery_note) ? $this->textFieldLine($locale, 'delivery_note', $order->delivery_note) : null,
            '<b>🛍 ' . $this->escape($this->label($locale, 'items_to_prepare')) . '</b>',
            $items,
        ], fn ($line) => $line !== null && $line !== ''));
    }

    private function escape(?string $value): string
    {
        return htmlspecialchars((string) $value, ENT_QUOTES | ENT_SUBSTITUTE, 'UTF-8');
    }

    private function textFieldLine(string $locale, string $key, ?string $value): string
    {
        return '<b>' . $this->escape($this->label($locale, $key)) . ':</b> ' . $this->escape($value);
    }

    private function deliveryAddress(Order $order): string
    {
        $deliveryLocation = trim((string) $order->delivery_location);
        $shippingMethod = trim((string) $order->shipping_method);

        if ($deliveryLocation !== '' && $shippingMethod !== '') {
            $normalizedLocation = mb_strtolower($deliveryLocation);
            $normalizedMethod = mb_strtolower($shippingMethod);

            if (str_starts_with($normalizedLocation, $normalizedMethod)
                && $normalizedLocation !== $normalizedMethod) {
                $deliveryLocation = trim(substr($deliveryLocation, strlen($shippingMethod)), " \t\n\r\0\x0B,;|-");
            }
        }

        $parts = array_values(array_filter([
            trim((string) $order->address_detail),
            $deliveryLocation,
            trim((string) $order->village),
            trim((string) $order->commune_sangkat),
            trim((string) $order->district_khan),
            trim((string) $order->province),
        ], fn (string $part) => $part !== ''));

        $uniqueParts = [];

        foreach ($parts as $part) {
            $normalizedPart = mb_strtolower(preg_replace('/\s+/u', ' ', $part));
            $duplicateIndex = null;

            foreach ($uniqueParts as $index => $existingPart) {
                $normalizedExisting = mb_strtolower(preg_replace('/\s+/u', ' ', $existingPart));

                if ($normalizedPart === $normalizedExisting
                    || (mb_strlen($normalizedPart) >= 5 && str_contains($normalizedExisting, $normalizedPart))) {
                    $duplicateIndex = -1;
                    break;
                }

                if (mb_strlen($normalizedExisting) >= 5 && str_contains($normalizedPart, $normalizedExisting)) {
                    $duplicateIndex = $index;
                }
            }

            if ($duplicateIndex === -1) {
                continue;
            }

            if ($duplicateIndex !== null) {
                $uniqueParts[$duplicateIndex] = $part;
            } else {
                $uniqueParts[] = $part;
            }
        }

        return implode(', ', $uniqueParts);
    }

    private function buildReplyMarkup(Order $order): array
    {
        $locale = $this->locale($order);
        $baseUrl = rtrim((string) config('services.telegram.frontend_url'), '/');

        return [
            'inline_keyboard' => [[
                [
                    'text' => $this->label($locale, 'view_order'),
                    'url' => "{$baseUrl}/admin/orders/{$order->id}",
                ],
                [
                    'text' => $this->label($locale, 'check_order'),
                    'url' => "{$baseUrl}/admin/orders?check={$order->id}",
                ],
            ]],
        ];
    }

    private function sendTelegramMessage(
        Order $order,
        string $botToken,
        string $chatId,
        string $message,
        ?array $replyMarkup = null
    ): bool {
        try {
            $payload = [
                'chat_id' => $chatId,
                'text' => $message,
                'parse_mode' => 'HTML',
                'disable_web_page_preview' => true,
            ];

            if ($replyMarkup) {
                $payload['reply_markup'] = $replyMarkup;
            }

            $response = Http::timeout(8)->post(
                "https://api.telegram.org/bot{$botToken}/sendMessage",
                $payload
            );

            if ($response->failed()) {
                Log::warning('Telegram order preparation notification failed', [
                    'order_id' => $order->id,
                    'response' => $response->json() ?: $response->body(),
                ]);

                return false;
            }

            if ($response->json('ok') !== true || !$response->json('result.message_id')) {
                Log::warning('Telegram order preparation response did not confirm message delivery', [
                    'order_id' => $order->id,
                    'response' => $response->json() ?: $response->body(),
                ]);

                return false;
            }

            return true;
        } catch (\Throwable $e) {
            Log::warning('Telegram order preparation notification send error', [
                'order_id' => $order->id,
                'message' => $e->getMessage(),
            ]);

            return false;
        }
    }

    private function sendProductPhotos(Order $order, string $botToken, string $chatId): void
    {
        foreach ($this->productGroups($order) as $productGroup) {
            $this->sendProductImages($order, $productGroup, $botToken, $chatId);
        }
    }

    private function sendOrderImages(Order $order, array $productGroups, string $botToken, string $chatId): bool
    {
        $imageFiles = collect($productGroups)
            ->flatMap(fn (array $productGroup) => $productGroup['image_files'])
            ->unique('path')
            ->take(self::PREPARATION_MAX_IMAGES)
            ->values()
            ->all();

        if (empty($imageFiles)) {
            return false;
        }

        foreach (array_chunk($imageFiles, 10) as $imageChunk) {
            $this->sendOrderImageChunk($order, $imageChunk, $botToken, $chatId);
        }

        return true;
    }

    private function sendOrderImageChunk(Order $order, array $imageFiles, string $botToken, string $chatId): void
    {
        if (count($imageFiles) === 1) {
            $this->sendOrderPhoto($order, $imageFiles[0], $botToken, $chatId);

            return;
        }

        $handles = [];

        try {
            $request = Http::timeout(8);

            foreach ($imageFiles as $index => $imageFile) {
                $handle = fopen($imageFile['path'], 'r');
                $handles[] = $handle;
                $request = $request->attach("photo{$index}", $handle, $imageFile['filename']);
            }

            $response = $request->post(
                "https://api.telegram.org/bot{$botToken}/sendMediaGroup",
                [
                    'chat_id' => $chatId,
                    'media' => json_encode(collect($imageFiles)
                        ->keys()
                        ->map(fn ($index) => ['type' => 'photo', 'media' => "attach://photo{$index}"])
                        ->values()
                        ->all()),
                ]
            );

            if ($response->failed()) {
                Log::warning('Telegram order image group notification failed', [
                    'order_id' => $order->id,
                    'response' => $response->json() ?: $response->body(),
                ]);

                $this->sendOrderPhotoFallbacks($order, $imageFiles, $botToken, $chatId);
            }
        } catch (\Throwable $e) {
            Log::warning('Telegram order image group notification error', [
                'order_id' => $order->id,
                'message' => $e->getMessage(),
            ]);

            $this->sendOrderPhotoFallbacks($order, $imageFiles, $botToken, $chatId);
        } finally {
            foreach ($handles as $handle) {
                if (is_resource($handle)) {
                    fclose($handle);
                }
            }
        }
    }

    private function sendOrderPhotoFallbacks(Order $order, array $imageFiles, string $botToken, string $chatId): void
    {
        foreach ($imageFiles as $imageFile) {
            $this->sendOrderPhoto($order, $imageFile, $botToken, $chatId);
        }
    }

    private function sendOrderPhoto(Order $order, array $imageFile, string $botToken, string $chatId): void
    {
        $handle = null;

        try {
            $handle = fopen($imageFile['path'], 'r');

            $response = Http::timeout(8)->attach(
                'photo',
                $handle,
                $imageFile['filename']
            )->post(
                "https://api.telegram.org/bot{$botToken}/sendPhoto",
                [
                    'chat_id' => $chatId,
                ]
            );

            if ($response->failed()) {
                Log::warning('Telegram order image notification failed', [
                    'order_id' => $order->id,
                    'response' => $response->json() ?: $response->body(),
                ]);
            }
        } catch (\Throwable $e) {
            Log::warning('Telegram order image notification error', [
                'order_id' => $order->id,
                'message' => $e->getMessage(),
            ]);
        } finally {
            if (is_resource($handle)) {
                fclose($handle);
            }
        }
    }

    private function sendProductImages(Order $order, array $productGroup, string $botToken, string $chatId): bool
    {
        $imageFiles = $productGroup['image_files'];

        if (empty($imageFiles)) {
            return false;
        }

        foreach (array_chunk($imageFiles, 10) as $imageChunk) {
            $this->sendProductImageChunk($order, $productGroup, $imageChunk, $botToken, $chatId);
        }

        return true;
    }

    private function waitForTelegramMediaOrdering(): void
    {
        if (app()->runningUnitTests()) {
            return;
        }

        usleep(self::TELEGRAM_MEDIA_SETTLE_MICROSECONDS);
    }

    private function sendProductImageChunk(
        Order $order,
        array $productGroup,
        array $imageUrls,
        string $botToken,
        string $chatId
    ): void {
        if (count($imageUrls) === 1) {
            $this->sendOrderPhoto($order, $imageUrls[0], $botToken, $chatId);

            return;
        }

        $this->sendOrderImageChunk($order, $imageUrls, $botToken, $chatId);
    }

    private function sendProductPhotoFallbacks(
        Order $order,
        array $productGroup,
        array $imageUrls,
        string $botToken,
        string $chatId
    ): void {
        foreach ($imageUrls as $imageUrl) {
            $this->sendProductImageChunk($order, $productGroup, [$imageUrl], $botToken, $chatId);
        }
    }

    private function productGroups(Order $order): array
    {
        $order->loadMissing('items');

        $productIds = $order->items
            ->pluck('product_id')
            ->filter()
            ->unique()
            ->values();

        if ($productIds->isEmpty()) {
            return [];
        }

        $products = Product::withTrashed()
            ->with('images')
            ->whereIn('id', $productIds)
            ->get()
            ->keyBy('id');

        $groups = [];

        foreach ($order->items as $item) {
            $groupKey = (string) $item->product_id;

            if (!isset($groups[$groupKey])) {
                $product = $products->get($item->product_id);

                $groups[$groupKey] = [
                    'product_id' => $item->product_id,
                    'product_name' => $item->product_name,
                    'product_code' => $item->product_code,
                    'image_files' => $product ? $this->productImageFiles($product) : [],
                    'items' => [],
                    'order_item_ids' => [],
                ];
            }

            $groups[$groupKey]['items'][] = $item;
            $groups[$groupKey]['order_item_ids'][] = $item->id;
        }

        return collect($groups)
            ->values()
            ->all();
    }

    private function productImageFiles(Product $product): array
    {
        $mainImage = $product->images
            ->where('image_type', 'main')
            ->sortBy(fn ($image) => sprintf('%010d-%010d', $image->sort_order ?? 0, $image->id ?? 0))
            ->first();

        if (!$mainImage) {
            $mainImage = $product->images
                ->sortBy(fn ($image) => sprintf('%010d-%010d', $image->sort_order ?? 0, $image->id ?? 0))
                ->first();
        }

        $imageFile = $mainImage && $mainImage->image_path
            ? $this->localMediaFile($mainImage->image_path)
            : null;

        return $imageFile ? [$imageFile] : [];
    }

    private function localMediaFile(string $path): ?array
    {
        $path = ltrim(trim($path), '/');

        if ($path === '') {
            return null;
        }

        if (preg_match('/^https?:\/\//i', $path)) {
            return null;
        }

        $absolutePath = storage_path('app/public/' . $path);

        if (!is_file($absolutePath) || !is_readable($absolutePath)) {
            return null;
        }

        return [
            'path' => $absolutePath,
            'filename' => basename($absolutePath),
        ];
    }

    private function preparationItemText($item, string $locale, int $number): string
    {
        return implode("\n", array_filter([
            '<b>' . $number . '. ' . $this->escape($this->label($locale, 'product')) . ':</b> '
                . $this->escape($item->product_name),
            filled($item->product_code) ? $this->textFieldLine($locale, 'item_code', $item->product_code) : null,
            filled($item->selected_color) ? $this->textFieldLine($locale, 'color', $item->selected_color) : null,
            filled($item->selected_size) ? $this->textFieldLine($locale, 'size', $item->selected_size) : null,
            $this->textFieldLine($locale, 'qty', (string) (int) $item->quantity),
        ], fn ($line) => $line !== null && $line !== ''));
    }

    private function locale(Order $order): string
    {
        $locale = strtoupper(trim((string) $order->locale));

        return in_array($locale, ['EN', 'KH', 'CN'], true) ? $locale : 'EN';
    }

    private function label(string $locale, string $key): string
    {
        $labels = [
            'EN' => [
                'new_order' => 'New Customer Order',
                'prepare_order' => 'Prepare Order',
                'order' => 'Order',
                'status' => 'Status',
                'customer' => 'Customer',
                'customer_delivery' => 'Customer & Delivery',
                'phone' => 'Phone',
                'email' => 'Email',
                'shipping_method' => 'Shipping Method',
                'delivery_method' => 'Delivery Method',
                'delivery_address' => 'Delivery Address',
                'delivery_location' => 'Delivery Location',
                'address_detail' => 'Address Detail',
                'province' => 'Province',
                'district_khan' => 'District / Khan',
                'commune_sangkat' => 'Commune / Sangkat',
                'village' => 'Village',
                'delivery_note' => 'Delivery Note',
                'items' => 'Items',
                'items_to_prepare' => 'Items to Prepare',
                'products' => 'Products',
                'subtotal' => 'Subtotal',
                'repeat_offer' => 'Repeat Customer Offer',
                'shipping_fee' => 'Shipping Fee',
                'total' => 'Total',
                'payment' => 'Payment',
                'payment_status' => 'Payment Status',
                'payment_update' => 'Payment Update',
                'product' => 'Product',
                'code' => 'Product Code',
                'item_code' => 'Code',
                'color' => 'Color',
                'size' => 'Size',
                'telegram' => 'Telegram',
                'quantity' => 'Quantity',
                'qty' => 'Qty',
                'price' => 'Price',
                'line_total' => 'Line Total',
                'view_order' => 'View Order',
                'check_order' => 'Check Order',
            ],
            'KH' => [
                'new_order' => 'ការបញ្ជាទិញថ្មី',
                'prepare_order' => 'រៀបចំការបញ្ជាទិញ',
                'order' => 'លេខបញ្ជាទិញ',
                'status' => 'ស្ថានភាព',
                'customer' => 'អតិថិជន',
                'customer_delivery' => 'អតិថិជន និងការដឹកជញ្ជូន',
                'phone' => 'ទូរស័ព្ទ',
                'email' => 'អ៊ីមែល',
                'shipping_method' => 'វិធីដឹកជញ្ជូន',
                'delivery_method' => 'វិធីដឹកជញ្ជូន',
                'delivery_address' => 'ទីតាំង/អាសយដ្ឋានដឹកជញ្ជូន',
                'delivery_location' => 'ទីតាំងដឹកជញ្ជូន',
                'address_detail' => 'ព័ត៌មានលម្អិតអាសយដ្ឋាន',
                'province' => 'ខេត្ត',
                'district_khan' => 'ស្រុក/ខណ្ឌ',
                'commune_sangkat' => 'ឃុំ/សង្កាត់',
                'village' => 'ភូមិ',
                'delivery_note' => 'កំណត់ចំណាំដឹកជញ្ជូន',
                'items' => 'ទំនិញ',
                'items_to_prepare' => 'ទំនិញត្រូវរៀបចំ',
                'products' => 'ផលិតផល',
                'subtotal' => 'សរុបរង',
                'repeat_offer' => 'ការផ្តល់ជូនសម្រាប់អតិថិជនទិញម្តងទៀត',
                'shipping_fee' => 'ថ្លៃដឹកជញ្ជូន',
                'total' => 'សរុប',
                'payment' => 'ការទូទាត់',
                'payment_status' => 'ស្ថានភាពការទូទាត់',
                'payment_update' => 'បច្ចុប្បន្នភាពការទូទាត់',
                'product' => 'ទំនិញ',
                'code' => 'កូដផលិតផល',
                'item_code' => 'កូដ',
                'color' => 'ពណ៌',
                'size' => 'ទំហំ',
                'telegram' => 'Telegram',
                'quantity' => 'ចំនួន',
                'qty' => 'ចំនួន',
                'price' => 'តម្លៃ',
                'line_total' => 'សរុបជួរ',
                'view_order' => 'មើលការបញ្ជាទិញ',
                'check_order' => 'ពិនិត្យការបញ្ជាទិញ',
            ],
            'CN' => [
                'new_order' => '新客户订单',
                'prepare_order' => '准备订单',
                'order' => '订单',
                'status' => '状态',
                'customer' => '客户',
                'customer_delivery' => '客户与配送',
                'phone' => '电话',
                'email' => '邮箱',
                'shipping_method' => '配送方式',
                'delivery_method' => '配送方式',
                'delivery_address' => '配送地点/地址',
                'delivery_location' => '配送地点',
                'address_detail' => '详细地址',
                'province' => '省份',
                'district_khan' => '区/县',
                'commune_sangkat' => '乡/分区',
                'village' => '村',
                'delivery_note' => '配送备注',
                'items' => '商品',
                'items_to_prepare' => '待准备商品',
                'products' => '商品',
                'subtotal' => '小计',
                'repeat_offer' => '回头客优惠',
                'shipping_fee' => '运费',
                'total' => '总计',
                'payment' => '付款',
                'payment_status' => '付款状态',
                'payment_update' => '付款更新',
                'product' => '商品',
                'code' => '商品编码',
                'item_code' => '编码',
                'color' => '颜色',
                'size' => '尺码',
                'telegram' => 'Telegram',
                'quantity' => '数量',
                'qty' => '数量',
                'price' => '价格',
                'line_total' => '行小计',
                'view_order' => '查看订单',
                'check_order' => '检查订单',
            ],
        ];

        return $labels[$locale][$key] ?? $labels['EN'][$key] ?? $key;
    }

}
