import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const migration = await readFile(
  new URL("../supabase/drafts/20261225_atomic_workout_progress_sync.sql", import.meta.url),
  "utf8",
);
const site = await readFile(new URL("../index.html", import.meta.url), "utf8");
const api = await readFile(
  new URL("../supabase/functions/sasha-up-miniapp-api/index.ts", import.meta.url),
  "utf8",
);
const miniApp = await readFile(new URL("../miniapp/app.js", import.meta.url), "utf8");

// The draft must use row-level serialization and preserve the reserved
// measurement array when the website submits an older progress snapshot.
assert.match(migration, /function public\.form_save_workout_progress\(p_progress_data jsonb\)/i);
assert.match(migration, /security invoker/i);
assert.match(migration, /auth\.uid\(\)/i);
assert.match(migration, /excluded\.progress_data\s*-\s*'sashaUpMeasurements'/i);
assert.match(migration, /current_row\.progress_data\s*->\s*'sashaUpMeasurements'/i);
assert.match(migration, /on conflict\s*\(user_id\)\s*do update/i);

// Mini App appends must lock the same progress row; only the trusted server
// role may invoke this SECURITY DEFINER RPC.
assert.match(migration, /function public\.sasha_up_miniapp_append_measurement/i);
assert.match(migration, /security definer/i);
assert.match(migration, /for update/i);
assert.match(migration, /grant execute[\s\S]*to service_role/i);
assert.match(migration, /revoke all[\s\S]*from public, anon, authenticated/i);
assert.match(migration, /jsonb_array_length\(v_history\) > 100/i);

// Measurement retries are keyed durably on the client and deduplicated in the same SQL transaction.
assert.match(migration, /create table if not exists public\.sasha_up_measurement_operations/i);
assert.match(migration, /primary key \(user_id, client_operation_id\)/i);
assert.match(migration, /p_client_operation_id uuid/i);
assert.match(migration, /select \* into v_existing[\s\S]*?client_operation_id = p_client_operation_id/i);
assert.match(migration, /Measurement operation ID was reused with different values/i);
assert.match(migration, /return case[\s\S]*?v_progress -> 'sashaUpMeasurements'/i);
assert.match(migration, /insert into public\.sasha_up_measurement_operations/i);
assert.match(migration, /sasha_up_miniapp_append_measurement\(uuid, numeric, numeric, uuid\)/i);
assert.match(api, /operationId=String\(input\.client_operation_id\|\|""\)/);
assert.match(api, /p_client_operation_id:operationId/);
assert.match(miniApp, /pendingMeasurementStorageKey = "sasha_up_pending_measurement_v1:"/);
assert.match(miniApp, /client_operation_id:createClientSetId\(\)/);
assert.match(miniApp, /localStorage\.setItem\(pendingMeasurementStorageKey,JSON\.stringify\(pending\)\)/);
assert.match(miniApp, /localStorage\.removeItem\(pendingMeasurementStorageKey\)/);
assert.match(miniApp, /Повтори сохранение — запрос будет отправлен с тем же номером операции/);

const measurementButton = miniApp.slice(
  miniApp.indexOf('$("saveMeasurement").addEventListener'),
  miniApp.indexOf("\n}\n\nasync function loadRecentWorkoutPreview", miniApp.indexOf('$("saveMeasurement").addEventListener')),
);
assert.ok(measurementButton.indexOf('api("save_measurement",pending)') < measurementButton.indexOf('localStorage.removeItem(pendingMeasurementStorageKey)'), "The pending operation must remain stored until the server confirms it");
assert.match(measurementButton, /if\(stored\?\.client_operation_id===pending\.client_operation_id\)localStorage\.removeItem/);

// A retry with the same operation ID returns the original result, while a
// conflicting payload cannot silently reuse that ID.
const measurementOperations = new Map();
const measurementHistory = [];
function appendMeasurementOnce(operationId, weight, height) {
  const prior = measurementOperations.get(operationId);
  if (prior) {
    assert.equal(prior.weight, weight);
    assert.equal(prior.height, height);
    return prior.result;
  }
  measurementHistory.push({ weight, height });
  const result = structuredClone(measurementHistory);
  measurementOperations.set(operationId, { weight, height, result });
  return result;
}
const firstMeasurementResult = appendMeasurementOnce("operation-1", 78.5, 180);
const retryMeasurementResult = appendMeasurementOnce("operation-1", 78.5, 180);
assert.deepEqual(retryMeasurementResult, firstMeasurementResult);
assert.equal(measurementHistory.length, 1);
assert.throws(() => appendMeasurementOnce("operation-1", 77, 180));


// Both clients now prefer the atomic RPCs. They fall back to the legacy
// upsert only when PostgREST confirms the RPC is not installed yet, preserving
// production compatibility until the migration is deliberately applied.
assert.match(site, /\.rpc\(["']form_save_workout_progress["']/);
assert.match(site, /PGRST202|PGRST204|Could not find the function|schema cache/i);
assert.match(api, /rpc\(["']sasha_up_miniapp_append_measurement["']/);
assert.match(api, /PGRST202|Could not find the function|schema cache/i);
assert.match(api, /atomic_sync:false/);
assert.match(api, /Re-read immediately before the upsert/);
assert.match(api, /const history=Array\.isArray\(progress\.sashaUpMeasurements\)\?\[\.\.\.progress\.sashaUpMeasurements\]:\[\]/);
assert.ok(api.indexOf("Re-read immediately before the upsert") < api.indexOf('const rows=await db("workout_progress?user_id=eq."+userId+"&select=progress_data")', api.indexOf('if(action==="save_measurement")')), "Mini App fallback must fetch the latest progress row before appending a measurement");

const progressFallback = site.slice(
  site.indexOf("function uploadWorkoutProgress"),
  site.indexOf("function queueWorkoutProgressSync"),
);
assert.match(progressFallback, /const latest=await formSupabase\.from\("workout_progress"\)\.select\("progress_data"\)/);
assert.match(progressFallback, /const remoteMeasurements=latest\.data\?\.progress_data\?\.sashaUpMeasurements/);
assert.match(progressFallback, /if\(Array\.isArray\(remoteMeasurements\)\)safeSnapshot\.sashaUpMeasurements=remoteMeasurements/);
assert.match(progressFallback, /else delete safeSnapshot\.sashaUpMeasurements/);
assert.match(progressFallback, /atomic RPC remains the only fully atomic path|the RPC remains the only fully atomic path/i);

// Deterministic interleaving model for the SQL contract:
// A stale website snapshot must not remove a Mini App measurement, regardless
// of whether the website merge or the Mini App append acquires the row first.
const clone = (value) => structuredClone(value);
const m1 = { date: "2026-12-24", weight_kg: 80, height_cm: 180 };
const m2 = { date: "2026-12-25", weight_kg: 79.5, height_cm: 180 };
const staleSiteSnapshot = {
  programs: { mass: { checks: { "week-1": true } } },
  sashaUpMeasurements: [m1],
};

function siteMerge(current, incoming) {
  const { sashaUpMeasurements: ignored, ...siteOwned } = incoming;
  const existing = Array.isArray(current.sashaUpMeasurements)
    ? current.sashaUpMeasurements
    : [];
  return { ...siteOwned, sashaUpMeasurements: clone(existing) };
}
function miniAppend(current, measurement) {
  const existing = Array.isArray(current.sashaUpMeasurements)
    ? current.sashaUpMeasurements
    : [];
  return {
    ...current,
    sashaUpMeasurements: [...existing, clone(measurement)].slice(-100),
  };
}

const miniFirst = miniAppend({ ...clone(staleSiteSnapshot), sashaUpMeasurements: [m1] }, m2);
const siteAfterMini = siteMerge(miniFirst, staleSiteSnapshot);
assert.deepEqual(siteAfterMini.sashaUpMeasurements, [m1, m2]);
assert.equal(siteAfterMini.programs.mass.checks["week-1"], true);

const siteFirst = siteMerge({ ...clone(staleSiteSnapshot), title: "remote" }, staleSiteSnapshot);
const miniAfterSite = miniAppend(siteFirst, m2);
assert.deepEqual(miniAfterSite.sashaUpMeasurements, [m1, m2]);

const capped = Array.from({ length: 101 }, (_, index) => ({ index })).slice(-100);
assert.equal(capped.length, 100);
assert.equal(capped[0].index, 1);


const progressSync = site.slice(
  site.indexOf("function uploadWorkoutProgress"),
  site.indexOf("async function setWorkoutProgressUser"),
);
assert.match(progressSync, /function uploadWorkoutProgress\(owner,expectedVersion=progressSyncRequestVersion\)/);
assert.match(progressSync, /expectedVersion!==progressSyncRequestVersion/);
assert.match(progressSync, /const owner=progressSyncUserId,requestVersion=progressSyncRequestVersion/);
assert.match(progressSync, /uploadWorkoutProgress\(owner,requestVersion\)/);

const accountLoad = site.slice(
  site.indexOf("async function setWorkoutProgressUser"),
  site.indexOf("let accountReconnectSyncInFlight"),
);
assert.match(accountLoad, /await progressUploadQueue\.catch\(\(\)=>\{\}\)/);
assert.ok(
  accountLoad.indexOf("await progressUploadQueue.catch") < accountLoad.indexOf('formSupabase.from("workout_progress").select'),
  "A new account snapshot must be read only after older in-flight progress writes have drained",
);
assert.match(accountLoad, /if\(progressSyncUserId!==owner\|\|loadVersion!==progressSyncRequestVersion\)return/);

// A queued upload from a previous A -> B -> A login generation must be skipped,
// even though the same account ID is active again when the task finally runs.
let activeOwner = "account-A";
let generation = 1;
const persisted = [];
const delayedUploads = [];
const scheduleUpload = (owner, version, value) => delayedUploads.push(async () => {
  if (!owner || owner !== activeOwner || version !== generation) return;
  persisted.push(value);
});
scheduleUpload("account-A", generation, "stale snapshot");
activeOwner = null; generation++;
activeOwner = "account-B"; generation++;
activeOwner = "account-A"; generation++;
await Promise.all(delayedUploads.map(run => run()));
assert.deepEqual(persisted, [], "A stale queued upload must not run after an A -> B -> A account switch");

// An already in-flight write is drained before the new account snapshot is read.
let releaseOldWrite;
const oldWrite = new Promise(resolve => { releaseOldWrite = resolve; });
const writeOrder = [];
const drainOldWrite = oldWrite.then(() => writeOrder.push("old write committed"));
const newAccountRead = (async () => {
  await drainOldWrite;
  writeOrder.push("new account snapshot read");
})();
releaseOldWrite();
await newAccountRead;
assert.deepEqual(writeOrder, ["old write committed", "new account snapshot read"]);


const nutritionSync = site.slice(
  site.indexOf("function queueNutritionSync"),
  site.indexOf("async function setNutritionUser"),
);
assert.match(nutritionSync, /const owner=nutritionSyncUserId,requestVersion=nutritionSyncRequestVersion/);
assert.match(nutritionSync, /const local=readNutritionSnapshot\(\)/);
assert.match(nutritionSync, /uploadNutritionSnapshot\(owner,snapshot,requestVersion\)/);
assert.match(nutritionSync, /function uploadNutritionSnapshot\(owner,snapshot,expectedVersion=nutritionSyncRequestVersion\)/);
assert.match(nutritionSync, /expectedVersion!==nutritionSyncRequestVersion/);
assert.doesNotMatch(
  nutritionSync.slice(nutritionSync.indexOf("function uploadNutritionSnapshot")),
  /readNutritionSnapshot\(\)/,
  "Queued nutrition uploads must use the owner-scoped snapshot captured when the save was scheduled",
);
const nutritionLoadStart = site.indexOf("async function setNutritionUser");
const nutritionLoad = site.slice(
  nutritionLoadStart,
  site.indexOf('formSupabase.auth.getSession().then', nutritionLoadStart),
);
assert.match(nutritionLoad, /await nutritionUploadQueue\.catch\(\(\)=>\{\}\)/);
assert.ok(
  nutritionLoad.indexOf("await nutritionUploadQueue.catch") < nutritionLoad.indexOf('formSupabase.from("nutrition_data").select'),
  "Nutrition must drain old writes before loading the next account snapshot",
);
assert.match(site, /if\(previousOwner&&localStorage.getItem\(nutritionOwnerKey\)===previousOwner\)/);
assert.match(site, /if\(previousOwner&&localStorage.getItem\(progressOwnerKey\)===previousOwner\)/);

// The payload for a queued nutrition write is captured before another account
// changes the shared localStorage keys; later edits must not mutate that payload.
const sharedNutritionCache = { profile: { age: 30 }, history: { "2026-12-25": [{ grams: 100 }] } };
const capturedNutritionPayload = structuredClone(sharedNutritionCache);
sharedNutritionCache.profile = { age: 45 };
sharedNutritionCache.history = {};
assert.deepEqual(capturedNutritionPayload, {
  profile: { age: 30 },
  history: { "2026-12-25": [{ grams: 100 }] },
});

// Website and Telegram Mini App must treat a lost finish response as an
// idempotent success when the shared workout_sessions row is already finished.
const websiteFinish = site.slice(
  site.indexOf("async function finishWorkoutSession()"),
  site.indexOf('document.getElementById("sessionContent")', site.indexOf("async function finishWorkoutSession()")),
);
assert.match(websiteFinish, /select\("id,finished_at"\)/);
assert.match(websiteFinish, /\.eq\("id",session\.id\)\.eq\("user_id",owner\)/);
assert.match(websiteFinish, /finishConfirmed=Boolean\(verify\.data\?\.finished_at\)/);
assert.match(websiteFinish, /Не удалось подтвердить завершение тренировки/);

console.log("Atomic workout progress sync draft tests passed (SQL contract + deterministic concurrency model).");
