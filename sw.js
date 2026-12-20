/* FORM offline shell: bounded network requests and resilient cache installation. */
const CACHE_NAME = "sasha-form-shell-v185";
const APP_SHELL = [
  "./", "./index.html", "./home-visual-system.min.css?v=2",
  "./assets/3F1897C3-EDB1-4762-A595-9F7E46CA180E.webp", "./assets/3F1897C3-EDB1-4762-A595-9F7E46CA180E.png",
  "./IMG_0042.webp", "./IMG_0042.png",
  "./exercise-catalog.js", "./exercise.html", "./exercise-page.js",
  "./exercise-visual-system.css?v=1", "./manifest.webmanifest", "./icon.svg",
  "./readability.css?v=3", "./navigation-polish.js?v=2",
  "./program-effects.css", "./program-effects.js",
  "./mentorship/", "./mentorship-polish.css?v=1",
  "./program-visual-system.css?v=1"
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
