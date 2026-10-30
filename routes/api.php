<?php

use App\Http\Controllers\Api\AdminPaymentController;
use App\Http\Controllers\Api\AdminReportController;
use App\Http\Controllers\Api\AuthController;
use App\Http\Controllers\Api\CartController;
use App\Http\Controllers\Api\CategoryController;
use App\Http\Controllers\Api\CustomerAccountController;
use App\Http\Controllers\Api\CustomerAddressController;
use App\Http\Controllers\Api\CustomerController;
use App\Http\Controllers\Api\CustomerEmailChangeController;
use App\Http\Controllers\Api\CustomerPasswordController;
use App\Http\Controllers\Api\CustomerRecoveryController;
use App\Http\Controllers\Api\GoogleAuthController;
use App\Http\Controllers\Api\OrderController;
use App\Http\Controllers\Api\PaymentGatewaySimulatorController;
use App\Http\Controllers\Api\PayWayCallbackController;
use App\Http\Controllers\Api\PayWayPaymentController;
use App\Http\Controllers\Api\PendingPaymentController;
use App\Http\Controllers\Api\ProductController;
use App\Http\Controllers\Api\ProductVariantBatchController;
use App\Http\Controllers\Api\ProductVariantController;
use App\Http\Controllers\Api\ProfilePhotoController;
use App\Http\Controllers\Api\RecoverablePaymentController;
use App\Http\Controllers\Api\RegistrationVerificationController;
use App\Http\Controllers\Api\StaffProfileController;
use App\Http\Controllers\Api\StockMovementController;
use App\Http\Controllers\Api\TelegramAccountSessionController;
use App\Http\Controllers\Api\TelegramGoogleLinkController;
use App\Http\Controllers\Api\TelegramMiniAppController;
use App\Http\Controllers\Api\TelegramProductShareController;
use App\Http\Controllers\Api\TelegramShopLaunchController;
use App\Http\Controllers\Api\TelegramSessionRestoreController;
use App\Http\Controllers\Api\UserController;
use App\Http\Controllers\Api\WishlistController;
use App\Http\Middleware\ReadOnlySanctum;
use App\Models\ActivityLog;
use Illuminate\Support\Facades\Route;

/*
|--------------------------------------------------------------------------
| Public Routes
|--------------------------------------------------------------------------
*/

// Google completion uses a browser-held verifier, never a Google/Sanctum token in a URL.
Route::post('/telegram-mini-app/validate', [TelegramMiniAppController::class, 'validateInitData']);
Route::post('/telegram-mini-app/link-status', [TelegramMiniAppController::class, 'linkStatus']);
Route::post('/telegram-mini-app/login', [TelegramMiniAppController::class, 'login'])->middleware('throttle:telegram-login');
Route::post('/telegram-mini-app/link-existing', [TelegramMiniAppController::class, 'linkExisting'])->middleware('throttle:telegram-link');

foreach (['start', 'status', 'confirm'] as $action) {
    Route::post('/telegram-mini-app/google-link/'.$action, [TelegramGoogleLinkController::class, $action])
        ->middleware('throttle:telegram-google-'.$action);
}

Route::get('/auth/google/config', [GoogleAuthController::class, 'configuration'])->middleware('throttle:google-auth');
Route::post('/auth/google/complete', [GoogleAuthController::class, 'complete'])->middleware('throttle:google-auth');

// Authentication
Route::post('/login', [AuthController::class, 'login']);
Route::middleware('throttle:registration')->group(function () {
    Route::post('/register', [RegistrationVerificationController::class, 'register']);
    Route::post('/register/verify', [RegistrationVerificationController::class, 'verify']);
    Route::post('/register/resend', [RegistrationVerificationController::class, 'resend']);
    Route::post('/register/change-email', [RegistrationVerificationController::class, 'changeEmail']);
});
Route::post('/forgot-password', [AuthController::class, 'sendResetCode'])->middleware('throttle:password-recovery-public');
Route::post('/reset-password', [AuthController::class, 'resetPassword'])->middleware('throttle:password-recovery-public');

// Public product/category browsing
Route::get('/categories', [CategoryController::class, 'index']);
Route::get('/products', [ProductController::class, 'index']);
Route::get('/products/best-sellers', [ProductController::class, 'bestSellers']);
Route::get('/products/{product}', [ProductController::class, 'show']);
Route::post('/payway/callback', [PayWayCallbackController::class, 'handle']);

// Test
Route::get('/test', function () {
    return response()->json(['message' => 'OK']);
});

/*
|--------------------------------------------------------------------------
| Protected Routes (Require Login)
|--------------------------------------------------------------------------
*/

Route::middleware(['auth:sanctum', 'active'])->group(function () {
    Route::post('/telegram-mini-app/restore-session', TelegramSessionRestoreController::class);
    Route::middleware([ReadOnlySanctum::class, 'throttle:telegram-login'])->group(function () {
        Route::post('/telegram-mini-app/accounts', [TelegramAccountSessionController::class, 'accounts']);
        Route::post('/telegram-mini-app/switch-account', [TelegramAccountSessionController::class, 'switchAccount']);
        Route::post('/telegram-mini-app/linked-accounts', [TelegramAccountSessionController::class, 'linkedAccounts']);
        Route::post('/telegram-mini-app/disconnect-account', [TelegramAccountSessionController::class, 'disconnectAccount']);
    });
    Route::get('/me/recoverable-payment', RecoverablePaymentController::class)
        ->middleware(ReadOnlySanctum::class);
    Route::get('/me/pending-payment', PendingPaymentController::class)
        ->middleware(ReadOnlySanctum::class);
    Route::get('/me/addresses', [CustomerAddressController::class, 'index']);
    Route::get('/me/wishlist', [WishlistController::class, 'index']);
    Route::post('/me/wishlist/{product}', [WishlistController::class, 'store'])->whereNumber('product');
    Route::delete('/me/wishlist/{product}', [WishlistController::class, 'destroy'])->whereNumber('product');
    Route::middleware('throttle:customer-addresses')->group(function () {
        Route::post('/me/addresses', [CustomerAddressController::class, 'store']);
        Route::patch('/me/addresses/{address}', [CustomerAddressController::class, 'update'])->whereNumber('address');
        Route::delete('/me/addresses/{address}', [CustomerAddressController::class, 'destroy'])->whereNumber('address');
        Route::post('/me/addresses/{address}/default', [CustomerAddressController::class, 'makeDefault'])->whereNumber('address');
    });
    // Auth
    Route::post('/logout', [AuthController::class, 'logout']);
    Route::get('/me', [AuthController::class, 'me']);
    Route::middleware('throttle:customer-email-change')->group(function () {
        Route::post('/me/email-change/start', [CustomerEmailChangeController::class, 'start']);
        Route::post('/me/email-change/resend', [CustomerEmailChangeController::class, 'resend']);
        Route::post('/me/email-change/verify', [CustomerEmailChangeController::class, 'verify']);
    });
    Route::middleware('throttle:customer-recovery')->group(function () {
        Route::post('/me/password-recovery/send', [CustomerRecoveryController::class, 'send']);
        Route::post('/me/password-recovery/verify', [CustomerRecoveryController::class, 'verify']);
        Route::put('/me/password-recovery', [CustomerRecoveryController::class, 'reset']);
    });
    Route::put('/me/password', [CustomerPasswordController::class, 'update'])->middleware('throttle:customer-password');
    Route::get('/me/account', [CustomerAccountController::class, 'show']);
    Route::put('/me/account', [CustomerAccountController::class, 'update']);
    Route::post('/me/profile-photo', [ProfilePhotoController::class, 'store']);
    Route::delete('/me/profile-photo', [ProfilePhotoController::class, 'destroy']);
    Route::get('/me/workspace-profile', [StaffProfileController::class, 'showWorkspace']);
    Route::put('/me/workspace-profile', [StaffProfileController::class, 'updateWorkspace']);
    Route::put('/me/workspace-profile/password', [StaffProfileController::class, 'updateWorkspacePassword'])->middleware('throttle:customer-password');
    Route::get('/staff/profile', [StaffProfileController::class, 'show']);
    Route::put('/staff/profile', [StaffProfileController::class, 'update']);
    Route::put('/staff/profile/password', [StaffProfileController::class, 'updatePassword'])->middleware('throttle:customer-password');

    // Checkout
    Route::post('/checkout', [OrderController::class, 'store']);

    // Orders
    Route::get('/orders', [OrderController::class, 'index']);
    Route::post('/orders/walk-in', [OrderController::class, 'storeWalkIn']);
    Route::get('/orders/{id}', [OrderController::class, 'show']);
    Route::put('/orders/{id}/status', [OrderController::class, 'updateStatus']);
    Route::put('/orders/{id}/checked', [OrderController::class, 'markChecked']);

    // Cart
    Route::get('/cart', [CartController::class, 'index']);
    Route::post('/cart/add', [CartController::class, 'add']);
    Route::put('/cart/{id}', [CartController::class, 'update']);
    Route::delete('/cart/{id}', [CartController::class, 'remove']);
    Route::delete('/cart', [CartController::class, 'clear']);

    Route::post('/cart/merge', [CartController::class, 'merge']);

    // TEST/DEMO customer payment gateway simulator
    Route::get('/payment-gateway/payway/{merchantTranId}', [PayWayPaymentController::class, 'show']);
    Route::post('/payment-gateway/payway/{merchantTranId}/expire', [PayWayPaymentController::class, 'expire']);
    Route::post('/payment-gateway/payway/{merchantTranId}/retry', [PayWayPaymentController::class, 'retry']);
    Route::get('/payment-gateway-simulator/payway/{merchantTranId}', [PaymentGatewaySimulatorController::class, 'customerTransaction']);
    Route::post('/payment-gateway-simulator/payway/{merchantTranId}/retry', [PaymentGatewaySimulatorController::class, 'customerRetryPayment']);
    Route::post('/payment-gateway-simulator/payway/{merchantTranId}', [PaymentGatewaySimulatorController::class, 'customerPayWayCallback']);
});

/*
|--------------------------------------------------------------------------
| Admin Routes
|--------------------------------------------------------------------------
*/

Route::middleware(['auth:sanctum', 'active', 'admin'])->group(function () {
    Route::get('/admin/payments', [AdminPaymentController::class, 'index']);
    Route::get('/admin/payments/{paymentTransaction}', [AdminPaymentController::class, 'show'])->whereNumber('paymentTransaction');
    Route::get('/admin/products/{product}', [ProductController::class, 'showForAdmin']);
    // Category management
    Route::post('/categories', [CategoryController::class, 'store']);
    Route::put('/categories/{category}', [CategoryController::class, 'update']);
    Route::delete('/categories/{category}', [CategoryController::class, 'destroy']);

    // Product management
    Route::post('/admin/products/{product}/share-telegram', [TelegramProductShareController::class, 'store'])
        ->middleware(ReadOnlySanctum::class);
    Route::post('/admin/telegram/shop-launch-message', [TelegramShopLaunchController::class, 'store'])
        ->middleware(ReadOnlySanctum::class);
    Route::post('/products', [ProductController::class, 'store']);
    Route::put('/products/{product}', [ProductController::class, 'update']);
    Route::post('/products/{product}/variants', [ProductVariantController::class, 'store']);
    Route::post('/products/{product}/variants/batch', [ProductVariantBatchController::class, 'store']);
    Route::put('/products/{product}/variants/{variant}', [ProductVariantController::class, 'update']);
    Route::delete('/products/{product}/variants/{variant}', [ProductVariantController::class, 'destroy']);
    Route::put('/products/{id}/add-stock', [ProductController::class, 'addStock']);
    Route::put('/products/{id}/adjust-stock', [ProductController::class, 'adjustStock']);
    Route::put('/products/{id}/toggle-active', [ProductController::class, 'toggleActive']);
    Route::delete('/products/{product}', [ProductController::class, 'destroy']);

    // Product soft delete features
    Route::get('/products-trash', [ProductController::class, 'trash']);
    Route::put('/products/{id}/restore', [ProductController::class, 'restore']);
    Route::delete('/products/{id}/force-delete', [ProductController::class, 'forceDelete']);

    // Stock history
    Route::get('/admin/stock-movements', [StockMovementController::class, 'index']);

    // Reports
    Route::get('/admin/reports/{report}', [AdminReportController::class, 'show']);

    // TEST/DEMO payment gateway simulator
    Route::post('/admin/payment-gateway-simulator/payway/{merchantTranId}', [PaymentGatewaySimulatorController::class, 'payWayCallback']);

    // Customer profiles
    Route::get('/admin/customers', [CustomerController::class, 'index']);

    // User management
    Route::get('/users', [UserController::class, 'index']);
    Route::get('/users-stats', [UserController::class, 'stats']);
    Route::post('/users', [UserController::class, 'store']);
    Route::put('/users/{id}', [UserController::class, 'update']);
    Route::put('/users/{id}/role', [UserController::class, 'updateRole']);
    Route::put('/users/{id}/deactivate', [UserController::class, 'deactivate']);
    Route::put('/users/{id}/reactivate', [UserController::class, 'reactivate']);
    Route::put('/users/{id}/reset-password', [UserController::class, 'resetPassword']);
    Route::delete('/users/{id}', [UserController::class, 'destroy']);

    // Activity logs
    Route::get('/activity-logs', function () {
        return ActivityLog::with([
            'admin:id,name,email,role',
            'targetUser:id,name,email,role',
        ])->latest()->get();
    });

    Route::get('/activity-logs-trash', function () {
        return ActivityLog::onlyTrashed()
            ->with([
                'admin:id,name,email,role',
                'targetUser:id,name,email,role',
            ])
            ->latest('deleted_at')
            ->get();
    });

    Route::delete('/activity-logs/{activityLog}', function (ActivityLog $activityLog) {
        $activityLog->delete();

        return response()->json(['message' => 'Activity log moved to trash']);
    });

    Route::put('/activity-logs/{id}/restore', function ($id) {
        $activityLog = ActivityLog::onlyTrashed()->findOrFail($id);
        $activityLog->restore();

        return response()->json(['message' => 'Activity log restored']);
    });
});
