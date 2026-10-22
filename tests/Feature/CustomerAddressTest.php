<?php

namespace Tests\Feature;

use App\Models\CustomerAddress;
use App\Models\User;
use Illuminate\Database\MySqlConnection;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Database\Schema\Grammars\MySqlGrammar;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;
use Laravel\Sanctum\Sanctum;
use Tests\TestCase;

class CustomerAddressTest extends TestCase
{
    protected function setUp(): void
    {
        parent::setUp();
        $this->assertSame('sqlite', config('database.default'));
        $this->assertSame(':memory:', config('database.connections.sqlite.database'));
        foreach (['0001_01_01_000000_create_users_table.php', '2026_10_20_000000_add_is_active_to_users_table.php', '2026_04_22_084445_add_role_to_users_table.php'] as $file) {
            (require database_path('migrations/'.$file))->up();
        }
        Schema::create('customers', function (Blueprint $table) {
            $table->id();
            $table->foreignId('user_id')->unique()->constrained();
            $table->timestamps();
        });
        (require database_path('migrations/2026_09_22_000003_create_customer_addresses_table.php'))->up();
    }

    private function login(): User
    {
        $user = User::factory()->create(['role' => 'customer']);
        Sanctum::actingAs($user);

        return $user;
    }

    private function data(array $extra = []): array
    {
        return array_replace(['label' => 'Home', 'recipient_name' => 'សុខ', 'phone' => '012 345 678', 'province_code' => '01', 'district_code' => '0102', 'commune_code' => '010201', 'village_code' => '01020101'], $extra);
    }

    private function create(array $extra = []): int
    {
        return $this->postJson('/api/me/addresses', $this->data($extra))->assertCreated()->json('addresses.0.id');
    }

    public function test_guests_and_other_roles(): void
    {
        foreach (['GET', 'POST', 'PATCH', 'DELETE'] as $method) {
            $this->json($method, '/api/me/addresses'.(in_array($method, ['PATCH', 'DELETE']) ? '/1' : ''))->assertUnauthorized();
        }
        $this->postJson('/api/me/addresses/1/default')->assertUnauthorized();
        foreach (['admin', 'staff', 'user'] as $role) {
            Sanctum::actingAs(User::factory()->create(['role' => $role]));
            $this->getJson('/api/me/addresses')->assertForbidden();
            $this->postJson('/api/me/addresses', $this->data())->assertForbidden();
            $this->patchJson('/api/me/addresses/1', $this->data())->assertForbidden();
            $this->deleteJson('/api/me/addresses/1')->assertForbidden();
            $this->postJson('/api/me/addresses/1/default')->assertForbidden();
        }
    }

    public function test_crud_defaults_and_phone(): void
    {
        $this->login();
        $this->getJson('/api/me/addresses')->assertExactJson(['addresses' => []]);
        $first = $this->create();
        $this->assertDatabaseHas('customer_addresses', ['id' => $first, 'is_default' => 1, 'phone' => '+85512345678', 'address_detail' => null]);
        $this->postJson('/api/me/addresses', $this->data(['label' => 'Work', 'phone' => '85512345678']))->assertCreated();
        $second = CustomerAddress::max('id');
        $this->postJson('/api/me/addresses', $this->data(['label' => 'Third']))->assertCreated();
        $third = CustomerAddress::max('id');
        $this->patchJson("/api/me/addresses/$second", $this->data(['label' => 'Office', 'address_detail' => 'Floor 2']))->assertOk();
        $this->postJson("/api/me/addresses/$second/default")->assertOk();
        $this->assertSame(1, CustomerAddress::where('is_default', true)->count());
        $this->deleteJson("/api/me/addresses/$third")->assertOk();
        $this->assertTrue(CustomerAddress::find($second)->is_default);
        $this->deleteJson("/api/me/addresses/$second")->assertOk()->assertJsonPath('addresses.0.id', $first)->assertJsonPath('addresses.0.is_default', true);
        $this->deleteJson("/api/me/addresses/$first")->assertExactJson(['addresses' => []]);
    }

    public function test_ownership_and_forbidden_fields(): void
    {
        $this->login();
        $id = $this->create();
        $this->login();
        $this->getJson('/api/me/addresses')->assertExactJson(['addresses' => []]);
        $this->patchJson("/api/me/addresses/$id", $this->data())->assertNotFound();
        $this->deleteJson("/api/me/addresses/$id")->assertNotFound();
        $this->postJson("/api/me/addresses/$id/default")->assertNotFound();
        foreach (['user_id', 'customer_id', 'is_default', 'order_id'] as $field) {
            $this->postJson('/api/me/addresses', $this->data([$field => 1]))->assertUnprocessable();
        }
        $this->assertDatabaseCount('customer_addresses', 1);
    }

    public function test_hierarchy_validation_and_invalid_phone(): void
    {
        $this->login();
        foreach ([['province_code' => '02'], ['district_code' => '0103'], ['commune_code' => '010202'], ['village_code' => 'missing'], ['province_code' => 1]] as $extra) {
            $this->postJson('/api/me/addresses', $this->data($extra))->assertUnprocessable();
        }
        foreach (['abc', '+855012345678', '+112345678', '123'] as $phone) {
            $this->postJson('/api/me/addresses', $this->data(['phone' => $phone]))->assertUnprocessable();
        }
        $this->create(['telegram_facebook' => 'contact', 'address_detail' => 'Near school']);
    }

    public function test_limit_and_serial_default_invariants(): void
    {
        $this->login();
        for ($i = 0; $i < 10; $i++) {
            $this->postJson('/api/me/addresses', $this->data(['label' => "Place $i"]))->assertCreated();
        }
        $this->postJson('/api/me/addresses', $this->data())->assertUnprocessable()->assertJsonPath('code', 'limit');
        foreach (CustomerAddress::pluck('id') as $id) {
            $this->postJson("/api/me/addresses/$id/default")->assertOk();
            $this->assertSame(1, CustomerAddress::where('is_default', true)->count());
        }
        $this->assertDatabaseCount('customer_addresses', 10);
    }

    public function test_order_snapshots_unchanged_and_customer_delete_cascades(): void
    {
        Schema::create('orders', function (Blueprint $table) {
            $table->id();
            foreach (['province', 'district_khan', 'commune_sangkat', 'village', 'address_detail', 'delivery_location', 'delivery_note'] as $field) {
                $table->string($field);
            }
        });
        $snapshot = array_fill_keys(['province', 'district_khan', 'commune_sangkat', 'village', 'address_detail', 'delivery_location', 'delivery_note'], 'historical snapshot');
        DB::table('orders')->insert($snapshot);
        $user = $this->login();
        $id = $this->create();
        $this->patchJson("/api/me/addresses/$id", $this->data(['address_detail' => 'New address detail']))->assertOk();
        $this->deleteJson("/api/me/addresses/$id")->assertOk();
        $this->assertDatabaseHas('orders', $snapshot);
        $this->assertDatabaseCount('orders', 1);
        $this->create();
        $user->customer->delete();
        $this->assertDatabaseCount('customer_addresses', 0);
    }

    public function test_mysql_migration_compiles_without_a_live_connection(): void
    {
        $connection = new MySqlConnection(fn () => throw new \RuntimeException('No live DB allowed'), 'schema_validation');
        $connection->setSchemaGrammar(new MySqlGrammar($connection));
        $sql = '';
        Schema::shouldReceive('create')->once()->andReturnUsing(function ($table, $callback) use ($connection, &$sql) {
            $blueprint = new Blueprint($connection, $table);
            $blueprint->create();
            $callback($blueprint);
            $sql = implode("\n", $blueprint->toSql());
        });
        (require database_path('migrations/2026_09_22_000003_create_customer_addresses_table.php'))->up();
        foreach (['province_code', 'district_code', 'commune_code', 'village_code'] as $field) {
            $this->assertStringContainsString("`$field` varchar(16) not null", $sql);
        }
        $this->assertStringContainsString('references `customers` (`id`) on delete cascade', $sql);
        $this->assertStringNotContainsString('unique', $sql);
    }

    public function test_source_checksum_and_mutation_rate_limit(): void
    {
        $lookup = json_decode(file_get_contents(resource_path('data/cambodia-location-codes.json')), true);
        $this->assertSame(hash_file('sha256', base_path('ecommerce-frontend/src/data/cambodiaLocations.js')), $lookup['source_sha256']);
        $this->login();
        for ($i = 0; $i < 30; $i++) {
            $this->postJson('/api/me/addresses', [])->assertUnprocessable();
        }
        $this->postJson('/api/me/addresses', [])->assertStatus(429);
    }
}
