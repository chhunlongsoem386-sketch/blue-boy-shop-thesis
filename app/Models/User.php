<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Foundation\Auth\User as Authenticatable;
use Illuminate\Database\Eloquent\Relations\HasMany;
use Illuminate\Notifications\Notifiable;
use Laravel\Sanctum\HasApiTokens;

class User extends Authenticatable
{
    use HasApiTokens, HasFactory, Notifiable;

    /**
     * The attributes that are mass assignable.
     */
    protected $fillable = [
        'name',
        'email',
        'password',
        'role',
    ];

    /**
     * The attributes that should be hidden for serialization.
     */
    protected $hidden = [
        'password',
        'remember_token',
    ];

    protected $attributes = ['is_active' => true];

    protected $appends = ['profile_photo_url'];

    // Photo paths are assigned by the upload endpoint, never mass-assigned from input.
    public static function isProfilePhotoPath(?string $path): bool
    {
        return $path !== null
            && preg_match('/\Aprofile-photos\/[A-Za-z0-9_-]+\.(?:jpg|jpeg|png|webp)\z/', $path) === 1;
    }

    public function getProfilePhotoUrlAttribute(): ?string
    {
        $path = $this->attributes['profile_photo'] ?? null;

        return self::isProfilePhotoPath($path) ? '/storage/'.$path : null;
    }

    /**
     * The attributes that should be cast.
     */
    protected function casts(): array
    {
        return [
            'email_verified_at' => 'datetime',
            'password' => 'hashed',
            'is_active' => 'boolean',
        ];
    }

    public function externalIdentities()
    {
        return $this->hasMany(ExternalIdentity::class);
    }

    public function customer()
    {
        return $this->hasOne(Customer::class);
    }

    public function wishlistItems(): HasMany
    {
        return $this->hasMany(WishlistItem::class);
    }

    public function orders()
    {
        return $this->hasMany(Order::class);
    }
}
