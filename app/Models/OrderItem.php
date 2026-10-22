<?php

// namespace App\Models;

// use Illuminate\Database\Eloquent\Model;

// class OrderItem extends Model
// {
//     protected $fillable = [
//         'order_id',
//         'product_id',
//         'quantity',
//         'price',
//     ];

//     public function order()
//     {
//         return $this->belongsTo(Order::class);
//     }

//     public function product()
//     {
//         return $this->belongsTo(Product::class);
//     }
// }


namespace App\Models;

use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Model;

class OrderItem extends Model
{
    use HasFactory;

    protected $fillable = [
        'order_id',
        'product_id',
        'product_variant_id',
        'product_name',
        'product_code',
        'quantity',
        'selected_color',
        'selected_size',
        'price',
        'original_unit_price',
        'line_discount_amount',
    ];

    protected $casts = [
        'original_unit_price' => 'decimal:2',
        'line_discount_amount' => 'decimal:2',
    ];

    public function order()
    {
        return $this->belongsTo(Order::class);
    }

    public function variant()
    {
        return $this->belongsTo(ProductVariant::class, 'product_variant_id');
    }
}
