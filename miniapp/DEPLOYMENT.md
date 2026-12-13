# SASHA UP Mini App launch

Frontend URL:

`https://wwwsasharomanov2026-png.github.io/fitness-courses/miniapp/`

Backend:

- Supabase Edge Function: `sasha-up-miniapp-api`
- Telegram `initData` is validated on the server for every request.
- The function resolves the Telegram account through `sasha_up_telegram_accounts` and never accepts a client-supplied account ID.
- Program content is returned only when a non-archived paid order exists.
- Workout sessions and sets are stored in the same Supabase diary tables used by the website.

Before sharing with members, set the Mini App URL for the existing bot in BotFather and complete a real Telegram test with a linked account. The existing bot and order-notification function are intentionally unchanged.

Notification preferences are stored by the Mini App. Automated reminder scheduling/sending is not part of this first launch.