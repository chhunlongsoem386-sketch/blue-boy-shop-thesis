<?php

namespace App\Services;

use App\Models\PaymentTransaction;
use Illuminate\Support\Str;

class PaymentGatewaySimulatorService
{
    public function __construct(
        private readonly PayWayCallbackHandler $payWayCallbackHandler,
    ) {
    }

    public function simulatePayWayCallback(
        string $merchantTranId,
        string $result,
        array $options = []
    ): array {
        $transaction = PaymentTransaction::where('merchant_tran_id', $merchantTranId)->first();
        $amount = $options['amount'] ?? $transaction?->amount ?? 0;
        $currency = $options['currency'] ?? $transaction?->currency ?? 'USD';
        $status = strtolower(trim($result));

        $payWayService = $this->simulatorPayWayService();
        $payload = $this->buildCallbackPayload($merchantTranId, $status, $amount, $currency);
        $payload['hash'] = $payWayService->generateCallbackHash($payload);

        if ((bool) ($options['invalid_signature'] ?? false)) {
            $payload['hash'] = 'invalid-simulator-signature';
        }

        $result = $this->payWayCallbackHandler->process(
            $payload,
            $payWayService,
            null,
            PayWayCallbackHandler::MODE_SIMULATOR
        );

        return [
            'status_code' => $result['status_code'],
            'body' => [
                'simulator' => true,
                'mode' => 'TEST/DEMO',
                'callback_result' => $result['body'],
                'merchant_tran_id' => $merchantTranId,
                'simulated_status' => $status,
            ],
        ];
    }

    private function buildCallbackPayload(
        string $merchantTranId,
        string $status,
        float|string $amount,
        string $currency
    ): array {
        $payload = [
            'merchant_id' => (string) (config('payway.merchant_id') ?: 'bbs-simulator-merchant'),
            'tran_id' => $merchantTranId,
            'amount' => number_format((float) $amount, 2, '.', ''),
            'currency' => strtoupper($currency),
            'status' => $status,
            'transaction_id' => 'SIM-' . Str::upper(Str::random(12)),
            'approval_code' => $status === 'approved' ? 'SIM-APPROVED' : '',
        ];

        if ($status === 'declined') {
            $payload['failure_code'] = 'simulator_declined';
            $payload['message'] = 'Payment declined by BBS simulator.';
        }

        return $payload;
    }

    private function simulatorPayWayService(): PayWayService
    {
        return new PayWayService([
            'merchant_id' => (string) (config('payway.merchant_id') ?: 'bbs-simulator-merchant'),
            'api_key' => (string) config('payway.simulator_secret'),
        ]);
    }
}
