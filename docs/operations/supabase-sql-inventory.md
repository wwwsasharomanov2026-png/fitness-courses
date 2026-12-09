# Supabase SQL files: inventory and safe-use rules

This document distinguishes the current migration history from older, manually-run SQL scripts. It is an operational safety guide, not a database bootstrap or restore procedure.

## Rules before running SQL

- Do not execute every `.sql` file in this repository in filename or directory order.
- Do not rerun files in the `supabase/` directory root against production merely because they are present in the repository. Several are historical setup scripts and predate later security changes.
- For changes to an existing production database, use a reviewed, timestamped migration under `supabase/migrations/`, compare it with the live schema, and verify the post-change policies/functions. Never use a migration as a substitute for a backup.
- Never run a restore or destructive SQL operation against production as a test.
- The nine migrations currently stored in `supabase/migrations/` represent incremental changes recorded for the live project. They are not proven to be a complete fresh-project bootstrap. A clean restore still needs a verified baseline schema and a tested restore procedure.

## High-risk legacy script

### `supabase/rls-policy-consolidation.sql`

**Do not rerun on the current production database.**

This historical script creates a paid-customer SELECT policy on `public.program_content` that checks for a paid order but does not check `orders.archived_at IS NULL`. The later production migrations explicitly exclude archived orders from paid-content access. Reapplying this older script would therefore regress that protection and could restore access based on archived test orders.

The live production policy must continue to require a matching paid, non-archived order (or admin access).

## Other root-level SQL files

These are not a safe, ordered migration sequence:

| File | Purpose / effect | Safe-use note |
|---|---|---|
| `admin-program-editor.sql` | Creates or replaces admin RPC functions and grants execution to authenticated users. | Historical one-time setup. Do not rerun without comparing function definitions, grants, and current migrations. |
| `gym-programs-seed.sql` | Transactionally updates/inserts program content for known slugs. | Data seeding, not schema recovery. It can replace existing program content; do not run unless the exact content change is intended and a read-only export is saved. |
| `nutrition-sync.sql` | Creates nutrition data table, timestamp trigger, RLS policies, and grants. | Historical table setup. Compare against live schema and current policies before any reuse. |
| `workout-diary.sql` | Creates workout diary table, indexes, RLS policies, and grants. | Historical table setup. Not a complete database bootstrap. |
| `workout-progress-sync.sql` | Creates workout progress table, trigger, policies, and grants. | Historical table setup. Its trigger function uses `search_path = public, pg_temp`; do not reapply over the hardened live definition without an explicit security review. |
| `performance-hardening.sql` | Replaces owner policies and creates indexes. | Historical optimization script. It is not a substitute for the complete current policy set. |
| `security-hardening.sql` | Replaces admin helper/RPC definitions, grants, and order status default. | Historical security script. Review against all later migrations before reuse. |
| `purchased-program-access.sql` | Replaces the authenticated `programs` SELECT policy to preserve buyer access to unpublished programs. | Historical policy change. Use the current migration history and live policy definitions instead of replaying it. |

## Non-executable planning and setup documents

- `programs-aligned-review-draft.md` is a training-content draft. It is not approved production content and is not connected to the website or Supabase.
- `programs-sync-technical-plan.md` is a release plan, not a migration. It requires trainer and owner approval before any program-content publication.
- `telegram-order-notifications-setup.md` is a manual integration guide. Telegram notifications are not active until the Edge Function, secrets, and database webhook are separately configured and verified.

## Current recovery limitation

The migration directory contains incremental changes, but the repository does not yet prove a complete baseline schema for a brand-new Supabase project. Do not claim that replaying the nine migrations alone can rebuild production. Before a recovery drill, obtain a verified database backup/export and establish a separate test project or branch; validate schema, policies, functions, storage, Auth configuration, Edge Functions, and application connectivity there.

No production database changes are made by this document.
