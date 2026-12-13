# SASHA UP Telegram Mini App — foundation

This launch branch adds the Mini App frontend to the existing public site repository. The production database migration is applied and the `sasha-up-miniapp-api` Edge Function is active. The current Telegram bot was not modified.

## Current frontend
- Telegram Web App bootstrap and initData forwarding.
- Home dashboard, active workout screen, elapsed timer and rest timer.
- Mobile bottom navigation for Home, Workout, Diary and Profile with safe-area spacing, active states and reduced-motion-aware scrolling.
- Exercise favorites: star exercises to save them on the current device and filter the library to a personal favorites list.
- Exercise cards include schematic muscle-group maps. During an active workout, exercise history also summarizes best recorded weight, highest reps, and best set volume from the athlete's own logs.
- Explicit workout finish confirmation.
- Per-set save request with a client-generated idempotency UUID.
- History, programs, profile and notification-settings views.


## Premium visual system
- Rest timer includes an animated progress ring driven by the actual selected exercise rest duration; it does not change workout or rest values stored in the database.
- Planned workout progress is calculated from confirmed saved sets against the prescribed set counts; the next exercise preview follows the active plan queue. Free workouts do not show a fabricated percentage.
- Exercise library includes live total/visible/favorites counters and a refined responsive card system; the existing search, muscle-group filters, favorites, technique notes and exercise-selection actions are preserved.

- Dark cinematic graphite palette with layered glass surfaces, electric-blue highlights, restrained gradients, soft ambient lighting, and lightweight CSS/SVG depth effects.
- Original vector hero emblem; no external 3D runtime or heavy rendering dependency.
- Responsive cards, keyboard-visible focus, reduced-motion handling, and Telegram safe-area-aware mobile navigation.
- Program cards display state from real app context: **Активна** when the current workout uses that program, **Приобретена** when the account has confirmed access, and **Доступна** when it is published but not owned. The status never grants access; the server-side paid-order check remains authoritative.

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
See `../supabase/migrations/20261213165411_sasha_up_miniapp_foundation.sql`. It has been applied to the existing production Supabase project.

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

Pre-build checks completed in this branch: the frontend JavaScript parses successfully; the Mini App API action names used by the frontend match the API implementation; the live program catalog contains the four published programs; the live database already has a unique one-active-session-per-user index, and the draft migration reuses its existing index name to avoid creating a duplicate. The live `workout_sessions` table now contains `program_slug`, `program_week`, and `program_day`; the matching migration is applied.

Still required before production:
- Verify and configure the Telegram Mini App URL in BotFather.
- Deploy the Edge Function with the Telegram bot token and server-side Supabase key configured; keep JWT verification disabled only for this Telegram-signed endpoint after review.
- Review and apply the SQL migration only after a staging test.
- Implement the notification scheduler/sender and coordinate it with existing bot notifications to prevent duplicates.
- Exercise images/video references and end-to-end testing inside Telegram on iOS and Android.
- Review the updated diary aggregation against legacy records where one row may represent multiple sets; the query has been checked read-only against the live column schema.
- Apply the draft migration before deploying the matching API version because the API reads/writes the new `program_slug`, `program_week` and `program_day` columns.
- Test access control with linked users who have paid, pending, and no orders.


### Dashboard visual pass
- Reworked the existing home welcome area into a compact cinematic hero with layered CSS orbits, ambient glow, vector emblem, and restrained floating labels.
- Kept the existing first-name and avatar hooks intact; no new API calls, account data, or fabricated performance metrics were introduced.
- Refined the dashboard stat tiles, weekly summary, and workout launch card to create a clearer visual hierarchy.
- Added small-screen layout rules and reduced-motion support. The hero remains lightweight CSS/SVG and does not add a 3D runtime or external image dependency.


### Active workout visual pass
- Reworked the active-session heading into a compact training station with a lightweight vector barbell, orbit rings, live elapsed-time display, and clear session hierarchy.
- Refined the exercise form, input focus states, save action, rest panel, saved-set rows, and finish action.
- Preserved existing workout DOM hooks and API behavior, including the elapsed timer, planned progress, save-set idempotency, rest controls, and finish action.
- Added compact mobile layouts and reduced-motion handling; no external assets, new dependencies, or fabricated workout metrics.


### Exercise library anatomy and technique pass
- Improved exercise-card hierarchy with a small index label, clearer exercise name, target description, and equipment row.
- Reworked the muscle map into a focused anatomy panel with an explicit primary-zone label and brighter highlighted region.
- Made technique instructions easier to scan: visible step count, separated numbered steps, and a distinct caution note.
- Preserved existing exercise data, search/filter/favorites, exercise selection, and all API behavior.


### Exercise selection handoff
- Selecting an exercise before a session now creates a clear handoff prompt and preserves that choice until the user starts a workout.
- After the session starts, the chosen exercise is placed into the active workout form and its previous performance is loaded.
- When a session is already active, selection immediately switches to the workout form and confirms the chosen exercise.
- The handoff prompt stacks its action button on narrow screens and respects reduced-motion preferences.


### Active exercise guidance
- The active workout now shows a compact muscle-focus panel when the entered exercise exactly matches an exercise-library entry.
- The panel reuses the library's real muscle group and target-muscle description and shows the count of confirmed saved sets for that exercise; unknown/custom exercise names do not display guessed anatomy.
- Saved sets are numbered and the latest confirmed set is visually highlighted. Set values and order remain sourced from the API response.
- Added responsive and reduced-motion styling; no backend, schema, or API changes.


### Workout completion recap
- After the server confirms workout completion, the Mini App displays a recap with elapsed time, confirmed set count, exercise count, and a per-exercise set breakdown.
- Estimated training volume is calculated only from saved sets with an explicitly entered weight and repetitions; unweighted work is not silently treated as loaded volume.
- The recap is rendered from a snapshot taken before the active session state is cleared. A failed finish request does not show a success recap.
- Dashboard-stat refresh failure does not incorrectly report the already-completed workout as failed.


### Diary and progress hub
- Expanded the diary into a progress hub with 7-, 30-, 90-day and all-time filters.
- Summary metrics show completed sessions, saved sets, recorded training volume and average duration for the selected period.
- A six-week volume chart and best recorded exercise weights are calculated from the existing history RPC response; no new API action, schema, or fabricated data was added.
- Session cards retain expandable exercise-level details and show when an exercise has no recorded external weight.
- Added retry handling, accessible filter state, compact mobile layout, and reduced-motion support.
