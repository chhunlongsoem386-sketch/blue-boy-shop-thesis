<?php

namespace Tests\Unit;

use App\Services\PayWayService;
use Illuminate\Http\Client\ConnectionException;
use Illuminate\Support\Facades\Http;
use Tests\TestCase;

class PayWayServiceTest extends TestCase
{
    public function test_purchase_hash_returns_base64_string(): void
    {
        $hash = $this->service()->generatePurchaseHash($this->purchaseParameters());

        $this->assertMatchesRegularExpression('/^[A-Za-z0-9+\/]+={0,2}$/', $hash);
        $this->assertSame(64, strlen(base64_decode($hash, true)));
    }

    public function test_purchase_hash_is_deterministic_for_same_input_and_api_key(): void
    {
        $service = $this->service();
        $parameters = $this->purchaseParameters();

        $this->assertSame(
            $service->generatePurchaseHash($parameters),
            $service->generatePurchaseHash($parameters)
        );
    }

    public function test_changing_one_hashed_parameter_changes_the_hash(): void
    {
        $service = $this->service();
        $parameters = $this->purchaseParameters();
        $changedParameters = [
            ...$parameters,
            'amount' => '13.00',
        ];

        $this->assertNotSame(
            $service->generatePurchaseHash($parameters),
            $service->generatePurchaseHash($changedParameters)
        );
    }

    public function test_changing_api_key_changes_the_hash(): void
    {
        $parameters = $this->purchaseParameters();

        $this->assertNotSame(
            $this->service('fake-api-key-one')->generatePurchaseHash($parameters),
            $this->service('fake-api-key-two')->generatePurchaseHash($parameters)
        );
    }

    public function test_api_key_is_not_included_in_hash_output(): void
    {
        $apiKey = 'fake-secret-api-key';
        $hash = $this->service($apiKey)->generatePurchaseHash($this->purchaseParameters());

        $this->assertStringNotContainsString($apiKey, $hash);
        $this->assertStringNotContainsString($apiKey, (string) base64_decode($hash, true));
    }

    public function test_purchase_hash_matches_expected_hmac_sha512_base64_value(): void
    {
        $apiKey = 'fake-api-key-for-deterministic-test';
        $parameters = $this->purchaseParameters();
        $expectedInput = implode('', [
            $parameters['req_time'],
            $parameters['merchant_id'],
            $parameters['tran_id'],
            $parameters['amount'],
            $parameters['items'],
            $parameters['shipping'],
            $parameters['firstname'],
            $parameters['lastname'],
            $parameters['email'],
            $parameters['phone'],
            $parameters['type'],
            $parameters['payment_option'],
            $parameters['return_url'],
            $parameters['cancel_url'],
            $parameters['continue_success_url'],
            $parameters['return_deeplink'],
            $parameters['currency'],
            $parameters['custom_fields'],
            $parameters['return_params'],
            $parameters['payout'],
            $parameters['lifetime'],
            $parameters['additional_params'],
            $parameters['google_pay_token'],
            $parameters['skip_success_page'],
        ]);
        $expectedHash = base64_encode(hash_hmac('sha512', $expectedInput, $apiKey, true));

        $this->assertSame($expectedHash, $this->service($apiKey)->generatePurchaseHash($parameters));
    }

    public function test_configuration_status_reports_api_key_as_boolean_only(): void
    {
        $status = $this->service('fake-api-key')->configurationStatus();

        $this->assertTrue($status['keys']['api_key']);
        $this->assertIsBool($status['keys']['api_key']);
        $this->assertArrayNotHasKey('fake-api-key', $status);
    }

    public function test_build_purchase_request_contains_required_fields_and_hash(): void
    {
        $request = $this->service()->buildPurchaseRequest($this->purchaseParameters());

        foreach ([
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
            'return_url',
            'cancel_url',
            'continue_success_url',
            'hash',
        ] as $field) {
            $this->assertArrayHasKey($field, $request);
        }

        $this->assertSame('fake-merchant', $request['merchant_id']);
        $this->assertSame('BBS-TEST-0001', $request['tran_id']);
        $this->assertSame('12.00', $request['amount']);
        $this->assertSame('USD', $request['currency']);
        $this->assertSame('abapay_khqr', $request['payment_option']);
        $this->assertMatchesRegularExpression('/^[A-Za-z0-9+\/]+={0,2}$/', $request['hash']);
    }

    public function test_build_purchase_request_hash_is_deterministic_for_identical_input(): void
    {
        $service = $this->service();
        $parameters = $this->purchaseParameters();

        $this->assertSame(
            $service->buildPurchaseRequest($parameters)['hash'],
            $service->buildPurchaseRequest($parameters)['hash']
        );
    }

    public function test_build_purchase_request_hash_changes_when_hashed_parameter_changes(): void
    {
        $service = $this->service();
        $parameters = $this->purchaseParameters();
        $changedParameters = [
            ...$parameters,
            'phone' => '099999999',
        ];

        $this->assertNotSame(
            $service->buildPurchaseRequest($parameters)['hash'],
            $service->buildPurchaseRequest($changedParameters)['hash']
        );
    }

    public function test_build_purchase_request_maps_bbs_payment_method_to_payway_option(): void
    {
        $parameters = [
            ...$this->purchaseParameters(),
            'payment_option' => 'ABA',
        ];

        $request = $this->service()->buildPurchaseRequest($parameters);

        $this->assertSame('abapay_khqr', $request['payment_option']);
    }

    public function test_build_purchase_request_omits_empty_optional_fields(): void
    {
        $request = $this->service()->buildPurchaseRequest([
            ...$this->purchaseParameters(),
            'items' => [],
            'shipping' => '',
            'return_deeplink' => '',
            'custom_fields' => '',
            'return_params' => '',
            'payout' => '',
            'lifetime' => '',
            'additional_params' => '',
            'google_pay_token' => '',
            'skip_success_page' => '',
        ]);

        foreach ([
            'items',
            'shipping',
            'return_deeplink',
            'custom_fields',
            'return_params',
            'payout',
            'lifetime',
            'additional_params',
            'google_pay_token',
            'skip_success_page',
        ] as $optionalField) {
            $this->assertArrayNotHasKey($optionalField, $request);
        }
    }

    public function test_build_purchase_request_never_returns_api_key(): void
    {
        $apiKey = 'fake-secret-api-key';
        $request = $this->service($apiKey)->buildPurchaseRequest($this->purchaseParameters());

        $this->assertArrayNotHasKey('api_key', $request);
        $this->assertNotContains($apiKey, $request);
    }

    public function test_build_purchase_request_encodes_item_arrays_as_base64_json(): void
    {
        $items = [
            ['name' => 'Blue Boy Shirt', 'quantity' => 1, 'price' => '12.00'],
        ];
        $request = $this->service()->buildPurchaseRequest([
            ...$this->purchaseParameters(),
            'items' => $items,
        ]);

        $this->assertSame(
            json_encode($items, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES),
            base64_decode($request['items'], true)
        );
    }

    public function test_purchase_api_call_is_disabled_by_default_and_sends_nothing(): void
    {
        Http::fake();

        $response = $this->service(enabled: false)->sendPurchaseRequest($this->purchaseParameters());

        $this->assertFalse($response['sent']);
        $this->assertSame('disabled', $response['status']);
        $this->assertSame('payway_disabled', $response['error_code']);
        Http::assertNothingSent();
    }

    public function test_send_purchase_request_parses_successful_mocked_http_response(): void
    {
        Http::fake([
            'https://sandbox.example.invalid/payway' => Http::response([
                'status' => 'pending',
                'tran_id' => 'BBS-TEST-0001',
                'payment_url' => 'https://sandbox.example.invalid/pay/FAKE',
            ], 200),
        ]);

        $response = $this->service(enabled: true)->sendPurchaseRequest($this->purchaseParameters());

        $this->assertTrue($response['sent']);
        $this->assertTrue($response['transport_successful']);
        $this->assertSame(200, $response['http_status']);
        $this->assertSame('received', $response['status']);
        $this->assertSame('pending', $response['payway_status']);
        $this->assertSame('https://sandbox.example.invalid/pay/FAKE', $response['data']['payment_url']);

        Http::assertSent(function ($request) {
            $data = collect($request->data())->mapWithKeys(
                fn (array $part) => [$part['name'] => $part['contents']]
            )->all();

            return $request->url() === 'https://sandbox.example.invalid/payway'
                && $data['tran_id'] === 'BBS-TEST-0001'
                && $data['payment_option'] === 'abapay_khqr'
                && isset($data['hash'])
                && ! array_key_exists('api_key', $data);
        });
    }

    public function test_send_purchase_request_normalizes_mocked_approved_response(): void
    {
        Http::fake([
            'https://sandbox.example.invalid/payway' => Http::response([
                'status' => 'approved',
                'tran_id' => 'BBS-TEST-0001',
                'transaction_id' => 'FAKE-ABA-TRANSACTION',
                'approval_code' => 'FAKE-APPROVAL',
                'amount' => '12.00',
                'currency' => 'USD',
            ], 200),
        ]);

        $response = $this->service(enabled: true)->sendPurchaseRequest($this->purchaseParameters());

        $this->assertTrue($response['sent']);
        $this->assertTrue($response['transport_successful']);
        $this->assertSame(200, $response['http_status']);
        $this->assertSame('received', $response['status']);
        $this->assertSame('approved', $response['payway_status']);
        $this->assertSame('FAKE-ABA-TRANSACTION', $response['data']['transaction_id']);
        $this->assertSame('FAKE-APPROVAL', $response['data']['approval_code']);
        Http::assertSentCount(1);
    }

    public function test_send_purchase_request_normalizes_mocked_declined_response(): void
    {
        Http::fake([
            'https://sandbox.example.invalid/payway' => Http::response([
                'status' => 'declined',
                'tran_id' => 'BBS-TEST-0001',
                'message' => 'Fake card declined',
            ], 200),
        ]);

        $response = $this->service(enabled: true)->sendPurchaseRequest($this->purchaseParameters());

        $this->assertTrue($response['sent']);
        $this->assertTrue($response['transport_successful']);
        $this->assertSame(200, $response['http_status']);
        $this->assertSame('received', $response['status']);
        $this->assertSame('declined', $response['payway_status']);
        $this->assertSame('Fake card declined', $response['message']);
        Http::assertSentCount(1);
    }

    public function test_send_purchase_request_normalizes_mocked_pending_response(): void
    {
        Http::fake([
            'https://sandbox.example.invalid/payway' => Http::response([
                'payment_status' => 'pending',
                'tran_id' => 'BBS-TEST-0001',
                'payment_url' => 'https://sandbox.example.invalid/pay/PENDING',
            ], 200),
        ]);

        $response = $this->service(enabled: true)->sendPurchaseRequest($this->purchaseParameters());

        $this->assertTrue($response['sent']);
        $this->assertTrue($response['transport_successful']);
        $this->assertSame(200, $response['http_status']);
        $this->assertSame('received', $response['status']);
        $this->assertSame('pending', $response['payway_status']);
        $this->assertSame('https://sandbox.example.invalid/pay/PENDING', $response['data']['payment_url']);
        Http::assertSentCount(1);
    }

    public function test_send_purchase_request_normalizes_http_error_response(): void
    {
        Http::fake([
            'https://sandbox.example.invalid/payway' => Http::response([
                'message' => 'Fake bad request',
            ], 400),
        ]);

        $response = $this->service(enabled: true)->sendPurchaseRequest($this->purchaseParameters());

        $this->assertTrue($response['sent']);
        $this->assertFalse($response['transport_successful']);
        $this->assertSame(400, $response['http_status']);
        $this->assertSame('http_error', $response['status']);
        $this->assertSame('payway_http_error', $response['error_code']);
        $this->assertSame('Fake bad request', $response['message']);
    }

    public function test_send_purchase_request_normalizes_connection_failure(): void
    {
        Http::fake(function () {
            throw new ConnectionException('Fake timeout');
        });

        $response = $this->service(enabled: true)->sendPurchaseRequest($this->purchaseParameters());

        $this->assertTrue($response['sent']);
        $this->assertFalse($response['transport_successful']);
        $this->assertNull($response['http_status']);
        $this->assertSame('connection_error', $response['status']);
        $this->assertSame('payway_connection_error', $response['error_code']);
        $this->assertSame('Unable to connect to PayWay.', $response['message']);
    }

    public function test_send_purchase_request_normalizes_malformed_response(): void
    {
        Http::fake([
            'https://sandbox.example.invalid/payway' => Http::response('not-json', 200),
        ]);

        $response = $this->service(enabled: true)->sendPurchaseRequest($this->purchaseParameters());

        $this->assertTrue($response['sent']);
        $this->assertFalse($response['transport_successful']);
        $this->assertSame(200, $response['http_status']);
        $this->assertSame('malformed_response', $response['status']);
        $this->assertSame('payway_malformed_response', $response['error_code']);
    }

    public function test_send_purchase_request_does_not_return_secret_values_in_error_shapes(): void
    {
        $apiKey = 'fake-secret-api-key';
        Http::fake([
            'https://sandbox.example.invalid/payway' => Http::response([
                'message' => 'Fake bad request',
            ], 500),
        ]);

        $response = $this->service($apiKey, enabled: true)->sendPurchaseRequest($this->purchaseParameters());

        $this->assertStringNotContainsString($apiKey, json_encode($response));
    }

    public function test_callback_hash_is_deterministic_and_base64_encoded(): void
    {
        $service = $this->service();
        $payload = $this->callbackPayload();

        $hash = $service->generateCallbackHash($payload);

        $this->assertSame($hash, $service->generateCallbackHash($payload));
        $this->assertMatchesRegularExpression('/^[A-Za-z0-9+\/]+={0,2}$/', $hash);
        $this->assertSame(64, strlen(base64_decode($hash, true)));
    }

    public function test_callback_signature_validation_rejects_changed_payload(): void
    {
        $service = $this->service();
        $payload = $this->callbackPayload();
        $payload['hash'] = $service->generateCallbackHash($payload);

        $this->assertTrue($service->callbackSignatureIsValid($payload));

        $payload['amount'] = '13.00';

        $this->assertFalse($service->callbackSignatureIsValid($payload));
    }

    public function test_official_callback_hash_sorts_payload_keys_and_uses_hmac_sha512_base64(): void
    {
        $apiKey = 'fake-official-callback-key';
        $payload = [
            'payment_amount' => '12.00',
            'status' => '0',
            'tran_id' => 'BBS-TEST-0001',
            'payment_currency' => 'USD',
            'bank_ref' => 'FAKE-BANK-REF',
            'apv' => 'FAKE-APPROVAL',
        ];
        $expectedPayload = $payload;
        ksort($expectedPayload);
        $expectedInput = implode('', array_values($expectedPayload));
        $expectedHash = base64_encode(hash_hmac('sha512', $expectedInput, $apiKey, true));

        $this->assertSame($expectedHash, $this->service($apiKey)->generateOfficialCallbackHash($payload));
    }

    public function test_official_callback_signature_validation_uses_header_signature(): void
    {
        $service = $this->service();
        $payload = [
            'tran_id' => 'BBS-TEST-0001',
            'status' => '0',
            'payment_amount' => '12.00',
            'payment_currency' => 'USD',
        ];
        $signature = $service->generateOfficialCallbackHash($payload);

        $this->assertTrue($service->officialCallbackSignatureIsValid($payload, $signature));

        $payload['payment_amount'] = '13.00';

        $this->assertFalse($service->officialCallbackSignatureIsValid($payload, $signature));
    }

    public function test_official_callback_signature_validation_requires_configured_api_key(): void
    {
        $serviceWithKey = $this->service('fake-api-key');
        $payload = [
            'tran_id' => 'BBS-TEST-0001',
            'status' => '0',
            'payment_amount' => '12.00',
            'payment_currency' => 'USD',
        ];
        $signature = $serviceWithKey->generateOfficialCallbackHash($payload);

        $this->assertFalse($this->service('')->officialCallbackSignatureIsValid($payload, $signature));
    }

    public function test_official_callback_hash_ignores_body_hash_fields(): void
    {
        $service = $this->service();
        $payload = [
            'tran_id' => 'BBS-TEST-0001',
            'status' => '0',
            'payment_amount' => '12.00',
            'payment_currency' => 'USD',
        ];
        $payloadWithFakeBodySignature = [
            ...$payload,
            'hash' => 'fake-body-hash',
            'signature' => 'fake-body-signature',
        ];

        $this->assertSame(
            $service->generateOfficialCallbackHash($payload),
            $service->generateOfficialCallbackHash($payloadWithFakeBodySignature)
        );
    }

    public function test_callback_hash_never_returns_api_key(): void
    {
        $apiKey = 'fake-secret-api-key';
        $hash = $this->service($apiKey)->generateCallbackHash($this->callbackPayload());

        $this->assertStringNotContainsString($apiKey, $hash);
        $this->assertStringNotContainsString($apiKey, (string) base64_decode($hash, true));
    }

    public function test_generate_qr_hash_matches_expected_hmac_sha512_base64_value(): void
    {
        $apiKey = 'fake-api-key-for-qr-test';
        $parameters = $this->officialQrHashParameters();
        $expectedInput = implode('', [
            $parameters['req_time'],
            $parameters['merchant_id'],
            $parameters['tran_id'],
            $parameters['amount'],
            $parameters['items'],
            $parameters['first_name'],
            $parameters['last_name'],
            $parameters['email'],
            $parameters['phone'],
            $parameters['purchase_type'],
            $parameters['payment_option'],
            $parameters['callback_url'],
            $parameters['return_deeplink'],
            $parameters['currency'],
            $parameters['custom_fields'],
            $parameters['return_params'],
            $parameters['payout'],
            $parameters['lifetime'],
            $parameters['qr_image_template'],
        ]);
        $expectedHash = base64_encode(hash_hmac('sha512', $expectedInput, $apiKey, true));

        $this->assertSame($expectedHash, $this->service($apiKey)->generateQrHash($parameters));
    }

    public function test_generate_qr_hash_has_deterministic_official_fixture(): void
    {
        $this->assertSame(
            'oD3gLwUoX7x+ko6wHgtqRiQa3x+sdT20UtyMkxOZ90yJW6ZnqJpNmHbZ1seNyikTMVqnTM50FAqJhJA88nCnag==',
            $this->service('fake-api-key-for-qr-test')->generateQrHash($this->officialQrHashParameters())
        );
    }

    public function test_check_transaction_hash_matches_official_field_order_fixture(): void
    {
        $hash = $this->service()->generateCheckTransactionHash([
            'req_time' => '20250213065545',
            'merchant_id' => 'fake-merchant',
            'tran_id' => 'BBS-TEST-0001',
        ]);

        $this->assertSame(
            'b6W+6EVna0T5/CwizLrb/ncVQvlLbnmenDn8EcrIWM3eizFoJiV2IagMWqFZLAu9qce5/t7Kukt3LyCmFyJwGg==',
            $hash
        );
    }

    public function test_build_check_transaction_request_contains_only_official_fields_and_hash(): void
    {
        $request = $this->service()->buildCheckTransactionRequest('BBS-TEST-0001', '20250213065545');

        $this->assertSame([
            'req_time',
            'merchant_id',
            'tran_id',
            'hash',
        ], array_keys($request));
        $this->assertSame('fake-merchant', $request['merchant_id']);
        $this->assertSame('BBS-TEST-0001', $request['tran_id']);
        $this->assertArrayNotHasKey('api_key', $request);
    }

    public function test_send_check_transaction_request_normalizes_approved_response(): void
    {
        Http::fake([
            'https://sandbox.example.invalid/payway/check-transaction-2' => Http::response([
                'data' => [
                    'payment_status_code' => 0,
                    'total_amount' => 12,
                    'payment_amount' => 12,
                    'payment_currency' => 'USD',
                    'apv' => '194133',
                    'payment_status' => 'APPROVED',
                    'transaction_date' => '2026-09-23 10:00:00',
                ],
                'status' => [
                    'code' => '00',
                    'message' => 'Success!',
                    'tran_id' => 'BBS-TEST-0001',
                ],
            ], 200),
        ]);

        $response = $this->service()->sendCheckTransactionRequest('BBS-TEST-0001', '20250213065545');

        $this->assertSame('verified', $response['status']);
        $this->assertSame('00', $response['query_status_code']);
        $this->assertSame('BBS-TEST-0001', $response['transaction_id']);
        $this->assertSame(0, $response['payment_status_code']);
        $this->assertSame('APPROVED', $response['payment_status']);
        $this->assertSame(12, $response['payment_amount']);
        $this->assertSame('USD', $response['payment_currency']);
        $this->assertSame('194133', $response['approval_code']);

        Http::assertSent(function ($request) {
            $data = $request->data();

            return $request->url() === 'https://sandbox.example.invalid/payway/check-transaction-2'
                && $request->hasHeader('Content-Type', 'application/json')
                && $data['req_time'] === '20250213065545'
                && $data['merchant_id'] === 'fake-merchant'
                && $data['tran_id'] === 'BBS-TEST-0001'
                && isset($data['hash'])
                && ! array_key_exists('api_key', $data);
        });
    }

    public function test_check_transaction_error_response_does_not_expose_secrets_or_request_hash(): void
    {
        Http::fake([
            'https://sandbox.example.invalid/payway/check-transaction-2' => Http::response([
                'status' => ['code' => '5', 'message' => 'Invalid hash'],
            ], 200),
        ]);

        $response = $this->service('fake-secret-api-key')->sendCheckTransactionRequest('BBS-TEST-0001');
        $encoded = json_encode($response);

        $this->assertSame('payway_error', $response['status']);
        $this->assertSame('payway_check_transaction_status_error', $response['error_code']);
        $this->assertStringNotContainsString('fake-secret-api-key', $encoded);
        $this->assertArrayNotHasKey('hash', $response);
        $this->assertArrayNotHasKey('api_key', $response);
    }

    public function test_build_generate_qr_request_contains_official_fields_and_hash(): void
    {
        $request = $this->service()->buildGenerateQrRequest($this->qrParameters());

        foreach ([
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
            'hash',
        ] as $field) {
            $this->assertArrayHasKey($field, $request);
        }

        $this->assertSame('purchase', $request['purchase_type']);
        $this->assertSame('abapay_khqr', $request['payment_option']);
        $this->assertSame('12.00', $request['amount']);
        $this->assertSame('USD', $request['currency']);
        $this->assertSame(base64_encode('https://example.test/payway/callback'), $request['callback_url']);
        $this->assertSame('6', $request['lifetime']);
        $this->assertSame('template3_color', $request['qr_image_template']);
        $this->assertMatchesRegularExpression('/^[A-Za-z0-9+\/]+={0,2}$/', $request['hash']);
        $this->assertArrayNotHasKey('api_key', $request);
    }

    public function test_build_generate_qr_request_maps_aba_to_abapay_khqr(): void
    {
        $request = $this->service()->buildGenerateQrRequest([
            ...$this->qrParameters(),
            'payment_option' => 'ABA',
        ]);

        $this->assertSame('abapay_khqr', $request['payment_option']);
    }

    public function test_generate_qr_api_call_is_disabled_by_default_and_sends_nothing(): void
    {
        Http::fake();

        $response = $this->service(enabled: false)->sendGenerateQrRequest($this->qrParameters());

        $this->assertFalse($response['sent']);
        $this->assertSame('disabled', $response['status']);
        $this->assertSame('payway_disabled', $response['error_code']);
        Http::assertNothingSent();
    }

    public function test_send_generate_qr_request_normalizes_successful_response(): void
    {
        Http::fake([
            'https://sandbox.example.invalid/payway/generate-qr' => Http::response($this->qrSuccessResponse(), 200),
        ]);

        $response = $this->service(enabled: true)->sendGenerateQrRequest($this->qrParameters());

        $this->assertTrue($response['sent']);
        $this->assertTrue($response['transport_successful']);
        $this->assertSame(200, $response['http_status']);
        $this->assertSame('received', $response['status']);
        $this->assertSame('0', $response['payway_status']);
        $this->assertSame('FAKE-QR-STRING', $response['qr_string']);
        $this->assertSame('data:image/png;base64,FAKEQRIMAGE', $response['qr_image']);
        $this->assertSame('abamobilebank://fake-deeplink', $response['abapay_deeplink']);
        $this->assertSame('USD', $response['currency']);
        $this->assertSame('fake-trace-id', $response['status_detail']['trace_id']);

        Http::assertSent(function ($request) {
            $data = $request->data();

            return $request->url() === 'https://sandbox.example.invalid/payway/generate-qr'
                && $request->hasHeader('Content-Type', 'application/json')
                && $data['tran_id'] === 'BBS-TEST-0001'
                && $data['purchase_type'] === 'purchase'
                && $data['payment_option'] === 'abapay_khqr'
                && $data['amount'] === '12.00'
                && $data['currency'] === 'USD'
                && $data['callback_url'] === base64_encode('https://example.test/payway/callback')
                && $data['lifetime'] === '6'
                && $data['qr_image_template'] === 'template3_color'
                && isset($data['hash'])
                && ! array_key_exists('api_key', $data);
        });
    }

    public function test_send_generate_qr_request_treats_non_zero_payway_status_as_failure(): void
    {
        Http::fake([
            'https://sandbox.example.invalid/payway/generate-qr' => Http::response([
                ...$this->qrSuccessResponse(),
                'status' => [
                    'code' => '1',
                    'message' => 'Fake QR rejected.',
                    'trace_id' => 'fake-rejected-trace',
                ],
            ], 200),
        ]);

        $response = $this->service(enabled: true)->sendGenerateQrRequest($this->qrParameters());

        $this->assertSame('payway_error', $response['status']);
        $this->assertSame('1', $response['payway_status']);
        $this->assertSame('payway_qr_status_error', $response['error_code']);
        $this->assertSame('Fake QR rejected.', $response['message']);
    }

    public function test_send_generate_qr_request_normalizes_http_error_response(): void
    {
        Http::fake([
            'https://sandbox.example.invalid/payway/generate-qr' => Http::response([
                'status' => [
                    'code' => '99',
                    'message' => 'Fake bad request.',
                    'trace_id' => 'fake-http-error',
                ],
            ], 400),
        ]);

        $response = $this->service(enabled: true)->sendGenerateQrRequest($this->qrParameters());

        $this->assertTrue($response['sent']);
        $this->assertFalse($response['transport_successful']);
        $this->assertSame(400, $response['http_status']);
        $this->assertSame('http_error', $response['status']);
        $this->assertSame('payway_qr_http_error', $response['error_code']);
    }

    public function test_send_generate_qr_request_normalizes_connection_failure(): void
    {
        Http::fake(function () {
            throw new ConnectionException('Fake QR timeout');
        });

        $response = $this->service(enabled: true)->sendGenerateQrRequest($this->qrParameters());

        $this->assertTrue($response['sent']);
        $this->assertFalse($response['transport_successful']);
        $this->assertNull($response['http_status']);
        $this->assertSame('connection_error', $response['status']);
        $this->assertSame('payway_qr_connection_error', $response['error_code']);
        $this->assertSame('Unable to connect to PayWay QR API.', $response['message']);
    }

    public function test_send_generate_qr_request_normalizes_malformed_response(): void
    {
        Http::fake([
            'https://sandbox.example.invalid/payway/generate-qr' => Http::response('not-json', 200),
        ]);

        $response = $this->service(enabled: true)->sendGenerateQrRequest($this->qrParameters());

        $this->assertTrue($response['sent']);
        $this->assertFalse($response['transport_successful']);
        $this->assertSame(200, $response['http_status']);
        $this->assertSame('malformed_response', $response['status']);
        $this->assertSame('payway_qr_malformed_response', $response['error_code']);
    }

    public function test_send_generate_qr_request_does_not_return_secret_values_in_error_shapes(): void
    {
        $apiKey = 'fake-secret-api-key';
        Http::fake([
            'https://sandbox.example.invalid/payway/generate-qr' => Http::response([
                'status' => [
                    'code' => '1',
                    'message' => 'Fake failure.',
                    'trace_id' => 'fake-secret-check',
                ],
            ], 200),
        ]);

        $response = $this->service($apiKey, enabled: true)->sendGenerateQrRequest($this->qrParameters());

        $this->assertStringNotContainsString($apiKey, json_encode($response));
    }

    public function test_normalize_callback_payload_maps_supported_statuses(): void
    {
        $payload = $this->service()->normalizeCallbackPayload([
            ...$this->callbackPayload(),
            'status' => 'success',
            'transaction_id' => 'FAKE-GATEWAY-ID',
            'reference' => 'FAKE-REFERENCE',
        ]);

        $this->assertSame('approved', $payload['status']);
        $this->assertSame('BBS-TEST-0001', $payload['merchant_tran_id']);
        $this->assertSame('12.00', $payload['amount']);
        $this->assertSame('USD', $payload['currency']);
        $this->assertSame('FAKE-GATEWAY-ID', $payload['gateway_transaction_id']);
        $this->assertSame('FAKE-REFERENCE', $payload['gateway_reference']);
    }

    public function test_normalize_callback_payload_maps_official_payway_fields(): void
    {
        $payload = $this->service()->normalizeCallbackPayload([
            'tran_id' => 'BBS-TEST-0001',
            'status' => '0',
            'payment_amount' => '12.00',
            'payment_currency' => 'USD',
            'bank_ref' => 'FAKE-BANK-REF',
            'apv' => 'FAKE-APPROVAL',
        ]);

        $this->assertSame('approved', $payload['status']);
        $this->assertSame('12.00', $payload['amount']);
        $this->assertSame('USD', $payload['currency']);
        $this->assertSame('FAKE-BANK-REF', $payload['gateway_reference']);
        $this->assertSame('FAKE-APPROVAL', $payload['approval_code']);
    }

    public function test_normalize_callback_payload_treats_unknown_numeric_status_as_unsupported(): void
    {
        $payload = $this->service()->normalizeCallbackPayload([
            ...$this->callbackPayload(),
            'status' => '1',
        ]);

        $this->assertSame('unsupported_payway_status', $payload['status']);
    }

    public function test_close_transaction_uses_official_json_contract_and_normalizes_success(): void
    {
        Http::fake([
            'https://sandbox.example.invalid/payway/close-transaction' => Http::response([
                'status' => ['code' => '00', 'message' => 'Success!', 'tran_id' => 'BBS-TEST-0001'],
            ], 200),
        ]);

        $response = $this->service()->sendCloseTransactionRequest('BBS-TEST-0001', '20250213065545');

        $this->assertTrue($response['success']);
        $this->assertSame('00', $response['status_code']);
        $this->assertSame('BBS-TEST-0001', $response['transaction_id']);
        $this->assertArrayNotHasKey('hash', $response);

        Http::assertSent(function ($request) {
            $data = $request->data();

            return $request->url() === 'https://sandbox.example.invalid/payway/close-transaction'
                && $request->hasHeader('Content-Type', 'application/json')
                && array_keys($data) === ['req_time', 'merchant_id', 'tran_id', 'hash']
                && $data['req_time'] === '20250213065545'
                && $data['merchant_id'] === 'fake-merchant'
                && $data['tran_id'] === 'BBS-TEST-0001'
                && ! array_key_exists('api_key', $data);
        });
    }

    private function service(string $apiKey = 'fake-api-key', bool $enabled = true): PayWayService
    {
        return new PayWayService([
            'merchant_id' => 'fake-merchant',
            'api_key' => $apiKey,
            'public_key' => 'fake-public-key',
            'rsa_public_key' => 'fake-rsa-public-key',
            'rsa_private_key' => 'fake-rsa-private-key',
            'api_url' => 'https://sandbox.example.invalid/payway',
            'qr_api_url' => 'https://sandbox.example.invalid/payway/generate-qr',
            'check_transaction_api_url' => 'https://sandbox.example.invalid/payway/check-transaction-2',
            'close_transaction_api_url' => 'https://sandbox.example.invalid/payway/close-transaction',
            'enabled' => $enabled,
            'timeout' => 2,
            'return_url' => 'https://example.test/payway/return',
            'callback_url' => 'https://example.test/payway/callback',
            'cancel_url' => 'https://example.test/payway/cancel',
            'continue_success_url' => 'https://example.test/success',
            'qr_lifetime' => 6,
            'qr_image_template' => 'template3_color',
        ]);
    }

    private function purchaseParameters(): array
    {
        return [
            'req_time' => '20260918102030',
            'merchant_id' => 'fake-merchant',
            'tran_id' => 'BBS-TEST-0001',
            'amount' => '12.00',
            'items' => '[{"name":"Test item","quantity":1,"price":"12.00"}]',
            'shipping' => '0.00',
            'firstname' => 'Blue',
            'lastname' => 'Boy',
            'email' => 'customer@example.test',
            'phone' => '012345678',
            'type' => 'purchase',
            'payment_option' => 'abapay',
            'return_url' => 'https://example.test/payway/return',
            'cancel_url' => 'https://example.test/payway/cancel',
            'continue_success_url' => 'https://example.test/success',
            'return_deeplink' => '',
            'currency' => 'USD',
            'custom_fields' => '',
            'return_params' => '',
            'payout' => '',
            'lifetime' => '30',
            'additional_params' => '',
            'google_pay_token' => '',
            'skip_success_page' => '0',
        ];
    }

    private function callbackPayload(): array
    {
        return [
            'merchant_id' => 'fake-merchant',
            'tran_id' => 'BBS-TEST-0001',
            'amount' => '12.00',
            'currency' => 'USD',
            'status' => 'approved',
            'transaction_id' => 'FAKE-ABA-TRANSACTION',
            'approval_code' => 'FAKE-APPROVAL',
        ];
    }

    private function qrParameters(): array
    {
        return [
            'req_time' => '20260918102030',
            'merchant_id' => 'fake-merchant',
            'tran_id' => 'BBS-TEST-0001',
            'first_name' => 'Blue',
            'last_name' => 'Boy',
            'email' => 'customer@example.test',
            'phone' => '012345678',
            'amount' => '12.00',
            'purchase_type' => 'purchase',
            'payment_option' => 'abapay_khqr',
            'items' => '[{"name":"Test item","quantity":1,"price":"12.00"}]',
            'currency' => 'USD',
            'callback_url' => 'https://example.test/payway/callback',
            'return_deeplink' => '',
            'custom_fields' => '',
            'return_params' => '',
            'payout' => '',
            'lifetime' => '6',
            'qr_image_template' => 'template3_color',
        ];
    }

    private function officialQrHashParameters(): array
    {
        return [
            ...$this->qrParameters(),
            'callback_url' => base64_encode('https://example.test/payway/callback'),
        ];
    }

    private function qrSuccessResponse(): array
    {
        return [
            'qrString' => 'FAKE-QR-STRING',
            'qrImage' => 'data:image/png;base64,FAKEQRIMAGE',
            'abapay_deeplink' => 'abamobilebank://fake-deeplink',
            'app_store' => 'https://example.test/app-store',
            'play_store' => 'https://example.test/play-store',
            'amount' => 12.00,
            'currency' => 'USD',
            'status' => [
                'code' => '0',
                'message' => 'Success.',
                'trace_id' => 'fake-trace-id',
            ],
        ];
    }
}
