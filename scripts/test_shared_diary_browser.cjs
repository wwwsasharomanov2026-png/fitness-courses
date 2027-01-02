const {chromium}=require("playwright");
const fs=require("node:fs"),path=require("node:path"),assert=require("node:assert/strict"),{randomUUID}=require("node:crypto");
const root=path.resolve(__dirname,".."), uid="11111111-1111-4111-8111-111111111111",other="22222222-2222-4222-8222-222222222222";
const day=()=>new Date().toISOString().slice(0,10),stamp=()=>new Date().toISOString();
let includePaidProgram=false;
const syntheticProgram={id:"33333333-3333-4333-8333-333333333333",slug:"mass",title:"Набор мышечной массы",description:"Тестовый план",price:169,currency:"BYN",is_published:true};
const syntheticOrder={id:"44444444-4444-4444-8444-444444444444",user_id:uid,program_id:syntheticProgram.id,status:"paid",archived_at:null,created_at:stamp(),confirmed_at:stamp(),amount:169,currency:"BYN"};
const syntheticContent={content:{tag:"Тест",weeks:Array.from({length:4},(_,i)=>["Неделя "+(i+1),"Пн: Жим штанги лёжа 3 × 10–12 · отдых 90 с; Планка 2 × 30–40 с"])}};
const logs=[{id:randomUUID(),user_id:other,exercise:"ЧУЖАЯ ЗАПИСЬ",workout_date:day(),sets:1,reps:9,weight_kg:99,created_at:stamp()}],sessions=[];
const active=()=>sessions.find(s=>s.user_id===uid&&!s.finished_at)||null;
const own=()=>logs.filter(l=>l.user_id===uid);
const ownSets=s=>own().filter(l=>l.workout_session_id===s?.id);
function history(){return sessions.filter(s=>s.user_id===uid&&s.finished_at).map(s=>({...s,legacy:false,set_count:ownSets(s).length,volume_kg:ownSets(s).reduce((a,l)=>a+l.reps*l.weight_kg,0),duration_minutes:1,exercises:ownSets(s).map(l=>({exercise:l.exercise,sets:1,reps:l.reps,best_weight_kg:l.weight_kg,volume_kg:l.reps*l.weight_kg}))})).reverse()}
function start(program_name){assert.equal(active(),null);const s={id:randomUUID(),user_id:uid,program_name,workout_date:day(),started_at:stamp(),finished_at:null};sessions.push(s);return s;}
function addLog(l){assert.equal(l.user_id,uid);assert.ok(l.program_name,"Empty program name in write");const row={id:randomUUID(),created_at:stamp(),...l};logs.push(row);return row;}
function webQuery(q){
 let data=[];
 if(q.table==="workout_logs"||q.table==="workout_sessions"){
  const source=q.table==="workout_logs"?logs:sessions;
  assert.ok(q.filters.some(([k,v])=>k==="user_id"&&v===uid)||q.action==="insert","Every diary read/update must filter owner");
  let selected=source.filter(x=>q.filters.every(([k,v])=>(x[k]??null)===v));
  if(q.action==="insert"){data=(Array.isArray(q.body)?q.body:[q.body]).map(v=>q.table==="workout_logs"?addLog(v):start(v.program_name))}
  else if(q.action==="update"){selected.forEach(x=>Object.assign(x,q.body));data=selected;}
  else data=[...selected].reverse();
 }
 if(includePaidProgram){
  if(q.table==="programs")data=[syntheticProgram];
  if(q.table==="orders")data=[syntheticOrder].filter(x=>q.filters.every(([k,v])=>(x[k]??null)===v));
  if(q.table==="program_content"&&q.filters.some(([k,v])=>k==="program_id"&&v===syntheticProgram.id))data=[syntheticContent];
 }
 if(q.single)data=data[0]??null;
 return {data,error:null};
}
function webMock(uid){
 const session={user:{id:uid,email:"test@example.invalid"}};
 window.supabase={createClient:()=>({auth:{onAuthStateChange(){},getSession:async()=>({data:{session},error:null}),getUser:async()=>({data:{user:session.user}})},rpc:async()=>({data:false,error:null}),from(table){
  const q={table,action:"select",filters:[],single:false};
  const query=new Proxy({}, {get(_,key){
   if(key==="then")return (resolve,reject)=>window.mockDb(q).then(resolve,reject);
   return (...args)=>{if(key==="eq"||key==="is")q.filters.push(args);if(key==="insert"||key==="update"){q.action=key;q.body=args[0]}if(key==="single"||key==="maybeSingle")q.single=true;return query;};
  }});return query;
 }})};
}
function miniQuery(b){
 switch(b.action){
  case "bootstrap":return {telegram_user:{id:42,first_name:"Тест"},profile:{},measurements:[],active_session:active(),active_sets:active()?ownSets(active()):[],stats:{sessions:history().length,sets:own().length,week_sessions:history().length,week_volume_kg:0}};
  case "programs":return {programs:[]};
  case "history":return {sessions:history()};
  case "exercise_history":return {history:own().filter(l=>l.exercise===b.exercise)};
  case "start_workout":return {session:start("Свободная тренировка")};
  case "save_set":{const a=active();assert.equal(b.session_id,a.id);addLog({user_id:uid,program_name:a.program_name,exercise:b.exercise,sets:1,reps:b.reps,weight_kg:b.weight_kg,workout_date:a.workout_date,session_id:b.client_set_id,workout_session_id:a.id,set_number:b.set_number});return {sets:ownSets(a)}}
  case "finish_workout":{const a=active();assert.equal(a.id,b.session_id);a.finished_at=stamp();return {ok:true}}
  default:throw Error("Unexpected synthetic API action "+b.action);
 }
}
(async()=>{
 const browser=await chromium.launch({headless:true,executablePath:process.env.CHROMIUM_PATH||undefined});try{
  const pc=await browser.newPage({viewport:{width:1440,height:900},reducedMotion:"reduce",serviceWorkers:"block"}), phone=await browser.newPage({viewport:{width:390,height:844},hasTouch:true,isMobile:true,reducedMotion:"reduce",serviceWorkers:"block"});
  for(const p of [pc,phone]) {p.setDefaultTimeout(25000);p.on("dialog",d=>d.accept());p.on("pageerror",e=>console.log("PAGE ERROR",e.message));}
  await pc.exposeFunction("mockDb",webQuery);
  await phone.addInitScript(()=>{window.Telegram={WebApp:{initData:"synthetic",ready(){},expand(){},showConfirm(_,cb){cb(true)}}}});
  for(const p of [pc,phone]) await p.route("**/*",route=>{
   const u=new URL(route.request().url());
   if(u.hostname==="form.invalid"||u.hostname==="mini.invalid"){
    const base=u.hostname==="form.invalid"?root:path.join(root,"miniapp");
    const file=path.join(base,u.pathname==="/"? "index.html":u.pathname.replace(/^\//,""));
    if(/\.(?:html|css|js)$/.test(file)&&fs.existsSync(file)&&fs.statSync(file).isFile())return route.fulfill({contentType:file.endsWith(".js")?"application/javascript":file.endsWith(".css")?"text/css":"text/html",body:fs.readFileSync(file)});
   }
   if(u.pathname.includes("supabase-js"))return route.fulfill({contentType:"application/javascript",body:"("+webMock.toString()+")("+JSON.stringify(uid)+")"});
   if(u.pathname.endsWith("/sasha-up-miniapp-api")){const b=route.request().postDataJSON();return route.fulfill({json:miniQuery(b)})}
   if(u.hostname==="telegram.org")return route.fulfill({contentType:"application/javascript",body:""});
   return route.fulfill({status:204,body:""});
  });
  const site=()=>pc.goto("https://form.invalid/#workoutDiary",{waitUntil:"domcontentloaded"}), mini=()=>phone.goto("https://mini.invalid/",{waitUntil:"domcontentloaded"});
  const waitText=(p,s,t)=>p.waitForFunction(([s,t])=>document.querySelector(s)?.textContent.includes(t),[s,t]);
  await mini();await phone.locator("#startWorkout").click();
  await phone.locator("#exercise").fill("Тест жим");await phone.locator("#reps").fill("7");await phone.locator("#weight").fill("61");await phone.locator("#saveSet").click();
  await waitText(phone,"#setList","61 кг × 7");
  await site();await waitText(pc,"#diarySyncStatus","Синхронизировано");await waitText(pc,"#diarySessionTitle","Тренировка восстановлена");
  await waitText(pc,"#diaryEntries","61 кг × 7");assert.equal(await pc.locator("#diaryProgram").inputValue(),"Свободная тренировка","Phone session title must remain selected on desktop");
  assert.doesNotMatch(await pc.locator("#diaryEntries").textContent(),/ЧУЖАЯ/);
  await pc.locator("#diaryExercise").fill("Тест тяга");
  for(const field of await pc.locator("#diarySetRows [data-set-reps]").all())await field.fill("8");
  for(const field of await pc.locator("#diarySetRows [data-set-weight]").all())await field.fill("42");
  await pc.locator("#diarySaveBtn").click();await waitText(pc,"#diaryEntries","42 кг × 8");
  assert.equal(own().length,4);assert.ok(own().every(l=>l.workout_session_id===active().id&&l.program_name==="Свободная тренировка"));
  await phone.reload({waitUntil:"domcontentloaded"});await waitText(phone,"#setList","42 кг × 8");
  await phone.locator("#finishWorkout").click();await waitText(phone,"#sessionBadge","Не начата");
  await pc.reload({waitUntil:"domcontentloaded"});await waitText(pc,"#diarySyncStatus","Синхронизировано");await waitText(pc,"#diarySessionTitle","Полноценная тренировка");
  await waitText(pc,"#diaryEntries","42 кг × 8");assert.equal(await pc.locator("#diaryCount").textContent(),"4 записей");
  assert.equal(sessions.length,1);assert.equal(own().length,4);assert.ok(sessions[0].finished_at);
  await pc.locator("#diaryProgram").selectOption("Набор мышечной массы");
  await pc.locator("#diaryStartWorkout").click();
  await waitText(pc,"#diarySessionTitle","Тренировка идёт");
  await phone.reload({waitUntil:"domcontentloaded"});
  await waitText(phone,"#sessionTitle","Набор мышечной массы");
  await phone.locator("#exercise").fill("Тест присед");
  await phone.locator("#reps").fill("6");await phone.locator("#weight").fill("80");await phone.locator("#saveSet").click();
  await waitText(phone,"#setList","80 кг × 6");
  await pc.reload({waitUntil:"domcontentloaded"});await waitText(pc,"#diaryEntries","80 кг × 6");
  await pc.locator("#diaryFinishWorkout").click();await waitText(pc,"#diarySessionTitle","Полноценная тренировка");
  await phone.reload({waitUntil:"domcontentloaded"});await waitText(phone,"#sessionBadge","Не начата");
  assert.equal(own().length,5);assert.equal(sessions.length,2);assert.ok(sessions.every(s=>s.finished_at));
  await waitText(phone,"#recentWorkoutRows","Набор мышечной массы");
  console.log("PASS: phone→desktop and desktop→phone start, save, resume and finish; 5 sets, exactly 2 sessions, no duplicate, isolated other user.");
  // Exercise buttons are inserted only after the user opens a purchased program.
  // No real orders, training rows or external video requests are made.
  includePaidProgram=true;
  for(const viewport of [{width:1440,height:900},{width:390,height:844}]){
   await pc.setViewportSize(viewport);
   await pc.goto("https://form.invalid/#programs",{waitUntil:"domcontentloaded"});
   await pc.reload({waitUntil:"domcontentloaded"});
   await waitText(pc,"#diarySyncStatus","Синхронизировано");
   assert.equal(await pc.locator("#sessionContent").count(),0,"Workout must be mounted lazily");
   await pc.locator("#cards [data-program=mass]").click();
   const prefill=pc.locator("#sessionContent [data-diary-prefill]");
   await prefill.first().waitFor({state:"visible"});
   assert.equal(await prefill.count(),1,"Time-based exercise must not become fake repetitions");
   assert.equal(await prefill.getAttribute("data-diary-count"),"3");
   assert.equal(await prefill.getAttribute("data-diary-reps"),"10","Use lower repetition target, not set count");
   await pc.locator("#sessionContent .session-exercise-guide summary").first().click();
   const video=pc.locator("#sessionContent [data-exercise-video]").first();
   await video.click();
   await pc.locator("#exerciseVideoModal.open").waitFor({state:"visible"});
   await pc.locator("#exerciseVideoClose").click();
   await pc.locator("#exerciseVideoModal").waitFor({state:"hidden"});
   await pc.waitForFunction(()=>history.state?.formModal==="open"&&!history.state?.formExerciseVideo);
   assert.equal(await pc.locator("#modal.open").count(),1,"Closing technique video must leave training open");
   await prefill.click();
   await pc.locator("#modal").waitFor({state:"hidden"});
   await pc.locator("#workoutDiary").waitFor({state:"visible"});
   assert.equal(new URL(pc.url()).hash,"#workoutDiary");
   assert.equal(await pc.locator("#diaryExercise").inputValue(),"Жим штанги лёжа");
   assert.equal(await pc.locator("#diaryProgram").inputValue(),syntheticProgram.title);
   assert.deepEqual(await pc.locator("#diarySetRows [data-set-reps]").evaluateAll(rows=>rows.map(r=>r.value)),["10","10","10"]);
   assert.deepEqual(await pc.locator("#diarySetRows [data-set-weight]").evaluateAll(rows=>rows.map(r=>r.value)),["","",""]);
   assert.equal(own().length,5,"Prefill must never save an exercise by itself");
   await pc.goBack({waitUntil:"domcontentloaded"});
   await pc.locator("#programs").waitFor({state:"visible"});
   assert.equal(new URL(pc.url()).hash,"#programs","Back must return to the program list");
   console.log(`PASS: paid program→technique→diary transfer at ${viewport.width}×${viewport.height}; correct repetitions, no writes.`);
  }
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
