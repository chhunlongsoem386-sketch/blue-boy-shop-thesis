<?php

use Illuminate\Support\Facades\Route;

Route::get('/', function () {
    return view('welcome');
});

Route::middleware('throttle:google-auth')->group(function () {
    Route::get('/auth/google/redirect', [\App\Http\Controllers\Api\GoogleAuthController::class, 'redirect']);
    Route::get('/auth/google/callback', [\App\Http\Controllers\Api\GoogleAuthController::class, 'callback']);
});

// Separate external-browser purpose; keep the already registered Google callback URI.
Route::prefix('auth/google/telegram')->middleware('throttle:google-auth')->group(function () {
    Route::post('/complete', [\App\Http\Controllers\Api\TelegramGoogleLinkBrowserController::class, 'complete']);
    Route::get('/{publicId}', [\App\Http\Controllers\Api\TelegramGoogleLinkBrowserController::class, 'show'])->where('publicId', '[a-f0-9]{64}');
    Route::post('/{publicId}/start', [\App\Http\Controllers\Api\TelegramGoogleLinkBrowserController::class, 'start'])->where('publicId', '[a-f0-9]{64}');
});
