<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\Customer;

class CustomerController extends Controller
{
    public function index()
    {
        return response()->json(
            Customer::with('user:id,name,email,role,profile_photo,email_verified_at,created_at,updated_at')
                ->withCount('orders')
                ->orderBy('id', 'desc')
                ->get()
                ->values()
        );
    }
}
