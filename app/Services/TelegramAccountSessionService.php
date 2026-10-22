<?php

namespace App\Services;

use App\Models\Customer;
use App\Models\TelegramAccountLink;
use App\Models\TelegramGoogleLinkIntent;
use App\Models\User;
use DomainException;
use Illuminate\Support\Facades\DB;
use Laravel\Sanctum\PersonalAccessToken;

class TelegramAccountSessionService
{
    public function __construct(private TelegramMembershipService $memberships) {}

    public function accounts(User $user, string $subject): array
    {
        $current = $this->currentMembership($user, $subject);

        return [
            'current_account' => $this->memberships->safeAccount($current),
            'accounts' => $this->memberships->listEligibleLinksForSubject($subject)
                ->map(fn ($link) => [...$this->memberships->safeAccount($link), 'is_current' => $link->id === $current->id])->all(),
        ];
    }

    public function switchAccount(User $authenticatedUser, PersonalAccessToken $presentedToken, string $subject, string $selector): array
    {
        return DB::transaction(function () use ($authenticatedUser, $presentedToken, $subject, $selector) {
            // Resolve only to discover lock IDs. No token is issued on the basis
            // of this unlocked read; both memberships are rechecked below.
            $candidate = $this->memberships->findEligibleLinkByPublicIdForSubject($subject, $selector);
            // Lock users in deterministic order, before identity/link rows, like
            // the existing membership writers. An invalid target never consumes A.
            $users = User::whereIn('id', array_filter([$authenticatedUser->id, $candidate?->user_id]))
                ->orderBy('id')->lockForUpdate()->get()->keyBy('id');
            $user = $users->get($authenticatedUser->id);
            if (! $user) {
                throw new DomainException('telegram_account_mismatch', 403);
            }
            $current = $this->currentMembership($user, $subject, true);
            $target = $candidate ? $this->memberships->findEligibleLinkByPublicIdForSubject($subject, $selector, true) : null;
            $targetUser = $target ? $users->get($target->user_id) : null;
            if (! $target || ! $targetUser || $target->id !== $candidate->id
                || ! $targetUser->is_active || $targetUser->role !== 'customer' || $targetUser->email_verified_at === null
                || ! Customer::where('user_id', $targetUser->id)->lockForUpdate()->first()) {
                throw new DomainException('telegram_account_selection_invalid', 403);
            }
            $token = $this->lockedToken($authenticatedUser, $presentedToken);
            $target->setRelation('user', $targetUser);
            $account = $this->memberships->safeAccount($target);
            if ($current->id === $target->id) {
                return ['switched' => false, 'account' => $account];
            }
            $expiresAt = now()->addHours(24);
            $newToken = $targetUser->createToken('telegram-mini-app', ['*'], $expiresAt);
            if (! $newToken->accessToken->exists) {
                throw new \RuntimeException('Target token creation failed.');
            }
            if (! $token->delete()) {
                throw new \RuntimeException('Current token revocation failed.');
            }

            return [
                'switched' => true,
                'token' => $newToken->plainTextToken,
                'expires_at' => $expiresAt->toISOString(),
                'user' => $targetUser->only(['id', 'name', 'email', 'role', 'email_verified_at', 'profile_photo_url']),
                'account' => $account,
            ];
        }, 3);
    }

    public function linkedAccounts(User $user, string $subject): array
    {
        $current = $this->currentMembership($user, $subject);

        return [
            'current_account' => $this->memberships->safeAccount($current),
            'accounts' => $this->memberships->listCustomerLinksForSubject($subject)
                ->map(fn ($link) => [...$this->memberships->safeAccount($link), 'is_current' => $link->id === $current->id])->all(),
        ];
    }

    public function disconnectAccount(User $authenticatedUser, PersonalAccessToken $presentedToken, string $subject, string $selector, #[\SensitiveParameter] string $initData): array
    {
        return DB::transaction(function () use ($authenticatedUser, $presentedToken, $subject, $selector, $initData) {
            // Google confirmation locks its intent before the user. Follow that
            // order, including unresolved intents whose target is not known yet.
            $intents = TelegramGoogleLinkIntent::where('purpose', 'telegram-link')
                ->where('telegram_provider_subject', $subject)->whereNull('consumed_at')
                ->whereIn('status', ['pending', 'google_completed'])->where('expires_at', '>', now())
                ->orderBy('id')->lockForUpdate()->get();
            // Discovery only: authorize again using locking reads after the users.
            $candidate = $this->memberships->findCustomerLinkByPublicIdForSubject($subject, $selector);
            $users = User::whereIn('id', array_filter([$authenticatedUser->id, $candidate?->user_id]))
                ->orderBy('id')->lockForUpdate()->get()->keyBy('id');
            $user = $users->get($authenticatedUser->id);
            if (! $user) {
                throw new DomainException('telegram_account_mismatch', 403);
            }
            $current = $this->currentMembership($user, $subject, true);
            $target = $candidate ? $this->memberships->findCustomerLinkByPublicIdForSubject($subject, $selector, true) : null;
            $targetUser = $target ? $users->get($target->user_id) : null;
            $this->lockedToken($user, $presentedToken);
            // A request may have waited for a concurrent writer. Freshness is
            // required at the mutation as well as at the HTTP boundary.
            try {
                $validated = app(TelegramInitDataValidator::class)->validate($initData);
                if (($validated['telegram_user_id'] ?? null) !== $subject) {
                    throw new DomainException;
                }
            } catch (DomainException) {
                throw new DomainException('telegram_session_unverified', 401);
            }
            if (! $target || ! $targetUser || $target->id !== $candidate->id || $targetUser->role !== 'customer') {
                throw new DomainException('telegram_account_not_found', 404);
            }
            // Writers/login/switch hold the same user lock before creating links
            // or tokens. No token can be issued across this membership removal.
            $tokens = $targetUser->tokens()->orderBy('id')->lockForUpdate()->get()
                ->filter(fn ($token) => $token->name === 'telegram-mini-app');
            if (! $target->delete()) {
                throw new \RuntimeException('Membership removal failed.');
            }
            foreach ($tokens as $token) {
                if (! $token->delete()) {
                    throw new \RuntimeException('Telegram token revocation failed.');
                }
            }
            foreach ($intents as $intent) {
                // Pending OAuth has no proven target yet. A staged proof for a
                // different account cannot recreate the removed relationship.
                if ($intent->status === 'google_completed' && (string) $intent->user_id !== (string) $targetUser->id) {
                    continue;
                }
                // Keep consumed history and Google identities intact.
                if (! $intent->forceFill(['status' => 'failed'])->save()) {
                    throw new \RuntimeException('Intent cancellation failed.');
                }
            }

            return ['disconnected' => true, 'current_account_disconnected' => $current->id === $target->id];
        }, 3);
    }

    private function lockedToken(User $authenticatedUser, PersonalAccessToken $presentedToken): PersonalAccessToken
    {
        // Always lock tokens after users/memberships, including switch.
        $token = $presentedToken->newQuery()->whereKey($presentedToken->getKey())->lockForUpdate()->first();
        $expiration = config('sanctum.expiration');
        if (! $token || $token->name !== 'telegram-mini-app'
            || $token->tokenable_type !== $authenticatedUser->getMorphClass()
            || (string) $token->tokenable_id !== (string) $authenticatedUser->id
            || ! hash_equals($presentedToken->token, $token->token)
            || ($token->expires_at && $token->expires_at->isPast())
            || ($expiration && ! $token->created_at->gt(now()->subMinutes($expiration)))) {
            throw new DomainException('telegram_session_unavailable', 401);
        }

        return $token;
    }

    private function currentMembership(User $user, string $subject, bool $lock = false): TelegramAccountLink
    {
        // Preserve restore ownership: customer + profile, but no new verified
        // email requirement for the current, already authenticated account.
        $link = $this->memberships->findCustomerLinkForSubjectAndUser($subject, $user->id, $lock);
        $profile = Customer::where('user_id', $user->id);
        if (! $user->is_active || $user->role !== 'customer' || ! $link || ! ($lock ? $profile->lockForUpdate()->first() : $profile->first())) {
            throw new DomainException('telegram_account_mismatch', 403);
        }

        return $link;
    }
}
