/* FORM offline shell: bounded network requests and resilient cache installation. */
const CACHE_NAME = "sasha-form-shell-v145";
const APP_SHELL = [
  "./", "./index.html", "./exercise-catalog.js", "./exercise.html",
  "./exercise-page.js", "./manifest.webmanifest", "./icon.svg",
  "./visual-refresh.css", "./motion.css", "./motion.js",
  "./visual-finish.css", "./readability.css", "./program-effects.css",
  "./program-effects.js", "./mentorship/"
];
const APP_SCOPE = new URL("./", self.location.href);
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

  event.respondWith((async () => {
    const cache = await caches.open(CACHE_NAME);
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
      const cached = await cache.match(request);
      if (cached) return cached;

      if (request.mode === "navigate") {
        const shell = await cache.match(new URL("./", APP_SCOPE).href) ||
          await cache.match(new URL("./index.html", APP_SCOPE).href);
        if (shell) return shell;
      }

      return new Response(
        "Соединение временно недоступно. Проверь интернет и обнови страницу.",
        { status: 503, headers: { "Content-Type": "text/plain; charset=utf-8" } }
      );
    }
  })());
});
