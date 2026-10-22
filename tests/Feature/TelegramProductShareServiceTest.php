<?php

namespace Tests\Feature;

use App\Models\Product;
use App\Services\TelegramDirectAppLink;
use App\Services\TelegramProductShareService;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Http;
use Illuminate\Support\Facades\Log;
use Illuminate\Support\Facades\Schema;
use Tests\TestCase;

class TelegramProductShareServiceTest extends TestCase
{
    private ?string $imageFile = null;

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
    }

    protected function tearDown(): void
    {
        if ($this->imageFile) unlink($this->imageFile);
        parent::tearDown();
    }

    private function product(): Product
    {
        return Product::create(['name' => 'Shirt <Blue>', 'selling_price' => 20, 'is_active' => true]);
    }

    public function test_text_fallback_uses_persisted_data_exact_button_and_no_database_writes(): void
    {
        $product = $this->product();
        $product->name = 'Untrusted replacement'; $product->selling_price = 1;
        DB::enableQueryLog(); DB::flushQueryLog();
        $result = (new TelegramProductShareService(new TelegramDirectAppLink))->share($product);
        $this->assertSame(['success' => true, 'chat_id' => '-123', 'message_id' => 7], $result);
        Http::assertSent(fn ($r) => str_ends_with($r->url(), '/sendMessage') && $r['chat_id'] === '-123'
            && $r['text'] === "Shirt <Blue>\n\n$20.00" && $r['reply_markup'] === ['inline_keyboard' => [[['text' => 'View & Order', 'url' => 'https://t.me/minishopappcambo_bot/blueboyshop?startapp=product_'.$product->id]]]]);
        foreach (DB::getQueryLog() as $query) $this->assertMatchesRegularExpression('/^select /i', $query['query']);
        Http::assertSentCount(1);
    }

    public function test_main_local_image_uses_photo_caption_and_keyboard(): void
    {
        $product = $this->product();
        $this->imageFile = tempnam(storage_path('app/public'), 'telegram-test-');
        file_put_contents($this->imageFile, base64_decode('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jN1sAAAAASUVORK5CYII='));
        DB::table('product_images')->insert([
            ['product_id' => $product->id, 'image_path' => 'missing.png', 'image_type' => 'gallery', 'sort_order' => 0],
            ['product_id' => $product->id, 'image_path' => basename($this->imageFile), 'image_type' => 'main', 'sort_order' => 1],
        ]);
        Http::swap(new \Illuminate\Http\Client\Factory);
        Http::preventStrayRequests();
        Http::fake(function ($r) {
            $body = $r->body();
            $this->assertStringEndsWith('/sendPhoto', $r->url());
            $this->assertStringContainsString('name="photo"', $body);
            $this->assertStringContainsString('-123', $body);
            $this->assertStringContainsString("Shirt <Blue>\n\n$20.00", $body);
            $this->assertStringContainsString('View & Order', $body);
            return Http::response(['ok' => true, 'result' => ['message_id' => 7]]);
        });
        $this->assertTrue((new TelegramProductShareService(new TelegramDirectAppLink))->share($product)['success']);
        Http::assertSentCount(1);
    }

    public function test_missing_image_falls_back_to_message(): void
    {
        $product = $this->product();
        DB::table('product_images')->insert(['product_id' => $product->id, 'image_path' => 'missing.png', 'image_type' => 'main']);
        (new TelegramProductShareService(new TelegramDirectAppLink))->share($product);
        Http::assertSent(fn ($r) => str_ends_with($r->url(), '/sendMessage'));
    }

    public function test_hidden_deleted_and_unsaved_products_are_rejected(): void
    {
        $product = $this->product(); $product->update(['is_active' => false]);
        $this->assertFalse((new TelegramProductShareService(new TelegramDirectAppLink))->share($product)['success']);
        $product->update(['is_active' => true]); $product->delete();
        $this->assertFalse((new TelegramProductShareService(new TelegramDirectAppLink))->share($product)['success']);
        $this->assertFalse((new TelegramProductShareService(new TelegramDirectAppLink))->share(new Product)['success']);
        Http::assertNothingSent();
    }

    public function test_active_variant_prices_show_from_then_single_price(): void
    {
        $product = $this->product();
        foreach ([[12, true], [18, true], [1, false]] as [$price, $active]) {
            DB::table('product_variants')->insert(['product_id' => $product->id, 'selling_price' => $price, 'is_active' => $active]);
        }
        (new TelegramProductShareService(new TelegramDirectAppLink))->share($product);
        Http::assertSent(fn ($r) => $r['text'] === "Shirt <Blue>\n\nFrom $12.00");
        DB::table('product_variants')->where('is_active', true)->update(['selling_price' => 12]);
        (new TelegramProductShareService(new TelegramDirectAppLink))->share($product);
        Http::assertSent(fn ($r) => $r['text'] === "Shirt <Blue>\n\n$12.00");
    }

    public function test_exact_direct_link_for_persisted_product_49(): void
    {
        $product = $this->product();
        DB::table('products')->where('id', $product->id)->update(['id' => 49]);
        $product = Product::findOrFail(49);
        (new TelegramProductShareService(new TelegramDirectAppLink))->share($product);
        Http::assertSent(fn ($r) => $r['reply_markup']['inline_keyboard'][0][0]['url']
            === 'https://t.me/minishopappcambo_bot/blueboyshop?startapp=product_49');
    }

    public function test_empty_or_invalid_short_name_never_sends_or_falls_back(): void
    {
        $product = $this->product();
        foreach (['', ' ', '../app', 'app?x=1'] as $name) {
            config(['services.telegram.direct_app_short_name' => $name]);
            $this->assertFalse((new TelegramProductShareService(new TelegramDirectAppLink))->share($product)['success']);
        }
        Http::assertNothingSent();
    }

    public function test_missing_config_is_safe(): void
    {
        foreach (['bot_token', 'bot_username', 'products_chat_id', 'direct_app_short_name'] as $key) {
            $old = config('services.telegram.'.$key);
            config(['services.telegram.'.$key => null]);
            $this->assertFalse((new TelegramProductShareService(new TelegramDirectAppLink))->share($this->product())['success']);
            config(['services.telegram.'.$key => $old]);
        }
        Http::assertNothingSent();
    }

    public function test_gateway_failures_and_exceptions_do_not_expose_secrets_or_retry(): void
    {
        $product = $this->product();
        Log::spy();
        foreach ([500, 200] as $status) {
            Http::swap(new \Illuminate\Http\Client\Factory);
            Http::preventStrayRequests();
            Http::fake(['*' => Http::response(['ok' => false, 'description' => 'test-secret'], $status)]);
            $result = (new TelegramProductShareService(new TelegramDirectAppLink))->share($product);
            $this->assertFalse($result['success']);
            $this->assertStringNotContainsString('test-secret', json_encode($result));
            Http::assertSentCount(1);
        }
        Http::swap(new \Illuminate\Http\Client\Factory);
        Http::preventStrayRequests();
        Http::fake(fn () => throw new \RuntimeException('https://api.telegram.org/bottest-secret/sendMessage'));
        $result = (new TelegramProductShareService(new TelegramDirectAppLink))->share($product);
        $this->assertFalse($result['success']);
        $this->assertStringNotContainsString('test-secret', json_encode($result));
        Log::shouldHaveReceived('warning')->times(3)->withArgs(fn ($message, $context) => !str_contains(json_encode([$message, $context]), 'test-secret'));
    }
}
