<?php

namespace Tests\Feature;

use App\Models\TelegramAccountLink;
use App\Models\TelegramIdentity;
use App\Models\User;
use App\Services\TelegramMembershipService;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;
use PHPUnit\Framework\Attributes\DataProvider;
use Tests\TestCase;

class TelegramMembershipServiceTest extends TestCase
{
    private TelegramMembershipService $service;

    protected function setUp(): void
    {
        parent::setUp();
        foreach ([
            '0001_01_01_000000_create_users_table', '2026_10_20_000000_add_is_active_to_users_table',
            '2026_04_22_084445_add_role_to_users_table',
            '2026_04_09_131325_create_personal_access_tokens_table',
            '2026_09_22_000001_create_external_identities_table',
            '2026_10_01_000000_create_telegram_identities_table',
            '2026_10_01_000001_create_telegram_account_links_table',
        ] as $migration) {
            (require database_path("migrations/{$migration}.php"))->up();
        }
        Schema::create('customers', function (Blueprint $table) {
            $table->id();
            $table->foreignId('user_id')->unique()->constrained()->cascadeOnDelete();
            $table->timestamps();
        });
        $this->service = new TelegramMembershipService;
    }

    private function customer(string $name = 'Customer', string $role = 'customer', bool $verified = true, bool $profile = true): User
    {
        $user = User::create(['name' => $name, 'email' => $name.'@example.test', 'password' => 'test-password', 'role' => $role]);
        if ($verified) {
            $user->forceFill(['email_verified_at' => now()])->save();
        }
        if ($profile) {
            DB::table('customers')->insert(['user_id' => $user->id]);
        }

        return $user;
    }

    private function link(string $subject, User $user, ?string $createdAt = null): TelegramAccountLink
    {
        $identity = TelegramIdentity::firstOrCreate(['provider_subject' => $subject]);
        $link = $identity->accountLinks()->create(['user_id' => $user->id]);
        if ($createdAt) {
            $link->forceFill(['created_at' => $createdAt])->save();
        }

        return $link;
    }

    public function test_one_customer_resolves_through_every_public_lookup(): void
    {
        $user = $this->customer();
        $link = $this->link('123', $user);
        $this->assertSame($link->telegram_identity_id, $this->service->findIdentityBySubject('123')->id);
        $links = $this->service->listEligibleLinksForSubject('123');
        $this->assertCount(1, $links);
        $this->assertTrue($links->sole()->relationLoaded('user'));
        $this->assertSame($user->id, $links->sole()->user->id);
        $this->assertSame($link->id, $this->service->findEligibleLinkByPublicIdForSubject('123', $link->public_id)->id);
        $this->assertSame($link->id, $this->service->findEligibleLinkForSubjectAndUser('123', $user->id)->id);
        $this->assertTrue($this->service->isUserLinkedToSubject('123', $user->id));
    }

    public function test_three_accounts_have_stable_created_at_then_id_order_and_individual_selectors(): void
    {
        $a = $this->link('123', $this->customer('A'), '2026-09-30 12:00:00');
        $b = $this->link('123', $this->customer('B'), '2026-09-29 12:00:00');
        $c = $this->link('123', $this->customer('C'), '2026-09-29 12:00:00');
        for ($i = 0; $i < 2; $i++) {
            $this->assertSame([$b->id, $c->id, $a->id], $this->service->listEligibleLinksForSubject('123')->modelKeys());
        }
        foreach ([$a, $b, $c] as $link) {
            $this->assertSame($link->user_id, $this->service->findEligibleLinkByPublicIdForSubject('123', $link->public_id)->user->id);
            $this->assertTrue($this->service->isUserLinkedToSubject('123', $link->user_id));
        }
    }

    public function test_other_telegram_selectors_and_user_ids_cannot_cross_identity_boundary(): void
    {
        $a = $this->link('123', $this->customer('A'));
        $b = $this->link('456', $this->customer('B'));
        $this->assertNull($this->service->findEligibleLinkByPublicIdForSubject('123', $b->public_id));
        $this->assertNull($this->service->findEligibleLinkForSubjectAndUser('123', $b->user_id));
        $this->assertFalse($this->service->isUserLinkedToSubject('123', $b->user_id));
        $this->assertNull($this->service->findEligibleLinkByPublicIdForSubject('456', $a->public_id));
        $this->assertSame([$a->id], $this->service->listEligibleLinksForSubject('123')->modelKeys());
        $this->assertNull($this->service->findEligibleLinkByPublicIdForSubject('123', str_repeat('z', 64)));
    }

    #[DataProvider('ineligibleUsers')]
    public function test_ineligible_users_are_excluded_from_all_lookups(string $role, bool $verified, bool $profile): void
    {
        $bad = $this->link('123', $this->customer('Ineligible', $role, $verified, $profile));
        $good = $this->link('123', $this->customer('Eligible'));
        $this->assertSame([$good->id], $this->service->listEligibleLinksForSubject('123')->modelKeys());
        $this->assertNull($this->service->findEligibleLinkByPublicIdForSubject('123', $bad->public_id));
        $this->assertNull($this->service->findEligibleLinkForSubjectAndUser('123', $bad->user_id));
        $this->assertFalse($this->service->isUserLinkedToSubject('123', $bad->user_id));
    }

    public static function ineligibleUsers(): array
    {
        return [
            'admin' => ['admin', true, true],
            'staff' => ['staff', true, true],
            'unverified' => ['customer', false, true],
            'no profile' => ['customer', true, false],
        ];
    }

    public function test_role_check_rejects_noncanonical_customer_case(): void
    {
        // No foreign-key or uniqueness constraints are disabled for this fixture.
        $user = $this->customer('CaseRole');
        DB::table('users')->where('id', $user->id)->update(['role' => 'CUSTOMER']);
        $link = $this->link('123', $user);
        $this->assertCount(0, $this->service->listEligibleLinksForSubject('123'));
        $this->assertNull($this->service->findEligibleLinkForSubjectAndUser('123', $user->id));
        $this->assertNull($this->service->findEligibleLinkByPublicIdForSubject('123', $link->public_id));
    }

    public function test_deleted_user_cannot_be_returned_and_foreign_keys_stay_enabled(): void
    {
        $user = $this->customer();
        $link = $this->link('123', $user);
        $user->delete();
        $this->assertSame(1, (int) DB::selectOne('PRAGMA foreign_keys')->foreign_keys);
        $this->assertSame(0, TelegramAccountLink::count());
        $this->assertNull($this->service->findEligibleLinkByPublicIdForSubject('123', $link->public_id));
        $this->assertFalse($this->service->isUserLinkedToSubject('123', $user->id));
        $this->assertCount(0, $this->service->listEligibleLinksForSubject('123'));
    }

    #[DataProvider('malformedSelectors')]
    public function test_malformed_selectors_return_null_without_a_database_lookup(string $selector): void
    {
        DB::connection()->enableQueryLog();
        DB::connection()->flushQueryLog();
        $this->assertNull($this->service->findEligibleLinkByPublicIdForSubject('123', $selector));
        $this->assertSame([], DB::connection()->getQueryLog());
    }

    public static function malformedSelectors(): array
    {
        return array_map(fn ($value) => [$value], ['', '1', str_repeat('a', 63), str_repeat('a', 65), str_repeat('a', 63).'_', str_repeat('a', 63).'/', str_repeat('a', 63).' ', str_repeat('a', 64)."\n", str_repeat('é', 32)]);
    }

    public function test_subjects_and_selectors_are_exact_without_trimming_or_case_folding(): void
    {
        $link = $this->link('123', $this->customer());
        $link->forceFill(['public_id' => str_repeat('A', 64)])->save();
        foreach (['12', '0123', '123 ', ' 123', '123%', ''] as $subject) {
            $this->assertNull($this->service->findIdentityBySubject($subject));
            $this->assertCount(0, $this->service->listEligibleLinksForSubject($subject));
        }
        $this->assertNull($this->service->findEligibleLinkByPublicIdForSubject('123', str_repeat('a', 64)));
        $this->assertSame($link->id, $this->service->findEligibleLinkByPublicIdForSubject('123', str_repeat('A', 64))->id);
        // Schema-level fixture exercises byte equality; not signed Telegram input.
        TelegramIdentity::create(['provider_subject' => 'CaseSubject']);
        $this->assertNull($this->service->findIdentityBySubject('casesubject'));
    }

    public function test_unknown_and_empty_identities_are_safe_without_legacy_fallback(): void
    {
        $user = $this->customer();
        DB::table('external_identities')->insert(['user_id' => $user->id, 'provider' => 'telegram', 'provider_subject' => '123']);
        TelegramIdentity::create(['provider_subject' => '456']);
        foreach (['123', '456', '789'] as $subject) {
            $this->assertCount(0, $this->service->listEligibleLinksForSubject($subject));
            $this->assertNull($this->service->findEligibleLinkByPublicIdForSubject($subject, str_repeat('a', 64)));
            $this->assertNull($this->service->findEligibleLinkForSubjectAndUser($subject, $user->id));
            $this->assertFalse($this->service->isUserLinkedToSubject($subject, $user->id));
        }
        $this->assertNull($this->service->findIdentityBySubject('123'));
        $this->assertNotNull($this->service->findIdentityBySubject('456'));
        $this->assertFalse($this->service->isUserLinkedToSubject('456', 0));
        $this->assertFalse($this->service->isUserLinkedToSubject('456', -1));
    }

    public function test_safe_output_is_exact_allowlist_and_never_lazy_loads_arbitrary_user(): void
    {
        $user = $this->customer();
        $link = $this->link('123', $user);
        $this->assertNull($this->service->safeAccount($link));
        $resolved = $this->service->findEligibleLinkForSubjectAndUser('123', $user->id);
        $this->assertSame(['link_id' => $link->public_id, 'name' => $user->name, 'email' => $user->email], $this->service->safeAccount($resolved));
        $this->assertArrayNotHasKey('password', $resolved->user->getAttributes());
        foreach (['user_id', 'telegram_identity_id', 'provider_subject', 'id', 'token', 'password', 'customer'] as $field) {
            $this->assertArrayNotHasKey($field, $this->service->safeAccount($resolved));
        }
    }

    public function test_isolated_backfilled_relationships_resolve_without_any_writes_or_legacy_reads(): void
    {
        $user = $this->customer();
        DB::table('external_identities')->insert(['user_id' => $user->id, 'provider' => 'telegram', 'provider_subject' => '123']);
        (require database_path('migrations/2026_10_01_000002_backfill_telegram_account_links.php'))->up();
        $tables = ['telegram_identities', 'telegram_account_links', 'external_identities', 'users', 'customers', 'personal_access_tokens'];
        $snapshot = fn () => array_map(fn ($table) => DB::table($table)->orderBy('id')->get()->toJson(), $tables);
        $before = $snapshot();
        DB::connection()->enableQueryLog();
        DB::connection()->flushQueryLog();
        $links = $this->service->listEligibleLinksForSubject('123');
        $this->assertCount(1, $links);
        $this->assertSame($user->id, $links->sole()->user->id);
        $this->assertNotNull($this->service->findEligibleLinkByPublicIdForSubject('123', $links->sole()->public_id));
        $this->assertTrue($this->service->isUserLinkedToSubject('123', $user->id));
        $this->service->safeAccount($links->sole());
        $this->service->listCustomerLinksForSubject('123');
        $this->service->findCustomerLinkForSubjectAndUser('123', $user->id);
        foreach (DB::connection()->getQueryLog() as $query) {
            $this->assertMatchesRegularExpression('/\Aselect\b/i', $query['query']);
            $this->assertStringNotContainsString('external_identities', $query['query']);
        }
        $this->assertSame($before, $snapshot());
    }

    public function test_customer_membership_preserves_weaker_link_and_restore_contracts(): void
    {
        $unverified = $this->link('123', $this->customer('Unverified', 'customer', false, false));
        $other = $this->link('456', $this->customer('Other'));
        $this->link('123', $this->customer('Admin', 'admin'));
        $this->link('123', $this->customer('Staff', 'staff'));
        $this->assertSame([$unverified->id], $this->service->listCustomerLinksForSubject('123')->modelKeys());
        $this->assertSame($unverified->id, $this->service->findCustomerLinkForSubjectAndUser('123', $unverified->user_id)->id);
        $this->assertNull($this->service->findCustomerLinkForSubjectAndUser('123', $other->user_id));
        $this->assertNull($this->service->findCustomerLinkForSubjectAndUser('123 ', $unverified->user_id));
        $this->assertCount(0, $this->service->listEligibleLinksForSubject('123'));
        $this->assertSame(['link_id' => $unverified->public_id, 'name' => 'Unverified', 'email' => 'Unverified@example.test'], $this->service->safeAccount($this->service->listCustomerLinksForSubject('123')->sole()));
    }
}
