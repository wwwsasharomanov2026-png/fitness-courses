# SASHA UP Telegram Mini App — foundation

This is an isolated first implementation on branch `feature/sasha-up-miniapp-foundation`. It is not deployed and does not change the live site or Telegram bot.

## Current frontend
- Telegram Web App bootstrap and initData forwarding.
- Home dashboard, active workout screen, elapsed timer and rest timer.
- Explicit workout finish confirmation.
- Per-set save request with a client-generated idempotency UUID.
- History, programs, profile and notification-settings views.

## Required backend
Deploy an Edge Function named `sasha-up-miniapp-api` only after review. It must:
1. Validate Telegram `initData` HMAC on every request (reject stale auth_date).
2. Resolve Telegram user ID through `sasha_up_telegram_accounts`.
3. Never trust a user_id supplied by the client.
4. Use server-side Supabase credentials only after Telegram validation.
5. Check paid program access before returning protected program content.
6. Make set writes idempotent by `client_set_id`.
7. Keep workout sessions and workout_logs compatible with the existing website diary.
8. Enforce ownership for active sessions and history.
9. Persist notification preferences; scheduling/sending is a separate worker and must avoid duplicate bot/site notifications.

## Database migration
See `../supabase/migrations/202612130001_sasha_up_miniapp.sql`. It is a draft and has not been applied.

## Configuration
Set the Telegram Mini App URL in BotFather to the deployed `/miniapp/` URL after the frontend and API are reviewed and deployed. Do not expose service-role keys in browser code.
