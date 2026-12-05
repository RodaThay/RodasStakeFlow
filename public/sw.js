const cacheName = "rodasflow-offline-v2";
const offline = "/offline.html";
const assets = [offline, "/icon.svg", "/icons/icon-192.png", "/icons/icon-512.png", "/manifest.json"];

self.addEventListener("install", (event) => {
  event.waitUntil(caches.open(cacheName).then((cache) => cache.addAll(assets)).then(() => self.skipWaiting()));
});

self.addEventListener("activate", (event) => {
  event.waitUntil(caches.keys().then((keys) => Promise.all(keys
    .filter((key) => (key.startsWith("rodasflow-offline-") || key.startsWith("stakeflow-offline-")) && key !== cacheName).map((key) => caches.delete(key))))
    .then(() => self.clients.claim()));
});

self.addEventListener("fetch", (event) => {
  if (event.request.mode === "navigate") {
    event.respondWith(fetch(event.request).catch(() => caches.match(offline)));
  } else if (event.request.method === "GET" && new URL(event.request.url).origin === self.location.origin &&
             assets.includes(new URL(event.request.url).pathname)) {
    event.respondWith(caches.match(event.request).then((response) => response || fetch(event.request)));
  }
});
