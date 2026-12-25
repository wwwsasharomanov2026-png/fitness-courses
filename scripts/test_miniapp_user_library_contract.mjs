import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const api = readFileSync("supabase/functions/sasha-up-miniapp-api/index.ts", "utf8");
const app = readFileSync("miniapp/app.js", "utf8");
const migration = readFileSync("supabase/drafts/20261225_sasha_up_user_library.sql", "utf8");

for (const action of ["save_user_library"]) {
  assert.ok(api.includes(`action==="${action}"`), `Missing API action: ${action}`);
}
assert.ok(api.includes("function sanitizeUserLibrary"), "Server-side library validation is required");
assert.ok(api.includes("rawPlans.length > 50"), "Plan count must be capped");
assert.ok(api.includes("plan.exercises.length > 25"), "Exercise count per plan must be capped");
assert.ok(api.includes("exerciseName.length > 120"), "Exercise names must be capped");
assert.ok(api.includes("reps.length > 20"), "Repetition labels must be capped");
assert.ok(api.includes("rawFavorites.length > 100"), "Favorite count must be capped");
assert.ok(api.includes("encoder.encode(JSON.stringify(result)).length > 100000"), "Serialized library size must be capped");
assert.ok(api.includes("user_id:userId,...library"), "Server must derive the account ID from Telegram linking, not the client");
assert.ok(api.includes("optionalUserLibrary(userId)"), "Bootstrap must tolerate an unapplied draft migration");
assert.ok(api.includes("library_available:Array.isArray(libraryRows)"), "API must expose whether cloud storage is available");

assert.ok(app.includes("async function initializeUserLibrary(remote={},available=false)"), "Local-to-cloud migration initializer is missing");
assert.ok(app.includes("cloudLibraryReady=available"), "Cloud writes must stay disabled until storage exists");
assert.ok(app.includes("new Map()"), "Plan merge must deduplicate by stable plan ID");
assert.ok(app.includes('const hasCloudBaseline=localStorage.getItem(CLOUD_LIBRARY_SYNCED_KEY)==="1"'), "The first cloud sync must be distinguished from later authoritative loads");
assert.ok(app.includes("[...readFavoriteExercises(),...remoteFavorites]"), "First-time migration must merge local and cloud favorites");
assert.ok(app.includes("if(wasCloudReady&&!synced)"), "Failed cloud edits must roll back rather than create stale local state");
assert.ok(app.includes('api("save_user_library"'), "Mini App must write updates to the account cloud library");
assert.ok(app.includes("localStorage.setItem(CUSTOM_PLANS_KEY"), "Local plans must remain as a fallback");
assert.ok(app.includes("localStorage.setItem(FAVORITE_EXERCISES_KEY"), "Local favorites must remain as a fallback");
assert.ok(app.includes("async function scopeLocalLibraryToAccount(telegramUserId)"), "Local library must be scoped to the validated Telegram account");
assert.ok(app.includes('LEGACY_CUSTOM_PLANS_KEY+":"+accountId'), "Plan storage must use an account-specific key");
assert.ok(app.includes('LEGACY_FAVORITE_EXERCISES_KEY+":"+accountId'), "Favorite storage must use an account-specific key");
assert.ok(app.includes('"sasha_up_user_library_legacy_claimed_v1"'), "Legacy local data must only be claimable once on a shared browser");
assert.ok(app.includes("localStorage.removeItem(LEGACY_CUSTOM_PLANS_KEY)"), "Legacy plans must be removed after an accepted account-scoped migration");
assert.ok(app.includes("localStorage.removeItem(LEGACY_FAVORITE_EXERCISES_KEY)"), "Legacy favorites must be removed after an accepted account-scoped migration");
assert.ok(app.includes("await scopeLocalLibraryToAccount(user.id)"), "Account scoping must happen before library bootstrap");
assert.ok(app.includes('$("builderName").maxLength=60'), "Plan names must fit the server validation limit");
assert.ok(app.includes("builderDraft.length>=25"), "Builder must enforce the server exercise limit");
assert.ok(app.includes("plans.length>=50"), "Builder must enforce the server plan limit");

assert.ok(migration.includes("create table if not exists public.sasha_up_user_library"), "Cloud library table draft is missing");
assert.ok(migration.includes("references auth.users(id) on delete cascade"), "Cloud library rows must be account-owned");
assert.ok(migration.includes("enable row level security"), "Cloud library RLS must be enabled");
assert.ok(migration.includes("revoke all on table public.sasha_up_user_library from public, anon, authenticated"), "Browser roles must not access the table directly");
assert.ok(migration.includes("grant select, insert, update, delete on table public.sasha_up_user_library to service_role"), "Only server role should receive table privileges");
assert.ok(migration.includes("jsonb_array_length(custom_workout_plans) <= 50"), "Database must cap saved plan count");
assert.ok(migration.includes("jsonb_array_length(favorite_exercises) <= 100"), "Database must cap favorite count");

console.log("Mini App cloud user-library contract checks passed.");
