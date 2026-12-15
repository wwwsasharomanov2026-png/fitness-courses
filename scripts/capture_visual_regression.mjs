import { chromium } from "playwright";
import fs from "node:fs/promises";
import { spawn } from "node:child_process";
import { setTimeout as delay } from "node:timers/promises";

const base = "http://127.0.0.1:4173";
const server = spawn("python3", ["-m", "http.server", "4173", "--bind", "127.0.0.1"], { stdio: "ignore" });
const routes = [
  { name: "home", path: "/", home: true },
  { name: "mentorship", path: "/mentorship/" },
  { name: "program-fat", path: "/programs/fat/" },
  { name: "program-mass", path: "/programs/mass/" },
  { name: "program-start", path: "/programs/start/" },
  { name: "program-strength", path: "/programs/strength/" },
  { name: "exercise-library", path: "/#exercise-library" },
  { name: "miniapp", path: "/miniapp/" },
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
  await fs.mkdir("artifacts/visual", { recursive: true });
  browser = await chromium.launch({ headless: true });

  async function capture(route, viewportName, viewport) {
    const context = await browser.newContext({ viewport, deviceScaleFactor: 1, isMobile: viewport.width < 600 });
    const page = await context.newPage();
    const errors = [];
    page.on("pageerror", error => errors.push("pageerror: " + error.message));
    page.on("requestfailed", request => {
      if (request.url().startsWith(base)) errors.push("local request failed: " + request.url());
    });
    const response = await page.goto(base + route.path, { waitUntil: "domcontentloaded", timeout: 45000 });
    await page.waitForLoadState("networkidle", { timeout: 12000 }).catch(() => {});
    await page.waitForTimeout(500);
    const metrics = await page.evaluate(() => {
      const hero = document.querySelector(".hero-photo");
      const nav = document.querySelector(".mobile-app-nav");
      const navRect = nav ? nav.getBoundingClientRect() : null;
      const styles = [...document.querySelectorAll('link[rel="stylesheet"]')].map(link => link.getAttribute("href"));
      const brokenImages = [...document.images]
        .filter(image => /^(\.\/|\.\.\/)/.test(image.getAttribute("src") || ""))
        .filter(image => image.complete && image.naturalWidth === 0)
        .map(image => image.getAttribute("src"));
      return {
        title: document.title,
        viewportWidth: innerWidth,
        documentWidth: document.documentElement.scrollWidth,
        documentHeight: document.documentElement.scrollHeight,
        stylesheetCount: styles.length,
        stylesheets: styles,
        heroLoaded: hero ? hero.complete && hero.naturalWidth > 0 : null,
        nutritionAccordions: document.querySelectorAll("#nutrition details.nutrition-accordion").length,
        mobileNavVisible: nav ? getComputedStyle(nav).display !== "none" && navRect.height > 0 : false,
        mobileNavHeight: navRect ? Math.round(navRect.height) : 0,
        visibleSections: [...document.querySelectorAll("main>section")].filter(section => !section.classList.contains("screen-hidden") && getComputedStyle(section).display !== "none").map(section => ({ id: section.id || section.className, height: Math.round(section.getBoundingClientRect().height), paddingTop: getComputedStyle(section).paddingTop, paddingBottom: getComputedStyle(section).paddingBottom, minHeight: getComputedStyle(section).minHeight })),
        brokenLocalImages: brokenImages,
      };
    });
    if (response && response.status() >= 400) errors.push("HTTP " + response.status());
    if (metrics.documentWidth > metrics.viewportWidth + 2) errors.push("horizontal overflow");
    if (metrics.stylesheetCount > 2) errors.push("more than two linked stylesheets");
    if (metrics.brokenLocalImages.length) errors.push("broken local images: " + metrics.brokenLocalImages.join(", "));
    if (route.home && !metrics.heroLoaded) errors.push("homepage hero image failed to load");
    if (route.home && metrics.nutritionAccordions !== 5) errors.push("expected five nutrition accordions");

    const screenshot = `artifacts/visual/${route.name}-${viewportName}.png`;
    await page.screenshot({ path: screenshot, fullPage: true, animations: "disabled" });

    if (route.home && viewport.width < 600) {
      await page.locator('.mobile-app-nav a[data-view="nutrition"]').click();
      await page.locator("#nutrition").waitFor({ state: "visible", timeout: 5000 });
      const summary = page.locator("#nutrition details.nutrition-accordion summary").first();
      if (await summary.count()) {
        const firstAccordion = page.locator("#nutrition details.nutrition-accordion").first();
        const alreadyOpen = await firstAccordion.evaluate(element => element.open);
        if (!alreadyOpen) await summary.click();
        const opened = await firstAccordion.evaluate(element => element.open);
        if (!opened) errors.push("nutrition accordion did not open on mobile");
        await page.screenshot({ path: `artifacts/visual/home-nutrition-open-${viewportName}.png`, fullPage: true, animations: "disabled" });
      }
      await page.locator('.mobile-app-nav a[data-view="home"]').click();
      await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
      await page.waitForTimeout(150);
      const bottom = await page.evaluate(() => {
        const nav = document.querySelector(".mobile-app-nav");
        const visible = [...(document.querySelector("main")?.children || [])].filter(element => !element.classList.contains("screen-hidden") && getComputedStyle(element).display !== "none");
        const last = visible.at(-1);
        if (!nav || !last) return { navPresent: !!nav, overlap: false };
        const nr = nav.getBoundingClientRect(), lr = last.getBoundingClientRect();
        return { navPresent: true, navTop: nr.top, lastBottom: lr.bottom, overlap: lr.bottom > nr.top + 1 };
      });
      if (bottom.overlap) errors.push("bottom navigation overlaps the last content block");
    }

    results.push({ route: route.path, viewport: viewportName, status: response?.status() ?? null, screenshot, ...metrics, errors });
    await context.close();
  }

  for (const route of routes) {
    await capture(route, "desktop", { width: 1440, height: 1000 });
    await capture(route, "mobile", { width: 390, height: 844 });
  }
  await capture(routes[0], "small-mobile", { width: 320, height: 780 });
  await fs.writeFile("artifacts/visual/report.json", JSON.stringify(results, null, 2));
  const failures = results.filter(result => result.errors.length);
  console.log(JSON.stringify({ pages: results.length, failures, results }, null, 2));
  if (failures.length) process.exitCode = 1;
} finally {
  if (browser) await browser.close();
  server.kill("SIGTERM");
}
