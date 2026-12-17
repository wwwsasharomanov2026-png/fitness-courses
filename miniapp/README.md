# SASHA UP Telegram Mini App

## Current state (checked 17 December 2026)

The Telegram Mini App backend is already present in the production Supabase project:

- Edge Function `sasha-up-miniapp-api` is active (version 6 at the time of this check).
- The migration `20261213165411_sasha_up_miniapp_foundation` is present in the production migration history.
- The production schema contains the Mini App tables and the `program_slug`, `program_week`, and `program_day` fields on `workout_sessions`.
- The production Edge Function source matches the API implementation tracked in this repository.
- This repository branch contains the Mini App frontend and API source; changes made on this feature branch do not update production until separately deployed.

Do not re-apply the foundation migration to production. Before any future schema change, compare the migration history and live schema first.

## Frontend features

- Telegram Web App bootstrap; sends Telegram `initData` to the server for validation.
- Home dashboard with session/set totals, weekly activity and training volume.
- Active workout start/resume, elapsed timer and rest timer.
- Per-set saving with a client-generated idempotency UUID.
- Explicit workout completion.
- Exercise library with muscle-group filters, equipment and difficulty labels, technique steps and common mistakes.
- Exercise favorites stored on the current device.
- Exercise history lookup during an active workout.
- Four ready-to-start templates: full body, upper body, lower body and push.
- Personal workout builder. Custom plans are stored locally in the current browser/device and are not synchronized between devices.
- Workout history, weekly metrics, achievements and weight measurements.
- Published program catalog and paid-access checks before protected program content is returned.
- Program content rendered from the stored JSON structure; planned workout day can be resumed.
- Notification preference controls.

## Backend security model

The Edge Function:
1. Validates Telegram `initData` HMAC and rejects stale authorization data.
2. Resolves the Telegram account through `sasha_up_telegram_accounts`.
3. Derives the member's `user_id` from that verified link; it does not trust a client-supplied user ID.
4. Uses server-side Supabase credentials only inside the Edge Function.
5. Checks paid, non-archived orders before returning protected program content or starting a paid-program workout.
6. Uses an idempotency key for set writes.
7. Checks workout-session ownership before reading or changing the session.

The Mini App tables are RLS-enabled and are accessed by the server-side function. The three Mini App RPCs that accept a user ID (`sasha_up_miniapp_stats`, `sasha_up_miniapp_history`, `sasha_up_miniapp_save_set`) currently grant execution to `service_role`, not `anon` or `authenticated`.

## Important limitations before public launch

- Notification preferences are saved, but an automatic notification scheduler/sender is not implemented. Saving a preference does not yet schedule or send a Telegram message.
- Personal workout-builder plans are local to the current browser/device.
- Exercise images and embedded video references still need a separate content pass.
- Full end-to-end testing inside Telegram on iOS and Android is still required.
- Paid-access scenarios should be tested with linked accounts having paid, pending and no orders.
- The legacy workout diary contains records with different aggregation shapes; validate totals against representative legacy records before relying on volume analytics.
- Verify the Mini App URL in BotFather before changing the production bot configuration.

## Safe development workflow

- Keep frontend/API changes on a feature branch.
- Test against a dedicated staging project or test account where possible.
- Review schema drift before preparing any migration.
- Never put a Supabase service-role/secret key or Telegram bot token in browser code.
- Do not deploy the Edge Function, change BotFather settings, or modify production data without explicit approval.
