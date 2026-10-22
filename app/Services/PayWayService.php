<?php

namespace App\Services;

use App\Models\PaymentTransaction;
use InvalidArgumentException;
use Illuminate\Http\Client\ConnectionException;
use Illuminate\Http\Client\Response;
use Illuminate\Support\Facades\Http;

class PayWayService
{
    public const CALLBACK_SIGNATURE_HEADER = 'X-PAYWAY-HMAC-SHA512';
    public const CALLBACK_SIGNATURE_HEADER_UNDERSCORE = 'X_PAYWAY_HMAC_SHA512';

    private const PURCHASE_HASH_FIELDS = [
        'req_time',
        'merchant_id',
        'tran_id',
        'amount',
        'items',
        'shipping',
        'firstname',
        'lastname',
        'email',
        'phone',
        'type',
        'payment_option',
        'return_url',
        'cancel_url',
        'continue_success_url',
        'return_deeplink',
        'currency',
        'custom_fields',
        'return_params',
        'payout',
        'lifetime',
        'additional_params',
        'google_pay_token',
        'skip_success_page',
    ];

    private const CALLBACK_HASH_FIELDS = [
        'merchant_id',
        'tran_id',
        'amount',
        'currency',
        'status',
        'transaction_id',
        'approval_code',
    ];

    private const QR_HASH_FIELDS = [
        'req_time',
        'merchant_id',
        'tran_id',
        'amount',
        'items',
        'first_name',
        'last_name',
        'email',
        'phone',
        'purchase_type',
        'payment_option',
        'callback_url',
        'return_deeplink',
        'currency',
        'custom_fields',
        'return_params',
        'payout',
        'lifetime',
        'qr_image_template',
    ];

    private const CHECK_TRANSACTION_HASH_FIELDS = [
        'req_time',
        'merchant_id',
        'tran_id',
    ];

    public function __construct(
        private readonly array $config = [],
    ) {
    }

    public function generatePurchaseHash(array $parameters): string
    {
        $apiKey = (string) ($this->payWayConfig()['api_key'] ?? '');
        $hashInput = $this->purchaseHashInput($parameters);

        return base64_encode(hash_hmac('sha512', $hashInput, $apiKey, true));
    }

    public function generateCallbackHash(array $parameters): string
    {
        $apiKey = (string) ($this->payWayConfig()['api_key'] ?? '');
        $hashInput = $this->callbackHashInput($parameters);

        return base64_encode(hash_hmac('sha512', $hashInput, $apiKey, true));
    }

    public function generateOfficialCallbackHash(array $parameters): string
    {
        $apiKey = (string) ($this->payWayConfig()['api_key'] ?? '');
        $hashInput = $this->officialCallbackHashInput($parameters);

        return base64_encode(hash_hmac('sha512', $hashInput, $apiKey, true));
    }

    public function generateQrHash(array $parameters): string
    {
        $apiKey = (string) ($this->payWayConfig()['api_key'] ?? '');
        $hashInput = $this->qrHashInput($parameters);

        return base64_encode(hash_hmac('sha512', $hashInput, $apiKey, true));
    }

    public function generateCheckTransactionHash(array $parameters): string
    {
        $apiKey = (string) ($this->payWayConfig()['api_key'] ?? '');
        $hashInput = $this->checkTransactionHashInput($parameters);

        return base64_encode(hash_hmac('sha512', $hashInput, $apiKey, true));
    }

    public function callbackSignatureIsValid(array $parameters): bool
    {
        $signature = (string) ($parameters['hash'] ?? $parameters['signature'] ?? '');

        if ($signature === '') {
            return false;
        }

        return hash_equals($this->generateCallbackHash($parameters), $signature);
    }

    public function officialCallbackSignatureIsValid(array $parameters, ?string $signature): bool
    {
        $signature = trim((string) $signature);

        if ($signature === '') {
            return false;
        }

        if (blank($this->payWayConfig()['api_key'] ?? null)) {
            return false;
        }

        return hash_equals($this->generateOfficialCallbackHash($parameters), $signature);
    }

    public function normalizeCallbackPayload(array $parameters, bool $official = false): array
    {
        return [
            'merchant_id' => (string) ($parameters['merchant_id'] ?? ''),
            'merchant_tran_id' => (string) ($parameters['tran_id'] ?? ''),
            'status' => $official
                ? $this->normalizeOfficialCallbackStatus($parameters['status'] ?? null)
                : $this->normalizeCallbackStatus((string) ($parameters['status'] ?? $parameters['payment_status'] ?? '')),
            'amount' => $this->formatAmount($parameters['payment_amount'] ?? $parameters['amount'] ?? $parameters['total_amount'] ?? 0),
            'currency' => strtoupper((string) ($parameters['payment_currency'] ?? $parameters['currency'] ?? $parameters['original_currency'] ?? '')),
            'gateway_transaction_id' => (string) ($parameters['transaction_id'] ?? $parameters['gateway_transaction_id'] ?? ''),
            'gateway_reference' => (string) ($parameters['bank_ref'] ?? $parameters['reference'] ?? $parameters['gateway_reference'] ?? ''),
            'approval_code' => (string) ($parameters['apv'] ?? $parameters['approval_code'] ?? ''),
            'failure_code' => (string) ($parameters['failure_code'] ?? $parameters['reason_code'] ?? ''),
            'failure_message' => (string) ($parameters['failure_message'] ?? $parameters['message'] ?? ''),
            'callback_payload' => $this->withoutSecretCallbackFields($parameters),
        ];
    }

    public function buildPurchaseRequest(array $parameters): array
    {
        $config = $this->payWayConfig();
        $transaction = $parameters['payment_transaction'] ?? null;

        if ($transaction !== null && ! $transaction instanceof PaymentTransaction) {
            throw new InvalidArgumentException('payment_transaction must be an instance of PaymentTransaction.');
        }

        $order = $transaction?->order;
        $customerName = $parameters['customer_name'] ?? $order?->customer_name ?? '';
        [$defaultFirstname, $defaultLastname] = $this->splitCustomerName((string) $customerName);

        $hashParameters = [
            'req_time' => (string) ($parameters['req_time'] ?? now()->format('YmdHis')),
            'merchant_id' => (string) ($config['merchant_id'] ?? ''),
            'tran_id' => (string) ($transaction?->merchant_tran_id ?? $parameters['tran_id'] ?? ''),
            'amount' => $this->formatAmount($transaction?->amount ?? $parameters['amount'] ?? 0),
            'items' => $this->formatItems($parameters['items'] ?? []),
            'shipping' => $this->optionalAmount($parameters['shipping'] ?? $order?->shipping_fee ?? null),
            'firstname' => (string) ($parameters['firstname'] ?? $defaultFirstname),
            'lastname' => (string) ($parameters['lastname'] ?? $defaultLastname),
            'email' => (string) ($parameters['email'] ?? $order?->customer_email ?? ''),
            'phone' => (string) ($parameters['phone'] ?? $order?->customer_phone ?? ''),
            'type' => (string) ($parameters['type'] ?? 'purchase'),
            'payment_option' => $this->payWayPaymentOption((string) ($parameters['payment_option'] ?? $transaction?->payment_method ?? '')),
            'return_url' => (string) ($parameters['return_url'] ?? $config['return_url'] ?? ''),
            'cancel_url' => (string) ($parameters['cancel_url'] ?? $config['cancel_url'] ?? ''),
            'continue_success_url' => (string) ($parameters['continue_success_url'] ?? $config['continue_success_url'] ?? ''),
            'return_deeplink' => (string) ($parameters['return_deeplink'] ?? ''),
            'currency' => strtoupper((string) ($transaction?->currency ?? $parameters['currency'] ?? 'USD')),
            'custom_fields' => $this->formatJsonField($parameters['custom_fields'] ?? ''),
            'return_params' => $this->formatJsonField($parameters['return_params'] ?? ''),
            'payout' => $this->formatJsonField($parameters['payout'] ?? ''),
            'lifetime' => (string) ($parameters['lifetime'] ?? ''),
            'additional_params' => $this->formatJsonField($parameters['additional_params'] ?? ''),
            'google_pay_token' => (string) ($parameters['google_pay_token'] ?? ''),
            'skip_success_page' => (string) ($parameters['skip_success_page'] ?? ''),
        ];

        if ($hashParameters['tran_id'] === '') {
            throw new InvalidArgumentException('PayWay purchase request requires a transaction id.');
        }

        $request = $this->withoutEmptyOptionalFields($hashParameters);
        $request['hash'] = $this->generatePurchaseHash($hashParameters);

        return $request;
    }

    public function buildGenerateQrRequest(array $parameters): array
    {
        $config = $this->payWayConfig();
        $transaction = $parameters['payment_transaction'] ?? null;

        if ($transaction !== null && ! $transaction instanceof PaymentTransaction) {
            throw new InvalidArgumentException('payment_transaction must be an instance of PaymentTransaction.');
        }

        $order = $transaction?->order;
        $customerName = $parameters['customer_name'] ?? $order?->customer_name ?? '';
        [$defaultFirstName, $defaultLastName] = $this->splitCustomerName((string) $customerName);

        $hashParameters = [
            'req_time' => (string) ($parameters['req_time'] ?? now()->format('YmdHis')),
            'merchant_id' => (string) ($config['merchant_id'] ?? ''),
            'tran_id' => (string) ($transaction?->merchant_tran_id ?? $parameters['tran_id'] ?? ''),
            'first_name' => (string) ($parameters['first_name'] ?? $parameters['firstname'] ?? $defaultFirstName),
            'last_name' => (string) ($parameters['last_name'] ?? $parameters['lastname'] ?? $defaultLastName),
            'email' => (string) ($parameters['email'] ?? $order?->customer_email ?? ''),
            'phone' => (string) ($parameters['phone'] ?? $order?->customer_phone ?? ''),
            'amount' => $this->formatAmount($transaction?->amount ?? $parameters['amount'] ?? 0),
            'purchase_type' => (string) ($parameters['purchase_type'] ?? 'purchase'),
            'payment_option' => $this->payWayPaymentOption((string) ($parameters['payment_option'] ?? $transaction?->payment_method ?? 'abapay_khqr')),
            'items' => $this->formatItems($parameters['items'] ?? []),
            'currency' => strtoupper((string) ($transaction?->currency ?? $parameters['currency'] ?? 'USD')),
            'callback_url' => $this->formatQrCallbackUrl((string) ($parameters['callback_url'] ?? $config['callback_url'] ?? $config['return_url'] ?? '')),
            'return_deeplink' => (string) ($parameters['return_deeplink'] ?? ''),
            'custom_fields' => $this->formatJsonField($parameters['custom_fields'] ?? ''),
            'return_params' => $this->formatJsonField($parameters['return_params'] ?? ''),
            'payout' => $this->formatJsonField($parameters['payout'] ?? ''),
            'lifetime' => (string) ($parameters['lifetime'] ?? $config['qr_lifetime'] ?? '6'),
            'qr_image_template' => (string) ($parameters['qr_image_template'] ?? $config['qr_image_template'] ?? 'template3_color'),
        ];

        if ($hashParameters['tran_id'] === '') {
            throw new InvalidArgumentException('PayWay Generate QR request requires a transaction id.');
        }

        $request = $this->withoutEmptyOptionalQrFields($hashParameters);
        $request['hash'] = $this->generateQrHash($hashParameters);

        return $request;
    }

    public function buildCheckTransactionRequest(string $tranId, ?string $reqTime = null): array
    {
        $parameters = [
            'req_time' => $reqTime ?? now()->format('YmdHis'),
            'merchant_id' => (string) ($this->payWayConfig()['merchant_id'] ?? ''),
            'tran_id' => trim($tranId),
        ];

        if ($parameters['tran_id'] === '') {
            throw new InvalidArgumentException('PayWay Check Transaction request requires a transaction id.');
        }

        return [
            ...$parameters,
            'hash' => $this->generateCheckTransactionHash($parameters),
        ];
    }

    public function sendCloseTransactionRequest(string $tranId, ?string $reqTime = null): array
    {
        $config = $this->payWayConfig();

        if (! filter_var($config['enabled'] ?? false, FILTER_VALIDATE_BOOLEAN)) {
            return $this->closeTransactionError('payway_disabled', 'PayWay API calls are disabled.');
        }

        $apiUrl = trim((string) ($config['close_transaction_api_url'] ?? ''));
        if ($apiUrl === '') {
            $checkUrl = trim((string) ($config['check_transaction_api_url'] ?? ''));
            $apiUrl = str_ends_with($checkUrl, '/check-transaction-2')
                ? substr($checkUrl, 0, -strlen('/check-transaction-2')).'/close-transaction'
                : '';
        }

        if ($apiUrl === '') {
            return $this->closeTransactionError(
                'payway_close_transaction_api_url_missing',
                'PayWay Close Transaction API URL is not configured.'
            );
        }

        $request = $this->buildCheckTransactionRequest($tranId, $reqTime);

        try {
            $response = Http::timeout(max(1, (int) ($config['timeout'] ?? 10)))
                ->asJson()
                ->post($apiUrl, $request);
        } catch (ConnectionException) {
            return $this->closeTransactionError(
                'payway_close_transaction_connection_error',
                'Unable to connect to PayWay Close Transaction API.',
                true
            );
        }

        $payload = $response->json();
        if (! is_array($payload)) {
            return $this->closeTransactionError(
                'payway_close_transaction_malformed_response',
                'PayWay Close Transaction API returned an unreadable response.',
                true,
                $response->status()
            );
        }

        $status = is_array($payload['status'] ?? null) ? $payload['status'] : [];
        $statusCode = (string) ($status['code'] ?? '');
        $successful = $response->successful() && $statusCode === '00';

        return [
            'sent' => true,
            'transport_successful' => $response->successful(),
            'http_status' => $response->status(),
            'success' => $successful,
            'status_code' => $statusCode,
            'message' => isset($status['message']) ? (string) $status['message'] : null,
            'transaction_id' => isset($status['tran_id']) ? (string) $status['tran_id'] : null,
            'error_code' => $successful ? null : ($response->successful()
                ? 'payway_close_transaction_status_error'
                : 'payway_close_transaction_http_error'),
        ];
    }

    public function sendPurchaseRequest(array $parameters): array
    {
        $config = $this->payWayConfig();

        if (! filter_var($config['enabled'] ?? false, FILTER_VALIDATE_BOOLEAN)) {
            return $this->disabledPurchaseResponse();
        }

        $apiUrl = trim((string) ($config['api_url'] ?? ''));

        if ($apiUrl === '') {
            return [
                'sent' => false,
                'transport_successful' => false,
                'http_status' => null,
                'status' => 'configuration_error',
                'payway_status' => null,
                'data' => null,
                'raw_body' => null,
                'error_code' => 'payway_api_url_missing',
                'message' => 'PayWay API URL is not configured.',
            ];
        }

        $request = $this->buildPurchaseRequest($parameters);
        $timeout = max(1, (int) ($config['timeout'] ?? 10));

        try {
            $response = Http::timeout($timeout)
                ->asMultipart()
                ->post($apiUrl, $request);
        } catch (ConnectionException) {
            return [
                'sent' => true,
                'transport_successful' => false,
                'http_status' => null,
                'status' => 'connection_error',
                'payway_status' => null,
                'data' => null,
                'raw_body' => null,
                'error_code' => 'payway_connection_error',
                'message' => 'Unable to connect to PayWay.',
            ];
        }

        return $this->normalizePurchaseResponse($response);
    }

    public function sendGenerateQrRequest(array $parameters): array
    {
        $config = $this->payWayConfig();

        if (! filter_var($config['enabled'] ?? false, FILTER_VALIDATE_BOOLEAN)) {
            return $this->disabledGenerateQrResponse();
        }

        $apiUrl = trim((string) ($config['qr_api_url'] ?? ''));

        if ($apiUrl === '') {
            return [
                'sent' => false,
                'transport_successful' => false,
                'http_status' => null,
                'status' => 'configuration_error',
                'payway_status' => null,
                'data' => null,
                'raw_body' => null,
                'error_code' => 'payway_qr_api_url_missing',
                'message' => 'PayWay QR API URL is not configured.',
            ];
        }

        $request = $this->buildGenerateQrRequest($parameters);
        $timeout = max(1, (int) ($config['timeout'] ?? 10));

        try {
            $response = Http::timeout($timeout)
                ->asJson()
                ->post($apiUrl, $request);
        } catch (ConnectionException) {
            return [
                'sent' => true,
                'transport_successful' => false,
                'http_status' => null,
                'status' => 'connection_error',
                'payway_status' => null,
                'data' => null,
                'raw_body' => null,
                'error_code' => 'payway_qr_connection_error',
                'message' => 'Unable to connect to PayWay QR API.',
            ];
        }

        return $this->normalizeGenerateQrResponse($response);
    }

    public function sendCheckTransactionRequest(string $tranId, ?string $reqTime = null): array
    {
        $config = $this->payWayConfig();

        if (! filter_var($config['enabled'] ?? false, FILTER_VALIDATE_BOOLEAN)) {
            return $this->checkTransactionError('payway_disabled', 'PayWay API calls are disabled.');
        }

        $apiUrl = trim((string) ($config['check_transaction_api_url'] ?? ''));

        if ($apiUrl === '') {
            return $this->checkTransactionError(
                'payway_check_transaction_api_url_missing',
                'PayWay Check Transaction API URL is not configured.'
            );
        }

        $request = $this->buildCheckTransactionRequest($tranId, $reqTime);
        $timeout = max(1, (int) ($config['timeout'] ?? 10));

        try {
            $response = Http::timeout($timeout)
                ->asJson()
                ->post($apiUrl, $request);
        } catch (ConnectionException) {
            return $this->checkTransactionError(
                'payway_check_transaction_connection_error',
                'Unable to connect to PayWay Check Transaction API.',
                true
            );
        }

        return $this->normalizeCheckTransactionResponse($response);
    }

    public function normalizePurchaseResponse(Response $response): array
    {
        $body = $response->body();
        $data = $response->json();

        if (! is_array($data)) {
            return [
                'sent' => true,
                'transport_successful' => false,
                'http_status' => $response->status(),
                'status' => 'malformed_response',
                'payway_status' => null,
                'data' => null,
                'raw_body' => $body,
                'error_code' => 'payway_malformed_response',
                'message' => 'PayWay returned an unreadable response.',
            ];
        }

        return [
            'sent' => true,
            'transport_successful' => $response->successful(),
            'http_status' => $response->status(),
            'status' => $response->successful() ? 'received' : 'http_error',
            'payway_status' => $data['status'] ?? $data['payment_status'] ?? null,
            'data' => $data,
            'raw_body' => $body,
            'error_code' => $response->successful() ? null : 'payway_http_error',
            'message' => $data['message'] ?? $data['description'] ?? null,
        ];
    }

    public function normalizeGenerateQrResponse(Response $response): array
    {
        $body = $response->body();
        $data = $response->json();

        if (! is_array($data)) {
            return [
                'sent' => true,
                'transport_successful' => false,
                'http_status' => $response->status(),
                'status' => 'malformed_response',
                'payway_status' => null,
                'data' => null,
                'raw_body' => $body,
                'error_code' => 'payway_qr_malformed_response',
                'message' => 'PayWay QR API returned an unreadable response.',
            ];
        }

        $status = is_array($data['status'] ?? null) ? $data['status'] : [];
        $statusCode = (string) ($status['code'] ?? '');
        $statusMessage = $status['message'] ?? null;
        $successful = $response->successful() && $statusCode === '0';

        return [
            'sent' => true,
            'transport_successful' => $response->successful(),
            'http_status' => $response->status(),
            'status' => $successful ? 'received' : ($response->successful() ? 'payway_error' : 'http_error'),
            'payway_status' => $statusCode,
            'qr_string' => $data['qrString'] ?? null,
            'qr_image' => $data['qrImage'] ?? null,
            'abapay_deeplink' => $data['abapay_deeplink'] ?? null,
            'app_store' => $data['app_store'] ?? null,
            'play_store' => $data['play_store'] ?? null,
            'amount' => $data['amount'] ?? null,
            'currency' => $data['currency'] ?? null,
            'status_detail' => [
                'code' => $statusCode,
                'message' => $statusMessage,
                'trace_id' => $status['trace_id'] ?? null,
            ],
            'data' => $data,
            'raw_body' => $body,
            'error_code' => $successful ? null : ($response->successful() ? 'payway_qr_status_error' : 'payway_qr_http_error'),
            'message' => $statusMessage ?? $data['message'] ?? null,
        ];
    }

    public function normalizeCheckTransactionResponse(Response $response): array
    {
        $payload = $response->json();

        if (! is_array($payload)) {
            return $this->checkTransactionError(
                'payway_check_transaction_malformed_response',
                'PayWay Check Transaction API returned an unreadable response.',
                true,
                $response->status()
            );
        }

        $status = is_array($payload['status'] ?? null) ? $payload['status'] : [];
        $data = is_array($payload['data'] ?? null) ? $payload['data'] : [];
        $queryCode = (string) ($status['code'] ?? '');
        $successful = $response->successful() && $queryCode === '00';

        return [
            'sent' => true,
            'transport_successful' => $response->successful(),
            'http_status' => $response->status(),
            'status' => $successful ? 'verified' : ($response->successful() ? 'payway_error' : 'http_error'),
            'query_status_code' => $queryCode,
            'transaction_id' => isset($status['tran_id']) ? (string) $status['tran_id'] : null,
            'payment_status_code' => $data['payment_status_code'] ?? null,
            'payment_status' => isset($data['payment_status']) ? (string) $data['payment_status'] : null,
            'payment_amount' => $data['payment_amount'] ?? null,
            'payment_currency' => isset($data['payment_currency']) ? (string) $data['payment_currency'] : null,
            'total_amount' => $data['total_amount'] ?? null,
            'approval_code' => isset($data['apv']) ? (string) $data['apv'] : null,
            'transaction_date' => isset($data['transaction_date']) ? (string) $data['transaction_date'] : null,
            'error_code' => $successful ? null : ($response->successful()
                ? 'payway_check_transaction_status_error'
                : 'payway_check_transaction_http_error'),
            'message' => isset($status['message']) ? (string) $status['message'] : null,
        ];
    }

    public function configurationStatus(): array
    {
        $config = $this->payWayConfig();
        $keys = [
            'merchant_id',
            'api_key',
            'public_key',
            'rsa_public_key',
            'rsa_private_key',
            'api_url',
            'qr_api_url',
            'check_transaction_api_url',
            'enabled',
            'timeout',
            'return_url',
            'callback_url',
            'cancel_url',
            'continue_success_url',
        ];

        $status = [];

        foreach ($keys as $key) {
            $status[$key] = filled($config[$key] ?? null);
        }

        return [
            'loaded' => $config !== [],
            'configured' => ! in_array(false, $status, true),
            'keys' => $status,
        ];
    }

    private function payWayConfig(): array
    {
        if ($this->config !== []) {
            return $this->config;
        }

        return config('payway', []);
    }

    private function purchaseHashInput(array $parameters): string
    {
        $hashInput = '';

        foreach (self::PURCHASE_HASH_FIELDS as $field) {
            $hashInput .= (string) ($parameters[$field] ?? '');
        }

        return $hashInput;
    }

    private function callbackHashInput(array $parameters): string
    {
        $hashInput = '';

        foreach (self::CALLBACK_HASH_FIELDS as $field) {
            $hashInput .= (string) ($parameters[$field] ?? '');
        }

        return $hashInput;
    }

    private function officialCallbackHashInput(array $parameters): string
    {
        unset($parameters['hash'], $parameters['signature']);

        ksort($parameters);

        $hashInput = '';

        foreach ($parameters as $value) {
            if (is_array($value)) {
                $hashInput .= json_encode($value, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
                continue;
            }

            if (is_bool($value)) {
                $hashInput .= $value ? '1' : '0';
                continue;
            }

            $hashInput .= (string) ($value ?? '');
        }

        return $hashInput;
    }

    private function qrHashInput(array $parameters): string
    {
        $hashInput = '';

        foreach (self::QR_HASH_FIELDS as $field) {
            $hashInput .= (string) ($parameters[$field] ?? '');
        }

        return $hashInput;
    }

    private function checkTransactionHashInput(array $parameters): string
    {
        $hashInput = '';

        foreach (self::CHECK_TRANSACTION_HASH_FIELDS as $field) {
            $hashInput .= (string) ($parameters[$field] ?? '');
        }

        return $hashInput;
    }

    private function normalizeCallbackStatus(string $status): string
    {
        $status = strtolower(trim($status));

        if ($status === '0') {
            return 'approved';
        }

        if (is_numeric($status)) {
            return 'unsupported_payway_status';
        }

        return match (strtolower(trim($status))) {
            'success', 'approved', 'paid' => 'approved',
            'pending', 'processing' => 'pending',
            'decline', 'declined', 'rejected' => 'declined',
            'cancel', 'cancelled', 'canceled' => 'cancelled',
            'fail', 'failed', 'error', 'expired' => 'failed',
            default => strtolower(trim($status)),
        };
    }

    private function normalizeOfficialCallbackStatus(mixed $status): string
    {
        return ($status === 0 || $status === '0') ? 'approved' : 'unsupported_payway_status';
    }

    private function checkTransactionError(
        string $errorCode,
        string $message,
        bool $sent = false,
        ?int $httpStatus = null
    ): array {
        return [
            'sent' => $sent,
            'transport_successful' => false,
            'http_status' => $httpStatus,
            'status' => 'error',
            'query_status_code' => null,
            'transaction_id' => null,
            'payment_status_code' => null,
            'payment_status' => null,
            'payment_amount' => null,
            'payment_currency' => null,
            'total_amount' => null,
            'approval_code' => null,
            'transaction_date' => null,
            'error_code' => $errorCode,
            'message' => $message,
        ];
    }

    private function closeTransactionError(
        string $errorCode,
        string $message,
        bool $sent = false,
        ?int $httpStatus = null
    ): array {
        return [
            'sent' => $sent,
            'transport_successful' => false,
            'http_status' => $httpStatus,
            'success' => false,
            'status_code' => null,
            'message' => $message,
            'transaction_id' => null,
            'error_code' => $errorCode,
        ];
    }

    private function withoutSecretCallbackFields(array $parameters): array
    {
        foreach (['api_key', 'rsa_private_key', 'private_key'] as $secretField) {
            unset($parameters[$secretField]);
        }

        return $parameters;
    }

    /**
     * @return array{0: string, 1: string}
     */
    private function splitCustomerName(string $name): array
    {
        $parts = preg_split('/\s+/', trim($name), 2) ?: [];

        return [
            $parts[0] ?? '',
            $parts[1] ?? '',
        ];
    }

    private function formatAmount(float|string $amount): string
    {
        return number_format((float) $amount, 2, '.', '');
    }

    private function optionalAmount(float|string|null $amount): string
    {
        if ($amount === null || $amount === '') {
            return '';
        }

        return $this->formatAmount($amount);
    }

    private function formatItems(array|string $items): string
    {
        if ($items === []) {
            return '';
        }

        if (is_string($items)) {
            return $items;
        }

        return base64_encode(json_encode($items, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES));
    }

    private function formatJsonField(array|string $value): string
    {
        if ($value === [] || $value === '') {
            return '';
        }

        if (is_string($value)) {
            return $value;
        }

        return json_encode($value, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
    }

    private function formatQrCallbackUrl(string $callbackUrl): string
    {
        return $callbackUrl === '' ? '' : base64_encode($callbackUrl);
    }

    private function payWayPaymentOption(string $paymentMethod): string
    {
        $normalized = strtolower(trim($paymentMethod));

        return match ($normalized) {
            'aba', 'khqr', 'abapay', 'abapay_khqr' => 'abapay_khqr',
            default => $normalized,
        };
    }

    private function withoutEmptyOptionalFields(array $parameters): array
    {
        $requiredFields = [
            'req_time',
            'merchant_id',
            'tran_id',
            'firstname',
            'lastname',
            'email',
            'phone',
            'type',
            'payment_option',
            'amount',
            'currency',
        ];

        return array_filter(
            $parameters,
            fn (string $value, string $key) => in_array($key, $requiredFields, true) || $value !== '',
            ARRAY_FILTER_USE_BOTH
        );
    }

    private function withoutEmptyOptionalQrFields(array $parameters): array
    {
        $requiredFields = [
            'req_time',
            'merchant_id',
            'tran_id',
            'first_name',
            'last_name',
            'email',
            'phone',
            'amount',
            'purchase_type',
            'payment_option',
            'items',
            'currency',
            'callback_url',
            'lifetime',
            'qr_image_template',
        ];

        return array_filter(
            $parameters,
            fn (string $value, string $key) => in_array($key, $requiredFields, true) || $value !== '',
            ARRAY_FILTER_USE_BOTH
        );
    }

    private function disabledPurchaseResponse(): array
    {
        return [
            'sent' => false,
            'transport_successful' => false,
            'http_status' => null,
            'status' => 'disabled',
            'payway_status' => null,
            'data' => null,
            'raw_body' => null,
            'error_code' => 'payway_disabled',
            'message' => 'PayWay API calls are disabled.',
        ];
    }

    private function disabledGenerateQrResponse(): array
    {
        return [
            'sent' => false,
            'transport_successful' => false,
            'http_status' => null,
            'status' => 'disabled',
            'payway_status' => null,
            'data' => null,
            'raw_body' => null,
            'error_code' => 'payway_disabled',
            'message' => 'PayWay API calls are disabled.',
        ];
    }
}
