<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Services\TelegramAccountLinkService;
use App\Services\TelegramInitDataValidator;
use App\Services\TelegramLoginService;
use App\Services\TelegramMembershipService;
use DomainException;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Validator;
use LogicException;

class TelegramMiniAppController extends Controller
{
    public function login(Request $request, TelegramInitDataValidator $validator, TelegramLoginService $login): JsonResponse
    {
        $failure = fn (string $message, int $status) => response()->json(['message' => $message], $status)->header('Cache-Control', 'no-store');
        if (array_diff(array_keys($request->all()), ['init_data', 'link_id'])
            || Validator::make($request->all(), ['init_data' => 'required|string|max:16384', 'link_id' => ['sometimes', 'required', 'string', 'regex:/\A[A-Za-z0-9]{64}\z/']])->fails()) {
            return $failure('Invalid Telegram login request.', 422);
        }
        try {
            $data = $validator->validate($request->input('init_data'));
            if (! isset($data['telegram_user_id'])) {
                throw new DomainException;
            }
        } catch (DomainException) {
            return $failure('Telegram session could not be verified. Reopen the Mini App.', 401);
        } catch (LogicException) {
            return $failure('Telegram login could not be completed.', 503);
        }
        try {
            $result = $login->login($data['telegram_user_id'], $request->input('link_id'));
        } catch (DomainException $exception) {
            return $failure($exception->getMessage(), $exception->getCode());
        } catch (\Throwable) {
            // Never expose or report database bindings or token material.
            return $failure('Telegram login could not be completed.', 503);
        }
        if (isset($result['retry_after'])) {
            return response()->json(['message' => 'Too many attempts. Please try again later.', 'retry_after' => $result['retry_after']], 429)
                ->header('Retry-After', (string) $result['retry_after'])->header('Cache-Control', 'no-store');
        }

        return response()->json($result, ($result['code'] ?? null) === 'telegram_account_selection_required' ? 409 : 200)->header('Cache-Control', 'no-store');
    }

    public function linkExisting(Request $request, TelegramInitDataValidator $validator, TelegramAccountLinkService $links): JsonResponse
    {
        $failure = fn (string $message, int $status) => response()->json(['message' => $message], $status)
            ->header('Cache-Control', 'no-store');
        $input = $request->only(['init_data', 'email', 'password']);
        if (is_string($input['email'] ?? null)) {
            $input['email'] = trim($input['email']);
        }
        if (Validator::make($input, [
            'init_data' => 'required|string|max:16384',
            'email' => 'required|string|email|max:255',
            'password' => 'required|string|max:4096',
        ])->fails()) {
            return $failure('Invalid linking request.', 422);
        }
        try {
            $data = $validator->validate($input['init_data']);
            if (! isset($data['telegram_user_id'])) {
                throw new DomainException;
            }
        } catch (DomainException) {
            return $failure('Telegram session could not be verified. Reopen the Mini App.', 401);
        } catch (LogicException) {
            return $failure('Account linking could not be completed.', 503);
        }
        try {
            $links->link($data['telegram_user_id'], $input['email'], $input['password']);
        } catch (DomainException $exception) {
            return $failure($exception->getMessage(), $exception->getCode());
        } catch (\Throwable) {
            // Database/cache exceptions may contain bindings. Never report credentials.
            return $failure('Account linking could not be completed.', 503);
        }

        return response()->json(['linked' => true])->header('Cache-Control', 'no-store');
    }

    public function linkStatus(Request $request, TelegramInitDataValidator $validator, TelegramMembershipService $memberships): JsonResponse
    {
        $failure = fn (int $status) => response()->json([
            'valid' => false,
            'message' => 'Telegram account check failed.',
        ], $status)->header('Cache-Control', 'no-store');

        if (Validator::make($request->all(), ['init_data' => 'required|string|max:16384'])->fails()) {
            return $failure(422);
        }
        try {
            $data = $validator->validate($request->input('init_data'));
        } catch (DomainException) {
            return $failure(401);
        } catch (LogicException) {
            return $failure(503);
        }
        if (! isset($data['telegram_user_id'])) {
            return $failure(401);
        }

        $subject = $data['telegram_user_id'];
        $identity = $memberships->findIdentityBySubject($subject);
        $links = $memberships->listCustomerLinksForSubject($subject);
        // Preserve safe rejection of malformed/non-customer relationships.
        if ($identity && $identity->accountLinks()->count() !== $links->count()) {
            return $failure(403);
        }
        if ($links->isEmpty()) {
            return response()->json(['valid' => true, 'linked' => false])->header('Cache-Control', 'no-store');
        }
        $accounts = $links->map(fn ($link) => $memberships->safeAccount($link))->values()->all();
        $response = [
            'valid' => true, 'linked' => true, 'accounts' => $accounts,
            'requires_account_selection' => count($accounts) > 1,
        ];
        if (count($accounts) === 1) {
            $response['account'] = ['name' => $accounts[0]['name'], 'email' => $accounts[0]['email']];
        }

        // No singular account for multiple links: the old UI safely refuses this
        // unsupported shape instead of displaying or logging into an arbitrary user.
        return response()->json($response)->header('Cache-Control', 'no-store');
    }

    public function validateInitData(Request $request, TelegramInitDataValidator $validator): JsonResponse
    {
        $failure = fn (int $status) => response()->json([
            'valid' => false,
            'message' => 'Telegram session validation failed.',
        ], $status)->header('Cache-Control', 'no-store');

        if (Validator::make($request->all(), ['init_data' => 'required|string|max:16384'])->fails()) {
            return $failure(422);
        }

        try {
            $data = $validator->validate($request->input('init_data'));
        } catch (DomainException) {
            return $failure(401);
        } catch (LogicException) {
            return $failure(503);
        }

        $user = [];
        if (isset($data['telegram_user_id'])) {
            $user['id'] = $data['telegram_user_id'];
        }
        foreach (['first_name', 'last_name', 'username', 'language_code'] as $field) {
            if (array_key_exists($field, $data)) {
                $user[$field] = $data[$field];
            }
        }

        return response()->json([
            'valid' => true,
            'telegram_user' => (object) $user,
            'auth_date' => $data['auth_date'],
        ])->header('Cache-Control', 'no-store');
    }
}
