# SASHA UP Telegram Mini App — foundation

This is an isolated first implementation on branch `feature/sasha-up-miniapp-foundation`. It is not deployed and does not change the live site or Telegram bot.

## Current frontend
- Telegram Web App bootstrap and initData forwarding.
- Home dashboard, active workout screen, elapsed timer and rest timer.
- Mobile bottom navigation for Home, Workout, Diary and Profile with safe-area spacing, active states and reduced-motion-aware scrolling.
- Exercise favorites: star exercises to save them on the current device and filter the library to a personal favorites list.
- Exercise cards include schematic muscle-group maps. During an active workout, exercise history summarizes best recorded weight, highest reps, and best set volume from the athlete's own logs.
- Dedicated progress dashboard: all-time workouts, sets, training volume and duration; eight-week activity trend; highest recorded working weights; and body-weight change from saved measurements. Open it from the Home screen's Progress shortcut; body-weight measurements are managed in Profile.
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


## Current implementation status

This branch is a development scaffold. It is not deployed and its database migration has not been applied.

Implemented in this branch:
- Telegram Web App bootstrap with server-side validation of Telegram `initData`.
- Account resolution through the existing `sasha_up_telegram_accounts` link table.
- Active workout start/resume, per-set persistence, rest timer, and explicit workout completion.
- Workout plan picker: free training or a program with confirmed paid access; unpaid programs are disabled in the picker and rejected by the server.
- Searchable exercise library with muscle-group filters, equipment and difficulty labels, technique steps, and common mistakes; selecting an exercise fills the active workout form.\n- Four ready-to-start workout templates (full body, upper body, lower body, push) with exercise order, suggested sets/reps and rest timers; starting a template creates a regular shared workout session and saves sets into the same diary.
- Personal workout builder: add exercises from the library, configure sets/reps/rest, reorder or remove exercises, save/edit/delete plans, and launch them through the regular workout session flow. Custom plans are stored locally in the current browser/device; they are not yet synchronized between devices.
- Build-safety improvements: stable retry IDs with a fallback for older WebViews, local-storage failure handling, and a guard that prevents finishing a workout while a set save is still awaiting confirmation.
- Previous exercise performance lookup during a workout, with an explicit action to copy the last recorded weight and reps; the app never changes training loads automatically.
- A partial unique index in the draft migration to prevent concurrent active sessions for one account.
- Retry-safe set submission using a stable client idempotency key.
- Workout history and summary statistics using the existing website diary tables.
- Weekly dashboard metrics: completed sessions and estimated training volume (weight × reps × sets) over the last seven days.
- Expandable diary entries with session duration, total sets, estimated volume and exercise-level breakdown; filters for all time and the last 30 days.
- The workout program picker remains available before starting a free or purchased program workout.
- Published program catalog with purchase status derived from non-archived paid orders.
- Program details are returned only after a paid order is confirmed.
- Program content is rendered from the real JSON structure: weeks, weekday workout blocks, nutrition, meal examples, recovery and key notes.
- Each recognized weekday has a “Start this workout” action; the Mini App preloads its exercises, rep targets and rest periods, then advances through the plan after the prescribed number of sets.
- The selected program slug, week and weekday are stored on the shared `workout_sessions` row; reopening an active session restores the planned exercise queue and the next unfinished exercise.
- Notification preference storage (training, achievements, habits, messages).

Pre-build checks completed in this branch: the frontend JavaScript parses successfully; the Mini App API action names used by the frontend match the API implementation; the live program catalog contains the four published programs; the live database already has a unique one-active-session-per-user index, and the draft migration reuses its existing index name to avoid creating a duplicate. The live `workout_sessions` table does not yet contain `program_slug`, `program_week`, or `program_day`; the matching draft migration is required before deploying this API version.

Still required before production:
- Verify and configure the Telegram Mini App URL in BotFather.
- Deploy the Edge Function with the Telegram bot token and server-side Supabase key configured; keep JWT verification disabled only for this Telegram-signed endpoint after review.
- Review and apply the SQL migration only after a staging test.
- Implement the notification scheduler/sender and coordinate it with existing bot notifications to prevent duplicates.
- Exercise images/video references and end-to-end testing inside Telegram on iOS and Android.
- Review the updated diary aggregation against legacy records where one row may represent multiple sets; the query has been checked read-only against the live column schema.
- Apply the draft migration before deploying the matching API version because the API reads/writes the new `program_slug`, `program_week` and `program_day` columns.
- Test access control with linked users who have paid, pending, and no orders.


## Shared visual identity

- The Telegram Mini App uses the SASHA ROMANOV × FORM brand lockup and SR mark used by the main website.
- Shared visual tokens follow the website's current dark navy / graphite surfaces, ice-blue accent, translucent blue borders, gradient primary actions, Inter body text and Unbounded headings.
- The Mini App keeps Telegram-safe mobile navigation and safe-area behavior while applying the same FORM visual language to cards, controls, progress panels and typography.

- The header uses the same text-only `SASHA ROMANOV × FORM` wordmark as the website; the Mini App adapts spacing for Telegram's narrow viewport instead of introducing a separate logo lockup.

- Visual maintenance: `styles.css` contains functional/base screen styles; `form-theme.css` is loaded afterward and owns the SASHA ROMANOV × FORM brand, shared color tokens, surfaces, controls and responsive visual refinements. Keep future brand-level overrides in the dedicated theme rather than appending them to the base stylesheet.
