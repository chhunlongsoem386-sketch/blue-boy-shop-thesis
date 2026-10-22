<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('products', function (Blueprint $table) {
            $table->text('overview')->nullable()->after('description');
            $table->string('colors')->nullable()->after('overview');
            $table->string('storage_options')->nullable()->after('colors');
            $table->string('ram_options')->nullable()->after('storage_options');
            $table->string('display')->nullable()->after('ram_options');
            $table->string('chipset')->nullable()->after('display');
            $table->string('memory')->nullable()->after('chipset');
            $table->string('main_camera')->nullable()->after('memory');
            $table->string('selfie_camera')->nullable()->after('main_camera');
            $table->string('battery')->nullable()->after('selfie_camera');
            $table->string('weight')->nullable()->after('battery');
            $table->string('model')->nullable()->after('weight');
        });
    }

    public function down(): void
    {
        Schema::table('products', function (Blueprint $table) {
            $table->dropColumn([
                'overview',
                'colors',
                'storage_options',
                'ram_options',
                'display',
                'chipset',
                'memory',
                'main_camera',
                'selfie_camera',
                'battery',
                'weight',
                'model',
            ]);
        });
    }
};
