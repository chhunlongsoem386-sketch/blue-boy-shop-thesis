<?php

namespace Tests\Feature;

use Illuminate\Support\Carbon;
use Tests\TestCase;

class TelegramMiniAppValidationTest extends TestCase
{
    protected function setUp(): void
    {
        parent::setUp();
        config(['services.telegram.bot_token' => 'fake-test-token', 'services.telegram.mini_app_auth_max_age' => 300]);
        Carbon::setTestNow(Carbon::createFromTimestamp(1800000000));
    }

    protected function tearDown(): void
    {
        Carbon::setTestNow();
        parent::tearDown();
    }

    private function signed(int $date = 1800000000): string
    {
        $fields = ['auth_date' => (string) $date, 'user' => '{"id":123456789,"first_name":"Blue","username":"boy","photo_url":"https://example.com/private-photo"}'];
        $check = 'auth_date='.$fields['auth_date']."\nuser=".$fields['user'];
        $fields['hash'] = hash_hmac('sha256', $check, hash_hmac('sha256', 'fake-test-token', 'WebAppData', true));
        return http_build_query($fields, '', '&', PHP_QUERY_RFC3986);
    }

    public function test_valid_public_request_returns_only_allowlisted_data(): void
    {
        $this->postJson('/api/telegram-mini-app/validate', ['init_data' => $this->signed()])
            ->assertOk()->assertExactJson([
                'valid' => true,
                'telegram_user' => ['id' => '123456789', 'first_name' => 'Blue', 'username' => 'boy'],
                'auth_date' => 1800000000,
            ])->assertHeader('Cache-Control', 'no-store, private');
        $this->assertGuest();
    }

    public function test_tampered_and_stale_payloads_return_generic_failure(): void
    {
        foreach ([str_replace('123456789', '987654321', $this->signed()), $this->signed(1799999699)] as $raw) {
            $this->postJson('/api/telegram-mini-app/validate', ['init_data' => $raw])
                ->assertUnauthorized()->assertExactJson(['valid' => false, 'message' => 'Telegram session validation failed.']);
        }
    }

    public function test_missing_nonstring_and_oversized_input_are_rejected(): void
    {
        foreach ([[], ['init_data' => ['bad']], ['init_data' => str_repeat('a', 16385)]] as $input) {
            $this->postJson('/api/telegram-mini-app/validate', $input)->assertStatus(422)
                ->assertExactJson(['valid' => false, 'message' => 'Telegram session validation failed.']);
        }
    }

    public function test_raw_input_is_not_trimmed_into_valid_data(): void
    {
        $this->postJson('/api/telegram-mini-app/validate', ['init_data' => $this->signed().' '])->assertUnauthorized();
    }

    public function test_configuration_failure_is_generic(): void
    {
        config(['services.telegram.bot_token' => null]);
        $this->postJson('/api/telegram-mini-app/validate', ['init_data' => $this->signed()])
            ->assertStatus(503)->assertExactJson(['valid' => false, 'message' => 'Telegram session validation failed.']);
    }
}
