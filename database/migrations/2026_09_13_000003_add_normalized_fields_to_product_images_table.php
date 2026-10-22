<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    /**
     * Run the migrations.
     */
    public function up(): void
    {
        Schema::table('product_images', function (Blueprint $table) {
            if (! Schema::hasColumn('product_images', 'image_path')) {
                $table->string('image_path')->nullable()->after('image');
            }

            if (! Schema::hasColumn('product_images', 'image_type')) {
                $table->string('image_type', 50)->default('gallery')->after('image_path');
            }

            if (! Schema::hasColumn('product_images', 'sort_order')) {
                $table->integer('sort_order')->default(0)->after('image_type');
            }

            if (! Schema::hasColumn('product_images', 'alt_text')) {
                $table->string('alt_text')->nullable()->after('sort_order');
            }
        });

        DB::table('product_images')
            ->whereNull('image_path')
            ->update(['image_path' => DB::raw('image')]);

        DB::table('product_images')
            ->whereNull('image_type')
            ->update(['image_type' => 'gallery']);
    }

    /**
     * Reverse the migrations.
     */
    public function down(): void
    {
        Schema::table('product_images', function (Blueprint $table) {
            if (Schema::hasColumn('product_images', 'alt_text')) {
                $table->dropColumn('alt_text');
            }

            if (Schema::hasColumn('product_images', 'sort_order')) {
                $table->dropColumn('sort_order');
            }

            if (Schema::hasColumn('product_images', 'image_type')) {
                $table->dropColumn('image_type');
            }

            if (Schema::hasColumn('product_images', 'image_path')) {
                $table->dropColumn('image_path');
            }
        });
    }
};
