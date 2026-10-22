<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\Cart;
use App\Models\CartItem;
use App\Models\Product;
use App\Models\ProductVariant;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;

class CartController extends Controller
{
    private function getUserCart($userId)
    {
        return Cart::firstOrCreate([
            'user_id' => $userId,
        ]);
    }

    public function index(Request $request)
    {
        $cart = $this->getUserCart($request->user()->id);

        $items = CartItem::with(['product.category', 'product.images', 'variant'])
            ->where('cart_id', $cart->id)
            ->get();

        $this->appendProductImageUrls($items);

        return response()->json($items);
    }

    public function add(Request $request)
    {
        $request->validate([
            'product_id' => 'required|exists:products,id',
            'product_variant_id' => 'nullable|integer|exists:product_variants,id',
            'quantity' => 'nullable|integer|min:1',
            'options' => 'nullable|array',
            'options.color' => 'nullable|string|max:255',
            'options.size' => 'nullable|string|max:255',
        ]);

        $cart = $this->getUserCart($request->user()->id);
        $product = Product::findOrFail($request->product_id);
        $variant = $this->resolveVariant($request->input('product_variant_id'), $product);

        $quantity = (int) ($request->quantity ?? 1);
        $options = $this->normalizeOptions($request->input('options', []));

        if ($variant && $variant->stock_quantity < $quantity) {
            return response()->json([
                'message' => 'Not enough stock',
            ], 400);
        }

        if (!$variant && $product->stock < $quantity) {
            return response()->json([
                'message' => 'Not enough stock',
            ], 400);
        }

        $cartItem = CartItem::where('cart_id', $cart->id)
            ->where('product_id', $product->id)
            ->where('product_variant_id', $variant?->id)
            ->where('selected_color', $options['selected_color'])
            ->where('selected_size', $options['selected_size'])
            ->first();

        if ($cartItem) {
            if ($variant && $cartItem->quantity + $quantity > $variant->stock_quantity) {
                return response()->json([
                    'message' => 'Cannot add more than available stock',
                ], 400);
            }

            if (!$variant && $cartItem->quantity + $quantity > $product->stock) {
                return response()->json([
                    'message' => 'Cannot add more than available stock',
                ], 400);
            }

            $cartItem->quantity += $quantity;
            $cartItem->save();
        } else {
            $cartItem = CartItem::create([
                'cart_id' => $cart->id,
                'product_id' => $product->id,
                'product_variant_id' => $variant?->id,
                'quantity' => $quantity,
                ...$options,
            ]);
        }

        return response()->json([
            'message' => 'Added to cart',
            'item' => $this->cartItemWithMedia($cartItem),
        ]);
    }

    public function update(Request $request, $id)
    {
        $request->validate([
            'quantity' => 'required|integer|min:1',
        ]);

        $cart = $this->getUserCart($request->user()->id);

        $cartItem = CartItem::with(['product', 'variant'])
            ->where('cart_id', $cart->id)
            ->where('id', $id)
            ->firstOrFail();

        if ($cartItem->variant) {
            if (!$cartItem->variant->is_active) {
                return response()->json([
                    'message' => 'Selected variant is not available',
                ], 422);
            }

            if ($request->quantity > $cartItem->variant->stock_quantity) {
                return response()->json([
                    'message' => 'Cannot add more than available stock',
                ], 400);
            }
        }

        if (!$cartItem->variant && $cartItem->product->variants()->exists()) {
            return response()->json([
                'message' => 'Please select a product variant',
            ], 422);
        }

        if (!$cartItem->variant && $request->quantity > $cartItem->product->stock) {
            return response()->json([
                'message' => 'Cannot add more than available stock',
            ], 400);
        }

        $cartItem->quantity = $request->quantity;
        $cartItem->save();

        return response()->json([
            'message' => 'Cart updated',
            'item' => $this->cartItemWithMedia($cartItem),
        ]);
    }

    public function remove(Request $request, $id)
    {
        $cart = $this->getUserCart($request->user()->id);

        $cartItem = CartItem::where('cart_id', $cart->id)
            ->where('id', $id)
            ->firstOrFail();

        $cartItem->delete();

        return response()->json([
            'message' => 'Item removed',
        ]);
    }

    public function clear(Request $request)
    {
        $cart = $this->getUserCart($request->user()->id);

        CartItem::where('cart_id', $cart->id)->delete();

        return response()->json([
            'message' => 'Cart cleared',
        ]);
    }

    public function merge(Request $request)
    {
        $request->validate([
            'items' => 'required|array',
            'items.*.id' => 'required|integer|exists:products,id',
            'items.*.quantity' => 'required|integer|min:1',
            'items.*.product_variant_id' => 'nullable|integer|exists:product_variants,id',
            'items.*.options' => 'nullable|array',
        ]);

        $cart = $this->getUserCart($request->user()->id);

        foreach ($request->items as $item) {
            $product = Product::findOrFail($item['id']);
            $variant = $this->resolveVariant($item['product_variant_id'] ?? null, $product);
            $options = $this->normalizeOptions($item['options'] ?? []);
            $cartItem = CartItem::where('cart_id', $cart->id)
                ->where('product_id', $item['id'])
                ->where('product_variant_id', $variant?->id)
                ->where('selected_color', $options['selected_color'])
                ->where('selected_size', $options['selected_size'])
                ->first();

            if ($cartItem) {
                if ($variant && $cartItem->quantity + (int) $item['quantity'] > $variant->stock_quantity) {
                    return response()->json([
                        'message' => 'Cannot add more than available stock',
                    ], 400);
                }

                if (!$variant && $cartItem->quantity + (int) $item['quantity'] > $product->stock) {
                    return response()->json([
                        'message' => 'Cannot add more than available stock',
                    ], 400);
                }

                $cartItem->quantity += (int) $item['quantity'];
                $cartItem->save();
            } else {
                if ($variant && (int) $item['quantity'] > $variant->stock_quantity) {
                    return response()->json([
                        'message' => 'Cannot add more than available stock',
                    ], 400);
                }

                if (!$variant && (int) $item['quantity'] > $product->stock) {
                    return response()->json([
                        'message' => 'Cannot add more than available stock',
                    ], 400);
                }

                CartItem::create([
                    'cart_id' => $cart->id,
                    'product_id' => $item['id'],
                    'product_variant_id' => $variant?->id,
                    'quantity' => (int) $item['quantity'],
                    ...$options,
                ]);
            }
        }

        return response()->json([
            'message' => 'Cart merged successfully'
        ]);
    }

    private function normalizeOptions(array $options): array
    {
        return [
            'selected_color' => $this->cleanOption($options['color'] ?? null),
            'selected_size' => $this->cleanOption($options['size'] ?? null),
        ];
    }

    private function resolveVariant($variantId, Product $product): ?ProductVariant
    {
        if (!$variantId) {
            if ($product->variants()->exists()) {
                abort(response()->json([
                    'message' => 'Please select a product variant',
                ], 422));
            }

            return null;
        }

        $variant = ProductVariant::findOrFail($variantId);

        if ((int) $variant->product_id !== (int) $product->id) {
            abort(response()->json([
                'message' => 'Selected variant does not belong to this product',
            ], 422));
        }

        if (!$variant->is_active) {
            abort(response()->json([
                'message' => 'Selected variant is not available',
            ], 422));
        }

        return $variant;
    }

    private function cleanOption($value): ?string
    {
        $value = is_string($value) ? trim($value) : null;
        return $value === '' ? null : $value;
    }

    private function cartItemWithMedia(CartItem $cartItem): CartItem
    {
        $cartItem->load(['product.category', 'product.images', 'variant']);
        $this->appendProductImageUrls(collect([$cartItem]));

        return $cartItem;
    }

    private function appendProductImageUrls($items): void
    {
        $items->each(function (CartItem $item) {
            if (!$item->product) {
                return;
            }

            $mainImage = $item->product->images
                ->sortBy(fn ($image) => sprintf('%010d-%010d', $image->sort_order ?? 0, $image->id ?? 0))
                ->first(fn ($image) => $image->image_type === 'main');

            $item->product->image_url = $mainImage?->image_path
                ? $this->storageUrl($mainImage->image_path)
                : null;
        });
    }

    private function storageUrl(string $path): string
    {
        return '/storage/' . ltrim($path, '/');
    }
}
