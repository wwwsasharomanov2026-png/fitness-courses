import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const api = readFileSync("supabase/functions/sasha-up-miniapp-api/index.ts", "utf8");
const migration = readFileSync("supabase/migrations/20261213165411_sasha_up_miniapp_foundation.sql", "utf8");
const historyMigration = readFileSync("supabase/migrations/20261225120000_miniapp_history_legacy_records.sql", "utf8");
const deletionDraft = readFileSync("supabase/drafts/20261225_workout_set_deletion_tombstones.sql", "utf8");
const app = readFileSync("miniapp/app.js", "utf8");

const requiredActions = [
  "bootstrap", "start_workout", "save_set", "delete_set", "finish_workout",
  "exercise_history", "history", "programs", "program_detail",
  "save_profile", "save_measurement", "get_notifications", "save_notifications"
];

for (const action of requiredActions) {
  assert.ok(api.includes(`action==="${action}"`), `Missing API action: ${action}`);
}

const saveSetApiFlow = api.slice(api.indexOf('if(action==="save_set")'), api.indexOf('if(action==="finish_workout")'));
assert.ok(saveSetApiFlow.includes("const saved=await rpc(\"sasha_up_miniapp_save_set\""), "Set must be committed before refreshing the session list");
assert.ok(saveSetApiFlow.includes('saved?.status==="conflict"'), "Conflicting set ID must not be reported as saved");
assert.ok(saveSetApiFlow.includes("const deleted=saved?.deleted===true"), "Tombstoned retries must be distinguished from saved sets");
assert.ok(saveSetApiFlow.includes("set:deleted?null:saved"), "Deleted sets cannot be returned as present");
assert.ok(saveSetApiFlow.includes("set confirmation unavailable"), "Post-commit list failure must be explicitly retryable");

assert.ok(api.includes('Deno.env.get("TELEGRAM_BOT_TOKEN")'), "Bot token must come from server environment");
assert.ok(api.includes('Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")'), "Service key must come from server environment");
assert.ok(historyMigration.includes("limit 50"), "Mini App history must be bounded to the latest 50 records");
assert.ok(historyMigration.includes("'legacy', true"), "Mini App history must label reconstructed legacy diary entries");
assert.ok(historyMigration.includes("l.workout_session_id is null"), "Legacy reconstruction must exclude logs already attached to formal workout sessions");
assert.ok(historyMigration.includes("coalesce(l.session_id::text, l.id::text)"), "Legacy entries must group by stable session id or fall back to their own row id");
assert.ok(historyMigration.includes("grant execute on function public.sasha_up_miniapp_history(uuid) to service_role"), "History RPC must remain service-role-only");
assert.ok(deletionDraft.includes("add column deleted_at timestamptz"), "Set deletion must leave a durable tombstone for retries");
assert.ok(deletionDraft.includes("before delete on public.workout_logs"), "Website and Mini App deletes must both tombstone linked Mini App set events");
assert.ok(deletionDraft.includes("where workout_log_id=old.id and user_id=old.user_id"), "Exact linked event and owner must be checked");
assert.ok(deletionDraft.includes("v_event.deleted_at is not null"), "A retry must return deleted rather than resurrect a set");
assert.ok(deletionDraft.includes("sasha_up_miniapp_set_deletions"), "Non-Mini-created sets need deletion receipts too");
assert.ok(deletionDraft.includes("grant execute on function public.sasha_up_miniapp_save_set(uuid,uuid,uuid,text,integer,integer,numeric) to service_role"), "Save RPC must remain service-role-only");
assert.ok(deletionDraft.includes("grant execute on function public.sasha_up_miniapp_delete_set(uuid,uuid,uuid) to service_role"), "Deletion RPC must remain service-role-only");
assert.ok(deletionDraft.includes("where id=p_workout_session_id and user_id=p_user_id for update"), "Save/delete and session completion must serialize by owned session");
assert.ok(app.includes("historyCache.filter(item=>item.legacy!==true).length"), "Legacy diary entries must not count as completed-session achievements");
assert.ok(app.includes('x.legacy?"Старая запись · ":""'), "Legacy diary entries must be visibly distinguished in the recent history preview");
assert.ok(app.includes('sessions.length+\'</strong><small>занятий и записей</small>'), "Full history summary must not label legacy diary entries as completed workouts");
assert.ok(app.includes('(x.legacy?"Старая запись · ":"")+formatHistoryDate(x.workout_date)'), "Full history rows must visibly distinguish legacy records");
assert.ok(api.includes('"WebAppData"'), "Telegram initData HMAC validation is missing");
assert.ok(api.includes('params.get("auth_date")'), "Telegram auth_date validation is missing");
assert.ok(api.includes("Date.now()/1000-authDate>86400"), "Telegram initData age limit is missing");
assert.ok(api.includes("requireAccount(Number(telegramUser.id))"), "Telegram account linking must be checked before actions");
assert.ok(api.includes('status=eq.paid&archived_at=is.null'), "Program content must be gated by a paid, non-archived order");
assert.ok(api.includes('user_id=eq."+userId'), "Database reads/writes must be scoped to the linked account");
assert.ok(api.includes('if(!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(sessionId))throw new Error("Некорректная тренировка.'), "Finish workout validates the session UUID");
const deleteSetApiFlow = api.slice(api.indexOf('if(action==="delete_set")'), api.indexOf('if(action==="finish_workout")'));
assert.ok(deleteSetApiFlow.includes('rpc("sasha_up_miniapp_delete_set",{p_user_id:userId,p_workout_session_id:sessionId,p_workout_log_id:setId})'), "Deletion must use the owner-scoped atomic RPC");
assert.ok(deleteSetApiFlow.includes('deleted?.status==="finished"'), "Completed workouts cannot be deleted from Mini App");
assert.ok(deleteSetApiFlow.includes('already_deleted'), "Deletion retry must be idempotent");
assert.ok(app.includes('api("delete_set",{session_id:operation.sessionId,set_id:setId})'), "Client must use the captured session for deletion");
assert.ok(app.includes("data.deleted===true"), "Client must not present tombstones as saved sets");
assert.ok(app.includes('data-delete-set="'), "Mini App must render delete controls for saved active-session sets");
assert.ok(app.includes("async function deleteSet(setId,button)"), "Mini App must confirm and handle set deletion");
const finishApiFlow = api.slice(api.indexOf('if(action==="finish_workout")'), api.indexOf('if(action==="exercise_history")'));
assert.ok(finishApiFlow.includes("if(rows[0].finished_at)return json({ok:true,already_finished:true})"), "A retry after a lost finish response must recognize an already completed session");
assert.ok(finishApiFlow.includes("const verified=await db(\"workout_sessions?id=eq.\"+sessionId+\"&user_id=eq.\"+userId+\"&select=id,finished_at&limit=1\")"), "A concurrent completion race must verify persisted completion before reporting failure");
assert.ok(finishApiFlow.includes("if(verified?.[0]?.finished_at)return json({ok:true,already_finished:true})"), "A concurrent successful completion must be treated as idempotent success");

// Purchased programs must remain usable after an admin unpublishes them.
// Unpaid users must not gain access to unpublished program content or workouts.
assert.ok(api.includes('programs?slug=eq."+slug+"&select=id,title,is_published&limit=1'), "Workout start must look up a purchased program even after it is unpublished");
assert.ok(api.includes('programs?slug=eq."+slug+"&select=id,slug,title,description,price,currency,is_published&limit=1'), "Program detail must resolve unpublished programs before checking ownership");
assert.ok(api.includes('if(!program.is_published&&!owned)throw new Error("Программа недоступна.")'), "Unpublished programs must remain hidden from users without a paid order");
assert.ok(api.includes('const ownedIds=[...new Set((orders||[]).map((x:any)=>String(x.program_id))'), "Program catalog must derive owned programs from paid orders");
assert.ok(api.includes('programs?id=in.("+ownedIds.join(",")+")&select=id,slug,title,description,price,currency,created_at'), "Program catalog must load purchased programs even when they are unpublished");
assert.ok(api.includes('owned:owned.has(p.id)'), "Program catalog must mark ownership using paid orders");
assert.ok(api.includes("32768"), "Request body size limit is missing");
assert.ok(api.includes('rpc("sasha_up_miniapp_append_measurement"'), "Mini App measurements must prefer the atomic append RPC");
assert.ok(api.includes("atomic_sync:true"), "Measurement API confirms the atomic append");
assert.ok(api.includes("Database error: measurement save not confirmed"), "Missing or failing atomic RPC must fail closed");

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
assert.ok(migration.includes("create unique index if not exists workout_sessions_one_active_per_user_idx"), "Database must prevent concurrent active workout sessions for one account");
assert.ok(migration.includes("set search_path = public, pg_temp"), "SECURITY DEFINER functions must pin search_path");
const bootstrapFlow = app.slice(app.indexOf("async function bootstrap"), app.indexOf("function populateProgramPicker"));
assert.ok(bootstrapFlow.includes('api("programs").catch(error=>{'), "A program catalog outage must not block recovery of an active workout");
assert.ok(bootstrapFlow.includes("return {programs:[]};"), "The Mini App must fall back to an empty catalog while keeping diary access");
const startWorkoutFlow = app.slice(app.indexOf("async function startWorkout"), app.indexOf("async function loadExerciseHistory"));
assert.ok(startWorkoutFlow.includes('const latest = await api("bootstrap",{library_client_version:2,set_client_version:2})'), "A failed workout start must refresh the shared session before leaving the Mini App stale");
assert.ok(startWorkoutFlow.includes("activeSession = latest.active_session"), "Mini App must adopt the session started by the website or another client");
assert.ok(startWorkoutFlow.includes("savedSets = latest.active_sets || []"), "Recovered sessions must restore their already saved sets");
assert.ok(startWorkoutFlow.includes("restorePendingSetForSession()"), "Recovered sessions must restore any pending idempotent set retry");
assert.match(app, /if\(!\/\^\\d\+\$\/\.test\(String\(telegramUserId\|\|""\)\)\)/, "Telegram account scoping must accept numeric Telegram user IDs");
assert.ok(app.includes('"authorization": "tma " + initData'), "Mini App must send Telegram initData, not a client database key");
assert.ok(app.includes("client_set_id:createClientSetId()"), "Set saves must use a stable retry ID");
assert.ok(app.includes('sasha_up_pending_set_v1:'), "Pending set retries must be scoped to the Telegram account in local storage");
assert.ok(app.includes("function persistPendingSet()"), "Pending set requests must be persisted before the network call");
assert.ok(app.includes("function restorePendingSetForSession()"), "Pending set requests must be restored after reopening the Mini App");
assert.ok(app.includes("pendingSet={client_set_id:candidate.client_set_id,payload}"), "Restored pending sets must reuse the original idempotency key");
assert.ok(app.indexOf("restorePendingSetForSession();", app.indexOf("async function bootstrap")) > app.indexOf("await restorePlannedWorkout()", app.indexOf("async function bootstrap")), "Pending set inputs must be restored after planned workout fields");
assert.ok(app.includes("pendingSet=null;persistPendingSet();"), "Confirmed set saves must clear the persisted retry request");
const finishFlow = app.slice(app.indexOf("async function finishWorkout"), app.indexOf("function startRest", app.indexOf("async function finishWorkout")));
assert.ok(finishFlow.includes('await api("finish_workout"'), "Client must confirm workout completion with the API");
assert.ok(finishFlow.includes('console.warn("Workout finished; statistics refresh deferred:"'), "A failed statistics refresh must not report a successfully finished workout as failed");
assert.ok(finishFlow.indexOf('await api("finish_workout"') < finishFlow.indexOf('await api("bootstrap")'), "Statistics refresh must happen only after completion is confirmed");

console.log("Mini App API security and database contract checks passed.");
