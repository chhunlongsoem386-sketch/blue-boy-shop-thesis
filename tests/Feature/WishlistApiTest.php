<?php

namespace Tests\Feature;

use App\Models\Product;
use App\Models\ProductImage;
use App\Models\User;
use App\Models\WishlistItem;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;
use Laravel\Sanctum\Sanctum;
use Tests\TestCase;

class WishlistApiTest extends TestCase
{
    protected function setUp(): void
    {
        parent::setUp();

        Schema::dropIfExists('wishlist_items');
        Schema::dropIfExists('product_images');
        Schema::dropIfExists('products');
        Schema::dropIfExists('users');

        Schema::create('users', function (Blueprint $table) {
            $table->id();
            $table->string('name');
            $table->string('email')->unique();
            $table->string('password');
            $table->string('role');
            $table->boolean('is_active')->default(true);
            $table->rememberToken();
            $table->timestamps();
        });
        Schema::create('products', function (Blueprint $table) {
            $table->id();
            $table->string('name');
            $table->string('product_code')->nullable();
            $table->decimal('selling_price', 10, 2)->nullable();
            $table->decimal('original_price', 10, 2)->nullable();
            $table->decimal('purchase_cost', 10, 2)->nullable();
            $table->integer('stock')->default(0);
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

        $migration = require database_path('migrations/2026_10_30_000000_create_wishlist_items_table.php');
        $migration->up();
    }

    protected function tearDown(): void
    {
        Schema::dropIfExists('wishlist_items');
        Schema::dropIfExists('product_images');
        Schema::dropIfExists('products');
        Schema::dropIfExists('users');

        parent::tearDown();
    }

    private function customer(string $email = 'customer@example.test'): User
    {
        return User::create([
            'name' => 'Wishlist Customer',
            'email' => $email,
            'password' => 'password',
            'role' => 'customer',
        ]);
    }

    private function product(array $attributes = []): Product
    {
        return Product::create(array_merge([
            'name' => 'Wishlist Shirt',
            'product_code' => 'BBS-WS-001',
            'selling_price' => 22,
            'original_price' => 30,
            'purchase_cost' => 10,
            'stock' => 4,
            'is_active' => true,
        ], $attributes));
    }

    public function test_authenticated_customer_can_add_and_retrieve_their_wishlist_product_payload(): void
    {
        $user = $this->customer();
        $product = $this->product();
        ProductImage::create([
            'product_id' => $product->id,
            'image_path' => 'products/wishlist-shirt.png',
            'image_type' => 'main',
            'sort_order' => 0,
        ]);
        Sanctum::actingAs($user);

        $this->postJson('/api/me/wishlist/'.$product->id)
            ->assertCreated()
            ->assertJsonPath('saved', true);

        $this->getJson('/api/me/wishlist')
            ->assertOk()
            ->assertJsonCount(1)
            ->assertJsonPath('0.id', $product->id)
            ->assertJsonPath('0.name', 'Wishlist Shirt')
            ->assertJsonPath('0.product_code', 'BBS-WS-001')
            ->assertJsonPath('0.selling_price', '22.00')
            ->assertJsonPath('0.original_price', 30)
            ->assertJsonPath('0.stock', 4)
            ->assertJsonPath('0.is_active', true)
            ->assertJsonPath('0.image_url', '/storage/products/wishlist-shirt.png')
            ->assertJsonMissingPath('0.purchase_cost');
    }

    public function test_repeated_add_is_idempotent_and_unique_per_customer_product(): void
    {
        $user = $this->customer();
        $product = $this->product();
        Sanctum::actingAs($user);

        $this->postJson('/api/me/wishlist/'.$product->id)->assertCreated();
        $this->postJson('/api/me/wishlist/'.$product->id)->assertOk()->assertJsonPath('saved', true);

        $this->assertSame(1, WishlistItem::query()->where('user_id', $user->id)->where('product_id', $product->id)->count());
    }

    public function test_customer_can_remove_a_wishlist_product_idempotently(): void
    {
        $user = $this->customer();
        $product = $this->product();
        Sanctum::actingAs($user);
        $this->postJson('/api/me/wishlist/'.$product->id)->assertCreated();

        $this->deleteJson('/api/me/wishlist/'.$product->id)->assertNoContent();
        $this->deleteJson('/api/me/wishlist/'.$product->id)->assertNoContent();
        $this->getJson('/api/me/wishlist')->assertOk()->assertExactJson([]);
    }

    public function test_customer_cannot_read_or_remove_another_customers_wishlist(): void
    {
        $owner = $this->customer();
        $other = $this->customer('other@example.test');
        $product = $this->product();

        Sanctum::actingAs($owner);
        $this->postJson('/api/me/wishlist/'.$product->id)->assertCreated();

        Sanctum::actingAs($other);
        $this->getJson('/api/me/wishlist')->assertOk()->assertExactJson([]);
        $this->deleteJson('/api/me/wishlist/'.$product->id)->assertNoContent();

        Sanctum::actingAs($owner);
        $this->getJson('/api/me/wishlist')->assertOk()->assertJsonCount(1);
    }

    public function test_guests_cannot_use_wishlist_endpoints(): void
    {
        $product = $this->product();

        $this->getJson('/api/me/wishlist')->assertUnauthorized();
        $this->postJson('/api/me/wishlist/'.$product->id)->assertUnauthorized();
        $this->deleteJson('/api/me/wishlist/'.$product->id)->assertUnauthorized();
    }

    public function test_only_active_non_deleted_products_are_added_or_returned(): void
    {
        $user = $this->customer();
        $activeProduct = $this->product();
        $inactiveProduct = $this->product(['name' => 'Inactive', 'is_active' => false]);
        $deletedProduct = $this->product(['name' => 'Deleted']);
        Sanctum::actingAs($user);

        $this->postJson('/api/me/wishlist/'.$inactiveProduct->id)->assertNotFound();
        $this->postJson('/api/me/wishlist/'.$activeProduct->id)->assertCreated();
        $this->postJson('/api/me/wishlist/'.$deletedProduct->id)->assertCreated();
        $deletedProduct->delete();
        $activeProduct->update(['is_active' => false]);

        $this->getJson('/api/me/wishlist')->assertOk()->assertExactJson([]);
        $this->deleteJson('/api/me/wishlist/'.$deletedProduct->id)->assertNoContent();
    }

    public function test_admin_and_staff_accounts_are_forbidden(): void
    {
        foreach ([['admin', 'admin@example.test'], ['staff', 'staff@example.test']] as [$role, $email]) {
            $user = User::create([
                'name' => ucfirst($role),
                'email' => $email,
                'password' => 'password',
                'role' => $role,
            ]);
            Sanctum::actingAs($user);

            $this->getJson('/api/me/wishlist')->assertForbidden();
            $this->postJson('/api/me/wishlist/'.$this->product()->id)->assertForbidden();
        }
    }
}
