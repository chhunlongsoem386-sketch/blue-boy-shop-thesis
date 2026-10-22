<?php

namespace App\Services;

use Illuminate\Support\Facades\Http;
use Illuminate\Support\Facades\Log;

class TelegramShopLaunchService
{
    public function __construct(private TelegramDirectAppLink $directAppLink) {}

    public function send(): array
    {
        $token = config('services.telegram.bot_token');
        $chatId = config('services.telegram.products_chat_id');
        $shopUrl = $this->directAppLink->shop();
        if (!filled($token) || !filled($chatId) || !$shopUrl) {
            return ['success' => false];
        }

        $keyboard = ['inline_keyboard' => [[[
            'text' => 'Open BBS Shop',
            'url' => $shopUrl,
        ]]]];

        try {
            $response = Http::timeout(8)->post("https://api.telegram.org/bot{$token}/sendMessage", [
                'chat_id' => $chatId,
                'text' => "🛍 Blue Boy Shop\n\nBrowse our products and place your order through the BBS Mini App.",
                'reply_markup' => $keyboard,
                'disable_web_page_preview' => true,
            ]);
            $messageId = $response->json('result.message_id');
            if (!$response->successful() || $response->json('ok') !== true || !is_int($messageId)) {
                Log::warning('Telegram shop launch message failed', ['status' => $response->status()]);

                return ['success' => false];
            }

            return ['success' => true, 'chat_id' => (string) $chatId, 'message_id' => $messageId];
        } catch (\Throwable) {
            // Never log exception messages or gateway bodies containing token-bearing URLs.
            Log::warning('Telegram shop launch message request failed');

            return ['success' => false];
        }
    }
}
