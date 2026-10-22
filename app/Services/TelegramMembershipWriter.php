<?php

namespace App\Services;

use App\Models\TelegramAccountLink;
use App\Models\TelegramIdentity;
use App\Models\User;
use DomainException;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Log;
use LogicException;

/** Authoritative Telegram membership writer; callers own proof and the transaction. */
class TelegramMembershipWriter
{
    public function ensure(string $subject, int $userId): TelegramAccountLink
    {
        if (DB::connection()->transactionLevel() < 1) {
            throw new LogicException('Telegram membership creation requires a caller transaction.');
        }
        if (! preg_match('/\A[1-9][0-9]{0,18}\z/', $subject)
            || (strlen($subject) === 19 && strcmp($subject, '9223372036854775807') > 0)) {
            $this->fail('invalid_subject');
        }
        // Keep the existing user-first lock order. Never trust a stale User model.
        $user = User::whereKey($userId)->lockForUpdate()->first();
        // A stored link is not login eligibility. Password linking historically
        // requires only a customer; Google/login retain their own stricter checks.
        if (! $user || $user->role !== 'customer') {
            $this->fail('ineligible_customer');
        }
        $identity = TelegramIdentity::where('provider_subject', $subject)->lockForUpdate()->first();
        if (! $identity) {
            // Laravel uses a savepoint inside the caller transaction, then a
            // locking read on the write connection if another insert wins.
            $identity = TelegramIdentity::query()->lockForUpdate()->createOrFirst(['provider_subject' => $subject]);
        }
        // Also reject PAD SPACE/collation matches rather than substituting them.
        if ($identity->provider_subject !== $subject) {
            $this->fail('subject_mismatch');
        }
        // Ownership is unique per BBS user, not per Telegram identity.
        $link = TelegramAccountLink::where('user_id', $userId)->lockForUpdate()->first();
        if (! $link) {
            $link = TelegramAccountLink::query()->lockForUpdate()->createOrFirst(
                ['user_id' => $userId], ['telegram_identity_id' => $identity->id]
            );
        }
        if ((string) $link->telegram_identity_id !== (string) $identity->id) {
            throw new DomainException('This BBS account is already linked to another Telegram account.', 409);
        }
        if ((string) $link->user_id !== (string) $userId
            || ! is_string($link->public_id) || ! preg_match('/\A[A-Za-z0-9]{64}\z/', $link->public_id)) {
            $this->fail('membership_pair_conflict');
        }

        return $link;
    }

    private function fail(string $reason): never
    {
        // Fixed diagnostic reason only: no subjects, emails, selectors or secrets.
        Log::warning('Telegram membership creation rejected.', ['reason' => $reason]);
        throw new DomainException('Account linking could not be completed.', 409);
    }
}
