<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\PaymentTransaction;
use App\Services\PayWayPaymentLifecycleService;
use DomainException;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

class PayWayPaymentController extends Controller
{
    public function __construct(private readonly PayWayPaymentLifecycleService $lifecycleService)
    {
    }

    public function show(Request $request, string $merchantTranId): JsonResponse
    {
        $transaction = $this->ownedTransaction($request, $merchantTranId);
        if (! $transaction) {
            return response()->json(['message' => 'Payment transaction was not found.'], 404);
        }

        return response()->json($this->responsePayload($transaction));
    }

    public function expire(Request $request, string $merchantTranId): JsonResponse
    {
        $transaction = $this->ownedTransaction($request, $merchantTranId);
        if (! $transaction) {
            return response()->json(['message' => 'Payment transaction was not found.'], 404);
        }

        try {
            $result = $this->lifecycleService->expire($transaction);
        } catch (DomainException $exception) {
            return response()->json([
                'message' => $exception->getMessage(),
                'error_code' => $exception->getMessage() === 'Payment QR has not expired yet.'
                    ? 'payway_not_expired'
                    : 'payway_expire_failed',
                ...$this->responsePayload($transaction->refresh()),
            ], 422);
        }

        return response()->json([
            'outcome' => $result['outcome'],
            ...$this->responsePayload($result['payment_transaction']->refresh()),
        ]);
    }

    public function retry(Request $request, string $merchantTranId): JsonResponse
    {
        $transaction = $this->ownedTransaction($request, $merchantTranId);
        if (! $transaction) {
            return response()->json(['message' => 'Payment transaction was not found.'], 404);
        }

        try {
            $result = $this->lifecycleService->retry($transaction, $request->user());
        } catch (DomainException $exception) {
            return response()->json([
                'message' => $exception->getMessage(),
                'error_code' => 'payway_retry_failed',
                ...$this->responsePayload($transaction->refresh()),
            ], 422);
        }

        $status = $result['outcome'] === 'retry_created' ? 201 : 409;

        return response()->json([
            'outcome' => $result['outcome'],
            ...$this->responsePayload($result['payment_transaction']->refresh()),
        ], $status);
    }

    private function ownedTransaction(Request $request, string $merchantTranId): ?PaymentTransaction
    {
        if ($request->user()?->role !== 'customer') {
            abort(403);
        }

        return PaymentTransaction::with('order')
            ->where('merchant_tran_id', $merchantTranId)
            ->where('provider', 'aba_payway')
            ->where('payment_method', 'ABA')
            ->whereHas('order', fn ($query) => $query
                ->where('user_id', $request->user()->id)
                ->where('order_type', 'online')
                ->where('payment_method', 'ABA'))
            ->first();
    }

    private function responsePayload(PaymentTransaction $transaction): array
    {
        return [
            'payment_transaction' => $this->lifecycleService->transactionPayload($transaction),
            'payment_gateway' => $this->lifecycleService->paymentGatewayPayload($transaction),
        ];
    }
}
