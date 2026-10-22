<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

class TelegramGoogleLinkIntent extends Model
{
    protected $guarded = ['id'];

    // All client responses are explicit projections; never serialize credentials/identities.
    protected $hidden = ['secret_hash', 'oauth_attempt_hash', 'telegram_provider_subject', 'google_provider_subject', 'user_id'];

    protected function casts(): array
    {
        return ['expires_at' => 'datetime', 'consumed_at' => 'datetime', 'password_attempts' => 'integer'];
    }

    /** Display only: never used for identity, eligibility, or OAuth verification. */
    public static function resolveLocale(?string $saved = null, ?string $telegramLanguage = null): string
    {
        if (in_array($saved, ['en', 'km', 'zh'], true)) {
            return $saved;
        }
        $hint = strtolower(explode('-', $telegramLanguage ?? '')[0]);
        if (in_array($hint, ['en', 'km', 'zh'], true)) {
            return $hint;
        }

        return match (config('app.locale')) {
            'km', 'KH' => 'km',
            'zh', 'CN' => 'zh',
            default => 'en',
        };
    }

    public function user(): BelongsTo
    {
        return $this->belongsTo(User::class);
    }
}
