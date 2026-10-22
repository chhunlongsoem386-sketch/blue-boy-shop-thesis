<?php

namespace Tests\Feature;

use App\Models\User;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Http;
use Illuminate\Support\Facades\Schema;
use Tests\TestCase;

class RecoverablePaymentTest extends TestCase
{
    protected function setUp(): void
    {
        parent::setUp();
        Schema::create('users', function (Blueprint $t) {
            $t->boolean('is_active')->default(true);
            $t->id(); $t->string('name'); $t->string('email'); $t->string('password');
            $t->string('role'); $t->timestamp('email_verified_at')->nullable(); $t->rememberToken(); $t->timestamps();
        });
        Schema::create('personal_access_tokens', function (Blueprint $t) {
            $t->id(); $t->morphs('tokenable'); $t->string('name'); $t->string('token', 64)->unique();
            $t->text('abilities')->nullable(); $t->timestamp('last_used_at')->nullable(); $t->timestamp('expires_at')->nullable(); $t->timestamps();
        });
        Schema::create('orders', function (Blueprint $t) {
            $t->id(); $t->unsignedBigInteger('user_id'); $t->string('status'); $t->string('order_type'); $t->string('payment_method'); $t->timestamps();
        });
        Schema::create('payment_transactions', function (Blueprint $t) {
            $t->id(); $t->unsignedBigInteger('order_id'); $t->string('merchant_tran_id'); $t->string('status');
            $t->string('provider'); $t->string('payment_method'); $t->decimal('amount', 10, 2); $t->string('currency');
            $t->timestamp('expires_at')->nullable(); $t->timestamp('closed_at')->nullable(); $t->text('request_payload')->nullable(); $t->timestamps();
        });
        Http::preventStrayRequests();
    }

    private function customer(string $role = 'customer'): User
    {
        return User::factory()->create(['role' => $role]);
    }

    private function order(User $user, array $fields = []): int
    {
        return DB::table('orders')->insertGetId(array_merge(['user_id' => $user->id, 'status' => 'pending', 'order_type' => 'online', 'payment_method' => 'ABA', 'created_at' => now(), 'updated_at' => now()], $fields));
    }

    private function attempt(int $order, array $fields = []): int
    {
        return DB::table('payment_transactions')->insertGetId(array_merge([
            'order_id' => $order, 'merchant_tran_id' => 'attempt-'.DB::table('payment_transactions')->count(),
            'status' => 'pending', 'provider' => 'aba_payway', 'payment_method' => 'ABA', 'amount' => '28.00', 'currency' => 'USD',
            'expires_at' => now()->subHour(), 'request_payload' => '{"secret":"hidden"}', 'created_at' => now(), 'updated_at' => now(),
        ], $fields));
    }

    private function bearer(User $user): string
    {
        return $user->createToken('test', ['*'], now()->addHour())->plainTextToken;
    }

    public function test_safe_response_and_no_writes_even_with_real_bearer_auth(): void
    {
        $user = $this->customer(); $order = $this->order($user); $this->attempt($order);
        $token = $this->bearer($user);
        DB::enableQueryLog(); DB::flushQueryLog();
        $response = $this->withToken($token)->getJson('/api/me/recoverable-payment');
        $response->assertOk()->assertExactJson(['recoverable_payment' => [
            'order_id' => $order, 'merchant_tran_id' => 'attempt-0', 'status' => 'pending', 'amount' => '28.00', 'currency' => 'USD',
            'closed_at' => null,
            'expires_at' => \Carbon\Carbon::parse(DB::table('payment_transactions')->value('expires_at'))->toJSON(),
        ]]);
        foreach (DB::getQueryLog() as $query) $this->assertMatchesRegularExpression('/^select\b/i', $query['query']);
        $this->assertNull(DB::table('personal_access_tokens')->value('last_used_at'));
        $this->assertSame('pending', DB::table('payment_transactions')->value('status'));
        Http::assertNothingSent();
    }

    public function test_ownership_and_no_result(): void
    {
        $owner = $this->customer(); $other = $this->customer(); $this->attempt($this->order($other));
        $this->withToken($this->bearer($owner))->getJson('/api/me/recoverable-payment?user_id='.$other->id.'&customer_id='.$other->id)
            ->assertOk()->assertExactJson(['recoverable_payment' => null]);
    }

    public function test_latest_attempt_then_global_latest_attempt_with_id_tiebreak(): void
    {
        $user = $this->customer(); $order = $this->order($user);
        $this->attempt($order, ['status' => 'expired', 'created_at' => now()->subDay()]);
        $this->attempt($order, ['merchant_tran_id' => 'latest-first-order']);
        $token = $this->bearer($user);
        $this->withToken($token)->getJson('/api/me/recoverable-payment')->assertJsonPath('recoverable_payment.merchant_tran_id', 'latest-first-order');
        $this->attempt($this->order($user), ['merchant_tran_id' => 'latest-second-order']);
        $this->withToken($token)->getJson('/api/me/recoverable-payment')->assertJsonPath('recoverable_payment.merchant_tran_id', 'latest-second-order');
    }

    public function test_approved_orders_and_superseded_pending_attempts_are_excluded(): void
    {
        $user = $this->customer(); $paid = $this->order($user);
        $this->attempt($paid, ['status' => 'approved']); $this->attempt($paid);
        $terminal = $this->order($user); $this->attempt($terminal); $this->attempt($terminal, ['status' => 'unknown']);
        foreach ([['status' => 'completed'], ['payment_method' => 'KHQR'], ['order_type' => 'walk_in']] as $fields) $this->attempt($this->order($user, $fields));
        $this->withToken($this->bearer($user))->getJson('/api/me/recoverable-payment')->assertExactJson(['recoverable_payment' => null]);
    }

    public function test_staff_rejected(): void
    {
        $this->withToken($this->bearer($this->customer('staff')))->getJson('/api/me/recoverable-payment')->assertForbidden();
    }

    public function test_admin_rejected(): void
    {
        $this->withToken($this->bearer($this->customer('admin')))->getJson('/api/me/recoverable-payment')->assertForbidden();
    }

    public function test_unauthenticated_rejected(): void
    {
        $this->getJson('/api/me/recoverable-payment')->assertUnauthorized();
    }

    public function test_newer_expired_attempt_wins_and_pending_can_win_when_newer(): void
    {
        $user = $this->customer();
        $old = $this->order($user); $new = $this->order($user);
        $this->attempt($old, ['created_at' => now()->subDay()]);
        $this->attempt($new, ['status' => 'expired', 'merchant_tran_id' => 'new-expired', 'closed_at' => now()]);
        $token = $this->bearer($user);
        $this->withToken($token)->getJson('/api/me/recoverable-payment')->assertOk()
            ->assertJsonPath('recoverable_payment.order_id', $new)
            ->assertJsonPath('recoverable_payment.merchant_tran_id', 'new-expired')
            ->assertJsonPath('recoverable_payment.status', 'expired');
        $this->attempt($new, ['merchant_tran_id' => 'new-pending']);
        $this->withToken($token)->getJson('/api/me/recoverable-payment')
            ->assertJsonPath('recoverable_payment.merchant_tran_id', 'new-pending');
    }

    public function test_latest_terminal_attempt_is_returned_instead_of_old_pending(): void
    {
        $user = $this->customer(); $order = $this->order($user);
        $this->attempt($order);
        $this->attempt($order, ['status' => 'failed', 'merchant_tran_id' => 'latest-failed']);
        $this->withToken($this->bearer($user))->getJson('/api/me/recoverable-payment')
            ->assertJsonPath('recoverable_payment.merchant_tran_id', 'latest-failed')
            ->assertJsonPath('recoverable_payment.status', 'failed');
    }
}
