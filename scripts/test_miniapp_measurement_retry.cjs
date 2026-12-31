const { chromium } = require("playwright");
const assert = require("node:assert/strict");
const path = require("node:path");

(async () => {
  const browser = await chromium.launch({executablePath: process.env.CHROMIUM_PATH || undefined});
  try {
    const page = await browser.newPage({viewport:{width:390,height:844}, reducedMotion:"reduce"});
    page.setDefaultTimeout(3000);
    await page.route("**/*", route => {
      const url = new URL(route.request().url());
      if (url.hostname !== "mock.local" || !/^\/(index.html|app.js|styles.css|comfort-motion.css|sound.js)$/.test(url.pathname)) return route.abort();
      return route.fulfill({path:path.join(__dirname,"../miniapp",url.pathname)});
    });
    await page.addInitScript(() => {
      window.Telegram = {WebApp:{ready(){},expand(){},initData:"mock"}};
      window.account = 101;
      window.requests = [];
      const records = new Map();
      window.fetch = async (_, options) => {
        const body = JSON.parse(options.body);
        const reply = data => new Response(JSON.stringify(data));
        if (body.action === "bootstrap") return reply({telegram_user:{id:account}, measurements:[]});
        if (body.action === "programs") return reply({programs:[]});
        if (body.action === "history") return reply({sessions:[]});
        if (body.action !== "save_measurement") throw Error(body.action);
        requests.push({account,...body});
        records.set(account+":"+body.client_operation_id, body);
        if (requests.length === 1) throw Error("lost response");
        return reply({measurements:[...records.values()]});
      };
    });
    await page.goto("https://mock.local/index.html");
    await page.click('[data-bottom-tab="profile"]');
    const switchTo = id => page.evaluate(async id => { window.account=id; await bootstrap(); },id);
    await page.fill("#measureWeight","73.5");
    await page.fill("#measureHeight","172");
    await page.click("#saveMeasurement");
    await page.getByText(/lost response/).waitFor();
    await switchTo(202);
    assert.equal(await page.inputValue("#measureWeight"),"");
    assert.equal(await page.inputValue("#measureHeight"),"");
    assert.equal(await page.textContent("#measurementStatus"),"");
    await switchTo(101);
    assert.equal(await page.inputValue("#measureWeight"),"73.5");
    assert.equal(await page.inputValue("#measureHeight"),"172");
    await page.click("#saveMeasurement");
    await page.getByText("Измерение сохранено.").waitFor();
    const calls = await page.evaluate(()=>requests);
    assert.equal(calls.length,2);
    assert.equal(calls[0].account,101);
    assert.ok(calls[0].client_operation_id);
    assert.deepEqual(calls[1],calls[0]);
    assert.equal(await page.locator(".measurement-list > div").count(),1);
    assert.equal(await page.evaluate(()=>localStorage.getItem(pendingMeasurementStorageKey)),null);
    console.log("PASS: A → B → A, lost response, same operation ID, one measurement");
  } finally { await browser.close(); }
})().catch(error=>{console.error(error);process.exitCode=1;});
