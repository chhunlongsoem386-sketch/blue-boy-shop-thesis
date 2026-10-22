<?php

namespace Tests\Unit;

use App\Services\TelegramInitDataValidator;
use DomainException;
use Illuminate\Support\Carbon;
use PHPUnit\Framework\Attributes\DataProvider;
use Tests\TestCase;

class TelegramInitDataValidatorTest extends TestCase
{
    private const TOKEN = 'test-only-bot-token';
    private const NOW = 1800000000;

    protected function setUp(): void
    {
        parent::setUp();
        config(['services.telegram.bot_token' => self::TOKEN, 'services.telegram.mini_app_auth_max_age' => 300]);
        Carbon::setTestNow(Carbon::createFromTimestamp(self::NOW));
    }

    protected function tearDown(): void
    {
        Carbon::setTestNow();
        parent::tearDown();
    }

    private function signed(array $fields): string
    {
        $sorted = $fields;
        ksort($sorted, SORT_STRING);
        $check = implode("\n", array_map(fn ($key) => $key.'='.$sorted[$key], array_keys($sorted)));
        $key = hash_hmac('sha256', self::TOKEN, 'WebAppData', true);
        $fields['hash'] = hash_hmac('sha256', $check, $key);

        return http_build_query($fields, '', '&', PHP_QUERY_RFC3986);
    }

    private function validate(string $raw): array
    {
        return (new TelegramInitDataValidator)->validate($raw);
    }

    public function test_valid_data_preserves_fields_and_returns_string_identity(): void
    {
        $user = ['id' => 4503599627370495, 'first_name' => 'សួស្តី + A&B', 'last_name' => 'Boy', 'username' => 'blue_boy', 'language_code' => 'km', 'photo_url' => 'https://example.com/a?x=1&y=2', 'is_premium' => true];
        $result = $this->validate($this->signed(['user' => json_encode($user), 'signature' => 'opaque-signature', 'auth_date' => (string) self::NOW, 'query_id' => 'query+test']));
        $this->assertSame('4503599627370495', $result['telegram_user_id']);
        $this->assertSame(self::NOW, $result['auth_date']);
        foreach (['first_name', 'last_name', 'username', 'language_code', 'photo_url'] as $field) {
            $this->assertSame($user[$field], $result[$field]);
        }
        $this->assertCount(7, $result);
    }

    #[DataProvider('invalidFields')]
    public function test_rejects_invalid_signed_data(array $fields, string $message): void
    {
        $this->expectException(DomainException::class);
        $this->expectExceptionMessage($message);
        $this->validate($this->signed($fields));
    }

    public static function invalidFields(): array
    {
        $base = ['auth_date' => (string) self::NOW];
        return [
            'missing date' => [[], 'Missing Telegram auth_date.'],
            'stale' => [['auth_date' => (string) (self::NOW - 301)], 'Stale Telegram auth_date.'],
            'future' => [['auth_date' => (string) (self::NOW + 31)], 'Future Telegram auth_date.'],
            'nonnumeric date' => [['auth_date' => 'yesterday'], 'Invalid Telegram auth_date.'],
            'fractional date' => [['auth_date' => '1800000000.5'], 'Invalid Telegram auth_date.'],
            'overflow date' => [['auth_date' => '999999999999999999999'], 'Invalid Telegram auth_date.'],
            'malformed JSON' => [$base + ['user' => '{'], 'Malformed Telegram user JSON.'],
            'array user' => [$base + ['user' => '[]'], 'Malformed Telegram user JSON.'],
            'missing ID' => [$base + ['user' => '{"first_name":"Test"}'], 'Missing Telegram user ID.'],
            'float ID' => [$base + ['user' => '{"id":123.5}'], 'Invalid Telegram user ID.'],
            'negative ID' => [$base + ['user' => '{"id":-123}'], 'Invalid Telegram user ID.'],
            'boolean ID' => [$base + ['user' => '{"id":true}'], 'Invalid Telegram user ID.'],
            'overflow ID' => [$base + ['user' => '{"id":9223372036854775808}'], 'Invalid Telegram user ID.'],
            'invalid field type' => [$base + ['user' => '{"id":123,"username":[]}'], 'Invalid Telegram user field.'],
        ];
    }

    #[DataProvider('invalidQueries')]
    public function test_rejects_invalid_queries(string $raw, string $message): void
    {
        $this->expectException(DomainException::class);
        $this->expectExceptionMessage($message);
        $this->validate($raw);
    }

    public static function invalidQueries(): array
    {
        return [
            ['', 'Empty Telegram initData.'],
            ['auth_date=1800000000', 'Missing Telegram hash.'],
            ['hash=bad', 'Invalid Telegram hash.'],
            ['hash='.str_repeat('0', 64).'&auth_date=1800000000', 'Invalid Telegram hash.'],
            ['hash=a&%68ash=b', 'Duplicate Telegram query key.'],
            ['user=%ZZ', 'Malformed Telegram query string.'],
            ['user[]=x', 'Invalid Telegram query key.'],
        ];
    }

    public function test_tampered_user_fails_hmac_before_json_parsing(): void
    {
        $raw = $this->signed(['auth_date' => (string) self::NOW, 'user' => '{"id":123}']);
        $raw = str_replace(rawurlencode('{"id":123}'), rawurlencode('{'), $raw);
        $this->expectException(DomainException::class);
        $this->expectExceptionMessage('Invalid Telegram hash.');
        $this->validate($raw);
    }

    public function test_freshness_boundaries_and_optional_user(): void
    {
        foreach ([self::NOW - 300, self::NOW + 30] as $date) {
            $this->assertSame(['auth_date' => $date], $this->validate($this->signed(['auth_date' => (string) $date])));
        }
        config(['services.telegram.mini_app_auth_max_age' => 10]);
        $this->expectException(DomainException::class);
        $this->expectExceptionMessage('Stale Telegram auth_date.');
        $this->validate($this->signed(['auth_date' => (string) (self::NOW - 11)]));
    }

    public function test_decimal_string_id_is_preserved(): void
    {
        $result = $this->validate($this->signed(['auth_date' => (string) self::NOW, 'user' => '{"id":"9223372036854775807"}']));
        $this->assertSame('9223372036854775807', $result['telegram_user_id']);
    }

    public function test_wrong_bot_token_fails(): void
    {
        $raw = $this->signed(['auth_date' => (string) self::NOW]);
        config(['services.telegram.bot_token' => 'different-test-token']);
        $this->expectException(DomainException::class);
        $this->expectExceptionMessage('Invalid Telegram hash.');
        $this->validate($raw);
    }

    public function test_missing_configuration_fails_closed(): void
    {
        config(['services.telegram.bot_token' => null]);
        $this->expectException(\LogicException::class);
        $this->expectExceptionMessage('Invalid Telegram validator configuration.');
        $this->validate($this->signed(['auth_date' => (string) self::NOW]));
    }
}
