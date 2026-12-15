import { chromium } from "playwright";
import { mkdir, writeFile } from "node:fs/promises";
import { spawn } from "node:child_process";
import { setTimeout as delay } from "node:timers/promises";

const base = "http://127.0.0.1:4173";
const server = spawn("python", ["-m", "http.server", "4173", "--bind", "127.0.0.1"], { stdio: "ignore" });
const targets = [
  { path: "/", name: "home", desktop: true, isHome: true },
  { path: "/mentorship/", name: "mentorship", desktop: true },
  { path: "/programs/fat/", name: "program-fat", desktop: true },
  { path: "/programs/mass/", name: "program-mass", desktop: true },
  { path: "/programs/start/", name: "program-start", desktop: true },
  { path: "/programs/strength/", name: "program-strength", desktop: true },
  { path: "/exercise.html", name: "exercise-library", desktop: true },
  { path: "/miniapp/", name: "miniapp", desktop: false },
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

  async function capture(target, viewport) {
    const page = await browser.newPage({
      viewport: { width: viewport.width, height: viewport.height },
      deviceScaleFactor: 1,
      isMobile: viewport.width < 600,
    });
    const pageErrors = [];
    const localRequestFailures = [];
    page.on("pageerror", error => pageErrors.push(error.message));
    page.on("requestfailed", request => {
      if (request.url().startsWith(base)) localRequestFailures.push(request.url() + " (" + request.failure()?.errorText + ")");
    });

    const response = await page.goto(base + target.path, { waitUntil: "domcontentloaded", timeout: 45000 });
    await page.waitForLoadState("networkidle", { timeout: 12000 }).catch(() => {});
    await page.waitForTimeout(500);
    await page.evaluate(async () => {
      const step = Math.max(400, window.innerHeight * 0.8);
      for (let y = 0; y < document.documentElement.scrollHeight; y += step) {
        window.scrollTo(0, y);
        await new Promise(resolve => setTimeout(resolve, 70));
      }
      window.scrollTo(0, 0);
    });
    await page.waitForTimeout(250);

    const metrics = await page.evaluate(() => {
      const hero = document.querySelector(".hero-photo");
      const styles = [...document.querySelectorAll('link[rel="stylesheet"]')].map(link => link.getAttribute("href"));
      const brokenLocalImages = [...document.images]
        .filter(image => /^(\.\/|\.\.\/|\/)/.test(image.getAttribute("src") || ""))
        .filter(image => image.complete && image.naturalWidth === 0)
        .map(image => image.getAttribute("src"));
      const nav = document.querySelector(".mobile-app-nav");
      const navRect = nav ? nav.getBoundingClientRect() : null;
      const nutrition = [...document.querySelectorAll("#nutrition details.nutrition-accordion")];
      return {
        title: document.title,
        viewportWidth: window.innerWidth,
        documentWidth: document.documentElement.scrollWidth,
        documentHeight: Math.max(document.documentElement.scrollHeight, document.body.scrollHeight),
        horizontalOverflow: document.documentElement.scrollWidth > window.innerWidth + 2,
        stylesheetCount: styles.length,
        stylesheets: styles,
        heroImage: hero ? {
          src: hero.currentSrc || hero.src,
          loaded: hero.complete && hero.naturalWidth > 0,
          naturalWidth: hero.naturalWidth,
        } : null,
        nutritionAccordionCount: nutrition.length,
        nutritionOpenByDefault: nutrition.filter(item => item.open).length,
        brokenLocalImages,
        mobileNavVisible: nav ? getComputedStyle(nav).display !== "none" && navRect.height > 0 : null,
        mobileNavBottom: navRect ? Math.round(navRect.bottom) : null,
      };
    });

    const failures = [];
    if (!response || response.status() !== 200) failures.push("HTTP status " + (response?.status() ?? "no response"));
    if (metrics.horizontalOverflow) failures.push("horizontal overflow: " + metrics.documentWidth + " > " + metrics.viewportWidth);
    if (metrics.stylesheetCount > 2) failures.push("too many linked stylesheets: " + metrics.stylesheetCount);
    if (metrics.brokenLocalImages.length) failures.push("broken local images: " + metrics.brokenLocalImages.join(", "));
    if (target.isHome && !metrics.heroImage?.loaded) failures.push("homepage portrait did not load");
    if (target.isHome && metrics.nutritionAccordionCount !== 4) failures.push("expected 4 nutrition accordions, found " + metrics.nutritionAccordionCount);
    if (target.isHome && metrics.nutritionOpenByDefault !== 0) failures.push("nutrition subsections should be collapsed by default");
    if (pageErrors.length) failures.push("uncaught page errors: " + pageErrors.join(" | "));
    if (localRequestFailures.length) failures.push("local requests failed: " + localRequestFailures.join(" | "));

    const screenshot = `artifacts/visual/${target.name}-${viewport.name}.png`;
    await page.screenshot({ path: screenshot, fullPage: true, animations: "disabled" });

    if (target.isHome && viewport.width < 600) {
      const firstSummary = page.locator("#nutrition details.nutrition-accordion summary").first();
      if (await firstSummary.count()) {
        await firstSummary.click();
        const opened = await page.locator("#nutrition details.nutrition-accordion").first().evaluate(element => element.open);
        if (!opened) failures.push("nutrition accordion did not open on mobile");
        await page.screenshot({
          path: `artifacts/visual/home-nutrition-open-${viewport.name}.png`,
          fullPage: true,
          animations: "disabled",
        });
      }
    }

    results.push({
      page: target.path,
      viewport: viewport.name,
      status: response?.status() ?? null,
      screenshot,
      ...metrics,
      pageErrors,
      localRequestFailures,
      failures,
    });
    await page.close();
  }

  for (const target of targets) {
    if (target.desktop) await capture(target, { name: "desktop", width: 1440, height: 1000 });
    await capture(target, { name: "mobile", width: 390, height: 844 });
  }
  await capture(targets[0], { name: "small-mobile", width: 320, height: 780 });

  await writeFile("artifacts/visual/report.json", JSON.stringify(results, null, 2));
  const failures = results.flatMap(result => result.failures.map(message => result.page + " " + result.viewport + ": " + message));
  console.log(JSON.stringify({ total: results.length, failures, results }, null, 2));
  if (failures.length) process.exitCode = 1;
} finally {
  if (browser) await browser.close();
  server.kill("SIGTERM");
}
