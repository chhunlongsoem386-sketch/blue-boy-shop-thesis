<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('products', function (Blueprint $table) {
            $dropColumns = array_values(array_filter([
                Schema::hasColumn('products', 'colors') ? 'colors' : null,
                Schema::hasColumn('products', 'price') ? 'price' : null,
            ]));

            if ($dropColumns !== []) {
                $table->dropColumn($dropColumns);
            }
        });

        Schema::table('product_images', function (Blueprint $table) {
            if (Schema::hasColumn('product_images', 'image')) {
                $table->dropColumn('image');
            }
        });
    }

    public function down(): void
    {
        Schema::table('products', function (Blueprint $table) {
            if (! Schema::hasColumn('products', 'colors')) {
                $table->string('colors')->nullable()->after('overview');
            }

            if (! Schema::hasColumn('products', 'price')) {
                $table->decimal('price', 10, 2)->default(0)->after('product_code');
            }
        });

        Schema::table('product_images', function (Blueprint $table) {
            if (! Schema::hasColumn('product_images', 'image')) {
                $table->string('image')->nullable()->after('product_id');
            }
        });

        if (Schema::hasColumn('products', 'price') && Schema::hasColumn('products', 'selling_price')) {
            DB::table('products')
                ->whereNull('price')
                ->update(['price' => DB::raw('COALESCE(selling_price, 0)')]);
        }

        if (Schema::hasColumn('product_images', 'image') && Schema::hasColumn('product_images', 'image_path')) {
            DB::table('product_images')
                ->whereNull('image')
                ->update(['image' => DB::raw('image_path')]);
        }
    }
};
