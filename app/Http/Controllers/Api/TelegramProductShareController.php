<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\Product;
use App\Services\TelegramProductShareService;
use Illuminate\Http\JsonResponse;

class TelegramProductShareController extends Controller
{
    public function store(Product $product, TelegramProductShareService $service): JsonResponse
    {
        // The route uses the existing Sanctum and admin-only middleware.
        if (!$product->is_active) {
            return response()->json(['message' => 'This product cannot be shared because it is not visible to customers.'], 422);
        }

        $result = $service->share($product);
        if (($result['success'] ?? false) !== true) {
            return response()->json(['message' => 'Unable to share product to Telegram.'], 502);
        }

        return response()->json([
            'message' => 'Product shared to Telegram successfully.',
            'product_id' => $product->id,
        ]);
    }
}
