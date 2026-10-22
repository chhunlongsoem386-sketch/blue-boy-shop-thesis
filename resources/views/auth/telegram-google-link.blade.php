@php
    $locale = \App\Models\TelegramGoogleLinkIntent::resolveLocale($locale ?? null);
    // Fixed navigation destination only; never append OAuth or challenge data.
    $telegramUrl = 'https://t.me/minishopappcambo_bot/blueboyshop';
    $text = fn (string $key, array $replace = []) => __('telegram-google-link.'.$key, $replace, $locale);
@endphp
<!doctype html>
<html lang="{{ $locale }}">
<head>
    <meta charset="utf-8">
    <meta name="viewport" content="width=device-width, initial-scale=1">
    <title>{{ $text('title') }}</title>
    <style>
        * { box-sizing: border-box; }
        body { font: 1rem/1.55 system-ui, sans-serif; margin: 0; padding: 20px 16px; color: #172033; background: #f4f7fc; }
        main { max-width: 400px; margin: 24px auto; padding: 22px; background: white; border: 1px solid #e2e8f0; border-radius: 16px; overflow-wrap: anywhere; }
        .brand { margin: 0 0 16px; font-size: .875rem; font-weight: 700; color: #174ab3; }
        h1 { margin: 0 0 10px; font-size: 1.25rem; line-height: 1.5; }
        p { margin: 0 0 16px; color: #526078; }
        .completion { text-align: center; }
        .completion p:last-child { margin-bottom: 0; }
        input { display: block; width: 100%; min-height: 44px; margin: 6px 0 12px; padding: 10px; border: 1px solid #bdc8d9; border-radius: 8px; font: inherit; }
        button, .telegram-return { display: flex; align-items: center; justify-content: center; gap: 8px; width: 100%; min-height: 44px; padding: 10px 12px; border: 0; border-radius: 9px; color: white; background: #174ab3; font: inherit; font-weight: 600; text-align: center; text-decoration: none; cursor: pointer; }
        .google-button { color: #172033; background: white; border: 1px solid #bdc8d9; }
        .secondary { margin-top: 8px; background: transparent; color: #174ab3; font-size: .875rem; }
        .status-icon { width: 32px; height: 32px; margin-bottom: 12px; color: #13704b; }
        .status-icon.failure { color: #86601a; }
        svg { flex-shrink: 0; }
        :focus-visible { outline: 3px solid #174ab3; outline-offset: 3px; }
    </style>
</head>
<body><main @if ($state === 'completed') class="completion" @endif>
    <div class="brand">Blue Boy Shop</div>
    @if ($state === 'start')
        <p>{{ $text('start') }}</p>
        <form method="post" action="{{ url('/auth/google/telegram/'.$publicId.'/start') }}">
            @csrf
            <button class="google-button" type="submit">
                <svg aria-hidden="true" width="20" height="20" viewBox="0 0 48 48">
                    <path fill="#EA4335" d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z" />
                    <path fill="#4285F4" d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6C44.4 38.02 46.98 31.86 46.98 24.55z" />
                    <path fill="#FBBC05" d="M10.53 28.59A14.4 14.4 0 0 1 9.75 24c0-1.59.27-3.13.76-4.59l-7.98-6.19A23.87 23.87 0 0 0 0 24c0 3.87.93 7.52 2.56 10.78z" />
                    <path fill="#34A853" d="M24 48c6.48 0 11.93-2.13 15.91-5.8l-7.73-6c-2.15 1.45-4.92 2.3-8.18 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z" />
                </svg>{{ $text('continue_google') }}
            </button>
        </form>
    @elseif ($state === 'password')
        <p>{{ $text('ownership', ['email' => $email]) }}</p>
        @if ($passwordError ?? false)<p role="alert">{{ $text('password_error') }}</p>@endif
        <form method="post" action="{{ url('/auth/google/telegram/complete') }}">
            @csrf
            <label for="password">{{ $text('password') }}</label>
            <input id="password" type="password" name="password" autocomplete="current-password" required maxlength="4096">
            <button type="submit">{{ $text('confirm_ownership') }}</button>
        </form>
    @elseif ($state === 'completed')
        <svg class="status-icon" aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><circle cx="12" cy="12" r="9" /><path d="m8 12 3 3 5-6" /></svg>
        <h1>{{ $text('completed') }}</h1>
        <p>{{ $text('verified') }}</p>
        <p>{{ $text('return_manual') }}</p>
    @else
        <svg class="status-icon failure" aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M12 3 2 21h20L12 3Z" /><path d="M12 9v5m0 3v1" /></svg>
        <h1>{{ $text($state === 'expired' ? 'expired' : 'failed') }}</h1>
        @if ($state === 'expired')
            <p>{{ $text('restart') }}</p>
            <a class="telegram-return" href="{{ $telegramUrl }}" rel="noreferrer">{{ $text('open_shop') }}</a>
        @else
            {{-- Browser attempts are single-use. Restart safely from the Mini App. --}}
            <a class="telegram-return" href="{{ $telegramUrl }}" rel="noreferrer">{{ $text('try_again') }}</a>
            <a class="telegram-return secondary" href="{{ $telegramUrl }}" rel="noreferrer">{{ $text('back') }}</a>
        @endif
    @endif
</main></body>
</html>
