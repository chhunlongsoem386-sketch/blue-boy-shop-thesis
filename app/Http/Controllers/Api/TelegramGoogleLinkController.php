<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\TelegramGoogleLinkIntent;
use App\Services\TelegramGoogleLinkService;
use App\Services\TelegramInitDataValidator;
use DomainException;
use Illuminate\Database\UniqueConstraintViolationException;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\RateLimiter;
use Illuminate\Support\Facades\Validator;
use LogicException;

class TelegramGoogleLinkController extends Controller
{
    public function __construct(private TelegramGoogleLinkService $links, private TelegramInitDataValidator $validator) {}

    public function start(Request $request)
    {
        return $this->handle($request, 'start');
    }

    public function status(Request $request)
    {
        return $this->handle($request, 'status');
    }

    public function confirm(Request $request)
    {
        return $this->handle($request, 'confirm');
    }

    private function error(string $code, int $status)
    {
        return response()->json(['code' => $code, 'message' => 'Unable to complete the account connection. Please restart from Telegram.'], $status)
            ->header('Cache-Control', 'no-store');
    }

    private function handle(Request $request, string $action)
    {
        $rules = ['init_data' => 'required|string|max:16384'];
        if ($action === 'start') {
            $rules['locale'] = 'sometimes|required|string|in:en,km,zh';
        } else {
            $rules += ['challenge_id' => 'required|string|regex:/\A[a-f0-9]{64}\z/', 'challenge_secret' => 'required|string|regex:/\A[a-f0-9]{64}\z/'];
        }
        if (array_diff(array_keys($request->all()), array_keys($rules)) || Validator::make($request->all(), $rules)->fails()) {
            return $this->error('telegramGoogleInvalidRequest', 422);
        }
        try {
            // A new challenge must begin with fresh initData. Existing challenge
            // status/confirmation still verify Telegram's signature and subject,
            // while the short-lived challenge supplies the freshness boundary.
            $data = $action === 'start'
                ? $this->validator->validate($request->input('init_data'))
                : $this->validator->validateGoogleLinkContinuation($request->input('init_data'));
            $subject = $data['telegram_user_id'] ?? null;
            if (! $subject) {
                throw new DomainException;
            }
        } catch (DomainException) {
            return $this->error('telegramGoogleLaunchInvalid', 401);
        } catch (LogicException) {
            return $this->error('telegramGoogleUnavailable', 503);
        }
        try {
            if ($action === 'start') {
                $uri = parse_url((string) config('services.google.redirect'));
                if (! config('services.google.client_id') || ! config('services.google.client_secret')
                    || ! in_array($uri['scheme'] ?? '', ['http', 'https'], true) || empty($uri['host'])) {
                    return $this->error('telegramGoogleUnavailable', 503);
                }
                $key = 'telegram-google-start:'.hash('sha256', $subject);
                if (RateLimiter::tooManyAttempts($key, 5)) {
                    return $this->error('telegramGoogleLimited', 429);
                }
                RateLimiter::hit($key, 300);
                $ttl = TelegramGoogleLinkService::ttlSeconds();
                $result = $this->links->start($subject, TelegramGoogleLinkIntent::resolveLocale($request->input('locale'), $data['language_code'] ?? null));
                $origin = $uri['scheme'].'://'.$uri['host'].(isset($uri['port']) ? ':'.$uri['port'] : '');

                return response()->json([
                    'challenge_id' => $result['intent']->public_id,
                    'challenge_secret' => $result['secret'],
                    'browser_start_url' => $origin.'/auth/google/telegram/'.$result['intent']->public_id,
                    'expires_in' => $ttl,
                ], 201)->header('Cache-Control', 'no-store');
            }
            if ($action === 'status') {
                $result = $this->links->status($request->challenge_id, $request->challenge_secret, $subject);
            } else {
                $this->links->confirm($request->challenge_id, $request->challenge_secret, $subject);
                $result = ['linked' => true];
            }

            return response()->json($result)->header('Cache-Control', 'no-store');
        } catch (DomainException $exception) {
            return $this->error($exception->getMessage(), $exception->getCode());
        } catch (UniqueConstraintViolationException) {
            return $this->error('telegramGoogleConflict', 409);
        } catch (\Throwable) {
            // Never report provider/request exceptions that might contain secrets.
            return $this->error('telegramGoogleUnavailable', 503);
        }
    }
}
