import { chromium } from "playwright";
import fs from "node:fs";

const base = process.env.BASE_URL || "http://127.0.0.1:4173";
const output = "artifacts";
fs.mkdirSync(output, { recursive: true });

const routes = [
  { name: "home", path: "/", check: "home" },
  { name: "mentorship", path: "/mentorship/", check: "standard" },
  { name: "program-fat", path: "/programs/fat/", check: "standard" },
  { name: "program-mass", path: "/programs/mass/", check: "standard" },
  { name: "program-start", path: "/programs/start/", check: "standard" },
  { name: "program-strength", path: "/programs/strength/", check: "standard" },
  { name: "exercise-library", path: "/exercise.html", check: "standard" },
  { name: "miniapp", path: "/miniapp/", check: "standard" },
];

const browser = await chromium.launch({ headless: true });
const report = { pages: [], failures: [] };

async function capture(route, viewportName, viewport) {
  const context = await browser.newContext({ viewport, deviceScaleFactor: 1, isMobile: viewport.width < 600 });
  const page = await context.newPage();
  const localFailures = [];
  page.on("pageerror", error => localFailures.push("pageerror: " + error.message));
  page.on("requestfailed", request => {
    const url = request.url();
    if (url.startsWith(base)) localFailures.push("local request failed: " + url + " (" + request.failure()?.errorText + ")");
  });

  const response = await page.goto(base + route.path, { waitUntil: "domcontentloaded" });
  await page.waitForLoadState("networkidle", { timeout: 12000 }).catch(() => {});
  await page.waitForTimeout(500);

  const state = await page.evaluate(() => {
    const hero = document.querySelector(".hero-photo");
    const styles = [...document.querySelectorAll('link[rel="stylesheet"]')].map(link => link.getAttribute("href"));
    const brokenLocalImages = [...document.images]
      .filter(image => image.getAttribute("src")?.startsWith("./") || image.getAttribute("src")?.startsWith("../"))
      .filter(image => image.complete && image.naturalWidth === 0)
      .map(image => image.getAttribute("src"));
    return {
      title: document.title,
      viewportWidth: window.innerWidth,
      documentWidth: document.documentElement.scrollWidth,
      documentHeight: document.documentElement.scrollHeight,
      stylesheetCount: styles.length,
      stylesheets: styles,
      heroImage: hero ? { src: hero.currentSrc || hero.src, loaded: hero.complete && hero.naturalWidth > 0, naturalWidth: hero.naturalWidth } : null,
      nutritionAccordions: document.querySelectorAll("#nutrition details.nutrition-accordion").length,
      nutritionOpenByDefault: [...document.querySelectorAll("#nutrition details.nutrition-accordion")].filter(item => item.open).length,
      brokenLocalImages,
    };
  });

  if (response && response.status() >= 400) localFailures.push("HTTP " + response.status());
  if (state.documentWidth > state.viewportWidth) localFailures.push("horizontal overflow: " + state.documentWidth + " > " + state.viewportWidth);
  if (state.stylesheetCount > 2) localFailures.push("too many linked stylesheets: " + state.stylesheetCount);
  if (state.brokenLocalImages.length) localFailures.push("broken local images: " + state.brokenLocalImages.join(", "));
  if (route.check === "home" && !state.heroImage?.loaded) localFailures.push("homepage portrait did not load");

  await page.screenshot({ path: `${output}/${route.name}-${viewportName}.png`, fullPage: true, animations: "disabled" });

  if (route.check === "home" && viewport.width < 600) {
    const firstAccordion = page.locator("#nutrition details.nutrition-accordion summary").first();
    if (await firstAccordion.count()) {
      await firstAccordion.click();
      const opened = await page.locator("#nutrition details.nutrition-accordion").first().evaluate(element => element.open);
      if (!opened) localFailures.push("nutrition accordion did not open on mobile");
      await page.screenshot({ path: `${output}/home-nutrition-open-${viewportName}.png`, fullPage: true, animations: "disabled" });
    }
  }

  report.pages.push({ page: route.name, viewport: viewportName, status: response?.status(), ...state, failures: localFailures });
  report.failures.push(...localFailures.map(message => route.name + " " + viewportName + ": " + message));
  await context.close();
}

for (const route of routes) {
  await capture(route, "desktop", { width: 1440, height: 1000 });
  await capture(route, "mobile", { width: 390, height: 844 });
}
await capture(routes[0], "small-mobile", { width: 320, height: 780 });

fs.writeFileSync(`${output}/report.json`, JSON.stringify(report, null, 2));
await browser.close();

console.log(JSON.stringify(report, null, 2));
if (report.failures.length) process.exitCode = 1;
