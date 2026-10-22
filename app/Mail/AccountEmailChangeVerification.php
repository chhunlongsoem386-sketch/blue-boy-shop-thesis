<?php

namespace App\Mail;

use Illuminate\Mail\Mailable;

class AccountEmailChangeVerification extends Mailable
{
    public function __construct(public string $code) {}

    public function build(): static
    {
        return $this->subject('Blue Boy Shop — Verify your new email')->view('mail.account-email-change-verification');
    }
}
