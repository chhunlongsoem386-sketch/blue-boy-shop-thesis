<?php

namespace App\Http\Controllers\Api;

use App\Exceptions\ProductVariantBatchException;
use App\Http\Controllers\Controller;
use App\Models\Product;
use App\Services\ProductVariantBatchService;
use App\Support\ProductVariantData;
use Illuminate\Database\Eloquent\ModelNotFoundException;
use Illuminate\Database\UniqueConstraintViolationException;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Log;
use Illuminate\Support\Facades\Validator;
use Illuminate\Validation\ValidationException;
use Throwable;

class ProductVariantBatchController extends Controller
{
    private const MAX_VARIANTS = 100;

    public function store(Request $request, Product $product, ProductVariantBatchService $service): JsonResponse
    {
        try {
            $rows = $this->validatedRows($request);
            $created = $service->create($product, $rows, (int) $request->user()->id);

            return response()->json([
                'created' => true,
                'count' => count($created),
                'variants' => $created,
            ], 201);
        } catch (ValidationException $exception) {
            return response()->json([
                'message' => 'The variant batch is invalid. Review the highlighted rows.',
                'error_code' => 'variant_batch_invalid',
                'errors' => $exception->errors(),
            ], 422);
        } catch (ProductVariantBatchException $exception) {
            return response()->json([
                'message' => $exception->getMessage(),
                'error_code' => $exception->errorCode,
                'errors' => $exception->errors,
            ], 409);
        } catch (UniqueConstraintViolationException) {
            return response()->json([
                'message' => 'A variant combination changed while saving. Reload the product and review the batch.',
                'error_code' => 'variant_batch_conflict',
                'errors' => ['variants' => ['The batch conflicts with saved variants.']],
            ], 409);
        } catch (ModelNotFoundException $exception) {
            throw $exception;
        } catch (Throwable $exception) {
            Log::error('Product variant batch could not be saved.', [
                'product_id' => $product->id,
                'exception_type' => $exception::class,
            ]);

            return response()->json([
                'message' => 'Unable to create the variant batch. Reload the product before trying again.',
                'error_code' => 'variant_batch_failed',
            ], 500);
        }
    }

    private function validatedRows(Request $request): array
    {
        $input = $request->all();
        if (array_diff(array_keys($input), ['variants']) !== []) {
            throw ValidationException::withMessages(['request' => 'Only the variants field is accepted.']);
        }

        // Bound work before expanding wildcard validation for each row.
        Validator::make($input, [
            'variants' => 'required|array|list|min:1|max:'.self::MAX_VARIANTS,
        ])->validate();

        foreach ($input['variants'] as &$row) {
            if (! is_array($row)) {
                continue;
            }
            foreach (['color', 'size', 'size_type', 'variant_sku'] as $field) {
                if (isset($row[$field]) && is_string($row[$field])) {
                    $row[$field] = ProductVariantData::nullableText($row[$field]);
                }
            }
        }
        unset($row);

        $fieldRules = ProductVariantData::rules(true);
        $rules = [
            'variants.*' => 'required|array:client_key,'.implode(',', array_keys($fieldRules)),
            'variants.*.client_key' => 'required|string|max:100|distinct:strict',
        ];
        foreach ($fieldRules as $field => $rule) {
            $rules["variants.*.{$field}"] = $rule;
        }
        $validated = Validator::make($input, $rules)->validate();

        $rows = [];
        $combinations = [];
        $skus = [];
        $errors = [];
        foreach ($validated['variants'] as $index => $row) {
            $normalized = ProductVariantData::normalize($row, true);
            // A batch has an explicit row order; preserve it when no order was supplied.
            $normalized['sort_order'] = (int) ($row['sort_order'] ?? $index);
            $rows[] = ['client_key' => $row['client_key'], ...$normalized];

            if ($normalized['color'] === null && $normalized['size'] === null) {
                $errors["variants.{$index}.color"][] = 'Enter a color or size for this variant.';
            }

            $key = ProductVariantData::combinationKey($normalized['color'], $normalized['size']);
            if (isset($combinations[$key])) {
                foreach ([$combinations[$key], $index] as $duplicate) {
                    $errors["variants.{$duplicate}.color"][] = 'This color and size combination is repeated in the batch.';
                }
            } else {
                $combinations[$key] = $index;
            }

            $sku = ProductVariantData::comparisonText($normalized['variant_sku']);
            if ($sku !== null) {
                if (isset($skus[$sku])) {
                    foreach ([$skus[$sku], $index] as $duplicate) {
                        $errors["variants.{$duplicate}.variant_sku"][] = 'This SKU is repeated in the batch.';
                    }
                } else {
                    $skus[$sku] = $index;
                }
            }
        }
        if ($errors !== []) {
            throw ValidationException::withMessages($errors);
        }

        return $rows;
    }
}
