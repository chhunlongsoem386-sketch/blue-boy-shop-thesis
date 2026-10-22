<?php

namespace App\Services;

use App\Models\PaymentTransaction;
use DomainException;
use Illuminate\Support\Facades\Log;
use Illuminate\Support\Facades\Validator;
use Throwable;

class PayWayCallbackHandler
{
    public const MODE_OFFICIAL = 'official';
    public const MODE_SIMULATOR = 'simulator';

    public function __construct(
        private readonly PaymentTransactionService $paymentTransactionService,
        private readonly PaymentOrderCompletionService $paymentOrderCompletionService,
    ) {
    }

    public function process(
        array $payload,
        PayWayService $payWayService,
        ?string $signature = null,
        string $mode = self::MODE_OFFICIAL
    ): array
    {
        $validator = Validator::make($payload, [
            'tran_id' => ['required', 'string', 'max:100'],
            'status' => ['nullable', function (string $attribute, mixed $value, \Closure $fail) {
                if (! is_int($value) && ! is_string($value)) {
                    $fail('The status field must be a string or integer.');
                }

                if (is_string($value) && strlen($value) > 50) {
                    $fail('The status field must not be greater than 50 characters.');
                }
            }],
            'payment_status' => ['nullable', 'string', 'max:50'],
            'amount' => ['nullable', 'numeric'],
            'payment_amount' => ['nullable', 'numeric'],
            'total_amount' => ['nullable', 'numeric'],
            'currency' => ['nullable', 'string', 'size:3'],
            'payment_currency' => ['nullable', 'string', 'size:3'],
            'original_currency' => ['nullable', 'string', 'size:3'],
            'hash' => ['nullable', 'string'],
            'signature' => ['nullable', 'string'],
        ]);

        $validator->after(function ($validator) use ($payload, $signature, $mode) {
            if ((! array_key_exists('status', $payload)
                || $payload['status'] === null
                || (is_string($payload['status']) && trim($payload['status']) === ''))
                && blank($payload['payment_status'] ?? null)) {
                $validator->errors()->add('status', 'PayWay callback status is required.');
            }

            if ($mode === self::MODE_SIMULATOR && blank($payload['payment_amount'] ?? null) && blank($payload['amount'] ?? null) && blank($payload['total_amount'] ?? null)) {
                $validator->errors()->add('amount', 'PayWay callback amount is required.');
            }

            if ($mode === self::MODE_SIMULATOR && blank($payload['payment_currency'] ?? null) && blank($payload['currency'] ?? null) && blank($payload['original_currency'] ?? null)) {
                $validator->errors()->add('currency', 'PayWay callback currency is required.');
            }

            if ($mode === self::MODE_OFFICIAL && blank($signature)) {
                $validator->errors()->add('signature', 'PayWay callback signature header is required.');
            }

            if ($mode === self::MODE_SIMULATOR && blank($payload['hash'] ?? null) && blank($payload['signature'] ?? null)) {
                $validator->errors()->add('hash', 'PayWay simulator callback signature is required.');
            }
        });

        if ($validator->fails()) {
            return [
                'status_code' => 422,
                'body' => [
                    'message' => 'Invalid PayWay callback.',
                    'error_code' => 'payway_callback_invalid',
                    'errors' => $validator->errors(),
                ],
            ];
        }

        $signatureIsValid = $mode === self::MODE_SIMULATOR
            ? $payWayService->callbackSignatureIsValid($payload)
            : $payWayService->officialCallbackSignatureIsValid($payload, $signature);

        if (! $signatureIsValid) {
            Log::warning('PayWay callback signature verification failed', [
                'merchant_tran_id' => $payload['tran_id'] ?? null,
                'mode' => $mode,
            ]);

            return [
                'status_code' => 422,
                'body' => [
                    'message' => 'Invalid PayWay callback signature.',
                    'error_code' => 'payway_callback_invalid_signature',
                ],
            ];
        }

        if ($mode === self::MODE_OFFICIAL && ! $this->isOfficialSuccessStatus($payload['status'] ?? null)) {
            return $this->rejectedCallback('Unsupported official PayWay callback status.');
        }

        $transactionQuery = PaymentTransaction::where('merchant_tran_id', $payload['tran_id']);

        if ($mode === self::MODE_OFFICIAL) {
            $transactionQuery->where('provider', 'aba_payway')->where('payment_method', 'ABA');
        }

        $transaction = $transactionQuery->first();

        if (! $transaction) {
            Log::warning('PayWay callback received for unknown transaction', [
                'merchant_tran_id' => $payload['tran_id'] ?? null,
            ]);

            return [
                'status_code' => 404,
                'body' => [
                    'message' => 'Payment transaction was not found.',
                    'error_code' => 'payway_transaction_not_found',
                ],
            ];
        }

        if ($mode === self::MODE_OFFICIAL) {
            return $this->processOfficialCallback($payload, $transaction, $payWayService);
        }

        try {
            $updatedTransaction = $this->paymentTransactionService->applyGatewayCallback(
                $transaction,
                $payWayService->normalizeCallbackPayload($payload, $mode === self::MODE_OFFICIAL)
            );
        } catch (DomainException $exception) {
            Log::warning('PayWay callback was rejected', [
                'payment_transaction_id' => $transaction->id,
                'merchant_tran_id' => $transaction->merchant_tran_id,
                'error' => $exception->getMessage(),
            ]);

            return [
                'status_code' => 422,
                'body' => [
                    'message' => 'PayWay callback was rejected.',
                    'error_code' => 'payway_callback_rejected',
                ],
            ];
        }

        $completedOrder = null;

        if ($updatedTransaction->status === 'approved') {
            try {
                $completedOrder = $this->paymentOrderCompletionService->completeApprovedOnlinePayment($updatedTransaction);
            } catch (Throwable $exception) {
                Log::warning('PayWay approved payment could not complete order', [
                    'payment_transaction_id' => $updatedTransaction->id,
                    'merchant_tran_id' => $updatedTransaction->merchant_tran_id,
                    'exception' => get_class($exception),
                    'error' => $exception->getMessage(),
                ]);

                return [
                    'status_code' => 422,
                    'body' => [
                        'message' => 'PayWay payment was approved, but the order could not be completed.',
                        'error_code' => 'payway_order_completion_failed',
                    ],
                ];
            }
        }

        return [
            'status_code' => 200,
            'body' => [
                'message' => 'PayWay callback processed.',
                'payment_transaction_id' => $updatedTransaction->id,
                'status' => $updatedTransaction->status,
                'order_status' => $completedOrder?->status,
            ],
        ];
    }

    private function processOfficialCallback(
        array $payload,
        PaymentTransaction $transaction,
        PayWayService $payWayService
    ): array {
        $order = $transaction->order;

        if (! $order || $order->order_type !== 'online' || $order->payment_method !== 'ABA') {
            return $this->rejectedCallback('Official PayWay callback does not belong to an online ABA order.');
        }

        $check = $payWayService->sendCheckTransactionRequest($transaction->merchant_tran_id);

        try {
            $verifiedCallback = $this->verifiedOfficialCallback($payload, $transaction, $order, $check, $payWayService);

            if ($transaction->status !== 'approved'
                && $order->paymentTransactions()->where('status', 'approved')->where('id', '!=', $transaction->id)->exists()) {
                Log::critical('PayWay duplicate payment requires reconciliation.', [
                    'condition' => 'verified_callback_after_another_payment_approved',
                    'order_id' => $order->id,
                    'payment_transaction_id' => $transaction->id,
                    'merchant_tran_id' => $transaction->merchant_tran_id,
                    'approval_code' => $verifiedCallback['approval_code'] ?: null,
                ]);

                return [
                    'status_code' => 200,
                    'body' => [
                        'message' => 'PayWay payment requires reconciliation.',
                        'error_code' => 'payway_duplicate_payment_reconciliation_required',
                        'payment_transaction_id' => $transaction->id,
                        'status' => $transaction->status,
                        'order_status' => $order->status,
                    ],
                ];
            }

            $result = $this->paymentOrderCompletionService->finalizeVerifiedOnlinePayment($transaction, $verifiedCallback);
        } catch (DomainException $exception) {
            if ($transaction->status !== 'approved'
                && $order->paymentTransactions()->where('status', 'approved')->where('id', '!=', $transaction->id)->exists()
                && (string) ($check['payment_status_code'] ?? '') === '0'
                && ($check['payment_status'] ?? null) === 'APPROVED') {
                Log::critical('PayWay duplicate payment requires reconciliation.', [
                    'condition' => 'verified_callback_raced_with_another_payment',
                    'order_id' => $order->id,
                    'payment_transaction_id' => $transaction->id,
                    'merchant_tran_id' => $transaction->merchant_tran_id,
                ]);

                return [
                    'status_code' => 200,
                    'body' => [
                        'message' => 'PayWay payment requires reconciliation.',
                        'error_code' => 'payway_duplicate_payment_reconciliation_required',
                        'payment_transaction_id' => $transaction->id,
                        'status' => $transaction->refresh()->status,
                        'order_status' => $order->refresh()->status,
                    ],
                ];
            }

            return $this->rejectedCallback($exception->getMessage(), $transaction);
        } catch (Throwable $exception) {
            Log::warning('Verified PayWay payment could not complete order', [
                'payment_transaction_id' => $transaction->id,
                'merchant_tran_id' => $transaction->merchant_tran_id,
                'exception' => get_class($exception),
                'error' => $exception->getMessage(),
            ]);

            return [
                'status_code' => 422,
                'body' => [
                    'message' => 'PayWay payment was verified, but the order could not be completed.',
                    'error_code' => 'payway_order_completion_failed',
                ],
            ];
        }

        $updatedTransaction = $result['payment_transaction'];
        $completedOrder = $result['order'];

        return [
            'status_code' => 200,
            'body' => [
                'message' => 'PayWay callback processed.',
                'payment_transaction_id' => $updatedTransaction->id,
                'status' => $updatedTransaction->status,
                'order_status' => $completedOrder->status,
            ],
        ];
    }

    private function verifiedOfficialCallback(
        array $payload,
        PaymentTransaction $transaction,
        $order,
        array $check,
        PayWayService $payWayService
    ): array {
        if (($check['status'] ?? null) !== 'verified' || ($check['query_status_code'] ?? null) !== '00') {
            throw new DomainException('PayWay Check Transaction did not return a successful result.');
        }

        if (($check['transaction_id'] ?? null) !== $transaction->merchant_tran_id) {
            throw new DomainException('PayWay Check Transaction returned a different transaction ID.');
        }

        if ((string) ($check['payment_status_code'] ?? '') !== '0' || ($check['payment_status'] ?? null) !== 'APPROVED') {
            throw new DomainException('PayWay Check Transaction did not confirm an approved payment.');
        }

        $gatewayAmount = $this->normalizeAmount($check['payment_amount'] ?? null);
        $gatewayCurrency = strtoupper(trim((string) ($check['payment_currency'] ?? '')));
        $transactionAmount = $this->normalizeAmount($transaction->amount);

        if ($gatewayAmount === null || $gatewayAmount !== $transactionAmount) {
            throw new DomainException('PayWay Check Transaction amount does not match the payment transaction.');
        }

        if ($gatewayCurrency === '' || $gatewayCurrency !== strtoupper((string) $transaction->currency)) {
            throw new DomainException('PayWay Check Transaction currency does not match the payment transaction.');
        }

        if ($transactionAmount !== $this->normalizeAmount($order->total_amount)) {
            throw new DomainException('Payment transaction amount does not match the order total.');
        }

        $callbackApproval = trim((string) ($payload['apv'] ?? ''));
        $checkApproval = trim((string) ($check['approval_code'] ?? ''));

        if ($callbackApproval !== '' && $checkApproval !== '' && ! hash_equals($checkApproval, $callbackApproval)) {
            throw new DomainException('PayWay callback approval code does not match Check Transaction.');
        }

        foreach ($this->callbackAmounts($payload) as $callbackAmount) {
            if ($callbackAmount !== $gatewayAmount || $callbackAmount !== $transactionAmount) {
                throw new DomainException('PayWay callback amount does not match Check Transaction.');
            }
        }

        foreach ($this->callbackCurrencies($payload) as $callbackCurrency) {
            if ($callbackCurrency !== $gatewayCurrency || $callbackCurrency !== strtoupper((string) $transaction->currency)) {
                throw new DomainException('PayWay callback currency does not match Check Transaction.');
            }
        }

        return [
            ...$payWayService->normalizeCallbackPayload($payload, true),
            'amount' => $gatewayAmount,
            'currency' => $gatewayCurrency,
            'approval_code' => $checkApproval !== '' ? $checkApproval : $callbackApproval,
        ];
    }

    private function isOfficialSuccessStatus(mixed $status): bool
    {
        return $status === 0 || $status === '0';
    }

    private function callbackAmounts(array $payload): array
    {
        $amounts = [];

        foreach (['payment_amount', 'amount', 'total_amount'] as $field) {
            if (array_key_exists($field, $payload) && $payload[$field] !== null && $payload[$field] !== '') {
                $amount = $this->normalizeAmount($payload[$field]);

                if ($amount === null) {
                    throw new DomainException('PayWay callback contains an invalid amount.');
                }

                $amounts[] = $amount;
            }
        }

        return $amounts;
    }

    private function callbackCurrencies(array $payload): array
    {
        $currencies = [];

        foreach (['payment_currency', 'currency', 'original_currency'] as $field) {
            if (array_key_exists($field, $payload) && $payload[$field] !== null && $payload[$field] !== '') {
                $currencies[] = strtoupper(trim((string) $payload[$field]));
            }
        }

        return $currencies;
    }

    private function normalizeAmount(mixed $amount): ?string
    {
        return is_numeric($amount) ? number_format((float) $amount, 2, '.', '') : null;
    }

    private function rejectedCallback(string $reason, ?PaymentTransaction $transaction = null): array
    {
        Log::warning('PayWay callback was rejected', [
            'payment_transaction_id' => $transaction?->id,
            'merchant_tran_id' => $transaction?->merchant_tran_id,
            'error' => $reason,
        ]);

        return [
            'status_code' => 422,
            'body' => [
                'message' => 'PayWay callback was rejected.',
                'error_code' => 'payway_callback_rejected',
            ],
        ];
    }
}
