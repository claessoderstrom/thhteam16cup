// Bygger notify.json (lunchsittningarna) från data.js. Notistjänsten (tools/push-worker.js) läser
// filen från appens adress och skickar lunchnotiser automatiskt 5 min före varje sittning.
// Kör efter ändringar av luncherna i data.js:  node tools/build-notify.mjs
import fs from "node:fs";
import vm from "node:vm";
const root = new URL("..", import.meta.url);
const ctx = { window: {} };
vm.runInNewContext(fs.readFileSync(new URL("data.js", root), "utf8"), ctx);
const C = ctx.window.CUP;
const clubSize = (club) => Object.values(C.teams).filter((t) => t.club === club).length;
const slug = (c) => c.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
const teamName = (id) => { const t = C.teams[id]; return clubSize(t.club) > 1 ? `${t.club} ${t.team.replace("Lag ", "")}` : t.club; };
const out = {
  date: C.date,
  lead: 5, // minuter före sittningen
  lunch: C.schedule.filter((e) => e.type === "lunch").map((e) => ({
    key: e.teams.map(([t]) => t).join(","), ids: e.teams.map(([t]) => t), start: e.start,
    icons: Object.fromEntries(e.teams.map(([t]) => [t, `assets/notify/${slug(C.teams[t].club)}.png`])), teams: e.teams.map(([t]) => teamName(t)),
  })),
};
fs.writeFileSync(new URL("notify.json", root), JSON.stringify(out, null, 2) + "\n");
console.log(`notify.json: ${out.lunch.length} lunchsittningar (${out.lunch.map((l) => l.start).join(", ")})`);
