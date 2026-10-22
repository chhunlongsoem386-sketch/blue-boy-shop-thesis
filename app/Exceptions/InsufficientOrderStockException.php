<?php

namespace App\Exceptions;

use RuntimeException;

class InsufficientOrderStockException extends RuntimeException
{
    public function __construct(private readonly array $details)
    {
        parent::__construct('Insufficient stock for order completion.');
    }

    public function details(): array
    {
        return $this->details;
    }
}
