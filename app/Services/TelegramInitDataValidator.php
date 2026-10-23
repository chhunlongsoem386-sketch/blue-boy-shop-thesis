<?php

namespace App\Services;

use DomainException;
use LogicException;

class TelegramInitDataValidator
{
    private const FUTURE_CLOCK_SKEW_SECONDS = 30;

    /**
     * Validate launch data only; this does not log in or link a BBS account.
     * Returns auth_date and, when supplied, an allowlisted user projection.
     * Text fields remain plain data and must be escaped by their eventual UI.
     *
     * @throws DomainException Invalid Telegram data (messages contain no input).
     * @throws LogicException Missing or invalid server configuration.
     */
    public function validate(#[\SensitiveParameter] string $initData): array
    {
        return $this->validateData($initData, true);
    }

    public function validateSignatureOnly(#[\SensitiveParameter] string $initData): array
    {
        return $this->validateData($initData, false);
    }

    /**
     * Validate a return from the external Google browser for an already-started
     * Telegram Google-link challenge. The caller must still verify the
     * challenge secret, Telegram subject, status and challenge expiry.
     *
     * @throws DomainException Invalid Telegram data (messages contain no input).
     * @throws LogicException Missing or invalid server configuration.
     */
    public function validateGoogleLinkContinuation(#[\SensitiveParameter] string $initData): array
    {
        return $this->validateData($initData, false);
    }

    private function validateData(#[\SensitiveParameter] string $initData, bool $enforceMaxAge): array
    {
        if ($initData === '') {
            throw new DomainException('Empty Telegram initData.');
        }

        $fields = [];
        // Unlike parse_str, preserve key spelling and reject duplicate keys.
        // Decode each value once; do not normalize or re-encode signed JSON.
        foreach (explode('&', $initData) as $pair) {
            if (! str_contains($pair, '=') || preg_match('/%(?![0-9a-fA-F]{2})/', $pair)) {
                throw new DomainException('Malformed Telegram query string.');
            }
            [$key, $value] = array_map('urldecode', explode('=', $pair, 2));
            if (! preg_match('/\A[A-Za-z_][A-Za-z0-9_]*\z/', $key)) {
                throw new DomainException('Invalid Telegram query key.');
            }
            if (array_key_exists($key, $fields)) {
                throw new DomainException('Duplicate Telegram query key.');
            }
            $fields[$key] = $value;
        }

        if (! array_key_exists('hash', $fields)) {
            throw new DomainException('Missing Telegram hash.');
        }
        $receivedHash = $fields['hash'];
        if (! preg_match('/\A[0-9a-f]{64}\z/', $receivedHash)) {
            throw new DomainException('Invalid Telegram hash.');
        }
        unset($fields['hash']);
        ksort($fields, SORT_STRING);
        $lines = [];
        foreach ($fields as $key => $value) {
            $lines[] = $key.'='.$value;
        }

        $botToken = config('services.telegram.bot_token');
        $maxAge = filter_var(config('services.telegram.mini_app_auth_max_age', 300), FILTER_VALIDATE_INT);
        if (! is_string($botToken) || trim($botToken) === '' || $maxAge === false || $maxAge <= 0) {
            throw new LogicException('Invalid Telegram validator configuration.');
        }
        // Bot-token HMAC path: exclude only hash; retain signature if present.
        $secret = hash_hmac('sha256', $botToken, 'WebAppData', true);
        $expectedHash = hash_hmac('sha256', implode("\n", $lines), $secret);
        if (! hash_equals($expectedHash, $receivedHash)) {
            throw new DomainException('Invalid Telegram hash.');
        }

        if (! array_key_exists('auth_date', $fields)) {
            throw new DomainException('Missing Telegram auth_date.');
        }
        $authDate = filter_var($fields['auth_date'], FILTER_VALIDATE_INT);
        if (! preg_match('/\A[1-9][0-9]*\z/', $fields['auth_date']) || $authDate === false) {
            throw new DomainException('Invalid Telegram auth_date.');
        }
        $now = now()->timestamp;
        if ($authDate > $now + self::FUTURE_CLOCK_SKEW_SECONDS) {
            throw new DomainException('Future Telegram auth_date.');
        }
        if ($enforceMaxAge && $authDate < $now - $maxAge) {
            throw new DomainException('Stale Telegram auth_date.');
        }

        $result = ['auth_date' => $authDate];
        if (! array_key_exists('user', $fields)) {
            return $result;
        }
        try {
            $user = json_decode($fields['user'], false, 32, JSON_THROW_ON_ERROR | JSON_BIGINT_AS_STRING);
        } catch (\JsonException) {
            throw new DomainException('Malformed Telegram user JSON.');
        }
        if (! $user instanceof \stdClass) {
            throw new DomainException('Malformed Telegram user JSON.');
        }
        if (! isset($user->id)) {
            throw new DomainException('Missing Telegram user ID.');
        }
        $id = $user->id;
        if ((! is_int($id) && ! is_string($id)) || ! preg_match('/\A[1-9][0-9]{0,18}\z/', (string) $id)
            || (strlen((string) $id) === 19 && strcmp((string) $id, '9223372036854775807') > 0)) {
            throw new DomainException('Invalid Telegram user ID.');
        }
        $result['telegram_user_id'] = (string) $id;
        foreach (['first_name', 'last_name', 'username', 'language_code', 'photo_url'] as $field) {
            if (property_exists($user, $field)) {
                if (! is_string($user->$field)) {
                    throw new DomainException('Invalid Telegram user field.');
                }
                $result[$field] = $user->$field;
            }
        }

        return $result;
    }
}
