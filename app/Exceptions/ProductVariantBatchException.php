<?php

namespace App\Exceptions;

use RuntimeException;

class ProductVariantBatchException extends RuntimeException
{
    public function __construct(
        public readonly string $errorCode,
        string $message,
        public readonly array $errors = [],
    ) {
        parent::__construct($message);
    }
}
