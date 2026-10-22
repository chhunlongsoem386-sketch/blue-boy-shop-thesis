<?php

namespace Tests;

use Illuminate\Foundation\Testing\TestCase as BaseTestCase;

abstract class TestCase extends BaseTestCase
{
    protected function setUp(): void
    {
        parent::setUp();

        $connection = config('database.default');
        $database = config("database.connections.{$connection}.database");

        if (
            ! app()->environment('testing')
            || $connection !== 'sqlite'
            || $database !== ':memory:'
            || in_array($connection, ['mysql', 'mariadb'], true)
            || $database === 'ecommerce_mini'
        ) {
            throw new \RuntimeException(
                'Tests aborted: an isolated SQLite in-memory database is required.'
            );
        }
    }
}
