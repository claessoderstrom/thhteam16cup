// Offline support: network first, fall back to cache (bra när täckningen i ishallen är dålig).
const CACHE = "thhcup-v124";
const FILES = ["./", "index.html", "styles.css", "data.js", "app.js", "manifest.webmanifest", "funk.enc.json",
  "assets/logo.png", "assets/apple-maps.png", "assets/google-maps.png", "assets/vendor/qrcode.js", "assets/icon-192.png", "assets/tab-round-32.png", "assets/tab-round-96.png", "assets/icon-512.png", "assets/icon-maskable-512.png",
  "assets/clubs/vasby.svg", "assets/clubs/dif.svg", "assets/clubs/haninge.svg", "assets/clubs/vallentuna.svg",
  "assets/clubs/viggbyholm.svg", "assets/clubs/foc.png", "assets/clubs/jarna.png", "assets/clubs/knivsta.png", "assets/clubs/nykoping.png", "assets/clubs/alta.png",
  "assets/notify/thh.png", "assets/notify/vasby-hockey.png", "assets/notify/djurgardens-if.png", "assets/notify/haninge-anchors.png", "assets/notify/vallentuna-hockey.png", "assets/notify/viggbyholm.png", "assets/notify/foc-farsta.png", "assets/notify/jarna-sk.png", "assets/notify/knivsta-spartans.png", "assets/notify/nykopings-sk.png", "assets/notify/alta-if.png"];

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

// Pushnotiser från cupens notistjänst (tools/push-worker.js)
self.addEventListener("push", (e) => {
  let d = {};
  try { d = e.data ? e.data.json() : {}; } catch (err) { d = { body: e.data && e.data.text() }; }
  const title = d.title || "THH Team 16 Cup";
  e.waitUntil(Promise.all([
    self.registration.showNotification(title, {
      body: d.body || "", icon: d.icon || "assets/icon-192.png", tag: d.tag || undefined, renotify: !!(d.tag && d.renotify),
      data: { url: d.url || "./" }, lang: "sv", ...(d.image ? { image: d.image } : {}), // kartbild: visas på Android, inte på iPhone
    }),
    // Öppna fönster: hämta nya meddelanden/tider direkt (och igen lite senare när sidan hunnit publiceras).
    self.clients.matchAll({ type: "window" }).then((cs) => cs.forEach((c) => c.postMessage({ type: "refresh" }))),
  ]));
});
self.addEventListener("notificationclick", (e) => {
  e.notification.close();
  const url = new URL((e.notification.data && e.notification.data.url) || "./", self.registration.scope).href;
  e.waitUntil(self.clients.matchAll({ type: "window", includeUncontrolled: true }).then((cs) => {
    const c = cs.find((x) => x.url.startsWith(self.registration.scope));
    if (c) return c.focus().then((w) => (w && "navigate" in w ? w.navigate(url) : w));
    return self.clients.openWindow(url);
  }));
});
