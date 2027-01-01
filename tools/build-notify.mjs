// Bygger notify.json (lunchsittningarna, omgångarna och lagens sidor) från data.js. Notistjänsten (tools/push-worker.js) läser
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
  // Fasta notiser till alla vid en viss klocktid (flyttas inte av tidsjusteringen)
  scheduled: [
    { key: "welcome", at: "07:55", title: `🏒 Välkommen till ${C.name}!`, url: "./#hem",
      body: `I dag är det cupdag i ${C.venue.name}! Samling kl ${(C.morning || [])[0] ? C.morning[0].time : "08:00"} (Djurgården och FOC kommer till sin lunch) och första nedsläpp kl ${C.schedule.find((e) => e.type === "round").start}. Följ ditt lag med ★ i appen så får du en notis 10 min före varje match. Lycka till alla lag – och ha en riktigt rolig dag! 🎉` },
  ],
  // Matchnotiser: 10 min före varje omgång, bara till dem som följer något av lagen.
  matchLead: 10,
  names: Object.fromEntries(Object.keys(C.teams).map((t) => [t, teamName(t)])),
  icons: Object.fromEntries(Object.keys(C.teams).map((t) => [t, `assets/notify/${slug(C.teams[t].club)}.png`])),
  rounds: C.schedule.filter((e) => e.type === "round").map((e) => ({
    key: "round-" + e.no, no: e.no, start: e.start, end: e.end, games: e.games.map(([plan, , home, away]) => ({ plan, home, away, entrance: C.entranceTeam(home, away) })),
  })),
};
fs.writeFileSync(new URL("notify.json", root), JSON.stringify(out, null, 2) + "\n");
console.log(`notify.json: ${out.lunch.length} lunchsittningar (${out.lunch.map((l) => l.start).join(", ")}), ${out.rounds.length} omgångar`);
