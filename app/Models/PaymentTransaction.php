<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Model;

class PaymentTransaction extends Model
{
    use HasFactory;

    protected $fillable = [
        'order_id',
        'provider',
        'payment_method',
        'status',
        'merchant_tran_id',
        'gateway_transaction_id',
        'gateway_reference',
        'approval_code',
        'amount',
        'currency',
        'gateway_amount',
        'gateway_currency',
        'request_payload',
        'response_payload',
        'callback_payload',
        'failure_code',
        'failure_message',
        'paid_at',
        'cancelled_at',
        'failed_at',
        'checked_at',
        'expires_at',
        'closed_at',
        'created_by',
    ];

    protected $casts = [
        'amount' => 'decimal:2',
        'gateway_amount' => 'decimal:2',
        'request_payload' => 'array',
        'response_payload' => 'array',
        'callback_payload' => 'array',
        'paid_at' => 'datetime',
        'cancelled_at' => 'datetime',
        'failed_at' => 'datetime',
        'checked_at' => 'datetime',
        'expires_at' => 'datetime',
        'closed_at' => 'datetime',
    ];

    public function order()
    {
        return $this->belongsTo(Order::class);
    }

    public function createdBy()
    {
        return $this->belongsTo(User::class, 'created_by');
    }
}
