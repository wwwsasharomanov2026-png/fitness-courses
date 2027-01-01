import { chromium } from "playwright";
import fs from "node:fs/promises";
import path from "node:path";

const baseURL = process.env.VISUAL_BASE_URL || "http://127.0.0.1:8000/";
const outputDir = "artifacts/visual";
await fs.mkdir(outputDir, { recursive: true });

const results = [];
const errors = [];

async function capture(name, viewport, options = {}) {
  const browser = await chromium.launch({ headless: true });
  const page = await browser.newPage({
    viewport,
    deviceScaleFactor: options.deviceScaleFactor || 1,
    isMobile: Boolean(options.isMobile),
    hasTouch: Boolean(options.isMobile),
    reducedMotion: "reduce",
  });
  page.on("pageerror", error => errors.push({ page: name, type: "pageerror", message: error.message }));
  page.on("console", message => {
    if (message.type() === "error") errors.push({ page: name, type: "console", message: message.text() });
  });
  const response = await page.goto(baseURL, { waitUntil: "domcontentloaded", timeout: 60000 });
  await page.locator("h1").first().waitFor({ state: "visible", timeout: 30000 });
  await page.waitForTimeout(1200);
  const metrics = await page.evaluate(() => ({
    title: document.title,
    viewportWidth: window.innerWidth,
    documentWidth: document.documentElement.scrollWidth,
    documentHeight: document.documentElement.scrollHeight,
    h1: document.querySelector("h1")?.innerText || "",
  }));
  await page.screenshot({ path: path.join(outputDir, name + "-viewport.png"), fullPage: false, animations: "disabled" });
  if (options.fullPage) {
    await page.screenshot({ path: path.join(outputDir, name + "-full.png"), fullPage: true, animations: "disabled", timeout: 60000 });
  }
  results.push({ name, status: response?.status() ?? null, ...metrics });
  await browser.close();
}

try {
  await capture("desktop", { width: 1440, height: 1000 });
  await capture("mobile", { width: 390, height: 844 }, { isMobile: true, fullPage: true });
} catch (error) {
  errors.push({ type: "capture", message: error.stack || error.message });
  process.exitCode = 1;
}

await fs.writeFile(path.join(outputDir, "report.json"), JSON.stringify({ results, errors }, null, 2));
console.log(JSON.stringify({ results, errors }, null, 2));

if (results.some(item => item.documentWidth > item.viewportWidth)) {
  console.error("Visual smoke check failed: horizontal overflow detected.");
  process.exitCode = 1;
}
