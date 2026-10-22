<?php

namespace Tests\Feature;

use App\Models\Category;
use App\Models\Order;
use App\Models\PaymentTransaction;
use App\Models\Product;
use App\Models\ProductImage;
use App\Models\ProductVariant;
use App\Models\User;
use App\Services\PayWayService;
use Illuminate\Contracts\Cache\Lock;
use Illuminate\Contracts\Cache\LockTimeoutException;
use Illuminate\Support\Facades\DB;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\Http;
use Illuminate\Support\Facades\Log;
use Illuminate\Support\Facades\Schema;
use Laravel\Sanctum\Sanctum;
use Tests\TestCase;

class ProductVariantCompatibilityTest extends TestCase
{
    protected function setUp(): void
    {
        parent::setUp();

        foreach ([
            'payment_transactions',
            'order_items',
            'orders',
            'stock_movements',
            'cart_items',
            'carts',
            'activity_logs',
            'product_images',
            'product_variants',
            'products',
            'categories',
            'users',
        ] as $table) {
            Schema::dropIfExists($table);
        }

        Schema::create('users', function (Blueprint $table) {
            $table->boolean('is_active')->default(true);
            $table->id();
            $table->string('name');
            $table->string('email')->unique();
            $table->timestamp('email_verified_at')->nullable();
            $table->string('role')->default('customer');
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

        Schema::create('carts', function (Blueprint $table) {
            $table->id();
            $table->foreignId('user_id')->constrained()->cascadeOnDelete();
            $table->timestamps();
        });

        Schema::create('cart_items', function (Blueprint $table) {
            $table->id();
            $table->foreignId('cart_id')->constrained()->cascadeOnDelete();
            $table->foreignId('product_id')->constrained()->cascadeOnDelete();
            $table->foreignId('product_variant_id')->nullable()->constrained('product_variants')->nullOnDelete();
            $table->integer('quantity')->default(1);
            $table->string('selected_color')->nullable();
            $table->string('selected_size')->nullable();
            $table->timestamps();
        });

        Schema::create('activity_logs', function (Blueprint $table) {
            $table->id();
            $table->foreignId('admin_id')->nullable();
            $table->foreignId('target_user_id')->nullable();
            $table->string('action');
            $table->text('description')->nullable();
            $table->softDeletes();
            $table->timestamps();
        });

        Schema::create('orders', function (Blueprint $table) {
            $table->id();
            $table->foreignId('user_id')->nullable()->constrained()->cascadeOnDelete();
            $table->string('order_type', 30)->default('online')->index();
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
            $table->string('locale', 5)->nullable();
            $table->decimal('shipping_fee', 10, 2)->default(0);
            $table->string('payment_method')->nullable();
            $table->decimal('subtotal_amount', 10, 2)->default(0);
            $table->decimal('discount_amount', 10, 2)->default(0);
            $table->decimal('total_amount', 10, 2);
            $table->string('status')->default('pending');
            $table->boolean('is_checked')->default(false);
            $table->timestamp('checked_at')->nullable();
            $table->foreignId('checked_by')->nullable()->constrained('users')->nullOnDelete();
            $table->string('telegram_chat_id')->nullable();
            $table->unsignedBigInteger('telegram_message_id')->nullable();
            $table->timestamp('telegram_notified_at')->nullable();
            $table->timestamp('telegram_preparation_notified_at')->nullable();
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
            $table->decimal('original_unit_price', 10, 2)->nullable();
            $table->decimal('line_discount_amount', 10, 2)->default(0);
            $table->decimal('selling_price', 10, 2)->nullable();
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

        $migration = require database_path('migrations/2026_09_18_000001_create_payment_transactions_table.php');
        $migration->up();
        (require database_path('migrations/2026_09_29_000000_add_expiry_fields_to_payment_transactions_table.php'))->up();

        config([
            'payway.merchant_id' => 'fake-merchant',
            'payway.api_key' => 'fake-api-key',
            'payway.simulator_secret' => 'fake-simulator-secret',
            'payway.qr_api_url' => 'https://sandbox.example.invalid/payway/generate-qr',
            'payway.check_transaction_api_url' => 'https://sandbox.example.invalid/payway/check-transaction-2',
            'payway.callback_url' => 'https://shop.example.test/api/payway/callback',
            'payway.enabled' => false,
        ]);
    }

    public function test_product_response_includes_variants(): void
    {
        [$product, $variant] = $this->createProductWithVariant();

        $response = $this->getJson('/api/products');

        $response->assertOk()
            ->assertJsonPath('0.id', $product->id)
            ->assertJsonPath('0.variants.0.id', $variant->id)
            ->assertJsonPath('0.variants.0.variant_sku', 'SHIRT-BLK-M')
            ->assertJsonPath('0.variants.0.color', 'Black')
            ->assertJsonPath('0.variants.0.size', 'M')
            ->assertJsonPath('0.variants.0.size_type', 'clothing')
            ->assertJsonPath('0.variants.0.stock_quantity', 7);
    }

    public function test_cart_accepts_valid_variant_and_rejects_missing_variant_for_variant_product(): void
    {
        [$product, $variant] = $this->createProductWithVariant();
        $user = $this->createCustomer();

        Sanctum::actingAs($user);

        $variantResponse = $this->postJson('/api/cart/add', [
            'product_id' => $product->id,
            'product_variant_id' => $variant->id,
            'quantity' => 2,
            'options' => [
                'color' => 'Black',
                'size' => 'M',
            ],
        ]);

        $variantResponse->assertOk()
            ->assertJsonPath('item.product_variant_id', $variant->id);

        $cartResponse = $this->getJson('/api/cart');
        $cartResponse->assertOk()
            ->assertJsonPath('0.product_variant_id', $variant->id)
            ->assertJsonPath('0.variant.id', $variant->id);

        $fallbackResponse = $this->postJson('/api/cart/add', [
            'product_id' => $product->id,
            'quantity' => 1,
        ]);

        $fallbackResponse->assertStatus(422)
            ->assertJsonPath('message', 'Please select a product variant');
    }

    public function test_cart_response_includes_normalized_product_image_url(): void
    {
        [$product, $variant] = $this->createProductWithVariant();
        ProductImage::create([
            'product_id' => $product->id,
            'image_path' => 'products/black-shirt.jpg',
            'image_type' => 'main',
            'sort_order' => 0,
            'alt_text' => $product->name,
        ]);
        $user = $this->createCustomer();

        Sanctum::actingAs($user);

        $this->postJson('/api/cart/add', [
            'product_id' => $product->id,
            'product_variant_id' => $variant->id,
            'quantity' => 1,
            'options' => [
                'color' => 'Black',
                'size' => 'M',
            ],
        ])->assertOk()
            ->assertJsonPath('item.product.image_url', '/storage/products/black-shirt.jpg');

        $this->getJson('/api/cart')
            ->assertOk()
            ->assertJsonPath('0.product.image_url', '/storage/products/black-shirt.jpg');
    }

    public function test_cart_preserves_product_level_fallback_for_product_without_variants(): void
    {
        $product = $this->createCompatibilityProduct();
        $user = $this->createCustomer();

        Sanctum::actingAs($user);

        $response = $this->postJson('/api/cart/add', [
            'product_id' => $product->id,
            'quantity' => 2,
        ]);

        $response->assertOk()
            ->assertJsonPath('item.product_variant_id', null);

        $this->assertDatabaseHas('cart_items', [
            'product_id' => $product->id,
            'product_variant_id' => null,
            'quantity' => 2,
        ]);
    }

    public function test_cart_rejects_variant_that_belongs_to_another_product(): void
    {
        [$product, $variant] = $this->createProductWithVariant();
        [, $otherVariant] = $this->createProductWithVariant('Blue Shirt', 'SHIRT-BLU-M');
        $user = $this->createCustomer();

        Sanctum::actingAs($user);

        $response = $this->postJson('/api/cart/add', [
            'product_id' => $product->id,
            'product_variant_id' => $otherVariant->id,
            'quantity' => 1,
        ]);

        $response->assertStatus(422);
    }

    public function test_cart_rejects_inactive_variant(): void
    {
        [$product, $variant] = $this->createProductWithVariant();
        $variant->update(['is_active' => false]);
        $user = $this->createCustomer();

        Sanctum::actingAs($user);

        $response = $this->postJson('/api/cart/add', [
            'product_id' => $product->id,
            'product_variant_id' => $variant->id,
            'quantity' => 1,
        ]);

        $response->assertStatus(422);
        $this->assertDatabaseCount('cart_items', 0);
    }

    public function test_checkout_accepts_valid_variant_and_preserves_snapshots(): void
    {
        [$product, $variant] = $this->createProductWithVariant();
        $user = $this->createCustomer();

        Sanctum::actingAs($user);

        $response = $this->postJson('/api/checkout', $this->checkoutPayload($product, $variant, [
            'cart' => [[
                'id' => $product->id,
                'product_variant_id' => $variant->id,
                'quantity' => 2,
                'options' => [
                    'color' => 'Black',
                    'size' => 'M',
                ],
            ]],
        ]));

        $response->assertCreated()
            ->assertJsonPath('order.items.0.product_variant_id', $variant->id)
            ->assertJsonPath('order.items.0.selected_color', 'Black')
            ->assertJsonPath('order.items.0.selected_size', 'M');

        $this->assertDatabaseHas('order_items', [
            'product_id' => $product->id,
            'product_variant_id' => $variant->id,
            'selected_color' => 'Black',
            'selected_size' => 'M',
        ]);

        $this->assertSame(20, (int) $product->refresh()->stock);
        $this->assertSame(7, (int) $variant->refresh()->stock_quantity);
    }

    public function test_checkout_snapshots_product_level_discount_for_product_without_variants(): void
    {
        $product = $this->createCompatibilityProduct();
        $product->update([
            'original_price' => 30,
            'selling_price' => 22,
        ]);
        $user = $this->createCustomer();

        Sanctum::actingAs($user);

        $response = $this->postJson('/api/checkout', $this->checkoutPayload($product, null, [
            'cart' => [[
                'id' => $product->id,
                'quantity' => 1,
            ]],
        ]));

        $response->assertCreated()
            ->assertJsonPath('order.items.0.price', 22)
            ->assertJsonPath('order.items.0.original_unit_price', '30.00')
            ->assertJsonPath('order.items.0.line_discount_amount', '8.00');

        $this->assertDatabaseHas('order_items', [
            'product_id' => $product->id,
            'price' => 22,
            'original_unit_price' => 30,
            'line_discount_amount' => 8,
        ]);
    }

    public function test_checkout_multiplies_line_discount_by_quantity(): void
    {
        $product = $this->createCompatibilityProduct();
        $product->update([
            'original_price' => 30,
            'selling_price' => 22,
        ]);
        $user = $this->createCustomer();

        Sanctum::actingAs($user);

        $response = $this->postJson('/api/checkout', $this->checkoutPayload($product, null, [
            'cart' => [[
                'id' => $product->id,
                'quantity' => 2,
            ]],
        ]));

        $response->assertCreated()
            ->assertJsonPath('order.items.0.price', 22)
            ->assertJsonPath('order.items.0.original_unit_price', '30.00')
            ->assertJsonPath('order.items.0.line_discount_amount', '16.00');
    }

    public function test_checkout_applies_repeat_customer_offer_and_keeps_product_discount_snapshots_separate(): void
    {
        [$product, $variant] = $this->createShoeProductWithVariant();
        $product->update([
            'original_price' => 95,
            'selling_price' => 65,
        ]);
        $variant->update([
            'original_price' => 95,
            'selling_price' => 65,
            'stock_quantity' => 5,
        ]);
        $user = $this->createCustomer();
        $this->seedCompletedOrdersForCustomer($user, 4);

        Sanctum::actingAs($user);

        $response = $this->postJson('/api/checkout', $this->checkoutPayload($product->refresh(), $variant->refresh(), [
            'discount_amount' => 999,
            'cart' => [[
                'id' => $product->id,
                'product_variant_id' => $variant->id,
                'quantity' => 2,
                'options' => [
                    'color' => $variant->color,
                    'size' => $variant->size,
                ],
            ]],
        ]));

        $response->assertCreated()
            ->assertJsonPath('order.subtotal_amount', '130.00')
            ->assertJsonPath('order.discount_amount', '10.00')
            ->assertJsonPath('order.shipping_fee', '0.00')
            ->assertJsonPath('order.total_amount', '120.00')
            ->assertJsonPath('order.items.0.price', 65)
            ->assertJsonPath('order.items.0.original_unit_price', '95.00')
            ->assertJsonPath('order.items.0.line_discount_amount', '60.00');

        $this->assertDatabaseHas('orders', [
            'discount_amount' => 10,
            'subtotal_amount' => 130,
            'total_amount' => 120,
        ]);

        $this->assertDatabaseHas('order_items', [
            'product_id' => $product->id,
            'product_variant_id' => $variant->id,
            'quantity' => 2,
            'price' => 65,
            'original_unit_price' => 95,
            'line_discount_amount' => 60,
        ]);
    }

    public function test_admin_cannot_use_online_customer_checkout(): void
    {
        [$product, $variant] = $this->createProductWithVariant();
        $admin = $this->createAdmin();
        $this->seedCompletedOrdersForCustomer($admin, 4);

        Sanctum::actingAs($admin);

        $response = $this->postJson('/api/checkout', $this->checkoutPayload($product, $variant, [
            'discount_amount' => 999,
        ]));

        $response->assertForbidden()
            ->assertJsonPath('error_code', 'customer_checkout_only');

        $this->assertDatabaseCount('orders', 4);
    }

    public function test_staff_cannot_use_online_customer_checkout(): void
    {
        [$product, $variant] = $this->createProductWithVariant();
        $staff = $this->createAdmin('staff');
        $this->seedCompletedOrdersForCustomer($staff, 4);

        Sanctum::actingAs($staff);

        $response = $this->postJson('/api/checkout', $this->checkoutPayload($product, $variant, [
            'discount_amount' => 999,
        ]));

        $response->assertForbidden()
            ->assertJsonPath('error_code', 'customer_checkout_only');

        $this->assertDatabaseCount('orders', 4);
    }

    public function test_repeat_customer_offer_follows_completed_purchase_number_rules(): void
    {
        foreach ([
            0 => 0,
            1 => 2,
            2 => 3,
            3 => 4,
            4 => 10,
            5 => 10,
        ] as $previousCompletedOrders => $expectedOffer) {
            $product = $this->createCompatibilityProduct();
            $product->update([
                'product_code' => 'OFFER-' . $previousCompletedOrders,
                'selling_price' => 20,
                'original_price' => 20,
                'stock' => 10,
            ]);
            $user = $this->createCustomer();
            $this->seedCompletedOrdersForCustomer($user, $previousCompletedOrders);

            Sanctum::actingAs($user);

            $response = $this->postJson('/api/checkout', $this->checkoutPayload($product, null, [
                'cart' => [[
                    'id' => $product->id,
                    'quantity' => 1,
                ]],
            ]));

            $response->assertCreated()
                ->assertJsonPath('order.discount_amount', number_format($expectedOffer, 2, '.', ''))
                ->assertJsonPath('order.total_amount', number_format(20 - $expectedOffer + 2, 2, '.', ''));
        }
    }

    public function test_checkout_user_lock_uses_users_id_not_key_column(): void
    {
        $product = $this->createCompatibilityProduct();
        $user = $this->createCustomer();

        Sanctum::actingAs($user);

        \DB::enableQueryLog();

        $response = $this->postJson('/api/checkout', $this->checkoutPayload($product, null, [
            'cart' => [[
                'id' => $product->id,
                'quantity' => 1,
            ]],
        ]));

        $response->assertCreated();

        $userLockQuery = collect(\DB::getQueryLog())
            ->pluck('query')
            ->first(fn (string $query) => str_contains($query, 'users') && (
                str_contains($query, '`id` = ?') ||
                str_contains($query, '"id" = ?')
            ));

        $this->assertNotNull($userLockQuery);
        $this->assertMatchesRegularExpression('/[`"]id[`"] = \\?/', $userLockQuery);
        $this->assertStringNotContainsString('`key` = ?', $userLockQuery);
        $this->assertStringNotContainsString('"key" = ?', $userLockQuery);
    }

    public function test_pending_and_cancelled_orders_do_not_count_for_repeat_customer_offer(): void
    {
        $product = $this->createCompatibilityProduct();
        $user = $this->createCustomer();
        $this->seedCompletedOrdersForCustomer($user, 1, ['status' => 'pending']);
        $this->seedCompletedOrdersForCustomer($user, 1, ['status' => 'cancelled']);

        Sanctum::actingAs($user);

        $response = $this->postJson('/api/checkout', $this->checkoutPayload($product, null, [
            'cart' => [[
                'id' => $product->id,
                'quantity' => 1,
            ]],
        ]));

        $response->assertCreated()
            ->assertJsonPath('order.discount_amount', '0.00')
            ->assertJsonPath('order.total_amount', '17.00');
    }

    public function test_repeat_customer_offer_counts_orders_not_item_quantity(): void
    {
        $product = $this->createCompatibilityProduct();
        $product->update(['stock' => 10]);
        $user = $this->createCustomer();
        $this->seedCompletedOrdersForCustomer($user, 1);

        Sanctum::actingAs($user);

        $response = $this->postJson('/api/checkout', $this->checkoutPayload($product, null, [
            'cart' => [[
                'id' => $product->id,
                'quantity' => 5,
            ]],
        ]));

        $response->assertCreated()
            ->assertJsonPath('order.subtotal_amount', '75.00')
            ->assertJsonPath('order.discount_amount', '2.00')
            ->assertJsonPath('order.total_amount', '75.00');
    }

    public function test_current_order_is_not_counted_for_repeat_customer_offer(): void
    {
        $product = $this->createCompatibilityProduct();
        $user = $this->createCustomer();

        Sanctum::actingAs($user);

        $response = $this->postJson('/api/checkout', $this->checkoutPayload($product));

        $response->assertCreated()
            ->assertJsonPath('order.status', 'pending')
            ->assertJsonPath('order.discount_amount', '0.00')
            ->assertJsonPath('order.total_amount', '17.00');
    }

    public function test_repeat_customer_offer_is_clamped_to_subtotal(): void
    {
        $product = $this->createCompatibilityProduct();
        $product->update([
            'selling_price' => 3,
            'original_price' => 3,
            'stock' => 5,
        ]);
        $user = $this->createCustomer();
        $this->seedCompletedOrdersForCustomer($user, 4);

        Sanctum::actingAs($user);

        $response = $this->postJson('/api/checkout', $this->checkoutPayload($product));

        $response->assertCreated()
            ->assertJsonPath('order.subtotal_amount', '3.00')
            ->assertJsonPath('order.discount_amount', '3.00')
            ->assertJsonPath('order.total_amount', '2.00');
    }

    public function test_existing_orders_are_not_modified_when_repeat_offer_is_applied(): void
    {
        $product = $this->createCompatibilityProduct();
        $user = $this->createCustomer();
        $existingOrder = $this->seedCompletedOrdersForCustomer($user, 1, [
            'discount_amount' => 7,
            'total_amount' => 13,
        ])->first();

        Sanctum::actingAs($user);

        $this->postJson('/api/checkout', $this->checkoutPayload($product))
            ->assertCreated()
            ->assertJsonPath('order.discount_amount', '2.00');

        $existingOrder->refresh();
        $this->assertSame('7.00', $existingOrder->discount_amount);
        $this->assertSame('13.00', $existingOrder->total_amount);
    }

    public function test_checkout_uses_variant_original_price_before_product_original_price(): void
    {
        [$product, $variant] = $this->createProductWithVariant();
        $product->update(['original_price' => 40, 'selling_price' => 22]);
        $variant->update(['original_price' => 35, 'selling_price' => 22]);
        $user = $this->createCustomer();

        Sanctum::actingAs($user);

        $response = $this->postJson('/api/checkout', $this->checkoutPayload($product, $variant));

        $response->assertCreated()
            ->assertJsonPath('order.items.0.price', 22)
            ->assertJsonPath('order.items.0.original_unit_price', '35.00')
            ->assertJsonPath('order.items.0.line_discount_amount', '13.00');
    }

    public function test_checkout_falls_back_to_product_original_price_when_variant_original_price_is_null(): void
    {
        [$product, $variant] = $this->createProductWithVariant();
        $product->update(['original_price' => 30, 'selling_price' => 22]);
        $variant->update(['original_price' => null, 'selling_price' => 22]);
        $user = $this->createCustomer();

        Sanctum::actingAs($user);

        $response = $this->postJson('/api/checkout', $this->checkoutPayload($product, $variant));

        $response->assertCreated()
            ->assertJsonPath('order.items.0.price', 22)
            ->assertJsonPath('order.items.0.original_unit_price', '30.00')
            ->assertJsonPath('order.items.0.line_discount_amount', '8.00');
    }

    public function test_checkout_uses_sold_price_when_no_original_price_exists(): void
    {
        [$product, $variant] = $this->createProductWithVariant();
        $product->update(['original_price' => null, 'selling_price' => 22]);
        $variant->update(['original_price' => null, 'selling_price' => 22]);
        $user = $this->createCustomer();

        Sanctum::actingAs($user);

        $response = $this->postJson('/api/checkout', $this->checkoutPayload($product, $variant));

        $response->assertCreated()
            ->assertJsonPath('order.items.0.price', 22)
            ->assertJsonPath('order.items.0.original_unit_price', '22.00')
            ->assertJsonPath('order.items.0.line_discount_amount', '0.00');
    }

    public function test_checkout_ignores_original_price_that_is_not_above_selling_price(): void
    {
        [$product, $variant] = $this->createProductWithVariant();
        $variant->update(['original_price' => 20, 'selling_price' => 22]);
        $user = $this->createCustomer();

        Sanctum::actingAs($user);

        $response = $this->postJson('/api/checkout', $this->checkoutPayload($product, $variant));

        $response->assertCreated()
            ->assertJsonPath('order.items.0.price', 22)
            ->assertJsonPath('order.items.0.original_unit_price', '22.00')
            ->assertJsonPath('order.items.0.line_discount_amount', '0.00');
    }

    public function test_checkout_rejects_missing_variant_for_variant_product(): void
    {
        [$product, $variant] = $this->createProductWithVariant();
        $user = $this->createCustomer();

        Sanctum::actingAs($user);

        $response = $this->postJson('/api/checkout', $this->checkoutPayload($product, null, [
            'cart' => [[
                'id' => $product->id,
                'quantity' => 1,
            ]],
        ]));

        $response->assertStatus(422)
            ->assertJsonPath('error', 'Please select a product variant');

        $this->assertDatabaseCount('orders', 0);
        $this->assertDatabaseCount('order_items', 0);
    }

    public function test_checkout_preserves_product_level_fallback_for_product_without_variants(): void
    {
        $product = $this->createCompatibilityProduct();
        $user = $this->createCustomer();

        Sanctum::actingAs($user);

        $response = $this->postJson('/api/checkout', $this->checkoutPayload($product, null, [
            'cart' => [[
                'id' => $product->id,
                'quantity' => 2,
            ]],
        ]));

        $response->assertCreated()
            ->assertJsonPath('order.items.0.product_variant_id', null);

        $this->assertDatabaseHas('order_items', [
            'product_id' => $product->id,
            'product_variant_id' => null,
            'quantity' => 2,
        ]);
    }

    public function test_checkout_uses_variant_price_override_and_exposes_variant_order_detail(): void
    {
        [$product, $variant] = $this->createProductWithVariant();
        $variant->update([
            'selling_price' => 18.75,
            'variant_sku' => 'SHIRT-BLK-M-SALE',
        ]);
        $user = $this->createCustomer();

        Sanctum::actingAs($user);

        $checkoutResponse = $this->postJson('/api/checkout', $this->checkoutPayload($product, $variant, [
            'payment_method' => 'ABA',
            'cart' => [[
                'id' => $product->id,
                'product_variant_id' => $variant->id,
                'quantity' => 2,
                'options' => [
                    'color' => 'Black',
                    'size' => 'M',
                ],
            ]],
        ]));

        $checkoutResponse->assertCreated()
            ->assertJsonPath('order.payment_method', 'ABA')
            ->assertJsonPath('order.subtotal_amount', '37.50')
            ->assertJsonPath('order.total_amount', '39.50')
            ->assertJsonPath('order.items.0.price', 18.75)
            ->assertJsonPath('order.items.0.product_variant_id', $variant->id);

        $orderId = $checkoutResponse->json('order.id');

        $this->getJson("/api/orders/{$orderId}")
            ->assertOk()
            ->assertJsonPath('items.0.product_variant_id', $variant->id)
            ->assertJsonPath('items.0.variant.variant_sku', 'SHIRT-BLK-M-SALE')
            ->assertJsonPath('items.0.variant.color', 'Black')
            ->assertJsonPath('items.0.variant.size', 'M')
            ->assertJsonPath('items.0.variant.size_type', 'clothing')
            ->assertJsonPath('items.0.price', 18.75);

        $this->assertSame(7, (int) $variant->refresh()->stock_quantity);
    }

    public function test_checkout_uses_product_price_when_variant_price_is_null(): void
    {
        [$product, $variant] = $this->createProductWithVariant();
        $variant->update(['selling_price' => null]);
        $user = $this->createCustomer();

        Sanctum::actingAs($user);

        $response = $this->postJson('/api/checkout', $this->checkoutPayload($product, $variant, [
            'cart' => [[
                'id' => $product->id,
                'product_variant_id' => $variant->id,
                'quantity' => 2,
            ]],
        ]));

        $response->assertCreated()
            ->assertJsonPath('order.subtotal_amount', '40.00')
            ->assertJsonPath('order.items.0.price', 20);
    }

    public function test_checkout_accepts_supported_blue_boy_payment_methods(): void
    {
        [$product, $variant] = $this->createProductWithVariant();
        $user = $this->createCustomer();

        Sanctum::actingAs($user);

        foreach (['ABA', 'ACLEDA', 'KHQR'] as $paymentMethod) {
            $response = $this->postJson('/api/checkout', $this->checkoutPayload($product, $variant, [
                'payment_method' => $paymentMethod,
                'cart' => [[
                    'id' => $product->id,
                    'product_variant_id' => $variant->id,
                    'quantity' => 1,
                ]],
            ]));

            $response->assertCreated()
                ->assertJsonPath('order.order_type', 'online')
                ->assertJsonPath('order.payment_method', $paymentMethod)
                ->assertJsonPath('order.items.0.product_variant_id', $variant->id);
        }
    }

    public function test_aba_online_checkout_creates_pending_payment_transaction(): void
    {
        Http::fake();
        [$product, $variant] = $this->createProductWithVariant();
        $user = $this->createCustomer();

        Sanctum::actingAs($user);

        $response = $this->postJson('/api/checkout', $this->checkoutPayload($product, $variant, [
            'payment_method' => 'ABA',
        ]));

        $response->assertCreated()
            ->assertJsonPath('order.payment_method', 'ABA')
            ->assertJsonPath('payment_transaction.provider', 'aba_payway')
            ->assertJsonPath('payment_transaction.payment_method', 'ABA')
            ->assertJsonPath('payment_transaction.status', 'pending')
            ->assertJsonPath('payment_transaction.amount', '22.00')
            ->assertJsonPath('payment_transaction.currency', 'USD');

        $merchantTranId = $response->json('payment_transaction.merchant_tran_id');

        $this->assertNotEmpty($merchantTranId);
        $this->assertLessThanOrEqual(20, strlen($merchantTranId));
        $this->assertSame($merchantTranId, $response->json('payment_simulator.merchant_tran_id'));
        $this->assertSame("/payment-simulator/{$merchantTranId}", $response->json('payment_simulator.redirect_url'));
        $this->assertDatabaseHas('payment_transactions', [
            'order_id' => $response->json('order.id'),
            'provider' => 'aba_payway',
            'payment_method' => 'ABA',
            'status' => 'pending',
            'merchant_tran_id' => $merchantTranId,
            'amount' => 22,
            'currency' => 'USD',
        ]);
        $this->assertSame(7, (int) $variant->refresh()->stock_quantity);
        $this->assertDatabaseCount('stock_movements', 0);
        Http::assertNotSent(fn ($request) => $request->url() === 'https://sandbox.example.invalid/payway/generate-qr');
    }

    public function test_payway_enabled_checkout_returns_generate_qr_payment_object_without_approving_payment(): void
    {
        config(['payway.enabled' => true]);
        Http::fake([
            'https://sandbox.example.invalid/payway/generate-qr' => Http::response($this->payWayQrSuccessResponse(), 200),
        ]);
        [$product, $variant] = $this->createProductWithVariant();
        $user = $this->createCustomer();

        Sanctum::actingAs($user);

        $response = $this->postJson('/api/checkout', $this->checkoutPayload($product, $variant, [
            'payment_method' => 'ABA',
        ]));

        $response->assertCreated()
            ->assertJsonPath('order.payment_method', 'ABA')
            ->assertJsonPath('order.status', 'pending')
            ->assertJsonPath('payment_transaction.status', 'pending')
            ->assertJsonPath('payment_gateway.provider', 'aba_payway')
            ->assertJsonPath('payment_gateway.mode', 'generate_qr')
            ->assertJsonPath('payment_gateway.status', 'pending')
            ->assertJsonPath('payment_gateway.qr_string', 'FAKE-KHQR-STRING')
            ->assertJsonPath('payment_gateway.qr_image', 'data:image/png;base64,FAKEQR')
            ->assertJsonPath('payment_gateway.abapay_deeplink', 'abamobilebank://fake-payway')
            ->assertJsonPath('payment_gateway.amount', 22)
            ->assertJsonPath('payment_gateway.currency', 'USD')
            ->assertJsonPath('payment_simulator', null);

        $merchantTranId = $response->json('payment_transaction.merchant_tran_id');
        $transaction = PaymentTransaction::where('merchant_tran_id', $merchantTranId)->firstOrFail();
        $order = Order::findOrFail($response->json('order.id'));

        $this->assertLessThanOrEqual(20, strlen($merchantTranId));
        $this->assertSame(1, $this->payWayQrRequestCount());
        Http::assertSent(function ($request) use ($merchantTranId) {
            $data = $request->data();

            return $request->url() === 'https://sandbox.example.invalid/payway/generate-qr'
                && $data['tran_id'] === $merchantTranId
                && $data['amount'] === '22.00'
                && $data['currency'] === 'USD'
                && $data['callback_url'] === base64_encode('https://shop.example.test/api/payway/callback')
                && $data['lifetime'] === '6'
                && $data['qr_image_template'] === 'template3_color'
                && isset($data['hash']);
        });

        $this->assertSame('pending', $transaction->status);
        $this->assertSame('pending', $order->status);
        $this->assertFalse((bool) ($order->is_checked ?? false));
        $this->assertSame($merchantTranId, $response->json('payment_gateway.merchant_tran_id'));
        $this->assertArrayNotHasKey('hash', $transaction->request_payload);
        $this->assertArrayNotHasKey('api_key', $transaction->request_payload);
        $this->assertSame('FAKE-KHQR-STRING', $transaction->response_payload['qr_string']);
        $this->assertSame('data:image/png;base64,FAKEQR', $transaction->response_payload['qr_image']);
        $this->assertSame('abamobilebank://fake-payway', $transaction->response_payload['abapay_deeplink']);
        $this->assertNotNull($transaction->expires_at);
        $this->assertSame(7, (int) $variant->refresh()->stock_quantity);
        $this->assertDatabaseCount('stock_movements', 0);
    }

    public function test_payway_enabled_checkout_handles_generate_qr_gateway_failure_safely(): void
    {
        config(['payway.enabled' => true]);
        Http::fake([
            'https://sandbox.example.invalid/payway/generate-qr' => Http::response([
                'status' => [
                    'code' => '1',
                    'message' => 'Fake PayWay rejected QR creation.',
                ],
            ], 200),
        ]);
        [$product, $variant] = $this->createProductWithVariant();
        $user = $this->createCustomer();

        Sanctum::actingAs($user);

        $response = $this->postJson('/api/checkout', $this->checkoutPayload($product, $variant, [
            'payment_method' => 'ABA',
        ]));

        $response->assertStatus(422)
            ->assertJsonPath('error_code', 'payway_qr_failed')
            ->assertJsonPath('order.status', 'pending')
            ->assertJsonPath('payment_transaction.status', 'failed');

        $transaction = PaymentTransaction::firstOrFail();
        $order = Order::firstOrFail();

        $this->assertSame('failed', $transaction->status);
        $this->assertSame('payway_qr_status_error', $transaction->failure_code);
        $this->assertSame('pending', $order->status);
        $this->assertFalse((bool) ($order->is_checked ?? false));
        $this->assertSame(7, (int) $variant->refresh()->stock_quantity);
        $this->assertDatabaseCount('stock_movements', 0);
        $this->assertSame(1, $this->payWayQrRequestCount());
    }

    public function test_failed_checkout_qr_can_retry_same_order_without_creating_another_order(): void
    {
        config(['payway.enabled' => true]);
        Http::fake([
            'https://sandbox.example.invalid/payway/generate-qr' => Http::sequence()
                ->push(['status' => ['code' => '1', 'message' => 'Fake PayWay rejected QR creation.']], 200)
                ->push($this->payWayQrSuccessResponse(), 200),
        ]);
        [$product, $variant] = $this->createProductWithVariant();
        $user = $this->createCustomer();
        Sanctum::actingAs($user);

        $checkout = $this->postJson('/api/checkout', $this->checkoutPayload($product, $variant, [
            'payment_method' => 'ABA',
        ]))->assertUnprocessable()
            ->assertJsonPath('error_code', 'payway_qr_failed')
            ->assertJsonPath('order.status', 'pending')
            ->assertJsonPath('payment_transaction.status', 'failed');

        $orderId = $checkout->json('order.id');
        $originalTotals = Order::findOrFail($orderId)->only([
            'subtotal_amount', 'discount_amount', 'shipping_fee', 'total_amount',
        ]);
        $failedMerchantTranId = $checkout->json('payment_transaction.merchant_tran_id');
        $this->assertNotEmpty($failedMerchantTranId);
        $this->assertSame(1, Order::count());
        $this->assertSame(1, PaymentTransaction::where('order_id', $orderId)->count());

        $retry = $this->postJson("/api/payment-gateway/payway/{$failedMerchantTranId}/retry")
            ->assertCreated()
            ->assertJsonPath('outcome', 'retry_created')
            ->assertJsonPath('payment_transaction.order_id', $orderId)
            ->assertJsonPath('payment_transaction.status', 'pending')
            ->assertJsonPath('payment_gateway.mode', 'generate_qr');

        $this->assertNotSame($failedMerchantTranId, $retry->json('payment_transaction.merchant_tran_id'));
        $this->assertSame(1, Order::count());
        $this->assertSame(2, PaymentTransaction::where('order_id', $orderId)->count());
        $this->assertSame('failed', PaymentTransaction::where('merchant_tran_id', $failedMerchantTranId)->value('status'));
        $this->assertSame($originalTotals, Order::findOrFail($orderId)->only([
            'subtotal_amount', 'discount_amount', 'shipping_fee', 'total_amount',
        ]));
        $this->assertSame(7, (int) $variant->refresh()->stock_quantity);
        $this->assertDatabaseCount('stock_movements', 0);
        $this->assertSame(2, $this->payWayQrRequestCount());

        // A second retry click against the stale failed transaction cannot add
        // another attempt while the newly-created attempt remains active.
        $this->postJson("/api/payment-gateway/payway/{$failedMerchantTranId}/retry")
            ->assertUnprocessable();
        $this->assertSame(1, Order::count());
        $this->assertSame(2, PaymentTransaction::where('order_id', $orderId)->count());
        $this->assertSame(2, $this->payWayQrRequestCount());
    }

    public function test_payway_enabled_checkout_handles_malformed_generate_qr_response_safely(): void
    {
        config(['payway.enabled' => true]);
        Http::fake([
            'https://sandbox.example.invalid/payway/generate-qr' => Http::response('not-json', 200),
        ]);
        [$product, $variant] = $this->createProductWithVariant();
        $user = $this->createCustomer();

        Sanctum::actingAs($user);

        $response = $this->postJson('/api/checkout', $this->checkoutPayload($product, $variant, [
            'payment_method' => 'ABA',
        ]));

        $response->assertStatus(422)
            ->assertJsonPath('error_code', 'payway_qr_failed')
            ->assertJsonPath('payment_transaction.status', 'failed');

        $transaction = PaymentTransaction::firstOrFail();
        $order = Order::firstOrFail();

        $this->assertSame('payway_qr_malformed_response', $transaction->failure_code);
        $this->assertSame('pending', $order->status);
        $this->assertSame(7, (int) $variant->refresh()->stock_quantity);
        $this->assertDatabaseCount('stock_movements', 0);
    }

    public function test_payway_generate_qr_success_then_verified_callback_completes_order_once(): void
    {
        config(['payway.enabled' => true]);
        Http::fake([
            'https://sandbox.example.invalid/payway/generate-qr' => Http::response($this->payWayQrSuccessResponse(), 200),
        ]);
        [$product, $variant] = $this->createProductWithVariant();
        $user = $this->createCustomer();

        Sanctum::actingAs($user);

        $checkoutResponse = $this->postJson('/api/checkout', $this->checkoutPayload($product, $variant, [
            'payment_method' => 'ABA',
        ]))->assertCreated();
        $merchantTranId = $checkoutResponse->json('payment_transaction.merchant_tran_id');
        $transaction = PaymentTransaction::where('merchant_tran_id', $merchantTranId)->firstOrFail();
        $callbackPayload = [
            'tran_id' => $merchantTranId,
            'payment_amount' => $transaction->amount,
            'payment_currency' => $transaction->currency,
            'status' => '0',
            'transaction_id' => 'FAKE-GATEWAY-ID',
            'apv' => 'FAKE-APPROVAL',
        ];
        $signature = $this->payWayService()->generateOfficialCallbackHash($callbackPayload);
        Http::fake([
            'https://sandbox.example.invalid/payway/check-transaction-2' => Http::response(
                $this->payWayCheckTransactionResponse($transaction, 'FAKE-APPROVAL'),
                200
            ),
        ]);

        $this->withHeaders([PayWayService::CALLBACK_SIGNATURE_HEADER => $signature])
            ->postJson('/api/payway/callback', $callbackPayload)
            ->assertOk()
            ->assertJsonPath('status', 'approved')
            ->assertJsonPath('order_status', 'completed');

        $this->withHeaders([PayWayService::CALLBACK_SIGNATURE_HEADER => $signature])
            ->postJson('/api/payway/callback', $callbackPayload)
            ->assertOk()
            ->assertJsonPath('status', 'approved');

        $order = Order::findOrFail($checkoutResponse->json('order.id'));

        $this->assertSame('approved', $transaction->refresh()->status);
        $this->assertSame('completed', $order->status);
        $this->assertFalse((bool) ($order->is_checked ?? false));
        $this->assertSame(6, (int) $variant->refresh()->stock_quantity);
        $this->assertSame(6, (int) $product->refresh()->stock);
        $this->assertDatabaseCount('stock_movements', 1);
    }

    public function test_customer_payway_transaction_route_requires_owner(): void
    {
        config(['payway.enabled' => true]);
        Http::fake([
            'https://sandbox.example.invalid/payway/generate-qr' => Http::response($this->payWayQrSuccessResponse(), 200),
        ]);
        [$product, $variant] = $this->createProductWithVariant();
        $owner = $this->createCustomer();
        $otherCustomer = $this->createCustomer();

        Sanctum::actingAs($owner);

        $checkoutResponse = $this->postJson('/api/checkout', $this->checkoutPayload($product, $variant, [
            'payment_method' => 'ABA',
        ]))->assertCreated();
        $merchantTranId = $checkoutResponse->json('payment_transaction.merchant_tran_id');

        $this->getJson("/api/payment-gateway/payway/{$merchantTranId}")
            ->assertOk()
            ->assertJsonPath('payment_transaction.merchant_tran_id', $merchantTranId);

        Sanctum::actingAs($otherCustomer);

        $this->getJson("/api/payment-gateway/payway/{$merchantTranId}")
            ->assertNotFound();
    }

    public function test_non_aba_checkout_does_not_create_payment_transaction(): void
    {
        Http::fake();
        [$product, $variant] = $this->createProductWithVariant();
        $user = $this->createCustomer();

        Sanctum::actingAs($user);

        foreach (['ACLEDA', 'KHQR'] as $paymentMethod) {
            $response = $this->postJson('/api/checkout', $this->checkoutPayload($product, $variant, [
                'payment_method' => $paymentMethod,
            ]));

            $response->assertCreated()
                ->assertJsonPath('order.payment_method', $paymentMethod)
                ->assertJsonPath('payment_transaction', null)
                ->assertJsonPath('payment_simulator', null);
        }

        $this->assertDatabaseCount('payment_transactions', 0);
        Http::assertNotSent(fn ($request) => $request->url() === 'https://sandbox.example.invalid/payway/generate-qr');
    }

    public function test_customer_simulator_route_returns_correct_transaction_details(): void
    {
        [$product, $variant] = $this->createProductWithVariant();
        $user = $this->createCustomer();

        Sanctum::actingAs($user);

        $checkoutResponse = $this->postJson('/api/checkout', $this->checkoutPayload($product, $variant, [
            'payment_method' => 'ABA',
        ]));

        $merchantTranId = $checkoutResponse->json('payment_transaction.merchant_tran_id');

        $this->getJson("/api/payment-gateway-simulator/payway/{$merchantTranId}")
            ->assertOk()
            ->assertJsonPath('payment_transaction.order_id', $checkoutResponse->json('order.id'))
            ->assertJsonPath('payment_transaction.merchant_tran_id', $merchantTranId)
            ->assertJsonPath('payment_transaction.amount', '22.00')
            ->assertJsonPath('payment_transaction.currency', 'USD')
            ->assertJsonPath('payment_transaction.payment_method', 'ABA')
            ->assertJsonPath('payment_transaction.status', 'pending');
    }

    public function test_customer_simulator_approved_completes_order_and_deducts_stock_once(): void
    {
        Http::fake();
        [$product, $variant] = $this->createProductWithVariant();
        $user = $this->createCustomer();

        Sanctum::actingAs($user);

        $checkoutResponse = $this->postJson('/api/checkout', $this->checkoutPayload($product, $variant, [
            'payment_method' => 'ABA',
        ]));
        $merchantTranId = $checkoutResponse->json('payment_transaction.merchant_tran_id');

        $this->postJson("/api/payment-gateway-simulator/payway/{$merchantTranId}", [
            'result' => 'approved',
        ])->assertOk()
            ->assertJsonPath('callback_result.status', 'approved')
            ->assertJsonPath('callback_result.order_status', 'completed')
            ->assertJsonPath('payment_transaction.status', 'approved')
            ->assertJsonPath('payment_transaction.order.status', 'completed');

        $transaction = PaymentTransaction::where('merchant_tran_id', $merchantTranId)->firstOrFail();
        $order = Order::findOrFail($checkoutResponse->json('order.id'));

        $this->assertSame('approved', $transaction->status);
        $this->assertSame('completed', $order->status);
        $this->assertFalse((bool) ($order->is_checked ?? false));
        $this->assertSame(6, (int) $variant->refresh()->stock_quantity);
        $this->assertSame(6, (int) $product->refresh()->stock);
        $this->assertDatabaseHas('stock_movements', [
            'product_id' => $product->id,
            'product_variant_id' => $variant->id,
            'user_id' => $user->id,
            'order_id' => $order->id,
            'type' => 'sale',
            'quantity_change' => -1,
            'stock_before' => 7,
            'stock_after' => 6,
        ]);

        $this->postJson("/api/payment-gateway-simulator/payway/{$merchantTranId}", [
            'result' => 'approved',
        ])->assertOk()
            ->assertJsonPath('payment_transaction.status', 'approved')
            ->assertJsonPath('payment_transaction.order.status', 'completed');

        $this->assertSame(6, (int) $variant->refresh()->stock_quantity);
        $this->assertSame(6, (int) $product->refresh()->stock);
        $this->assertDatabaseCount('stock_movements', 1);
        Http::assertNotSent(
            fn ($request) => $request->url() === 'https://sandbox.example.invalid/payway/check-transaction-2'
        );
    }

    public function test_official_status_zero_callback_completes_order_and_deducts_stock_once(): void
    {
        [$product, $variant] = $this->createProductWithVariant();
        $user = $this->createCustomer();

        Sanctum::actingAs($user);

        $checkoutResponse = $this->postJson('/api/checkout', $this->checkoutPayload($product, $variant, [
            'payment_method' => 'ABA',
        ]));
        $merchantTranId = $checkoutResponse->json('payment_transaction.merchant_tran_id');
        $transaction = PaymentTransaction::where('merchant_tran_id', $merchantTranId)->firstOrFail();
        $order = Order::findOrFail($checkoutResponse->json('order.id'));
        $order->forceFill(['is_checked' => true])->save();
        $payload = [
            'tran_id' => $merchantTranId,
            'payment_amount' => $transaction->amount,
            'payment_currency' => $transaction->currency,
            'status' => 0,
            'transaction_id' => 'FAKE-GATEWAY-ID',
            'apv' => 'FAKE-APPROVAL',
        ];
        $signature = $this->payWayService()->generateOfficialCallbackHash($payload);
        config(['payway.enabled' => true]);
        Http::fake([
            'https://sandbox.example.invalid/payway/check-transaction-2' => Http::response(
                $this->payWayCheckTransactionResponse($transaction, 'FAKE-APPROVAL'),
                200
            ),
        ]);

        $this->withHeaders([PayWayService::CALLBACK_SIGNATURE_HEADER => $signature])
            ->postJson('/api/payway/callback', $payload)
            ->assertOk()
            ->assertJsonPath('status', 'approved')
            ->assertJsonPath('order_status', 'completed');

        $this->withHeaders([PayWayService::CALLBACK_SIGNATURE_HEADER => $signature])
            ->postJson('/api/payway/callback', $payload)
            ->assertOk()
            ->assertJsonPath('status', 'approved');

        $order->refresh();

        $this->assertSame('approved', $transaction->refresh()->status);
        $this->assertSame('completed', $order->status);
        $this->assertTrue((bool) $order->is_checked);
        $this->assertSame(6, (int) $variant->refresh()->stock_quantity);
        $this->assertSame(6, (int) $product->refresh()->stock);
        $this->assertDatabaseCount('stock_movements', 1);
    }

    public function test_customer_simulator_pending_keeps_payment_pending(): void
    {
        [$product, $variant] = $this->createProductWithVariant();
        $user = $this->createCustomer();

        Sanctum::actingAs($user);

        $checkoutResponse = $this->postJson('/api/checkout', $this->checkoutPayload($product, $variant, [
            'payment_method' => 'ABA',
        ]));
        $merchantTranId = $checkoutResponse->json('payment_transaction.merchant_tran_id');

        $this->postJson("/api/payment-gateway-simulator/payway/{$merchantTranId}", [
            'result' => 'pending',
        ])->assertOk()
            ->assertJsonPath('payment_transaction.status', 'pending');

        $order = Order::findOrFail($checkoutResponse->json('order.id'));

        $this->assertSame('pending', PaymentTransaction::where('merchant_tran_id', $merchantTranId)->firstOrFail()->status);
        $this->assertSame('pending', $order->status);
        $this->assertSame(7, (int) $variant->refresh()->stock_quantity);
        $this->assertDatabaseCount('stock_movements', 0);
    }

    public function test_customer_simulator_declined_updates_payment_status(): void
    {
        [$product, $variant] = $this->createProductWithVariant();
        $user = $this->createCustomer();

        Sanctum::actingAs($user);

        $checkoutResponse = $this->postJson('/api/checkout', $this->checkoutPayload($product, $variant, [
            'payment_method' => 'ABA',
        ]));
        $merchantTranId = $checkoutResponse->json('payment_transaction.merchant_tran_id');

        $this->postJson("/api/payment-gateway-simulator/payway/{$merchantTranId}", [
            'result' => 'declined',
        ])->assertOk()
            ->assertJsonPath('payment_transaction.status', 'declined');

        $transaction = PaymentTransaction::where('merchant_tran_id', $merchantTranId)->firstOrFail();
        $order = Order::findOrFail($checkoutResponse->json('order.id'));

        $this->assertSame('declined', $transaction->status);
        $this->assertSame('simulator_declined', $transaction->failure_code);
        $this->assertSame('pending', $order->status);
        $this->assertSame(7, (int) $variant->refresh()->stock_quantity);
        $this->assertDatabaseCount('stock_movements', 0);
    }

    public function test_declined_customer_payment_can_retry_with_new_attempt_and_approved_retry_completes_order_once(): void
    {
        [$product, $variant] = $this->createProductWithVariant();
        $user = $this->createCustomer();

        Sanctum::actingAs($user);

        $checkoutResponse = $this->postJson('/api/checkout', $this->checkoutPayload($product, $variant, [
            'payment_method' => 'ABA',
        ]));
        $orderId = $checkoutResponse->json('order.id');
        $originalMerchantTranId = $checkoutResponse->json('payment_transaction.merchant_tran_id');

        $this->postJson("/api/payment-gateway-simulator/payway/{$originalMerchantTranId}", [
            'result' => 'declined',
        ])->assertOk()
            ->assertJsonPath('payment_transaction.status', 'declined');

        $this->postJson("/api/payment-gateway-simulator/payway/{$originalMerchantTranId}", [
            'result' => 'approved',
        ])->assertStatus(422)
            ->assertJsonPath('callback_result.error_code', 'payway_callback_rejected');

        $retryResponse = $this->postJson("/api/payment-gateway-simulator/payway/{$originalMerchantTranId}/retry")
            ->assertCreated()
            ->assertJsonPath('payment_transaction.status', 'pending')
            ->assertJsonPath('payment_transaction.order_id', $orderId);

        $retryMerchantTranId = $retryResponse->json('payment_transaction.merchant_tran_id');

        $this->assertNotSame($originalMerchantTranId, $retryMerchantTranId);

        $this->postJson("/api/payment-gateway-simulator/payway/{$retryMerchantTranId}", [
            'result' => 'approved',
        ])->assertOk()
            ->assertJsonPath('payment_transaction.status', 'approved')
            ->assertJsonPath('payment_transaction.order.status', 'completed');

        $originalTransaction = PaymentTransaction::where('merchant_tran_id', $originalMerchantTranId)->firstOrFail();
        $retryTransaction = PaymentTransaction::where('merchant_tran_id', $retryMerchantTranId)->firstOrFail();
        $order = Order::findOrFail($orderId);

        $this->assertSame('declined', $originalTransaction->status);
        $this->assertSame('approved', $retryTransaction->status);
        $this->assertSame('completed', $order->status);
        $this->assertFalse((bool) ($order->is_checked ?? false));
        $this->assertSame(6, (int) $variant->refresh()->stock_quantity);
        $this->assertSame(6, (int) $product->refresh()->stock);
        $this->assertDatabaseCount('payment_transactions', 2);
        $this->assertDatabaseCount('stock_movements', 1);
        $this->assertDatabaseHas('stock_movements', [
            'order_id' => $order->id,
            'product_variant_id' => $variant->id,
            'type' => 'sale',
            'quantity_change' => -1,
            'stock_before' => 7,
            'stock_after' => 6,
        ]);
    }

    public function test_pending_online_checkout_does_not_send_preparation_notification(): void
    {
        $this->fakeTelegramNotifications();
        [$product, $variant] = $this->createProductWithVariant();
        $user = $this->createCustomer();

        Sanctum::actingAs($user);

        $this->postJson('/api/checkout', $this->checkoutPayload($product, $variant, [
            'payment_method' => 'ABA',
        ]))->assertCreated();

        $order = Order::findOrFail($this->latestOrderId());

        $this->assertCount(0, $this->telegramMessages());
        $this->assertCount(0, $this->telegramEdits());
        $this->assertSame('pending', $order->status);
        $this->assertNull($order->telegram_notified_at);
        $this->assertNull($order->telegram_preparation_notified_at);
    }

    public function test_aba_approval_sends_one_preparation_notification_without_payment_updates(): void
    {
        $this->fakeTelegramNotifications();
        [$product, $variant] = $this->createProductWithVariant();
        $user = $this->createCustomer();

        Sanctum::actingAs($user);

        $checkoutResponse = $this->postJson('/api/checkout', $this->checkoutPayload($product, $variant, [
            'payment_method' => 'ABA',
        ]));
        $merchantTranId = $checkoutResponse->json('payment_transaction.merchant_tran_id');

        $this->postJson("/api/payment-gateway-simulator/payway/{$merchantTranId}", [
            'result' => 'approved',
        ])->assertOk();

        $this->postJson("/api/payment-gateway-simulator/payway/{$merchantTranId}", [
            'result' => 'approved',
        ])->assertOk();

        $messages = $this->telegramMessages();
        $edits = $this->telegramEdits();
        $order = Order::findOrFail($checkoutResponse->json('order.id'));

        $this->assertCount(1, $messages);
        $this->assertCount(0, $edits);
        $this->assertStringContainsString('Order #' . $order->id, $messages[0]);
        $this->assertStringNotContainsString('Payment Status', $messages[0]);
        $this->assertStringNotContainsString('Total:</b>', $messages[0]);
        $this->assertNotNull($order->refresh()->telegram_preparation_notified_at);
        $this->assertSame(6, (int) $variant->refresh()->stock_quantity);
        $this->assertDatabaseCount('stock_movements', 1);
    }

    public function test_admin_completion_sends_one_preparation_notification_and_repeated_completion_does_not_duplicate(): void
    {
        $this->fakeTelegramNotifications();
        [$product, $variant] = $this->createProductWithVariant();
        $customer = $this->createCustomer();
        Sanctum::actingAs($customer);
        $checkout = $this->postJson('/api/checkout', $this->checkoutPayload($product, $variant))->assertCreated();
        $orderId = $checkout->json('order.id');

        $this->assertCount(0, $this->telegramMessages());
        $admin = $this->createAdmin();
        Sanctum::actingAs($admin);
        $this->putJson("/api/orders/{$orderId}/status", ['status' => 'completed'])->assertOk();
        $this->putJson("/api/orders/{$orderId}/status", ['status' => 'completed'])->assertOk();

        $this->assertCount(1, $this->telegramMessages());
        $this->assertNotNull(Order::findOrFail($orderId)->telegram_preparation_notified_at);
    }

    public function test_preparation_telegram_http_request_runs_without_an_open_database_transaction(): void
    {
        config([
            'services.telegram.bot_token' => 'test-bot-token',
            'services.telegram.orders_chat_id' => '123456',
            'services.telegram.frontend_url' => 'https://shop.example.test',
        ]);
        Http::fake([
            'https://api.telegram.org/bottest-bot-token/sendMessage' => function () {
                $this->assertSame(0, DB::transactionLevel());

                return Http::response(['ok' => true, 'result' => ['message_id' => 1001]]);
            },
        ]);
        $order = $this->createCompletedOnlineOrderForPreparation();

        app(\App\Services\TelegramOrderNotifier::class)->sendOrderPreparationNotification($order);

        $this->assertNotNull($order->refresh()->telegram_preparation_notified_at);
    }

    public function test_competing_preparation_notifier_calls_recheck_timestamp_and_send_once(): void
    {
        $this->fakeTelegramNotifications();
        $order = $this->createCompletedOnlineOrderForPreparation();
        $notifier = app(\App\Services\TelegramOrderNotifier::class);

        $notifier->sendOrderPreparationNotification($order);
        $notifier->sendOrderPreparationNotification($order);

        $this->assertCount(1, $this->telegramMessages());
        $this->assertNotNull($order->refresh()->telegram_preparation_notified_at);
    }

    public function test_failed_preparation_send_releases_lock_and_allows_a_later_retry(): void
    {
        config([
            'services.telegram.bot_token' => 'test-bot-token',
            'services.telegram.orders_chat_id' => '123456',
            'services.telegram.frontend_url' => 'https://shop.example.test',
        ]);
        $sendCount = 0;
        Http::fake([
            'https://api.telegram.org/bottest-bot-token/sendMessage' => function () use (&$sendCount) {
                $sendCount++;

                return $sendCount === 1
                    ? Http::response(['ok' => false], 500)
                    : Http::response(['ok' => true, 'result' => ['message_id' => 1002]]);
            },
        ]);
        $order = $this->createCompletedOnlineOrderForPreparation();
        $notifier = app(\App\Services\TelegramOrderNotifier::class);

        $notifier->sendOrderPreparationNotification($order);
        $this->assertNull($order->refresh()->telegram_preparation_notified_at);

        $notifier->sendOrderPreparationNotification($order);

        $this->assertSame(2, $sendCount);
        $this->assertNotNull($order->refresh()->telegram_preparation_notified_at);
    }

    public function test_preparation_notifier_uses_120_second_lock_and_10_second_wait(): void
    {
        $lock = \Mockery::mock(Lock::class);
        $lock->shouldReceive('block')
            ->once()
            ->with(10, \Mockery::type(\Closure::class))
            ->andReturnUsing(fn (int $seconds, callable $callback) => $callback());
        Cache::shouldReceive('lock')
            ->once()
            ->with('telegram:order-preparation:987654', 120)
            ->andReturn($lock);
        $order = new Order;
        $order->id = 987654;

        app(\App\Services\TelegramOrderNotifier::class)->sendOrderPreparationNotification($order);
    }

    public function test_preparation_lock_timeout_rechecks_and_exits_if_another_caller_notified(): void
    {
        $this->fakeTelegramNotifications();
        $order = $this->createCompletedOnlineOrderForPreparation();
        $lock = \Mockery::mock(Lock::class);
        $lock->shouldReceive('block')
            ->once()
            ->andReturnUsing(function () use ($order) {
                $order->forceFill(['telegram_preparation_notified_at' => now()])->save();

                throw new LockTimeoutException;
            });
        Cache::shouldReceive('lock')
            ->once()
            ->with('telegram:order-preparation:' . $order->id, 120)
            ->andReturn($lock);

        app(\App\Services\TelegramOrderNotifier::class)->sendOrderPreparationNotification($order);

        $this->assertCount(0, $this->telegramMessages());
        $this->assertNotNull($order->refresh()->telegram_preparation_notified_at);
    }

    public function test_preparation_lock_timeout_returns_without_fabricating_delivery_when_still_unnotified(): void
    {
        $this->fakeTelegramNotifications();
        Log::spy();
        $order = $this->createCompletedOnlineOrderForPreparation();
        $lock = \Mockery::mock(Lock::class);
        $lock->shouldReceive('block')->once()->andThrow(new LockTimeoutException);
        Cache::shouldReceive('lock')
            ->once()
            ->with('telegram:order-preparation:' . $order->id, 120)
            ->andReturn($lock);

        app(\App\Services\TelegramOrderNotifier::class)->sendOrderPreparationNotification($order);

        $this->assertCount(0, $this->telegramMessages());
        $this->assertNull($order->refresh()->telegram_preparation_notified_at);
        Log::shouldHaveReceived('warning')->withArgs(function ($message, $context) use ($order) {
            return str_contains($message, 'not sent because its lock wait expired')
                && $context['order_id'] === $order->id;
        });
    }

    public function test_preparation_notifier_skips_non_completed_and_walk_in_orders(): void
    {
        $this->fakeTelegramNotifications();
        $pendingOrder = $this->createCompletedOnlineOrderForPreparation();
        $pendingOrder->status = 'pending';
        $pendingOrder->save();
        $walkInOrder = $this->createCompletedOnlineOrderForPreparation();
        $walkInOrder->order_type = 'walk_in';
        $walkInOrder->save();
        $notifier = app(\App\Services\TelegramOrderNotifier::class);

        $notifier->sendOrderPreparationNotification($pendingOrder);
        $notifier->sendOrderPreparationNotification($walkInOrder);

        $this->assertCount(0, $this->telegramMessages());
        $this->assertNull($pendingOrder->refresh()->telegram_preparation_notified_at);
        $this->assertNull($walkInOrder->refresh()->telegram_preparation_notified_at);
    }

    public function test_recompletion_after_leaving_completed_does_not_duplicate_preparation_notification(): void
    {
        $this->fakeTelegramNotifications();
        [$product, $variant] = $this->createProductWithVariant();
        $customer = $this->createCustomer();
        Sanctum::actingAs($customer);
        $orderId = $this->postJson('/api/checkout', $this->checkoutPayload($product, $variant))
            ->assertCreated()->json('order.id');

        $admin = $this->createAdmin();
        Sanctum::actingAs($admin);
        $this->putJson("/api/orders/{$orderId}/status", ['status' => 'completed'])->assertOk();
        $this->putJson("/api/orders/{$orderId}/status", ['status' => 'pending'])->assertOk();
        $this->putJson("/api/orders/{$orderId}/status", ['status' => 'cancelled'])->assertOk();
        $this->putJson("/api/orders/{$orderId}/status", ['status' => 'completed'])->assertOk();

        $this->assertCount(1, $this->telegramMessages());
        $this->assertNotNull(Order::findOrFail($orderId)->telegram_preparation_notified_at);
    }

    public function test_preparation_message_includes_delivery_snapshots_but_excludes_private_and_payment_details(): void
    {
        [$product, $variant] = $this->createProductWithVariant();
        $user = $this->createCustomer();
        Sanctum::actingAs($user);
        $response = $this->postJson('/api/checkout', $this->checkoutPayload($product, $variant, [
            'payment_method' => 'ABA',
        ]))->assertCreated();
        $order = Order::with('items')->findOrFail($response->json('order.id'));

        $message = $this->buildTelegramMessage($order);

        foreach ([
            'Order #' . $order->id,
            $order->customer_name,
            $order->customer_phone,
            'Delivery Method:</b> VET',
            'House 12, Street 34',
            'Serei Saophoan',
            $product->name,
            $product->product_code,
            'Color:</b> Black',
            'Size:</b> M',
            'Qty:</b> 1',
            'Call before delivery',
        ] as $expected) {
            $this->assertStringContainsString($expected, $message);
        }
        foreach ([$user->email, $order->telegram_number, 'Subtotal', 'Discount', 'Shipping Fee', 'Total:', '$20.00', 'ABA', 'Payment Status', 'pending', 'Completed'] as $privateOrPaymentData) {
            $this->assertStringNotContainsString($privateOrPaymentData, $message);
        }
    }

    public function test_aba_declined_callback_sends_no_preparation_or_payment_notification(): void
    {
        $this->fakeTelegramNotifications();
        [$product, $variant] = $this->createProductWithVariant();
        $user = $this->createCustomer();

        Sanctum::actingAs($user);

        $checkoutResponse = $this->postJson('/api/checkout', $this->checkoutPayload($product, $variant, [
            'payment_method' => 'ABA',
        ]));
        $merchantTranId = $checkoutResponse->json('payment_transaction.merchant_tran_id');

        $this->postJson("/api/payment-gateway-simulator/payway/{$merchantTranId}", [
            'result' => 'declined',
        ])->assertOk();

        $messages = $this->telegramMessages();
        $edits = $this->telegramEdits();
        $order = Order::findOrFail($checkoutResponse->json('order.id'));

        $this->assertCount(0, $messages);
        $this->assertCount(0, $edits);
        $this->assertSame('pending', $order->status);
        $this->assertNull($order->telegram_preparation_notified_at);
        $this->assertSame(7, (int) $variant->refresh()->stock_quantity);
        $this->assertDatabaseCount('stock_movements', 0);
    }

    public function test_aba_retry_sends_preparation_only_after_final_approval(): void
    {
        $this->fakeTelegramNotifications();
        [$product, $variant] = $this->createProductWithVariant();
        $user = $this->createCustomer();

        Sanctum::actingAs($user);

        $checkoutResponse = $this->postJson('/api/checkout', $this->checkoutPayload($product, $variant, [
            'payment_method' => 'ABA',
        ]));
        $orderId = $checkoutResponse->json('order.id');
        $originalMerchantTranId = $checkoutResponse->json('payment_transaction.merchant_tran_id');

        $this->postJson("/api/payment-gateway-simulator/payway/{$originalMerchantTranId}", [
            'result' => 'declined',
        ])->assertOk();

        $retryResponse = $this->postJson("/api/payment-gateway-simulator/payway/{$originalMerchantTranId}/retry")
            ->assertCreated();
        $retryMerchantTranId = $retryResponse->json('payment_transaction.merchant_tran_id');

        $this->postJson("/api/payment-gateway-simulator/payway/{$retryMerchantTranId}", [
            'result' => 'approved',
        ])->assertOk();

        $messages = $this->telegramMessages();
        $edits = $this->telegramEdits();
        $originalTransaction = PaymentTransaction::where('merchant_tran_id', $originalMerchantTranId)->firstOrFail();
        $retryTransaction = PaymentTransaction::where('merchant_tran_id', $retryMerchantTranId)->firstOrFail();
        $order = Order::findOrFail($orderId);

        $this->assertCount(1, $messages);
        $this->assertCount(0, $edits);
        $this->assertStringContainsString('Order #' . $orderId, $messages[0]);
        $this->assertStringNotContainsString('Payment Status', $messages[0]);
        $this->assertSame('declined', $originalTransaction->status);
        $this->assertSame('approved', $retryTransaction->status);
        $this->assertSame('completed', $order->status);
        $this->assertSame(6, (int) $variant->refresh()->stock_quantity);
        $this->assertDatabaseCount('stock_movements', 1);
    }

    public function test_payment_status_does_not_fallback_to_telegram_message_when_order_is_pending(): void
    {
        $this->fakeTelegramNotificationsWithoutMessageId();
        [$product, $variant] = $this->createProductWithVariant();
        $user = $this->createCustomer();

        Sanctum::actingAs($user);

        $checkoutResponse = $this->postJson('/api/checkout', $this->checkoutPayload($product, $variant, [
            'payment_method' => 'ABA',
        ]));
        $merchantTranId = $checkoutResponse->json('payment_transaction.merchant_tran_id');

        $this->postJson("/api/payment-gateway-simulator/payway/{$merchantTranId}", [
            'result' => 'declined',
        ])->assertOk();

        $messages = $this->telegramMessages();
        $this->assertCount(0, $messages);
        $this->assertCount(0, $this->telegramEdits());
    }

    public function test_telegram_preparation_send_failure_does_not_break_approved_payment_processing(): void
    {
        $this->fakeTelegramNotificationFailure();
        [$product, $variant] = $this->createProductWithVariant();
        $user = $this->createCustomer();

        Sanctum::actingAs($user);

        $checkoutResponse = $this->postJson('/api/checkout', $this->checkoutPayload($product, $variant, [
            'payment_method' => 'ABA',
        ]));
        $merchantTranId = $checkoutResponse->json('payment_transaction.merchant_tran_id');

        $this->postJson("/api/payment-gateway-simulator/payway/{$merchantTranId}", [
            'result' => 'approved',
        ])->assertOk();

        $order = Order::findOrFail($checkoutResponse->json('order.id'));

        $this->assertCount(1, $this->telegramMessages());
        $this->assertSame('completed', $order->status);
        $this->assertNull($order->telegram_preparation_notified_at);
        $this->assertFalse((bool) $order->is_checked);
        $this->assertSame(6, (int) $variant->refresh()->stock_quantity);
        $this->assertDatabaseCount('stock_movements', 1);
    }

    public function test_non_aba_online_orders_do_not_notify_before_completion(): void
    {
        $this->fakeTelegramNotifications();
        [$product, $variant] = $this->createProductWithVariant();
        $user = $this->createCustomer();

        Sanctum::actingAs($user);

        foreach (['ACLEDA', 'KHQR'] as $paymentMethod) {
            $this->postJson('/api/checkout', $this->checkoutPayload($product, $variant, [
                'payment_method' => $paymentMethod,
            ]))->assertCreated();
        }

        $this->assertCount(0, $this->telegramMessages());
    }

    public function test_walk_in_sale_does_not_send_telegram_notification(): void
    {
        $this->fakeTelegramNotifications();
        [$product, $variant] = $this->createProductWithVariant();
        $admin = $this->createAdmin();

        Sanctum::actingAs($admin);

        $this->postJson('/api/orders/walk-in', $this->walkInPayload($product, $variant, [
            'payment_method' => 'ABA',
        ]))->assertCreated();

        $this->assertCount(0, $this->telegramMessages());
        Http::assertNotSent(fn ($request) => $request->url() === 'https://sandbox.example.invalid/payway/generate-qr');
    }

    public function test_simulator_amount_mismatch_does_not_complete_order_or_deduct_stock(): void
    {
        [$product, $variant] = $this->createProductWithVariant();
        $user = $this->createCustomer();
        $admin = $this->createAdmin();

        Sanctum::actingAs($user);

        $checkoutResponse = $this->postJson('/api/checkout', $this->checkoutPayload($product, $variant, [
            'payment_method' => 'ABA',
        ]));
        $merchantTranId = $checkoutResponse->json('payment_transaction.merchant_tran_id');

        Sanctum::actingAs($admin);

        $this->postJson("/api/admin/payment-gateway-simulator/payway/{$merchantTranId}", [
            'result' => 'approved',
            'amount' => '21.99',
        ])->assertStatus(422)
            ->assertJsonPath('callback_result.error_code', 'payway_callback_rejected');

        $order = Order::findOrFail($checkoutResponse->json('order.id'));
        $transaction = PaymentTransaction::where('merchant_tran_id', $merchantTranId)->firstOrFail();

        $this->assertSame('pending', $order->status);
        $this->assertSame('pending', $transaction->status);
        $this->assertSame(7, (int) $variant->refresh()->stock_quantity);
        $this->assertDatabaseCount('stock_movements', 0);
    }

    public function test_simulator_currency_mismatch_does_not_complete_order_or_deduct_stock(): void
    {
        [$product, $variant] = $this->createProductWithVariant();
        $user = $this->createCustomer();
        $admin = $this->createAdmin();

        Sanctum::actingAs($user);

        $checkoutResponse = $this->postJson('/api/checkout', $this->checkoutPayload($product, $variant, [
            'payment_method' => 'ABA',
        ]));
        $merchantTranId = $checkoutResponse->json('payment_transaction.merchant_tran_id');

        Sanctum::actingAs($admin);

        $this->postJson("/api/admin/payment-gateway-simulator/payway/{$merchantTranId}", [
            'result' => 'approved',
            'currency' => 'KHR',
        ])->assertStatus(422)
            ->assertJsonPath('callback_result.error_code', 'payway_callback_rejected');

        $order = Order::findOrFail($checkoutResponse->json('order.id'));
        $transaction = PaymentTransaction::where('merchant_tran_id', $merchantTranId)->firstOrFail();

        $this->assertSame('pending', $order->status);
        $this->assertSame('pending', $transaction->status);
        $this->assertSame(7, (int) $variant->refresh()->stock_quantity);
        $this->assertDatabaseCount('stock_movements', 0);
    }

    public function test_simulator_invalid_signature_does_not_complete_order_or_deduct_stock(): void
    {
        [$product, $variant] = $this->createProductWithVariant();
        $user = $this->createCustomer();
        $admin = $this->createAdmin();

        Sanctum::actingAs($user);

        $checkoutResponse = $this->postJson('/api/checkout', $this->checkoutPayload($product, $variant, [
            'payment_method' => 'ABA',
        ]));
        $merchantTranId = $checkoutResponse->json('payment_transaction.merchant_tran_id');

        Sanctum::actingAs($admin);

        $this->postJson("/api/admin/payment-gateway-simulator/payway/{$merchantTranId}", [
            'result' => 'approved',
            'invalid_signature' => true,
        ])->assertStatus(422)
            ->assertJsonPath('callback_result.error_code', 'payway_callback_invalid_signature');

        $order = Order::findOrFail($checkoutResponse->json('order.id'));
        $transaction = PaymentTransaction::where('merchant_tran_id', $merchantTranId)->firstOrFail();

        $this->assertSame('pending', $order->status);
        $this->assertSame('pending', $transaction->status);
        $this->assertSame(7, (int) $variant->refresh()->stock_quantity);
        $this->assertDatabaseCount('stock_movements', 0);
    }

    public function test_customer_cannot_use_admin_simulator_endpoint(): void
    {
        [$product, $variant] = $this->createProductWithVariant();
        $user = $this->createCustomer();

        Sanctum::actingAs($user);

        $checkoutResponse = $this->postJson('/api/checkout', $this->checkoutPayload($product, $variant, [
            'payment_method' => 'ABA',
        ]));

        $this->postJson('/api/admin/payment-gateway-simulator/payway/' . $checkoutResponse->json('payment_transaction.merchant_tran_id'), [
            'result' => 'approved',
        ])->assertForbidden();

        $this->assertSame('pending', PaymentTransaction::firstOrFail()->status);
    }

    public function test_customer_can_view_own_order_detail_with_safe_payload(): void
    {
        [$product, $variant] = $this->createProductWithVariant();
        $user = $this->createCustomer();

        Sanctum::actingAs($user);

        $checkoutResponse = $this->postJson('/api/checkout', $this->checkoutPayload($product, $variant))
            ->assertCreated();

        $orderId = $checkoutResponse->json('order.id');

        $response = $this->getJson("/api/orders/{$orderId}")
            ->assertOk()
            ->assertJsonPath('id', $orderId)
            ->assertJsonPath('user_id', $user->id)
            ->assertJsonPath('items.0.product_id', $product->id)
            ->assertJsonPath('items.0.product_variant_id', $variant->id)
            ->assertJsonPath('items.0.variant.variant_sku', $variant->variant_sku);

        $response->assertJsonMissingPath('checked_by');
        $response->assertJsonMissingPath('checked_at');
        $response->assertJsonMissingPath('is_checked');
        $response->assertJsonMissingPath('payment_transactions');
        $response->assertJsonMissingPath('items.0.variant.purchase_cost');
        $response->assertJsonMissingPath('items.0.variant.stock_quantity');
    }

    public function test_customer_safe_order_detail_still_forbids_other_customers_order(): void
    {
        [$product, $variant] = $this->createProductWithVariant();
        $owner = $this->createCustomer();
        $otherCustomer = $this->createCustomer();

        Sanctum::actingAs($owner);

        $checkoutResponse = $this->postJson('/api/checkout', $this->checkoutPayload($product, $variant))
            ->assertCreated();

        Sanctum::actingAs($otherCustomer);

        $this->getJson('/api/orders/' . $checkoutResponse->json('order.id'))
            ->assertForbidden();
    }

    public function test_unauthenticated_user_cannot_view_order_detail(): void
    {
        $this->getJson('/api/orders/1')->assertUnauthorized();
    }

    public function test_admin_order_detail_response_remains_unchanged(): void
    {
        [$product, $variant] = $this->createProductWithVariant();
        $customer = $this->createCustomer();
        $admin = $this->createAdmin();

        Sanctum::actingAs($customer);

        $checkoutResponse = $this->postJson('/api/checkout', $this->checkoutPayload($product, $variant))
            ->assertCreated();

        $order = Order::findOrFail($checkoutResponse->json('order.id'));
        $order->forceFill([
            'is_checked' => true,
            'checked_at' => now(),
            'checked_by' => $admin->id,
        ])->save();

        Sanctum::actingAs($admin);

        $this->getJson("/api/orders/{$order->id}")
            ->assertOk()
            ->assertJsonPath('is_checked', true)
            ->assertJsonPath('checked_by', $admin->id)
            ->assertJsonPath('items.0.variant.stock_quantity', 7);
    }

    public function test_customer_checkout_rejects_cash_payment_method(): void
    {
        [$product, $variant] = $this->createProductWithVariant();
        $user = $this->createCustomer();

        Sanctum::actingAs($user);

        $response = $this->postJson('/api/checkout', $this->checkoutPayload($product, $variant, [
            'payment_method' => 'Cash',
        ]));

        $response->assertUnprocessable();
        $this->assertDatabaseCount('orders', 0);
        $this->assertDatabaseCount('order_items', 0);
    }

    public function test_admin_can_create_walk_in_cash_sale_and_deduct_variant_stock(): void
    {
        [$product, $variant] = $this->createProductWithVariant();
        $admin = $this->createAdmin();

        Sanctum::actingAs($admin);

        $response = $this->postJson('/api/orders/walk-in', $this->walkInPayload($product, $variant, [
            'payment_method' => 'Cash',
            'cart' => [[
                'id' => $product->id,
                'product_variant_id' => $variant->id,
                'quantity' => 2,
                'options' => [
                    'color' => $variant->color,
                    'size' => $variant->size,
                ],
            ]],
        ]));

        $response->assertCreated()
            ->assertJsonPath('order.order_type', 'walk_in')
            ->assertJsonPath('order.status', 'completed')
            ->assertJsonPath('order.payment_method', 'Cash')
            ->assertJsonPath('order.shipping_fee', '0.00')
            ->assertJsonPath('order.discount_amount', '0.00')
            ->assertJsonPath('order.total_amount', '40.00')
            ->assertJsonPath('order.items.0.product_variant_id', $variant->id);

        $this->assertSame(5, (int) $variant->refresh()->stock_quantity);
        $this->assertSame(5, (int) $product->refresh()->stock);
        $this->assertDatabaseHas('stock_movements', [
            'product_id' => $product->id,
            'product_variant_id' => $variant->id,
            'user_id' => $admin->id,
            'type' => 'sale',
            'quantity_change' => -2,
            'stock_before' => 7,
            'stock_after' => 5,
        ]);
    }

    public function test_admin_walk_in_sale_accepts_supported_payment_methods(): void
    {
        foreach (['Cash', 'ABA', 'ACLEDA', 'KHQR'] as $paymentMethod) {
            [$product, $variant] = $this->createProductWithVariant('Walk In Shirt ' . $paymentMethod);
            $admin = $this->createAdmin();

            Sanctum::actingAs($admin);

            $response = $this->postJson('/api/orders/walk-in', $this->walkInPayload($product, $variant, [
                'payment_method' => $paymentMethod,
                'discount_amount' => 999,
            ]));

            $response->assertCreated()
                ->assertJsonPath('order.order_type', 'walk_in')
                ->assertJsonPath('order.payment_method', $paymentMethod)
                ->assertJsonPath('order.discount_amount', '0.00')
                ->assertJsonPath('order.status', 'completed');
        }
    }

    public function test_staff_can_create_walk_in_sale(): void
    {
        [$product, $variant] = $this->createProductWithVariant();
        $staff = $this->createAdmin('staff');

        Sanctum::actingAs($staff);

        $this->postJson('/api/orders/walk-in', $this->walkInPayload($product, $variant, [
            'payment_method' => 'ABA',
        ]))
            ->assertCreated()
            ->assertJsonPath('order.order_type', 'walk_in')
            ->assertJsonPath('order.status', 'completed')
            ->assertJsonPath('order.payment_method', 'ABA');

        $this->assertSame(6, (int) $variant->refresh()->stock_quantity);
    }

    public function test_customer_cannot_create_walk_in_sale(): void
    {
        [$product, $variant] = $this->createProductWithVariant();
        $customer = $this->createCustomer();

        Sanctum::actingAs($customer);

        $this->postJson('/api/orders/walk-in', $this->walkInPayload($product, $variant))
            ->assertForbidden();

        $this->assertDatabaseCount('orders', 0);
    }

    public function test_walk_in_sale_rejects_insufficient_variant_stock_with_structured_error(): void
    {
        [$product, $variant] = $this->createProductWithVariant();
        $variant->update(['stock_quantity' => 1]);
        $product->update(['stock' => 1]);
        $admin = $this->createAdmin();

        Sanctum::actingAs($admin);

        $response = $this->postJson('/api/orders/walk-in', $this->walkInPayload($product->refresh(), $variant->refresh(), [
            'cart' => [[
                'id' => $product->id,
                'product_variant_id' => $variant->id,
                'quantity' => 2,
            ]],
        ]));

        $response->assertUnprocessable()
            ->assertJsonPath('error_code', 'insufficient_stock')
            ->assertJsonPath('stock_error.product_code', $product->product_code)
            ->assertJsonPath('stock_error.variant_sku', $variant->variant_sku)
            ->assertJsonPath('stock_error.required_quantity', 2)
            ->assertJsonPath('stock_error.available_stock', 1);

        $this->assertSame(1, (int) $variant->refresh()->stock_quantity);
        $this->assertDatabaseCount('orders', 0);
        $this->assertDatabaseCount('order_items', 0);
        $this->assertDatabaseCount('stock_movements', 0);
    }

    public function test_checkout_calculates_banteay_meanchey_delivery_fee(): void
    {
        [$product, $variant] = $this->createShoeProductWithVariant();
        $user = $this->createCustomer();

        Sanctum::actingAs($user);

        $response = $this->postJson('/api/checkout', $this->checkoutPayload($product, $variant, [
            'province' => 'Banteay Meanchey',
            'cart' => [[
                'id' => $product->id,
                'product_variant_id' => $variant->id,
                'quantity' => 1,
            ]],
        ]));

        $response->assertCreated()
            ->assertJsonPath('order.shipping_method', 'VET')
            ->assertJsonPath('order.shipping_fee', '2.00')
            ->assertJsonPath('order.total_amount', '22.00');
    }

    public function test_checkout_calculates_outside_banteay_meanchey_delivery_fee(): void
    {
        [$product, $variant] = $this->createShoeProductWithVariant();
        $user = $this->createCustomer();

        Sanctum::actingAs($user);

        $response = $this->postJson('/api/checkout', $this->checkoutPayload($product, $variant, [
            'province' => 'Phnom Penh',
            'cart' => [[
                'id' => $product->id,
                'product_variant_id' => $variant->id,
                'quantity' => 1,
            ]],
        ]));

        $response->assertCreated()
            ->assertJsonPath('order.shipping_method', 'VET')
            ->assertJsonPath('order.shipping_fee', '3.00')
            ->assertJsonPath('order.total_amount', '23.00');
    }

    public function test_checkout_gives_free_delivery_for_two_or_more_pairs_of_shoes(): void
    {
        [$product, $variant] = $this->createShoeProductWithVariant();
        $user = $this->createCustomer();

        Sanctum::actingAs($user);

        $response = $this->postJson('/api/checkout', $this->checkoutPayload($product, $variant, [
            'province' => 'Phnom Penh',
            'cart' => [[
                'id' => $product->id,
                'product_variant_id' => $variant->id,
                'quantity' => 2,
            ]],
        ]));

        $response->assertCreated()
            ->assertJsonPath('order.shipping_method', 'VET')
            ->assertJsonPath('order.shipping_fee', '0.00')
            ->assertJsonPath('order.total_amount', '40.00');
    }

    public function test_checkout_stores_repeat_offer_and_new_address_snapshots(): void
    {
        [$product, $variant] = $this->createShoeProductWithVariant();
        $user = $this->createCustomer();

        Sanctum::actingAs($user);

        $response = $this->postJson('/api/checkout', $this->checkoutPayload($product, $variant, [
            'province' => 'Banteay Meanchey',
            'district_khan' => 'Serei Saophoan',
            'commune_sangkat' => 'Kampong Svay',
            'village' => 'Village 1',
            'telegram_number' => '+85587927386',
            'shipping_method' => 'J&T Express',
            'delivery_location' => 'J&T Express Serei Saophoan',
        ]));

        $response->assertCreated()
            ->assertJsonPath('order.shipping_method', 'J&T Express')
            ->assertJsonPath('order.delivery_location', 'J&T Express Serei Saophoan')
            ->assertJsonPath('order.address_detail', 'House 12, Street 34, Blue Boy test landmark')
            ->assertJsonPath('order.discount_amount', '0.00')
            ->assertJsonPath('order.items.0.line_discount_amount', '5.00')
            ->assertJsonPath('order.total_amount', '22.00')
            ->assertJsonPath('order.district_khan', 'Serei Saophoan')
            ->assertJsonPath('order.commune_sangkat', 'Kampong Svay')
            ->assertJsonPath('order.village', 'Village 1')
            ->assertJsonPath('order.telegram_number', '+85587927386');
    }

    public function test_checkout_allows_empty_optional_address_detail_and_stores_locale(): void
    {
        [$product, $variant] = $this->createShoeProductWithVariant();
        $user = $this->createCustomer();

        Sanctum::actingAs($user);

        $response = $this->postJson('/api/checkout', $this->checkoutPayload($product, $variant, [
            'address_detail' => '',
            'locale' => 'KH',
            'province' => 'ខេត្តបន្ទាយមានជ័យ',
            'district_khan' => 'ស្រុកសិរីសោភ័ណ',
            'commune_sangkat' => 'ឃុំកំពង់ស្វាយ',
            'village' => 'ភូមិ ១',
            'delivery_location' => 'VET សិរីសោភ័ណ',
        ]));

        $response->assertCreated()
            ->assertJsonPath('order.address_detail', '')
            ->assertJsonPath('order.locale', 'KH')
            ->assertJsonPath('order.province', 'ខេត្តបន្ទាយមានជ័យ')
            ->assertJsonPath('order.shipping_method', 'VET')
            ->assertJsonPath('order.delivery_location', 'VET សិរីសោភ័ណ')
            ->assertJsonPath('order.shipping_fee', '2.00');
    }

    public function test_preparation_message_includes_khmer_delivery_method_and_address_details(): void
    {
        [$product, $variant] = $this->createShoeProductWithVariant();
        $user = $this->createCustomer();

        Sanctum::actingAs($user);

        $response = $this->postJson('/api/checkout', $this->checkoutPayload($product, $variant, [
            'address_detail' => '',
            'locale' => 'KH',
            'province' => 'ខេត្តបន្ទាយមានជ័យ',
            'district_khan' => 'ស្រុកសិរីសោភ័ណ',
            'commune_sangkat' => 'ឃុំកំពង់ស្វាយ',
            'village' => 'ភូមិ ១',
            'shipping_method' => 'J&T Express',
            'delivery_location' => 'J&T សិរីសោភ័ណ',
        ]));

        $response->assertCreated();

        $order = Order::with('items')->findOrFail($response->json('order.id'));
        $message = $this->buildTelegramMessage($order);

        $this->assertStringContainsString('លេខបញ្ជាទិញ #' . $order->id, $message);
        $this->assertStringContainsString('អតិថិជន និងការដឹកជញ្ជូន', $message);
        $this->assertStringContainsString('វិធីដឹកជញ្ជូន:</b> J&amp;T Express', $message);
        $this->assertStringContainsString('ទីតាំង/អាសយដ្ឋានដឹកជញ្ជូន:</b>', $message);
        $this->assertStringContainsString('ខេត្តបន្ទាយមានជ័យ', $message);
        $this->assertStringContainsString('ស្រុកសិរីសោភ័ណ', $message);
        $this->assertStringContainsString('ឃុំកំពង់ស្វាយ', $message);
        $this->assertStringContainsString('ភូមិ ១', $message);
        $this->assertStringContainsString('ទំនិញត្រូវរៀបចំ', $message);
        $this->assertStringContainsString('ពណ៌:</b> Black', $message);
        $this->assertStringContainsString('ទំហំ:</b> M', $message);
        $this->assertStringContainsString('ចំនួន:</b> 1', $message);
        $this->assertStringContainsString('កូដ:</b> ' . $product->product_code, $message);
        $this->assertStringContainsString('កំណត់ចំណាំដឹកជញ្ជូន:</b> Call before delivery', $message);
    }

    public function test_preparation_message_combines_delivery_location_and_local_address(): void
    {
        [$product, $variant] = $this->createShoeProductWithVariant();
        $user = $this->createCustomer();

        Sanctum::actingAs($user);

        $response = $this->postJson('/api/checkout', $this->checkoutPayload($product, $variant, [
            'address_detail' => 'House 12, Street 34',
            'delivery_note' => 'Leave with shop staff',
            'shipping_method' => 'VET',
            'delivery_location' => 'VET Serei Saophoan',
        ]));

        $response->assertCreated()
            ->assertJsonPath('order.address_detail', 'House 12, Street 34')
            ->assertJsonPath('order.shipping_method', 'VET')
            ->assertJsonPath('order.delivery_location', 'VET Serei Saophoan');

        $order = Order::with('items')->findOrFail($response->json('order.id'));
        $message = $this->buildTelegramMessage($order);

        $this->assertStringContainsString('Delivery Note:</b> Leave with shop staff', $message);
        $this->assertStringContainsString('Delivery Method:</b> VET', $message);
        $this->assertStringContainsString('Delivery Address:</b> House 12, Street 34, Serei Saophoan', $message);
        $this->assertStringNotContainsString('VET VET', $message);
        $this->assertStringNotContainsString('Shipping Fee', $message);
    }

    public function test_telegram_uses_english_labels_for_english_order(): void
    {
        [$product, $variant] = $this->createShoeProductWithVariant();
        $user = $this->createCustomer();

        Sanctum::actingAs($user);

        $response = $this->postJson('/api/checkout', $this->checkoutPayload($product, $variant, [
            'locale' => 'EN',
            'shipping_method' => 'J&T Express',
            'delivery_location' => 'J&T Express Phnom Penh',
        ]));

        $response->assertCreated();

        $order = Order::with('items')->findOrFail($response->json('order.id'));
        $message = $this->buildTelegramMessage($order);

        $this->assertStringContainsString('Order #' . $order->id, $message);
        $this->assertStringContainsString('👤 Customer &amp; Delivery', $message);
        $this->assertStringContainsString('Items to Prepare', $message);
        $this->assertStringContainsString('Delivery Method:</b> J&amp;T Express', $message);
        $this->assertStringContainsString('Phnom Penh', $message);
        $this->assertStringContainsString('Qty:</b> 1', $message);
        $this->assertStringContainsString('Color:</b> Black', $message);
        $this->assertStringContainsString('Size:</b> M', $message);
        $this->assertStringContainsString('Code:</b> ' . $product->product_code, $message);
    }

    public function test_telegram_uses_chinese_labels_for_chinese_order(): void
    {
        [$product, $variant] = $this->createShoeProductWithVariant();
        $user = $this->createCustomer();

        Sanctum::actingAs($user);

        $response = $this->postJson('/api/checkout', $this->checkoutPayload($product, $variant, [
            'locale' => 'CN',
            'province' => '金边',
            'district_khan' => '隆边区',
            'commune_sangkat' => '中央市场分区',
            'village' => '第一村',
            'shipping_method' => 'VET',
            'delivery_location' => 'VET Phnom Penh',
        ]));

        $response->assertCreated();

        $order = Order::with('items')->findOrFail($response->json('order.id'));
        $message = $this->buildTelegramMessage($order);

        $this->assertStringContainsString('订单 #' . $order->id, $message);
        $this->assertStringContainsString('客户与配送', $message);
        $this->assertStringContainsString('待准备商品', $message);
        $this->assertStringContainsString('配送方式:</b> VET', $message);
        $this->assertStringContainsString('金边', $message);
        $this->assertStringContainsString('颜色:</b> Black', $message);
        $this->assertStringContainsString('尺码:</b> M', $message);
        $this->assertStringContainsString('数量:</b> 1', $message);
        $this->assertStringContainsString('编码:</b> ' . $product->product_code, $message);
    }

    public function test_telegram_notification_sends_inline_admin_url_buttons(): void
    {
        config([
            'services.telegram.bot_token' => 'test-bot-token',
            'services.telegram.orders_chat_id' => '123456',
            'services.telegram.frontend_url' => 'https://shop.example.test',
        ]);

        Http::fake([
            'https://api.telegram.org/bottest-bot-token/sendMessage' => Http::response(['ok' => true, 'result' => ['message_id' => 101]]),
        ]);

        [$product, $variant] = $this->createShoeProductWithVariant();
        $user = $this->createCustomer();

        Sanctum::actingAs($user);

        $response = $this->postJson('/api/checkout', $this->checkoutPayload($product, $variant, [
            'locale' => 'EN',
            'shipping_method' => 'VET',
            'delivery_location' => 'VET Serei Saophoan',
        ]));

        $response->assertCreated();
        $orderId = $response->json('order.id');
        $this->completeOnlineOrderForPreparation($orderId);

        Http::assertSent(function ($request) use ($orderId) {
            $payload = $request->data();

            return $request->url() === 'https://api.telegram.org/bottest-bot-token/sendMessage'
                && $payload['chat_id'] === '123456'
                && ($payload['reply_markup']['inline_keyboard'][0][0]['text'] ?? null) === 'View Order'
                && ($payload['reply_markup']['inline_keyboard'][0][0]['url'] ?? null) === "https://shop.example.test/admin/orders/{$orderId}"
                && ($payload['reply_markup']['inline_keyboard'][0][1]['text'] ?? null) === 'Check Order'
                && ($payload['reply_markup']['inline_keyboard'][0][1]['url'] ?? null) === "https://shop.example.test/admin/orders?check={$orderId}";
        });
    }

    public function test_telegram_order_with_one_product_image_sends_clean_photo_and_product_text(): void
    {
        config([
            'services.telegram.bot_token' => 'test-bot-token',
            'services.telegram.orders_chat_id' => '123456',
            'services.telegram.frontend_url' => 'https://bbs.teamkh.com',
        ]);

        Http::fake([
            'https://api.telegram.org/bottest-bot-token/sendPhoto' => Http::response(['ok' => true]),
            'https://api.telegram.org/bottest-bot-token/sendMessage' => Http::response(['ok' => true, 'result' => ['message_id' => 1101]]),
        ]);

        [$product, $variant] = $this->createShoeProductWithVariant();
        $this->attachMainImage($product, 'products/test.jpg');
        $user = $this->createCustomer();

        Sanctum::actingAs($user);

        $response = $this->postJson('/api/checkout', $this->checkoutPayload($product, $variant, [
            'locale' => 'EN',
        ]));

        $response->assertCreated();
        $this->completeOnlineOrderForPreparation($response->json('order.id'));

        $requests = collect(Http::recorded())
            ->map(fn ($record) => [
                'url' => $record[0]->url(),
                'payload' => $record[0]->data(),
            ])
            ->values();

        $this->assertSame('https://api.telegram.org/bottest-bot-token/sendPhoto', $requests[0]['url']);
        $this->assertSame('https://api.telegram.org/bottest-bot-token/sendMessage', $requests[1]['url']);
        $this->assertStringContainsString('Order #', $requests[1]['payload']['text']);
        $this->assertStringContainsString('1. Product:</b> ' . $product->name, $requests[1]['payload']['text']);
        $this->assertStringContainsString('Code:</b> ' . $product->product_code, $requests[1]['payload']['text']);
        $this->assertStringContainsString('Color:</b> Black', $requests[1]['payload']['text']);
        $this->assertStringContainsString('Size:</b> M', $requests[1]['payload']['text']);
        $this->assertStringContainsString('Qty:</b> 1', $requests[1]['payload']['text']);
        $this->assertStringNotContainsString('$20.00', $requests[1]['payload']['text']);
        $this->assertArrayHasKey('reply_markup', $requests[1]['payload']);
        $this->assertCount(2, $requests);
    }

    public function test_telegram_groups_same_product_variants_under_one_product_image(): void
    {
        config([
            'services.telegram.bot_token' => 'test-bot-token',
            'services.telegram.orders_chat_id' => '123456',
            'services.telegram.frontend_url' => 'https://bbs.teamkh.com',
        ]);

        Http::fake([
            'https://api.telegram.org/bottest-bot-token/sendPhoto' => Http::response(['ok' => true]),
            'https://api.telegram.org/bottest-bot-token/sendMessage' => Http::response(['ok' => true, 'result' => ['message_id' => 1102]]),
        ]);

        [$product, $firstVariant] = $this->createShoeProductWithVariant();
        $secondVariant = ProductVariant::create([
            'product_id' => $product->id,
            'variant_sku' => 'SHOE-BRN-44',
            'color' => 'Brown',
            'size' => '44',
            'size_type' => 'shoes',
            'purchase_cost' => 12,
            'selling_price' => 20,
            'original_price' => 25,
            'stock_quantity' => 7,
            'is_active' => true,
            'sort_order' => 1,
        ]);
        $thirdVariant = ProductVariant::create([
            'product_id' => $product->id,
            'variant_sku' => 'SHOE-BLK-44',
            'color' => 'Black',
            'size' => '44',
            'size_type' => 'shoes',
            'purchase_cost' => 12,
            'selling_price' => 20,
            'original_price' => 25,
            'stock_quantity' => 7,
            'is_active' => true,
            'sort_order' => 2,
        ]);
        $this->attachMainImage($product, 'products/grouped.jpg');
        $user = $this->createCustomer();

        Sanctum::actingAs($user);

        $response = $this->postJson('/api/checkout', $this->checkoutPayload($product, $firstVariant, [
            'cart' => [
                [
                    'id' => $product->id,
                    'product_variant_id' => $firstVariant->id,
                    'quantity' => 1,
                    'options' => ['color' => $firstVariant->color, 'size' => $firstVariant->size],
                ],
                [
                    'id' => $product->id,
                    'product_variant_id' => $secondVariant->id,
                    'quantity' => 2,
                    'options' => ['color' => $secondVariant->color, 'size' => $secondVariant->size],
                ],
                [
                    'id' => $product->id,
                    'product_variant_id' => $thirdVariant->id,
                    'quantity' => 1,
                    'options' => ['color' => $thirdVariant->color, 'size' => $thirdVariant->size],
                ],
            ],
        ]));

        $response->assertCreated();
        $this->completeOnlineOrderForPreparation($response->json('order.id'));

        $photoRequests = collect(Http::recorded())
            ->filter(fn ($record) => $record[0]->url() === 'https://api.telegram.org/bottest-bot-token/sendPhoto')
            ->values();

        $this->assertCount(1, $photoRequests);

        $payload = $photoRequests[0][0]->data();
        $this->assertArrayNotHasKey('photo', $payload);
        $this->assertArrayNotHasKey('caption', $payload);

        Http::assertSent(function ($request) use ($product) {
            $payload = $request->data();

            return $request->url() === 'https://api.telegram.org/bottest-bot-token/sendMessage'
                && str_contains($payload['text'], '1. Product:</b> ' . $product->name)
                && str_contains($payload['text'], '2. Product:</b> ' . $product->name)
                && str_contains($payload['text'], 'Code:</b> ' . $product->product_code)
                && str_contains($payload['text'], 'Color:</b> Black')
                && str_contains($payload['text'], 'Size:</b> M')
                && str_contains($payload['text'], 'Color:</b> Brown')
                && str_contains($payload['text'], 'Size:</b> 44')
                && substr_count($payload['text'], 'Qty:</b> 1') === 2
                && str_contains($payload['text'], 'Qty:</b> 2')
                && !str_contains($payload['text'], '$20.00')
                && array_key_exists('reply_markup', $payload);
        });
    }

    public function test_telegram_order_with_two_products_keeps_images_and_codes_separate(): void
    {
        config([
            'services.telegram.bot_token' => 'test-bot-token',
            'services.telegram.orders_chat_id' => '123456',
            'services.telegram.frontend_url' => 'https://bbs.teamkh.com',
        ]);

        Http::fake([
            'https://api.telegram.org/bottest-bot-token/sendMediaGroup' => Http::response(['ok' => true]),
            'https://api.telegram.org/bottest-bot-token/sendPhoto' => Http::response(['ok' => true]),
            'https://api.telegram.org/bottest-bot-token/sendMessage' => Http::response(['ok' => true, 'result' => ['message_id' => 1103]]),
        ]);

        [$firstProduct, $firstVariant] = $this->createShoeProductWithVariant();
        [$secondProduct, $secondVariant] = $this->createProductWithVariant('Black Loafer', 'SHOE-BRN-44');
        $this->attachMainImage($firstProduct, 'products/first.jpg');
        $this->attachMainImage($secondProduct, 'products/second.jpg');
        $user = $this->createCustomer();

        Sanctum::actingAs($user);

        $response = $this->postJson('/api/checkout', $this->checkoutPayload($firstProduct, $firstVariant, [
            'cart' => [
                [
                    'id' => $firstProduct->id,
                    'product_variant_id' => $firstVariant->id,
                    'quantity' => 1,
                    'options' => ['color' => $firstVariant->color, 'size' => $firstVariant->size],
                ],
                [
                    'id' => $secondProduct->id,
                    'product_variant_id' => $secondVariant->id,
                    'quantity' => 1,
                    'options' => ['color' => $secondVariant->color, 'size' => $secondVariant->size],
                ],
            ],
        ]));

        $response->assertCreated();
        $this->completeOnlineOrderForPreparation($response->json('order.id'));

        $requests = collect(Http::recorded())
            ->map(fn ($record) => [
                'url' => $record[0]->url(),
                'payload' => $record[0]->data(),
            ])
            ->values();

        $this->assertSame('https://api.telegram.org/bottest-bot-token/sendMediaGroup', $requests[0]['url']);
        $this->assertSame('https://api.telegram.org/bottest-bot-token/sendMessage', $requests[1]['url']);
        $this->assertStringContainsString('Order #', $requests[1]['payload']['text']);
        $this->assertStringContainsString('1. Product:</b> ' . $firstProduct->name, $requests[1]['payload']['text']);
        $this->assertStringContainsString('Code:</b> ' . $firstProduct->product_code, $requests[1]['payload']['text']);
        $this->assertStringContainsString('2. Product:</b> ' . $secondProduct->name, $requests[1]['payload']['text']);
        $this->assertStringContainsString('Code:</b> ' . $secondProduct->product_code, $requests[1]['payload']['text']);
        $this->assertStringNotContainsString('$20.00', $requests[1]['payload']['text']);
        $this->assertArrayHasKey('reply_markup', $requests[1]['payload']);
        $this->assertCount(2, $requests);
    }

    public function test_telegram_product_with_multiple_gallery_images_uploads_only_main_image(): void
    {
        config([
            'services.telegram.bot_token' => 'test-bot-token',
            'services.telegram.orders_chat_id' => '123456',
            'services.telegram.frontend_url' => 'https://bbs.teamkh.com',
        ]);

        Http::fake([
            'https://api.telegram.org/bottest-bot-token/sendPhoto' => Http::response(['ok' => true]),
            'https://api.telegram.org/bottest-bot-token/sendMessage' => Http::response(['ok' => true, 'result' => ['message_id' => 1104]]),
        ]);

        [$product, $variant] = $this->createShoeProductWithVariant();
        $this->attachProductImage($product, 'products/main.jpg', 'main', 0);
        $this->attachProductImage($product, 'products/gallery-1.jpg', 'gallery', 1);
        $this->attachProductImage($product, 'products/gallery-1.jpg', 'gallery', 2);
        $this->attachProductImage($product, 'products/detail-1.jpg', 'detail', 3);
        $user = $this->createCustomer();

        Sanctum::actingAs($user);

        $response = $this->postJson('/api/checkout', $this->checkoutPayload($product, $variant));

        $response->assertCreated();
        $this->completeOnlineOrderForPreparation($response->json('order.id'));

        Http::assertSent(function ($request) {
            $payload = $request->data();

            return $request->url() === 'https://api.telegram.org/bottest-bot-token/sendPhoto'
                && !array_key_exists('photo', $payload)
                && !array_key_exists('caption', $payload)
                && !str_contains(json_encode($payload), 'localhost')
                && !str_contains(json_encode($payload), '127.0.0.1')
                && !str_contains(json_encode($payload), '/storage/products/main.jpg');
        });

        Http::assertNotSent(fn ($request) => $request->url() === 'https://api.telegram.org/bottest-bot-token/sendMediaGroup');
    }

    public function test_telegram_selects_only_main_product_image_before_single_order_text(): void
    {
        config([
            'services.telegram.bot_token' => 'test-bot-token',
            'services.telegram.orders_chat_id' => '123456',
            'services.telegram.frontend_url' => 'https://bbs.teamkh.com',
        ]);

        Http::fake([
            'https://api.telegram.org/bottest-bot-token/sendMediaGroup' => Http::response(['ok' => true]),
            'https://api.telegram.org/bottest-bot-token/sendPhoto' => Http::response(['ok' => true]),
            'https://api.telegram.org/bottest-bot-token/sendMessage' => Http::response(['ok' => true, 'result' => ['message_id' => 1105]]),
        ]);

        [$product, $variant] = $this->createShoeProductWithVariant();

        foreach (range(1, 11) as $index) {
            $this->attachProductImage($product, "products/chunk-{$index}.jpg", $index === 1 ? 'main' : 'gallery', $index);
        }

        $user = $this->createCustomer();

        Sanctum::actingAs($user);

        $response = $this->postJson('/api/checkout', $this->checkoutPayload($product, $variant));

        $response->assertCreated();
        $this->completeOnlineOrderForPreparation($response->json('order.id'));

        $requests = collect(Http::recorded())
            ->map(fn ($record) => [
                'url' => $record[0]->url(),
                'payload' => $record[0]->data(),
            ])
            ->values();

        $this->assertSame('https://api.telegram.org/bottest-bot-token/sendPhoto', $requests[0]['url']);
        $this->assertSame('https://api.telegram.org/bottest-bot-token/sendMessage', $requests[1]['url']);
        $this->assertStringContainsString('Order #', $requests[1]['payload']['text']);
        $this->assertStringContainsString('1. Product:</b> ' . $product->name, $requests[1]['payload']['text']);
        $this->assertStringContainsString('Code:</b> ' . $product->product_code, $requests[1]['payload']['text']);
        $this->assertStringNotContainsString('$20.00', $requests[1]['payload']['text']);
        $this->assertArrayHasKey('reply_markup', $requests[1]['payload']);
        $this->assertCount(2, $requests);
    }

    public function test_preparation_notification_caps_media_at_ten_but_keeps_all_items_in_text(): void
    {
        config([
            'services.telegram.bot_token' => 'test-bot-token',
            'services.telegram.orders_chat_id' => '123456',
            'services.telegram.frontend_url' => 'https://bbs.teamkh.com',
        ]);
        Http::fake([
            'https://api.telegram.org/bottest-bot-token/sendMediaGroup' => Http::response(['ok' => true]),
            'https://api.telegram.org/bottest-bot-token/sendPhoto' => Http::response(['ok' => true]),
            'https://api.telegram.org/bottest-bot-token/sendMessage' => Http::response(['ok' => true, 'result' => ['message_id' => 1110]]),
        ]);
        [$orderId, $products] = $this->createOnlineOrderWithProductImages(11);

        $this->completeOnlineOrderForPreparation($orderId);

        $requests = collect(Http::recorded());
        $mediaRequests = $requests->filter(fn ($record) => $record[0]->url() === 'https://api.telegram.org/bottest-bot-token/sendMediaGroup');
        $photoRequests = $requests->filter(fn ($record) => $record[0]->url() === 'https://api.telegram.org/bottest-bot-token/sendPhoto');
        $messageRequest = $requests->first(fn ($record) => $record[0]->url() === 'https://api.telegram.org/bottest-bot-token/sendMessage');
        $mediaRequest = $mediaRequests->first()[0];
        $text = $messageRequest[0]->data()['text'];

        $this->assertCount(1, $mediaRequests);
        $this->assertCount(0, $photoRequests);
        for ($index = 0; $index < 10; $index++) {
            $this->assertTrue($mediaRequest->hasFile("photo{$index}"));
        }
        $this->assertFalse($mediaRequest->hasFile('photo10'));

        foreach ($products as $product) {
            $this->assertStringContainsString($product->name, $text);
            $this->assertStringContainsString($product->product_code, $text);
            $this->assertStringContainsString('Color:</b> Black', $text);
            $this->assertStringContainsString('Size:</b> M', $text);
            $this->assertStringContainsString('Qty:</b> 1', $text);
        }
    }

    public function test_preparation_media_fallback_is_capped_to_the_ten_selected_images(): void
    {
        config([
            'services.telegram.bot_token' => 'test-bot-token',
            'services.telegram.orders_chat_id' => '123456',
            'services.telegram.frontend_url' => 'https://bbs.teamkh.com',
        ]);
        Http::fake([
            'https://api.telegram.org/bottest-bot-token/sendMediaGroup' => Http::response(['ok' => false], 400),
            'https://api.telegram.org/bottest-bot-token/sendPhoto' => Http::response(['ok' => true]),
            'https://api.telegram.org/bottest-bot-token/sendMessage' => Http::response(['ok' => true, 'result' => ['message_id' => 1111]]),
        ]);
        [$orderId, $products] = $this->createOnlineOrderWithProductImages(11);

        $this->completeOnlineOrderForPreparation($orderId);

        $requests = collect(Http::recorded());
        $mediaRequests = $requests->filter(fn ($record) => $record[0]->url() === 'https://api.telegram.org/bottest-bot-token/sendMediaGroup');
        $photoRequests = $requests->filter(fn ($record) => $record[0]->url() === 'https://api.telegram.org/bottest-bot-token/sendPhoto');
        $messageRequest = $requests->first(fn ($record) => $record[0]->url() === 'https://api.telegram.org/bottest-bot-token/sendMessage');
        $text = $messageRequest[0]->data()['text'];

        $this->assertCount(1, $mediaRequests);
        $this->assertCount(10, $photoRequests);

        foreach ($products as $product) {
            $this->assertStringContainsString($product->name, $text);
            $this->assertStringContainsString($product->product_code, $text);
        }
    }

    public function test_telegram_media_group_failure_falls_back_to_images_before_single_order_text(): void
    {
        config([
            'services.telegram.bot_token' => 'test-bot-token',
            'services.telegram.orders_chat_id' => '123456',
            'services.telegram.frontend_url' => 'https://bbs.teamkh.com',
        ]);

        Log::spy();

        Http::fake([
            'https://api.telegram.org/bottest-bot-token/sendMediaGroup' => Http::response(['ok' => false], 400),
            'https://api.telegram.org/bottest-bot-token/sendPhoto' => Http::response(['ok' => true]),
            'https://api.telegram.org/bottest-bot-token/sendMessage' => Http::response(['ok' => true, 'result' => ['message_id' => 1106]]),
        ]);

        [$product, $variant] = $this->createShoeProductWithVariant();
        $this->attachProductImage($product, 'products/fallback-1.jpg', 'main', 0);
        $this->attachProductImage($product, 'products/fallback-2.jpg', 'gallery', 1);
        [$secondProduct, $secondVariant] = $this->createProductWithVariant('Brown Loafer', 'SHOE-BRN-44');
        $this->attachProductImage($secondProduct, 'products/fallback-3.jpg', 'main', 0);
        $user = $this->createCustomer();

        Sanctum::actingAs($user);

        $response = $this->postJson('/api/checkout', $this->checkoutPayload($product, $variant, [
            'cart' => [
                [
                    'id' => $product->id,
                    'product_variant_id' => $variant->id,
                    'quantity' => 1,
                    'options' => ['color' => $variant->color, 'size' => $variant->size],
                ],
                [
                    'id' => $secondProduct->id,
                    'product_variant_id' => $secondVariant->id,
                    'quantity' => 1,
                    'options' => ['color' => $secondVariant->color, 'size' => $secondVariant->size],
                ],
            ],
        ]));

        $response->assertCreated();
        $this->completeOnlineOrderForPreparation($response->json('order.id'));

        $requests = collect(Http::recorded())
            ->map(fn ($record) => [
                'url' => $record[0]->url(),
                'payload' => $record[0]->data(),
            ])
            ->values();

        $this->assertSame('https://api.telegram.org/bottest-bot-token/sendMediaGroup', $requests[0]['url']);
        $this->assertSame('https://api.telegram.org/bottest-bot-token/sendPhoto', $requests[1]['url']);
        $this->assertSame('https://api.telegram.org/bottest-bot-token/sendPhoto', $requests[2]['url']);
        $this->assertSame('https://api.telegram.org/bottest-bot-token/sendMessage', $requests[3]['url']);
        $this->assertStringContainsString('Order #', $requests[3]['payload']['text']);
        $this->assertStringContainsString('1. Product:</b> ' . $product->name, $requests[3]['payload']['text']);
        $this->assertStringContainsString('2. Product:</b> ' . $secondProduct->name, $requests[3]['payload']['text']);
        $this->assertStringNotContainsString('$20.00', $requests[3]['payload']['text']);
        $this->assertArrayHasKey('reply_markup', $requests[3]['payload']);
        $this->assertCount(4, $requests);

        Log::shouldHaveReceived('warning')->withArgs(function ($message, $context) {
            return $message === 'Telegram order image group notification failed'
                && array_key_exists('order_id', $context);
        });
    }

    public function test_telegram_order_without_product_image_still_sends_text_notification(): void
    {
        config([
            'services.telegram.bot_token' => 'test-bot-token',
            'services.telegram.orders_chat_id' => '123456',
            'services.telegram.frontend_url' => 'https://bbs.teamkh.com',
        ]);

        Http::fake([
            'https://api.telegram.org/bottest-bot-token/sendPhoto' => Http::response(['ok' => true]),
            'https://api.telegram.org/bottest-bot-token/sendMessage' => Http::response(['ok' => true, 'result' => ['message_id' => 1107]]),
        ]);

        [$product, $variant] = $this->createShoeProductWithVariant();
        $user = $this->createCustomer();

        Sanctum::actingAs($user);

        $response = $this->postJson('/api/checkout', $this->checkoutPayload($product, $variant));

        $response->assertCreated();
        $this->completeOnlineOrderForPreparation($response->json('order.id'));

        Http::assertNotSent(fn ($request) => $request->url() === 'https://api.telegram.org/bottest-bot-token/sendPhoto');
        Http::assertSent(fn ($request) => $request->url() === 'https://api.telegram.org/bottest-bot-token/sendMessage');
    }

    public function test_telegram_product_image_failure_does_not_prevent_text_notification(): void
    {
        config([
            'services.telegram.bot_token' => 'test-bot-token',
            'services.telegram.orders_chat_id' => '123456',
            'services.telegram.frontend_url' => 'https://bbs.teamkh.com',
        ]);

        Log::spy();

        Http::fake([
            'https://api.telegram.org/bottest-bot-token/sendPhoto' => Http::response(['ok' => false], 400),
            'https://api.telegram.org/bottest-bot-token/sendMessage' => Http::response(['ok' => true, 'result' => ['message_id' => 1108]]),
        ]);

        [$product, $variant] = $this->createShoeProductWithVariant();
        $this->attachMainImage($product, 'products/broken.jpg');
        $user = $this->createCustomer();

        Sanctum::actingAs($user);

        $response = $this->postJson('/api/checkout', $this->checkoutPayload($product, $variant));

        $response->assertCreated();
        $this->completeOnlineOrderForPreparation($response->json('order.id'));

        Http::assertSent(fn ($request) => $request->url() === 'https://api.telegram.org/bottest-bot-token/sendPhoto');
        Http::assertSent(fn ($request) => $request->url() === 'https://api.telegram.org/bottest-bot-token/sendMessage');
        Log::shouldHaveReceived('warning')->withArgs(function ($message, $context) use ($product) {
            return $message === 'Telegram order image notification failed'
                && array_key_exists('order_id', $context);
        });
    }

    public function test_telegram_inline_admin_buttons_use_khmer_labels(): void
    {
        [$product, $variant] = $this->createShoeProductWithVariant();
        $user = $this->createCustomer();

        Sanctum::actingAs($user);

        $response = $this->postJson('/api/checkout', $this->checkoutPayload($product, $variant, [
            'locale' => 'KH',
            'shipping_method' => 'J&T Express',
            'delivery_location' => 'J&T សិរីសោភ័ណ',
        ]));

        $response->assertCreated();

        $order = Order::findOrFail($response->json('order.id'));
        $keyboard = $this->buildTelegramReplyMarkup($order);
        $frontendUrl = rtrim((string) config('services.telegram.frontend_url'), '/');

        $this->assertSame('មើលការបញ្ជាទិញ', $keyboard['inline_keyboard'][0][0]['text']);
        $this->assertSame('ពិនិត្យការបញ្ជាទិញ', $keyboard['inline_keyboard'][0][1]['text']);
        $this->assertSame("{$frontendUrl}/admin/orders/{$order->id}", $keyboard['inline_keyboard'][0][0]['url']);
        $this->assertSame("{$frontendUrl}/admin/orders?check={$order->id}", $keyboard['inline_keyboard'][0][1]['url']);
    }

    public function test_telegram_inline_admin_buttons_use_english_labels(): void
    {
        [$product, $variant] = $this->createShoeProductWithVariant();
        $user = $this->createCustomer();

        Sanctum::actingAs($user);

        $response = $this->postJson('/api/checkout', $this->checkoutPayload($product, $variant, [
            'locale' => 'EN',
        ]));

        $response->assertCreated();

        $order = Order::findOrFail($response->json('order.id'));
        $keyboard = $this->buildTelegramReplyMarkup($order);
        $frontendUrl = rtrim((string) config('services.telegram.frontend_url'), '/');

        $this->assertSame('View Order', $keyboard['inline_keyboard'][0][0]['text']);
        $this->assertSame('Check Order', $keyboard['inline_keyboard'][0][1]['text']);
        $this->assertSame("{$frontendUrl}/admin/orders/{$order->id}", $keyboard['inline_keyboard'][0][0]['url']);
        $this->assertSame("{$frontendUrl}/admin/orders?check={$order->id}", $keyboard['inline_keyboard'][0][1]['url']);
    }

    public function test_telegram_inline_admin_buttons_use_chinese_labels(): void
    {
        [$product, $variant] = $this->createShoeProductWithVariant();
        $user = $this->createCustomer();

        Sanctum::actingAs($user);

        $response = $this->postJson('/api/checkout', $this->checkoutPayload($product, $variant, [
            'locale' => 'CN',
        ]));

        $response->assertCreated();

        $order = Order::findOrFail($response->json('order.id'));
        $keyboard = $this->buildTelegramReplyMarkup($order);
        $frontendUrl = rtrim((string) config('services.telegram.frontend_url'), '/');

        $this->assertSame('查看订单', $keyboard['inline_keyboard'][0][0]['text']);
        $this->assertSame('检查订单', $keyboard['inline_keyboard'][0][1]['text']);
        $this->assertSame("{$frontendUrl}/admin/orders/{$order->id}", $keyboard['inline_keyboard'][0][0]['url']);
        $this->assertSame("{$frontendUrl}/admin/orders?check={$order->id}", $keyboard['inline_keyboard'][0][1]['url']);
    }

    public function test_checkout_rejects_invalid_payment_method_and_shipping_method(): void
    {
        [$product, $variant] = $this->createShoeProductWithVariant();
        $user = $this->createCustomer();

        Sanctum::actingAs($user);

        $this->postJson('/api/checkout', $this->checkoutPayload($product, $variant, [
            'payment_method' => 'Wire',
        ]))->assertStatus(422);

        $this->postJson('/api/checkout', $this->checkoutPayload($product, $variant, [
            'shipping_method' => 'DHL',
        ]))->assertStatus(422);
    }

    public function test_customer_order_detail_preserves_variant_payment_and_invoice_source_data(): void
    {
        [$product, $variant] = $this->createProductWithVariant();
        $user = $this->createCustomer();

        Sanctum::actingAs($user);

        $checkoutResponse = $this->postJson('/api/checkout', $this->checkoutPayload($product, $variant, [
            'payment_method' => 'ABA',
            'cart' => [[
                'id' => $product->id,
                'product_variant_id' => $variant->id,
                'quantity' => 1,
                'options' => [
                    'color' => 'Black',
                    'size' => 'M',
                ],
            ]],
        ]));

        $orderId = $checkoutResponse->json('order.id');

        $response = $this->getJson("/api/orders/{$orderId}");

        $response->assertOk()
            ->assertJsonPath('payment_method', 'ABA')
            ->assertJsonPath('items.0.product_variant_id', $variant->id)
            ->assertJsonPath('items.0.variant.id', $variant->id)
            ->assertJsonPath('items.0.selected_color', 'Black')
            ->assertJsonPath('items.0.selected_size', 'M');
    }

    public function test_customer_cannot_view_another_customers_order_detail(): void
    {
        [$product, $variant] = $this->createProductWithVariant();
        $owner = $this->createCustomer();
        $otherCustomer = $this->createCustomer();

        Sanctum::actingAs($owner);

        $checkoutResponse = $this->postJson('/api/checkout', $this->checkoutPayload($product, $variant, [
            'cart' => [[
                'id' => $product->id,
                'product_variant_id' => $variant->id,
                'quantity' => 1,
            ]],
        ]));

        Sanctum::actingAs($otherCustomer);

        $this->getJson('/api/orders/' . $checkoutResponse->json('order.id'))
            ->assertForbidden();
    }

    public function test_checkout_rejects_invalid_product_variant_combination(): void
    {
        [$product] = $this->createProductWithVariant();
        [, $otherVariant] = $this->createProductWithVariant('Blue Shirt', 'SHIRT-BLU-M');
        $user = $this->createCustomer();

        Sanctum::actingAs($user);

        $response = $this->postJson('/api/checkout', $this->checkoutPayload($product, $otherVariant, [
            'cart' => [[
                'id' => $product->id,
                'product_variant_id' => $otherVariant->id,
                'quantity' => 1,
            ]],
        ]));

        $response->assertStatus(422);
        $this->assertDatabaseCount('orders', 0);
        $this->assertDatabaseCount('order_items', 0);
    }

    public function test_checkout_rejects_inactive_variant(): void
    {
        [$product, $variant] = $this->createProductWithVariant();
        $variant->update(['is_active' => false]);
        $user = $this->createCustomer();

        Sanctum::actingAs($user);

        $response = $this->postJson('/api/checkout', $this->checkoutPayload($product, $variant, [
            'cart' => [[
                'id' => $product->id,
                'product_variant_id' => $variant->id,
                'quantity' => 1,
            ]],
        ]));

        $response->assertStatus(422);
        $this->assertDatabaseCount('orders', 0);
        $this->assertDatabaseCount('order_items', 0);
    }

    public function test_admin_can_update_product_and_category_through_put_routes(): void
    {
        [$product] = $this->createProductWithVariant();
        $category = $product->category;
        $admin = User::create([
            'name' => 'Admin Tester',
            'email' => 'admin-update-' . uniqid() . '@example.test',
            'password' => 'password',
            'role' => 'admin',
        ]);

        Sanctum::actingAs($admin);

        $this->putJson("/api/products/{$product->id}", [
            'category_id' => $category->id,
            'name' => 'Updated Shirt',
            'description' => 'Updated description',
            'overview' => 'Updated overview',
            'product_code' => 'UPDATED-SKU',
            'selling_price' => 24,
            'original_price' => 30,
            'purchase_cost' => 14,
            'stock' => 20,
            'is_active' => true,
        ])->assertOk()
            ->assertJsonPath('data.product_code', 'UPDATED-SKU')
            ->assertJsonPath('data.name', 'Updated Shirt');

        $this->putJson("/api/categories/{$category->id}", [
            'name' => "Men's Shoes",
            'description' => 'Updated category description',
        ])->assertOk()
            ->assertJsonPath('data.name', "Men's Shoes")
            ->assertJsonPath('data.description', 'Updated category description');
    }

    public function test_admin_can_update_category_with_multipart_method_spoof(): void
    {
        [$product] = $this->createProductWithVariant();
        $category = $product->category;
        $admin = User::create([
            'name' => 'Admin Tester',
            'email' => 'admin-category-spoof-' . uniqid() . '@example.test',
            'password' => 'password',
            'role' => 'admin',
        ]);

        Sanctum::actingAs($admin);

        $this->postJson("/api/categories/{$category->id}", [
            '_method' => 'PUT',
            'name' => $category->name,
            'description' => 'Multipart method spoof category update',
        ])->assertOk()
            ->assertJsonPath('data.name', $category->name)
            ->assertJsonPath('data.description', 'Multipart method spoof category update');
    }

    public function test_product_and_category_update_routes_still_require_authentication(): void
    {
        [$product] = $this->createProductWithVariant();
        $category = $product->category;

        $this->putJson("/api/products/{$product->id}", [
            'category_id' => $category->id,
            'name' => 'Blocked Product',
            'selling_price' => 24,
            'stock' => 20,
        ])->assertUnauthorized();

        $this->putJson("/api/categories/{$category->id}", [
            'name' => 'Blocked Category',
        ])->assertUnauthorized();

        $this->postJson("/api/categories/{$category->id}", [
            '_method' => 'PUT',
            'name' => 'Blocked Spoofed Category',
        ])->assertUnauthorized();
    }

    public function test_admin_can_create_update_and_delete_product_variant(): void
    {
        [$product] = $this->createProductWithVariant();
        $admin = User::create([
            'name' => 'Admin Tester',
            'email' => 'admin-' . uniqid() . '@example.test',
            'password' => 'password',
            'role' => 'admin',
        ]);

        Sanctum::actingAs($admin);

        $createResponse = $this->postJson("/api/products/{$product->id}/variants", [
            'variant_sku' => 'SHIRT-WHT-L',
            'color' => 'White',
            'size' => 'L',
            'size_type' => 'clothing',
            'purchase_cost' => 13,
            'selling_price' => 22,
            'original_price' => 26,
            'stock_quantity' => 4,
            'low_stock_threshold' => 2,
            'is_active' => true,
            'sort_order' => 1,
        ]);

        $createResponse->assertCreated()
            ->assertJsonPath('variant.variant_sku', 'SHIRT-WHT-L')
            ->assertJsonPath('variant.stock_quantity', 4);

        $variantId = $createResponse->json('variant.id');
        $this->assertSame(11, (int) $product->refresh()->stock);
        $this->assertDatabaseHas('stock_movements', [
            'product_id' => $product->id,
            'product_variant_id' => $variantId,
            'user_id' => $admin->id,
            'type' => 'initial_stock',
            'quantity_change' => 4,
            'stock_before' => 0,
            'stock_after' => 4,
            'purchase_cost' => 13,
        ]);

        $updateResponse = $this->putJson("/api/products/{$product->id}/variants/{$variantId}", [
            'variant_sku' => 'SHIRT-WHT-XL',
            'color' => 'White',
            'size' => 'XL',
            'size_type' => 'clothing',
            'stock_quantity' => 5,
            'is_active' => false,
            'sort_order' => 2,
        ]);

        $updateResponse->assertOk()
            ->assertJsonPath('variant.variant_sku', 'SHIRT-WHT-XL')
            ->assertJsonPath('variant.stock_quantity', 4)
            ->assertJsonPath('variant.is_active', false);

        $this->assertSame(7, (int) $product->refresh()->stock);

        $deleteResponse = $this->deleteJson("/api/products/{$product->id}/variants/{$variantId}");
        $deleteResponse->assertOk();

        $this->assertSame(7, (int) $product->refresh()->stock);
        $this->assertDatabaseMissing('product_variants', [
            'id' => $variantId,
        ]);
    }

    public function test_admin_can_create_variant_with_zero_stock(): void
    {
        [$product, $variant] = $this->createProductWithVariant();
        $admin = User::create([
            'name' => 'Admin Zero Stock',
            'email' => 'admin-zero-' . uniqid() . '@example.test',
            'password' => 'password',
            'role' => 'admin',
        ]);

        Sanctum::actingAs($admin);

        $response = $this->postJson("/api/products/{$product->id}/variants", [
            'variant_sku' => 'SHIRT-WHT-L',
            'color' => 'White',
            'size' => 'L',
            'size_type' => 'clothing',
            'stock_quantity' => 0,
            'is_active' => true,
        ]);

        $response->assertCreated()
            ->assertJsonPath('variant.stock_quantity', 0);
        $this->assertSame(7, (int) $product->refresh()->stock);
        $this->assertDatabaseMissing('stock_movements', [
            'product_id' => $product->id,
            'product_variant_id' => $response->json('variant.id'),
            'type' => 'initial_stock',
        ]);
    }

    public function test_admin_variant_update_ignores_stock_quantity(): void
    {
        [$product, $variant] = $this->createProductWithVariant();
        $admin = User::create([
            'name' => 'Admin Tester',
            'email' => 'admin-update-stock-' . uniqid() . '@example.test',
            'password' => 'password',
            'role' => 'admin',
        ]);

        Sanctum::actingAs($admin);

        $updateResponse = $this->putJson("/api/products/{$product->id}/variants/{$variant->id}", [
            'variant_sku' => 'SHIRT-BLK-L',
            'stock_quantity' => 99,
        ]);

        $updateResponse->assertOk()
            ->assertJsonPath('variant.variant_sku', 'SHIRT-BLK-L')
            ->assertJsonPath('variant.stock_quantity', 7);
        $this->assertSame(7, (int) $variant->refresh()->stock_quantity);
    }

    public function test_admin_variant_create_rejects_negative_stock_quantity(): void
    {
        [$product] = $this->createProductWithVariant();
        $admin = User::create([
            'name' => 'Admin Negative Stock',
            'email' => 'admin-negative-' . uniqid() . '@example.test',
            'password' => 'password',
            'role' => 'admin',
        ]);

        Sanctum::actingAs($admin);

        $response = $this->postJson("/api/products/{$product->id}/variants", [
            'variant_sku' => 'SHIRT-WHT-L',
            'color' => 'White',
            'size' => 'L',
            'size_type' => 'clothing',
            'stock_quantity' => -1,
            'is_active' => true,
        ]);

        $response->assertStatus(422);
        $this->assertSame(20, (int) $product->refresh()->stock);
    }

    public function test_admin_cannot_update_or_delete_variant_from_another_product(): void
    {
        [$product] = $this->createProductWithVariant();
        [, $otherVariant] = $this->createProductWithVariant('Blue Shirt', 'SHIRT-BLU-M');
        $admin = User::create([
            'name' => 'Admin Tester',
            'email' => 'admin-owner-' . uniqid() . '@example.test',
            'password' => 'password',
            'role' => 'admin',
        ]);

        Sanctum::actingAs($admin);

        $updateResponse = $this->putJson("/api/products/{$product->id}/variants/{$otherVariant->id}", [
            'variant_sku' => 'WRONG-PRODUCT',
            'stock_quantity' => 3,
        ]);

        $updateResponse->assertStatus(422);

        $deleteResponse = $this->deleteJson("/api/products/{$product->id}/variants/{$otherVariant->id}");
        $deleteResponse->assertStatus(422);

        $this->assertDatabaseHas('product_variants', [
            'id' => $otherVariant->id,
            'variant_sku' => 'SHIRT-BLU-M',
        ]);
    }

    private function createProductWithVariant(
        string $productName = 'Black Shirt',
        string $variantSku = 'SHIRT-BLK-M'
    ): array {
        $category = Category::firstOrCreate(['name' => 'Clothes']);
        $product = Product::create([
            'category_id' => $category->id,
            'name' => $productName,
            'product_code' => $variantSku,
            'selling_price' => 20,
            'original_price' => 25,
            'purchase_cost' => 12,
            'stock' => 20,
            'is_active' => true,
        ]);

        $variant = ProductVariant::create([
            'product_id' => $product->id,
            'variant_sku' => $variantSku,
            'color' => 'Black',
            'size' => 'M',
            'size_type' => 'clothing',
            'purchase_cost' => 12,
            'selling_price' => 20,
            'original_price' => 25,
            'stock_quantity' => 7,
            'is_active' => true,
            'sort_order' => 0,
        ]);

        return [$product, $variant];
    }

    private function payWayService(): PayWayService
    {
        return new PayWayService([
            'merchant_id' => 'fake-merchant',
            'api_key' => 'fake-api-key',
        ]);
    }

    private function payWayQrSuccessResponse(): array
    {
        return [
            'qrString' => 'FAKE-KHQR-STRING',
            'qrImage' => 'data:image/png;base64,FAKEQR',
            'abapay_deeplink' => 'abamobilebank://fake-payway',
            'amount' => 22,
            'currency' => 'USD',
            'status' => [
                'code' => '0',
                'message' => 'Success.',
                'trace_id' => 'fake-trace-id',
            ],
        ];
    }

    private function payWayCheckTransactionResponse(PaymentTransaction $transaction, string $approvalCode): array
    {
        return [
            'data' => [
                'payment_status_code' => 0,
                'total_amount' => (float) $transaction->amount,
                'payment_amount' => (float) $transaction->amount,
                'payment_currency' => $transaction->currency,
                'apv' => $approvalCode,
                'payment_status' => 'APPROVED',
                'transaction_date' => '2026-09-23 10:00:00',
            ],
            'status' => [
                'code' => '00',
                'message' => 'Success!',
                'tran_id' => $transaction->merchant_tran_id,
            ],
        ];
    }

    private function payWayQrRequestCount(): int
    {
        return Http::recorded()
            ->filter(fn ($record) => $record[0]->url() === 'https://sandbox.example.invalid/payway/generate-qr')
            ->count();
    }

    private function createCompatibilityProduct(): Product
    {
        $category = Category::firstOrCreate(['name' => 'Accessories']);

        return Product::create([
            'category_id' => $category->id,
            'name' => 'Plain Wallet',
            'product_code' => 'WALLET-PLAIN',
            'selling_price' => 15,
            'original_price' => 18,
            'purchase_cost' => 8,
            'stock' => 5,
            'is_active' => true,
        ]);
    }

    private function createShoeProductWithVariant(): array
    {
        [$product, $variant] = $this->createProductWithVariant('Black Loafer', 'SHOE-BLK-40');
        $category = Category::firstOrCreate(['name' => "Men's Shoes"]);
        $product->update(['category_id' => $category->id]);

        return [$product->refresh(), $variant->refresh()];
    }

    private function attachMainImage(Product $product, string $path): ProductImage
    {
        return $this->attachProductImage($product, $path, 'main', 0);
    }

    private function attachProductImage(
        Product $product,
        string $path,
        string $type = 'gallery',
        int $sortOrder = 0
    ): ProductImage
    {
        $absolutePath = storage_path('app/public/' . ltrim($path, '/'));

        if (!is_dir(dirname($absolutePath))) {
            mkdir(dirname($absolutePath), 0777, true);
        }

        file_put_contents($absolutePath, 'fake image content');

        return ProductImage::create([
            'product_id' => $product->id,
            'image_path' => $path,
            'image_type' => $type,
            'sort_order' => $sortOrder,
            'alt_text' => $product->name,
        ]);
    }

    private function createOnlineOrderWithProductImages(int $count): array
    {
        $products = [];
        $cart = [];

        foreach (range(1, $count) as $index) {
            $suffix = str_pad((string) $index, 2, '0', STR_PAD_LEFT);
            [$product, $variant] = $this->createProductWithVariant(
                "Preparation Product {$suffix}",
                "PREP-{$suffix}"
            );
            $this->attachMainImage($product, "products/preparation-{$suffix}.jpg");
            $products[] = $product;
            $cart[] = [
                'id' => $product->id,
                'product_variant_id' => $variant->id,
                'quantity' => 1,
                'options' => ['color' => $variant->color, 'size' => $variant->size],
            ];
        }

        $user = $this->createCustomer();
        Sanctum::actingAs($user);
        $payload = $this->checkoutPayload($products[0]);
        $payload['cart'] = $cart;
        $orderId = $this->postJson('/api/checkout', $payload)
            ->assertCreated()
            ->json('order.id');

        return [$orderId, $products];
    }

    private function checkoutPayload(Product $product, ?ProductVariant $variant = null, array $overrides = []): array
    {
        $cartItem = [
            'id' => $product->id,
            'quantity' => 1,
        ];

        if ($variant) {
            $cartItem['product_variant_id'] = $variant->id;
            $cartItem['options'] = [
                'color' => $variant->color,
                'size' => $variant->size,
            ];
        }

        return array_replace_recursive([
            'customer_name' => 'Customer Tester',
            'customer_email' => 'customer@example.test',
            'customer_phone' => '012345678',
            'telegram_number' => '+85587927386',
            'province' => 'Banteay Meanchey',
            'district_khan' => 'Serei Saophoan',
            'commune_sangkat' => 'Kampong Svay',
            'village' => 'Village 1',
            'address_detail' => 'House 12, Street 34, Blue Boy test landmark',
            'shipping_method' => 'VET',
            'locale' => 'EN',
            'delivery_location' => 'VET Serei Saophoan',
            'delivery_note' => 'Call before delivery',
            'payment_method' => 'KHQR',
            'cart' => [$cartItem],
        ], $overrides);
    }

    private function walkInPayload(Product $product, ?ProductVariant $variant = null, array $overrides = []): array
    {
        $cartItem = [
            'id' => $product->id,
            'quantity' => 1,
        ];

        if ($variant) {
            $cartItem['product_variant_id'] = $variant->id;
            $cartItem['options'] = [
                'color' => $variant->color,
                'size' => $variant->size,
            ];
        }

        return array_replace_recursive([
            'customer_name' => 'Walk-in Customer',
            'customer_phone' => '012345678',
            'locale' => 'EN',
            'payment_method' => 'Cash',
            'cart' => [$cartItem],
        ], $overrides);
    }

    private function seedCompletedOrdersForCustomer(User $user, int $count, array $overrides = [])
    {
        if ($count <= 0) {
            return collect();
        }

        return collect(range(1, $count))->map(function (int $index) use ($user, $overrides) {
            $subtotal = (float) ($overrides['subtotal_amount'] ?? 20);
            $discount = (float) ($overrides['discount_amount'] ?? 0);

            return Order::create(array_merge([
                'user_id' => $user->id,
                'customer_name' => $user->name,
                'customer_phone' => '012345678',
                'customer_email' => $user->email,
                'telegram_number' => null,
                'address_detail' => 'Previous order address',
                'province' => 'Banteay Meanchey',
                'district_khan' => 'Serei Saophoan',
                'commune_sangkat' => 'Kampong Svay',
                'village' => 'Village 1',
                'delivery_location' => 'VET Serei Saophoan',
                'shipping_method' => 'VET',
                'locale' => 'EN',
                'shipping_fee' => 0,
                'payment_method' => 'KHQR',
                'subtotal_amount' => $subtotal,
                'discount_amount' => $discount,
                'total_amount' => max(0, $subtotal - $discount),
                'status' => 'completed',
            ], $overrides));
        });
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

    private function createAdmin(string $role = 'admin'): User
    {
        return User::create([
            'name' => ucfirst($role) . ' Tester',
            'email' => $role . '-' . uniqid() . '@example.test',
            'password' => 'password',
            'role' => $role,
        ]);
    }

    private function buildTelegramMessage(Order $order): string
    {
        $notifier = app(\App\Services\TelegramOrderNotifier::class);
        $method = new \ReflectionMethod($notifier, 'buildMessage');
        $method->setAccessible(true);

        return $method->invoke($notifier, $order);
    }

    private function completeOnlineOrderForPreparation(int $orderId): void
    {
        Sanctum::actingAs($this->createAdmin());
        $this->putJson("/api/orders/{$orderId}/status", ['status' => 'completed'])->assertOk();
    }

    private function createCompletedOnlineOrderForPreparation(): Order
    {
        [$product, $variant] = $this->createProductWithVariant();
        Sanctum::actingAs($this->createCustomer());
        $orderId = $this->postJson('/api/checkout', $this->checkoutPayload($product, $variant))
            ->assertCreated()
            ->json('order.id');
        $order = Order::findOrFail($orderId);
        $order->status = 'completed';
        $order->save();

        return $order;
    }

    private function buildTelegramReplyMarkup(Order $order): array
    {
        $notifier = app(\App\Services\TelegramOrderNotifier::class);
        $method = new \ReflectionMethod($notifier, 'buildReplyMarkup');
        $method->setAccessible(true);

        return $method->invoke($notifier, $order);
    }

    private function fakeTelegramNotifications(): void
    {
        config([
            'services.telegram.bot_token' => 'test-bot-token',
            'services.telegram.orders_chat_id' => '123456',
            'services.telegram.frontend_url' => 'https://shop.example.test',
        ]);

        Http::fake([
            'https://api.telegram.org/bottest-bot-token/sendMessage' => Http::response([
                'ok' => true,
                'result' => ['message_id' => 1001],
            ]),
            'https://api.telegram.org/bottest-bot-token/editMessageText' => Http::response(['ok' => true]),
        ]);
    }

    private function fakeTelegramNotificationsWithoutMessageId(): void
    {
        config([
            'services.telegram.bot_token' => 'test-bot-token',
            'services.telegram.orders_chat_id' => '123456',
            'services.telegram.frontend_url' => 'https://shop.example.test',
        ]);

        Http::fake([
            'https://api.telegram.org/bottest-bot-token/sendMessage' => Http::response(['ok' => true]),
            'https://api.telegram.org/bottest-bot-token/editMessageText' => Http::response(['ok' => true]),
        ]);
    }

    private function fakeTelegramNotificationsWithEditFailure(): void
    {
        config([
            'services.telegram.bot_token' => 'test-bot-token',
            'services.telegram.orders_chat_id' => '123456',
            'services.telegram.frontend_url' => 'https://shop.example.test',
        ]);

        Http::fake([
            'https://api.telegram.org/bottest-bot-token/sendMessage' => Http::response([
                'ok' => true,
                'result' => ['message_id' => 1001],
            ]),
            'https://api.telegram.org/bottest-bot-token/editMessageText' => Http::response(['ok' => false], 400),
        ]);
    }

    private function fakeTelegramNotificationFailure(): void
    {
        config([
            'services.telegram.bot_token' => 'test-bot-token',
            'services.telegram.orders_chat_id' => '123456',
            'services.telegram.frontend_url' => 'https://shop.example.test',
        ]);

        Http::fake([
            'https://api.telegram.org/bottest-bot-token/sendMessage' => Http::response(['ok' => false, 'description' => 'send failed'], 500),
        ]);
    }

    private function telegramMessages(): array
    {
        return collect(Http::recorded())
            ->filter(fn ($record) => $record[0]->url() === 'https://api.telegram.org/bottest-bot-token/sendMessage')
            ->map(fn ($record) => $record[0]->data()['text'] ?? '')
            ->values()
            ->all();
    }

    private function telegramEdits(): array
    {
        return collect(Http::recorded())
            ->filter(fn ($record) => $record[0]->url() === 'https://api.telegram.org/bottest-bot-token/editMessageText')
            ->map(fn ($record) => $record[0]->data())
            ->values()
            ->all();
    }

    private function latestOrderId(): int
    {
        return (int) Order::query()->latest('id')->value('id');
    }
}
