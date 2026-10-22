<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Services\PayWayCallbackHandler;
use App\Services\PayWayService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Log;

class PayWayCallbackController extends Controller
{
    public function __construct(
        private readonly PayWayService $payWayService,
        private readonly PayWayCallbackHandler $payWayCallbackHandler,
    ) {
    }

    public function handle(Request $request): JsonResponse
    {
        $signature = $request->header(PayWayService::CALLBACK_SIGNATURE_HEADER)
            ?: $request->header(PayWayService::CALLBACK_SIGNATURE_HEADER_UNDERSCORE);

        Log::info('PayWay callback received', [
            'method' => $request->method(),
            'merchant_tran_id' => $request->input('tran_id'),
            'signature_header_present' => filled($signature),
            'content_type' => $request->header('Content-Type'),
            'field_names' => array_keys($request->all()),
        ]);

        $result = $this->payWayCallbackHandler->process(
            $request->all(),
            $this->payWayService,
            $signature,
            PayWayCallbackHandler::MODE_OFFICIAL
        );

        $errors = $result['body']['errors'] ?? null;

        Log::info('PayWay callback result', [
            'merchant_tran_id' => $request->input('tran_id'),
            'http_status' => $result['status_code'],
            'error_code' => $result['body']['error_code'] ?? null,
            'rejected_fields' => is_object($errors) && method_exists($errors, 'keys') ? $errors->keys() : [],
            'payment_transaction_id' => $result['body']['payment_transaction_id'] ?? null,
            'payment_status' => $result['body']['status'] ?? null,
            'order_status' => $result['body']['order_status'] ?? null,
        ]);

        return response()->json($result['body'], $result['status_code']);
    }
}
