<?php

namespace App\Services;

use App\Models\TelegramAccountLink;
use App\Models\TelegramIdentity;
use App\Models\User;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Database\Eloquent\Collection;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

/**
 * Read-only membership resolution. Callers must independently validate Telegram
 * signatures/freshness and recheck membership in their transaction before any
 * future token issuance or mutation. These results are not authorization leases.
 */
class TelegramMembershipService
{
    public function findIdentityBySubject(string $providerSubject, bool $lock = false): ?TelegramIdentity
    {
        $query = $this->exactString(TelegramIdentity::query(), 'provider_subject', $providerSubject);

        return ($lock ? $query->lockForUpdate() : $query)->first();
    }

    /** Linked-customer status intentionally does not require login eligibility. */
    public function listCustomerLinksForSubject(string $providerSubject): Collection
    {
        $identity = $this->findIdentityBySubject($providerSubject);

        return $identity ? $this->customerLinks($identity)->orderBy('created_at')->orderBy('id')->get()
            ->filter(fn (TelegramAccountLink $link) => $link->user instanceof User)->values() : new Collection;
    }

    public function findCustomerLinkForSubjectAndUser(string $providerSubject, int $userId, bool $lock = false): ?TelegramAccountLink
    {
        $identity = $this->findIdentityBySubject($providerSubject, $lock);
        $query = $identity ? $this->customerLinks($identity)->where('user_id', $userId) : null;
        $link = $query ? ($lock ? $query->lockForUpdate() : $query)->first() : null;

        return $link?->user instanceof User ? $link : null;
    }

    public function findCustomerLinkByPublicIdForSubject(string $providerSubject, string $publicId, bool $lock = false): ?TelegramAccountLink
    {
        if (preg_match('/\A[A-Za-z0-9]{64}\z/', $publicId) !== 1) {
            return null;
        }
        $identity = $this->findIdentityBySubject($providerSubject, $lock);
        if (! $identity) {
            return null;
        }
        $query = $this->exactString($this->customerLinks($identity), 'public_id', $publicId);
        $link = ($lock ? $query->lockForUpdate() : $query)->first();

        return $link?->user instanceof User ? $link : null;
    }

    /** @return Collection<int, TelegramAccountLink> */
    public function listEligibleLinksForSubject(string $providerSubject, bool $lock = false): Collection
    {
        $identity = $this->findIdentityBySubject($providerSubject, $lock);
        if (! $identity) {
            return new Collection;
        }

        return $this->eligibleLinks($identity, $lock)->orderBy('created_at')->orderBy('id')->get()
            ->filter(fn (TelegramAccountLink $link) => $link->user instanceof User)->values();
    }

    public function findEligibleLinkByPublicIdForSubject(string $providerSubject, string $publicId, bool $lock = false): ?TelegramAccountLink
    {
        if (preg_match('/\A[A-Za-z0-9]{64}\z/', $publicId) !== 1) {
            return null;
        }
        $identity = $this->findIdentityBySubject($providerSubject, $lock);
        if (! $identity) {
            return null;
        }
        $link = $this->exactString($this->eligibleLinks($identity, $lock), 'public_id', $publicId)->first();

        return $link?->user instanceof User ? $link : null;
    }

    public function findEligibleLinkForSubjectAndUser(string $providerSubject, int $userId): ?TelegramAccountLink
    {
        if ($userId <= 0) {
            return null;
        }
        $identity = $this->findIdentityBySubject($providerSubject);
        if (! $identity) {
            return null;
        }
        $link = $this->eligibleLinks($identity)->where('user_id', $userId)->first();

        return $link?->user instanceof User ? $link : null;
    }

    public function isUserLinkedToSubject(string $providerSubject, int $userId): bool
    {
        return $this->findEligibleLinkForSubjectAndUser($providerSubject, $userId) !== null;
    }

    /** Display projection only; pass a membership returned by this resolver. */
    public function safeAccount(TelegramAccountLink $link): ?array
    {
        // Do not lazy-load an arbitrary user for a caller-supplied model.
        $user = $link->relationLoaded('user') ? $link->getRelation('user') : null;
        if (! $user instanceof User) {
            return null;
        }

        return ['link_id' => $link->public_id, 'name' => $user->name, 'email' => $user->email];
    }

    private function customerLinks(TelegramIdentity $identity): Builder
    {
        return $identity->accountLinks()->getQuery()
            ->whereHas('user', fn (Builder $query) => $this->exactString($query, 'role', 'customer'))
            ->with(['user' => fn (BelongsTo $relation) => $this->exactString($relation->getQuery(), 'role', 'customer')
                ->select(['id', 'name', 'email', 'role'])]);
    }

    private function eligibleLinks(TelegramIdentity $identity, bool $lock = false): Builder
    {
        $query = $identity->accountLinks()->getQuery()
            ->whereHas('user', fn (Builder $query) => $this->eligibleUsers($query))
            ->with(['user' => fn (BelongsTo $relation) => $this->eligibleUsers($relation->getQuery())
                ->select(['id', 'name', 'email', 'role', 'email_verified_at'])]);

        return $lock ? $query->lockForUpdate() : $query;
    }

    private function eligibleUsers(Builder $query): Builder
    {
        return $this->exactString($query, 'role', 'customer')
            ->whereNotNull('email_verified_at')->whereHas('customer');
    }

    private function exactString(Builder $query, string $column, string $value): Builder
    {
        // Column names are internal constants, never request input. Keep the
        // indexed equality and enforce byte equality even with PAD SPACE / CI
        // MySQL collations. SQLite's explicit collation supports isolated tests.
        $query->where($column, $value);
        $driver = $query->getModel()->getConnection()->getDriverName();
        if (in_array($driver, ['mysql', 'mariadb'], true)) {
            return $query->whereRaw("CAST({$column} AS BINARY) = CAST(? AS BINARY)", [$value]);
        }
        if ($driver === 'sqlite') {
            return $query->whereRaw("{$column} COLLATE BINARY = ?", [$value]);
        }

        return $query;
    }
}
