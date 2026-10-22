<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\ActivityLog;
use App\Models\User;
use App\Services\CustomerProfileService;
use App\Services\UserAccountStateService;
use Carbon\Carbon;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Hash;

class UserController extends Controller
{
    public function __construct(
        private CustomerProfileService $customerProfileService,
        private UserAccountStateService $accountStates,
    ) {}

    // GET /api/users
    public function index()
    {
        return response()->json(
            User::orderBy('id', 'desc')->get()->makeHidden(['reset_attempts', 'reset_locked_until'])->values()
        );
    }

    // GET /api/users-stats
    public function stats()
    {
        return response()->json([
            'total_users' => User::count(),
            'total_admins' => User::where('role', 'admin')->count(),
            'total_normal_users' => User::where('role', 'user')->count(),
        ]);
    }

    // POST /api/users
    public function store(Request $request)
    {
        $request->validate([
            'name' => 'required|string|max:255',
            'email' => 'required|email|unique:users,email',
            'password' => 'required|string|min:6',
            'role' => 'required|in:admin,staff,customer',
        ]);

        $user = DB::transaction(function () use ($request) {
            $user = User::create([
                'name' => $request->name,
                'email' => $request->email,
                'password' => Hash::make($request->password),
                'role' => $request->role,
            ]);

            $this->customerProfileService->ensureProfileForUser($user);

            ActivityLog::create([
                'admin_id' => $request->user()->id,
                'target_user_id' => $user->id,
                'action' => 'create',
                'description' => 'Created user: '.$user->email,
            ]);

            return $user;
        });

        return response()->json([
            'message' => 'User created successfully',
            'user' => $user,
        ], 201);
    }

    // PUT /api/users/{id}
    public function update(Request $request, $id)
    {
        $request->validate([
            'name' => 'required|string|max:255',
            'email' => 'required|email|unique:users,email,'.$id,
        ]);

        $user = User::findOrFail($id);

        $oldEmail = $user->email;

        $user->name = $request->name;
        $user->email = $request->email;
        $user->save();

        ActivityLog::create([
            'admin_id' => $request->user()->id,
            'target_user_id' => $user->id,
            'action' => 'update',
            'description' => 'Updated user: '.$oldEmail.' -> '.$user->email,
        ]);

        return response()->json([
            'message' => 'User updated successfully',
            'user' => $user,
        ]);
    }

    // PUT /api/users/{id}/role
    public function updateRole(Request $request, $id)
    {
        $request->validate([
            'role' => 'required|in:admin,staff,customer',
        ]);

        $user = $this->accountStates->changeRole($request->user(), (int) $id, $request->role);

        return response()->json([
            'message' => 'User role updated',
            'user' => $user,
        ]);
    }

    public function deactivate(Request $request, int $id)
    {
        $user = $this->accountStates->deactivate($request->user(), $id);

        return response()->json(['message' => 'Account deactivated successfully.', 'user' => $user->makeHidden(['reset_attempts', 'reset_locked_until'])]);
    }

    public function reactivate(Request $request, int $id)
    {
        $user = $this->accountStates->reactivate($request->user(), $id);

        return response()->json(['message' => 'Account reactivated successfully.', 'user' => $user->makeHidden(['reset_attempts', 'reset_locked_until'])]);
    }

    // PUT /api/users/{id}/reset-password
    public function resetPassword(Request $request, $id)
    {
        $request->validate([
            'password' => 'required|string|min:6',
            'confirm_password' => 'required|string|min:6',
        ]);

        $user = User::findOrFail($id);

        if ($user->reset_locked_until && Carbon::parse($user->reset_locked_until)->isFuture()) {
            return response()->json([
                'message' => 'This user is temporarily locked. Try again later.',
            ], 423);
        }

        if ($request->password !== $request->confirm_password) {
            $user->reset_attempts = $user->reset_attempts + 1;

            if ($user->reset_attempts >= 3) {
                $user->reset_locked_until = Carbon::now()->addMinutes(5);
                $user->reset_attempts = 0;
                $user->save();

                return response()->json([
                    'message' => 'Too many failed attempts. Locked for 5 minutes.',
                ], 423);
            }

            $user->save();

            return response()->json([
                'message' => 'Password not match. Attempt '.$user->reset_attempts.' of 3.',
            ], 422);
        }

        $user->password = Hash::make($request->password);
        $user->reset_attempts = 0;
        $user->reset_locked_until = null;
        $user->save();

        ActivityLog::create([
            'admin_id' => $request->user()->id,
            'target_user_id' => $user->id,
            'action' => 'reset_password',
            'description' => 'Password reset by admin for user: '.$user->email,
        ]);

        return response()->json([
            'message' => 'Password reset successfully',
        ]);
    }

    // DELETE /api/users/{id}
    public function destroy(Request $request, $id)
    {
        return DB::transaction(function () use ($request, $id) {
            $user = User::whereKey($id)->lockForUpdate()->firstOrFail();

            if ($request->user()->id == $user->id) {
                return response()->json([
                    'message' => 'You cannot delete your own account.',
                ], 422);
            }

            if (in_array($user->role, ['admin', 'staff'], true)) {
                return response()->json([
                    'message' => 'Admin and Staff accounts must be deactivated instead of deleted.',
                ], 403);
            }

            ActivityLog::create([
                'admin_id' => $request->user()->id,
                'target_user_id' => $user->id,
                'action' => 'delete',
                'description' => 'Deleted user: '.$user->email,
            ]);

            $user->delete();

            return response()->json([
                'message' => 'User deleted',
            ]);
        }, 3);
    }
}
