<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Model;

class Order extends Model
{
    use HasFactory;

    protected $fillable = [
        'user_id',
        'order_type',
        'customer_name',
        'customer_phone',
        'customer_email',
        'telegram_number',
        'address_detail',
        'province',
        'district_khan',
        'commune_sangkat',
        'village',
        'delivery_note',
        'delivery_location',
        'shipping_method',
        'locale',
        'shipping_fee',
        'payment_method',
        'subtotal_amount',
        'discount_amount',
        'total_amount',
        'status',
        'is_checked',
        'checked_at',
        'checked_by',
        'telegram_chat_id',
        'telegram_message_id',
        'telegram_notified_at',
        'telegram_preparation_notified_at',
    ];

    protected $casts = [
        'shipping_fee' => 'decimal:2',
        'subtotal_amount' => 'decimal:2',
        'discount_amount' => 'decimal:2',
        'total_amount' => 'decimal:2',
        'is_checked' => 'boolean',
        'checked_at' => 'datetime',
        'telegram_notified_at' => 'datetime',
        'telegram_preparation_notified_at' => 'datetime',
    ];

    public function items()
    {
        return $this->hasMany(OrderItem::class);
    }

    public function paymentTransactions()
    {
        return $this->hasMany(PaymentTransaction::class);
    }
}
