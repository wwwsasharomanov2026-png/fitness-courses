import { chromium } from "playwright";
import { mkdir, writeFile } from "node:fs/promises";
import { spawn } from "node:child_process";
import { setTimeout as delay } from "node:timers/promises";

const base = "http://127.0.0.1:4173";
const server = spawn("python", ["-m", "http.server", "4173", "--bind", "127.0.0.1"], { stdio: "ignore" });
const targets = [
  { path: "/", name: "home", desktop: true },
  { path: "/mentorship/", name: "mentorship" },
  { path: "/programs/fat/", name: "program-fat" },
  { path: "/programs/mass/", name: "program-mass" },
  { path: "/programs/start/", name: "program-start" },
  { path: "/programs/strength/", name: "program-strength" },
  { path: "/miniapp/", name: "miniapp" },
];
const results = [];
let browser;
try {
  let ready = false;
  for (let attempt = 0; attempt < 30; attempt++) {
    try { const response = await fetch(base); if (response.ok) { ready = true; break; } } catch {}
    await delay(500);
  }
  if (!ready) throw new Error("Local static server did not start.");
  await mkdir("artifacts/visual", { recursive: true });
  browser = await chromium.launch({ headless: true });
  for (const target of targets) {
    const viewports = target.desktop
      ? [{ name: "desktop", width: 1440, height: 1000 }]
      : [];
    viewports.push({ name: "mobile", width: 390, height: 844 });
    for (const viewport of viewports) {
      const page = await browser.newPage({ viewport: { width: viewport.width, height: viewport.height }, deviceScaleFactor: 1 });
      const pageErrors = [];
      page.on("pageerror", error => pageErrors.push(error.message));
      const response = await page.goto(base + target.path, { waitUntil: "domcontentloaded", timeout: 45000 });
      await page.waitForTimeout(1200);
      const metrics = await page.evaluate(() => {
        const nav = document.querySelector(".mobile-app-nav");
        const navRect = nav ? nav.getBoundingClientRect() : null;
        const body = document.body;
        return {
          title: document.title,
          viewportWidth: window.innerWidth,
          documentWidth: document.documentElement.scrollWidth,
          documentHeight: Math.max(document.documentElement.scrollHeight, body.scrollHeight),
          horizontalOverflow: document.documentElement.scrollWidth > window.innerWidth + 2,
          mobileNavVisible: nav ? getComputedStyle(nav).display !== "none" && navRect.height > 0 : null,
          mobileNavBottom: navRect ? Math.round(navRect.bottom) : null,
        };
      });
      const file = `artifacts/visual/${target.name}-${viewport.name}.png`;
      await page.screenshot({ path: file, fullPage: true, animations: "disabled" });
      results.push({ page: target.path, viewport: viewport.name, status: response?.status() ?? null, screenshot: file, ...metrics, pageErrors });
      await page.close();
    }
  }
  await writeFile("artifacts/visual/report.json", JSON.stringify(results, null, 2));
  const failures = results.filter(result => result.status !== 200 || result.horizontalOverflow);
  console.log(JSON.stringify({ total: results.length, failures, results }, null, 2));
  if (failures.length) process.exitCode = 1;
} finally {
  if (browser) await browser.close();
  server.kill("SIGTERM");
}
