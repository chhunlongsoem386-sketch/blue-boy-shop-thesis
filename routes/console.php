<?php

use Illuminate\Foundation\Inspiring;
use Illuminate\Support\Facades\Artisan;
use App\Services\CustomerProfileService;

Artisan::command('inspire', function () {
    $this->comment(Inspiring::quote());
})->purpose('Display an inspiring quote');

Artisan::command('customers:backfill-profiles', function (CustomerProfileService $customerProfileService) {
    $stats = $customerProfileService->backfillMissingProfiles();

    foreach ($stats as $label => $value) {
        $this->line("{$label}: {$value}");
    }

    return 0;
})->purpose('Create missing customer profiles for existing customer users');

// Remove only temporary registrations; never delete real user/customer accounts.
Artisan::command('registration:prune', function () {
    $count = \App\Models\RegistrationChallenge::where('registration_expires_at', '<=', now())->delete();
    $this->info("Removed {$count} expired registration challenges.");
})->purpose('Remove expired temporary registrations');

\Illuminate\Support\Facades\Schedule::command('registration:prune')->hourly();

Artisan::command('account-email-change:prune', function () {
    $count = \App\Models\AccountEmailChangeChallenge::where('absolute_expires_at', '<=', now())->delete();
    $this->info("Removed {$count} expired email-change challenges.");
})->purpose('Remove expired account email-change challenges only');
\Illuminate\Support\Facades\Schedule::command('account-email-change:prune')->hourly();
