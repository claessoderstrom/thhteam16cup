// Offline support: network first, fall back to cache (bra när täckningen i ishallen är dålig).
const CACHE = "thhcup-v47";
const FILES = ["./", "index.html", "styles.css", "data.js", "app.js", "manifest.webmanifest", "funk.enc.json",
  "assets/logo.png", "assets/apple-maps.png", "assets/google-maps.png", "assets/vendor/qrcode.js", "assets/poster-player.svg", "assets/icon-192.png", "assets/icon-512.png", "assets/icon-maskable-512.png",
  "assets/clubs/vasby.svg", "assets/clubs/dif.svg", "assets/clubs/haninge.svg", "assets/clubs/vallentuna.svg",
  "assets/clubs/viggbyholm.svg", "assets/clubs/foc.png", "assets/clubs/jarna.png"];

self.addEventListener("install", (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(FILES.map((f) => new Request(f, { cache: "reload" })))).then(() => self.skipWaiting()));
});
self.addEventListener("activate", (e) => {
  e.waitUntil(caches.keys().then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
    .then(() => self.clients.claim()));
});
self.addEventListener("fetch", (e) => {
  if (e.request.method !== "GET" || new URL(e.request.url).origin !== location.origin) return;
  e.respondWith(
    // "no-cache": fråga alltid servern om filen är ändrad, så att ingen gammal version fastnar.
    fetch(e.request, { cache: "no-cache" }).then((res) => {
      if (res.ok) { const copy = res.clone(); caches.open(CACHE).then((c) => c.put(e.request, copy)); }
      return res;
    }).catch(() => caches.match(e.request, { ignoreSearch: true }))
  );
});
