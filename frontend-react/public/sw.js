const CACHE_NAME = "govguide-v1";
// Services the person has opened, kept so they can be read again without a network.
const SERVICES_CACHE = "govguide-services-v1";
// The files of this build, written in after the build (scripts/precache-list.mjs) so that any page opens offline,
// not only the ones already visited. The product page's 3D film is left out: it is large, optional, and kept the
// first time a browser fetches it. Empty while developing.
const BUILD_FILES = [];
const PRECACHE_URLS = ["/", "/manifest.json", "/icon.svg", ...BUILD_FILES];

self.addEventListener("install", (e) => {
  e.waitUntil(
    caches.open(CACHE_NAME).then((cache) => cache.addAll(PRECACHE_URLS))
  );
  self.skipWaiting();
});

self.addEventListener("activate", (e) => {
  e.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(
        keys
          .filter((k) => k !== CACHE_NAME && k !== SERVICES_CACHE)
          .map((k) => caches.delete(k))
      )
    ).then(() => BUILD_FILES.length > 0 && dropOtherBuilds())
  );
  self.clients.claim();
});

// A new build starts from its own files: pages and files saved under an older build point at files that are gone.
async function dropOtherBuilds() {
  const cache = await caches.open(CACHE_NAME);
  const keep = new Set(PRECACHE_URLS.map((address) => new URL(address, self.location.origin).href));
  const saved = await cache.keys();
  await Promise.all(saved.filter((request) => !keep.has(request.url)).map((request) => cache.delete(request)));
}

// The service list and single services. The API is on another address in production, so only the path counts.
// The list, one service, and one state's own details for a service (its place to apply, fees, office).
const isServicePath = (url) => url.pathname === "/api/v1/services" || /^\/api\/v1\/services\/[A-Za-z0-9_]+(\/states\/[A-Za-z]{2})?$/.test(url.pathname);

// Public service information only. Nothing sent with a sign-in is kept: on a shared phone it is someone's own data.
const isPublicServiceData = (request, url) => isServicePath(url) && !request.headers.has("Authorization");

// The same service data reaches this worker without the headers it was first asked with. Opened, not matched by
// name: a match names a store that may not exist yet, and fails.
const savedCopy = (cacheName, request) => caches.open(cacheName).then((cache) => cache.match(request, { ignoreVary: true }));

// A first visit loads its services before this worker starts, so they pass it by. The page sends the address of
// everything it loads; the public service data among them is saved too.
self.addEventListener("message", (e) => {
  if (e.data?.type !== "loaded" || !Array.isArray(e.data.urls)) return;
  const saves = [];
  for (const address of e.data.urls) {
    let url;
    try {
      url = new URL(address);
    } catch {
      continue;
    }
    if (isServicePath(url)) {
      saves.push(savedCopy(SERVICES_CACHE, address)
        .then((saved) => saved || caches.open(SERVICES_CACHE).then((cache) => cache.add(address)))
        .catch(() => {}));
    }
  }
  e.waitUntil(Promise.all(saves));
});

const offline = () =>
  new Response(JSON.stringify({ error: "Offline" }), {
    status: 503,
    headers: { "Content-Type": "application/json" },
  });

self.addEventListener("fetch", (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== "GET") return;
  if (url.pathname.startsWith("/api/")) {
    if (isPublicServiceData(e.request, url)) {
      // Fresh when online; the copy saved last time when not.
      e.respondWith(
        fetch(e.request)
          .then((response) => {
            if (response.ok) {
              const clone = response.clone();
              caches.open(SERVICES_CACHE).then((cache) => cache.put(e.request, clone));
            }
            return response;
          })
          .catch(() => savedCopy(SERVICES_CACHE, e.request).then((saved) => saved || offline()))
      );
      return;
    }
    e.respondWith(fetch(e.request).catch(offline));
    return;
  }
  // The app's files are the same for every page that asks; the browser's module requests carry headers the copies
  // saved at install were not asked with.
  e.respondWith(
    caches.match(e.request, { ignoreVary: true }).then((cached) => {
      const fetchPromise = fetch(e.request)
        .then((response) => {
          if (response.ok) {
            const clone = response.clone();
            caches.open(CACHE_NAME).then((cache) => cache.put(e.request, clone));
          }
          return response;
        })
        // Offline on a page never opened before: the app itself, which then reads the saved services.
        .catch(() => cached || (e.request.mode === "navigate" ? caches.match("/") : undefined));
      return cached || fetchPromise;
    })
  );
});
