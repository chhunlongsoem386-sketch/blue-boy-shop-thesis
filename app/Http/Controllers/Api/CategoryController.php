<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\ActivityLog;
use App\Models\Category;
use App\Models\Product;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Storage;

class CategoryController extends Controller
{
    private function actorLabel(Request $request): string
    {
        $user = $request->user();

        if (!$user) {
            return 'System';
        }

        $name = $user->name ? "{$user->name} " : '';

        return trim("{$name}<{$user->email}> (#{$user->id}, {$user->role})");
    }

    private function logAdminAction(Request $request, string $action, string $description): void
    {
        ActivityLog::create([
            'admin_id' => $request->user()?->id,
            'target_user_id' => null,
            'action' => $action,
            'description' => $description,
        ]);
    }

    public function index()
    {
        $categories = Category::latest()->get();

        $categories->transform(function ($category) {
            $category->image_url = $category->image
                ? $this->storageUrl($category->image)
                : null;

            return $category;
        });

        return response()->json($categories);
    }

    public function store(Request $request)
    {
        $request->validate([
            'name' => 'required|string|max:255',
            'description' => 'nullable|string',
            'image' => 'nullable|image|mimes:jpg,jpeg,png,webp|max:2048',
        ]);

        $imagePath = null;

        if ($request->hasFile('image')) {
            $imagePath = $request->file('image')->store('categories', 'public');
        }

        $category = Category::create([
            'name' => $request->name,
            'description' => $request->description,
            'image' => $imagePath,
        ]);

        $category->image_url = $category->image
            ? $this->storageUrl($category->image)
            : null;

        $this->logAdminAction(
            $request,
            'create_category',
            $this->actorLabel($request) . " created category #{$category->id}: {$category->name}"
        );

        return response()->json([
            'message' => 'Category created successfully',
            'data' => $category
        ], 201);
    }

    public function update(Request $request, string $id)
    {
        $category = Category::findOrFail($id);
        $oldName = $category->name;

        $request->validate([
            'name' => 'required|string|max:255',
            'description' => 'nullable|string',
            'image' => 'nullable|image|mimes:jpg,jpeg,png,webp|max:2048',
        ]);

        $imagePath = $category->image;

        if ($request->hasFile('image')) {
            if ($category->image && Storage::disk('public')->exists($category->image)) {
                Storage::disk('public')->delete($category->image);
            }

            $imagePath = $request->file('image')->store('categories', 'public');
        }

        $category->update([
            'name' => $request->name,
            'description' => $request->description,
            'image' => $imagePath,
        ]);

        $category->image_url = $category->image
            ? $this->storageUrl($category->image)
            : null;

        $this->logAdminAction(
            $request,
            'update_category',
            $this->actorLabel($request) . " updated category #{$category->id}: {$oldName} -> {$category->name}"
        );

        return response()->json([
            'message' => 'Category updated successfully',
            'data' => $category
        ]);
    }

    public function destroy(string $id)
    {
        $category = Category::findOrFail($id);
        $categoryName = $category->name;

        $productCount = Product::where('category_id', $category->id)->count();

        if ($productCount > 0) {
            return response()->json([
                'message' => 'Cannot delete category because it has products'
            ], 400);
        }

        if ($category->image && Storage::disk('public')->exists($category->image)) {
            Storage::disk('public')->delete($category->image);
        }

        $category->delete();

        $this->logAdminAction(
            request(),
            'delete_category',
            $this->actorLabel(request()) . " deleted category #{$category->id}: {$categoryName}"
        );

        return response()->json([
            'message' => 'Category deleted successfully'
        ]);
    }

    private function storageUrl(string $path): string
    {
        return '/storage/' . ltrim($path, '/');
    }
}
