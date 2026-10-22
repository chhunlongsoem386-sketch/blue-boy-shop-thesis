<?php

namespace Tests\Feature;

use App\Models\Category;
use App\Models\Product;
use App\Models\ProductImage;
use App\Models\User;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\Schema;
use Illuminate\Support\Facades\Storage;
use Laravel\Sanctum\Sanctum;
use Tests\TestCase;

class ProductGalleryUpdateTest extends TestCase
{
    protected function setUp(): void
    {
        parent::setUp();

        foreach (['activity_logs', 'product_images', 'product_variants', 'products', 'categories', 'users'] as $table) {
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
    }

    public function test_product_update_appends_new_gallery_images_without_removing_existing_images(): void
    {
        Storage::fake('public');

        $admin = User::create([
            'name' => 'Admin Tester',
            'email' => 'admin-gallery@example.test',
            'password' => 'password',
            'role' => 'admin',
        ]);
        $category = Category::create(['name' => 'Shoes']);
        $product = Product::create([
            'category_id' => $category->id,
            'name' => 'Milton Black Loafers',
            'selling_price' => 39,
            'stock' => 12,
            'is_active' => true,
        ]);

        ProductImage::create([
            'product_id' => $product->id,
            'image_path' => 'products/main.jpg',
            'image_type' => 'main',
            'sort_order' => 0,
        ]);
        ProductImage::create([
            'product_id' => $product->id,
            'image_path' => 'products/gallery/a.jpg',
            'image_type' => 'gallery',
        ]);
        ProductImage::create([
            'product_id' => $product->id,
            'image_path' => 'products/gallery/b.jpg',
            'image_type' => 'gallery',
        ]);

        Sanctum::actingAs($admin);

        $response = $this->put("/api/products/{$product->id}", [
            'category_id' => $category->id,
            'name' => $product->name,
            'selling_price' => 39,
            'stock' => 12,
            'is_active' => true,
            'gallery' => [
                UploadedFile::fake()->image('c.jpg'),
                UploadedFile::fake()->image('d.jpg'),
            ],
        ]);

        $response->assertOk();

        $this->assertDatabaseCount('product_images', 5);
        $this->assertDatabaseHas('product_images', [
            'product_id' => $product->id,
            'image_path' => 'products/gallery/a.jpg',
        ]);
        $this->assertDatabaseHas('product_images', [
            'product_id' => $product->id,
            'image_path' => 'products/gallery/b.jpg',
        ]);

        $gallery = $response->json('data.gallery');

        $this->assertCount(4, $gallery);
        $this->assertSame(
            2,
            collect($gallery)
                ->pluck('image_path')
                ->filter()
                ->filter(fn ($path) => str_starts_with($path, 'products/gallery/'))
                ->reject(fn ($path) => in_array($path, ['products/gallery/a.jpg', 'products/gallery/b.jpg'], true))
                ->count()
        );
    }

    public function test_product_creation_stores_media_in_normalized_product_images(): void
    {
        Storage::fake('public');

        $admin = User::create([
            'name' => 'Admin Tester',
            'email' => 'admin-media-create@example.test',
            'password' => 'password',
            'role' => 'admin',
        ]);
        $category = Category::create(['name' => 'Shirts']);

        Sanctum::actingAs($admin);

        $response = $this->post('/api/products', [
            'category_id' => $category->id,
            'name' => 'Blue Shirt',
            'selling_price' => 20,
            'stock' => 0,
            'main_image' => UploadedFile::fake()->image('main.jpg'),
            'detail_images' => [
                UploadedFile::fake()->image('detail-1.jpg'),
                UploadedFile::fake()->image('detail-2.jpg'),
            ],
            'gallery' => [
                UploadedFile::fake()->image('gallery-1.jpg'),
            ],
            'is_active' => true,
        ]);

        $response->assertCreated();

        $product = Product::where('name', 'Blue Shirt')->firstOrFail();

        $this->assertDatabaseHas('product_images', [
            'product_id' => $product->id,
            'image_type' => 'main',
            'sort_order' => 0,
        ]);
        $this->assertSame(2, ProductImage::where('product_id', $product->id)->where('image_type', 'detail')->count());
        $this->assertSame(1, ProductImage::where('product_id', $product->id)->where('image_type', 'gallery')->count());
        $this->assertNotNull($response->json('data.image_url'));
        $this->assertNotNull($response->json('data.detail_image_1_url'));
        $this->assertCount(1, $response->json('data.gallery'));
    }

    public function test_product_update_replaces_normalized_main_and_detail_images(): void
    {
        Storage::fake('public');

        $admin = User::create([
            'name' => 'Admin Tester',
            'email' => 'admin-media-update@example.test',
            'password' => 'password',
            'role' => 'admin',
        ]);
        $category = Category::create(['name' => 'Caps']);
        $product = Product::create([
            'category_id' => $category->id,
            'name' => 'Blue Cap',
            'selling_price' => 12,
            'stock' => 9,
            'is_active' => true,
        ]);

        ProductImage::create([
            'product_id' => $product->id,
            'image_path' => 'products/old-main.jpg',
            'image_type' => 'main',
            'sort_order' => 0,
        ]);
        ProductImage::create([
            'product_id' => $product->id,
            'image_path' => 'products/details/old-detail.jpg',
            'image_type' => 'detail',
            'sort_order' => 1,
        ]);

        Sanctum::actingAs($admin);

        $response = $this->put("/api/products/{$product->id}", [
            'category_id' => $category->id,
            'name' => $product->name,
            'selling_price' => 12,
            'stock' => 9,
            'main_image' => UploadedFile::fake()->image('new-main.jpg'),
            'detail_images' => [
                UploadedFile::fake()->image('new-detail.jpg'),
            ],
            'is_active' => true,
        ]);

        $response->assertOk();
        $this->assertDatabaseCount('product_images', 2);
        $this->assertStringNotContainsString('old-main.jpg', $response->json('data.image_url'));
        $this->assertStringNotContainsString('old-detail.jpg', $response->json('data.detail_image_1_url'));
        $this->assertStringContainsString('products/', $response->json('data.image_url'));
        $this->assertStringContainsString('products/details/', $response->json('data.detail_image_1_url'));
    }

    public function test_product_response_uses_normalized_media_for_compatible_urls(): void
    {
        $category = Category::create(['name' => 'Caps']);
        $product = Product::create([
            'category_id' => $category->id,
            'name' => 'Blue Boy Cap',
            'selling_price' => 12,
            'stock' => 6,
            'is_active' => true,
        ]);

        ProductImage::create([
            'product_id' => $product->id,
            'image_path' => 'products/normalized-main.jpg',
            'image_type' => 'main',
            'sort_order' => 0,
            'alt_text' => $product->name,
        ]);
        ProductImage::create([
            'product_id' => $product->id,
            'image_path' => 'products/details/normalized-detail.jpg',
            'image_type' => 'detail',
            'sort_order' => 1,
            'alt_text' => $product->name,
        ]);
        ProductImage::create([
            'product_id' => $product->id,
            'image_path' => 'products/gallery/normalized-gallery.jpg',
            'image_type' => 'gallery',
            'sort_order' => 2,
            'alt_text' => $product->name,
        ]);

        $response = $this->getJson("/api/products/{$product->id}");

        $response->assertOk();
        $this->assertStringContainsString('products/normalized-main.jpg', $response->json('image_url'));
        $this->assertStringContainsString('products/details/normalized-detail.jpg', $response->json('detail_image_1_url'));
        $this->assertCount(1, $response->json('gallery'));
        $this->assertSame('products/gallery/normalized-gallery.jpg', $response->json('gallery.0.image_path'));
    }
}
