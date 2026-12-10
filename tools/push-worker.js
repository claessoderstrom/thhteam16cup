// Notistjänst för THH Team 16 Cup – Cloudflare Worker (Web Push med VAPID, RFC 8291/8292).
// Lagrar telefonernas prenumerationer i KV (binding SUBS) och skickar ut notiser i omgångar.
// Hemligheter (sätts vid uppladdning, finns inte i repot): VAPID_PUBLIC, VAPID_PRIVATE_JWK, ADMIN_KEY.
// Endpoints:
//   POST /subscribe   { subscription }            – spara en telefon
//   POST /unsubscribe { endpoint }                – ta bort en telefon
//   POST /send        { title, body, url, tag }   – (admin) skapar ett utskick, svarar { id }
//   POST /push        { id, cursor }              – (admin) skickar till nästa omgång telefoner
//   GET  /stats                                    – (admin) antal telefoner

const enc = new TextEncoder();
const b64u = (buf) => btoa(String.fromCharCode(...new Uint8Array(buf))).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
const ub64u = (s) => Uint8Array.from(atob(s.replace(/-/g, "+").replace(/_/g, "/") + "===".slice((s.length + 3) % 4)), (c) => c.charCodeAt(0));
const concat = (...a) => { const out = new Uint8Array(a.reduce((n, x) => n + x.length, 0)); let o = 0; for (const x of a) { out.set(x, o); o += x.length; } return out; };
const BATCH = 10;

async function hkdf(salt, ikm, info, len) {
  const key = await crypto.subtle.importKey("raw", ikm, "HKDF", false, ["deriveBits"]);
  return new Uint8Array(await crypto.subtle.deriveBits({ name: "HKDF", hash: "SHA-256", salt, info }, key, len * 8));
}

// Krypterar en notis enligt RFC 8291 (aes128gcm).
export async function encryptPayload(sub, plaintext) {
  const uaPub = ub64u(sub.keys.p256dh), auth = ub64u(sub.keys.auth);
  const as = await crypto.subtle.generateKey({ name: "ECDH", namedCurve: "P-256" }, true, ["deriveBits"]);
  const asPub = new Uint8Array(await crypto.subtle.exportKey("raw", as.publicKey));
  const uaKey = await crypto.subtle.importKey("raw", uaPub, { name: "ECDH", namedCurve: "P-256" }, false, []);
  const shared = new Uint8Array(await crypto.subtle.deriveBits({ name: "ECDH", public: uaKey }, as.privateKey, 256));
  const ikm = await hkdf(auth, shared, concat(enc.encode("WebPush: info\0"), uaPub, asPub), 32);
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const cek = await hkdf(salt, ikm, enc.encode("Content-Encoding: aes128gcm\0"), 16);
  const nonce = await hkdf(salt, ikm, enc.encode("Content-Encoding: nonce\0"), 12);
  const key = await crypto.subtle.importKey("raw", cek, "AES-GCM", false, ["encrypt"]);
  const ct = new Uint8Array(await crypto.subtle.encrypt({ name: "AES-GCM", iv: nonce }, key, concat(enc.encode(plaintext), new Uint8Array([2]))));
  const rs = new Uint8Array([0, 0, 16, 0]); // 4096
  return concat(salt, rs, new Uint8Array([asPub.length]), asPub, ct);
}

// VAPID-JWT (ES256) för en push-tjänst (aud = endpointens origin).
export async function vapidAuth(endpoint, env) {
  const aud = new URL(endpoint).origin;
  const header = b64u(enc.encode(JSON.stringify({ typ: "JWT", alg: "ES256" })));
  const claims = b64u(enc.encode(JSON.stringify({ aud, exp: Math.floor(Date.now() / 1000) + 55 * 60, sub: env.VAPID_SUBJECT || "https://claessoderstrom.github.io/thhteam16cup/" })));
  const key = await crypto.subtle.importKey("jwk", JSON.parse(env.VAPID_PRIVATE_JWK), { name: "ECDSA", namedCurve: "P-256" }, false, ["sign"]);
  const sig = await crypto.subtle.sign({ name: "ECDSA", hash: "SHA-256" }, key, enc.encode(`${header}.${claims}`));
  return `vapid t=${header}.${claims}.${b64u(sig)}, k=${env.VAPID_PUBLIC}`;
}

async function sendOne(sub, payload, env, jwtCache) {
  const aud = new URL(sub.endpoint).origin;
  if (!jwtCache[aud]) jwtCache[aud] = await vapidAuth(sub.endpoint, env);
  const body = await encryptPayload(sub, payload);
  const r = await fetch(sub.endpoint, { method: "POST", body, headers: { Authorization: jwtCache[aud], "Content-Encoding": "aes128gcm", "Content-Type": "application/octet-stream", TTL: "3600", Urgency: "high" } });
  return r.status;
}

const subKey = async (endpoint) => "sub:" + b64u(await crypto.subtle.digest("SHA-256", enc.encode(endpoint)));

function cors(req) {
  const o = req.headers.get("Origin") || "";
  const ok = /^https:\/\/[a-z0-9-]+\.github\.io$/.test(o) || /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(o) || o === "http://app.test";
  return { "Access-Control-Allow-Origin": ok ? o : "https://claessoderstrom.github.io", "Access-Control-Allow-Methods": "GET, POST, OPTIONS", "Access-Control-Allow-Headers": "Content-Type, Authorization", "Access-Control-Max-Age": "86400", Vary: "Origin" };
}
const json = (req, data, status = 200) => new Response(JSON.stringify(data), { status, headers: { "Content-Type": "application/json", ...cors(req) } });

export default {
  async fetch(req, env) {
    if (req.method === "OPTIONS") return new Response(null, { status: 204, headers: cors(req) });
    const path = new URL(req.url).pathname;
    const isAdmin = (req.headers.get("Authorization") || "") === `Bearer ${env.ADMIN_KEY}`;
    try {
      if (path === "/" || path === "/vapid") return json(req, { ok: true, vapid: env.VAPID_PUBLIC });
      if (req.method === "POST" && path === "/subscribe") {
        const { subscription: s } = await req.json();
        if (!s || typeof s.endpoint !== "string" || !/^https:\/\//.test(s.endpoint) || !s.keys || !s.keys.p256dh || !s.keys.auth || s.endpoint.length > 1000) return json(req, { error: "bad subscription" }, 400);
        await env.SUBS.put(await subKey(s.endpoint), JSON.stringify({ endpoint: s.endpoint, keys: { p256dh: s.keys.p256dh, auth: s.keys.auth } }), { expirationTtl: 60 * 60 * 24 * 120 });
        return json(req, { ok: true });
      }
      if (req.method === "POST" && path === "/unsubscribe") {
        const { endpoint } = await req.json();
        if (typeof endpoint === "string") await env.SUBS.delete(await subKey(endpoint));
        return json(req, { ok: true });
      }
      if (!isAdmin) return json(req, { error: "unauthorized" }, 401);
      if (req.method === "GET" && path === "/stats") {
        let n = 0, cursor; do { const l = await env.SUBS.list({ prefix: "sub:", cursor }); n += l.keys.length; cursor = l.list_complete ? null : l.cursor; } while (cursor);
        return json(req, { subscribers: n });
      }
      if (req.method === "POST" && path === "/send") {
        const { title, body, url, tag } = await req.json();
        if (!title || !body) return json(req, { error: "title and body required" }, 400);
        const id = Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
        await env.SUBS.put("msg:" + id, JSON.stringify({ title: String(title).slice(0, 80), body: String(body).slice(0, 300), url: url || "./", tag: tag || id, time: new Date().toISOString() }), { expirationTtl: 3600 });
        return json(req, { id });
      }
      if (req.method === "POST" && path === "/push") {
        const { id, cursor } = await req.json();
        const msg = await env.SUBS.get("msg:" + id);
        if (!msg) return json(req, { error: "unknown id" }, 404);
        const l = await env.SUBS.list({ prefix: "sub:", cursor: cursor || undefined, limit: BATCH });
        const jwt = {}; let sent = 0, gone = 0, failed = 0;
        await Promise.all(l.keys.map(async (k) => {
          const s = await env.SUBS.get(k.name, "json"); if (!s) return;
          try {
            const st = await sendOne(s, msg, env, jwt);
            if (st === 404 || st === 410) { gone++; await env.SUBS.delete(k.name); } else if (st >= 200 && st < 300) sent++; else failed++;
          } catch (e) { failed++; }
        }));
        return json(req, { sent, gone, failed, next: l.list_complete ? null : l.cursor });
      }
      return json(req, { error: "not found" }, 404);
    } catch (e) {
      return json(req, { error: String(e && e.message || e) }, 500);
    }
  },
};
