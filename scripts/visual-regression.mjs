import { chromium } from "playwright";
import { mkdir, writeFile } from "node:fs/promises";
import { spawn } from "node:child_process";
import { setTimeout as delay } from "node:timers/promises";

const base = "http://127.0.0.1:4173";
const server = spawn("python3", ["-m", "http.server", "4173", "--bind", "127.0.0.1"], { stdio: "ignore" });
const routes = [
  { name: "home", path: "/", desktop: true },
  { name: "mentorship", path: "/mentorship/" },
  { name: "program-fat", path: "/programs/fat/" },
  { name: "program-mass", path: "/programs/mass/" },
  { name: "program-start", path: "/programs/start/" },
  { name: "program-strength", path: "/programs/strength/" },
  { name: "exercise-library", path: "/#exercise-library" },
  { name: "miniapp", path: "/miniapp/" },
];
const results = [];
const failures = [];
let browser;

try {
  let ready = false;
  for (let attempt = 0; attempt < 30; attempt++) {
    try {
      const response = await fetch(base);
      if (response.ok) { ready = true; break; }
    } catch {}
    await delay(500);
  }
  if (!ready) throw new Error("Local static server did not start.");

  await mkdir("artifacts/visual", { recursive: true });
  browser = await chromium.launch({ headless: true });

  async function capture(route, viewport) {
    const context = await browser.newContext({
      viewport: { width: viewport.width, height: viewport.height },
      deviceScaleFactor: 1,
      isMobile: viewport.width < 600,
    });
    const page = await context.newPage();
    const pageErrors = [];
    const failedLocalRequests = [];
    const localFailures = [];
    page.on("pageerror", error => pageErrors.push({ message: error.message, stack: error.stack }));
    page.on("requestfailed", request => {
      if (request.url().startsWith(base)) failedLocalRequests.push(request.url());
    });

    if (route.name === "home") {
      await page.route("**/rest/v1/programs*", async intercepted => {
        const headers = {
          "access-control-allow-origin": "*",
          "access-control-allow-headers": "apikey,authorization,content-type,x-client-info,prefer",
          "access-control-allow-methods": "GET,OPTIONS",
          "content-type": "application/json",
          "content-range": "0-3/4"
        };
        if (intercepted.request().method() === "OPTIONS") {
          await intercepted.fulfill({ status: 204, headers });
          return;
        }
        await intercepted.fulfill({
          status: 200,
          headers,
          body: JSON.stringify([
            { id: "00000000-0000-4000-8000-000000000001", slug: "fat", title: "Похудение за 4 недели", description: "План тренировок и постепенное развитие привычки.", price: 149, currency: "BYN", is_published: true, created_at: "2026-01-01T00:00:00Z" },
            { id: "00000000-0000-4000-8000-000000000002", slug: "mass", title: "Набор мышечной массы", description: "Силовая программа с плановой прогрессией.", price: 169, currency: "BYN", is_published: true, created_at: "2026-01-02T00:00:00Z" },
            { id: "00000000-0000-4000-8000-000000000003", slug: "start", title: "Тело с нуля", description: "Понятный старт для начинающих.", price: 129, currency: "BYN", is_published: true, created_at: "2026-01-03T00:00:00Z" },
            { id: "00000000-0000-4000-8000-000000000004", slug: "strength", title: "Сила и выносливость", description: "Силовая база и общая физическая форма.", price: 149, currency: "BYN", is_published: true, created_at: "2026-01-04T00:00:00Z" }
          ])
        });
      });
    }

    if (route.name === "miniapp") {
      await page.route("https://telegram.org/js/telegram-web-app.js", async intercepted => {
        await intercepted.fulfill({
          status: 200,
          contentType: "application/javascript",
          body: 'window.Telegram = { WebApp: { initData: "playwright-mock-init-data", ready() {}, expand() {}, setHeaderColor() {}, setBackgroundColor() {}, HapticFeedback: { impactOccurred() {}, notificationOccurred() {} } } };'
        });
      });
      await page.route("**/functions/v1/sasha-up-miniapp-api", async intercepted => {
        const request = intercepted.request();
        const headers = {
          "access-control-allow-origin": "*",
          "access-control-allow-headers": "authorization,content-type",
          "access-control-allow-methods": "POST,OPTIONS",
          "content-type": "application/json"
        };
        if (request.method() === "OPTIONS") {
          await intercepted.fulfill({ status: 204, headers });
          return;
        }
        const action = request.postDataJSON()?.action;
        let payload = {};
        if (action === "bootstrap") {
          payload = {
            profile: { goal: "Набор мышечной массы", experience: "Средний" },
            stats: { sessions: 8, sets: 64, week_sessions: 3, week_volume_kg: 4820 },
            telegram_user: { id: "123456789", first_name: "Саша" },
            measurements: [],
            active_session: null,
            active_sets: []
          };
        } else if (action === "programs") {
          payload = { programs: [
            { slug: "fat", title: "Похудение за 4 недели", owned: true },
            { slug: "mass", title: "Набор мышечной массы", owned: true },
            { slug: "start", title: "Тело с нуля", owned: true },
            { slug: "strength", title: "Сила и выносливость", owned: true }
          ] };
        }
        await intercepted.fulfill({ status: 200, headers, body: JSON.stringify(payload) });
      });
    }

    const response = await page.goto(base + route.path, { waitUntil: "domcontentloaded", timeout: 45000 });
    await page.waitForTimeout(1000);
    if (route.name === "home") {
      const cookieReject = page.locator("#formAnalyticsReject");
      if (await cookieReject.isVisible().catch(() => false)) await cookieReject.click();
      const programsNavigation = page.locator(viewport.width < 600
        ? '.mobile-app-nav a[data-view="programs"]'
        : '#siteNav a[data-view="programs"]').first();
      await programsNavigation.click();
      const firstProgram = page.locator("#cards [data-program]").first();
      await firstProgram.waitFor({ state: "visible", timeout: 8000 });
      await firstProgram.scrollIntoViewIfNeeded();
      if (viewport.width <= 700) {
        const layoutErrors = await page.evaluate(() => {
          const errors = [];
          const grid = document.querySelector("#cards").getBoundingClientRect();
          for (const card of document.querySelectorAll("#cards .program-card")) {
            const terms = card.querySelector(".program-purchase-meta");
            const button = card.querySelector(".program-cta");
            const box = card.getBoundingClientRect();
            if (box.width < grid.width * .9) errors.push("Narrow mobile program card");
            if (!terms || terms.clientWidth < box.width * .75 ||
                terms.scrollWidth > terms.clientWidth + 1 ||
                terms.clientHeight > parseFloat(getComputedStyle(terms).lineHeight) * 4) {
              errors.push("Payment text is compressed or overflows");
            }
            if (!button || button.clientHeight < 44 || button.scrollWidth > button.clientWidth + 1) {
              errors.push("Unusable mobile program action");
            }
          }
          const dock = document.querySelector("#mobileAppNav").getBoundingClientRect();
          const player = document.querySelector("#formMusicPlayer").getBoundingClientRect();
          if (dock.height && player.bottom > dock.top) errors.push("Music player overlaps navigation");
          return errors;
        });
        localFailures.push(...layoutErrors);
        await page.screenshot({ path: "artifacts/visual/program-price-" + viewport.name + ".png" });
      }
      // A two-day schedule needs adaptation of the four-day mass plan.
      for(const value of ["mass","experienced","2"]){
        await page.click('.finder-option[data-value="'+value+'"]');
        await page.click(value==="2" ? "#findMyProgram" : "#finderNext");
      }
      await page.click("#secondaryFinderAction");
      await page.waitForFunction(()=>{
        const section=document.getElementById("consult");
        const rect=section.getBoundingClientRect();
        return location.hash==="#consult" && document.documentElement.dataset.activeScreen==="contact" &&
          document.activeElement===section && rect.height>0 && rect.top>=-20 && rect.top<innerHeight/2;
      },null,{timeout:5000});
      await page.goBack();
      await page.waitForSelector("#finderResult.open #secondaryFinderAction",{timeout:5000});
      await firstProgram.click();
      const goToAccount = page.locator("#goToAccount");
      await goToAccount.waitFor({ state: "visible", timeout: 5000 });
      const modal = page.locator("#modalContent");
      const modalBox = await modal.boundingBox();
      const modalText = await modal.innerText();
      if (!modalBox || modalBox.x < -1 || modalBox.x + modalBox.width > viewport.width + 2) {
        pageErrors.push(new Error("Checkout preview modal exceeds the viewport width."));
      }
      if (!modalText.includes("149 BYN") || !modalText.includes("банковские реквизиты") || !(await goToAccount.isVisible())) {
        pageErrors.push(new Error("Checkout preview is missing the current price, manual-payment instructions, or account action."));
      }
      await page.screenshot({
        path: "artifacts/visual/checkout-preview-" + viewport.name + ".png",
        fullPage: false,
        animations: "disabled"
      });
      // Exercise the real preview before leaving the public catalog.
      const sizes = viewport.width === 390 ? [375, 430, 768, 390] : [viewport.width];
      for (const width of sizes) {
        await page.setViewportSize({ width, height: viewport.height });
        await page.locator(".preview-jump").press("Enter");
        await page.waitForFunction(() => {
          const target = document.querySelector("#previewWorkout");
          const pane = document.querySelector("#modalContent");
          return document.activeElement === target &&
            target.getBoundingClientRect().top >= pane.getBoundingClientRect().top &&
            target.getBoundingClientRect().top < pane.getBoundingClientRect().top + 80;
        }, null, { timeout: 5000 });
        const issues = await page.evaluate(() => {
          const errors = [];
          const header = document.querySelector("#previewPrice");
          const close = document.querySelector("#modalCloseButton");
          if (header.querySelector(".preview-name").textContent !== document.querySelector("#modalTitle").textContent ||
              header.querySelector(".preview-amount").textContent !== "149 BYN") errors.push("Wrong program header");
          if (header.getBoundingClientRect().right > close.getBoundingClientRect().left ||
              close.getBoundingClientRect().right > innerWidth || close.clientHeight < 44) errors.push("Close button bounds");
          const rows = document.querySelectorAll("#previewWorkout .program-sample-row");
          if (!rows.length) errors.push("No exercises");
          for (const el of [header, document.querySelector("#modalContent"), ...rows]) {
            if (el.scrollWidth > el.clientWidth + 1) errors.push("Overflow " + (el.id || el.className));
          }
          return errors;
        });
        console.log("FORM preview", width, issues.length ? issues : "OK");
        localFailures.push(...issues.map(issue => width + "px " + issue));
        await page.screenshot({path: "artifacts/visual/workout-" + width + ".png", animations:"disabled"});
      }
      // Follow the account handoff, but stop before authentication or payment.
      await goToAccount.click();
      await page.waitForTimeout(500);
      const orderEntry = await page.evaluate(() => {
        const email = document.querySelector("#authEmail");
        const account = document.querySelector("#account");
        const profileLinks = [...document.querySelectorAll('#siteNav [data-view="profile"],#mobileAppNav [data-view="profile"]')];
        return {
          emailVisible: !!email && email.getClientRects().length > 0 && getComputedStyle(email).display !== "none",
          passwordVisible: !!document.querySelector("#authPassword") && document.querySelector("#authPassword").getClientRects().length > 0,
          signInVisible: !!document.querySelector("#signInBtn") && document.querySelector("#signInBtn").getClientRects().length > 0,
          signUpVisible: !!document.querySelector("#signUpBtn") && document.querySelector("#signUpBtn").getClientRects().length > 0,
          manualPaymentCopy: /после подтверждения оплаты/i.test(account?.innerText || ""),
          activeScreen: document.documentElement.dataset.activeScreen || null,
          hash: location.hash,
          navigateHelper: typeof window.__FORM_NAVIGATE_TO,
          accountClass: account?.className || null,
          accountHidden: account?.hidden ?? null,
          accountDisplay: account ? getComputedStyle(account).display : null,
          profileLinks: profileLinks.map(link => ({ visible: link.getClientRects().length > 0, href: link.getAttribute("href") }))
        };
      });
      console.log("account-handoff-debug", JSON.stringify(orderEntry));
      if (orderEntry.activeScreen !== "profile" || orderEntry.hash !== "#account" || !orderEntry.emailVisible || !orderEntry.passwordVisible || !orderEntry.signInVisible || !orderEntry.signUpVisible || !orderEntry.manualPaymentCopy) {
        localFailures.push("Program order entry is missing its active account destination, form, or manual-payment steps: " + JSON.stringify(orderEntry));
      }
      await page.screenshot({ path: "artifacts/visual/order-entry-" + viewport.name + ".png", fullPage: true, animations: "disabled" });
      await page.goBack();
      await page.waitForFunction(()=>location.hash==="#programs" && document.documentElement.dataset.activeScreen==="programs",null,{timeout:5000});
      if(!await firstProgram.isVisible() || await modal.isVisible()) localFailures.push("Back from account must restore the catalog without a dialog");
      await page.goForward();
      await page.waitForFunction(()=>location.hash==="#account" && document.documentElement.dataset.activeScreen==="profile",null,{timeout:5000});
      if(!await page.locator("#authEmail").isVisible()) localFailures.push("Forward must restore account sign-in");
      await page.goto(base + route.path, { waitUntil: "domcontentloaded", timeout: 45000 });
      await page.waitForTimeout(700);
    }
    // Trigger scroll-reveal effects and lazy images before capturing a full-page screenshot.
    await page.evaluate(async () => {
      const step = Math.max(320, window.innerHeight * 0.75);
      for (let y = 0; y < document.documentElement.scrollHeight; y += step) {
        window.scrollTo(0, y);
        await new Promise(resolve => setTimeout(resolve, 90));
      }
      window.scrollTo(0, 0);
    });
    await page.waitForTimeout(500);

    const metrics = await page.evaluate(() => {
      const hero = document.querySelector(".hero-photo");
      const nav = document.querySelector("#bottomNav, .mobile-app-nav, .mobile-nav, [data-mobile-nav]");
      const navRect = nav?.getBoundingClientRect();
      const cookie = document.querySelector(".cookie-toast, [data-cookie-toast], #cookieConsent, #formAnalyticsConsent, .cookie-consent");
      const cookieRect = cookie?.getBoundingClientRect();
      const parseColor = value => {
        const hex = value.trim().match(/^#([0-9a-f]{3}|[0-9a-f]{6})$/i);
        if (hex) {
          const raw = hex[1].length === 3 ? hex[1].split("").map(x => x + x).join("") : hex[1];
          return [0, 2, 4].map(index => parseInt(raw.slice(index, index + 2), 16));
        }
        const channels = value.match(/\d+(?:\.\d+)?/g);
        return channels ? channels.slice(0, 3).map(Number) : null;
      };
      const luminance = color => {
        const values = color.map(channel => channel / 255).map(channel => channel <= .04045 ? channel / 12.92 : ((channel + .055) / 1.055) ** 2.4);
        return .2126 * values[0] + .7152 * values[1] + .0722 * values[2];
      };
      const muted = parseColor(getComputedStyle(document.documentElement).getPropertyValue("--muted"));
      const background = parseColor(getComputedStyle(document.documentElement).getPropertyValue("--bg"));
      const mutedContrast = muted && background
        ? (Math.max(luminance(muted), luminance(background)) + .05) / (Math.min(luminance(muted), luminance(background)) + .05)
        : null;
      const brokenLocalImages = [...document.images]
        .filter(image => /^(?:\.\/|\.\.\/)/.test(image.getAttribute("src") || ""))
        .filter(image => image.complete && image.naturalWidth === 0)
        .map(image => image.getAttribute("src"));
      return {
        title: document.title,
        diaryGlobalType: typeof window.diaryUserId,
        miniappAppVisible: document.querySelector("#app") ? !document.querySelector("#app").hidden : null,
        miniappErrorText: document.querySelector("#errorText")?.textContent || "",
        goalLabel: (() => {
          const element = document.querySelector("#statGoal");
          return element ? {
            text: element.textContent.trim(),
            clientWidth: element.clientWidth,
            scrollWidth: element.scrollWidth,
            truncated: element.scrollWidth > element.clientWidth + 1
          } : null;
        })(),
        viewportWidth: window.innerWidth,
        documentWidth: document.documentElement.scrollWidth,
        documentHeight: Math.max(document.documentElement.scrollHeight, document.body.scrollHeight),
        horizontalOverflow: document.documentElement.scrollWidth > window.innerWidth + 2,
        stylesheetCount: document.querySelectorAll('link[rel="stylesheet"]').length,
        heroImage: hero ? { src: hero.currentSrc || hero.src, loaded: hero.complete && hero.naturalWidth > 0 } : null,
        nutritionAccordions: document.querySelectorAll("#nutrition details.nutrition-accordion").length,
        nutritionOpenByDefault: [...document.querySelectorAll("#nutrition details.nutrition-accordion")].filter(item => item.open).length,
        activeScreen: document.documentElement.dataset.activeScreen || null,
        visibleSections: [...document.querySelectorAll("main>section")].filter(section => !section.classList.contains("screen-hidden") && getComputedStyle(section).display !== "none").map(section => ({ id: section.id || section.className, height: Math.round(section.getBoundingClientRect().height), paddingTop: getComputedStyle(section).paddingTop, paddingBottom: getComputedStyle(section).paddingBottom, minHeight: getComputedStyle(section).minHeight })),
        screenStates: ["hero","quick-start","approach","my-path","outcomes","reviews","faq","progress","exercise-library","nutrition","client-area","account","adminPanel"].map(id => {
          const elements = [...document.querySelectorAll('[id="' + id + '"]')];
          return { id, count: elements.length, elements: elements.map(element => ({ tag: element.tagName, className: String(element.className || ""), display: getComputedStyle(element).display, hiddenClass: element.classList.contains("screen-hidden"), height: Math.round(element.getBoundingClientRect().height) })) };
        }),
        mobileNav: navRect ? { visible: getComputedStyle(nav).display !== "none", top: Math.round(navRect.top), bottom: Math.round(navRect.bottom), height: Math.round(navRect.height) } : null,
        mutedContrast,
        cookieToast: cookieRect ? { visible: getComputedStyle(cookie).display !== "none", height: Math.round(cookieRect.height), position: getComputedStyle(cookie).position, bottom: Math.round(cookieRect.bottom), viewportGap: Math.round(window.innerHeight - cookieRect.bottom) } : null,
        brokenLocalImages,
      };
    });

    if (!response || response.status() >= 400) localFailures.push("HTTP " + (response?.status() ?? "no response"));
    if (metrics.horizontalOverflow) localFailures.push("horizontal overflow");
    if (route.name === "home" && metrics.cookieToast?.visible && metrics.cookieToast.height > 360) localFailures.push("Cookie consent toast is too tall: " + metrics.cookieToast.height + "px");
    if (route.name === "home" && viewport.width < 650 && metrics.cookieToast?.visible && metrics.mobileNav?.visible && metrics.cookieToast.bottom > metrics.mobileNav.top) localFailures.push("Cookie toast overlaps the mobile navigation");
    if (route.name === "miniapp" && metrics.mutedContrast !== null && metrics.mutedContrast < 4.5) localFailures.push("Mini App muted text contrast below 4.5:1");
    if (route.name === "miniapp" && metrics.miniappAppVisible !== true) localFailures.push("Mini App mock did not initialize: " + metrics.miniappErrorText);
    if (route.name === "miniapp" && metrics.goalLabel?.truncated) localFailures.push("Mini App goal label is truncated on this viewport: " + metrics.goalLabel.text);
    if (metrics.brokenLocalImages.length) localFailures.push("broken local images: " + metrics.brokenLocalImages.join(", "));
    if (route.name === "home" && !metrics.heroImage?.loaded) localFailures.push("homepage hero image failed to load");
    if (pageErrors.length) localFailures.push(...pageErrors.map(error => "page error: " + error.message + " | " + (error.stack || "").split("\n")[1]));
    if (failedLocalRequests.length) localFailures.push(...failedLocalRequests.map(url => "local request failed: " + url));

    const screenshot = "artifacts/visual/" + route.name + "-" + viewport.name + ".png";
    await page.screenshot({ path: screenshot, fullPage: true, animations: "disabled" });
    if (route.name === "miniapp" && viewport.width < 650) {
      await page.evaluate(() => {
        document.documentElement.style.scrollBehavior = "auto";
        document.body.style.scrollBehavior = "auto";
        window.scrollTo({ top: document.documentElement.scrollHeight, behavior: "instant" });
      });
      await page.waitForFunction(() => window.scrollY >= document.documentElement.scrollHeight - window.innerHeight - 2, null, { timeout: 3000 });
      const bottomLayout = await page.evaluate(() => {
        const footer = document.querySelector(".app-shell footer");
        const nav = document.querySelector("#bottomNav");
        if (!footer || !nav) return null;
        const footerBottom = Math.round(footer.getBoundingClientRect().bottom);
        const navTop = Math.round(nav.getBoundingClientRect().top);
        return { footerBottom, navTop, overlap: Math.round(footerBottom - navTop) };
      });
      if (bottomLayout && bottomLayout.overlap > 2) localFailures.push("Mini App bottom navigation overlaps the final content by " + bottomLayout.overlap + "px");
      await page.screenshot({ path: "artifacts/visual/miniapp-bottom-mobile.png", fullPage: true, animations: "disabled" });
    }


    if (route.name === "home" && viewport.width <= 390) {
      await page.locator('.mobile-app-nav a[data-view="nutrition"]').click();
      await page.locator("#nutrition").waitFor({ state: "visible", timeout: 5000 });
      const summary = page.locator("#nutrition details.nutrition-accordion summary").first();
      if (await summary.count()) {
        await summary.evaluate(element => element.scrollIntoView({ block: "center", behavior: "instant" }));
        await page.waitForTimeout(700);
        const debug = await summary.evaluate(element => {
          const ancestors = [];
          for (let node = element; node && ancestors.length < 6; node = node.parentElement) {
            const style = getComputedStyle(node), rect = node.getBoundingClientRect();
            ancestors.push({ tag: node.tagName, id: node.id, className: String(node.className || ""), display: style.display, visibility: style.visibility, opacity: style.opacity, height: Math.round(rect.height) });
          }
          return { visible: element.getClientRects().length > 0 && element.getBoundingClientRect().width > 0 && element.getBoundingClientRect().height > 0 && getComputedStyle(element).display !== "none" && getComputedStyle(element).visibility !== "hidden" && Number(getComputedStyle(element).opacity) > 0 && ancestors.every(item => item.display !== "none" && item.visibility !== "hidden" && Number(item.opacity) > 0), display: getComputedStyle(element).display, visibility: getComputedStyle(element).visibility, opacity: getComputedStyle(element).opacity, ancestors, activeScreen: document.documentElement.dataset.activeScreen };
        });
        console.log("nutrition-summary-debug", JSON.stringify(debug));
        const firstAccordion = page.locator("#nutrition details.nutrition-accordion").first();
        const alreadyOpen = await firstAccordion.evaluate(element => element.open);
        if (debug.visible && !alreadyOpen) {
          try { await summary.click({ timeout: 5000 }); }
          catch (error) { localFailures.push("nutrition accordion click failed: " + error.message + " " + JSON.stringify(debug)); }
        }
        if (!debug.visible) localFailures.push("nutrition accordion summary is not visible: " + JSON.stringify(debug));
        const opened = await firstAccordion.evaluate(element => element.open);
        if (!opened) localFailures.push("nutrition accordion did not open on mobile");
        await page.screenshot({ path: "artifacts/visual/home-nutrition-expanded-mobile.png", fullPage: false, animations: "disabled" });
      }
      // The mobile dock has four tabs; the logo is the visible Home control.
      await page.locator('#top a.logo[href="#top"]').click({ timeout: 5000 });
      await page.waitForFunction(() => document.documentElement.dataset.activeScreen === "home" && location.hash === "#top", null, { timeout: 5000 });
      await page.evaluate(() => {
        document.documentElement.style.scrollBehavior = "auto";
        document.body.style.scrollBehavior = "auto";
        window.scrollTo({ top: document.documentElement.scrollHeight, behavior: "instant" });
      });
      await page.waitForFunction(() => window.scrollY >= document.documentElement.scrollHeight - window.innerHeight - 2, null, { timeout: 3000 });
      const bottomLayout = await page.evaluate(() => {
        const nav = document.querySelector(".mobile-app-nav");
        const footer = document.querySelector("footer");
        if (!nav || !footer) return null;
        const nr = nav.getBoundingClientRect(), fr = footer.getBoundingClientRect();
        return { navTop: Math.round(nr.top), footerTop: Math.round(fr.top), footerBottom: Math.round(fr.bottom), overlap: fr.bottom > nr.top + 2 && fr.top < nr.bottom };
      });
      if (bottomLayout?.overlap) localFailures.push("homepage bottom navigation overlaps footer content");
    }

    results.push({ route: route.path, viewport: viewport.name, status: response?.status() ?? null, screenshot, ...metrics, pageErrors, failedLocalRequests, failures: localFailures });
    failures.push(...localFailures.map(message => route.name + "/" + viewport.name + ": " + message));
    await context.close();
  }

  // Exercise the real training controls at phone, tablet and desktop widths.
  for (const width of [320,375,390,430,768,1440]) {
    const page = await browser.newPage({ viewport:{width,height:844}, reducedMotion:"reduce" });
    await page.route("**/*",r=>[base,"https://cdn.jsdelivr.net","https://fonts.googleapis.com","https://fonts.gstatic.com"].includes(new URL(r.request().url()).origin)?r.continue():r.abort());
    try {
      await page.goto(base+"/#exercise-library",{waitUntil:"load"});
      await page.locator("#exerciseSearch").waitFor({timeout:5000});
      const reject=page.locator("#formAnalyticsReject");
      if(await reject.isVisible())await reject.click();
      // Test the in-site video recovery action from the actual collapsed exercise card.
      if ([320,390,1440].includes(width)) {
        const card=page.locator("#exerciseLibrary .form-move").first();
        await card.locator(":scope > button[data-exercise-video]").click({timeout:5000});
        const modal=page.locator("#exerciseVideoModal");
        await modal.locator("iframe").waitFor({state:"visible",timeout:5000});
        const technique=page.locator("#formVideoTechnique");
        await technique.waitFor({state:"visible",timeout:5000});
        if (await technique.evaluate(el=>el.getBoundingClientRect().height < 44)) failures.push("video/"+width+": recovery button below 44px");
        await technique.click({timeout:5000});
        await modal.waitFor({state:"hidden",timeout:5000});
        await page.waitForFunction(()=> {
          const details=document.querySelector("#exerciseLibrary .form-move details");
          return details?.open && document.activeElement===details.querySelector("summary") && location.hash==="#exercise-library";
        },null,{timeout:5000});
        console.log("FORM video recovery",width,"ok");
      }
      await page.locator("#exerciseSearch").fill("жим");
      await page.locator("#exerciseLibrary summary").first().click({timeout:3500});
      for (const size of [100,150]) {
        const issues = await page.evaluate(scale=>{
          document.documentElement.style.setProperty("font-size",scale+"%","important");
          const problems=[];
          if(document.documentElement.scrollWidth>innerWidth+1) problems.push("page width");
          for(const el of document.querySelectorAll("#mobileAppNav a, #top .logo, #exerciseFilters button, .training-switch a, #exerciseLibrary summary, #exerciseLibrary button, #exerciseLibrary .move-heading, #workoutDiary h3, #progress .head h2, #exercise-library .head h2")){
            const r=el.getBoundingClientRect();
            if(!r.width||!r.height)continue;
            if(r.left < -1 || r.right>innerWidth+1 || el.scrollWidth>el.clientWidth+2 || el.scrollHeight>el.clientHeight+2)
              problems.push(el.innerText.trim().slice(0,42)+" "+el.clientWidth+"/"+el.scrollWidth);
          }
          return [...new Set(problems)];
        },size);
        console.log("FORM layout",width,size,JSON.stringify(issues));
        failures.push(...issues.map(x=>"training/"+width+"/"+size+": "+x));
        await page.screenshot({path:"artifacts/visual/training-"+width+"-"+size+".png"});
      }
    } catch(error) {
      failures.push("training/"+width+": "+error.message.slice(0,650));
      console.log("FORM training error",width,error.message.slice(0,650));
    } finally { await page.close(); }
  }
  for (const route of routes) {
    await capture(route, { name: "desktop", width: 1440, height: 1000 });
    await capture(route, { name: "mobile", width: 390, height: 844 });
  }
  await capture(routes[0], { name: "small-mobile", width: 320, height: 780 });
  await capture(routes.find(route => route.name === "miniapp"), { name: "small-mobile", width: 320, height: 780 });

  await writeFile("artifacts/visual/report.json", JSON.stringify({ results, failures }, null, 2));
  console.log(JSON.stringify({ total: results.length, failures, results }, null, 2));
  if (failures.length) process.exitCode = 1;
} finally {
  if (browser) await browser.close();
  server.kill("SIGTERM");
}
