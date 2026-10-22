<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('customers', function (Blueprint $table) {
            $table->string('district_khan')->nullable()->after('province');
            $table->string('commune_sangkat')->nullable()->after('district_khan');
            $table->string('village')->nullable()->after('commune_sangkat');
            $table->string('facebook_contact')->nullable()->after('telegram_username');
        });

        Schema::table('orders', function (Blueprint $table) {
            $table->string('district_khan')->nullable()->after('province');
            $table->string('commune_sangkat')->nullable()->after('district_khan');
            $table->string('village')->nullable()->after('commune_sangkat');
            $table->string('facebook_contact')->nullable()->after('telegram_username');
            $table->string('delivery_company', 20)->nullable()->after('delivery_note');
            $table->decimal('discount_amount', 10, 2)->default(0)->after('subtotal_amount');
        });
    }

    public function down(): void
    {
        Schema::table('orders', function (Blueprint $table) {
            $table->dropColumn([
                'district_khan',
                'commune_sangkat',
                'village',
                'facebook_contact',
                'delivery_company',
                'discount_amount',
            ]);
        });

        Schema::table('customers', function (Blueprint $table) {
            $table->dropColumn([
                'district_khan',
                'commune_sangkat',
                'village',
                'facebook_contact',
            ]);
        });
    }
};
