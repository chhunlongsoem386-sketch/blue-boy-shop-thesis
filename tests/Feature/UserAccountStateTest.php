<?php

namespace Tests\Feature;

use App\Models\ActivityLog;
use App\Models\User;
use App\Services\UserAccountStateService;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Http\Exceptions\HttpResponseException;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Http;
use Illuminate\Support\Facades\Schema;
use Tests\TestCase;

class UserAccountStateTest extends TestCase
{
    protected function setUp(): void
    {
        parent::setUp();
        Http::preventStrayRequests();
        config(['session.driver' => 'array']);
        foreach (['0001_01_01_000000_create_users_table', '2026_04_22_084445_add_role_to_users_table',
            '2026_04_23_033700_add_reset_attempts_to_users_table', '2026_04_23_040308_create_activity_logs_table',
            '2026_08_20_000001_add_deleted_at_to_activity_logs_table', '2026_04_09_131325_create_personal_access_tokens_table',
            '2026_10_20_000000_add_is_active_to_users_table'] as $migration) {
            (require database_path("migrations/{$migration}.php"))->up();
        }
    }

    private function user(string $role = 'admin', bool $active = true): User
    {
        return User::factory()->create(['role' => $role, 'is_active' => $active, 'password' => 'test-password']);
    }

    private function bearer(User $user): string
    {
        $token = $user->createToken('test-session')->plainTextToken;
        $this->asToken($token);

        return $token;
    }

    private function asToken(string $token): void
    {
        $this->app['session']->flush();
        $this->app['auth']->forgetGuards();
        $this->app['auth']->shouldUse('web');
        $this->withToken($token);
    }

    public function test_migration_preserves_existing_users_and_cast_is_not_fillable(): void
    {
        $migration = require database_path('migrations/2026_10_20_000000_add_is_active_to_users_table.php');
        $migration->down();
        DB::table('users')->insert(['name' => 'Existing', 'email' => 'existing@example.test', 'password' => 'test', 'role' => 'staff']);
        $migration->up();
        $existing = User::firstOrFail();
        $this->assertTrue($existing->is_active);
        $this->assertFalse($existing->isFillable('is_active'));
        $this->assertSame('staff', $existing->role);
        $this->assertFalse(collect(Schema::getColumns('users'))->firstWhere('name', 'is_active')['nullable']);
    }

    public function test_deactivate_revokes_all_tokens_preserves_history_and_reactivate_requires_fresh_login(): void
    {
        $actor = $this->user();
        $target = $this->user('staff');
        $target->remember_token = 'test-remember';
        $target->save();
        // Representative production FK semantics: no historic reference may change.
        Schema::create('orders', function (Blueprint $t) {
            $t->id();
            $t->foreignId('user_id')->constrained()->cascadeOnDelete();
            $t->foreignId('checked_by')->nullable()->constrained('users')->nullOnDelete();
            $t->boolean('is_checked');
            $t->timestamp('checked_at');
        });
        Schema::create('payment_transactions', function (Blueprint $t) {
            $t->id();
            $t->foreignId('order_id')->constrained()->restrictOnDelete();
            $t->foreignId('created_by')->nullable()->constrained('users')->nullOnDelete();
        });
        Schema::create('stock_movements', function (Blueprint $t) {
            $t->id();
            $t->foreignId('user_id')->nullable()->constrained()->nullOnDelete();
        });
        DB::table('orders')->insert(['id' => 1, 'user_id' => $target->id, 'checked_by' => $target->id, 'is_checked' => true, 'checked_at' => now()]);
        DB::table('payment_transactions')->insert(['order_id' => 1, 'created_by' => $target->id]);
        DB::table('stock_movements')->insert(['user_id' => $target->id]);
        $history = ActivityLog::create(['admin_id' => $target->id, 'target_user_id' => $actor->id, 'action' => 'check_order', 'description' => 'Checked order #1']);
        $snapshots = [];
        foreach (['orders', 'payment_transactions', 'stock_movements', 'activity_logs'] as $table) {
            $snapshots[$table] = DB::table($table)->get()->toArray();
        }
        $oldToken = $target->createToken('auth-token')->plainTextToken;
        $target->createToken('telegram-mini-app');
        $target->createToken('another-device');
        $actorToken = $this->bearer($actor);
        $this->putJson("/api/users/{$target->id}/deactivate")->assertOk()->assertJsonPath('user.is_active', false);
        $this->assertFalse($target->fresh()->is_active);
        $this->assertNull($target->fresh()->remember_token);
        $this->assertSame(0, $target->tokens()->count());
        foreach ($snapshots as $table => $before) {
            $after = DB::table($table)->when($table === 'activity_logs', fn ($q) => $q->where('id', $history->id))->get()->toArray();
            $this->assertEquals($before, $after, $table);
        }
        $this->asToken($oldToken);
        $this->getJson('/api/me')->assertUnauthorized();
        $this->asToken($actorToken);
        $this->putJson("/api/users/{$target->id}/deactivate")->assertOk();
        $this->putJson("/api/users/{$target->id}/reactivate")->assertOk();
        $this->putJson("/api/users/{$target->id}/reactivate")->assertOk();
        $this->assertTrue($target->fresh()->is_active);
        $this->assertSame('staff', $target->fresh()->role);
        $this->assertSame(0, $target->tokens()->count());
        $this->assertSame(1, ActivityLog::where('action', 'deactivate')->count());
        $this->assertSame(1, ActivityLog::where('action', 'reactivate')->count());
        $this->asToken($oldToken);
        $this->getJson('/api/me')->assertUnauthorized();
        $this->app['auth']->shouldUse('web');
        $response = $this->postJson('/api/login', ['email' => $target->email, 'password' => 'test-password'])->assertOk();
        $this->asToken($response->json('token'));
        $this->getJson('/api/me')->assertOk()->assertJsonPath('id', $target->id);
    }

    public function test_inactive_accounts_cannot_login_or_use_existing_auth_on_any_protected_group(): void
    {
        foreach (['admin', 'staff', 'customer'] as $role) {
            $user = $this->user($role, false);
            $this->bearer($user); // Simulate an unexpected token surviving outside the state service.
            $this->postJson('/api/login', ['email' => $user->email, 'password' => 'wrong-password'])
                ->assertUnauthorized()->assertExactJson(['message' => 'Invalid email or password']);
            $sessionBeforeLogin = $this->app['session']->all();
            $this->postJson('/api/login', ['email' => $user->email, 'password' => 'test-password'])
                ->assertForbidden()->assertJsonPath('code', 'account_deactivated');
            $this->assertSame($sessionBeforeLogin, $this->app['session']->all());
            $this->assertSame(1, $user->tokens()->count());
            foreach (['/api/me', '/api/users', '/api/me/recoverable-payment', '/api/staff/profile'] as $route) {
                $this->getJson($route)->assertUnauthorized();
            }
        }
    }

    public function test_website_login_keeps_unknown_and_wrong_password_generic_and_active_login_unchanged(): void
    {
        $active = $this->user('customer');
        $generic = ['message' => 'Invalid email or password'];

        $this->postJson('/api/login', ['email' => 'missing@example.test', 'password' => 'test-password'])
            ->assertUnauthorized()->assertExactJson($generic);
        $this->postJson('/api/login', ['email' => $active->email, 'password' => 'wrong-password'])
            ->assertUnauthorized()->assertExactJson($generic);
        $this->assertSame(0, $active->tokens()->count());

        $response = $this->postJson('/api/login', ['email' => $active->email, 'password' => 'test-password'])
            ->assertOk()->assertJsonPath('message', 'Login successful')->assertJsonStructure(['token', 'user']);
        $this->assertSame(1, $active->tokens()->count());
        $this->assertNotEmpty($response->json('token'));
    }

    public function test_active_accounts_login_and_active_admin_list_exposes_only_safe_state(): void
    {
        foreach (['admin', 'staff', 'customer'] as $role) {
            $user = $this->user($role);
            $this->app['auth']->shouldUse('web');
            $response = $this->postJson('/api/login', ['email' => $user->email, 'password' => 'test-password'])->assertOk();
            $this->asToken($response->json('token'));
            $this->getJson('/api/me')->assertOk()->assertJsonPath('is_active', true);
        }
        $this->bearer($this->user());
        $response = $this->getJson('/api/users')->assertOk();
        foreach ($response->json() as $user) {
            $this->assertIsBool($user['is_active']);
            $this->assertArrayNotHasKey('password', $user);
            $this->assertArrayNotHasKey('remember_token', $user);
            $this->assertArrayNotHasKey('reset_attempts', $user);
            $this->assertArrayNotHasKey('reset_locked_until', $user);
        }
    }

    public function test_state_routes_reject_guests_staff_customers_and_customer_targets(): void
    {
        $target = $this->user('staff');
        foreach (['deactivate', 'reactivate'] as $action) {
            $this->putJson("/api/users/{$target->id}/{$action}")->assertUnauthorized();
        }
        foreach (['staff', 'customer'] as $role) {
            $this->bearer($this->user($role));
            foreach (['deactivate', 'reactivate'] as $action) {
                $this->putJson("/api/users/{$target->id}/{$action}")->assertForbidden();
            }
        }
        $this->bearer($this->user());
        $customer = $this->user('customer');
        foreach (['deactivate', 'reactivate'] as $action) {
            $this->putJson("/api/users/{$customer->id}/{$action}")->assertForbidden()->assertJsonPath('code', 'management_account_required');
            $this->putJson("/api/users/999999/{$action}")->assertNotFound();
        }
        $this->assertDatabaseCount('activity_logs', 0);
    }

    public function test_self_and_last_available_admin_cannot_be_removed_even_with_inactive_admins(): void
    {
        $actor = $this->user();
        $this->user('admin', false);
        $this->bearer($actor);
        $this->putJson("/api/users/{$actor->id}/deactivate")->assertStatus(422)->assertJsonPath('code', 'self_deactivation');
        $this->putJson("/api/users/{$actor->id}/role", ['role' => 'staff'])->assertStatus(422)->assertJsonPath('code', 'self_demotion');
        $this->assertTrue($actor->fresh()->is_active);
        $this->assertSame('admin', $actor->fresh()->role);
        $this->assertSame(1, $actor->tokens()->count());
        $this->assertDatabaseCount('activity_logs', 0);
    }

    public function test_two_admins_can_change_other_admin_but_losing_actor_is_rechecked_under_lock(): void
    {
        // Deterministic competing intents. SQLite cannot prove MariaDB lock scheduling.
        foreach (['deactivate', 'demote'] as $operation) {
            $a = $this->user();
            $b = $this->user();
            $service = app(UserAccountStateService::class);
            if ($operation === 'deactivate') {
                $service->deactivate($a, $b->id);
            } else {
                $service->changeRole($a, $b->id, 'staff');
            }
            foreach (['deactivate', 'demote'] as $competing) {
                try {
                    $competing === 'deactivate' ? $service->deactivate($b, $a->id) : $service->changeRole($b, $a->id, 'staff');
                    $this->fail('Stale actor must not remove the surviving Admin.');
                } catch (HttpResponseException $e) {
                    $this->assertSame($operation === 'deactivate' ? 401 : 403, $e->getResponse()->getStatusCode());
                }
            }
            $this->assertTrue($a->fresh()->is_active);
            $this->assertSame('admin', $a->fresh()->role);
        }
    }

    public function test_role_and_password_edits_do_not_reactivate_and_same_role_is_idempotent(): void
    {
        $actor = $this->user();
        $target = $this->user('admin', false);
        $this->bearer($actor);
        $this->putJson("/api/users/{$target->id}/role", ['role' => 'staff'])->assertOk();
        $this->putJson("/api/users/{$target->id}/role", ['role' => 'staff'])->assertOk();
        $this->putJson("/api/users/{$target->id}/reset-password", ['password' => 'new-password', 'confirm_password' => 'new-password'])->assertOk();
        $this->assertFalse($target->fresh()->is_active);
        $this->assertSame(1, ActivityLog::where('action', 'role_change')->count());
        $this->assertSame(0, $target->tokens()->count());
    }

    public function test_management_accounts_cannot_be_hard_deleted(): void
    {
        $this->bearer($this->user());
        foreach (['admin', 'staff'] as $role) {
            foreach ([true, false] as $active) {
                $target = $this->user($role, $active);
                $this->deleteJson("/api/users/{$target->id}")->assertForbidden()->assertJsonPath('message', 'Admin and Staff accounts must be deactivated instead of deleted.');
                $this->assertNotNull($target->fresh());
            }
        }
        $this->assertDatabaseCount('activity_logs', 0);
    }

    public function test_failed_audit_rolls_back_state_remember_token_and_all_revocations(): void
    {
        $actor = $this->user();
        $target = $this->user('staff');
        $target->remember_token = 'test-remember';
        $target->save();
        $target->createToken('auth-token');
        $target->createToken('other-session');
        $dispatcher = ActivityLog::getEventDispatcher();
        ActivityLog::setEventDispatcher(clone $dispatcher);
        ActivityLog::creating(function () {
            throw new \RuntimeException('Test audit failure');
        });
        try {
            app(UserAccountStateService::class)->deactivate($actor, $target->id);
            $this->fail('Expected failure');
        } catch (\RuntimeException $e) {
            $this->assertSame('Test audit failure', $e->getMessage());
        } finally {
            ActivityLog::setEventDispatcher($dispatcher);
        }
        $this->assertTrue($target->fresh()->is_active);
        $this->assertSame('test-remember', $target->fresh()->remember_token);
        $this->assertSame(2, $target->tokens()->count());
        $this->assertDatabaseCount('activity_logs', 0);
    }
}
