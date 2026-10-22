<?php

namespace App\Services\OAuth;

use App\Models\ExternalIdentity;
use App\Models\User;
use App\Services\CustomerProfileService;
use Illuminate\Support\Facades\Hash;

class GoogleAccountResolver
{
    public function __construct(private CustomerProfileService $profiles) {}

    // Caller owns the transaction. Resolves ownership only; never issues a token.
    public function resolve(array $handoff, bool $link = false, #[\SensitiveParameter] ?string $password = null): array
    {
        $identity = ExternalIdentity::where('provider', 'google')->where('provider_subject', $handoff['subject'])->first();
        $user = $identity ? User::whereKey($identity->user_id)->lockForUpdate()->first()
            : User::where('email', $handoff['email'])->lockForUpdate()->first();
        if ($user && ! $user->is_active) {
            return ['code' => 'googleFailed'];
        }
        if ($user && $user->role !== 'customer') {
            return ['code' => 'googleCustomerOnly'];
        }
        if (! $identity && $user) {
            if (! $link) {
                return ['status' => 'link_required', 'email' => $handoff['email']];
            }
            if (($password === null || $password === '') || ! Hash::check($password, $user->password)) {
                return ['code' => 'googleLinkPasswordInvalid'];
            }
            if (ExternalIdentity::where('provider', 'google')->where('user_id', $user->id)->exists()) {
                return ['code' => 'googleLinkConflict'];
            }
        }
        if (! $user) {
            if ($identity) {
                return ['code' => 'googleFailed'];
            }
            // Google is not authoritative for arbitrary third-party mailboxes.
            if (! $handoff['authoritative']) {
                return ['code' => 'googleEmailRequired'];
            }
            $user = new User;
            $user->name = $handoff['name'];
            $user->email = $handoff['email'];
            $user->password = Hash::make(bin2hex(random_bytes(32)));
            $user->role = 'customer';
            $user->email_verified_at = now();
            $user->save();
        }
        if (! $identity) {
            ExternalIdentity::create(['user_id' => $user->id, 'provider' => 'google', 'provider_subject' => $handoff['subject']]);
        }
        $this->profiles->ensureProfileForUser($user);

        return ['user' => $user];
    }
}
