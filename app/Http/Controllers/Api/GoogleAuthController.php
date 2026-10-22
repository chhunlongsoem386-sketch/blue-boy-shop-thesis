<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Services\OAuth\GoogleAccountResolver;
use App\Services\OAuth\GoogleProvider;
use Illuminate\Contracts\Cache\LockTimeoutException;
use Illuminate\Database\UniqueConstraintViolationException;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Validator;
use Laravel\Socialite\Facades\Socialite;

class GoogleAuthController extends Controller
{
    private function provider()
    {
        // Build a fresh stateful provider for each request, including long-lived workers.
        return Socialite::buildProvider(GoogleProvider::class, config('services.google'))->enablePKCE();
    }

    private function frontend(string $fragment)
    {
        return redirect()->away(rtrim(config('services.google.frontend_url'), '/').'/auth/google/complete#'.$fragment)
            ->withHeaders(['Cache-Control' => 'no-store', 'Referrer-Policy' => 'no-referrer']);
    }

    private function failure(string $code, int $status = 422)
    {
        return response()->json(['code' => $code], $status)->header('Cache-Control', 'no-store');
    }

    public function configuration()
    {
        $uri = parse_url((string) config('services.google.redirect'));
        if (! config('services.google.client_id') || ! config('services.google.client_secret')
            || ! in_array($uri['scheme'] ?? '', ['https', 'http'], true) || empty($uri['host'])) {
            return $this->failure('googleUnavailable', 503);
        }
        $origin = $uri['scheme'].'://'.$uri['host'].(isset($uri['port']) ? ':'.$uri['port'] : '');

        return response()->json(['redirect_url' => $origin.'/auth/google/redirect'])->header('Cache-Control', 'no-store');
    }

    public function redirect(Request $request)
    {
        if (Validator::make($request->all(), ['challenge' => 'required|string|regex:/^[a-f0-9]{64}$/'])->fails()) {
            return $this->frontend('error=googleRestart');
        }
        if (! config('services.google.client_id') || ! config('services.google.client_secret') || ! config('services.google.redirect')) {
            return $this->frontend('error=googleUnavailable');
        }
        try {
            $request->session()->forget(['telegram_google_flow', 'telegram_google_attempt', 'telegram_google_proof']);
            $request->session()->regenerate();
            $nonce = bin2hex(random_bytes(32));
            $request->session()->put([
                'bbs_google_nonce' => $nonce,
                'bbs_google_challenge' => $request->challenge,
                'bbs_google_started' => now()->timestamp,
            ]);

            return $this->provider()
                ->with(['nonce' => $nonce, 'prompt' => 'select_account'])->redirect();
        } catch (\Throwable $exception) {
            // Provider exceptions may contain credentials. Do not report them.
            return $this->frontend('error=googleUnavailable');
        }
    }

    public function callback(Request $request)
    {
        // Purpose comes only from the server-side OAuth session, never callback input.
        if ($request->session()->get('telegram_google_flow') === true) {
            return app(TelegramGoogleLinkBrowserController::class)->callback($request);
        }

        try {
            $challenge = $request->session()->pull('bbs_google_challenge');
            $started = $request->session()->pull('bbs_google_started');
            if (! $challenge || ! $started || now()->timestamp - $started > 600 || $request->has('error')) {
                return $this->frontend('error=googleRestart');
            }
            $identity = $this->provider()->user();
            $raw = $identity->getRaw();
            $email = $identity->getEmail();
            $subject = $identity->getId();
            if (! is_string($subject) || ($subject === '' || strlen($subject) > 255)
                || ! is_string($email) || strlen($email) > 255 || ! filter_var($email, FILTER_VALIDATE_EMAIL)
                || ($raw['email_verified'] ?? false) !== true) {
                return $this->frontend('error=googleEmailRequired');
            }
            $ticket = bin2hex(random_bytes(32));
            Cache::put('google-handoff:'.hash('sha256', $ticket), [
                'challenge' => $challenge,
                'subject' => $subject,
                'email' => $email,
                'name' => mb_substr(trim((string) $identity->getName()) ?: $email, 0, 255),
                'authoritative' => str_ends_with(strtolower($email), '@gmail.com') || ! empty($raw['hd']),
                'expires' => now()->timestamp + 180,
                'attempts' => 0,
            ], 180);

            return $this->frontend('handoff='.$ticket);
        } catch (\Throwable $exception) {
            return $this->frontend('error=googleFailed');
        } finally {
            $request->session()->forget(['state', 'code_verifier', 'bbs_google_nonce']);
        }
    }

    public function complete(Request $request, GoogleAccountResolver $resolver)
    {
        if (Validator::make($request->all(), [
            'handoff' => 'required|string|regex:/^[a-f0-9]{64}$/',
            'verifier' => 'required|string|regex:/^[a-f0-9]{64}$/',
            'link' => 'sometimes|boolean',
            'password' => 'sometimes|string|max:4096',
        ])->fails()) {
            return $this->failure('googleRestart');
        }
        $key = 'google-handoff:'.hash('sha256', $request->handoff);
        try {
            return Cache::lock($key.':lock', 15)->block(3, function () use ($request, $key, $resolver) {
                $handoff = Cache::get($key);
                if (! $handoff || $handoff['expires'] <= now()->timestamp
                    || ! hash_equals($handoff['challenge'], hash('sha256', $request->verifier))) {
                    return $this->failure('googleRestart');
                }
                if ($handoff['attempts'] >= 5) {
                    return $this->failure('googleLinkLimited', 429);
                }
                $result = DB::transaction(function () use ($request, $handoff, $resolver) {
                    $resolved = $resolver->resolve($handoff, $request->boolean('link'), $request->filled('password') ? $request->input('password') : null);
                    if (! isset($resolved['user'])) {
                        return $resolved;
                    }
                    $user = $resolved['user'];

                    return ['token' => $user->createToken('auth-token')->plainTextToken, 'user' => $user];
                });
                if (($result['code'] ?? null) === 'googleLinkPasswordInvalid') {
                    $handoff['attempts']++;
                    Cache::put($key, $handoff, max(1, $handoff['expires'] - now()->timestamp));
                } elseif (($result['status'] ?? null) !== 'link_required') {
                    Cache::forget($key);
                }

                return response()->json($result, isset($result['code']) ? 422 : 200)->header('Cache-Control', 'no-store');
            });
        } catch (UniqueConstraintViolationException $exception) {
            Cache::forget($key);

            return $this->failure('googleRestart');
        } catch (LockTimeoutException $exception) {
            return $this->failure('googleBusy', 429);
        } catch (\Throwable $exception) {
            return $this->failure('googleFailed', 503);
        }
    }
}
