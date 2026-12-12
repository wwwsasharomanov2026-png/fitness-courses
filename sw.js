const CACHE_NAME = "sasha-form-shell-v144";
const APP_SHELL = ["./", "./index.html", "./exercise-catalog.js", "./exercise.html", "./exercise-page.js", "./manifest.webmanifest", "./icon.svg", "./visual-refresh.css", "./motion.css", "./motion.js", "./visual-finish.css", "./readability.css", "./program-effects.css", "./program-effects.js", "./mentorship/"];
const APP_SCOPE = new URL("./", self.location.href);

self.addEventListener("install", event => {
  event.waitUntil(caches.open(CACHE_NAME).then(cache => cache.addAll(APP_SHELL)));
  self.skipWaiting();
});

self.addEventListener("activate", event => {
  event.waitUntil(
    caches.keys().then(keys => Promise.all(
      keys.filter(key => key.startsWith("sasha-form-shell-") && key !== CACHE_NAME).map(key => caches.delete(key))
    ))
  );
  self.clients.claim();
});

self.addEventListener("fetch", event => {
  const requestUrl = new URL(event.request.url);
  if (event.request.method !== "GET" || requestUrl.origin !== self.location.origin || !requestUrl.pathname.startsWith(APP_SCOPE.pathname)) return;
  event.respondWith(
    fetch(event.request).then(response => {
      if (response && response.ok) {
        const copy = response.clone();
        caches.open(CACHE_NAME).then(cache => cache.put(event.request, copy));
      }
      return response;
    }).catch(() => caches.open(CACHE_NAME).then(cache =>
      cache.match(event.request).then(cached => {
        if (cached) return cached;
        if (event.request.mode === "navigate") return cache.match(APP_SCOPE.href);
        return Response.error();
      })
    ))
  );
});
