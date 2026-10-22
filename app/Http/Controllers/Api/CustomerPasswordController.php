<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\User;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Hash;
use Illuminate\Support\Facades\Validator;

class CustomerPasswordController extends Controller
{
    public function update(Request $request)
    {
        abort_unless($request->user()->role === 'customer', 403);
        if (array_diff(array_keys($request->all()), ['current_password', 'password', 'password_confirmation'])) {
            return response()->json(['code' => 'failed'], 422);
        }
        $validator = Validator::make($request->only(['current_password', 'password', 'password_confirmation']), [
            'current_password' => ['required', 'string', 'max:4096'],
            'password' => ['required', 'string', 'min:8', 'max:4096', 'confirmed'],
            'password_confirmation' => ['required', 'string', 'max:4096'],
        ]);
        if ($validator->fails()) {
            $failed = $validator->failed();
            $code = isset($failed['password']['Confirmed']) ? 'mismatch'
                : (isset($failed['password']['Min']) || isset($failed['password']['Required']) ? 'tooShort' : 'failed');
            return response()->json(['code' => $code], 422);
        }

        return DB::transaction(function () use ($request) {
            $user = User::whereKey($request->user()->id)->lockForUpdate()->firstOrFail();
            abort_unless($user->role === 'customer', 403);
            if (! Hash::check($request->current_password, $user->password)) {
                return response()->json(['code' => 'incorrect'], 422);
            }
            if (Hash::check($request->password, $user->password)) {
                return response()->json(['code' => 'same'], 422);
            }
            $user->password = Hash::make($request->password);
            $user->save();
            // Preserve existing Sanctum/session behavior; never return credentials.
            return response()->json(['code' => 'success']);
        });
    }
}
