# Telegram Mini App Short-Lived Session Design

Prepared: 25 December 2026  
Status: design only — no production changes  
Repository: `wwwsasharomanov2026-png/fitness-courses`

## 1. Why this work exists

The current Mini App sends Telegram `initData` in the Authorization header for every API request. The Edge Function validates its Telegram HMAC signature and accepts `auth_date` values up to 24 hours old. This is a valid Telegram authentication pattern, but it means the same signed launch credential is repeatedly presented to the API.

A short-lived application session can reduce how often the Telegram launch credential is transmitted and can add server-side session expiry and revocation. It does **not** make a compromised Telegram `initData` harmless by itself: whoever steals a still-valid `initData` value may be able to exchange it until the freshness window closes. The initial exchange must therefore use a deliberately short freshness window and be rate-limited.

Telegram's official guidance says the backend should validate the signature and check `auth_date` freshness:
- https://core.telegram.org/bots/webapps
- https://docs.telegram-mini-apps.com/platform/init-data

## 2. Current observed implementation

- `miniapp/app.js` stores `tg.initData` in the in-memory `initData` variable.
- The shared `api(action, payload)` helper sends `Authorization: tma <initData>` on every request.
- `supabase/functions/sasha-up-miniapp-api/index.ts` validates the Telegram HMAC and checks that `auth_date` is no more than 24 hours old and no more than 60 seconds in the future.
- The server maps the verified Telegram user ID to exactly one linked internal Supabase user before processing actions.
- Production function `sasha-up-miniapp-api` was observed as ACTIVE, version 6. The GitHub source is newer than that deployed version; do not assume source changes are live.

## 3. Proposed protocol

### 3.1 Initial exchange

1. Mini App sends raw Telegram `initData` only to a dedicated `session_exchange` action.
2. Edge Function verifies the Telegram HMAC, parses the user, checks the account link, and applies a short configurable `auth_date` freshness window (initial target: 5 minutes; validate real Telegram launch behavior on supported clients before enforcing).
3. Apply per-Telegram-user and per-IP rate limits to exchange attempts. Never log the raw `initData`, bot token, or Authorization header.
4. Create an opaque session using cryptographically secure random bytes. Bind it server-side to both the internal `user_id` and Telegram user ID.
5. Return an access token (target TTL: 10–15 minutes) and a rotating refresh token (target idle TTL: 12 hours, absolute session lifetime: 24 hours). Keep both tokens in JavaScript memory only; never place them in `localStorage`, `sessionStorage`, URLs, analytics, or logs.

The initial exchange freshness window is a proposed value, not a Telegram guarantee. If Telegram clients reuse stale launch data after reopening, the client must show a clear “reopen the Mini App from the bot” recovery path rather than silently widening the window.

### 3.2 Authenticated API calls

- Normal API actions use `Authorization: Bearer <access-token>`.
- The Edge Function hashes the opaque token (SHA-256) and looks up only its hash in a server-only session store.
- Reject expired, revoked, unknown, or mismatched sessions before running business actions.
- Derive `user_id` from the session record. Never accept a client-supplied `user_id` as authorization input.
- Keep existing per-action ownership checks and idempotency protections; session authentication does not replace them.

### 3.3 Refresh and rotation

- When the access token expires, the client calls a dedicated refresh action with the current refresh token.
- Refresh must be an atomic server-side rotation: consume the old refresh-token hash, issue a new access/refresh pair, and update the stored hashes in one transaction.
- Reuse of a previously consumed refresh token revokes the affected session and is logged as a security event without logging token material.
- The client must use a single-flight refresh promise so parallel API requests cannot race each other with the same refresh token.
- If refresh fails, pause writes, preserve unsent workout input in memory/local draft storage, and ask the user to reopen the Mini App. Do not silently discard a set or measurement.

### 3.4 Session storage and database security

Proposed table: `public.sasha_up_miniapp_sessions` (name is provisional).

Required fields:
- opaque session ID (UUID);
- internal `user_id` and verified Telegram user ID;
- access-token hash and refresh-token hash;
- created, last-used, access-expiry, idle-expiry and absolute-expiry timestamps;
- revoked timestamp/reason;
- refresh-token generation counter.

Security requirements:
- RLS enabled.
- No table privileges for `anon` or `authenticated`; only the Edge Function's service role can access it.
- Never return hashes or session rows to the client.
- Use narrowly scoped server-side functions/queries and explicit ownership checks.
- Add cleanup for expired session rows after retention requirements are agreed.
- Do not store raw access or refresh tokens.

A table in `public` is still exposed-schema surface even when direct grants are revoked; verify RLS, grants, function privileges, and Supabase Security Advisors before rollout. A non-exposed schema is preferable if the project's Data API configuration supports the required server-side access cleanly.

## 4. Client behavior requirements

- Keep tokens only in memory. A full page reload starts a fresh Telegram exchange using the current launch data.
- Centralize token handling in the existing `api()` helper so individual UI actions do not implement auth separately.
- On a 401 caused by an expired access token, refresh once and retry the original request once only.
- Never retry non-idempotent writes indefinitely. Existing set-save idempotency IDs must remain intact.
- Disable duplicate submit actions during refresh.
- If the session cannot be restored, show a clear reopen/reconnect message while retaining any unsent form data.
- Handle multiple simultaneous requests with one shared refresh operation.

## 5. Migration and compatibility plan

1. Add session-store SQL and server-side session functions as a separate draft migration.
2. Implement and test the Edge Function's `session_exchange`, `session_refresh`, and `session_revoke` actions while preserving the existing `tma` path.
3. Add client session handling behind a feature flag; do not remove legacy auth yet.
4. Run automated tests and Telegram E2E on a dedicated test account across Telegram Desktop, iOS, and Android.
5. Enable session mode for a small test cohort; inspect errors, refresh rates, revoked-token events, and failed writes.
6. Only after successful verification, switch the client default and later remove the legacy per-request `tma` path in a separate commit.

No production migration, Edge Function deployment, or auth-flow switch is authorized by this design document.

## 6. Required tests before production

- Valid, tampered, missing, expired, future-dated, and wrong-bot `initData`.
- Initial exchange freshness boundary and rate limiting.
- Session access token valid, expired, unknown, revoked, and bound to the wrong account.
- Refresh success, expired refresh token, concurrent refresh attempts, and refresh-token reuse detection.
- User A cannot read or mutate User B's sessions or workout data.
- Existing set idempotency still prevents duplicate workout logs after retry.
- Expired session during an in-progress workout does not lose unsent sets or measurements.
- Telegram launch/reopen behavior on Desktop, iOS, and Android.
- No tokens or raw `initData` in application logs, analytics, URLs, or browser storage.
- Rollback to the current `tma` flow is verified before rollout.

## 7. Threat-model limits

- A short-lived token does not prevent XSS from reading tokens while the app is running. Keep dependencies controlled, avoid unsafe HTML insertion, and maintain a strong Content Security Policy where compatible with Telegram WebView.
- A stolen `initData` can still be exchanged during the configured freshness window. Shortening that window reduces exposure but may affect clients that provide stale launch data.
- A refresh token held in JavaScript memory remains accessible to malicious same-origin script. Memory-only storage limits persistence after reload; it is not an XSS defense.
- Session expiry/revocation does not replace server-side authorization, account-link validation, RLS, or per-action checks.

## 8. Supabase compatibility note

Supabase's current Edge Function security guidance distinguishes platform-verified Supabase user JWTs from externally signed credentials such as Telegram initData. The current function deliberately uses its own Telegram verification with `verify_jwt=false`. Do not simply enable platform JWT verification or replace Telegram auth with a Supabase JWT without designing and testing the complete identity exchange.

References:
- https://supabase.com/docs/guides/functions/auth
- https://supabase.com/docs/guides/functions/secrets
- https://supabase.com/changelog.md

The changelog review for 25 December 2026 found no relevant breaking change requiring a change to this design. This document does not introduce a dependency on a new Supabase auth API.

## 9. Current decision

**Do not implement or deploy this flow yet.** First validate Telegram launch-data freshness on real clients and build the session store plus atomic refresh rotation in disposable PostgreSQL tests. The production Edge Function remains on version 6 until a separately reviewed rollout is approved.
