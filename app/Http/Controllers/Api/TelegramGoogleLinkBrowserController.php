<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\TelegramGoogleLinkIntent;
use App\Services\OAuth\GoogleProvider;
use App\Services\TelegramGoogleLinkService;
use DomainException;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Validator;
use Laravel\Socialite\Facades\Socialite;

class TelegramGoogleLinkBrowserController extends Controller
{
    public function __construct(private TelegramGoogleLinkService $links) {}

    private function page(string $state, array $data = [], int $status = 200, ?string $publicId = null)
    {
        // Intent locale is presentation metadata, including on expired/error pages.
        // No challenge secret or browser-controlled locale is used here.
        $intent = $publicId ? TelegramGoogleLinkIntent::where('public_id', $publicId)->first(['locale', 'expires_at']) : null;
        $locale = TelegramGoogleLinkIntent::resolveLocale($intent?->locale);
        if ($state === 'failed' && $intent?->expires_at?->lte(now())) {
            $state = 'expired';
        }

        return response()->view('auth.telegram-google-link', ['state' => $state, 'locale' => $locale, ...$data], $status)->withHeaders([
            'Cache-Control' => 'no-store', 'Referrer-Policy' => 'no-referrer', 'X-Frame-Options' => 'DENY',
            'Content-Security-Policy' => "default-src 'none'; style-src 'unsafe-inline'; form-action 'self' https://accounts.google.com; base-uri 'none'; frame-ancestors 'none'",
        ]);
    }

    private function provider()
    {
        // Reuse the registered callback URI; server-side purpose dispatch separates flows.
        return Socialite::buildProvider(GoogleProvider::class, config('services.google'))->enablePKCE();
    }

    public function show(string $publicId)
    {
        try {
            $intent = $this->links->browserIntent($publicId);
            if ($intent->oauth_attempt_hash) {
                return $this->page('failed', [], 409, publicId: $publicId);
            }

            return $this->page('start', ['publicId' => $publicId], publicId: $publicId);
        } catch (\Throwable) {
            return $this->page('failed', [], 410, publicId: $publicId);
        }
    }

    public function start(Request $request, string $publicId)
    {
        $attempt = null;
        try {
            if (array_diff(array_keys($request->all()), ['_token'])) {
                return $this->page('failed', [], 422, publicId: $publicId);
            }
            $attempt = $this->links->beginBrowser($publicId);
            $request->session()->regenerate();
            $request->session()->forget(['bbs_google_challenge', 'bbs_google_started', 'telegram_google_proof', 'state', 'code_verifier']);
            $nonce = bin2hex(random_bytes(32));
            $request->session()->put(['telegram_google_flow' => true, 'telegram_google_attempt' => $attempt, 'bbs_google_nonce' => $nonce]);

            return $this->provider()->with(['nonce' => $nonce, 'prompt' => 'select_account'])->redirect()
                ->withHeaders(['Cache-Control' => 'no-store', 'Referrer-Policy' => 'no-referrer']);
        } catch (\Throwable) {
            if ($attempt) {
                $this->fail($attempt);
                $request->session()->forget(['telegram_google_attempt', 'bbs_google_nonce', 'state', 'code_verifier']);
            }

            return $this->page('failed', [], 422, publicId: $publicId);
        }
    }

    public function callback(Request $request)
    {
        $attempt = $request->session()->pull('telegram_google_attempt');
        $publicId = is_array($attempt) ? ($attempt['public_id'] ?? null) : null;
        try {
            if (! is_array($attempt) || $request->has('error')) {
                throw new DomainException;
            }
            $this->links->browserAttempt($attempt);
            $google = $this->provider()->user(); // Stateful PKCE and custom OIDC/nonce verification.
            $raw = $google->getRaw();
            $subject = $google->getId();
            $email = $google->getEmail();
            if (! is_string($subject) || $subject === '' || strlen($subject) > 255
                || ! is_string($email) || strlen($email) > 255 || ! filter_var($email, FILTER_VALIDATE_EMAIL)
                || ($raw['email_verified'] ?? false) !== true) {
                throw new DomainException;
            }
            $identity = [
                'subject' => $subject, 'email' => $email,
                'name' => mb_substr(trim((string) $google->getName()) ?: $email, 0, 255),
                'authoritative' => str_ends_with(strtolower($email), '@gmail.com') || ! empty($raw['hd']),
            ];
            $result = $this->links->completeGoogle($attempt, $identity);
            if ($result['status'] === 'link_required') {
                // Only verified claims; no Google tokens or passwords are stored.
                $request->session()->put('telegram_google_proof', ['attempt' => $attempt, 'identity' => $identity]);

                return $this->page('password', ['email' => $result['email']], publicId: $publicId);
            }

            return $this->page('completed', publicId: $publicId);
        } catch (\Throwable) {
            if (is_array($attempt)) {
                $this->fail($attempt);
            }
            $request->session()->forget('telegram_google_proof');

            return $this->page('failed', [], 422, publicId: $publicId);
        } finally {
            $request->session()->forget(['state', 'code_verifier', 'bbs_google_nonce']);
        }
    }

    public function complete(Request $request)
    {
        $proof = $request->session()->get('telegram_google_proof');
        $publicId = $proof['attempt']['public_id'] ?? null;
        try {
            if (! is_array($proof)) {
                return $this->page('failed', [], 422, publicId: $publicId);
            }
            if (array_diff(array_keys($request->all()), ['password', '_token'])
                || Validator::make($request->all(), ['password' => 'required|string|max:4096'])->fails()) {
                return $this->page('password', ['email' => $proof['identity']['email'], 'passwordError' => true], 422, publicId: $publicId);
            }
            $result = $this->links->completeGoogle($proof['attempt'], $proof['identity'], true, $request->input('password'));
            if ($result['status'] === 'link_required') {
                return $this->page('password', ['email' => $result['email'], 'passwordError' => true], 422, publicId: $publicId);
            }
            $request->session()->forget('telegram_google_proof');

            return $this->page('completed', publicId: $publicId);
        } catch (\Throwable) {
            if (is_array($proof)) {
                $this->fail($proof['attempt']);
            }
            $request->session()->forget('telegram_google_proof');

            return $this->page('failed', [], 422, publicId: $publicId);
        }
    }

    private function fail(array $attempt): void
    {
        try {
            $this->links->failBrowser($attempt);
        } catch (\Throwable) { /* No sensitive exception logging. */
        }
    }
}
