<?php

namespace App\Mail;

use Illuminate\Mail\Mailable;

class RegistrationVerification extends Mailable
{
    public function __construct(public string $code) {}

    public function build(): static
    {
        // Sender is inherited from the existing Laravel mail configuration.
        return $this->subject('Blue Boy Shop — Verify your email')
            ->view('mail.registration-verification');
    }
}
