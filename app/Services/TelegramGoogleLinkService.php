<?php

namespace App\Services;

use App\Models\Customer;
use App\Models\ExternalIdentity;
use App\Models\TelegramGoogleLinkIntent;
use App\Models\User;
use App\Services\OAuth\GoogleAccountResolver;
use DomainException;
use Illuminate\Support\Facades\DB;

class TelegramGoogleLinkService
{
    public const MAX_TTL_SECONDS = 900;

    public static function ttlSeconds(): int
    {
        $ttl = filter_var(config('services.telegram.google_link_ttl_seconds', 900), FILTER_VALIDATE_INT);
        if ($ttl === false || $ttl < 60 || $ttl > self::MAX_TTL_SECONDS) {
            throw new \LogicException('Invalid Telegram Google-link challenge lifetime configuration.');
        }

        return $ttl;
    }

    public function start(string $subject, ?string $locale = null): array
    {
        $secret = bin2hex(random_bytes(32));
        $intent = TelegramGoogleLinkIntent::create([
            'public_id' => bin2hex(random_bytes(32)), 'secret_hash' => hash('sha256', $secret),
            'purpose' => 'telegram-link', 'telegram_provider_subject' => $subject,
            'locale' => TelegramGoogleLinkIntent::resolveLocale($locale),
            'status' => 'pending', 'expires_at' => now()->addSeconds(self::ttlSeconds()),
        ]);

        return ['intent' => $intent, 'secret' => $secret];
    }

    public function credentials(string $id, #[\SensitiveParameter] string $secret, string $subject, bool $lock = false): TelegramGoogleLinkIntent
    {
        $query = TelegramGoogleLinkIntent::where('public_id', $id);
        $intent = ($lock ? $query->lockForUpdate() : $query)->first();
        if (! $intent || $intent->purpose !== 'telegram-link'
            || ! hash_equals($intent->secret_hash, hash('sha256', $secret))
            || $intent->telegram_provider_subject !== $subject) {
            throw new DomainException('telegramGoogleInvalidIntent', 403);
        }

        return $intent;
    }

    public function status(string $id, #[\SensitiveParameter] string $secret, string $subject): array
    {
        $intent = $this->credentials($id, $secret, $subject);
        if ($intent->consumed_at || $intent->status === 'consumed') {
            return ['status' => 'consumed'];
        }
        if ($intent->expires_at->lte(now())) {
            return ['status' => 'expired'];
        }
        if ($intent->status === 'google_completed') {
            $user = $intent->user;
            if (! $this->eligible($user) || ! $this->googleMatches($intent, $user)) {
                return ['status' => 'failed'];
            }

            return ['status' => 'google_completed', 'account' => $user->only(['name', 'email'])];
        }

        return ['status' => $intent->status === 'pending' ? 'pending' : 'failed'];
    }

    public function browserIntent(string $id, bool $lock = false): TelegramGoogleLinkIntent
    {
        $query = TelegramGoogleLinkIntent::where('public_id', $id);
        $intent = ($lock ? $query->lockForUpdate() : $query)->first();
        if (! $intent || $intent->purpose !== 'telegram-link') {
            throw new DomainException('telegramGoogleInvalidIntent', 403);
        }
        $this->usable($intent);
        if ($intent->status !== 'pending') {
            throw new DomainException('telegramGoogleRestart', 409);
        }

        return $intent;
    }

    public function beginBrowser(string $id): array
    {
        return DB::transaction(function () use ($id) {
            $intent = $this->browserIntent($id, true);
            if ($intent->oauth_attempt_hash !== null) {
                throw new DomainException('telegramGoogleRestart', 409);
            }
            $attempt = bin2hex(random_bytes(32));
            $intent->update(['oauth_attempt_hash' => hash('sha256', $attempt)]);

            return ['public_id' => $id, 'attempt' => $attempt];
        });
    }

    public function browserAttempt(array $attempt, bool $lock = false): TelegramGoogleLinkIntent
    {
        $intent = $this->browserIntent($attempt['public_id'] ?? '', $lock);
        if (! is_string($attempt['attempt'] ?? null) || ! $intent->oauth_attempt_hash
            || ! hash_equals($intent->oauth_attempt_hash, hash('sha256', $attempt['attempt']))) {
            throw new DomainException('telegramGoogleInvalidIntent', 403);
        }

        return $intent;
    }

    public function completeGoogle(array $attempt, array $identity, bool $link = false, #[\SensitiveParameter] ?string $password = null): array
    {
        return DB::transaction(function () use ($attempt, $identity, $link, $password) {
            $intent = $this->browserAttempt($attempt, true);
            if ($intent->password_attempts >= 5) {
                throw new DomainException('telegramGoogleLimited', 429);
            }
            $result = app(GoogleAccountResolver::class)->resolve($identity, $link, $password);
            if (($result['status'] ?? null) === 'link_required') {
                return ['status' => 'link_required', 'email' => $result['email']];
            }
            if (($result['code'] ?? null) === 'googleLinkPasswordInvalid') {
                $intent->increment('password_attempts');

                return ['status' => 'link_required', 'email' => $identity['email'], 'error' => 'password'];
            }
            $user = $result['user'] ?? null;
            // Keep website verification behavior, but do not stage an ineligible Telegram login.
            if (! $this->eligible($user)) {
                throw new DomainException('telegramGoogleFailed', 422);
            }
            $intent->update(['user_id' => $user->id, 'google_provider_subject' => $identity['subject'], 'status' => 'google_completed']);

            return ['status' => 'google_completed'];
        });
    }

    public function failBrowser(array $attempt): void
    {
        try {
            DB::transaction(function () use ($attempt) {
                $intent = $this->browserAttempt($attempt, true);
                $intent->update(['status' => 'failed']);
            });
        } catch (DomainException) {
            // A different, expired or consumed attempt must never be changed here.
        }
    }

    public function confirm(string $id, #[\SensitiveParameter] string $secret, string $subject): void
    {
        DB::transaction(function () use ($id, $secret, $subject) {
            $intent = $this->credentials($id, $secret, $subject, true);
            $this->usable($intent);
            if ($intent->status !== 'google_completed') {
                throw new DomainException('telegramGoogleNotReady', 409);
            }
            // Same user-before-identity lock order as existing Telegram linking/login.
            $user = User::whereKey($intent->user_id)->lockForUpdate()->first();
            if (! $this->eligible($user, true) || ! $this->googleMatches($intent, $user, true)) {
                throw new DomainException('telegramGoogleFailed', 403);
            }
            try {
                app(TelegramMembershipWriter::class)->ensure($subject, $user->id);
            } catch (DomainException) {
                throw new DomainException('telegramGoogleConflict', 409);
            }
            $intent->update(['status' => 'consumed', 'consumed_at' => now()]);
        }, 3);
    }

    private function usable(TelegramGoogleLinkIntent $intent): void
    {
        if ($intent->consumed_at || $intent->status === 'consumed') {
            throw new DomainException('telegramGoogleConsumed', 409);
        }
        if ($intent->expires_at->lte(now())) {
            throw new DomainException('telegramGoogleExpired', 410);
        }
    }

    private function eligible(?User $user, bool $lock = false): bool
    {
        if (! $user || $user->role !== 'customer' || $user->email_verified_at === null) {
            return false;
        }
        $query = Customer::where('user_id', $user->id);

        return $lock ? $query->lockForUpdate()->first() !== null : $query->exists();
    }

    private function googleMatches(TelegramGoogleLinkIntent $intent, User $user, bool $lock = false): bool
    {
        $query = ExternalIdentity::where('provider', 'google')->where('provider_subject', $intent->google_provider_subject)->where('user_id', $user->id);

        return $lock ? $query->lockForUpdate()->first() !== null : $query->exists();
    }
}
