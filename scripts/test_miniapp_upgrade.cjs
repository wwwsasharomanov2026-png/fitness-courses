const { chromium } = require("playwright");
const http = require("node:http");
const fs = require("node:fs");
const path = require("node:path");
const assert = require("node:assert/strict");

// Use real browser HTTP caching. Playwright routing would disable it.
(async () => {
  const root = path.resolve(__dirname, "..");
  let old = true;
  const server = http.createServer((req, res) => {
    const send = (type, body) => {
      res.setHeader("Content-Type", type);
      res.setHeader("Cache-Control", "public, max-age=600");
      res.end(body);
    };
    if (req.url === "/sw.js") return send("text/javascript", fs.readFileSync(path.join(root,"sw.js")));
    if (req.url === "/miniapp/") {
      const html = fs.readFileSync(path.join(root,"miniapp/index.html"),"utf8");
      return send("text/html", old ? '<script src="./app.js?v=capabilities-20270101"></script>' :
        html.replace(/<script src="https:[^>]+><\/script>/g,""));
    }
    if (req.url === "/miniapp/app.js?v=capabilities-20270101") return send("text/javascript","window.oldBundle=true");
    if (/^\/miniapp\/(app|sound)\.js\?/.test(req.url)) {
      return send("text/javascript",fs.readFileSync(path.join(root,"miniapp",req.url.split("?")[0].split("/").pop())));
    }
    send("text/html",'<a href="/miniapp/">Open</a>');
  });
  const browser = await chromium.launch({headless:true, executablePath:process.env.CHROMIUM_PATH || undefined});
  try {
    await new Promise(resolve=>server.listen(0,"127.0.0.1",resolve));
    const entry = "http://127.0.0.1:"+server.address().port+"/";
    const page = await browser.newPage();
    await page.goto(entry);
    await page.evaluate(async()=>{
      await navigator.serviceWorker.register("/sw.js");
      await navigator.serviceWorker.ready;
      localStorage.setItem("draft","keep");
    });
    await page.click("a");
    await page.waitForURL(entry+"miniapp/",{waitUntil:"load"});
    assert.equal(await page.evaluate(()=>window.oldBundle),true);
    await page.goto(entry);
    old = false;
    await page.evaluate(()=>new Promise(resolve=>{
      const frame = document.createElement("iframe");
      frame.name = "telegram";
      frame.width = 480;
      frame.height = 640;
      frame.onload = ()=>resolve();
      frame.src = "/miniapp/";
      document.body.append(frame);
    }));
    const app = page.frame({name:"telegram"});
    assert.equal(await app.evaluate(()=>window.oldBundle),undefined,"stale Mini App entry");
    assert.equal(await app.evaluate(()=>typeof openTab),"function");
    assert.equal(await page.evaluate(()=>localStorage.getItem("draft")),"keep");
    console.log("PASS Mini App cached upgrade");
  } finally {
    await browser.close();
    server.close();
  }
})().catch(error=>{console.error(error);process.exitCode=1;});
