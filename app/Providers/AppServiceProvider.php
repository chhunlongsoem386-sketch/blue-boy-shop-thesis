<?php

namespace App\Providers;

use Illuminate\Cache\RateLimiting\Limit;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\RateLimiter;
use Illuminate\Support\ServiceProvider;

class AppServiceProvider extends ServiceProvider
{
    /**
     * Register any application services.
     */
    public function register(): void
    {
        //
    }

    /**
     * Bootstrap any application services.
     */
    public function boot(): void
    {
        foreach (['start' => [5, 20], 'status' => [30, 300], 'confirm' => [5, 30]] as $action => [$minute, $hour]) {
            RateLimiter::for('telegram-google-'.$action, function (Request $request) use ($action, $minute, $hour) {
                $response = fn ($request, $headers) => response()->json(['code' => 'telegramGoogleLimited'], 429, $headers)->header('Cache-Control', 'no-store');
                return [
                    Limit::perMinute($minute)->by('telegram-google-'.$action.'-minute:'.$request->ip())->response($response),
                    Limit::perHour($hour)->by('telegram-google-'.$action.'-hour:'.$request->ip())->response($response),
                ];
            });
        }
        RateLimiter::for('telegram-login', fn (Request $request) => Limit::perMinute(10)->by('telegram-login-ip:'.$request->ip())
            ->response(fn ($request, $headers) => response()->json([
                'message' => 'Too many attempts. Please try again later.',
                'retry_after' => (int) ($headers['Retry-After'] ?? 60),
            ], 429, $headers)->header('Cache-Control', 'no-store')));
        RateLimiter::for('telegram-link', fn (Request $request) => Limit::perMinute(10)->by('telegram-link-ip:'.$request->ip())
            ->response(fn ($request, $headers) => response()->json(['message' => 'Too many attempts. Please try again later.'], 429, $headers)->header('Cache-Control', 'no-store')));
        RateLimiter::for('customer-addresses', fn (Request $request) => Limit::perMinute(30)->by('addresses:'.$request->user()->id)->response(fn ($request, $headers) => response()->json(['code'=>'limited'],429,$headers)));
        RateLimiter::for('customer-email-change', function (Request $request) {
            $response = fn ($request, $headers) => response()->json(['code' => 'limited'], 429, $headers);
            return [Limit::perMinute(10)->by('email-change-minute:'.$request->user()->id)->response($response), Limit::perHour(60)->by('email-change-hour:'.$request->user()->id)->response($response)];
        });
        RateLimiter::for('customer-recovery', fn (Request $request) => Limit::perMinute(10)->by('recovery-user:'.$request->user()->id)->response(fn ($request, $headers) => response()->json(['code' => 'limited'], 429, $headers)));
        RateLimiter::for('password-recovery-public', fn (Request $request) => Limit::perMinute(10)->by('recovery-ip:'.$request->ip())->response(fn ($request, $headers) => response()->json(['code' => 'limited'], 429, $headers)));
        RateLimiter::for('customer-password', function (Request $request) {
            return Limit::perMinute(5)->by('customer-password:'.$request->user()->id)
                ->response(fn ($request, $headers) => response()->json(['code' => 'rateLimited'], 429, $headers));
        });
        RateLimiter::for('google-auth', function (Request $request) {
            return Limit::perMinute(15)->by('google:'.$request->ip())
                ->response(fn ($request, $headers) => response()->json(['code' => 'googleBusy'], 429, $headers));
        });
        RateLimiter::for('registration', function (Request $request) {
            $response = fn ($request, $headers) => response()->json(['code' => 'verificationRateLimited'], 429, $headers);

            return [
                Limit::perMinute(15)->by('registration-minute:'.$request->ip())->response($response),
                Limit::perHour(60)->by('registration-hour:'.$request->ip())->response($response),
            ];
        });
    }
}
