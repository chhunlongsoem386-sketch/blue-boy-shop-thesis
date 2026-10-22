<?php

namespace App\Services;

use App\Models\Customer;
use App\Models\User;
use DomainException;
use Illuminate\Contracts\Cache\LockTimeoutException;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\RateLimiter;

class TelegramLoginService
{
    public function login(string $telegramId, ?string $linkId = null): array
    {
        $key = 'telegram-login:'.hash('sha256', $telegramId);
        try {
            return Cache::lock($key.':lock', 30)->block(3, function () use ($telegramId, $linkId, $key) {
                $retryAfter = 0;
                foreach (['minute' => 5, 'hour' => 30] as $period => $limit) {
                    if (RateLimiter::tooManyAttempts($key.':'.$period, $limit)) {
                        $retryAfter = max($retryAfter, RateLimiter::availableIn($key.':'.$period));
                    }
                }
                if ($retryAfter > 0) {
                    return ['retry_after' => $retryAfter];
                }
                // Count attempts, including successful issuance, across fresh launches.
                RateLimiter::hit($key.':minute', 60);
                RateLimiter::hit($key.':hour', 3600);

                return DB::transaction(function () use ($telegramId, $linkId) {
                    $memberships = app(TelegramMembershipService::class);
                    if (! $memberships->findIdentityBySubject($telegramId)) {
                        throw new DomainException($linkId === null ? 'Link an existing BBS customer account first.' : 'Telegram login could not be completed.', 403);
                    }
                    $links = $memberships->listEligibleLinksForSubject($telegramId);
                    if ($linkId === null && $links->count() > 1) {
                        return $this->selectionRequired($links, $memberships);
                    }
                    $selected = $linkId === null ? $links->first()
                        : $memberships->findEligibleLinkByPublicIdForSubject($telegramId, $linkId);
                    if (! $selected) {
                        throw new DomainException('Telegram login could not be completed.', 403);
                    }
                    // Preserve user-before-identity locking. Re-resolve under locks;
                    // the initial selection alone is never sufficient to issue a token.
                    $user = User::whereKey($selected->user_id)->lockForUpdate()->first();
                    if ($linkId === null) {
                        $current = $memberships->listEligibleLinksForSubject($telegramId, true);
                        if ($current->count() > 1) {
                            return $this->selectionRequired($current, $memberships);
                        }
                        $mapping = $current->first();
                    } else {
                        $mapping = $memberships->findEligibleLinkByPublicIdForSubject($telegramId, $linkId, true);
                    }
                    if (! $user || ! $mapping || $mapping->id !== $selected->id
                        || (string) $mapping->user_id !== (string) $user->id
                        || ! $user->is_active || $user->role !== 'customer' || $user->email_verified_at === null
                        || ! Customer::where('user_id', $user->id)->lockForUpdate()->first()) {
                        throw new DomainException('Telegram login could not be completed.', 403);
                    }
                    $expiresAt = now()->addHours(24);
                    $token = $user->createToken('telegram-mini-app', ['*'], $expiresAt);

                    return [
                        'token' => $token->plainTextToken,
                        'user' => $user->only(['id', 'name', 'email', 'role', 'email_verified_at', 'profile_photo_url']),
                        'expires_at' => $expiresAt->toISOString(),
                    ];
                });
            });
        } catch (LockTimeoutException) {
            return ['retry_after' => 3];
        }
    }

    private function selectionRequired($links, TelegramMembershipService $memberships): array
    {
        return [
            'message' => 'Choose a BBS account to continue.',
            'code' => 'telegram_account_selection_required',
            'accounts' => $links->map(fn ($link) => $memberships->safeAccount($link))->values()->all(),
        ];
    }
}
