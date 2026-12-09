// Krypterar funktionärsdelens data till funk.enc.json (som kan ligga publikt på GitHub Pages).
// Bara den som har en av inloggningarna (e-post + lösenord) kan dekryptera den i appen.
//
// Kryptera:   node tools/funk.mjs encrypt <data.json> <ut.enc.json> "epost:lösenord" ["epost2:lösenord2" ...]
// Dekryptera: node tools/funk.mjs decrypt <funk.enc.json> "epost:lösenord"
//
// Klartextfilen (data.json) ska ALDRIG checkas in i repot.
import { readFileSync, writeFileSync, existsSync } from "node:fs";
import { webcrypto as crypto } from "node:crypto";

const ITER = 310000;
const enc = new TextEncoder(), dec = new TextDecoder();
const b64 = (u8) => Buffer.from(u8).toString("base64");
const unb64 = (s) => new Uint8Array(Buffer.from(s, "base64"));
const hashEmail = async (email) => Buffer.from(await crypto.subtle.digest("SHA-256", enc.encode(email.trim().toLowerCase()))).toString("hex");
async function kek(password, salt, iter) {
  const base = await crypto.subtle.importKey("raw", enc.encode(password), "PBKDF2", false, ["deriveKey"]);
  return crypto.subtle.deriveKey({ name: "PBKDF2", salt, iterations: iter, hash: "SHA-256" }, base, { name: "AES-GCM", length: 256 }, false, ["encrypt", "decrypt"]);
}
const splitCred = (c) => { const i = c.indexOf(":"); if (i < 1) throw new Error("Ange inloggning som epost:lösenord"); return [c.slice(0, i), c.slice(i + 1)]; };

const [cmd, a, b, ...creds] = process.argv.slice(2);
if (cmd === "encrypt") {
  const data = JSON.parse(readFileSync(a, "utf8"));
  if (!creds.length) throw new Error("Minst en inloggning behövs");
  // Återanvänd datanyckeln om filen redan finns (annars slutar den krypterade GitHub-nyckeln
  // i funk-token.enc.json att fungera). Kräver att första inloggningen fungerar mot den gamla filen.
  let raw = null;
  if (existsSync(b)) {
    try {
      const old = JSON.parse(readFileSync(b, "utf8"));
      const [email, pw] = splitCred(creds[0]);
      const h = await hashEmail(email);
      const user = old.users.find((x) => x.h === h);
      if (user) raw = new Uint8Array(await crypto.subtle.decrypt({ name: "AES-GCM", iv: unb64(user.i) }, await kek(pw, unb64(user.s), old.iter), unb64(user.k)));
    } catch (e) { raw = null; }
  }
  if (raw) console.log("Återanvänder befintlig datanyckel.");
  else { raw = crypto.getRandomValues(new Uint8Array(32)); console.log("Ny datanyckel (en eventuell funk-token.enc.json måste läggas in på nytt)."); }
  const dataKey = await crypto.subtle.importKey("raw", raw, "AES-GCM", false, ["encrypt"]);
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const d = new Uint8Array(await crypto.subtle.encrypt({ name: "AES-GCM", iv }, dataKey, enc.encode(JSON.stringify(data))));
  const users = [];
  for (const c of creds) {
    const [email, pw] = splitCred(c);
    const s = crypto.getRandomValues(new Uint8Array(16)), ui = crypto.getRandomValues(new Uint8Array(12));
    const k = new Uint8Array(await crypto.subtle.encrypt({ name: "AES-GCM", iv: ui }, await kek(pw, s, ITER), raw));
    users.push({ h: await hashEmail(email), s: b64(s), i: b64(ui), k: b64(k) });
  }
  writeFileSync(b, JSON.stringify({ v: 1, iter: ITER, users, i: b64(iv), d: b64(d) }) + "\n");
  console.log(`Skrev ${b} med ${users.length} inloggning(ar).`);
} else if (cmd === "decrypt") {
  const f = JSON.parse(readFileSync(a, "utf8"));
  const [email, pw] = splitCred(b);
  const h = await hashEmail(email);
  const user = f.users.find((x) => x.h === h);
  if (!user) throw new Error("Okänd e-post");
  const raw = await crypto.subtle.decrypt({ name: "AES-GCM", iv: unb64(user.i) }, await kek(pw, unb64(user.s), f.iter), unb64(user.k));
  const key = await crypto.subtle.importKey("raw", raw, "AES-GCM", false, ["decrypt"]);
  console.log(dec.decode(await crypto.subtle.decrypt({ name: "AES-GCM", iv: unb64(f.i) }, key, unb64(f.d))));
} else {
  console.log("Användning: se kommentaren överst i filen.");
}
