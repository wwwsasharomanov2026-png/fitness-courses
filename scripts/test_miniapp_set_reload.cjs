const { chromium } = require("playwright");
const assert = require("node:assert/strict");
const path = require("node:path");

(async () => {
  const browser = await chromium.launch({executablePath: process.env.CHROMIUM_PATH || undefined});
  try {
    const page = await browser.newPage({isMobile:true,hasTouch:true,viewport:{width:390,height:844}, reducedMotion:"reduce"});
    page.setDefaultTimeout(3000);
    await page.route("**/*", route => {
      const url = new URL(route.request().url());
      if (url.hostname !== "mock.local" || !/^\/(index.html|app.js|styles.css|comfort-motion.css|sound.js)$/.test(url.pathname)) return route.abort();
      return route.fulfill({path:path.join(__dirname,"../miniapp",url.pathname)});
    });
    let session=null;
    const sets=new Map(), requests=[];
    await page.exposeFunction("mockApi", body=>{
      switch(body.action){
        case "bootstrap":return {telegram_user:{id:101},active_session:session,active_sets:[...sets.values()],stats:{sets:sets.size}};
        case "history":case "exercise_history":return {sessions:[],history:[]};
        case "programs":return {programs:[]};
        case "start_workout":
          session={id:"11111111-1111-4111-8111-111111111111",started_at:new Date().toISOString()};
          return {session};
        case "save_set":
          requests.push(body);
          sets.set(body.client_set_id,{...body,id:body.client_set_id});
          if(requests.length===2)throw Error("lost response");
          return {sets:[...sets.values()]};
        default:throw Error(body.action);
      }
    });
    await page.addInitScript(()=>{
      window.Telegram={WebApp:{ready(){},expand(){},initData:"mock"}};
      window.fetch=async(_,options)=>new Response(JSON.stringify(await window.mockApi(JSON.parse(options.body))));
    });
    await page.goto("https://mock.local/index.html");
    await page.tap("#startWorkout");
    await page.fill("#exercise","Приседание");
    await page.fill("#weight","20");
    await page.fill("#reps","8");
    await page.tap("#saveSet");
    await page.waitForFunction(()=>document.querySelector("#setNumber").value==="2");
    await page.waitForTimeout(450);
    await page.fill("#reps","7");
    await page.tap("#saveSet");
    await page.getByText("Повторить сохранение",{exact:true}).waitFor();
    await page.reload();
    await page.tap("#resumeWorkout");
    assert.equal(await page.locator("#setList .set-row").count(),2);
    assert.equal(await page.inputValue("#reps"),"7");
    const save=page.locator("#saveSet");
    await save.evaluate(e=>e.scrollIntoView({block:"center",behavior:"instant"}));
    await page.waitForTimeout(450);
    const r=await save.boundingBox();
    const tap=()=>page.touchscreen.tap(r.x+r.width/2,r.y+r.height/2);
    await tap();
    await page.waitForTimeout(110);
    await tap();
    await page.waitForTimeout(250);
    assert.equal(requests.length,3);
    assert.ok(requests.every(x=>x.session_id===session.id));
    assert.deepEqual(requests[1],requests[2]);
    assert.equal(sets.size,2);
    assert.equal(await page.innerText("#statSets"),"2");
    await page.reload();
    await page.locator("#resumeWorkout").waitFor();
    assert.equal(await page.locator("#setList .set-row").count(),2);
    assert.deepEqual([...sets.values()].map(x=>x.reps),[8,7]);
    console.log("PASS: session restored, two saved sets, no duplicate after rapid retry");
  } finally {await browser.close();}
})().catch(error=>{console.error(error);process.exitCode=1;});
