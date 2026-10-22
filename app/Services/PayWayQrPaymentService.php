<?php

namespace App\Services;

use App\Models\Order;
use App\Models\OrderItem;
use App\Models\PaymentTransaction;
use Carbon\CarbonImmutable;

class PayWayQrPaymentService
{
    public function __construct(private readonly PayWayService $payWayService)
    {
    }

    public function create(Order $order, PaymentTransaction $paymentTransaction): array
    {
        $requestParameters = $this->requestParameters($order, $paymentTransaction);
        $requestPayload = $this->payWayService->buildGenerateQrRequest($requestParameters);
        $expiresAt = $this->expiresAt($requestPayload);

        $paymentTransaction->forceFill([
            'request_payload' => $this->safeRequestPayload($requestPayload),
            'expires_at' => $expiresAt,
        ])->save();

        $response = $this->payWayService->sendGenerateQrRequest($requestParameters);
        $safeResponsePayload = $this->safeResponsePayload($response);

        if (($response['status'] ?? null) !== 'received') {
            $paymentTransaction->forceFill([
                'status' => 'failed',
                'failed_at' => now(),
                'failure_code' => $response['error_code'] ?? 'payway_qr_failed',
                'failure_message' => 'Unable to initialize ABA PayWay QR payment.',
                'response_payload' => $safeResponsePayload,
            ])->save();

            return [
                'successful' => false,
                'payment_transaction' => $paymentTransaction->refresh(),
                'payment_gateway' => null,
            ];
        }

        $paymentTransaction->forceFill([
            'status' => 'pending',
            'gateway_amount' => $response['amount'] ?? $paymentTransaction->amount,
            'gateway_currency' => $response['currency'] ?? $paymentTransaction->currency,
            'response_payload' => $safeResponsePayload,
        ])->save();

        return [
            'successful' => true,
            'payment_transaction' => $paymentTransaction->refresh(),
            'payment_gateway' => $this->paymentGatewayPayload($paymentTransaction->refresh()),
        ];
    }

    public function paymentGatewayPayload(PaymentTransaction $transaction): ?array
    {
        $response = $transaction->response_payload ?? [];
        $hasQrData = filled($response['qr_image'] ?? null) || filled($response['qr_string'] ?? null);

        if (! $hasQrData) {
            return null;
        }

        return [
            'provider' => 'aba_payway',
            'mode' => 'generate_qr',
            'merchant_tran_id' => $transaction->merchant_tran_id,
            'qr_string' => $response['qr_string'] ?? null,
            'qr_image' => $response['qr_image'] ?? null,
            'abapay_deeplink' => $response['abapay_deeplink'] ?? null,
            'amount' => $response['amount'] ?? $transaction->amount,
            'currency' => $response['currency'] ?? $transaction->currency,
            'status' => $transaction->status,
        ];
    }

    private function requestParameters(Order $order, PaymentTransaction $paymentTransaction): array
    {
        $order->loadMissing('items');

        return [
            'payment_transaction' => $paymentTransaction,
            'req_time' => now()->format('YmdHis'),
            'customer_name' => $order->customer_name,
            'email' => $order->customer_email ?? '',
            'phone' => $order->customer_phone,
            'callback_url' => (string) config('payway.callback_url'),
            'items' => $order->items->map(fn (OrderItem $item) => [
                'name' => $item->product_name ?: 'BBS item',
                'quantity' => (int) $item->quantity,
                'price' => number_format((float) $item->price, 2, '.', ''),
            ])->values()->all(),
        ];
    }

    private function expiresAt(array $request): CarbonImmutable
    {
        $requestedAt = CarbonImmutable::createFromFormat(
            'YmdHis',
            (string) $request['req_time'],
            (string) config('app.timezone')
        );

        return $requestedAt->addMinutes(max(1, (int) ($request['lifetime'] ?? config('payway.qr_lifetime', 6))));
    }

    private function safeRequestPayload(array $payload): array
    {
        unset($payload['hash'], $payload['api_key'], $payload['rsa_private_key'], $payload['private_key']);

        return $payload;
    }

    private function safeResponsePayload(array $response): array
    {
        return [
            'sent' => $response['sent'] ?? null,
            'transport_successful' => $response['transport_successful'] ?? null,
            'http_status' => $response['http_status'] ?? null,
            'status' => $response['status'] ?? null,
            'payway_status' => $response['payway_status'] ?? null,
            'error_code' => $response['error_code'] ?? null,
            'message' => $response['message'] ?? null,
            'amount' => $response['amount'] ?? null,
            'currency' => $response['currency'] ?? null,
            'qr_string' => $response['qr_string'] ?? null,
            'qr_image' => $response['qr_image'] ?? null,
            'abapay_deeplink' => $response['abapay_deeplink'] ?? null,
            'status_detail' => $response['status_detail'] ?? null,
        ];
    }
}
