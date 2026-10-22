<?php

namespace App\Services;

use App\Models\Order;
use App\Models\PaymentTransaction;
use DomainException;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Log;

class PayWayPaymentLifecycleService
{
    public function __construct(
        private readonly PayWayService $payWayService,
        private readonly PayWayQrPaymentService $qrPaymentService,
        private readonly PaymentTransactionService $paymentTransactionService,
        private readonly PaymentOrderCompletionService $completionService,
    ) {
    }

    public function expire(PaymentTransaction $paymentTransaction): array
    {
        $transaction = DB::transaction(function () use ($paymentTransaction) {
            $transaction = PaymentTransaction::with('order')->whereKey($paymentTransaction->id)->lockForUpdate()->firstOrFail();
            $this->assertExpirable($transaction);

            if (! $transaction->expires_at || now()->lt($transaction->expires_at)) {
                throw new DomainException('Payment QR has not expired yet.');
            }

            return $transaction;
        });

        $check = $this->payWayService->sendCheckTransactionRequest($transaction->merchant_tran_id);

        if ($this->isApprovedCheck($transaction, $check)) {
            return $this->approveFromCheck($transaction, $check);
        }

        if (! $this->isPendingCheck($transaction, $check)) {
            throw new DomainException('PayWay did not confirm that the payment remains pending.');
        }

        $close = $this->payWayService->sendCloseTransactionRequest($transaction->merchant_tran_id);
        if (! ($close['success'] ?? false)
            || ($close['status_code'] ?? null) !== '00'
            || (filled($close['transaction_id'] ?? null) && $close['transaction_id'] !== $transaction->merchant_tran_id)) {
            throw new DomainException('PayWay could not close the expired payment.');
        }

        $expired = DB::transaction(function () use ($transaction) {
            $locked = PaymentTransaction::with('order')->whereKey($transaction->id)->lockForUpdate()->firstOrFail();
            $order = Order::whereKey($locked->order_id)->lockForUpdate()->firstOrFail();

            if ($locked->status === 'approved') {
                return $locked;
            }

            $this->assertExpirable($locked, $order);

            if ($order->paymentTransactions()->where('status', 'approved')->exists()) {
                $this->logDuplicatePayment($locked, 'expiry_after_another_payment_approved');
                throw new DomainException('Order already has an approved payment transaction.');
            }

            return $this->paymentTransactionService->markExpired($locked);
        });

        return ['outcome' => $expired->status, 'payment_transaction' => $expired, 'order' => $expired->order];
    }

    public function retry(PaymentTransaction $previous, $actor): array
    {
        if (! in_array($previous->status, ['expired', 'declined', 'cancelled', 'failed'], true)) {
            throw new DomainException('Payment retry is not allowed for this transaction.');
        }

        if ($previous->status === 'expired') {
            if (! $previous->closed_at) {
                throw new DomainException('Expired payment has not been closed by PayWay.');
            }

            $check = $this->payWayService->sendCheckTransactionRequest($previous->merchant_tran_id);
            if ($this->isApprovedCheck($previous, $check)) {
                return $this->approveFromCheck($previous, $check);
            }
            if (! $this->isPendingCheck($previous, $check)) {
                throw new DomainException('PayWay did not confirm the closed payment state.');
            }
        }

        $retry = DB::transaction(function () use ($previous, $actor) {
            $lockedPrevious = PaymentTransaction::whereKey($previous->id)->lockForUpdate()->firstOrFail();
            $order = Order::whereKey($lockedPrevious->order_id)->lockForUpdate()->firstOrFail();

            if (! in_array($lockedPrevious->status, ['expired', 'declined', 'cancelled', 'failed'], true)
                || $order->status !== 'pending') {
                throw new DomainException('Payment retry is no longer available.');
            }

            if ($lockedPrevious->status === 'expired' && ! $lockedPrevious->closed_at) {
                throw new DomainException('Expired payment has not been closed by PayWay.');
            }

            return $this->paymentTransactionService->createAttempt(
                $order,
                'aba_payway',
                'ABA',
                $order->total_amount,
                (string) $lockedPrevious->currency,
                $actor
            );
        });

        $qr = $this->qrPaymentService->create($retry->order, $retry);
        if (! $qr['successful']) {
            throw new DomainException('ABA payment could not be initialized.');
        }

        return [
            'outcome' => 'retry_created',
            'payment_transaction' => $qr['payment_transaction'],
            'payment_gateway' => $qr['payment_gateway'],
            'order' => $retry->order,
        ];
    }

    public function transactionPayload(PaymentTransaction $transaction): array
    {
        $transaction->loadMissing('order');
        $order = $transaction->order;
        $canRetry = in_array($transaction->status, ['expired', 'declined', 'cancelled', 'failed'], true)
            && $order?->status === 'pending'
            && ! $order->paymentTransactions()->where('status', 'approved')->exists();

        return [
            'id' => $transaction->id,
            'order_id' => $transaction->order_id,
            'merchant_tran_id' => $transaction->merchant_tran_id,
            'amount' => $transaction->amount,
            'currency' => $transaction->currency,
            'payment_method' => $transaction->payment_method,
            'provider' => $transaction->provider,
            'status' => $transaction->status,
            'expires_at' => $transaction->expires_at?->toJSON(),
            'closed_at' => $transaction->closed_at?->toJSON(),
            'can_retry' => $canRetry,
            'order' => $order ? [
                'id' => $order->id,
                'status' => $order->status,
                'total_amount' => $order->total_amount,
                'payment_method' => $order->payment_method,
            ] : null,
        ];
    }

    public function paymentGatewayPayload(PaymentTransaction $transaction): ?array
    {
        if (! in_array($transaction->status, ['pending', 'processing'], true)) {
            return null;
        }

        return $this->qrPaymentService->paymentGatewayPayload($transaction);
    }

    private function approveFromCheck(PaymentTransaction $transaction, array $check): array
    {
        $this->assertApprovedCheckIntegrity($transaction, $check);

        if ($transaction->order->paymentTransactions()
            ->where('status', 'approved')->where('id', '!=', $transaction->id)->exists()) {
            $this->logDuplicatePayment($transaction, 'authoritative_approval_after_another_payment_approved');

            return ['outcome' => 'reconciliation_required', 'payment_transaction' => $transaction->refresh(), 'order' => $transaction->order->refresh()];
        }

        try {
            $result = $this->completionService->finalizeVerifiedOnlinePayment($transaction, [
                'status' => 'approved',
                'amount' => $check['payment_amount'],
                'currency' => $check['payment_currency'],
                'gateway_transaction_id' => '',
                'gateway_reference' => '',
                'approval_code' => (string) ($check['approval_code'] ?? ''),
                'failure_code' => '',
                'failure_message' => '',
                'callback_payload' => ['source' => 'payway_check_transaction', 'query_status_code' => '00'],
            ]);
        } catch (DomainException $exception) {
            if ($transaction->order->paymentTransactions()->where('status', 'approved')->where('id', '!=', $transaction->id)->exists()) {
                $this->logDuplicatePayment($transaction, 'authoritative_approval_raced_with_another_payment');
                return ['outcome' => 'reconciliation_required', 'payment_transaction' => $transaction->refresh(), 'order' => $transaction->order->refresh()];
            }
            throw $exception;
        }

        return ['outcome' => 'approved', ...$result];
    }

    private function assertApprovedCheckIntegrity(PaymentTransaction $transaction, array $check): void
    {
        if (! $this->isApprovedCheck($transaction, $check)) {
            throw new DomainException('PayWay did not confirm an approved payment.');
        }

        $amount = number_format((float) ($check['payment_amount'] ?? 0), 2, '.', '');
        $currency = strtoupper(trim((string) ($check['payment_currency'] ?? '')));
        if ($amount !== number_format((float) $transaction->amount, 2, '.', '')
            || $amount !== number_format((float) $transaction->order->total_amount, 2, '.', '')
            || $currency === ''
            || $currency !== strtoupper((string) $transaction->currency)) {
            throw new DomainException('PayWay approved payment amount or currency does not match the order.');
        }
    }

    private function isApprovedCheck(PaymentTransaction $transaction, array $check): bool
    {
        return ($check['status'] ?? null) === 'verified'
            && ($check['query_status_code'] ?? null) === '00'
            && ($check['transaction_id'] ?? null) === $transaction->merchant_tran_id
            && (string) ($check['payment_status_code'] ?? '') === '0'
            && ($check['payment_status'] ?? null) === 'APPROVED';
    }

    private function isPendingCheck(PaymentTransaction $transaction, array $check): bool
    {
        return ($check['status'] ?? null) === 'verified'
            && ($check['query_status_code'] ?? null) === '00'
            && ($check['transaction_id'] ?? null) === $transaction->merchant_tran_id
            && (string) ($check['payment_status_code'] ?? '') === '2'
            && ($check['payment_status'] ?? null) === 'PENDING';
    }

    private function assertExpirable(PaymentTransaction $transaction, ?Order $order = null): void
    {
        $order ??= $transaction->order;
        if ($transaction->provider !== 'aba_payway'
            || $transaction->payment_method !== 'ABA'
            || ! in_array($transaction->status, ['pending', 'processing'], true)
            || ! $order
            || $order->status !== 'pending'
            || $order->order_type !== 'online'
            || $order->payment_method !== 'ABA'
            || $order->paymentTransactions()->where('status', 'approved')->exists()) {
            throw new DomainException('Payment transaction cannot be expired.');
        }
    }

    private function logDuplicatePayment(PaymentTransaction $transaction, string $condition): void
    {
        Log::critical('PayWay duplicate payment requires reconciliation.', [
            'condition' => $condition,
            'order_id' => $transaction->order_id,
            'payment_transaction_id' => $transaction->id,
            'merchant_tran_id' => $transaction->merchant_tran_id,
        ]);
    }
}
