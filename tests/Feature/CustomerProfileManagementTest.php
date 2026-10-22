<?php

namespace Tests\Feature;

use App\Models\Customer;
use App\Models\Order;
use App\Models\User;
use App\Services\CustomerProfileService;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Artisan;
use Illuminate\Support\Facades\Schema;
use Laravel\Sanctum\Sanctum;
use Tests\TestCase;

class CustomerProfileManagementTest extends TestCase
{
    protected function setUp(): void
    {
        parent::setUp();

        foreach (['activity_logs', 'customers', 'orders', 'users'] as $table) {
            Schema::dropIfExists($table);
        }

        Schema::create('users', function (Blueprint $table) {
            $table->boolean('is_active')->default(true);
            $table->id();
            $table->string('name');
            $table->string('email')->unique();
            $table->string('role')->default('user');
            $table->integer('reset_attempts')->default(0);
            $table->timestamp('reset_locked_until')->nullable();
            $table->timestamp('email_verified_at')->nullable();
            $table->string('password');
            $table->rememberToken();
            $table->timestamps();
        });

        Schema::create('customers', function (Blueprint $table) {
            $table->id();
            $table->foreignId('user_id')->unique()->constrained()->cascadeOnDelete();
            $table->string('phone')->nullable();
            $table->string('telegram_number')->nullable();
            $table->string('telegram_username')->nullable();
            $table->string('facebook_contact')->nullable();
            $table->string('province')->nullable();
            $table->string('district_khan')->nullable();
            $table->string('commune_sangkat')->nullable();
            $table->string('village')->nullable();
            $table->timestamps();
        });

        Schema::create('orders', function (Blueprint $table) {
            $table->id();
            $table->foreignId('user_id')->nullable()->constrained()->cascadeOnDelete();
            $table->string('customer_name');
            $table->string('customer_phone')->nullable();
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
            $table->timestamps();
        });

        Schema::create('activity_logs', function (Blueprint $table) {
            $table->id();
            $table->unsignedBigInteger('admin_id')->nullable();
            $table->unsignedBigInteger('target_user_id')->nullable();
            $table->string('action');
            $table->text('description')->nullable();
            $table->timestamps();
        });
    }

    public function test_registration_creates_customer_profile(): void
    {
        \Illuminate\Support\Facades\Mail::fake();
        (require database_path('migrations/2026_09_22_000000_create_registration_challenges_table.php'))->up();
        $response = $this->postJson('/api/register', [
            'name' => 'Customer One',
            'email' => 'customer-one@example.test',
            'password' => 'password',
            'password_confirmation' => 'password',
        ]);

        $response->assertStatus(202);
        $this->assertDatabaseCount('users', 0);
        $this->assertDatabaseCount('customers', 0);
        $mail = \Illuminate\Support\Facades\Mail::sent(\App\Mail\RegistrationVerification::class)->first();
        $this->postJson('/api/register/verify', [
            'challenge_token' => $response->json('challenge_token'),
            'code' => $mail->code,
        ])->assertCreated();

        $user = User::where('email', 'customer-one@example.test')->firstOrFail();

        $this->assertSame('customer', $user->role);
        $this->assertDatabaseHas('customers', [
            'user_id' => $user->id,
        ]);
        $this->assertDatabaseCount('customers', 1);
    }

    public function test_admin_created_customer_creates_customer_profile(): void
    {
        Sanctum::actingAs($this->createUser('admin'));

        $response = $this->postJson('/api/users', [
            'name' => 'Admin Created Customer',
            'email' => 'admin-created-customer@example.test',
            'password' => 'password',
            'role' => 'customer',
        ]);

        $response->assertCreated();

        $user = User::where('email', 'admin-created-customer@example.test')->firstOrFail();

        $this->assertDatabaseHas('customers', [
            'user_id' => $user->id,
        ]);
    }

    public function test_admin_and_staff_user_creation_does_not_create_customer_profile(): void
    {
        Sanctum::actingAs($this->createUser('admin'));

        $this->postJson('/api/users', [
            'name' => 'Staff User',
            'email' => 'staff-created@example.test',
            'password' => 'password',
            'role' => 'staff',
        ])->assertCreated();

        $this->postJson('/api/users', [
            'name' => 'Admin User',
            'email' => 'admin-created@example.test',
            'password' => 'password',
            'role' => 'admin',
        ])->assertCreated();

        $this->assertDatabaseCount('customers', 0);
    }

    public function test_existing_customer_profile_is_not_duplicated(): void
    {
        $user = $this->createUser('customer');
        Customer::create([
            'user_id' => $user->id,
            'phone' => '010111222',
        ]);

        $service = app(CustomerProfileService::class);
        $service->ensureProfileForUser($user);
        $service->ensureProfileForUser($user);

        $this->assertDatabaseCount('customers', 1);
        $this->assertDatabaseHas('customers', [
            'user_id' => $user->id,
            'phone' => '010111222',
        ]);
    }

    public function test_backfill_uses_latest_order_for_the_correct_user(): void
    {
        $target = $this->createUser('customer', 'target@example.test');
        $other = $this->createUser('customer', 'other@example.test');

        $this->createOrder($target, [
            'customer_phone' => '010000111',
            'telegram_number' => 'old-telegram',
            'province' => 'Old Province',
            'district_khan' => 'Old District',
            'created_at' => now()->subDays(2),
            'updated_at' => now()->subDays(2),
        ]);

        $this->createOrder($target, [
            'customer_phone' => '012345678',
            'telegram_number' => 'telegram-latest',
            'province' => 'Latest Province',
            'district_khan' => 'Latest District',
            'commune_sangkat' => 'Latest Commune',
            'village' => 'Latest Village',
            'address_detail' => 'Do not copy this address',
            'delivery_location' => 'Do not copy this delivery location',
            'delivery_note' => 'Do not copy this note',
            'shipping_method' => 'VET',
            'created_at' => now(),
            'updated_at' => now(),
        ]);

        $this->createOrder($other, [
            'customer_phone' => '099999999',
            'telegram_number' => 'other-telegram',
            'province' => 'Other Province',
            'created_at' => now()->addMinute(),
            'updated_at' => now()->addMinute(),
        ]);

        Artisan::call('customers:backfill-profiles');

        $this->assertDatabaseHas('customers', [
            'user_id' => $target->id,
            'phone' => '012345678',
            'telegram_number' => 'telegram-latest',
            'province' => 'Latest Province',
            'district_khan' => 'Latest District',
            'commune_sangkat' => 'Latest Commune',
            'village' => 'Latest Village',
        ]);

        $this->assertDatabaseHas('customers', [
            'user_id' => $other->id,
            'phone' => '099999999',
            'telegram_number' => 'other-telegram',
            'province' => 'Other Province',
        ]);
    }

    public function test_backfill_does_not_modify_orders(): void
    {
        $user = $this->createUser('customer');
        $order = $this->createOrder($user, [
            'customer_phone' => '010555666',
            'telegram_number' => 'telegram-order',
            'province' => 'Province A',
            'total_amount' => 123,
        ]);

        $snapshot = $order->fresh()->getAttributes();

        Artisan::call('customers:backfill-profiles');

        $this->assertSame($snapshot, $order->fresh()->getAttributes());
    }

    public function test_null_and_empty_order_profile_fields_remain_null(): void
    {
        $user = $this->createUser('customer');

        $this->createOrder($user, [
            'customer_phone' => '',
            'telegram_number' => null,
            'province' => '',
            'district_khan' => null,
            'commune_sangkat' => '',
            'village' => null,
        ]);

        Artisan::call('customers:backfill-profiles');

        $customer = Customer::where('user_id', $user->id)->firstOrFail();

        $this->assertNull($customer->phone);
        $this->assertNull($customer->telegram_number);
        $this->assertNull($customer->province);
        $this->assertNull($customer->district_khan);
        $this->assertNull($customer->commune_sangkat);
        $this->assertNull($customer->village);
    }

    public function test_backfill_does_not_invent_telegram_username_or_facebook_contact(): void
    {
        $user = $this->createUser('customer');

        $this->createOrder($user, [
            'customer_phone' => '010777888',
            'telegram_number' => 'telegram-number',
            'province' => 'Province B',
        ]);

        Artisan::call('customers:backfill-profiles');

        $customer = Customer::where('user_id', $user->id)->firstOrFail();

        $this->assertNull($customer->telegram_username);
        $this->assertNull($customer->facebook_contact);
    }

    private function createUser(string $role, string $email = null): User
    {
        return User::create([
            'name' => ucfirst($role) . ' Tester',
            'email' => $email ?: "{$role}-" . uniqid() . '@example.test',
            'password' => 'password',
            'role' => $role,
        ]);
    }

    /**
     * @param array<string, mixed> $overrides
     */
    private function createOrder(User $user, array $overrides = []): Order
    {
        $createdAt = $overrides['created_at'] ?? null;
        $updatedAt = $overrides['updated_at'] ?? null;
        unset($overrides['created_at'], $overrides['updated_at']);

        $order = Order::create([
            'user_id' => $user->id,
            'customer_name' => 'Snapshot Customer',
            'customer_phone' => '010000000',
            'customer_email' => 'snapshot@example.test',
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
            'subtotal_amount' => 0,
            'discount_amount' => 0,
            'total_amount' => 0,
            'status' => 'pending',
            ...$overrides,
        ]);

        if ($createdAt || $updatedAt) {
            $order->forceFill([
                'created_at' => $createdAt ?: $order->created_at,
                'updated_at' => $updatedAt ?: $order->updated_at,
            ])->save();
        }

        return $order;
    }
}
