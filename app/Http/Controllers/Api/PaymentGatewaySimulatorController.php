<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\PaymentTransaction;
use App\Services\PaymentGatewaySimulatorService;
use App\Services\PaymentTransactionService;
use DomainException;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Validation\Rule;

class PaymentGatewaySimulatorController extends Controller
{
    public function __construct(
        private readonly PaymentGatewaySimulatorService $simulatorService,
        private readonly PaymentTransactionService $paymentTransactionService,
    ) {
    }

    public function payWayCallback(Request $request, string $merchantTranId): JsonResponse
    {
        $validated = $request->validate([
            'result' => ['required', 'string', Rule::in(['approved', 'pending', 'declined'])],
            'amount' => ['nullable', 'numeric'],
            'currency' => ['nullable', 'string', 'size:3'],
            'invalid_signature' => ['nullable', 'boolean'],
        ]);

        $result = $this->simulatorService->simulatePayWayCallback(
            $merchantTranId,
            $validated['result'],
            [
                'amount' => $validated['amount'] ?? null,
                'currency' => $validated['currency'] ?? null,
                'invalid_signature' => $validated['invalid_signature'] ?? false,
            ]
        );

        return response()->json($result['body'], $result['status_code']);
    }

    public function customerTransaction(Request $request, string $merchantTranId): JsonResponse
    {
        $transaction = $this->customerOwnedTransaction($request, $merchantTranId);

        if (! $transaction) {
            return response()->json([
                'message' => 'Payment transaction was not found.',
            ], 404);
        }

        return response()->json([
            'payment_transaction' => $this->transactionPayload($transaction),
        ]);
    }

    public function customerPayWayCallback(Request $request, string $merchantTranId): JsonResponse
    {
        $transaction = $this->customerOwnedTransaction($request, $merchantTranId);

        if (! $transaction) {
            return response()->json([
                'message' => 'Payment transaction was not found.',
                'error_code' => 'payment_transaction_not_found',
            ], 404);
        }

        $validated = $request->validate([
            'result' => ['required', 'string', Rule::in(['approved', 'pending', 'declined'])],
        ]);

        $result = $this->simulatorService->simulatePayWayCallback(
            $merchantTranId,
            $validated['result']
        );

        $transaction->refresh();
        $result['body']['payment_transaction'] = $this->transactionPayload($transaction);

        return response()->json($result['body'], $result['status_code']);
    }

    public function customerRetryPayment(Request $request, string $merchantTranId): JsonResponse
    {
        $transaction = $this->customerOwnedTransaction($request, $merchantTranId);

        if (! $transaction) {
            return response()->json([
                'message' => 'Payment transaction was not found.',
                'error_code' => 'payment_transaction_not_found',
            ], 404);
        }

        if (! in_array($transaction->status, ['declined', 'cancelled', 'failed', 'expired'], true)) {
            return response()->json([
                'message' => 'Payment retry is only available for terminal failed payment attempts.',
                'error_code' => 'payment_retry_not_allowed',
            ], 422);
        }

        $order = $transaction->order;

        if (! $order || $order->status !== 'pending') {
            return response()->json([
                'message' => 'Payment retry is only available for pending orders.',
                'error_code' => 'payment_retry_order_not_pending',
            ], 422);
        }

        try {
            $retry = $this->paymentTransactionService->createAttempt(
                $order,
                'aba_payway',
                'ABA',
                $order->total_amount,
                'USD',
                $request->user()
            );
        } catch (DomainException $exception) {
            return response()->json([
                'message' => 'Payment retry could not be created.',
                'error_code' => 'payment_retry_failed',
            ], 422);
        }

        return response()->json([
            'payment_transaction' => $this->transactionPayload($retry),
        ], 201);
    }

    private function customerOwnedTransaction(Request $request, string $merchantTranId): ?PaymentTransaction
    {
        if ($request->user()?->role !== 'customer') {
            return null;
        }

        return PaymentTransaction::with('order')
            ->where('merchant_tran_id', $merchantTranId)
            ->where('provider', 'aba_payway')
            ->where('payment_method', 'ABA')
            ->whereHas('order', function ($query) use ($request) {
                $query->where('user_id', $request->user()->id)
                    ->where('order_type', 'online')
                    ->where('payment_method', 'ABA');
            })
            ->first();
    }

    private function transactionPayload(PaymentTransaction $transaction): array
    {
        $transaction->load('order');
        $order = $transaction->order;

        return [
            'id' => $transaction->id,
            'order_id' => $transaction->order_id,
            'merchant_tran_id' => $transaction->merchant_tran_id,
            'amount' => $transaction->amount,
            'currency' => $transaction->currency,
            'payment_method' => $transaction->payment_method,
            'provider' => $transaction->provider,
            'status' => $transaction->status,
            'order' => $order ? [
                'id' => $order->id,
                'status' => $order->status,
                'total_amount' => $order->total_amount,
                'payment_method' => $order->payment_method,
            ] : null,
        ];
    }
}
