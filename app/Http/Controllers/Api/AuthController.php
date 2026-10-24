<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\User;
use App\Services\PasswordRecoveryService;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Auth;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Hash;
use Illuminate\Support\Facades\Validator;

class AuthController extends Controller
{
    private const DUMMY_PASSWORD_HASH = '$2y$12$92IXUNpkjO0rOQ5byMi.Ye4oKoEa3Ro9llC/.og/at2uheWG/igi.';

    // ================= LOGIN =================
    public function login(Request $request)
    {
        $validator = Validator::make($request->all(), [
            'email' => 'required|email',
            'password' => 'required',
        ]);

        if ($validator->fails()) {
            return response()->json([
                'message' => 'Validation failed',
                'errors' => $validator->errors(),
            ], 422);
        }

        return DB::transaction(function () use ($request) {
            // Serialize token issuance with account deactivation.
            $user = User::where('email', $request->email)->lockForUpdate()->first();
            $passwordMatches = Hash::check($request->password, $user?->getAuthPassword() ?? self::DUMMY_PASSWORD_HASH);
            if (! $user || ! $passwordMatches) {
                return response()->json(['message' => 'Invalid email or password'], 401);
            }

            // Reveal the account state only after its password has been verified.
            if (! $user->is_active) {
                return response()->json([
                    'message' => 'This account has been deactivated. Please contact support for assistance.',
                    'code' => 'account_deactivated',
                ], 403);
            }

            // Keep the existing Laravel guard/session behavior for active users.
            if (! Auth::attempt($request->only('email', 'password'))) {
                return response()->json(['message' => 'Invalid email or password'], 401);
            }

            return response()->json([
                'message' => 'Login successful',
                'token' => $user->createToken('auth-token')->plainTextToken,
                'user' => $user,
            ]);
        }, 3);
    }

    // ================= LOGOUT =================
    public function logout(Request $request)
    {
        $request->user()->currentAccessToken()->delete();

        return response()->json([
            'message' => 'Logout successful',
        ]);
    }

    // ================= CURRENT USER =================
    public function me(Request $request)
    {
        return response()->json($request->user());
    }

    // ================= SEND RESET CODE =================
    public function sendResetCode(Request $request, PasswordRecoveryService $service)
    {
        $validator = Validator::make($request->all(), ['email' => 'required|email|exists:users,email']);
        if ($validator->fails()) {
            return response()->json(['message' => 'Email not found or invalid'], 422);
        }
        $result = $service->run(User::where('email', $request->email)->firstOrFail()->id, 'send', []);
        $status = $result['status'];
        unset($result['status']);

        return response()->json($result, $status);
    }

    public function resetPassword(Request $request, PasswordRecoveryService $service)
    {
        $input = $request->validate(['email' => 'required|email|exists:users,email', 'code' => ['required', 'string', 'regex:/^[0-9]{6}$/'], 'password' => 'required|string|min:6|confirmed']);
        $result = $service->run(User::where('email', $request->email)->firstOrFail()->id, 'reset', $input);
        $status = $result['status'];
        unset($result['status']);

        return response()->json($result, $status);
    }
}
