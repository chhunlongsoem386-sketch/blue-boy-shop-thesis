<?php

namespace Tests\Feature;

use App\Models\Category;
use App\Models\Product;
use App\Models\ProductVariant;
use App\Models\StockMovement;
use App\Models\User;
use App\Services\ProductStockService;
use Illuminate\Database\Events\TransactionBeginning;
use Illuminate\Database\Events\TransactionCommitted;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Event;
use Illuminate\Support\Facades\Http;
use Illuminate\Support\Facades\Schema;
use Laravel\Sanctum\Sanctum;
use Mockery;
use PHPUnit\Framework\Attributes\DataProvider;
use RuntimeException;
use Tests\TestCase;

class ProductVariantBatchTest extends TestCase
{
    protected function setUp(): void
    {
        // TestCase refuses any connection other than testing SQLite :memory:.
        parent::setUp();

        Http::preventStrayRequests();

        Schema::create('users', function (Blueprint $table) {
            $table->id();
            $table->string('name');
            $table->string('email')->unique();
            $table->string('password');
            $table->string('role')->default('customer');
            $table->boolean('is_active')->default(true);
            $table->rememberToken();
            $table->timestamps();
        });

        Schema::create('categories', function (Blueprint $table) {
            $table->id();
            $table->string('name');
            $table->softDeletes();
            $table->timestamps();
        });

        Schema::create('products', function (Blueprint $table) {
            $table->id();
            $table->foreignId('category_id')->constrained()->cascadeOnDelete();
            $table->string('name');
            $table->string('product_code')->nullable();
            $table->decimal('selling_price', 10, 2)->nullable();
            $table->decimal('original_price', 10, 2)->nullable();
            $table->decimal('purchase_cost', 10, 2)->nullable();
            $table->integer('stock')->default(0);
            $table->boolean('is_active')->default(true);
            $table->softDeletes();
            $table->timestamps();
        });

        // Keep the real nullable composite uniqueness and current non-unique SKU
        // index. The historical backfill itself needs obsolete product columns.
        (require database_path('migrations/2026_09_12_000001_create_product_variants_table.php'))->up();
        Schema::table('product_variants', function (Blueprint $table) {
            $table->dropUnique('product_variants_variant_sku_unique');
            $table->index('variant_sku', 'product_variants_variant_sku_index');
        });

        Schema::create('stock_movements', function (Blueprint $table) {
            $table->id();
            $table->foreignId('product_id')->constrained()->cascadeOnDelete();
            $table->foreignId('product_variant_id')->nullable()->constrained('product_variants')->nullOnDelete();
            $table->foreignId('user_id')->nullable()->constrained()->nullOnDelete();
            $table->unsignedBigInteger('order_id')->nullable();
            $table->string('type');
            $table->integer('quantity_change');
            $table->integer('stock_before');
            $table->integer('stock_after');
            $table->decimal('purchase_cost', 10, 2)->nullable();
            $table->text('note')->nullable();
            $table->timestamps();
        });
    }

    #[DataProvider('unauthorizedAccounts')]
    public function test_only_active_admin_can_create_a_batch(?string $role, bool $active, int $status): void
    {
        $product = $this->product();
        if ($role !== null) {
            $this->authenticate($role, $active);
        }

        $this->postJson($this->endpoint($product), [
            'variants' => [$this->row()],
        ])->assertStatus($status);

        $this->assertNoWrites($product);
    }

    public static function unauthorizedAccounts(): array
    {
        return [
            'guest' => [null, true, 401],
            'inactive admin' => ['admin', false, 401],
            'staff' => ['staff', true, 403],
            'customer' => ['customer', true, 403],
        ];
    }

    public function test_six_color_size_variants_use_one_transaction_and_one_final_stock_sync(): void
    {
        $this->authenticate();
        $product = $this->product();
        $rows = [];
        foreach (['Black', 'Brown'] as $color) {
            foreach (['39', '40', '41'] as $size) {
                $index = count($rows);
                $rows[] = $this->row([
                    'client_key' => 'draft-'.$index,
                    'color' => $color,
                    'size' => $size,
                    'size_type' => 'Shoe',
                    'variant_sku' => 'BBS-CL-001-'.$color.'-'.$size,
                    'stock_quantity' => $index + 1,
                    'sort_order' => $index,
                ]);
            }
        }

        $begins = 0;
        $commits = 0;
        Event::listen(TransactionBeginning::class, function () use (&$begins) {
            $begins++;
        });
        Event::listen(TransactionCommitted::class, function () use (&$commits) {
            $commits++;
        });
        $stockService = Mockery::mock(ProductStockService::class);
        $stockService->shouldReceive('syncProductStockFromActiveVariants')
            ->once()
            ->andReturnUsing(function (Product $lockedProduct) use ($product) {
                $this->assertSame($product->id, $lockedProduct->id);
                $this->assertSame(1, DB::transactionLevel());
                $this->assertDatabaseCount('product_variants', 6);
                $this->assertDatabaseCount('stock_movements', 6);

                return (new ProductStockService)->syncProductStockFromActiveVariants($lockedProduct);
            });
        $this->app->instance(ProductStockService::class, $stockService);

        $response = $this->postJson($this->endpoint($product), ['variants' => $rows]);

        $response->assertCreated()->assertJsonPath('created', true)
            ->assertJsonPath('count', 6)->assertJsonCount(6, 'variants');
        foreach ($rows as $index => $row) {
            foreach ($row as $field => $value) {
                $response->assertJsonPath("variants.{$index}.{$field}", $value);
            }
            $this->assertDatabaseHas('product_variants', [
                'id' => $response->json("variants.{$index}.id"),
                'product_id' => $product->id,
                'color' => $row['color'],
                'size' => $row['size'],
                'sort_order' => $index,
            ]);
        }
        $this->assertSame(1, $begins);
        $this->assertSame(1, $commits);
        $this->assertSame(0, DB::transactionLevel());
        $this->assertSame(21, (int) $product->refresh()->stock);
        $this->assertFalse(Schema::hasColumn('product_variants', 'client_key'));
        $this->assertEqualsCanonicalizing([
            'client_key', 'id', 'variant_sku', 'color', 'size', 'size_type',
            'purchase_cost', 'selling_price', 'original_price', 'stock_quantity',
            'low_stock_threshold', 'is_active', 'sort_order',
        ], array_keys($response->json('variants.0')));
    }

    #[DataProvider('singleOptionBatches')]
    public function test_color_only_and_size_only_batches_are_supported(array $options): void
    {
        $this->authenticate();
        $product = $this->product();
        $rows = [];
        foreach ($options as $index => $option) {
            $rows[] = $this->row([
                'client_key' => 'option-'.$index,
                'color' => $option[0],
                'size' => $option[1],
            ]);
        }

        $response = $this->postJson($this->endpoint($product), ['variants' => $rows]);

        $response->assertCreated()->assertJsonPath('count', count($rows));
        foreach ($options as $index => [$color, $size]) {
            $response->assertJsonPath("variants.{$index}.color", $color)
                ->assertJsonPath("variants.{$index}.size", $size);
        }
        $this->assertDatabaseCount('stock_movements', 0);
        $this->assertSame(0, (int) $product->refresh()->stock);
    }

    public static function singleOptionBatches(): array
    {
        return [
            'color only' => [[['Black', null], ['Brown', null]]],
            'size only' => [[[null, '29'], [null, '30'], [null, '31']]],
        ];
    }

    public function test_defaults_and_optional_text_normalization_preserve_display_spelling(): void
    {
        $this->authenticate();
        $product = $this->product();

        $response = $this->postJson($this->endpoint($product), [
            'variants' => [
                ['client_key' => 'color', 'color' => '  Midnight BLUE  ', 'size' => '  ', 'size_type' => ' Shoe ', 'variant_sku' => ' custom / Sku.01 '],
                ['client_key' => 'size', 'color' => '', 'size' => '  XL ', 'size_type' => '', 'variant_sku' => ' '],
                ['client_key' => 'minimum', 'color' => 'Brown'],
            ],
        ]);

        $response->assertCreated()
            ->assertJsonPath('variants.0.color', 'Midnight BLUE')
            ->assertJsonPath('variants.0.size', null)
            ->assertJsonPath('variants.0.size_type', 'Shoe')
            ->assertJsonPath('variants.0.variant_sku', 'custom / Sku.01')
            ->assertJsonPath('variants.1.color', null)
            ->assertJsonPath('variants.1.size', 'XL')
            ->assertJsonPath('variants.1.size_type', null)
            ->assertJsonPath('variants.1.variant_sku', null)
            ->assertJsonPath('variants.2.selling_price', null)
            ->assertJsonPath('variants.2.original_price', null)
            ->assertJsonPath('variants.2.purchase_cost', null)
            ->assertJsonPath('variants.2.low_stock_threshold', null)
            ->assertJsonPath('variants.2.stock_quantity', 0)
            ->assertJsonPath('variants.2.is_active', true)
            ->assertJsonPath('variants.0.sort_order', 0)
            ->assertJsonPath('variants.1.sort_order', 1)
            ->assertJsonPath('variants.2.sort_order', 2);
        $this->assertDatabaseCount('stock_movements', 0);
    }

    public function test_explicit_order_and_nullable_fields_follow_existing_variant_semantics(): void
    {
        $this->authenticate();
        $product = $this->product();

        $this->postJson($this->endpoint($product), [
            'variants' => [
                $this->row(['sort_order' => 20, 'is_active' => null, 'stock_quantity' => null]),
                $this->row(['client_key' => 'second', 'color' => 'Brown', 'sort_order' => null]),
                $this->row(['client_key' => 'third', 'color' => 'White', 'sort_order' => 0]),
            ],
        ])->assertCreated()
            ->assertJsonPath('variants.0.client_key', 'draft-1')
            ->assertJsonPath('variants.0.sort_order', 20)
            ->assertJsonPath('variants.0.is_active', false)
            ->assertJsonPath('variants.0.stock_quantity', 0)
            ->assertJsonPath('variants.1.client_key', 'second')
            ->assertJsonPath('variants.1.sort_order', 1)
            ->assertJsonPath('variants.2.client_key', 'third')
            ->assertJsonPath('variants.2.sort_order', 0);
    }

    #[DataProvider('invalidBodies')]
    public function test_invalid_contract_is_rejected_before_any_writes(array $body, string $errorPath): void
    {
        $this->authenticate();
        $product = $this->product();

        $this->postJson($this->endpoint($product), $body)->assertUnprocessable()
            ->assertJsonPath('error_code', 'variant_batch_invalid')
            ->assertJsonValidationErrors([$errorPath]);

        $this->assertNoWrites($product);
    }

    public static function invalidBodies(): array
    {
        $valid = ['client_key' => 'draft-1', 'color' => 'Black', 'size' => '39', 'stock_quantity' => 5];

        return [
            'missing variants' => [[], 'variants'],
            'empty variants' => [['variants' => []], 'variants'],
            'non-array variants' => [['variants' => 'Black'], 'variants'],
            'associative variants' => [['variants' => ['draft-1' => $valid]], 'variants'],
            'sparse variants' => [['variants' => [1 => $valid]], 'variants'],
            'non-object row' => [['variants' => [$valid, 'Black']], 'variants.1'],
            'unknown top-level key' => [['variants' => [$valid], 'overwrite' => true], 'request'],
            'unknown row key' => [['variants' => [$valid, ['client_key' => 'draft-2', 'color' => 'Brown', 'product_id' => 9]]], 'variants.1'],
            'missing client key' => [['variants' => [['color' => 'Black']]], 'variants.0.client_key'],
            'empty client key' => [['variants' => [array_replace($valid, ['client_key' => ' '])]], 'variants.0.client_key'],
            'numeric client key' => [['variants' => [array_replace($valid, ['client_key' => 1])]], 'variants.0.client_key'],
            'long client key' => [['variants' => [array_replace($valid, ['client_key' => str_repeat('a', 101)])]], 'variants.0.client_key'],
            'duplicate client keys' => [['variants' => [$valid, array_replace($valid, ['color' => 'Brown'])]], 'variants.1.client_key'],
            'no real options' => [['variants' => [array_replace($valid, ['color' => ' ', 'size' => null])]], 'variants.0.color'],
        ];
    }

    #[DataProvider('invalidVariantFields')]
    public function test_existing_single_variant_field_rules_apply_to_every_row(string $field, mixed $value): void
    {
        $this->authenticate();
        $product = $this->product();
        $rows = [
            $this->row(['stock_quantity' => 5]),
            $this->row(['client_key' => 'invalid', 'color' => 'Brown', $field => $value]),
        ];

        $this->postJson($this->endpoint($product), ['variants' => $rows])
            ->assertUnprocessable()
            ->assertJsonPath('error_code', 'variant_batch_invalid')
            ->assertJsonValidationErrors(['variants.1.'.$field]);

        $this->assertNoWrites($product);
    }

    public static function invalidVariantFields(): array
    {
        return [
            'long color' => ['color', str_repeat('a', 101)],
            'long size' => ['size', str_repeat('a', 101)],
            'long size type' => ['size_type', str_repeat('a', 51)],
            'long sku' => ['variant_sku', str_repeat('a', 256)],
            'nontext color' => ['color', ['Black']],
            'nontext sku' => ['variant_sku', 123],
            'negative selling price' => ['selling_price', -1],
            'nonnumeric selling price' => ['selling_price', 'free'],
            'negative original price' => ['original_price', -1],
            'negative purchase cost' => ['purchase_cost', -1],
            'negative stock' => ['stock_quantity', -1],
            'fractional stock' => ['stock_quantity', 1.5],
            'negative threshold' => ['low_stock_threshold', -1],
            'fractional threshold' => ['low_stock_threshold', 1.5],
            'negative order' => ['sort_order', -1],
            'fractional order' => ['sort_order', 1.5],
            'invalid active flag' => ['is_active', 'yes'],
        ];
    }

    public function test_maximum_batch_size_is_accepted_and_one_extra_row_is_rejected(): void
    {
        $this->authenticate();
        $product = $this->product();
        $rows = array_map(fn (int $i) => $this->row([
            'client_key' => 'draft-'.$i,
            'color' => 'Color '.$i,
        ]), range(0, 100));

        $this->postJson($this->endpoint($product), ['variants' => $rows])
            ->assertUnprocessable()
            ->assertJsonPath('error_code', 'variant_batch_invalid')
            ->assertJsonValidationErrors(['variants']);
        $this->assertNoWrites($product);

        $this->postJson($this->endpoint($product), ['variants' => array_slice($rows, 0, 100)])
            ->assertCreated()->assertJsonPath('count', 100);
        $this->assertDatabaseCount('product_variants', 100);
    }

    #[DataProvider('duplicateCombinations')]
    public function test_duplicate_combinations_in_the_batch_are_rejected_null_safely(array $first, array $second): void
    {
        $this->authenticate();
        $product = $this->product();

        $response = $this->postJson($this->endpoint($product), [
            'variants' => [
                $this->row(array_replace($first, ['stock_quantity' => 5])),
                $this->row(array_replace($second, ['client_key' => 'draft-2'])),
            ],
        ]);

        $response->assertUnprocessable()->assertJsonPath('error_code', 'variant_batch_invalid');
        $this->assertRowError($response->json('errors'), 1);
        $this->assertNoWrites($product);
    }

    #[DataProvider('duplicateCombinations')]
    public function test_existing_combination_conflict_preserves_every_existing_record(array $existingOptions, array $incomingOptions): void
    {
        $this->authenticate();
        $product = $this->product(['stock' => 7]);
        $existing = $this->variant($product, array_replace($existingOptions, [
            'stock_quantity' => 7,
            'variant_sku' => 'Legacy / SKU',
            'selling_price' => 19,
            'sort_order' => 8,
        ]));
        $this->movement($product, $existing, 7);
        $before = $this->snapshot();

        $response = $this->postJson($this->endpoint($product), [
            'variants' => [
                $this->row(['color' => 'Unrelated', 'stock_quantity' => 3]),
                $this->row(array_replace($incomingOptions, ['client_key' => 'conflict'])),
            ],
        ]);

        $response->assertConflict()->assertJsonPath('error_code', 'variant_batch_conflict');
        $this->assertRowError($response->json('errors'), 1);
        $this->assertSame($before, $this->snapshot());
    }

    public static function duplicateCombinations(): array
    {
        return [
            'color and size ignore case and whitespace' => [
                ['color' => 'Black', 'size' => '39'],
                ['color' => ' black ', 'size' => ' 39 '],
            ],
            'existing display text is also normalized' => [
                ['color' => ' Black ', 'size' => ' 39 '],
                ['color' => 'BLACK', 'size' => '39'],
            ],
            'size type is not identity' => [
                ['color' => 'Black', 'size' => '39', 'size_type' => 'Shoe'],
                ['color' => 'Black', 'size' => '39', 'size_type' => 'Clothing'],
            ],
            'color only' => [
                ['color' => 'Black', 'size' => null],
                ['color' => 'black', 'size' => ' '],
            ],
            'size only' => [
                ['color' => null, 'size' => 'XL'],
                ['color' => '', 'size' => ' xl '],
            ],
            'unicode case' => [
                ['color' => 'ÉCRU', 'size' => null],
                ['color' => 'écru', 'size' => null],
            ],
        ];
    }

    public function test_nulls_and_option_delimiters_do_not_collide_with_real_values(): void
    {
        $this->authenticate();
        $product = $this->product();
        $options = [
            ['Black', null],
            [null, 'Black'],
            ['Black', 'null'],
            ['A|B', 'C'],
            ['A', 'B|C'],
        ];
        $rows = [];
        foreach ($options as $index => [$color, $size]) {
            $rows[] = $this->row(['client_key' => 'draft-'.$index, 'color' => $color, 'size' => $size]);
        }

        $this->postJson($this->endpoint($product), ['variants' => $rows])
            ->assertCreated()->assertJsonPath('count', 5);
    }

    public function test_duplicate_skus_in_a_batch_are_rejected_after_trimming_and_case_folding(): void
    {
        $this->authenticate();
        $product = $this->product();

        $this->postJson($this->endpoint($product), [
            'variants' => [
                $this->row(['variant_sku' => 'Custom / SKU', 'stock_quantity' => 5]),
                $this->row(['client_key' => 'draft-2', 'color' => 'Brown', 'variant_sku' => ' custom / sku ']),
            ],
        ])->assertUnprocessable()->assertJsonPath('error_code', 'variant_batch_invalid')
            ->assertJsonValidationErrors(['variants.1.variant_sku']);

        $this->assertNoWrites($product);
    }

    public function test_existing_legacy_duplicate_skus_are_preserved_when_a_batch_conflicts(): void
    {
        $this->authenticate();
        $product = $this->product(['stock' => 7]);
        $this->variant($product, ['variant_sku' => 'Legacy SKU', 'color' => 'White', 'stock_quantity' => 4]);
        $this->variant($product, ['variant_sku' => 'Legacy SKU', 'color' => 'Blue', 'stock_quantity' => 3, 'is_active' => false]);
        $before = $this->snapshot();

        $this->postJson($this->endpoint($product), [
            'variants' => [
                $this->row(['stock_quantity' => 5]),
                $this->row(['client_key' => 'conflict', 'color' => 'Brown', 'variant_sku' => ' legacy sku ']),
            ],
        ])->assertConflict()->assertJsonPath('error_code', 'variant_batch_conflict')
            ->assertJsonValidationErrors(['variants.1.variant_sku']);

        $this->assertSame($before, $this->snapshot());
    }

    public function test_matching_options_and_skus_on_another_product_do_not_conflict(): void
    {
        $this->authenticate();
        $otherProduct = $this->product();
        $otherVariant = $this->variant($otherProduct, ['variant_sku' => 'Shared SKU']);
        $before = $otherVariant->getRawOriginal();
        $product = $this->product();

        $this->postJson($this->endpoint($product), [
            'variants' => [$this->row(['variant_sku' => 'Shared SKU'])],
        ])->assertCreated()->assertJsonPath('variants.0.variant_sku', 'Shared SKU');

        $this->assertSame($before, $otherVariant->refresh()->getRawOriginal());
        $this->assertDatabaseCount('product_variants', 2);
    }

    public function test_inactive_existing_combinations_still_block_recreation(): void
    {
        $this->authenticate();
        $product = $this->product();
        $this->variant($product, ['is_active' => false]);
        $before = $this->snapshot();

        $this->postJson($this->endpoint($product), [
            'variants' => [$this->row()],
        ])->assertConflict()->assertJsonPath('error_code', 'variant_batch_conflict');

        $this->assertSame($before, $this->snapshot());
    }

    public function test_opening_stock_creates_only_positive_movements_and_syncs_active_stock(): void
    {
        $admin = $this->authenticate();
        $product = $this->product();
        $response = $this->postJson($this->endpoint($product), [
            'variants' => [
                $this->row(['stock_quantity' => 5]),
                $this->row(['client_key' => 'zero', 'size' => '40', 'stock_quantity' => 0]),
                $this->row(['client_key' => 'brown', 'color' => 'Brown', 'stock_quantity' => 3, 'purchase_cost' => 2.50]),
                $this->row(['client_key' => 'inactive', 'color' => 'White', 'stock_quantity' => 4, 'is_active' => false]),
            ],
        ]);

        $response->assertCreated()->assertJsonPath('variants.0.stock_quantity', 5)
            ->assertJsonPath('variants.1.stock_quantity', 0)
            ->assertJsonPath('variants.2.stock_quantity', 3)
            ->assertJsonPath('variants.3.stock_quantity', 4);
        $this->assertSame(8, (int) $product->refresh()->stock);
        $this->assertDatabaseCount('stock_movements', 3);
        foreach ([0 => [5, 8], 2 => [3, 2.5], 3 => [4, 8]] as $index => [$stock, $cost]) {
            $this->assertDatabaseHas('stock_movements', [
                'product_id' => $product->id,
                'product_variant_id' => $response->json("variants.{$index}.id"),
                'user_id' => $admin->id,
                'order_id' => null,
                'type' => 'initial_stock',
                'quantity_change' => $stock,
                'stock_before' => 0,
                'stock_after' => $stock,
                'purchase_cost' => $cost,
            ]);
        }
        $this->assertDatabaseMissing('stock_movements', [
            'product_variant_id' => $response->json('variants.1.id'),
        ]);
    }

    public function test_null_prices_stay_null_and_explicit_zero_remains_zero(): void
    {
        $this->authenticate();
        $product = $this->product();

        $response = $this->postJson($this->endpoint($product), [
            'variants' => [
                $this->row(['selling_price' => null, 'original_price' => null, 'purchase_cost' => null, 'stock_quantity' => 1]),
                $this->row(['client_key' => 'zero', 'size' => '40', 'selling_price' => 0, 'original_price' => 0, 'purchase_cost' => 0, 'stock_quantity' => 1]),
                $this->row(['client_key' => 'prices', 'size' => '41', 'selling_price' => 10, 'original_price' => 5]),
            ],
        ]);

        $response->assertCreated();
        foreach (['selling_price', 'original_price', 'purchase_cost'] as $field) {
            $response->assertJsonPath('variants.0.'.$field, null)
                ->assertJsonPath('variants.1.'.$field, '0.00');
            $this->assertDatabaseHas('product_variants', [
                'id' => $response->json('variants.0.id'),
                $field => null,
            ]);
        }
        $this->assertDatabaseHas('stock_movements', ['product_variant_id' => $response->json('variants.0.id'), 'purchase_cost' => 8]);
        $this->assertDatabaseHas('stock_movements', ['product_variant_id' => $response->json('variants.1.id'), 'purchase_cost' => 0]);
        $response->assertJsonPath('variants.2.selling_price', '10.00')
            ->assertJsonPath('variants.2.original_price', '5.00');
    }

    public function test_first_real_variant_cannot_replace_existing_product_stock_or_history(): void
    {
        $this->authenticate();
        $product = $this->product(['stock' => 12]);
        $this->movement($product, null, 12);
        $before = $this->snapshot();

        $this->postJson($this->endpoint($product), [
            'variants' => [$this->row(['stock_quantity' => 5])],
        ])->assertConflict()->assertJsonPath('error_code', 'variant_stock_conversion_required');

        $this->assertSame($before, $this->snapshot());
    }

    #[DataProvider('compatibilityVariants')]
    public function test_compatibility_variants_require_deliberate_conversion(array $attributes): void
    {
        $this->authenticate();
        $product = $this->product();
        $this->variant($product, $attributes);
        $before = $this->snapshot();

        $this->postJson($this->endpoint($product), [
            'variants' => [$this->row()],
        ])->assertConflict()->assertJsonPath('error_code', 'variant_compatibility_conversion_required');

        $this->assertSame($before, $this->snapshot());
    }

    public static function compatibilityVariants(): array
    {
        return [
            'empty active variant' => [['color' => null, 'size' => null]],
            'inactive empty variant' => [['color' => null, 'size' => null, 'is_active' => false]],
            'legacy whitespace variant' => [['color' => ' ', 'size' => '']],
            'metadata without selectable options' => [['color' => null, 'size' => null, 'size_type' => 'Shoe']],
        ];
    }

    public function test_new_variants_preserve_existing_ids_skus_prices_stock_and_history(): void
    {
        $this->authenticate();
        $product = $this->product(['stock' => 7]);
        $existing = $this->variant($product, [
            'color' => 'White', 'variant_sku' => 'Custom / old SKU',
            'stock_quantity' => 7, 'selling_price' => 22, 'purchase_cost' => 6,
        ]);
        $movement = $this->movement($product, $existing, 7);
        $variantBefore = $existing->getRawOriginal();
        $movementBefore = $movement->getRawOriginal();

        $this->postJson($this->endpoint($product), [
            'variants' => [$this->row(['stock_quantity' => 5])],
        ])->assertCreated();

        $this->assertSame(12, (int) $product->refresh()->stock);
        $this->assertSame($variantBefore, $existing->refresh()->getRawOriginal());
        $this->assertSame($movementBefore, $movement->refresh()->getRawOriginal());
    }

    #[DataProvider('failureStages')]
    public function test_failures_roll_back_variants_movements_and_aggregate_stock(string $stage): void
    {
        $this->authenticate();
        $product = $this->product(['stock' => 7]);
        $existing = $this->variant($product, ['color' => 'White', 'stock_quantity' => 7]);
        $this->movement($product, $existing, 7);
        $before = $this->snapshot();
        $reachedFailure = false;

        $fail = function () use (&$reachedFailure): void {
            $reachedFailure = true;
            $this->assertGreaterThan(1, ProductVariant::count());
            $this->assertGreaterThan(1, StockMovement::count());
            throw new RuntimeException('PRIVATE_FAILURE_DETAILS SQLSTATE database credentials');
        };
        if ($stage === 'variant') {
            $attempt = 0;
            ProductVariant::creating(function () use (&$attempt, $fail) {
                if (++$attempt === 2) {
                    $fail();
                }
            });
        } elseif ($stage === 'movement') {
            $attempt = 0;
            StockMovement::creating(function () use (&$attempt, $fail) {
                if (++$attempt === 2) {
                    $fail();
                }
            });
        } else {
            $stockService = Mockery::mock(ProductStockService::class);
            $stockService->shouldReceive('syncProductStockFromActiveVariants')->once()
                ->andReturnUsing(function (Product $lockedProduct) use ($fail) {
                    (new ProductStockService)->syncProductStockFromActiveVariants($lockedProduct);
                    $this->assertSame(15, (int) $lockedProduct->stock);
                    $fail();
                });
            $this->app->instance(ProductStockService::class, $stockService);
        }

        $response = $this->postJson($this->endpoint($product), [
            'variants' => [
                $this->row(['stock_quantity' => 5]),
                $this->row(['client_key' => 'second', 'color' => 'Brown', 'stock_quantity' => 3]),
            ],
        ]);

        $response->assertStatus(500)->assertJsonPath('error_code', 'variant_batch_failed');
        $this->assertTrue($reachedFailure);
        $this->assertStringNotContainsString('PRIVATE_FAILURE_DETAILS', $response->getContent());
        $this->assertStringNotContainsString('SQLSTATE', $response->getContent());
        $this->assertArrayNotHasKey('trace', $response->json());
        $this->assertSame($before, $this->snapshot());
        $this->assertSame(0, DB::transactionLevel());
    }

    public static function failureStages(): array
    {
        return [
            'second variant' => ['variant'],
            'second movement' => ['movement'],
            'after aggregate write' => ['sync'],
        ];
    }

    public function test_database_duplicate_race_is_a_safe_conflict_and_rolls_back_earlier_rows(): void
    {
        $this->authenticate();
        $product = $this->product();
        $attempt = 0;
        ProductVariant::creating(function (ProductVariant $variant) use (&$attempt) {
            if (++$attempt === 2) {
                // Force a real unique-index violation after conflict checks.
                // This exercises the database exception path without pretending
                // SQLite tests prove MariaDB concurrency behavior.
                $variant->color = 'Black';
            }
        });

        $response = $this->postJson($this->endpoint($product), [
            'variants' => [
                $this->row(['stock_quantity' => 5]),
                $this->row(['client_key' => 'second', 'color' => 'Brown', 'stock_quantity' => 3]),
            ],
        ]);

        $response->assertConflict()->assertJsonPath('error_code', 'variant_batch_conflict');
        $this->assertSame(2, $attempt);
        $this->assertStringNotContainsString('SQLSTATE', $response->getContent());
        $this->assertStringNotContainsString('product_variants', $response->getContent());
        $this->assertArrayNotHasKey('trace', $response->json());
        $this->assertNoWrites($product);
    }

    public function test_non_unique_database_failures_are_generic_and_roll_back_the_batch(): void
    {
        $this->authenticate();
        $product = $this->product();
        $attempt = 0;
        ProductVariant::creating(function (ProductVariant $variant) use (&$attempt) {
            if (++$attempt === 2) {
                $variant->product_id = 99999;
            }
        });

        $response = $this->postJson($this->endpoint($product), [
            'variants' => [
                $this->row(['stock_quantity' => 5]),
                $this->row(['client_key' => 'second', 'color' => 'Brown', 'stock_quantity' => 3]),
            ],
        ]);

        $response->assertStatus(500)->assertJsonPath('error_code', 'variant_batch_failed');
        $this->assertSame(2, $attempt);
        $this->assertStringNotContainsString('SQLSTATE', $response->getContent());
        $this->assertStringNotContainsString('product_variants', $response->getContent());
        $this->assertNoWrites($product);
    }

    public function test_retry_after_a_successful_commit_conflicts_without_recreating_rows(): void
    {
        $this->authenticate();
        $product = $this->product();
        $body = ['variants' => [
            $this->row(['stock_quantity' => 5]),
            $this->row(['client_key' => 'second', 'color' => 'Brown', 'stock_quantity' => 3]),
        ]];

        $this->postJson($this->endpoint($product), $body)->assertCreated();
        $before = $this->snapshot();
        $this->postJson($this->endpoint($product), $body)
            ->assertConflict()->assertJsonPath('error_code', 'variant_batch_conflict');

        $this->assertSame($before, $this->snapshot());
    }

    public function test_missing_and_deleted_products_are_not_created_or_restored(): void
    {
        $this->authenticate();
        $product = $this->product();
        $product->delete();

        $this->postJson($this->endpoint($product), ['variants' => [$this->row()]])->assertNotFound();
        $this->postJson('/api/products/99999/variants/batch', ['variants' => [$this->row()]])->assertNotFound();

        $this->assertSoftDeleted($product);
        $this->assertDatabaseCount('product_variants', 0);
        $this->assertDatabaseCount('stock_movements', 0);
    }

    private function authenticate(string $role = 'admin', bool $active = true): User
    {
        $user = User::create([
            'name' => 'Batch Tester',
            'email' => 'batch-'.User::count().'@example.test',
            'password' => 'password',
            'role' => $role,
        ]);
        $user->forceFill(['is_active' => $active])->save();
        Sanctum::actingAs($user);

        return $user;
    }

    private function product(array $attributes = []): Product
    {
        return Product::create(array_replace([
            'category_id' => Category::firstOrCreate(['name' => 'Shoes'])->id,
            'name' => 'Batch Shoes',
            'product_code' => 'BBS-CL-001',
            'selling_price' => 30,
            'original_price' => 40,
            'purchase_cost' => 8,
            'stock' => 0,
            'is_active' => true,
        ], $attributes));
    }

    private function row(array $attributes = []): array
    {
        return array_replace([
            'client_key' => 'draft-1',
            'color' => 'Black',
            'size' => '39',
        ], $attributes);
    }

    private function variant(Product $product, array $attributes = []): ProductVariant
    {
        return $product->variants()->create(array_replace([
            'color' => 'Black',
            'size' => '39',
            'stock_quantity' => 0,
            'is_active' => true,
            'sort_order' => 0,
        ], $attributes))->refresh();
    }

    private function movement(Product $product, ?ProductVariant $variant, int $quantity): StockMovement
    {
        return StockMovement::create([
            'product_id' => $product->id,
            'product_variant_id' => $variant?->id,
            'type' => 'initial_stock',
            'quantity_change' => $quantity,
            'stock_before' => 0,
            'stock_after' => $quantity,
            'purchase_cost' => $product->purchase_cost,
            'note' => 'Existing history must remain untouched',
        ])->refresh();
    }

    private function endpoint(Product $product): string
    {
        return "/api/products/{$product->id}/variants/batch";
    }

    private function assertNoWrites(Product $product): void
    {
        $this->assertDatabaseCount('product_variants', 0);
        $this->assertDatabaseCount('stock_movements', 0);
        $this->assertSame(0, (int) $product->refresh()->stock);
    }

    private function assertRowError(array $errors, int $index): void
    {
        $this->assertNotEmpty(array_filter(
            array_keys($errors),
            fn (string $key) => $key === "variants.{$index}" || str_starts_with($key, "variants.{$index}."),
        ));
    }

    private function snapshot(): array
    {
        return array_map(
            fn (string $table) => DB::table($table)->orderBy('id')->get()->map(fn ($row) => (array) $row)->all(),
            ['products', 'product_variants', 'stock_movements'],
        );
    }
}
