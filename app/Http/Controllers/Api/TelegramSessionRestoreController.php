<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\Customer;
use App\Services\TelegramInitDataValidator;
use App\Services\TelegramMembershipService;
use DomainException;
use Illuminate\Http\Request;
use LogicException;

class TelegramSessionRestoreController extends Controller
{
    public function __invoke(Request $request, TelegramInitDataValidator $validator, TelegramMembershipService $memberships)
    {
        $user = $request->user();
        abort_unless($user?->role === 'customer', 403);
        $request->validate(['init_data' => 'required|string|max:16384']);
        abort_if(array_diff(array_keys($request->all()), ['init_data']) !== [], 422);
        try {
            $data = $validator->validateSignatureOnly($request->input('init_data'));
        } catch (DomainException) {
            return response()->json(['restored' => false, 'code' => 'invalid_telegram_signature'], 403);
        } catch (LogicException) {
            return response()->json(['restored' => false, 'code' => 'restore_unavailable'], 503);
        }
        $subject = $data['telegram_user_id'] ?? null;
        $link = $subject ? $memberships->findCustomerLinkForSubjectAndUser($subject, $user->id) : null;
        if (! $link || ! Customer::where('user_id', $user->id)->exists()) {
            return response()->json(['restored' => false, 'code' => 'telegram_account_mismatch'], 403);
        }

        return response()->json(['restored' => true, 'user' => $user->only([
            'id', 'name', 'email', 'role', 'email_verified_at', 'profile_photo_url',
        ])])->header('Cache-Control', 'no-store');
    }
}
