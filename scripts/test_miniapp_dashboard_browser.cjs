const { chromium } = require("playwright");
const fs = require("node:fs");
const path = require("node:path");
const assert = require("node:assert/strict");
const root = path.resolve(__dirname, "../miniapp");
async function checkChat(page,width){
  await page.setViewportSize({width,height:width===320?568:844});
  for(const motion of ["reduce","no-preference"]){
    await page.emulateMedia({reducedMotion:motion});
    for(const mode of ["native","close-throw","no-close","legacy","throw","missing","empty","outside"]){
      await page.goto("https://mock.local/index.html?chat="+mode);
      const link=page.locator(".assistant-shortcut-action");
      await link.waitFor({timeout:3000});
      await link.evaluate(el=>{
        el.closest("section").scrollIntoView({block:"center",behavior:"instant"});
        document.addEventListener("click",event=>{
          if(!el.contains(event.target))return;
          window.taps.push([event.defaultPrevented,window.calls.length,window.closes]);
          event.preventDefault(); // never follow the external fallback
        });
      });
      await link.tap();
      await link.focus();
      await page.keyboard.press("Enter");
      const native=["native","no-close","legacy"].includes(mode);
      const attempts=native||["throw","close-throw"].includes(mode);
      const closes=["native","close-throw"].includes(mode)?1:0;
      assert.deepEqual(await page.evaluate(()=>window.taps),[[native,+attempts,closes],[native,2*attempts,2*closes]],mode);
      const url="https://t.me/SashaUpFitnessBot";
      assert.equal(await link.getAttribute("href"),url);
      assert.deepEqual(await page.evaluate(()=>window.calls),attempts?[url,url]:[]);
      assert.deepEqual(await page.evaluate(()=>window.bridgeEvents),Array.from({length:2},()=>attempts?(closes?["open","close"]:["open"]):[]).flat(),mode);
      assert.deepEqual(await page.evaluate(()=>window.writes),[]);
      assert.ok(await page.evaluate(()=>{
        const hint=document.getElementById("chatHelp");
        return hint.textContent.includes("@SashaUpFitnessBot") && document.documentElement.scrollWidth<=innerWidth &&
          [hint,document.querySelector(".assistant-shortcut-action")].filter(el=>!el.hidden).every(el=>{
            const r=el.getBoundingClientRect();
            return r.top>=0&&r.bottom<=innerHeight&&el.contains(document.elementFromPoint(r.x+r.width/2,r.y+r.height/2));
          });
      }),[width,motion,mode].join(" "));
    }
  }
  await page.setViewportSize({width,height:844});
  await page.emulateMedia({reducedMotion:"reduce"});
}
async function checkConcurrentProfileSettings(browser){
  const storedProfile={goal:"Сила и выносливость",experience:"Новичок",training_place:"Тренажёрный зал",preferred_days:"Пн, Ср",notes:"Старая заметка"};
  const storedSettings={training:false,achievements:true,habits:false,messages:true};
  const writes=[],gates=[];
  let held=null,failWrite=null,failReadAfterSave=null,failRead=null;
  function holdNext(label,action){
    let entered,release;
    const gate={label,action,started:new Promise(resolve=>entered=resolve),finished:new Promise(resolve=>release=resolve),entered:()=>entered(),release:()=>release()};
    held=gate;gates.push(gate);return gate;
  }
  async function backend(label,body){
    const action=body.action;
    if(action==="bootstrap")return {telegram_user:{id:42,first_name:"Тест"},profile:{...storedProfile},measurements:[],active_session:null,active_sets:[],stats:{sessions:0,sets:0,week_sessions:0,week_volume_kg:0}};
    if(action==="programs")return {programs:[]};
    if(action==="history")return {sessions:[]};
    if(action==="exercise_history")return {history:[]};
    if(action==="get_notifications"){
      if(failRead===label){failRead=null;return {error:"offline read"};}
      return {settings:{...storedSettings}};
    }
    if(!["save_profile","save_notifications"].includes(action))throw Error("Unexpected synthetic action: "+action);
    const patch=action==="save_profile"?body.profile:body.settings;
    writes.push({label,action,patch});
    if(held?.label===label&&held.action===action){const gate=held;held=null;gate.entered();await gate.finished;}
    if(failWrite===label+":"+action){failWrite=null;return {error:"offline write"};}
    if(action==="save_profile"){
      for(const [key,value] of Object.entries(patch)){assert.ok(Object.hasOwn(storedProfile,key));storedProfile[key]=value.trim()||null;}
      return {ok:true,profile:{...storedProfile}};
    }
    for(const [key,value] of Object.entries(patch)){assert.ok(Object.hasOwn(storedSettings,key));assert.equal(typeof value,"boolean");storedSettings[key]=value;}
    if(failReadAfterSave===label){failReadAfterSave=null;failRead=label;}
    return {ok:true};
  }
  async function client(label,viewport){
    const page=await browser.newPage({viewport,reducedMotion:"reduce",serviceWorkers:"block"}),errors=[];
    page.on("pageerror",error=>errors.push(error.message));page.errors=errors;
    await page.exposeFunction("mockSettingsBackend",body=>backend(label,body));
    await page.addInitScript(()=>{
      window.Telegram={WebApp:{initData:"synthetic-profile-only",ready(){},expand(){},setHeaderColor(){},setBackgroundColor(){},showConfirm(_,cb){cb(true)}}};
      window.fetch=async(_,options={})=>new Response(JSON.stringify(await window.mockSettingsBackend(JSON.parse(options.body||"{}"))),{status:200,headers:{"Content-Type":"application/json"}});
    });
    await page.route("**/*",route=>{
      const u=new URL(route.request().url()),name=path.basename(u.pathname);
      if(u.hostname==="mock.local"&&["index.html","app.js","styles.css","comfort-motion.css","sound.js"].includes(name)){
        return route.fulfill({contentType:name.endsWith(".css")?"text/css":name.endsWith(".js")?"application/javascript":"text/html",body:fs.readFileSync(path.join(root,name))});
      }
      if(u.hostname==="telegram.org")return route.fulfill({contentType:"application/javascript",body:""});
      return route.abort();
    });
    await page.goto("https://mock.local/index.html");await page.locator("#app").waitFor({state:"visible"});
    return page;
  }
  const a=await client("a",{width:390,height:844}),b=await client("b",{width:1440,height:900});
  const waitText=(page,id,part)=>page.waitForFunction(([id,part])=>document.getElementById(id)?.textContent.includes(part),[id,part]);
  const open=(page,tab)=>page.locator('.quick-card[data-tab="'+tab+'"]').click();
  const close=page=>page.locator("#closeTab").click();
  const lastPatch=(client,action,patch)=>assert.deepEqual(writes.at(-1),{label:client,action,patch});
  const savedProfile=async page=>{await page.locator("#saveProfile").click();await page.waitForSelector("#saveProfile:enabled");await waitText(page,"profileStatus","Профиль сохранён.");};
  const savedSettings=async page=>{await page.locator("#saveNotifications").click();await page.waitForSelector("#saveNotifications:enabled");await waitText(page,"notificationStatus","Настройки сохранены.");};
  try{
    await open(a,"profile");await open(b,"profile");
    assert.equal(await a.locator("#profileExperience").inputValue(),"Новичок");
    await b.selectOption("#profileExperience","1–3 года");await savedProfile(b);lastPatch("b","save_profile",{experience:"1–3 года"});
    await a.selectOption("#profileGoal","Похудение");await savedProfile(a);lastPatch("a","save_profile",{goal:"Похудение"});
    assert.equal(storedProfile.experience,"1–3 года");assert.equal(await a.locator("#profileExperience").inputValue(),"1–3 года");
    let count=writes.length;await a.locator("#saveProfile").click();await waitText(a,"profileStatus","Нет изменений");assert.equal(writes.length,count);
    await a.fill("#profileNotes","");await savedProfile(a);lastPatch("a","save_profile",{notes:""});assert.equal(storedProfile.notes,null);
    assert.equal(await a.locator("#profileNotes").inputValue(),"");
    const profileGate=holdNext("a","save_profile");
    await a.fill("#profileDays","Вт, Чт");await a.locator("#saveProfile").click();await profileGate.started;
    assert.equal(await a.locator(".profile-form input:disabled,.profile-form select:disabled,.profile-form textarea:disabled").count(),5);
    await close(a);await open(a,"profile");
    assert.equal(await a.locator("#saveProfile").isDisabled(),true,"Reopening pending save must keep controls locked");
    await b.selectOption("#profilePlace","Дома");await savedProfile(b);lastPatch("b","save_profile",{training_place:"Дома"});
    profileGate.release();
    await a.waitForSelector("#saveProfile:enabled");await waitText(a,"profileStatus","Профиль сохранён.");
    assert.equal(await a.locator("#profileDays").inputValue(),"Вт, Чт");assert.equal(await a.locator("#profilePlace").inputValue(),"Дома");
    assert.equal(storedProfile.preferred_days,"Вт, Чт");
    failWrite="a:save_profile";await a.selectOption("#profileGoal","Поддержание формы");await a.locator("#saveProfile").click();
    await waitText(a,"profileStatus","Не удалось сохранить");await a.waitForSelector("#saveProfile:enabled");
    assert.equal(await a.locator("#profileGoal").inputValue(),"Поддержание формы");assert.equal(storedProfile.goal,"Похудение");
    await savedProfile(a);lastPatch("a","save_profile",{goal:"Поддержание формы"});
    await close(a);await close(b);await open(a,"notifications");await open(b,"notifications");
    await a.waitForSelector("#saveNotifications:enabled");await b.waitForSelector("#saveNotifications:enabled");
    await b.check('[data-notification=training]');await savedSettings(b);lastPatch("b","save_notifications",{training:true});
    await a.uncheck('[data-notification=messages]');await savedSettings(a);lastPatch("a","save_notifications",{messages:false});
    assert.equal(storedSettings.training,true);assert.equal(await a.locator('[data-notification=training]').isChecked(),true);
    count=writes.length;await a.locator("#saveNotifications").click();await waitText(a,"notificationStatus","Нет изменений");assert.equal(writes.length,count);
    const notificationGate=holdNext("a","save_notifications");
    await a.check('[data-notification=habits]');await a.locator("#saveNotifications").click();await notificationGate.started;
    assert.equal(await a.locator("[data-notification]:disabled").count(),4);
    await close(a);await open(a,"notifications");assert.ok(await a.locator("#saveNotifications").isDisabled());
    await b.uncheck('[data-notification=achievements]');await savedSettings(b);lastPatch("b","save_notifications",{achievements:false});
    notificationGate.release();await a.waitForSelector("#saveNotifications:enabled");
    assert.equal(await a.locator('[data-notification=habits]').isChecked(),true);assert.equal(await a.locator('[data-notification=achievements]').isChecked(),false);
    failWrite="a:save_notifications";await a.uncheck('[data-notification=training]');await a.locator("#saveNotifications").click();
    await waitText(a,"notificationStatus","Не удалось сохранить");await a.waitForSelector("#saveNotifications:enabled");
    assert.equal(await a.locator('[data-notification=training]').isChecked(),false);assert.equal(storedSettings.training,true);
    await savedSettings(a);lastPatch("a","save_notifications",{training:false});
    failReadAfterSave="a";await a.check('[data-notification=messages]');await a.locator("#saveNotifications").click();
    await a.waitForSelector("#saveNotifications:enabled");await waitText(a,"notificationStatus","Настройки сохранены. Не удалось обновить");
    lastPatch("a","save_notifications",{messages:true});assert.equal(storedSettings.messages,true);
    count=writes.length;await a.locator("#saveNotifications").click();await waitText(a,"notificationStatus","Нет изменений");assert.equal(writes.length,count);
    assert.deepEqual(a.errors,[]);assert.deepEqual(b.errors,[]);
    console.log("PASS concurrent profile/settings: two clients, partial writes preserve other fields, explicit clear, no-op, blocked in-flight/reopen, error/retry and post-save read failure.");
  }finally{gates.forEach(g=>g.release());await a.close();await b.close();}
}

async function checkWorkoutFirstLayout(browser) {
  const marker="/* Workout-first dashboard: put today's action ahead of secondary dashboard data. */";
  fs.mkdirSync("artifacts/visual",{recursive:true});
  for(const [width,height] of [[320,568],[390,844],[480,640]]) {
    let before=false;
    const page=await browser.newPage({viewport:{width,height},hasTouch:true,reducedMotion:"reduce",serviceWorkers:"block"});
    const errors=[];
    page.on("pageerror",error=>errors.push(error.message));
    await page.addInitScript(()=>{
      window.Telegram={WebApp:{initData:"synthetic-workout-layout",ready(){},expand(){},setHeaderColor(){},setBackgroundColor(){},showConfirm(_,cb){cb(false)}}};
      const active=new URLSearchParams(location.search).get("active")==="1";
      const sets=[
        {id:"long",exercise:"Приседания со штангой на плечах",set_number:3,reps:12,weight_kg:127.5},
        {id:"bodyweight",exercise:"Подтягивания с собственным весом",set_number:1,reps:18,weight_kg:null}
      ];
      window.fetch=async(_,options={})=>{
        const body=JSON.parse(options.body||"{}");
        let result;
        if(body.action==="bootstrap")result={telegram_user:{id:42,first_name:"Саша"},profile:{goal:"Набор мышечной массы и выносливость"},measurements:[],active_session:active?{id:"11111111-1111-4111-8111-111111111111",program_name:"Силовая тренировка",started_at:new Date().toISOString()}:null,active_sets:active?sets:[],stats:{sessions:8,sets:24,week_sessions:3,week_volume_kg:1775},capabilities:{delete_set:true}};
        else if(body.action==="programs")result={programs:[]};
        else if(body.action==="history")result={sessions:[]};
        else if(body.action==="exercise_history")result={history:[]};
        else throw Error("Unexpected synthetic layout action: "+body.action);
        return new Response(JSON.stringify(result),{status:200,headers:{"Content-Type":"application/json"}});
      };
    });
    await page.route("**/*",route=>{
      const u=new URL(route.request().url()),name=path.basename(u.pathname);
      if(u.hostname==="mock.local"&&["index.html","app.js","styles.css","comfort-motion.css","sound.js"].includes(name)){
        let body=fs.readFileSync(path.join(root,name),"utf8");
        if(before&&name==="comfort-motion.css")body=body.split(marker)[0];
        if(before&&name==="index.html")body=body.replace("Выбери программу или начни свободно.","Запусти занятие, добавляй упражнения и сохраняй каждый подход по мере выполнения.");
        return route.fulfill({contentType:name.endsWith(".css")?"text/css":name.endsWith(".js")?"application/javascript":"text/html",body});
      }
      if(u.hostname==="telegram.org")return route.fulfill({contentType:"application/javascript",body:""});
      return route.abort();
    });
    const load=async(active=false)=>{
      await page.goto("https://mock.local/index.html"+(active?"?active=1":""));
      await page.locator("#app").waitFor({state:"visible"});
      await page.waitForFunction(()=>document.querySelector("#connection").innerText.includes("Подключено"));
      await page.waitForFunction(()=>!document.querySelector("#recentWorkoutRows").innerText.includes("Загружаем"));
    };
    const geometry=()=>page.evaluate(()=>{
      const a=document.querySelector("#startWorkout"),r=a.getBoundingClientRect(),nav=document.querySelector(".bottom-nav").getBoundingClientRect();
      return {top:Math.round(r.top),bottom:Math.round(r.bottom),height:Math.round(r.height),navTop:Math.round(nav.top),scrollWidth:document.documentElement.scrollWidth,viewport:innerWidth};
    });
    try {
      // Reconstruct baseline order using the same elements and original stylesheet.
      before=true;
      await load();
      await page.evaluate(()=>{
        const today=document.querySelector("#todayWorkoutSection"),active=document.querySelector("#activeWorkout"),assistant=document.querySelector("#assistantCard");
        document.querySelector("#starterGuide").after(today,active);
        document.querySelector(".stats-grid").before(assistant);
        document.querySelector("#sessionDescription").textContent="Запусти занятие, добавляй упражнения и сохраняй каждый подход по мере выполнения.";
        window.scrollTo(0,0);
      });
      const old=await geometry();
      await page.screenshot({path:"artifacts/visual/miniapp-workout-before-"+width+".png"});
      before=false;
      await load();
      await page.evaluate(()=>window.scrollTo(0,0));
      const next=await geometry();
      await page.screenshot({path:"artifacts/visual/miniapp-workout-after-"+width+".png"});
      assert.ok(old.top>old.navTop,JSON.stringify({width,old}));
      assert.ok(next.top>=0&&next.bottom<=next.navTop+1&&next.height>=48,JSON.stringify({width,next}));
      assert.ok(next.scrollWidth<=next.viewport+1,JSON.stringify({width,next}));
      const goal=await page.locator("#statGoal").evaluate(el=>({visible:getComputedStyle(el).overflow==="visible",width:el.scrollWidth,client:el.clientWidth,lines:el.textContent}));
      assert.ok(goal.visible&&goal.width<=goal.client+1&&goal.lines.includes("выносливость"),JSON.stringify({width,goal}));
      assert.ok(await page.evaluate(()=>document.querySelector("#todayWorkoutSection").compareDocumentPosition(document.querySelector(".stats-grid"))&Node.DOCUMENT_POSITION_FOLLOWING));
      await load(true);
      await page.locator("#resumeWorkout").click();
      await page.waitForFunction(()=>document.querySelector("#activeWorkout").getBoundingClientRect().top>=document.querySelector(".topbar").getBoundingClientRect().bottom-1);
      await page.locator("#setList").evaluate(el=>el.scrollIntoView({block:"center",behavior:"instant"}));
      await page.screenshot({path:"artifacts/visual/miniapp-workout-sets-"+width+".png"});
      const sets=await page.locator(".set-row").evaluateAll(rows=>rows.map(row=>{
        const box=el=>el.getBoundingClientRect(),outer=box(row),name=box(row.querySelector("span")),metric=box(row.querySelector("b")),del=box(row.querySelector(".set-delete"));
        const overlap=(a,b)=>a.left<b.right-1&&a.right>b.left+1&&a.top<b.bottom-1&&a.bottom>b.top+1;
        return {width:row.scrollWidth,client:row.clientWidth,deleteWidth:del.width,deleteHeight:del.height,inside:[name,metric,del].every(r=>r.left>=outer.left-1&&r.right<=outer.right+1),overlap:overlap(name,metric)||overlap(name,del)||overlap(metric,del)};
      }));
      assert.equal(sets.length,2);
      assert.ok(sets.every(r=>r.width<=r.client+1&&r.deleteWidth>=44&&r.deleteHeight>=44&&r.inside&&!r.overlap),JSON.stringify({width,sets}));
      const del=page.locator('[data-delete-set="long"]');
      await del.evaluate(el=>el.scrollIntoView({block:"center",behavior:"instant"}));
      const tappable=await del.evaluate(el=>{const r=el.getBoundingClientRect();return el.contains(document.elementFromPoint(r.x+r.width/2,r.y+r.height/2));});
      assert.ok(tappable,"Delete control is obscured at "+width);
      assert.deepEqual(errors,[]);
      console.log("PASS workout-first layout",width+"x"+height,JSON.stringify({old,next,sets}));
    }finally{await page.close();}
  }
}


async function checkActiveWorkoutEntry(browser) {
  const marker="/* Compact active workout: three numeric inputs, clear timer and full-sized controls. */";
  fs.mkdirSync("artifacts/visual",{recursive:true});
  for(const [width,height] of [[320,568],[390,844]]) {
    for(const motion of ["reduce","no-preference"]) {
      let before=false;
      const page=await browser.newPage({viewport:{width,height},hasTouch:true,reducedMotion:motion,serviceWorkers:"block"});
      const errors=[];page.on("pageerror",error=>errors.push(error.message));
      await page.addInitScript(()=>{
        window.Telegram={WebApp:{initData:"synthetic-active-entry",ready(){},expand(){},setHeaderColor(){},setBackgroundColor(){},showConfirm(_,cb){cb(true)}}};
        let sets=[];
        const active={id:"11111111-1111-4111-8111-111111111111",program_name:"Тренировка по плану",program_slug:"synthetic-plan",program_week:1,program_day:"Пн",started_at:new Date().toISOString()};
        window.fetch=async(_,options={})=>{
          const body=JSON.parse(options.body||"{}");let result;
          if(body.action==="bootstrap")result={telegram_user:{id:42,first_name:"Саша"},profile:{goal:"Сила"},measurements:[],active_session:active,active_sets:sets,stats:{sessions:4,sets:sets.length,week_sessions:2,week_volume_kg:0},capabilities:{delete_set:true}};
          else if(body.action==="programs")result={programs:[{slug:"synthetic-plan",title:"Тренировка по плану",owned:true}]};
          else if(body.action==="program_detail")result={owned:true,program:{title:"Тренировка по плану"},content:{weeks:[["Неделя 1","Пн: Жим лёжа 1×8 · отдых 60 с; Тяга верхнего блока 1×10 · отдых 120 с; Планка 1×10 · отдых 0 с"]]}};
          else if(body.action==="history")result={sessions:[]};
          else if(body.action==="exercise_history")result={history:[]};
          else if(body.action==="save_set"){sets=[...sets,{id:"set-"+sets.length,exercise:body.exercise,set_number:body.set_number,reps:body.reps,weight_kg:body.weight_kg}];result={sets};}
          else throw Error("Unexpected active-workout fixture action: "+body.action);
          return new Response(JSON.stringify(result),{status:200,headers:{"Content-Type":"application/json"}});
        };
      });
      await page.route("**/*",route=>{
        const u=new URL(route.request().url()),name=path.basename(u.pathname);
        if(u.hostname==="mock.local"&&["index.html","app.js","styles.css","comfort-motion.css","sound.js"].includes(name)){
          let body=fs.readFileSync(path.join(root,name),"utf8");
          if(before&&name==="comfort-motion.css")body=body.split(marker)[0];
          if(before&&name==="index.html")body=body.replace("Повторы<input","Повторения<input").replace('class="eyebrow">ОТДЫХ</span>','class="eyebrow">ОТДЫХ МЕЖДУ ПОДХОДАМИ</span>');
          // Restore original manual click handlers to reproduce their exact bug.
          if(before&&name==="app.js"){
            body=body.replace('$("restStart").addEventListener("click",()=>startRest());','$("restStart").addEventListener("click",startRest);');
            body=body.replace('$("restReset").addEventListener("click",resetRest);','$("restReset").addEventListener("click",()=>{stopRest();$("restDisplay").textContent="01:30";});');
          }
          return route.fulfill({contentType:name.endsWith(".css")?"text/css":name.endsWith(".js")?"application/javascript":"text/html",body});
        }
        if(u.hostname==="telegram.org")return route.fulfill({contentType:"application/javascript",body:""});
        return route.abort();
      });
      const resume=async()=>{
        await page.locator("#resumeWorkout").click();
        await page.waitForFunction(()=>{
          const top=document.querySelector("#activeWorkout").getBoundingClientRect().top,header=document.querySelector(".topbar").getBoundingClientRect().bottom;
          return top>=header-1&&top<header+40;
        });
        await page.evaluate(async()=>{
          let old=scrollY,stable=0;
          for(let i=0;i<80;i++){await new Promise(r=>requestAnimationFrame(r));const now=scrollY;stable=Math.abs(old-now)<1?stable+1:0;old=now;if(stable>=5)break;}
        });
      };
      const load=async()=>{
        await page.goto("https://mock.local/index.html");
        await page.locator("#app").waitFor({state:"visible"});
        await page.waitForFunction(()=>document.querySelector("#exercise").value==="Жим лёжа"&&document.querySelector("#restDisplay").textContent==="01:00");
        await resume();
      };
      const geometry=()=>page.evaluate(()=>{
        const box=s=>document.querySelector(s).getBoundingClientRect(),save=box("#saveSet"),nav=box(".bottom-nav");
        const fields=["#setNumber","#reps","#weight"].map(s=>{const r=box(s);return{top:Math.round(r.top),width:Math.round(r.width),height:Math.round(r.height)}});
        const tappable=document.querySelector("#saveSet").contains(document.elementFromPoint(save.x+save.width/2,save.y+save.height/2));
        return{top:Math.round(save.top),bottom:Math.round(save.bottom),height:Math.round(save.height),navTop:Math.round(nav.top),fields,tappable,scroll:document.documentElement.scrollWidth,viewport:innerWidth};
      });
      const timer=async()=>{const t=await page.locator("#restDisplay").innerText();const a=t.split(":").map(Number);return a[0]*60+a[1]};
      try {
        before=true;await load();
        const old=await geometry();
        await page.screenshot({path:"artifacts/visual/miniapp-active-form-before-"+width+"-"+motion+".png"});
        await page.locator("#restStart").click();const oldStart=await timer();
        assert.ok(oldStart>=89&&oldStart<=90,JSON.stringify({width,motion,oldStart}));
        await page.locator("#restReset").click();assert.equal(await timer(),90);
        before=false;await load();
        const next=await geometry();
        await page.screenshot({path:"artifacts/visual/miniapp-active-form-after-"+width+"-"+motion+".png"});
        assert.ok(next.bottom<=next.navTop+1&&next.tappable&&next.height>=48,JSON.stringify({width,motion,next}));
        assert.ok(next.fields.every(r=>r.height>=48&&r.width>=44&&r.top===next.fields[0].top),JSON.stringify({width,motion,next}));
        assert.ok(next.scroll<=next.viewport+1,JSON.stringify({width,motion,next}));
        assert.ok(next.bottom<old.bottom,JSON.stringify({width,motion,old,next}));
        assert.equal(await page.locator("#weight").getAttribute("inputmode"),"decimal");
        assert.equal(await page.locator("#reps").getAttribute("inputmode"),"numeric");
        await page.locator("#restStart").click();assert.ok((await timer())>=58&&(await timer())<=60);
        await page.locator("#restReset").click();assert.equal(await timer(),60);
        await page.locator("#restDisplay").evaluate(el=>el.closest(".rest-card").scrollIntoView({block:"center",behavior:"instant"}));
        await page.screenshot({path:"artifacts/visual/miniapp-active-rest-"+width+"-"+motion+".png"});
        const restControls=await page.locator(".rest-card").evaluate(el=>{
          const box=x=>x.getBoundingClientRect(),outer=box(el),t=box(el.querySelector("#restDisplay")),buttons=[...el.querySelectorAll("button")].map(box);
          const overlap=(a,b)=>a.left<b.right-1&&a.right>b.left+1&&a.top<b.bottom-1&&a.bottom>b.top+1;
          return{inside:[t,...buttons].every(r=>r.left>=outer.left-1&&r.right<=outer.right+1),height:buttons.map(r=>r.height),overlap:buttons.some(b=>overlap(t,b))||overlap(buttons[0],buttons[1])};
        });
        assert.ok(restControls.inside&&!restControls.overlap&&restControls.height.every(h=>h>=44),JSON.stringify({width,motion,restControls}));
        // Save the first planned set, automatically advance, but use completed set's rest.
        await page.locator("#saveSet").click();
        await page.waitForFunction(()=>document.querySelector("#exercise").value==="Тяга верхнего блока");
        assert.ok((await timer())>=58&&(await timer())<=60);
        if(await page.evaluate(()=>matchMedia("(pointer:coarse)").matches))assert.notEqual(await page.evaluate(()=>document.activeElement?.id),"reps");
        await page.locator("#restReset").click();assert.equal(await timer(),120);
        await page.locator("#restStart").click();assert.ok((await timer())>=118&&(await timer())<=120);
        await page.waitForFunction(()=>Date.now()>=nextSetAllowedAt);
        await page.locator("#saveSet").click();
        await page.waitForFunction(()=>document.querySelector("#exercise").value==="Планка");
        assert.ok((await timer())>=118&&(await timer())<=120);
        await page.locator("#restReset").click();assert.equal(await timer(),0);
        await page.locator("#restStart").click();assert.equal(await timer(),0);
        assert.equal(await page.evaluate(()=>restInterval===null),true);
        await page.waitForFunction(()=>Date.now()>=nextSetAllowedAt);
        await page.locator("#saveSet").click();
        await page.waitForFunction(()=>document.querySelector("#setCount").innerText==="3 подходов");
        assert.equal(await timer(),0);
        assert.equal(await page.evaluate(()=>restInterval===null),true);
        await page.locator("#exercise").fill("Другое упражнение");
        await page.locator("#exercise").press("Tab");
        await page.waitForFunction(()=>document.querySelector("#restDisplay").textContent==="01:30");
        assert.deepEqual(errors,[]);
        console.log("PASS active workout entry",width+"x"+height,motion,JSON.stringify({old,next,oldStart,restControls}));
      }finally{await page.close();}
    }
  }
}

(async () => {
  const browser = await chromium.launch({ headless: true });
  try {
    await checkWorkoutFirstLayout(browser);
    await checkActiveWorkoutEntry(browser);
    await checkConcurrentProfileSettings(browser);
    for (const width of [320, 390, 480, 1440]) {
      const page = await browser.newPage({ hasTouch:true, viewport: { width, height: width===480 ? 640 : 844 }, reducedMotion: "reduce" });
      const errors = [];
      page.on("pageerror", error => errors.push(error.message));
      // Synthetic state only. Never send a real request to Telegram or Supabase.
      await page.addInitScript(() => {
        window.Telegram = { WebApp: { initData: "synthetic-only", ready(){}, expand(){}, setHeaderColor(){}, setBackgroundColor(){}, showConfirm(_, cb){cb(!window.cancelConfirm)}, HapticFeedback: { notificationOccurred(){}, impactOccurred(){} } } };
        const elapsedTest=location.search==="?elapsed";
        if(elapsedTest)Date.now=()=>Date.UTC(2026,11,31,18);
        window.writes=[];
        const chat=new URLSearchParams(location.search).get("chat");
        if(chat){
          window.calls=[];window.taps=[];window.closes=0;window.bridgeEvents=[];
          const sdk=window.Telegram.WebApp;
          sdk.platform="ios";
          if(chat!=="missing")sdk.openTelegramLink=url=>{
            window.calls.push(url);window.bridgeEvents.push("open");
            if(chat==="throw")throw Error("bridge unavailable");
          };
          if(chat!=="no-close")sdk.close=()=>{
            window.closes++;window.bridgeEvents.push("close");
            if(chat==="close-throw")throw Error("close unavailable");
          };
          sdk.isVersionAtLeast=()=>chat!=="legacy";
          sdk.sendData=sdk.switchInlineQuery=()=>window.writes.push("unexpected bridge action");
          if(chat==="empty")sdk.initData="";
          if(chat==="outside")delete window.Telegram;
        }
        let sets = [
          { id:"s1", exercise:"Жим гантелей лёжа", set_number:1, reps:10, weight_kg:20 },
          { id:"s2", exercise:"Жим гантелей лёжа", set_number:2, reps:10, weight_kg:20 },
        ];
        let finished = false, sessions = 0, week = 0, volume = 0;
        const active = { id:"11111111-1111-4111-8111-111111111111", program_name:"Тестовая тренировка", started_at:new Date(Date.now()-(elapsedTest?991*60000:0)).toISOString() };
        window.deleteRequests = 0;
        if(sessionStorage.getItem("mockCloud")==="1")window.mockFeatures={capabilities:{delete_set:true},library_available:true,library_client_version:2,user_library:JSON.parse(sessionStorage.getItem("mockLibrary")||'{"custom_workout_plans":[],"favorite_exercises":[]}'),library_revision:Number(sessionStorage.getItem("mockLibraryRevision")||1)};

        let notificationSettings={training:false,achievements:true,habits:false,messages:true};
        window.fetch = async (url, options = {}) => {
          const body = JSON.parse(options.body || "{}");
          if((elapsedTest||chat) && !["bootstrap","programs","history","exercise_history"].includes(body.action))window.writes.push(body.action);
          let result;
          switch(body.action) {
            case "bootstrap": result = { telegram_user:{id:42,first_name:"Тест"}, profile:{goal:"Сила и выносливость"}, measurements:[], active_session:finished?null:active, active_sets:finished?[]:sets, stats:{sessions,sets:15+sets.length,week_sessions:week,week_volume_kg:volume}, ...window.mockFeatures }; break;
            case "save_user_library": {
              if(!window.mockFeatures||body.revision!==window.mockFeatures.library_revision){result={conflict:true,revision:window.mockFeatures?.library_revision||0,user_library:window.mockFeatures?.user_library};break;}
              window.mockFeatures={...window.mockFeatures,user_library:body.library,library_revision:body.revision+1};
              sessionStorage.setItem("mockLibrary",JSON.stringify(body.library));sessionStorage.setItem("mockLibraryRevision",String(body.revision+1));result={ok:true,revision:body.revision+1,user_library:body.library};break;
            }
            case "get_notifications":
              result=window.failNotifications ? {error:"offline"} : {settings:{...notificationSettings}};
              break;
            case "save_notifications":
              (window.savedNotifications??=[]).push(body.settings);
              Object.assign(notificationSettings,body.settings);result={ok:true};
              break;
            case "program_detail": result={program:{title:"Тест"},owned:false};break;
            case "programs": result = { programs:Array.from({length:6},(_,i)=>({title:"План "+i,slug:"plan"+i,price:100,currency:"BYN",owned:true,description:"Тест"})) }; break;
            case "history":
              if(window.holdDiary){
                await new Promise(resolve=>{window.releaseDiary=resolve;});
                result={sessions:[{program_name:"Старая запись",workout_date:"2020-01-01",exercises:[]}]};
                break;
              }
              result = { sessions:finished?[{program_name:"Тестовая тренировка",workout_date:"2026-12-31",set_count:sets.length,duration_minutes:20,volume_kg:volume,exercises:[]}]:[] }; break;
            case "save_set": sets=[...sets,{id:"s3",exercise:body.exercise,set_number:body.set_number,reps:body.reps,weight_kg:body.weight_kg}]; result={sets}; break;
            case "delete_set": window.deleteRequests++; sets=sets.filter(s=>s.id!==body.set_id);result={sets};break;
            case "finish_workout": finished=true;sessions=1;week=1;volume=432;result={ok:true};break;
            case "exercise_history":
              result={history:body.exercise==="Жим штанги лёжа" ? [{weight_kg:80,reps:6,set_number:1}] : []};
              break;
            default: throw Error("Unexpected synthetic API action: "+body.action);
          }
          return new Response(JSON.stringify(result),{status:200,headers:{"Content-Type":"application/json"}});
        };
      });
      await page.route("**/*", route => {
        const u = new URL(route.request().url());
        if (u.hostname === "host.mock.local") return route.fulfill({contentType:"text/html",
          body:'<style>body{margin:0}iframe{border:0;display:block}</style><iframe name="telegram" width="480" height="640" src="https://mock.local/index.html"></iframe>'});
        if (u.hostname === "mock.local") {
          const name = path.basename(u.pathname), file = path.join(root,name);
          if (!["index.html","app.js","styles.css","comfort-motion.css","sound.js"].includes(name)) return route.fulfill({status:404,body:""});
          const type = name.endsWith(".css") ? "text/css" : name.endsWith(".js") ? "application/javascript" : "text/html";
          return route.fulfill({ contentType:type, body:fs.readFileSync(file) });
        }
        if (u.hostname === "telegram.org") return route.fulfill({ contentType:"application/javascript", body:"" });
        return route.abort();
      });
      if(width!==480)await checkChat(page,width);
      if(width===480){
        // Different origins, same site so Chromium permits the mock's localStorage.
        await page.emulateMedia({reducedMotion:"no-preference"});
        await page.goto("https://host.mock.local/");
        const frame=page.frame({name:"telegram"});
        await frame.waitForSelector("#activeWorkout");
        const trigger=frame.locator('.quick-card[data-tab="library"]');
        await frame.evaluate(()=>Promise.all(document.getAnimations().filter(a=>a.effect.getTiming().iterations!==Infinity).map(a=>a.finished)));
        await trigger.evaluate(el=>el.scrollIntoView({block:"center",behavior:"instant"}));
        await trigger.evaluate(el=>el.addEventListener("click",()=>{window.beforeOpen=scrollY;},{capture:true,once:true}));
        await trigger.click();
        // Telegram may resize the webview during the opening transition.
        await page.locator("iframe").evaluate(el=>{el.height=600;});
        await frame.waitForFunction(()=>innerHeight===600);
        await page.locator("iframe").evaluate(el=>{el.height=640;});
        await frame.waitForFunction(()=>innerHeight===640);
        // Wait past both entry animation and smooth scrolling, not just the
        // first frame in which the moving button crosses the visible area.
        await frame.evaluate(()=>Promise.all(document.querySelector("#tabPanel").getAnimations().map(a=>a.finished)));
        await frame.waitForFunction(()=> {
          const y=scrollY;
          return new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(()=>resolve(scrollY===y))));
        });
        const hit=await frame.evaluate(()=>{
          const button=document.querySelector("#closeTab"), r=button.getBoundingClientRect();
          return {header:document.querySelector(".topbar").getBoundingClientRect().bottom,
            panel:document.querySelector("#tabPanel").getBoundingClientRect().top, top:r.top,
            focused:document.activeElement.id, clickable:button.contains(document.elementFromPoint(r.x+r.width/2,r.y+r.height/2))};
        });
        console.log("Animated iframe 480x640",hit);
        assert.equal(hit.header,68);
        assert.equal(hit.focused,"tabTitle");
        assert.ok(hit.panel>=hit.header && hit.top>=hit.header && hit.clickable);
        await frame.click("#closeTab");
        assert.ok(await trigger.evaluate(el=>document.activeElement===el));
        assert.ok(Math.abs(await frame.evaluate(()=>scrollY-window.beforeOpen))<=1);
        await page.emulateMedia({reducedMotion:"reduce"});
      }
      if(width!==480){
        const height=width===320?568:844;
        await page.setViewportSize({width,height});
        for(const reducedMotion of ["no-preference","reduce"]){
          await page.emulateMedia({reducedMotion});
          await page.goto("https://mock.local/index.html?elapsed");
          await page.waitForSelector("#resumeWorkout");
          assert.equal(await page.textContent("#elapsed"),"16:31:00");
          assert.match(await page.textContent("#sessionDescription"),/началась давно/);
          assert.match(await page.textContent("#elapsedHint"),/включая паузы/);
          await page.click("#resumeWorkout");
          await page.waitForFunction(()=>{
            const box=s=>document.querySelector(s).getBoundingClientRect();
            return box("#activeWorkout").top>=box(".topbar").bottom &&
              box("#elapsedHint").bottom<innerHeight && box("#elapsed").top>=box(".topbar").bottom;
          },null,{timeout:3000});
          assert.ok(await page.evaluate(()=>{
            const timer=document.querySelector("#elapsed"), r=timer.getBoundingClientRect();
            const title=document.querySelector("#activeWorkout h2").getBoundingClientRect();
            return timer.scrollWidth<=timer.clientWidth+1 && (r.left>=title.right || r.top>=title.bottom) &&
              document.documentElement.scrollWidth<=innerWidth;
          }));
          for(const selector of ["#saveSet","#finishWorkout"]){
            await page.locator(selector).evaluate(el=>el.scrollIntoView({block:"center",behavior:"instant"}));
            await page.locator(selector).click({trial:true,timeout:3000});
          }
          const samples=await page.evaluate(async()=>{
            const original=activeSession;
            const results=[];
            for(const age of [3599,3600,5400,21600,21601,null,"bad"]){
              const started_at=typeof age==="number"?new Date(Date.now()-age*1000).toISOString():age??undefined;
              window.mockFeatures={active_session:{...original,started_at}};
              await bootstrap();
              results.push([$("elapsed").textContent,$("sessionDescription").textContent,activeSession.id===original.id]);
            }
            return results;
          });
          assert.deepEqual(samples.map(x=>x[0]),["59:59","1:00:00","1:30:00","6:00:00","6:00:01","—","—"]);
          assert.ok(samples.every(x=>x[2]));
          assert.ok(samples.slice(0,4).every(x=>!x[1].includes("давно")));
          assert.match(samples[4][1],/началась давно/);
          assert.ok(samples.slice(5).every(x=>x[1].includes("неизвестно")));
          assert.equal(await page.textContent("#restDisplay"),"01:30");
          assert.deepEqual(await page.evaluate(()=>window.writes),[]);
          console.log("PASS elapsed",width,height,reducedMotion);
        }
        await page.setViewportSize({width,height:844});
      }
      await page.goto("https://mock.local/index.html");
      await page.locator("#app").waitFor({state:"visible"});
      if(width!==480){
        await page.evaluate(async()=>{
          window.mockFeatures={active_session:null,active_sets:[],profile:{},stats:{sessions:0,sets:0}};
          await bootstrap();
        });
        // No active session: both entry points target the workout picker.
        if(width===320)await page.setViewportSize({width,height:568});
        await page.evaluate(()=>{window.failNotifications=true;});
        await page.click(".quick-card[data-tab=notifications]");
        const save=page.locator("#saveNotifications");
        await page.waitForSelector("#saveNotifications:enabled");
        assert.equal(await save.innerText(),"Повторить загрузку");
        assert.equal(await page.locator("[data-notification]:disabled").count(),4);
        await page.evaluate(()=>{window.failNotifications=false;});
        await save.click();
        await page.waitForSelector("[data-notification]:enabled");
        assert.equal(await page.evaluate(()=>window.savedNotifications?.length||0),0);
        await page.uncheck('[data-notification="messages"]');
        await save.click();
        await page.waitForSelector("#saveNotifications:enabled");
        assert.deepEqual(await page.evaluate(()=>window.savedNotifications),[{messages:false}]);
        await page.click("#closeTab");
        const firstMeasurement=page.locator("#addFirstMeasurement");
        await firstMeasurement.evaluate(el=>el.scrollIntoView({block:"center",behavior:"instant"}));
        const origin=await page.evaluate(()=>scrollY);
        await firstMeasurement.click();
        await page.waitForFunction(()=>{
          const box=s=>document.querySelector(s).getBoundingClientRect();
          const weight=box("#measureWeight"), save=box("#saveMeasurement");
          return document.activeElement.id==="measurementTitle" &&
            box("#measurementTitle").top>=box(".topbar").bottom &&
            weight.height>0 && save.bottom<=(box(".bottom-nav").top||innerHeight) &&
            document.elementFromPoint(weight.x+weight.width/2,weight.y+weight.height/2)?.id==="measureWeight";
        },null,{timeout:3000});
        await page.keyboard.press("Tab");
        assert.equal(await page.evaluate(()=>document.activeElement.id),"measureWeight");
        await page.keyboard.press("Escape");
        assert.ok(await firstMeasurement.evaluate(el=>document.activeElement===el));
        assert.ok(Math.abs(await page.evaluate(()=>scrollY)-origin)<=1);
        await page.click(".quick-card[data-tab=programs]");
        const lastProgram=page.locator('[data-open-program="plan5"]');
        await lastProgram.evaluate(el=>el.scrollIntoView({block:"center",behavior:"instant"}));
        const listTop=await page.evaluate(()=>scrollY);
        await lastProgram.click();
        await page.waitForSelector("#backToPrograms");
        assert.equal(await page.evaluate(()=>document.activeElement.id),"backToPrograms");
        await page.keyboard.press("Escape");
        await lastProgram.waitFor();
        assert.ok(await lastProgram.evaluate(el=>{
          const r=el.getBoundingClientRect();
          return document.activeElement===el && r.top>=document.querySelector(".topbar").getBoundingClientRect().bottom &&
            r.bottom<=(document.querySelector(".bottom-nav").getBoundingClientRect().top||innerHeight);
        }));
        assert.ok(Math.abs(await page.evaluate(()=>scrollY)-listTop)<=1);
        await page.click("#closeTab");
        const starters=width<=649 ? ["#starterWorkoutLink","[data-bottom-workout]"] : ["#starterWorkoutLink"];
        for(const selector of starters){
          await page.evaluate(()=>window.scrollTo({top:0,behavior:"instant"}));
          await page.click(selector);
          await page.waitForFunction(()=>{
            const box=s=>document.querySelector(s).getBoundingClientRect();
            const header=box(".topbar"), title=box("#todayWorkoutSection h2");
            const picker=box("#workoutProgram"), start=box("#startWorkout");
            return title.top>=header.bottom && picker.height>0 && start.height>0 &&
              start.bottom<=(box(".bottom-nav").top||innerHeight) &&
              document.elementFromPoint(start.x+start.width/2,start.y+start.height/2)?.closest("#startWorkout");
          },null,{timeout:3000});
        }
        await page.evaluate(()=>{window.holdDiary=true;});
        await page.click(".quick-card[data-tab=history]");
        await page.click('[data-history-filter="30"]');
        assert.equal(await page.getAttribute('[data-history-filter="30"]',"aria-pressed"),"true");
        await page.evaluate(()=>{window.holdDiary=false;window.releaseDiary();});
        await page.waitForSelector("#historySummary strong");
        assert.equal(await page.locator("#historySummary strong").first().innerText(),"0");
        assert.match(await page.innerText("#historyRows"),/За последние 30 дней записей нет/);
        await page.click('[data-history-filter="all"]');
        assert.match(await page.innerText("#historyRows"),/Старая запись/);
        await page.click("#closeTab");
        if(width===320)await page.setViewportSize({width,height:844});
        await page.click(".quick-card[data-tab=history]");
        await page.waitForSelector("#historyRows");
        await page.click("#closeTab");
        await page.click(".quick-card[data-tab=library]");
        await page.click('[data-library-category="Избранное"]');
        await page.waitForSelector("#exerciseLibraryRows .empty-state");
        await page.click('[data-library-category="Все"]');
        const use=page.locator("[data-library-use]").last();
        await use.click({timeout:3000});
        assert.equal(await page.locator("#libraryPrompt").count(),1);
        await use.press("Enter");
        assert.equal(await page.locator("#libraryPrompt").count(),1);
        assert.ok(await use.evaluate(el=>el===document.activeElement));
        await page.waitForFunction(()=>{
          const r=document.querySelector("#libraryPrompt").getBoundingClientRect();
          return r.top>=document.querySelector(".topbar").getBoundingClientRect().bottom &&
            r.bottom<=(document.querySelector(".bottom-nav").getBoundingClientRect().top||innerHeight);
        },null,{timeout:2500});
        await page.reload();
        await page.waitForSelector("#app");
      }
      for(const tab of ["builder","templates","library","history","programs","profile","notifications"]){
        const card = page.locator(`.quick-card[data-tab="${tab}"]`);
        await card.evaluate(el=>el.scrollIntoView({block:"center",behavior:"instant"}));
        const top = await page.evaluate(()=>scrollY);
        await card.click();
        assert.ok(await page.locator("#tabTitle").evaluate(el=>document.activeElement===el));
        await page.waitForFunction(()=>["tabTitle","closeTab"].every(id=>{
          const rect=document.getElementById(id).getBoundingClientRect();
          return rect.top>=document.querySelector(".topbar").getBoundingClientRect().bottom && rect.bottom<=innerHeight;
        }),null,{timeout:2500});
        if(width===480 && tab==="library"){
          const hit = await page.evaluate(()=>{
            const button = document.querySelector("#closeTab");
            const r = button.getBoundingClientRect();
            return {header:document.querySelector(".topbar").getBoundingClientRect().bottom,
              top:r.top, clickable:button.contains(document.elementFromPoint(r.x+r.width/2,r.y+r.height/2))};
          });
          console.log("480x640",hit);
          assert.equal(hit.header,68);
          assert.ok(hit.top>=hit.header && hit.clickable);
          await page.click("#closeTab");
        }else if(tab==="library"){
          await page.fill("#exerciseSearch","присед");
          assert.ok(await page.locator("[data-library-use]").count()>0);
          await page.keyboard.press("Escape");
          assert.equal(await page.inputValue("#exerciseSearch"),"");
          await page.keyboard.press("Escape");
        }else{
          if(tab==="programs"){
            await page.click("[data-open-program]");
            await page.click("#backToPrograms");
            await page.waitForSelector("[data-open-program]");
          }
          await page.click("#closeTab");
        }
        assert.ok(await page.isHidden("#tabPanel"));
        assert.ok(await card.evaluate(el=>document.activeElement===el));
        assert.ok(Math.abs(await page.evaluate(()=>scrollY)-top)<=1);
      }
      assert.equal(await page.isVisible(".bottom-nav"),width<=649);
      if(width<=649){
        for(const target of ["[data-bottom-workout]", "[data-bottom-tab=history]", "[data-bottom-tab=profile]", "[data-bottom-home]"]){
          await page.click(target);
          assert.equal(await page.getAttribute(target,"aria-current"),"page");
          assert.equal(await page.isVisible("#tabPanel"),target.includes("bottom-tab"));
        }
      }
      // v6 returns server stats and sets without library or deletion support.
      assert.equal(await page.textContent("#connection"), "Подключено · планы и избранное на устройстве");
      assert.equal(await page.locator("[data-delete-set]").count(), 0);
      await page.evaluate(() => deleteSet("s1", document.createElement("button")));
      assert.equal(await page.evaluate(() => window.deleteRequests), 0);
      if (width <= 390) {
        for (const selector of ["#resumeWorkout", "[data-bottom-workout]"]) {
          await page.click(selector);
          await page.waitForFunction(() => {
            const rect = selector => document.querySelector(selector).getBoundingClientRect();
            const header = rect(".topbar"), timer = rect("#elapsed");
            const status = document.querySelector("#connection");
            return rect("#activeWorkout").top >= header.bottom && timer.top >= header.bottom &&
              timer.bottom <= innerHeight && status.scrollWidth <= status.clientWidth + 1 &&
              rect("#connection").bottom <= header.bottom && document.documentElement.scrollWidth <= innerWidth;
          }, null, {timeout:3000});
        }
      }
      await page.evaluate(async () => {
        window.mockFeatures = { capabilities:{delete_set:true}, library_available:true,library_client_version:2,
          user_library:{custom_workout_plans:[], favorite_exercises:[]}, library_revision:1 };
        sessionStorage.setItem("mockCloud","1");
        await bootstrap();
      });
      assert.equal(await page.textContent("#connection"), "Подключено · планы и избранное в облаке");
      assert.equal(await page.locator("[data-delete-set]").count(), 2);
      await page.waitForFunction(() => document.querySelector("#recentWorkoutRows").innerText.includes("Здесь появится"));
      assert.equal(await page.locator("#statSets").innerText(),"17");
      assert.equal(await page.locator("#setCount").innerText(),"2 подходов");
      await page.fill("#exercise","Жим штанги лёжа");
      await page.keyboard.press("Tab");
      await page.click("#usePreviousSet");
      assert.equal(await page.inputValue("#weight"),"80");
      assert.equal(await page.inputValue("#reps"),"6");
      await page.click(".quick-card[data-tab=library]");
      await page.fill("#exerciseSearch","Приседания с собственным весом");
      await page.click("#exerciseLibraryRows [data-library-use]");
      assert.equal(await page.inputValue("#weight"),"");
      assert.equal(await page.inputValue("#reps"),"10");
      await page.fill("#exercise","Жим штанги лёжа");
      await page.keyboard.press("Tab");
      await page.click("#usePreviousSet");
      await page.fill("#reps","12");
      // Resume an exercise with two sets already logged in this session.
      await page.click(".quick-card[data-tab=library]");
      const exerciseName="Жим гантелей лёжа";
      await page.fill("#exerciseSearch",exerciseName);
      await page.click("#exerciseLibraryRows [data-library-use]");
      assert.equal(await page.inputValue("#exercise"),exerciseName);
      assert.equal(await page.inputValue("#weight"),"");
      assert.equal(await page.inputValue("#reps"),"12");
      assert.equal(await page.inputValue("#setNumber"),"3");
      assert.ok(await page.isHidden("#tabPanel"));
      if(width<=649)assert.equal(await page.getAttribute("[data-bottom-workout]","aria-current"),"page");
      assert.ok(await page.locator("#activeWorkout h2").evaluate(el=>el===document.activeElement));
      await page.waitForFunction(()=>document.querySelector("#activeWorkout h2").getBoundingClientRect().top>=document.querySelector(".topbar").getBoundingClientRect().bottom &&
        document.querySelector("#elapsed").getBoundingClientRect().bottom<=innerHeight,null,{timeout:3000});
      await page.locator("#reps").fill("10");
      await page.locator("#weight").fill("22");
      await page.locator("#saveSet").click();
      await page.waitForFunction(() => document.querySelector("#statSets").innerText==="18");
      assert.equal(await page.locator("#setCount").innerText(),"3 подходов");
      await page.evaluate(()=>{window.cancelConfirm=true;});
      await page.locator('[data-delete-set="s3"]').click();
      await page.click("#finishWorkout");
      assert.equal(await page.evaluate(()=>window.deleteRequests),0);
      assert.ok(await page.isVisible("#activeWorkout"));
      await page.evaluate(()=>{window.cancelConfirm=false;});
      await page.locator('[data-delete-set="s3"]').click();
      await page.waitForFunction(() => document.querySelector("#statSets").innerText==="17");
      assert.equal(await page.locator("#setCount").innerText(),"2 подходов");
      assert.equal(await page.evaluate(() => window.deleteRequests), 1);
      await page.locator("#finishWorkout").click();
      await page.waitForFunction(() => document.querySelector("#statSessions").innerText==="1" && document.querySelector("#weekSessions").innerText==="1" && document.querySelector("#recentWorkoutRows").innerText.includes("Тестовая тренировка"));
      assert.equal(await page.locator("#statSets").innerText(),"17");
      assert.match(await page.locator("#weekVolume").innerText(),/432/);
      assert.equal(await page.locator("#starterGuide").isVisible(),false);
      assert.match(await page.locator("#achievementContent").innerText(),/Первый шаг/);
      await page.locator("#openFullHistory").click();
      await page.waitForFunction(() => document.querySelector("#historyRows")?.innerText.includes("Тестовая тренировка"));
      assert.equal(await page.locator("#tabPanel").isVisible(),true);
      await page.locator("#closeTab").click();
      assert.equal(await page.locator("#tabPanel").isVisible(),false);
      const sizes=await page.evaluate(() => ({scroll:document.documentElement.scrollWidth,viewport:innerWidth}));
      assert.ok(sizes.scroll<=sizes.viewport+1,JSON.stringify(sizes));
      assert.deepEqual(errors,[]);
      fs.mkdirSync("artifacts/visual",{recursive:true});
      await page.screenshot({path:"artifacts/visual/miniapp-dashboard-"+width+".png"});
      if(width!==480){
        await page.reload();
        await page.waitForSelector("#app");
        const builder=page.locator(".quick-card[data-tab=builder]");
        for(const [name,index] of [["План А","0"],["План Б","1"]]){
          await builder.click();
          await page.fill("#builderName",name);
          await page.selectOption("#builderExercise",index);
          await page.click("#builderAdd");
          await page.click("#builderSave");
          await page.click("#closeTab");
        }
        await builder.click();
        const plans=()=>page.evaluate(()=>readCustomPlans());
        const before=await plans();
        assert.equal(before.length,2);
        const original=before.find(p=>p.name==="План А");
        await page.click('[data-edit-plan="'+original.id+'"]');
        await page.fill("#builderName","План Б");
        await page.click("#builderSave");
        assert.deepEqual(await plans(),before);
        assert.match(await page.innerText("#builderStatus"),/таким названием уже есть/);
        await page.fill("#builderName","План В");
        await page.click("#builderSave");
        await page.click("#closeTab");
        await builder.click();
        const after=await plans();
        assert.equal(after.length,2);
        assert.equal(await page.evaluate(()=>JSON.parse(sessionStorage.getItem("mockLibrary")).custom_workout_plans.length),2);
        assert.equal(after.find(p=>p.id===original.id).name,"План В");
        assert.deepEqual(after.find(p=>p.name==="План Б"),before.find(p=>p.name==="План Б"));
        await page.click("#closeTab");
        assert.deepEqual(errors,[]);
      }
      console.log("PASS "+width+"px: initial total, save, delete, finish, weekly stats, recent workouts, achievement, diary, close and no overflow/errors.");
      await page.close();
    }
  } finally {
    await browser.close();
  }
})().catch(error => {console.error(error);process.exit(1)});
