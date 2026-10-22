<?php

namespace App\Http\Middleware;

use Closure;
use Illuminate\Http\Request;

class GoogleOAuthSession
{
    public function handle(Request $request, Closure $next)
    {
        if ($request->is('auth/google/*')) {
            // Isolate OAuth state from existing BBS authentication/session cookies.
            config([
                'session.cookie' => 'bbs_google_oauth',
                'session.domain' => null,
                'session.secure' => $request->isSecure() || app()->environment('production')
                    || parse_url((string) config('services.google.redirect'), PHP_URL_SCHEME) === 'https',
                'session.http_only' => true,
                'session.same_site' => 'lax',
            ]);
        }

        return $next($request);
    }
}
