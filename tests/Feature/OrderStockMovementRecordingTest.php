<?php

namespace Tests\Feature;

use App\Models\Category;
use App\Models\Order;
use App\Models\OrderItem;
use App\Models\Product;
use App\Models\ProductVariant;
use App\Models\User;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;
use Laravel\Sanctum\Sanctum;
use Tests\TestCase;

class OrderStockMovementRecordingTest extends TestCase
{
    protected function setUp(): void
    {
        parent::setUp();

        foreach (['stock_movements', 'activity_logs', 'order_items', 'orders', 'product_variants', 'products', 'categories', 'users'] as $table) {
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
            $table->text('description')->nullable();
            $table->string('image')->nullable();
            $table->softDeletes();
            $table->timestamps();
        });

        Schema::create('products', function (Blueprint $table) {
            $table->id();
            $table->foreignId('category_id')->constrained()->cascadeOnDelete();
            $table->string('name');
            $table->text('description')->nullable();
            $table->text('overview')->nullable();
            $table->string('product_code')->nullable();
            $table->decimal('selling_price', 10, 2)->nullable();
            $table->decimal('original_price', 10, 2)->nullable();
            $table->decimal('purchase_cost', 10, 2)->nullable();
            $table->integer('stock')->default(0);
            $table->boolean('is_active')->default(true);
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
            $table->boolean('is_checked')->default(false);
            $table->timestamp('checked_at')->nullable();
            $table->foreignId('checked_by')->nullable()->constrained('users')->nullOnDelete();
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

        Schema::create('order_items', function (Blueprint $table) {
            $table->id();
            $table->foreignId('order_id')->constrained()->cascadeOnDelete();
            $table->foreignId('product_id')->constrained()->cascadeOnDelete();
            $table->foreignId('product_variant_id')->nullable()->constrained('product_variants')->nullOnDelete();
            $table->string('product_name')->nullable();
            $table->string('product_code')->nullable();
            $table->integer('quantity');
            $table->string('selected_color')->nullable();
            $table->string('selected_size')->nullable();
            $table->decimal('price', 10, 2);
            $table->decimal('selling_price', 10, 2)->nullable();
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

    public function test_checkout_keeps_address_snapshots_independent_of_saved_address_changes(): void
    {
        $this->assertSame('sqlite', config('database.default'));
        $this->assertSame(':memory:', config('database.connections.sqlite.database'));
        \Illuminate\Support\Facades\Http::preventStrayRequests();
        Schema::table('orders', function (Blueprint $table) {
            foreach (['order_type','customer_email','telegram_number','address_detail','province','district_khan','commune_sangkat','village','delivery_note','delivery_location','shipping_method','locale','payment_method'] as $field) $table->string($field)->nullable();
            foreach (['shipping_fee','subtotal_amount','discount_amount'] as $field) $table->decimal($field,10,2)->default(0);
        });
        Schema::table('order_items', function (Blueprint $table) { $table->decimal('original_unit_price',10,2)->nullable(); $table->decimal('line_discount_amount',10,2)->default(0); });
        Schema::create('customers', function (Blueprint $table) { $table->id(); $table->foreignId('user_id')->unique()->constrained(); $table->timestamps(); });
        (require database_path('migrations/2026_09_22_000003_create_customer_addresses_table.php'))->up();
        $user=User::factory()->create(['role'=>'customer']); Sanctum::actingAs($user);
        $address=['label'=>'Home','recipient_name'=>'Saved Recipient','phone'=>'+85512345678','province_code'=>'01','district_code'=>'0102','commune_code'=>'010201','village_code'=>'01020101','address_detail'=>'Saved detail'];
        $id=$this->postJson('/api/me/addresses',$address)->assertCreated()->json('addresses.0.id');
        $category=Category::create(['name'=>'Clothes']);
        $product=Product::create(['category_id'=>$category->id,'name'=>'Test product','selling_price'=>26,'stock'=>10,'is_active'=>true]);
        Order::create(['user_id'=>$user->id,'customer_name'=>'Previous','customer_phone'=>'012345678','total_amount'=>26,'status'=>'completed']);
        $snapshots=[];
        foreach (['VET'=>'KHQR','J&T Express'=>'ACLEDA'] as $carrier=>$payment) {
            $payload=['customer_name'=>'Order Recipient','customer_email'=>$user->email,'customer_phone'=>'012345678','telegram_number'=>'Order contact','province'=>'ខេត្តបន្ទាយមានជ័យ','district_khan'=>'Order district','commune_sangkat'=>'Order commune','village'=>'Order village','address_detail'=>'Edited for this order','delivery_location'=>'Carrier branch','delivery_note'=>'Order note','shipping_method'=>$carrier,'payment_method'=>$payment,'locale'=>'KH','cart'=>[['id'=>$product->id,'quantity'=>1]]];
            $response=$this->postJson('/api/checkout',$payload)->assertCreated()->assertJsonPath('order.discount_amount','2.00')->assertJsonPath('order.shipping_fee','2.00');
            $order=Order::findOrFail($response->json('order.id'));
            foreach (array_diff_key($payload,['cart'=>true]) as $field=>$value) $this->assertSame($value,$order->$field);
            $snapshots[$order->id]=$order->getAttributes();
        }
        $this->assertDatabaseHas('customer_addresses',['id'=>$id,'recipient_name'=>'Saved Recipient','address_detail'=>'Saved detail']);
        $this->patchJson("/api/me/addresses/$id",array_replace($address,['address_detail'=>'Later edit']))->assertOk();
        $this->postJson('/api/me/addresses',array_replace($address,['label'=>'Work']))->assertCreated();
        $other=\App\Models\CustomerAddress::max('id');
        $this->postJson("/api/me/addresses/$other/default")->assertOk();
        $this->deleteJson("/api/me/addresses/$id")->assertOk();
        foreach ($snapshots as $orderId=>$snapshot) $this->assertSame($snapshot,Order::findOrFail($orderId)->getAttributes());
    }

    public function test_pending_to_completed_deducts_stock_and_records_sale_movement(): void
    {
        [$admin, $order, $product] = $this->createOrderWithProduct('pending', 30, 2);

        Sanctum::actingAs($admin);

        $response = $this->putJson("/api/orders/{$order->id}/status", [
            'status' => 'completed',
        ]);

        $response->assertOk();

        $this->assertSame(28, (int) $product->refresh()->stock);
        $this->assertDatabaseHas('stock_movements', [
            'product_id' => $product->id,
            'user_id' => $admin->id,
            'order_id' => $order->id,
            'type' => 'sale',
            'quantity_change' => -2,
            'stock_before' => 30,
            'stock_after' => 28,
            'purchase_cost' => 5,
        ]);
    }

    public function test_completed_to_cancelled_restores_stock_and_records_restore_movement(): void
    {
        [$admin, $order, $product] = $this->createOrderWithProduct('completed', 28, 2);

        Sanctum::actingAs($admin);

        $response = $this->putJson("/api/orders/{$order->id}/status", [
            'status' => 'cancelled',
        ]);

        $response->assertOk();

        $this->assertSame(30, (int) $product->refresh()->stock);
        $this->assertDatabaseHas('stock_movements', [
            'product_id' => $product->id,
            'user_id' => $admin->id,
            'order_id' => $order->id,
            'type' => 'restore',
            'quantity_change' => 2,
            'stock_before' => 28,
            'stock_after' => 30,
        ]);
    }

    public function test_completed_to_pending_restores_stock_and_records_restore_movement(): void
    {
        [$admin, $order, $product] = $this->createOrderWithProduct('completed', 28, 2);

        Sanctum::actingAs($admin);

        $response = $this->putJson("/api/orders/{$order->id}/status", [
            'status' => 'pending',
        ]);

        $response->assertOk();

        $this->assertSame(30, (int) $product->refresh()->stock);
        $this->assertDatabaseHas('stock_movements', [
            'product_id' => $product->id,
            'order_id' => $order->id,
            'type' => 'restore',
            'quantity_change' => 2,
            'stock_before' => 28,
            'stock_after' => 30,
        ]);
    }

    public function test_pending_to_cancelled_does_not_record_stock_movement(): void
    {
        [$admin, $order, $product] = $this->createOrderWithProduct('pending', 30, 2);

        Sanctum::actingAs($admin);

        $response = $this->putJson("/api/orders/{$order->id}/status", [
            'status' => 'cancelled',
        ]);

        $response->assertOk();

        $this->assertSame(30, (int) $product->refresh()->stock);
        $this->assertDatabaseCount('stock_movements', 0);
    }

    public function test_same_status_update_does_not_record_duplicate_stock_movement(): void
    {
        [$admin, $order, $product] = $this->createOrderWithProduct('completed', 28, 2);

        Sanctum::actingAs($admin);

        $response = $this->putJson("/api/orders/{$order->id}/status", [
            'status' => 'completed',
        ]);

        $response->assertOk();

        $this->assertSame(28, (int) $product->refresh()->stock);
        $this->assertDatabaseCount('stock_movements', 0);
    }

    public function test_multiple_order_items_record_one_sale_movement_per_item(): void
    {
        $admin = $this->createAdmin();
        $customer = $this->createCustomer();
        $category = Category::create(['name' => 'Shoes']);
        $productA = $this->createProduct($category, 'Product A', 30, 5);
        $productB = $this->createProduct($category, 'Product B', 12, 3.25);
        $order = $this->createOrder($customer, 'pending');

        $this->createOrderItem($order, $productA, 2);
        $this->createOrderItem($order, $productB, 3);

        Sanctum::actingAs($admin);

        $response = $this->putJson("/api/orders/{$order->id}/status", [
            'status' => 'completed',
        ]);

        $response->assertOk();

        $this->assertSame(28, (int) $productA->refresh()->stock);
        $this->assertSame(9, (int) $productB->refresh()->stock);
        $this->assertDatabaseCount('stock_movements', 2);
        $this->assertDatabaseHas('stock_movements', [
            'product_id' => $productA->id,
            'order_id' => $order->id,
            'type' => 'sale',
            'quantity_change' => -2,
            'stock_before' => 30,
            'stock_after' => 28,
            'purchase_cost' => 5,
        ]);
        $this->assertDatabaseHas('stock_movements', [
            'product_id' => $productB->id,
            'order_id' => $order->id,
            'type' => 'sale',
            'quantity_change' => -3,
            'stock_before' => 12,
            'stock_after' => 9,
            'purchase_cost' => 3.25,
        ]);
    }

    public function test_stock_and_order_status_roll_back_if_stock_movement_recording_fails(): void
    {
        [$admin, $order, $product] = $this->createOrderWithProduct('pending', 30, 2);

        Schema::dropIfExists('stock_movements');
        Sanctum::actingAs($admin);

        $response = $this->putJson("/api/orders/{$order->id}/status", [
            'status' => 'completed',
        ]);

        $response->assertStatus(422);

        $this->assertSame(30, (int) $product->refresh()->stock);
        $this->assertSame('pending', $order->refresh()->status);
    }

    public function test_sale_movement_uses_purchase_cost_not_original_price(): void
    {
        [$admin, $order, $product] = $this->createOrderWithProduct(
            status: 'pending',
            stock: 30,
            quantity: 2,
            purchaseCost: 4.25,
            originalPrice: 99.99
        );

        Sanctum::actingAs($admin);

        $response = $this->putJson("/api/orders/{$order->id}/status", [
            'status' => 'completed',
        ]);

        $response->assertOk();

        $this->assertDatabaseHas('stock_movements', [
            'product_id' => $product->id,
            'order_id' => $order->id,
            'type' => 'sale',
            'purchase_cost' => 4.25,
        ]);
    }

    public function test_variant_order_completion_deducts_variant_stock_syncs_product_and_records_variant_sale(): void
    {
        [$admin, $order, $product, $variant] = $this->createOrderWithVariant('pending', 7, 2);

        Sanctum::actingAs($admin);

        $response = $this->putJson("/api/orders/{$order->id}/status", [
            'status' => 'completed',
        ]);

        $response->assertOk();

        $this->assertSame(5, (int) $variant->refresh()->stock_quantity);
        $this->assertSame(5, (int) $product->refresh()->stock);
        $this->assertDatabaseHas('stock_movements', [
            'product_id' => $product->id,
            'product_variant_id' => $variant->id,
            'order_id' => $order->id,
            'type' => 'sale',
            'quantity_change' => -2,
            'stock_before' => 7,
            'stock_after' => 5,
            'purchase_cost' => 4.5,
        ]);
    }

    public function test_variant_order_restoration_restores_same_variant_and_records_variant_restore(): void
    {
        [$admin, $order, $product, $variant] = $this->createOrderWithVariant('completed', 5, 2);

        Sanctum::actingAs($admin);

        $response = $this->putJson("/api/orders/{$order->id}/status", [
            'status' => 'pending',
        ]);

        $response->assertOk();

        $this->assertSame(7, (int) $variant->refresh()->stock_quantity);
        $this->assertSame(7, (int) $product->refresh()->stock);
        $this->assertDatabaseHas('stock_movements', [
            'product_id' => $product->id,
            'product_variant_id' => $variant->id,
            'order_id' => $order->id,
            'type' => 'restore',
            'quantity_change' => 2,
            'stock_before' => 5,
            'stock_after' => 7,
        ]);
    }

    public function test_variant_order_completion_rejects_insufficient_variant_stock_and_does_not_go_negative(): void
    {
        [$admin, $order, $product, $variant] = $this->createOrderWithVariant('pending', 1, 2);

        Sanctum::actingAs($admin);

        $response = $this->putJson("/api/orders/{$order->id}/status", [
            'status' => 'completed',
        ]);

        $response->assertStatus(422)
            ->assertJsonPath('error_code', 'insufficient_stock')
            ->assertJsonPath('stock_error.product_code', $product->product_code)
            ->assertJsonPath('stock_error.product_name', $product->name)
            ->assertJsonPath('stock_error.variant_sku', $variant->variant_sku)
            ->assertJsonPath('stock_error.selected_color', $variant->color)
            ->assertJsonPath('stock_error.selected_size', $variant->size)
            ->assertJsonPath('stock_error.required_quantity', 2)
            ->assertJsonPath('stock_error.available_stock', 1);

        $this->assertSame(1, (int) $variant->refresh()->stock_quantity);
        $this->assertSame('pending', $order->refresh()->status);
        $this->assertDatabaseCount('stock_movements', 0);
    }

    public function test_product_order_completion_rejects_insufficient_product_stock_with_structured_error(): void
    {
        [$admin, $order, $product] = $this->createOrderWithProduct('pending', 1, 2);

        Sanctum::actingAs($admin);

        $response = $this->putJson("/api/orders/{$order->id}/status", [
            'status' => 'completed',
        ]);

        $response->assertStatus(422)
            ->assertJsonPath('error_code', 'insufficient_stock')
            ->assertJsonPath('stock_error.product_code', $product->product_code)
            ->assertJsonPath('stock_error.product_name', $product->name)
            ->assertJsonPath('stock_error.product_variant_id', null)
            ->assertJsonPath('stock_error.variant_sku', null)
            ->assertJsonPath('stock_error.required_quantity', 2)
            ->assertJsonPath('stock_error.available_stock', 1);

        $this->assertSame(1, (int) $product->refresh()->stock);
        $this->assertSame('pending', $order->refresh()->status);
        $this->assertDatabaseCount('stock_movements', 0);
    }

    public function test_checkout_rejects_insufficient_variant_stock_and_wrong_product_variant(): void
    {
        $customer = $this->createCustomer();
        $category = Category::create(['name' => 'Clothes']);
        $product = $this->createProduct($category, 'Variant Shirt', 1, 5);
        $variant = ProductVariant::create([
            'product_id' => $product->id,
            'variant_sku' => 'SHIRT-BLK-M',
            'color' => 'Black',
            'size' => 'M',
            'stock_quantity' => 1,
            'is_active' => true,
        ]);
        $otherProduct = $this->createProduct($category, 'Other Shirt', 9, 5);

        Sanctum::actingAs($customer);

        $this->postJson('/api/checkout', [
            'customer_name' => 'Customer Tester',
            'customer_phone' => '012345678',
            'customer_email' => 'customer@example.test',
            'province' => 'Phnom Penh',
            'district_khan' => 'Doun Penh Khan',
            'commune_sangkat' => 'Phsar Thmei Sangkat',
            'village' => 'Village 1',
            'address_detail' => '',
            'shipping_method' => 'VET',
            'delivery_location' => 'VET Phnom Penh',
            'cart' => [[
                'id' => $product->id,
                'product_variant_id' => $variant->id,
                'quantity' => 2,
            ]],
        ])->assertStatus(422);

        $this->postJson('/api/checkout', [
            'customer_name' => 'Customer Tester',
            'customer_phone' => '012345678',
            'customer_email' => 'customer@example.test',
            'province' => 'Phnom Penh',
            'district_khan' => 'Doun Penh Khan',
            'commune_sangkat' => 'Phsar Thmei Sangkat',
            'village' => 'Village 1',
            'address_detail' => '',
            'shipping_method' => 'J&T Express',
            'delivery_location' => 'J&T Express Phnom Penh',
            'cart' => [[
                'id' => $otherProduct->id,
                'product_variant_id' => $variant->id,
                'quantity' => 1,
            ]],
        ])->assertStatus(422);

        $this->assertSame(1, (int) $variant->refresh()->stock_quantity);
        $this->assertDatabaseCount('orders', 0);
    }

    public function test_payment_check_requires_admin_or_staff_and_updates_existing_order(): void
    {
        $admin = $this->createAdmin();
        $customer = $this->createCustomer();
        $order = $this->createOrder($customer, 'pending');

        Sanctum::actingAs($customer);

        $this->putJson("/api/orders/{$order->id}/checked")
            ->assertForbidden();

        $this->assertFalse((bool) $order->refresh()->is_checked);

        Sanctum::actingAs($admin);

        $response = $this->putJson("/api/orders/{$order->id}/checked");

        $response->assertOk()
            ->assertJsonPath('order.is_checked', true)
            ->assertJsonPath('order.checked_by', $admin->id);

        $order->refresh();

        $this->assertTrue((bool) $order->is_checked);
        $this->assertSame($admin->id, (int) $order->checked_by);
        $this->assertNotNull($order->checked_at);
        $this->assertDatabaseHas('activity_logs', [
            'admin_id' => $admin->id,
            'target_user_id' => $customer->id,
            'action' => 'check_order',
        ]);
    }

    private function createOrderWithProduct(
        string $status,
        int $stock,
        int $quantity,
        float $purchaseCost = 5,
        ?float $originalPrice = null
    ): array {
        $admin = $this->createAdmin();
        $customer = $this->createCustomer();
        $category = Category::create(['name' => 'Shoes']);
        $product = $this->createProduct($category, 'Milton Black Loafers', $stock, $purchaseCost, $originalPrice);
        $order = $this->createOrder($customer, $status);

        $this->createOrderItem($order, $product, $quantity);

        return [$admin, $order, $product];
    }

    private function createOrderWithVariant(string $status, int $variantStock, int $quantity): array
    {
        $admin = $this->createAdmin();
        $customer = $this->createCustomer();
        $category = Category::create(['name' => 'Clothes']);
        $product = $this->createProduct($category, 'Variant Shirt', $variantStock, 5);
        $variant = ProductVariant::create([
            'product_id' => $product->id,
            'variant_sku' => 'SHIRT-BLK-M',
            'color' => 'Black',
            'size' => 'M',
            'purchase_cost' => 4.5,
            'selling_price' => 13.5,
            'stock_quantity' => $variantStock,
            'is_active' => true,
        ]);
        $order = $this->createOrder($customer, $status);

        OrderItem::create([
            'order_id' => $order->id,
            'product_id' => $product->id,
            'product_variant_id' => $variant->id,
            'product_name' => $product->name,
            'product_code' => $product->product_code,
            'quantity' => $quantity,
            'selected_color' => $variant->color,
            'selected_size' => $variant->size,
            'price' => $variant->selling_price,
        ]);

        return [$admin, $order, $product, $variant];
    }

    private function createAdmin(): User
    {
        return User::create([
            'name' => 'Admin Tester',
            'email' => 'admin-' . uniqid() . '@example.test',
            'password' => 'password',
            'role' => 'admin',
        ]);
    }

    private function createCustomer(): User
    {
        return User::create([
            'name' => 'Customer Tester',
            'email' => 'customer-' . uniqid() . '@example.test',
            'password' => 'password',
            'role' => 'customer',
        ]);
    }

    private function createProduct(
        Category $category,
        string $name,
        int $stock,
        float $purchaseCost,
        ?float $originalPrice = null
    ): Product {
        return Product::create([
            'category_id' => $category->id,
            'name' => $name,
            'product_code' => 'SKU-' . uniqid(),
            'selling_price' => 12.50,
            'original_price' => $originalPrice,
            'purchase_cost' => $purchaseCost,
            'stock' => $stock,
        ]);
    }

    private function createOrder(User $customer, string $status): Order
    {
        return Order::create([
            'user_id' => $customer->id,
            'customer_name' => $customer->name,
            'customer_phone' => '012345678',
            'total_amount' => 12.50,
            'status' => $status,
        ]);
    }

    private function createOrderItem(Order $order, Product $product, int $quantity): OrderItem
    {
        return OrderItem::create([
            'order_id' => $order->id,
            'product_id' => $product->id,
            'product_name' => $product->name,
            'product_code' => $product->product_code,
            'quantity' => $quantity,
            'price' => $product->selling_price,
        ]);
    }
}
