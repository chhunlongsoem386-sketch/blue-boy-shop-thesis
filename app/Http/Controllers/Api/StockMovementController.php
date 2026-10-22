<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\StockMovement;
use Illuminate\Http\Request;

class StockMovementController extends Controller
{
    private const TYPES = [
        'initial_stock',
        'add_stock',
        'sale',
        'restore',
        'manual_adjustment',
    ];

    public function index(Request $request)
    {
        $query = StockMovement::with([
            'product:id,name,product_code',
            'variant:id,product_id,variant_sku,color,size,size_type',
            'user:id,name,role',
            'order:id,status,total_amount',
        ])->latest();

        if ($request->filled('type') && in_array($request->type, self::TYPES, true)) {
            $query->where('type', $request->type);
        }

        if ($request->filled('product_id')) {
            $query->where('product_id', $request->integer('product_id'));
        }

        if ($request->filled('date_from')) {
            $query->whereDate('created_at', '>=', $request->date('date_from'));
        }

        if ($request->filled('date_to')) {
            $query->whereDate('created_at', '<=', $request->date('date_to'));
        }

        if ($request->filled('search')) {
            $search = trim($request->search);

            $query->where(function ($movementQuery) use ($search) {
                $movementQuery
                    ->where('note', 'like', "%{$search}%")
                    ->orWhereHas('product', function ($productQuery) use ($search) {
                        $productQuery
                            ->where('name', 'like', "%{$search}%")
                            ->orWhere('product_code', 'like', "%{$search}%");
                    })
                    ->orWhereHas('variant', function ($variantQuery) use ($search) {
                        $variantQuery
                            ->where('variant_sku', 'like', "%{$search}%")
                            ->orWhere('color', 'like', "%{$search}%")
                            ->orWhere('size', 'like', "%{$search}%");
                    });
            });
        }

        $movements = $query->get()->map(function (StockMovement $movement) {
            return [
                'id' => $movement->id,
                'product_id' => $movement->product_id,
                'product_variant_id' => $movement->product_variant_id,
                'movement_scope' => $movement->product_variant_id ? 'variant' : 'product',
                'product_name' => $movement->product?->name,
                'product_sku' => $movement->product?->product_code,
                'variant' => $movement->variant ? [
                    'id' => $movement->variant->id,
                    'variant_sku' => $movement->variant->variant_sku,
                    'color' => $movement->variant->color,
                    'size' => $movement->variant->size,
                    'size_type' => $movement->variant->size_type,
                ] : null,
                'type' => $movement->type,
                'quantity_change' => $movement->quantity_change,
                'stock_before' => $movement->stock_before,
                'stock_after' => $movement->stock_after,
                'purchase_cost' => $movement->purchase_cost,
                'note' => $movement->note,
                'user_id' => $movement->user_id,
                'user_name' => $movement->user?->name,
                'user_role' => $movement->user?->role,
                'order_id' => $movement->order_id,
                'order_status' => $movement->order?->status,
                'created_at' => $movement->created_at,
            ];
        });

        return response()->json($movements);
    }
}
