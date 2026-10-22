<?php

namespace Tests\Feature;

use App\Models\Order;
use App\Models\OrderItem;
use App\Models\ProductVariant;
use App\Models\User;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Http;
use Illuminate\Support\Facades\Schema;
use Laravel\Sanctum\Sanctum;
use PHPUnit\Framework\Attributes\DataProvider;
use Tests\TestCase;

class CustomerOrderResponseTest extends TestCase
{
    private const ORDER_FIELDS = [
        'id', 'user_id', 'order_type', 'customer_name', 'customer_phone', 'customer_email',
        'telegram_number', 'address_detail', 'province', 'district_khan', 'commune_sangkat',
        'village', 'delivery_note', 'delivery_location', 'shipping_method', 'locale',
        'shipping_fee', 'payment_method', 'subtotal_amount', 'discount_amount', 'total_amount',
        'status', 'created_at', 'updated_at', 'items',
    ];
    private const ITEM_FIELDS = [
        'id', 'order_id', 'product_id', 'product_variant_id', 'product_name', 'product_code',
        'quantity', 'selected_color', 'selected_size', 'price', 'original_unit_price',
        'line_discount_amount', 'variant',
    ];
    private const VARIANT_FIELDS = ['id', 'variant_sku', 'color', 'size', 'size_type'];

    protected function setUp(): void
    {
        parent::setUp();
        Http::preventStrayRequests();
        Schema::create('users', function (Blueprint $t) {
            $t->boolean('is_active')->default(true);
            $t->id(); $t->string('name'); $t->string('email'); $t->string('password'); $t->string('role'); $t->timestamps();
        });
        Schema::create('orders', function (Blueprint $t) {
            $t->id(); $t->unsignedBigInteger('user_id');
            foreach (['order_type', 'customer_name', 'customer_phone', 'customer_email', 'telegram_number',
                'address_detail', 'province', 'district_khan', 'commune_sangkat', 'village', 'delivery_note',
                'delivery_location', 'shipping_method', 'locale', 'payment_method', 'status', 'telegram_chat_id'] as $field) {
                $t->string($field)->nullable();
            }
            foreach (['shipping_fee', 'subtotal_amount', 'discount_amount', 'total_amount'] as $field) $t->decimal($field, 10, 2)->nullable();
            $t->boolean('is_checked')->default(false); $t->unsignedBigInteger('checked_by')->nullable();
            $t->timestamp('checked_at')->nullable(); $t->unsignedBigInteger('telegram_message_id')->nullable();
            $t->timestamp('telegram_notified_at')->nullable(); $t->timestamps();
        });
        Schema::create('product_variants', function (Blueprint $t) {
            $t->id(); $t->unsignedBigInteger('product_id');
            foreach (['variant_sku', 'color', 'size', 'size_type'] as $field) $t->string($field)->nullable();
            foreach (['purchase_cost', 'selling_price', 'original_price'] as $field) $t->decimal($field, 10, 2)->nullable();
            $t->integer('stock_quantity'); $t->integer('low_stock_threshold'); $t->boolean('is_active');
            $t->integer('sort_order'); $t->timestamps();
        });
        Schema::create('order_items', function (Blueprint $t) {
            $t->id(); $t->unsignedBigInteger('order_id'); $t->unsignedBigInteger('product_id');
            $t->unsignedBigInteger('product_variant_id')->nullable();
            foreach (['product_name', 'product_code', 'selected_color', 'selected_size'] as $field) $t->string($field)->nullable();
            $t->integer('quantity');
            foreach (['price', 'original_unit_price', 'line_discount_amount'] as $field) $t->decimal($field, 10, 2)->nullable();
            $t->timestamps();
        });
    }

    private function user(string $role = 'customer'): User
    {
        return User::create(['name' => 'Fixture', 'email' => uniqid().'@example.com', 'password' => 'password', 'role' => $role]);
    }

    private function order(User $user, string $created = '2026-09-29 10:16:02'): Order
    {
        $order = Order::create([
            'user_id' => $user->id, 'order_type' => 'online', 'status' => 'completed', 'payment_method' => 'ABA',
            'customer_name' => 'Purchased Name', 'customer_phone' => '012345678', 'customer_email' => 'buyer@example.com',
            'telegram_number' => '@contact', 'address_detail' => 'House 1', 'province' => 'Phnom Penh',
            'district_khan' => 'District', 'commune_sangkat' => 'Commune', 'village' => 'Village',
            'delivery_note' => 'Call first', 'delivery_location' => 'Branch', 'shipping_method' => 'VET', 'locale' => 'EN',
            'subtotal_amount' => '35.00', 'discount_amount' => '10.00', 'shipping_fee' => '3.00', 'total_amount' => '28.00',
            'is_checked' => true, 'checked_by' => 999, 'checked_at' => $created,
            'telegram_chat_id' => 'internal-chat', 'telegram_message_id' => 987, 'telegram_notified_at' => $created,
        ]);
        // Deliberately separate timestamp ordering from ID ordering.
        DB::table('orders')->where('id', $order->id)->update(['created_at' => $created, 'updated_at' => $created]);
        $variant = ProductVariant::create([
            'product_id' => 49, 'variant_sku' => 'CURRENT-SKU', 'color' => 'Current Blue', 'size' => '42', 'size_type' => 'EU',
            'selling_price' => 99, 'original_price' => 120, 'purchase_cost' => 7.75,
            'stock_quantity' => 20, 'low_stock_threshold' => 5, 'is_active' => false, 'sort_order' => 4,
        ]);
        OrderItem::create([
            'order_id' => $order->id, 'product_id' => 49, 'product_variant_id' => $variant->id,
            'product_name' => 'Purchased Shirt', 'product_code' => 'PURCHASED-SKU', 'quantity' => 1,
            'selected_color' => 'Black', 'selected_size' => '39', 'price' => 35,
            'original_unit_price' => 35, 'line_discount_amount' => 10,
        ]);
        return $order->fresh(['items.variant']);
    }

    public function test_customer_list_is_own_newest_first_array_and_empty_is_array(): void
    {
        $customer = $this->user();
        $newer = $this->order($customer);
        $older = $this->order($customer, '2026-09-28 01:00:00');
        $this->order($this->user(), '2026-09-30 01:00:00');
        Sanctum::actingAs($customer);
        $response = $this->getJson('/api/orders')->assertOk();
        $this->assertTrue(array_is_list($response->json()));
        $this->assertSame([$newer->id, $older->id], array_column($response->json(), 'id'));
        Sanctum::actingAs($this->user());
        $this->getJson('/api/orders')->assertOk()->assertContent('[]');
    }

    public function test_explicit_nested_allowlists_preserve_snapshot_values_types_and_dates_without_writes(): void
    {
        $customer = $this->user(); $order = $this->order($customer);
        $raw = json_decode($order->toJson(), true);
        Sanctum::actingAs($customer);
        DB::enableQueryLog(); DB::flushQueryLog();
        $safe = $this->getJson('/api/orders')->assertOk()->json('0');
        foreach (DB::getQueryLog() as $query) $this->assertMatchesRegularExpression('/^select /i', $query['query']);
        $this->assertEqualsCanonicalizing(self::ORDER_FIELDS, array_keys($safe));
        foreach (array_diff(self::ORDER_FIELDS, ['items']) as $key) $this->assertSame($raw[$key], $safe[$key], $key);
        $item = $safe['items'][0];
        $this->assertEqualsCanonicalizing(self::ITEM_FIELDS, array_keys($item));
        foreach (array_diff(self::ITEM_FIELDS, ['variant']) as $key) $this->assertSame($raw['items'][0][$key], $item[$key], $key);
        $this->assertEqualsCanonicalizing(self::VARIANT_FIELDS, array_keys($item['variant']));
        foreach (self::VARIANT_FIELDS as $key) $this->assertSame($raw['items'][0]['variant'][$key], $item['variant'][$key], $key);
        $this->assertSame('Purchased Shirt', $item['product_name']);
        $this->assertSame('Black', $item['selected_color']);
        $this->assertEquals(35, $item['price']);
        $this->assertSame('28.00', $safe['total_amount']);
        $this->assertSame('completed', $safe['status']);
        $this->assertArrayNotHasKey('payment_status', $safe);
        foreach (['purchase_cost', 'stock_quantity', 'low_stock_threshold', 'telegram_chat_id', 'telegram_message_id',
            'telegram_notified_at', 'checked_by', 'checked_at', 'is_checked', 'request_payload', 'response_payload', 'callback_payload'] as $key) {
            $this->assertStringNotContainsString('"'.$key.'":', json_encode($safe));
        }
        Http::assertNothingSent();
    }

    public function test_guest_list_and_detail_are_rejected(): void
    {
        $order = $this->order($this->user());
        $this->getJson('/api/orders')->assertUnauthorized();
        $this->getJson('/api/orders/'.$order->id)->assertUnauthorized();
    }

    public function test_detail_contract_and_ownership_are_unchanged(): void
    {
        $customer = $this->user(); $order = $this->order($customer);
        $other = $this->order($this->user());
        Sanctum::actingAs($customer);
        $detail = $this->getJson('/api/orders/'.$order->id)->assertOk()->json();
        $this->assertSame($detail, $this->getJson('/api/orders')->assertOk()->json('0'));
        $this->assertEqualsCanonicalizing(self::ORDER_FIELDS, array_keys($detail));
        $this->getJson('/api/orders/'.$other->id)->assertForbidden()->assertJsonPath('message', 'Unauthorized');
        $this->getJson('/api/orders/99999')->assertNotFound();
    }

    public function test_missing_and_deleted_variants_keep_purchased_snapshots(): void
    {
        $customer = $this->user(); $order = $this->order($customer);
        ProductVariant::findOrFail($order->items[0]->product_variant_id)->delete();
        $legacy = $this->order($customer, '2026-09-28 01:00:00');
        $legacy->items[0]->update(['product_variant_id' => null]);
        Sanctum::actingAs($customer);
        $rows = $this->getJson('/api/orders')->assertOk()->json();
        foreach ($rows as $row) {
            $this->assertNull($row['items'][0]['variant']);
            $this->assertSame('Purchased Shirt', $row['items'][0]['product_name']);
            $this->assertSame('39', $row['items'][0]['selected_size']);
            $this->assertEquals(35, $row['items'][0]['price']);
        }
    }

    public static function operationalRoles(): array
    {
        return [['admin'], ['staff']];
    }

    #[DataProvider('operationalRoles')]
    public function test_admin_staff_list_and_detail_keep_full_existing_response(string $role): void
    {
        $first = $this->order($this->user());
        $second = $this->order($this->user(), '2026-09-28 01:00:00');
        $expected = json_decode(Order::with(['items', 'items.variant'])->latest()->get()->toJson(), true);
        Sanctum::actingAs($this->user($role));
        $this->getJson('/api/orders')->assertOk()->assertExactJson($expected)
            ->assertJsonPath('0.telegram_chat_id', 'internal-chat')
            ->assertJsonPath('0.items.0.variant.purchase_cost', '7.75');
        foreach ([$first, $second] as $order) {
            $this->getJson('/api/orders/'.$order->id)->assertOk()->assertExactJson(json_decode($order->toJson(), true));
        }
    }
}
