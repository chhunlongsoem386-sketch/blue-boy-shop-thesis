<?php

namespace App\Services;

use App\Models\User;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\ValidationException;

class CustomerAddressService
{
    public function mutate(int $userId, string $action, ?int $id, array $data): array
    {
        return DB::transaction(function () use ($userId, $action, $id, $data) {
            // Every mutation locks in user -> customer -> address order, including first-profile creation.
            $user = User::whereKey($userId)->lockForUpdate()->firstOrFail();
            abort_unless($user->role === 'customer', 403);
            $customer = app(CustomerProfileService::class)->ensureProfileForUser($user);
            $customer = $customer->newQuery()->whereKey($customer->id)->lockForUpdate()->firstOrFail();
            $address = $action === 'create' ? null : $customer->addresses()->whereKey($id)->lockForUpdate()->firstOrFail();
            if ($action === 'create') {
                if ($customer->addresses()->count() >= 10) {
                    throw ValidationException::withMessages(['limit' => ['limit']]);
                }
                $address = $customer->addresses()->create($data);
            } elseif ($action === 'update') {
                $address->update($data);
            } elseif ($action === 'delete') {
                $address->delete();
            }
            $default = $action === 'default' ? $address : $customer->addresses()->where('is_default', true)->orderBy('id')->first();
            $default ??= $customer->addresses()->orderBy('created_at')->orderBy('id')->first();
            // The customer lock serializes default replacement and the ten-address budget.
            $customer->addresses()->where('is_default', true)->update(['is_default' => false]);
            if ($default) {
                $customer->addresses()->whereKey($default->id)->update(['is_default' => true]);
            }

            return $customer->addresses()->orderByDesc('is_default')->orderBy('id')->get()->all();
        });
    }
}
