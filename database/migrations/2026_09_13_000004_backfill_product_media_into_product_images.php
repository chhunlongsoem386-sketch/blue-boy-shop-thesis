<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Support\Facades\DB;

return new class extends Migration
{
    /**
     * Run the migrations.
     */
    public function up(): void
    {
        $now = now();

        DB::table('products')
            ->select('id', 'name', 'image', 'detail_image_1', 'detail_image_2', 'detail_image_3')
            ->orderBy('id')
            ->chunkById(100, function ($products) use ($now) {
                foreach ($products as $product) {
                    $mediaFields = [
                        ['field' => 'image', 'type' => 'main', 'sort_order' => 0],
                        ['field' => 'detail_image_1', 'type' => 'detail', 'sort_order' => 1],
                        ['field' => 'detail_image_2', 'type' => 'detail', 'sort_order' => 2],
                        ['field' => 'detail_image_3', 'type' => 'detail', 'sort_order' => 3],
                    ];

                    foreach ($mediaFields as $mediaField) {
                        $path = $product->{$mediaField['field']};

                        if (! $path) {
                            continue;
                        }

                        $exists = DB::table('product_images')
                            ->where('product_id', $product->id)
                            ->where(function ($query) use ($path) {
                                $query
                                    ->where('image_path', $path)
                                    ->orWhere('image', $path);
                            })
                            ->exists();

                        if ($exists) {
                            continue;
                        }

                        DB::table('product_images')->insert([
                            'product_id' => $product->id,
                            'image' => $path,
                            'image_path' => $path,
                            'image_type' => $mediaField['type'],
                            'sort_order' => $mediaField['sort_order'],
                            'alt_text' => $product->name,
                            'created_at' => $now,
                            'updated_at' => $now,
                        ]);
                    }
                }
            });
    }

    /**
     * Reverse the migrations.
     */
    public function down(): void
    {
        DB::table('product_images')
            ->whereIn('image_type', ['main', 'detail'])
            ->delete();
    }
};
