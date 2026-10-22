<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Services\AccountEmailChangeService;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Validator;
use Laravel\Sanctum\PersonalAccessToken;

class CustomerEmailChangeController extends Controller
{
    private function handle(Request $request, AccountEmailChangeService $service, string $action, array $rules)
    {
        abort_unless($request->user()->role === 'customer', 403);
        $token = $request->user()->currentAccessToken();
        // BBS authenticates its SPA with persisted Sanctum bearer tokens.
        abort_unless($token instanceof PersonalAccessToken && $token->exists, 403);
        if (array_diff(array_keys($request->all()), array_keys($rules))) {
            return response()->json(['code' => 'invalidInput'], 422);
        }
        $input = $request->only(array_keys($rules));
        if (is_string($input['new_email'] ?? null)) {
            $input['new_email'] = mb_strtolower(trim($input['new_email']));
        }
        $validator = Validator::make($input, $rules);
        if ($validator->fails()) {
            return response()->json(['code' => 'invalidInput'], 422);
        }
        $result = $service->run($request->user()->id, hash('sha256', 'sanctum:'.$token->id), $action, $validator->validated());
        $status = $result['status'];
        unset($result['status']);

        return response()->json($result, $status)->header('Cache-Control', 'no-store');
    }

    public function start(Request $request, AccountEmailChangeService $service)
    {
        return $this->handle($request, $service, 'start', ['current_password' => 'required|string|max:4096', 'new_email' => 'required|string|email|max:255']);
    }

    public function resend(Request $request, AccountEmailChangeService $service)
    {
        return $this->handle($request, $service, 'resend', ['challenge_token' => 'required|string|size:64|regex:/^[a-f0-9]+$/']);
    }

    public function verify(Request $request, AccountEmailChangeService $service)
    {
        return $this->handle($request, $service, 'verify', ['challenge_token' => 'required|string|size:64|regex:/^[a-f0-9]+$/', 'code' => 'required|string|regex:/^[0-9]{6}$/']);
    }
}
