<?php

namespace Tests\Feature;

use App\Models\TelegramAccountLink;
use App\Models\TelegramIdentity;
use App\Models\User;
use App\Services\TelegramMembershipService;
use App\Services\TelegramMembershipWriter;
use DomainException;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Log;
use Illuminate\Support\Facades\Schema;
use LogicException;
use PHPUnit\Framework\Attributes\DataProvider;
use Tests\TestCase;

class TelegramMembershipWriterTest extends TestCase
{
    protected function setUp(): void
    {
        parent::setUp();
        foreach (['0001_01_01_000000_create_users_table', '2026_10_20_000000_add_is_active_to_users_table', '2026_04_22_084445_add_role_to_users_table',
            '2026_09_22_000001_create_external_identities_table', '2026_10_01_000000_create_telegram_identities_table',
            '2026_10_01_000001_create_telegram_account_links_table'] as $name) {
            (require database_path('migrations/'.$name.'.php'))->up();
        }
        Schema::create('customers', function (Blueprint $table) {
            $table->id();
            $table->foreignId('user_id')->unique()->constrained();
        });
    }

    private function user(string $role = 'customer', bool $verified = true, bool $profile = true): User
    {
        $user = User::create(['name' => 'Customer', 'email' => 'user'.(User::count() + 1).'@example.test', 'password' => 'test-password', 'role' => $role]);
        $user->forceFill(['email_verified_at' => $verified ? now() : null])->save();
        if ($profile) {
            DB::table('customers')->insert(['user_id' => $user->id]);
        }

        return $user;
    }

    private function ensure(string $subject, int $userId): TelegramAccountLink
    {
        return DB::transaction(fn () => app(TelegramMembershipWriter::class)->ensure($subject, $userId));
    }

    public function test_requires_caller_transaction_without_writing(): void
    {
        $user = $this->user();
        try {
            app(TelegramMembershipWriter::class)->ensure('123', $user->id);
            $this->fail('Missing transaction accepted.');
        } catch (LogicException) {
            $this->assertSame(0, TelegramIdentity::count());
            $this->assertSame(0, TelegramAccountLink::count());
        }
    }

    public function test_reuses_exact_pair_without_mutation_and_never_writes_google(): void
    {
        $user = $this->user();
        DB::table('external_identities')->insert(['provider' => 'google', 'provider_subject' => 'google-subject', 'user_id' => $user->id]);
        $before = DB::table('external_identities')->get()->toJson();
        $link = $this->ensure('123', $user->id)->fresh();
        $attributes = $link->getAttributes();
        $this->travel(60)->seconds();
        $again = $this->ensure('123', $user->id);
        $this->assertSame($attributes, $again->getAttributes());
        $this->assertMatchesRegularExpression('/\A[A-Za-z0-9]{64}\z/', $again->public_id);
        $this->assertSame(1, TelegramIdentity::count());
        $this->assertSame(1, TelegramAccountLink::count());
        $this->assertSame($before, DB::table('external_identities')->get()->toJson());
    }

    #[DataProvider('ineligible')]
    public function test_ineligible_user_is_rejected_without_partial_membership(string $role, bool $verified, bool $profile): void
    {
        $user = $this->user($role, $verified, $profile);
        Log::shouldReceive('warning')->once()->with('Telegram membership creation rejected.', ['reason' => 'ineligible_customer']);
        try {
            $this->ensure('123', $user->id);
            $this->fail('Ineligible membership accepted.');
        } catch (DomainException $error) {
            $this->assertSame(409, $error->getCode());
            $this->assertSame('Account linking could not be completed.', $error->getMessage());
        }
        $this->assertSame(0, TelegramIdentity::count());
        $this->assertSame(0, TelegramAccountLink::count());
    }

    public static function ineligible(): array
    {
        return [['admin', true, true], ['staff', true, true]];
    }

    #[DataProvider('nonLoginCustomers')]
    public function test_writer_preserves_customer_link_contract_without_granting_login_eligibility(bool $verified, bool $profile): void
    {
        $user = $this->user('customer', $verified, $profile);
        $before = $user->fresh()->getAttributes();
        $link = $this->ensure('123', $user->id);
        $this->assertSame($user->id, $link->user_id);
        $this->assertSame('123', $link->telegramIdentity->provider_subject);
        $this->assertSame($link->public_id, $this->ensure('123', $user->id)->public_id);
        $resolver = app(TelegramMembershipService::class);
        $this->assertCount(0, $resolver->listEligibleLinksForSubject('123'));
        $this->assertNull($resolver->findEligibleLinkByPublicIdForSubject('123', $link->public_id));
        $this->assertFalse($resolver->isUserLinkedToSubject('123', $user->id));
        $this->assertSame($before, $user->fresh()->getAttributes());
        $this->assertSame($profile ? 1 : 0, DB::table('customers')->count());
    }

    public static function nonLoginCustomers(): array
    {
        return ['unverified' => [false, true], 'missing profile' => [true, false], 'both' => [false, false]];
    }

    public function test_multiple_customers_share_one_identity_but_cannot_be_transferred(): void
    {
        $a = $this->user();
        $b = $this->user();
        $first = $this->ensure('123', $a->id)->fresh();
        $second = $this->ensure('123', $b->id)->fresh();
        $this->assertNotSame($first->public_id, $second->public_id);
        $this->assertSame($first->telegram_identity_id, $second->telegram_identity_id);
        foreach ([$a, $b] as $user) {
            try {
                $this->ensure('456', $user->id);
                $this->fail('Transfer accepted.');
            } catch (DomainException $error) {
                $this->assertSame(409, $error->getCode());
            }
        }
        $this->assertSame($first->getAttributes(), $this->ensure('123', $a->id)->getAttributes());
        $this->assertSame($second->getAttributes(), $this->ensure('123', $b->id)->getAttributes());
        $this->assertSame(1, TelegramIdentity::count());
        $this->assertSame(2, TelegramAccountLink::count());
    }

    public function test_missing_user_and_noncanonical_subject_fail_without_writes(): void
    {
        $user = $this->user();
        foreach ([['123', 999], ['123 ', $user->id], ['0123', $user->id], ['abc', $user->id]] as [$subject, $id]) {
            try {
                $this->ensure($subject, $id);
                $this->fail('Invalid input accepted.');
            } catch (DomainException $error) {
                $this->assertSame(409, $error->getCode());
            }
        }
        $this->assertSame(0, TelegramIdentity::count());
    }

    public function test_outer_rollback_undoes_membership_insert_despite_inner_savepoints(): void
    {
        $user = $this->user();
        try {
            DB::transaction(function () use ($user) {
                app(TelegramMembershipWriter::class)->ensure('123', $user->id);
                throw new \RuntimeException('caller failed');
            });
        } catch (\RuntimeException) {
            $this->assertSame(0, TelegramIdentity::count());
            $this->assertSame(0, TelegramAccountLink::count());
        }
    }

    public function test_unique_race_winners_are_reread_without_replacing_selector(): void
    {
        $user = $this->user();
        $identityRace = false;
        $linkRace = false;
        $selector = str_repeat('R', 64);
        // Inject winners after empty reads, before attempted inserts. Real unique
        // constraints then exercise Laravel's savepoint + createOrFirst recovery.
        DB::listen(function ($query) use ($user, $selector, &$identityRace, &$linkRace) {
            if (! $identityRace && str_starts_with($query->sql, 'select * from "telegram_identities"')) {
                $identityRace = true;
                DB::table('telegram_identities')->insert(['provider_subject' => '123']);
            } elseif (! $linkRace && str_starts_with($query->sql, 'select * from "telegram_account_links"')) {
                $linkRace = true;
                DB::table('telegram_account_links')->insert(['public_id' => $selector, 'telegram_identity_id' => 1, 'user_id' => $user->id]);
            }
        });
        $link = $this->ensure('123', $user->id);
        $this->assertTrue($identityRace && $linkRace);
        $this->assertSame($selector, $link->public_id);
        $this->assertSame(1, TelegramIdentity::count());
        $this->assertSame(1, TelegramAccountLink::count());
        $this->assertSame($selector, $this->ensure('123', $user->id)->public_id);
    }
}
