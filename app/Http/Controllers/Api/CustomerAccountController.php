<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\User;
use App\Services\CustomerProfileService;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Validator;

class CustomerAccountController extends Controller
{
    private function payload(User $user): array
    {
        return [
            'user' => $user->only(['id', 'name', 'email', 'role', 'profile_photo', 'profile_photo_url', 'email_verified_at', 'created_at']),
            'customer' => ['phone' => $user->customer?->phone],
        ];
    }

    public function show(Request $request)
    {
        abort_unless($request->user()->role === 'customer', 403);
        return response()->json($this->payload($request->user()));
    }

    public function update(Request $request, CustomerProfileService $profiles)
    {
        abort_unless($request->user()->role === 'customer', 403);
        // Reject all fields outside the two editable attributes, including ownership IDs.
        if (array_diff(array_keys($request->all()), ['name', 'phone'])) {
            return response()->json(['code' => 'accountInvalidFields'], 422);
        }
        $input = $request->only(['name', 'phone']);
        if (is_string($input['name'] ?? null)) {
            $input['name'] = preg_replace('/^\s+|\s+$/u', '', $input['name']);
        }
        if (is_string($input['phone'] ?? null)) {
            $phone = preg_replace('/[\s().-]+/u', '', $input['phone']);
            if (str_starts_with($phone, '0')) $phone = '+855'.substr($phone, 1);
            elseif (str_starts_with($phone, '855')) $phone = '+'.$phone;
            $input['phone'] = $phone === '' ? null : $phone;
        }
        $validated = Validator::make($input, [
            'name' => ['required', 'string', 'max:255', 'not_regex:/[\p{Cc}\p{Cf}]/u'],
            'phone' => ['nullable', 'string', 'regex:/^\+855[1-9][0-9]{7,8}$/'],
        ])->validate();

        $result = DB::transaction(function () use ($request, $profiles, $validated) {
            $user = User::whereKey($request->user()->id)->lockForUpdate()->firstOrFail();
            abort_unless($user->role === 'customer', 403);
            $user->name = $validated['name'];
            $user->save();
            $customer = $profiles->ensureProfileForUser($user);
            if (array_key_exists('phone', $validated)) {
                $customer->phone = $validated['phone'];
                $customer->save();
            }
            return $this->payload($user->fresh());
        });
        return response()->json($result);
    }
}
