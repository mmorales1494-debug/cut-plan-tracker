const CACHE_NAME = "ledge-shell-v20";
const SHELL_FILES = [
  "./",
  "./index.html",
  "./styles.css",
  "./data.js",
  "./app.js",
  "./manifest.json",
  "./icons/icon-192.png",
  "./icons/icon-512.png",
  "./icons/icon-180.png",
  "./library.json", // exercise library text (~100 KB gzipped), so it works offline
  // Exercise drawings (Everkinetic, CC BY-SA 4.0) — cached up front so "How it looks" works
  // in a garage with no signal.
  "./media/exercises/0005-relaxation.png",
  "./media/exercises/0005-tension.png",
  "./media/exercises/0018-relaxation.png",
  "./media/exercises/0018-tension.png",
  "./media/exercises/0025-relaxation.png",
  "./media/exercises/0025-tension.png",
  "./media/exercises/0032-relaxation.png",
  "./media/exercises/0032-tension.png",
  "./media/exercises/0042-relaxation.png",
  "./media/exercises/0042-tension.png",
  "./media/exercises/0049-relaxation.png",
  "./media/exercises/0049-tension.png",
  "./media/exercises/0062-relaxation.png",
  "./media/exercises/0062-tension.png",
  "./media/exercises/0080-relaxation.png",
  "./media/exercises/0080-tension.png",
  "./media/exercises/0087-relaxation.png",
  "./media/exercises/0087-tension.png",
  "./media/exercises/0099-relaxation.png",
  "./media/exercises/0099-tension.png",
  "./media/exercises/0103-relaxation.png",
  "./media/exercises/0103-tension.png",
  "./media/exercises/0118-relaxation.png",
  "./media/exercises/0118-tension.png",
  "./media/exercises/0122-relaxation.png",
  "./media/exercises/0122-tension.png",
  "./media/exercises/0183-relaxation.png",
  "./media/exercises/0183-tension.png",
  "./media/exercises/0196-relaxation.png",
  "./media/exercises/0196-tension.png",
  "./media/exercises/0206-relaxation.png",
  "./media/exercises/0206-tension.png",
  "./media/exercises/0214-relaxation.png",
  "./media/exercises/0214-tension.png",
  "./media/exercises/0220-relaxation.png",
  "./media/exercises/0220-tension.png",
  "./media/exercises/0224-relaxation.png",
  "./media/exercises/0224-tension.png",
  "./media/exercises/0226-relaxation.png",
  "./media/exercises/0226-tension.png",
  "./media/exercises/0227-relaxation.png",
  "./media/exercises/0227-tension.png",
  "./media/exercises/0286-relaxation.png",
  "./media/exercises/0286-tension.png",
];

self.addEventListener("install", event => {
  event.waitUntil(
    caches.open(CACHE_NAME).then(cache => cache.addAll(SHELL_FILES)).then(() => self.skipWaiting())
  );
});

self.addEventListener("activate", event => {
  event.waitUntil(
    caches.keys().then(keys =>
      Promise.all(keys.filter(k => k !== CACHE_NAME).map(k => caches.delete(k)))
    ).then(() => self.clients.claim())
  );
});

// Network-first: always try to fetch the latest version when online, so pushed
// updates show up on next load instead of being stuck on whatever was cached first.
// cache: "no-store" bypasses the browser's own HTTP cache too, not just the SW cache —
// otherwise the browser can quietly serve a stale file even though this handler "asked
// the network." Falls back to the SW cache only when actually offline.
self.addEventListener("fetch", event => {
  if (event.request.method !== "GET") return;
  event.respondWith(
    fetch(event.request, { cache: "no-store" }).then(res => {
      const copy = res.clone();
      caches.open(CACHE_NAME).then(cache => cache.put(event.request, copy));
      return res;
    }).catch(() => caches.match(event.request))
  );
});
