<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\User;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Log;
use Illuminate\Support\Facades\Storage;
use RuntimeException;
use Throwable;

class ProfilePhotoController extends Controller
{
    public function store(Request $request): JsonResponse
    {
        $this->authorizeUser($request);

        $request->validate([
            'id' => 'prohibited',
            'user_id' => 'prohibited',
            'profile_photo' => [
                'required', 'image', 'mimes:jpg,jpeg,png,webp', 'max:5120',
                'dimensions:max_width=4096,max_height=4096',
            ],
        ], [
            'profile_photo.required' => 'profilePhotoInvalidImage',
            'profile_photo.image' => 'profilePhotoInvalidImage',
            'profile_photo.mimes' => 'profilePhotoInvalidImage',
            'profile_photo.max' => 'profilePhotoTooLarge',
            'profile_photo.dimensions' => 'profilePhotoDimensions',
        ]);

        $path = $request->file('profile_photo')->store('profile-photos', 'public');

        if (! $path) {
            throw new RuntimeException('Could not store profile photo.');
        }

        try {
            [$user, $previousPath] = $this->updatePhoto($request, $path);
        } catch (Throwable $exception) {
            $this->deletePhoto($path);
            throw $exception;
        }

        // The transaction has committed before the previous file is removed.
        $this->deletePhoto($previousPath);

        return response()->json(['user' => $user]);
    }

    public function destroy(Request $request): JsonResponse
    {
        $this->authorizeUser($request);
        $request->validate(['id' => 'prohibited', 'user_id' => 'prohibited']);

        [$user, $previousPath] = $this->updatePhoto($request, null);
        $this->deletePhoto($previousPath);

        return response()->json(['user' => $user]);
    }

    private function authorizeUser(Request $request): void
    {
        abort_unless(in_array($request->user()->role, ['admin', 'customer', 'staff'], true), 403);
    }

    private function updatePhoto(Request $request, ?string $path): array
    {
        return DB::transaction(function () use ($request, $path) {
            $user = User::whereKey($request->user()->getKey())->lockForUpdate()->firstOrFail();
            $previousPath = $user->profile_photo;
            $user->profile_photo = $path;

            if (! $user->save()) {
                throw new RuntimeException('Could not save profile photo.');
            }

            return [$user, $previousPath];
        });
    }

    private function deletePhoto(?string $path): void
    {
        if (! User::isProfilePhotoPath($path)) {
            return;
        }

        // A storage cleanup failure must not undo an already committed user update.
        try {
            if (! Storage::disk('public')->delete($path)) {
                Log::warning('Profile photo cleanup failed.', ['path' => $path]);
            }
        } catch (Throwable $exception) {
            report($exception);
        }
    }
}
