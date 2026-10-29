<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\Product;
use App\Models\User;
use App\Models\WishlistItem;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;

class WishlistController extends Controller
{
    public function index(Request $request)
    {
        $user = $this->customer($request);

        $products = WishlistItem::query()
            ->where('user_id', $user->id)
            ->whereHas('product', fn ($query) => $query->where('is_active', true))
            ->with('product.images')
            ->orderByDesc('created_at')
            ->get()
            ->map(fn (WishlistItem $item) => $this->customerProductPayload($item->product))
            ->values();

        return response()->json($products);
    }

    public function store(Request $request, int $product)
    {
        $user = $this->customer($request);
        $visibleProduct = Product::query()
            ->where('is_active', true)
            ->findOrFail($product);

        $now = now();
        $inserted = DB::table('wishlist_items')->insertOrIgnore([
            'user_id' => $user->id,
            'product_id' => $visibleProduct->id,
            'created_at' => $now,
            'updated_at' => $now,
        ]);

        return response()->json(['saved' => true], $inserted ? 201 : 200);
    }

    public function destroy(Request $request, int $product)
    {
        $user = $this->customer($request);

        WishlistItem::query()
            ->where('user_id', $user->id)
            ->where('product_id', $product)
            ->delete();

        return response()->noContent();
    }

    private function customer(Request $request): User
    {
        $user = $request->user();
        abort_unless($user instanceof User && $user->role === 'customer', 403);

        return $user;
    }

    private function customerProductPayload(Product $product): array
    {
        $images = $product->images
            ->sortBy(fn ($image) => sprintf('%010d-%010d', $image->sort_order ?? 0, $image->id ?? 0));
        $mainImage = $images->first(fn ($image) => $image->image_type === 'main');
        $imagePath = $mainImage?->image_path;

        return [
            'id' => $product->id,
            'name' => $product->name,
            'product_code' => $product->product_code,
            'selling_price' => $product->selling_price,
            'original_price' => $product->original_price,
            'stock' => $product->stock,
            'is_active' => (bool) $product->is_active,
            'image_url' => $imagePath ? '/storage/'.ltrim($imagePath, '/') : null,
        ];
    }
}
