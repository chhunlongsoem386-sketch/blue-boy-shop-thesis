<?php

namespace App\Services;

use App\Mail\AccountEmailChangeVerification;
use App\Models\AccountEmailChangeChallenge as Challenge;
use App\Models\User;
use Illuminate\Database\UniqueConstraintViolationException;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Hash;
use Illuminate\Support\Facades\Mail;
use Illuminate\Support\Facades\RateLimiter;

class AccountEmailChangeService
{
    private function error(string $code, int $status = 422, array $extra = []): array
    {
        return ['status' => $status, 'code' => $code, ...$extra];
    }

    private function fingerprint(User $user): string
    {
        return hash_hmac('sha256', $user->password, (string) config('app.key'));
    }

    private function taken(string $email): bool
    {
        return User::whereRaw('LOWER(email) = ?', [mb_strtolower($email)])->exists();
    }

    private function blocked(Challenge $challenge): ?array
    {
        if ($challenge->send_count >= 5 || $challenge->failed_attempts >= 5) {
            return $this->error('limited', 429);
        }
        if ($challenge->resend_at && $challenge->resend_at->isFuture()) {
            return $this->error('cooldown', 429, ['retry_after' => (int) ceil(now()->diffInSeconds($challenge->resend_at, false))]);
        }

        return null;
    }

    public function run(int $userId, string $binding, string $action, array $input): array
    {
        try {
            $result = DB::transaction(function () use ($userId, $binding, $action, $input) {
                $user = User::whereKey($userId)->lockForUpdate()->firstOrFail();
                if ($user->role !== 'customer') {
                    return $this->error('forbidden', 403);
                }
                $challenge = Challenge::where('user_id', $user->id)->lockForUpdate()->first();
                if ($action === 'start') {
                    if (! Hash::check($input['current_password'], $user->password)) {
                        return $this->error('incorrectPassword');
                    }
                    $email = mb_strtolower(trim($input['new_email']));
                    if (mb_strtolower($user->email) === $email) {
                        return $this->error('sameEmail');
                    }
                    if ($this->taken($email)) {
                        return $this->error('taken');
                    }
                    if ($challenge && $challenge->absolute_expires_at->isFuture()) {
                        if ($error = $this->blocked($challenge)) {
                            return $error;
                        }
                    } else {
                        $challenge?->delete();
                        $challenge = new Challenge(['user_id' => $user->id, 'failed_attempts' => 0, 'send_count' => 0, 'absolute_expires_at' => now()->addMinutes(30)]);
                    }
                    $challenge->forceFill(['purpose' => 'email_change', 'current_email' => $user->email, 'new_email' => $email, 'auth_binding' => $binding, 'password_state_fingerprint' => $this->fingerprint($user), 'reauthenticated_at' => now()]);
                } else {
                    if (! $challenge || ! hash_equals($challenge->token_hash, hash('sha256', $input['challenge_token']))
                        || $challenge->purpose !== 'email_change' || ! hash_equals($challenge->auth_binding, $binding)
                        || $challenge->current_email !== $user->email || ! hash_equals($challenge->password_state_fingerprint, $this->fingerprint($user))
                        || ! $challenge->absolute_expires_at->isFuture() || $challenge->reauthenticated_at->lte(now()->subMinutes(30))) {
                        return $this->error('expired');
                    }
                    if ($challenge->failed_attempts >= 5) {
                        return $this->error('limited', 429);
                    }
                    if ($action === 'verify') {
                        if (! $challenge->expires_at->isFuture()) {
                            return $this->error('expired');
                        }
                        if (! Hash::check($input['code'], $challenge->otp_hash)) {
                            $challenge->increment('failed_attempts');

                            return $this->error($challenge->failed_attempts >= 5 ? 'limited' : 'invalidCode', $challenge->failed_attempts >= 5 ? 429 : 422);
                        }
                        if ($this->taken($challenge->new_email)) {
                            $challenge->delete();

                            return $this->error('taken');
                        }
                        $old = $user->email;
                        $user->email = $challenge->new_email;
                        $user->email_verified_at = now();
                        $user->save();
                        DB::table('password_otps')->whereIn('email', [$old, $user->email])->delete();
                        DB::table('password_reset_tokens')->whereIn('email', [$old, $user->email])->delete();
                        Challenge::where('user_id', $user->id)->delete();

                        return ['status' => 200, 'code' => 'success', 'user' => $user->only(['id', 'name', 'email', 'role', 'profile_photo', 'profile_photo_url', 'email_verified_at', 'created_at'])];
                    }
                    if ($error = $this->blocked($challenge)) {
                        return $error;
                    }
                    if ($this->taken($challenge->new_email)) {
                        return $this->error('taken');
                    }
                }
                $mailLimit = 'email-change-destination:'.hash('sha256', $challenge->new_email);
                if (RateLimiter::tooManyAttempts($mailLimit, 5)) {
                    return $this->error('limited', 429);
                }
                RateLimiter::hit($mailLimit, 3600);
                do {
                    $otp = str_pad((string) random_int(0, 999999), 6, '0', STR_PAD_LEFT);
                } while ($challenge->otp_hash && Hash::check($otp, $challenge->otp_hash));
                $token = bin2hex(random_bytes(32));
                $challenge->token_hash = hash('sha256', $token);
                $challenge->otp_hash = Hash::make($otp);
                $challenge->send_count++;
                $challenge->expires_at = now()->addMinutes(10)->min($challenge->absolute_expires_at);
                $challenge->resend_at = now()->addSeconds(60);
                $challenge->save();

                return ['issue' => [$challenge->id, $challenge->new_email, $token, $otp]];
            });
        } catch (UniqueConstraintViolationException $e) {
            return $this->error('taken');
        }
        if (! isset($result['issue'])) {
            return $result;
        }
        [$id, $email, $token, $otp] = $result['issue'];
        try {
            Mail::to($email)->send(new AccountEmailChangeVerification($otp));
        } catch (\Throwable $e) {
            // A failed older send must not invalidate a newer rotated challenge.
            Challenge::whereKey($id)->where('token_hash', hash('sha256', $token))->update(['expires_at' => now()]);

            return $this->error('deliveryFailed', 503, ['challenge_token' => $token, 'retry_after' => 60]);
        }

        return ['status' => 202, 'code' => 'sent', 'challenge_token' => $token, 'retry_after' => 60];
    }
}
