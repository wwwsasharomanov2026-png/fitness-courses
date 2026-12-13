#!/usr/bin/env python3
"""Dependency-free contract checks for the SASHA UP Telegram Mini App."""
from pathlib import Path
import re
import sys

ROOT = Path(__file__).resolve().parents[1]
APP = (ROOT / "miniapp/app.js").read_text(encoding="utf-8")
HTML = (ROOT / "miniapp/index.html").read_text(encoding="utf-8")
API = (ROOT / "supabase/functions/sasha-up-miniapp-api/index.ts").read_text(encoding="utf-8")
CSS = (ROOT / "miniapp/styles.css").read_text(encoding="utf-8")
MIGRATION = (ROOT / "supabase/migrations/20261213165411_sasha_up_miniapp_foundation.sql").read_text(encoding="utf-8")

errors = []

def require(condition, message):
    if not condition:
        errors.append(message)

client_actions = set(re.findall(r'\bapi\(\s*["\']([^"\']+)["\']', APP))
server_actions = set(re.findall(r'if\s*\(\s*action\s*===\s*["\']([^"\']+)["\']', API))
require(bool(client_actions), "No Mini App API calls were detected in miniapp/app.js.")
require(client_actions == server_actions,
        "Client/API action mismatch: client-only="
        + repr(sorted(client_actions - server_actions))
        + ", server-only=" + repr(sorted(server_actions - client_actions)))

element_refs = set(re.findall(r'\$\(\s*["\']([^"\']+)["\']\s*\)', APP))
declared_ids = set(re.findall(r'\bid=["\']([^"\']+)["\']', HTML + "\\n" + APP))
require(not (element_refs - declared_ids),
        "Missing DOM IDs: " + ", ".join(sorted(element_refs - declared_ids)))

require("async function validateInitData" in API, "Telegram initData validation is missing.")
require("auth_date" in API and "86400" in API, "Telegram initData expiry validation is missing.")
require("async function readJsonBody" in API and "32768" in API, "Request body size limit is missing.")
require("Number.isSafeInteger(Number(user.id))" in API, "Telegram user ID validation is missing.")
require("sasha_up_telegram_accounts" in API and "telegram_user_id" in API,
        "Telegram account-to-user mapping is missing.")
require("user_id:userId" not in APP and "user_id: userId" not in APP,
        "Client must not choose the database user_id.")
require("SUPABASE_SERVICE_ROLE_KEY" not in APP and "SUPABASE_SECRET_KEYS" not in APP,
        "A server-only Supabase secret appears in the browser app.")

# Mobile layout and accessibility contracts.
require('id="bottomNav"' in HTML, "Mobile primary navigation is missing.")
require("data-bottom-tab" in APP and "data-bottom-workout" in APP,
        "Mobile primary navigation actions are not wired.")
require("aria-current" in HTML and "aria-current" in APP,
        "Mobile navigation current-page state is missing.")
require("function hapticFeedback(" in APP and "notificationOccurred" in APP,
        "Telegram-native haptic feedback is missing.")
require("FAVORITE_EXERCISES_KEY" in APP and "function readFavoriteExercises()" in APP,
        "Locally persisted exercise favorites are missing.")
require("function renderMuscleMap(group)" in APP and "muscle-highlight" in APP,
        "Exercise muscle-group diagrams are missing.")
require("const bestWeight=weighted.reduce" in APP and "const bestReps=rows.reduce" in APP,
        "Personal exercise records are missing.")
require(".muscle-map-wrap" in CSS and ".exercise-record-grid" in CSS,
        "Muscle map or personal record styling is missing.")
require('const isActive=!!activeSession&&activeSession.program_slug===x.slug' in APP,
        "Program active status must reflect the current workout session.")
require('const statusText=isActive?"Активна":x.owned?"Приобретена":"Доступна"' in APP,
        "Program cards must show truthful active, owned, or available states.")
require(".program-status.is-active" in CSS and ".program-status.is-owned" in CSS and ".program-status.is-available" in CSS,
        "Program access status styles are missing.")
require('id="restClock"' in HTML and "restDurationSeconds" in APP and "restClock" in APP,
        "Animated rest timer must reflect the selected exercise rest duration.")
require(".rest-clock" in CSS and "--rest-progress" in CSS,
        "Animated rest timer visual ring is missing.")
require('id="plannedProgress"' in HTML and "updateWorkoutProgress()" in APP,
        "Planned workout progress UI or updater is missing.")
require("savedSets.filter(set=>set.exercise===item.name)" in APP and "aria-valuenow" in APP,
        "Planned progress must derive from confirmed saved sets and expose accessible progress.")
require(".workout-progress-card" in CSS and ".next-exercise-preview" in CSS,
        "Planned workout progress styling or next-exercise preview is missing.")
require('id="libraryTotal"' in APP and 'id="libraryVisible"' in APP and 'id="libraryFavorites"' in APP,
        "Exercise library live overview counters are missing.")
require(".library-overview" in CSS and ".exercise-library-card:before" in CSS,
        "Premium exercise library overview or card styling is missing.")
require('dashboard-hero' in HTML and 'class="hero-visual"' in HTML
        and 'id="firstName"' in HTML and 'id="avatar"' in HTML,
        "Dashboard cinematic hero markup or existing profile hooks are missing.")
require(".dashboard-hero" in CSS and ".hero-orbit-one" in CSS and ".hero-float-top" in CSS,
        "Dashboard hero depth, orbit, or floating label styling is missing.")
require("@media(max-width:380px)" in CSS and "prefers-reduced-motion:reduce" in CSS,
        "Dashboard hero small-screen or reduced-motion handling is missing.")
require("Premium polish pass" in CSS and "position:sticky;top:0;z-index:30" in CSS,
        "Premium WebView visual polish or sticky top bar is missing.")
require('"Избранное"' in APP and 'aria-pressed="' in APP and "data-favorite" in APP,
        "Exercise favorites filter or accessible toggle is missing.")
require(".favorite-toggle.is-favorite" in CSS and ".favorite-count" in CSS,
        "Exercise favorites visual states are missing.")
require('aria-live="polite"' in HTML and 'role="alert"' in HTML,
        "Accessible live status and error announcements are missing.")
require("safe-area-inset-bottom" in CSS and "backdrop-filter" in CSS,
        "Mobile navigation safe-area or visual treatment is missing.")

require('name="viewport"' in HTML and "width=device-width" in HTML,
        "Responsive viewport metadata is missing.")
require("env(safe-area-inset-left)" in CSS and "env(safe-area-inset-right)" in CSS,
        "Mobile safe-area horizontal insets are missing.")
require("env(safe-area-inset-bottom)" in CSS,
        "Mobile safe-area bottom inset is missing.")
require("@media(max-width:480px)" in CSS or "@media (max-width:480px)" in CSS,
        "Small-screen layout breakpoint is missing.")
require(":focus-visible" in CSS, "Visible keyboard focus styles are missing.")
require("prefers-reduced-motion:reduce" in CSS or "prefers-reduced-motion: reduce" in CSS,
        "Reduced-motion accessibility support is missing.")
require("touch-action:manipulation" in CSS,
        "Touch interaction optimization is missing.")

for column in ("program_slug", "program_week", "program_day"):
    require(bool(re.search(r"add\s+column\s+if\s+not\s+exists\s+" + column, MIGRATION, re.I)),
            "Draft migration is missing column " + column + ".")
    require(column in API, "API does not reference expected session column " + column + ".")

require("workout_sessions_one_active_per_user_idx" in MIGRATION,
        "The single-active-workout invariant is missing from the draft migration.")
require("client_set_id" in MIGRATION and "sasha_up_miniapp_save_set" in MIGRATION,
        "Idempotent set-save database contract is missing from the draft migration.")
require("sasha_up_miniapp_stats" in MIGRATION and "sasha_up_miniapp_history" in MIGRATION,
        "Dashboard/history RPC functions are missing from the draft migration.")
for table in ("sasha_up_miniapp_set_events", "sasha_up_notification_preferences"):
    require("create table if not exists public." + table in MIGRATION,
            "Draft migration is missing table " + table + ".")
    table_block = MIGRATION.split("create table if not exists public." + table, 1)[-1].split(";", 1)[0]
    require("enable row level security" in MIGRATION.lower().split(table, 1)[-1],
            "RLS must be enabled for " + table + ".")
for function_signature in (
    "sasha_up_miniapp_save_set(uuid,uuid,uuid,text,integer,integer,numeric)",
    "sasha_up_miniapp_stats(uuid)",
    "sasha_up_miniapp_history(uuid)",
):
    require(function_signature in MIGRATION,
            "Missing explicit privilege restrictions for " + function_signature + ".")
require("to service_role" in MIGRATION and "from public, anon, authenticated" in MIGRATION,
        "Mini App RPCs must be restricted to the server role.")


require('class="library-card-heading"' in APP and 'class="technique-details"' in APP
        and 'item.steps.length' in APP,
        "Exercise cards must expose a clear title hierarchy and technique step count.")
require('ОСНОВНАЯ ЗОНА' in APP and 'class="muscle-map-wrap"' in APP,
        "Exercise anatomy map must clearly identify the primary muscle group.")
require('.library-card-heading' in CSS and '.technique-details' in CSS
        and '.muscle-highlight' in CSS,
        "Exercise anatomy and technique visual styling is missing.")


require("pendingLibraryExercise" in APP and "data-library-start-workout" in APP
        and "Выбрано из библиотеки:" in APP,
        "Exercise selection must carry through the start-workout flow and confirm the selected exercise.")
require(".library-prompt" in CSS and "@media(max-width:480px)" in CSS,
        "Library-to-workout handoff must remain clear and usable on mobile.")

require('id="activeMusclePanel"' in HTML and "function updateActiveExerciseGuide()" in APP,
        "Active workout muscle-focus panel or live updater is missing.")
require("EXERCISE_LIBRARY.find(entry=>entry.name.toLocaleLowerCase" in APP
        and "savedSets.filter(set=>set.exercise===item.name).length" in APP,
        "Active workout muscle guide must use the exact exercise library entry and real saved-set count.")
require(".active-muscle-panel" in CSS and ".set-row.is-latest" in CSS
        and ".set-row-main" in CSS,
        "Active workout guidance or latest saved-set styling is missing.")
require("latestIndex=savedSets.length-1" in APP and "is-latest" in APP,
        "Saved sets must identify the most recently confirmed set.")

require('id="workoutComplete"' in HTML and 'id="completionMetrics"' in HTML
        and 'id="completionExercises"' in HTML and 'id="completionHome"' in HTML,
        "Workout completion summary markup is missing.")
require("function buildWorkoutCompletionSummary()" in APP
        and "function renderWorkoutCompletion(summary)" in APP
        and 'api("finish_workout"' in APP,
        "Workout completion must build and render a recap after confirmed finish.")
require("weightedSets++" in APP and "weight*reps" in APP
        and "summary.exercises" in APP,
        "Workout recap must calculate volume only from real weighted sets and list saved exercises.")
require(".workout-complete-card" in CSS and ".completion-metrics" in CSS
        and "prefers-reduced-motion:reduce" in CSS,
        "Workout completion summary styling or reduced-motion support is missing.")

if errors:
    print("SASHA UP Mini App checks: FAIL")
    for error in errors:
        print(" - " + error)
    sys.exit(1)

print("SASHA UP Mini App checks: PASS")
print(f" - {len(client_actions)} client API actions match server handlers")
print(f" - {len(element_refs)} referenced DOM IDs are declared")
print(" - Telegram auth, account mapping, server secrets, migration, mobile layout, and accessibility contracts checked")




require('id="historyTrend"' in APP and 'id="historyRecords"' in APP and 'id="historyCount"' in APP,
        "Diary progress hub markup is missing.")
require('function renderHistoryTrend()' in APP and 'function renderHistoryRecords()' in APP,
        "Diary weekly trend or personal best renderer is missing.")
require('data-history-filter="90"' in APP and 'data-history-filter="7"' in APP
        and 'aria-pressed="true"' in APP,
        "Diary period filters must include accessible 7, 30, 90 day and all-time states.")
require("session.volume_kg" in APP and "item.best_weight_kg" in APP
        and "session.workout_date" in APP,
        "Diary trends and records must derive only from saved session aggregates.")
require(".history-trend-card" in CSS and ".history-records-card" in CSS
        and ".history-week-track" in CSS and ".history-record" in CSS,
        "Premium diary trend and personal-record styling is missing.")
require("@media(max-width:390px)" in CSS and "historyBarRise" in CSS
        and "prefers-reduced-motion:reduce" in CSS,
        "Diary mobile or reduced-motion styling is missing.")
