<?php

namespace App\Services;

use App\Models\ActivityLog;
use App\Models\User;
use Closure;
use Illuminate\Database\Eloquent\Collection;
use Illuminate\Http\Exceptions\HttpResponseException;
use Illuminate\Support\Facades\DB;

class UserAccountStateService
{
    public function deactivate(User $actor, int $targetId): User
    {
        return $this->transition($actor, $targetId, function (User $target, Collection $users) use ($actor) {
            $this->requireManagementAccount($target);
            if ($actor->id === $target->id) {
                $this->reject('self_deactivation', 'You cannot deactivate your own account.');
            }
            if (! $target->is_active) {
                return;
            }
            $this->protectActiveAdmin($target, $users);
            $target->is_active = false;
            $target->remember_token = null;
            if (! $target->saveOrFail()) {
                throw new \RuntimeException('Account update failed.');
            }
            $target->tokens()->delete();
            $this->audit($actor, $target, 'deactivate', 'Account state: active -> inactive');
        });
    }

    public function reactivate(User $actor, int $targetId): User
    {
        return $this->transition($actor, $targetId, function (User $target) use ($actor) {
            $this->requireManagementAccount($target);
            if ($target->is_active) {
                return;
            }
            $target->is_active = true;
            if (! $target->saveOrFail()) {
                throw new \RuntimeException('Account update failed.');
            }
            $this->audit($actor, $target, 'reactivate', 'Account state: inactive -> active');
        });
    }

    public function changeRole(User $actor, int $targetId, string $role): User
    {
        if (! in_array($role, ['admin', 'staff', 'customer'], true)) {
            $this->reject('invalid_role', 'Invalid account role.');
        }

        return $this->transition($actor, $targetId, function (User $target, Collection $users) use ($actor, $role) {
            if ($actor->id === $target->id && $role !== 'admin') {
                $this->reject('self_demotion', 'You cannot remove your own admin role.');
            }
            if ($target->role === $role) {
                return;
            }
            if ($role !== 'admin') {
                $this->protectActiveAdmin($target, $users);
            }
            $oldRole = $target->role;
            $target->role = $role;
            if (! $target->saveOrFail()) {
                throw new \RuntimeException('Account update failed.');
            }
            $this->audit($actor, $target, 'role_change', 'Changed role: '.$oldRole.' -> '.$role);
        });
    }

    private function transition(User $actor, int $targetId, Closure $change): User
    {
        return DB::transaction(function () use ($actor, $targetId, $change) {
            // Both state changes and demotions serialize on the same Admin rows.
            // Include actor and target even if their roles changed while waiting.
            $users = User::where(function ($query) use ($actor, $targetId) {
                $query->where('role', 'admin')->orWhereIn('id', [$actor->id, $targetId]);
            })->orderBy('id')->lockForUpdate()->get()->keyBy('id');
            $currentActor = $users->get($actor->id);
            if (! $currentActor || ! $currentActor->is_active) {
                $this->reject('unauthenticated', 'Unauthenticated.', 401);
            }
            if ($currentActor->role !== 'admin') {
                $this->reject('forbidden', 'You are not authorized to manage accounts.', 403);
            }
            $target = $users->get($targetId);
            abort_unless($target, 404);
            $change($target, $users);

            return $target;
        }, 3);
    }

    private function requireManagementAccount(User $target): void
    {
        if (! in_array($target->role, ['admin', 'staff'], true)) {
            $this->reject('management_account_required', 'Only Admin and Staff accounts can be managed here.', 403);
        }
    }

    private function protectActiveAdmin(User $target, Collection $users): void
    {
        if ($target->role === 'admin' && $target->is_active
            && $users->filter(fn (User $user) => $user->role === 'admin' && $user->is_active)->count() <= 1) {
            $this->reject('last_active_admin', 'The last active Admin account cannot be deactivated or demoted.');
        }
    }

    private function audit(User $actor, User $target, string $action, string $description): void
    {
        $log = ActivityLog::create([
            'admin_id' => $actor->id,
            'target_user_id' => $target->id,
            'action' => $action,
            'description' => $description,
        ]);
        if (! $log->exists) {
            throw new \RuntimeException('Account audit creation failed.');
        }
    }

    private function reject(string $code, string $message, int $status = 422): never
    {
        throw new HttpResponseException(response()->json(compact('code', 'message'), $status));
    }
}
