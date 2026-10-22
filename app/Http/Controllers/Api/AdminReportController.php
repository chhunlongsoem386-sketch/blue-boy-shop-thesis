<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Services\AdminReportService;
use Illuminate\Http\Request;

class AdminReportController extends Controller
{
    private const REPORTS = [
        'sales_daily',
        'sales_monthly',
        'best_seller',
        'stock',
        'customer',
        'profit',
        'stock_in',
    ];

    public function show(Request $request, AdminReportService $reports, string $report)
    {
        abort_unless(in_array($report, self::REPORTS, true), 404);

        $filters = $request->validate([
            'date_from' => 'nullable|date',
            'date_to' => 'nullable|date',
            'status' => 'nullable|string|in:all,pending,completed,cancelled',
            'category_id' => 'nullable|integer|exists:categories,id',
            'search' => 'nullable|string|max:255',
        ]);

        return response()->json([
            'report' => $report,
            'rows' => $reports->rows($report, $filters)->values(),
        ]);
    }
}
