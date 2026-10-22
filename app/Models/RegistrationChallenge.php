<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;

class RegistrationChallenge extends Model
{
    protected $guarded = ['id'];

    protected $hidden = ['token_hash', 'password_hash', 'otp_hash'];

    protected function casts(): array
    {
        return ['expires_at' => 'datetime', 'resend_at' => 'datetime', 'registration_expires_at' => 'datetime'];
    }
}
