<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Mail\RegistrationVerification;
use App\Models\RegistrationChallenge;
use App\Models\User;
use App\Services\CustomerProfileService;
use Illuminate\Database\UniqueConstraintViolationException;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Hash;
use Illuminate\Support\Facades\Mail;
use Illuminate\Support\Facades\RateLimiter;
use Illuminate\Support\Facades\Validator;

class RegistrationVerificationController extends Controller
{
    private function error(string $code, int $status = 422, array $extra = [])
    {
        return response()->json(['code' => $code, ...$extra], $status);
    }

    private function emailLimit(string $email): bool
    {
        $key = 'registration-email:'.hash('sha256', strtolower($email));
        if (RateLimiter::tooManyAttempts($key, 5)) {
            return false;
        }
        RateLimiter::hit($key, 3600);

        return true;
    }

    private function rotate(RegistrationChallenge $challenge): array
    {
        $token = bin2hex(random_bytes(32));
        // Ensure the replacement code differs from the immediately previous code.
        do {
            $code = str_pad((string) random_int(0, 999999), 6, '0', STR_PAD_LEFT);
        } while ($challenge->otp_hash && Hash::check($code, $challenge->otp_hash));
        $challenge->token_hash = hash('sha256', $token);
        $challenge->otp_hash = Hash::make($code);
        $challenge->expires_at = now()->addMinutes(10);
        $challenge->resend_at = now()->addSeconds(60);
        $challenge->save();

        return [$challenge, $token, $code];
    }

    private function deliver(array $issued)
    {
        [$challenge, $token, $code] = $issued;
        try {
            Mail::to($challenge->email)->send(new RegistrationVerification($code));
        } catch (\Throwable $exception) {
            // Do not log transport exceptions: they may contain mail content/credentials.
            // Disable this code, preserving a challenge that can be retried after cooldown.
            RegistrationChallenge::whereKey($challenge->id)
                ->where('otp_hash', $challenge->otp_hash)
                ->update(['expires_at' => now()]);

            return $this->error('verificationDeliveryFailed', 503, [
                'challenge_token' => $token, 'retry_after' => 60,
            ]);
        }

        return response()->json(['challenge_token' => $token, 'retry_after' => 60, 'expires_in' => 600], 202);
    }

    public function register(Request $request)
    {
        $validator = Validator::make($request->all(), [
            'name' => 'required|string|max:255',
            'email' => 'required|email|max:255|unique:users,email',
            'password' => 'required|string|min:6|confirmed',
        ]);
        if ($validator->fails()) {
            return $this->error(isset($validator->failed()['email']['Unique']) ? 'verificationEmailTaken' : 'verificationRegistrationInvalid', 422);
        }
        if (! $this->emailLimit($request->email)) {
            return $this->error('verificationRateLimited', 429);
        }
        $challenge = new RegistrationChallenge([
            'name' => $request->name, 'email' => $request->email,
            'password_hash' => Hash::make($request->password),
            'registration_expires_at' => now()->addHour(),
        ]);

        return $this->deliver($this->rotate($challenge));
    }

    private function validateToken(Request $request): bool
    {
        return ! Validator::make($request->all(), ['challenge_token' => 'required|string|size:64|regex:/^[a-f0-9]+$/'])->fails();
    }

    private function lockedChallenge(Request $request): ?RegistrationChallenge
    {
        return RegistrationChallenge::where('token_hash', hash('sha256', $request->challenge_token))
            ->lockForUpdate()->first();
    }

    public function verify(Request $request, CustomerProfileService $profiles)
    {
        if (! $this->validateToken($request) || Validator::make($request->all(), ['code' => 'required|string|regex:/^[0-9]{6}$/'])->fails()) {
            return $this->error('verificationInvalidCode');
        }
        try {
            return DB::transaction(function () use ($request, $profiles) {
                $challenge = $this->lockedChallenge($request);
                if (! $challenge || $challenge->registration_expires_at->lessThanOrEqualTo(now()) || $challenge->expires_at->lessThanOrEqualTo(now())) {
                    return $this->error('verificationExpired');
                }
                if ($challenge->failed_attempts >= 5) {
                    return $this->error('verificationAttemptsExceeded', 429);
                }
                if (! Hash::check($request->code, $challenge->otp_hash)) {
                    $challenge->increment('failed_attempts');

                    return $this->error($challenge->failed_attempts >= 5 ? 'verificationAttemptsExceeded' : 'verificationInvalidCode', $challenge->failed_attempts >= 5 ? 429 : 422);
                }
                if (User::where('email', $challenge->email)->exists()) {
                    $challenge->delete();

                    return $this->error('verificationEmailTaken');
                }
                $user = new User;
                $user->name = $challenge->name;
                $user->email = $challenge->email;
                $user->password = $challenge->password_hash;
                $user->role = 'customer';
                $user->email_verified_at = now();
                $user->save();
                $profiles->ensureProfileForUser($user);
                $challenge->delete();

                return response()->json(['code' => 'verificationSuccess'], 201);
            });
        } catch (UniqueConstraintViolationException $exception) {
            return $this->error('verificationEmailTaken');
        }
    }

    public function resend(Request $request)
    {
        return $this->replace($request, false);
    }

    public function changeEmail(Request $request)
    {
        return $this->replace($request, true);
    }

    private function replace(Request $request, bool $changeEmail)
    {
        if (! $this->validateToken($request)) {
            return $this->error('verificationExpired');
        }
        if ($changeEmail && Validator::make($request->all(), ['email' => 'required|email|max:255|unique:users,email'])->fails()) {
            return $this->error('verificationEmailInvalid');
        }
        $result = DB::transaction(function () use ($request, $changeEmail) {
            $challenge = $this->lockedChallenge($request);
            if (! $challenge || $challenge->registration_expires_at->lessThanOrEqualTo(now())) {
                return $this->error('verificationExpired');
            }
            if ($challenge->failed_attempts >= 5 || $challenge->send_count >= 5) {
                return $this->error('verificationAttemptsExceeded', 429);
            }
            if ($challenge->resend_at->isFuture()) {
                return $this->error('verificationCooldown', 429, ['retry_after' => (int) ceil(now()->diffInSeconds($challenge->resend_at))]);
            }
            $email = $changeEmail ? $request->email : $challenge->email;
            if (User::where('email', $email)->exists()) {
                return $this->error('verificationEmailTaken');
            }
            if (! $this->emailLimit($email)) {
                return $this->error('verificationRateLimited', 429);
            }
            $challenge->email = $email;
            $challenge->send_count++;

            // Attempt budget and absolute lifetime survive resends and email changes.
            return $this->rotate($challenge);
        });

        return is_array($result) ? $this->deliver($result) : $result;
    }
}
