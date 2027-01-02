const {chromium}=require("playwright");
const assert=require("node:assert/strict");
const fs=require("node:fs");
const html=fs.readFileSync("index.html","utf8");
function mock(mode){
  const signed={user:{id:"mock-id",email:"mock@example.invalid"}};
  const guest={data:{session:null},error:null};
  const query=new Proxy({}, {get(_,key){
    if(key==="then")return resolve=>resolve({data:[],error:null});
    return ()=>query;
  }});
  window.reads=0;
  window.supabase={createClient:()=>({from:()=>query,rpc:()=>query,auth:{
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
      if(mode==="ui")window.setWorkoutDiaryUser=()=>{throw Error("mock UI failure")};
      return guest;
    }
  }})};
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
   console.log("PASS",width,reducedMotion);
   await context.close();
  }
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
