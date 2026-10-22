<?php

namespace Tests\Feature;

use App\Models\Category;
use App\Models\Order;
use App\Models\Product;
use App\Models\ProductVariant;
use App\Models\StockMovement;
use App\Models\User;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;
use Laravel\Sanctum\Sanctum;
use Tests\TestCase;

class StockMovementApiTest extends TestCase
{
    protected function setUp(): void
    {
        parent::setUp();

        foreach (['stock_movements', 'orders', 'product_variants', 'products', 'categories', 'users'] as $table) {
            Schema::dropIfExists($table);
        }

        Schema::create('users', function (Blueprint $table) {
            $table->boolean('is_active')->default(true);
            $table->id();
            $table->string('name');
            $table->string('email')->unique();
            $table->timestamp('email_verified_at')->nullable();
            $table->string('role')->default('user');
            $table->string('password');
            $table->rememberToken();
            $table->timestamps();
        });

        Schema::create('categories', function (Blueprint $table) {
            $table->id();
            $table->string('name');
            $table->softDeletes();
            $table->timestamps();
        });

        Schema::create('products', function (Blueprint $table) {
            $table->id();
            $table->foreignId('category_id')->constrained()->cascadeOnDelete();
            $table->string('name');
            $table->string('product_code')->nullable();
            $table->decimal('selling_price', 10, 2)->nullable();
            $table->decimal('original_price', 10, 2)->nullable();
            $table->decimal('purchase_cost', 10, 2)->nullable();
            $table->integer('stock')->default(0);
            $table->softDeletes();
            $table->timestamps();
        });

        Schema::create('orders', function (Blueprint $table) {
            $table->id();
            $table->foreignId('user_id')->nullable()->constrained()->cascadeOnDelete();
            $table->string('customer_name');
            $table->string('customer_phone');
            $table->decimal('total_amount', 10, 2);
            $table->string('status')->default('pending');
            $table->timestamps();
        });

        Schema::create('product_variants', function (Blueprint $table) {
            $table->id();
            $table->foreignId('product_id')->constrained()->cascadeOnDelete();
            $table->string('variant_sku')->nullable();
            $table->string('color', 100)->nullable();
            $table->string('size', 100)->nullable();
            $table->string('size_type', 50)->nullable();
            $table->decimal('purchase_cost', 10, 2)->nullable();
            $table->decimal('selling_price', 10, 2)->nullable();
            $table->decimal('original_price', 10, 2)->nullable();
            $table->integer('stock_quantity')->default(0);
            $table->integer('low_stock_threshold')->nullable();
            $table->boolean('is_active')->default(true);
            $table->integer('sort_order')->default(0);
            $table->timestamps();
        });

        Schema::create('stock_movements', function (Blueprint $table) {
            $table->id();
            $table->foreignId('product_id')->constrained()->cascadeOnDelete();
            $table->foreignId('product_variant_id')->nullable()->constrained('product_variants')->nullOnDelete();
            $table->foreignId('user_id')->nullable()->constrained()->nullOnDelete();
            $table->foreignId('order_id')->nullable()->constrained()->nullOnDelete();
            $table->string('type');
            $table->integer('quantity_change');
            $table->integer('stock_before');
            $table->integer('stock_after');
            $table->decimal('purchase_cost', 10, 2)->nullable();
            $table->text('note')->nullable();
            $table->timestamps();
        });
    }

    public function test_admin_can_read_stock_movements_with_related_fields(): void
    {
        [$admin, $product, $order] = $this->createStockMovementContext();

        $movement = StockMovement::create([
            'product_id' => $product->id,
            'user_id' => $admin->id,
            'order_id' => $order->id,
            'type' => 'sale',
            'quantity_change' => -2,
            'stock_before' => 30,
            'stock_after' => 28,
            'purchase_cost' => 5,
            'note' => 'Stock deducted for order',
        ]);

        Sanctum::actingAs($admin);

        $response = $this->getJson('/api/admin/stock-movements');

        $response->assertOk()
            ->assertJsonPath('0.id', $movement->id)
            ->assertJsonPath('0.product_id', $product->id)
            ->assertJsonPath('0.product_variant_id', null)
            ->assertJsonPath('0.variant', null)
            ->assertJsonPath('0.product_name', 'Milton Black Loafers')
            ->assertJsonPath('0.product_sku', 'MIL-BLK-001')
            ->assertJsonPath('0.user_id', $admin->id)
            ->assertJsonPath('0.user_name', $admin->name)
            ->assertJsonPath('0.user_role', 'admin')
            ->assertJsonPath('0.order_id', $order->id)
            ->assertJsonPath('0.type', 'sale')
            ->assertJsonPath('0.quantity_change', -2)
            ->assertJsonPath('0.purchase_cost', '5.00');
    }

    public function test_actor_role_is_current_and_missing_or_deleted_actors_are_nullable(): void
    {
        [$admin, $product] = $this->createStockMovementContext();
        $actor = User::create([
            'name' => 'Stock Recorder', 'email' => 'recorder@example.test',
            'password' => 'password', 'role' => 'admin',
        ]);
        $movement = StockMovement::create([
            'product_id' => $product->id, 'user_id' => $actor->id,
            'type' => 'add_stock', 'quantity_change' => 5,
            'stock_before' => 0, 'stock_after' => 5,
        ]);
        Sanctum::actingAs($admin);
        $actor->update(['role' => 'staff']);
        $this->getJson('/api/admin/stock-movements')->assertOk()
            ->assertJsonPath('0.user_id', $actor->id)
            ->assertJsonPath('0.user_name', 'Stock Recorder')
            ->assertJsonPath('0.user_role', 'staff');

        $actor->delete();
        $this->getJson('/api/admin/stock-movements')->assertOk()
            ->assertJsonPath('0.id', $movement->id)
            ->assertJsonPath('0.user_id', null)
            ->assertJsonPath('0.user_name', null)
            ->assertJsonPath('0.user_role', null);

        StockMovement::create([
            'product_id' => $product->id, 'user_id' => null,
            'type' => 'initial_stock', 'quantity_change' => 1,
            'stock_before' => 0, 'stock_after' => 1,
        ]);
        $response = $this->getJson('/api/admin/stock-movements')->assertOk()->assertJsonCount(2);
        foreach ($response->json() as $row) {
            $this->assertNull($row['user_id']);
            $this->assertNull($row['user_name']);
            $this->assertNull($row['user_role']);
        }
    }

    public function test_unauthenticated_and_non_admin_users_cannot_access_stock_movements(): void
    {
        $this->getJson('/api/admin/stock-movements')->assertUnauthorized();

        $customer = User::create([
            'name' => 'Customer Tester',
            'email' => 'customer@example.test',
            'password' => 'password',
            'role' => 'customer',
        ]);

        Sanctum::actingAs($customer);

        $this->getJson('/api/admin/stock-movements')->assertForbidden();

        $customer->update(['role' => 'staff']);
        Sanctum::actingAs($customer);
        $this->getJson('/api/admin/stock-movements')->assertForbidden();
    }

    public function test_stock_movement_search_and_type_filters_work(): void
    {
        [$admin, $product] = $this->createStockMovementContext();
        $otherProduct = $this->createProduct('Canvas Sneaker', 'CAN-SNK-001');

        StockMovement::create([
            'product_id' => $product->id,
            'user_id' => $admin->id,
            'type' => 'add_stock',
            'quantity_change' => 5,
            'stock_before' => 10,
            'stock_after' => 15,
            'purchase_cost' => 5,
        ]);
        StockMovement::create([
            'product_id' => $otherProduct->id,
            'user_id' => $admin->id,
            'type' => 'sale',
            'quantity_change' => -1,
            'stock_before' => 8,
            'stock_after' => 7,
            'purchase_cost' => 4,
        ]);

        Sanctum::actingAs($admin);

        $response = $this->getJson('/api/admin/stock-movements?search=Milton&type=add_stock');

        $response->assertOk()
            ->assertJsonCount(1)
            ->assertJsonPath('0.product_name', 'Milton Black Loafers')
            ->assertJsonPath('0.type', 'add_stock');
    }

    public function test_null_purchase_cost_is_returned_as_null(): void
    {
        [$admin, $product] = $this->createStockMovementContext();

        StockMovement::create([
            'product_id' => $product->id,
            'user_id' => $admin->id,
            'type' => 'initial_stock',
            'quantity_change' => 3,
            'stock_before' => 0,
            'stock_after' => 3,
            'purchase_cost' => null,
        ]);

        Sanctum::actingAs($admin);

        $response = $this->getJson('/api/admin/stock-movements');

        $response->assertOk()
            ->assertJsonPath('0.purchase_cost', null);
    }

    public function test_stock_movements_return_variant_information_when_available(): void
    {
        [$admin, $product] = $this->createStockMovementContext();

        $variant = ProductVariant::create([
            'product_id' => $product->id,
            'variant_sku' => 'MIL-BLK-001-42',
            'color' => 'Black',
            'size' => '42',
            'size_type' => 'shoe',
            'stock_quantity' => 8,
            'is_active' => true,
            'sort_order' => 0,
        ]);

        StockMovement::create([
            'product_id' => $product->id,
            'product_variant_id' => $variant->id,
            'user_id' => $admin->id,
            'type' => 'add_stock',
            'quantity_change' => 3,
            'stock_before' => 5,
            'stock_after' => 8,
            'purchase_cost' => 5,
        ]);

        Sanctum::actingAs($admin);

        $response = $this->getJson('/api/admin/stock-movements');

        $response->assertOk()
            ->assertJsonPath('0.product_variant_id', $variant->id)
            ->assertJsonPath('0.variant.id', $variant->id)
            ->assertJsonPath('0.variant.variant_sku', 'MIL-BLK-001-42')
            ->assertJsonPath('0.variant.color', 'Black')
            ->assertJsonPath('0.variant.size', '42')
            ->assertJsonPath('0.variant.size_type', 'shoe');
    }

    public function test_reading_stock_movements_does_not_create_or_modify_records(): void
    {
        [$admin, $product] = $this->createStockMovementContext();

        StockMovement::create([
            'product_id' => $product->id,
            'user_id' => $admin->id,
            'type' => 'add_stock',
            'quantity_change' => 5,
            'stock_before' => 10,
            'stock_after' => 15,
            'purchase_cost' => 5,
        ]);

        Sanctum::actingAs($admin);

        $this->getJson('/api/admin/stock-movements')->assertOk();

        $this->assertDatabaseCount('stock_movements', 1);
        $this->assertSame(20, (int) $product->refresh()->stock);
    }

    private function createStockMovementContext(): array
    {
        $admin = User::create([
            'name' => 'Admin Tester',
            'email' => 'admin-' . uniqid() . '@example.test',
            'password' => 'password',
            'role' => 'admin',
        ]);
        $product = $this->createProduct('Milton Black Loafers', 'MIL-BLK-001');
        $order = Order::create([
            'user_id' => $admin->id,
            'customer_name' => 'Customer Tester',
            'customer_phone' => '012345678',
            'total_amount' => 25,
            'status' => 'completed',
        ]);

        return [$admin, $product, $order];
    }

    private function createProduct(string $name, string $productCode): Product
    {
        $category = Category::firstOrCreate(['name' => 'Shoes']);

        return Product::create([
            'category_id' => $category->id,
            'name' => $name,
            'product_code' => $productCode,
            'selling_price' => 12.50,
            'original_price' => 15,
            'purchase_cost' => 5,
            'stock' => 20,
        ]);
    }
}
