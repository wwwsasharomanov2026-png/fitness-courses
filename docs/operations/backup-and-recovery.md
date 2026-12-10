# Backup and recovery runbook

This runbook describes the safe recovery procedure for the production Supabase project used by SASHA ROMANOV × FORM.

## Important boundaries

- Never test a restore against the production project.
- Prefer restoring a backup to a separate project first, then validate it before planning any production recovery.
- Do not run historical migrations against the live database as a substitute for restoring data.
- Keep database exports, Storage object exports, and configuration records as separate recovery assets.
- Never commit database passwords, access tokens, service-role keys, publishable keys, or backup files to this repository.

## 1. Verify that a recoverable backup exists

In the Supabase Dashboard:

1. Open the production project.
2. Go to **Database → Backups**.
3. Check the latest successful daily backup and its timestamp, or the available recovery window under **Point in Time** if PITR is enabled.
4. Record the backup timestamp and retention window in the team's private operations notes.
5. If neither a daily backup nor PITR is available, arrange a manual database export and keep it outside the project.

Supabase currently documents automatic daily backups for Pro, Team, and Enterprise projects. The documented retention is 7 days for Pro, 14 days for Team, and up to 30 days for Enterprise. Free projects should create and retain their own exports. Do not assume the project's plan or backup state from the fact that the database is running.

## 2. Maintain an independent database export

For projects without automatic backups, or as an additional independent copy, use the Supabase CLI database dump workflow documented by Supabase:

- Install and authenticate the Supabase CLI on a trusted machine.
- Generate a database dump using the documented `supabase db dump` workflow.
- Store the export in encrypted, access-controlled storage outside the Supabase project.
- Keep a timestamp, project reference, Postgres version, and export result alongside the backup.
- Never put credentials in shell history, source control, or this repository.

A database dump is not a complete copy of the whole application environment.

## 3. Preserve items that database backups do not contain

Maintain separate recovery copies or setup notes for:

- Storage bucket file contents (database backups contain Storage metadata, not the actual uploaded objects).
- Auth configuration and provider settings.
- API keys and secrets (store securely; never commit them).
- Edge Functions and their environment secrets.
- Realtime, integrations, webhooks, and project-level settings.
- DNS, GitHub Pages, and repository deployment configuration.

## 4. Restore safely

1. Choose the most recent known-good backup before the incident.
2. Prefer **Restore to a New Project** where available, so the current production project remains untouched during validation.
3. Reconfigure the new project settings that are not included in the database restore.
4. Restore or separately transfer Storage object contents.
5. Verify schema, row counts, RLS policies, database functions and triggers, Auth sign-in, and representative customer-owned records.
6. Verify that a test customer can see only their own data and only programs backed by an active paid order.
7. Verify that an administrator can review orders and confirm a test pending order in the isolated recovery project.
8. Check the application against the recovered project in a private preview before considering any production cutover.
9. Document the recovery point, data-loss window, validation results, and any manual configuration still outstanding.

A restore replaces database state and can cause downtime. Never start a production restore without a deliberate incident decision, a verified recovery point, and a plan for downtime.

## 5. Repository migration limitation

The repository contains the eleven incremental migrations currently recorded by the production database, plus separate SQL setup/reference files. This is useful migration history, but it is not yet a proven one-command bootstrap for a brand-new Supabase project. Do not treat replaying these migrations on an empty database as a validated recovery procedure. A clean-room bootstrap must be assembled and tested against a disposable project before it is relied upon.

## Official documentation

- [Supabase Database Backups](https://supabase.com/docs/guides/platform/backups)
- [Supabase Restore to a New Project](https://supabase.com/docs/guides/platform/clone-project)
- [Supabase Production Checklist](https://supabase.com/docs/guides/deployment/going-into-prod)
