<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    /**
     * Run the migrations.
     */
    public function up(): void
    {
        $columns = array_values(array_filter([
            'display',
            'chipset',
            'memory',
            'main_camera',
            'selfie_camera',
            'battery',
            'warranty',
            'screen_size_options',
        ], fn (string $column) => Schema::hasColumn('products', $column)));

        if (! empty($columns)) {
            Schema::table('products', function (Blueprint $table) use ($columns) {
                $table->dropColumn($columns);
            });
        }
    }

    /**
     * Reverse the migrations.
     */
    public function down(): void
    {
        Schema::table('products', function (Blueprint $table) {
            if (! Schema::hasColumn('products', 'screen_size_options')) {
                $table->string('screen_size_options')->nullable()->after('ram_options');
            }

            if (! Schema::hasColumn('products', 'display')) {
                $table->string('display')->nullable()->after('screen_size_options');
            }

            if (! Schema::hasColumn('products', 'chipset')) {
                $table->string('chipset')->nullable()->after('display');
            }

            if (! Schema::hasColumn('products', 'memory')) {
                $table->string('memory')->nullable()->after('chipset');
            }

            if (! Schema::hasColumn('products', 'main_camera')) {
                $table->string('main_camera')->nullable()->after('memory');
            }

            if (! Schema::hasColumn('products', 'selfie_camera')) {
                $table->string('selfie_camera')->nullable()->after('main_camera');
            }

            if (! Schema::hasColumn('products', 'battery')) {
                $table->string('battery')->nullable()->after('selfie_camera');
            }

            if (! Schema::hasColumn('products', 'warranty')) {
                $table->string('warranty')->nullable()->after('model');
            }
        });
    }
};
