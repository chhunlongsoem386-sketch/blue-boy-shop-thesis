<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Support\Str;
use RuntimeException;

class TelegramAccountLink extends Model
{
    protected $fillable = ['telegram_identity_id', 'user_id'];

    protected $hidden = ['id', 'telegram_identity_id', 'user_id'];

    protected static function booted(): void
    {
        static::creating(function (self $link) {
            if ($link->public_id !== null) {
                return;
            }
            for ($attempt = 0; $attempt < 5; $attempt++) {
                $candidate = Str::random(64);
                if (! $link->newQuery()->where('public_id', $candidate)->exists()) {
                    $link->public_id = $candidate;

                    return;
                }
            }
            // A concurrent collision is also rejected by the database unique key.
            throw new RuntimeException('Unable to allocate a Telegram account selector.');
        });
    }

    public function telegramIdentity(): BelongsTo
    {
        return $this->belongsTo(TelegramIdentity::class);
    }

    public function user(): BelongsTo
    {
        return $this->belongsTo(User::class);
    }
}
