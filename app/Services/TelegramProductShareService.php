<?php

namespace App\Services;

use App\Models\Product;
use Illuminate\Support\Facades\Http;
use Illuminate\Support\Facades\Log;

class TelegramProductShareService
{
    public function __construct(private TelegramDirectAppLink $directAppLink) {}

    public function share(Product $product): array
    {
        $token = config('services.telegram.bot_token');
        $chatId = config('services.telegram.products_chat_id');
        if (!filled($token) || !filled($chatId)) {
            return ['success' => false, 'error' => 'Telegram product sharing is not configured.'];
        }

        // Reload persisted data, ignoring stale relations or caller-supplied attributes.
        $product = $product->exists ? Product::with(['images', 'variants'])->find($product->getKey()) : null;
        if (!$product || !$product->is_active) {
            return ['success' => false, 'error' => 'Product is not available for sharing.'];
        }
        $productUrl = $this->directAppLink->product((int) $product->id);
        if (!$productUrl) {
            return ['success' => false, 'error' => 'Telegram product sharing is not configured.'];
        }
        $prices = $product->variants->where('is_active', true)
            ->map(fn ($variant) => (float) ($variant->selling_price ?? $product->selling_price));
        if ($prices->isEmpty()) {
            $prices = collect([(float) $product->selling_price]);
        }
        $caption = mb_substr((string) $product->name, 0, 400)."\n\n"
            .($prices->unique()->count() > 1 ? 'From ' : '').'$'.number_format($prices->min(), 2);
        $keyboard = ['inline_keyboard' => [[[
            'text' => 'View & Order',
            'url' => $productUrl,
        ]]]];
        $images = $product->images->sortBy(fn ($image) => sprintf('%010d-%010d', $image->sort_order ?? 0, $image->id));
        $image = $images->firstWhere('image_type', 'main') ?? $images->first();
        $path = $image ? $this->localImage((string) $image->image_path) : null;
        $handle = $path ? @fopen($path, 'rb') : false;
        $method = $handle ? 'sendPhoto' : 'sendMessage';
        try {
            $request = Http::timeout(8);
            $payload = ['chat_id' => $chatId, 'reply_markup' => $keyboard];
            if ($handle) {
                $request = $request->attach('photo', $handle, basename($path));
                $payload['caption'] = $caption;
                $payload['reply_markup'] = json_encode($keyboard);
            } else {
                $payload['text'] = $caption;
                $payload['disable_web_page_preview'] = true;
            }
            // No automatic retries: an ambiguous failure may already have posted.
            $response = $request->post("https://api.telegram.org/bot{$token}/{$method}", $payload);
            $messageId = $response->json('result.message_id');
            if (!$response->successful() || $response->json('ok') !== true || !is_int($messageId)) {
                Log::warning('Telegram product share failed', ['product_id' => $product->id, 'method' => $method, 'status' => $response->status()]);
                return ['success' => false, 'error' => 'Telegram product sharing could not be confirmed.'];
            }
            return ['success' => true, 'chat_id' => (string) $chatId, 'message_id' => $messageId];
        } catch (\Throwable) {
            // Never log exception messages or gateway bodies containing token-bearing URLs.
            Log::warning('Telegram product share request failed', ['product_id' => $product->id, 'method' => $method]);
            return ['success' => false, 'error' => 'Telegram product sharing could not be confirmed.'];
        } finally {
            if (is_resource($handle)) {
                fclose($handle);
            }
        }
    }

    private function localImage(string $path): ?string
    {
        $root = realpath(storage_path('app/public'));
        $file = realpath(storage_path('app/public/'.ltrim(trim($path), '/')));
        if (!$root || !$file || !str_starts_with($file, $root.DIRECTORY_SEPARATOR)
            || !is_file($file) || !is_readable($file) || @getimagesize($file) === false) {
            return null;
        }
        return $file;
    }
}
