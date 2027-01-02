const {chromium}=require("playwright");
const assert=require("node:assert/strict");
const fs=require("node:fs");
const html=fs.readFileSync("index.html","utf8");
function mock(mode){
  const signed={user:{id:"mock-id",email:"mock@example.invalid"}};
  const guest={data:{session:null},error:null};
  window.programReads=[];window.programWrites=0;
  window.catalogReads=0;window.catalogResolvers=[];window.catalogOffline=mode==="finder-offline";window.holdCatalog=mode==="finder-pending";
  const programs=[
    {id:"11111111-1111-4111-8111-111111111111",slug:"fat",title:"План А",description:"Тест А",price:149,currency:"BYN",is_published:true},
    {id:"22222222-2222-4222-8222-222222222222",slug:"mass",title:"План Б",description:"Тест Б",price:169,currency:"BYN",is_published:true},
  ];
  function query(rows=[],error=null,held=false){const q=new Proxy({}, {get(_,key){
    if(key==="then")return resolve=>{if(held)window.catalogResolvers.push(()=>resolve({data:rows,error}));else resolve({data:rows,error});};
    return ()=>{if(["insert","update","delete","upsert"].includes(key))window.programWrites++;return q;};
  }});return q;}
  function tableQuery(table){
    if(table==="programs"&&(mode==="finder-offline"||mode==="finder-pending")){
      window.catalogReads++;
      return query(window.catalogOffline?[]:programs,window.catalogOffline?{message:"offline"}:null,window.holdCatalog);
    }
    return query(mode==="program-race"&&table==="programs"?programs:[]);
  }
  window.reads=0;
  window.supabase={createClient:()=>({from:tableQuery,rpc:()=>query(),auth:{
    onAuthStateChange(fn){
      window.emit=fn;
      if(mode==="recovery")fn("PASSWORD_RECOVERY",signed);
      fn("INITIAL_SESSION",null);
    },
    getUser:async()=>({data:{user:signed.user}}),
    async getSession(){
      window.reads++;
      if(mode==="offline")throw Error("offline");
      if(mode==="error")return {data:null,error:Error("offline")};
      if(mode==="slow"||mode==="race")await new Promise(resolve=>{window.release=resolve;});
      if(mode==="program-race"&&window.holdProgramReads)await new Promise((resolve,reject)=>window.programReads.push({resolve,reject}));
      if(mode==="ui")window.setWorkoutDiaryUser=()=>{throw Error("mock UI failure")};
      return guest;
    }
  }})};
}
async function checkHeaderLayout(page){
  const original=page.viewportSize();
  await page.goto("https://form.invalid/?case=header#top",{waitUntil:"domcontentloaded"});
  if(await page.isVisible("#formAnalyticsReject"))await page.click("#formAnalyticsReject");
  const widths=original.width===1440?[901,1024,1200,1440]:[original.width];
  for(const width of widths){
    await page.setViewportSize({width,height:original.height});
    const mobile=width<=900;
    const nav=page.locator("#siteNav"),toggle=page.locator("#menuToggle");
    await page.waitForFunction(m=>!!document.querySelector("#menuToggle").getClientRects().length===m,mobile);
    if(mobile){
      await toggle.click();
      assert.equal(await toggle.getAttribute("aria-expanded"),"true");
      await page.locator('#siteNav a[data-view="programs"]').waitFor({state:"visible"});
    }
    const metrics=await page.evaluate(mobile=>{
      const selectors=mobile?["#top .logo","#menuToggle","#siteNav a[data-view=home]","#siteNav a[data-view=programs]"]:
        ["#top .logo","#siteNav a[data-view=programs]","#siteNav a[data-view=training]","#siteNav a[data-view=nutrition]","#siteNav a[data-view=about]:not(.compact-menu-link)","#siteNav a[data-view=profile]","#formContacts summary","#top .nav>.btn:not(#menuToggle)"];
      const boxes=selectors.map(selector=>{
        const el=document.querySelector(selector),r=el.getBoundingClientRect(),s=getComputedStyle(el);
        return {selector,rect:{x:r.x,y:r.y,right:r.right,bottom:r.bottom},h:el.offsetHeight,w:el.offsetWidth,font:parseFloat(s.fontSize),clipped:el.scrollWidth>el.clientWidth+1||el.scrollHeight>el.clientHeight+1,visible:r.width>0&&r.height>0};
      });
      const overlaps=[];
      for(let i=0;i<boxes.length;i++)for(let j=i+1;j<boxes.length;j++){
        const a=boxes[i].rect,b=boxes[j].rect;
        if(Math.min(a.right,b.right)-Math.max(a.x,b.x)>2&&Math.min(a.bottom,b.bottom)-Math.max(a.y,b.y)>2)overlaps.push([boxes[i].selector,boxes[j].selector]);
      }
      const header=document.querySelector("#top").getBoundingClientRect();
      return {boxes,overlaps,header:header.toJSON(),overflow:document.documentElement.scrollWidth>innerWidth};
    },mobile);
    assert.equal(metrics.overflow,false,JSON.stringify(metrics));
    assert.deepEqual(metrics.overlaps,[],JSON.stringify(metrics));
    for(const box of metrics.boxes){
      assert.ok(box.visible&&!box.clipped&&box.rect.x>=0&&box.rect.right<=width,JSON.stringify(metrics));
      if(box.selector!=="#top .logo")assert.ok(box.h>=44&&box.font>=14,JSON.stringify(metrics));
    }
    if(mobile){
      assert.equal(await toggle.evaluate(el=>el.offsetWidth>=44),true);
      await page.locator('#siteNav a[data-view="programs"]').click();
      await page.waitForFunction(()=>document.documentElement.dataset.activeScreen==="programs");
      assert.equal(await toggle.getAttribute("aria-expanded"),"false");
      await toggle.press("Enter");
      assert.equal(await toggle.getAttribute("aria-expanded"),"true");
      await page.keyboard.press("Escape");
      assert.equal(await toggle.getAttribute("aria-expanded"),"false");
      assert.ok(await toggle.evaluate(el=>document.activeElement===el));
    }else{
      const contacts=page.locator("#formContacts summary");
      await contacts.click();
      await page.waitForSelector("#formContacts[open] .header-socials");
      const social=await page.locator("#formContacts .header-socials a").evaluateAll(els=>els.map(e=>{
        const r=e.getBoundingClientRect();
        return {h:e.offsetHeight,inBounds:r.x>=0&&r.right<=innerWidth,hit:e.contains(document.elementFromPoint(r.x+r.width/2,r.y+r.height/2))};
      }));
      assert.equal(social.length,3);
      assert.ok(social.every(v=>v.h>=44&&v.inBounds&&v.hit),JSON.stringify(social));
      await contacts.press("Escape");
      assert.equal(await page.locator("#formContacts").evaluate(el=>el.open),false);
      await page.locator('#siteNav a[data-view="programs"]').click();
      await page.waitForFunction(()=>document.documentElement.dataset.activeScreen==="programs");
    }
    console.log("PASS FORM navigation",width,JSON.stringify(metrics));
    await page.locator("#top .logo").click();
    await page.waitForFunction(()=>document.documentElement.dataset.activeScreen==="home");
  }
  await page.setViewportSize(original);
}
async function checkDiary(page){
  async function visible(){
    await page.waitForSelector("#workoutDiary #diaryLogin:visible");
    await page.evaluate(async()=>{
      for(let frame=0;frame<3;frame++){
        await new Promise(requestAnimationFrame);
        const panel=document.querySelector("#workoutDiary");
        for(let el=panel;el;el=el.parentElement)
          if(getComputedStyle(el).opacity!=="1")throw Error("Transparent diary: "+el.className);
        for(const el of [panel.querySelector("h3"),panel.querySelector("#diaryLogin")]){
          const r=el.getBoundingClientRect();
          const points=el.id?[r.left+10,r.x+r.width/2,r.right-10]:[r.x+r.width/2];
          if(r.top<0||r.bottom>innerHeight||points.some(x=>!el.contains(document.elementFromPoint(x,r.y+r.height/2))))
            throw Error("Obscured "+el.textContent+" "+JSON.stringify(r));
        }
        if(location.hash!=="#workoutDiary"||document.documentElement.scrollWidth>innerWidth||
           panel.querySelector("#diarySyncStatus").textContent!=="Нужен вход"||
           ["diaryForm","diaryAnalytics"].some(id=>getComputedStyle(document.getElementById(id)).display!=="none"))
          throw Error("Invalid guest diary");
      }
    });
  }
  await page.goto("https://form.invalid/?case=switch#exercise-library");
  if(await page.isVisible("#formAnalyticsReject"))await page.click("#formAnalyticsReject");
  for(const from of ["#exercise-library > .wrap","#workoutDiary","#progress > .wrap"]){
    if(from.startsWith("#progress"))await page.click('#workoutDiary a[href="#progress"]');
    await page.click(from+' > .training-switch a[href="#workoutDiary"]');
    await visible();
  }
  if(page.viewportSize().width===1440 && await page.evaluate(()=>matchMedia("(prefers-reduced-motion: no-preference)").matches)){
    assert.ok(await page.evaluate(()=>matchMedia("(hover: hover) and (pointer: fine)").matches && !!document.querySelector(".depth-tilt")));
    const panel=page.locator("#workoutDiary");
    const geometry=()=>panel.evaluate(el=>[el.getBoundingClientRect().toJSON(),getComputedStyle(el).transform]);
    const before=await geometry();
    for(const target of ["h3","#diaryLogin"]){
      // Locator.hover may scroll to satisfy scroll margins, moving the viewport itself.
      const hit=panel.locator(target);
      const {x,y,width,height}=await hit.boundingBox();
      await page.mouse.move(x+width/2,y+height/2,{steps:5});
      assert.ok(await hit.evaluate(el=>el.matches(":hover")));
      await visible();
      assert.equal(await page.locator("#workoutDiary:is(.depth-tilt,.is-depth-active), #workoutDiary :is(.depth-tilt,.is-depth-active)").count(),0);
      assert.deepEqual(await geometry(),before);
    }
  }
  await page.click("#diaryLogin");
  await page.waitForSelector("#account #authEmail:visible");
  assert.equal(new URL(page.url()).hash,"#account");
  await page.goBack();await visible();
  await page.goForward();await page.waitForSelector("#account #authEmail:visible");
  await page.goBack();await visible();
  await page.goto("https://form.invalid/?case=direct#workoutDiary");
  await visible();
}
async function checkProgramOpening(page){
  await page.goto("https://form.invalid/?case=program-race#programs",{waitUntil:"domcontentloaded"});
  if(await page.isVisible("#formAnalyticsReject"))await page.click("#formAnalyticsReject");
  const a=page.locator("#cards [data-program=fat]"),b=page.locator("#cards [data-program=mass]");
  await a.waitFor({state:"visible"});await b.waitFor({state:"visible"});
  await page.waitForFunction(()=>document.getElementById("diarySyncStatus").textContent==="Нужен вход");
  await page.evaluate(()=>window.holdProgramReads=true);
  const title=page.locator("#modalTitle"),modal=page.locator("#modal"),close=page.locator("#modalCloseButton");
  const waiting=n=>page.waitForFunction(n=>window.programReads.length===n,n);
  const released=(i,error=false)=>page.evaluate(async({i,error})=>{
    if(error)window.programReads[i].reject(Error("delayed mock response"));
    else window.programReads[i].resolve();
    for(let frame=0;frame<3;frame++)await new Promise(requestAnimationFrame);
  },{i,error});
  const assertLoading=async name=>{
    await modal.waitFor({state:"visible"});assert.equal(await title.textContent(),name);
    assert.ok((await modal.textContent()).includes("Загружаем программу"));
    assert.equal(await close.evaluate(el=>document.activeElement===el),true);
    await page.waitForFunction(()=>{const el=document.getElementById("modalCloseButton"),r=el.getBoundingClientRect();return r.top>=0&&r.bottom<=innerHeight&&r.left>=0&&r.right<=innerWidth&&el.contains(document.elementFromPoint(r.x+r.width/2,r.y+r.height/2));});
  };
  const waitClosed=async()=>{
    await modal.waitFor({state:"hidden"});
    await page.waitForFunction(()=>!history.state?.formModal);
    await page.waitForSelector("#programs:visible");
    assert.equal(new URL(page.url()).hash,"#programs");
  };
  await a.click();await waiting(1);await assertLoading("План А");
  await close.click();await waitClosed();
  assert.ok(await a.evaluate(el=>el===document.activeElement),"Closing the loading modal restores focus to its program");
  await b.click();await waiting(2);await assertLoading("План Б");
  await released(1);await page.waitForSelector("#goToAccount:visible");
  assert.equal(await title.textContent(),"План Б");
  await released(0);assert.equal(await title.textContent(),"План Б","Late program A must not replace selected B");
  assert.equal(await page.evaluate(()=>sessionStorage.getItem("sashaPendingProgramAfterAuth")),"mass");
  await page.goBack();await waitClosed();
  await a.click();await waiting(3);await assertLoading("План А");
  await page.keyboard.press("Escape");await waitClosed();
  await released(2,true);assert.equal(await modal.isVisible(),false,"Late rejection must never reopen a closed dialog");
  assert.equal(await page.evaluate(()=>sessionStorage.getItem("sashaPendingProgramAfterAuth")),"mass");
  await a.click();await waiting(4);await assertLoading("План А");
  await page.goBack();await waitClosed();await released(3);
  assert.equal(await modal.isVisible(),false,"Browser Back must cancel the pending read");
  assert.equal(await page.evaluate(()=>window.programWrites),0);
  console.log("PASS cancellable program opening: loading, close/focus, latest selection, late rejection, Escape and Back",page.viewportSize().width);
}
async function checkFinderLayout(page,group){
  const options=page.locator('.finder-option[data-finder-group="'+group+'"]');
  await options.first().waitFor({state:"visible"});
  // Wait for the existing step-enter transition before measuring the layout.
  await page.waitForFunction(g=>[...document.querySelectorAll('.finder-option[data-finder-group="'+g+'"]')].every(e=>getComputedStyle(e.closest("fieldset")).opacity==="1"),group);
  const metrics=await options.evaluateAll(elements=>{
    const row=elements[0].parentElement, box=row.getBoundingClientRect();
    return {display:getComputedStyle(row).display,width:row.clientWidth,overflow:document.documentElement.scrollWidth>innerWidth,
      buttons:elements.map(e=>{
        const r=e.getBoundingClientRect(),s=getComputedStyle(e);
        return {x:r.x,y:e.offsetTop,w:e.offsetWidth,h:e.offsetHeight,font:parseFloat(s.fontSize),
          clipped:e.scrollWidth>e.clientWidth+1||e.scrollHeight>e.clientHeight+1||r.x<box.x-1||r.right>box.right+1};
      })};
  });
  assert.equal(metrics.overflow,false);
  assert.ok(metrics.buttons.every(b=>b.font>=15&&b.h>=48&&!b.clipped),JSON.stringify(metrics));
  if(page.viewportSize().width>=1200){
    assert.equal(metrics.display,"grid");
    const rows=[...new Set(metrics.buttons.map(b=>Math.round(b.y)))];
    assert.equal(rows.length,group==="goal"?2:1,JSON.stringify(metrics));
    for(const y of rows){
      const row=metrics.buttons.filter(b=>Math.round(b.y)===y);
      assert.equal(row.length,3,JSON.stringify(metrics));
      assert.ok(Math.max(...row.map(b=>b.w))-Math.min(...row.map(b=>b.w))<2,JSON.stringify(metrics));
      assert.ok(row.reduce((total,b)=>total+b.w,0)>=metrics.width*.94,JSON.stringify(metrics));
    }
  }
  console.log("PASS finder layout", page.viewportSize().width,group,JSON.stringify(metrics));
}
async function finderAnswers(page,goal,level,days){
  for(const [group,value] of [["goal",goal],["level",level],["days",days]]){
    await checkFinderLayout(page,group);
    await page.click('[data-finder-group="'+group+'"][data-value="'+value+'"]');
    await page.click(group==="days"?"#findMyProgram":"#finderNext");
  }
  await page.waitForSelector("#finderResult.open #openRecommendedProgram");
}
async function checkFinderRetry(page,mode){
  await page.goto("https://form.invalid/?case="+mode+"#programs",{waitUntil:"domcontentloaded"});
  if(await page.isVisible("#formAnalyticsReject"))await page.click("#formAnalyticsReject");
  await page.waitForFunction(()=>document.getElementById("diarySyncStatus").textContent==="Нужен вход");
  if(mode==="finder-offline"){
    await page.waitForSelector("#retryPrograms:visible");
    assert.equal(await page.evaluate(()=>window.catalogReads),2,"Initial failed catalog performs its automatic retry");
  }else{
    await page.waitForFunction(()=>window.catalogReads===1&&window.catalogResolvers.length===1);
  }
  await finderAnswers(page,"mass","experienced","4");
  const button=page.locator("#openRecommendedProgram"),modal=page.locator("#modal"),title=page.locator("#modalTitle");
  await button.click();
  if(mode==="finder-offline"){
    await page.waitForFunction(()=>document.getElementById("openRecommendedProgram").textContent==="Повторить открытие");
    assert.equal(await button.isEnabled(),true);
    assert.equal(await page.evaluate(()=>window.catalogReads),4,"Retry must perform two bounded catalog reads, not change only the label");
    assert.match(await page.locator(".finder-load-note").textContent(),/не удалось открыть/);
    await page.evaluate(()=>window.catalogOffline=false);
    await button.click();await page.waitForSelector("#goToAccount:visible");
    assert.equal(await title.textContent(),"План Б");
    assert.equal(await page.evaluate(()=>window.catalogReads),5,"Recovery must open the program with one fresh read");
  }else{
    assert.equal(await button.isDisabled(),true,"Pending catalog disables duplicate clicks");
    assert.match(await button.textContent(),/Загружаем/);
    assert.equal(await page.evaluate(()=>window.catalogReads),1,"Finder joins the initial pending request");
    const nav=page.viewportSize().width<=700?"#mobileAppNav":"#siteNav";
    await page.locator(nav+' a[data-view="training"]').click();
    await page.waitForFunction(()=>document.documentElement.dataset.activeScreen==="training");
    await page.locator(nav+' a[data-view="programs"]').click();
    await page.waitForSelector("#finderResult.open #openRecommendedProgram");
    await page.evaluate(()=>{window.holdCatalog=false;window.catalogResolvers[0]();});
    await page.waitForSelector("#cards [data-program=mass]:visible");
    await page.waitForFunction(()=>!document.getElementById("openRecommendedProgram").disabled);
    assert.equal(await modal.isVisible(),false,"Late catalog response must not open modal after leaving and returning");
    assert.equal(await button.textContent(),"Посмотреть программу");
    assert.equal(await page.evaluate(()=>window.catalogReads),1);
    await page.click("#secondaryFinderAction");
    await finderAnswers(page,"fat","beginner","3");
    await page.click("#openRecommendedProgram");await page.waitForSelector("#goToAccount:visible");
    assert.equal(await title.textContent(),"План А","New answers must open the new recommendation without another catalog request");
    assert.equal(await page.evaluate(()=>window.catalogReads),1);
  }
  assert.equal(await page.evaluate(()=>window.programWrites),0);
  console.log("PASS recommendation "+mode+": real retry, bounded requests, current navigation, correct program",page.viewportSize().width);
}
(async()=>{
 const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH||undefined});
 try{
  for(const width of [320,390,1440])for(const reducedMotion of ["reduce","no-preference"]){
   const context=await browser.newContext({viewport:{width,height:width===320?568:844},reducedMotion,serviceWorkers:"block"});
   const page=await context.newPage();
   page.setDefaultTimeout(4000);
   let mode,logs=[];
   page.on("pageerror",e=>logs.push("uncaught "+e.message));
   page.on("console",m=>{if(["warning","error"].includes(m.type()))logs.push(m.text())});
   await page.route("**/*",route=>{
     const url=new URL(route.request().url());
     if(url.origin==="https://form.invalid"&&url.pathname==="/")return route.fulfill({contentType:"text/html",body:html});
     if(url.pathname.includes("supabase-js"))return route.fulfill({contentType:"application/javascript",body:'('+mock.toString()+')("'+mode+'")'});
     if(url.origin==="https://form.invalid" && /^\/[\w.-]+\.(js|css)$/.test(url.pathname)&&fs.existsSync("."+url.pathname))return route.fulfill({path:"."+url.pathname});
     return route.fulfill({status:204,body:""});
   });
   for(mode of ["guest","slow","offline","error","recovery","race","ui"]){
    logs=[];
    await page.goto("https://form.invalid/?case="+mode+"#account",{waitUntil:"domcontentloaded"});
    if(mode==="slow"||mode==="race"){
      await page.waitForFunction(()=>!!window.release);
      await page.evaluate(race=>{
        if(race)window.emit("SIGNED_IN",{user:{id:"new",email:"new@example.invalid"}});
        window.emit("TOKEN_REFRESHED",null);

      },mode==="race");
    }
    if(mode==="race"||mode==="recovery")await page.waitForFunction(()=>!document.getElementById("authUser").hidden);
    // Resolve the old guest lookup only after the new account is on screen.
    if(mode==="slow"||mode==="race")await page.evaluate(()=>window.release());
    await page.waitForFunction(()=>document.getElementById("diarySyncStatus").textContent!=="Проверяем аккаунт…");
    const state=await page.evaluate(()=>({
      status:authStatus.textContent,diary:document.getElementById("diarySyncStatus").textContent,
      user:authUser.textContent,reset:!saveNewPasswordBtn.hidden,reads:window.reads
    }));
    if(mode==="guest"){await checkHeaderLayout(page);await checkDiary(page);}
    if(mode==="race")assert.ok(await page.evaluate(()=>diaryLogin.hidden&&!diaryForm.hidden));
    const warnings=logs.filter(x=>/uncaught|Initial auth session|Auth UI|ReferenceError/.test(x));

    assert.ok(!warnings.some(x=>/uncaught|ReferenceError/.test(x)),warnings.join("\n"));
    if(mode==="offline"||mode==="error"){
      assert.match(state.status,/Не удалось проверить вход/);
      assert.match(state.status,/Локальные/);
      assert.equal(state.diary,"Вход не проверен");
    }else{
      assert.doesNotMatch(state.status,/Не удалось проверить вход/);
      assert.ok(!warnings.some(x=>x.includes("Initial auth session")));
      if(mode==="recovery"){assert.ok(state.reset);assert.match(state.status,/Письмо подтверждено/)}
      else if(mode==="race")assert.match(state.user,/new@example.invalid/);
      else if(mode==="ui"){assert.ok(warnings.some(x=>x.includes("Auth UI")));assert.match(state.status,/Не удалось обновить кабинет/)}
      else {assert.equal(state.diary,"Нужен вход");assert.match(state.status,/Войди/);assert.equal(state.reads,1)}
    }
   }
   mode="program-race";logs=[];await checkProgramOpening(page);
   assert.ok(!logs.some(x=>/uncaught|ReferenceError/.test(x)),logs.join("\n"));
   for(mode of ["finder-offline","finder-pending"]){logs=[];await checkFinderRetry(page,mode);assert.ok(!logs.some(x=>/uncaught|ReferenceError/.test(x)),logs.join("\n"));}
   console.log("PASS",width,reducedMotion);
   await context.close();
  }
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
