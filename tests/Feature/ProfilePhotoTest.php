<?php

namespace Tests\Feature;

use App\Models\Customer;
use App\Models\User;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\Schema;
use Illuminate\Support\Facades\Storage;
use Laravel\Sanctum\Sanctum;
use PHPUnit\Framework\Attributes\DataProvider;
use RuntimeException;
use Tests\TestCase;

class ProfilePhotoTest extends TestCase
{
    protected function setUp(): void
    {
        parent::setUp();

        // Never apply these migrations to the application's real database.
        $this->assertSame('sqlite', config('database.default'));
        $this->assertSame(':memory:', config('database.connections.sqlite.database'));

        foreach ([
            '0001_01_01_000000_create_users_table.php', '2026_10_20_000000_add_is_active_to_users_table.php',
            '2026_04_22_084445_add_role_to_users_table.php',
            '2026_09_21_000000_add_profile_photo_to_users_table.php',
        ] as $migration) {
            (require database_path('migrations/'.$migration))->up();
        }

        Storage::fake('public');
    }

    public static function allowedUploads(): array
    {
        $cases = [];
        foreach (['customer', 'admin', 'staff'] as $role) {
            foreach (['jpg', 'jpeg', 'png', 'webp'] as $extension) {
                $cases[$role.' '.$extension] = [$role, $extension];
            }
        }

        return $cases;
    }

    #[DataProvider('allowedUploads')]
    public function test_authenticated_users_can_upload_allowed_images(string $role, string $extension): void
    {
        $user = User::factory()->create(['role' => $role]);
        $other = User::factory()->create(['role' => 'customer']);
        Sanctum::actingAs($user);

        $response = $this->upload(UploadedFile::fake()->image('my photo.'.$extension, 120, 80));
        $response->assertOk()->assertJsonPath('user.id', $user->id);

        $path = $user->fresh()->profile_photo;
        $this->assertMatchesRegularExpression('/\Aprofile-photos\/[A-Za-z0-9]+\.(jpg|jpeg|png|webp)\z/', $path);
        $this->assertStringNotContainsString('my photo', $path);
        Storage::disk('public')->assertExists($path);
        $response->assertJsonPath('user.profile_photo', $path)
            ->assertJsonPath('user.profile_photo_url', '/storage/'.$path)
            ->assertJsonMissingPath('user.password');
        $this->assertNull($other->fresh()->profile_photo);

        Sanctum::actingAs($user->fresh());
        $this->getJson('/api/me')->assertOk()->assertJsonPath('profile_photo_url', '/storage/'.$path);

        if ($role === 'admin') {
            $this->getJson('/api/users')->assertOk()->assertJsonFragment(['profile_photo_url' => '/storage/'.$path]);
        }
    }

    public function test_unauthenticated_requests_are_rejected(): void
    {
        $this->upload(UploadedFile::fake()->image('photo.jpg'))->assertUnauthorized();
        $this->deleteJson('/api/me/profile-photo')->assertUnauthorized();
        $this->assertSame([], Storage::disk('public')->allFiles());
    }

    public function test_admin_customer_details_include_the_related_user_photo(): void
    {
        Schema::create('customers', function (Blueprint $table) {
            $table->id();
            $table->foreignId('user_id');
            $table->timestamps();
        });
        Schema::create('orders', function (Blueprint $table) {
            $table->id();
            $table->foreignId('user_id');
        });
        $customer = $this->userWithPhoto();
        $customer->forceFill(['email_verified_at' => now()])->save();
        Customer::create(['user_id' => $customer->id]);
        Sanctum::actingAs(User::factory()->create(['role' => 'admin']));

        $this->getJson('/api/admin/customers')->assertOk()
            ->assertJsonPath('0.user.profile_photo', $customer->profile_photo)
            ->assertJsonPath('0.user.profile_photo_url', '/storage/'.$customer->profile_photo)
            ->assertJsonPath('0.user.email_verified_at', $customer->fresh()->email_verified_at->toJSON());
    }

    public function test_staff_can_manage_only_their_own_photo(): void
    {
        $staff = User::factory()->create(['role' => 'staff']);
        $other = User::factory()->create(['role' => 'staff']);
        Sanctum::actingAs($staff);
        $this->upload(UploadedFile::fake()->image('photo.png'))->assertOk();
        $this->assertNotNull($staff->fresh()->profile_photo);
        $this->assertNull($other->fresh()->profile_photo);
        $this->deleteJson('/api/me/profile-photo')->assertOk();
        $this->assertNull($staff->fresh()->profile_photo);
    }

    public static function invalidUploads(): array
    {
        return [
            'svg' => ['svg'],
            'gif' => ['gif'],
            'disguised text' => ['text'],
            'php' => ['php'],
            'too large' => ['size'],
            'too wide' => ['width'],
            'too tall' => ['height'],
            'missing' => ['missing'],
            'base64 string' => ['base64'],
        ];
    }

    #[DataProvider('invalidUploads')]
    public function test_invalid_uploads_preserve_the_previous_photo(string $kind): void
    {
        $user = $this->userWithPhoto();
        Sanctum::actingAs($user);
        $file = match ($kind) {
            'svg' => UploadedFile::fake()->createWithContent('photo.svg', '<svg xmlns="http://www.w3.org/2000/svg" width="10" height="10"></svg>'),
            'gif' => UploadedFile::fake()->image('photo.gif'),
            'text' => UploadedFile::fake()->createWithContent('photo.jpg', 'not an image'),
            'php' => UploadedFile::fake()->createWithContent('photo.php', '<?php echo "not an image";'),
            'size' => UploadedFile::fake()->image('photo.png')->size(5121),
            'width' => UploadedFile::fake()->image('photo.png', 4097, 1),
            'height' => UploadedFile::fake()->image('photo.png', 1, 4097),
            'base64' => 'data:image/png;base64,invalid',
            default => null,
        };

        $this->upload($file)->assertUnprocessable()->assertJsonValidationErrors('profile_photo');
        $this->assertSame($user->profile_photo, $user->fresh()->profile_photo);
        $this->assertSame([$user->profile_photo], Storage::disk('public')->allFiles());
    }

    public function test_upload_at_the_size_and_dimension_limits_is_allowed(): void
    {
        Sanctum::actingAs(User::factory()->create(['role' => 'customer']));
        $this->upload(UploadedFile::fake()->image('photo.png', 4096, 1)->size(5120))->assertOk();
    }

    public function test_phone_photos_below_five_mb_are_allowed(): void
    {
        Sanctum::actingAs(User::factory()->create(['role' => 'customer']));
        foreach ([3072, 5119] as $kilobytes) {
            $this->upload(UploadedFile::fake()->image('photo.jpg')->size($kilobytes))->assertOk();
        }
    }

    public static function ownerRoles(): array
    {
        return [['customer'], ['admin'], ['staff']];
    }

    #[DataProvider('ownerRoles')]
    public function test_target_user_ids_are_rejected_and_unrelated_attributes_cannot_be_updated(string $role): void
    {
        $user = $this->userWithPhoto($role);
        $other = $this->userWithPhoto('customer', 'other.jpg');
        Sanctum::actingAs($user);

        foreach (['id', 'user_id'] as $field) {
            $this->upload(UploadedFile::fake()->image('photo.png'), [$field => $other->id])
                ->assertUnprocessable()->assertJsonValidationErrors($field);
            $this->deleteJson('/api/me/profile-photo', [$field => $other->id])
                ->assertUnprocessable()->assertJsonValidationErrors($field);
        }

        $this->upload(UploadedFile::fake()->image('photo.png'), [
            'role' => 'staff', 'name' => 'Changed', 'email' => 'changed@example.test',
        ])->assertOk()->assertJsonPath('user.id', $user->id);

        $fresh = $user->fresh();
        $this->assertSame($user->role, $fresh->role);
        $this->assertSame($user->name, $fresh->name);
        $this->assertSame($user->email, $fresh->email);
        $this->assertSame($other->profile_photo, $other->fresh()->profile_photo);
        Storage::disk('public')->assertExists($other->profile_photo);

        if ($role === 'customer') {
            $this->putJson('/api/users/'.$other->id, ['name' => 'Changed', 'email' => 'changed@example.test'])
                ->assertForbidden();
        }
    }

    public function test_replacement_keeps_old_file_until_the_record_is_saved(): void
    {
        $user = $this->userWithPhoto();
        Sanctum::actingAs($user);
        User::updating(function (User $updating) use ($user) {
            Storage::disk('public')->assertExists($user->profile_photo);
            Storage::disk('public')->assertExists($updating->profile_photo);
        });

        $this->upload(UploadedFile::fake()->image('replacement.webp'))->assertOk();
        $newPath = $user->fresh()->profile_photo;
        $this->assertNotSame($user->profile_photo, $newPath);
        Storage::disk('public')->assertMissing($user->profile_photo);
        $this->assertSame([$newPath], Storage::disk('public')->allFiles());
    }

    public function test_failed_database_update_cleans_new_file_and_preserves_previous_photo(): void
    {
        $user = $this->userWithPhoto();
        Sanctum::actingAs($user);
        User::updating(function () {
            throw new RuntimeException('Simulated database failure');
        });
        $this->withoutExceptionHandling();

        try {
            $this->upload(UploadedFile::fake()->image('replacement.png'));
            $this->fail('Expected the database update to fail.');
        } catch (RuntimeException $exception) {
            $this->assertSame('Simulated database failure', $exception->getMessage());
        }

        $this->assertSame($user->profile_photo, $user->fresh()->profile_photo);
        $this->assertSame([$user->profile_photo], Storage::disk('public')->allFiles());
    }

    public function test_failed_file_storage_preserves_previous_photo(): void
    {
        $user = $this->userWithPhoto();
        Sanctum::actingAs($user);
        $disk = Storage::disk('public');
        $mock = \Mockery::mock($disk);
        $mock->shouldReceive('putFileAs')->once()->andReturn(false);
        Storage::set('public', $mock);
        $this->withoutExceptionHandling();

        try {
            $this->upload(UploadedFile::fake()->image('replacement.png'));
            $this->fail('Expected file storage to fail.');
        } catch (RuntimeException $exception) {
            $this->assertSame('Could not store profile photo.', $exception->getMessage());
        }

        $this->assertSame($user->profile_photo, $user->fresh()->profile_photo);
        $this->assertSame([$user->profile_photo], $disk->allFiles());
    }

    #[DataProvider('ownerRoles')]
    public function test_removal_is_scoped_to_the_owner_and_idempotent(string $role): void
    {
        $user = $this->userWithPhoto($role);
        $other = $this->userWithPhoto('customer', 'other.jpg');
        Sanctum::actingAs($user);
        User::updating(function () use ($user) {
            Storage::disk('public')->assertExists($user->profile_photo);
        });

        $this->deleteJson('/api/me/profile-photo')->assertOk()
            ->assertJsonPath('user.id', $user->id)
            ->assertJsonPath('user.profile_photo', null)
            ->assertJsonPath('user.profile_photo_url', null);
        Storage::disk('public')->assertMissing($user->profile_photo);
        Storage::disk('public')->assertExists($other->profile_photo);
        $this->assertNull($user->fresh()->profile_photo);

        $this->deleteJson('/api/me/profile-photo')->assertOk()->assertJsonPath('user.profile_photo', null);
    }

    public function test_failed_removal_preserves_the_old_record_and_file(): void
    {
        $user = $this->userWithPhoto();
        Sanctum::actingAs($user);
        User::updating(function () {
            throw new RuntimeException('Simulated database failure');
        });
        $this->withoutExceptionHandling();

        try {
            $this->deleteJson('/api/me/profile-photo');
            $this->fail('Expected the database update to fail.');
        } catch (RuntimeException $exception) {
            $this->assertSame('Simulated database failure', $exception->getMessage());
        }

        $this->assertSame($user->profile_photo, $user->fresh()->profile_photo);
        Storage::disk('public')->assertExists($user->profile_photo);
    }

    public function test_removing_a_missing_file_is_safe(): void
    {
        $user = $this->userWithPhoto();
        Storage::disk('public')->delete($user->profile_photo);
        Sanctum::actingAs($user);
        $this->deleteJson('/api/me/profile-photo')->assertOk()->assertJsonPath('user.profile_photo', null);
    }

    public function test_invalid_stored_paths_are_not_exposed_or_deleted(): void
    {
        $user = User::factory()->create(['role' => 'customer', 'profile_photo' => 'products/existing.jpg']);
        Storage::disk('public')->put('products/existing.jpg', 'existing product');
        Sanctum::actingAs($user);
        $this->getJson('/api/me')->assertOk()->assertJsonPath('profile_photo_url', null);
        $this->deleteJson('/api/me/profile-photo')->assertOk();
        Storage::disk('public')->assertExists('products/existing.jpg');
    }

    private function upload(mixed $file, array $extra = [])
    {
        return $this->post('/api/me/profile-photo', ['profile_photo' => $file, ...$extra], ['Accept' => 'application/json']);
    }

    private function userWithPhoto(string $role = 'customer', string $filename = 'previous.jpg'): User
    {
        $path = 'profile-photos/'.$filename;
        Storage::disk('public')->put($path, 'previous image');

        return User::factory()->create(['role' => $role, 'profile_photo' => $path]);
    }
}
