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
        $this->dropExistingColumns('orders', [
            'billing_address',
            'shipping_address',
            'customer_address',
            'city',
            'postal_code',
            'delivery_company',
            'order_notes',
        ]);

        $this->dropExistingColumns('cart_items', [
            'selected_storage',
            'selected_ram',
            'selected_screen_size',
        ]);

        $this->dropExistingColumns('order_items', [
            'selected_storage',
            'selected_ram',
            'selected_screen_size',
        ]);

        $this->dropExistingColumns('customers', [
            'default_billing_address',
            'default_shipping_address',
            'city',
            'postal_code',
        ]);
    }

    /**
     * Reverse the migrations.
     */
    public function down(): void
    {
        Schema::table('orders', function (Blueprint $table) {
            if (!Schema::hasColumn('orders', 'customer_address')) {
                $table->text('customer_address')->nullable()->after('customer_phone');
            }

            if (!Schema::hasColumn('orders', 'billing_address')) {
                $table->text('billing_address')->nullable()->after('facebook_contact');
            }

            if (!Schema::hasColumn('orders', 'shipping_address')) {
                $table->text('shipping_address')->nullable()->after('billing_address');
            }

            if (!Schema::hasColumn('orders', 'city')) {
                $table->string('city')->nullable()->after('address_detail');
            }

            if (!Schema::hasColumn('orders', 'postal_code')) {
                $table->string('postal_code', 50)->nullable()->after('village');
            }

            if (!Schema::hasColumn('orders', 'delivery_company')) {
                $table->string('delivery_company', 20)->nullable()->after('delivery_note');
            }

            if (!Schema::hasColumn('orders', 'order_notes')) {
                $table->text('order_notes')->nullable()->after('delivery_location');
            }
        });

        Schema::table('cart_items', function (Blueprint $table) {
            if (!Schema::hasColumn('cart_items', 'selected_storage')) {
                $table->string('selected_storage')->nullable()->after('selected_cm');
            }

            if (!Schema::hasColumn('cart_items', 'selected_ram')) {
                $table->string('selected_ram')->nullable()->after('selected_storage');
            }

            if (!Schema::hasColumn('cart_items', 'selected_screen_size')) {
                $table->string('selected_screen_size')->nullable()->after('selected_ram');
            }
        });

        Schema::table('order_items', function (Blueprint $table) {
            if (!Schema::hasColumn('order_items', 'selected_storage')) {
                $table->string('selected_storage')->nullable()->after('selected_cm');
            }

            if (!Schema::hasColumn('order_items', 'selected_ram')) {
                $table->string('selected_ram')->nullable()->after('selected_storage');
            }

            if (!Schema::hasColumn('order_items', 'selected_screen_size')) {
                $table->string('selected_screen_size')->nullable()->after('selected_ram');
            }
        });

        Schema::table('customers', function (Blueprint $table) {
            if (!Schema::hasColumn('customers', 'default_billing_address')) {
                $table->text('default_billing_address')->nullable()->after('facebook_contact');
            }

            if (!Schema::hasColumn('customers', 'default_shipping_address')) {
                $table->text('default_shipping_address')->nullable()->after('default_billing_address');
            }

            if (!Schema::hasColumn('customers', 'city')) {
                $table->string('city')->nullable()->after('default_shipping_address');
            }

            if (!Schema::hasColumn('customers', 'postal_code')) {
                $table->string('postal_code', 50)->nullable()->after('province');
            }
        });
    }

    private function dropExistingColumns(string $tableName, array $columns): void
    {
        $existingColumns = array_values(array_filter(
            $columns,
            fn (string $column): bool => Schema::hasColumn($tableName, $column)
        ));

        if ($existingColumns === []) {
            return;
        }

        Schema::table($tableName, function (Blueprint $table) use ($existingColumns) {
            $table->dropColumn($existingColumns);
        });
    }
};
