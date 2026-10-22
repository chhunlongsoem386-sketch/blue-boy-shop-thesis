<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Services\TelegramShopLaunchService;
use Illuminate\Http\JsonResponse;

class TelegramShopLaunchController extends Controller
{
    public function store(TelegramShopLaunchService $service): JsonResponse
    {
        $result = $service->send();
        if (($result['success'] ?? false) !== true) {
            return response()->json(['message' => 'Unable to send the BBS Shop link to Telegram.'], 502);
        }

        return response()->json([
            'message' => 'BBS Shop link sent to Telegram successfully.',
            'message_id' => $result['message_id'],
        ]);
    }
}
