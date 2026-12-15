/* FORM offline shell: bounded network requests and resilient cache installation. */
const CACHE_NAME = "sasha-form-shell-v178";
const APP_SHELL = [
  "./", "./index.html", "./exercise-catalog.js", "./exercise.html",
  "./exercise-page.js", "./exercise-page-visual.css?v=1", "./manifest.webmanifest", "./icon.svg",
  "./home-visual.bundle.css?v=1",
  "./visual-refresh.css?v=57", "./visual-refresh.css?v=56", "./readability.css?v=2", "./motion.css?v=3", "./motion.js?v=3",
  "./visual-finish.css?v=4", "./visual-finish-december.css?v=3", "./readability.css?v=3",
  "./navigation-polish.css?v=1", "./navigation-polish.js?v=1",
  "./visual-experience.css?v=1", "./program-preview.css?v=1",
  "./program-cards.css?v=2", "./program-catalogue-polish.css?v=1", "./exercise-library-polish.css?v=1", "./brand-blue.css?v=1", "./visual-polish.css?v=1",
  "./dashboard-polish.css?v=2", "./training-diary-polish.css?v=3", "./home-experience-polish.css?v=1", "./trainer-story-polish.css?v=1", "./faq-contact-polish.css?v=1", "./visual-signature.css?v=1", "./exercise-nutrition-polish.css?v=1", "./nutrition-calculator-polish.css?v=1",
  "./program-detail-polish.css?v=1", "./responsive-finish.css?v=2", "./program-landing-polish.css?v=1", "./program-effects.css",
  "./program-effects.js", "./mentorship/", "./mentorship-polish.css?v=1", "./program-visual-identity.css?v=1"
];
const APP_SCOPE = new URL("./", self.location.href);
const APP_SHELL_URLS = new Set(APP_SHELL.map(path => new URL(path, self.location.href).href));
const NETWORK_TIMEOUT_MS = 6500;

self.addEventListener("install", event => {
  event.waitUntil((async () => {
    const cache = await caches.open(CACHE_NAME);
    // One missing/temporarily unavailable asset must not cancel the whole install.
    await Promise.all(APP_SHELL.map(path =>
      cache.add(path).catch(error => {
        console.warn("FORM shell asset was not cached:", path, error);
      })
    ));
    await self.skipWaiting();
  })());
});

self.addEventListener("activate", event => {
  event.waitUntil((async () => {
    const keys = await caches.keys();
    await Promise.all(keys
      .filter(key => key.startsWith("sasha-form-shell-") && key !== CACHE_NAME)
      .map(key => caches.delete(key)));
    await self.clients.claim();
  })());
});

self.addEventListener("fetch", event => {
  const request = event.request;
  const requestUrl = new URL(request.url);
  if (
    request.method !== "GET" ||
    requestUrl.origin !== self.location.origin ||
    !requestUrl.pathname.startsWith(APP_SCOPE.pathname)
  ) return;

  event.respondWith(caches.open(CACHE_NAME).then(cache => (async () => {
    // Serve precached, versioned app-shell assets immediately on repeat visits.
    // HTML navigations stay network-first so users always receive current content.
    const isDocument = request.mode === "navigate" || request.destination === "document";
    if (!isDocument && APP_SHELL_URLS.has(request.url)) {
      const cachedAsset = await cache.match(request);
      if (cachedAsset) return cachedAsset;
    }

    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), NETWORK_TIMEOUT_MS);

    try {
      const response = await fetch(request, { signal: controller.signal });
      clearTimeout(timeout);
      if (response && response.ok) {
        const copy = response.clone();
        event.waitUntil(cache.put(request, copy).catch(error => {
          console.warn("FORM cache update failed:", error);
        }));
      }
      return response;
    } catch (error) {
      clearTimeout(timeout);
      const cached = await cache.match(event.request);
      if (cached) return cached;
      if (event.request.mode === "navigate") return cache.match(APP_SCOPE.href);
      return Response.error();
    }
  })()));
});
