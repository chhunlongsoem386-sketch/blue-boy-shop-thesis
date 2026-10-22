<?php

namespace App\Services;

use App\Models\Customer;
use App\Models\Order;
use App\Models\User;
use Illuminate\Support\Facades\DB;

class CustomerProfileService
{
    public function ensureProfileForUser(User $user): ?Customer
    {
        if ($user->role !== 'customer') {
            return null;
        }

        return Customer::firstOrCreate([
            'user_id' => $user->id,
        ]);
    }

    /**
     * Create missing customer profiles for existing customer users.
     *
     * Existing customer rows are preserved and historical orders are not changed.
     *
     * @return array<string, int>
     */
    public function backfillMissingProfiles(): array
    {
        $stats = [
            'customer_users_before' => User::where('role', 'customer')->count(),
            'customer_profiles_before' => Customer::count(),
            'created' => 0,
            'created_from_orders' => 0,
            'created_with_profile_values' => 0,
        ];

        User::where('role', 'customer')
            ->orderBy('id')
            ->get()
            ->each(function (User $user) use (&$stats): void {
                if (Customer::where('user_id', $user->id)->exists()) {
                    return;
                }

                $latestOrder = Order::where('user_id', $user->id)
                    ->latest('created_at')
                    ->latest('id')
                    ->first();

                $profileData = $this->profileDataFromOrder($latestOrder);

                Customer::create([
                    'user_id' => $user->id,
                    ...$profileData,
                ]);

                $stats['created']++;

                if ($latestOrder) {
                    $stats['created_from_orders']++;
                }

                if (array_filter($profileData, fn ($value) => $value !== null) !== []) {
                    $stats['created_with_profile_values']++;
                }
            });

        return [
            ...$stats,
            ...$this->integrityStats(),
        ];
    }

    /**
     * @return array<string, int>
     */
    public function integrityStats(): array
    {
        return [
            'customer_users_after' => User::where('role', 'customer')->count(),
            'customer_profiles_after' => Customer::count(),
            'customer_users_without_profiles' => User::where('role', 'customer')
                ->whereDoesntHave('customer')
                ->count(),
            'orphan_customer_profiles' => Customer::whereDoesntHave('user')->count(),
            'duplicate_customer_user_ids' => DB::table('customers')
                ->select('user_id')
                ->groupBy('user_id')
                ->havingRaw('COUNT(*) > 1')
                ->count(),
            'profiles_with_empty_optional_fields' => Customer::query()
                ->where(function ($query): void {
                    foreach ([
                        'phone',
                        'telegram_number',
                        'province',
                        'district_khan',
                        'commune_sangkat',
                        'village',
                    ] as $column) {
                        $query->orWhereNull($column)->orWhere($column, '');
                    }
                })
                ->count(),
        ];
    }

    /**
     * @return array<string, string|null>
     */
    private function profileDataFromOrder(?Order $order): array
    {
        return [
            'phone' => $this->profileValue($order?->customer_phone),
            'telegram_number' => $this->profileValue($order?->telegram_number),
            'province' => $this->profileValue($order?->province),
            'district_khan' => $this->profileValue($order?->district_khan),
            'commune_sangkat' => $this->profileValue($order?->commune_sangkat),
            'village' => $this->profileValue($order?->village),
        ];
    }

    private function profileValue(mixed $value): ?string
    {
        $normalized = trim((string) ($value ?? ''));

        return $normalized === '' ? null : $normalized;
    }
}
