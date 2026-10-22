<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;

class AccountEmailChangeChallenge extends Model
{
    protected $guarded = ['id'];

    protected $hidden = ['token_hash', 'otp_hash', 'auth_binding', 'password_state_fingerprint'];

    protected function casts(): array
    {
        return ['reauthenticated_at' => 'datetime', 'expires_at' => 'datetime', 'resend_at' => 'datetime', 'absolute_expires_at' => 'datetime'];
    }
}
