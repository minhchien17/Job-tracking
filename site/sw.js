/* Job Tracker service worker: fast start, works offline, updates itself.
   VERSION is stamped by the daily GitHub Actions run, so each deploy makes a new cache. */
const VERSION = "__BUILD__";
const SHELL = `jt-shell-${VERSION}`;
const DATA = "jt-data";
const STATIC = "jt-static-v1";
const SHELL_FILES = [
  "./", "index.html", "css/style.css", "js/theme.js", "js/store.js", "js/pwa.js", "js/cv.js", "js/app.js", "js/apps.js", "js/contacts.js", "js/addjob.js", "js/prep.js", "js/rootcv.js",
  "js/learning.js", "js/progress.js", "js/tailor.js", "manifest.webmanifest",
  "icons/icon-192.png", "icons/icon-512.png", "icons/apple-touch-icon.png",
];

self.addEventListener("install", (e) => {
  e.waitUntil(caches.open(SHELL).then((c) => c.addAll(SHELL_FILES.map((u) => new Request(u, { cache: "reload" })))).then(() => self.skipWaiting()));
});

self.addEventListener("activate", (e) => {
  e.waitUntil((async () => {
    for (const k of await caches.keys()) if (k.startsWith("jt-shell-") && k !== SHELL) await caches.delete(k);
    if (self.registration.navigationPreload) await self.registration.navigationPreload.enable().catch(() => {});
    await self.clients.claim();
    // Keep a first copy of the job list, so the app opens offline even if it was only visited once.
    const data = await caches.open(DATA);
    if (!(await data.match("data/jobs.json"))) await data.add("data/jobs.json").catch(() => {});
  })());
});

self.addEventListener("message", (e) => { if (e.data === "skipWaiting") self.skipWaiting(); });

async function networkFirst(req, cacheName, preload) {
  const cache = await caches.open(cacheName);
  try {
    const res = (preload && await preload) || await fetch(req);
    if (res && res.ok) { cache.put(req, res.clone()); return res; }
    return (await cache.match(req, { ignoreSearch: true })) || res;      // server trouble: yesterday's copy beats an error page
  } catch (err) {
    const hit = await cache.match(req, { ignoreSearch: true });
    if (hit) return hit;
    throw err;
  }
}

async function cacheFirst(req, cacheName) {
  const cache = await caches.open(cacheName);
  const hit = await cache.match(req);
  if (hit) return hit;
  const res = await fetch(req);
  if (res && (res.ok || res.type === "opaque")) cache.put(req, res.clone());
  return res;
}

/* Scripts and styles carry a version (app.js?v=…). An exact match is always right, so it's served at once. A new version comes
   from the network, and only when that fails (offline) is another version used: a new page must never run old scripts. */
async function versioned(req) {
  const cache = await caches.open(SHELL);
  const hit = await cache.match(req);
  if (hit) return hit;
  try {
    const res = await fetch(req);
    if (res && res.ok) { cache.put(req, res.clone()); return res; }
    return (await cache.match(req, { ignoreSearch: true })) || res;
  } catch (err) {
    const other = await cache.match(req, { ignoreSearch: true });
    if (other) return other;
    throw err;
  }
}

self.addEventListener("fetch", (e) => {
  const req = e.request;
  if (req.method !== "GET") return;
  const url = new URL(req.url);
  const scope = new URL(self.registration.scope);

  // Fonts and other static CDN files: keep them once downloaded.
  if (/fonts\.(googleapis|gstatic)\.com$/.test(url.hostname)) { e.respondWith(cacheFirst(req, STATIC)); return; }
  if (url.origin !== scope.origin || !url.pathname.startsWith(scope.pathname)) return;

  const path = url.pathname.slice(scope.pathname.length);
  if (req.mode === "navigate") { e.respondWith(networkFirst(new Request("./", { cache: "no-cache" }), SHELL, e.preloadResponse).catch(() => caches.match("./"))); return; }
  if (path.startsWith("data/")) { e.respondWith(networkFirst(req, DATA)); return; }       // fresh jobs every day, last copy offline
  if (path.startsWith("vendor/") || path.startsWith("icons/")) { e.respondWith(cacheFirst(req, STATIC)); return; }
  e.respondWith(versioned(req));
});
