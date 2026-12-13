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

# Signature visual identity contracts.
require('class="hero-emblem"' in HTML and 'class="workout-art"' in HTML,
        "SASHA UP signature artwork is missing from the Mini App.")
require(".hero-emblem svg" in CSS and ".workout-art svg" in CSS,
        "Signature artwork styling is missing.")
require("@keyframes suEmblemFloat" in CSS,
        "Signature artwork animation is missing.")
require("@media(max-width:390px)" in CSS and "prefers-reduced-motion:reduce" in CSS,
        "Signature artwork must adapt to small screens and reduced-motion preferences.")

require('class="progress-showcase"' in HTML and 'class="progress-orbit"' in HTML,
        "Premium progress showcase markup is missing.")
require(".progress-showcase-head" in CSS and ".progress-orbit svg" in CSS,
        "Progress showcase visual styling is missing.")
require(".welcome:before" in CSS and ".workout-card:before" in CSS,
        "Layered hero and workout card surfaces are missing.")
require("#tabPanel{position:relative" in CSS and ".exercise-library-card details summary:after" in CSS,
        "Premium exercise library and tab panel styling is missing.")
require(".history-summary>div:after" in CSS and ".history-session[open]" in CSS,
        "Premium diary summary styling is missing.")
require(".profile-form select" in CSS and ".builder-create" in CSS,
        "Premium profile and workout builder styling is missing.")
require('#activeWorkout .exercise-form:before' in CSS and '#activeWorkout #saveSet' in CSS,
        "Focused active-workout form and save action styling are missing.")
require('#activeWorkout .rest-card:after' in CSS and '#activeWorkout .set-row>b' in CSS,
        "Active-workout rest timer and saved-set styling are missing.")
require('@media(max-width:350px)' in CSS and '#activeWorkout #finishWorkout' in CSS,
        "Active-workout compact mobile and finish-action styling are missing.")
require("function renderMuscleMap(group)" in APP and "Вид сзади · основные мышцы" in APP and "Кардионагрузка" in APP,
        "Exercise anatomy map front/back and cardio variants are missing.")
require(".muscle-map-wrap.is-back" in CSS and ".muscle-map-wrap.is-cardio" in CSS and ".cardio-pulse" in CSS,
        "Exercise anatomy diagram visual variants are missing.")
require("function renderMotionGuide(item)" in APP and "Исходное" in APP and "Движение" in APP and "Завершение" in APP and "overhead:[" in APP and "pushup:[" in APP and "bike:[" in APP,
        "Three-stage exercise movement guide is missing.")
require("renderMotionGuide(item)" in APP and "Схема условная" in APP,
        "Exercise movement guide is not rendered or lacks a schematic disclaimer.")
require(".exercise-motion-guide" in CSS and ".motion-guide-steps" in CSS and ".guide-arrow" in CSS,
        "Three-stage exercise movement guide styling is missing.")
if errors:
    print("SASHA UP Mini App checks: FAIL")
    for error in errors:
        print(" - " + error)
    sys.exit(1)

print("SASHA UP Mini App checks: PASS")
print(f" - {len(client_actions)} client API actions match server handlers")
print(f" - {len(element_refs)} referenced DOM IDs are declared")
print(" - Telegram auth, account mapping, server secrets, migration, mobile layout, and accessibility contracts checked")
