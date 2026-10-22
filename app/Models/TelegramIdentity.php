<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\HasMany;

class TelegramIdentity extends Model
{
    protected $fillable = ['provider_subject'];

    protected $hidden = ['provider_subject'];

    public function accountLinks(): HasMany
    {
        return $this->hasMany(TelegramAccountLink::class);
    }
}
