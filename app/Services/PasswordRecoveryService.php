<?php
namespace App\Services;

use App\Models\User;
use Carbon\Carbon;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Hash;
use Illuminate\Support\Facades\Mail;
use Illuminate\Support\Facades\RateLimiter;

class PasswordRecoveryService
{
    // Existing password_otps storage is reused for both entry points.
    // A verified proof replaces the OTP, so verification and reset are single-use.
    public function run(int $userId, string $action, array $input, bool $account = false): array
    {
        return DB::transaction(function () use ($userId, $action, $input, $account) {
            $user = User::whereKey($userId)->lockForUpdate()->firstOrFail();
            if ($account && ($user->role !== 'customer' || ! $user->email_verified_at)) {
                return ['status' => 403, 'code' => 'unverified'];
            }
            $row = DB::table('password_otps')->where('email', $user->email)->orderByDesc('id')->first();
            $key = 'password-recovery-verify:'.$user->id;
            if ($action === 'send') {
                if ($row && Carbon::parse($row->expires_at)->isFuture()) {
                    $wait = max(0, (int) ceil(now()->diffInSeconds(Carbon::parse($row->updated_at)->addSeconds(60), false)));
                    if ($row->attempts >= 3) $wait = max($wait, (int) ceil(now()->diffInSeconds(Carbon::parse($row->expires_at), false)));
                    if ($wait > 0) return ['status' => 429, 'code' => 'cooldown', 'seconds_left' => $wait];
                }
                $sends = $row && Carbon::parse($row->expires_at)->isFuture() ? $row->attempts + 1 : 1;
                do {
                    $code = (string) random_int(100000, 999999);
                } while ($row && (preg_match('/^\d{6}$/', $row->code) ? hash_equals($row->code, $code) : (str_starts_with($row->code, '$') && Hash::check($code, $row->code))));
                DB::table('password_otps')->where('email', $user->email)->delete();
                $id = DB::table('password_otps')->insertGetId(['email' => $user->email, 'code' => Hash::make($code), 'attempts' => $sends, 'expires_at' => now()->addMinutes(5), 'created_at' => now(), 'updated_at' => now()]);
                try {
                    Mail::raw("Your password reset code is: {$code}", function ($message) use ($user) {
                        $message->to($user->email)->subject('Password Reset Code');
                    });
                } catch (\Throwable $e) {
                    // Retain cooldown after delivery failure; disable the undelivered OTP.
                    DB::table('password_otps')->where('id', $id)->update(['code' => 'disabled']);
                    return ['status' => 503, 'code' => 'failed'];
                }
                return ['status' => 200, 'code' => 'sent', 'cooldown' => 60, 'message' => ($sends > 1 ? 'New code' : 'Code').' sent. You have '.(3 - $sends).' attempts left.'];
            }
            if (! $row || ! Carbon::parse($row->expires_at)->isFuture()) return ['status' => 400, 'code' => 'expired', 'message' => 'Reset code has expired'];
            if (RateLimiter::tooManyAttempts($key, 5)) return ['status' => 429, 'code' => 'limited'];
            if ($action === 'finish') {
                $expected = 'verified:'.hash('sha256', $input['proof'].'|'.$user->id.'|'.$user->password);
                $valid = hash_equals($row->code, $expected);
            } else {
                // Support already-issued legacy codes until their five-minute expiry.
                $valid = preg_match('/^\d{6}$/', $row->code)
                    ? hash_equals($row->code, $input['code'])
                    : (str_starts_with($row->code, '$') && Hash::check($input['code'], $row->code));
            }
            if (! $valid) {
                RateLimiter::hit($key, 300);
                return ['status' => 400, 'code' => 'invalid', 'message' => 'Invalid reset code'];
            }
            if ($action === 'verify') {
                $proof = bin2hex(random_bytes(32));
                DB::table('password_otps')->where('id', $row->id)->update(['code' => 'verified:'.hash('sha256', $proof.'|'.$user->id.'|'.$user->password)]);
                return ['status' => 200, 'code' => 'verified', 'proof' => $proof];
            }
            $user->password = Hash::make($input['password']);
            $user->save();
            DB::table('password_otps')->where('email', $user->email)->delete();
            return ['status' => 200, 'code' => 'success', 'message' => 'Password reset successful'];
        });
    }
}
