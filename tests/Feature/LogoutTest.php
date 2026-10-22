<?php

namespace Tests\Feature;

use App\Models\User;
use Tests\TestCase;

class LogoutTest extends TestCase
{
    protected function setUp(): void
    {
        parent::setUp();
        $this->assertSame('sqlite', config('database.default'));
        $this->assertSame(':memory:', config('database.connections.sqlite.database'));
        (require database_path('migrations/0001_01_01_000000_create_users_table.php'))->up();
        (require database_path('migrations/2026_10_20_000000_add_is_active_to_users_table.php'))->up();
        (require database_path('migrations/2026_04_22_084445_add_role_to_users_table.php'))->up();
        (require database_path('migrations/2026_04_09_131325_create_personal_access_tokens_table.php'))->up();
    }

    public function test_logout_revokes_only_current_token_for_customer_admin_and_staff(): void
    {
        foreach (['customer', 'admin', 'staff'] as $role) {
            $user = User::create(['name' => $role, 'email' => "$role@example.test", 'password' => 'test-password', 'role' => $role]);
            $current = $user->createToken('current-device');
            $other = $user->createToken('other-device');
            $this->withToken($current->plainTextToken)->postJson('/api/logout')->assertOk();
            $this->assertDatabaseMissing('personal_access_tokens', ['id' => $current->accessToken->id]);
            $this->assertDatabaseHas('personal_access_tokens', ['id' => $other->accessToken->id]);
            app('auth')->forgetGuards();
            $this->withToken($current->plainTextToken)->getJson('/api/me')->assertUnauthorized();
            app('auth')->forgetGuards();
            $this->withToken($other->plainTextToken)->getJson('/api/me')->assertOk()->assertJsonPath('role', $role);
            app('auth')->forgetGuards();
        }
    }

    public function test_logout_requires_a_valid_token(): void
    {
        $this->postJson('/api/logout')->assertUnauthorized();
        app('auth')->forgetGuards();
        $this->withToken('invalid')->postJson('/api/logout')->assertUnauthorized();
    }
}
