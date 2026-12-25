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
FORM_THEME = (ROOT / "miniapp/form-theme.css").read_text(encoding="utf-8")
VISUAL_CSS = CSS + "\\n" + FORM_THEME
MIGRATION = (ROOT / "supabase/migrations/202612130001_sasha_up_miniapp.sql").read_text(encoding="utf-8")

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
require('class="brand" href="#" aria-label="SASHA ROMANOV × FORM">SASHA ROMANOV<span> × FORM</span>' in HTML, "Mini App wordmark does not match the main website.")
require("family=Inter" in HTML and "family=Unbounded" in HTML, "Website typography is not loaded in Mini App.")
require("--bg:#06101d" in CSS and "#8dccff" in CSS and "rgba(137,197,245,.23)" in CSS, "Shared website color and surface tokens are missing.")
require("font-family:Unbounded" in VISUAL_CSS and "font-family:Inter" in VISUAL_CSS, "Shared heading/body typography is missing.")
require('href="./form-theme.css"' in HTML and HTML.index('href="./form-theme.css"') > HTML.index('href="./styles.css"'),
        "FORM theme must load after the functional Mini App stylesheet.")
require("SASHA ROMANOV × FORM" in FORM_THEME and "--form-card" in FORM_THEME,
        "Dedicated FORM visual layer is missing brand and surface tokens.")
require("@media(max-width:480px)" in FORM_THEME and ".builder-fields label:nth-child(3){grid-column:1/-1}" in FORM_THEME,
        "Narrow-screen workout builder must use a two-column field layout.")
require(".saved-plan-actions{display:grid;grid-template-columns:repeat(2,minmax(0,1fr))" in FORM_THEME,
        "Saved workout actions must use a compact mobile grid.")
require(".template-exercise-list span{flex:1 1 60%;min-width:0;overflow-wrap:anywhere}" in FORM_THEME,
        "Long template exercise names must wrap without horizontal overflow.")
require(".program-item,.history-item" in VISUAL_CSS and ".exercise-library-card,.workout-template-card" in VISUAL_CSS,
        "Program, diary, library and template cards must share the FORM surface system.")
require(".bottom-nav{background:rgba(5,14,26,.92)" in VISUAL_CSS and ".profile-form,.profile-measurements" in VISUAL_CSS,
        "FORM mobile navigation or profile form styling is missing.")
require("font-family:Unbounded,Inter,sans-serif" in VISUAL_CSS and "linear-gradient(110deg,#a8dcff" in VISUAL_CSS,
        "Shared FORM heading and primary action treatments are missing.")
require("data-bottom-tab" in APP and "data-bottom-workout" in APP,
        "Mobile primary navigation actions are not wired.")
require('const activeNav=matchingNav||document.querySelector("[data-bottom-home]")' in APP,
        "Nested Mini App screens must retain a clear active home navigation state.")
require("aria-current" in HTML and "aria-current" in APP,
        "Mobile navigation current-page state is missing.")
require("function hapticFeedback(" in APP and "notificationOccurred" in APP,
        "Telegram-native haptic feedback is missing.")
require("FAVORITE_EXERCISES_KEY" in APP and "function readFavoriteExercises()" in APP,
        "Locally persisted exercise favorites are missing.")
require('id="exerciseSearch" type="search" aria-label="Поиск упражнений по названию, мышцам или оборудованию"' in APP
        and 'id="libraryResultsStatus" class="library-results-status" role="status" aria-live="polite"' in APP,
        "Exercise library search must be labeled and announce the filtered result count.")
require('if(statusEl)statusEl.textContent="Найдено упражнений: "+filtered.length;' in APP,
        "Exercise library must report the current number of matching exercises.")
require('if(prompt)prompt.textContent="Чтобы добавить упражнение в занятие, сначала начни тренировку на главном экране."' in APP,
        "Repeated library selection without an active session must reuse the guidance prompt.")
require("let editingPlanId=null" in APP and "editingPlanId=p.id" in APP and "const duplicate=plans.find" in APP,
        "Editing a saved workout plan must preserve its ID and prevent duplicate names.")
require("p.exercises.length<=30" in APP and "p.name.trim().length<=60" in APP,
        "Saved workout plans must enforce local storage size limits.")
require("function normalizePlannedExercises(exercises)" in APP and "plannedExercises = normalizePlannedExercises(templateExercises)" in APP,
        "Template and saved-plan exercises must be normalized before planned rendering.")
require("function sanitizeMeasurements(entries)" in APP and "const valid=getValidMeasurements()" in APP,
        "Profile and progress charts must filter malformed measurement history.")
require('historyCache=Array.isArray(data.sessions)?data.sessions.filter(session=>session&&typeof session==="object")' in APP
        and ".map((session,index)=>({session,index,time:Date.parse" in APP,
        "Diary history must reject malformed API payloads and retain stable date ordering before rendering.")
require('if(!target||!summary)return;' in APP,
        "Diary rendering must tolerate a missing screen container.")
require("function renderProgress()" in APP and "function loadProgress()" in APP,
        "Dedicated progress dashboard is missing.")
require('progress:["Прогресс"' in APP and 'data-tab="progress"' in HTML,
        "Progress dashboard navigation is missing.")
require("function renderMuscleMap(group)" in APP and "muscle-highlight" in APP,
        "Exercise muscle-group diagrams are missing.")
require("const bestWeight=weighted.reduce" in APP and "const bestReps=rows.reduce" in APP,
        "Personal exercise records are missing.")
require(".muscle-map-wrap" in CSS and ".exercise-record-grid" in CSS,
        "Muscle map or personal record styling is missing.")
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

require("function persistPendingSet()" in APP and "function restorePendingSet(sessionId)" in APP,
        "Pending set idempotency key must survive page reloads.")
bootstrap_block = APP.split("async function bootstrap()", 1)[-1].split("function populateProgramPicker()", 1)[0]
require("await restorePlannedWorkout()" in bootstrap_block and bootstrap_block.find("await restorePlannedWorkout()") < bootstrap_block.find("if(pendingSet)"),
        "Pending set form values must be restored after the planned exercise queue.")
save_block = APP.split("async function saveSet()", 1)[-1].split("async function finishWorkout()", 1)[0]
require(save_block.find("persistPendingSet()") < save_block.find('api("save_set"') < save_block.find("clearPendingSet()"),
        "Pending set retry key must be persisted before the request and cleared only after server acknowledgement.")
require("function persistPendingSet()" in APP and "if(!pendingSet)return false;" in APP
        and "return true;" in APP and "return false;" in APP,
        "Pending set persistence must report whether the idempotency key was durably stored.")
require("if(!persistPendingSet())" in save_block and "Подход не отправлен" in save_block
        and save_block.find("if(!persistPendingSet())") < save_block.find('api("save_set"'),
        "A new set must not be sent when its retry key cannot be stored locally.")
rpc_block = MIGRATION.split("create or replace function public.sasha_up_miniapp_save_set(", 1)[-1].split("create or replace function public.sasha_up_miniapp_stats(", 1)[0]
require("for update" in rpc_block and "on conflict (user_id, client_set_id) do nothing" in rpc_block,
        "Set save must serialize against session completion and deduplicate retries.")
require("if v_log_id is not null then" in rpc_block and "v_event_session_id <> p_workout_session_id" in rpc_block,
        "Set save must return an existing diary row and reject idempotency keys from another workout.")
require("v_session.workout_date, p_client_set_id, p_set_number, p_workout_session_id" in rpc_block,
        "Each saved set must retain both its retry key and parent workout session.")

require("pendingSetStorageKey(activeSession?.id)" not in APP,
        "Pending set storage must be scoped through the session restore helper.")
require("restorePendingSet(activeSession?.id)" in APP and "clearPendingSet();" in APP,
        "Pending set recovery and cleanup hooks are missing.")
require("const restTimerStorageKey = (sessionId) =>" in APP
        and "function persistRestTimer()" in APP and "function restoreRestTimer(sessionId)" in APP,
        "Workout rest timer must be stored and restored per active session.")
require("restoreRestTimer(activeSession?.id)" in APP
        and "persistRestTimer();" in APP and "localStorage.removeItem(restTimerStorageKey(activeSession.id))" in APP,
        "Rest timer must restore on bootstrap, persist on start, and clear on reset or completion.")
rest_block = APP.split("function persistRestTimer()", 1)[-1].split("function openTab(", 1)[0]
require("deadline<=Date.now()" in rest_block and "deadline>Date.now()+24*60*60*1000" in rest_block
        and "if(restDeadline)restInterval=setInterval(tickRest,250);" in rest_block,
        "Rest timer recovery must discard expired or invalid deadlines and resume only remaining time.")
require("Найден неподтверждённый подход" in APP and "Повторить сохранение" in APP,
        "Restored pending set must be clearly surfaced in the workout UI.")
require('$("exercise").value=p.exercise' in APP and '$("setNumber").value=p.set_number' in APP,
        "Pending set form values must be restored before retry.")
require("already_finished:true" in API and "confirmed?.[0]?.finished_at" in API,
        "Workout completion retries must be idempotent after a lost response.")

require("Workout finished, but dashboard refresh failed" in APP and "Тренировка завершена и сохранена" in APP,
        "Workout completion must remain successful when dashboard refresh fails.")
finish_block = APP.split("async function finishWorkout()", 1)[-1].split("function startRest(", 1)[0]
require("let finishingWorkout = false;" in APP and "if(!activeSession||finishingWorkout)return;" in finish_block,
        "Workout completion must reject overlapping confirmation and API requests.")
require("finishingWorkout=true;" in finish_block and "finishingWorkout=false;" in finish_block
        and "if(button?.isConnected)" in finish_block,
        "Workout completion lock must always release without touching a replaced button.")
require("if(!confirmed)return;" in finish_block and "finally{" in finish_block,
        "Cancelling workout completion must release the lock and restore the action button.")
require('document.addEventListener("visibilitychange"' in APP and "syncVisibleWorkoutTimers" in APP,
        "Workout timers must resynchronize when the Mini App returns to the foreground.")
require('window.addEventListener("pageshow",syncVisibleWorkoutTimers)' in APP,
        "Workout timers must resynchronize after a page is restored from the back-forward cache.")
history_block = APP.split("async function loadHistory(){", 1)[-1].split("async function loadPrograms(){", 1)[0]
require("workout_date" in history_block and ".sort(" in history_block,
        "Diary sessions must be ordered newest-first with invalid dates kept stable.")
require('item.setAttribute("aria-pressed",String(selected))' in history_block,
        "Diary period filters must expose their selected state to assistive technology.")
require('id="retryHistory"' in history_block and 'addEventListener("click",loadHistory)' in history_block,
        "Diary loading errors must offer an in-place retry action.")
require('aria-label="Период дневника"' in APP and 'aria-live="polite"' in APP,
        "Diary filters and updated session list must have accessible labels and announcements.")
require('.filter-chip{min-height:42px' in VISUAL_CSS and '.filter-chip[aria-pressed="true"]' in VISUAL_CSS,
        "Diary filter controls must have mobile-sized tap targets and a clear selected state.")
require("history-volume-track" in APP and "maxVolume" in APP,
        "Weekly training volume comparison is missing.")
require('class="progress-week-bar" role="img" aria-label="Неделя с ' in APP
        and "' тренировок, объём '+volume+' килограммов"' in APP,
        "Weekly progress chart bars must expose their week, workout count, and volume to assistive technology.")
require(".history-volume-track" in CSS and ".history-trend-legend" in CSS,
        "Weekly volume chart legend or bar styling is missing.")

if errors:
    print("SASHA UP Mini App checks: FAIL")
    for error in errors:
        print(" - " + error)
    sys.exit(1)

print("SASHA UP Mini App checks: PASS")
print(f" - {len(client_actions)} client API actions match server handlers")
print(f" - {len(element_refs)} referenced DOM IDs are declared")
print(" - Telegram auth, account mapping, server secrets, migration, mobile layout, and accessibility contracts checked")
