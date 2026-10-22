<?php

use App\Http\Middleware\AdminMiddleware;
use App\Http\Middleware\EnsureAccountIsActive;
use App\Http\Middleware\GoogleOAuthSession;
use App\Http\Middleware\ReadOnlySanctum;
use Illuminate\Contracts\Auth\Middleware\AuthenticatesRequests;
use Illuminate\Foundation\Application;
use Illuminate\Foundation\Configuration\Exceptions;
use Illuminate\Foundation\Configuration\Middleware;
use Illuminate\Http\Middleware\HandleCors;
use Illuminate\Http\Request;

return Application::configure(basePath: dirname(__DIR__))
    ->withRouting(
        web: __DIR__.'/../routes/web.php',
        api: __DIR__.'/../routes/api.php',
        commands: __DIR__.'/../routes/console.php',
        health: '/up',
    )
    ->withMiddleware(function (Middleware $middleware): void {
        $middleware->trimStrings(except: [
            fn (Request $request) => $request->is('api/telegram-mini-app/google-link/*', 'api/telegram-mini-app/restore-session', 'api/telegram-mini-app/validate', 'api/telegram-mini-app/link-status', 'api/telegram-mini-app/link-existing', 'api/telegram-mini-app/login', 'api/telegram-mini-app/accounts', 'api/telegram-mini-app/switch-account', 'api/telegram-mini-app/linked-accounts', 'api/telegram-mini-app/disconnect-account'),
        ]);
        $middleware->prependToPriorityList(AuthenticatesRequests::class, ReadOnlySanctum::class);
        $middleware->appendToPriorityList(AuthenticatesRequests::class, EnsureAccountIsActive::class);
        $middleware->append(HandleCors::class);
        $middleware->prependToGroup('web', GoogleOAuthSession::class);

        $middleware->alias([
            'admin' => AdminMiddleware::class,
            'active' => EnsureAccountIsActive::class,
        ]);

        $middleware->redirectGuestsTo(function (Request $request) {
            if ($request->is('api/*') || $request->expectsJson()) {
                return null;
            }

            return '/login';
        });
    })
    ->withExceptions(function (Exceptions $exceptions): void {
        $exceptions->respond(function ($response) {
            // Authentication failures happen before the controller's no-store response.
            if (request()->is('api/telegram-mini-app/linked-accounts', 'api/telegram-mini-app/disconnect-account')) {
                $response->headers->set('Cache-Control', 'no-store');
            }

            return $response;
        });
    })
    ->create();
