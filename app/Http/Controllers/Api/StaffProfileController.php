<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\User;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Hash;
use Illuminate\Support\Facades\Validator;

class StaffProfileController extends Controller
{
    public function show(Request $request): JsonResponse
    {
        $this->authorizeStaff($request);

        return response()->json(['user' => $this->payload($request->user())]);
    }

    public function update(Request $request): JsonResponse
    {
        $this->authorizeStaff($request);
        $this->rejectUnexpectedFields($request, ['name']);

        $input = $request->only('name');
        if (is_string($input['name'] ?? null)) {
            $input['name'] = preg_replace('/^\s+|\s+$/u', '', $input['name']);
        }

        $validated = Validator::make($input, [
            'name' => ['required', 'string', 'max:255', 'not_regex:/[\p{Cc}\p{Cf}]/u'],
        ])->validate();

        $user = DB::transaction(function () use ($request, $validated): User {
            $user = User::whereKey($request->user()->getKey())->lockForUpdate()->firstOrFail();
            abort_unless($user->role === 'staff', 403);
            $user->name = $validated['name'];
            $user->save();

            return $user->fresh();
        });

        return response()->json(['user' => $this->payload($user)]);
    }

    public function updatePassword(Request $request): JsonResponse
    {
        $this->authorizeStaff($request);
        $this->rejectUnexpectedFields($request, ['current_password', 'password', 'password_confirmation']);

        $validator = Validator::make($request->only(['current_password', 'password', 'password_confirmation']), [
            'current_password' => ['required', 'string', 'max:4096'],
            'password' => ['required', 'string', 'min:8', 'max:4096', 'confirmed'],
            'password_confirmation' => ['required', 'string', 'max:4096'],
        ]);

        if ($validator->fails()) {
            return response()->json(['code' => 'invalidPassword'], 422);
        }

        return DB::transaction(function () use ($request): JsonResponse {
            $user = User::whereKey($request->user()->getKey())->lockForUpdate()->firstOrFail();
            abort_unless($user->role === 'staff', 403);

            $currentPassword = (string) $request->input('current_password');
            $newPassword = (string) $request->input('password');

            if (! Hash::check($currentPassword, $user->password)) {
                return response()->json(['code' => 'incorrectPassword'], 422);
            }

            if (Hash::check($newPassword, $user->password)) {
                return response()->json(['code' => 'samePassword'], 422);
            }

            $user->password = $newPassword;
            $user->save();

            return response()->json(['code' => 'passwordUpdated']);
        });
    }

    private function authorizeStaff(Request $request): void
    {
        abort_unless($request->user()->role === 'staff', 403);
    }

    private function rejectUnexpectedFields(Request $request, array $allowed): void
    {
        if (array_diff(array_keys($request->all()), $allowed)) {
            abort(response()->json(['code' => 'invalidFields'], 422));
        }
    }

    private function payload(User $user): array
    {
        return $user->only([
            'id', 'name', 'email', 'role', 'profile_photo', 'profile_photo_url',
            'email_verified_at', 'created_at', 'updated_at',
        ]);
    }
}
