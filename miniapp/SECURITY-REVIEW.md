# SASHA UP Mini App — security review

Review date: 2026-12-13

This is a read-only review of the live Supabase schema and the isolated GitHub development branch. No database changes, migrations, Edge Function deployments, or production site changes were made.

## Verified controls

- The Mini App API validates Telegram Web App initData with HMAC-SHA-256 before resolving an account.
- Telegram auth_date is rejected when older than 24 hours or more than 60 seconds in the future.
- The Telegram user identifier is parsed and validated as a positive safe integer.
- The account lookup uses the existing sasha_up_telegram_accounts table. The live schema has unique indexes on telegram_user_id, chat_id, and user_id, so one Telegram identity cannot map to multiple SASHA UP accounts.
- The API derives the application user_id from that verified account link; it does not accept a client-selected user_id.
- The browser app does not contain a Supabase service-role/secret key.
- API request JSON is streamed with a 32 KiB maximum before parsing, including requests without a trustworthy Content-Length.
- Program content is returned only after checking a non-archived order with status = 'paid'.
- Set writes use a per-user idempotency key and lock the active workout session before writing.
- The live tables used by the app have RLS enabled. The existing internal Telegram/bot tables are intentionally server-only: they have no anon/authenticated table policies and no direct table grants to those roles.
- The three Mini App RPC functions in the draft migration revoke execution from PUBLIC, anon, and authenticated, and grant it only to service_role.

## Existing Supabase advisor findings

- create_sasha_up_telegram_link_code(text) is flagged because it is SECURITY DEFINER and callable by authenticated. Its inspected body obtains the account from auth.uid(), rejects unauthenticated calls, validates a 48-character hexadecimal one-time code, stores only its SHA-256 hash, and expires it after 10 minutes. This appears intentional for the website-to-Telegram linking flow; the advisor warning is not evidence that users can choose another account.
- Seven internal bot/link tables have RLS enabled without policies. This is consistent with the server-only access model confirmed by the live role grants; do not add broad policies just to silence the informational advisor.
- Supabase Auth leaked-password protection is disabled. Enable it in the Supabase Auth password-security settings before opening account registration broadly.
- Several indexes are reported unused. Do not remove them based on this observation alone; usage may be low because the project is still in development.

## Remaining items before production

1. Apply the draft migration only after a staging backup/review and successful test against a staging database.
2. Deploy sasha-up-miniapp-api only after migration compatibility is confirmed and required secrets are configured.
3. Add/verify an appropriate request-rate limit at the edge/gateway layer. An in-memory Edge Function counter is not sufficient for distributed rate limiting.
4. Configure and verify the Mini App URL in BotFather.
5. Test linked accounts with paid, pending, archived, and absent orders.
6. Test the actual Telegram WebView on iOS and Android, including network interruption/retry during set saving.
7. Coordinate notification delivery with the existing bot so users do not receive duplicates.

## Current release boundary

The migration remains a draft, the new Edge Function remains undeployed, and the production website and existing Telegram bot were not changed by this review.
