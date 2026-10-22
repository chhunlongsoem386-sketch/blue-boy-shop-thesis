<?php
namespace Tests\Feature;

use App\Models\User;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Hash;
use Illuminate\Support\Facades\Mail;
use Laravel\Sanctum\Sanctum;
use Tests\TestCase;

class CustomerRecoveryTest extends TestCase
{
    private string $code = '';
    private string $destination = '';
    protected function setUp(): void
    {
        parent::setUp();
        $this->assertSame('sqlite',config('database.default'));
        $this->assertSame(':memory:',config('database.connections.sqlite.database'));
        foreach(['0001_01_01_000000_create_users_table.php', '2026_10_20_000000_add_is_active_to_users_table.php','2026_04_22_084445_add_role_to_users_table.php','2026_04_09_131325_create_personal_access_tokens_table.php','2026_04_09_094353_create_password_otps_table.php','2026_04_10_095128_add_attempts_to_password_otps_table.php'] as $migration) (require database_path('migrations/'.$migration))->up();
        Mail::shouldReceive('raw')->andReturnUsing(function($body,$callback){
            preg_match('/[0-9]{6}/',$body,$m);$this->code=$m[0];
            $message=new \Illuminate\Mail\Message(new \Symfony\Component\Mime\Email());$callback($message);
            $this->destination=$message->getSymfonyMessage()->getTo()[0]->getAddress();
        });
    }
    private function customer(): User { $u=User::factory()->create(['role'=>'customer']);Sanctum::actingAs($u);return $u; }
    public function test_ownership_roles_and_verified_email(): void
    {
        $this->postJson('/api/me/password-recovery/send')->assertUnauthorized();
        foreach(['admin','staff'] as $role){Sanctum::actingAs(User::factory()->create(['role'=>$role]));$this->postJson('/api/me/password-recovery/send')->assertForbidden();}
        $u=$this->customer();
        foreach(['email','user_id','customer_id','role'] as $key)$this->postJson('/api/me/password-recovery/send',[$key=>'other'])->assertUnprocessable();
        $u->email_verified_at=null;$u->save();$this->postJson('/api/me/password-recovery/send')->assertForbidden()->assertJsonPath('code','unverified');
        $this->assertDatabaseCount('password_otps',0);
    }
    public function test_complete_recovery_and_single_use_with_real_current_token(): void
    {
        $u=User::factory()->create(['role'=>'customer','password'=>Hash::make(bin2hex(random_bytes(32)))]);
        $token=$u->createToken('current');$this->withToken($token->plainTextToken);
        $this->postJson('/api/me/password-recovery/send')->assertOk()->assertJsonMissingPath('otp');
        $this->assertSame($u->email,$this->destination);
        $this->assertNotSame($this->code,DB::table('password_otps')->value('code'));
        $proof=$this->postJson('/api/me/password-recovery/verify',['code'=>$this->code])->assertOk()->json('proof');
        $this->postJson('/api/me/password-recovery/verify',['code'=>$this->code])->assertStatus(400);
        $payload=['proof'=>$proof,'password'=>'new-password','password_confirmation'=>'new-password'];
        $this->putJson('/api/me/password-recovery',array_replace($payload,['password'=>'short','password_confirmation'=>'short']))->assertUnprocessable();
        $this->putJson('/api/me/password-recovery',array_replace($payload,['password_confirmation'=>'different']))->assertUnprocessable();
        $this->putJson('/api/me/password-recovery',$payload)->assertOk()->assertJsonMissingPath('password');
        $this->assertTrue(Hash::check('new-password',$u->fresh()->password));
        $this->putJson('/api/me/password-recovery',$payload)->assertStatus(400);
        app('auth')->forgetGuards();$this->getJson('/api/me')->assertOk();
        app('auth')->shouldUse('web');app('auth')->forgetGuards();
        $this->postJson('/api/login',['email'=>$u->email,'password'=>'new-password'])->assertOk();
    }
    public function test_invalid_expired_foreign_codes_and_cooldown(): void
    {
        $a=$this->customer();$this->postJson('/api/me/password-recovery/send')->assertOk();$foreign=$this->code;
        $this->customer();$this->postJson('/api/me/password-recovery/verify',['code'=>$foreign])->assertStatus(400);
        Sanctum::actingAs($a);
        $this->postJson('/api/me/password-recovery/send')->assertStatus(429)->assertJsonPath('seconds_left',60);
        for($i=0;$i<5;$i++)$this->postJson('/api/me/password-recovery/verify',['code'=>'000000'])->assertStatus(400);
        $this->postJson('/api/me/password-recovery/verify',['code'=>$foreign])->assertStatus(429);
        $this->travel(6)->minutes();
        $this->postJson('/api/me/password-recovery/verify',['code'=>$foreign])->assertStatus(400)->assertJsonPath('code','expired');
    }
    public function test_resend_rotates_code_and_limits_sends(): void
    {
        $this->customer();
        $this->postJson('/api/me/password-recovery/send')->assertOk(); $old = $this->code;
        $this->travel(61)->seconds();
        $this->postJson('/api/me/password-recovery/send')->assertOk();
        $this->assertNotSame($old, $this->code);
        $this->postJson('/api/me/password-recovery/verify', ['code' => $old])->assertStatus(400);
        $this->travel(61)->seconds();
        $this->postJson('/api/me/password-recovery/send')->assertOk();
        $this->travel(61)->seconds();
        $this->postJson('/api/me/password-recovery/send')->assertStatus(429);
    }

    public function test_proof_is_invalidated_by_password_change_and_cannot_cross_accounts(): void
    {
        $user = $this->customer();
        $this->postJson('/api/me/password-recovery/send')->assertOk();
        $proof = $this->postJson('/api/me/password-recovery/verify', ['code' => $this->code])->assertOk()->json('proof');
        $this->customer();
        $payload = ['proof' => $proof, 'password' => 'new-password', 'password_confirmation' => 'new-password'];
        $this->putJson('/api/me/password-recovery', $payload)->assertStatus(400);
        Sanctum::actingAs($user);
        $user->password = Hash::make('changed-elsewhere'); $user->save();
        $this->putJson('/api/me/password-recovery', $payload)->assertStatus(400);
        $this->assertTrue(Hash::check('changed-elsewhere', $user->fresh()->password));
    }

    public function test_public_recovery_uses_same_storage_and_remains_working(): void
    {
        $u=User::factory()->create(['role'=>'customer']);
        $this->postJson('/api/forgot-password',['email'=>$u->email])->assertOk();
        $this->postJson('/api/reset-password',['email'=>$u->email,'code'=>$this->code,'password'=>'reset-password','password_confirmation'=>'reset-password'])->assertOk();
        $this->assertTrue(Hash::check('reset-password',$u->fresh()->password));$this->assertDatabaseCount('password_otps',0);
    }
}
