<?php

namespace App\Services;

use App\Models\User;
use DomainException;
use Illuminate\Contracts\Cache\LockTimeoutException;
use Illuminate\Database\UniqueConstraintViolationException;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Hash;
use Illuminate\Support\Facades\RateLimiter;

class TelegramAccountLinkService
{
    private const DUMMY_HASH = '$2y$12$92IXUNpkjO0rOQ5byMi.Ye4oKoEa3Ro9llC/.og/at2uheWG/igi.';

    private const LIMITED = 'Too many attempts. Please try again later.';

    public function link(string $telegramId, string $email, #[\SensitiveParameter] string $password): void
    {
        // Match existing login's whitespace trimming; fold case for attempt budgets.
        $email = trim($email);
        $emailKey = 'telegram-link-email:'.hash('sha256', mb_strtolower($email));
        $telegramKey = 'telegram-link-identity:'.hash('sha256', $telegramId);

        try {
            // Serialize the budget check and failed-attempt increment across requests.
            Cache::lock($emailKey.':lock', 30)->block(3, function () use ($telegramId, $email, $password, $emailKey, $telegramKey) {
                Cache::lock($telegramKey.':lock', 30)->block(3, function () use ($telegramId, $email, $password, $emailKey, $telegramKey) {
                    if (RateLimiter::tooManyAttempts($emailKey, 5) || RateLimiter::tooManyAttempts($telegramKey, 5)) {
                        throw new DomainException(self::LIMITED, 429);
                    }
                    try {
                        try {
                            $this->transaction($telegramId, $email, $password);
                        } catch (UniqueConstraintViolationException) {
                            // The losing transaction rolled back. Re-read in a fresh transaction.
                            $this->transaction($telegramId, $email, $password);
                        }
                    } catch (DomainException $exception) {
                        if ($exception->getCode() === 401) {
                            RateLimiter::hit($emailKey, 900);
                            RateLimiter::hit($telegramKey, 900);
                        }
                        throw $exception;
                    }
                    RateLimiter::clear($emailKey);
                    RateLimiter::clear($telegramKey);
                });
            });
        } catch (LockTimeoutException) {
            throw new DomainException(self::LIMITED, 429);
        }
    }

    private function transaction(string $telegramId, string $email, #[\SensitiveParameter] string $password): void
    {
        DB::transaction(function () use ($telegramId, $email, $password) {
            $user = User::where('email', $email)->lockForUpdate()->first();
            $matches = Hash::check($password, $user?->password ?? self::DUMMY_HASH);
            if (! $user || ! $matches) {
                throw new DomainException('Invalid email or password.', 401);
            }
            if ($user->role !== 'customer') {
                throw new DomainException('A customer account is required.', 403);
            }
            app(TelegramMembershipWriter::class)->ensure($telegramId, $user->id);
        }, 3);
    }
}
