// Bygger kartbilderna som visas i matchnotisen på Android (iPhone visar inga bilder i webbnotiser):
// assets/notify/karta-plan<1|2>-<entre|bas>.png. Hallen sedd från entrén, som i appens publikvy.
// Kör: node tools/build-maps.mjs (kräver Playwright med Chromium)
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
let chromium;
try { ({ chromium } = createRequire(import.meta.url)("playwright")); } catch (e) { ({ chromium } = createRequire("/")("playwright")); }
const out = fileURLToPath(new URL("../assets/notify/", import.meta.url));
const COLOR = { 1: "#0d9488", 2: "#d97706" };
const svg = (plan, side) => {
  const X = { 2: 20, 1: 500 }, x = X[plan], y = side === "entre" ? 185 : 65, cy = y + 60;
  const half = (p) => `<rect x="${X[p]}" y="65" width="200" height="240" fill="${COLOR[p]}" opacity="${p === plan ? 0.22 : 0.08}"/>`;
  const goal = (p) => `<path d="M${X[p] + 80} 68v16h40v-16M${X[p] + 80} 302v-16h40v16" fill="none" stroke="#c8102e" stroke-width="5"/>`;
  const other = plan === 1 ? 2 : 1;
  return `<svg xmlns="http://www.w3.org/2000/svg" width="720" height="360" viewBox="0 0 720 360" font-family="system-ui,Inter,Arial,sans-serif" text-anchor="middle">
  <rect width="720" height="360" fill="#eef3f7"/><defs><clipPath id="c"><rect x="20" y="65" width="680" height="240" rx="70"/></clipPath></defs>
  <g clip-path="url(#c)"><rect x="20" y="65" width="680" height="240" fill="#fff"/>${half(1)}${half(2)}
    <rect x="220" y="65" width="280" height="240" fill="#e1e6ec"/><path d="M220 65v240M500 65v240" stroke="#23314d" stroke-width="6"/>
    <path d="M360 65v240" stroke="#c8102e" stroke-width="6" opacity=".5"/>
    <rect x="${x}" y="${y}" width="200" height="120" fill="${COLOR[plan]}"/>${goal(1)}${goal(2)}</g>
  <rect x="20" y="65" width="680" height="240" rx="70" fill="none" stroke="#23314d" stroke-width="9"/>
  <text x="${X[other] + 100}" y="196" font-size="28" font-weight="800" fill="#6b7280">PLAN ${other}</text>
  <text x="${x + 100}" y="${cy + 11}" font-size="32" font-weight="900" fill="#fff">PLAN ${plan}</text>
  <path d="M${plan === 2 ? 232 : 488} ${cy}l${plan === 2 ? 26 : -26} -22v44z" fill="#c8102e"/>
  <rect x="${plan === 2 ? 254 : 276}" y="${cy - 26}" width="190" height="52" rx="26" fill="#c8102e"/><text x="${plan === 2 ? 349 : 371}" y="${cy + 10}" font-size="27" font-weight="800" fill="#fff">Ert lag här</text>
  <rect x="260" y="14" width="200" height="38" rx="10" fill="#dbe4ee" stroke="#23314d" stroke-width="3"/><text x="360" y="41" font-size="23" font-weight="800" fill="#23314d">SPELARBÅS</text>
  <rect x="20" y="315" width="330" height="40" rx="12" fill="#17171c"/><text x="185" y="343" font-size="24" font-weight="800" fill="#fff">Entré &amp; försäljning</text></svg>`;
};
const b = await chromium.launch(), p = await b.newPage({ viewport: { width: 720, height: 360 } });
for (const plan of [1, 2]) for (const side of ["entre", "bas"]) {
  await p.setContent(`<body style="margin:0">${svg(plan, side)}</body>`);
  await p.screenshot({ path: `${out}karta-plan${plan}-${side}.png` });
}
await b.close();
