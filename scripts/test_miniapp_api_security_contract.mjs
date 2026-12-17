import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const api = readFileSync("supabase/functions/sasha-up-miniapp-api/index.ts", "utf8");
const migration = readFileSync("supabase/migrations/202612130001_sasha_up_miniapp.sql", "utf8");
const app = readFileSync("miniapp/app.js", "utf8");

const requiredActions = [
  "bootstrap", "start_workout", "save_set", "finish_workout",
  "exercise_history", "history", "programs", "program_detail",
  "save_profile", "save_measurement", "get_notifications", "save_notifications"
];

for (const action of requiredActions) {
  assert.ok(api.includes(`action==="${action}"`), `Missing API action: ${action}`);
}

assert.ok(api.includes('Deno.env.get("TELEGRAM_BOT_TOKEN")'), "Bot token must come from server environment");
assert.ok(api.includes('Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")'), "Service key must come from server environment");
assert.ok(api.includes('"WebAppData"'), "Telegram initData HMAC validation is missing");
assert.ok(api.includes('params.get("auth_date")'), "Telegram auth_date validation is missing");
assert.ok(api.includes("Date.now()/1000-authDate>86400"), "Telegram initData age limit is missing");
assert.ok(api.includes("requireAccount(Number(telegramUser.id))"), "Telegram account linking must be checked before actions");
assert.ok(api.includes('status=eq.paid&archived_at=is.null'), "Program content must be gated by a paid, non-archived order");
assert.ok(api.includes('user_id=eq."+userId'), "Database reads/writes must be scoped to the linked account");
assert.ok(api.includes("32768"), "Request body size limit is missing");
assert.ok(migration.includes("create unique index if not exists workout_sessions_one_active_per_user_idx")
  && migration.includes("where finished_at is null"),
  "A partial unique index must enforce one active workout per user.");
assert.ok(api.includes("activeAfterConflict") && api.includes("У тебя уже есть активная тренировка."),
  "Concurrent start conflicts must be translated into a clear active-workout message.");
assert.ok(api.includes('finished_at=is.null&select=id&limit=1'),
  "The API must check for an active session again after an insert conflict.");


for (const fn of [
  "sasha_up_miniapp_save_set",
  "sasha_up_miniapp_stats",
  "sasha_up_miniapp_history"
]) {
  assert.ok(migration.includes(`function public.${fn}(`), `Migration is missing RPC: ${fn}`);
  assert.ok(migration.includes(`grant execute on function public.${fn}(`), `RPC is not granted to service_role: ${fn}`);
  assert.ok(migration.includes(`revoke all on function public.${fn}(`), `RPC public access is not revoked: ${fn}`);
}

assert.ok(migration.includes("enable row level security"), "New Mini App tables must enable RLS");
assert.ok(migration.includes("set search_path = public, pg_temp"), "SECURITY DEFINER functions must pin search_path");
assert.ok(app.includes('"authorization": "tma " + initData'), "Mini App must send Telegram initData, not a client database key");
assert.ok(app.includes("client_set_id:createClientSetId()"), "Set saves must use a stable retry ID");
const saveRpc = migration.slice(
  migration.indexOf("create or replace function public.sasha_up_miniapp_save_set("),
  migration.indexOf("create or replace function public.sasha_up_miniapp_stats(")
);
assert.ok(saveRpc.includes("for update"), "Set saving must lock the active workout session against concurrent finish.");
assert.ok(saveRpc.includes("on conflict (user_id, client_set_id) do nothing"),
  "Repeated set requests must resolve through the idempotency event.");
assert.ok(saveRpc.includes("if v_log_id is not null then"),
  "A retry must return the already-saved diary row instead of inserting another.");
assert.ok(saveRpc.includes("v_event_session_id <> p_workout_session_id"),
  "An idempotency key must not be reusable in a different workout.");
assert.ok(saveRpc.includes("v_session.workout_date, p_client_set_id, p_set_number, p_workout_session_id"),
  "Each set must retain its retry ID and parent workout session in the diary.");
assert.ok(api.includes('rpc("sasha_up_miniapp_save_set"') &&
  api.includes('workout_logs?user_id=eq."+userId+"&workout_session_id=eq."+sessionId'),
  "The API must save through the idempotent RPC and reload the current workout's saved sets.");

const bootstrapBody = app.slice(app.indexOf("async function bootstrap()"), app.indexOf("function populateProgramPicker()"));
assert.ok(bootstrapBody.indexOf("await restorePlannedWorkout()") < bootstrapBody.indexOf("if(pendingSet)"),
  "Pending set values must be restored after the planned exercise queue, which otherwise overwrites the form.");
const saveBody = app.slice(app.indexOf("async function saveSet()"), app.indexOf("async function finishWorkout()"));
assert.ok(saveBody.indexOf("persistPendingSet()") < saveBody.indexOf('api("save_set"'),
  "The retry key must be persisted before the network request.");
assert.ok(saveBody.indexOf('api("save_set"') < saveBody.indexOf("clearPendingSet()"),
  "The retry key must only be cleared after the server acknowledges the set.");


console.log("Mini App API security and database contract checks passed.");
