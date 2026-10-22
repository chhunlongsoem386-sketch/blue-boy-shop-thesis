<?php

namespace Tests\Feature;

use App\Models\Order;
use App\Models\OrderItem;
use App\Services\TelegramOrderNotifier;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Http;
use Tests\TestCase;

class TelegramOrderLocationNotificationTest extends TestCase
{
    public function test_preparation_message_includes_delivery_details_and_item_snapshots_with_html_escaping(): void
    {
        Http::preventStrayRequests();
        $queries = [];
        DB::listen(function ($event) use (&$queries) {
            $queries[] = $event->sql;
        });

        $order = new Order;
        $order->forceFill([
            'id' => 137,
            'locale' => 'EN',
            'status' => 'completed',
            'customer_name' => 'Customer <Test>',
            'customer_phone' => '012345678',
            'customer_email' => 'customer@example.test',
            'telegram_number' => '@private-customer',
            'province' => 'Phnom Penh Capital',
            'district_khan' => 'Saensokh Khan',
            'commune_sangkat' => 'Krang Thnong Sangkat',
            'village' => 'Prey Khla',
            'address_detail' => 'House <12>',
            'delivery_location' => 'VET Branch <1>',
            'delivery_note' => 'Call first',
            'shipping_method' => 'VET',
            'payment_method' => 'ABA',
            'subtotal_amount' => 40,
            'discount_amount' => 2,
            'shipping_fee' => 3,
            'total_amount' => 41,
        ])->syncOriginal();
        $order->setRelation('items', collect([
            (new OrderItem)->forceFill([
                'product_id' => null,
                'product_name' => "Men's <Polo> & Co",
                'product_code' => 'BBS<&-003',
                'selected_color' => 'White & Gold',
                'selected_size' => 'XL <Tall>',
                'quantity' => 1,
            ]),
            (new OrderItem)->forceFill([
                'product_id' => null,
                'product_name' => "Men's <Polo> & Co",
                'product_code' => 'BBS<&-003',
                'selected_color' => 'Black',
                'selected_size' => 'M',
                'quantity' => 2,
            ]),
            (new OrderItem)->forceFill([
                'product_id' => null,
                'product_name' => 'One-size accessory',
                'product_code' => 'BBS-ACC-1',
                'selected_color' => null,
                'selected_size' => null,
                'quantity' => 3,
            ]),
        ]));
        $original = $order->getAttributes();

        $notifier = new TelegramOrderNotifier;
        $builder = new \ReflectionMethod($notifier, 'buildMessage');
        $message = $builder->invoke($notifier, $order);

        $this->assertStringContainsString('Order #137', $message);
        $this->assertStringContainsString('Customer &amp; Delivery', $message);
        $this->assertStringContainsString('Customer &lt;Test&gt;', $message);
        $this->assertStringContainsString('Phone:</b> 012345678', $message);
        $this->assertStringContainsString('Delivery Method:</b> VET', $message);
        $this->assertStringContainsString('Delivery Address:</b> House &lt;12&gt;, Branch &lt;1&gt;, Prey Khla, Krang Thnong Sangkat, Saensokh Khan, Phnom Penh Capital', $message);
        $this->assertStringContainsString('Call first', $message);
        $this->assertStringContainsString('1. Product:</b> Men&#039;s &lt;Polo&gt; &amp; Co', $message);
        $this->assertStringContainsString('Code:</b> BBS&lt;&amp;-003', $message);
        $this->assertStringContainsString('Color:</b> White &amp; Gold', $message);
        $this->assertStringContainsString('Size:</b> XL &lt;Tall&gt;', $message);
        $this->assertStringContainsString('2. Product:</b> Men&#039;s &lt;Polo&gt; &amp; Co', $message);
        $this->assertStringContainsString('Color:</b> Black', $message);
        $this->assertStringContainsString('Size:</b> M', $message);
        $this->assertStringContainsString('Qty:</b> 1', $message);
        $this->assertStringContainsString('Qty:</b> 2', $message);
        $this->assertStringContainsString('Qty:</b> 3', $message);
        $this->assertStringContainsString('3. Product:</b> One-size accessory', $message);
        $this->assertSame(2, substr_count($message, 'Color:</b>'));
        $this->assertSame(2, substr_count($message, 'Size:</b>'));
        foreach ([
            'customer@example.test', '@private-customer', 'Subtotal', 'Discount', 'Shipping Fee',
            'Total:', '$40.00', '-$2.00', '$3.00', '$41.00', 'Payment Status', 'completed',
        ] as $excluded) {
            $this->assertStringNotContainsString($excluded, $message);
        }

        $this->assertSame($original, $order->getAttributes());
        $this->assertFalse($order->isDirty());
        $this->assertSame([], $queries);
        Http::assertNothingSent();
    }
}
