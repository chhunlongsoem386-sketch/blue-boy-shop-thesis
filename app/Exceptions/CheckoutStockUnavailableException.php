<?php

namespace App\Exceptions;

use RuntimeException;

class CheckoutStockUnavailableException extends RuntimeException
{
    public function __construct(private readonly array $issues)
    {
        parent::__construct('Checkout stock is unavailable.');
    }

    public function issues(): array
    {
        return $this->issues;
    }
}
