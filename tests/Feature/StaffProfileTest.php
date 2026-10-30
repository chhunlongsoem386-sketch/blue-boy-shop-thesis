<?php

namespace Tests\Feature;

use App\Models\User;
use Illuminate\Support\Facades\Hash;
use Laravel\Sanctum\Sanctum;
use Tests\TestCase;

class StaffProfileTest extends TestCase
{
    protected function setUp(): void
    {
        parent::setUp();
        $this->assertSame('sqlite', config('database.default'));
        $this->assertSame(':memory:', config('database.connections.sqlite.database'));

        foreach ([
            '0001_01_01_000000_create_users_table.php', '2026_10_20_000000_add_is_active_to_users_table.php',
            '2026_04_22_084445_add_role_to_users_table.php',
            '2026_09_21_000000_add_profile_photo_to_users_table.php',
        ] as $migration) {
            (require database_path('migrations/'.$migration))->up();
        }
    }

    public function test_staff_can_read_and_update_only_own_name(): void
    {
        $staff = User::factory()->create(['role' => 'staff', 'name' => 'Old Name']);
        $other = User::factory()->create(['role' => 'staff', 'name' => 'Other Staff']);
        Sanctum::actingAs($staff);

        $this->getJson('/api/staff/profile')->assertOk()
            ->assertJsonPath('user.id', $staff->id)
            ->assertJsonPath('user.role', 'staff')
            ->assertJsonMissingPath('user.password');

        $this->putJson('/api/staff/profile', ['name' => 'Updated Staff'])->assertOk()
            ->assertJsonPath('user.name', 'Updated Staff');

        $this->assertSame('Updated Staff', $staff->fresh()->name);
        $this->assertSame('Other Staff', $other->fresh()->name);
    }

    public function test_staff_profile_rejects_privileged_and_target_fields(): void
    {
        $staff = User::factory()->create(['role' => 'staff']);
        Sanctum::actingAs($staff);

        foreach (['role', 'email', 'user_id', 'id', 'status', 'email_verified_at'] as $field) {
            $this->putJson('/api/staff/profile', ['name' => 'Changed', $field => 'unsafe'])
                ->assertUnprocessable()->assertJsonPath('code', 'invalidFields');
        }

        $fresh = $staff->fresh();
        $this->assertSame($staff->name, $fresh->name);
        $this->assertSame('staff', $fresh->role);
        $this->assertSame($staff->email, $fresh->email);
    }

    public function test_customer_admin_and_guest_cannot_use_staff_profile_api(): void
    {
        $this->getJson('/api/staff/profile')->assertUnauthorized();

        foreach (['customer', 'admin'] as $role) {
            Sanctum::actingAs(User::factory()->create(['role' => $role]));
            $this->getJson('/api/staff/profile')->assertForbidden();
            $this->putJson('/api/staff/profile', ['name' => 'No'])->assertForbidden();
            $this->putJson('/api/staff/profile/password', $this->passwordPayload())->assertForbidden();
        }
    }

    public function test_admin_and_staff_can_read_and_update_only_their_own_workspace_profile(): void
    {
        $admin = User::factory()->create(['role' => 'admin', 'name' => 'Admin Name']);
        $other = User::factory()->create(['role' => 'admin', 'name' => 'Other Admin']);
        Sanctum::actingAs($admin);

        $this->getJson('/api/me/workspace-profile')->assertOk()
            ->assertJsonPath('user.id', $admin->id)
            ->assertJsonPath('user.role', 'admin')
            ->assertJsonMissingPath('user.password');

        $this->putJson('/api/me/workspace-profile', ['name' => 'Updated Admin'])->assertOk()
            ->assertJsonPath('user.name', 'Updated Admin');

        $this->putJson('/api/me/workspace-profile', ['name' => 'Unsafe', 'user_id' => $other->id])
            ->assertUnprocessable()->assertJsonPath('code', 'invalidFields');

        $this->assertSame('Updated Admin', $admin->fresh()->name);
        $this->assertSame('Other Admin', $other->fresh()->name);

        $staff = User::factory()->create(['role' => 'staff', 'name' => 'Staff Name']);
        Sanctum::actingAs($staff);
        $this->getJson('/api/me/workspace-profile')->assertOk()->assertJsonPath('user.role', 'staff');
        $this->putJson('/api/me/workspace-profile', ['name' => 'Updated Staff'])->assertOk()
            ->assertJsonPath('user.name', 'Updated Staff');
    }

    public function test_only_admin_and_staff_can_use_workspace_profile_and_change_their_own_password(): void
    {
        $admin = User::factory()->create(['role' => 'admin', 'password' => Hash::make('old-password')]);
        Sanctum::actingAs($admin);

        $this->putJson('/api/me/workspace-profile/password', $this->passwordPayload())
            ->assertOk()->assertExactJson(['code' => 'passwordUpdated']);
        $this->assertTrue(Hash::check('new-password', $admin->fresh()->password));

        Sanctum::actingAs(User::factory()->create(['role' => 'customer']));
        $this->getJson('/api/me/workspace-profile')->assertForbidden();
        $this->putJson('/api/me/workspace-profile', ['name' => 'No'])->assertForbidden();
        $this->putJson('/api/me/workspace-profile/password', $this->passwordPayload())->assertForbidden();
    }

    public function test_staff_can_change_only_own_password(): void
    {
        $staff = User::factory()->create(['role' => 'staff', 'password' => Hash::make('old-password')]);
        $other = User::factory()->create(['role' => 'staff', 'password' => Hash::make('other-password')]);
        Sanctum::actingAs($staff);

        $this->putJson('/api/staff/profile/password', $this->passwordPayload())
            ->assertOk()->assertExactJson(['code' => 'passwordUpdated']);

        $this->assertTrue(Hash::check('new-password', $staff->fresh()->password));
        $this->assertTrue(Hash::check('other-password', $other->fresh()->password));
    }

    public function test_staff_password_rejects_invalid_credentials_and_extra_fields(): void
    {
        $staff = User::factory()->create(['role' => 'staff', 'password' => Hash::make('old-password')]);
        Sanctum::actingAs($staff);

        $this->putJson('/api/staff/profile/password', $this->passwordPayload(['current_password' => 'wrong']))
            ->assertUnprocessable()->assertJsonPath('code', 'incorrectPassword');
        $this->putJson('/api/staff/profile/password', $this->passwordPayload(['role' => 'admin']))
            ->assertUnprocessable()->assertJsonPath('code', 'invalidFields');
        $this->putJson('/api/staff/profile/password', $this->passwordPayload(['user_id' => 999]))
            ->assertUnprocessable()->assertJsonPath('code', 'invalidFields');
        $this->assertTrue(Hash::check('old-password', $staff->fresh()->password));
    }

    private function passwordPayload(array $extra = []): array
    {
        return array_replace([
            'current_password' => 'old-password',
            'password' => 'new-password',
            'password_confirmation' => 'new-password',
        ], $extra);
    }
}
