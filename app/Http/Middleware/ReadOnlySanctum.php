<?php

namespace App\Http\Middleware;

use Closure;
use Illuminate\Contracts\Auth\Factory;
use Illuminate\Http\Request;
use Laravel\Sanctum\Guard;

class ReadOnlySanctum
{
    public function handle(Request $request, Closure $next)
    {
        $auth = app(Factory::class);
        // Use Sanctum's own expiry/provider/token checks without its last_used_at write.
        $validator = new Guard($auth, config('sanctum.expiration'), config('auth.guards.sanctum.provider'), false);
        $user = $validator($request);
        abort_unless($user, 401);
        $auth->guard('sanctum')->setUser($user);

        return $next($request);
    }
}
