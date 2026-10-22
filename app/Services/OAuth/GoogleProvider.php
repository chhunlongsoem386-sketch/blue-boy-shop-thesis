<?php

namespace App\Services\OAuth;

use Laravel\Socialite\Two\GoogleProvider as SocialiteGoogleProvider;
use RuntimeException;

class GoogleProvider extends SocialiteGoogleProvider
{
    protected function userInstance(array $response, array $user)
    {
        // Socialite validates state and exchanges the authorization code with PKCE.
        // Its JWT verifier checks signature, issuer, audience and token validity.
        $claims = $this->getUserFromJwtToken($response['id_token'] ?? '');
        $nonce = $this->request->session()->pull('bbs_google_nonce');
        if (! is_string($nonce) || ! is_string($claims['nonce'] ?? null)
            || ! hash_equals($nonce, $claims['nonce'])
            || ! is_numeric($claims['exp'] ?? null) || $claims['exp'] <= time()
            || ! is_string($claims['sub'] ?? null)
            || $claims['sub'] !== ($user['sub'] ?? null)) {
            throw new RuntimeException('Invalid Google identity.');
        }

        // Never retain access/refresh tokens on the returned identity object.
        return $this->mapUserToObject($claims);
    }
}
