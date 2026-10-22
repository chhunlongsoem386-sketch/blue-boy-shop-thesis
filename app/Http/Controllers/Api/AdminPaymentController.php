<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Http\Resources\AdminPaymentResource;
use App\Models\PaymentTransaction;
use Illuminate\Http\Request;
use Illuminate\Validation\Rule;

class AdminPaymentController extends Controller
{
    public function index(Request $request)
    {
        $filters = $request->validate([
            'search' => ['nullable', 'string', 'max:150'],
            'status' => ['nullable', Rule::in(['pending', 'processing', 'approved', 'declined', 'cancelled', 'failed', 'expired'])],
            'payment_method' => ['nullable', Rule::in(['ABA', 'ACLEDA', 'KHQR', 'Cash'])],
            'provider' => ['nullable', Rule::in(['aba_payway'])],
            'order_verification' => ['nullable', Rule::in(['all', 'checked', 'not_checked'])],
            'date_from' => ['nullable', 'date_format:Y-m-d'],
            'date_to' => ['nullable', 'date_format:Y-m-d', ...($request->filled('date_from') ? ['after_or_equal:date_from'] : [])],
            'page' => ['nullable', 'integer', 'min:1'],
        ]);
        $query = PaymentTransaction::query();
        foreach (['status', 'payment_method', 'provider'] as $field) {
            if (! empty($filters[$field])) {
                $query->where($field, $filters[$field]);
            }
        }
        if (! empty($filters['search'])) {
            $search = trim($filters['search']);
            $query->where(function ($q) use ($search) {
                $like = '%'.$search.'%';
                $q->where('merchant_tran_id', 'like', $like)->orWhere('gateway_reference', 'like', $like)
                    ->orWhereHas('order', function ($orders) use ($like, $search) {
                        $orders->where('customer_name', 'like', $like)->orWhere('customer_email', 'like', $like)
                            ->orWhere('customer_phone', 'like', $like);
                        if (ctype_digit(ltrim($search, '#'))) {
                            $orders->orWhere('orders.id', ltrim($search, '#'));
                        }
                    });
            });
        }
        if (in_array($filters['order_verification'] ?? '', ['checked', 'not_checked'], true)) {
            $query->whereHas('order', fn ($q) => $q->where('is_checked', $filters['order_verification'] === 'checked'));
        }
        if (! empty($filters['date_from'])) {
            $query->whereDate('created_at', '>=', $filters['date_from']);
        }
        if (! empty($filters['date_to'])) {
            $query->whereDate('created_at', '<=', $filters['date_to']);
        }
        $summary = [
            'total_attempts' => (clone $query)->count(),
            'approved' => (clone $query)->where('status', 'approved')->count(),
            'pending_processing' => (clone $query)->whereIn('status', ['pending', 'processing'])->count(),
            'failed' => (clone $query)->where('status', 'failed')->count(),
        ];
        $page = $query->with(['order' => $this->orderWithReviewer()])
            ->orderByDesc('created_at')->orderByDesc('id')->paginate(15);

        return response()->json([
            'data' => AdminPaymentResource::collection($page->items())->resolve($request),
            'meta' => ['current_page' => $page->currentPage(), 'last_page' => $page->lastPage(),
                'per_page' => $page->perPage(), 'total' => $page->total()],
            'summary' => $summary,
        ]);
    }

    public function show(Request $request, PaymentTransaction $paymentTransaction)
    {
        $paymentTransaction->load(['order' => $this->orderWithReviewer()]);
        $resource = new AdminPaymentResource($paymentTransaction);
        $attempts = PaymentTransaction::where('order_id', $paymentTransaction->order_id)
            ->whereKeyNot($paymentTransaction->id)->orderByDesc('created_at')->orderByDesc('id')->get();

        return response()->json(['data' => [
            ...$resource->resolve($request),
            'gateway_result' => $resource->gatewayResult(),
            'other_attempts' => $attempts->map(fn ($attempt) => [
                'merchant_tran_id' => $attempt->merchant_tran_id, 'status' => $attempt->status,
                'amount' => $attempt->amount, 'currency' => $attempt->currency,
                'created_at' => $attempt->created_at?->toISOString(), 'closed_at' => $attempt->closed_at?->toISOString(),
            ])->values(),
        ]]);
    }

    private function orderWithReviewer(): \Closure
    {
        return fn ($query) => $query->leftJoin('users as payment_reviewers', 'orders.checked_by', '=', 'payment_reviewers.id')
            ->select('orders.*', 'payment_reviewers.name as reviewer_name', 'payment_reviewers.role as reviewer_role');
    }
}
