<?php

namespace App\Services;

class CambodiaLocationService
{
    public function valid(array $input): bool
    {
        $data = json_decode(file_get_contents(resource_path('data/cambodia-location-codes.json')), true, 512, JSON_THROW_ON_ERROR);
        $parent = null;
        foreach (['province_code', 'district_code', 'commune_code', 'village_code'] as $level => $field) {
            $code = $input[$field] ?? '';
            if (! array_key_exists($code, $data['parents'][$level]) || $data['parents'][$level][$code] !== $parent) {
                return false;
            }
            $parent = $code;
        }

        return true;
    }
}
