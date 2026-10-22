<?php

namespace App\Services;

class TelegramDirectAppLink
{
    public function shop(): ?string
    {
        $parts = $this->configuredParts();
        if (!$parts) {
            return null;
        }

        return sprintf('https://t.me/%s/%s?startapp=shop', $parts['username'], $parts['short_name']);
    }

    public function product(int $productId): ?string
    {
        if ($productId < 1) {
            return null;
        }

        $parts = $this->configuredParts();
        if (!$parts) {
            return null;
        }

        return sprintf('https://t.me/%s/%s?startapp=product_%d', $parts['username'], $parts['short_name'], $productId);
    }

    private function configuredParts(): ?array
    {
        $username = config('services.telegram.bot_username');
        $shortName = config('services.telegram.direct_app_short_name');

        if (!is_string($username) || preg_match('/\A[A-Za-z0-9_]{5,32}\z/', $username) !== 1
            || !is_string($shortName) || preg_match('/\A[A-Za-z0-9_]+\z/', $shortName) !== 1) {
            return null;
        }

        return ['username' => $username, 'short_name' => $shortName];
    }
}
