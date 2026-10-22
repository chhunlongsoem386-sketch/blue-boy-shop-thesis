<?php

return [

    /*
    |--------------------------------------------------------------------------
    | ABA PayWay Sandbox Configuration
    |--------------------------------------------------------------------------
    |
    | These values are intentionally read from the environment. Do not place
    | real merchant credentials in source code.
    |
    */

    'merchant_id' => env('ABA_PAYWAY_MERCHANT_ID'),

    'api_key' => env('ABA_PAYWAY_API_KEY'),

    'public_key' => env('ABA_PAYWAY_PUBLIC_KEY'),

    'rsa_public_key' => env('ABA_PAYWAY_RSA_PUBLIC_KEY'),

    'rsa_private_key' => env('ABA_PAYWAY_RSA_PRIVATE_KEY'),

    'api_url' => env('ABA_PAYWAY_API_URL'),

    'qr_api_url' => env('ABA_PAYWAY_QR_API_URL'),

    'check_transaction_api_url' => env('ABA_PAYWAY_CHECK_TRANSACTION_API_URL'),

    'close_transaction_api_url' => env('ABA_PAYWAY_CLOSE_TRANSACTION_API_URL'),

    'enabled' => env('ABA_PAYWAY_ENABLED', false),

    'timeout' => env('ABA_PAYWAY_TIMEOUT', 10),

    'return_url' => env('ABA_PAYWAY_RETURN_URL'),

    'callback_url' => env('ABA_PAYWAY_CALLBACK_URL'),

    'qr_lifetime' => env('ABA_PAYWAY_QR_LIFETIME', 6),

    'qr_image_template' => env('ABA_PAYWAY_QR_IMAGE_TEMPLATE', 'template3_color'),

    'cancel_url' => env('ABA_PAYWAY_CANCEL_URL'),

    'continue_success_url' => env('ABA_PAYWAY_CONTINUE_SUCCESS_URL'),

    'simulator_secret' => env('ABA_PAYWAY_SIMULATOR_SECRET', 'bbs-local-payway-simulator-secret'),

];
