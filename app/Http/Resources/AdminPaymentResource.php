<?php

namespace App\Http\Resources;

use Illuminate\Http\Request;
use Illuminate\Http\Resources\Json\JsonResource;

class AdminPaymentResource extends JsonResource
{
    public function toArray(Request $request): array
    {
        $order = $this->relationLoaded('order') ? $this->order : null;
        $data = [
            'id' => $this->id,
            'order_id' => $this->order_id,
            'merchant_tran_id' => $this->merchant_tran_id,
            'provider' => $this->provider,
            'payment_method' => $this->payment_method,
            'amount' => $this->amount,
            'currency' => $this->currency,
            'gateway_amount' => $this->gateway_amount,
            'gateway_currency' => $this->gateway_currency,
            'status' => $this->status,
            'failure_code' => $this->safeCode($this->failure_code),
            'failure_message' => $this->safeMessage($this->failure_message),
            'gateway_transaction_id' => $this->gateway_transaction_id,
            'gateway_reference' => $this->gateway_reference,
            'order' => $order ? [
                'id' => $order->id,
                'status' => $order->status,
                'is_checked' => (bool) $order->is_checked,
                'checked_at' => $order->checked_at?->toISOString(),
                'checked_by' => $order->reviewer_name ? ['name' => $order->reviewer_name, 'role' => $order->reviewer_role] : null,
                'customer' => [
                    'name' => $order->customer_name,
                    'email' => $order->customer_email,
                    'phone' => $order->customer_phone,
                ],
            ] : null,
        ];
        foreach (['created_at', 'updated_at', 'paid_at', 'failed_at', 'cancelled_at', 'checked_at', 'expires_at', 'closed_at'] as $field) {
            $data[$field] = $this->{$field}?->toISOString();
        }

        return $data;
    }

    public function gatewayResult(): array
    {
        $payload = $this->response_payload ?? [];
        $http = $payload['http_status'] ?? null;

        return array_filter([
            'http_status' => is_int($http) && $http >= 100 && $http <= 599 ? $http : null,
            'payway_status' => $this->safeCode($payload['payway_status'] ?? null),
            'error_code' => $this->safeCode($payload['error_code'] ?? null),
            'message' => $this->safeMessage($payload['message'] ?? null),
        ], fn ($value) => $value !== null);
    }

    private function safeCode(mixed $value): ?string
    {
        if (! is_string($value) && ! is_int($value)) {
            return null;
        }
        $value = (string) $value;
        $known = ['payway_qr_failed', 'payway_qr_api_url_missing', 'payway_qr_connection_error',
            'payway_qr_malformed_response', 'payway_disabled', 'payway_declined', 'payway_failed',
            'amount_mismatch', 'currency_mismatch', 'simulator_declined'];

        return preg_match('/^\d{1,3}$/D', $value) || in_array($value, $known, true) ? $value : null;
    }

    private function safeMessage(mixed $value): ?string
    {
        // Never relay arbitrary gateway/exception text, even after stripping HTML.
        return is_string($value) && in_array($value, [
            'End of API lifetime.', 'Unable to initialize ABA PayWay QR payment.',
            'Payment was declined by PayWay.', 'Payment failed in PayWay.',
            'Gateway amount does not match payment transaction amount.',
            'Gateway currency does not match payment transaction currency.',
        ], true) ? $value : null;
    }
}
