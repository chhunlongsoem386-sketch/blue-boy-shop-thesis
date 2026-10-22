<?php

namespace Tests\Feature;

use App\Models\Category;
use App\Models\Customer;
use App\Models\Order;
use App\Models\OrderItem;
use App\Models\Product;
use App\Models\ProductVariant;
use App\Models\StockMovement;
use App\Models\User;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;
use Laravel\Sanctum\Sanctum;
use Tests\TestCase;

class AdminReportsApiTest extends TestCase
{
    protected function setUp(): void
    {
        parent::setUp();

        foreach (['stock_movements', 'order_items', 'orders', 'customers', 'product_variants', 'products', 'categories', 'users'] as $table) {
            Schema::dropIfExists($table);
        }

        Schema::create('users', function (Blueprint $table) {
            $table->boolean('is_active')->default(true);
            $table->id();
            $table->string('name');
            $table->string('email')->unique();
            $table->string('role')->default('customer');
            $table->string('password');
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
            $table->decimal('original_price', 10, 2)->nullable();
            $table->decimal('selling_price', 10, 2)->nullable();
            $table->decimal('purchase_cost', 10, 2)->nullable();
            $table->integer('stock')->default(0);
            $table->boolean('is_active')->default(true);
            $table->softDeletes();
            $table->timestamps();
        });

        Schema::create('product_variants', function (Blueprint $table) {
            $table->id();
            $table->foreignId('product_id')->constrained()->cascadeOnDelete();
            $table->string('variant_sku')->nullable();
            $table->string('color')->nullable();
            $table->string('size')->nullable();
            $table->string('size_type')->nullable();
            $table->decimal('purchase_cost', 10, 2)->nullable();
            $table->decimal('selling_price', 10, 2)->nullable();
            $table->decimal('original_price', 10, 2)->nullable();
            $table->integer('stock_quantity')->default(0);
            $table->integer('low_stock_threshold')->nullable();
            $table->boolean('is_active')->default(true);
            $table->integer('sort_order')->default(0);
            $table->timestamps();
        });

        Schema::create('customers', function (Blueprint $table) {
            $table->id();
            $table->foreignId('user_id')->constrained()->cascadeOnDelete();
            $table->string('phone')->nullable();
            $table->timestamps();
        });

        Schema::create('orders', function (Blueprint $table) {
            $table->id();
            $table->foreignId('user_id')->nullable()->constrained()->cascadeOnDelete();
            $table->string('customer_name');
            $table->string('customer_phone');
            $table->string('customer_email')->nullable();
            $table->string('payment_method')->nullable();
            $table->decimal('subtotal_amount', 10, 2)->default(0);
            $table->decimal('discount_amount', 10, 2)->default(0);
            $table->decimal('total_amount', 10, 2);
            $table->string('status')->default('pending');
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
            $table->decimal('price', 10, 2);
            $table->decimal('original_unit_price', 10, 2)->nullable();
            $table->decimal('line_discount_amount', 10, 2)->default(0);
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

    public function test_reports_are_admin_only(): void
    {
        $this->getJson('/api/admin/reports/sales_daily')->assertUnauthorized();

        Sanctum::actingAs($this->createUser('customer'));

        $this->getJson('/api/admin/reports/sales_daily')->assertForbidden();
    }

    public function test_reports_return_empty_rows_when_business_database_is_empty(): void
    {
        Sanctum::actingAs($this->createUser('admin'));

        foreach (['sales_daily', 'sales_monthly', 'best_seller', 'stock', 'customer', 'profit', 'stock_in'] as $report) {
            $this->getJson("/api/admin/reports/{$report}")
                ->assertOk()
                ->assertJsonPath('report', $report)
                ->assertJsonCount(0, 'rows');
        }
    }

    public function test_daily_and_monthly_sales_reports_use_completed_orders_and_payment_summary(): void
    {
        [$product, $variant] = $this->seedProduct();
        $customer = $this->createUser('customer');
        $admin = $this->createUser('admin');

        $this->seedOrder($customer, $product, $variant, 'completed', 2, 15, 'ABA', '2026-09-14 10:00:00');
        $this->seedOrder($customer, $product, $variant, 'completed', 1, 15, 'Cash', '2026-09-14 12:00:00');
        $this->seedOrder($customer, $product, $variant, 'pending', 5, 15, 'KHQR', '2026-09-14 13:00:00');

        Sanctum::actingAs($admin);

        $this->getJson('/api/admin/reports/sales_daily?date_from=2026-09-14&date_to=2026-09-14')
            ->assertOk()
            ->assertJsonPath('rows.0.period', '2026-09-14')
            ->assertJsonPath('rows.0.orders', 2)
            ->assertJsonPath('rows.0.items_sold', 3)
            ->assertJsonPath('rows.0.gross_sales', 45)
            ->assertJsonPath('rows.0.product_discounts', 0)
            ->assertJsonPath('rows.0.order_discounts', 0)
            ->assertJsonPath('rows.0.discounts', 0)
            ->assertJsonPath('rows.0.net_sales', 45)
            ->assertJsonPath('rows.0.payment_methods.ABA', 1)
            ->assertJsonPath('rows.0.payment_methods.Cash', 1);

        $this->getJson('/api/admin/reports/sales_monthly?date_from=2026-09-01&date_to=2026-09-30')
            ->assertOk()
            ->assertJsonPath('rows.0.period', '2026-09')
            ->assertJsonPath('rows.0.orders', 2)
            ->assertJsonPath('rows.0.net_sales', 45);
    }

    public function test_sales_reports_use_discount_snapshots_without_estimating_legacy_rows(): void
    {
        [$product, $variant] = $this->seedProduct();
        $customer = $this->createUser('customer');
        $admin = $this->createUser('admin');

        $this->seedOrder(
            $customer,
            $product,
            $variant,
            'completed',
            2,
            22,
            'ABA',
            '2026-09-14 10:00:00',
            [
                'original_unit_price' => 30,
                'line_discount_amount' => 16,
                'order_discount' => 5,
            ]
        );

        $this->seedOrder(
            $customer,
            $product,
            $variant,
            'completed',
            1,
            22,
            'Cash',
            '2026-09-14 12:00:00',
            [
                'legacy_snapshot' => true,
            ]
        );

        Sanctum::actingAs($admin);

        $this->getJson('/api/admin/reports/sales_daily?date_from=2026-09-14&date_to=2026-09-14')
            ->assertOk()
            ->assertJsonPath('rows.0.gross_sales', 82)
            ->assertJsonPath('rows.0.product_discounts', 16)
            ->assertJsonPath('rows.0.order_discounts', 5)
            ->assertJsonPath('rows.0.discounts', 21)
            ->assertJsonPath('rows.0.net_sales', 61);
    }

    public function test_best_seller_stock_customer_profit_and_stock_in_reports(): void
    {
        [$product, $variant] = $this->seedProduct();
        $customer = $this->createUser('customer');
        Customer::create(['user_id' => $customer->id, 'phone' => '012345678']);
        $admin = $this->createUser('admin');
        $order = $this->seedOrder($customer, $product, $variant, 'completed', 3, 15, 'KHQR', '2026-09-14 10:00:00');

        $this->seedStockMovement([
            'product_id' => $product->id,
            'product_variant_id' => $variant->id,
            'user_id' => $admin->id,
            'type' => 'add_stock',
            'quantity_change' => 6,
            'stock_before' => 2,
            'stock_after' => 8,
            'purchase_cost' => 9,
            'note' => 'Opening stock',
            'created_at' => '2026-09-13 09:00:00',
            'updated_at' => '2026-09-13 09:00:00',
        ]);

        $this->seedStockMovement([
            'product_id' => $product->id,
            'product_variant_id' => $variant->id,
            'user_id' => $admin->id,
            'order_id' => $order->id,
            'type' => 'sale',
            'quantity_change' => -3,
            'stock_before' => 8,
            'stock_after' => 5,
            'purchase_cost' => 9,
            'created_at' => '2026-09-14 10:30:00',
            'updated_at' => '2026-09-14 10:30:00',
        ]);

        $this->seedStockMovement([
            'product_id' => $product->id,
            'user_id' => $admin->id,
            'order_id' => $order->id,
            'type' => 'sale',
            'quantity_change' => -1,
            'stock_before' => 9,
            'stock_after' => 8,
            'purchase_cost' => null,
            'created_at' => '2026-09-14 11:00:00',
            'updated_at' => '2026-09-14 11:00:00',
        ]);

        Sanctum::actingAs($admin);

        $this->getJson('/api/admin/reports/best_seller?category_id=' . $product->category_id)
            ->assertOk()
            ->assertJsonPath('rows.0.product', 'Black Loafer')
            ->assertJsonPath('rows.0.quantity_sold', 3)
            ->assertJsonPath('rows.0.sales_amount', 45)
            ->assertJsonPath('rows.0.variants.0.variant_sku', 'LOAFER-BLK-40')
            ->assertJsonPath('rows.0.variants.0.color', 'Black')
            ->assertJsonPath('rows.0.variants.0.size', '40')
            ->assertJsonPath('rows.0.variants.0.size_type', 'shoe')
            ->assertJsonPath('rows.0.variants.0.quantity_sold', 3);

        ProductVariant::create([
            'product_id' => $product->id,
            'variant_sku' => 'LOAFER-BLK-41-INACTIVE',
            'color' => 'Black',
            'size' => '41',
            'size_type' => 'shoe',
            'purchase_cost' => 9,
            'selling_price' => 15,
            'stock_quantity' => 4,
            'low_stock_threshold' => 2,
            'is_active' => false,
        ]);

        $this->getJson('/api/admin/reports/stock')
            ->assertOk()
            ->assertJsonCount(1, 'rows')
            ->assertJsonPath('rows.0.variant_sku', 'LOAFER-BLK-40')
            ->assertJsonPath('rows.0.size_type', 'shoe')
            ->assertJsonPath('rows.0.stock_quantity', 8)
            ->assertJsonPath('rows.0.stock_status', 'in_stock')
            ->assertJsonPath('rows.0.is_active', true);

        $this->getJson('/api/admin/reports/customer')
            ->assertOk()
            ->assertJsonPath('rows.0.customer', $customer->name)
            ->assertJsonPath('rows.0.orders', 1)
            ->assertJsonPath('rows.0.items_purchased', 3)
            ->assertJsonPath('rows.0.total_purchased_amount', 45);

        $this->getJson('/api/admin/reports/profit')
            ->assertOk()
            ->assertJsonPath('rows.0.revenue', 45)
            ->assertJsonPath('rows.0.cost', 27)
            ->assertJsonPath('rows.0.profit', 18)
            ->assertJsonPath('rows.0.cost_available', true)
            ->assertJsonPath('rows.1.cost_available', false)
            ->assertJsonPath('rows.1.profit', null);

        $this->getJson('/api/admin/reports/stock_in')
            ->assertOk()
            ->assertJsonPath('rows.0.product', 'Black Loafer')
            ->assertJsonPath('rows.0.category', "Men's Shoes")
            ->assertJsonPath('rows.0.size_type', 'shoe')
            ->assertJsonPath('rows.0.quantity_added', 6)
            ->assertJsonPath('rows.0.total_purchase_cost', 54);

        $this->getJson('/api/admin/reports/stock_in?date_from=2026-09-15&date_to=2026-09-15')
            ->assertOk()
            ->assertJsonCount(0, 'rows');

        $this->getJson('/api/admin/reports/profit?date_from=2026-09-15&date_to=2026-09-15')
            ->assertOk()
            ->assertJsonCount(0, 'rows');
    }

    private function createUser(string $role): User
    {
        return User::create([
            'name' => ucfirst($role) . ' Tester',
            'email' => $role . '-' . uniqid() . '@example.test',
            'password' => 'password',
            'role' => $role,
        ]);
    }

    private function seedProduct(): array
    {
        $category = Category::create(['name' => "Men's Shoes"]);
        $product = Product::create([
            'category_id' => $category->id,
            'name' => 'Black Loafer',
            'product_code' => 'LOAFER-BLK',
            'selling_price' => 15,
            'purchase_cost' => 9,
            'stock' => 8,
        ]);
        $variant = ProductVariant::create([
            'product_id' => $product->id,
            'variant_sku' => 'LOAFER-BLK-40',
            'color' => 'Black',
            'size' => '40',
            'size_type' => 'shoe',
            'purchase_cost' => 9,
            'selling_price' => 15,
            'stock_quantity' => 8,
            'low_stock_threshold' => 2,
            'is_active' => true,
        ]);

        return [$product, $variant];
    }

    private function seedOrder(
        User $customer,
        Product $product,
        ProductVariant $variant,
        string $status,
        int $quantity,
        float $price,
        string $paymentMethod,
        string $createdAt,
        array $options = []
    ): Order {
        $orderDiscount = (float) ($options['order_discount'] ?? 0);
        $subtotal = $quantity * $price;
        $order = Order::create([
            'user_id' => $customer->id,
            'customer_name' => $customer->name,
            'customer_phone' => '012345678',
            'customer_email' => $customer->email,
            'payment_method' => $paymentMethod,
            'subtotal_amount' => $subtotal,
            'discount_amount' => $orderDiscount,
            'total_amount' => max(0, $subtotal - $orderDiscount),
            'status' => $status,
            'created_at' => $createdAt,
            'updated_at' => $createdAt,
        ]);
        $order->forceFill([
            'created_at' => $createdAt,
            'updated_at' => $createdAt,
        ])->save();

        OrderItem::create([
            'order_id' => $order->id,
            'product_id' => $product->id,
            'product_variant_id' => $variant->id,
            'product_name' => $product->name,
            'product_code' => $product->product_code,
            'quantity' => $quantity,
            'price' => $price,
            'original_unit_price' => ($options['legacy_snapshot'] ?? false) ? null : ($options['original_unit_price'] ?? $price),
            'line_discount_amount' => $options['line_discount_amount'] ?? 0,
        ]);

        return $order;
    }

    private function seedStockMovement(array $attributes): StockMovement
    {
        $createdAt = $attributes['created_at'] ?? null;
        $updatedAt = $attributes['updated_at'] ?? $createdAt;
        unset($attributes['created_at'], $attributes['updated_at']);

        $movement = StockMovement::create($attributes);

        if ($createdAt) {
            $movement->forceFill([
                'created_at' => $createdAt,
                'updated_at' => $updatedAt,
            ])->save();
        }

        return $movement;
    }
}
