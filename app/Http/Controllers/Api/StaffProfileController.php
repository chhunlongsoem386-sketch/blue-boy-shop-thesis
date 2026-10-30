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

    public function showWorkspace(Request $request): JsonResponse
    {
        $this->authorizeWorkspace($request);

        return response()->json(['user' => $this->payload($request->user())]);
    }

    public function update(Request $request): JsonResponse
    {
        return $this->updateProfile($request, false);
    }

    public function updateWorkspace(Request $request): JsonResponse
    {
        return $this->updateProfile($request, true);
    }

    private function updateProfile(Request $request, bool $workspace): JsonResponse
    {
        $this->authorizeProfile($request, $workspace);
        $this->rejectUnexpectedFields($request, ['name']);

        $input = $request->only('name');
        if (is_string($input['name'] ?? null)) {
            $input['name'] = preg_replace('/^\s+|\s+$/u', '', $input['name']);
        }

        $validated = Validator::make($input, [
            'name' => ['required', 'string', 'max:255', 'not_regex:/[\p{Cc}\p{Cf}]/u'],
        ])->validate();

        $user = DB::transaction(function () use ($request, $validated, $workspace): User {
            $user = User::whereKey($request->user()->getKey())->lockForUpdate()->firstOrFail();
            $this->authorizeProfileUser($user, $workspace);
            $user->name = $validated['name'];
            $user->save();

            return $user->fresh();
        });

        return response()->json(['user' => $this->payload($user)]);
    }

    public function updatePassword(Request $request): JsonResponse
    {
        return $this->updateProfilePassword($request, false);
    }

    public function updateWorkspacePassword(Request $request): JsonResponse
    {
        return $this->updateProfilePassword($request, true);
    }

    private function updateProfilePassword(Request $request, bool $workspace): JsonResponse
    {
        $this->authorizeProfile($request, $workspace);
        $this->rejectUnexpectedFields($request, ['current_password', 'password', 'password_confirmation']);

        $validator = Validator::make($request->only(['current_password', 'password', 'password_confirmation']), [
            'current_password' => ['required', 'string', 'max:4096'],
            'password' => ['required', 'string', 'min:8', 'max:4096', 'confirmed'],
            'password_confirmation' => ['required', 'string', 'max:4096'],
        ]);

        if ($validator->fails()) {
            return response()->json(['code' => 'invalidPassword'], 422);
        }

        return DB::transaction(function () use ($request, $workspace): JsonResponse {
            $user = User::whereKey($request->user()->getKey())->lockForUpdate()->firstOrFail();
            $this->authorizeProfileUser($user, $workspace);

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

    private function authorizeWorkspace(Request $request): void
    {
        abort_unless(in_array($request->user()->role, ['admin', 'staff'], true), 403);
    }

    private function authorizeProfile(Request $request, bool $workspace): void
    {
        if ($workspace) {
            $this->authorizeWorkspace($request);
            return;
        }

        $this->authorizeStaff($request);
    }

    private function authorizeProfileUser(User $user, bool $workspace): void
    {
        if ($workspace) {
            abort_unless(in_array($user->role, ['admin', 'staff'], true), 403);
            return;
        }

        abort_unless($user->role === 'staff', 403);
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
