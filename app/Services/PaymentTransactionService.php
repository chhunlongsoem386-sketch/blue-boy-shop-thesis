<?php

namespace App\Services;

use App\Models\Order;
use App\Models\PaymentTransaction;
use App\Models\User;
use DomainException;
use Illuminate\Support\Str;

class PaymentTransactionService
{
    private const ACTIVE_STATUSES = ['pending', 'processing'];

    public function createAttempt(
        Order $order,
        string $provider,
        string $paymentMethod,
        float|string $amount,
        string $currency = 'USD',
        User|int|null $createdBy = null
    ): PaymentTransaction {
        $this->guardNoApprovedPayment($order);
        $this->guardNoActiveAttempt($order);

        return PaymentTransaction::create([
            'order_id' => $order->id,
            'provider' => $provider,
            'payment_method' => $paymentMethod,
            'status' => 'pending',
            'merchant_tran_id' => $this->generateMerchantTranId($order),
            'amount' => $this->normalizeAmount($amount),
            'currency' => $this->normalizeCurrency($currency),
            'created_by' => $createdBy instanceof User ? $createdBy->id : $createdBy,
        ]);
    }

    public function markProcessing(PaymentTransaction $transaction): PaymentTransaction
    {
        $this->assertStatus($transaction, ['pending'], 'Only pending payment transactions can be marked processing.');

        $transaction->forceFill([
            'status' => 'processing',
        ])->save();

        return $transaction->refresh();
    }

    public function markDeclined(
        PaymentTransaction $transaction,
        ?string $failureCode = null,
        ?string $failureMessage = null,
        array $gatewayData = []
    ): PaymentTransaction {
        $this->assertStatus($transaction, self::ACTIVE_STATUSES, 'Only active payment transactions can be declined.');

        $transaction->forceFill([
            'status' => 'declined',
            'failed_at' => now(),
            'failure_code' => $failureCode,
            'failure_message' => $failureMessage,
            'gateway_transaction_id' => $gatewayData['gateway_transaction_id'] ?? $transaction->gateway_transaction_id,
            'gateway_reference' => $gatewayData['gateway_reference'] ?? $transaction->gateway_reference,
            'gateway_amount' => $gatewayData['gateway_amount'] ?? $transaction->gateway_amount,
            'gateway_currency' => $gatewayData['gateway_currency'] ?? $transaction->gateway_currency,
            'callback_payload' => $gatewayData['callback_payload'] ?? $transaction->callback_payload,
        ])->save();

        return $transaction->refresh();
    }

    public function markCancelled(PaymentTransaction $transaction, array $gatewayData = []): PaymentTransaction
    {
        $this->assertStatus($transaction, self::ACTIVE_STATUSES, 'Only active payment transactions can be cancelled.');

        $transaction->forceFill([
            'status' => 'cancelled',
            'cancelled_at' => now(),
            'gateway_transaction_id' => $gatewayData['gateway_transaction_id'] ?? $transaction->gateway_transaction_id,
            'gateway_reference' => $gatewayData['gateway_reference'] ?? $transaction->gateway_reference,
            'gateway_amount' => $gatewayData['gateway_amount'] ?? $transaction->gateway_amount,
            'gateway_currency' => $gatewayData['gateway_currency'] ?? $transaction->gateway_currency,
            'callback_payload' => $gatewayData['callback_payload'] ?? $transaction->callback_payload,
        ])->save();

        return $transaction->refresh();
    }

    public function markApproved(
        PaymentTransaction $transaction,
        float|string $gatewayAmount,
        string $gatewayCurrency,
        array $gatewayData = []
    ): PaymentTransaction {
        $this->assertStatus($transaction, [...self::ACTIVE_STATUSES, 'expired'], 'Only active or expired payment transactions can be approved.');
        $this->guardNoApprovedPayment($transaction->order, $transaction);

        $gatewayAmount = $this->normalizeAmount($gatewayAmount);
        $gatewayCurrency = $this->normalizeCurrency($gatewayCurrency);

        if (! $this->amountsMatch($transaction->amount, $gatewayAmount)) {
            $this->markApprovalMismatch($transaction, 'amount_mismatch', 'Gateway amount does not match payment transaction amount.', [
                'gateway_amount' => $gatewayAmount,
                'gateway_currency' => $gatewayCurrency,
            ]);
        }

        if ($this->normalizeCurrency($transaction->currency) !== $gatewayCurrency) {
            $this->markApprovalMismatch($transaction, 'currency_mismatch', 'Gateway currency does not match payment transaction currency.', [
                'gateway_amount' => $gatewayAmount,
                'gateway_currency' => $gatewayCurrency,
            ]);
        }

        $transaction->forceFill([
            'status' => 'approved',
            'gateway_transaction_id' => $gatewayData['gateway_transaction_id'] ?? $transaction->gateway_transaction_id,
            'gateway_reference' => $gatewayData['gateway_reference'] ?? $transaction->gateway_reference,
            'approval_code' => $gatewayData['approval_code'] ?? $transaction->approval_code,
            'gateway_amount' => $gatewayAmount,
            'gateway_currency' => $gatewayCurrency,
            'response_payload' => $gatewayData['response_payload'] ?? $transaction->response_payload,
            'callback_payload' => $gatewayData['callback_payload'] ?? $transaction->callback_payload,
            'paid_at' => now(),
            'failure_code' => null,
            'failure_message' => null,
        ])->save();

        return $transaction->refresh();
    }

    public function markExpired(PaymentTransaction $transaction): PaymentTransaction
    {
        $this->assertStatus($transaction, self::ACTIVE_STATUSES, 'Only active payment transactions can expire.');

        $transaction->forceFill([
            'status' => 'expired',
            'closed_at' => now(),
        ])->save();

        return $transaction->refresh();
    }

    public function applyGatewayCallback(PaymentTransaction $transaction, array $callback): PaymentTransaction
    {
        $gatewayAmount = $this->normalizeAmount($callback['amount'] ?? 0);
        $gatewayCurrency = $this->normalizeCurrency((string) ($callback['currency'] ?? ''));
        $status = strtolower(trim((string) ($callback['status'] ?? '')));
        $gatewayData = [
            'gateway_transaction_id' => $callback['gateway_transaction_id'] ?: $transaction->gateway_transaction_id,
            'gateway_reference' => $callback['gateway_reference'] ?: $transaction->gateway_reference,
            'approval_code' => $callback['approval_code'] ?: $transaction->approval_code,
            'gateway_amount' => $gatewayAmount,
            'gateway_currency' => $gatewayCurrency,
            'callback_payload' => $callback['callback_payload'] ?? null,
        ];

        if (! $this->amountsMatch($transaction->amount, $gatewayAmount)) {
            throw new DomainException('Gateway amount does not match payment transaction amount.');
        }

        if ($this->normalizeCurrency($transaction->currency) !== $gatewayCurrency) {
            throw new DomainException('Gateway currency does not match payment transaction currency.');
        }

        if ($transaction->status === 'approved') {
            return $transaction->refresh();
        }

        return match ($status) {
            'approved' => $this->markApproved($transaction, $gatewayAmount, $gatewayCurrency, $gatewayData),
            'pending' => $this->markPendingFromCallback($transaction, $gatewayData),
            'declined' => $this->markDeclined(
                $transaction,
                $callback['failure_code'] ?: 'payway_declined',
                $callback['failure_message'] ?: 'Payment was declined by PayWay.',
                $gatewayData
            ),
            'cancelled' => $this->markCancelled($transaction, $gatewayData),
            'failed' => $this->markFailedFromCallback(
                $transaction,
                $callback['failure_code'] ?: 'payway_failed',
                $callback['failure_message'] ?: 'Payment failed in PayWay.',
                $gatewayData
            ),
            default => throw new DomainException('Unsupported PayWay callback status.'),
        };
    }

    private function generateMerchantTranId(Order $order): string
    {
        do {
            $merchantTranId = 'BBS' . now()->format('ymdHis') . Str::upper(Str::random(5));
        } while (PaymentTransaction::where('merchant_tran_id', $merchantTranId)->exists());

        return $merchantTranId;
    }

    private function guardNoApprovedPayment(Order $order, ?PaymentTransaction $except = null): void
    {
        $query = $order->paymentTransactions()->where('status', 'approved');

        if ($except) {
            $query->where('id', '!=', $except->id);
        }

        if ($query->exists()) {
            throw new DomainException('Order already has an approved payment transaction.');
        }
    }

    private function guardNoActiveAttempt(Order $order): void
    {
        if ($order->paymentTransactions()->whereIn('status', self::ACTIVE_STATUSES)->exists()) {
            throw new DomainException('Order already has an active payment transaction.');
        }
    }

    /**
     * @param array<int, string> $allowedStatuses
     */
    private function assertStatus(PaymentTransaction $transaction, array $allowedStatuses, string $message): void
    {
        if (! in_array($transaction->status, $allowedStatuses, true)) {
            throw new DomainException($message);
        }
    }

    private function markApprovalMismatch(PaymentTransaction $transaction, string $code, string $message, array $values): never
    {
        $transaction->forceFill([
            'status' => 'failed',
            'failed_at' => now(),
            'failure_code' => $code,
            'failure_message' => $message,
            ...$values,
        ])->save();

        throw new DomainException($message);
    }

    private function markPendingFromCallback(PaymentTransaction $transaction, array $gatewayData): PaymentTransaction
    {
        $this->assertStatus($transaction, self::ACTIVE_STATUSES, 'Only active payment transactions can receive a pending callback.');

        $transaction->forceFill([
            'status' => 'pending',
            'gateway_transaction_id' => $gatewayData['gateway_transaction_id'] ?? $transaction->gateway_transaction_id,
            'gateway_reference' => $gatewayData['gateway_reference'] ?? $transaction->gateway_reference,
            'gateway_amount' => $gatewayData['gateway_amount'] ?? $transaction->gateway_amount,
            'gateway_currency' => $gatewayData['gateway_currency'] ?? $transaction->gateway_currency,
            'callback_payload' => $gatewayData['callback_payload'] ?? $transaction->callback_payload,
            'checked_at' => now(),
        ])->save();

        return $transaction->refresh();
    }

    private function markFailedFromCallback(
        PaymentTransaction $transaction,
        ?string $failureCode,
        ?string $failureMessage,
        array $gatewayData
    ): PaymentTransaction {
        $this->assertStatus($transaction, self::ACTIVE_STATUSES, 'Only active payment transactions can fail.');

        $transaction->forceFill([
            'status' => 'failed',
            'failed_at' => now(),
            'failure_code' => $failureCode,
            'failure_message' => $failureMessage,
            'gateway_transaction_id' => $gatewayData['gateway_transaction_id'] ?? $transaction->gateway_transaction_id,
            'gateway_reference' => $gatewayData['gateway_reference'] ?? $transaction->gateway_reference,
            'gateway_amount' => $gatewayData['gateway_amount'] ?? $transaction->gateway_amount,
            'gateway_currency' => $gatewayData['gateway_currency'] ?? $transaction->gateway_currency,
            'callback_payload' => $gatewayData['callback_payload'] ?? $transaction->callback_payload,
        ])->save();

        return $transaction->refresh();
    }

    private function amountsMatch(float|string|null $expected, float|string|null $actual): bool
    {
        return $this->normalizeAmount($expected ?? 0) === $this->normalizeAmount($actual ?? 0);
    }

    private function normalizeAmount(float|string $amount): string
    {
        return number_format((float) $amount, 2, '.', '');
    }

    private function normalizeCurrency(string $currency): string
    {
        return strtoupper(trim($currency));
    }
}
