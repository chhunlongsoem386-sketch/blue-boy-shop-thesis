<?php

namespace Tests\Feature;

use App\Models\Category;
use App\Models\Product;
use App\Models\ProductVariant;
use App\Models\User;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\Schema;
use Illuminate\Support\Facades\Storage;
use Laravel\Sanctum\Sanctum;
use Tests\TestCase;

class StockMovementRecordingTest extends TestCase
{
    protected function setUp(): void
    {
        parent::setUp();

        foreach (['stock_movements', 'activity_logs', 'product_images', 'product_variants', 'products', 'categories', 'users'] as $table) {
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
            $table->string('video')->nullable();
            $table->boolean('is_active')->default(true);
            $table->softDeletes();
            $table->timestamps();
        });

        Schema::create('product_images', function (Blueprint $table) {
            $table->id();
            $table->foreignId('product_id')->constrained()->cascadeOnDelete();
            $table->string('image_path');
            $table->string('image_type', 50)->default('gallery');
            $table->integer('sort_order')->default(0);
            $table->string('alt_text')->nullable();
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
            $table->unsignedBigInteger('order_id')->nullable();
            $table->string('type');
            $table->integer('quantity_change');
            $table->integer('stock_before');
            $table->integer('stock_after');
            $table->decimal('purchase_cost', 10, 2)->nullable();
            $table->text('note')->nullable();
            $table->timestamps();
        });
    }

    public function test_product_creation_records_initial_stock_movement_when_stock_is_positive(): void
    {
        Storage::fake('public');

        $admin = User::create([
            'name' => 'Admin Tester',
            'email' => 'admin@example.test',
            'password' => 'password',
            'role' => 'admin',
        ]);
        $category = Category::create(['name' => 'Shoes']);

        Sanctum::actingAs($admin);

        $response = $this->post('/api/products', [
            'category_id' => $category->id,
            'name' => 'Milton Black Loafers',
            'selling_price' => 12.5,
            'original_price' => 15,
            'purchase_cost' => 5,
            'stock' => 10,
            'main_image' => UploadedFile::fake()->image('loafers.jpg'),
            'is_active' => true,
        ]);

        $response->assertCreated();

        $product = Product::where('name', 'Milton Black Loafers')->firstOrFail();

        $this->assertDatabaseHas('stock_movements', [
            'product_id' => $product->id,
            'user_id' => $admin->id,
            'order_id' => null,
            'type' => 'initial_stock',
            'quantity_change' => 10,
            'stock_before' => 0,
            'stock_after' => 10,
            'purchase_cost' => 5,
        ]);
    }

    public function test_product_creation_does_not_record_initial_stock_movement_when_stock_is_zero(): void
    {
        Storage::fake('public');

        $admin = User::create([
            'name' => 'Admin Tester',
            'email' => 'admin-zero@example.test',
            'password' => 'password',
            'role' => 'admin',
        ]);
        $category = Category::create(['name' => 'Shoes']);

        Sanctum::actingAs($admin);

        $response = $this->post('/api/products', [
            'category_id' => $category->id,
            'name' => 'Zero Stock Product',
            'selling_price' => 12.5,
            'purchase_cost' => 5,
            'stock' => 0,
            'main_image' => UploadedFile::fake()->image('zero.jpg'),
            'is_active' => true,
        ]);

        $response->assertCreated();

        $this->assertDatabaseCount('stock_movements', 0);
    }

    public function test_add_stock_records_one_stock_movement(): void
    {
        $admin = User::create([
            'name' => 'Admin Tester',
            'email' => 'admin-stock@example.test',
            'password' => 'password',
            'role' => 'admin',
        ]);
        $category = Category::create(['name' => 'Shoes']);
        $product = Product::create([
            'category_id' => $category->id,
            'name' => 'Milton Black Loafers',
            'selling_price' => 12.5,
            'purchase_cost' => 5,
            'stock' => 30,
        ]);

        Sanctum::actingAs($admin);

        $response = $this->putJson("/api/products/{$product->id}/add-stock", [
            'quantity' => 5,
        ]);

        $response->assertOk()
            ->assertJsonPath('stock', 35);

        $product->refresh();

        $this->assertSame(35, (int) $product->stock);
        $this->assertDatabaseCount('stock_movements', 1);
        $this->assertDatabaseHas('stock_movements', [
            'product_id' => $product->id,
            'user_id' => $admin->id,
            'order_id' => null,
            'type' => 'add_stock',
            'quantity_change' => 5,
            'stock_before' => 30,
            'stock_after' => 35,
            'purchase_cost' => 5,
        ]);
    }

    public function test_add_stock_can_record_admin_remark_in_stock_movement_note(): void
    {
        $admin = User::create([
            'name' => 'Admin Tester',
            'email' => 'admin-stock-remark@example.test',
            'password' => 'password',
            'role' => 'admin',
        ]);
        $category = Category::create(['name' => 'Shoes']);
        $product = Product::create([
            'category_id' => $category->id,
            'name' => 'Remark Loafers',
            'selling_price' => 12.5,
            'purchase_cost' => 5,
            'stock' => 4,
        ]);

        Sanctum::actingAs($admin);

        $response = $this->putJson("/api/products/{$product->id}/add-stock", [
            'quantity' => 6,
            'reason' => 'New stock from supplier',
        ]);

        $response->assertOk()
            ->assertJsonPath('stock', 10);

        $this->assertSame(10, (int) $product->refresh()->stock);
        $this->assertDatabaseHas('stock_movements', [
            'product_id' => $product->id,
            'user_id' => $admin->id,
            'type' => 'add_stock',
            'quantity_change' => 6,
            'stock_before' => 4,
            'stock_after' => 10,
            'note' => 'New stock from supplier',
        ]);
    }

    public function test_add_stock_to_variant_updates_variant_syncs_product_and_records_variant_movement(): void
    {
        $admin = User::create([
            'name' => 'Admin Tester',
            'email' => 'admin-variant-stock@example.test',
            'password' => 'password',
            'role' => 'admin',
        ]);
        $category = Category::create(['name' => 'Clothes']);
        $product = Product::create([
            'category_id' => $category->id,
            'name' => 'Black Shirt',
            'selling_price' => 20,
            'purchase_cost' => 12,
            'stock' => 7,
        ]);
        $variant = ProductVariant::create([
            'product_id' => $product->id,
            'variant_sku' => 'SHIRT-BLK-M',
            'color' => 'Black',
            'size' => 'M',
            'purchase_cost' => 12,
            'stock_quantity' => 7,
            'is_active' => true,
        ]);

        Sanctum::actingAs($admin);

        $response = $this->putJson("/api/products/{$product->id}/add-stock", [
            'quantity' => 3,
            'product_variant_id' => $variant->id,
        ]);

        $response->assertOk()
            ->assertJsonPath('stock', 10);

        $this->assertSame(10, (int) $variant->refresh()->stock_quantity);
        $this->assertSame(10, (int) $product->refresh()->stock);
        $this->assertDatabaseHas('stock_movements', [
            'product_id' => $product->id,
            'product_variant_id' => $variant->id,
            'user_id' => $admin->id,
            'type' => 'add_stock',
            'quantity_change' => 3,
            'stock_before' => 7,
            'stock_after' => 10,
            'purchase_cost' => 12,
        ]);
    }

    public function test_product_level_add_stock_is_rejected_for_variant_managed_product(): void
    {
        $admin = User::create([
            'name' => 'Admin Tester',
            'email' => 'admin-variant-required@example.test',
            'password' => 'password',
            'role' => 'admin',
        ]);
        $category = Category::create(['name' => 'Clothes']);
        $product = Product::create([
            'category_id' => $category->id,
            'name' => 'Variant Shirt',
            'selling_price' => 20,
            'purchase_cost' => 12,
            'stock' => 7,
        ]);

        ProductVariant::create([
            'product_id' => $product->id,
            'variant_sku' => 'SHIRT-BLK-L',
            'color' => 'Black',
            'size' => 'L',
            'purchase_cost' => 12,
            'stock_quantity' => 7,
            'is_active' => true,
        ]);

        Sanctum::actingAs($admin);

        $response = $this->putJson("/api/products/{$product->id}/add-stock", [
            'quantity' => 3,
        ]);

        $response->assertStatus(422)
            ->assertJsonPath('message', 'Please choose a product variant before adding stock');

        $this->assertSame(7, (int) $product->refresh()->stock);
        $this->assertDatabaseCount('stock_movements', 0);
    }

    public function test_add_stock_to_inactive_variant_is_rejected(): void
    {
        $admin = User::create([
            'name' => 'Admin Tester',
            'email' => 'admin-inactive-variant-stock@example.test',
            'password' => 'password',
            'role' => 'admin',
        ]);
        $category = Category::create(['name' => 'Clothes']);
        $product = Product::create([
            'category_id' => $category->id,
            'name' => 'Inactive Variant Shirt',
            'selling_price' => 20,
            'purchase_cost' => 12,
            'stock' => 0,
        ]);
        $variant = ProductVariant::create([
            'product_id' => $product->id,
            'variant_sku' => 'SHIRT-GRY-M',
            'color' => 'Gray',
            'size' => 'M',
            'purchase_cost' => 12,
            'stock_quantity' => 0,
            'is_active' => false,
        ]);

        Sanctum::actingAs($admin);

        $response = $this->putJson("/api/products/{$product->id}/add-stock", [
            'quantity' => 3,
            'product_variant_id' => $variant->id,
        ]);

        $response->assertStatus(422)
            ->assertJsonPath('message', 'Selected variant is not available');

        $this->assertSame(0, (int) $variant->refresh()->stock_quantity);
        $this->assertSame(0, (int) $product->refresh()->stock);
        $this->assertDatabaseCount('stock_movements', 0);
    }

    public function test_admin_can_decrease_product_level_stock_and_record_manual_adjustment(): void
    {
        $admin = User::create([
            'name' => 'Admin Tester',
            'email' => 'admin-decrease-product@example.test',
            'password' => 'password',
            'role' => 'admin',
        ]);
        $category = Category::create(['name' => 'Shoes']);
        $product = Product::create([
            'category_id' => $category->id,
            'name' => 'Leather Loafer',
            'selling_price' => 65,
            'purchase_cost' => 35,
            'stock' => 10,
        ]);

        Sanctum::actingAs($admin);

        $response = $this->putJson("/api/products/{$product->id}/adjust-stock", [
            'action' => 'decrease',
            'quantity' => 4,
            'reason' => 'Damaged item',
        ]);

        $response->assertOk()
            ->assertJsonPath('stock', 6);

        $this->assertSame(6, (int) $product->refresh()->stock);
        $this->assertDatabaseHas('stock_movements', [
            'product_id' => $product->id,
            'product_variant_id' => null,
            'user_id' => $admin->id,
            'order_id' => null,
            'type' => 'manual_adjustment',
            'quantity_change' => -4,
            'stock_before' => 10,
            'stock_after' => 6,
            'purchase_cost' => 35,
            'note' => 'Damaged item',
        ]);
    }

    public function test_admin_can_decrease_variant_stock_sync_product_and_record_variant_manual_adjustment(): void
    {
        $admin = User::create([
            'name' => 'Admin Tester',
            'email' => 'admin-decrease-variant@example.test',
            'password' => 'password',
            'role' => 'admin',
        ]);
        $category = Category::create(['name' => 'Shoes']);
        $product = Product::create([
            'category_id' => $category->id,
            'name' => 'Leather Loafer',
            'selling_price' => 65,
            'purchase_cost' => 35,
            'stock' => 8,
        ]);
        $variant = ProductVariant::create([
            'product_id' => $product->id,
            'variant_sku' => 'LOAFER-BLK-39',
            'color' => 'Black',
            'size' => '39',
            'purchase_cost' => 35,
            'stock_quantity' => 8,
            'is_active' => true,
        ]);

        Sanctum::actingAs($admin);

        $response = $this->putJson("/api/products/{$product->id}/adjust-stock", [
            'action' => 'decrease',
            'quantity' => 3,
            'product_variant_id' => $variant->id,
            'reason' => 'Inventory count correction',
        ]);

        $response->assertOk()
            ->assertJsonPath('stock', 5);

        $this->assertSame(5, (int) $variant->refresh()->stock_quantity);
        $this->assertSame(5, (int) $product->refresh()->stock);
        $this->assertDatabaseHas('stock_movements', [
            'product_id' => $product->id,
            'product_variant_id' => $variant->id,
            'user_id' => $admin->id,
            'type' => 'manual_adjustment',
            'quantity_change' => -3,
            'stock_before' => 8,
            'stock_after' => 5,
            'purchase_cost' => 35,
            'note' => 'Inventory count correction',
        ]);
    }

    public function test_manual_decrease_cannot_make_product_stock_negative(): void
    {
        $admin = User::create([
            'name' => 'Admin Tester',
            'email' => 'admin-negative-product@example.test',
            'password' => 'password',
            'role' => 'admin',
        ]);
        $category = Category::create(['name' => 'Shoes']);
        $product = Product::create([
            'category_id' => $category->id,
            'name' => 'Low Stock Loafer',
            'selling_price' => 65,
            'stock' => 2,
        ]);

        Sanctum::actingAs($admin);

        $response = $this->putJson("/api/products/{$product->id}/adjust-stock", [
            'action' => 'decrease',
            'quantity' => 3,
            'reason' => 'Damaged item',
        ]);

        $response->assertStatus(422)
            ->assertJsonPath('message', 'Cannot decrease stock below zero');

        $this->assertSame(2, (int) $product->refresh()->stock);
        $this->assertDatabaseCount('stock_movements', 0);
    }

    public function test_manual_decrease_cannot_make_variant_stock_negative(): void
    {
        $admin = User::create([
            'name' => 'Admin Tester',
            'email' => 'admin-negative-variant@example.test',
            'password' => 'password',
            'role' => 'admin',
        ]);
        $category = Category::create(['name' => 'Shoes']);
        $product = Product::create([
            'category_id' => $category->id,
            'name' => 'Variant Loafer',
            'selling_price' => 65,
            'stock' => 2,
        ]);
        $variant = ProductVariant::create([
            'product_id' => $product->id,
            'variant_sku' => 'LOAFER-BRN-42',
            'color' => 'Brown',
            'size' => '42',
            'stock_quantity' => 2,
            'is_active' => true,
        ]);

        Sanctum::actingAs($admin);

        $response = $this->putJson("/api/products/{$product->id}/adjust-stock", [
            'action' => 'decrease',
            'quantity' => 3,
            'product_variant_id' => $variant->id,
            'reason' => 'Damaged item',
        ]);

        $response->assertStatus(422)
            ->assertJsonPath('message', 'Cannot decrease stock below zero');

        $this->assertSame(2, (int) $variant->refresh()->stock_quantity);
        $this->assertSame(2, (int) $product->refresh()->stock);
        $this->assertDatabaseCount('stock_movements', 0);
    }

    public function test_manual_decrease_requires_reason(): void
    {
        $admin = User::create([
            'name' => 'Admin Tester',
            'email' => 'admin-decrease-reason@example.test',
            'password' => 'password',
            'role' => 'admin',
        ]);
        $category = Category::create(['name' => 'Shoes']);
        $product = Product::create([
            'category_id' => $category->id,
            'name' => 'Reason Required Loafer',
            'selling_price' => 65,
            'stock' => 5,
        ]);

        Sanctum::actingAs($admin);

        $response = $this->putJson("/api/products/{$product->id}/adjust-stock", [
            'action' => 'decrease',
            'quantity' => 1,
        ]);

        $response->assertStatus(422)
            ->assertJsonValidationErrors('reason');

        $this->assertSame(5, (int) $product->refresh()->stock);
        $this->assertDatabaseCount('stock_movements', 0);
    }

    public function test_variant_managed_product_requires_variant_target_for_manual_decrease(): void
    {
        $admin = User::create([
            'name' => 'Admin Tester',
            'email' => 'admin-decrease-target@example.test',
            'password' => 'password',
            'role' => 'admin',
        ]);
        $category = Category::create(['name' => 'Shoes']);
        $product = Product::create([
            'category_id' => $category->id,
            'name' => 'Variant Required Loafer',
            'selling_price' => 65,
            'stock' => 4,
        ]);
        ProductVariant::create([
            'product_id' => $product->id,
            'variant_sku' => 'LOAFER-BLK-40',
            'color' => 'Black',
            'size' => '40',
            'stock_quantity' => 4,
            'is_active' => true,
        ]);

        Sanctum::actingAs($admin);

        $response = $this->putJson("/api/products/{$product->id}/adjust-stock", [
            'action' => 'decrease',
            'quantity' => 1,
            'reason' => 'Manual count',
        ]);

        $response->assertStatus(422)
            ->assertJsonPath('message', 'Please choose a product variant before adjusting stock');

        $this->assertSame(4, (int) $product->refresh()->stock);
        $this->assertDatabaseCount('stock_movements', 0);
    }

    public function test_manual_decrease_variant_must_belong_to_selected_product(): void
    {
        $admin = User::create([
            'name' => 'Admin Tester',
            'email' => 'admin-decrease-wrong-variant@example.test',
            'password' => 'password',
            'role' => 'admin',
        ]);
        $category = Category::create(['name' => 'Shoes']);
        $product = Product::create([
            'category_id' => $category->id,
            'name' => 'Selected Product',
            'selling_price' => 65,
            'stock' => 4,
        ]);
        $otherProduct = Product::create([
            'category_id' => $category->id,
            'name' => 'Other Product',
            'selling_price' => 65,
            'stock' => 6,
        ]);
        $otherVariant = ProductVariant::create([
            'product_id' => $otherProduct->id,
            'variant_sku' => 'OTHER-BLK-40',
            'color' => 'Black',
            'size' => '40',
            'stock_quantity' => 6,
            'is_active' => true,
        ]);

        Sanctum::actingAs($admin);

        $response = $this->putJson("/api/products/{$product->id}/adjust-stock", [
            'action' => 'decrease',
            'quantity' => 1,
            'product_variant_id' => $otherVariant->id,
            'reason' => 'Manual count',
        ]);

        $response->assertStatus(422)
            ->assertJsonPath('message', 'Selected variant does not belong to this product');

        $this->assertSame(6, (int) $otherVariant->refresh()->stock_quantity);
        $this->assertDatabaseCount('stock_movements', 0);
    }

    public function test_non_admin_cannot_manually_adjust_stock(): void
    {
        $customer = User::create([
            'name' => 'Customer Tester',
            'email' => 'customer-adjust-stock@example.test',
            'password' => 'password',
            'role' => 'customer',
        ]);
        $category = Category::create(['name' => 'Shoes']);
        $product = Product::create([
            'category_id' => $category->id,
            'name' => 'Protected Stock Loafer',
            'selling_price' => 65,
            'stock' => 5,
        ]);

        Sanctum::actingAs($customer);

        $response = $this->putJson("/api/products/{$product->id}/adjust-stock", [
            'action' => 'decrease',
            'quantity' => 1,
            'reason' => 'Manual count',
        ]);

        $response->assertForbidden();

        $this->assertSame(5, (int) $product->refresh()->stock);
        $this->assertDatabaseCount('stock_movements', 0);
    }
}
