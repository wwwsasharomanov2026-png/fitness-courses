const fs=require('node:fs'),vm=require('node:vm'),assert=require('node:assert/strict');
const variant=process.argv[3]||'patched';
const appPath=process.argv[2]||require('node:path').join(__dirname,'../miniapp/app.js');
const source=fs.readFileSync(appPath,'utf8').replace(/\nbootstrap\(\)\.catch\(error=>\{setConnection\("Нет соединения",false\);showError\(error.message\);\}\);\s*$/,'\n');
const elements=new Map();
const node=(id)=>{if(!elements.has(id)) elements.set(id,{id,options:[],textContent:'',innerHTML:'',value:'',hidden:false,disabled:false,style:{},classList:{toggle(){},add(){},remove(){}},listeners:{},addEventListener(type,callback){this.listeners[type]=callback},querySelectorAll(){return[]},getBoundingClientRect(){return {top:0,bottom:68}},focus(){},scrollIntoView(){},setAttribute(){},removeAttribute(){}});return elements.get(id)};
const mockDocument={getElementById:node,querySelectorAll(){return[]},querySelector(selector){return selector===".topbar"?node("topbar"):null}};
let failNextSave=false;const saveRequests=[];
let state={sets:[],finished:false,stats:{sessions:0,sets:17,week_sessions:0,week_volume_kg:0}};
const session={id:'11111111-1111-4111-8111-111111111111',program_name:'Тестовая тренировка',started_at:new Date().toISOString()};
const ctx=vm.createContext({window:{scrollY:0,scrollTo(){},Telegram:{WebApp:{showConfirm:(_,cb)=>cb(true),HapticFeedback:{notificationOccurred(){}}}},crypto:require('node:crypto').webcrypto,matchMedia:()=>({matches:true})},document:mockDocument,console,setInterval:()=>1,clearInterval(){},Date,alert(message){throw Error(message)},localStorage:{getItem(){return null},setItem(){},removeItem(){}},fetch:async()=>{throw Error('network forbidden')}});
vm.runInContext(source,ctx);
ctx.fakeApi=async(action,payload)=>{
 if(action==='exercise_history')return {history:[{exercise:payload.exercise,weight_kg:22,reps:10,set_number:1}]};
 if(action==='save_set'){saveRequests.push({...payload});if(failNextSave){failNextSave=false;throw Error('test lost connection');}state.sets.push({id:'s3',exercise:payload.exercise,set_number:payload.set_number,reps:payload.reps,weight_kg:payload.weight_kg});state.stats.sets++;return {sets:[...state.sets]}}
 if(action==='delete_set'){state.sets=state.sets.filter(x=>x.id!==payload.set_id);state.stats.sets--;return {sets:[...state.sets]}}
 if(action==='finish_workout'){state.finished=true;state.stats.sessions=1;state.stats.week_sessions=1;state.stats.week_volume_kg=432;return {ok:true}}
 if(action==='bootstrap')return {stats:{...state.stats}};
 if(action==='history')return {sessions:state.finished?[{program_name:'Тестовая тренировка',workout_date:'2026-12-31',set_count:state.sets.length,volume_kg:432,exercises:[]}]:[]};
 throw Error('unexpected '+action)
};
ctx.initial=[{id:'s1',exercise:'Жим гантелей лёжа',set_number:1,reps:10,weight_kg:20},{id:'s2',exercise:'Жим гантелей лёжа',set_number:2,reps:10,weight_kg:20}];state.sets=[...ctx.initial];ctx.session=session;
const run=(s)=>vm.runInContext(s,ctx);
(async()=>{
 run('api=fakeApi; activeSession=session; savedSets=[...initial];');
 if(variant==='original'){
   node('statSets').textContent='17';run('renderSets()');assert.equal(node('statSets').textContent,2);console.log('BASELINE: total 17 became current-session 2');return;
 }
 // Reopen the diary for two accounts in the same WebView with shared storage.
 const storage=new Map();
 ctx.localStorage={getItem:key=>storage.get(key)??null,setItem:(key,value)=>storage.set(key,value),removeItem:key=>storage.delete(key)};
 Object.assign(ctx.window.Telegram.WebApp,{ready(){},expand(){},initData:'mock'});
 const openDiary=async(id,workout)=>{
   ctx.diaryApi=async(action,payload)=>{
     if(action==='programs')return {programs:[]};
     if(action==='bootstrap')return {telegram_user:{id},capabilities:{delete_set:true},active_session:workout,active_sets:id===101?initialSets:[],stats:state.stats};
     return ctx.fakeApi(action,payload);
   };
   await run('api=diaryApi; bootstrap()');
 };
 const initialSets=ctx.initial;
 await openDiary(101,session);
 run('applyDashboardStats({sessions:0,sets:17,week_sessions:0,week_volume_kg:0}); renderSets()');
 assert.equal(node('statSets').textContent,17);assert.equal(node('setCount').textContent,'2 подходов');assert.equal(node('starterGuide').hidden,false);
 node('exercise').value='Жим гантелей лёжа';node('setNumber').value='3';node('reps').value='12';node('weight').value='25';
 await run('loadExerciseHistory()');node('usePreviousSet').listeners.click();
 assert.equal(Number(node('setNumber').value),3);assert.equal(Number(node('reps').value),10);assert.equal(Number(node('weight').value),22);
 failNextSave=true;await run('saveSet()');
 assert.equal(saveRequests.length,1);assert.equal(node('saveSet').textContent,'Повторить сохранение');
 await openDiary(202,{...session,id:'22222222-2222-4222-8222-222222222222'});
 assert.equal(node('exercise').value,'');assert.equal(node('weight').value,'');
 assert.equal(run('pendingSet'),null);assert.equal(node('saveSet').textContent,'Сохранить подход');
 await openDiary(101,session);
 assert.equal(node('exercise').value,saveRequests[0].exercise);
 assert.equal(Number(node('setNumber').value),3);assert.equal(Number(node('weight').value),22);
 assert.equal(run('pendingSet.client_set_id'),saveRequests[0].client_set_id);
 run('api=fakeApi');
 // Invalid edits after a dropped request restore the pending values before any second request is made.
 node('exercise').value='';node('setNumber').value=0;node('weight').value='27';await run('saveSet()');
 assert.equal(saveRequests.length,1);assert.equal(node('exercise').value,'Жим гантелей лёжа');assert.equal(Number(node('setNumber').value),3);assert.equal(Number(node('weight').value),22);
 assert.match(node('saveHint').textContent,/Вернул данные/);
 await run('saveSet()');assert.equal(saveRequests.length,2);assert.deepEqual(saveRequests[0],saveRequests[1]);
 assert.equal(node('statSets').textContent,18);assert.equal(node('setCount').textContent,'3 подходов');
 ctx.button=node('deleteButton');await run('deleteSet("s3",button)');assert.equal(node('statSets').textContent,17);assert.equal(node('setCount').textContent,'2 подходов');
 // Repeated identical set list must not add another count.
 run('applyConfirmedSetList(savedSets.slice());');assert.equal(node('statSets').textContent,17);
 await run('finishWorkout()');assert.equal(node('statSessions').textContent,1);assert.equal(node('statSets').textContent,17);assert.equal(node('weekSessions').textContent,1);assert.match(node('weekVolume').textContent,/432/);assert.equal(node('starterGuide').hidden,true);assert.match(node('recentWorkoutRows').innerHTML,/Тестовая тренировка/);assert.match(node('achievementContent').innerHTML,/Первый шаг/);assert.equal(node('activeWorkout').hidden,true);
 run('applyDashboardStats(null);');assert.equal(node('statSets').textContent,'—');assert.equal(node('weekVolume').textContent,'—');assert.equal(node('starterGuide').hidden,true);
 run('applyConfirmedSetList([{id:"x"}]);');assert.equal(node('statSets').textContent,'—');
 let firstResolve, secondResolve;
 const waits=[new Promise(resolve=>firstResolve=resolve),new Promise(resolve=>secondResolve=resolve)];
 ctx.delayedApi=()=>waits.shift();
 run('api=delayedApi;');
 const first=run('loadRecentWorkoutPreview()'),second=run('loadRecentWorkoutPreview()');
 secondResolve({sessions:[{program_name:'Новая запись',workout_date:'2026-12-31',set_count:1}]});await second;
 firstResolve({sessions:[]});await first;
 assert.match(node('recentWorkoutRows').innerHTML,/Новая запись/);
 console.log('PASS: server total, session count, confirmed save/deletion, duplicate list, failed-save restoration, exercise-history set number, finish refresh, weekly stats, starter, recent, achievements and unknown data. No real network.');
})().catch(e=>{console.error(e);process.exit(1)});
