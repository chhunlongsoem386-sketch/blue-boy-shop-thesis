<?php
namespace Tests\Feature;

use App\Models\Product;
use App\Models\User;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Http;
use Illuminate\Support\Facades\Schema;
use Tests\TestCase;

class TelegramProductShareApiTest extends TestCase
{
    protected function setUp(): void
    {
        parent::setUp();
        Schema::create('products', function (Blueprint $t) {
            $t->id(); $t->string('name'); $t->decimal('selling_price', 10, 2); $t->boolean('is_active'); $t->softDeletes(); $t->timestamps();
        });
        Schema::create('product_images', function (Blueprint $t) {
            $t->id(); $t->unsignedBigInteger('product_id'); $t->string('image_path'); $t->string('image_type'); $t->integer('sort_order')->default(0);
        });
        Schema::create('product_variants', function (Blueprint $t) {
            $t->id(); $t->unsignedBigInteger('product_id'); $t->decimal('selling_price', 10, 2)->nullable(); $t->boolean('is_active');
        });
        config(['services.telegram.bot_username' => 'minishopappcambo_bot', 'services.telegram.direct_app_short_name' => 'blueboyshop', 'services.telegram.bot_token' => 'test-secret', 'services.telegram.products_chat_id' => '-123', 'services.telegram.orders_chat_id' => '-999']);
        Http::preventStrayRequests();
        Http::fake(['*' => Http::response(['ok' => true, 'result' => ['message_id' => 7]])]);
        Schema::create('users', function (Blueprint $t) {
            $t->boolean('is_active')->default(true);
            $t->id(); $t->string('name'); $t->string('email'); $t->string('password'); $t->string('role'); $t->timestamps();
        });
        Schema::create('personal_access_tokens', function (Blueprint $t) {
            $t->id(); $t->morphs('tokenable'); $t->string('name'); $t->string('token', 64); $t->text('abilities')->nullable();
            $t->timestamp('last_used_at')->nullable(); $t->timestamp('expires_at')->nullable(); $t->timestamps();
        });
    }

    private function authenticate(string $role): void
    {
        $user = User::create(['name' => 'Test', 'email' => $role.'@example.com', 'password' => 'password', 'role' => $role]);
        $this->withToken($user->createToken('test')->plainTextToken);
    }

    private function product(): Product
    {
        return Product::create(['name' => 'Real Shirt', 'selling_price' => 25, 'is_active' => true]);
    }

    public function test_admin_shares_persisted_product_ignores_overrides_and_performs_no_writes(): void
    {
        $this->authenticate('admin'); $product = $this->product();
        DB::enableQueryLog(); DB::flushQueryLog();
        $this->postJson('/api/admin/products/'.$product->id.'/share-telegram', [
            'name' => 'Fake', 'price' => 1, 'chat_id' => '-666', 'url' => 'https://evil.example', 'image_url' => 'https://evil.example/a.png',
        ])->assertOk()->assertExactJson(['message' => 'Product shared to Telegram successfully.', 'product_id' => $product->id]);
        Http::assertSent(fn ($r) => $r['chat_id'] === '-123' && $r['text'] === "Real Shirt\n\n$25.00"
            && $r['reply_markup']['inline_keyboard'][0][0]['url'] === 'https://t.me/minishopappcambo_bot/blueboyshop?startapp=product_'.$product->id);
        Http::assertSentCount(1);
        foreach (DB::getQueryLog() as $query) $this->assertMatchesRegularExpression('/^select /i', $query['query']);
    }

    public function test_staff_is_forbidden(): void
    {
        $this->authenticate('staff');
        $this->postJson('/api/admin/products/'.$this->product()->id.'/share-telegram')->assertForbidden();
        Http::assertNothingSent();
    }

    public function test_customer_is_forbidden(): void
    {
        $this->authenticate('customer');
        $this->postJson('/api/admin/products/'.$this->product()->id.'/share-telegram')->assertForbidden();
        Http::assertNothingSent();
    }

    public function test_guest_is_unauthorized(): void
    {
        $this->postJson('/api/admin/products/'.$this->product()->id.'/share-telegram')->assertUnauthorized();
        Http::assertNothingSent();
    }

    public function test_hidden_and_missing_products_do_not_send(): void
    {
        $this->authenticate('admin'); $product = $this->product(); $product->update(['is_active' => false]);
        $this->postJson('/api/admin/products/'.$product->id.'/share-telegram')->assertStatus(422)
            ->assertExactJson(['message' => 'This product cannot be shared because it is not visible to customers.']);
        $this->postJson('/api/admin/products/9999/share-telegram')->assertNotFound();
        Http::assertNothingSent();
    }

    public function test_telegram_failure_is_generic(): void
    {
        $this->authenticate('admin');
        Http::swap(new \Illuminate\Http\Client\Factory);
        Http::preventStrayRequests();
        Http::fake(['*' => Http::response(['ok' => false, 'description' => 'test-secret'], 500)]);
        $this->postJson('/api/admin/products/'.$this->product()->id.'/share-telegram')->assertStatus(502)
            ->assertExactJson(['message' => 'Unable to share product to Telegram.']);
        Http::assertSentCount(1);
    }

    public function test_missing_config_is_generic_without_sending(): void
    {
        $this->authenticate('admin'); config(['services.telegram.bot_token' => null]);
        $this->postJson('/api/admin/products/'.$this->product()->id.'/share-telegram')->assertStatus(502)
            ->assertExactJson(['message' => 'Unable to share product to Telegram.']);
        Http::assertNothingSent();
    }

    public function test_admin_sends_shop_launch_message_with_configured_chat_and_normal_url_button(): void
    {
        $this->authenticate('admin');

        $this->postJson('/api/admin/telegram/shop-launch-message')->assertOk()
            ->assertExactJson(['message' => 'BBS Shop link sent to Telegram successfully.', 'message_id' => 7]);

        Http::assertSent(fn ($request) => str_ends_with($request->url(), '/sendMessage')
            && $request['chat_id'] === '-123'
            && $request['text'] === "🛍 Blue Boy Shop\n\nBrowse our products and place your order through the BBS Mini App."
            && $request['reply_markup'] === ['inline_keyboard' => [[[
                'text' => 'Open BBS Shop',
                'url' => 'https://t.me/minishopappcambo_bot/blueboyshop?startapp=shop',
            ]]]]
            && !isset($request['reply_markup']['inline_keyboard'][0][0]['web_app']));
        Http::assertSentCount(1);
    }

    public function test_shop_launch_message_is_forbidden_to_staff_and_customers(): void
    {
        foreach (['staff', 'customer'] as $role) {
            $this->authenticate($role);
            $this->postJson('/api/admin/telegram/shop-launch-message')->assertForbidden();
        }

        Http::assertNothingSent();
    }

    public function test_shop_launch_message_requires_authentication_and_config(): void
    {
        $this->postJson('/api/admin/telegram/shop-launch-message')->assertUnauthorized();
        $this->authenticate('admin');
        config(['services.telegram.bot_username' => null]);
        $this->postJson('/api/admin/telegram/shop-launch-message')->assertStatus(502)
            ->assertExactJson(['message' => 'Unable to send the BBS Shop link to Telegram.']);
        Http::assertNothingSent();
    }
}
