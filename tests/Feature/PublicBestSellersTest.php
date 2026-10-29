<?php

namespace Tests\Feature;

use App\Models\Order;
use App\Models\OrderItem;
use App\Models\Product;
use App\Models\ProductVariant;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;
use Tests\TestCase;

class PublicBestSellersTest extends TestCase
{
    protected function setUp(): void
    {
        parent::setUp();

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
            $table->foreignId('category_id')->nullable();
            $table->string('name');
            $table->string('product_code')->nullable();
            $table->text('description')->nullable();
            $table->text('overview')->nullable();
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
            $table->unsignedBigInteger('product_id');
            $table->string('image_path');
            $table->string('image_type')->nullable();
            $table->integer('sort_order')->default(0);
            $table->string('alt_text')->nullable();
            $table->timestamps();
        });

        Schema::create('product_variants', function (Blueprint $table) {
            $table->id();
            $table->unsignedBigInteger('product_id');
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

        Schema::create('orders', function (Blueprint $table) {
            $table->id();
            $table->string('order_type')->default('online');
            $table->string('status')->default('pending');
            $table->string('payment_method')->nullable();
            $table->timestamps();
        });

        Schema::create('order_items', function (Blueprint $table) {
            $table->id();
            $table->unsignedBigInteger('order_id');
            $table->unsignedBigInteger('product_id');
            $table->unsignedBigInteger('product_variant_id')->nullable();
            $table->string('product_name')->nullable();
            $table->string('product_code')->nullable();
            $table->integer('quantity');
            $table->decimal('price', 10, 2)->default(0);
            $table->timestamps();
        });
    }

    public function test_best_sellers_aggregate_variants_and_include_only_active_completed_online_sales(): void
    {
        $category = \App\Models\Category::create(['name' => 'Clothes']);
        $parent = $this->product('Variant parent', $category->id, '2026-10-01 00:00:00');
        $olderVariant = $this->variant($parent, 'PARENT-S');
        $newerVariant = $this->variant($parent, 'PARENT-M');
        $topSeller = $this->product('Top seller', $category->id, '2026-10-02 00:00:00');
        $inactive = $this->product('Inactive', $category->id, '2026-10-05 00:00:00', false);
        $deleted = $this->product('Deleted', $category->id, '2026-10-06 00:00:00');
        $deleted->delete();

        $this->orderItem('online', 'completed', $topSeller, 12);
        $this->orderItem('online', 'completed', $parent, 4, $olderVariant);
        $this->orderItem('online', 'completed', $parent, 5, $newerVariant);

        $this->orderItem('online', 'pending', $topSeller, 100);
        $this->orderItem('online', 'cancelled', $topSeller, 90);
        $this->orderItem('walk_in', 'completed', $inactive, 80);
        $this->orderItem('online', 'completed', $inactive, 70);
        $this->orderItem('online', 'completed', $deleted, 60);

        $this->getJson('/api/products/best-sellers')
            ->assertOk()
            ->assertJsonCount(2)
            ->assertJsonPath('0.id', $topSeller->id)
            ->assertJsonPath('1.id', $parent->id)
            ->assertJsonMissing(['name' => 'Inactive'])
            ->assertJsonMissing(['name' => 'Deleted']);
    }

    public function test_best_sellers_uses_newest_product_as_stable_tie_breaker_and_returns_at_most_six(): void
    {
        $category = \App\Models\Category::create(['name' => 'Clothes']);
        $products = collect(range(1, 8))->map(fn (int $index) => $this->product(
            "Seller {$index}",
            $category->id,
            sprintf('2026-10-%02d 00:00:00', $index)
        ));

        foreach ($products as $product) {
            $this->orderItem('online', 'completed', $product, 3);
        }

        $this->getJson('/api/products/best-sellers')
            ->assertOk()
            ->assertJsonCount(6)
            ->assertJsonPath('0.id', $products[7]->id)
            ->assertJsonPath('1.id', $products[6]->id)
            ->assertJsonPath('5.id', $products[2]->id);
    }

    public function test_best_sellers_is_empty_when_there_are_no_qualifying_sales(): void
    {
        $category = \App\Models\Category::create(['name' => 'Clothes']);
        $unsold = $this->product('Unsold', $category->id, '2026-10-01 00:00:00');

        $this->orderItem('online', 'pending', $unsold, 8);

        $this->getJson('/api/products/best-sellers')
            ->assertOk()
            ->assertExactJson([]);
    }

    private function product(string $name, int $categoryId, string $createdAt, bool $active = true): Product
    {
        return Product::create([
            'category_id' => $categoryId,
            'name' => $name,
            'product_code' => strtoupper(str_replace(' ', '-', $name)),
            'selling_price' => 20,
            'original_price' => 25,
            'is_active' => $active,
            'created_at' => $createdAt,
            'updated_at' => $createdAt,
        ]);
    }

    private function variant(Product $product, string $sku): ProductVariant
    {
        return ProductVariant::create([
            'product_id' => $product->id,
            'variant_sku' => $sku,
            'color' => 'Blue',
            'size' => 'M',
            'stock_quantity' => 10,
            'is_active' => true,
        ]);
    }

    private function orderItem(string $orderType, string $status, Product $product, int $quantity, ?ProductVariant $variant = null): OrderItem
    {
        $order = Order::create([
            'order_type' => $orderType,
            'status' => $status,
            'payment_method' => 'ABA',
        ]);

        return OrderItem::create([
            'order_id' => $order->id,
            'product_id' => $product->id,
            'product_variant_id' => $variant?->id,
            'product_name' => $product->name,
            'product_code' => $product->product_code,
            'quantity' => $quantity,
            'price' => 20,
        ]);
    }
}
