import { chromium } from "playwright";
import fs from "node:fs/promises";

const base = process.env.SITE_URL || "http://127.0.0.1:4173";
const routes = [
  ["/", "home"],
  ["/mentorship/", "mentorship"],
  ["/#exercise-library", "exercise-library"],
  ["/programs/fat/", "program-fat"],
  ["/programs/mass/", "program-mass"],
  ["/programs/start/", "program-start"],
  ["/programs/strength/", "program-strength"],
  ["/terms.html", "terms"],
  ["/privacy.html", "privacy"],
];
await fs.mkdir("artifacts/visual", { recursive: true });
const browser = await chromium.launch({ headless: true });
const failures = [];
for (const [route, name] of routes) {
  for (const viewport of [
    { label: "mobile", width: 390, height: 844 },
    { label: "desktop", width: 1440, height: 900 },
  ]) {
    const page = await browser.newPage({ viewport });
    const pageErrors = [];
    page.on("pageerror", error => pageErrors.push(error.message));
    await page.goto(new URL(route, base).toString(), { waitUntil: "domcontentloaded", timeout: 45000 });
    if (route.includes("#")) await page.locator("#" + route.split("#")[1]).scrollIntoViewIfNeeded();
    await page.waitForTimeout(700);
    const state = await page.evaluate(() => ({
      title: document.title,
      width: document.documentElement.scrollWidth,
      viewport: window.innerWidth,
      height: document.documentElement.scrollHeight,
      h1: document.querySelector("h1")?.innerText || "",
      brokenImages: [...document.images].filter(img => img.complete && img.naturalWidth === 0).map(img => img.currentSrc || img.src),
      tallSections: [...document.querySelectorAll("main section")].map(section => ({ id: section.id || section.className, height: Math.round(section.getBoundingClientRect().height), top: Math.round(section.getBoundingClientRect().top + window.scrollY) })).filter(section => section.height > 800),
    }));
    if (state.width > state.viewport + 1) failures.push(`${route} ${viewport.label}: horizontal overflow ${state.width}/${state.viewport}`);
    if (pageErrors.length) failures.push(`${route} ${viewport.label}: JS errors: ${pageErrors.join("; ")}`);
    if (!state.title || !state.h1) failures.push(`${route} ${viewport.label}: missing title or H1`);
    if (state.brokenImages.length) failures.push(`${route} ${viewport.label}: broken images: ${state.brokenImages.join(", ")}`);
    await page.screenshot({
      path: `artifacts/visual/${name}-${viewport.label}.png`,
      fullPage: viewport.label === "mobile" && !route.includes("#"),
      animations: "disabled",
    });
    console.log(JSON.stringify({ route, viewport: viewport.label, ...state, pageErrors }));
    await page.close();
  }
}
await browser.close();
if (failures.length) {
  console.error(failures.join("\n"));
  process.exit(1);
}
