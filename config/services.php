<?php

return [

    'google' => [
        'client_id' => env('GOOGLE_CLIENT_ID'),
        'client_secret' => env('GOOGLE_CLIENT_SECRET'),
        'redirect' => env('GOOGLE_REDIRECT_URI'),
        'frontend_url' => env('GOOGLE_FRONTEND_URL') ?: 'https://bbs.teamkh.com',
        'guzzle' => ['timeout' => 15, 'connect_timeout' => 5],
    ],

    /*
    |--------------------------------------------------------------------------
    | Third Party Services
    |--------------------------------------------------------------------------
    |
    | This file is for storing the credentials for third party services such
    | as Mailgun, Postmark, AWS and more. This file provides the de facto
    | location for this type of information, allowing packages to have
    | a conventional file to locate the various service credentials.
    |
    */

    'postmark' => [
        'key' => env('POSTMARK_API_KEY'),
    ],

    'resend' => [
        'key' => env('RESEND_API_KEY'),
    ],

    'ses' => [
        'key' => env('AWS_ACCESS_KEY_ID'),
        'secret' => env('AWS_SECRET_ACCESS_KEY'),
        'region' => env('AWS_DEFAULT_REGION', 'us-east-1'),
    ],

    'slack' => [
        'notifications' => [
            'bot_user_oauth_token' => env('SLACK_BOT_USER_OAUTH_TOKEN'),
            'channel' => env('SLACK_BOT_USER_DEFAULT_CHANNEL'),
        ],
    ],

    'telegram' => [
        'bot_token' => env('TELEGRAM_BOT_TOKEN'),
        'bot_username' => env('TELEGRAM_BOT_USERNAME'),
        'mini_app_auth_max_age' => env('TELEGRAM_MINI_APP_AUTH_MAX_AGE', 300),
        'google_link_ttl_seconds' => env('TELEGRAM_GOOGLE_LINK_TTL_SECONDS', 900),
        'orders_chat_id' => env('TELEGRAM_ORDERS_CHAT_ID'),
        'products_chat_id' => env('TELEGRAM_PRODUCTS_CHAT_ID'),
        'direct_app_short_name' => env('TELEGRAM_DIRECT_APP_SHORT_NAME'),
        'frontend_url' => env('FRONTEND_URL', env('APP_URL')),
    ],

];
