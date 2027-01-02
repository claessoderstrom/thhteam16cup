// Notistjänst för THH Team 16 Cup – Cloudflare Worker (Web Push med VAPID, RFC 8291/8292).
// Lagrar telefonernas prenumerationer i KV (binding SUBS) och skickar ut notiser i omgångar.
// Hemligheter (sätts vid uppladdning, finns inte i repot): VAPID_PUBLIC, VAPID_PRIVATE_JWK, ADMIN_KEY.
// Endpoints:
//   POST /subscribe   { subscription }            – spara en telefon
//   POST /unsubscribe { endpoint }                – ta bort en telefon
//   POST /send        { title, body, url, tag }   – (admin) skapar ett utskick, svarar { id }
//   POST /push        { id, cursor }              – (admin) skickar till nästa omgång telefoner
//   GET  /stats                                    – (admin) antal telefoner
//   GET  /msg/status                               – (admin) är ett meddelandelösenord valt, och är sessionen giltig?
//   POST /msg/setup   { code | session, salt, iter, verifier, ghToken } – (admin) välj eller byt meddelandelösenord
//   POST /msg/login   { verifier }                 – (admin) lås upp utskick, svarar { session }
//   POST /msg/token   { token }                    – (admin + session) byt GitHub-nyckel
//   POST /msg/publish { op, ... }                  – (admin + session) ändra messages.json
// Meddelandelösenordet: alla funktionärer har admin-nyckeln (den ligger i funktionärsfilen), så den räcker inte
// för utskick. När ett lösenord är valt kräver /send, /push, /mail/send och /msg/publish dessutom en session från
// /msg/login ("Authorization: Bearer <admin-nyckel> <session>"). Lösenordet skickas aldrig hit – bara ett
// PBKDF2-härlett värde, och av det sparas bara en hash. GitHub-nyckeln ligger krypterad i KV.
//   GET  /work                                     – (admin) föräldrarnas arbetsschema, läst ur SharePoint-listan Arbetsschema
//   POST /work/follow { endpoint, names }          – (admin) vilka namn i arbetsschemat en telefon följer
//   GET  /squads                                   – (admin) THH:s laguppställningar på cupdagen, lästa ur Lagappens lista Matcher
//   POST /work/pick   { id, names, os, push }      – (admin) vilka namn som är valda på en enhet (för adminvyn)
//   GET  /adm/status, POST /adm/login, POST /adm/setup – (admin) adminvyns lösenord, samma sätt som meddelandelösenordet
//   GET  /adm/work                                 – (admin + adminsession) vilka i arbetsschemat som är valda på någon enhet
// Adminlösenordet är ett eget lösenord: varken admin-nyckeln eller meddelandelösenordet räcker för /adm/work.
//   GET  /lunch?at=ISO-tid                         – (admin) lunchnotisernas läge (provkörning, skickar inget)
// Automatiska lunchnotiser: en cron-trigger varje minut läser notify.json (lunchsittningarna, byggs från
// data.js med tools/build-notify.mjs) och messages.json (tidsjusteringen) från appens adress och skickar
// "🍽️ Lunch" ca 5 min före varje sittning, en gång per sittning. Matchnotiser ("🏒 Plan 2 kl 10:18: THH 1")
// går 10 min före varje omgång, bara till telefoner som följer något av lagen. Fasta notiser (scheduled i
// notify.json, t.ex. välkomstnotisen kl 07:55) går till alla. Gör bara något på cupdagen (CUP_DATE).
//
// E-post från den delade brevlådan via Microsoft Graph (app-registrering i Entra, application-behörigheter
// Mail.Send + Mail.Read). Inställningar: MS_TENANT_ID, MS_CLIENT_ID, MAILBOX (vanliga variabler) och
// MS_CLIENT_SECRET (hemlighet, läggs in i Cloudflare – aldrig i repot).
//   GET  /mail/status                               – (admin) är Graph inställt och når vi brevlådan?
//   POST /mail/send   { to, name, club, subject, html, inline, test } – (admin) skicka ett mejl
//   POST /mail/poll                                 – (admin) läs svar nu (görs annars var 5:e minut)
//   GET  /phones                                    – (admin) mobilnummer från kontaktpersonernas svar
//   POST /phones      { club, phone }               – (admin) rätta/ta bort ett nummer för hand
// Svar på utskicket matchas mot klubben (avsändaradress eller klubbnamnet i ämnesraden). Mobilnumret
// plockas ur svarets egen text (inte det citerade mejlet) och sparas i KV under "phone:<klubb>". Det visas
// bara i funktionärsdelen (kräver admin-nyckeln, som ligger i den krypterade funktionärsfilen).
//
// Anmälningslistan i SharePoint ("THH Cup") läses direkt när funktionärssidan hämtar /phones: kontaktperson,
// mejl, mobil, antal och allergier per klubb. Mobilnummer från nya mejlsvar skrivs in i kolumnen Mobil om den är
// tom (ett ifyllt nummer skrivs aldrig över). Behörighet: Sites.Selected med rollen write på just den sajten.

const enc = new TextEncoder();
const b64u = (buf) => btoa(String.fromCharCode(...new Uint8Array(buf))).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
const ub64u = (s) => Uint8Array.from(atob(s.replace(/-/g, "+").replace(/_/g, "/") + "===".slice((s.length + 3) % 4)), (c) => c.charCodeAt(0));
const concat = (...a) => { const out = new Uint8Array(a.reduce((n, x) => n + x.length, 0)); let o = 0; for (const x of a) { out.set(x, o); o += x.length; } return out; };
const BATCH = 10;
const SITE = "https://claessoderstrom.github.io/thhteam16cup/";
const SELF = "https://thh-cup-push.thhcup.workers.dev";
const CUP_DATE = "2027-01-09";
const CUP_MAILBOX = "thhteam16cup@thhteam16.onmicrosoft.com"; // påminnelsen 1 januari skickades härifrån
const GH_REPO = "claessoderstrom/thhteam16cup";

// ---------- meddelandelösenord ----------
const SESSION_H = 24, MAX_FAILS = 10;
const sha = async (s) => b64u(await crypto.subtle.digest("SHA-256", enc.encode(s)));
// Egna nycklar härleds ur VAPID-nyckeln, som bara servern har (admin-nyckeln känner alla funktionärer till).
const serverSecret = (env, label) => hkdf(enc.encode("thhcup"), enc.encode(env.VAPID_PRIVATE_JWK), enc.encode(label), 32);
async function mac(env, text) {
  const key = await crypto.subtle.importKey("raw", await serverSecret(env, "mac"), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  return b64u(await crypto.subtle.sign("HMAC", key, enc.encode(text)));
}
const same = (a, b) => { if (typeof a !== "string" || typeof b !== "string" || a.length !== b.length) return false; let d = 0; for (let i = 0; i < a.length; i++) d |= a.charCodeAt(i) ^ b.charCodeAt(i); return d === 0; };
const getPw = (env) => env.SUBS.get("msg-pw", "json");
// kind skiljer sessionerna åt: en session för meddelanden gäller aldrig i adminvyn och tvärtom.
async function newSession(env, pw, kind = "session", hours = SESSION_H) {
  const head = `${Date.now() + hours * 36e5}.${pw.v}`;
  return `${head}.${await mac(env, `${kind}:${head}`)}`;
}
async function validSession(env, pw, session, kind = "session") {
  const [exp, v, sig] = String(session || "").split(".");
  return !!pw && !!sig && v === pw.v && +exp > Date.now() && same(sig, await mac(env, `${kind}:${exp}.${v}`));
}
const internalKey = (env) => mac(env, "internal"); // serverns egna anrop till /push
async function sealToken(env, token) {
  const key = await crypto.subtle.importKey("raw", await serverSecret(env, "gh"), "AES-GCM", false, ["encrypt"]), iv = crypto.getRandomValues(new Uint8Array(12));
  await env.SUBS.put("msg-gh", JSON.stringify({ i: b64u(iv), d: b64u(await crypto.subtle.encrypt({ name: "AES-GCM", iv }, key, enc.encode(token))) }));
}
async function openToken(env) {
  const f = await env.SUBS.get("msg-gh", "json");
  if (!f) throw new Error("GitHub-nyckeln saknas.");
  const key = await crypto.subtle.importKey("raw", await serverSecret(env, "gh"), "AES-GCM", false, ["decrypt"]);
  return new TextDecoder().decode(await crypto.subtle.decrypt({ name: "AES-GCM", iv: ub64u(f.i) }, key, ub64u(f.d)));
}
async function gh(token, path, opts = {}) {
  const r = await fetch(`https://api.github.com/repos/${GH_REPO}${path}`, { ...opts, headers: { Accept: "application/vnd.github+json", Authorization: `Bearer ${token}`,
    "User-Agent": "thh-cup-push", "X-GitHub-Api-Version": "2022-11-28", ...(opts.body ? { "Content-Type": "application/json" } : {}) } });
  if (r.status === 404 && !opts.method) return null;
  if (!r.ok) throw new Error(r.status === 401 ? "GitHub-nyckeln fungerar inte längre (ogiltig eller utgången)." : r.status === 403 ? "GitHub-nyckeln saknar skrivrättighet till repot."
    : r.status === 409 ? "Någon annan publicerade samtidigt – försök igen." : `GitHub svarade ${r.status}.`);
  return r.json();
}
async function checkToken(token) {
  const repo = await gh(token, "");
  if (!repo || !repo.permissions || !repo.permissions.push) throw new Error("GitHub-nyckeln saknar skrivrättighet (Contents: Read and write).");
}
// Den gamla nyckelfilen kunde låsas upp av alla funktionärer – den ska bort när servern har tagit över.
async function dropOldTokenFile(token) {
  const f = await gh(token, "/contents/funk-token.enc.json?ref=main");
  if (f) await gh(token, "/contents/funk-token.enc.json", { method: "DELETE", body: JSON.stringify({ message: "Funktionär: GitHub-nyckeln ligger nu i notistjänsten", sha: f.sha, branch: "main" }) });
}
export function changeDoc(doc, b) {
  const list = Array.isArray(doc.messages) ? doc.messages : [], time = new Date().toISOString();
  if (b.op === "add") {
    const text = String(b.text || "").trim().slice(0, 240);
    if (!text) throw new Error("Meddelandet är tomt.");
    const m = { id: Date.now().toString(36) + Math.random().toString(36).slice(2, 6), text, level: ["info", "viktigt", "puck"].includes(b.level) ? b.level : "info", time };
    return [{ ...doc, messages: [m, ...list] }, `Meddelande: ${text.slice(0, 60)}`];
  }
  if (b.op === "del") return [{ ...doc, messages: list.filter((m) => m.id !== b.id) }, "Ta bort meddelande"];
  if (b.op === "delay") {
    const min = Math.max(-120, Math.min(120, Math.round(+b.min) || 0)), messages = list.filter((m) => m.kind !== "delay");
    const since = (doc.delay && doc.delay.min && doc.delay.since) || (/^\d\d:\d\d$/.test(b.since) ? b.since : "00:00");
    return min ? [{ messages, delay: { min, since } }, `Tidsjustering: ${min > 0 ? "+" : ""}${min} min`] : [{ messages }, "Tidsjustering: tillbaka enligt schema"];
  }
  throw new Error("Okänd ändring.");
}
async function publish(env, b) {
  const token = await openToken(env), f = await gh(token, "/contents/messages.json?ref=main");
  let doc = {};
  try { doc = JSON.parse(new TextDecoder().decode(Uint8Array.from(atob(f.content.replace(/\s/g, "")), (c) => c.charCodeAt(0)))) || {}; } catch (e) {}
  const [next, message] = changeDoc(doc, b), out = { messages: next.messages, ...(next.delay && next.delay.min ? { delay: next.delay } : {}) };
  const content = btoa(String.fromCharCode(...enc.encode(JSON.stringify(out, null, 2) + "\n")));
  await gh(token, "/contents/messages.json", { method: "PUT", body: JSON.stringify({ message, content, branch: "main", ...(f ? { sha: f.sha } : {}) }) });
  return out;
}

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

// ---------- automatiska lunchnotiser ----------
const pad = (n) => String(n).padStart(2, "0");
const toMin = (s) => +s.slice(0, 2) * 60 + +s.slice(3, 5);
const hm = (m) => `${pad(Math.floor(m / 60))}:${pad(m % 60)}`;
export function sthlm(d) {
  const p = Object.fromEntries(new Intl.DateTimeFormat("sv-SE", { timeZone: "Europe/Stockholm", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23" })
    .formatToParts(d).map((x) => [x.type, x.value]));
  return { date: `${p.year}-${p.month}-${p.day}`, min: +p.hour * 60 + +p.minute };
}
async function getJson(env, file) {
  const r = await fetch(`${env.SITE_URL || SITE}${file}?ts=${Date.now()}`, { headers: { "Cache-Control": "no-cache" }, cf: { cacheTtl: 0 } });
  if (!r.ok) throw new Error(`${file}: ${r.status}`);
  return r.json();
}
const listText = (a) => (a.length > 1 ? a.slice(0, -1).join(", ") + " och " + a[a.length - 1] : a[0] || "");
export const lunchMessage = (it) => ({
  title: `🍽️ Lunch kl ${it.start}`,
  body: `Snart lunch för ${listText(it.teams)} i föreningslokalen (samma lokal som ledargenomgången). Det är lite kort om tid – kom i tid så hinner alla äta!`,
  url: "./#schema", tag: "lunch-" + it.key, teams: it.ids,
  lunch: { start: it.start, list: it.ids.map((id, i) => ({ id, name: it.teams[i], icon: (it.icons || {})[id] })) },
});
// Personlig lunchnotis: följer telefonen något av lagen visas just de lagen i rubriken och klubbens logga
// som ikon (Android/dator – iPhone visar alltid appens ikon).
export function personalize(msg, sub) {
  const l = msg.lunch, mine = l && sub.teams && sub.teams.length ? l.list.filter((x) => sub.teams.includes(x.id)) : [];
  if (!mine.length) return msg;
  const others = l.list.filter((x) => !mine.includes(x));
  return { ...msg, title: `🍽️ Lunch kl ${l.start} – ${listText(mine.map((x) => x.name))}`, icon: mine[0].icon || msg.icon,
    body: `Snart dags för ${listText(mine.map((x) => x.name))} att äta lunch i föreningslokalen (samma lokal som ledargenomgången).${others.length ? ` Även ${listText(others.map((x) => x.name))} äter då.` : ""} Det är lite kort om tid – kom i tid så hinner alla äta!` };
}
// Räknar ut varje sittnings tid med tidsjusteringen (samma regel som appen: allt som startar efter
// tidpunkten då justeringen publicerades flyttas) och om det är dags att skicka.
function delayOf(msgs) {
  const d = (msgs && msgs.delay) || {};
  const min = Number.isFinite(+d.min) ? Math.max(-120, Math.min(240, Math.round(+d.min))) : 0;
  return { min, s0: min && /^\d\d:\d\d$/.test(d.since || "") ? toMin(d.since) : 0 };
}
export function lunchPlan(cfg, msgs, sent, now) {
  const t = sthlm(now), { min, s0 } = delayOf(msgs);
  const cupDay = t.date === cfg.date, lead = cfg.lead || 5;
  return { date: t.date, now: hm(t.min), cupDay, delay: min, items: cfg.lunch.map((l) => {
    const start = toMin(l.start) + (min && toMin(l.start) > s0 ? min : 0), at = start - lead;
    // Skickas från 5 min före och fram till 10 min efter start (om en minut skulle missas).
    return { key: l.key, ids: l.ids || l.key.split(","), teams: l.teams, icons: l.icons, start: hm(start), at: hm(at), sent: sent[l.key] || null,
      due: cupDay && !sent[l.key] && t.min >= at && t.min < start + 10 };
  }) };
}
// Omgångarna: samma regel som appen (en omgång flyttas om den slutar efter tidpunkten för justeringen).
export function matchPlan(cfg, msgs, sent, now) {
  const t = sthlm(now), { min, s0 } = delayOf(msgs), cupDay = t.date === cfg.date, lead = cfg.matchLead || 10;
  return (cfg.rounds || []).map((r) => {
    const start = toMin(r.start) + (min && toMin(r.end || r.start) > s0 ? min : 0), at = start - lead;
    return { key: r.key, no: r.no, start: hm(start), at: hm(at), games: r.games, sent: sent[r.key] || null,
      due: cupDay && !sent[r.key] && t.min >= at && t.min < start };
  });
}
export function matchMessage(cfg, it) {
  const team = (id) => ({ id, name: (cfg.names || {})[id] || id, icon: (cfg.icons || {})[id] });
  return { title: `🏒 Match kl ${it.start}`, body: "Snart match!", url: "./#schema", tag: it.key, requireTeams: true,
    teams: it.games.flatMap((g) => [g.home, g.away]),
    match: { start: it.start, lead: cfg.matchLead || 10, no: it.no, games: it.games.map((g) => ({ plan: g.plan, entrance: g.entrance, home: team(g.home), away: team(g.away) })) } };
}
// Personlig matchnotis för lagen telefonen följer (null = telefonen följer inget av lagen). Plan, motståndare och
// sida står först. Trycker man på notisen öppnas den animerade kartan i appen (#match/omgång-plan).
export function personalizeMatch(msg, sub) {
  const f = (sub.teams || []), M = msg.match, games = [];
  for (const g of M.games) {
    const mine = [g.home, g.away].filter((t) => f.includes(t.id));
    if (mine.length) games.push({ g, mine, opp: mine[0] === g.home ? g.away : g.home });
  }
  if (!games.length) return null;
  const atEntrance = (g, t) => g.entrance === t.id;
  const side = (g, t) => (atEntrance(g, t) ? "sidan mot entré & försäljning" : "sidan mot båsen");
  const { g, mine, opp } = games[0], one = games.length === 1;
  const line = (x) => `${x.mine[0].name} möter ${x.opp.name}${one ? "" : ` på plan ${x.g.plan}`}${x.g.entrance ? ` och har ${side(x.g, x.mine[0])}` : ""}.`;
  const names = listText(games.flatMap((x) => x.mine.map((t) => t.name)));
  return { ...msg, icon: mine[0].icon,
    title: one ? `🏒 Plan ${g.plan} kl ${M.start}: ${names}` : `🏒 Kl ${M.start}: ${names}`,
    body: `${games.map(line).join(" ")} Tryck för att se kartan. ${M.lead} min kvar – hinn köpa kaffe ☕`,
    url: M.no ? `./#match/${M.no}${one ? `-${g.plan}` : ""}` : msg.url,
    ...(one && mine.length === 1 && g.entrance ? { image: `assets/notify/karta-plan${g.plan}-${atEntrance(g, mine[0]) ? "entre" : "bas"}.png` } : {}) };
}
async function createMsg(env, m, trusted) {
  const id = Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
  await env.SUBS.put("msg:" + id, JSON.stringify({ title: String(m.title).slice(0, 80), body: String(m.body).slice(0, 300), url: m.url || "./", tag: m.tag || id, renotify: !!m.renotify, teams: Array.isArray(m.teams) ? m.teams.slice(0, 16).map(String) : [],
    ...(m.lunch && Array.isArray(m.lunch.list) ? { lunch: { start: String(m.lunch.start).slice(0, 5), list: m.lunch.list.slice(0, 8).map((x) => ({ id: String(x.id), name: String(x.name).slice(0, 40), icon: /^assets\/notify\/[a-z0-9-]+\.png$/.test(x.icon) ? x.icon : undefined })) } } : {}),
    ...(trusted || {}), time: new Date().toISOString() }), { expirationTtl: 3600 });
  return id;
}
const getSent = async (env) => (await env.SUBS.get("lunchsent", "json")) || {};
async function markSent(env, key, how) {
  const s = await getSent(env); s[key] = how; await env.SUBS.put("lunchsent", JSON.stringify(s), { expirationTtl: 60 * 60 * 24 * 60 });
}
// Skickar ett utskick till alla telefoner, en omgång (BATCH st) per anrop till /push.
async function pushAll(env, id) {
  let cursor = null, sent = 0, guard = 0;
  do {
    const r = await fetch((env.SELF_URL || SELF) + "/push", { method: "POST", headers: { Authorization: `Bearer ${await internalKey(env)}`, "Content-Type": "application/json" }, body: JSON.stringify({ id, cursor }) });
    if (!r.ok) throw new Error("push " + r.status);
    const j = await r.json(); sent += j.sent || 0; cursor = j.next;
  } while (cursor && ++guard < 100);
  return sent;
}
export async function runLunch(env, now) {
  if (sthlm(now).date !== (env.CUP_DATE || CUP_DATE)) return { skipped: "inte cupdag" };
  const [cfg, msgs, sent] = await Promise.all([getJson(env, "notify.json"), getJson(env, "messages.json").catch(() => ({})), getSent(env)]);
  const plan = lunchPlan(cfg, msgs, sent, now), done = [];
  for (const it of plan.items.filter((x) => x.due)) {
    await markSent(env, it.key, `${plan.now} (automatiskt)`); // först – så att den aldrig skickas två gånger
    done.push({ lunch: it.start, sent: await pushAll(env, await createMsg(env, lunchMessage(it))) });
  }
  // Fasta notiser (t.ex. välkomstnotisen 07:55): till alla, inom 30 min från klockslaget.
  const tm = sthlm(now).min;
  for (const n of (cfg.scheduled || []).filter((x) => cfg.date === sthlm(now).date && !sent[x.key] && tm >= toMin(x.at) && tm < toMin(x.at) + 30)) {
    await markSent(env, n.key, `${plan.now} (automatiskt)`);
    done.push({ scheduled: n.key, sent: await pushAll(env, await createMsg(env, { title: n.title, body: n.body, url: n.url, tag: n.key })) });
  }
  for (const it of matchPlan(cfg, msgs, sent, now).filter((x) => x.due)) {
    await markSent(env, it.key, `${plan.now} (automatiskt)`);
    const m = matchMessage(cfg, it);
    done.push({ round: it.no, sent: await pushAll(env, await createMsg(env, m, { requireTeams: true, match: m.match })) });
  }
  return { now: plan.now, done };
}

// ---------- E-post via Microsoft Graph ----------
const mailReady = (env) => !!(env.MS_TENANT_ID && env.MS_CLIENT_ID && env.MS_CLIENT_SECRET && env.MAILBOX);
async function graphToken(env) {
  const r = await fetch(`https://login.microsoftonline.com/${encodeURIComponent(env.MS_TENANT_ID)}/oauth2/v2.0/token`, {
    method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ client_id: env.MS_CLIENT_ID, client_secret: env.MS_CLIENT_SECRET, scope: "https://graph.microsoft.com/.default", grant_type: "client_credentials" }) });
  const j = await r.json().catch(() => ({}));
  if (!r.ok || !j.access_token) throw new Error("Inloggning mot Microsoft misslyckades: " + (j.error_description || j.error || r.status));
  return j.access_token;
}
async function graph(env, token, path, { box, ...opts } = {}) {
  const r = await fetch("https://graph.microsoft.com/v1.0/users/" + encodeURIComponent(box || env.MAILBOX) + path, {
    ...opts, headers: { Authorization: "Bearer " + token, "Content-Type": "application/json", ...(opts.headers || {}) } });
  if (!r.ok) { const t = await r.text(); throw new Error(`Graph ${r.status}: ${t.slice(0, 300)}`); }
  return r.status === 202 || r.status === 204 ? null : r.json();
}
const normEmail = (e) => String(e || "").trim().toLowerCase();
const clubKey = (c) => String(c || "").trim().toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
// Svenska mobilnummer: 07X XXX XX XX, +46 7X …, 0046 7X … (mellanslag/bindestreck tillåtna)
function findMobile(text) {
  const t = String(text || "");
  const m = t.match(/(?:\+|00)\s*46[\s\-]*(?:\(0\)[\s\-]*)?7(?:[\s\-]*\d){8}(?!\d)|(?<!\d)0[\s\-]*7(?:[\s\-]*\d){8}(?!\d)/);
  if (!m) return null;
  const d = "0" + m[0].replace(/\D/g, "").replace(/^(?:0046|46)/, "").replace(/^0/, "");
  if (!/^07\d{8}$/.test(d)) return null;
  return `${d.slice(0, 3)} ${d.slice(3, 6)} ${d.slice(6, 8)} ${d.slice(8)}`;
}
// Svarets egen text – utan det citerade originalmejlet (Graph uniqueBody, annars kapa vid citatmarkör)
function ownText(msg) {
  const u = msg.uniqueBody && msg.uniqueBody.content;
  let t = u || (msg.body && msg.body.content) || "";
  if (!u) t = t.split(/\n\s*(?:-{2,}\s*(?:Original|Ursprungligt)|Från:|From:|Den .{0,80} skrev|On .{0,80} wrote|>)/i)[0];
  return t.replace(/\r/g, "").replace(/\n{3,}/g, "\n\n").trim();
}
async function pollReplies(env) {
  if (!mailReady(env)) return { skipped: "Graph är inte inställt" };
  const camp = await env.SUBS.get("mail:camp", "json");
  if (!camp || !camp.since) return { skipped: "inget utskick gjort ännu" };
  const token = await graphToken(env);
  const q = `/mailFolders/inbox/messages?$filter=receivedDateTime ge ${camp.since}&$orderby=receivedDateTime desc&$top=50&$select=id,from,subject,receivedDateTime,uniqueBody,body`;
  // Svaren kan komma till båda brevlådorna. Kan den ena inte läsas läses den andra ändå.
  const mails = [], errors = [];
  for (const box of [...new Set([env.MAILBOX, CUP_MAILBOX].map(normEmail))]) {
    try { const l = await graph(env, token, q, { box, headers: { Prefer: 'outlook.body-content-type="text"' } }); mails.push(...((l && l.value) || [])); }
    catch (e) { console.log("mail", box, e && e.message); errors.push(`${box}: ${e && e.message}`); }
  }
  if (errors.length && !mails.length) throw new Error(errors.join(" | "));
  const out = [];
  for (const m of mails) {
    if (await env.SUBS.get("mailseen:" + m.id)) continue;
    const from = normEmail(m.from && m.from.emailAddress && m.from.emailAddress.address);
    const subj = String(m.subject || "");
    let rec = (camp.to || []).find((x) => x.email === from);
    if (!rec) rec = (camp.to || []).find((x) => x.club && subj.toLowerCase().includes(x.club.toLowerCase()));
    await env.SUBS.put("mailseen:" + m.id, "1", { expirationTtl: 60 * 60 * 24 * 120 });
    if (!rec) continue;
    const text = ownText(m), phone = findMobile(text);
    const key = "phone:" + clubKey(rec.club), old = await env.SUBS.get(key, "json");
    if (!phone && old && old.phone) continue; // ett senare svar utan nummer skriver inte över ett nummer
    const row = { club: rec.club, name: rec.name, email: rec.email, phone: phone || null, from, fromName: (m.from && m.from.emailAddress && m.from.emailAddress.name) || "",
      at: m.receivedDateTime, snippet: phone ? "" : text.slice(0, 300), source: "mail" };
    await env.SUBS.put(key, JSON.stringify(row));
    if (phone) {
      const pending = (await env.SUBS.get("sp:pending", "json")) || [];
      if (!pending.includes(rec.club)) await env.SUBS.put("sp:pending", JSON.stringify(pending.concat(rec.club)));
    }
    out.push({ club: rec.club, phone: !!phone });
  }
  await fillMobiles(env, token).catch((e) => console.log("sharepoint", e && e.message));
  await env.SUBS.put("mail:lastpoll", new Date().toISOString());
  return { checked: mails.length, saved: out, ...(errors.length ? { errors } : {}) };
}

// ---------- Anmälningslistan i SharePoint ----------
const SP_SITE = "thhteam16.sharepoint.com:/sites/TyresHanvikenHockey", SP_LIST = "THH Cup";
// Listans klubbnamn skrivs fritt – känn igen klubben på ett ord i namnet (normaliserat med clubKey)
const SP_CLUBS = [["vasby", "Väsby Hockey"], ["vallentuna", "Vallentuna Hockey"], ["foc", "FOC Farsta"], ["farsta", "FOC Farsta"],
  ["djurgard", "Djurgårdens IF"], ["haninge", "Haninge Anchors"], ["viggby", "Viggbyholm"], ["jarna", "Järna SK"], ["knivsta", "Knivsta Spartans"],
  ["nykoping", "Nyköpings SK"], ["alta", "Älta IF"], ["thh", "THH"], ["hanviken", "THH"]];
export function parseSignups(items) {
  const clubs = {}, str = (v) => (v == null ? "" : String(v).trim()), n = (v) => (/^\d{1,3}$/.test(str(v)) ? +str(v) : null);
  for (const it of items || []) {
    const f = it.fields || {}, key = clubKey(f.Title), hit = SP_CLUBS.find(([w]) => key.includes(w));
    if (!hit || clubs[hit[1]]) continue;
    const mail = f.Mail && typeof f.Mail === "object" ? f.Mail.Url || f.Mail.Description : f.Mail;
    const email = normEmail(str(mail).replace(/^mailto:/i, "").split("?")[0]);
    const row = { contact: str(f.Kontakt), email: /^[^\s@]+@[^\s@]+$/.test(email) ? email : "", phone: f.Mobil ? findMobile(f.Mobil) || str(f.Mobil).slice(0, 30) : "",
      players: n(f.Antalspelare), leaders: n(f.Antalledare), allergies: str(f.Eventuellaallergier) };
    clubs[hit[1]] = Object.fromEntries(Object.entries(row).filter(([, v]) => v !== "" && v != null));
  }
  return clubs;
}
const SP_ITEMS = `https://graph.microsoft.com/v1.0/sites/${SP_SITE}:/lists/${encodeURIComponent(SP_LIST)}/items`;
async function signupItems(token) {
  const items = []; let url = SP_ITEMS + "?$expand=fields&$top=100";
  while (url && items.length < 500) {
    const r = await fetch(url, { headers: { Authorization: "Bearer " + token }, signal: AbortSignal.timeout(8000) });
    if (!r.ok) throw new Error("SharePoint " + r.status);
    const j = await r.json(); items.push(...(j.value || [])); url = j["@odata.nextLink"];
  }
  return items;
}
// Skriver in väntande mobilnummer (sp:pending = klubbar) i listan. Det som misslyckas ligger kvar till nästa gång.
async function fillMobiles(env, token) {
  const pending = (await env.SUBS.get("sp:pending", "json")) || [];
  if (!pending.length) return;
  const items = await signupItems(token), left = [];
  for (const club of pending) {
    try {
      const it = items.find((x) => parseSignups([x])[club]), rec = await env.SUBS.get("phone:" + clubKey(club), "json");
      if (!it) { left.push(club); continue; }
      if (!rec || !rec.phone || String(it.fields.Mobil || "").trim()) continue;
      const r = await fetch(`${SP_ITEMS}/${it.id}/fields`, { method: "PATCH", headers: { Authorization: "Bearer " + token, "Content-Type": "application/json" }, body: JSON.stringify({ Mobil: rec.phone }) });
      if (!r.ok) throw new Error("SharePoint PATCH " + r.status);
    } catch (e) { console.log("mobil", e && e.message); left.push(club); }
  }
  if (left.length !== pending.length) await env.SUBS.put("sp:pending", JSON.stringify(left));
}
// Läser listan direkt. Går det inte används senast lästa kontaktuppgifter (allergier sparas aldrig i KV).
async function readSignups(env) {
  if (!mailReady(env)) return null;
  try {
    const items = await signupItems(await graphToken(env));
    const clubs = parseSignups(items);
    const keep = JSON.stringify(Object.fromEntries(Object.entries(clubs).map(([c, { allergies, ...x }]) => [c, x])));
    if ((await env.SUBS.get("sp:clubs")) !== keep) await env.SUBS.put("sp:clubs", keep, { expirationTtl: 60 * 60 * 24 * 45 });
    return { ok: true, clubs };
  } catch (e) {
    console.log("sharepoint", e && e.message);
    return { ok: false, clubs: (await env.SUBS.get("sp:clubs", "json")) || {} };
  }
}

// ---------- Arbetsschemat för föräldrarna ----------
// SharePoint-listan är källan: här läses den bara, aldrig skrivs. En rad per person och pass (namnet "Alla" = alla).
// Start kan vara "Hela dagen" och Slut "klart". Namnen lämnas bara ut med
// admin-nyckeln (funktionärsinloggningen) och får aldrig läggas i repot. KV: "work" = senast lästa schemat,
// "work:told" = det schema som telefonerna senast fick besked om, "wf:<telefon>" = namnen som en telefon följer.
const WORK_LIST = "Arbetsschema"; // listans namn på samma sajt som anmälningslistan
const WORK_QUIET = 3 * 60e3; // vänta tills listan varit orörd så länge, så att flera ändringar blir en notis
const oneTime = (v) => {
  if (typeof v === "number") return v >= 0 && v < 1 ? hm(Math.round(v * 1440)) : v >= 1 && v <= 24 && Number.isInteger(v) ? hm(v * 60) : v > 40000 && v % 1 ? hm(Math.round((v % 1) * 1440)) : "";
  const m = String(v).trim().match(/^(?:kl\.?\s*)?(\d{1,2})(?:[:.]?(\d{2}))?$/i);
  return m && +m[1] <= 24 && +(m[2] || 0) < 60 ? `${pad(+m[1])}:${m[2] || "00"}` : "";
};
const timeSpan = (v) => { if (typeof v === "number") return [oneTime(v), ""]; const p = String(v).split(/\s*(?:[-–—]|till)\s*/i); return [oneTime(p[0]), p[1] ? oneTime(p[1]) : ""]; };
const DAYS = ["söndag", "måndag", "tisdag", "onsdag", "torsdag", "fredag", "lördag"], MONTHS = ["januari", "februari", "mars", "april", "maj", "juni", "juli", "augusti", "september", "oktober", "november", "december"];
// Dagen som text, eller ur en datumkolumn (som SharePoint lämnar i UTC).
const dayText = (v) => { if (!/^\d{4}-\d\d-\d\dT/.test(v)) return String(v).trim(); const d = new Date(sthlm(new Date(v)).date); return `${DAYS[d.getUTCDay()]} ${d.getUTCDate()} ${MONTHS[d.getUTCMonth()]}`; };
const WORK_COLS = { people: /^(namn|förälder|föräldrar|person|personal|vem|bemanning|funktionär)/, start: /^(start|från|börja)/, end: /^(slut|till|stopp)/, time: /^(tid|pass|klockslag|när)/,
  task: /^(uppgift|arbetsuppgift|station|roll|arbete|syssla|vad)/, place: /^(plats|lokal|var$)/, day: /^(dag|datum)/, note: /^(anteckning|kommentar|info)/ };
export const workKey = (s) => String(s).normalize("NFC").trim().toLowerCase().replace(/\s+/g, " ");
// Listans rader -> passen. columns = [{ name, displayName }], items = Graphs listobjekt. Kolumnerna känns igen på visningsnamnet.
export function parseWork(columns, items) {
  const shifts = [], index = {}, c = { people: [] };
  for (const x of columns.filter((c) => !/^(Link|_)/.test(c.name))) { const k = Object.keys(WORK_COLS).find((w) => WORK_COLS[w].test(workKey(x.displayName))); if (k === "people") c.people.push(x.name); else if (k && !c[k]) c[k] = x.name; }
  if (!c.people.length || !(c.start || c.time)) throw new Error("Listan saknar en kolumn för namn eller tid.");
  for (const { fields: f = {} } of items) {
    const at = (k) => (c[k] && f[c[k]] != null ? f[c[k]] : ""), [start, end] = c.start ? [oneTime(at("start")), oneTime(at("end"))] : timeSpan(at("time"));
    const people = c.people.flatMap((n) => String(f[n] == null ? "" : f[n]).split(/\s*(?:[,;/&+\n]|\soch\s)\s*/)).map((x) => x.replace(/\s+/g, " ").trim().slice(0, 80)).filter((x) => /\p{L}/u.test(x));
    const label = !start && c.start ? String(at("start")).trim().slice(0, 20) : "", note = String(at("note")).trim().slice(0, 300);
    if (!people.length || !(start || label)) continue;
    const s = { day: dayText(at("day")).slice(0, 40), start: start || label, end: start && !end && /^klart$/i.test(String(at("end")).trim()) ? "klart" : end, task: String(at("task")).trim().slice(0, 120), place: String(at("place")).trim().slice(0, 80) }, k = JSON.stringify(s);
    if (!index[k]) { index[k] = { ...s, people: [] }; shifts.push(index[k]); }
    for (const p of people) if (!index[k].people.some((x) => workKey(x) === workKey(p))) index[k].people.push(p);
    if (note) for (const p of people) (index[k].notes = index[k].notes || {})[workKey(p)] = note; // t.ex. vilken förälder i familjen
  }
  if (!shifts.length) throw new Error("Hittar inga pass i listan.");
  const days = [...new Set(shifts.map((s) => s.day))], first = (s) => (/^\d/.test(s.start) ? s.start : ""); // "Hela dagen" överst
  return shifts.map((s, i) => [s, i]).sort(([a, i], [b, j]) => days.indexOf(a.day) - days.indexOf(b.day) || first(a).localeCompare(first(b)) || i - j).map(([s]) => s);
}
const workSpan = (s) => `${s.start}${s.end ? "–" + s.end : ""}`;
// Vad som ändrats för varje person: { namnnyckel: { name, text } }
export function workDiff(before, after) {
  const by = (list) => { const o = {}; for (const s of list) for (const p of s.people) (o[workKey(p)] = o[workKey(p)] || { name: p, list: [] }).list.push(s); return o; };
  const A = by(before), B = by(after), out = {}, sig = (s) => [s.day, s.start, s.end, s.task, s.place].join("|");
  const many = new Set([...before, ...after].map((s) => s.day)).size > 1;
  const when = (s) => `${many && s.day ? s.day + " " : ""}${workSpan(s)}`, what = (s) => `${s.task || "pass"}${s.place ? ` (${s.place})` : ""}`;
  for (const k of new Set([...Object.keys(A), ...Object.keys(B)])) {
    const a = A[k] ? A[k].list : [], b = B[k] ? B[k].list : [];
    const gone = a.filter((s) => !b.some((x) => sig(x) === sig(s))), added = b.filter((s) => !a.some((x) => sig(x) === sig(s))), lines = [];
    for (const s of added) {
      const i = gone.findIndex((g) => g.task === s.task);
      if (i < 0) lines.push(`Nytt pass: ${when(s)} ${what(s)}.`);
      else { const [g] = gone.splice(i, 1); lines.push(when(g) === when(s) ? `Ny plats: ${when(s)} ${what(s)}.` : `Ny tid: ${when(s)} ${what(s)}, förut ${g.day === s.day ? workSpan(g) : when(g)}.`); }
    }
    for (const g of gone) lines.push(`Borttaget: ${when(g)} ${what(g)}.`);
    if (lines.length) out[k] = { name: (B[k] || A[k]).name, text: lines.join(" ") };
  }
  return out;
}
// Notisen för en telefon: bara ändringar för namnen den följer (null = inget som rör den).
export function personalizeWork(msg, names) {
  if (!names || !names.length) return null;
  const mine = names.map((n) => msg.work[workKey(n)]).concat(msg.work.alla).filter(Boolean);
  if (!mine.length) return null;
  const { work, ...rest } = msg;
  return { ...rest, body: mine.map((x) => (names.length > 1 ? `${x.name}: ${x.text}` : x.text)).join("\n").slice(0, 600) };
}
// Läser listan. time = när en ändring senast upptäcktes. Kan den inte läsas behålls det senast lästa schemat, med felet bredvid.
async function syncWork(env) {
  const old = await env.SUBS.get("work", "json");
  if (!mailReady(env)) return old;
  try {
    const headers = { Authorization: "Bearer " + await graphToken(env) }, base = `https://graph.microsoft.com/v1.0/sites/${SP_SITE}:/lists/${encodeURIComponent(WORK_LIST)}`;
    const get = async (u) => { const r = await fetch(u, { headers, signal: AbortSignal.timeout(10000) }); if (!r.ok) throw Object.assign(new Error(r.status === 404 ? `Listan ${WORK_LIST} hittades inte.` : "SharePoint svarade " + r.status), { status: r.status }); return r.json(); };
    const columns = (await get(base + "/columns?$select=name,displayName")).value || [], items = [];
    for (let url = base + "/items?$expand=fields&$top=200"; url && items.length < 1000;) { const j = await get(url); items.push(...(j.value || [])); url = j["@odata.nextLink"]; }
    const shifts = parseWork(columns, items);
    if (old && JSON.stringify(old.shifts) === JSON.stringify(shifts)) return old;
    const work = { time: new Date().toISOString(), shifts };
    await env.SUBS.put("work", JSON.stringify(work));
    return work;
  } catch (e) {
    if (e && e.status === 404 && !old) return null; // listan är inte skapad än
    console.log("arbetsschema", e && e.message);
    return { ...(old || { shifts: [] }), error: String(e && e.message || e).slice(0, 200) };
  }
}
// Cron: säg till dem som berörs när listan varit orörd en stund. Första gången sparas schemat utan notis.
async function runWork(env, now) {
  if (sthlm(now).date > (env.CUP_DATE || CUP_DATE)) return;
  const work = await syncWork(env);
  if (!work || work.error || now - new Date(work.time) < WORK_QUIET) return;
  const told = await env.SUBS.get("work:told", "json"), next = JSON.stringify(work.shifts);
  if (told && JSON.stringify(told) === next) return;
  const diff = told ? workDiff(told, work.shifts) : {}, hit = Object.keys(diff).length;
  // Har de flesta passen försvunnit är det troligen ett fel i listan: skicka inget förrän den är rättad.
  const count = (l) => l.reduce((n, s) => n + s.people.length, 0);
  if (told && count(told) >= 6 && count(work.shifts) < count(told) / 2) { console.log("arbetsschema: för många pass borta, ingen notis"); return; }
  await env.SUBS.put("work:told", next); // först, så att samma ändring aldrig skickas två gånger
  if (hit) await pushAll(env, await createMsg(env, { title: "📋 Ditt arbetsschema har ändrats", body: "Se dina pass i appen.", url: "./#funk/arbete" }, { work: diff }));
}

// ---------- Laguppställningarna ur Lagappen ----------
// Lagappen (thh-hockey/team16-lagappen) sparar uttagningen i SharePoint på samma sajt: listan Matcher har en rad per
// spelare och match, Lag är t.ex. "Lag 2 · <nivå>" och Svarat Ja/Reserv = med. Här läses den bara, aldrig skrivs.
// Ut går BARA lagnummer och namn, i bokstavsordning. Nivån klipps bort här och når varken KV eller telefonen, och ur
// spelarlistan hämtas enbart namnet. Namnen lämnas bara ut med admin-nyckeln och får aldrig läggas i repot.
const SQUAD_ROWS = "Matcher", SQUAD_PLAYERS = "Team 16 Spelare";
const ymd = (v) => { const d = new Date(v); return v && !isNaN(d) ? sthlm(d).date : ""; };
// rows/players = Graphs listobjekt. Matchen hittas på datum; finns flera samma dag väljs cupen. -> { teams: { 1: [namn] }, unplaced: [namn] }
export function parseSquads(rows, players, date, teamCol = "Lag") {
  const str = (v) => (v == null ? "" : String(v).trim()), names = {}, seen = {};
  for (const p of players) names[p.id] = str((p.fields || {}).Title).replace(/\s*\([^()]*\)\s*$/, "").replace(/\s+/g, " ").slice(0, 80); // utan "(inlånad)" och "(17)"
  const day = rows.map((r) => r.fields || {}).filter((f) => ymd(f.Datum) === date), cup = day.filter((f) => /cup/i.test(str(f.Title)));
  const use = cup.length ? cup : day, title = str((use[0] || {}).Title), out = { teams: {}, unplaced: [] };
  for (const f of use) {
    const id = str(f.SpelareLookupId), name = names[id];
    if (str(f.Title) !== title || !/^(ja|reserv)$/i.test(str(f.Svarat)) || !name || seen[id]) continue;
    seen[id] = true;
    const m = str(f[teamCol]).match(/^Lag\s*(\d)(?!\d)/i);
    if (m) (out.teams[m[1]] = out.teams[m[1]] || []).push(name); else out.unplaced.push(name);
  }
  for (const l of [...Object.values(out.teams), out.unplaced]) l.sort((a, b) => a.localeCompare(b, "sv"));
  return out;
}
// Läser uttagningen direkt ur SharePoint. Går det inte lämnas den senast lästa, med felet bredvid.
async function syncSquads(env) {
  const old = await env.SUBS.get("squads", "json");
  if (!mailReady(env)) return old;
  try {
    const headers = { Authorization: "Bearer " + await graphToken(env) }, base = (l) => `https://graph.microsoft.com/v1.0/sites/${SP_SITE}:/lists/${encodeURIComponent(l)}`;
    const get = async (u) => { const r = await fetch(u, { headers, signal: AbortSignal.timeout(10000) }); if (!r.ok) throw new Error("SharePoint svarade " + r.status); return r.json(); };
    const all = async (l, fields) => { const out = []; for (let url = `${base(l)}/items?$select=id&$expand=fields($select=${fields})&$top=500`; url && out.length < 5000;) { const j = await get(url); out.push(...(j.value || [])); url = j["@odata.nextLink"]; } return out; };
    const col = ((await get(base(SQUAD_ROWS) + "/columns?$select=name,displayName")).value || []).find((c) => workKey(c.name) === "lag" || workKey(c.displayName) === "lag");
    if (!col) throw new Error("Kolumnen Lag saknas i listan Matcher.");
    const [rows, players] = await Promise.all([all(SQUAD_ROWS, `Title,Datum,Svarat,SpelareLookupId,${col.name}`), all(SQUAD_PLAYERS, "Title")]);
    const next = parseSquads(rows, players, env.CUP_DATE || CUP_DATE, col.name);
    if (old && JSON.stringify([old.teams, old.unplaced]) === JSON.stringify([next.teams, next.unplaced])) return old;
    const squads = { time: new Date().toISOString(), ...next };
    await env.SUBS.put("squads", JSON.stringify(squads), { expirationTtl: 60 * 60 * 24 * 45 });
    return squads;
  } catch (e) {
    console.log("laguppställning", e && e.message);
    return { ...(old || { teams: {}, unplaced: [] }), error: String(e && e.message || e).slice(0, 200) };
  }
}

// ---------- Adminvyn: vilka följer sitt arbetsschema? ----------
// KV: "wp:<enhet>" = { names, os, push, first, last }, "adm-pw" = lösenordet (hash), "adm-code" = engångskod (hash).
// Enhetens id är slumpat och används bara här, så att den anonyma statistiken (/hit) inte kan kopplas till ett namn.
const ADM = "adm", ADM_H = 12, PICK_TTL = 60 * 60 * 24 * 60;
async function listKeys(env, prefix) {
  const out = []; let cursor;
  do { const l = await env.SUBS.list({ prefix, cursor }); out.push(...l.keys.map((k) => k.name)); cursor = l.list_complete ? null : l.cursor; } while (cursor);
  return out;
}
// Sätter ihop schemats namn med enheterna. follows = namn per telefon med schemanotiser: de används bara för namn som
// ingen enhet har anmält, annars skulle samma telefon räknas två gånger.
export function pickReport(shifts, picks, follows) {
  const by = {}, add = (n, listed) => (by[workKey(n)] = by[workKey(n)] || { name: n, listed, devices: [] });
  for (const s of shifts) for (const p of s.people) if (workKey(p) !== "alla") add(p, true);
  for (const { names, ...d } of picks) for (const n of names) add(n, false).devices.push(d);
  const known = new Set(Object.keys(by).filter((k) => by[k].devices.length));
  for (const names of follows) for (const n of names) if (!known.has(workKey(n))) add(n, false).devices.push({ push: true });
  return Object.values(by).sort((a, b) => a.name.localeCompare(b.name, "sv"));
}
async function admin(req, env, path, session) {
  const pw = await env.SUBS.get("adm-pw", "json"), open = await validSession(env, pw, session, ADM);
  if (req.method === "GET" && path === "/adm/status") return json(req, pw ? { set: true, salt: pw.salt, iter: pw.iter, open } : { set: false });
  if (req.method === "GET" && path === "/adm/work") {
    if (!open) return json(req, { error: "Ange lösenordet.", locked: true }, 403);
    const read = async (prefix) => (await Promise.all((await listKeys(env, prefix)).map((k) => env.SUBS.get(k, "json")))).filter(Boolean);
    const [work, picks, follows] = await Promise.all([env.SUBS.get("work", "json"), read("wp:"), read("wf:")]);
    return json(req, { names: pickReport((work && work.shifts) || [], picks, follows), devices: picks.length });
  }
  if (req.method === "POST" && (path === "/adm/login" || path === "/adm/setup")) {
    const b = await req.json(), failKey = "adm-fail:" + await sha(req.headers.get("CF-Connecting-IP") || ""), fails = +(await env.SUBS.get(failKey)) || 0;
    if (fails >= MAX_FAILS) return json(req, { error: "För många felaktiga försök. Vänta en kvart och försök igen." }, 429);
    const fail = async (error) => { await env.SUBS.put(failKey, String(fails + 1), { expirationTtl: 900 }); return json(req, { error }, 403); };
    if (path === "/adm/login") {
      if (!pw || !same(await sha(String(b.verifier)), pw.hash)) return fail("Fel lösenord.");
      return json(req, { session: await newSession(env, pw, ADM, ADM_H) });
    }
    // Första gången (eller om lösenordet är glömt) krävs en engångskod, annars en giltig adminsession.
    const code = await env.SUBS.get("adm-code"), byCode = !!code && !!b.code && same(await sha(String(b.code).trim().toUpperCase()), code);
    if (!byCode && !open) return fail("Fel engångskod.");
    if (!/^[A-Za-z0-9_-]{40,50}$/.test(b.verifier) || !/^[A-Za-z0-9_-]{20,30}$/.test(b.salt) || !(b.iter >= 100000)) return json(req, { error: "Ogiltigt lösenord." }, 400);
    const next = { salt: b.salt, iter: +b.iter, hash: await sha(b.verifier), v: b64u(crypto.getRandomValues(new Uint8Array(9))) };
    await env.SUBS.put("adm-pw", JSON.stringify(next));
    if (byCode) await env.SUBS.delete("adm-code");
    return json(req, { session: await newSession(env, next, ADM, ADM_H) });
  }
  return json(req, { error: "not found" }, 404);
}

export default {
  async scheduled(ev, env, ctx) {
    ctx.waitUntil(runLunch(env, new Date(ev.scheduledTime)).catch((e) => console.log("lunch", e && e.message)));
    // Varannan minut: KV kan visa ett gammalt värde i upp till 60 s, och ingen ska få samma notis två gånger.
    if (new Date(ev.scheduledTime).getUTCMinutes() % 2 === 0) ctx.waitUntil(runWork(env, new Date(ev.scheduledTime)).catch((e) => console.log("arbetsschema", e && e.message)));
    // Laguppställningen hålls färsk, så att den senaste finns kvar om SharePoint inte svarar när någon öppnar sidan.
    if (new Date(ev.scheduledTime).getUTCMinutes() % 2 === 1 && sthlm(new Date(ev.scheduledTime)).date <= (env.CUP_DATE || CUP_DATE)) ctx.waitUntil(syncSquads(env).catch((e) => console.log("laguppställning", e && e.message)));
    // Läs svar på utskicket var 5:e minut (bara om Graph är inställt och ett utskick har gjorts)
    if (new Date(ev.scheduledTime).getUTCMinutes() % 5 === 0) ctx.waitUntil(pollReplies(env).catch((e) => console.log("mail", e && e.message)));
  },
  async fetch(req, env) {
    if (req.method === "OPTIONS") return new Response(null, { status: 204, headers: cors(req) });
    const path = new URL(req.url).pathname;
    const [, bearer = "", session = ""] = (req.headers.get("Authorization") || "").split(" ");
    const isAdmin = !!env.ADMIN_KEY && same(bearer, env.ADMIN_KEY);
    try {
      if (path === "/" || path === "/vapid") return json(req, { ok: true, vapid: env.VAPID_PUBLIC });
      if (req.method === "POST" && path === "/subscribe") {
        const { subscription: s, teams } = await req.json();
        // Lagen som telefonen följer (★ i appen). Lunchnotiser går bara till dem som följer något av lagen
        // i sittningen – eller till alla som inte följer något lag.
        const tl = Array.isArray(teams) ? teams.filter((t) => typeof t === "string" && /^[a-z0-9]{1,20}$/.test(t)).slice(0, 16) : [];
        if (!s || typeof s.endpoint !== "string" || !/^https:\/\//.test(s.endpoint) || !s.keys || !s.keys.p256dh || !s.keys.auth || s.endpoint.length > 1000) return json(req, { error: "bad subscription" }, 400);
        await env.SUBS.put(await subKey(s.endpoint), JSON.stringify({ endpoint: s.endpoint, keys: { p256dh: s.keys.p256dh, auth: s.keys.auth }, teams: tl }), { expirationTtl: 60 * 60 * 24 * 120 });
        return json(req, { ok: true });
      }
      if (req.method === "POST" && path === "/unsubscribe") {
        const { endpoint } = await req.json();
        if (typeof endpoint === "string") { const k = await subKey(endpoint); await env.SUBS.delete(k); await env.SUBS.delete(k.replace(/^sub:/, "wf:")); }
        return json(req, { ok: true });
      }
      // Anonym användarstatistik: en signal per enhet och dygn (eller när något ändras). Inga personuppgifter –
      // bara ett slumpat id, om appen öppnats från hemskärmen, typ av enhet och vilka lag som följs.
      if (req.method === "POST" && path === "/hit") {
        const origin = req.headers.get("Origin") || "";
        if (!/^https:\/\/claessoderstrom\.github\.io$/.test(origin)) return json(req, { error: "origin" }, 403);
        const b = await req.json().catch(() => ({}));
        if (typeof b.id !== "string" || !/^[a-z0-9]{16,32}$/.test(b.id)) return json(req, { error: "bad id" }, 400);
        const day = sthlm(new Date()).date.slice(5).replace("-", ""); // MMDD
        const key = "dev:" + b.id, old = (await env.SUBS.getWithMetadata(key)).metadata || null;
        const teams = Array.isArray(b.teams) ? b.teams.filter((t) => typeof t === "string" && /^[a-z0-9]{1,20}$/.test(t)).slice(0, 8) : [];
        const os = ["i", "a", "d"].includes(b.os) ? b.os : "d";
        const ds = old && Array.isArray(old.ds) ? old.ds.slice(-59) : [];
        if (!ds.includes(day)) ds.push(day);
        const meta = { f: (old && old.f) || day, ds, s: b.standalone || (old && old.s) ? 1 : 0, o: os, t: teams };
        if (!old || JSON.stringify(old) !== JSON.stringify(meta)) await env.SUBS.put(key, "1", { metadata: meta, expirationTtl: 60 * 60 * 24 * 120 });
        return json(req, { ok: true });
      }
      const isServer = !isAdmin && path === "/push" && same(bearer, await internalKey(env));
      if (!isAdmin && !isServer) return json(req, { error: "unauthorized" }, 401);
      if (["/send", "/push", "/mail/send", "/msg/token", "/msg/publish"].includes(path) && !isServer) {
        const pw = await getPw(env);
        if (pw ? !(await validSession(env, pw, session)) : path.startsWith("/msg/")) return json(req, { error: "Meddelanden är låsta – ange lösenordet.", locked: true }, 403);
      }
      if (req.method === "GET" && path === "/msg/status") {
        const pw = await getPw(env);
        return json(req, pw ? { set: true, salt: pw.salt, iter: pw.iter, open: await validSession(env, pw, session) } : { set: false });
      }
      if (req.method === "POST" && (path === "/msg/login" || path === "/msg/setup")) {
        const b = await req.json(), pw = await getPw(env);
        const failKey = "msg-fail:" + await sha(req.headers.get("CF-Connecting-IP") || ""), fails = +(await env.SUBS.get(failKey)) || 0;
        if (fails >= MAX_FAILS) return json(req, { error: "För många felaktiga försök. Vänta en kvart och försök igen." }, 429);
        const fail = async (error) => { await env.SUBS.put(failKey, String(fails + 1), { expirationTtl: 900 }); return json(req, { error }, 403); };
        if (path === "/msg/login") {
          if (!pw || !same(await sha(String(b.verifier)), pw.hash)) return fail("Fel lösenord.");
          return json(req, { session: await newSession(env, pw) });
        }
        // Första gången (eller om lösenordet är glömt) krävs en engångskod, annars en giltig session.
        const code = await env.SUBS.get("msg-code"), byCode = !!code && !!b.code && same(await sha(String(b.code).trim().toUpperCase()), code);
        if (!byCode && !(await validSession(env, pw, session))) return fail("Fel engångskod.");
        if (!/^[A-Za-z0-9_-]{40,50}$/.test(b.verifier) || !/^[A-Za-z0-9_-]{20,30}$/.test(b.salt) || !(b.iter >= 100000)) return json(req, { error: "Ogiltigt lösenord." }, 400);
        if (b.ghToken) { await checkToken(String(b.ghToken)); await sealToken(env, String(b.ghToken)); }
        else if (!(await env.SUBS.get("msg-gh"))) return json(req, { error: "GitHub-nyckeln saknas." }, 400);
        const next = { salt: b.salt, iter: +b.iter, hash: await sha(b.verifier), v: b64u(crypto.getRandomValues(new Uint8Array(9))) };
        await env.SUBS.put("msg-pw", JSON.stringify(next));
        if (byCode) await env.SUBS.delete("msg-code");
        if (b.ghToken) await dropOldTokenFile(String(b.ghToken)).catch((e) => console.log("token-fil", e && e.message));
        return json(req, { session: await newSession(env, next) });
      }
      if (req.method === "POST" && path === "/msg/token") {
        const token = String((await req.json()).token || "").trim();
        await checkToken(token); await sealToken(env, token);
        return json(req, { ok: true });
      }
      if (req.method === "POST" && path === "/msg/publish") return json(req, await publish(env, await req.json()));
      if (req.method === "GET" && path === "/work") {
        const w = await syncWork(env);
        return json(req, { connected: !!w, time: (w && w.time) || null, shifts: (w && w.shifts) || [], ...(w && w.error ? { error: w.error } : {}) });
      }
      if (req.method === "GET" && path === "/squads") {
        const q = await syncSquads(env);
        return json(req, { time: (q && q.time) || null, teams: (q && q.teams) || {}, unplaced: (q && q.unplaced) || [], ...(q && q.error ? { error: q.error } : {}) });
      }
      // Vilka namn i arbetsschemat telefonen följer (tom lista = inga). Kräver inloggning, så att ingen annan kan följa en förälder.
      if (req.method === "POST" && path === "/work/follow") {
        const b = await req.json(), names = Array.isArray(b.names) ? b.names.filter((n) => typeof n === "string" && n.trim()).slice(0, 6).map((n) => n.slice(0, 80)) : [];
        if (typeof b.endpoint !== "string" || !/^https:\/\//.test(b.endpoint) || b.endpoint.length > 1000) return json(req, { error: "endpoint krävs" }, 400);
        const k = (await subKey(b.endpoint)).replace(/^sub:/, "wf:");
        if (names.length) await env.SUBS.put(k, JSON.stringify(names), { expirationTtl: 60 * 60 * 24 * 60 }); else await env.SUBS.delete(k);
        return json(req, { ok: true });
      }
      // Vilka namn som är valda på en enhet, även utan notiser (tom lista = inga). Går bara att läsa i adminvyn.
      if (req.method === "POST" && path === "/work/pick") {
        const b = await req.json(), names = Array.isArray(b.names) ? b.names.filter((n) => typeof n === "string" && n.trim()).slice(0, 6).map((n) => n.slice(0, 80)) : [];
        if (typeof b.id !== "string" || !/^[a-z0-9]{16,32}$/.test(b.id)) return json(req, { error: "bad id" }, 400);
        const k = "wp:" + await sha(b.id), day = sthlm(new Date()).date;
        if (!names.length) { await env.SUBS.delete(k); return json(req, { ok: true }); }
        const old = await env.SUBS.get(k, "json");
        await env.SUBS.put(k, JSON.stringify({ names, os: ["i", "a", "d"].includes(b.os) ? b.os : "d", push: !!b.push, first: (old && old.first) || day, last: day }), { expirationTtl: PICK_TTL });
        return json(req, { ok: true });
      }
      if (path.startsWith("/adm/")) return await admin(req, env, path, session);
      if (req.method === "GET" && path === "/usage") {
        const devs = []; let cursor;
        do { const l = await env.SUBS.list({ prefix: "dev:", cursor }); devs.push(...l.keys.map((k) => k.metadata).filter(Boolean)); cursor = l.list_complete ? null : l.cursor; } while (cursor);
        const today = sthlm(new Date()).date.slice(5).replace("-", ""), perDay = {}, teams = {}, os = { i: 0, a: 0, d: 0 };
        let installed = 0, following = 0;
        for (const d of devs) {
          (d.ds || []).forEach((x) => { perDay[x] = (perDay[x] || 0) + 1; });
          if (d.s) installed++; if ((d.t || []).length) following++;
          (d.t || []).forEach((t) => { teams[t] = (teams[t] || 0) + 1; });
          os[d.o] = (os[d.o] || 0) + 1;
        }
        let subs = 0; cursor = undefined;
        do { const l = await env.SUBS.list({ prefix: "sub:", cursor }); subs += l.keys.length; cursor = l.list_complete ? null : l.cursor; } while (cursor);
        return json(req, { total: devs.length, today: perDay[today] || 0, installed, following, subscribers: subs, os, teams, perDay });
      }
      if (req.method === "GET" && path === "/mail/status") {
        if (!mailReady(env)) return json(req, { configured: false, missing: ["MS_TENANT_ID", "MS_CLIENT_ID", "MS_CLIENT_SECRET", "MAILBOX"].filter((k) => !env[k]) });
        const token = await graphToken(env);
        const inbox = await graph(env, token, "/mailFolders/inbox?$select=displayName,totalItemCount,unreadItemCount");
        return json(req, { configured: true, mailbox: env.MAILBOX, inbox, camp: await env.SUBS.get("mail:camp", "json"), lastPoll: await env.SUBS.get("mail:lastpoll") });
      }
      if (req.method === "POST" && path === "/mail/send") {
        if (!mailReady(env)) return json(req, { error: "Graph är inte inställt" }, 400);
        const b = await req.json();
        const to = normEmail(b.to);
        if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(to) || !b.subject || !b.html) return json(req, { error: "to, subject och html krävs" }, 400);
        const attachments = (Array.isArray(b.inline) ? b.inline : []).slice(0, 5).map((a) => ({ "@odata.type": "#microsoft.graph.fileAttachment",
          name: String(a.name || a.cid), contentType: String(a.type || "image/png"), contentBytes: String(a.b64), isInline: true, contentId: String(a.cid) }));
        const token = await graphToken(env);
        await graph(env, token, "/sendMail", { method: "POST", body: JSON.stringify({ saveToSentItems: true, message: {
          subject: String(b.subject).slice(0, 250), body: { contentType: "HTML", content: String(b.html) },
          toRecipients: [{ emailAddress: { address: to, name: String(b.name || "") } }], attachments } }) });
        if (!b.test) { // kom ihåg mottagaren så att svaret kan kopplas till rätt klubb
          const camp = (await env.SUBS.get("mail:camp", "json")) || { since: new Date(Date.now() - 60000).toISOString(), to: [] };
          camp.to = camp.to.filter((x) => x.email !== to).concat([{ email: to, name: String(b.name || ""), club: String(b.club || ""), at: new Date().toISOString() }]);
          await env.SUBS.put("mail:camp", JSON.stringify(camp));
        }
        return json(req, { ok: true, to, test: !!b.test });
      }
      if (req.method === "POST" && path === "/mail/poll") return json(req, await pollReplies(env));
      if (req.method === "GET" && path === "/phones") {
        const rows = []; let cursor;
        do { const l = await env.SUBS.list({ prefix: "phone:", cursor }); for (const k of l.keys) { const v = await env.SUBS.get(k.name, "json"); if (v) rows.push(v); } cursor = l.list_complete ? null : l.cursor; } while (cursor);
        const camp = await env.SUBS.get("mail:camp", "json");
        return json(req, { list: await readSignups(env), phones: rows, sentTo: camp ? camp.to.length : 0, since: camp ? camp.since : null, lastPoll: await env.SUBS.get("mail:lastpoll") });
      }
      if (req.method === "POST" && path === "/phones") {
        const b = await req.json();
        if (!b.club) return json(req, { error: "club krävs" }, 400);
        const key = "phone:" + clubKey(b.club);
        if (!b.phone) { await env.SUBS.delete(key); return json(req, { ok: true, deleted: true }); }
        const phone = findMobile(b.phone) || String(b.phone).slice(0, 30);
        const old = (await env.SUBS.get(key, "json")) || {};
        await env.SUBS.put(key, JSON.stringify({ ...old, club: String(b.club), name: b.name || old.name || "", email: normEmail(b.email || old.email), phone, at: new Date().toISOString(), source: "hand", snippet: "" }));
        return json(req, { ok: true, phone });
      }
      if (req.method === "GET" && path === "/stats") {
        let n = 0, cursor; do { const l = await env.SUBS.list({ prefix: "sub:", cursor }); n += l.keys.length; cursor = l.list_complete ? null : l.cursor; } while (cursor);
        return json(req, { subscribers: n });
      }
      if (req.method === "POST" && path === "/send") {
        const { title, body, url, tag, renotify, mark, teams, lunch } = await req.json();
        if (!title || !body) return json(req, { error: "title and body required" }, 400);
        // mark = lunchsittningens nyckel: skickad för hand, så den automatiska hoppar över den.
        // Bara på cupdagen – ett testutskick före cupen får inte stoppa de automatiska notiserna.
        if (typeof mark === "string" && mark && sthlm(new Date()).date === (env.CUP_DATE || CUP_DATE)) await markSent(env, mark.slice(0, 200), `${hm(sthlm(new Date()).min)} (för hand)`);
        return json(req, { id: await createMsg(env, { title, body, url, tag, renotify, teams, lunch }) });
      }
      if (req.method === "POST" && path === "/push") {
        const { id, cursor } = await req.json();
        const msg = await env.SUBS.get("msg:" + id);
        if (!msg) return json(req, { error: "unknown id" }, 404);
        const m = JSON.parse(msg), only = m.teams || [];
        const l = await env.SUBS.list({ prefix: m.work ? "wf:" : "sub:", cursor: cursor || undefined, limit: BATCH });
        const jwt = {}; let sent = 0, gone = 0, failed = 0, skipped = 0;
        await Promise.all(l.keys.map(async (k) => {
          const s = await env.SUBS.get(k.name.replace(/^wf:/, "sub:"), "json"); if (!s) return;
          const st0 = s.teams || [];
          if ((m.requireTeams && !st0.length) || (only.length && st0.length && !st0.some((t) => only.includes(t)))) { skipped++; return; }
          const out = m.work ? personalizeWork(m, await env.SUBS.get(k.name, "json")) : m.match ? personalizeMatch(m, s) : m.lunch ? personalize(m, s) : null;
          if ((m.match || m.work) && !out) { skipped++; return; }
          try {
            const st = await sendOne(s, out ? JSON.stringify(out) : msg, env, jwt);
            if (st === 404 || st === 410) { gone++; await env.SUBS.delete(k.name); if (m.work) await env.SUBS.delete(k.name.replace(/^wf:/, "sub:")); } else if (st >= 200 && st < 300) sent++; else failed++;
          } catch (e) { failed++; }
        }));
        return json(req, { sent, gone, failed, skipped, next: l.list_complete ? null : l.cursor });
      }
      if (req.method === "GET" && path === "/lunch") {
        const at = new URL(req.url).searchParams.get("at"), now = at ? new Date(at) : new Date();
        const [cfg, msgs, sent] = await Promise.all([getJson(env, "notify.json"), getJson(env, "messages.json").catch(() => ({})), getSent(env)]);
        const when = isNaN(now) ? new Date() : now;
        return json(req, { ...lunchPlan(cfg, msgs, sent, when), rounds: matchPlan(cfg, msgs, sent, when).map(({ games, ...r }) => r) });
      }
      if (req.method === "POST" && path === "/selftest") {
        // Kontroll att tjänsten når sig själv (krävs för att skicka i omgångar från cron).
        const r = await fetch((env.SELF_URL || SELF) + "/stats", { headers: { Authorization: `Bearer ${env.ADMIN_KEY}` } });
        return json(req, { status: r.status, body: await r.json().catch(() => null) });
      }
      return json(req, { error: "not found" }, 404);
    } catch (e) {
      return json(req, { error: String(e && e.message || e) }, 500);
    }
  },
};
