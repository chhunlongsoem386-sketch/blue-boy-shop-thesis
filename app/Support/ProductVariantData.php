<?php

namespace App\Support;

use App\Models\ProductVariant;

class ProductVariantData
{
    public static function rules(bool $includeStock = false): array
    {
        $rules = [
            'variant_sku' => 'nullable|string|max:255',
            'color' => 'nullable|string|max:100',
            'size' => 'nullable|string|max:100',
            'size_type' => 'nullable|string|max:50',
            'purchase_cost' => 'nullable|numeric|min:0',
            'selling_price' => 'nullable|numeric|min:0',
            'original_price' => 'nullable|numeric|min:0',
            'low_stock_threshold' => 'nullable|integer|min:0',
            'is_active' => 'nullable|boolean',
            'sort_order' => 'nullable|integer|min:0',
        ];

        if ($includeStock) {
            $rules['stock_quantity'] = 'nullable|integer|min:0';
        }

        return $rules;
    }

    public static function normalize(array $data, bool $includeStock = false): array
    {
        $normalized = [
            'variant_sku' => self::nullableText($data['variant_sku'] ?? null),
            'color' => self::nullableText($data['color'] ?? null),
            'size' => self::nullableText($data['size'] ?? null),
            'size_type' => self::nullableText($data['size_type'] ?? null),
            'purchase_cost' => $data['purchase_cost'] ?? null,
            'selling_price' => $data['selling_price'] ?? null,
            'original_price' => $data['original_price'] ?? null,
            'low_stock_threshold' => $data['low_stock_threshold'] ?? null,
            'is_active' => array_key_exists('is_active', $data) ? (bool) $data['is_active'] : true,
            'sort_order' => (int) ($data['sort_order'] ?? 0),
        ];

        if ($includeStock) {
            $normalized['stock_quantity'] = (int) ($data['stock_quantity'] ?? 0);
        }

        return $normalized;
    }

    public static function payload(ProductVariant $variant): array
    {
        return $variant->only([
            'id', 'variant_sku', 'color', 'size', 'size_type',
            'purchase_cost', 'selling_price', 'original_price',
            'stock_quantity', 'low_stock_threshold', 'is_active', 'sort_order',
        ]);
    }

    public static function nullableText($value): ?string
    {
        $value = is_string($value) ? trim($value) : null;

        return $value === '' ? null : $value;
    }

    public static function comparisonText(?string $value): ?string
    {
        $value = self::nullableText($value);

        return $value === null ? null : mb_strtolower($value, 'UTF-8');
    }

    public static function combinationKey(?string $color, ?string $size): string
    {
        // JSON nulls are explicit sentinels; literal text and separators cannot collide.
        return json_encode([
            self::comparisonText($color),
            self::comparisonText($size),
        ], JSON_THROW_ON_ERROR);
    }
}
