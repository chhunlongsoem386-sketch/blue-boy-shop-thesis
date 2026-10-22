<?php
namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Services\PasswordRecoveryService;
use Illuminate\Http\Request;

class CustomerRecoveryController extends Controller
{
    private function handle(Request $request, PasswordRecoveryService $service, string $action, array $rules)
    {
        abort_unless($request->user()->role === 'customer', 403);
        if (array_diff(array_keys($request->all()), array_keys($rules))) return response()->json(['code' => 'failed'], 422);
        $input = $request->validate($rules);
        $result = $service->run($request->user()->id, $action, $input, true);
        $status = $result['status']; unset($result['status']);
        return response()->json($result, $status)->header('Cache-Control', 'no-store');
    }
    public function send(Request $request, PasswordRecoveryService $service) { return $this->handle($request, $service, 'send', []); }
    public function verify(Request $request, PasswordRecoveryService $service) { return $this->handle($request, $service, 'verify', ['code' => ['required','string','regex:/^[0-9]{6}$/']]); }
    public function reset(Request $request, PasswordRecoveryService $service) { return $this->handle($request, $service, 'finish', ['proof' => ['required','string','regex:/^[a-f0-9]{64}$/'], 'password' => ['required','string','min:8','max:4096','confirmed'], 'password_confirmation' => ['required','string','max:4096']]); }
}
