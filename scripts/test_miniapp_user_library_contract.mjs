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
assert.ok(api.includes("p_user_id:userId"), "Server must derive the account ID from Telegram linking, not the client");
assert.ok(api.includes("const account=await requireAccount(Number(telegramUser.id))"), "Every library write must be scoped through the verified Telegram account link");
assert.ok(api.includes("input.library_client_version===2 ? optionalUserLibrary(userId)"), "Bootstrap must tolerate an unapplied draft migration");
assert.ok(api.includes("library_available:Array.isArray(libraryRows)"), "API must expose whether cloud storage is available");
assert.ok(api.includes("sasha_up_save_user_library"), "Cloud saves must use the revision-checked RPC");
assert.ok(api.includes("p_expected_revision:revision"), "API must pass the expected revision to prevent concurrent overwrites");
assert.ok(api.includes("library_revision:Number(libraryRows?.[0]?.revision||0)"), "Bootstrap must return the current cloud revision");

assert.ok(app.includes("async function initializeUserLibrary(remote={},available=false,revision=0)"), "Account library initializer required");
assert.ok(app.includes("library_client_version:2"), "Only compatible clients enable cloud library");
assert.ok(app.includes("cloudLibraryRevision=Number"), "Client must track revision");
assert.ok(app.includes("if(result?.conflict)"), "Conflicts must block stale writes");
assert.ok(app.includes("revision:cloudLibraryRevision"), "Save must submit current revision");
assert.ok(app.includes("function mergeCloudLibrary"), "Merge needs stable IDs and saved baseline");
assert.ok(app.includes("if(!merged||libraryLimitError(merged))"), "Initial migration must not truncate local plans");
assert.ok(app.includes("const epoch=cloudLibraryEpoch"), "Responses must be scoped to account generation");
assert.ok(app.includes("if(!rememberCloudLibrary(result.user_library))"), "Do not replace local cache until server confirms");
assert.ok(app.includes("async function commitLibraryChange"), "Serialize local mutations");
assert.ok(app.includes("readCustomPlansAt(LEGACY_CUSTOM_PLANS_KEY)"), "Legacy import must not read previous scoped account");
assert.ok(app.includes("readFavoriteExercisesAt(LEGACY_FAVORITE_EXERCISES_KEY)"), "Legacy favorites must be explicit");
assert.ok(app.includes("localStorage.removeItem(LEGACY_CUSTOM_PLANS_KEY)"), "Legacy plans removed after accepted migration");
assert.ok(app.includes("localStorage.removeItem(LEGACY_FAVORITE_EXERCISES_KEY)"), "Legacy favorites removed after accepted migration");
assert.ok(app.includes("await scopeLocalLibraryToAccount(user.id)"), "Account scoping before cloud bootstrap");
assert.ok(app.includes('$("builderName").maxLength=60'), "Builder name limit");
assert.ok(app.includes("builderDraft.length>=25"), "Builder exercise limit");
assert.ok(app.includes("plans.length>=50"), "Plan count limit");

assert.ok(migration.includes("create table if not exists public.sasha_up_user_library"), "Cloud library table draft is missing");
assert.ok(migration.includes("references auth.users(id) on delete cascade"), "Cloud library rows must be account-owned");
assert.ok(migration.includes("enable row level security"), "Cloud library RLS must be enabled");
assert.ok(migration.includes("revoke all on table public.sasha_up_user_library from public, anon, authenticated"), "Browser roles must not access the table directly");
assert.ok(migration.includes("grant select, insert, update on table public.sasha_up_user_library to service_role"), "Only server role should receive table privileges");
assert.ok(migration.includes("jsonb_array_length(custom_workout_plans) <= 50"), "Database must cap saved plan count");
assert.ok(migration.includes("jsonb_array_length(favorite_exercises) <= 100"), "Database must cap favorite count");
assert.ok(migration.includes("revision bigint not null default 1"), "Cloud library must have a monotonic revision");
assert.ok(migration.includes("create or replace function public.sasha_up_save_user_library"), "Revision-checked save RPC must be present");
assert.ok(migration.includes("v_row.revision <> p_expected_revision"), "RPC must reject stale writes");
assert.ok(migration.includes("grant execute on function public.sasha_up_save_user_library(uuid,bigint,jsonb,jsonb) to service_role"), "Save RPC must be server-only");

console.log("Mini App cloud user-library contract checks passed.");

// Behavioral regression tests run below.
import vm from "node:vm";
const candidate=app;
const lib=(p=[],f=[])=>({custom_workout_plans:p,favorite_exercises:f});
const plan=n=>({id:'custom-'+n,name:'Plan '+n,updated_at:'2027-01-02T00:00:00.000Z',exercises:[{name:'Squat',sets:3,reps:'10',rest:60,unit:'',raw:'Squat'}]});
const equal=(a,b)=>assert.equal(JSON.stringify(a),JSON.stringify(b));
function harness(src,remote=lib(),rev=0,local=lib(),opts={}){
 let state=structuredClone(remote), revision=rev,writes=0,conn='',failedLocal=false,release,wait;
 const store=new Map([['sasha_up_custom_workout_plans_v1',JSON.stringify(local.custom_workout_plans)],['sasha_up_favorite_exercises_v1',JSON.stringify(local.favorite_exercises)]]);
 const stateAPI={getItem:k=>store.has(k)?store.get(k):null,setItem:(k,v)=>{if(failedLocal&&k.includes('favorite')){failedLocal=false;throw new Error('test storage quota')}store.set(k,String(v))},removeItem:k=>store.delete(k)};
 const extract=src.slice(src.indexOf('const LEGACY_CUSTOM_PLANS_KEY='),src.indexOf('function renderBuilderDraft('))+src.slice(src.indexOf('const LEGACY_FAVORITE_EXERCISES_KEY='),src.indexOf('function renderMuscleMap('));
 const ctx=vm.createContext({localStorage:stateAPI,EXERCISE_LIBRARY:['Squat','Push-up','Row'].map(name=>({name})),TextEncoder,console:{warn(){}},window:{confirm:()=>true},tg:{showConfirm:(m,f)=>f(true)},setConnection:t=>conn=t,api:async(action,payload)=>{
  assert.equal(action,'save_user_library');writes++;
  if(opts.hold){opts.hold=false;wait=new Promise(r=>release=r);await wait}
  if(opts.failBefore){opts.failBefore=false;throw new Error('offline')}
  if(opts.conflict){opts.conflict=false;return {conflict:true,revision,user_library:state}}
  if(payload.revision!==revision&&!JSON.stringify(payload.library).includes('irrelevant'))return {conflict:true,revision,user_library:state};
  state=structuredClone(payload.library);revision++;
  if(opts.failAfter){opts.failAfter=false;throw new Error('response lost')}
  return {ok:true,revision,user_library:structuredClone(state)};
 }});
 vm.runInContext(extract+'\n;globalThis.h={scopeLocalLibraryToAccount,initializeUserLibrary,readCustomPlans,readFavoriteExercises,writeCustomPlans,writeFavoriteExercises'+(src.includes('function commitLibraryChange')?',commitLibraryChange,librarySnapshot,mergeCloudLibrary,libraryLimitError':'')+'};',ctx);
 const h=ctx.h;return {h,store,boot:()=>h.initializeUserLibrary(state,true,revision),remote:()=>structuredClone(state),revision:()=>revision,writes:()=>writes,connection:()=>conn,failLocal:()=>{failedLocal=true},release:()=>release?.(),setRemote:(l,r)=>{state=structuredClone(l);revision=r}};
}
let pass=0,ok=s=>{pass++;console.log('PASS',s)};
(async()=>{
 const A=plan(1),B=plan(2),C=plan(3);
 let x=harness(candidate,lib(Array.from({length:30},(_,i)=>plan(i+100))),1,lib(Array.from({length:30},(_,i)=>plan(i+1))));
 assert.equal(await x.boot(),false);assert.equal(x.h.readCustomPlans().length,30);assert.equal(x.writes(),0);assert.match(x.connection(),/сохранены/);ok('oversized first merge preserves local plans, no unsafe cloud write');
 x=harness(candidate,lib([B],['Push-up']),1,lib([A],['Squat']));
 assert.equal(await x.boot(),true);assert.equal(x.writes(),1);assert.equal(x.h.readCustomPlans().length,2);assert.equal(x.remote().favorite_exercises.length,2);ok('initial two-device import merges independent plans and favorites');
 const snapshot=x.remote();x.setRemote(lib([B,C],['Row']),3);assert.equal(await x.boot(),true);assert.equal(x.writes(),1);equal(x.h.readCustomPlans(),[B,C]);ok('authoritative later remote reflects deletion/addition');
 let r=await x.h.commitLibraryChange(lib([B,C,A],['Row']));assert.equal(r.ok,true);equal(x.remote().custom_workout_plans,[B,C,A]);ok('confirmed cloud update updates local cache');
 x=harness(candidate,lib([A]),1,lib(),{failBefore:true});await x.boot();r=await x.h.commitLibraryChange(lib([A,B]));assert.equal(r.ok,false);equal(x.h.readCustomPlans(),[A]);r=await x.h.commitLibraryChange(lib([A,C]));assert.equal(r.ok,false);assert.equal(x.writes(),1);ok('network failure preserves local state and prevents untracked edits');
 x=harness(candidate,lib([A]),1,lib(),{failAfter:true});await x.boot();r=await x.h.commitLibraryChange(lib([A,B]));assert.equal(r.ok,false);equal(x.h.readCustomPlans(),[A]);assert.equal(await x.boot(),true);equal(x.h.readCustomPlans(),[A,B]);ok('lost response verified on re-open without duplicate');
 x=harness(candidate,lib([A]),1,lib(),{hold:true});await x.boot();let pending=x.h.commitLibraryChange(lib([A,B]));await Promise.resolve();let second=await x.h.commitLibraryChange(lib([A,C]));assert.equal(second.ok,false);x.release();assert.equal((await pending).ok,true);equal(x.h.readCustomPlans(),[A,B]);assert.equal(x.writes(),1);ok('rapid concurrent local edits cannot roll back each other');
 x=harness(candidate,lib([A]),1,lib(),{conflict:true});await x.boot();r=await x.h.commitLibraryChange(lib([A,B]));assert.equal(r.ok,false);equal(x.h.readCustomPlans(),[A]);r=await x.h.commitLibraryChange(lib([A,C]));assert.equal(r.ok,false);assert.equal(x.writes(),1);ok('revision conflict never mutates local library or writes again');
 x=harness(candidate,lib([A]),1);await x.boot();x.h.writeCustomPlans([A,B]);x.setRemote(lib([A,C]),2);assert.equal(await x.boot(),true);assert.equal(x.h.readCustomPlans().length,3);ok('cached old client local change merges with independent remote change');
 x=harness(candidate,lib([A]),1);await x.boot();const localEdit={...A,name:'local edit'},remoteEdit={...A,name:'remote edit'};x.h.writeCustomPlans([localEdit]);x.setRemote(lib([remoteEdit]),2);assert.equal(await x.boot(),false);assert.equal(x.writes(),0);equal(x.h.readCustomPlans(),[localEdit]);ok('simultaneous differing edits preserve local and cloud versions');
 x=harness(candidate,lib([A]),1);await x.boot();assert.equal(await x.h.initializeUserLibrary({},false,0),false);r=await x.h.commitLibraryChange(lib([A,B]));assert.equal(r.ok,false);equal(x.h.readCustomPlans(),[A]);ok('previously synced client cannot write local-only while cloud unavailable');
 x=harness(candidate,lib(),0);assert.equal(await x.h.initializeUserLibrary({},false,0),false);r=await x.h.commitLibraryChange(lib([A]));assert.equal(r.ok,true);assert.equal(r.synced,false);equal(x.h.readCustomPlans(),[A]);ok('never synced user can continue local workflow while backend unavailable');
 x=harness(candidate,lib([A]),1);await x.boot();x.failLocal();r=await x.h.commitLibraryChange(lib([A,B],['Squat']));assert.equal(r.ok,false);assert.match(r.message,/сохранено в облаке/);equal(x.h.readCustomPlans(),[A]);equal(x.remote().custom_workout_plans,[A,B]);ok('local storage failure is not misrepresented and cloud data survives');
 x=harness(candidate,lib(),0,lib([A],['Squat']));await x.h.scopeLocalLibraryToAccount(101);assert.equal(x.h.readCustomPlans().length,1);await x.h.scopeLocalLibraryToAccount(202);assert.equal(x.h.readCustomPlans().length,0);ok('account-scoped legacy data imported only once');
 x=harness(candidate,lib(),0);await x.h.scopeLocalLibraryToAccount(101);await x.h.initializeUserLibrary({},false,0);await x.h.commitLibraryChange(lib([A],['Squat']));await x.h.scopeLocalLibraryToAccount(202);assert.equal(x.h.readCustomPlans().length,0);assert.equal(x.h.readFavoriteExercises().length,0);ok('new account cannot claim data from previous scoped account');
 x=harness(candidate,lib([A]),1,lib(),{hold:true});await x.h.scopeLocalLibraryToAccount(101);await x.boot();pending=x.h.commitLibraryChange(lib([A,B]));await Promise.resolve();await x.h.scopeLocalLibraryToAccount(202);equal(x.h.readCustomPlans(),[]);x.release();assert.equal((await pending).ok,false);equal(x.h.readCustomPlans(),[]);ok('old account response cannot update next account cache');
 console.log('TOTAL',pass)
})().catch(e=>{console.error(e);process.exitCode=1;});
