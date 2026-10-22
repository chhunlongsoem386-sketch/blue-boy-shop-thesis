<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Services\CambodiaLocationService;
use App\Services\CustomerAddressService;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Validator;
use Illuminate\Validation\ValidationException;

class CustomerAddressController extends Controller
{
    public function index(Request $request)
    {
        abort_unless($request->user()->role === 'customer', 403);

        return response()->json(['addresses' => $request->user()->customer?->addresses()->orderByDesc('is_default')->orderBy('id')->get() ?? []])->header('Cache-Control', 'no-store');
    }

    private function handle(Request $request, string $action, ?int $id = null)
    {
        abort_unless($request->user()->role === 'customer', 403);
        $rules = in_array($action, ['create', 'update'], true) ? [
            'label' => 'required|string|max:80|not_regex:/[\p{Cc}\p{Cf}]/u',
            'recipient_name' => 'required|string|max:255|not_regex:/[\p{Cc}\p{Cf}]/u',
            'phone' => ['required', 'string', 'regex:/^\+855[1-9][0-9]{7,8}$/'],
            'telegram_facebook' => 'nullable|string|max:50',
            'province_code' => 'required|string|max:16', 'district_code' => 'required|string|max:16',
            'commune_code' => 'required|string|max:16', 'village_code' => 'required|string|max:16',
            'address_detail' => 'nullable|string|max:2000',
        ] : [];
        if (array_diff(array_keys($request->all()), array_keys($rules))) {
            return response()->json(['code' => 'invalid'], 422);
        }
        $input = $request->all();
        foreach ($input as $key => $value) {
            if (is_string($value)) {
                $input[$key] = trim($value);
            }
        }
        if (is_string($input['phone'] ?? null)) {
            // Same normalization and validation as CustomerAccountController.
            $phone = preg_replace('/[\s().-]+/u', '', $input['phone']);
            if (str_starts_with($phone, '0')) {
                $phone = '+855'.substr($phone, 1);
            } elseif (str_starts_with($phone, '855')) {
                $phone = '+'.$phone;
            }
            $input['phone'] = $phone;
        }
        $validator = Validator::make($input, $rules);
        if ($validator->fails()) {
            return response()->json(['code' => 'invalid', 'fields' => array_keys($validator->errors()->toArray())], 422);
        }
        $data = $validator->validated();
        if ($rules && ! app(CambodiaLocationService::class)->valid($data)) {
            return response()->json(['code' => 'hierarchy', 'fields' => ['province_code', 'district_code', 'commune_code', 'village_code']], 422);
        }
        try {
            $addresses = app(CustomerAddressService::class)->mutate($request->user()->id, $action, $id, $data);
        } catch (ValidationException $e) {
            return response()->json(['code' => 'limit'], 422);
        }

        return response()->json(['addresses' => $addresses], $action === 'create' ? 201 : 200)->header('Cache-Control', 'no-store');
    }

    public function store(Request $request)
    {
        return $this->handle($request, 'create');
    }

    public function update(Request $request, int $address)
    {
        return $this->handle($request, 'update', $address);
    }

    public function destroy(Request $request, int $address)
    {
        return $this->handle($request, 'delete', $address);
    }

    public function makeDefault(Request $request, int $address)
    {
        return $this->handle($request,'default',$address);
    }
}
