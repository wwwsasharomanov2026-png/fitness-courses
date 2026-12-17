# Telegram workout/session sync — implementation contract

Status: feature is staged on this branch. The migration has been applied and the RPC tested in the isolated test project `awsqqzdeadhdbesalbjm`; it has NOT been applied to production. Both Mini App API and Telegram bot Edge Functions are deployed only to the isolated test project; no production function has been changed. Telegram credentials are not configured, and no webhook is registered. The bot source mirror is included at `supabase/functions/sasha-up-telegram-bot/index.ts`.

## Canonical data model
- `workout_sessions`: one workout session.
- `workout_logs`: one row per set, linked by `workout_session_id`.
- `session_id`: retained as the per-message batch key for compatibility with the existing unique index on (user_id, session_id, set_number).
- `sasha_up_bot_workouts`: retained for Telegram users without a linked SASHA UP account.
- `sasha_up_telegram_workout_events`: unique (chat_id, telegram_update_id) key and stored result, making Telegram webhook retries idempotent.

## Telegram command behavior
- `/startworkout`: linked accounts only; find the existing active session; if none, create one named “Личный дневник”. The existing partial unique index `workout_sessions_one_active_per_user_idx` remains the concurrency guard. Concurrent create conflicts are handled by re-reading the active session.
- `/log exercise; sets; reps; weight; [notes]`: call `rpc/sasha_up_bot_log_workout` with Telegram `update_id`. If linked and an active session exists, append sets to it. If there is no active session, create a one-command session and finish it after writing. If unlinked, write to the legacy table.
- `/finishworkout`: finish the active session belonging to the linked user.
- `/progress`: read canonical `workout_logs` for linked accounts and legacy rows for unlinked accounts.

## Important implementation details
1. The Edge Function must pass the numeric Telegram `update.update_id` into the RPC. Do not generate a random idempotency key on retry.
2. The RPC owns the whole /log transaction. Do not separately insert rows from TypeScript.
3. For an active session started in Mini App, the bot reuses that session. Mini App then sees the bot's sets because every row has `workout_session_id`.
4. The RPC keeps old unlinked data in `sasha_up_bot_workouts`; it does not migrate historical rows after account linking.
5. The current Mini App RPC and event table remain unchanged. The new Telegram event table protects webhook delivery independently.
6. The current UTC date behavior is retained for compatibility in this first pass. A per-user timezone preference should be introduced as a separate, tested change rather than silently changing historical date semantics.

## Required Edge Function patch
- Add `/startworkout` and `/finishworkout` to command registration and routing. Normalize `/command@BotName` in the shared command handler so Telegram group-style mentions are handled consistently.
- Replace the linked-account branch of `saveBotWorkout` with one RPC call to `sasha_up_bot_log_workout`, passing `chat_id`, `update_id`, and validated payload.
- Route unlinked users through the same RPC too, so duplicate Telegram updates are protected in both storage paths.
- Change `handleBotCommand` and its caller to pass `update.update_id` to `/log`.
- Add helpers to fetch/create/finish the active session using the service-role REST client.
- Handle unique-index conflict on concurrent `/startworkout` by fetching the active session and returning it, rather than creating another.
- Keep webhook secret validation and existing Mini App HMAC validation untouched.

## Verification before production
- Apply migration in a non-production project first.
- Test duplicate same update_id (must produce exactly one event and one batch of sets).
- Test two concurrent /startworkout requests (one active session).
- Start in Mini App, save a set, append a set from Telegram, then verify both appear in Mini App and website history.
- Start in Telegram, append multiple /log messages, finish, then verify session summary and volume.
- Test unlinked Telegram account remains in legacy storage.
- Test an old legacy row is neither deleted nor auto-imported.
- Test failure rollback: event claim and workout rows must roll back together.
- Simulate an RPC/network failure while handling /log: the webhook must return HTTP 503 so Telegram can redeliver the same update; after recovery, exactly one event and one set batch must exist.
- Simulate a database commit followed by a lost RPC response: Telegram redelivery must return the stored result as a duplicate and must not add another batch.
- Confirm non-persistence webhook errors retain the existing HTTP 200 behavior in this patch, so unrelated commands are not broadly replayed.


## Read-only production schema verification (2026-12-17)
The live schema was inspected using SELECT-only catalog queries; no data or schema was changed:
- Confirmed the active-session partial unique index: `workout_sessions_one_active_per_user_idx` on `(user_id) WHERE finished_at IS NULL`.
- Confirmed `workout_logs_owner_session_set_unique_idx` on `(user_id, session_id, set_number)` with non-null predicates; `set_number` is `smallint`.
- Confirmed `workout_logs.workout_session_id` is a UUID foreign key to `workout_sessions.id`.
- Confirmed `sasha_up_telegram_accounts.chat_id`, `telegram_user_id`, and `user_id` each have uniqueness protection, so the RPC mapping lookup is deterministic.
- Confirmed `workout_sessions` insert fields used by the bot (`user_id`, `program_name`, `workout_date`, `started_at`) are valid and other required timestamps have defaults.
- Read-only check found no user with multiple unfinished workout sessions.

This is schema compatibility evidence, not a production execution test. The migration and RPC were subsequently applied and tested in the isolated test project described below; neither has been applied to production. The Edge Functions were subsequently deployed only to the isolated test project. Before production rollout, complete the remaining UI and Telegram network tests and inspect the RPC grants after applying the migration.


## Edge Function static review (2026-12-17)
The staged source mirror was fetched back from the feature branch after editing and checked for:
- Telegram `update.update_id` passed unchanged (as a number) into the /log handler.
- Shared command handler strips the optional `@BotName` suffix.
- Both workout commands are present in Telegram's command menu and webhook dispatcher.
- Existing `x-telegram-bot-api-secret-token` guard remains present.
- The /log save path makes one RPC call and no longer writes directly to either workout table.
- The migration grants RPC execution to `service_role` and revokes it from `public`, `anon`, and `authenticated`.
- The migration contains no DROP, TRUNCATE, or DELETE statements.

At the time of this source review, these were source-level checks only. Subsequent isolated-project SQL/RPC tests and Edge Function deployments are recorded below. A local TypeScript/Deno compile and real Telegram network test have still not been performed.


The Telegram event journal accepts any non-zero `chat_id`, including negative group/supergroup IDs; Telegram `update_id` must remain positive.


## Retry behavior patch (2026-12-17)
The /log persistence catch now throws a dedicated retryable webhook error. The outer webhook handler returns HTTP 503 only for this error class, asking Telegram to redeliver the same update. The database RPC deduplicates by the original (chat_id, update_id), covering the case where the database committed but the function lost the response. Other webhook failures retain HTTP 200 to avoid broadly replaying unrelated commands. This is a source-level implementation change; Telegram retry behavior still requires a controlled staging test.

## Isolated Supabase test environment
A separate empty Supabase project was prepared with only the minimum workout-session, workout-log, Telegram-account, and legacy-workout schema needed to exercise this migration. No production user records, orders, or secrets were copied. The feature migration was applied there and the RPC was tested directly.

The bot source resolves its Supabase API URL only from the platform-provided `SUPABASE_URL` environment variable. There is no production URL fallback: if the variable is missing, database operations and setup/status checks fail closed rather than targeting another project. The Telegram bot function has since been deployed to the isolated test project; its webhook has not been registered or changed.

The test project uses synthetic fixture records only. These records are removed after the test run; the empty project retains the schema and migration for repeatable testing.

## Test run results (isolated project)
Executed against the isolated project `awsqqzdeadhdbesalbjm` on 2026-12-17:

- Applied the minimal fixture schema and this feature migration successfully.
- Linked-account standalone log: a 3-set entry produced exactly 3 rows, one shared batch `session_id`, set numbers 1–3, and one matching `workout_session_id`; the created session was completed.
- Replayed the same `(chat_id, update_id)`: returned `duplicate: true`; no additional set rows were created.
- Sent two identical RPC calls concurrently: one processed the update, the other returned `duplicate: true`; the database contained exactly one event and four set rows.
- Existing active session: a new 2-set entry reused that session and returned `session_created: false`.
- Unlinked group-style negative `chat_id`: legacy row was written; replay returned `duplicate: true`.
- Executed the RPC under the `service_role` role successfully. Privilege checks: service_role=true, anon=false, authenticated=false.
- Supabase project checks reported no warning-level issues after the migration.
- Removed all synthetic test users, Telegram mappings, sessions, workout logs, legacy rows, and idempotency events; post-cleanup counts are zero.

Not yet tested: actual Telegram webhook redelivery over the network, bot command delivery in Telegram, or the Mini App/website UI against this isolated fixture. The bot Edge Function was deployed to the test project after this RPC test run; the production webhook was not changed.


## Cross-interface session review and Mini App race fix (2026-12-17)

Read-only source review confirmed that the website, Mini App API, and Telegram bot all use `workout_sessions` as the active-session source and `workout_logs.workout_session_id` as the canonical session link. The website writes both the legacy batch `session_id` and the canonical `workout_session_id`; Mini App reads active sets by `workout_session_id`; the Telegram RPC writes both fields. No production data was changed during this review.

A race condition was found in the Mini App `start_workout` action: it previously returned an error if another client created the active session between the initial active-session check and the insert. It now:
- returns the existing active session and its saved sets when one is already present;
- if the insert response fails, re-reads the active session to handle a concurrent create or a committed insert whose response was lost;
- returns the existing session's saved sets to the client when resuming.

The Mini App client now restores those returned sets instead of clearing the visible set list when it resumes an existing session. This change is committed only to the feature branch.

At that point, static read-back confirmed the changed API block and client assignment; the function had not yet been Deno-compiled or deployed. Since then, the updated Mini App API was deployed to the isolated test project as version 2. A real Telegram/Mini App/website end-to-end UI test is still outstanding. Production database, production bot, and production webhook remain unchanged.


## Isolated Edge Function deployment (2026-12-17)

Deployed the feature-branch source to the isolated Supabase project `awsqqzdeadhdbesalbjm` only:
- `sasha-up-miniapp-api`: ACTIVE, version 2 (latest read-back), JWT verification disabled because the function validates Telegram Mini App initData itself.
- `sasha-up-telegram-bot`: ACTIVE, version 4 (latest read-back), JWT verification disabled because the webhook validates the `x-telegram-bot-api-secret-token` header itself.

The deployment contains only each function's `index.ts`; neither source imports local files. The functions list was read back from the test project and confirmed both deployments ACTIVE. The test project previously had no Edge Functions.

No Telegram bot token, webhook secret, OpenAI key, or production secret was copied or configured. Therefore the Mini App API cannot accept authenticated Telegram sessions and the bot webhook cannot accept Telegram updates yet. No call to the bot's `?setup=` endpoint was made; no Telegram webhook was registered or changed. No Telegram API message was sent. The test functions are isolated and do not replace production functions.

A log query after the initial deployment returned no function invocation records in the inspected window; runtime request behavior remains to be exercised. The public endpoint probe through the available web reader was not accessible, so this is not counted as a successful HTTP health check. Version 2 redeployments are source deployment evidence only, not a successful authenticated runtime test.

Next test prerequisite: configure a separate test Telegram bot token and a distinct random webhook secret for the test project, plus a test-only OpenAI key only if AI replies are included. Never reuse the production bot token or production webhook secret. After test secrets are configured, test Mini App initData validation, account linking with synthetic test records, session start/resume/save/finish, and Telegram webhook duplicate/retry behavior. Do not configure production credentials or touch the production webhook as part of this test.


## Follow-up hardening and test redeployment (2026-12-17)

A further source review found stale hardcoded fallback prices in the bot. If the public programs query is unavailable, the bot now shows “Уточнить у Саши” instead of potentially incorrect prices. The Telegram API helper now fails closed when `TELEGRAM_BOT_TOKEN` is missing, rather than attempting a request with an empty token.

Webhook setup now uses `drop_pending_updates: false`, avoiding deletion of queued test updates during setup. This does not register a webhook by itself.

The updated bot source was read back from the feature branch (blob SHA `e54baa7fe7b5e2076c028fba9b360b5e7bd5df53`) and redeployed to the isolated project only. Test deployment is now ACTIVE, version 2. No secrets were configured, no setup/status endpoint was called, and no Telegram webhook or production resource was changed.


## Documentation consistency pass (2026-12-17)

Corrected the migration header and an earlier status paragraph so they distinguish the isolated test project from production accurately. No runtime code, database schema, credentials, or webhook configuration changed in this documentation-only pass.


## Cross-interface recovery hardening (2026-12-17)

- Mini App `finish_workout` now validates the session identifier as a UUID and URL-encodes both session and owner filters before issuing the guarded update.
- Mini App client now treats workout completion as successful once the finish API confirms it. A later stats-refresh failure is logged separately and no longer shows a misleading "could not finish" alert. Pending-set state is cleared after confirmed completion.
- Updated `sasha-up-miniapp-api` deployed to the isolated test project as ACTIVE version 2. Telegram bot remains ACTIVE version 2. Neither function has secrets configured; no Telegram API calls or webhook registration were performed.
- Production remains untouched.


## Follow-up API validation (2026-12-17)

The Mini App finish action now rejects malformed session IDs before constructing database filters and URL-encodes the session and user identifiers in both the read and guarded update. This is input hardening; ownership checks and the active-session condition remain enforced.

The Mini App client now distinguishes a confirmed workout completion from a subsequent stats-refresh failure. Once the finish API confirms the update, the UI keeps the completed state and logs a stats refresh error separately instead of showing a misleading finish failure. The pending-set state is also cleared on confirmed completion.

The updated API was deployed to the isolated project as ACTIVE version 2 and the function list was read back. No secrets were added and no Telegram endpoint was called.


## Additional webhook isolation hardening (2026-12-17)

- Removed the Telegram bot's hardcoded production Supabase URL fallback. The bot now uses only the platform-provided `SUPABASE_URL`; missing configuration fails closed in database operations and setup/status endpoints.
- Wrapped Telegram `setMyCommands` initialization in a local catch. A temporary failure to update the command menu is logged but no longer prevents the current webhook update from being processed.
- Redeployed only `sasha-up-telegram-bot` to isolated test project `awsqqzdeadhdbesalbjm`; latest read-back confirms ACTIVE version 3. `sasha-up-miniapp-api` remains ACTIVE version 2.
- Feature-branch bot source commit: `c57a7b5d7b1079d812a1fd2c90da6904163c96d3`.
- No secrets were added, no Telegram setup/status endpoint was called, no Telegram API messages were sent, and no production database, function, bot, or webhook was changed.
- TypeScript/Deno compilation and authenticated Telegram network tests remain outstanding.


## Private-chat boundary (2026-12-17)

- The Telegram bot now refuses to process group-chat messages and ignores callback actions originating in group chats. Personal account data, linking, diary commands, AI conversation context, and workout synchronization are therefore restricted to a private chat with the bot.
- The change is on the feature branch in commit `52a9a5585666d49f6c9bda361b8d3488b64044b4`.
- Redeployed only to isolated test project `awsqqzdeadhdbesalbjm`; latest function-list read-back confirms Telegram bot ACTIVE version 4 and Mini App API ACTIVE version 2.
- No test credentials were added, no Telegram webhook was registered, no Telegram API messages were sent, and production resources remain unchanged.


## Test-schema index follow-up (2026-12-17)

- The Supabase linter identified two unindexed foreign keys on `sasha_up_telegram_workout_events` (`user_id` and `workout_session_id`). Added partial B-tree indexes for both columns in migration `20261217150000_index_telegram_workout_event_fks.sql`.
- Applied the index migration only to isolated test project `awsqqzdeadhdbesalbjm`; migration returned success and the migration list read-back confirms `index_telegram_workout_event_fks` version `20261217103544`. The migration file is committed on this feature branch (`6812b4d356599ea9538ecc3b20b0b038052726a4`).
- Re-ran project checks: the unindexed-foreign-key finding is gone. Remaining findings are informational: RLS enabled with no policies on service-role-only test tables, and unused indexes because the test project is intentionally empty after fixture cleanup.
- No production schema or data was changed.


## Latest security and API hardening — authoritative status (2026-12-17)

This section supersedes earlier version numbers and deployment-status statements above.

- Removed the hardcoded production Supabase URL fallback from **both** Edge Functions. Telegram bot and Mini App API now use only platform-provided `SUPABASE_URL`; missing configuration fails closed.
- Tightened service-key selection in both functions: use the explicit legacy `SUPABASE_SERVICE_ROLE_KEY` when present, otherwise only the named `default` entry in `SUPABASE_SECRET_KEYS`. The previous arbitrary first-value fallback was removed.
- Telegram account lookup errors now propagate instead of being silently interpreted as an unlinked account. This prevents a temporary database failure from routing linked users into legacy unlinked-profile storage.
- Mini App API now validates canonical UUID structure for session IDs and client-set idempotency IDs before database filters are constructed.
- Latest test-only deployments confirmed by function-list read-back:
  - `sasha-up-telegram-bot`: ACTIVE version 6.
  - `sasha-up-miniapp-api`: ACTIVE version 4.
- The latest source commits for these changes are `f090212deb5602e54ee78933bc3552823ea172fb` (bot) and `d10e1958eca6b15e4eeda42a583b5702d6c29c8f` (Mini App API).
- These changes were deployed only to isolated test project `awsqqzdeadhdbesalbjm`. No production function, database, bot token, webhook secret, webhook registration, or Telegram message was changed.
- Deno/TypeScript compilation and authenticated end-to-end Telegram/Mini App tests remain outstanding. Deployment ACTIVE status confirms upload/deployment, not successful authenticated runtime behavior.


## Test environment read-back after latest deployments (2026-12-17)

- Supabase migration list confirms the isolated test fixture, Telegram session-sync migration, and index migration are present. The index migration is recorded by Supabase as version `20261217103544` with name `index_telegram_workout_event_fks`.
- Edge Function list confirms Telegram bot ACTIVE v6 and Mini App API ACTIVE v4.
- Security, performance, and health linter checks completed. Remaining findings are informational: RLS is enabled without client policies on service-role-only fixture tables, and four indexes are unused because the test fixture has been cleaned of synthetic rows. No high-severity issue was returned.
- No production resources or records were changed.


## Profile-read failure handling (2026-12-17)

- `getBotProfile()` no longer converts database errors into a `null` profile. The `/profile` command now returns a clear temporary-error message while preserving the stored data; AI replies treat profile context as optional and log lookup failures rather than pretending the profile lookup succeeded.
- Feature-branch bot source commit: `9f3eedd0dbd7899abb5badecc0feeeca2058d91c`.
- Redeployed only the Telegram bot to isolated test project `awsqqzdeadhdbesalbjm`. Deployment and read-back confirm ACTIVE version 7. The test project still has no Telegram bot credentials, and no webhook or Telegram API calls were made.
- Production remains untouched. Full authenticated Telegram/Mini App end-to-end testing is still pending.

- Follow-up: the same temporary-error handling is also applied to the persistent-menu profile action (commit `6f631dacc16374d77386be164dd99471cf8757e5`). The isolated test deployment is now ACTIVE version 8; production remains untouched.


## Mini App pending-set recovery (2026-12-17)

- The Mini App now persists an unconfirmed set payload and its original `client_set_id` in browser local storage before sending the write. If the webview reloads or loses its response, bootstrap restores the exact exercise, set number, reps, weight, and idempotency ID only when the same workout session is still active.
- Retrying after a reload therefore reuses the original server idempotency key rather than generating a new one and risking a duplicate diary row. A successful confirmation clears the local pending record. Invalid or stale records are discarded; storage errors do not prevent normal in-memory operation.
- Source commits: `0a7b30d02f90cc618507dad992a45645eb91396c` (recovery) and `9f4ec752ceafce33c59186d626ffac469d18a18b` (clear invalid recovery data).
- This is feature-branch source only. The public GitHub Pages site and production Edge Functions have not been updated. Browser-based authenticated verification remains pending.


## Mini App history compatibility fallback (2026-12-17)

- Source review found that the Mini App history and weekly-volume SQL functions grouped diary rows only by `workout_logs.workout_session_id`. Older website diary rows can retain their workout link in `session_id` while the canonical column is null; those rows would be omitted from session details and weekly volume.
- Added migration `20261217170000_miniapp_history_legacy_session_fallback.sql`. Both functions now resolve the session link with `coalesce(workout_session_id, session_id)`; the owner join remains constrained to the same `user_id`. New writes continue to use `workout_session_id` as canonical.
- Migration committed on the feature branch as `a27fb03ef707ef305c80db7d6c69f3fc33d00b7f` and applied successfully only to isolated test project `awsqqzdeadhdbesalbjm`. Supabase records it as version `20261217110003` / `miniapp_history_legacy_session_fallback`.
- No production database, public site, production Edge Function, Telegram bot, token, or webhook was changed. A targeted fixture test with a row linked only by `session_id` and full browser/authenticated UI verification remain outstanding.


## Legacy diary batch grouping correction (2026-12-17)

- A second source review clarified that the website historically used `workout_logs.session_id` as a client-generated idempotency key for an exercise batch, not reliably as `workout_sessions.id`. Therefore using `coalesce(workout_session_id, session_id)` as a universal workout-session foreign key was insufficient for old standalone diary entries.
- Added `20261217173000_miniapp_legacy_diary_history.sql`: Mini App history now returns canonical completed `workout_sessions` plus separate legacy exercise-batch/day blocks for rows without `workout_session_id`. It never merges separate legacy exercise batches into a fabricated workout. Legacy blocks show 0 minutes because no reliable session duration exists.
- Stats now include legacy blocks in the completed-session count and include their dated logged volume in the seven-day total; active canonical sessions remain excluded from completed-session volume until finished.
- Applied only to isolated test project `awsqqzdeadhdbesalbjm`; Supabase recorded version `20261217110229` / `miniapp_history_legacy_batch_groups`. Both SQL functions executed successfully for an empty fixture user and returned the expected zero-valued stats and empty history. No test user rows were inserted.
- Production remains untouched. A non-empty synthetic fixture test, TypeScript/Deno compilation, and authenticated Telegram/browser E2E verification are still outstanding.


### Non-empty transactional fixture verification

- Verified the corrected SQL functions with a temporary synthetic account, one finished canonical session containing two bench-press set rows, and two legacy rows with distinct exercise-batch `session_id` values and null `workout_session_id`.
- Expected and observed result: 3 history blocks (one canonical 45-minute workout + two separate legacy exercise batches), 4 total sets, and weekly volume 2,060 kg. The canonical session aggregated two sets / 18 reps / 940 kg; legacy rows remained separate at 720 kg and 400 kg.
- The entire fixture ran inside a transaction and was rolled back. A follow-up query confirmed zero fixture users, sessions, and logs remain in the test project.


## Telegram progress session-count correction (2026-12-17)

- Corrected the linked-account `/progress` summary to count distinct workout sessions using `workout_session_id`, with `session_id` as a compatibility fallback and row ID as a final fallback. Two separate workouts on the same calendar date are now counted separately.
- Unlinked legacy bot entries retain the prior calendar-day count because that table does not share the website session model.
- The displayed exercise/set rows and seven-day date window are unchanged.
- Feature-branch bot source commit: `df36dee7e58152a066644e29822e9c867906441e`. Source was read back after commit. No function deployment, Telegram API call, webhook change, or production resource change was performed in this step.
- Deno compilation and authenticated Telegram runtime verification remain outstanding.


### Test deployment read-back for progress correction

- After the source commit above, the updated `sasha-up-telegram-bot` Edge Function was deployed to the isolated test project `awsqqzdeadhdbesalbjm` only.
- Supabase function-list read-back confirms `sasha-up-telegram-bot` ACTIVE version 9. A subsequent `get_edge_function` read-back confirmed the deployed source includes the session-based `/progress` count.
- No test credentials were configured. No Telegram API call, bot message, webhook registration, or production resource change was performed. Deployment ACTIVE confirms source deployment only; runtime behavior still needs an authenticated Telegram test.


### Authoritative follow-up: count actual workout_sessions rows

The initial progress-count patch used distinct diary-link IDs as a proxy for sessions. A follow-up review showed that legacy `session_id` values can represent an exercise batch rather than a full workout, so that proxy could overcount. The linked-account implementation is now corrected to count actual rows in `workout_sessions` for the same seven-day date window; the exercise log remains a separate list. Unlinked legacy bot entries continue to show distinct calendar days because they have no linked workout_sessions records.

- Follow-up source commit: `da3d935cd5e3eea8d410e116d947c4cdaa5176eb`.
- Deployed only to isolated test project `awsqqzdeadhdbesalbjm`; function-list read-back confirms Telegram bot ACTIVE version 10. Mini App API remains ACTIVE version 4.
- No test credentials, Telegram API calls, messages, webhook registration, or production changes. Runtime behavior still awaits authenticated Telegram testing.


### Idempotent Mini App workout completion (2026-12-17)

- `finish_workout` now reads the requested session by both session ID and authenticated user ID. If it is already finished, the API returns a successful idempotent response instead of a misleading error.
- If a concurrent completion wins between the initial read and guarded PATCH, the API performs an authoritative read and returns success only when the same owned session is confirmed finished. Unknown or foreign sessions remain errors.
- Feature source commit: `0700e2cb05445ea378462cbe691aefc802510fc7`.
- Deployed only to isolated test project `awsqqzdeadhdbesalbjm`; function-list read-back confirms `sasha-up-miniapp-api` ACTIVE version 5 and Telegram bot ACTIVE version 10.
- No production deployment, website publication, Telegram API call, webhook registration, or test-account credential use. Authenticated Mini App end-to-end testing remains outstanding.



## Legacy history grouping refinement (2026-12-17)

- A fixture review exposed an important semantic issue: old website `session_id` values are per-exercise idempotency keys. Counting each key as a separate workout inflated the Mini App's session count when a person saved several exercises on the same day.
- Added migration `20261217180000_miniapp_legacy_day_grouping.sql`. Legacy rows without a canonical `workout_session_id` are now grouped by workout date and program in both history and session statistics. This is an explicit best-effort approximation: old rows do not contain enough information to reliably distinguish two separate workouts on the same day and program. Canonical `workout_sessions` remain exact and separate.
- Weekly session count and volume now use the same seven-calendar-day `workout_date` window for canonical and legacy records. Volume is counted only for completed canonical sessions; legacy rows are included because they have no session lifecycle metadata.
- Applied only to isolated test project `awsqqzdeadhdbesalbjm`. Empty-user call returned zero-valued stats and empty history. A transaction-scoped synthetic fixture verified one canonical 45-minute session plus two legacy groups (same-day different programs), 5 total sets, and 1,830 kg weekly volume. The transaction was rolled back.
- No production database, public website, production Edge Function, Telegram bot, token, or webhook was changed. Authenticated Mini App/browser verification and Deno compilation remain outstanding.


### Telegram progress completion-count alignment (2026-12-17)

- The linked Telegram `/progress` query previously counted all workout_sessions in the date window, including an active session that had not been completed. The Mini App statistics count completed sessions only.
- Added the `finished_at IS NOT NULL` filter to the linked Telegram count so the two interfaces use the same completion rule. Exercise rows remain displayed independently.
- Source commit: `a65668c8718999a8ef373b704221bb8eaeee3641`. Deployed only to isolated test project `awsqqzdeadhdbesalbjm`; Telegram bot function is ACTIVE version 11.
- No Telegram credentials, API calls, messages, webhook registration, or production changes were involved. Authenticated Telegram runtime verification remains outstanding.


### Website workout completion retry safety (2026-12-17)

- The website diary's `finishWorkoutSession()` previously treated an empty PATCH response as failure, even if the database had committed the finish and the response was lost, or Telegram/Mini App had finished the same session first.
- It now performs an owner-scoped authoritative read after an error or empty PATCH result. The UI reports success only if that exact session is confirmed finished; otherwise it preserves the error and active state.
- Feature-branch website source commit: `55856038855285298f6529809120ee359dc68c5c`. This is source-only; GitHub Pages was not published.
- No production database, production Edge Function, Telegram bot, token, or webhook was changed. Browser/authenticated verification remains outstanding.
