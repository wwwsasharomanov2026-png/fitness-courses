import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const api = readFileSync("supabase/functions/sasha-up-miniapp-api/index.ts", "utf8");
const migration = readFileSync("supabase/migrations/20261213165411_sasha_up_miniapp_foundation.sql", "utf8");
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
assert.ok(api.includes('rpc("sasha_up_miniapp_append_measurement"'), "Mini App measurements must prefer the atomic append RPC");
assert.ok(api.includes("atomic_sync:false"), "Legacy measurement fallback must be explicitly identified");
assert.ok(api.includes("PGRST202|Could not find the function|schema cache"), "Measurement fallback must only activate when the atomic RPC is missing");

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

console.log("Mini App API security and database contract checks passed.");
