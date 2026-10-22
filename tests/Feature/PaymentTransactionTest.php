<?php

namespace Tests\Feature;

use App\Models\Order;
use App\Models\PaymentTransaction;
use App\Models\User;
use App\Services\PaymentTransactionService;
use App\Services\PayWayService;
use DomainException;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Http;
use Illuminate\Support\Facades\Log;
use Illuminate\Support\Facades\Schema;
use PHPUnit\Framework\Attributes\DataProvider;
use Tests\TestCase;

class PaymentTransactionTest extends TestCase
{
    protected function setUp(): void
    {
        parent::setUp();

        foreach (['payment_transactions', 'order_items', 'orders', 'users'] as $table) {
            Schema::dropIfExists($table);
        }

        Schema::create('users', function (Blueprint $table) {
            $table->boolean('is_active')->default(true);
            $table->id();
            $table->string('name');
            $table->string('email')->unique();
            $table->timestamp('email_verified_at')->nullable();
            $table->string('password');
            $table->string('role')->default('customer');
            $table->rememberToken();
            $table->timestamps();
        });

        Schema::create('orders', function (Blueprint $table) {
            $table->id();
            $table->foreignId('user_id')->nullable()->constrained('users')->nullOnDelete();
            $table->string('order_type', 30)->default('online');
            $table->string('customer_name');
            $table->string('customer_phone');
            $table->string('customer_email')->nullable();
            $table->string('telegram_number')->nullable();
            $table->text('address_detail')->nullable();
            $table->string('province')->nullable();
            $table->string('district_khan')->nullable();
            $table->string('commune_sangkat')->nullable();
            $table->string('village')->nullable();
            $table->text('delivery_note')->nullable();
            $table->string('delivery_location')->nullable();
            $table->string('shipping_method')->nullable();
            $table->string('locale')->nullable();
            $table->decimal('shipping_fee', 10, 2)->default(0);
            $table->string('payment_method')->nullable();
            $table->decimal('subtotal_amount', 10, 2)->default(0);
            $table->decimal('discount_amount', 10, 2)->default(0);
            $table->decimal('total_amount', 10, 2)->default(0);
            $table->string('status')->default('pending');
            $table->boolean('is_checked')->default(false);
            $table->timestamp('checked_at')->nullable();
            $table->foreignId('checked_by')->nullable()->constrained('users')->nullOnDelete();
            $table->string('telegram_chat_id')->nullable();
            $table->unsignedBigInteger('telegram_message_id')->nullable();
            $table->timestamp('telegram_notified_at')->nullable();
            $table->timestamps();
        });

        Schema::create('order_items', function (Blueprint $table) {
            $table->id();
            $table->foreignId('order_id')->constrained('orders')->cascadeOnDelete();
            $table->timestamps();
        });

        $migration = require database_path('migrations/2026_09_18_000001_create_payment_transactions_table.php');
        $migration->up();
        (require database_path('migrations/2026_09_29_000000_add_expiry_fields_to_payment_transactions_table.php'))->up();

        config([
            'payway.merchant_id' => 'fake-merchant',
            'payway.api_key' => 'fake-api-key',
            'payway.check_transaction_api_url' => 'https://sandbox.example.invalid/payway/check-transaction-2',
            'payway.close_transaction_api_url' => 'https://sandbox.example.invalid/payway/close-transaction',
            'payway.qr_api_url' => 'https://sandbox.example.invalid/payway/generate-qr',
            'payway.callback_url' => 'https://example.test/api/payway/callback',
            'payway.qr_lifetime' => 6,
            'payway.enabled' => false,
            'services.telegram.bot_token' => null,
            'services.telegram.orders_chat_id' => null,
        ]);
    }

    protected function tearDown(): void
    {
        foreach (['payment_transactions', 'order_items', 'orders', 'users'] as $table) {
            Schema::dropIfExists($table);
        }

        parent::tearDown();
    }

    public function test_payment_transactions_table_has_expected_foundation_columns(): void
    {
        $this->assertTrue(Schema::hasTable('payment_transactions'));

        foreach ([
            'id',
            'order_id',
            'provider',
            'payment_method',
            'status',
            'merchant_tran_id',
            'gateway_transaction_id',
            'gateway_reference',
            'approval_code',
            'amount',
            'currency',
            'gateway_amount',
            'gateway_currency',
            'request_payload',
            'response_payload',
            'callback_payload',
            'failure_code',
            'failure_message',
            'paid_at',
            'cancelled_at',
            'failed_at',
            'checked_at',
            'expires_at',
            'closed_at',
            'created_by',
            'created_at',
            'updated_at',
        ] as $column) {
            $this->assertTrue(Schema::hasColumn('payment_transactions', $column), "{$column} column is missing.");
        }
    }

    public function test_expire_rejects_before_deadline_without_gateway_calls(): void
    {
        Http::fake();
        $transaction = $this->createPaymentAttempt();
        $transaction->forceFill(['expires_at' => now()->addMinute()])->save();

        $this->actingAs($transaction->createdBy, 'sanctum')
            ->postJson("/api/payment-gateway/payway/{$transaction->merchant_tran_id}/expire")
            ->assertUnprocessable()
            ->assertJsonPath('error_code', 'payway_not_expired');

        $this->assertSame('pending', $transaction->refresh()->status);
        $this->assertNull($transaction->closed_at);
        Http::assertNothingSent();
    }

    public function test_expired_pending_payment_is_closed_locally_without_completing_order(): void
    {
        $transaction = $this->expiredDeadlineAttempt();
        $this->fakePendingCheckAndClose($transaction);

        $this->actingAs($transaction->createdBy, 'sanctum')
            ->postJson("/api/payment-gateway/payway/{$transaction->merchant_tran_id}/expire")
            ->assertOk()
            ->assertJsonPath('outcome', 'expired')
            ->assertJsonPath('payment_transaction.status', 'expired');

        $this->assertSame('expired', $transaction->refresh()->status);
        $this->assertNotNull($transaction->closed_at);
        $this->assertNull($transaction->paid_at);
        $this->assertSame('pending', $transaction->order->refresh()->status);
        Http::assertSentCount(2);
    }

    public function test_close_failure_leaves_payment_and_order_pending(): void
    {
        $transaction = $this->expiredDeadlineAttempt();
        $this->fakePendingCheckAndClose($transaction, '12');

        $this->actingAs($transaction->createdBy, 'sanctum')
            ->postJson("/api/payment-gateway/payway/{$transaction->merchant_tran_id}/expire")
            ->assertUnprocessable()
            ->assertJsonPath('error_code', 'payway_expire_failed');

        $this->assertSame('pending', $transaction->refresh()->status);
        $this->assertNull($transaction->closed_at);
        $this->assertSame('pending', $transaction->order->refresh()->status);
    }

    public function test_expiry_check_approval_completes_without_calling_close(): void
    {
        $transaction = $this->expiredDeadlineAttempt();
        $this->fakeApprovedCheckTransaction($transaction, 'APPROVED-AT-DEADLINE');
        config(['payway.enabled' => true]);

        $this->actingAs($transaction->createdBy, 'sanctum')
            ->postJson("/api/payment-gateway/payway/{$transaction->merchant_tran_id}/expire")
            ->assertOk()
            ->assertJsonPath('outcome', 'approved')
            ->assertJsonPath('payment_transaction.status', 'approved');

        $this->assertSame('completed', $transaction->order->refresh()->status);
        $this->assertNotNull($transaction->refresh()->paid_at);
        $this->assertNull($transaction->closed_at);
        Http::assertSentCount(1);
    }

    public function test_expired_attempt_creates_new_real_qr_attempt_for_same_order(): void
    {
        $old = $this->createPaymentAttempt();
        $old->forceFill(['status' => 'expired', 'expires_at' => now()->subMinute(), 'closed_at' => now()])->save();
        $this->fakePendingCheckAndQr($old);

        $response = $this->actingAs($old->createdBy, 'sanctum')
            ->postJson("/api/payment-gateway/payway/{$old->merchant_tran_id}/retry")
            ->assertCreated()
            ->assertJsonPath('outcome', 'retry_created')
            ->assertJsonPath('payment_transaction.order_id', $old->order_id)
            ->assertJsonPath('payment_gateway.qr_image', 'data:image/png;base64,ZmFrZQ==');

        $newId = $response->json('payment_transaction.merchant_tran_id');
        $this->assertNotSame($old->merchant_tran_id, $newId);
        $retry = PaymentTransaction::where('merchant_tran_id', $newId)->firstOrFail();
        $this->assertNotNull($retry->expires_at);
        $this->assertSame('pending', $retry->status);
        $this->assertSame(2, PaymentTransaction::where('order_id', $old->order_id)->count());
        $this->assertArrayNotHasKey('hash', $retry->request_payload);
        $this->assertSame('data:image/png;base64,ZmFrZQ==', $retry->response_payload['qr_image']);
    }

    public function test_customer_status_response_reconstructs_qr_without_exposing_secrets(): void
    {
        $transaction = $this->createPaymentAttempt();
        $transaction->forceFill([
            'expires_at' => now()->addMinutes(6),
            'request_payload' => ['tran_id' => $transaction->merchant_tran_id, 'hash' => 'must-not-leak'],
            'response_payload' => [
                'qr_image' => 'data:image/png;base64,ZmFrZQ==',
                'qr_string' => 'safe-qr-string',
                'abapay_deeplink' => 'abamobilebank://safe-test',
                'amount' => '25.00',
                'currency' => 'USD',
                'raw_body' => 'must-not-leak',
            ],
        ])->save();

        $response = $this->actingAs($transaction->createdBy, 'sanctum')
            ->getJson("/api/payment-gateway/payway/{$transaction->merchant_tran_id}")
            ->assertOk()
            ->assertJsonPath('payment_gateway.qr_image', 'data:image/png;base64,ZmFrZQ==')
            ->assertJsonPath('payment_transaction.expires_at', $transaction->refresh()->expires_at->toJSON());

        $this->assertArrayNotHasKey('request_payload', $response->json('payment_transaction'));
        $this->assertArrayNotHasKey('response_payload', $response->json('payment_transaction'));
        $this->assertStringNotContainsString('must-not-leak', $response->getContent());
    }

    public function test_pending_and_approved_attempts_cannot_retry(): void
    {
        Http::fake();
        foreach (['pending', 'approved'] as $status) {
            $transaction = $this->createPaymentAttempt();
            $transaction->forceFill(['status' => $status])->save();
            $this->actingAs($transaction->createdBy, 'sanctum')
                ->postJson("/api/payment-gateway/payway/{$transaction->merchant_tran_id}/retry")
                ->assertUnprocessable();
        }
        Http::assertNothingSent();
    }

    public function test_customer_cannot_expire_or_retry_another_customers_payment_and_staff_admin_are_forbidden(): void
    {
        Http::fake();
        $transaction = $this->expiredDeadlineAttempt();

        $other = User::factory()->create(['role' => 'customer']);
        foreach (['expire', 'retry'] as $action) {
            $this->actingAs($other, 'sanctum')
                ->postJson("/api/payment-gateway/payway/{$transaction->merchant_tran_id}/{$action}")
                ->assertNotFound();
            foreach (['staff', 'admin'] as $role) {
                $this->actingAs(User::factory()->create(['role' => $role]), 'sanctum')
                    ->postJson("/api/payment-gateway/payway/{$transaction->merchant_tran_id}/{$action}")
                    ->assertForbidden();
            }
        }
        Http::assertNothingSent();
    }

    public function test_late_verified_callback_recovers_expired_payment_and_completes_once(): void
    {
        $transaction = $this->createPaymentAttempt();
        $transaction->forceFill(['status' => 'expired', 'expires_at' => now()->subMinute(), 'closed_at' => now()])->save();

        $this->postOfficialPayWayCallback($transaction)->assertOk()->assertJsonPath('status', 'approved');
        $this->postOfficialPayWayCallback($transaction)->assertOk()->assertJsonPath('status', 'approved');

        $this->assertSame('approved', $transaction->refresh()->status);
        $this->assertNotNull($transaction->paid_at);
        $this->assertSame('completed', $transaction->order->refresh()->status);
    }

    public function test_verified_late_payment_is_logged_when_another_attempt_is_already_approved(): void
    {
        Log::spy();
        $old = $this->createPaymentAttempt();
        $old->forceFill(['status' => 'expired', 'expires_at' => now()->subMinute(), 'closed_at' => now()])->save();
        $approved = app(PaymentTransactionService::class)->createAttempt($old->order, 'aba_payway', 'ABA', '25.00', 'USD', $old->created_by);
        $approved->forceFill(['status' => 'approved', 'paid_at' => now()])->save();
        $old->order->forceFill(['status' => 'completed'])->save();

        $this->postOfficialPayWayCallback($old)
            ->assertOk()
            ->assertJsonPath('error_code', 'payway_duplicate_payment_reconciliation_required');

        $this->assertSame('expired', $old->refresh()->status);
        $this->assertSame('approved', $approved->refresh()->status);
        $this->assertSame('completed', $old->order->refresh()->status);
        Log::shouldHaveReceived('critical')->once();
    }

    public function test_order_can_have_multiple_payment_transaction_attempts(): void
    {
        $user = User::factory()->create(['role' => 'customer']);
        $order = $this->createOrder($user);

        PaymentTransaction::create([
            'order_id' => $order->id,
            'provider' => 'aba_payway',
            'payment_method' => 'ABA',
            'status' => 'declined',
            'merchant_tran_id' => 'BBS-TEST-ATTEMPT-1',
            'amount' => 25.00,
            'currency' => 'USD',
            'request_payload' => ['order_id' => $order->id],
            'response_payload' => ['status' => 'declined'],
            'created_by' => $user->id,
        ]);

        PaymentTransaction::create([
            'order_id' => $order->id,
            'provider' => 'aba_payway',
            'payment_method' => 'ABA',
            'status' => 'approved',
            'merchant_tran_id' => 'BBS-TEST-ATTEMPT-2',
            'gateway_transaction_id' => 'FAKE-GATEWAY-TRANSACTION',
            'amount' => 25.00,
            'currency' => 'USD',
            'gateway_amount' => 25.00,
            'gateway_currency' => 'USD',
            'callback_payload' => ['approval_code' => 'FAKE-APPROVAL'],
            'created_by' => $user->id,
            'paid_at' => now(),
        ]);

        $order->refresh();

        $this->assertCount(2, $order->paymentTransactions);
        $this->assertTrue($order->paymentTransactions->contains('status', 'declined'));
        $this->assertTrue($order->paymentTransactions->contains('status', 'approved'));

        $approvedTransaction = $order->paymentTransactions->firstWhere('status', 'approved');

        $this->assertInstanceOf(Order::class, $approvedTransaction->order);
        $this->assertInstanceOf(User::class, $approvedTransaction->createdBy);
        $this->assertSame(['approval_code' => 'FAKE-APPROVAL'], $approvedTransaction->callback_payload);
        $this->assertSame('25.00', $approvedTransaction->amount);
        $this->assertSame('25.00', $approvedTransaction->gateway_amount);
    }

    public function test_service_creates_pending_payment_transaction_with_unique_merchant_transaction_id(): void
    {
        $user = User::factory()->create(['role' => 'customer']);
        $firstOrder = $this->createOrder($user);
        $secondOrder = $this->createOrder($user, ['customer_phone' => '023456789']);
        $service = app(PaymentTransactionService::class);

        $first = $service->createAttempt($firstOrder, 'aba_payway', 'ABA', 25.00, 'usd', $user);
        $second = $service->createAttempt($secondOrder, 'aba_payway', 'ABA', 25.00, 'USD', $user->id);

        $this->assertSame('pending', $first->status);
        $this->assertSame('USD', $first->currency);
        $this->assertLessThanOrEqual(20, strlen($first->merchant_tran_id));
        $this->assertLessThanOrEqual(20, strlen($second->merchant_tran_id));
        $this->assertMatchesRegularExpression('/^BBS[0-9]{12}[A-Z0-9]{5}$/', $first->merchant_tran_id);
        $this->assertNotSame($first->merchant_tran_id, $second->merchant_tran_id);
        $this->assertSame($user->id, $first->created_by);
        $this->assertSame($user->id, $second->created_by);
    }

    public function test_service_generates_unique_payway_compatible_merchant_transaction_ids(): void
    {
        $user = User::factory()->create(['role' => 'customer']);
        $service = app(PaymentTransactionService::class);
        $merchantTranIds = [];

        for ($index = 0; $index < 10; $index++) {
            $order = $this->createOrder($user, ['customer_phone' => '02' . str_pad((string) $index, 7, '0', STR_PAD_LEFT)]);
            $transaction = $service->createAttempt($order, 'aba_payway', 'ABA', 25.00, 'USD', $user);

            $merchantTranIds[] = $transaction->merchant_tran_id;
            $this->assertLessThanOrEqual(20, strlen($transaction->merchant_tran_id));
            $this->assertMatchesRegularExpression('/^BBS[0-9]{12}[A-Z0-9]{5}$/', $transaction->merchant_tran_id);
        }

        $this->assertCount(10, array_unique($merchantTranIds));
    }

    public function test_pending_transaction_can_move_to_processing(): void
    {
        $transaction = $this->createPaymentAttempt();

        $updated = app(PaymentTransactionService::class)->markProcessing($transaction);

        $this->assertSame('processing', $updated->status);
    }

    public function test_pending_transaction_can_be_declined(): void
    {
        $transaction = $this->createPaymentAttempt();

        $updated = app(PaymentTransactionService::class)->markDeclined(
            $transaction,
            'fake_decline',
            'Fake declined payment'
        );

        $this->assertSame('declined', $updated->status);
        $this->assertSame('fake_decline', $updated->failure_code);
        $this->assertSame('Fake declined payment', $updated->failure_message);
        $this->assertNotNull($updated->failed_at);
    }

    public function test_pending_transaction_can_be_cancelled(): void
    {
        $transaction = $this->createPaymentAttempt();

        $updated = app(PaymentTransactionService::class)->markCancelled($transaction);

        $this->assertSame('cancelled', $updated->status);
        $this->assertNotNull($updated->cancelled_at);
    }

    public function test_pending_transaction_can_be_approved_with_matching_amount_and_currency(): void
    {
        $transaction = $this->createPaymentAttempt();

        $updated = app(PaymentTransactionService::class)->markApproved($transaction, 25.00, 'usd', [
            'gateway_transaction_id' => 'FAKE-GATEWAY-ID',
            'gateway_reference' => 'FAKE-REFERENCE',
            'approval_code' => 'FAKE-APPROVAL',
            'callback_payload' => ['status' => 'approved'],
        ]);

        $this->assertSame('approved', $updated->status);
        $this->assertSame('FAKE-GATEWAY-ID', $updated->gateway_transaction_id);
        $this->assertSame('FAKE-REFERENCE', $updated->gateway_reference);
        $this->assertSame('FAKE-APPROVAL', $updated->approval_code);
        $this->assertSame('25.00', $updated->gateway_amount);
        $this->assertSame('USD', $updated->gateway_currency);
        $this->assertSame(['status' => 'approved'], $updated->callback_payload);
        $this->assertNotNull($updated->paid_at);
    }

    public function test_declined_transaction_can_be_retried_with_new_attempt(): void
    {
        $user = User::factory()->create(['role' => 'customer']);
        $order = $this->createOrder($user);
        $service = app(PaymentTransactionService::class);
        $first = $service->createAttempt($order, 'aba_payway', 'ABA', 25.00, 'USD', $user);

        $service->markDeclined($first, 'fake_decline', 'Fake decline');

        $retry = $service->createAttempt($order->refresh(), 'aba_payway', 'ABA', 25.00, 'USD', $user);

        $this->assertSame('declined', $first->refresh()->status);
        $this->assertSame('pending', $retry->status);
        $this->assertNotSame($first->merchant_tran_id, $retry->merchant_tran_id);
        $this->assertCount(2, $order->refresh()->paymentTransactions);
    }

    public function test_cancelled_transaction_can_be_retried_with_new_attempt(): void
    {
        $user = User::factory()->create(['role' => 'customer']);
        $order = $this->createOrder($user);
        $service = app(PaymentTransactionService::class);
        $first = $service->createAttempt($order, 'aba_payway', 'ABA', 25.00, 'USD', $user);

        $service->markCancelled($first);

        $retry = $service->createAttempt($order->refresh(), 'aba_payway', 'ABA', 25.00, 'USD', $user);

        $this->assertSame('cancelled', $first->refresh()->status);
        $this->assertSame('pending', $retry->status);
        $this->assertCount(2, $order->refresh()->paymentTransactions);
    }

    public function test_active_transaction_prevents_silent_duplicate_attempt(): void
    {
        $user = User::factory()->create(['role' => 'customer']);
        $order = $this->createOrder($user);
        $service = app(PaymentTransactionService::class);

        $service->createAttempt($order, 'aba_payway', 'ABA', 25.00, 'USD', $user);

        $this->expectException(DomainException::class);

        $service->createAttempt($order->refresh(), 'aba_payway', 'ABA', 25.00, 'USD', $user);
    }

    public function test_processing_transaction_prevents_silent_duplicate_attempt(): void
    {
        $user = User::factory()->create(['role' => 'customer']);
        $order = $this->createOrder($user);
        $service = app(PaymentTransactionService::class);
        $transaction = $service->createAttempt($order, 'aba_payway', 'ABA', 25.00, 'USD', $user);

        $service->markProcessing($transaction);

        $this->expectException(DomainException::class);

        $service->createAttempt($order->refresh(), 'aba_payway', 'ABA', 25.00, 'USD', $user);
    }

    public function test_approved_transaction_prevents_another_approval(): void
    {
        $user = User::factory()->create(['role' => 'customer']);
        $order = $this->createOrder($user);
        $service = app(PaymentTransactionService::class);
        $first = $service->createAttempt($order, 'aba_payway', 'ABA', 25.00, 'USD', $user);

        $service->markApproved($first, 25.00, 'USD');

        PaymentTransaction::create([
            'order_id' => $order->id,
            'provider' => 'aba_payway',
            'payment_method' => 'ABA',
            'status' => 'pending',
            'merchant_tran_id' => 'BBS-TEST-DUPLICATE-APPROVAL',
            'amount' => 25.00,
            'currency' => 'USD',
        ]);

        $this->expectException(DomainException::class);

        $service->markApproved(
            $order->paymentTransactions()->where('merchant_tran_id', 'BBS-TEST-DUPLICATE-APPROVAL')->firstOrFail(),
            25.00,
            'USD'
        );
    }

    public function test_amount_mismatch_cannot_approve_transaction(): void
    {
        $transaction = $this->createPaymentAttempt();

        try {
            app(PaymentTransactionService::class)->markApproved($transaction, 24.99, 'USD');
            $this->fail('Amount mismatch should throw a domain exception.');
        } catch (DomainException) {
            $transaction->refresh();
        }

        $this->assertSame('failed', $transaction->status);
        $this->assertSame('amount_mismatch', $transaction->failure_code);
        $this->assertNotNull($transaction->failed_at);
        $this->assertNull($transaction->paid_at);
    }

    public function test_currency_mismatch_cannot_approve_transaction(): void
    {
        $transaction = $this->createPaymentAttempt();

        try {
            app(PaymentTransactionService::class)->markApproved($transaction, 25.00, 'KHR');
            $this->fail('Currency mismatch should throw a domain exception.');
        } catch (DomainException) {
            $transaction->refresh();
        }

        $this->assertSame('failed', $transaction->status);
        $this->assertSame('currency_mismatch', $transaction->failure_code);
        $this->assertSame('KHR', $transaction->gateway_currency);
        $this->assertNull($transaction->paid_at);
    }

    public function test_approved_payment_does_not_complete_order_or_change_manual_payment_check(): void
    {
        $transaction = $this->createPaymentAttempt();
        $order = $transaction->order;

        app(PaymentTransactionService::class)->markApproved($transaction, 25.00, 'USD');

        $order->refresh();

        $this->assertSame('pending', $order->status);
        $this->assertFalse((bool) $order->is_checked);
        $this->assertNull($order->checked_at);
        $this->assertNull($order->checked_by);
    }

    public function test_approved_payment_does_not_deduct_stock_or_create_stock_movement(): void
    {
        $transaction = $this->createPaymentAttempt();

        app(PaymentTransactionService::class)->markApproved($transaction, 25.00, 'USD');

        $this->assertFalse(Schema::hasTable('stock_movements'));
    }

    public function test_existing_order_totals_remain_unchanged_by_payment_lifecycle(): void
    {
        $transaction = $this->createPaymentAttempt();
        $order = $transaction->order;
        $originalOrderValues = $order->only([
            'subtotal_amount',
            'discount_amount',
            'shipping_fee',
            'total_amount',
            'payment_method',
        ]);

        app(PaymentTransactionService::class)->markProcessing($transaction);
        app(PaymentTransactionService::class)->markApproved($transaction->refresh(), 25.00, 'USD');

        $this->assertSame($originalOrderValues, $order->refresh()->only(array_keys($originalOrderValues)));
    }

    public function test_fake_order_payment_transaction_can_build_purchase_request_without_http_call(): void
    {
        Http::fake();

        $transaction = $this->createPaymentAttempt();
        $payWayService = new PayWayService([
            'merchant_id' => 'fake-merchant',
            'api_key' => 'fake-api-key',
            'public_key' => 'fake-public-key',
            'rsa_public_key' => 'fake-rsa-public-key',
            'rsa_private_key' => 'fake-rsa-private-key',
            'api_url' => 'https://sandbox.example.invalid/payway',
            'return_url' => 'https://example.test/payway/return',
            'cancel_url' => 'https://example.test/payway/cancel',
            'continue_success_url' => 'https://example.test/success',
        ]);

        $request = $payWayService->buildPurchaseRequest([
            'payment_transaction' => $transaction,
            'req_time' => '20260918102030',
            'items' => [
                ['name' => 'Payment test order', 'quantity' => 1, 'price' => '25.00'],
            ],
        ]);

        $this->assertSame('fake-merchant', $request['merchant_id']);
        $this->assertSame($transaction->merchant_tran_id, $request['tran_id']);
        $this->assertSame($transaction->amount, $request['amount']);
        $this->assertSame($transaction->currency, $request['currency']);
        $this->assertSame('abapay_khqr', $request['payment_option']);
        $this->assertArrayHasKey('hash', $request);
        $this->assertArrayNotHasKey('api_key', $request);

        Http::assertNothingSent();
    }

    public function test_valid_approved_payway_callback_approves_transaction_only(): void
    {
        $transaction = $this->createPaymentAttempt();
        $order = $transaction->order;

        $response = $this->postOfficialPayWayCallback($transaction, [
            'status' => '0',
            'transaction_id' => 'FAKE-GATEWAY-ID',
            'bank_ref' => 'FAKE-REFERENCE',
            'apv' => 'FAKE-APPROVAL',
        ]);

        $response->assertOk()
            ->assertJson([
                'message' => 'PayWay callback processed.',
                'payment_transaction_id' => $transaction->id,
                'status' => 'approved',
            ]);

        $transaction->refresh();
        $order->refresh();

        $this->assertSame('approved', $transaction->status);
        $this->assertSame('FAKE-GATEWAY-ID', $transaction->gateway_transaction_id);
        $this->assertSame('FAKE-REFERENCE', $transaction->gateway_reference);
        $this->assertSame('FAKE-APPROVAL', $transaction->approval_code);
        $this->assertSame('25.00', $transaction->gateway_amount);
        $this->assertSame('USD', $transaction->gateway_currency);
        $this->assertNotNull($transaction->paid_at);
        $this->assertSame('completed', $order->status);
        $this->assertFalse((bool) $order->is_checked);
        $this->assertNull($order->checked_at);
    }

    public function test_payway_callback_rejects_invalid_signature_without_changing_transaction(): void
    {
        Http::fake();
        $transaction = $this->createPaymentAttempt();
        $payload = $this->officialCallbackPayload($transaction);

        $response = $this
            ->withHeaders([PayWayService::CALLBACK_SIGNATURE_HEADER => 'invalid-signature'])
            ->postJson('/api/payway/callback', $payload);

        $response->assertStatus(422)
            ->assertJson(['error_code' => 'payway_callback_invalid_signature']);

        $transaction->refresh();

        $this->assertSame('pending', $transaction->status);
        $this->assertNull($transaction->callback_payload);
        $this->assertNull($transaction->paid_at);
        Http::assertNothingSent();
    }

    public function test_payway_callback_rejects_unknown_transaction(): void
    {
        $payload = [
            'tran_id' => 'BBS-PAY-UNKNOWN',
            'payment_amount' => '25.00',
            'payment_currency' => 'USD',
            'status' => '0',
            'transaction_id' => 'FAKE-GATEWAY-ID',
            'apv' => 'FAKE-APPROVAL',
        ];

        $response = $this
            ->withHeaders([PayWayService::CALLBACK_SIGNATURE_HEADER => $this->payWayService()->generateOfficialCallbackHash($payload)])
            ->postJson('/api/payway/callback', $payload);

        $response->assertNotFound()
            ->assertJson(['error_code' => 'payway_transaction_not_found']);

        $this->assertSame(0, PaymentTransaction::count());
    }

    public function test_payway_callback_rejects_amount_mismatch_without_changing_transaction(): void
    {
        $transaction = $this->createPaymentAttempt();

        $response = $this->postOfficialPayWayCallback($transaction, [
            'payment_amount' => '24.99',
        ]);

        $response->assertStatus(422)
            ->assertJson(['error_code' => 'payway_callback_rejected']);

        $transaction->refresh();

        $this->assertSame('pending', $transaction->status);
        $this->assertNull($transaction->failure_code);
        $this->assertNull($transaction->callback_payload);
        $this->assertNull($transaction->paid_at);
    }

    public function test_payway_callback_rejects_currency_mismatch_without_changing_transaction(): void
    {
        $transaction = $this->createPaymentAttempt();

        $response = $this->postOfficialPayWayCallback($transaction, [
            'payment_currency' => 'KHR',
        ]);

        $response->assertStatus(422)
            ->assertJson(['error_code' => 'payway_callback_rejected']);

        $transaction->refresh();

        $this->assertSame('pending', $transaction->status);
        $this->assertNull($transaction->failure_code);
        $this->assertNull($transaction->callback_payload);
        $this->assertNull($transaction->paid_at);
    }

    public function test_payway_callback_requires_official_signature_header(): void
    {
        Http::fake();
        $transaction = $this->createPaymentAttempt();
        $payload = $this->officialCallbackPayload($transaction);
        $payload['hash'] = $this->payWayService()->generateCallbackHash($payload);

        $response = $this->postJson('/api/payway/callback', $payload);

        $response->assertStatus(422)
            ->assertJson(['error_code' => 'payway_callback_invalid']);

        $transaction->refresh();

        $this->assertSame('pending', $transaction->status);
        $this->assertNull($transaction->callback_payload);
        $this->assertNull($transaction->paid_at);
        Http::assertNothingSent();
    }

    public function test_body_provided_signature_cannot_replace_official_header(): void
    {
        Http::fake();
        $transaction = $this->createPaymentAttempt();
        $payload = $this->officialCallbackPayload($transaction);
        $payload['hash'] = $this->payWayService()->generateOfficialCallbackHash($payload);

        $response = $this
            ->withHeaders([PayWayService::CALLBACK_SIGNATURE_HEADER => 'invalid-header-signature'])
            ->postJson('/api/payway/callback', $payload);

        $response->assertStatus(422)
            ->assertJson(['error_code' => 'payway_callback_invalid_signature']);

        $transaction->refresh();

        $this->assertSame('pending', $transaction->status);
        $this->assertNull($transaction->callback_payload);
        $this->assertNull($transaction->paid_at);
        Http::assertNothingSent();
    }

    public function test_payway_callback_rejects_unknown_numeric_status_without_approval(): void
    {
        $transaction = $this->createPaymentAttempt();

        $response = $this->postOfficialPayWayCallback($transaction, [
            'status' => '1',
        ]);

        $response->assertStatus(422)
            ->assertJson(['error_code' => 'payway_callback_rejected']);

        $transaction->refresh();

        $this->assertSame('pending', $transaction->status);
        $this->assertNull($transaction->callback_payload);
        $this->assertNull($transaction->paid_at);
    }

    #[DataProvider('unsupportedOfficialSuccessStatusProvider')]
    public function test_official_payway_callback_rejects_undocumented_text_success_statuses(string $status): void
    {
        $transaction = $this->createPaymentAttempt();

        $response = $this->postOfficialPayWayCallback($transaction, [
            'status' => $status,
        ]);

        $response->assertStatus(422)
            ->assertJson(['error_code' => 'payway_callback_rejected']);

        $transaction->refresh();

        $this->assertSame('pending', $transaction->status);
        $this->assertNull($transaction->callback_payload);
        $this->assertNull($transaction->paid_at);
    }

    public static function unsupportedOfficialSuccessStatusProvider(): array
    {
        return [
            'success' => ['success'],
            'approved' => ['approved'],
            'paid' => ['paid'],
        ];
    }

    public function test_repeated_approved_payway_callback_is_idempotent(): void
    {
        $transaction = $this->createPaymentAttempt();
        $payload = $this->officialCallbackPayload($transaction, [
            'status' => '0',
            'transaction_id' => 'FAKE-GATEWAY-ID',
            'apv' => 'FAKE-APPROVAL',
        ]);

        $signature = $this->payWayService()->generateOfficialCallbackHash($payload);
        $this->fakeApprovedCheckTransaction($transaction, 'FAKE-APPROVAL');
        config(['payway.enabled' => true]);

        $firstResponse = $this
            ->withHeaders([PayWayService::CALLBACK_SIGNATURE_HEADER => $signature])
            ->postJson('/api/payway/callback', $payload);
        $firstResponse->assertOk();
        $transaction->refresh();
        $paidAt = $transaction->paid_at?->toJSON();

        $secondResponse = $this
            ->withHeaders([PayWayService::CALLBACK_SIGNATURE_HEADER => $signature])
            ->postJson('/api/payway/callback', $payload);
        $secondResponse->assertOk();

        $transaction->refresh();

        $this->assertSame('approved', $transaction->status);
        $this->assertSame($paidAt, $transaction->paid_at?->toJSON());
        $this->assertSame(1, PaymentTransaction::count());
    }

    public function test_real_minimal_official_callback_accepts_numeric_zero(): void
    {
        $transaction = $this->createPaymentAttempt();
        $payload = [
            'tran_id' => $transaction->merchant_tran_id,
            'apv' => '194133',
            'status' => 0,
        ];
        $this->fakeApprovedCheckTransaction($transaction, '194133');
        config(['payway.enabled' => true]);

        $this->withHeaders([
            PayWayService::CALLBACK_SIGNATURE_HEADER => $this->payWayService()->generateOfficialCallbackHash($payload),
        ])->postJson('/api/payway/callback', $payload)
            ->assertOk()
            ->assertJsonPath('status', 'approved')
            ->assertJsonPath('order_status', 'completed');

        $this->assertSame('approved', $transaction->refresh()->status);
        $this->assertSame('194133', $transaction->approval_code);
    }

    public function test_minimal_official_callback_accepts_string_zero(): void
    {
        $transaction = $this->createPaymentAttempt();
        $payload = [
            'tran_id' => $transaction->merchant_tran_id,
            'apv' => '194133',
            'status' => '0',
        ];
        $this->fakeApprovedCheckTransaction($transaction, '194133');
        config(['payway.enabled' => true]);

        $this->withHeaders([
            PayWayService::CALLBACK_SIGNATURE_HEADER => $this->payWayService()->generateOfficialCallbackHash($payload),
        ])->postJson('/api/payway/callback', $payload)
            ->assertOk()
            ->assertJsonPath('status', 'approved');
    }

    #[DataProvider('missingOfficialCallbackStatusProvider')]
    public function test_official_callback_rejects_missing_or_empty_status(array $status): void
    {
        Http::fake();
        $transaction = $this->createPaymentAttempt();
        $payload = [
            'tran_id' => $transaction->merchant_tran_id,
            'apv' => '194133',
            ...$status,
        ];

        $this->withHeaders([
            PayWayService::CALLBACK_SIGNATURE_HEADER => $this->payWayService()->generateOfficialCallbackHash($payload),
        ])->postJson('/api/payway/callback', $payload)
            ->assertStatus(422)
            ->assertJsonPath('error_code', 'payway_callback_invalid')
            ->assertJsonValidationErrors('status');

        $this->assertSame('pending', $transaction->refresh()->status);
        Http::assertNothingSent();
    }

    public static function missingOfficialCallbackStatusProvider(): array
    {
        return [
            'missing status' => [[]],
            'null status' => [['status' => null]],
            'empty string status' => [['status' => '']],
        ];
    }

    #[DataProvider('invalidCheckTransactionProvider')]
    public function test_official_callback_rejects_unverified_check_transaction_results(array $overrides): void
    {
        $transaction = $this->createPaymentAttempt();
        $payload = [
            'tran_id' => $transaction->merchant_tran_id,
            'apv' => '194133',
            'status' => 0,
        ];
        $this->fakeApprovedCheckTransaction($transaction, '194133', $overrides);
        config(['payway.enabled' => true]);

        $this->withHeaders([
            PayWayService::CALLBACK_SIGNATURE_HEADER => $this->payWayService()->generateOfficialCallbackHash($payload),
        ])->postJson('/api/payway/callback', $payload)
            ->assertStatus(422)
            ->assertJsonPath('error_code', 'payway_callback_rejected');

        $this->assertSame('pending', $transaction->refresh()->status);
        $this->assertSame('pending', $transaction->order->refresh()->status);
    }

    public static function invalidCheckTransactionProvider(): array
    {
        return [
            'query failure' => [['query_status_code' => '6']],
            'payment status code not approved' => [['payment_status_code' => 2]],
            'pre-auth' => [['payment_status' => 'PRE-AUTH']],
            'amount mismatch' => [['payment_amount' => 24.99]],
            'currency mismatch' => [['payment_currency' => 'KHR']],
            'transaction ID mismatch' => [['transaction_id' => 'BBS-WRONG-ID']],
            'approval mismatch' => [['approval_code' => '999999']],
        ];
    }

    public function test_official_callback_rejects_payment_transaction_order_total_mismatch(): void
    {
        $transaction = $this->createPaymentAttempt();
        $transaction->order->forceFill(['total_amount' => 24.00])->save();
        $payload = [
            'tran_id' => $transaction->merchant_tran_id,
            'apv' => '194133',
            'status' => 0,
        ];
        $this->fakeApprovedCheckTransaction($transaction, '194133');
        config(['payway.enabled' => true]);

        $this->withHeaders([
            PayWayService::CALLBACK_SIGNATURE_HEADER => $this->payWayService()->generateOfficialCallbackHash($payload),
        ])->postJson('/api/payway/callback', $payload)
            ->assertStatus(422)
            ->assertJsonPath('error_code', 'payway_callback_rejected');

        $this->assertSame('pending', $transaction->refresh()->status);
        $this->assertSame('pending', $transaction->order->refresh()->status);
    }

    public function test_rich_callback_amount_must_match_check_transaction(): void
    {
        $transaction = $this->createPaymentAttempt();
        $this->fakeApprovedCheckTransaction($transaction, '194133');
        config(['payway.enabled' => true]);
        $payload = [
            'tran_id' => $transaction->merchant_tran_id,
            'apv' => '194133',
            'status' => 0,
            'payment_amount' => 24.99,
            'payment_currency' => 'USD',
        ];

        $this->withHeaders([
            PayWayService::CALLBACK_SIGNATURE_HEADER => $this->payWayService()->generateOfficialCallbackHash($payload),
        ])->postJson('/api/payway/callback', $payload)
            ->assertStatus(422)
            ->assertJsonPath('error_code', 'payway_callback_rejected');

        $this->assertSame('pending', $transaction->refresh()->status);
    }

    public function test_simulator_can_approve_payment_transaction_without_external_http(): void
    {
        Http::fake();
        $transaction = $this->createPaymentAttempt();

        $response = $this->postSimulatorCallback($transaction->merchant_tran_id, [
            'result' => 'approved',
        ]);

        $response->assertOk()
            ->assertJsonPath('simulator', true)
            ->assertJsonPath('mode', 'TEST/DEMO')
            ->assertJsonPath('callback_result.status', 'approved');

        $transaction->refresh();

        $this->assertSame('approved', $transaction->status);
        $this->assertStringStartsWith('SIM-', (string) $transaction->gateway_transaction_id);
        $this->assertSame('SIM-APPROVED', $transaction->approval_code);
        $this->assertNotNull($transaction->paid_at);
        $this->assertSame('completed', $transaction->order->refresh()->status);
        Http::assertNothingSent();
    }

    public function test_simulator_can_leave_payment_transaction_pending_without_external_http(): void
    {
        Http::fake();
        $transaction = $this->createPaymentAttempt();

        $response = $this->postSimulatorCallback($transaction->merchant_tran_id, [
            'result' => 'pending',
        ]);

        $response->assertOk()
            ->assertJsonPath('callback_result.status', 'pending');

        $transaction->refresh();

        $this->assertSame('pending', $transaction->status);
        $this->assertSame('pending', $transaction->callback_payload['status']);
        $this->assertNotNull($transaction->checked_at);
        $this->assertNull($transaction->paid_at);
        Http::assertNothingSent();
    }

    public function test_simulator_can_decline_payment_transaction_without_external_http(): void
    {
        Http::fake();
        $transaction = $this->createPaymentAttempt();

        $response = $this->postSimulatorCallback($transaction->merchant_tran_id, [
            'result' => 'declined',
        ]);

        $response->assertOk()
            ->assertJsonPath('callback_result.status', 'declined');

        $transaction->refresh();

        $this->assertSame('declined', $transaction->status);
        $this->assertSame('simulator_declined', $transaction->failure_code);
        $this->assertSame('Payment declined by BBS simulator.', $transaction->failure_message);
        $this->assertNotNull($transaction->failed_at);
        Http::assertNothingSent();
    }

    public function test_simulator_rejects_unknown_transaction(): void
    {
        Http::fake();

        $response = $this->postSimulatorCallback('BBS-PAY-UNKNOWN', [
            'result' => 'approved',
        ]);

        $response->assertNotFound()
            ->assertJsonPath('callback_result.error_code', 'payway_transaction_not_found');

        $this->assertSame(0, PaymentTransaction::count());
        Http::assertNothingSent();
    }

    public function test_simulator_rejects_amount_mismatch_without_changing_transaction(): void
    {
        Http::fake();
        $transaction = $this->createPaymentAttempt();

        $response = $this->postSimulatorCallback($transaction->merchant_tran_id, [
            'result' => 'approved',
            'amount' => '24.99',
        ]);

        $response->assertStatus(422)
            ->assertJsonPath('callback_result.error_code', 'payway_callback_rejected');

        $transaction->refresh();

        $this->assertSame('pending', $transaction->status);
        $this->assertNull($transaction->callback_payload);
        $this->assertNull($transaction->paid_at);
        Http::assertNothingSent();
    }

    public function test_simulator_can_exercise_invalid_callback_signature(): void
    {
        Http::fake();
        $transaction = $this->createPaymentAttempt();

        $response = $this->postSimulatorCallback($transaction->merchant_tran_id, [
            'result' => 'approved',
            'invalid_signature' => true,
        ]);

        $response->assertStatus(422)
            ->assertJsonPath('callback_result.error_code', 'payway_callback_invalid_signature');

        $transaction->refresh();

        $this->assertSame('pending', $transaction->status);
        $this->assertNull($transaction->callback_payload);
        $this->assertNull($transaction->paid_at);
        Http::assertNothingSent();
    }

    public function test_simulator_repeated_approved_callback_is_idempotent(): void
    {
        Http::fake();
        $transaction = $this->createPaymentAttempt();

        $this->postSimulatorCallback($transaction->merchant_tran_id, [
            'result' => 'approved',
        ])->assertOk();

        $transaction->refresh();
        $paidAt = $transaction->paid_at?->toJSON();

        $this->postSimulatorCallback($transaction->merchant_tran_id, [
            'result' => 'approved',
        ])->assertOk();

        $transaction->refresh();

        $this->assertSame('approved', $transaction->status);
        $this->assertSame($paidAt, $transaction->paid_at?->toJSON());
        $this->assertSame(1, PaymentTransaction::count());
        Http::assertNothingSent();
    }

    private function createPaymentAttempt(): PaymentTransaction
    {
        $user = User::factory()->create(['role' => 'customer']);
        $order = $this->createOrder($user, ['payment_method' => 'ABA']);

        return app(PaymentTransactionService::class)->createAttempt(
            $order,
            'aba_payway',
            'ABA',
            25.00,
            'USD',
            $user
        );
    }

    private function createOrder(User $user, array $overrides = []): Order
    {
        return Order::create([
            'user_id' => $user->id,
            'order_type' => 'online',
            'customer_name' => 'Payment Test Customer',
            'customer_phone' => '012345678',
            'customer_email' => 'payment-test@example.test',
            'telegram_number' => null,
            'address_detail' => null,
            'province' => null,
            'district_khan' => null,
            'commune_sangkat' => null,
            'village' => null,
            'delivery_note' => null,
            'delivery_location' => null,
            'shipping_method' => null,
            'locale' => 'EN',
            'shipping_fee' => 0,
            'payment_method' => 'KHQR',
            'subtotal_amount' => 25.00,
            'discount_amount' => 0,
            'total_amount' => 25.00,
            'status' => 'pending',
            ...$overrides,
        ]);
    }

    private function officialCallbackPayload(PaymentTransaction $transaction, array $overrides = []): array
    {
        return [
            'tran_id' => $transaction->merchant_tran_id,
            'payment_amount' => $transaction->amount,
            'payment_currency' => $transaction->currency,
            'status' => '0',
            'transaction_id' => 'FAKE-GATEWAY-ID',
            'apv' => 'FAKE-APPROVAL',
            ...$overrides,
        ];
    }

    private function postOfficialPayWayCallback(PaymentTransaction $transaction, array $overrides = [])
    {
        $payload = $this->officialCallbackPayload($transaction, $overrides);
        $this->fakeApprovedCheckTransaction($transaction, 'FAKE-APPROVAL');
        config(['payway.enabled' => true]);

        return $this
            ->withHeaders([PayWayService::CALLBACK_SIGNATURE_HEADER => $this->payWayService()->generateOfficialCallbackHash($payload)])
            ->postJson('/api/payway/callback', $payload);
    }

    private function payWayService(): PayWayService
    {
        return new PayWayService([
            'merchant_id' => 'fake-merchant',
            'api_key' => 'fake-api-key',
        ]);
    }

    private function fakeApprovedCheckTransaction(
        PaymentTransaction $transaction,
        string $approvalCode,
        array $overrides = []
    ): void {
        $data = [
            'payment_status_code' => 0,
            'total_amount' => (float) $transaction->amount,
            'payment_amount' => (float) $transaction->amount,
            'payment_currency' => $transaction->currency,
            'apv' => $approvalCode,
            'payment_status' => 'APPROVED',
            'transaction_date' => '2026-09-23 10:00:00',
        ];
        $status = [
            'code' => '00',
            'message' => 'Success!',
            'tran_id' => $transaction->merchant_tran_id,
        ];

        if (array_key_exists('transaction_id', $overrides)) {
            $status['tran_id'] = $overrides['transaction_id'];
            unset($overrides['transaction_id']);
        }
        if (array_key_exists('approval_code', $overrides)) {
            $data['apv'] = $overrides['approval_code'];
            unset($overrides['approval_code']);
        }
        if (array_key_exists('query_status_code', $overrides)) {
            $status['code'] = $overrides['query_status_code'];
            unset($overrides['query_status_code']);
        }

        Http::fake([
            'https://sandbox.example.invalid/payway/check-transaction-2' => Http::response([
                'data' => [...$data, ...$overrides],
                'status' => $status,
            ], 200),
        ]);
    }

    private function expiredDeadlineAttempt(): PaymentTransaction
    {
        $transaction = $this->createPaymentAttempt();
        $transaction->forceFill(['expires_at' => now()->subMinute()])->save();

        return $transaction->refresh();
    }

    private function fakePendingCheckAndClose(PaymentTransaction $transaction, string $closeCode = '00'): void
    {
        config(['payway.enabled' => true]);
        Http::fake([
            'https://sandbox.example.invalid/payway/check-transaction-2' => Http::response([
                'data' => [
                    'payment_status_code' => 2,
                    'payment_status' => 'PENDING',
                    'payment_amount' => 0,
                    'payment_currency' => '',
                    'apv' => '',
                ],
                'status' => ['code' => '00', 'message' => 'Success!', 'tran_id' => $transaction->merchant_tran_id],
            ], 200),
            'https://sandbox.example.invalid/payway/close-transaction' => Http::response([
                'status' => [
                    'code' => $closeCode,
                    'message' => $closeCode === '00' ? 'Success!' : 'Unable to close',
                    'tran_id' => $transaction->merchant_tran_id,
                ],
            ], 200),
        ]);
    }

    private function fakePendingCheckAndQr(PaymentTransaction $transaction): void
    {
        config(['payway.enabled' => true]);
        Http::fake([
            'https://sandbox.example.invalid/payway/check-transaction-2' => Http::response([
                'data' => ['payment_status_code' => 2, 'payment_status' => 'PENDING'],
                'status' => ['code' => '00', 'message' => 'Success!', 'tran_id' => $transaction->merchant_tran_id],
            ], 200),
            'https://sandbox.example.invalid/payway/generate-qr' => Http::response([
                'qrString' => 'fake-khqr-string',
                'qrImage' => 'data:image/png;base64,ZmFrZQ==',
                'abapay_deeplink' => 'abamobilebank://sandbox-test',
                'amount' => '25.00',
                'currency' => 'USD',
                'status' => ['code' => '0', 'message' => 'Success!'],
            ], 200),
        ]);
    }

    private function postSimulatorCallback(string $merchantTranId, array $payload)
    {
        return $this
            ->actingAs(User::factory()->create(['role' => 'admin']), 'sanctum')
            ->postJson("/api/admin/payment-gateway-simulator/payway/{$merchantTranId}", $payload);
    }
}
