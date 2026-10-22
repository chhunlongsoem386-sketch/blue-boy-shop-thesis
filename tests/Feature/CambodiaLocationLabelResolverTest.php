<?php

namespace Tests\Feature;

use App\Services\CambodiaLocationLabelResolver;
use PHPUnit\Framework\Attributes\DataProvider;
use Tests\TestCase;

class CambodiaLocationLabelResolverTest extends TestCase
{
    public static function locales(): array
    {
        return [
            'Khmer' => ['KH', ['រាជធានីភ្នំពេញ', 'ខណ្ឌសែនសុខ', 'សង្កាត់ក្រាំងធ្នង់', 'ព្រៃខ្លា']],
            'normalized Khmer' => [' kh ', ['រាជធានីភ្នំពេញ', 'ខណ្ឌសែនសុខ', 'សង្កាត់ក្រាំងធ្នង់', 'ព្រៃខ្លា']],
            'English' => ['EN', ['Phnom Penh Capital', 'Saensokh Khan', 'Krang Thnong Sangkat', 'Prey Khla']],
            'Chinese with source fallbacks' => ['CN', ['金边', 'Saensokh Khan', 'Krang Thnong Sangkat', 'Prey Khla']],
            'unsupported' => ['XX', ['Phnom Penh Capital', 'Saensokh Khan', 'Krang Thnong Sangkat', 'Prey Khla']],
            'missing' => [null, ['Phnom Penh Capital', 'Saensokh Khan', 'Krang Thnong Sangkat', 'Prey Khla']],
        ];
    }

    #[DataProvider('locales')]
    public function test_complete_real_hierarchy(?string $locale, array $expected): void
    {
        $actual = app(CambodiaLocationLabelResolver::class)->resolveOrderAddressLabels('Phnom Penh Capital', 'Saensokh Khan', 'Krang Thnong Sangkat', 'Prey Khla', $locale);
        $this->assertSame($expected, array_values($actual));
    }

    public function test_partial_lookup_preserves_unknown_descendants_exactly(): void
    {
        $actual = app(CambodiaLocationLabelResolver::class)->resolveOrderAddressLabels('Phnom Penh Capital', 'Saensokh Khan', ' Custom commune ', 'Prey Khla', 'KH');
        $this->assertSame(['រាជធានីភ្នំពេញ', 'ខណ្ឌសែនសុខ', ' Custom commune ', 'Prey Khla'], array_values($actual));
        $actual = app(CambodiaLocationLabelResolver::class)->resolveOrderAddressLabels('Phnom Penh Capital', 'Saensok Khan', 'Krang Thnong Sangkat', 'Prey Khla', 'KH');
        $this->assertSame(['រាជធានីភ្នំពេញ', 'Saensok Khan', 'Krang Thnong Sangkat', 'Prey Khla'], array_values($actual));
    }

    public function test_missing_label_does_not_prevent_matching_children_and_other_parents_are_never_used(): void
    {
        $node = fn ($value, $label, $children = []) => ['value' => $value, 'labels' => ['KH' => $label], 'children' => $children];
        $resolver = new CambodiaLocationLabelResolver([
            $node('P', 'Province KH', [
                $node('D', '', [$node('C', 'Commune KH', [$node('V', 'Correct village')])]),
                $node('Other D', 'Other district', [$node('Other C', 'Wrong commune', [$node('V', 'Wrong village')])]),
            ]),
            $node('Other P', 'Other province', [$node('D', 'Wrong district')]),
        ]);
        $this->assertSame(['Province KH', 'D', 'Commune KH', 'Correct village'], array_values($resolver->resolveOrderAddressLabels('P', 'D', 'C', 'V', 'KH')));
        $this->assertSame(['Province KH', 'D', 'Other C', 'V'], array_values($resolver->resolveOrderAddressLabels('P', 'D', 'Other C', 'V', 'KH')));
        $this->assertSame(['Unknown P', 'D', 'C', 'V'], array_values($resolver->resolveOrderAddressLabels('Unknown P', 'D', 'C', 'V', 'KH')));
        $this->assertSame(['P', 'D', 'C', 'V'], array_values($resolver->resolveOrderAddressLabels('P', 'D', 'C', 'V', 'CN')));
    }

    public function test_ambiguous_siblings_are_not_guessed_even_if_a_descendant_could_match(): void
    {
        $resolver = new CambodiaLocationLabelResolver([['value' => 'P', 'labels' => ['KH' => 'Province KH'], 'children' => [
            ['value' => 'D', 'labels' => ['KH' => 'First'], 'children' => [['value' => 'C', 'labels' => ['KH' => 'Guess']]]],
            ['value' => 'Alias', 'labels' => ['EN' => 'D', 'KH' => 'Second']],
        ]]]);
        $this->assertSame(['Province KH', 'D', 'C', 'V'], array_values($resolver->resolveOrderAddressLabels('P', 'D', 'C', 'V', 'KH')));
    }

    public function test_empty_dictionary_and_null_values_fail_soft(): void
    {
        $this->assertSame([' Custom ', null, '', 'Unknown'], array_values((new CambodiaLocationLabelResolver([]))->resolveOrderAddressLabels(' Custom ', null, '', 'Unknown', 'KH')));
    }

    public function test_export_is_from_the_current_source_and_preserves_the_complete_code_hierarchy(): void
    {
        $labels = json_decode(file_get_contents(resource_path('data/cambodia-locations.json')), true, flags: JSON_THROW_ON_ERROR);
        $codes = json_decode(file_get_contents(resource_path('data/cambodia-location-codes.json')), true, flags: JSON_THROW_ON_ERROR);
        $this->assertSame(hash_file('sha256', base_path('ecommerce-frontend/src/data/cambodiaLocations.js')), $labels['source_sha256']);
        $parents = [[], [], [], []];
        $walk = function ($nodes, $level, $parent) use (&$walk, &$parents) {
            foreach ($nodes as $node) {
                $parents[$level][$node['code']] = $parent;
                if ($level < 3) {
                    $walk($node['children'], $level + 1, $node['code']);
                }
            }
        };
        $walk($labels['locations'], 0, null);
        $this->assertEquals($codes['parents'], $parents);
    }
}
