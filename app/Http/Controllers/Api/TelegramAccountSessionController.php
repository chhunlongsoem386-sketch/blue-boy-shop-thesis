<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Services\TelegramAccountSessionService;
use App\Services\TelegramInitDataValidator;
use DomainException;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Validator;
use Laravel\Sanctum\PersonalAccessToken;
use LogicException;

class TelegramAccountSessionController extends Controller
{
    public function accounts(Request $request, TelegramInitDataValidator $validator, TelegramAccountSessionService $sessions): JsonResponse
    {
        return $this->handle($request, $validator, $sessions, 'accounts');
    }

    public function switchAccount(Request $request, TelegramInitDataValidator $validator, TelegramAccountSessionService $sessions): JsonResponse
    {
        return $this->handle($request, $validator, $sessions, 'switchAccount');
    }

    public function linkedAccounts(Request $request, TelegramInitDataValidator $validator, TelegramAccountSessionService $sessions): JsonResponse
    {
        return $this->handle($request, $validator, $sessions, 'linkedAccounts');
    }

    public function disconnectAccount(Request $request, TelegramInitDataValidator $validator, TelegramAccountSessionService $sessions): JsonResponse
    {
        return $this->handle($request, $validator, $sessions, 'disconnectAccount');
    }

    private function handle(Request $request, TelegramInitDataValidator $validator, TelegramAccountSessionService $sessions, string $action): JsonResponse
    {
        $failure = fn (string $code, int $status, string $message = 'Unable to manage BBS accounts. Please try again.') => response()->json([
            'code' => $code, 'message' => $message,
        ], $status)->header('Cache-Control', 'no-store');
        $user = $request->user();
        $token = $user?->currentAccessToken();
        if ($user?->role !== 'customer' || ! $request->bearerToken() || ! $token instanceof PersonalAccessToken
            || ($action !== 'accounts' && $token->name !== 'telegram-mini-app')) {
            return $failure('telegram_session_unavailable', 403);
        }
        $rules = ['init_data' => 'required|string|max:16384'];
        if (in_array($action, ['switchAccount', 'disconnectAccount'], true)) {
            $rules['link_id'] = ['required', 'string', 'regex:/\A[A-Za-z0-9]{64}\z/'];
        }
        if (array_diff(array_keys($request->all()), array_keys($rules)) || Validator::make($request->all(), $rules)->fails()) {
            return $failure('telegram_account_request_invalid', 422);
        }
        try {
            $data = $validator->validate($request->input('init_data'));
            if (! isset($data['telegram_user_id'])) {
                throw new DomainException;
            }
        } catch (DomainException) {
            return $failure('telegram_session_unverified', 401, 'Telegram session could not be verified. Reopen the Mini App.');
        } catch (LogicException) {
            return $failure('telegram_accounts_unavailable', 503);
        }
        try {
            $result = match ($action) {
                'switchAccount' => $sessions->switchAccount($user, $token, $data['telegram_user_id'], $request->input('link_id')),
                'disconnectAccount' => $sessions->disconnectAccount($user, $token, $data['telegram_user_id'], $request->input('link_id'), $request->input('init_data')),
                'linkedAccounts' => $sessions->linkedAccounts($user, $data['telegram_user_id']),
                default => $sessions->accounts($user, $data['telegram_user_id']),
            };
        } catch (DomainException $error) {
            return $failure($error->getMessage(), $error->getCode());
        } catch (\Throwable) {
            // Never report database bindings, token material or signed launch data.
            return $failure('telegram_accounts_unavailable', 503);
        }

        return response()->json($result)->header('Cache-Control', 'no-store');
    }
}
