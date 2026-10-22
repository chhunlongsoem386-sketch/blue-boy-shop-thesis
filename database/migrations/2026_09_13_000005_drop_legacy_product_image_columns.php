<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('products', function (Blueprint $table) {
            $columns = array_values(array_filter([
                Schema::hasColumn('products', 'image') ? 'image' : null,
                Schema::hasColumn('products', 'detail_image_1') ? 'detail_image_1' : null,
                Schema::hasColumn('products', 'detail_image_2') ? 'detail_image_2' : null,
                Schema::hasColumn('products', 'detail_image_3') ? 'detail_image_3' : null,
            ]));

            if (! empty($columns)) {
                $table->dropColumn($columns);
            }
        });
    }

    public function down(): void
    {
        Schema::table('products', function (Blueprint $table) {
            if (! Schema::hasColumn('products', 'image')) {
                $table->string('image')->nullable()->after('stock');
            }

            if (! Schema::hasColumn('products', 'detail_image_1')) {
                $table->string('detail_image_1')->nullable()->after('image');
            }

            if (! Schema::hasColumn('products', 'detail_image_2')) {
                $table->string('detail_image_2')->nullable()->after('detail_image_1');
            }

            if (! Schema::hasColumn('products', 'detail_image_3')) {
                $table->string('detail_image_3')->nullable()->after('detail_image_2');
            }
        });
    }
};
