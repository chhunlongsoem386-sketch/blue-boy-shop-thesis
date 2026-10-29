<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\ActivityLog;
use App\Models\Product;
use App\Models\ProductVariant;
use App\Models\ProductImage;
use App\Models\StockMovement;
use App\Services\ProductStockService;
use Illuminate\Http\Request;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Storage;
use Illuminate\Validation\ValidationException;

class ProductController extends Controller
{
    private const VARIANT_FIELDS = [
        'id',
        'variant_sku',
        'color',
        'size',
        'size_type',
        'purchase_cost',
        'selling_price',
        'original_price',
        'stock_quantity',
        'low_stock_threshold',
        'is_active',
        'sort_order',
    ];

    private function productCodeFrom(Request $request): ?string
    {
        return $request->filled('product_code') ? $request->input('product_code') : null;
    }

    private function sellingPriceFrom(Request $request): float
    {
        return max(0, (float) $request->input('selling_price'));
    }

    private function validateOriginalPrice(Request $request): void
    {
        if (
            $request->filled('original_price') &&
            (float) $request->input('original_price') < $this->sellingPriceFrom($request)
        ) {
            throw ValidationException::withMessages([
                'original_price' => 'The original price must be greater than or equal to the selling price.',
            ]);
        }
    }

    public function __construct(private ProductStockService $productStockService)
    {
    }

    private function actorLabel(Request $request): string
    {
        $user = $request->user();

        if (!$user) {
            return 'System';
        }

        $name = $user->name ? "{$user->name} " : '';

        return trim("{$name}<{$user->email}> (#{$user->id}, {$user->role})");
    }

    private function logAdminAction(Request $request, string $action, string $description): void
    {
        ActivityLog::create([
            'admin_id' => $request->user()?->id,
            'target_user_id' => null,
            'action' => $action,
            'description' => $description,
        ]);
    }

    private function recordStockMovement(
        Request $request,
        Product $product,
        string $type,
        int $quantityChange,
        int $stockBefore,
        int $stockAfter,
        ?string $note = null,
        ?ProductVariant $variant = null
    ): void {
        StockMovement::create([
            'product_id' => $product->id,
            'product_variant_id' => $variant?->id,
            'user_id' => $request->user()?->id,
            'order_id' => null,
            'type' => $type,
            'quantity_change' => $quantityChange,
            'stock_before' => $stockBefore,
            'stock_after' => $stockAfter,
            'purchase_cost' => $variant?->purchase_cost ?? $product->purchase_cost,
            'note' => $note,
        ]);
    }

    private function appendMediaUrls(Product $product): Product
    {
        $product->loadMissing(['images', 'variants']);

        $mediaImages = $product->images
            ->sortBy(fn ($img) => sprintf('%010d-%010d', $img->sort_order ?? 0, $img->id ?? 0))
            ->values();

        $mainImage = $mediaImages->first(fn ($img) => $img->image_type === 'main');
        $mainImagePath = $this->productImagePath($mainImage);

        $product->image_url = $mainImagePath
            ? $this->storageUrl($mainImagePath)
            : null;

        $detailImages = $mediaImages
            ->filter(fn ($img) => $img->image_type === 'detail')
            ->values();

        foreach (['detail_image_1', 'detail_image_2', 'detail_image_3'] as $index => $field) {
            $detailImagePath = $this->productImagePath($detailImages->get($index));

            $product->{$field . '_url'} = $detailImagePath
                ? $this->storageUrl($detailImagePath)
                : null;
        }

        $product->video_url = $product->video
            ? $this->storageUrl($product->video)
            : null;

        $product->gallery = $mediaImages
            ->filter(fn ($img) => ($img->image_type ?: 'gallery') === 'gallery')
            ->values()
            ->map(fn ($img) => $this->productImagePayload($img));

        $product->variants = $product->variants
            ->sortBy('sort_order')
            ->values()
            ->map(fn ($variant) => collect($variant)->only(self::VARIANT_FIELDS)->all());

        return $product;
    }

    private function productImagePath(?ProductImage $image): ?string
    {
        return $image?->image_path;
    }

    private function storageUrl(string $path): string
    {
        return '/storage/' . ltrim($path, '/');
    }

    private function productImagePayload(ProductImage $image): array
    {
        $path = $this->productImagePath($image);

        return [
            'id' => $image->id,
            'image_path' => $path,
            'image_type' => $image->image_type ?: 'gallery',
            'sort_order' => $image->sort_order ?? 0,
            'alt_text' => $image->alt_text,
            'image_url' => $path ? $this->storageUrl($path) : null,
        ];
    }

    private function storeProductImageFile(
        Product $product,
        UploadedFile $file,
        string $imageType,
        int $sortOrder,
        string $directory
    ): ProductImage {
        $path = $file->store($directory, 'public');
        $existingImage = $product->images()
            ->where('image_type', $imageType)
            ->where('sort_order', $sortOrder)
            ->first();

        if ($existingImage) {
            $oldPath = $this->productImagePath($existingImage);

            if ($oldPath && $oldPath !== $path && Storage::disk('public')->exists($oldPath)) {
                Storage::disk('public')->delete($oldPath);
            }

            $existingImage->update([
                'image_path' => $path,
                'alt_text' => $product->name,
            ]);

            return $existingImage;
        }

        return ProductImage::create([
            'product_id' => $product->id,
            'image_path' => $path,
            'image_type' => $imageType,
            'sort_order' => $sortOrder,
            'alt_text' => $product->name,
        ]);
    }

    private function storeUploadedProductMedia(Request $request, Product $product): void
    {
        if ($request->hasFile('main_image')) {
            $this->storeProductImageFile($product, $request->file('main_image'), 'main', 0, 'products');
        }

        foreach ((array) $request->file('detail_images', []) as $index => $detailImage) {
            if ($detailImage instanceof UploadedFile) {
                $this->storeProductImageFile($product, $detailImage, 'detail', ((int) $index) + 1, 'products/details');
            }
        }

        foreach ((array) $request->file('gallery', []) as $galleryImage) {
            if ($galleryImage instanceof UploadedFile) {
                $sortOrder = ((int) $product->images()->max('sort_order')) + 1;
                $this->storeProductImageFile($product, $galleryImage, 'gallery', $sortOrder, 'products/gallery');
            }
        }
    }

    private function replaceStoredFile(Request $request, Product $product, string $field, string $directory): ?string
    {
        $currentPath = $product->{$field};

        if (!$request->hasFile($field)) {
            return $currentPath;
        }

        if ($currentPath && Storage::disk('public')->exists($currentPath)) {
            Storage::disk('public')->delete($currentPath);
        }

        return $request->file($field)->store($directory, 'public');
    }

    public function index()
    {
        $products = Product::with(['category', 'images', 'variants'])->latest()->get();

        $products->transform(function ($product) {
            return $this->appendMediaUrls($product);
        });

        return response()->json($products);
    }

    public function bestSellers()
    {
        $rankedSales = DB::table('order_items')
            ->join('orders', 'orders.id', '=', 'order_items.order_id')
            ->join('products', 'products.id', '=', 'order_items.product_id')
            ->where('orders.order_type', 'online')
            ->where('orders.status', 'completed')
            ->where('products.is_active', true)
            ->whereNull('products.deleted_at')
            ->select(
                'products.id as product_id',
                'products.created_at',
                DB::raw('SUM(order_items.quantity) as sold_quantity')
            )
            ->groupBy('products.id', 'products.created_at')
            ->havingRaw('SUM(order_items.quantity) > 0')
            ->orderByDesc('sold_quantity')
            ->orderByDesc('products.created_at')
            ->orderByDesc('products.id')
            ->limit(6)
            ->get();

        if ($rankedSales->isEmpty()) {
            return response()->json([]);
        }

        $productsById = Product::with(['category', 'images', 'variants'])
            ->whereIn('id', $rankedSales->pluck('product_id'))
            ->get()
            ->keyBy('id');

        $products = $rankedSales
            ->map(fn ($sale) => $productsById->get($sale->product_id))
            ->filter()
            ->map(fn (Product $product) => $this->appendMediaUrls($product))
            ->values();

        return response()->json($products);
    }

    public function store(Request $request)
    {
        $request->validate([
            'category_id' => 'required|exists:categories,id',
            'name' => 'required|string|max:255',
            'description' => 'nullable|string',
            'overview' => 'nullable|string',
            'product_code' => 'nullable|string|max:255',
            'selling_price' => 'required|numeric|min:0',
            'original_price' => 'nullable|numeric|min:0',
            'purchase_cost' => 'nullable|numeric|min:0',
            'stock' => 'required|integer|min:0',
            'main_image' => 'required|image|mimes:jpg,jpeg,png,webp|max:2048',
            'detail_images' => 'nullable|array|max:3',
            'detail_images.*' => 'nullable|image|mimes:jpg,jpeg,png,webp|max:2048',
            'video' => 'nullable|file|mimes:mp4,mov,webm|max:20480',
            'gallery' => 'nullable|array',
            'gallery.*' => 'nullable|image|mimes:jpg,jpeg,png,webp|max:2048',
                'is_active' => 'nullable|boolean',
            ]);

        $this->validateOriginalPrice($request);

        $videoPath = null;

        if ($request->hasFile('video')) {
            $videoPath = $request->file('video')->store('products/videos', 'public');
        }

        $product = DB::transaction(function () use (
            $request,
            $videoPath
        ) {
            $productCode = $this->productCodeFrom($request);
            $sellingPrice = $this->sellingPriceFrom($request);

            $product = Product::create([
                'category_id' => $request->category_id,
                'name' => $request->name,
                'product_code' => $productCode,
                'description' => $request->description,
                'overview' => $request->overview,
                'selling_price' => $sellingPrice,
                'original_price' => $request->filled('original_price')
                    ? max(0, (float) $request->original_price)
                    : null,
                'purchase_cost' => $request->filled('purchase_cost')
                    ? max(0, (float) $request->purchase_cost)
                    : null,
                'stock' => max(0, (int) $request->stock),
                'video' => $videoPath,
                'is_active' => $request->boolean('is_active', true),
            ]);

            $this->storeUploadedProductMedia($request, $product);

            $initialStock = (int) $product->stock;

            if ($initialStock > 0) {
                $this->recordStockMovement(
                    $request,
                    $product,
                    'initial_stock',
                    $initialStock,
                    0,
                    $initialStock,
                    "Initial stock recorded for product #{$product->id}: {$product->name}"
                );
            }

            $this->logAdminAction(
                $request,
                'create_product',
                $this->actorLabel($request) . " created product #{$product->id}: {$product->name} (stock: {$product->stock}, price: $" . number_format((float) $product->selling_price, 2) . ")"
            );

            $product->load(['category', 'images', 'variants']);
            $this->appendMediaUrls($product);

            return $product;
        });

        return response()->json([
            'message' => 'Product created successfully',
            'data' => $product,
        ], 201);
    }

    public function show(string $id)
    {
        $product = Product::with(['category', 'images', 'variants'])
            ->where('is_active', true)
            ->findOrFail($id);

        $this->appendMediaUrls($product);

        return response()->json($product);
    }

    public function showForAdmin(string $id)
    {
        $product = Product::with(['category', 'images', 'variants'])->findOrFail($id);

        $this->appendMediaUrls($product);

        return response()->json($product);
    }

    public function update(Request $request, string $id)
    {
        $product = Product::with(['images', 'variants'])->findOrFail($id);
        $oldName = $product->name;
        $oldStock = $product->stock;
        $oldPrice = $product->selling_price;

        $request->validate([
            'category_id' => 'required|exists:categories,id',
            'name' => 'required|string|max:255',
            'description' => 'nullable|string',
            'overview' => 'nullable|string',
            'product_code' => 'nullable|string|max:255',
            'selling_price' => 'required|numeric|min:0',
            'original_price' => 'nullable|numeric|min:0',
            'purchase_cost' => 'nullable|numeric|min:0',
            'stock' => 'required|integer|min:0',
            'main_image' => 'nullable|image|mimes:jpg,jpeg,png,webp|max:2048',
            'detail_images' => 'nullable|array|max:3',
            'detail_images.*' => 'nullable|image|mimes:jpg,jpeg,png,webp|max:2048',
            'video' => 'nullable|file|mimes:mp4,mov,webm|max:20480',
            'gallery' => 'nullable|array',
            'gallery.*' => 'nullable|image|mimes:jpg,jpeg,png,webp|max:2048',
            'is_active' => 'nullable|boolean',
        ]);

        $this->validateOriginalPrice($request);

        $videoPath = $product->video;

        $videoPath = $this->replaceStoredFile($request, $product, 'video', 'products/videos');

        $productCode = $this->productCodeFrom($request);
        $sellingPrice = $this->sellingPriceFrom($request);

        $product->update([
            'category_id' => $request->category_id,
            'name' => $request->name,
            'product_code' => $productCode,
            'description' => $request->description,
            'overview' => $request->overview,
            'selling_price' => $sellingPrice,
            'original_price' => $request->filled('original_price')
                ? max(0, (float) $request->original_price)
                : null,
            'purchase_cost' => $request->filled('purchase_cost')
                ? max(0, (float) $request->purchase_cost)
                : null,
            'stock' => max(0, (int) $request->stock),
            'video' => $videoPath,
            'is_active' => $request->boolean('is_active', $product->is_active),
        ]);

        $this->storeUploadedProductMedia($request, $product);

        $product->load(['category', 'images', 'variants']);
        $this->appendMediaUrls($product);

        $this->logAdminAction(
            $request,
            'update_product',
            $this->actorLabel($request) . " updated product #{$product->id}: {$oldName} -> {$product->name} (stock: {$oldStock} -> {$product->stock}, price: $" . number_format((float) $oldPrice, 2) . " -> $" . number_format((float) $product->selling_price, 2) . ")"
        );

        return response()->json([
            'message' => 'Product updated successfully',
            'data' => $product,
        ]);
    }

    public function destroy(string $id)
    {
        $product = Product::findOrFail($id);
        $productName = $product->name;
        $product->delete();

        $this->logAdminAction(
            request(),
            'delete_product',
            $this->actorLabel(request()) . " soft deleted product #{$product->id}: {$productName}"
        );

        return response()->json([
            'message' => 'Product soft deleted successfully',
        ]);
    }

    public function trash()
    {
        $products = Product::onlyTrashed()->with(['category', 'images'])->latest()->get();

        $products->transform(function ($product) {
            return $this->appendMediaUrls($product);
        });

        return response()->json($products);
    }

    public function restore(string $id)
    {
        $product = Product::onlyTrashed()->findOrFail($id);
        $product->restore();

        $this->logAdminAction(
            request(),
            'restore_product',
            $this->actorLabel(request()) . " restored product #{$product->id}: {$product->name}"
        );

        return response()->json([
            'message' => 'Product restored successfully',
        ]);
    }

    public function forceDelete(string $id)
    {
        $product = Product::with('images')->onlyTrashed()->findOrFail($id);
        $productId = $product->id;
        $productName = $product->name;

        foreach (['video'] as $field) {
            if ($product->{$field} && Storage::disk('public')->exists($product->{$field})) {
                Storage::disk('public')->delete($product->{$field});
            }
        }

        foreach ($product->images as $galleryImage) {
            $galleryPath = $galleryImage->image_path;

            if ($galleryPath && Storage::disk('public')->exists($galleryPath)) {
                Storage::disk('public')->delete($galleryPath);
            }
            $galleryImage->delete();
        }

        $product->forceDelete();

        $this->logAdminAction(
            request(),
            'force_delete_product',
            $this->actorLabel(request()) . " permanently deleted product #{$productId}: {$productName}"
        );

        return response()->json([
            'message' => 'Product permanently deleted successfully',
        ]);
    }

    public function toggleActive(string $id)
    {
        $product = Product::findOrFail($id);
        $oldStatus = $product->is_active ? 'active' : 'hidden';

        $product->is_active = !$product->is_active;
        $product->save();

        $newStatus = $product->is_active ? 'active' : 'hidden';

        $this->logAdminAction(
            request(),
            'toggle_product_visibility',
            $this->actorLabel(request()) . " changed product visibility #{$product->id}: {$product->name} ({$oldStatus} -> {$newStatus})"
        );

        return response()->json([
            'message' => 'Product visibility updated',
            'product' => $product,
        ]);
    }

    public function addStock(Request $request, string $id)
    {
        $request->validate([
            'quantity' => 'required|integer|min:1',
            'product_variant_id' => 'nullable|integer|exists:product_variants,id',
            'reason' => 'nullable|string|max:500',
        ]);

        $product = DB::transaction(function () use ($request, $id) {
            $quantity = (int) $request->quantity;
            $remark = trim((string) $request->input('reason', ''));
            $product = Product::whereKey($id)->lockForUpdate()->firstOrFail();
            $variantId = $request->input('product_variant_id');

            if ($variantId) {
                $variant = ProductVariant::whereKey($variantId)->lockForUpdate()->firstOrFail();

                if ((int) $variant->product_id !== (int) $product->id) {
                    abort(response()->json([
                        'message' => 'Selected variant does not belong to this product',
                    ], 422));
                }

                if (! $variant->is_active) {
                    abort(response()->json([
                        'message' => 'Selected variant is not available',
                    ], 422));
                }

                $oldVariantStock = (int) $variant->stock_quantity;
                $variant->stock_quantity = $oldVariantStock + $quantity;
                $variant->save();

                $this->productStockService->syncProductStockFromActiveVariants($product);
                $product->refresh();

                $this->recordStockMovement(
                    $request,
                    $product,
                    'add_stock',
                    $quantity,
                    $oldVariantStock,
                    (int) $variant->stock_quantity,
                    $remark !== ''
                        ? $remark
                        : "Added {$quantity} stock to variant #{$variant->id} for product #{$product->id}: {$product->name}",
                    $variant
                );

                $this->logAdminAction(
                    $request,
                    'add_product_stock',
                    $this->actorLabel($request) . " added {$quantity} stock to variant #{$variant->id} for product #{$product->id}: {$product->name} ({$oldVariantStock} -> {$variant->stock_quantity})"
                );

                return $product;
            }

            if ($this->productStockService->hasVariants($product)) {
                abort(response()->json([
                    'message' => 'Please choose a product variant before adding stock',
                ], 422));
            }

            $oldStock = (int) $product->stock;

            $product->increment('stock', $quantity);
            $product->refresh();

            $this->recordStockMovement(
                $request,
                $product,
                'add_stock',
                $quantity,
                $oldStock,
                (int) $product->stock,
                $remark !== ''
                    ? $remark
                    : "Added {$quantity} stock to product #{$product->id}: {$product->name}"
            );

            $this->logAdminAction(
                $request,
                'add_product_stock',
                $this->actorLabel($request) . " added {$quantity} stock to product #{$product->id}: {$product->name} ({$oldStock} -> {$product->stock})"
            );

            return $product;
        });

        return response()->json([
            'message' => 'Stock added successfully',
            'stock' => $product->stock,
        ]);
    }

    public function adjustStock(Request $request, string $id)
    {
        $request->validate([
            'action' => 'required|in:decrease',
            'quantity' => 'required|integer|min:1',
            'product_variant_id' => 'nullable|integer|exists:product_variants,id',
            'reason' => 'required|string|max:500',
        ]);

        if (trim((string) $request->input('reason')) === '') {
            throw ValidationException::withMessages([
                'reason' => 'Reason is required for manual stock adjustment.',
            ]);
        }

        $product = DB::transaction(function () use ($request, $id) {
            $quantity = (int) $request->quantity;
            $reason = trim((string) $request->input('reason'));
            $product = Product::whereKey($id)->lockForUpdate()->firstOrFail();
            $variantId = $request->input('product_variant_id');

            if ($variantId) {
                $variant = ProductVariant::whereKey($variantId)->lockForUpdate()->firstOrFail();

                if ((int) $variant->product_id !== (int) $product->id) {
                    abort(response()->json([
                        'message' => 'Selected variant does not belong to this product',
                    ], 422));
                }

                if (! $variant->is_active) {
                    abort(response()->json([
                        'message' => 'Selected variant is not available',
                    ], 422));
                }

                $oldVariantStock = (int) $variant->stock_quantity;

                if ($quantity > $oldVariantStock) {
                    abort(response()->json([
                        'message' => 'Cannot decrease stock below zero',
                    ], 422));
                }

                $variant->stock_quantity = $oldVariantStock - $quantity;
                $variant->save();

                $this->productStockService->syncProductStockFromActiveVariants($product);
                $product->refresh();

                $this->recordStockMovement(
                    $request,
                    $product,
                    'manual_adjustment',
                    -$quantity,
                    $oldVariantStock,
                    (int) $variant->stock_quantity,
                    $reason,
                    $variant
                );

                $this->logAdminAction(
                    $request,
                    'adjust_product_stock',
                    $this->actorLabel($request) . " decreased {$quantity} stock from variant #{$variant->id} for product #{$product->id}: {$product->name} ({$oldVariantStock} -> {$variant->stock_quantity}). Reason: {$reason}"
                );

                return $product;
            }

            if ($this->productStockService->hasVariants($product)) {
                abort(response()->json([
                    'message' => 'Please choose a product variant before adjusting stock',
                ], 422));
            }

            $oldStock = (int) $product->stock;

            if ($quantity > $oldStock) {
                abort(response()->json([
                    'message' => 'Cannot decrease stock below zero',
                ], 422));
            }

            $product->stock = $oldStock - $quantity;
            $product->save();
            $product->refresh();

            $this->recordStockMovement(
                $request,
                $product,
                'manual_adjustment',
                -$quantity,
                $oldStock,
                (int) $product->stock,
                $reason
            );

            $this->logAdminAction(
                $request,
                'adjust_product_stock',
                $this->actorLabel($request) . " decreased {$quantity} stock from product #{$product->id}: {$product->name} ({$oldStock} -> {$product->stock}). Reason: {$reason}"
            );

            return $product;
        });

        return response()->json([
            'message' => 'Stock adjusted successfully',
            'stock' => $product->stock,
        ]);
    }
}
