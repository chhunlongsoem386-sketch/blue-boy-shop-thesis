<?php
namespace Tests\Feature;

use App\Models\User;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\Hash;
use Laravel\Sanctum\Sanctum;
use Tests\TestCase;

class CustomerPasswordTest extends TestCase
{
    protected function setUp(): void
    {
        parent::setUp();
        $this->assertSame('sqlite', config('database.default'));
        $this->assertSame(':memory:', config('database.connections.sqlite.database'));
        foreach (['0001_01_01_000000_create_users_table.php', '2026_10_20_000000_add_is_active_to_users_table.php','2026_04_22_084445_add_role_to_users_table.php','2026_04_09_131325_create_personal_access_tokens_table.php'] as $migration) (require database_path('migrations/'.$migration))->up();
    }
    public function test_existing_forgot_and_reset_flow_still_works(): void
    {
        (require database_path('migrations/2026_04_09_094353_create_password_otps_table.php'))->up();
        (require database_path('migrations/2026_04_10_095128_add_attempts_to_password_otps_table.php'))->up();
        $sentCode = null;
        \Illuminate\Support\Facades\Mail::shouldReceive('raw')->once()->andReturnUsing(function ($body) use (&$sentCode) { preg_match('/[0-9]{6}/', $body, $matches); $sentCode = $matches[0]; });
        $user = User::factory()->create(['role' => 'customer']);
        $this->postJson('/api/forgot-password', ['email' => $user->email])->assertOk();
        $this->postJson('/api/reset-password', ['email' => $user->email, 'code' => $sentCode, 'password' => 'reset-password', 'password_confirmation' => 'reset-password'])->assertOk();
        $this->assertTrue(Hash::check('reset-password', $user->fresh()->password));
        $this->assertDatabaseCount('password_otps', 0);
    }

    private function payload(array $extra = []): array
    {
        return array_replace(['current_password'=>'old-password','password'=>'new-password','password_confirmation'=>'new-password'], $extra);
    }
    public function test_roles_and_guests_are_rejected(): void
    {
        $this->putJson('/api/me/password', $this->payload())->assertUnauthorized();
        foreach (['admin','staff'] as $role) {
            Sanctum::actingAs(User::factory()->create(['role'=>$role]));
            $this->putJson('/api/me/password', $this->payload())->assertForbidden();
        }
    }
    public function test_validation_and_ownership_preserve_password(): void
    {
        $user=User::factory()->create(['role'=>'customer','password'=>Hash::make('old-password')]);
        $other=User::factory()->create(['role'=>'customer']);
        $hash=$user->password; $otherHash=$other->password;
        Sanctum::actingAs($user);
        foreach ([['current_password'=>'wrong'],['password'=>'short','password_confirmation'=>'short'],['password_confirmation'=>'mismatch'],['password'=>'old-password','password_confirmation'=>'old-password'],['user_id'=>$other->id],['customer_id'=>$other->id],['email'=>'other@example.test']] as $input) {
            Cache::flush();
            $this->putJson('/api/me/password',$this->payload($input))->assertUnprocessable();
            $this->assertSame($hash,$user->fresh()->password);
            $this->assertSame($otherHash,$other->fresh()->password);
        }
    }
    public function test_success_hash_login_and_current_token_are_preserved(): void
    {
        $user=User::factory()->create(['role'=>'customer','password'=>Hash::make('old-password')]);
        $hash=$user->password; $token=$user->createToken('current');
        $this->withToken($token->plainTextToken)->putJson('/api/me/password',$this->payload())->assertExactJson(['code'=>'success']);
        $this->assertNotSame($hash,$user->fresh()->password);
        $this->assertTrue(Hash::check('new-password',$user->fresh()->password));
        app('auth')->forgetGuards();
        $this->withToken($token->plainTextToken)->getJson('/api/me')->assertOk();
        app('auth')->shouldUse('web');
        app('auth')->forgetGuards();
        $this->postJson('/api/login',['email'=>$user->email,'password'=>'old-password'])->assertUnauthorized();
        app('auth')->shouldUse('web');
        app('auth')->forgetGuards();
        $this->postJson('/api/login',['email'=>$user->email,'password'=>'new-password'])->assertOk();
    }
    public function test_rate_limit_is_per_user_and_google_random_password_has_no_bypass(): void
    {
        $user=User::factory()->create(['role'=>'customer','password'=>Hash::make(bin2hex(random_bytes(32)))]);
        Sanctum::actingAs($user);$hash=$user->password;
        for($i=0;$i<5;$i++) $this->putJson('/api/me/password',$this->payload())->assertUnprocessable()->assertJsonPath('code','incorrect');
        $this->putJson('/api/me/password',$this->payload())->assertStatus(429)->assertJsonPath('code','rateLimited');
        $this->assertSame($hash,$user->fresh()->password);
        Sanctum::actingAs(User::factory()->create(['role'=>'customer','password'=>Hash::make('old-password')]));
        $this->putJson('/api/me/password',$this->payload())->assertOk();
    }
}
