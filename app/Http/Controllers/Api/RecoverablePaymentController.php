<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\PaymentTransaction;
use Illuminate\Http\Request;

class RecoverablePaymentController extends Controller
{
    public function __invoke(Request $request)
    {
        abort_unless($request->user()?->role === 'customer', 403);

        $payment = PaymentTransaction::query()
            ->where('provider', 'aba_payway')->where('payment_method', 'ABA')
            ->whereIn('status', ['pending', 'processing', 'expired', 'declined', 'cancelled', 'failed'])
            ->whereHas('order', fn ($orders) => $orders
                ->where('user_id', $request->user()->id)
                ->where('order_type', 'online')->where('status', 'pending')
                ->where('payment_method', 'ABA')
                ->whereDoesntHave('paymentTransactions', fn ($attempts) => $attempts->where('status', 'approved')))
            // Never offer an old active attempt when a newer ABA attempt exists.
            ->whereNotExists(fn ($newer) => $newer->selectRaw('1')->from('payment_transactions as newer')
                ->whereColumn('newer.order_id', 'payment_transactions.order_id')
                ->where('newer.provider', 'aba_payway')->where('newer.payment_method', 'ABA')
                ->where(fn ($order) => $order->whereColumn('newer.created_at', '>', 'payment_transactions.created_at')
                    ->orWhere(fn ($tie) => $tie->whereColumn('newer.created_at', 'payment_transactions.created_at')
                        ->whereColumn('newer.id', '>', 'payment_transactions.id'))))
            ->orderByDesc('created_at')->orderByDesc('id')
            ->first(['order_id', 'merchant_tran_id', 'status', 'amount', 'currency', 'expires_at', 'closed_at']);

        return response()->json(['recoverable_payment' => $payment ? [
            'order_id' => $payment->order_id,
            'merchant_tran_id' => $payment->merchant_tran_id,
            'status' => $payment->status,
            'amount' => $payment->amount,
            'currency' => $payment->currency,
            'expires_at' => $payment->expires_at?->toJSON(),
            'closed_at' => $payment->closed_at?->toJSON(),
        ] : null])->header('Cache-Control', 'no-store');
    }
}
