<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;

return new class extends Migration
{
    public function up(): void
    {
        // DML only: schema creation is deliberately in separate migrations.
        // Run with legacy linking writes paused for a consistent backfill snapshot.
        // Legacy rows remain the application's source of truth after this step.
        DB::transaction(function () {
            $rows = DB::table('external_identities')->where('provider', 'telegram')
                ->orderBy('id')->lockForUpdate()->get();
            $users = DB::table('users')->whereIn('id', $rows->pluck('user_id'))
                ->orderBy('id')->lockForUpdate()->get()->keyBy('id');
            $subjects = [];
            $userIds = [];
            // Complete source preflight before inserting anything.
            foreach ($rows as $row) {
                $subject = $row->provider_subject;
                if (! is_string($subject) || ! preg_match('/\A[1-9][0-9]{0,18}\z/', $subject)
                    || (strlen($subject) === 19 && strcmp($subject, '9223372036854775807') > 0)) {
                    $this->fail('invalid Telegram subject');
                }
                if (isset($subjects[$subject]) || isset($userIds[$row->user_id])) {
                    $this->fail('duplicate or conflicting legacy mapping');
                }
                $user = $users->get($row->user_id);
                if (! $user || $user->role !== 'customer') {
                    $this->fail('missing user or non-customer mapping');
                }
                $subjects[$subject] = true;
                $userIds[$row->user_id] = true;
            }
            foreach ($rows as $row) {
                $identity = DB::table('telegram_identities')->where('provider_subject', $row->provider_subject)->lockForUpdate()->first();
                $link = DB::table('telegram_account_links')->where('user_id', $row->user_id)->lockForUpdate()->first();
                if ($link) {
                    if (! $identity || (string) $link->telegram_identity_id !== (string) $identity->id
                        || ! is_string($link->public_id) || ! preg_match('/\A[A-Za-z0-9]{64}\z/', $link->public_id)) {
                        $this->fail('conflicting destination mapping');
                    }

                    // Safe rerun: preserve the selector and timestamps of the exact pair.
                    continue;
                }
                $identityId = $identity?->id ?? DB::table('telegram_identities')->insertGetId([
                    'provider_subject' => $row->provider_subject,
                    'created_at' => $row->created_at, 'updated_at' => $row->updated_at,
                ]);
                DB::table('telegram_account_links')->insert([
                    'public_id' => $this->publicId(), 'telegram_identity_id' => $identityId,
                    'user_id' => $row->user_id, 'created_at' => $row->created_at, 'updated_at' => $row->updated_at,
                ]);
            }
        });
    }

    private function publicId(): string
    {
        for ($attempt = 0; $attempt < 5; $attempt++) {
            $candidate = Str::random(64);
            if (! DB::table('telegram_account_links')->where('public_id', $candidate)->exists()) {
                return $candidate;
            }
        }
        $this->fail('unable to allocate account selector');
    }

    private function fail(string $reason): never
    {
        // No subjects, email addresses or credentials in migration failures.
        throw new RuntimeException('Telegram link backfill stopped: '.$reason.'. Review existing mappings; no links were copied.');
    }

    public function down(): void
    {
        // Intentionally preserve copied links/selectors on data-migration rollback.
        // A full rollback drops the new tables via their own schema migrations.
        // Never delete legacy external_identities or touch tokens here.
    }
};
