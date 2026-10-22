<?php

namespace Tests\Feature;

use App\Models\Order;
use App\Models\PaymentTransaction;
use App\Models\User;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Http;
use Illuminate\Support\Facades\Schema;
use Laravel\Sanctum\Sanctum;
use Tests\TestCase;

class AdminPaymentsTest extends TestCase
{
    protected function setUp(): void
    {
        parent::setUp();

        Http::fake();
        Http::preventStrayRequests();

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

    private function login(string $role = 'admin'): User
    {
        $user = User::create(['name' => 'Reviewer', 'email' => uniqid().'@example.test', 'password' => 'test-password', 'role' => $role]);
        Sanctum::actingAs($user);

        return $user;
    }

    private function payment(string $status = 'pending', ?Order $order = null): PaymentTransaction
    {
        $order ??= Order::create(['customer_name' => 'Alice', 'customer_email' => 'alice@example.test', 'customer_phone' => '012345678', 'order_type' => 'online', 'payment_method' => 'ABA', 'total_amount' => 28, 'status' => 'pending']);

        return PaymentTransaction::create(['order_id' => $order->id, 'provider' => 'aba_payway', 'payment_method' => 'ABA', 'merchant_tran_id' => 'BBS-'.uniqid(), 'amount' => 28, 'currency' => 'USD', 'status' => $status]);
    }

    public function test_endpoints_are_admin_only(): void
    {
        $payment = $this->payment();
        foreach (['/api/admin/payments', '/api/admin/payments/'.$payment->id] as $url) {
            $this->getJson($url)->assertUnauthorized();
        }
        foreach (['staff', 'customer'] as $role) {
            $this->login($role);
            foreach (['/api/admin/payments', '/api/admin/payments/'.$payment->id] as $url) {
                $this->getJson($url)->assertForbidden();
            }
        }
        $this->login();
        $this->getJson('/api/admin/payments')->assertOk();
        $this->getJson('/api/admin/payments/'.$payment->id)->assertOk();
        $this->getJson('/api/admin/payments/999999')->assertNotFound();
    }

    public function test_pagination_order_and_filtered_metrics_are_exact(): void
    {
        $this->login();
        $this->getJson('/api/admin/payments')->assertJsonPath('summary.total_attempts', 0)->assertJsonPath('meta.last_page', 1);
        $last = null;
        foreach (['approved', 'pending', 'processing', 'failed', 'declined', 'cancelled', 'expired'] as $status) {
            $last = $this->payment($status);
        }
        for ($i = 0; $i < 10; $i++) {
            $last = $this->payment();
        }
        PaymentTransaction::query()->update(['created_at' => '2026-10-20 10:00:00']);
        $this->getJson('/api/admin/payments')->assertOk()->assertJsonCount(15, 'data')->assertJsonPath('data.0.id', $last->id)
            ->assertJsonPath('meta.total', 17)->assertJsonPath('meta.last_page', 2)
            ->assertJsonPath('summary', ['total_attempts' => 17, 'approved' => 1, 'pending_processing' => 12, 'failed' => 1]);
        $this->getJson('/api/admin/payments?page=2')->assertJsonCount(2, 'data');
        foreach (['approved', 'pending', 'processing', 'failed', 'declined', 'cancelled', 'expired'] as $status) {
            $response = $this->getJson('/api/admin/payments?status='.$status)->assertOk();
            foreach ($response->json('data') as $row) {
                $this->assertSame($status, $row['status']);
            }
            $this->assertEquals($response->json('meta.total'), $response->json('summary.total_attempts'));
        }
    }

    public function test_search_review_method_provider_and_dates(): void
    {
        $admin = $this->login();
        $a = $this->payment();
        $a->order->update(['is_checked' => true, 'checked_by' => $admin->id, 'checked_at' => now()]);
        $a->forceFill(['gateway_reference' => 'REFERENCE-ALPHA', 'created_at' => '2026-10-02 12:00:00'])->save();
        $b = $this->payment();
        $b->order->update(['customer_name' => 'Bob', 'customer_email' => 'bob@example.test', 'customer_phone' => '099999']);
        $b->forceFill(['created_at' => '2026-10-03 12:00:00'])->save();
        foreach ([$a->merchant_tran_id, 'REFERENCE-ALPHA', '#'.$a->order_id, 'Alice', 'alice@example.test', '012345678'] as $search) {
            $this->getJson('/api/admin/payments?'.http_build_query(['search' => $search]))->assertJsonCount(1, 'data')->assertJsonPath('data.0.id', $a->id);
        }
        foreach (['order_verification=checked', 'date_from=2026-10-02&date_to=2026-10-02', 'date_to=2026-10-02'] as $filter) {
            $this->getJson('/api/admin/payments?'.$filter)->assertOk()->assertJsonCount(1, 'data')->assertJsonPath('data.0.id', $a->id);
        }
        $this->getJson('/api/admin/payments?order_verification=not_checked')->assertJsonPath('data.0.id', $b->id);
        $this->getJson('/api/admin/payments?payment_method=ABA&provider=aba_payway')->assertJsonCount(2, 'data');
        $this->getJson('/api/admin/payments?payment_method=KHQR')->assertJsonCount(0, 'data');
        foreach (['status=refunded', 'page=0', 'provider=unknown', 'order_verification=verified', 'date_from=bad', 'date_from=2026-10-03&date_to=2026-10-01'] as $invalid) {
            $this->getJson('/api/admin/payments?'.$invalid)->assertUnprocessable();
        }
    }

    public function test_reviewer_roles_come_from_the_reviewer_for_list_and_detail(): void
    {
        $admin = $this->login();

        foreach (['admin', 'staff', 'customer', 'user'] as $role) {
            $reviewer = User::create([
                'name' => ucfirst($role).' Order Reviewer',
                'email' => $role.'-reviewer@example.test',
                'password' => 'reviewer-password',
                'role' => $role,
            ]);
            $this->assertNotSame($admin->id, $reviewer->id);
            $payment = $this->payment();
            $payment->order->update(['is_checked' => true, 'checked_by' => $reviewer->id, 'checked_at' => now()]);
            $expected = ['name' => $reviewer->name, 'role' => $role];

            $this->getJson('/api/admin/payments/'.$payment->id)->assertOk()
                ->assertJsonPath('data.order.checked_by', $expected);
            $this->getJson('/api/admin/payments?'.http_build_query(['search' => $payment->merchant_tran_id]))->assertOk()
                ->assertJsonCount(1, 'data')
                ->assertJsonPath('data.0.order.checked_by', $expected);
        }

        Http::assertNothingSent();
    }

    public function test_missing_and_deleted_reviewers_are_null_for_list_and_detail(): void
    {
        $this->login();
        $unchecked = $this->payment();
        $checkedWithoutReviewer = $this->payment();
        $checkedWithoutReviewer->order->update(['is_checked' => true, 'checked_at' => now()]);
        $reviewer = User::create([
            'name' => 'Deleted Reviewer',
            'email' => 'deleted-reviewer@example.test',
            'password' => 'reviewer-password',
            'role' => 'staff',
        ]);
        $checkedByDeletedReviewer = $this->payment();
        $checkedByDeletedReviewer->order->update(['is_checked' => true, 'checked_by' => $reviewer->id, 'checked_at' => now()]);
        $reviewer->delete();

        foreach ([$unchecked, $checkedWithoutReviewer, $checkedByDeletedReviewer] as $payment) {
            $this->getJson('/api/admin/payments/'.$payment->id)->assertOk()
                ->assertJsonPath('data.order.checked_by', null);
            $this->getJson('/api/admin/payments?'.http_build_query(['search' => $payment->merchant_tran_id]))->assertOk()
                ->assertJsonCount(1, 'data')
                ->assertJsonPath('data.0.order.checked_by', null);
        }

        $this->assertTrue($checkedByDeletedReviewer->order->fresh()->is_checked);
        Http::assertNothingSent();
    }

    public function test_detail_whitelist_related_attempts_and_no_writes_or_http(): void
    {
        $admin = $this->login();
        $payment = $this->payment('failed');
        $payment->order->update(['is_checked' => true, 'checked_by' => $admin->id, 'checked_at' => now()]);
        $other = $this->payment('expired', $payment->order);
        $unrelated = $this->payment();
        $payment->update(['failure_code' => '21', 'failure_message' => 'End of API lifetime.',
            'request_payload' => ['secret' => 'SENSITIVE_REQUEST'], 'callback_payload' => ['hash' => 'SENSITIVE_CALLBACK'], 'approval_code' => 'SENSITIVE_APPROVAL',
            'response_payload' => ['http_status' => 403, 'error_code' => '21', 'message' => 'End of API lifetime.', 'hash' => 'SENSITIVE_HASH', 'qr_image' => 'SENSITIVE_QR']]);
        $before = [];
        foreach (['payment_transactions', 'orders', 'users'] as $table) {
            $before[$table] = DB::table($table)->orderBy('id')->get()->toJson();
        }
        DB::enableQueryLog();
        $response = $this->getJson('/api/admin/payments/'.$payment->id)->assertOk()
            ->assertJsonPath('data.order.checked_by', ['name' => 'Reviewer', 'role' => 'admin'])
            ->assertJsonPath('data.gateway_result.http_status', 403)->assertJsonPath('data.gateway_result.message', 'End of API lifetime.')
            ->assertJsonCount(1, 'data.other_attempts')->assertJsonPath('data.other_attempts.0.merchant_tran_id', $other->merchant_tran_id);
        $this->assertStringNotContainsString($unrelated->merchant_tran_id, $response->getContent());
        $list = $this->getJson('/api/admin/payments')->assertOk();
        foreach ([$response, $list] as $result) {
            foreach (['request_payload', 'response_payload', 'callback_payload', 'approval_code', 'password', 'remember_token', $admin->email, 'SENSITIVE_'] as $field) {
                $this->assertStringNotContainsString($field, $result->getContent());
            }
        }
        foreach ($before as $table => $rows) {
            $this->assertSame($rows, DB::table($table)->orderBy('id')->get()->toJson());
        }
        foreach (DB::getQueryLog() as $query) {
            $this->assertDoesNotMatchRegularExpression('/^\s*(insert|update|delete|alter|drop)/i', $query['query']);
        }
        DB::disableQueryLog();
        Http::assertNothingSent();
        $payment->update(['failure_message' => 'https://secret.example/?api_key=SECRET', 'response_payload' => ['message' => 'password=SECRET', 'error_code' => 'SECRET']]);
        $this->getJson('/api/admin/payments/'.$payment->id)->assertJsonPath('data.failure_message', null)->assertDontSee('SECRET');
    }
}
