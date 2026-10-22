<?php

namespace App\Services;

class CambodiaLocationLabelResolver
{
    private static ?array $dictionary = null;

    public function __construct(private readonly ?array $locations = null) {}

    /** Display values only: never mutate the canonical order address snapshot. */
    public function resolveOrderAddressLabels(?string $province, ?string $district, ?string $commune, ?string $village, ?string $locale): array
    {
        $original = ['province' => $province, 'district_khan' => $district, 'commune_sangkat' => $commune, 'village' => $village];
        $locale = strtoupper(trim((string) $locale));
        if (! in_array($locale, ['KH', 'CN'], true)) {
            return $original;
        }

        $result = $original;
        $siblings = $this->locations ?? self::dictionary();
        foreach ($original as $field => $snapshot) {
            if ($snapshot === null || $snapshot === '') {
                break;
            }
            // Exact canonical value or EN label only; no fuzzy or global matching.
            $matches = array_values(array_filter($siblings, fn ($node) => is_array($node)
                && (($node['value'] ?? null) === $snapshot || ($node['labels']['EN'] ?? null) === $snapshot)));
            if (count($matches) !== 1) {
                // Without an unambiguous parent, all descendants retain their snapshots.
                break;
            }
            $node = $matches[0];
            $label = $node['labels'][$locale] ?? null;
            if (is_string($label) && trim($label) !== '') {
                $result[$field] = $label;
            }
            $siblings = is_array($node['children'] ?? null) ? $node['children'] : [];
        }

        return $result;
    }

    private static function dictionary(): array
    {
        if (self::$dictionary === null) {
            // Once per PHP process/worker. A missing or invalid deployment artifact fails soft.
            $json = @file_get_contents(resource_path('data/cambodia-locations.json'));
            $data = is_string($json) ? json_decode($json, true) : null;
            self::$dictionary = is_array($data['locations'] ?? null) ? $data['locations'] : [];
        }

        return self::$dictionary;
    }
}
