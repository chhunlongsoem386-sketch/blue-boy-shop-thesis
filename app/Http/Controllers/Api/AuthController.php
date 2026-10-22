<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\User;
use App\Services\PasswordRecoveryService;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Auth;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Validator;

class AuthController extends Controller
{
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
            if (! $user || ! $user->is_active || ! Auth::attempt($request->only('email', 'password'))) {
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
