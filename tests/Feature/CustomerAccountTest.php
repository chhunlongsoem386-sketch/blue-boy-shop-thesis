<?php
namespace Tests\Feature;

use App\Models\User;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;
use Laravel\Sanctum\Sanctum;
use Tests\TestCase;

class CustomerAccountTest extends TestCase
{
    protected function setUp(): void
    {
        parent::setUp();
        $this->assertSame('sqlite', config('database.default'));
        $this->assertSame(':memory:', config('database.connections.sqlite.database'));
        foreach (['0001_01_01_000000_create_users_table.php', '2026_10_20_000000_add_is_active_to_users_table.php', '2026_04_22_084445_add_role_to_users_table.php', '2026_09_21_000000_add_profile_photo_to_users_table.php'] as $migration) {
            (require database_path('migrations/'.$migration))->up();
        }
        Schema::create('customers', function (Blueprint $table) {
            $table->id(); $table->foreignId('user_id')->unique()->constrained(); $table->string('phone')->nullable(); $table->timestamps();
        });
    }

    public function test_access_is_customer_only(): void
    {
        $this->getJson('/api/me/account')->assertUnauthorized();
        $this->putJson('/api/me/account', ['name' => 'Test'])->assertUnauthorized();
        foreach (['admin', 'staff'] as $role) {
            Sanctum::actingAs(User::factory()->create(['role' => $role]));
            $this->getJson('/api/me/account')->assertForbidden();
            $this->putJson('/api/me/account', ['name' => 'Test'])->assertForbidden();
        }
    }

    public function test_customer_can_save_unicode_name_and_normalized_phone_without_losing_photo(): void
    {
        $user = User::factory()->create(['role' => 'customer', 'profile_photo' => 'profile-photos/example.jpg']);
        $other = User::factory()->create(['role' => 'customer']);
        Sanctum::actingAs($user);
        $this->getJson('/api/me/account')->assertOk()->assertJsonPath('customer.phone', null);
        $response = $this->putJson('/api/me/account', ['name' => '  សុខ 中文  ', 'phone' => '012 345 678'])->assertOk();
        $response->assertJsonPath('user.name', 'សុខ 中文')->assertJsonPath('customer.phone', '+85512345678')->assertJsonPath('user.profile_photo_url', '/storage/profile-photos/example.jpg');
        $this->assertArrayNotHasKey('password', $response->json('user'));
        $this->assertArrayNotHasKey('remember_token', $response->json('user'));
        $this->assertSame($other->name, $other->fresh()->name);
        $this->putJson('/api/me/account', ['name' => 'Name', 'phone' => null])->assertOk()->assertJsonPath('customer.phone', null);
        $this->assertDatabaseCount('customers', 1);
    }

    public function test_invalid_and_forbidden_input_cannot_change_account(): void
    {
        $user = User::factory()->create(['role' => 'customer']);
        Sanctum::actingAs($user);
        foreach (['user_id', 'customer_id', 'email', 'password', 'role', 'email_verified_at', 'profile_photo', 'province', 'reset_attempts'] as $field) {
            $this->putJson('/api/me/account', ['name' => 'Changed', $field => 'forged'])->assertUnprocessable();
        }
        foreach (['', '   ', str_repeat('x', 256), ['bad']] as $name) {
            $this->putJson('/api/me/account', ['name' => $name])->assertUnprocessable()->assertJsonValidationErrors('name');
        }
        foreach (['abc', '+855012345678', '+112345678', '123', ['bad']] as $phone) {
            $this->putJson('/api/me/account', ['name' => 'Name', 'phone' => $phone])->assertUnprocessable()->assertJsonValidationErrors('phone');
        }
        $this->assertSame($user->name, $user->fresh()->name);
        $this->assertDatabaseCount('customers', 0);
    }
}
