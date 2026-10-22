<?php

namespace App\Services;

use App\Models\Order;
use App\Models\PaymentTransaction;
use DomainException;
use Illuminate\Support\Facades\DB;

class PaymentOrderCompletionService
{
    public function __construct(
        private readonly OrderStockService $orderStockService,
        private readonly PaymentTransactionService $paymentTransactionService,
        private readonly TelegramOrderNotifier $telegramOrderNotifier,
    ) {
    }

    public function finalizeVerifiedOnlinePayment(PaymentTransaction $paymentTransaction, array $callback): array
    {
        $result = DB::transaction(function () use ($paymentTransaction, $callback) {
            $transaction = PaymentTransaction::whereKey($paymentTransaction->id)
                ->lockForUpdate()
                ->firstOrFail();

            $order = Order::whereKey($transaction->order_id)
                ->lockForUpdate()
                ->firstOrFail();

            $this->assertPaymentMatchesOrder($transaction, $order);

            if ($order->order_type !== 'online' || $order->payment_method !== 'ABA') {
                throw new DomainException('Verified PayWay payment does not belong to an online ABA order.');
            }

            $wasCompleted = $order->status === 'completed';
            $transaction = $this->paymentTransactionService->applyGatewayCallback($transaction, $callback);
            $order = $this->completeLockedApprovedPayment($transaction, $order);

            return [
                'payment_transaction' => $transaction->refresh(),
                'order' => $order,
                'just_completed' => !$wasCompleted && $order->status === 'completed',
            ];
        });

        if ($result['just_completed']) {
            $this->telegramOrderNotifier->sendOrderPreparationNotification($result['order']);
        }

        unset($result['just_completed']);

        return $result;
    }

    public function completeApprovedOnlinePayment(PaymentTransaction $paymentTransaction): Order
    {
        $result = DB::transaction(function () use ($paymentTransaction) {
            $transaction = PaymentTransaction::whereKey($paymentTransaction->id)
                ->lockForUpdate()
                ->firstOrFail();

            $order = Order::whereKey($transaction->order_id)
                ->lockForUpdate()
                ->firstOrFail();

            $wasCompleted = $order->status === 'completed';
            $order = $this->completeLockedApprovedPayment($transaction, $order);

            return [
                'order' => $order,
                'just_completed' => !$wasCompleted && $order->status === 'completed',
            ];
        });

        if ($result['just_completed']) {
            $this->telegramOrderNotifier->sendOrderPreparationNotification($result['order']);
        }

        return $result['order'];
    }

    private function completeLockedApprovedPayment(PaymentTransaction $transaction, Order $order): Order
    {
        if ($transaction->status !== 'approved') {
            return $order;
        }

        if ($order->order_type !== 'online' || $order->payment_method !== 'ABA') {
            return $order;
        }

        $this->assertPaymentMatchesOrder($transaction, $order);

        if ($order->status === 'completed' || $order->status !== 'pending') {
            return $order;
        }

        $order->load(['items', 'items.variant']);
        $this->orderStockService->deductOrderStock($order, $transaction->createdBy()->first());

        $order->status = 'completed';
        $order->save();

        return $order->refresh()->load(['items', 'items.variant']);
    }

    private function assertPaymentMatchesOrder(PaymentTransaction $transaction, Order $order): void
    {
        if ((int) $transaction->order_id !== (int) $order->id) {
            throw new DomainException('Payment transaction does not match the order.');
        }

        if (blank($transaction->merchant_tran_id)) {
            throw new DomainException('Payment transaction is missing a merchant transaction ID.');
        }

        if ($this->normalizeAmount($transaction->amount) !== $this->normalizeAmount($order->total_amount)) {
            throw new DomainException('Payment transaction amount does not match the order total.');
        }

        if (strtoupper((string) $transaction->currency) !== 'USD') {
            throw new DomainException('Payment transaction currency does not match the order currency.');
        }
    }

    private function normalizeAmount(float|string|null $amount): string
    {
        return number_format((float) ($amount ?? 0), 2, '.', '');
    }
}
