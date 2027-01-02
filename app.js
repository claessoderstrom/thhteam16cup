(function () {
  "use strict";

  const C = window.CUP;
  const app = document.getElementById("app");
  const FAV_KEY = "thhcup.favs";
  const state = { filter: "all" };

  // ---------- helpers ----------
  const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const toMin = (t) => { const [h, m] = t.split(":").map(Number); return h * 60 + m; };
  const team = (id) => C.teams[id];
  // Klubbar med bara ett lag visas utan lagnummer (t.ex. "FOC Farsta" i stället för "FOC Farsta 1").
  const clubSize = (club) => Object.values(C.teams).filter((t) => t.club === club).length;
  const teamName = (id) => (clubSize(team(id).club) > 1 ? `${team(id).club} ${team(id).team.replace("Lag ", "")}` : team(id).club);

  const CLUB_COLORS = {
    "Väsby Hockey": "#e2a400",
    "Djurgårdens IF": "#1c3f8f",
    "Haninge Anchors": "#0e6e84",
    "Vallentuna Hockey": "#0b7a3e",
    "Järna SK": "#6c2a8c",
    "FOC Farsta": "#d4561c",
    "Viggbyholm": "#2b2b2b",
  };
  const CLUB_ABBR = {
    "Väsby Hockey": "VÄS", "Djurgårdens IF": "DIF", "Haninge Anchors": "HAN", "Vallentuna Hockey": "VAL",
    "Järna SK": "JSK", "FOC Farsta": "FOC", "Viggbyholm": "VIG",
  };
  const initials = (club) => CLUB_ABBR[club] || club.slice(0, 3).toUpperCase();

  function avatar(id) {
    const t = team(id);
    const logo = (C.clubLogos || {})[t.club];
    if (logo) return `<span class="av logo"><img src="${esc(logo)}" alt="" loading="lazy"></span>`;
    return `<span class="av" style="background:${CLUB_COLORS[t.club] || "#555"}">${esc(initials(t.club))}</span>`;
  }

  const getFavs = () => { try { return JSON.parse(localStorage.getItem(FAV_KEY)) || []; } catch (e) { return []; } };
  const setFavs = (f) => { try { localStorage.setItem(FAV_KEY, JSON.stringify(f)); } catch (e) {} };
  const isFav = (id) => getFavs().includes(id);
  function toggleFav(id) {
    const f = getFavs();
    setFavs(f.includes(id) ? f.filter((x) => x !== id) : f.concat(id));
    pushSync(); trackUsage();
    renderMsgbar();
  }

  // "Now" can be overridden for testing: ?now=2027-01-09T10:05
  function now() {
    const p = new URLSearchParams(location.search).get("now");
    const d = p ? new Date(p) : new Date();
    return isNaN(d) ? new Date() : d;
  }
  const cupStart = () => new Date(`${C.date}T${C.schedule[0].start}:00`);
  function dayStatus() {
    const n = now();
    const d = `${n.getFullYear()}-${String(n.getMonth() + 1).padStart(2, "0")}-${String(n.getDate()).padStart(2, "0")}`;
    if (d < C.date) return { phase: "before", min: -1 };
    if (d > C.date) return { phase: "after", min: 99999 };
    const min = n.getHours() * 60 + n.getMinutes();
    const last = C.schedule[C.schedule.length - 1];
    if (min > toMin(last.end)) return { phase: "after", min };
    return { phase: min < toMin(C.schedule[0].start) ? "morning" : "live", min };
  }
  const evEnd = (e) => toMin(e.end || e.start);
  const dur = (e) => evEnd(e) - toMin(e.start);
  const slotState = (e, min) => (min >= toMin(e.start) && min < evEnd(e) ? "now" : min >= evEnd(e) ? "past" : "");

  // ---------- tidsjustering (schemat ligger före/efter) ----------
  // Funktionärer publicerar { min, since } i messages.json. Allt som inte var klart vid "since" flyttas min minuter.
  const fmtMin = (x) => { x = ((x % 1440) + 1440) % 1440; return `${String(Math.floor(x / 60)).padStart(2, "0")}:${String(x % 60).padStart(2, "0")}`; };
  const ORIG = C.schedule.map((e) => ({ start: e.start, end: e.end, next: e.teams ? e.teams.map((t) => t[1]) : null }));
  let delay = { min: 0, since: null };
  function applyDelay(d) {
    const min = d && Number.isFinite(+d.min) ? Math.max(-120, Math.min(240, Math.round(+d.min))) : 0;
    const since = min && d.since && /^\d\d:\d\d$/.test(d.since) ? d.since : "00:00";
    const changed = min !== delay.min || (min && since !== delay.since);
    delay = { min, since: min ? since : null };
    const s0 = toMin(since);
    C.schedule.forEach((e, i) => {
      const o = ORIG[i], sh = min && toMin(o.end || o.start) > s0;
      e.start = sh ? fmtMin(toMin(o.start) + min) : o.start;
      if (o.end) e.end = sh ? fmtMin(toMin(o.end) + min) : o.end;
      e.origStart = o.start; e.shifted = sh ? min : 0;
      if (o.next) e.teams.forEach((t, j) => { const n = o.next[j]; t[1] = n && min && toMin(n) > s0 ? fmtMin(toMin(n) + min) : n; });
    });
    return changed;
  }
  const delayText = (m) => (m > 0 ? `ca ${m} min efter` : `ca ${-m} min före`);
  const origTime = (e) => (e.shifted ? `<s class="orig" title="Ursprunglig tid">${e.origStart}</s>` : "");

  const rounds = C.schedule.filter((e) => e.type === "round");
  const allGames = rounds.flatMap((r) => r.games.map((g) => ({ round: r, plan: g[0], group: g[1], home: g[2], away: g[3] })));

  function gamesFor(id) {
    return allGames.filter((g) => g.home === id || g.away === id);
  }
  function lunchFor(id) {
    for (const e of C.schedule) if (e.type === "lunch") for (const [t, next] of e.teams) if (t === id) return { start: e.start, next };
    return null;
  }
  const lunchNote = (next) => (next ? `nästa match ${next}` : "klara för dagen");
  const puckEvent = C.schedule.find((e) => e.type === "puck");
  const lockerFor = (club) => ((C.lockerRooms || {})[club] || null);
  // Klubbar som bara har rummet en del av dagen: "till 13:15" / "från 13:20"
  function lockerTime(club) {
    const t = (C.lockerTimes || {})[club];
    return t ? [t.from && `från ${t.from}`, t.until && `till ${t.until}`].filter(Boolean).join(" ") : "";
  }
  const lockerText = (club) => (lockerFor(club) ? lockerFor(club) + (lockerTime(club) ? ` (${lockerTime(club)})` : "") : null);
  const inSameRoom = (club) => Object.keys(C.lockerRooms || {}).filter((c) => c !== club && lockerFor(club) && C.lockerRooms[c] === lockerFor(club));
  // Delar rummet samtidigt (inte klubbar som avlöser varandra)
  const roomMates = (club) => (lockerTime(club) ? [] : inSameRoom(club).filter((c) => !lockerTime(c)));
  function lockerBadge(club, big) {
    const nr = lockerFor(club);
    return nr
      ? `<span class="locker${big ? " big" : ""}" title="Omklädningsrum">${ICON.door}<span>Omklädningsrum</span><b>${esc(nr)}</b>${lockerTime(club) ? `<small>${esc(lockerTime(club))}</small>` : ""}</span>`
      : `<span class="locker tbd${big ? " big" : ""}" title="Omklädningsrum">${ICON.door}<span>Omklädningsrum</span><b>Meddelas senare</b></span>`;
  }

  // ---------- icons ----------
  const ICON = {
    ice: `<svg viewBox="0 0 24 24"><path d="M3 12h18M7 8l-4 4 4 4M17 8l4 4-4 4"/></svg>`,
    food: `<svg viewBox="0 0 24 24"><path d="M7 3v8M5 3v5a2 2 0 0 0 4 0V3M7 11v10M17 3c-2 0-3 2-3 6v3h3v9"/></svg>`,
    star: `<svg viewBox="0 0 24 24"><path d="m12 3 2.7 5.6 6.1.9-4.4 4.3 1 6.1L12 17l-5.4 2.9 1-6.1L3.2 9.5l6.1-.9z"/></svg>`,
    cal: `<svg viewBox="0 0 24 24"><path d="M7 3v3M17 3v3M4 8h16M5 5h14a1 1 0 0 1 1 1v13a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V6a1 1 0 0 1 1-1zM12 12v4M10 14h4"/></svg>`,
    back: `<svg viewBox="0 0 24 24"><path d="M15 6l-6 6 6 6"/></svg>`,
    pin: `<svg viewBox="0 0 24 24"><path d="M12 21s-7-6.2-7-12a7 7 0 0 1 14 0c0 5.8-7 12-7 12z"/><circle cx="12" cy="9" r="2.5"/></svg>`,
    phone: `<svg viewBox="0 0 24 24"><path d="M5 4h4l2 5-2.5 1.5a11 11 0 0 0 5 5L15 13l5 2v4a2 2 0 0 1-2 2A16 16 0 0 1 3 6a2 2 0 0 1 2-2z"/></svg>`,
    chat: `<svg viewBox="0 0 24 24"><path d="M5 5h14a1 1 0 0 1 1 1v10a1 1 0 0 1-1 1h-8l-5 4v-4H5a1 1 0 0 1-1-1V6a1 1 0 0 1 1-1z"/></svg>`,
    mail: `<svg viewBox="0 0 24 24"><path d="M4 6h16v12H4zM4 7l8 6 8-6"/></svg>`,
    car: `<svg viewBox="0 0 24 24"><path d="M5 16V11l2-5h10l2 5v5M3 16h18v3h-3v-2M6 19H3M7.5 13.5h.01M16.5 13.5h.01"/></svg>`,
    shirt: `<svg viewBox="0 0 24 24"><path d="M8 3 3 6l2 5 2-1v11h10V10l2 1 2-5-5-3c0 2-2 3-4 3S8 5 8 3z"/></svg>`,
    door: `<svg viewBox="0 0 24 24"><path d="M5 21V4a1 1 0 0 1 1-1h9l4 2v16M3 21h18M12 12h.01"/></svg>`,
    puck: `<svg viewBox="0 0 24 24"><ellipse cx="12" cy="9" rx="8" ry="3.5"/><path d="M4 9v5c0 1.9 3.6 3.5 8 3.5s8-1.6 8-3.5V9"/></svg>`,
    target: `<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="5"/><circle cx="12" cy="12" r="1"/></svg>`,
    shield: `<svg viewBox="0 0 24 24"><path d="M12 3 5 6v5c0 4.5 3 8 7 10 4-2 7-5.5 7-10V6z"/></svg>`,
    skate: `<svg viewBox="0 0 24 24"><path d="M5 4h5v6l7 2c2 .6 3 1.6 3 3v1H5zM3 20h17a2 2 0 0 0 2-2M8 16v4M15 16v4"/></svg>`,
    cup: `<svg viewBox="0 0 24 24"><path d="M4 9h13v5a5 5 0 0 1-5 5H9a5 5 0 0 1-5-5zM17 10h1.5a2.5 2.5 0 0 1 0 5H17M8 3c0 1.5 1 1.5 1 3M12 3c0 1.5 1 1.5 1 3"/></svg>`,
    wc: `<svg viewBox="0 0 24 24"><circle cx="7" cy="5" r="2"/><circle cx="17" cy="5" r="2"/><path d="M5 9h4l1 6H8v6M6 15v6M15 9h4l2 7h-3v5M16 16v5M12 3v18"/></svg>`,
    trophy: `<svg viewBox="0 0 24 24"><path d="M8 4h8v6a4 4 0 0 1-8 0zM8 6H5a3 3 0 0 0 3 4M16 6h3a3 3 0 0 1-3 4M12 14v4M8.5 20h7M10 18h4"/></svg>`,
    heart: `<svg viewBox="0 0 24 24"><path d="M12 20s-7.5-4.6-9.2-9.4C1.7 7.4 3.8 4 7.2 4c2 0 3.6 1.1 4.8 2.8C13.2 5.1 14.8 4 16.8 4c3.4 0 5.5 3.4 4.4 6.6C19.5 15.4 12 20 12 20z"/></svg>`,
    drop: `<svg viewBox="0 0 24 24"><path d="M12 3s-6 7-6 11a6 6 0 0 0 12 0c0-4-6-11-6-11z"/><path d="M9.5 14.5a2.5 2.5 0 0 0 2.5 2.5"/></svg>`,
    print: `<svg viewBox="0 0 24 24"><path d="M7 9V3h10v6M7 17H4v-7h16v7h-3M7 14h10v7H7z"/></svg>`,
  };

  // ---------- matchtröjor ----------
  // Räknar ut vilken tröja varje lag har i varje match: färgerna får aldrig krocka, varje lag byter max en gång
  // under dagen, och i första hand spelar lagen i sin primära tröja.
  const JERSEY_HEX = { "Röd": "#c8102e", "Vit": "#ffffff", "Gul": "#f6c700", "Grön": "#15803d", "Lila": "#7e3fa6",
    "Blå": "#1d4ed8", "Svart": "#1a1a1a", "Orange": "#ea6a12", "Grå": "#8a929c", "Mörkgrå": "#3c4248", "Ljusblå": "#5aa9e6" };
  // Svart och mörkgrått är för lika på isen och räknas som krock.
  const clash = (x, y) => x === y || [x, y].every((c) => c === "Svart" || c === "Mörkgrå");
  const jerseysOf = (id) => (C.jerseys || {})[team(id).club] || null;
  const JERSEY = (function plan() {
    const out = {}; // "omgång|lag" -> { color, alt, change }
    if (!C.jerseys) return out;
    for (const grp of Object.keys(C.groups)) {
      const ids = Object.keys(C.teams).filter((id) => team(id).group === grp && jerseysOf(id));
      const gs = allGames.filter((g) => ids.includes(g.home) && ids.includes(g.away));
      const mine = {}; ids.forEach((id) => { mine[id] = gs.filter((g) => g.home === id || g.away === id); });
      // Möjliga tröjföljder per lag: samma tröja hela dagen, eller ett byte efter k matcher.
      const opts = {};
      ids.forEach((id) => {
        const n = mine[id].length, seen = new Set(), o = [];
        for (const first of [0, 1]) for (let k = 0; k <= n; k++) {
          const seq = mine[id].map((_, i) => (i < k ? first : 1 - first));
          const key = seq.join("");
          if (seen.has(key)) continue; seen.add(key);
          const sw = seq.some((v, i) => i && v !== seq[i - 1]) ? 1 : 0;
          // Kostnad: ett byte = 100, en match i sekundär tröja = 1 – för hemmaklubben 1000 (de ska helst alltid ha hemmaställ).
          const altCost = team(id).club === C.homeClub ? 1000 : 1;
          o.push({ seq, cost: sw * 100 + seq.filter(Boolean).length * altCost });
        }
        opts[id] = o.sort((x, y) => x.cost - y.cost);
      });
      const A = {};
      const colorAt = (id, g) => (A[id] ? jerseysOf(id)[A[id].seq[mine[id].indexOf(g)]] : null);
      let best = null, bestCost = Infinity;
      (function rec(i, cost) {
        if (cost >= bestCost) return;
        if (i === ids.length) { bestCost = cost; best = { ...A }; return; }
        const id = ids[i];
        for (const o of opts[id]) {
          A[id] = o;
          if (mine[id].every((g) => { const x = colorAt(g.home, g), y = colorAt(g.away, g); return !x || !y || !clash(x, y); })) rec(i + 1, cost + o.cost);
          delete A[id];
        }
      })(0, 0);
      if (!best) continue; // går inte att lösa utan fler byten – visa inga tröjor för gruppen
      for (const id of ids) mine[id].forEach((g, i) => {
        const v = best[id].seq[i];
        out[`${g.round.no}|${id}`] = { color: jerseysOf(id)[v], alt: v === 1, change: i > 0 && v !== best[id].seq[i - 1] };
      });
    }
    return out;
  })();
  const jerseyFor = (no, id) => JERSEY[`${no}|${id}`] || null;
  const shirtSvg = (color) => `<svg class="shirt-ico" viewBox="0 0 24 24" aria-hidden="true"><path d="M8 3 3 6l2 5 2-1v11h10V10l2 1 2-5-5-3c0 2-2 3-4 3S8 5 8 3z" fill="${JERSEY_HEX[color] || "#999"}"/></svg>`;
  const jerseyChip = (j, withText = true) => (j ? `<span class="jersey${j.color === "Vit" ? " light" : ""}" title="${esc(j.color)} tröja">${shirtSvg(j.color)}${withText ? `<span>${esc(j.color)}</span>` : ""}</span>` : "");
  function jerseySummary(id) {
    const games = gamesFor(id).map((g) => ({ g, j: jerseyFor(g.round.no, id) })).filter((x) => x.j);
    if (!games.length) return "";
    const ch = games.find((x) => x.j.change);
    return ch
      ? `${esc(games[0].j.color.toLowerCase())} tröja till och med omgång ${games[games.indexOf(ch) - 1].g.round.no}, byt till <b>${esc(ch.j.color.toLowerCase())}</b> inför omgång ${ch.g.round.no} (${ch.g.round.start})`
      : `${esc(games[0].j.color.toLowerCase())} tröja hela dagen`;
  }

  // Kartknappar: Google Maps och Apple Maps med respektive logga, likadan stil
  const GMAPS_LOGO = `<img class="map-logo" src="assets/google-maps.png" alt="" width="22" height="22">`;
  const AMAPS_LOGO = `<img class="map-logo" src="assets/apple-maps.png" alt="" width="22" height="22">`;
  const mapButtons = (v) => `<a class="btn map-btn" href="${esc(v.googleMaps)}" target="_blank" rel="noopener">${GMAPS_LOGO}Google Maps</a>
    <a class="btn map-btn" href="${esc(v.appleMaps)}" target="_blank" rel="noopener">${AMAPS_LOGO}Apple Maps</a>`;

  // ---------- components ----------
  // Sidan på planen, kort: entrésidan (mot entré & försäljning) eller båssidan (mot spelarbåsen).
  const sideChip = (ent) => `<span class="side-chip${ent ? " ent" : ""}">${ent ? "Entrésidan" : "Båssidan"}</span>`;
  function teamRow(id, jersey, side = "") {
    const t = team(id);
    const mine = isFav(id) ? " mine" : "";
    return `<a class="team-row${mine}" href="#lag/${id}">${avatar(id)}<span class="name">${esc(t.club)}<small>${esc(t.team)}${side}</small></span>${jersey ? `<span class="jersey-col">${jerseyChip(jersey)}${jersey.change ? `<span class="swap-badge">Byte!</span>` : ""}</span>` : ""}</a>`;
  }

  function gameCard(g) {
    const mine = isFav(g.home) || isFav(g.away) ? " mine" : "";
    return `<div class="game${mine}">
      <div class="game-top"><a class="plan-link" href="#match/${g.round.no}-${g.plan}" aria-label="Plan ${g.plan}, visa på kartan"><span class="plan p${g.plan}">Plan ${g.plan}</span><span class="no-print">${ICON.pin}Karta</span></a><span class="tag ${g.group}">${esc(C.groups[g.group].short)}</span></div>
      <div class="vs">${[g.home, g.away].map((id) => teamRow(id, jerseyFor(g.round.no, id), sideChip(entranceTeam(g) === id))).join("")}</div>
    </div>`;
  }

  // Färgen överst på omgångskortet: gruppens färg om alla visade matcher är i samma grupp, annars neutral.
  const roundGroupClass = (games) => { const g = [...new Set(games.map((x) => x[1]))]; return g.length === 1 ? g[0] : "mix"; };
  function roundCard(r, extra = "") {
    const len = C.groups[r.games[0][1]].length;
    return `<div class="card round ${roundGroupClass(r.games)}">
      <div class="round-head"><span>Omgång ${r.no} · ${len}</span>${extra}</div>
      <div class="games">${r.games.map((g) => gameCard({ round: r, plan: g[0], group: g[1], home: g[2], away: g[3] })).join("")}</div>
    </div>`;
  }

  function lunchEvent(e, filterFn) {
    const teams = e.teams.filter(([t]) => filterFn(t));
    if (!teams.length) return "";
    return `<div class="event lunch">${ICON.food}<div><b>Lunch</b>
      <div class="lunch-list">${teams.map(([t, next]) => `<a href="#lag/${t}">${esc(teamName(t))}</a> <span class="muted">(${lunchNote(next)})</span>`).join(" · ")}</div></div></div>`;
  }

  function puckBanner(compact) {
    if (!puckEvent) return "";
    const st = dayStatus();
    if (st.phase === "after" || (st.phase === "live" && st.min >= evEnd(puckEvent))) return "";
    const live = st.phase === "live" && slotState(puckEvent, st.min) === "now";
    return `<div class="puck-banner${compact ? " compact" : ""}">
      <div class="puck-icon">${ICON.puck}</div>
      <div><div class="kicker">${live ? "Pågår nu!" : `Kl ${puckEvent.start} · ${C.puckThrow.title}`}</div>
      <b>${esc(C.puckThrow.reminder)} kl ${puckEvent.start}! 🏒</b>
      ${compact ? `<div class="muted">${esc(C.puckThrow.whereShort)}</div>` : `<div class="muted">Puckkastningen pågår ${puckEvent.start}–${puckEvent.end}. ${esc(C.puckThrow.where)}</div>`}</div></div>`;
  }

  // Vy över isen: "publik" = som man ser hallen när man kommer in (entré & försäljning närmast), "ledare" = från båset.
  const RINK_KEY = "thhcup.rinkView";
  const rinkView = () => { try { return localStorage.getItem(RINK_KEY) === "ledare" ? "ledare" : "publik"; } catch (e) { return "publik"; } };
  function rinkMap() {
    const v = rinkView();
    const toggle = `<div class="rink-toggle no-print" role="group" aria-label="Välj vy">
      <button data-rink="publik" aria-pressed="${v === "publik"}">👀 Publikvy</button><button data-rink="ledare" aria-pressed="${v === "ledare"}">🏒 Ledarvy</button></div>`;
    return (v === "publik" ? rinkMapPublic() : rinkMapLeader()).replace(/(<figure class="rink-map card[^"]*">)/, `$1${toggle}`);
  }
  // ---------- matchkarta (#match/omgång-plan, öppnas från matchnotisen) ----------
  // Samma karta som i schemat: hela hallen visas först, sedan zoomar den in på planen och lagen åker ut till sina sidor.
  // Allt är CSS-animationer vars slutläge är grundläget, så utan animation (minskad rörelse, omritning) syns det färdiga.
  const entranceTeam = (g) => C.entranceTeam(g.home, g.away);
  const sideText = (g, id) => (entranceTeam(g) === id ? "sidan mot entré & försäljning" : "sidan mot båsen");
  const cap = (s) => esc(s.charAt(0).toUpperCase() + s.slice(1));
  function matchMap(g, still) {
    const v = rinkView(), pub = v === "publik";
    const t = document.createElement("div");
    t.innerHTML = pub ? rinkMapPublic() : rinkMapLeader();
    const inner = t.querySelector("svg").innerHTML;
    const T = pub ? 160 : 200, B = T + 1020, left = (g.plan === 2) === pub, cx = left ? 453 : 1747;
    const ent = entranceTeam(g), other = ent === g.home ? g.away : g.home;
    // Utsnittet (1420 × 1560) som visas till slut, och hur hela hallen ryms i samma ruta från början.
    const x0 = pub ? (left ? -140 : 920) : (left ? -200 : 880), y0 = pub ? -20 : -100;
    const full = pub ? { x: -20, y: -150, w: 2300, h: 1700 } : { x: -200, y: 0, w: 2440, h: 1490 };
    const s = 1420 / full.w, from = `translate(${(-full.x * s).toFixed(1)}px, ${((1560 - full.h * s) / 2 - full.y * s).toFixed(1)}px) scale(${s.toFixed(4)})`;
    const side = (id, bottom) => {
      const name = teamName(id), fs = Math.min(66, 640 / (name.length * 0.58)), w = Math.max(300, name.length * fs * 0.58 + 70);
      const y = bottom ? B - 285 : T + 245, logo = (C.clubLogos || {})[team(id).club], goal = bottom ? B - 13 : T + 13, d = bottom ? -1 : 1;
      return `<g class="mm-goal"><path d="M${cx - 75} ${goal} v${d * 62} h150 v${d * -62}"/></g>
        <g class="mm-team${isFav(id) ? " mine" : ""}" style="--dy:${T + 510 - y}px">
          <circle cx="${cx}" cy="${y}" r="106"/>
          ${logo ? `<image href="${esc(logo)}" x="${cx - 74}" y="${y - 74}" width="148" height="148"/>` : `<text x="${cx}" y="${y + 22}" class="abbr">${esc(initials(team(id).club))}</text>`}
          <rect x="${cx - w / 2}" y="${y + 88}" width="${w}" height="92" rx="46"/>
          <text x="${cx}" y="${y + 136}" style="font-size:${fs.toFixed(1)}px">${esc(name)}</text>
        </g>`;
    };
    // Entrérutan hamnar utanför utsnittet på plan 1 – då visar en skylt åt vilket håll den ligger.
    const sign = g.plan === 1 ? `<g class="mm-sign"><rect x="${cx - 400}" y="${pub ? 1410 : -92}" width="800" height="106" rx="53"/><text x="${cx}" y="${pub ? 1464 : -38}">${pub ? "← Entré &amp; försäljning" : "Entré &amp; försäljning →"}</text></g>` : "";
    const entBottom = pub, topId = entBottom ? other : ent, botId = entBottom ? ent : other;
    const hx = left ? 100 : 1394;
    return `<figure class="rink-map card mm${still ? "" : " play"}${pub ? " public" : ""}" data-plan="${g.plan}">
      <div class="rink-toggle no-print" role="group" aria-label="Välj vy">
        <button data-rink="publik" aria-pressed="${pub}">👀 Publikvy</button><button data-rink="ledare" aria-pressed="${!pub}">🏒 Ledarvy</button></div>
      <svg viewBox="0 0 1420 1560" role="img" aria-label="Karta: Plan ${g.plan}. ${esc(teamName(ent))} har sidan mot entré och försäljning, ${esc(teamName(other))} har sidan mot båsen.">
        <g class="mm-cam" style="--from:${from};--to:translate(${-x0}px, ${-y0}px)">${inner}
          <g clip-path="url(#rinkclip${pub ? "2" : ""})"><rect x="${left ? 790 : 100}" y="${T}" width="1310" height="1020" class="mm-dim"/>
            <rect x="${hx}" y="${T}" width="706" height="1020" class="mm-pulse p${g.plan}"/>
            <path d="M${hx} ${T + 510} H${hx + 706}" class="mm-mid"/></g>
          ${side(topId, false)}${side(botId, true)}
          <g class="plan-label p${g.plan} mm-plan"><rect x="${cx - 180}" y="${T + 435}" width="360" height="150" rx="75"/><text x="${cx}" y="${T + 540}">PLAN ${g.plan}</text></g>
          ${sign}
        </g>
      </svg></figure>`;
  }
  let matchShown = { key: "", html: "" };
  function viewMatch(arg) {
    const [no, plan] = String(arg || "").split("-").map(Number);
    const games = allGames.filter((g) => g.round.no === no && (!plan || g.plan === plan));
    if (!games.length) return viewSchedule();
    const mineFirst = plan ? games : games.filter((g) => isFav(g.home) || isFav(g.away));
    const list = mineFirst.length ? mineFirst : games;
    const key = `${arg}|${rinkView()}`, r = list[0].round;
    const page = (still) => `<div class="stack mm-page">
      <a href="#schema" class="btn ghost no-print" style="padding:8px 14px">${ICON.back} Spelschema</a>
      ${list.map((g) => {
        const ent = entranceTeam(g), row = (id) => `<div class="mm-row">${teamRow(id, jerseyFor(no, id))}<div class="mm-side${ent === id ? " ent" : ""}">${ent === id ? ICON.door : ICON.shield}${cap(sideText(g, id))}</div></div>`;
        const ids = isFav(g.away) && !isFav(g.home) ? [g.away, g.home] : [g.home, g.away];
        return `<section class="mm-game"><h2 class="section-title"><span class="mm-when"><span class="plan p${g.plan}">Plan ${g.plan}</span> kl ${r.start} ${origTime(r)}</span><small>Omgång ${no}</small></h2>
          ${matchMap(g, still)}
          <div class="card mm-teams">${ids.map(row).join("")}</div></section>`;
      }).join("")}
      <p class="no-print" style="text-align:center;margin:0"><button class="btn ghost" id="mm-replay">Spela upp igen</button></p></div>`;
    // Sidan ritas om varje minut på cupdagen – animationen ska då inte börja om.
    const same = matchShown.key === key && app.querySelector(".mm-page"), html = page(true);
    if (same && matchShown.html === html) return;
    matchShown = { key, html };
    app.innerHTML = same ? html : page(false);
    app.querySelectorAll("[data-rink]").forEach((b) => b.addEventListener("click", () => {
      try { localStorage.setItem(RINK_KEY, b.dataset.rink); } catch (e) {}
      viewMatch(arg);
    }));
    document.getElementById("mm-replay").addEventListener("click", () => { matchShown.key = ""; viewMatch(arg); });
  }
  function bindRink() {
    app.querySelectorAll("[data-rink]").forEach((b) => b.addEventListener("click", () => {
      try { localStorage.setItem(RINK_KEY, b.dataset.rink); } catch (e) {}
      const fig = app.querySelector(".rink-map"); if (!fig) return;
      const t = document.createElement("div"); t.innerHTML = rinkMap(); fig.replaceWith(t.firstElementChild); bindRink();
    }));
  }
  // Publikvy: hallen som man ser den när man kliver in – entré & försäljning närmast (nere), båsen på bortre långsidan.
  function rinkMapPublic() {
    const circle = (x, y) => `<circle cx="${x}" cy="${y}" r="150" class="rl"/><circle cx="${x}" cy="${y}" r="13" class="rd"/>
      <path d="M${x - 55} ${y - 22}h40v-40M${x + 55} ${y - 22}h-40v-40M${x - 55} ${y + 22}h40v40M${x + 55} ${y + 22}h-40v40" class="rl thin"/>`;
    const T = 160, B = 1180; // isens över- och underkant
    return `<figure class="rink-map card public">
      <svg viewBox="-20 -150 2300 1700" role="img" aria-label="Karta över hallen sedd från entrén: Entré och försäljning (Team 16 säljer fika, lunch och smått) närmast nere till vänster, där du kommer in. Plan 2 i vänstra änden och Plan 1 i högra änden. Mittzonen är vilozon. Spelarbås och speaker på bortre långsidan. Hyllan (ledarfika, endast ledare) på högra kortsidan. Påfyllning av vattenflaskor i sliprummet mitt på vänstra kortsidan, under matchklockan. Trekamp i bortglömda gången i övre vänstra hörnet. Tävlingar och publiktoaletter längst bort nere till höger, bortanför läktaren. Bakom båsen, från där rinkens kurva slutar bort till Hyllan, är ett avspärrat spelar- och ledarområde.">
        <defs><pattern id="hatch2" width="28" height="28" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><rect width="28" height="28" fill="#e9ecf0"/><rect width="10" height="28" fill="#dde2e8"/></pattern><clipPath id="rinkclip2"><rect x="100" y="${T}" width="2000" height="1020" rx="260"/></clipPath></defs>
        <g class="benches">
          <rect x="590" y="22" width="370" height="104" rx="16" class="bench"/><text x="775" y="92">BÅS</text>
          <rect x="1240" y="22" width="370" height="104" rx="16" class="bench"/><text x="1425" y="92">BÅS</text>
          <rect x="975" y="14" width="250" height="118" rx="16" class="speaker"/><text x="1100" y="88" class="spk">SPEAKER</text>
        </g>
        <g class="zone">
          <rect x="360" y="-110" width="1828" height="270" class="zone-bg"/>
          <path d="M360 160 V-110 H2188 V420" class="barrier-bg"/><path d="M360 160 V-110 H2188 V420" class="barrier"/>
          <text x="1100" y="-34">SPELAR- &amp; LEDAROMRÅDE</text>
        </g>
        <g class="contest">
          <rect x="-14" y="-140" width="98" height="480" rx="24"/>
          <g transform="translate(5 -122) scale(2.5)" class="ico">${ICON.trophy.replace(/<\/?svg[^>]*>/g, "")}</g>
          <text transform="translate(35 125) rotate(-90)">TREKAMP</text>
        </g>
        <g class="water">
          <rect x="-14" y="400" width="98" height="540" rx="24"/>
          <g transform="translate(5 418) scale(2.5)" class="ico">${ICON.drop.replace(/<\/?svg[^>]*>/g, "")}</g>
          <text transform="translate(35 709) rotate(-90)">VATTENFLASKOR</text>
        </g>
        <g class="shelf small">
          <rect x="2128" y="420" width="120" height="580" rx="24"/>
          <text transform="translate(2188 710) rotate(90)">HYLLAN</text>
        </g>
        <g clip-path="url(#rinkclip2)">
          <rect x="100" y="${T}" width="2000" height="1020" fill="#fff"/>
          <rect x="806" y="${T}" width="588" height="1020" fill="url(#hatch2)"/>
          <rect x="100" y="${T}" width="706" height="1020" class="half p2"/>
          <rect x="1394" y="${T}" width="706" height="1020" class="half p1"/>
          <line x1="265" y1="${T}" x2="265" y2="${B}" class="rl thin"/><line x1="1935" y1="${T}" x2="1935" y2="${B}" class="rl thin"/>
          <path d="M265 605 a65 65 0 0 1 0 130" class="crease"/><path d="M1935 605 a65 65 0 0 0 0 130" class="crease"/>
          <rect x="820" y="${T}" width="18" height="1020" class="blue"/><rect x="1362" y="${T}" width="18" height="1020" class="blue"/>
          <rect x="1088" y="${T}" width="24" height="1020" class="red"/>
          ${circle(465, 425)}${circle(465, 915)}${circle(1735, 425)}${circle(1735, 915)}
          <circle cx="905" cy="425" r="14" class="rd"/><circle cx="905" cy="915" r="14" class="rd"/>
          <circle cx="1295" cy="425" r="14" class="rd"/><circle cx="1295" cy="915" r="14" class="rd"/>
          <circle cx="1100" cy="670" r="165" fill="#fff" class="rl"/>
          <image href="assets/logo.png" x="985" y="566" width="230" height="208"/>
          <rect x="790" y="${T}" width="16" height="1020" class="divider"/><rect x="1394" y="${T}" width="16" height="1020" class="divider"/>
          <g class="rest-label"><rect x="880" y="1029" width="440" height="96" rx="48"/><text x="1100" y="1096">VILOZON</text></g>
          <g class="plan-label p2"><rect x="350" y="595" width="360" height="150" rx="75"/><text x="530" y="700">PLAN 2</text></g>
          <g class="plan-label p1"><rect x="1490" y="595" width="360" height="150" rx="75"/><text x="1670" y="700">PLAN 1</text></g>
        </g>
        <rect x="100" y="${T}" width="2000" height="1020" rx="260" class="boards"/>
        <g class="contest wide">
          <rect x="2070" y="1250" width="180" height="130" rx="30" class="wc"/>
          <text x="2160" y="1315" class="wct">WC</text>
          <rect x="1420" y="1250" width="620" height="130" rx="30"/>
          <g transform="translate(1456 1285) scale(2.5)" class="ico">${ICON.trophy.replace(/<\/?svg[^>]*>/g, "")}</g>
          <text x="1780" y="1315">TÄVLINGAR</text>
        </g>
        <g class="entrance big">
          <path d="M210 1236 L150 1196" class="arrow"/>
          <rect x="100" y="1236" width="1240" height="300" rx="40"/>
          <g transform="translate(150 1290) scale(5)" class="ico">${ICON.door.replace(/<\/?svg[^>]*>/g, "")}</g>
          <g transform="translate(290 1290) scale(5)" class="ico">${ICON.cup.replace(/<\/?svg[^>]*>/g, "")}</g>
          <text x="440" y="1372">Entré &amp; försäljning</text>
          <text x="440" y="1460" class="sub">Fika, lunch &amp; smått</text>
        </g>
      </svg>
      <figcaption>
        <span class="cap-ent big">${ICON.door}<span><b>Entré &amp; försäljning</b> nere till vänster – där du kommer in</span></span>
        <span class="cap"><span class="plan p2">Plan 2</span> vänstra änden</span>
        <span class="cap"><span class="plan p1">Plan 1</span> högra änden</span>
        <span class="cap"><span class="rest-chip">Vilozon</span> mitten – avbytare, ledare &amp; ispersonal</span>
        <span class="cap"><span class="bench-chip">Bås</span> bortre långsidan, speaker i mitten</span>
        <span class="cap"><span class="water-chip">${ICON.drop}Vattenflaskor</span> sliprummet mitt på vänstra kortsidan, under matchklockan</span>
        <span class="cap"><span class="contest-chip">${ICON.trophy}Trekamp</span> bortglömda gången, övre vänstra hörnet</span>
        <span class="cap"><span class="contest-chip">${ICON.trophy}Tävlingar</span> <span class="wc-chip">WC</span> längst bort till höger, bortanför läktaren vid publiktoaletterna</span>
        <span class="cap"><span class="zone-chip">Spelar- &amp; ledarområde</span> avspärrat bakom båsen, från där rinkens kurva slutar bort till Hyllan</span>
        <span class="cap"><span class="shelf-chip">Hyllan</span> högra kortsidan – endast ledare</span>
      </figcaption>
    </figure>`;
  }
  function rinkMapLeader() {
    // Rinken sedd uppifrån. Plan 1 = vänstra änden, Plan 2 = högra änden (fram till sargen strax innanför blå linjen).
    // Mittzonen är vilozon för avbytare, ledare och ispersonal.
    const circle = (x, y) => `<circle cx="${x}" cy="${y}" r="150" class="rl"/><circle cx="${x}" cy="${y}" r="13" class="rd"/>
      <path d="M${x - 55} ${y - 22}h40v-40M${x + 55} ${y - 22}h-40v-40M${x - 55} ${y + 22}h40v40M${x + 55} ${y + 22}h-40v40" class="rl thin"/>`;
    return `<figure class="rink-map card">
      <svg viewBox="-200 0 2440 1490" role="img" aria-label="Karta över isen: Hyllan (ledarfika, endast ledare) längs hela vänstra kortsidan bakom Plan 1. Plan 1 i vänstra änden och Plan 2 i högra änden, fram till sargen strax innanför de blå linjerna. Mittzonen är vilozon för avbytare, ledare och ispersonal. Spelarbås på nedre långsidan med speakerbås i mitten vid röda linjen. Entré och försäljning uppe till höger. Påfyllning av vattenflaskor i sliprummet mitt på högra kortsidan, under matchklockan. Trekamp i bortglömda gången i nedre högra hörnet. Tävlingar och publiktoaletter uppe till vänster, bortanför läktaren. Bakom båsen, från där rinkens kurva slutar bort till Hyllan, är ett avspärrat spelar- och ledarområde.">
        <defs><pattern id="hatch" width="28" height="28" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><rect width="28" height="28" fill="#e9ecf0"/><rect width="10" height="28" fill="#dde2e8"/></pattern><clipPath id="rinkclip"><rect x="100" y="200" width="2000" height="1020" rx="260"/></clipPath></defs>
        <g class="contest wide">
          <rect x="30" y="34" width="620" height="130" rx="30"/>
          <g transform="translate(66 69) scale(2.5)" class="ico">${ICON.trophy.replace(/<\/?svg[^>]*>/g, "")}</g>
          <text x="400" y="99">TÄVLINGAR</text>
          <rect x="-180" y="34" width="180" height="130" rx="30" class="wc"/>
          <text x="-90" y="99" class="wct">WC</text>
        </g>
        <g class="shelf">
          <rect x="-180" y="200" width="200" height="1020" rx="28"/>
          <g transform="translate(-122 268) scale(3.6)" class="ico">${ICON.cup.replace(/<\/?svg[^>]*>/g, "")}</g>
          <text transform="translate(-80 680) rotate(-90)">HYLLAN</text>
          <text transform="translate(-80 1040) rotate(-90)" class="sm">LEDARE</text>
        </g>
        <g class="water">
          <rect x="2116" y="445" width="98" height="540" rx="24"/>
          <g transform="translate(2135 463) scale(2.5)" class="ico">${ICON.drop.replace(/<\/?svg[^>]*>/g, "")}</g>
          <text transform="translate(2165 754) rotate(90)">VATTENFLASKOR</text>
        </g>
        <g class="entrance">
          <path d="M1990 150 L2060 200" class="arrow"/>
          <rect x="1350" y="18" width="830" height="124" rx="32"/>
          <g transform="translate(1392 49) scale(2.6)" class="ico">${ICON.door.replace(/<\/?svg[^>]*>/g, "")}</g>
          <g transform="translate(1470 49) scale(2.6)" class="ico">${ICON.food.replace(/<\/?svg[^>]*>/g, "")}</g>
          <text x="1555" y="102">Entré &amp; försäljning</text>
        </g>
        <g clip-path="url(#rinkclip)">
          <rect x="100" y="200" width="2000" height="1020" fill="#fff"/>
          <rect x="806" y="200" width="588" height="1020" fill="url(#hatch)"/>
          <rect x="100" y="200" width="706" height="1020" class="half p1"/>
          <rect x="1394" y="200" width="706" height="1020" class="half p2"/>
          <line x1="265" y1="200" x2="265" y2="1220" class="rl thin"/>
          <line x1="1935" y1="200" x2="1935" y2="1220" class="rl thin"/>
          <path d="M265 650 a65 65 0 0 1 0 130" class="crease"/>
          <path d="M1935 650 a65 65 0 0 0 0 130" class="crease"/>
          <rect x="820" y="200" width="18" height="1020" class="blue"/>
          <rect x="1362" y="200" width="18" height="1020" class="blue"/>
          <rect x="1088" y="200" width="24" height="1020" class="red"/>
          ${circle(465, 470)}${circle(465, 960)}${circle(1735, 470)}${circle(1735, 960)}
          <circle cx="905" cy="470" r="14" class="rd"/><circle cx="905" cy="960" r="14" class="rd"/>
          <circle cx="1295" cy="470" r="14" class="rd"/><circle cx="1295" cy="960" r="14" class="rd"/>
          <circle cx="1100" cy="715" r="165" fill="#fff" class="rl"/>
          <image href="assets/logo.png" x="985" y="611" width="230" height="208"/>
          <rect x="790" y="200" width="16" height="1020" class="divider"/>
          <rect x="1394" y="200" width="16" height="1020" class="divider"/>
          <g class="rest-label"><rect x="880" y="255" width="440" height="96" rx="48"/><text x="1100" y="322">VILOZON</text></g>
          <g class="plan-label p1"><rect x="350" y="640" width="360" height="150" rx="75"/><text x="530" y="745">PLAN 1</text></g>
          <g class="plan-label p2"><rect x="1490" y="640" width="360" height="150" rx="75"/><text x="1670" y="745">PLAN 2</text></g>
        </g>
        <rect x="100" y="200" width="2000" height="1020" rx="260" class="boards"/>
        <g class="zone">
          <rect x="-80" y="1220" width="1920" height="240" class="zone-bg"/>
          <path d="M1840 1220 V1460 H-80 V1220" class="barrier-bg"/><path d="M1840 1220 V1460 H-80 V1220" class="barrier"/>
          <text x="1100" y="1420">SPELAR- &amp; LEDAROMRÅDE</text>
        </g>
        <g class="contest">
          <rect x="2116" y="1000" width="98" height="480" rx="24"/>
          <g transform="translate(2135 1018) scale(2.5)" class="ico">${ICON.trophy.replace(/<\/?svg[^>]*>/g, "")}</g>
          <text transform="translate(2165 1265) rotate(90)">TREKAMP</text>
        </g>
        <g class="benches">
          <rect x="590" y="1236" width="370" height="104" rx="16" class="bench"/>
          <text x="775" y="1306">BÅS</text>
          <rect x="1240" y="1236" width="370" height="104" rx="16" class="bench"/>
          <text x="1425" y="1306">BÅS</text>
          <rect x="975" y="1236" width="250" height="118" rx="16" class="speaker"/>
          <text x="1100" y="1310" class="spk">SPEAKER</text>
        </g>
      </svg>
      <figcaption>
        <span class="cap"><span class="plan p1">Plan 1</span> vänstra änden</span>
        <span class="cap"><span class="plan p2">Plan 2</span> högra änden</span>
        <span class="cap"><span class="rest-chip">Vilozon</span> mitten – avbytare, ledare &amp; ispersonal</span>
        <span class="cap"><span class="bench-chip">Bås</span> nedre långsidan, speaker i mitten</span>
        <span class="cap"><span class="shelf-chip">Hyllan</span> längs vänstra kortsidan – ledarfika, endast ledare</span>
        <span class="cap"><span class="water-chip">${ICON.drop}Vattenflaskor</span> sliprummet mitt på högra kortsidan, under matchklockan</span>
        <span class="cap"><span class="contest-chip">${ICON.trophy}Trekamp</span> bortglömda gången, nedre högra hörnet</span>
        <span class="cap"><span class="contest-chip">${ICON.trophy}Tävlingar</span> <span class="wc-chip">WC</span> uppe till vänster, bortanför läktaren vid publiktoaletterna</span>
        <span class="cap"><span class="zone-chip">Spelar- &amp; ledarområde</span> avspärrat bakom båsen, från där rinkens kurva slutar bort till Hyllan</span>
        <span class="cap-ent">${ICON.door} Entré &amp; försäljning uppe till höger</span>
      </figcaption>
    </figure>`;
  }

  // ---------- pushnotiser ----------
  // Prenumerationen skickas till cupens notistjänst (Cloudflare Worker). På iPhone krävs att appen
  // är tillagd på hemskärmen (iOS 16.4+); på Android och dator fungerar det direkt i webbläsaren.
  const PUSH = C.push || null;
  // iOS-version och webbläsare – instruktionerna för hemskärmen skiljer sig: iOS 27+ (menyikonen med tre
  // streck i adressfältet), iOS 26 (•••-knappen) och tidigare versioner (Dela-knappen i verktygsfältet). Safari 26 rapporterar
  // iOS-versionen som 18_6 i "OS"-delen men rätt version i "Version/26", därför tas det högsta värdet.
  function iosInfo() {
    const ua = navigator.userAgent;
    const ios = /iphone|ipad|ipod/i.test(ua) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
    const other = /CriOS|FxiOS|EdgiOS|OPiOS|GSA\//.test(ua); // Chrome, Firefox, Edge, Opera, Google-appen
    const v = (m) => (m ? +m[1] + (+(m[2] || 0)) / 100 : 0);
    const ver = Math.max(other ? 0 : v(ua.match(/Version\/(\d+)(?:\.(\d+))?/)), v(ua.match(/OS (\d+)_(\d+)/)));
    const ipad = /ipad/i.test(ua) || /Macintosh/.test(ua);
    return { ios, safari: ios && !other, other: ios && other, ver, ipad, modern: ver >= 26, v27: ver >= 27, canInstall: !other || ver >= 16.04 };
  }
  const pushEnv = () => {
    const ua = navigator.userAgent;
    const ios = /iphone|ipad|ipod/i.test(ua) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
    const standalone = window.matchMedia("(display-mode: standalone)").matches || window.navigator.standalone === true;
    const supported = !!(PUSH && "serviceWorker" in navigator && "PushManager" in window && "Notification" in window && location.protocol === "https:");
    return { ios, standalone, supported };
  };
  const pushState = { sub: null, checked: false, busy: false, error: "" };
  const urlB64 = (s) => { const b = atob((s + "===".slice((s.length + 3) % 4)).replace(/-/g, "+").replace(/_/g, "/")); return Uint8Array.from(b, (c) => c.charCodeAt(0)); };
  const pushPost = (path, body) => fetch(PUSH.url + path, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) })
    .then((r) => { if (!r.ok) throw new Error("Notistjänsten svarade " + r.status); return r.json(); });
  // navigator.serviceWorker.ready väntar för evigt om service workern inte går att registrera.
  const swReady = () => Promise.race([navigator.serviceWorker.ready, new Promise((_, no) => setTimeout(() => no(new Error("Appen är inte färdigladdad – ladda om sidan och försök igen.")), 8000))]);
  async function pushCheck() {
    if (!pushEnv().supported) { pushState.checked = true; return; }
    try {
      const reg = await swReady();
      pushState.sub = await reg.pushManager.getSubscription();
      // Håll prenumerationen färsk hos tjänsten (den sparas i 120 dagar).
      if (pushState.sub && Notification.permission === "granted") pushSync();
    } catch (e) {}
    pushState.checked = true;
  }
  async function pushOn() {
    const perm = await Notification.requestPermission();
    if (perm !== "granted") throw new Error(perm === "denied" ? "Notiser är blockerade. Tillåt dem i telefonens inställningar för appen." : "Du behöver trycka Tillåt för att få notiser.");
    const reg = await swReady();
    let sub = await reg.pushManager.getSubscription();
    if (!sub) sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: urlB64(PUSH.vapid) });
    await pushPost("/subscribe", { subscription: sub.toJSON(), teams: getFavs() });
    pushState.sub = sub;
    workFollow();
  }
  // Talar om för notistjänsten vilka lag telefonen följer (lunchnotiser går bara för de lagen).
  function pushSync() {
    if (PUSH && pushState.sub && window.Notification && Notification.permission === "granted")
      pushPost("/subscribe", { subscription: pushState.sub.toJSON(), teams: getFavs() }).catch(() => {});
  }
  // Anonym användarstatistik (se tools/push-worker.js /hit): ett slumpat id per enhet, högst en signal per dygn
  // – eller när något ändras (öppnad från hemskärmen, andra lag följs). Inga personuppgifter.
  const newId = () => { const a = new Uint8Array(12); crypto.getRandomValues(a); return Array.from(a, (x) => x.toString(36).padStart(2, "0")).join("").slice(0, 20); };
  const osCode = () => { const ua = navigator.userAgent; return /iPhone|iPad|iPod/.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1) ? "i" : /Android/.test(ua) ? "a" : "d"; };
  function trackUsage() {
    try {
      if (!PUSH || new URLSearchParams(location.search).has("now") || !/\.github\.io$/.test(location.hostname)) return;
      let id = localStorage.getItem("thhcup.uid");
      if (!id) { id = newId(); localStorage.setItem("thhcup.uid", id); }
      const os = osCode();
      const standalone = window.matchMedia("(display-mode: standalone)").matches || navigator.standalone === true;
      const teams = getFavs().slice().sort(), day = new Date().toISOString().slice(0, 10);
      const sig = [day, standalone ? 1 : 0, os, teams.join(",")].join("|");
      if (localStorage.getItem("thhcup.hitSig") === sig) return;
      pushPost("/hit", { id, standalone, os, teams }).then(() => localStorage.setItem("thhcup.hitSig", sig)).catch(() => {});
    } catch (e) {}
  }
  async function pushOff() {
    const sub = pushState.sub;
    if (sub) { await pushPost("/unsubscribe", { endpoint: sub.endpoint }).catch(() => {}); await sub.unsubscribe().catch(() => {}); }
    pushState.sub = null;
  }
  const lunchScope = () => { const f = getFavs();
    return f.length ? `<br>🏒 Matchnotis 10 min före varje match och 🍽️ lunchnotis för ${f.length > 1 ? "lagen" : "laget"} du följer: <b>${f.map((id) => esc(teamName(id))).join(", ")}</b>.`
      : "<br>🏒 Följ ditt lag med ★ för att få en notis 10 min före lagets matcher. Utan valt lag får du inga matchnotiser, och lunchnotiser för alla lag."; };
  function pushCard() {
    const env = pushEnv();
    if (!PUSH) return "";
    const work = onWork(); // på arbetsschemat handlar texten om de egna passen
    let inner;
    if (env.ios && !env.standalone) {
      inner = `<p style="margin:0">${work ? "Vill du få en notis om era pass ändras?" : "Vill du få en notis när schemat justeras eller när det händer något under dagen?"} På iPhone lägger du först till appen på hemskärmen. Öppna sedan appen därifrån så får du frågan om notiser.</p>
        <button class="btn" id="push-guide" style="margin-top:10px">Visa hur</button>`;
    } else if (!env.supported) {
      if (env.ios) inner = `<p style="margin:0">Notiser kräver iOS 16.4 eller senare. Uppdatera telefonen för att kunna slå på dem.</p>`;
      else return "";
    } else if (!pushState.checked) {
      inner = `<p class="muted" style="margin:0">Kontrollerar…</p>`;
    } else if (work && pushState.sub && Notification.permission === "granted") {
      inner = funk.workSync === "ok" ? `<p style="margin:0"><b>Notiser är på.</b> Du får en notis om era pass ändras. Den kommer några minuter efter ändringen.</p>`
        : funk.workSync === "err" ? `<p style="margin:0 0 10px">Notiserna för era pass kunde inte slås på.</p><button class="btn ghost" id="work-retry">Försök igen</button>`
        : `<p class="muted" style="margin:0">Slår på notiser för era pass…</p>`;
    } else if (pushState.sub && Notification.permission === "granted") {
      inner = `<p style="margin:0 0 10px"><b>Notiser är på.</b> Du får en notis när schemat justeras och vid viktiga meddelanden under cupdagen. ${lunchScope()}</p>
        <button class="btn ghost" id="push-off" ${pushState.busy ? "disabled" : ""}>Stäng av notiser</button>`;
    } else if (Notification.permission === "denied") {
      inner = `<p style="margin:0">Notiser är blockerade för appen. Tillåt dem i telefonens eller webbläsarens inställningar och ladda om sidan.</p>`;
    } else {
      inner = `<p style="margin:0 0 10px">${work ? "Få en notis i telefonen om era pass ändras. Du får också viktiga meddelanden under cupdagen." : `Få en notis direkt i telefonen inför ditt lags matcher, när det är dags för lunch, när schemat justeras och vid viktiga meddelanden under cupdagen. ${lunchScope()}`}</p>
        <button class="btn" id="push-on" ${pushState.busy ? "disabled" : ""}>${pushState.busy ? "Slår på…" : "🔔 Få notiser"}</button>`;
    }
    return `<section class="card info-card push-card" id="push-card"><h3>🔔 Notiser</h3>${inner}${pushState.error ? `<p class="funk-status err">${esc(pushState.error)}</p>` : ""}</section>`;
  }
  function bindPush() {
    const el = document.getElementById("push-card");
    if (!el) return;
    const redraw = () => { const cur = document.getElementById("push-card"); if (cur) { cur.outerHTML = pushCard(); bindPush(); } };
    if (!pushState.checked && pushEnv().supported) { pushCheck().then(redraw); return; }
    const act = (fn) => async () => {
      pushState.busy = true; pushState.error = ""; redraw();
      try { await fn(); } catch (e) { pushState.error = e.message || "Det gick inte att slå på notiser."; }
      pushState.busy = false; redraw();
    };
    const how = document.getElementById("push-guide"); if (how) how.addEventListener("click", () => showInstall(true));
    const again = document.getElementById("work-retry"); if (again) again.addEventListener("click", () => { workFollow(); redraw(); });
    const on = document.getElementById("push-on"); if (on) on.addEventListener("click", act(pushOn));
    const off = document.getElementById("push-off"); if (off) off.addEventListener("click", act(pushOff));
  }

  // ---------- views ----------
  function viewHome() {
    const st = dayStatus();
    const favs = getFavs();
    let top = "";

    if (st.phase === "before" || st.phase === "morning") {
      top = `<div class="countdown" id="countdown" aria-live="polite"></div>`;
    } else if (st.phase === "after") {
      top = `<p><strong>Tack för en fantastisk cup!</strong> Vi ses nästa år 🏒</p>`;
    }

    let nowNext = "";
    if (st.phase === "live" || st.phase === "morning") {
      const cur = C.schedule.find((e) => e.type !== "lunch" && slotState(e, st.min) === "now");
      const next = rounds.find((r) => toMin(r.start) > st.min);
      nowNext = `<section class="grid grid-2 nownext">
        <div class="card"><h3>${cur ? '<span class="live">Pågår</span>' : "Just nu"}</h3>${
          !cur ? `<p class="muted">Ingen match just nu.</p>` :
          cur.type === "round" ? roundCard(cur, `<span>${cur.start}–${cur.end}</span>`) :
          cur.type === "puck" ? `<div class="event puck">${ICON.puck} Puckkastning ${cur.start}–${cur.end}</div>` :
          `<div class="event resurface">${ICON.ice} Spolning ${cur.start}–${cur.end}</div>`}
        </div>
        <div class="card"><h3>Nästa</h3>${next ? roundCard(next, `<span>${next.start}–${next.end}</span>`) : `<p class="muted">Inga fler matcher idag.</p>`}</div>
      </section>`;
    }

    const editor = `<div class="card fav-editor">
        <p style="margin:0 0 12px;font-weight:600">Tryck på ★ för att följa eller sluta följa ett lag. Du kan följa flera.</p>
        <div class="grid grid-2">${clubList().map(({ club, ids }) => ids.map((id) => `<button type="button" class="team-item pick-row${isFav(id) ? " on" : ""}" data-fav="${id}" aria-pressed="${isFav(id)}">${avatar(id)}
          <span class="name">${esc(club)}<small>${esc(team(id).team)} · ${esc(C.groups[team(id).group].short)}</small></span>
          <span class="star ${isFav(id) ? "on" : ""}" aria-hidden="true">${ICON.star}</span></button>`).join("")).join("")}</div>
        <p style="margin:14px 0 0;text-align:right"><button class="btn" id="fav-done">Klar</button></p>
      </div>`;

    const favBlock = state.editFavs ? editor : favs.length
      ? `<div class="grid ${favs.length > 1 ? "grid-2" : ""}">${favs.map((id) => {
          const nextG = gamesFor(id).find((g) => evEnd(g.round) > st.min);
          return `<a class="card team-item" href="#lag/${id}" style="padding:14px">${avatar(id)}<span class="name">${esc(teamName(id))}
            <small>${nextG ? `${toMin(nextG.round.start) <= st.min ? "Spelar nu" : "Nästa match"} ${nextG.round.start} · Plan ${nextG.plan} mot ${esc(teamName(nextG.home === id ? nextG.away : nextG.home))}` : "Alla matcher spelade"}</small>
            <small>Omklädningsrum: ${esc(lockerText(team(id).club) || "meddelas senare")}</small></span>
            <span class="tag ${team(id).group}">${C.groups[team(id).group].short}</span></a>`;
        }).join("")}</div>`
      : `<div class="card" style="padding:16px">
          <label for="pick" style="font-weight:700;display:block;margin-bottom:8px">Välj ditt lag</label>
          <select id="pick" class="select"><option value="">— Välj lag —</option>${
            Object.keys(C.groups).map((g) => `<optgroup label="${esc(C.groups[g].name)}">${
              Object.keys(C.teams).filter((id) => team(id).group === g).map((id) => `<option value="${id}">${esc(teamName(id))}</option>`).join("")
            }</optgroup>`).join("")}</select>
          <p class="muted" style="margin:8px 0 0;font-size:13.5px">Ditt lag sparas på den här enheten och markeras i schemat.</p>
        </div>`;

    app.innerHTML = `<div class="stack">
      <section class="hero">
        <svg class="sticks l" viewBox="0 0 200 200" aria-hidden="true"><path d="M40 10 L120 150 Q128 166 146 166 L190 166"/><path d="M160 10 L80 150 Q72 166 54 166 L10 166"/></svg>
        <svg class="sticks r" viewBox="0 0 200 200" aria-hidden="true"><path d="M40 10 L120 150 Q128 166 146 166 L190 166"/><path d="M160 10 L80 150 Q72 166 54 166 L10 166"/></svg>
        <div class="hero-ice" aria-hidden="true"><div>
          <svg viewBox="0 0 1000 120" preserveAspectRatio="none">
            <rect x="0" y="0" width="1000" height="120" fill="none"/>
            <rect x="330" y="0" width="12" height="120" fill="#1f5fbf" opacity=".75"/>
            <rect x="658" y="0" width="12" height="120" fill="#1f5fbf" opacity=".75"/>
            <rect x="495" y="0" width="10" height="120" fill="#c8102e" opacity=".8"/>
            <ellipse cx="500" cy="70" rx="90" ry="44" fill="none" stroke="#1f5fbf" stroke-width="3" opacity=".7"/>
            <circle cx="500" cy="70" r="7" fill="#1f5fbf" opacity=".8"/>
            <circle cx="200" cy="80" r="6" fill="#c8102e" opacity=".7"/>
            <circle cx="800" cy="80" r="6" fill="#c8102e" opacity=".7"/>
          </svg></div></div>
        <div class="hero-logo"><img src="assets/logo.png" alt="Tyresö Hanviken Hockey"></div>
        <div>
          <div class="date">Lördag 9 januari 2027</div>
          <h1>THH Team 16 <em>Cup</em></h1>
          <p>${esc(C.venue.name)}, Tyresö · första nedsläpp kl ${C.schedule[0].start}</p>
          ${top}
        </div>
      </section>
      ${puckBanner(false)}
      ${nowNext}
      <section>
        <h2 class="section-title">${favs.length || state.editFavs ? "Mina lag" : "Följ ditt lag"}${favs.length && !state.editFavs ? `<small><button class="linkbtn" id="fav-edit">Ändra</button></small>` : ""}</h2>
        ${favBlock}
      </section>
      <a class="card cta ask-cta" href="#fraga" style="text-decoration:none"><div><h3 class="ask-h">${SPARKLE} Tyra</h3><p class="muted" style="margin:4px 0 0">När spelar ni? Var är lunchen? Vilket rum? Tyra svarar direkt på frågor om cupen.</p></div><span class="btn">Öppna</span></a>
      <section class="stats">
        <div class="card stat"><b>${Object.keys(C.teams).length}</b><span>lag</span></div>
        <div class="card stat"><b>${allGames.length}</b><span>matcher</span></div>
        <div class="card stat"><b>${rounds.length}</b><span>omgångar</span></div>
        <div class="card stat"><b>2</b><span>planer</span></div>
      </section>
      <section class="grid grid-2">
        <a class="card cta" href="#schema" style="text-decoration:none"><div><h3>Spelschema</h3><p class="muted" style="margin:4px 0 0">Alla matcher, spolningar och luncher</p></div><span class="btn">Visa schema</span></a>
        <div class="card cta"><div><h3>${ICON.pin} ${esc(C.venue.name)}</h3><p class="muted" style="margin:4px 0 0">${esc(C.venue.address)} · gratis parkering</p></div>
          <div class="btn-row">${mapButtons(C.venue)}</div></div>
      </section>
      <a class="card cta" href="#info" style="text-decoration:none"><div><h3>Bra att veta</h3><p class="muted" style="margin:4px 0 0">Samling 08:00, ledargenomgång 08:15, omklädningsrum, mat &amp; kontakt</p></div><span class="btn ghost">Info →</span></a>
      ${pushCard()}
    </div>`;

    const pick = document.getElementById("pick");
    if (pick) pick.addEventListener("change", () => { if (pick.value) { toggleFav(pick.value); render(); } });
    const edit = document.getElementById("fav-edit");
    if (edit) edit.addEventListener("click", () => { state.editFavs = true; render(); });
    const done = document.getElementById("fav-done");
    if (done) done.addEventListener("click", () => { state.editFavs = false; render(); });
    bindStars();
    tickCountdown();
    bindPush();
  }

  function tickCountdown() {
    const el = document.getElementById("countdown");
    if (!el) return;
    let diff = Math.max(0, cupStart() - now());
    const d = Math.floor(diff / 864e5); diff -= d * 864e5;
    const h = Math.floor(diff / 36e5); diff -= h * 36e5;
    const m = Math.floor(diff / 6e4); diff -= m * 6e4;
    const s = Math.floor(diff / 1e3);
    const box = (v, l) => `<div><b>${String(v).padStart(2, "0")}</b><span>${l}</span></div>`;
    el.innerHTML = box(d, "dagar") + box(h, "tim") + box(m, "min") + box(s, "sek");
  }

  function viewSchedule() {
    const st = dayStatus();
    const favs = getFavs();
    const f = state.filter;
    const teamMatch = (t) => f === "all" || (f === "mine" ? favs.includes(t) : team(t).group === f);
    const gameMatch = (g) => teamMatch(g[2]) || teamMatch(g[3]);

    const chips = [["all", "Alla"]]
      .concat(favs.length ? [["mine", "★ Mina lag"]] : [])
      .concat(Object.keys(C.groups).map((g) => [g, C.groups[g].name]));

    let html = "";
    let shown = 0;
    const attrs = (e) => `data-s="${toMin(e.start)}" data-e="${evEnd(e)}"`;
    for (const e of C.schedule) {
      if (e.type === "round") {
        const games = e.games.filter(gameMatch);
        if (!games.length) continue;
        shown++;
        const len = C.groups[e.games[0][1]].length;
        html += `<div class="slot round-slot" id="r${e.no}" ${attrs(e)}><div class="slot-time">${origTime(e)}<b>${e.start}</b><small>${e.end}</small></div>
          <div class="card round ${roundGroupClass(games)}"><div class="round-head"><span>Omgång ${e.no} · ${len}</span><span class="pill"></span></div>
          <div class="games">${games.map((g) => gameCard({ round: e, plan: g[0], group: g[1], home: g[2], away: g[3] })).join("")}</div></div></div>`;
      } else if (e.type === "resurface") {
        if (f !== "all") continue;
        html += `<div class="slot" ${attrs(e)}><div class="slot-time"><b>${e.start}</b></div><div class="event resurface">${ICON.ice} Spolning · ${dur(e)} min<span class="pill"></span></div></div>`;
      } else if (e.type === "puck") {
        html += `<div class="slot" ${attrs(e)}><div class="slot-time">${origTime(e)}<b>${e.start}</b><small>${e.end}</small></div>
          <div class="event puck">${ICON.puck}<div><b>Puckkastning · ${dur(e)} min</b><div>${esc(C.puckThrow.reminder)}! 🏒</div><div class="muted">${esc(C.puckThrow.whereShort)}</div></div><span class="pill"></span></div></div>`;
      } else if (e.type === "lunch") {
        const l = lunchEvent(e, teamMatch);
        if (l) html += `<div class="slot lunch-slot" ${attrs(e)}><div class="slot-time"><b>${e.start}</b></div>${l}</div>`;
      }
    }

    app.innerHTML = `<h2 class="section-title">Spelschema <small>${shown} omgångar</small></h2>
      ${rinkMap()}
      ${puckBanner(true)}
      <div class="chips no-print" role="toolbar" aria-label="Filtrera">${chips.map(([k, l]) =>
        `<button class="chip" data-filter="${k}" aria-pressed="${f === k}">${C.groups[k] ? `<span class="dot ${k}"></span>` : ""}${esc(l)}</button>`).join("")}</div>
      ${delay.min ? `<div class="delay-note">⏱ Schemat ligger <b>${delayText(delay.min)}</b> – tiderna nedan är justerade (överstruken = ursprunglig tid).</div>` : ""}
      <p class="muted" style="margin:0 0 14px;font-size:14px">${C.rules.join(" · ")}</p>
      <p class="side-legend">${sideChip(true)} mot entré &amp; försäljning ${sideChip(false)} mot spelarbåsen</p>
      ${C.jerseys ? `<a class="card jersey-link no-print" href="#trojor">${shirtSvg("Röd")}${shirtSvg("Vit")}<span><b>Tröjfärger</b><small>Tröjan står vid varje lag i schemat. ${jerseyChanges().length} lag byter tröja under dagen – se tröjplanen</small></span><span class="go">›</span></a>` : ""}
      <div class="timeline" id="timeline">${html || `<div class="card empty">Inga matcher matchar filtret.</div>`}</div>
      <button class="jump-now no-print" id="jump-now" hidden>${ICON.target} Till aktuell omgång</button>
      <p class="no-print" style="text-align:center"><button class="btn ghost" onclick="window.print()">${ICON.print} Skriv ut</button></p>`;

    app.querySelectorAll("[data-filter]").forEach((b) => b.addEventListener("click", () => { state.filter = b.dataset.filter; viewSchedule(); }));
    bindRink();
    document.getElementById("jump-now").addEventListener("click", () => scrollToCurrent(true));

    applyLive();
    if (!viewSchedule.scrolled) {
      viewSchedule.scrolled = true;
      scrollToCurrent(false);
    }
  }

  // Markerar spelade omgångar (grå), pågående och nästa – körs om ofta utan att bygga om sidan.
  function applyLive() {
    const tl = document.getElementById("timeline");
    if (!tl) return;
    const st = dayStatus();
    const slots = [...tl.querySelectorAll(".slot[data-s]")];
    let nextMarked = false;
    for (const el of slots) {
      const s = +el.dataset.s, e = +el.dataset.e;
      let cls = "";
      if (st.phase === "after") cls = "past";
      else if (st.phase === "live") {
        if (st.min >= s && st.min < e) cls = "now";
        else if (st.min >= e) cls = "past";
      }
      if (!cls && !nextMarked && (st.phase === "live" || st.phase === "morning") && el.classList.contains("round-slot")) { cls = "next"; nextMarked = true; }
      if (el.classList.contains("lunch-slot") && cls === "now") cls = "";
      el.classList.toggle("now", cls === "now");
      el.classList.toggle("past", cls === "past");
      el.classList.toggle("next", cls === "next");
      const pill = el.querySelector(".pill");
      if (pill) {
        pill.className = "pill" + (cls === "now" ? " live" : cls === "next" ? " nextpill" : cls === "past" ? " done" : "");
        pill.textContent = cls === "now" ? "Pågår" : cls === "next" ? "Nästa" : cls === "past" ? "Spelad" : "";
        if (cls === "past" && !el.classList.contains("round-slot")) pill.textContent = "Klar";
      }
    }
    const jump = document.getElementById("jump-now");
    if (jump) jump.hidden = !(st.phase === "live" || st.phase === "morning");
  }

  function scrollToCurrent(smooth) {
    const st = dayStatus();
    if (!(st.phase === "live" || st.phase === "morning")) return;
    const tl = document.getElementById("timeline");
    if (!tl) return;
    const target = tl.querySelector(".slot.now:not(.lunch-slot)") || tl.querySelector(".slot.next") || tl.querySelector(".slot:not(.past)");
    if (target) target.scrollIntoView({ block: "start", behavior: smooth ? "smooth" : "auto" });
  }

  function bindStars() {
    app.querySelectorAll("[data-fav]").forEach((b) => b.addEventListener("click", (ev) => { ev.preventDefault(); toggleFav(b.dataset.fav); render(); }));
  }

  function clubList() {
    const clubs = {};
    for (const id of Object.keys(C.teams)) (clubs[team(id).club] = clubs[team(id).club] || []).push(id);
    return Object.keys(clubs)
      .sort((x, y) => (x === "THH" ? -1 : y === "THH" ? 1 : x.localeCompare(y, "sv")))
      .map((club) => ({ club, ids: clubs[club].sort((x, y) => team(x).team.localeCompare(team(y).team, "sv")) }));
  }

  function viewClubs() {
    const list = clubList();
    app.innerHTML = `<h2 class="section-title">Klubbar <small>${list.length} klubbar · ${Object.keys(C.teams).length} lag</small></h2>
      <p class="muted" style="margin:-6px 0 14px;font-size:14px">Tryck på ett lag för att se dess matcher, eller på ★ för att följa laget.</p>
      <div class="grid grid-3 clubs">${list.map(({ club, ids }) => {
        const n = ids.length;
        const games = ids.reduce((s, id) => s + gamesFor(id).length, 0);
        return `<div class="card club-card">
          <div class="club-head">${avatar(ids[0]).replace('class="av', 'class="av big')}
            <div><h3>${esc(club === "THH" ? "Tyresö Hanviken Hockey" : club)}</h3>
            <div class="club-count"><b>${n}</b> lag${(C.clubPlayers || {})[club] ? ` · <b>${C.clubPlayers[club]}</b> spelare` : ""} · ${games} matcher</div></div></div>
          ${lockerBadge(club, true)}
          <div class="team-list">${ids.map((id) => `<div class="team-item">
            <a class="name" href="#lag/${id}" style="text-decoration:none">${esc(team(id).team)}<small>${gamesFor(id).length} matcher</small></a>
            ${lunchFor(id) ? `<span class="lunch-chip" title="Lunch">${ICON.food}<span class="lc-word">Lunch </span>${lunchFor(id).start}</span>` : ""}
            <span class="tag ${team(id).group}">${esc(C.groups[team(id).group].short)}</span>
            <button class="star ${isFav(id) ? "on" : ""}" data-fav="${id}" aria-label="Följ ${esc(teamName(id))}" aria-pressed="${isFav(id)}">${ICON.star}</button></div>`).join("")}</div>
        </div>`;
      }).join("")}</div>`;
    bindStars();
  }

  // "Alla möter alla" stämmer inte för en grupp med fler lag än det finns matcher till (t.ex. 7 lag, max 5 matcher).
  const typicalGames = (ids) => { const c = {}; ids.forEach((id) => { const n = gamesFor(id).length; c[n] = (c[n] || 0) + 1; });
    return +Object.keys(c).sort((a, b) => c[b] - c[a] || b - a)[0]; };
  const gamesPerTeam = (ids) => { const n = typicalGames(ids), other = ids.filter((id) => gamesFor(id).length !== n);
    return `${n} matcher per lag${other.length ? ` (${other.map((id) => `${teamName(id)} spelar ${gamesFor(id).length}`).join(", ")})` : ""}`; };
  function groupFormat() {
    const parts = Object.keys(C.groups).map((g) => {
      const ids = Object.keys(C.teams).filter((id) => team(id).group === g), n = allGames.filter((x) => x.group === g).length;
      if (n === ids.length * (ids.length - 1) / 2) return null;
      return `${C.groups[g].short} (${ids.length} lag): ${gamesPerTeam(ids)}`;
    }).filter(Boolean);
    return parts.length ? `Alla möter alla i sin grupp, utom ${parts.join("; ")}` : "Alla möter alla i sin grupp";
  }
  function viewGroups() {
    app.innerHTML = `<h2 class="section-title">Gruppindelning</h2>
      <div class="grid grid-3">${Object.keys(C.groups).map((g) => {
        const ids = Object.keys(C.teams).filter((id) => team(id).group === g);
        const n = allGames.filter((x) => x.group === g).length;
        const fmt = n === ids.length * (ids.length - 1) / 2 ? "alla möter alla" : gamesPerTeam(ids);
        return `<div class="card group-card"><h3>${esc(C.groups[g].name)} <span class="tag ${g}">${g}</span></h3>
          <p class="muted" style="margin:-4px 0 12px;font-size:13.5px">${ids.length} lag · ${n} matcher · ${C.groups[g].length} · ${fmt}</p>
          <div class="team-list">${ids.map((id) => `<div class="team-item">${teamRow(id)}</div>`).join("")}</div></div>`;
      }).join("")}</div>`;
  }

  function viewTeam(id) {
    if (!team(id)) return viewClubs();
    const t = team(id);
    const st = dayStatus();
    const games = gamesFor(id);
    const lunch = lunchFor(id);
    const nextG = st.phase === "live" || st.phase === "morning" ? games.find((g) => evEnd(g.round) > st.min) : null;

    const items = games.map((g) => {
      const opp = g.home === id ? g.away : g.home;
      const j = jerseyFor(g.round.no, id);
      return { at: toMin(g.round.start), html:
      `<div class="card match${g === nextG ? " next" : ""}"><div class="when">${origTime(g.round)}<b>${g.round.start}</b><small>${g.round.end}</small></div>
        <div style="flex:1;min-width:0"><div class="meta">Omgång ${g.round.no} · <span class="plan p${g.plan}">Plan ${g.plan}</span>${j ? ` · ${jerseyChip(j)}` : ""}${g === nextG ? ' · <span class="live">Nästa</span>' : ""}</div>
        ${j && j.change ? `<div class="jersey-change">${shirtSvg(j.color)}<span>Byt till <b>${esc(j.color.toLowerCase())} tröja</b> inför den här matchen!</span></div>` : ""}
        <div style="display:flex;align-items:center;gap:10px;margin-top:6px"><span class="muted" style="font-size:13px">mot</span>${teamRow(opp, jerseyFor(g.round.no, opp))}</div>
        <a class="side-link" href="#match/${g.round.no}-${g.plan}">${ICON.pin}<span>${cap(sideText(g, id))}</span><b class="no-print">Karta ›</b></a></div></div>` };
    });
    if (lunch) items.push({ at: toMin(lunch.start) + 0.5, html:
      `<div class="event lunch">${ICON.food}<div><b>Lunch ${lunch.start}</b><div class="lunch-list">I föreningslokalen · ca 25 min · ${lunch.next ? `nästa match ${lunch.next}` : "klara för dagen efter lunchen"}</div></div></div>` });
    items.sort((a, b) => a.at - b.at);

    const opponents = [...new Set(games.map((g) => (g.home === id ? g.away : g.home)))];

    app.innerHTML = `<div class="stack">
      <a href="#klubbar" class="btn ghost no-print" style="padding:8px 14px">${ICON.back} Alla klubbar</a>
      <section class="card team-hero">
        ${avatar(id)}
        <div style="flex:1;min-width:200px"><h2>${esc(t.club)}</h2><div class="muted">${esc(t.team)} · ${esc(C.groups[t.group].name)}</div>
          ${jerseySummary(id) ? `<div class="jersey-plan">${ICON.shirt}<span>Matchtröja: ${jerseySummary(id)}</span></div>` : ""}</div>
        <div class="actions">${lockerBadge(t.club, true)}</div>
        <div class="actions">
          <button class="btn ${isFav(id) ? "gold" : ""}" data-fav="${id}">${ICON.star} ${isFav(id) ? "Följer" : "Följ laget"}</button>
          <button class="btn ghost" id="ics">${ICON.cal} Lägg till i kalendern</button>
          <small class="muted cal-note">Med påminnelse 30 min före varje match. Om schemat justeras under dagen visas de nya tiderna i appen – kalendern visar ursprungliga tider.</small>
        </div>
      </section>
      <section><h2 class="section-title">Matcher <small>${games.length} st · ${C.groups[t.group].length}</small></h2>
        <div class="grid">${items.map((i) => i.html).join("")}</div></section>
      <section><h2 class="section-title">Motståndare</h2>
        <div class="grid grid-3">${opponents.map((o) => `<div class="team-item">${teamRow(o)}</div>`).join("")}</div></section>
    </div>`;
    bindStars();
    document.getElementById("ics").addEventListener("click", () => downloadICS(id));
  }

  function jerseyChanges() {
    const out = [];
    for (const id of Object.keys(C.teams)) {
      const gs = gamesFor(id);
      gs.forEach((g, i) => {
        const j = jerseyFor(g.round.no, id);
        if (j && j.change) out.push({ id, g, to: j.color, from: jerseyFor(gs[i - 1].round.no, id).color });
      });
    }
    return out.sort((a, b) => toMin(a.g.round.start) - toMin(b.g.round.start));
  }

  function viewJerseys() {
    const favs = getFavs();
    const changes = jerseyChanges();
    const clubName = (club) => (club === "THH" ? "Tyresö Hanviken Hockey" : club);
    app.innerHTML = `<div class="stack">
      <h2 class="section-title">Tröjfärger</h2>
      <p class="muted" style="margin:-6px 0 0;font-size:14.5px">Tröjplanen är gjord så att två lag aldrig har samma färg i en match, och så att inget lag behöver byta tröja mer än en gång under dagen.${C.homeClub ? ` Som hemmalag spelar ${esc(C.homeClub)} i hemmaställ i alla matcher.` : ""} Ta med båda tröjorna!</p>

      <section class="card info-card"><h3>${ICON.shirt} Byten under dagen <small class="muted">${changes.length} lag</small></h3>
        ${changes.length ? `<div class="swap-list">${changes.map((c) => `<a class="swap-item${favs.includes(c.id) ? " mine" : ""}" href="#lag/${c.id}">
          <span class="swap-time"><b>${c.g.round.start}</b><small>Omg ${c.g.round.no}</small></span>
          ${avatar(c.id)}<span class="name">${esc(teamName(c.id))}<small>${esc(C.groups[team(c.id).group].short)}</small></span>
          <span class="swap-arrow">${jerseyChip({ color: c.from })}<span class="arr">→</span>${jerseyChip({ color: c.to })}</span></a>`).join("")}</div>`
          : `<p class="muted">Inga lag behöver byta tröja.</p>`}
      </section>

      ${Object.keys(C.groups).map((grp) => {
        const ids = Object.keys(C.teams).filter((id) => team(id).group === grp);
        return `<section class="card info-card"><h3><span class="tag ${grp}">${esc(C.groups[grp].short)}</span></h3>
          <div class="jplan">${ids.map((id) => {
            const gs = gamesFor(id);
            return `<a class="jplan-row${favs.includes(id) ? " mine" : ""}" href="#lag/${id}">
              <span class="jplan-team">${avatar(id)}<span class="name">${esc(teamName(id))}</span></span>
              <span class="jplan-seq">${gs.map((g) => { const j = jerseyFor(g.round.no, id); return j ? `<span class="jplan-cell${j.change ? " change" : ""}" title="Omgång ${g.round.no} ${g.round.start}: ${esc(j.color)}">${shirtSvg(j.color)}<small>${g.round.start}</small></span>` : ""; }).join("")}</span></a>`;
          }).join("")}</div></section>`;
      }).join("")}

      <section class="card info-card"><h3>${ICON.shirt} Klubbarnas färger</h3>
        <div class="locker-list">${clubList().map(({ club, ids }) => `<div class="team-item">${avatar(ids[0])}
          <span class="name">${esc(clubName(club))}</span>${(C.jerseys[club] || []).map((c) => jerseyChip({ color: c })).join("")}</div>`).join("")}</div>
        <p class="muted" style="margin:12px 0 0;font-size:13px">Färgerna är klubbarnas registrerade matchställ. Stämmer något inte? Kontakta ${esc(C.contact.name)}.</p>
      </section>
    </div>`;
  }

  // ---------- funktionärsdel (krypterad, se tools/funk.mjs) ----------
  const FUNK_KEY = "thhcup.funkKey";
  const funk = { data: null, error: "", busy: false, draft: null };
  const onFunk = () => /^#funk(\/|$)/.test(location.hash); // menyn (#funk) eller någon av undersidorna (#funk/lunch osv.)
  const ub64 = (s) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));
  const tb64 = (u8) => btoa(String.fromCharCode(...u8));
  async function funkFile() {
    const r = await fetch("funk.enc.json", { cache: "no-cache" });
    if (!r.ok) throw new Error("Hittar inte funktionärsdatan.");
    return r.json();
  }
  async function funkDecrypt(f, raw) {
    const key = await crypto.subtle.importKey("raw", raw, "AES-GCM", false, ["decrypt"]);
    return JSON.parse(new TextDecoder().decode(await crypto.subtle.decrypt({ name: "AES-GCM", iv: ub64(f.i) }, key, ub64(f.d))));
  }
  async function funkLogin(email, password, remember) {
    const enc = new TextEncoder();
    const f = await funkFile();
    const h = [...new Uint8Array(await crypto.subtle.digest("SHA-256", enc.encode(email.trim().toLowerCase())))].map((b) => b.toString(16).padStart(2, "0")).join("");
    const u = f.users.find((x) => x.h === h);
    if (!u) throw new Error("Fel e-post eller lösenord.");
    const base = await crypto.subtle.importKey("raw", enc.encode(password), "PBKDF2", false, ["deriveKey"]);
    const kek = await crypto.subtle.deriveKey({ name: "PBKDF2", salt: ub64(u.s), iterations: f.iter, hash: "SHA-256" }, base, { name: "AES-GCM", length: 256 }, false, ["decrypt"]);
    let raw;
    try { raw = new Uint8Array(await crypto.subtle.decrypt({ name: "AES-GCM", iv: ub64(u.i) }, kek, ub64(u.k))); }
    catch (e) { throw new Error("Fel e-post eller lösenord."); }
    funk.data = await funkDecrypt(f, raw);
    funk.raw = raw; funk.token = undefined; funk.lock = undefined;
    try { (remember ? localStorage : sessionStorage).setItem(FUNK_KEY, tb64(raw)); } catch (e) {}
  }
  function funkLogout() {
    funk.data = null; funk.raw = null; funk.draft = null; funk.token = undefined; funk.msgStatus = ""; funk.phones = undefined; funk.phonesAt = 0; funk.usage = undefined; funk.lock = undefined; setMsgSession(""); admLock(); funk.adm = undefined;
    try { localStorage.removeItem(FUNK_KEY); sessionStorage.removeItem(FUNK_KEY); } catch (e) {}
  }
  async function funkResume() {
    let k = null;
    try { k = sessionStorage.getItem(FUNK_KEY) || localStorage.getItem(FUNK_KEY); } catch (e) {}
    if (!k) return false;
    try { funk.data = await funkDecrypt(await funkFile(), ub64(k)); funk.raw = ub64(k); funk.token = undefined; return true; }
    catch (e) { funkLogout(); return false; }
  }

  // ---------- meddelanden under dagen ----------
  // Publiken läser messages.json (samma adress som appen). Utskick och tidsjustering kräver ett eget lösenord som
  // kontrolleras av notistjänsten (tools/push-worker.js, /msg/...), som också publicerar till GitHub. Innan ett
  // lösenord är valt publiceras direkt härifrån med GitHub-nyckeln i funk-token.enc.json.
  const MSG_HIDDEN = "thhcup.msgHidden";
  let messages = [];
  const clock = (iso) => { const d = new Date(iso); return isNaN(d) ? "" : d.toLocaleTimeString("sv-SE", { hour: "2-digit", minute: "2-digit" }); };
  const hiddenMsgs = () => { try { return JSON.parse(localStorage.getItem(MSG_HIDDEN)) || []; } catch (e) { return []; } };
  // Kategorier: info (📣), viktigt (⚠️) och puck (🏒 puckkastningen)
  const MSG_LEVELS = { info: { label: "Meddelande", ico: "📣", cls: "", push: "📣 THH Cup" }, viktigt: { label: "Viktigt", ico: "⚠️", cls: " urgent", push: "⚠️ Viktigt – THH Cup" },
    puck: { label: "Puckkastning", ico: "🏒", cls: " puck", push: "🏒 Puckkastning – THH Cup" } };
  // Exempeltext i skrivrutan per kategori
  const MSG_PH = {
    info: "T.ex. Glöm inte att ta med allt från omklädningsrummen innan ni går hem.",
    viktigt: "T.ex. Spelet på plan 2 är tillfälligt stoppat – mer information kommer.",
    puck: "T.ex. Puckkastningen börjar kl 15:13 – glöm inte att köpa puckar!",
  };
  const lvl = (m) => MSG_LEVELS[m.level] || MSG_LEVELS.info;
  const msgLabel = (m) => lvl(m).label;
  // Dela-knapp på varje meddelande: öppnar telefonens delningsmeny med texten och en länk till appen.
  // Länken ligger i själva texten, eftersom vissa appar annars bara tar med det ena. Utan delningsmeny kopieras texten.
  const MSG_SHARE_ICON = `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 15V3M8 7l4-4 4 4M6 11H5a1 1 0 0 0-1 1v8a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1v-8a1 1 0 0 0-1-1h-1"/></svg>`;
  const shareBtn = (head, text) => `<button type="button" class="msg-share" data-share="${esc(`${head}\n${text}`)}">${MSG_SHARE_ICON}<span>Dela</span></button>`;
  async function shareMsg(b) {
    const text = `${b.dataset.share}\n\nSchema och info: ${appUrl()}`;
    if (navigator.share) {
      try { await navigator.share({ text }); return; } catch (e) { if (e.name === "AbortError" || e.name === "InvalidStateError") return; }
    }
    try { await navigator.clipboard.writeText(text); b.querySelector("span").textContent = "Kopierad ✓"; }
    catch (e) { prompt("Kopiera meddelandet:", text); }
  }
  // Lunchruta i appen: från 5 min före till 20 min in i sittningen, för lagen man följer
  // (eller för alla i sittningen om man inte följer något lag). Följer tidsjusteringen.
  function lunchBanner() {
    const st = dayStatus();
    if (st.phase !== "live" && st.phase !== "morning") return "";
    const favs = getFavs();
    return C.schedule.filter((e) => e.type === "lunch").map((e) => {
      const start = toMin(e.start); if (st.min < start - 5 || st.min >= start + 20) return "";
      const ids = e.teams.map(([t]) => t), mine = ids.filter((id) => favs.includes(id));
      if (favs.length && !mine.length) return "";
      const show = mine.length ? mine : ids, names = show.map(teamName);
      const list = names.length > 1 ? names.slice(0, -1).join(", ") + " och " + names[names.length - 1] : names[0];
      const info = "i föreningslokalen (samma lokal som ledargenomgången). Kort om tid, ca 25 min – kom i tid!";
      return `<div class="msg lunch" role="status"><span class="lunch-logos" aria-hidden="true">${show.map(avatar).join("")}</span>
        <div class="msg-body"><a class="msg-link" href="#schema"><b>🍽️ Lunch kl ${e.start}${st.min < start ? ` · om ${start - st.min} min` : " · nu"}</b><div><strong>${esc(list)}</strong> – ${info}</div></a>${shareBtn(`🍽️ Lunch kl ${e.start} – ${C.name}`, `${list} – ${info}`)}</div></div>`;
    }).join("");
  }
  function renderMsgbar() {
    const el = document.getElementById("msgbar");
    if (!el) return;
    const hidden = hiddenMsgs();
    const list = messages.filter((m) => !hidden.includes(m.id)).slice(0, 3);
    const delayMsg = delay.min ? `Schemat ligger ${delayText(delay.min)}. Alla tider i appen är uppdaterade – kolla din nästa match.` : "";
    el.innerHTML = lunchBanner() + (delay.min ? `<div class="msg delay" role="status"><span class="msg-ico" aria-hidden="true">⏱</span>
      <div class="msg-body"><a class="msg-link" href="#schema"><b>Tidsjustering</b><div>${delayMsg}</div></a>${shareBtn(`⏱ Tidsjustering – ${C.name}`, delayMsg)}</div></div>` : "") + list.map((m) => `<div class="msg${lvl(m).cls}" role="status">
      <span class="msg-ico" aria-hidden="true">${lvl(m).ico}</span>
      <div class="msg-body"><b>${msgLabel(m)}${clock(m.time) ? ` · kl ${clock(m.time)}` : ""}</b><div>${esc(m.text)}</div>${shareBtn(`${lvl(m).ico} ${msgLabel(m)} – ${C.name}${clock(m.time) ? ` (skickat ${clock(m.time)})` : ""}`, m.text)}</div>
      <button class="msg-x" data-hide="${esc(m.id)}" aria-label="Dölj meddelandet">×</button></div>`).join("");
    el.querySelectorAll("[data-share]").forEach((b) => b.addEventListener("click", () => shareMsg(b)));
    el.querySelectorAll("[data-hide]").forEach((b) => b.addEventListener("click", () => {
      const h = hiddenMsgs().concat(b.dataset.hide);
      try { localStorage.setItem(MSG_HIDDEN, JSON.stringify(h.slice(-50))); } catch (e) {}
      renderMsgbar();
    }));
  }
  const setMessages = (list) => {
    messages = (list || []).filter((m) => m && m.text && m.id).sort((a, b) => String(b.time || "").localeCompare(String(a.time || "")));
    renderMsgbar();
  };
  async function loadMessages() {
    try {
      const r = await fetch("messages.json", { cache: "no-store" });
      if (r.ok) { const j = await r.json(); const ch = applyDelay(j.delay); setMessages(j.messages); if (ch) refreshForDelay(); }
    } catch (e) {}
  }

  // Bygg om vyn när tidsjusteringen ändras (inte mitt i ett formulär hos funktionärer)
  function refreshForDelay() {
    if (onFunk() && document.querySelector("input:focus, textarea:focus")) return;
    const y = window.scrollY; render(); window.scrollTo(0, y);
  }

  // GitHub: repo räknas ut från adressen (ägare.github.io/repo/), annars data.js
  function repoSlug() {
    const h = location.hostname;
    if (h.endsWith(".github.io")) return `${h.split(".")[0]}/${location.pathname.split("/")[1]}`;
    return C.repo;
  }
  const utf8b64 = (str) => btoa(unescape(encodeURIComponent(str)));
  const b64utf8 = (b) => decodeURIComponent(escape(atob(String(b).replace(/\s/g, ""))));
  async function gh(path, opts = {}, token = funk.token) {
    const r = await fetch(`https://api.github.com/repos/${repoSlug()}${path}`, {
      ...opts,
      cache: "no-store",
      headers: { Accept: "application/vnd.github+json", Authorization: `Bearer ${token}`, "X-GitHub-Api-Version": "2022-11-28", ...(opts.body ? { "Content-Type": "application/json" } : {}) },
    });
    if (r.status === 404 && (!opts.method || opts.method === "GET")) return null;
    if (!r.ok) {
      if (r.status === 401) throw new Error("GitHub-nyckeln fungerar inte längre (ogiltig eller utgången).");
      if (r.status === 403) throw new Error("GitHub-nyckeln saknar skrivrättighet till repot.");
      if (r.status === 409) throw new Error("Någon annan publicerade samtidigt – försök igen.");
      throw new Error(`GitHub svarade ${r.status}.`);
    }
    return r.json();
  }
  async function ghGetFile(path, token) {
    const f = await gh(`/contents/${path}?ref=main`, {}, token);
    return f ? { sha: f.sha, text: b64utf8(f.content) } : { sha: null, text: null };
  }
  const ghPutFile = (path, text, sha, message, token) => gh(`/contents/${path}`, {
    method: "PUT", body: JSON.stringify({ message, content: utf8b64(text), branch: "main", ...(sha ? { sha } : {}) }),
  }, token);

  async function funkLoadToken() {
    try {
      const r = await fetch("funk-token.enc.json", { cache: "no-store" });
      if (!r.ok) { funk.token = null; return; }
      const f = await r.json();
      const key = await crypto.subtle.importKey("raw", funk.raw, "AES-GCM", false, ["decrypt"]);
      funk.token = new TextDecoder().decode(await crypto.subtle.decrypt({ name: "AES-GCM", iv: ub64(f.i) }, key, ub64(f.d)));
    } catch (e) { funk.token = null; }
  }
  // Meddelandelåset: { set, salt, iter, open } från notistjänsten. undefined = inte hämtat, null = kunde inte hämtas.
  const MSG_SESSION = "thhcup.msgSession", MSG_ITER = 310000;
  const msgSession = () => { try { return localStorage.getItem(MSG_SESSION) || ""; } catch (e) { return ""; } };
  const setMsgSession = (v) => { try { v ? localStorage.setItem(MSG_SESSION, v) : localStorage.removeItem(MSG_SESSION); } catch (e) {} };
  const msgOpen = () => (funk.lock ? (funk.lock.set ? funk.lock.open : !!funk.token) : false);
  const b64url = (u8) => tb64(u8).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
  async function msgVerifier(password, salt, iter) {
    const base = await crypto.subtle.importKey("raw", new TextEncoder().encode(password), "PBKDF2", false, ["deriveBits"]);
    return b64url(new Uint8Array(await crypto.subtle.deriveBits({ name: "PBKDF2", salt: ub64(salt.replace(/-/g, "+").replace(/_/g, "/")), iterations: iter, hash: "SHA-256" }, base, 256)));
  }
  async function msgLoadLock() {
    try { funk.lock = await funkPushApi("/msg/status"); } catch (e) { funk.lock = null; }
    if (funk.lock && !funk.lock.set) await funkLoadToken();
  }
  async function msgLogin(password) {
    const { session } = await funkPushApi("/msg/login", { verifier: await msgVerifier(password, funk.lock.salt, funk.lock.iter) });
    setMsgSession(session); funk.lock.open = true;
  }
  async function msgSetPassword(password, code) {
    const salt = b64url(crypto.getRandomValues(new Uint8Array(16)));
    const { session } = await funkPushApi("/msg/setup", { code, salt, iter: MSG_ITER, verifier: await msgVerifier(password, salt, MSG_ITER), ...(funk.lock.set ? {} : { ghToken: funk.token }) });
    setMsgSession(session); funk.token = null; funk.lock = { set: true, salt, iter: MSG_ITER, open: true };
  }
  async function msgPublish(op) {
    const out = await funkPushApi("/msg/publish", op);
    applyDelay(out.delay);
    setMessages(out.messages);
  }
  async function funkChangeFile(change, commitMsg) {
    const f = await ghGetFile("messages.json");
    let doc = {};
    try { doc = JSON.parse(f.text || "{}") || {}; } catch (e) { doc = {}; }
    doc.messages = doc.messages || [];
    doc = change(doc);
    const out = { messages: doc.messages };
    if (doc.delay && doc.delay.min) out.delay = doc.delay;
    await ghPutFile("messages.json", JSON.stringify(out, null, 2) + "\n", f.sha, commitMsg);
    applyDelay(out.delay);
    setMessages(out.messages);
  }
  const funkChangeMessages = (change, commitMsg) => funkChangeFile((d) => ({ ...d, messages: change(d.messages) }), commitMsg);
  const nowHM = () => { const n = now(); const d = `${n.getFullYear()}-${String(n.getMonth() + 1).padStart(2, "0")}-${String(n.getDate()).padStart(2, "0")}`;
    return d === C.date ? fmtMin(n.getHours() * 60 + n.getMinutes()) : "00:00"; };
  function funkSetDelay(min) {
    if (funk.lock && funk.lock.set) return msgPublish({ op: "delay", min, since: nowHM() });
    return funkChangeFile((d) => {
      const keepSince = d.delay && d.delay.min && d.delay.since;
      const msgs = d.messages.filter((m) => m.kind !== "delay");
      if (!min) return { messages: msgs, delay: null };
      return { messages: msgs, delay: { min, since: keepSince || nowHM() } };
    }, min ? `Tidsjustering: ${min > 0 ? "+" : ""}${min} min` : "Tidsjustering: tillbaka enligt schema");
  }

  // Pushnotis till alla som slagit på notiser. Admin-nyckeln ligger i den krypterade funktionärsfilen.
  const pushKey = () => (funk.data && funk.data.push && funk.data.push.key) || "";
  async function funkPushApi(path, body) {
    const ses = path.startsWith("/adm/") ? admSession() : msgSession();
    const r = await fetch(PUSH.url + path, { method: body ? "POST" : "GET", headers: { Authorization: "Bearer " + pushKey() + (ses ? " " + ses : ""), ...(body ? { "Content-Type": "application/json" } : {}) }, ...(body ? { body: JSON.stringify(body) } : {}) });
    if (!r.ok) {
      const j = await r.json().catch(() => ({}));
      if (j.locked && path.startsWith("/adm/")) { admLock(); if (funk.adm) funk.adm.open = false; }
      else if (j.locked && funk.lock) { funk.lock = { ...funk.lock, set: true, open: false }; setMsgSession(""); if (!funk.lock.salt) funk.lock = undefined; }
      throw new Error(/^\/(msg|adm)\//.test(path) && j.error ? j.error : "Notistjänsten svarade " + r.status);
    }
    return r.json();
  }
  async function funkNotify(title, body, url, extra) {
    const { id } = await funkPushApi("/send", { title, body, url: url || "./", ...(extra || {}) });
    let cursor = null, sent = 0, guard = 0;
    do { const r = await funkPushApi("/push", { id, cursor }); sent += r.sent; cursor = r.next; } while (cursor && ++guard < 200);
    funk.subscribers = undefined;
    return sent;
  }
  const notifyBox = () => (PUSH && pushKey() ? `<label class="fl-check push-check"><input type="checkbox" name="notify" checked> 🔔 Skicka även som notis till telefonerna${typeof funk.subscribers === "number" ? ` (${funk.subscribers} st har notiser på)` : ""}</label>` : "");
  const sentText = (n) => (n == null ? "" : n ? ` Notis skickad till ${n} ${n === 1 ? "telefon" : "telefoner"}.` : " Ingen har slagit på notiser ännu.");
  const notifyOrWarn = (fn) => fn().catch(() => { throw new Error("Publicerat i appen, men notisen kunde inte skickas."); });

  // Lunchnotiser: skickas automatiskt av notistjänsten 5 min före varje sittning (med tidsjusteringen).
  // Här syns läget, och en funktionär kan skicka för hand om det behövs.
  const lunchKey = (l) => l.teams.map(([t]) => t).join(",");
  const lunchText = (l) => {
    const names = l.teams.map(([t]) => teamName(t));
    const list = names.length > 1 ? names.slice(0, -1).join(", ") + " och " + names[names.length - 1] : names[0];
    return `Nu är det lunch för ${list} i föreningslokalen (samma lokal som ledargenomgången). Det är lite kort om tid – kom direkt så hinner alla äta!`;
  };
  function loadLunchPlan() {
    if (!PUSH || !pushKey() || funk.lunchLoading) return;
    funk.lunchLoading = true;
    funkPushApi("/lunch").then((r) => { funk.lunchPlan = r; }).catch(() => { funk.lunchPlan = null; })
      .then(() => { funk.lunchLoading = false; if (onFunk() && !document.querySelector("input:focus, textarea:focus")) render(); });
  }
  function lunchNotifyRow(l) {
    if (!PUSH || !pushKey()) return "";
    const it = funk.lunchPlan && funk.lunchPlan.items && funk.lunchPlan.items.find((x) => x.key === lunchKey(l));
    const sent = it && it.sent;
    const at = fmtMin(toMin(l.start) - 5);
    return `<div class="lunch-notify">${sent ? `<span class="ok">✓ Lunchnotis skickad kl ${esc(sent)}</span>` : `<span>⏰ 🍽️ Notis skickas automatiskt kl <b>${at}</b><small class="muted" style="display:block">till dem som följer lagen och dem som inte följer något lag</small></span>`}
      ${msgOpen() ? `<button class="btn ghost" data-lunch="${esc(lunchKey(l))}" ${funk.busy ? "disabled" : ""}>${sent ? "Skicka igen" : "Skicka nu"}</button>` : ""}</div>
      ${funk.lunchStatus && funk.lunchStatus.key === lunchKey(l) ? `<p class="funk-status${funk.lunchStatus.err ? " err" : ""}">${esc(funk.lunchStatus.text)}</p>` : ""}`;
  }
  function bindLunchNotify() {
    if (funk.lunchPlan === undefined) loadLunchPlan();
    app.querySelectorAll("[data-lunch]").forEach((b) => b.addEventListener("click", async () => {
      const l = C.schedule.find((e) => e.type === "lunch" && lunchKey(e) === b.dataset.lunch); if (!l) return;
      const text = lunchText(l);
      if (!confirm(`Skicka lunchnotisen nu – till dem som följer lagen och dem som inte följer något lag?\n\n🍽️ Lunch kl ${l.start}\n${text}\n\n${dayStatus().phase === "before" ? "(Test före cupdagen – den automatiska notisen den 9/1 påverkas inte.)" : "(Den automatiska notisen för sittningen skickas då inte.)"}`)) return;
      funk.busy = true; funk.lunchStatus = null; render();
      try {
        const n = await funkNotify(`🍽️ Lunch kl ${l.start}`, text, "./#schema", { tag: "lunch-" + lunchKey(l), renotify: true, mark: lunchKey(l), teams: l.teams.map(([t]) => t),
          lunch: { start: l.start, list: l.teams.map(([t]) => ({ id: t, name: teamName(t), icon: `assets/notify/${clubSlug(team(t).club)}.png` })) } });
        funk.lunchStatus = { key: lunchKey(l), text: sentText(n).trim() };
      } catch (e) { funk.lunchStatus = { key: lunchKey(l), err: true, text: "Notisen kunde inte skickas – försök igen." }; }
      funk.busy = false; funk.lunchPlan = undefined; render();
    }));
  }

  const funkStatus = () => (funk.msgStatus ? `<p class="funk-status${funk.msgError ? " err" : ""}">${esc(funk.msgStatus)}</p>${funk.smsOffer && msgOpen() ? `<button type="button" class="btn sms-offer" data-sms="${esc(funk.smsOffer)}">💬 Skicka även som SMS till lagledarna</button>` : ""}` : "");
  function funkDelaySection() {
    if (!msgOpen()) return funkMessagesSection("⏱ Tidsjustering"); // låst, laddar eller ingen kontakt
    const m = delay.min;
    return `<section class="card info-card funk-delay"><h3>⏱ Tidsjustering av schemat</h3>
      <p style="margin:0 0 10px">${m ? `Just nu: <b>${delayText(m)}</b> (gäller från kl ${delay.since}).` : "Just nu: <b>enligt schema</b>."}
        Alla tider för omgångar, spolningar och luncher som inte är klara flyttas i appen, och en gul banderoll om tidsjusteringen visas överst för alla.</p>
      <form id="delay-form" class="funk-form">
        <select class="select" name="dir"><option value="1"${m >= 0 ? " selected" : ""}>Efter schemat</option><option value="-1"${m < 0 ? " selected" : ""}>Före schemat</option></select>
        <input class="select" type="number" name="min" min="1" max="120" step="1" inputmode="numeric" value="${m ? Math.abs(m) : ""}" placeholder="min" required style="max-width:90px">
        <button class="btn" type="submit" ${funk.busy ? "disabled" : ""}>Publicera</button>
        ${notifyBox()}
      </form>
      ${m ? `<button type="button" class="btn ghost" data-sms="${esc(smsDelayText(m))}" style="margin-top:10px">💬 SMS till lagledarna</button> <button class="btn ghost" id="delay-reset" style="margin-top:10px" ${funk.busy ? "disabled" : ""}>Tillbaka enligt schema</button>` : ""}
      ${funkStatus()}
    </section>`;
  }

  // Kontaktpersonernas mobilnummer – sparas av notistjänsten när de svarar på utskicket (bara för funktionärer)
  function loadPhones() {
    if (!PUSH || !pushKey() || funk.phonesLoading) return;
    funk.phonesLoading = true;
    funkPushApi("/phones").then((r) => { funk.phones = r; }).catch(() => { funk.phones = funk.phones || null; })
      .then(() => { funk.phonesLoading = false; if (onFunk() && !document.querySelector("input:focus, textarea:focus, select:focus")) { const y = window.scrollY; render(); window.scrollTo(0, y); } });
  }
  const phoneFor = (club) => { const l = funk.phones && funk.phones.phones; return (l || []).find((x) => x.club === club) || null; };
  const telHref = (p) => String(p).replace(/[^+\d]/g, "");

  // Användarstatistik (anonym, från notistjänsten /usage)
  function loadUsage() {
    if (!PUSH || !pushKey() || funk.usageLoading) return;
    funk.usageLoading = true;
    funkPushApi("/usage").then((r) => { funk.usage = r; }).catch(() => { funk.usage = null; })
      .then(() => { funk.usageLoading = false; if (onFunk() && !document.querySelector("input:focus, textarea:focus, select:focus")) { const y = window.scrollY; render(); window.scrollTo(0, y); } });
  }
  function funkUsageSection() {
    if (!PUSH || !pushKey()) return "";
    if (funk.usage === undefined) { funk.usage = false; loadUsage(); }
    const u = funk.usage;
    const head = `<h3>📊 Användning av appen <small><button class="linkbtn" id="usage-refresh">${funk.usageLoading ? "Hämtar…" : "Uppdatera"}</button></small></h3>`;
    if (!u) return `<section class="card info-card usage">${head}<p class="muted" style="margin:0">${u === null ? "Statistiken kunde inte hämtas just nu." : "Hämtar statistik…"}</p></section>`;
    const pct = (n) => (u.total ? Math.round((100 * n) / u.total) : 0);
    const yk = (d) => (d < "0700" ? "1" : "0") + d; // dec före jan (cupen är över årsskiftet)
    const days = Object.keys(u.perDay || {}).sort((a, b) => yk(a).localeCompare(yk(b))).slice(-14), max = Math.max(1, ...days.map((d) => u.perDay[d]));
    const cupDay = C.date.slice(5).replace("-", "");
    const dayLbl = (d) => `${+d.slice(2)}/${+d.slice(0, 2)}`;
    const topTeams = Object.entries(u.teams || {}).filter(([id]) => team(id)).sort((a, b) => b[1] - a[1]);
    return `<section class="card info-card usage">${head}
      <div class="usage-grid">
        <div><b>${u.total}</b><span>enheter totalt</span></div>
        <div><b>${u.today}</b><span>i dag</span></div>
        <div><b>${u.installed}</b><span>på hemskärmen (${pct(u.installed)} %)</span></div>
        <div><b>${u.following}</b><span>följer ett lag</span></div>
        <div><b>${u.subscribers}</b><span>har notiser på</span></div>
      </div>
      <p class="usage-os">📱 iPhone/iPad <b>${u.os.i || 0}</b> · 🤖 Android <b>${u.os.a || 0}</b> · 💻 Dator <b>${u.os.d || 0}</b></p>
      ${days.length ? `<h4>Unika enheter per dag</h4><div class="usage-days">${days.map((d) => `<div class="usage-day${d === cupDay ? " cup" : ""}"><span>${dayLbl(d)}</span><i style="width:${Math.max(3, Math.round((100 * u.perDay[d]) / max))}%"></i><b>${u.perDay[d]}</b></div>`).join("")}</div>` : ""}
      ${topTeams.length ? `<h4>Mest följda lag</h4><div class="usage-teams">${topTeams.map(([id, n]) => `<span class="usage-team">${avatar(id)}${esc(teamName(id))} <b>${n}</b></span>`).join("")}</div>` : ""}
      <p class="muted" style="margin:10px 0 0;font-size:13px">Siffrorna räknas anonymt per telefon/dator. ”På hemskärmen” räknas när appen öppnats därifrån. Samma person med två enheter räknas två gånger.</p>
    </section>
    <p class="adm-link"><a href="#funk/admin">🔒 Admin</a></p>`;
  }
  document.addEventListener("click", (e) => { if (e.target && e.target.id === "usage-refresh") { e.preventDefault(); loadUsage(); render(); } });

  // ---------- adminvyn (#funk/admin, nås från Användning) ----------
  // Visar vilka i arbetsschemat som är valda på någon enhet. Uppgifterna lämnas bara ut av notistjänsten mot ett eget
  // lösenord. De sparas aldrig i telefonen, och vyn låses när appen stängs. funk.adm = { set, salt, iter, open, data }.
  const ADM_SESSION = "thhcup.admSession";
  const admSession = () => { try { return sessionStorage.getItem(ADM_SESSION) || ""; } catch (e) { return ""; } };
  const setAdmSession = (v) => { try { v ? sessionStorage.setItem(ADM_SESSION, v) : sessionStorage.removeItem(ADM_SESSION); } catch (e) {} };
  function admLock() { setAdmSession(""); if (funk.adm) { funk.adm.open = false; funk.adm.data = undefined; } }
  const onAdmin = () => location.hash === "#funk/admin";
  const admRedraw = () => { if (onAdmin()) { const y = window.scrollY; render(); window.scrollTo(0, y); } };
  async function loadAdmin() {
    if (funk.admLoading) return;
    funk.admLoading = true;
    try {
      if (!funk.adm) funk.adm = await funkPushApi("/adm/status");
      if (funk.adm.open) funk.adm.data = await funkPushApi("/adm/work");
      funk.admError = "";
    } catch (e) { if (!funk.adm) funk.adm = null; if (!funk.adm || funk.adm.open) funk.admError = "Kunde inte hämta uppgifterna just nu."; }
    funk.admLoading = false;
    if (!document.querySelector("input:focus")) admRedraw();
  }
  const admPwForm = (code) => `<form id="adm-pw" class="funk-form col">
      ${code ? `<input class="select" name="code" placeholder="Engångskod" aria-label="Engångskod" autocomplete="one-time-code" autocapitalize="characters" required>` : ""}
      <input type="text" name="username" value="admin" autocomplete="username" hidden>
      <input class="select" type="password" name="p1" placeholder="Nytt lösenord (minst 8 tecken)" aria-label="Nytt lösenord" minlength="8" autocomplete="new-password" required style="flex:none">
      <input class="select" type="password" name="p2" placeholder="Samma lösenord igen" aria-label="Samma lösenord igen" minlength="8" autocomplete="new-password" required style="flex:none">
      <button class="btn" type="submit" ${funk.busy ? "disabled" : ""}>${funk.busy ? "Sparar…" : "Spara lösenordet"}</button></form>`;
  function funkAdminSection() {
    const a = funk.adm, err = funk.admError ? `<p class="funk-status err">${esc(funk.admError)}</p>` : "";
    const box = (title, body) => `<section class="card info-card"><h3>${title}</h3>${body}${err}</section>`;
    if (a === undefined) return box("🔒 Admin", `<p class="muted" style="margin:0">Laddar…</p>`);
    if (!a) return box("🔒 Admin", `<button class="btn ghost" id="adm-retry">Försök igen</button>`);
    if (!a.set) return box("🔒 Välj adminlösenord", `<p style="margin:0 0 10px">Lösenordet skyddar adminvyn och är skilt från meddelandelösenordet. Du behöver engångskoden.</p>${admPwForm(true)}`);
    if (!a.open) return box("🔒 Admin", `<form id="adm-login" class="funk-form"><input type="text" name="username" value="admin" autocomplete="username" hidden><input class="select" type="password" name="password" placeholder="Adminlösenord" aria-label="Adminlösenord" autocomplete="current-password" required>
        <button class="btn" type="submit" ${funk.busy ? "disabled" : ""}>${funk.busy ? "Låser upp…" : "Lås upp"}</button></form>
      <details class="funk-admin" style="margin-top:12px"><summary>Glömt lösenordet?</summary><p>Då behövs en ny engångskod.</p>${admPwForm(true)}</details>`);
    const d = a.data;
    if (!d) return box("📋 Vilka följer arbetsschemat?", funk.admError ? `<button class="btn ghost" id="adm-refresh">Försök igen</button>` : `<p class="muted" style="margin:0">Hämtar…</p>`);
    const listed = d.names.filter((n) => n.listed), on = listed.filter((n) => n.devices.length), off = listed.filter((n) => !n.devices.length), old = d.names.filter((n) => !n.listed);
    const OS = { i: "iPhone/iPad", a: "Android", d: "Dator" }, dm = (x) => `${+x.slice(8)}/${+x.slice(5, 7)}`;
    const row = (n) => {
      const last = n.devices.map((x) => x.last).filter(Boolean).sort().pop(), push = n.devices.some((x) => x.push), kinds = [...new Set(n.devices.map((x) => OS[x.os]).filter(Boolean))];
      return `<div class="adm-row"><div><b>${esc(n.name)}</b><small>${[`${n.devices.length} ${n.devices.length === 1 ? "enhet" : "enheter"}${kinds.length ? ` (${kinds.join(", ")})` : ""}`, last ? `senast inne ${dm(last)}` : ""].filter(Boolean).join(" · ")}</small></div><span class="adm-tag${push ? " on" : ""}">${push ? "🔔 Notiser på" : "Utan notiser"}</span></div>`;
    };
    return `<section class="card info-card usage"><h3>📋 Vilka följer arbetsschemat? <small><button type="button" class="linkbtn" id="adm-refresh">${funk.admLoading ? "Hämtar…" : "Uppdatera"}</button></small></h3>
      <div class="usage-grid">
        <div><b>${on.length} av ${listed.length}</b><span>namn är valda</span></div>
        <div><b>${off.length}</b><span>inte valda än</span></div>
        <div><b>${on.filter((n) => n.devices.some((x) => x.push)).length}</b><span>valda med notiser på</span></div>
      </div>
      <p class="muted" style="margin:10px 0 0;font-size:13px">Du ser vilket namn som är valt på en telefon eller dator, inte vem som har valt det. En familj kan ha flera enheter. Den som valde namn innan adminvyn fanns syns när funktionärssidan öppnats igen.</p>${err}</section>
      <section class="card info-card"><h3>Inte valda än (${off.length})</h3>${off.length ? `<ul class="adm-off">${off.map((n) => `<li>${esc(n.name)}</li>`).join("")}</ul>` : `<p class="muted" style="margin:0">Alla namn i schemat är valda på minst en enhet.</p>`}</section>
      <section class="card info-card"><h3>Valda (${on.length})</h3>${on.length ? on.map(row).join("") : `<p class="muted" style="margin:0">Ingen har valt något namn än.</p>`}</section>
      ${old.length ? `<section class="card info-card"><h3>Valda, men finns inte i schemat</h3>${old.map(row).join("")}</section>` : ""}
      <button type="button" class="btn ghost" id="adm-lock">🔒 Lås adminvyn</button>
      <details class="funk-admin"><summary>Byt adminlösenord</summary>${admPwForm(false)}</details>`;
  }
  function bindAdmin() {
    if (!onAdmin()) return;
    if (funk.adm === undefined || (funk.adm && funk.adm.open && !funk.adm.data && !funk.admError)) loadAdmin();
    const on = (id, ev, fn) => { const el = document.getElementById(id); if (el) el.addEventListener(ev, fn); };
    const run = async (fn) => {
      funk.busy = true; funk.admError = ""; render();
      try { await fn(); } catch (e) { funk.admError = e.message || "Något gick fel."; }
      funk.busy = false; admRedraw();
    };
    const opened = (x, session) => { setAdmSession(session); funk.adm = { ...x, set: true, open: true }; };
    on("adm-retry", "click", () => { funk.adm = undefined; funk.admError = ""; render(); });
    on("adm-refresh", "click", () => { funk.admError = ""; loadAdmin(); render(); });
    on("adm-lock", "click", () => { admLock(); render(); window.scrollTo(0, 0); });
    on("adm-login", "submit", (ev) => { ev.preventDefault(); const p = new FormData(ev.target).get("password"), a = funk.adm;
      run(async () => opened(a, (await funkPushApi("/adm/login", { verifier: await msgVerifier(p, a.salt, a.iter) })).session)); });
    on("adm-pw", "submit", (ev) => { ev.preventDefault(); const fd = new FormData(ev.target), p = fd.get("p1");
      run(async () => {
        if (p !== fd.get("p2")) throw new Error("Lösenorden är inte lika.");
        const salt = b64url(crypto.getRandomValues(new Uint8Array(16)));
        opened({ salt, iter: MSG_ITER }, (await funkPushApi("/adm/setup", { code: fd.get("code") || undefined, salt, iter: MSG_ITER, verifier: await msgVerifier(p, salt, MSG_ITER) })).session);
      }); });
  }

  const pwForm = (code) => `<form data-pw="1" class="funk-form col">
      ${code ? `<input class="select" name="code" placeholder="Engångskod" aria-label="Engångskod" autocomplete="one-time-code" autocapitalize="characters" required>` : ""}
      <input type="text" name="username" value="meddelanden" autocomplete="username" hidden>
      <input class="select" type="password" name="p1" placeholder="Nytt lösenord (minst 8 tecken)" aria-label="Nytt lösenord" minlength="8" autocomplete="new-password" required style="flex:none">
      <input class="select" type="password" name="p2" placeholder="Samma lösenord igen" aria-label="Samma lösenord igen" minlength="8" autocomplete="new-password" required style="flex:none">
      <button class="btn" type="submit" ${funk.busy ? "disabled" : ""}>${funk.busy ? "Sparar…" : "Spara lösenordet"}</button></form>`;
  // SMS till lagledarna: öppnar telefonens egen SMS-app med nummer och text ifyllda (inget skickas av appen).
  const smsNumber = (p) => {
    const t = String(p || ""), m = t.match(/(?:(?:\+|00)\s*46[\s\-]*(?:\(0\)[\s\-]*)?|0[\s\-]*)(7(?:[\s\-]*\d){8})(?!\d)/);
    if (m) return "+46" + m[1].replace(/\D/g, "");
    const d = t.replace(/[\s\-()]/g, "");
    return /^\+(?!46)\d{8,15}$/.test(d) ? d : "";
  };
  // iPhone och Android vill ha länken på olika sätt. Alltid en mottagare per SMS, så att ingen ser någon annans nummer.
  const smsHref = (num, text) => (/iPhone|iPad|iPod|Macintosh/.test(navigator.userAgent) ? `sms://open?addresses=${num}&body=` : `sms:${num}?body=`) + encodeURIComponent(text);
  // Vilka som är klara sparas på telefonen i tre timmar, om appen skulle laddas om medan SMS-appen är öppen.
  const SMS_DONE = "thhcup-sms";
  const smsSaved = (text) => { try { const x = JSON.parse(localStorage.getItem(SMS_DONE)); return x && x.for === text && Date.now() - x.at < 3 * 36e5 ? x : null; } catch (e) { return null; } };
  const smsText = (text) => `${C.name}: ${text}\n\nSchema och info: ${appUrl()}`;
  const smsDelayText = (m) => (m ? `Schemat ligger ${delayText(m)}. Alla tider i appen är uppdaterade, kolla er nästa match.` : "Matcherna går enligt ursprungliga tider igen. Kolla er nästa match i appen.");
  function openSms(text) {
    const old = document.getElementById("sms-dlg"); if (old) old.remove();
    const people = (funk.smsTo || []).map((x) => ({ ...x, num: smsNumber(x.phone) })), can = people.filter((x) => x.num);
    const saved = smsSaved(text), done = new Set(saved ? saved.done : []); // nummer som öppnats i SMS-appen
    const dlg = document.createElement("dialog");
    dlg.id = "sms-dlg"; dlg.setAttribute("aria-labelledby", "sms-title");
    dlg.innerHTML = `<form method="dialog"><div class="sms-head"><h3 id="sms-title">💬 SMS till lagledarna</h3><button class="msg-x" aria-label="Stäng">×</button></div></form>
      <label class="fl">Text<textarea class="select" rows="5">${esc(saved ? saved.text : smsText(text))}</textarea></label>
      <div class="sms-pick"><b class="sms-count" aria-live="polite"></b><span><button type="button" class="linkbtn" data-restart hidden>Börja om</button> <button type="button" class="linkbtn" data-all="1">Alla</button> <button type="button" class="linkbtn" data-all="">Inga</button></span></div>
      <div class="sms-list">${people.map((x, i) => `<label class="fl-check${x.num ? "" : " off"}"><input type="checkbox" value="${i}" ${x.num ? "checked" : "disabled"}>${avatar(x.team)}<span>${esc(x.role)}<small>${esc([x.name, x.num ? x.phone : "mobilnummer saknas"].filter(Boolean).join(" · "))}</small></span><i></i></label>`).join("")}</div>
      <a class="btn sms-go"></a><p class="muted sms-note"></p>`;
    document.body.appendChild(dlg);
    const go = dlg.querySelector(".sms-go"), ta = dlg.querySelector("textarea"), note = dlg.querySelector(".sms-note");
    const boxes = [...dlg.querySelectorAll(".sms-list input")];
    const picked = () => boxes.filter((b) => b.checked).map((b) => people[+b.value]);
    const next = () => picked().find((x) => !done.has(x.num));
    const save = () => { try { localStorage.setItem(SMS_DONE, JSON.stringify({ for: text, text: ta.value, done: [...done], at: Date.now() })); } catch (e) {} };
    function update() {
      const p = picked(), n = next(), body = ta.value.trim(), ok = p.filter((x) => done.has(x.num)).length;
      boxes.forEach((b) => {
        const x = people[+b.value], row = b.closest("label"), is = done.has(x.num);
        row.classList.toggle("done", is); row.classList.toggle("next", !!n && x === n);
        row.querySelector("i").innerHTML = is ? `✓ Klar <a href="${esc(smsHref(x.num, body))}">Öppna igen</a>` : "";
      });
      dlg.querySelector(".sms-count").textContent = ok ? `${ok} av ${p.length} klara` : "Mottagare";
      dlg.querySelector("[data-restart]").hidden = !done.size;
      if (n && body) go.href = smsHref(n.num, body); else go.removeAttribute("href");
      const finished = p.length > 0 && !n;
      go.classList.toggle("finished", finished);
      go.textContent = !can.length ? "Inga mobilnummer" : !p.length ? "Välj mottagare" : finished ? "Alla är klara ✓ Stäng" : !body ? "Skriv en text" : `${ok ? "Nästa" : "Öppna SMS"}: ${n.role} (${ok + 1} av ${p.length})`;
      note.textContent = "Varje lagledare får ett eget SMS, så ingen ser någon annans nummer. Tryck på skicka i SMS-appen, gå tillbaka hit och ta nästa." + (/iPhone|iPad|iPod|Android|Macintosh/.test(navigator.userAgent) ? "" : " På en dator kan det krävas att mobilen är kopplad, så gör det helst från mobilen.");
    }
    go.addEventListener("click", (e) => {
      if (go.classList.contains("finished")) { e.preventDefault(); dlg.close(); return; }
      if (!go.hasAttribute("href")) return;
      done.add(next().num); save(); // sparas direkt, men sidan ritas om först när länken har öppnats
      setTimeout(() => { update(); const row = dlg.querySelector(".sms-list .next"); if (row) row.scrollIntoView({ block: "nearest" }); }, 300);
    });
    dlg.querySelectorAll("[data-all]").forEach((b) => b.addEventListener("click", () => { boxes.forEach((x) => { x.checked = !!b.dataset.all && !x.disabled; }); update(); }));
    dlg.querySelector("[data-restart]").addEventListener("click", () => { done.clear(); save(); update(); });
    dlg.addEventListener("input", (e) => { if (e.target === ta && done.size) save(); update(); });
    dlg.addEventListener("close", () => dlg.remove());
    window.addEventListener("hashchange", () => dlg.remove(), { once: true });
    update(); dlg.showModal();
  }
  function funkMessagesSection(name = "📣 Meddelanden") {
    const status = funkStatus();
    const box = (title, body) => `<section class="card info-card funk-msg"><h3>${title}</h3>${body}${status}</section>`;
    if (funk.lock === undefined || (funk.lock && !funk.lock.set && funk.token === undefined)) return box(name, `<p class="muted" style="margin:0">Laddar…</p>`);
    if (!funk.lock) return box(name, `<p class="muted" style="margin:0 0 10px">Kunde inte nå notistjänsten just nu.</p><button class="btn ghost" id="msg-retry">Försök igen</button>`);
    if (funk.lock.set && !funk.lock.open) return box("🔒 Meddelanden och tidsjustering", `<p style="margin:0 0 10px">Bara den som har meddelandelösenordet kan skicka meddelanden och notiser eller ändra tiderna i schemat.</p>
      <form id="msg-login" class="funk-form"><input type="text" name="username" value="meddelanden" autocomplete="username" hidden><input class="select" type="password" name="password" placeholder="Meddelandelösenord" aria-label="Meddelandelösenord" autocomplete="current-password" required>
        <button class="btn" type="submit" ${funk.busy ? "disabled" : ""}>${funk.busy ? "Låser upp…" : "Lås upp"}</button></form>
      <details class="funk-admin" style="margin-top:12px"><summary>Glömt lösenordet?</summary>${pwForm(true)}</details>`);
    if (!msgOpen()) return box(name, `<p class="muted" style="margin:0">GitHub-nyckeln för att publicera meddelanden saknas.</p>`);
    return `<section class="card info-card funk-msg"><h3>📣 Meddelanden till alla i appen</h3>
      <form id="msg-form" class="funk-form col">
        <textarea class="select" name="text" rows="3" maxlength="240" placeholder="${esc(MSG_PH.info)}" required></textarea>
        <div class="funk-level"><label><input type="radio" name="level" value="info" checked> 📣 Information</label><label><input type="radio" name="level" value="viktigt"> ⚠️ Viktigt</label><label><input type="radio" name="level" value="puck"> 🏒 Puckkastning</label></div>
        ${notifyBox()}
        <button class="btn" type="submit" ${funk.busy ? "disabled" : ""}>${funk.busy ? "Publicerar…" : "Publicera"}</button>
      </form>${status}
      <div class="funk-list" style="margin-top:12px">${messages.length ? messages.map((m) => `<div class="funk-row msg-row${lvl(m).cls}">
        <button type="button" class="funk-team msg-edit" data-edit="${esc(m.id)}" title="Tryck för att använda texten igen" ${funk.busy ? "disabled" : ""}><span><b>${lvl(m).ico} ${msgLabel(m)} · kl ${clock(m.time)} <span class="msg-pen">↻ Använd igen</span></b><small>${esc(m.text)}</small></span></button>
        <button type="button" class="btn ghost" data-sms="${esc(m.text)}">💬 SMS</button>
        <button class="btn ghost" data-del="${esc(m.id)}" ${funk.busy ? "disabled" : ""}>Ta bort</button></div>`).join("") : `<p class="muted" style="margin:0">Inga meddelanden publicerade just nu.</p>`}</div>
      ${messages.length ? `<p class="muted" style="font-size:12.5px;margin:8px 0 0">Tryck på ett meddelande för att använda texten igen – den hamnar i rutan ovan där du kan ändra den innan du publicerar den som ett nytt meddelande.</p>` : ""}
      <p class="muted" style="font-size:12.5px;margin:10px 0 0">Ett publicerat meddelande syns för alla inom ca 1–2 minuter. Ligger schemat före eller efter? Använd <a href="#funk/tid"><b>Tidsjustering av schemat</b></a> – då flyttas tiderna i appen automatiskt.</p>
      ${funk.lock.set ? `<button class="btn ghost" id="msg-lock" style="margin-top:12px">🔒 Lås på den här enheten</button>
      <details class="funk-admin" style="margin-top:12px"><summary>Administratör</summary>
        <p>Byt meddelandelösenord. Alla som har låst upp med det gamla blir utelåsta.</p>${pwForm(false)}
        <p style="margin-top:16px">Byt GitHub-nyckeln om den har gått ut eller ska ersättas. Skapa den på github.com under Settings → Developer settings → Fine-grained tokens, med bara repot <b>${esc(repoSlug())}</b> och rättigheten <b>Contents: Read and write</b>.</p>
        <form id="token-form" class="funk-form"><input class="select" type="password" name="token" placeholder="github_pat_…" aria-label="GitHub-nyckel" autocomplete="off" required>
        <button class="btn ghost" type="submit" ${funk.busy ? "disabled" : ""}>Byt nyckel</button></form></details>`
      : `<details class="funk-admin" style="margin-top:12px"><summary>🔒 Lås meddelanden med ett lösenord</summary>
        <p>Välj ett eget lösenord för meddelanden, notiser och tidsjustering. Därefter kan bara den som har lösenordet skicka. Du behöver engångskoden.</p>${pwForm(true)}</details>`}</section>`;
  }
  function bindFunkMessages() {
    // sms = texten som erbjuds som SMS när publiceringen är klar (även om bara notisen misslyckades)
    const run = async (fn, okText, sms) => {
      funk.busy = true; funk.msgStatus = ""; funk.msgError = false; funk.smsOffer = ""; render();
      try { const res = await fn(); funk.msgStatus = typeof okText === "function" ? okText(res) : okText; }
      catch (e) { funk.msgStatus = e.message || "Något gick fel."; funk.msgError = true; }
      if (sms && (!funk.msgError || funk.msgStatus.startsWith("Publicerat"))) funk.smsOffer = sms;
      funk.busy = false; render();
    };
    app.querySelectorAll("[data-sms]").forEach((b) => b.addEventListener("click", () => openSms(b.dataset.sms)));
    const tf = document.getElementById("token-form");
    if (tf) tf.addEventListener("submit", (ev) => { ev.preventDefault(); const token = new FormData(tf).get("token");
      run(() => funkPushApi("/msg/token", { token }), "GitHub-nyckeln är bytt."); });
    const lf = document.getElementById("msg-login");
    if (lf) lf.addEventListener("submit", (ev) => { ev.preventDefault(); const p = new FormData(lf).get("password"); run(() => msgLogin(p), "Upplåst på den här enheten i ett dygn."); });
    app.querySelectorAll("[data-pw]").forEach((f) => f.addEventListener("submit", (ev) => {
      ev.preventDefault();
      const fd = new FormData(f), p = fd.get("p1");
      run(async () => { if (p !== fd.get("p2")) throw new Error("Lösenorden är inte lika."); await msgSetPassword(p, fd.get("code") || undefined); },
        "Lösenordet är sparat. Nu krävs det för att skicka meddelanden.");
    }));
    const lk = document.getElementById("msg-lock");
    if (lk) lk.addEventListener("click", () => { setMsgSession(""); funk.lock.open = false; funk.msgStatus = ""; render(); });
    const rt = document.getElementById("msg-retry");
    if (rt) rt.addEventListener("click", () => { funk.lock = undefined; render(); });
    const df = document.getElementById("delay-form");
    if (df) df.addEventListener("submit", (ev) => {
      ev.preventDefault();
      const fd = new FormData(df), v = Math.round(Math.abs(+fd.get("min"))) * (+fd.get("dir") < 0 ? -1 : 1);
      if (!v) return;
      const notify = !!fd.get("notify");
      if (!confirm(`Publicera att schemat ligger ${delayText(v)}?\n\nAlla kommande tider i appen flyttas ${Math.abs(v)} min för alla besökare.${notify ? "\nEn notis skickas till alla som har notiser på." : ""}`)) return;
      run(async () => { await funkSetDelay(v); if (notify) return notifyOrWarn(() => funkNotify("⏱ Tidsjustering", `Schemat ligger ${delayText(v)}. Kolla din nästa match i appen.`, "./#schema")); },
        (n) => `Publicerat: schemat ligger ${delayText(v)}. Syns för alla inom ca 1–2 minuter.${sentText(n)}`, smsDelayText(v));
    });
    const dr = document.getElementById("delay-reset");
    if (dr) dr.addEventListener("click", () => {
      const cb = df && df.querySelector("[name=notify]"), notify = !!(cb && cb.checked);
      if (!confirm(`Återställ alla tider till ursprungligt schema?${notify ? "\nEn notis skickas till alla som har notiser på." : ""}`)) return;
      run(async () => { await funkSetDelay(0); if (notify) return notifyOrWarn(() => funkNotify("⏱ Tillbaka enligt schema", "Matcherna går enligt ursprungliga tider igen. Kolla din nästa match i appen.", "./#schema")); },
        (n) => `Tiderna är tillbaka enligt ursprungligt schema.${sentText(n)}`, smsDelayText(0));
    });
    const mf = document.getElementById("msg-form");
    const setPh = () => { const ta = mf && mf.querySelector("textarea"), r = mf && mf.querySelector("[name=level]:checked"); if (ta && r) ta.placeholder = MSG_PH[r.value] || MSG_PH.info; };
    if (mf) mf.querySelectorAll("[name=level]").forEach((r) => r.addEventListener("change", setPh));
    // Utkastet sparas så att det finns kvar om man tittar på något annat i menyn innan man publicerar.
    const saveDraft = () => { const fd = new FormData(mf); funk.draft = { text: String(fd.get("text")), level: fd.get("level"), notify: !!fd.get("notify") }; };
    if (mf && funk.draft) {
      mf.elements.text.value = funk.draft.text; mf.elements.level.value = funk.draft.level;
      if (mf.elements.notify) mf.elements.notify.checked = funk.draft.notify;
      setPh();
    }
    if (mf) mf.addEventListener("input", saveDraft);
    if (mf) mf.addEventListener("submit", (ev) => {
      ev.preventDefault();
      const fd = new FormData(mf), text = String(fd.get("text")).trim(), level = MSG_LEVELS[fd.get("level")] ? fd.get("level") : "info";
      if (!text) return;
      const notify = !!fd.get("notify");
      const m = { id: Date.now().toString(36) + Math.random().toString(36).slice(2, 6), text, level, time: new Date().toISOString() };
      run(async () => { if (funk.lock.set) await msgPublish({ op: "add", text, level }); else await funkChangeMessages((list) => [m].concat(list), `Meddelande: ${text.slice(0, 60)}`);
          funk.draft = null;
          if (notify) return notifyOrWarn(() => funkNotify(MSG_LEVELS[level].push, text, "./#hem")); },
        (n) => `Publicerat! Syns för alla inom ca 1–2 minuter.${sentText(n)}`, text);
    });
    app.querySelectorAll("[data-edit]").forEach((b) => b.addEventListener("click", () => {
      const m = messages.find((x) => x.id === b.dataset.edit), ta = mf && mf.querySelector("textarea");
      if (!m || !ta) return;
      ta.value = m.text;
      const r = mf.querySelector(`[name=level][value="${MSG_LEVELS[m.level] ? m.level : "info"}"]`); if (r) { r.checked = true; setPh(); }
      saveDraft();
      ta.scrollIntoView({ behavior: "smooth", block: "center" });
      ta.focus({ preventScroll: true }); ta.setSelectionRange(ta.value.length, ta.value.length);
    }));
    app.querySelectorAll("[data-del]").forEach((b) => b.addEventListener("click", () => {
      if (!confirm("Ta bort meddelandet för alla?")) return;
      run(() => (funk.lock.set ? msgPublish({ op: "del", id: b.dataset.del }) : funkChangeMessages((list) => list.filter((x) => x.id !== b.dataset.del), "Ta bort meddelande")), "Borttaget.");
    }));
    if (PUSH && pushKey() && funk.subscribers === undefined) {
      funk.subscribers = null;
      funkPushApi("/stats").then((r) => { funk.subscribers = r.subscribers; if (onFunk() && !document.querySelector("input:focus, textarea:focus")) render(); }).catch(() => {});
    }
    if (funk.lock === undefined && !funk.lockLoading) {
      funk.lockLoading = true;
      msgLoadLock().then(() => { funk.lockLoading = false; loadMessages().then(render); });
    }
  }

  // ---------- arbetsschemat för föräldrarna (#funk/arbete) ----------
  // Hämtas från notistjänsten (/work), som läser listan Arbetsschema i SharePoint. Namnen finns bara bakom inloggningen.
  // Det valda namnet och senast hämtade schemat sparas i telefonen (för dålig täckning) och tas bort vid utloggning.
  const WORK_FAV = "thhcup.workNames", WORK_CACHE = "thhcup.workCache";
  const readLS = (k) => { try { return JSON.parse(localStorage.getItem(k)); } catch (e) { return null; } };
  const writeLS = (k, v) => { try { v == null ? localStorage.removeItem(k) : localStorage.setItem(k, JSON.stringify(v)); } catch (e) {} };
  const workKey = (s) => String(s).normalize("NFC").trim().toLowerCase().replace(/\s+/g, " ");
  const workFavs = () => readLS(WORK_FAV) || [];
  const isAll = (n) => workKey(n) === "alla"; // gemensamma pass visas för alla
  const isWorkFav = (n) => workFavs().some((x) => workKey(x) === workKey(n));
  const workData = () => { if (funk.work === undefined) funk.work = readLS(WORK_CACHE); return funk.work; };
  const workShifts = () => (workData() || {}).shifts || [];
  const workNames = () => { const o = {}; workShifts().forEach((s) => s.people.filter((p) => !isAll(p)).forEach((p) => { o[workKey(p)] = o[workKey(p)] || p; })); return Object.values(o).sort((a, b) => a.localeCompare(b, "sv")); };
  const onWork = () => location.hash === "#funk/arbete";
  function loadWork() {
    if (!PUSH || !pushKey() || funk.workLoading) return;
    funk.workLoading = true; funk.workAt = Date.now();
    funkPushApi("/work").then((r) => {
      if (!funk.data) return; // utloggad under tiden
      funk.workOffline = false;
      const old = workData();
      if (old && old.time && r.time && r.time < old.time) return; // servern kan visa en äldre version i någon minut
      funk.work = r; writeLS(WORK_CACHE, r);
    }).catch(() => { funk.workOffline = true; })
      .then(() => { funk.workLoading = false; if (onFunk() && !document.querySelector("input:focus, textarea:focus, select:focus")) { const y = window.scrollY; render(); window.scrollTo(0, y); } });
  }
  // Talar om för notistjänsten vilka namn telefonen följer. funk.workSync: undefined | "busy" | "ok" | "err"
  async function workFollow() {
    if (!PUSH || !pushKey() || !pushState.sub) return;
    const names = workFavs(), sig = JSON.stringify([pushState.sub.endpoint, names]);
    if (funk.workSig === sig) return;
    funk.workSig = sig; funk.workSync = "busy";
    try { await funkPushApi("/work/follow", { endpoint: pushState.sub.endpoint, names }); if (funk.workSig === sig) funk.workSync = "ok"; }
    catch (e) { if (funk.workSig === sig) { funk.workSig = ""; funk.workSync = "err"; } }
    const el = document.getElementById("push-card"); if (el && onWork()) { el.outerHTML = pushCard(); bindPush(); }
  }
  // Talar om vilka namn som är valda på enheten, även utan notiser (för adminvyn). Högst en gång per dygn eller när
  // något ändrats, och först en stund efter ett tryck så att flera val blir ett anrop. Id:t är inte statistikens.
  const WORK_ID = "thhcup.workId", WORK_SENT = "thhcup.workSent";
  function workPick() {
    clearTimeout(funk.pickTimer);
    if (!PUSH || !pushKey() || new URLSearchParams(location.search).has("now")) return;
    const names = workFavs(), push = pushIsOn(), sig = JSON.stringify([new Date().toISOString().slice(0, 10), names, push]);
    if (readLS(WORK_SENT) === sig || (!names.length && !readLS(WORK_ID))) return;
    funk.pickTimer = setTimeout(async () => {
      if (!pushKey()) return; // utloggad under tiden
      let id = readLS(WORK_ID); if (!id) writeLS(WORK_ID, id = newId());
      try { await funkPushApi("/work/pick", { id, names, os: osCode(), push }); if (readLS(WORK_ID) === id) writeLS(WORK_SENT, sig); } catch (e) {} // nytt försök nästa gång sidan ritas
    }, 1200);
  }
  function workForget() { // vid utloggning
    writeLS(WORK_FAV, null); writeLS(WORK_CACHE, null);
    clearTimeout(funk.pickTimer);
    const id = readLS(WORK_ID); if (id && PUSH && pushKey()) funkPushApi("/work/pick", { id, names: [] }).catch(() => {});
    writeLS(WORK_ID, null); writeLS(WORK_SENT, null);
    workFollow();
    funk.work = undefined; funk.workAt = 0; funk.workAll = funk.workPick = false; funk.workSig = "";
  }
  // Passets datum: ur dagens rubrik ("fredag 8 januari", "8/1"), annars cupdagen. null = går inte att tolka.
  function workDate(s) {
    if (!s.day) return C.date;
    const m = s.day.match(/(\d{1,2})\s*\/\s*(\d{1,2})/), w = s.day.toLowerCase().match(/(\d{1,2})\.?\s+(jan|feb|mar|apr|maj|jun|jul|aug|sep|okt|nov|dec)/);
    const mon = m ? +m[2] : w ? ["jan", "feb", "mar", "apr", "maj", "jun", "jul", "aug", "sep", "okt", "nov", "dec"].indexOf(w[2]) + 1 : 0;
    if (!mon) return /lördag/i.test(s.day) ? C.date : null;
    return `${+C.date.slice(0, 4) - (mon > 7 ? 1 : 0)}-${String(mon).padStart(2, "0")}-${String(m ? m[1] : w[1]).padStart(2, "0")}`;
  }
  function workState(s) {
    const d = workDate(s); if (!d || !/^\d/.test(s.start)) return ""; // "Hela dagen"
    const t = now(), from = new Date(`${d}T${s.start}:00`), to = new Date(`${d}T${s.end === "klart" ? "23:59" : s.end || s.start}:00`);
    return t >= to ? "past" : t >= from ? "now" : "next";
  }
  const myShifts = () => workShifts().filter((s) => s.people.some((p) => isWorkFav(p) || isAll(p)));
  const workTime = (s) => `${s.start}${s.end ? "–" + s.end : ""}`;
  function workTile() {
    if (!workShifts().length) return workData() && workData().connected === false ? "Kommer snart" : "Se när du jobbar";
    if (!workFavs().length) return "Välj spelare och se era pass";
    const left = myShifts().filter((x) => /now|next/.test(workState(x))), s = left.find((x) => x.people.some(isWorkFav)) || left[0];
    return s ? `${workState(s) === "now" ? "Nu" : "Nästa"}: ${s.day && workDate(s) !== C.date ? s.day + " " : ""}${workTime(s)} ${s.task}` : "Inga fler pass";
  }
  function workList(list, all) {
    const favs = workFavs(), days = [...new Set(list.map((s) => s.day))], first = all ? null : list.find((s) => workState(s) === "next");
    return days.map((d) => `${d ? `<h4 class="work-day">${cap(d)}</h4>` : ""}${list.filter((s) => s.day === d).map((s) => {
      const st = workState(s), who = all ? [] : s.people.filter(isWorkFav), others = s.people.filter((p) => all || (!isWorkFav(p) && !isAll(p)));
      const notes = all ? [] : [...new Set(s.people.filter((p) => isWorkFav(p) || isAll(p)).map((p) => (s.notes || {})[workKey(p)]).filter(Boolean))];
      return `<div class="work-shift${st === "past" ? " past" : ""}${st === "now" || s === first ? " cur" : ""}${all && s.people.some(isWorkFav) ? " mine" : ""}">
        <b class="work-time">${esc(workTime(s))}</b>
        <div><b>${esc(s.task || "Arbetspass")}</b>${st === "now" ? ` <span class="work-tag">Nu</span>` : s === first ? ` <span class="work-tag">Nästa</span>` : ""}
          ${s.place ? `<small>${esc(s.place)}</small>` : ""}${notes.map((n) => `<small class="work-note">${esc(n)}</small>`).join("")}${favs.length > 1 && who.length ? `<small><b>${listJoin(who.map(esc))}</b></small>` : ""}
          ${s.people.some(isAll) && !all ? `<small>Alla hjälps åt</small>` : ""}${others.length ? `<small>${all ? "" : "Tillsammans med "}${listJoin(others.map((p) => (isWorkFav(p) ? `<b>★ ${esc(p)}</b>` : esc(p))))}</small>` : ""}</div></div>`; }).join("")}`).join("");
  }
  const WORK_SEEN = `<p class="muted work-seen">Den som ansvarar för cupen kan se vilka namn som är valda.</p>`;
  function funkWorkSection() {
    const w = workData(), favs = workFavs(), names = workNames(), head = `<h3>📋 Arbetsschema</h3>`;
    if (!w) return `<section class="card info-card">${head}<p class="muted" style="margin:0">${funk.workOffline || !PUSH || !pushKey() ? "Schemat kunde inte hämtas just nu. Försök igen om en stund." : "Hämtar schemat…"}</p></section>`;
    if (!w.shifts.length) return `<section class="card info-card">${head}<p class="muted" style="margin:0">${w.error ? `Schemat kunde inte läsas: ${esc(w.error)}` : "Schemat är inte klart än. Det visas här så fort det är på plats."}</p></section>`;
    const stale = funk.workOffline ? "Ingen kontakt just nu, så det senast hämtade schemat visas." : w.error ? `SharePoint-listan kunde inte läsas, så det senast hämtade schemat visas. ${esc(w.error)}` : "";
    const upd = new Date(w.time), info = isNaN(upd) ? "" : `<p class="muted work-upd">Schemat ändrades senast ${upd.getDate()}/${upd.getMonth() + 1} kl ${clock(w.time)}.</p>`;
    const warn = stale ? `<div class="funk-warn">${ICON.target}<span>${stale}</span></div>` : "";
    if (!favs.length || funk.workPick) return `${warn}<section class="card info-card"><h3>📋 Välj spelare</h3>
      <p style="margin:0 0 10px">Tryck på ditt barns namn så visas bara er familjs pass. Har du flera barn i laget kan du välja flera namn.</p>
      ${WORK_SEEN}
      <input class="select" type="search" id="work-search" placeholder="Sök namn" aria-label="Sök namn" autocomplete="off">
      <div class="work-names">${names.map((n) => `<button type="button" class="work-name${isWorkFav(n) ? " on" : ""}" data-work-fav="${esc(n)}" aria-pressed="${isWorkFav(n)}"><span class="star${isWorkFav(n) ? " on" : ""}">${ICON.star}</span>${esc(n)}</button>`).join("")}</div>
      ${favs.length ? `<button type="button" class="btn work-done" id="work-done">Visa våra pass</button>` : ""}</section>`;
    const mine = myShifts(), lost = favs.filter((f) => !names.some((n) => workKey(n) === workKey(f)));
    return `${warn}<section class="card info-card"><h3>📋 Våra pass <small><button type="button" class="linkbtn" id="work-change">Byt namn</button></small></h3>
      <p class="work-who">★ ${listJoin(favs.map(esc))}</p>
      ${WORK_SEEN}
      ${lost.length ? `<p class="muted" style="margin:0 0 10px">${listJoin(lost.map(esc))} finns inte i schemat just nu.</p>` : ""}
      ${workList(mine)}${info}</section>
      ${pushCard()}
      <section class="card info-card"><h3>Hela schemat <small><button type="button" class="linkbtn" id="work-all">${funk.workAll ? "Dölj" : "Visa"}</button></small></h3>
      ${funk.workAll ? workList(workShifts(), true) : `<p class="muted" style="margin:0">Se alla pass och vilka som jobbar.</p>`}</section>`;
  }
  function bindWork() {
    const on = (id, fn) => { const el = document.getElementById(id); if (el) el.addEventListener("click", fn); };
    if (workFavs().length) { if (pushState.checked) { workFollow(); workPick(); } else pushCheck().then(() => { workFollow(); workPick(); }); } // håller kopplingen färsk
    else workPick();
    if (!onWork()) return;
    bindPush();
    on("work-change", () => { funk.workPick = true; render(); window.scrollTo(0, 0); });
    on("work-done", () => { funk.workPick = false; render(); window.scrollTo(0, 0); });
    on("work-all", () => { funk.workAll = !funk.workAll; render(); });
    const q = document.getElementById("work-search");
    if (q) q.addEventListener("input", () => app.querySelectorAll("[data-work-fav]").forEach((b) => { b.hidden = !workKey(b.dataset.workFav).includes(workKey(q.value)); }));
    app.querySelectorAll("[data-work-fav]").forEach((b) => b.addEventListener("click", () => {
      const n = b.dataset.workFav, y = window.scrollY, f = workFavs();
      // Namn som försvunnit ur schemat rensas när man väljer om.
      writeLS(WORK_FAV, (isWorkFav(n) ? f.filter((x) => workKey(x) !== workKey(n)) : f.concat(n).slice(-6)).filter((x) => workNames().some((m) => workKey(m) === workKey(x))));
      if (!f.length) { funk.workPick = false; render(); window.scrollTo(0, 0); } // första valet: direkt till passen
      else { funk.workPick = true; render(); window.scrollTo(0, y); }
      workFollow(); workPick();
    }));
  }

  // ---------- laguppställningarna (#funk/lag) ----------
  // Hämtas från notistjänsten (/squads), som läser uttagningen för cupdagen ur Lagappen. Bara lag och namn skickas hit.
  // Man följer laget med samma ★ som i resten av appen, inte enskilda barn.
  const SQUAD_CACHE = "thhcup.squadCache";
  const squadData = () => { if (funk.squads === undefined) funk.squads = readLS(SQUAD_CACHE); return funk.squads; };
  const squadIds = () => Object.keys(C.teams).filter((id) => team(id).club === C.homeClub).sort((a, b) => team(a).team.localeCompare(team(b).team, "sv", { numeric: true }));
  const squadOf = (id) => ((squadData() || {}).teams || {})[team(id).team.replace(/\D/g, "")] || [];
  const onSquads = () => location.hash === "#funk/lag";
  function squadForget() { writeLS(SQUAD_CACHE, null); funk.squads = undefined; funk.squadsAt = 0; } // vid utloggning
  function loadSquads() {
    if (!PUSH || !pushKey() || funk.squadsLoading) return;
    funk.squadsLoading = true; funk.squadsAt = Date.now();
    funkPushApi("/squads").then((r) => {
      if (!funk.data) return; // utloggad under tiden
      funk.squadsOffline = false;
      const old = squadData();
      if (old && old.time && r.time && r.time < old.time) return; // servern kan visa en äldre version i någon minut
      funk.squads = r; writeLS(SQUAD_CACHE, r);
    }).catch(() => { funk.squadsOffline = true; })
      .then(() => { funk.squadsLoading = false; if (onFunk() && !document.querySelector("input:focus, textarea:focus, select:focus")) { const y = window.scrollY; render(); window.scrollTo(0, y); } });
  }
  function squadTile() {
    const mine = squadIds().filter(isFav);
    return mine.length ? `Du följer ${listJoin(mine.map((id) => team(id).team))}` : "Se vilket lag ditt barn spelar i";
  }
  function funkSquadSection() {
    const q = squadData(), ids = squadIds(), total = q ? ids.reduce((n, id) => n + squadOf(id).length, 0) : 0, head = `<h3>🏒 Laguppställning</h3>`;
    if (!q) return `<section class="card info-card">${head}<p class="muted" style="margin:0">${funk.squadsOffline || !PUSH || !pushKey() ? "Laguppställningen kunde inte hämtas just nu. Försök igen om en stund." : "Hämtar laguppställningen…"}</p></section>`;
    if (!total) return `<section class="card info-card">${head}<p class="muted" style="margin:0">${q.error ? "Laguppställningen kunde inte läsas just nu. Försök igen om en stund." : "Uttagningen är inte klar än. Den visas här så fort den är gjord i Lagappen."}</p></section>`;
    const stale = funk.squadsOffline || q.error ? `<div class="funk-warn">${ICON.target}<span>Lagappen kunde inte nås just nu, så den senast hämtade laguppställningen visas.</span></div>` : "";
    const upd = new Date(q.time), row = (n) => `<li>${esc(n)}</li>`;
    return `${stale}<section class="card info-card">${head}
        <p style="margin:0">Här ser du vilket lag ditt barn spelar i. Tryck på ★ för att följa laget, så får du matchnotiser för det.</p></section>
      <div class="squad-grid">${ids.map((id) => { const l = squadOf(id), gs = gamesFor(id); return `<section class="card info-card squad">
        <div class="squad-head"><a href="#lag/${id}">${avatar(id)}<span><b>THH ${esc(team(id).team)}</b><small>${esc(C.groups[team(id).group].name)} · ${gs.length} matcher · första ${gs[0].round.start}</small></span></a>
          <button type="button" class="star${isFav(id) ? " on" : ""}" data-fav="${id}" aria-pressed="${isFav(id)}" aria-label="Följ THH ${esc(team(id).team)}">${ICON.star}</button></div>
        ${l.length ? `<ul class="squad-names">${l.map(row).join("")}</ul>` : `<p class="muted" style="margin:10px 0 0">Ingen uttagen än.</p>`}</section>`; }).join("")}</div>
      ${(q.unplaced || []).length ? `<section class="card info-card squad"><h3>Lag inte bestämt än</h3><ul class="squad-names">${q.unplaced.map(row).join("")}</ul></section>` : ""}
      ${ids.some(isFav) ? pushCard() : ""}
      <p class="muted" style="margin:14px 0 0;font-size:13px">Hämtas från Lagappen${isNaN(upd) || !q.time ? "" : ` och ändrades senast ${upd.getDate()}/${upd.getMonth() + 1} kl ${clock(q.time)}`}. Syns bara för funktionärer.</p>`;
  }
  function bindSquads() {
    if (!onSquads()) return;
    bindPush();
    app.querySelectorAll("[data-fav]").forEach((b) => b.addEventListener("click", () => { const y = window.scrollY; toggleFav(b.dataset.fav); render(); window.scrollTo(0, y); }));
  }

  function viewFunk(arg) {
    if (!window.crypto || !crypto.subtle) {
      app.innerHTML = `<div class="card empty">Funktionärsdelen kräver en säker anslutning (https).</div>`;
      return;
    }
    if (!funk.data) {
      if (!funk.tried) { funk.tried = true; app.innerHTML = `<div class="card empty">Laddar…</div>`; funkResume().then(() => render()); return; }
      app.innerHTML = `<div class="stack funk-login">
        <h2 class="section-title">Funktionär</h2>
        <form class="card" id="funk-form" style="padding:18px">
          <p style="margin:0 0 14px">Logga in för att se funktionärsinformation: arbetsschema, lunchsittningar, omklädningsrum och kontakter.</p>
          <label class="fl">E-post<input class="select" type="email" name="email" autocomplete="username" required></label>
          <label class="fl">Lösenord<input class="select" type="password" name="password" autocomplete="current-password" required></label>
          <label class="fl-check"><input type="checkbox" name="remember" checked> Håll mig inloggad på den här enheten</label>
          ${funk.error ? `<p class="funk-err">${esc(funk.error)}</p>` : ""}
          <button class="btn" type="submit" ${funk.busy ? "disabled" : ""}>${funk.busy ? "Loggar in…" : "Logga in"}</button>
        </form>
        <p class="muted" style="font-size:13px;margin:0">Saknar du inloggning? Kontakta ${esc(C.contact.name)}.</p>
      </div>`;
      document.getElementById("funk-form").addEventListener("submit", async (ev) => {
        ev.preventDefault();
        if (document.activeElement) document.activeElement.blur();
        const fd = new FormData(ev.target);
        funk.busy = true; funk.error = ""; render();
        try { await funkLogin(fd.get("email"), fd.get("password"), !!fd.get("remember")); }
        catch (e) { funk.error = e.message || "Inloggningen misslyckades."; }
        funk.busy = false; render();
      });
      return;
    }

    const D = funk.data;
    // Hämtas när sidan öppnas och på nytt om det var mer än en minut sedan, så att ändringar i listan syns.
    if (PUSH && pushKey() && Date.now() - (funk.phonesAt || 0) > 60000) { funk.phonesAt = Date.now(); loadPhones(); }
    if (PUSH && pushKey() && Date.now() - (funk.workAt || 0) > 60000) loadWork();
    if (PUSH && pushKey() && Date.now() - (funk.squadsAt || 0) > 60000) loadSquads();
    const num = (n) => (n == null || n === "" ? null : +n);
    const clubs = clubList();
    const clubOf = (id) => team(id).club;
    // Anmälningslistan i SharePoint gäller för kontaktperson, mejl och mobil. Antal och allergier tas därifrån
    // bara för klubbar som saknas i funktionärsfilen (där finns rättade antal).
    const signups = (funk.phones && funk.phones.list && funk.phones.list.clubs) || {};
    const cd = (club) => { const l = signups[club] || {}, own = (D.clubs || {})[club];
      const out = { ...(C.clubCounts || {})[club], ...l, ...own };
      for (const k of ["contact", "email", "phone"]) if (l[k]) out[k] = l[k];
      return out; };
    const cname = (club) => (club === "THH" ? "Tyresö Hanviken Hockey" : club);
    // Klubbens antal fördelas jämnt på klubbens lag (resten på de första lagen).
    const perTeam = (id, k) => {
      const tot = num(cd(clubOf(id))[k]); if (tot == null) return null;
      const ids = clubs.find((c) => c.club === clubOf(id)).ids, i = ids.indexOf(id);
      return Math.floor(tot / ids.length) + (i < tot % ids.length ? 1 : 0);
    };
    const est = (id) => clubs.find((c) => c.club === clubOf(id)).ids.length > 1;
    const show = (n, approx) => (n == null ? `<span class="tbd">–</span>` : `${approx ? "≈" : ""}${n}`);
    const sumT = (ids, k) => ids.reduce((a, id) => a + (perTeam(id, k) || 0), 0);
    const missT = (ids) => ids.some((id) => perTeam(id, "players") == null || perTeam(id, "leaders") == null);
    const approxT = (ids) => {
      // Ungefärligt om någon klubb bara har en del av sina lag i gruppen.
      const by = {}; ids.forEach((id) => { by[clubOf(id)] = (by[clubOf(id)] || 0) + 1; });
      return Object.keys(by).some((c) => by[c] < clubs.find((x) => x.club === c).ids.length);
    };
    const totals = (ids) => { const pre = missT(ids) ? "minst " : approxT(ids) ? "≈ " : "";
      return `<div class="funk-tot"><span><b>${pre}${sumT(ids, "players")}</b> spelare</span><span><b>${pre}${sumT(ids, "leaders")}</b> ledare</span><span><b>${pre}${sumT(ids, "players") + sumT(ids, "leaders")}</b> totalt</span></div>`; };
    const allIds = Object.keys(C.teams);
    const P = clubs.reduce((a, c) => a + (num(cd(c.club).players) || 0), 0), L = clubs.reduce((a, c) => a + (num(cd(c.club).leaders) || 0), 0);
    const missingClubs = clubs.filter((c) => num(cd(c.club).players) == null || num(cd(c.club).leaders) == null);
    const pre = missingClubs.length ? "minst " : "";
    const allergyFor = (club) => cd(club).allergies ? `<div class="funk-allergy">⚠️ ${esc(cd(club).allergies)}</div>` : "";

    const lunches = C.schedule.filter((e) => e.type === "lunch");
    const rooms = {};
    for (const { club } of clubs) { const r = lockerFor(club) || "Ej tilldelat"; (rooms[r] = rooms[r] || []).push(club); }
    const roomKeys = Object.keys(rooms).sort((a, b) => (a === "Ej tilldelat") - (b === "Ej tilldelat") || a.localeCompare(b, "sv", { numeric: true }));
    const clubSpan = (club) => { const g = clubs.find((c) => c.club === club).ids.flatMap(gamesFor).map((x) => x.round);
      return `${g.map((r) => r.start).sort()[0]}–${g.map((r) => r.end).sort().pop()}`; };
    const times = C.schedule.filter((e) => e.type !== "round" && e.type !== "lunch");
    const contacts = (D.contacts || []).concat(clubs.filter((c) => cd(c.club).contact || cd(c.club).email || cd(c.club).phone)
      .map((c) => { const r = phoneFor(c.club);
        return { name: cd(c.club).contact || "", role: cname(c.club), club: c.club, email: cd(c.club).email, phone: cd(c.club).phone || (r && r.phone) || "", listed: !!(signups[c.club] || {}).phone, reply: r, editable: true }; }));
    funk.smsTo = contacts.filter((x) => x.editable).map((x) => ({ name: x.name, role: x.role, phone: x.phone, team: clubs.find((c) => c.club === x.club).ids[0] }));
    const ph = funk.phones && funk.phones.phones ? funk.phones : null;
    const withPhone = contacts.filter((x) => x.editable && x.phone).length, clubContacts = contacts.filter((x) => x.editable).length;

    // Varje sak har en egen undersida (#funk/<id>) som nås från knappmenyn på #funk.
    const pages = {
      arbete: () => funkWorkSection(),
      lag: () => funkSquadSection(),
      meddelanden: () => funkMessagesSection(),
      tid: () => funkDelaySection(),
      lunch: () => `<section class="card info-card"><h3>${ICON.food} Lunchsittningar</h3>
        <div class="funk-list">${lunches.map((l) => { const ids = l.teams.map(([t]) => t); return `<div class="funk-block">
          <div class="funk-head"><b>Kl ${l.start}</b><span>${ids.length} lag</span></div>
          ${lunchNotifyRow(l)}
          ${ids.map((id) => `<div class="funk-row"><a href="#lag/${id}" class="funk-team">${avatar(id)}<span>${esc(teamName(id))}</span></a>
            <span class="funk-n">${show(perTeam(id, "players"), est(id))}<small>spel.</small></span><span class="funk-n">${show(perTeam(id, "leaders"), est(id))}<small>led.</small></span></div>${allergyFor(clubOf(id))}`).join("")}
          ${totals(ids)}</div>`; }).join("")}</div>
        <p class="muted" style="font-size:13px;margin:10px 0 0">≈ = klubbens antal är fördelat jämnt på klubbens lag.</p>
      </section>`,
      rum: () => `<section class="card info-card"><h3>${ICON.door} Omklädningsrum</h3>
        <div class="funk-list">${roomKeys.map((r) => { const cl = rooms[r]; const ids = cl.flatMap((c) => clubs.find((x) => x.club === c).ids); return `<div class="funk-block${r === "Ej tilldelat" ? " tbd" : ""}">
          <div class="funk-head"><b>${r === "Ej tilldelat" ? "Ej tilldelat än" : `Rum ${esc(r)}`}</b><span>${cl.length} ${cl.length === 1 ? "klubb" : "klubbar"} · ${ids.length} lag</span></div>
          ${cl.map((club) => `<div class="funk-row"><span class="funk-team">${avatar(clubs.find((x) => x.club === club).ids[0])}<span>${esc(cname(club))}<small>${clubs.find((x) => x.club === club).ids.length} lag · ${clubSpan(club)}</small></span></span>
            <span class="funk-n">${show(num(cd(club).players))}<small>spel.</small></span><span class="funk-n">${show(num(cd(club).leaders))}<small>led.</small></span></div>`).join("")}
          ${totals(ids)}</div>`; }).join("")}</div>
        <p class="muted" style="font-size:13px;margin:10px 0 0">Tiden visar klubbens första nedsläpp och sista matchslut.</p>
      </section>`,
      halltider: () => `<section class="card info-card"><h3>${ICON.cal} Hålltider</h3>
        <div class="funk-times">
          ${(C.morning || []).map((m) => ({ t: m.time, h: `<b>${esc(m.time)}</b><span>${esc(m.title)}</span>` })).concat([{ t: C.schedule[0].start, h: `<b>${C.schedule[0].start}</b><span>Första nedsläpp</span>` }])
            .concat(times.map((e) => ({ t: e.start, h: `<b>${e.start}–${e.end}</b><span>${e.type === "puck" ? "Puckkastning" : "Spolning"}</span>` })))
            .concat(lunches.map((l) => ({ t: l.start, h: `<b>${l.start}</b><span>Lunch, ${l.teams.length} lag</span>` })))
            .concat([{ t: rounds[rounds.length - 1].end, h: `<b>${rounds[rounds.length - 1].end}</b><span>Sista matchen slut</span>` }])
            .sort((a, b) => toMin(a.t) - toMin(b.t)).map((x) => `<div>${x.h}</div>`).join("")}
        </div>
      </section>`,
      klubbar: () => `${missingClubs.length ? `<div class="funk-warn">${ICON.target}<span>Antal saknas för <b>${missingClubs.map((c) => esc(c.club)).join(", ")}</b> – summorna är därför minimivärden.</span></div>` : ""}
      <section class="stats">
        <div class="card stat"><b>${allIds.length}</b><span>lag</span></div>
        <div class="card stat"><b>${pre}${P}</b><span>spelare</span></div>
        <div class="card stat"><b>${pre}${L}</b><span>ledare</span></div>
        <div class="card stat"><b>${pre}${P + L}</b><span>personer</span></div>
      </section>
      <section class="card info-card"><h3>${ICON.shield} Klubbar</h3>
        <div class="funk-list">${clubs.map(({ club, ids }) => `<div class="funk-row">
          <span class="funk-team">${avatar(ids[0])}<span>${esc(cname(club))}<small>${ids.length} lag</small></span></span>
          <span class="funk-n">${show(num(cd(club).players))}<small>spel.</small></span><span class="funk-n">${show(num(cd(club).leaders))}<small>led.</small></span></div>${allergyFor(club)}`).join("")}
          <div class="funk-tot"><span><b>${pre}${P}</b> spelare</span><span><b>${pre}${L}</b> ledare</span><span><b>${pre}${P + L}</b> totalt</span></div></div>
      </section>`,
      skyltar: () => `<section class="card info-card"><h3>${ICON.print} Skyltar att skriva ut</h3>
        <div class="btn-row"><a class="btn ghost" href="#skylt-rum">${ICON.print} Omklädningsrum – dörrskyltar</a><a class="btn ghost" href="#skylt-hyllan">${ICON.print} Hyllan – endast ledare</a><a class="btn ghost" href="#affisch">${ICON.print} Affisch med QR-kod</a></div></section>`,
    };
    // Ett kort per kontakt: klubb och namn överst, stora knappar för att ringa, SMS:a och mejla, uppgifterna i klartext under.
    const contactCard = (x) => {
      const title = x.editable ? x.role : x.name || x.role || "–", sub = x.editable ? x.name || "Kontaktperson saknas" : x.name ? x.role : "";
      const edit = (cls, text) => `<button class="${cls}" data-phone-club="${esc(x.club)}" data-phone-name="${esc(x.name)}" data-phone-email="${esc(x.email || "")}" data-phone-cur="${esc(x.phone || "")}">${text}</button>`;
      const canEdit = x.editable && ph && !x.listed, tel = esc(telHref(x.phone || ""));
      const acts = [
        x.phone ? `<a class="btn" href="tel:${tel}" aria-label="Ring ${esc(x.name || title)}">${ICON.phone} Ring</a><a class="btn ghost" href="sms:${tel}" aria-label="SMS:a ${esc(x.name || title)}">${ICON.chat} SMS</a>` : canEdit ? edit("btn ghost", "+ Lägg till nummer") : "",
        x.email ? `<a class="btn ghost" href="mailto:${esc(x.email)}" aria-label="Mejla ${esc(x.name || title)}">${ICON.mail} Mejla</a>` : ""].join("");
      return `<article class="card contact-card">
        <div class="contact-head">${x.editable ? avatar(clubs.find((c) => c.club === x.club).ids[0]) : `<span class="av" aria-hidden="true">${esc(title.split(/\s+/).map((w) => w[0]).slice(0, 2).join("").toUpperCase())}</span>`}
          <div><h4>${esc(title)}</h4>${sub ? `<p>${esc(sub)}</p>` : ""}</div></div>
        ${acts ? `<div class="contact-acts">${acts}</div>` : ""}
        <div class="contact-info">${x.phone ? `<span><b>${esc(x.phone)}</b>${canEdit ? edit("linkbtn", "Ändra") : ""}</span>` : x.editable && ph ? `<span class="contact-miss">Mobilnummer saknas</span>` : ""}${x.email ? `<span>${esc(x.email)}</span>` : ""}</div>
        ${!x.listed && x.reply && x.reply.phone && x.reply.from && x.email && x.reply.from !== String(x.email).toLowerCase() ? `<p class="phone-note">Nummer från svar av ${esc(x.reply.fromName || x.reply.from)}</p>` : ""}
        ${!x.phone && x.reply && !x.reply.phone && x.reply.snippet ? `<p class="phone-note">✉️ Svarade utan mobilnummer: ”${esc(x.reply.snippet.slice(0, 160))}”</p>` : ""}
      </article>`;
    };
    const contactGroup = (name, list) => (list.length ? `<section><h3 class="contact-group">${name}</h3><div class="contact-grid">${list.map(contactCard).join("")}</div></section>` : "");
    if (contacts.length) pages.kontakter = () => `<h2 class="section-title">Kontakter</h2>
      ${ph && ph.list && !ph.list.ok ? `<div class="funk-warn">${ICON.target}<span>Anmälningslistan kunde inte läsas just nu, så senast hämtade uppgifter visas.</span></div>` : ""}
      ${contactGroup("Cupens kontakter", contacts.filter((x) => !x.editable))}
      ${contactGroup("Klubbarnas kontaktpersoner", contacts.filter((x) => x.editable).sort((a, b) => a.role.localeCompare(b.role, "sv")))}
      ${ph ? `<p class="muted" style="margin:12px 0 0;font-size:13px">Mobilnummer finns till ${withPhone} av ${clubContacts} klubbar. De hämtas från kolumnen Mobil i anmälningslistan, annars från svar på utskicket. Syns bara för funktionärer.</p>` : ""}`;
    if (PUSH && pushKey()) { pages.anvandning = () => funkUsageSection(); pages.admin = () => funkAdminSection(); }
    if ((D.notes || []).length) pages.anteckningar = () => `<section class="card info-card"><h3>Anteckningar</h3><ul>${D.notes.map((n) => `<li>${esc(n)}</li>`).join("")}</ul></section>`;

    const locked = funk.lock && funk.lock.set && !funk.lock.open;
    const menu = [
      ["Skicka ut", [
        ["meddelanden", "📣", "Meddelanden", locked ? "🔒 Kräver lösenord" : messages.length ? `${messages.length} ${messages.length === 1 ? "publicerat" : "publicerade"} nu` : "Skriv till alla i appen"],
        ["tid", "⏱", "Tidsjustering", delay.min ? `Nu: ${delayText(delay.min)}` : locked ? "🔒 Kräver lösenord" : "Nu: enligt schema"]]],
      ["Under dagen", [
        ["lag", "🏒", "Laguppställning", squadTile()],
        ["arbete", "📋", "Arbetsschema", workTile()],
        ["lunch", ICON.food, "Lunch", `${lunches.length} sittningar`],
        ["rum", ICON.door, "Omklädnings&shy;rum", "Vem är i vilket rum"],
        ["halltider", ICON.cal, "Hålltider", "Dagens tider"],
        ["kontakter", ICON.phone, "Kontakter", "Ring, SMS:a eller mejla"]]],
      ["Mer", [
        ["klubbar", ICON.shield, "Klubbar och antal", `${pre ? "Minst " : ""}${P + L} personer`],
        ["skyltar", ICON.print, "Skyltar", "Att skriva ut"],
        ["anvandning", "📊", "Användning", "Statistik för appen"],
        ["anteckningar", "📝", "Anteckningar", "Bra att veta"]]],
    ];
    app.innerHTML = Object.hasOwn(pages, arg || "") ? `<div class="stack funk">
      <p class="funk-back">${arg === "admin" ? `<a class="btn ghost" href="#funk/anvandning">${ICON.back} Användning</a>` : `<a class="btn ghost" href="#funk">${ICON.back} Funktionärsmenyn</a>`}</p>
      ${pages[arg]()}
    </div>` : `<div class="stack funk">
      <h2 class="section-title">Funktionär <small><button class="linkbtn" id="funk-out">Logga ut</button></small></h2>
      ${menu.map(([title, items]) => `<nav class="funk-menu" aria-label="${title}"><h3>${title}</h3><div class="funk-tiles">${items.filter(([id]) => pages[id]).map(([id, ico, name, sub]) =>
        `<a class="card funk-tile${/^(lag|arbete)$/.test(id) ? " wide" : ""}" href="#funk/${id}"><i aria-hidden="true">${ico}</i><b>${name}</b>${sub ? `<small>${esc(sub)}</small>` : ""}</a>`).join("")}</div></nav>`).join("")}
      ${D.updated ? `<p class="muted" style="font-size:12.5px;text-align:center;margin:0">Uppdaterad ${esc(D.updated)}</p>` : ""}
    </div>`;
    const out = document.getElementById("funk-out");
    if (out) out.addEventListener("click", () => { workForget(); squadForget(); funkLogout(); funk.tried = true; render(); });
    app.querySelectorAll("[data-phone-club]").forEach((b) => b.addEventListener("click", async () => {
      const v = prompt(`Mobilnummer till ${b.dataset.phoneName || b.dataset.phoneClub} (lämna tomt för att ta bort):`, b.dataset.phoneCur || "");
      if (v === null) return;
      try { await funkPushApi("/phones", { club: b.dataset.phoneClub, name: b.dataset.phoneName, email: b.dataset.phoneEmail, phone: v.trim() }); funk.phonesAt = 0; render(); }
      catch (e) { alert("Kunde inte spara: " + e.message); }
    }));
    bindFunkMessages();
    bindLunchNotify();
    bindWork();
    bindSquads();
    bindAdmin();
  }

  // ---------- QR-kod och affisch ----------
  // Lokalt (test) visas den publicerade adressen, så att affischen aldrig får "localhost".
  const appUrl = () => (/\.github\.io$/.test(location.hostname) || !C.appUrl ? location.origin + location.pathname.replace(/index\.html$/, "") : C.appUrl);
  function loadQR() {
    if (window.qrcode) return Promise.resolve();
    return new Promise((ok, fail) => { const sc = document.createElement("script"); sc.src = "assets/vendor/qrcode.js"; sc.onload = ok; sc.onerror = fail; document.head.appendChild(sc); });
  }
  async function fillQR(root = app) {
    const els = root.querySelectorAll("[data-qr]");
    if (!els.length) return;
    try { await loadQR(); } catch (e) { return; }
    els.forEach((el) => {
      // Högsta felkorrigering (H, ~30 %) så att THH-loggan i mitten inte gör koden oläslig.
      const q = window.qrcode(0, "H"); q.addData(el.dataset.qr); q.make();
      el.innerHTML = q.createSvgTag({ cellSize: 4, margin: 2, scalable: true }) + `<span class="qr-logo"><img src="assets/logo.png" alt=""></span>`;
      const svg = el.querySelector("svg"); if (svg) { svg.setAttribute("role", "img"); svg.setAttribute("aria-label", "QR-kod till appen"); }
    });
  }
  function viewPoster() {
    const url = appUrl();
    app.innerHTML = `<div class="poster-wrap">
      <p class="no-print poster-tools"><a class="btn ghost" href="#info">${ICON.back} Tillbaka</a><button class="btn" onclick="window.print()">${ICON.print} Skriv ut affischen</button></p>
      <div class="poster photo">
        <div class="poster-art"><img src="assets/poster-bg.jpg" alt="THH Team 16 – spelare på isen i arenan">
          <div class="poster-band"><b>Cup</b><span>Lördag 9 januari 2027 · ${esc(C.venue.name)}</span></div>
        </div>
        <div class="poster-bottom">
          <div class="poster-card"><div class="poster-qr" data-qr="${esc(url)}"></div></div>
          <div class="poster-side">
            <p class="poster-cta">Skanna med mobil&shy;kameran</p>
            <p class="poster-what">Spelschema · Tröjfärger · Lunch · Omklädningsrum · Info</p>
            <p class="poster-tip">Spara appen på hemskärmen så har du den nära till hands hela dagen</p>
          </div>
        </div>
        <div class="poster-foot">
          <div class="poster-stripes"></div>
          <p class="poster-url"><a href="${esc(url)}">${esc(url)}</a></p>
        </div>
      </div></div>`;
    fillQR();
  }

  // Dörrskyltar till omklädningsrummen (A4 liggande), en per klubb. #skylt-rum = alla, #skylt-rum/<nr> = en klubb.
  const clubSlug = (club) => club.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
  function doorSign({ club, ids }) {
    const [c1, c2] = (C.clubColors || {})[club] || ["#c8102e", "#17181c"];
    const room = lockerFor(club);
    const logo = (C.clubLogosLarge || {})[club] || (C.clubLogos || {})[club];
    const wide = !!(C.clubLogosLarge || {})[club];
    const name = club === "THH" ? "Tyresö Hanviken Hockey" : club;
    const mates = roomMates(club), after = (C.lockerTimes || {})[club] && C.lockerTimes[club].until ? inSameRoom(club) : [];
    const listNames = (a) => (a.length > 1 ? a.slice(0, -1).join(", ") + " och " + a[a.length - 1] : a[0]);
    const rink = `<svg class="door-ice" viewBox="0 0 297 210" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
      <rect width="297" height="210" fill="#f3f7fb"/>
      <rect x="-20" y="22" width="337" height="210" rx="60" fill="none" stroke="#dbe5ef" stroke-width="2"/>
      <circle cx="232" cy="116" r="44" fill="none" stroke="#e3d3d8" stroke-width="1.6"/><circle cx="232" cy="116" r="2.2" fill="#e3d3d8"/>
      <rect x="196" y="22" width="2.2" height="190" fill="#dbe5f3"/><rect x="58" y="22" width="2.2" height="190" fill="#f1dde1"/>
    </svg>`;
    return `<div class="door" style="--c1:${c1};--c2:${c2}">
      ${rink}
      <div class="door-band"><div class="b1"></div><div class="b2"></div></div>
      <div class="door-top"><img src="assets/logo.png" alt=""><span><b>THH Team 16 Cup</b> · Lördag 9 januari 2027 · ${esc(C.venue.name)}</span></div>
      <div class="door-stripes"></div>
      <div class="door-body">
        <div class="door-logo${wide ? " wide" : ""}">${logo ? `<img src="${esc(logo)}" alt="${esc(name)}">` : `<b>${esc(initials(club))}</b>`}</div>
        <div class="door-text">
          <p class="door-kicker">Omklädningsrum</p>
          <h1>${esc(name)}</h1>
          <div class="door-teams">${ids.map((id) => `<span class="door-team">${ids.length > 1 ? esc(team(id).team) : "Lag"} · ${esc(C.groups[team(id).group].short)}</span>`).join("")}</div>
          <p class="door-welcome">${mates.length ? `Ni delar rummet med ${esc(listNames(mates))} – välkomna till Fontanahallen och lycka till idag! 🏒` : lockerTime(club) ? `Rummet är ert ${esc(lockerTime(club))}${after.length ? `, sedan tar ${esc(listNames(after))} över` : ""}. Välkomna till Fontanahallen – lycka till idag! 🏒` : "Välkomna till Fontanahallen – lycka till idag! 🏒"}</p>
        </div>
        <div class="door-side">
          <div class="door-room"><span>Rum</span><b>${esc(room || "–")}</b></div>
          <div class="door-qrbox"><div class="door-qr" data-qr="${esc(appUrl())}"></div><span>Cupens app – schema &amp; info</span></div>
        </div>
      </div>
      <div class="door-stripes"></div>
    </div>`;
  }
  function viewDoorSigns(arg) {
    const all = clubList();
    const list = arg ? all.filter((c) => clubSlug(c.club) === arg) : all;
    app.innerHTML = `<div class="poster-wrap">
      <p class="no-print poster-tools"><a class="btn ghost" href="#funk/skyltar">${ICON.back} Tillbaka</a><button class="btn" onclick="window.print()">${ICON.print} Skriv ut ${list.length > 1 ? `alla ${list.length} skyltar` : "skylten"}</button></p>
      <div class="chips no-print" style="justify-content:center">${[["", "Alla"]].concat(all.map((c) => [clubSlug(c.club), c.club])).map(([k, l]) =>
        `<a class="chip" href="#skylt-rum${k ? "/" + k : ""}" aria-pressed="${(arg || "") === k}">${esc(l)}</a>`).join("")}</div>
      <p class="no-print muted" style="text-align:center;font-size:13.5px;margin:0 0 14px">A4 liggande – en sida per klubb.</p>
      <div class="doors">${list.map(doorSign).join("")}</div></div>`;
    fillQR();
  }

  // Skylt vid trappan upp till hyllan (A4 liggande)
  function viewSignShelf() {
    const child = `<svg class="sign-ico" viewBox="0 0 120 120" aria-hidden="true">
      <circle cx="60" cy="60" r="54" fill="#fff" stroke="#c8102e" stroke-width="10"/>
      <path d="M28 96h18V84h14V72h14V60h18v36z" fill="#17181c"/>
      <circle cx="43" cy="47" r="7.5" fill="#17181c"/>
      <g fill="none" stroke="#17181c" stroke-width="7" stroke-linecap="round" stroke-linejoin="round">
        <path d="M44 57l2 16"/><path d="M46 73l8 3v8"/><path d="M46 73l-6 12v10"/><path d="M45 61l9 7"/><path d="M45 61l-8 8"/></g>
      <path d="M22 98 98 22" stroke="#c8102e" stroke-width="10" stroke-linecap="round"/></svg>`;
    app.innerHTML = `<div class="poster-wrap">
      <p class="no-print poster-tools"><a class="btn ghost" href="#funk/skyltar">${ICON.back} Tillbaka</a><button class="btn" onclick="window.print()">${ICON.print} Skriv ut skylten</button></p>
      <p class="no-print muted" style="text-align:center;font-size:13.5px;margin:-4px 0 14px">Skrivs ut på A4 liggande.</p>
      <div class="sign">
        <div class="sign-stripes"></div>
        <div class="sign-body">
          <div class="sign-left">${child}</div>
          <div class="sign-text">
            <p class="sign-kicker">Hyllan · Ledarfika</p>
            <h1>Endast för ledare</h1>
            <p class="sign-main">Barn får inte gå upp i trappan – annat än vid lunch.</p>
            <p class="sign-sub">Här uppe bjuder vi ledarna på kaffe och kaka ☕ Tack för att ni hjälper oss att hålla trappan fri – det är för allas säkerhet!</p>
          </div>
        </div>
        <div class="sign-foot"><img src="assets/logo.png" alt=""><span>THH Team 16 Cup · Tyresö Hanviken Hockey</span></div>
        <div class="sign-stripes"></div>
      </div></div>`;
  }

  function viewInfo() {
    const v = C.venue, k = C.contact;
    const li = (arr) => arr.map((x) => `<li>${esc(x)}</li>`).join("");
    app.innerHTML = `<div class="stack">
      <h2 class="section-title">Information</h2>
      <section class="card info-card venue">
        <div class="venue-head">
          <div><div class="kicker">Tid & plats</div><h3 style="font-size:22px;margin:2px 0 4px">${esc(v.name)}</h3>
          <div class="muted">${esc(v.address)}</div><div style="margin-top:4px;font-weight:600">Lördag 9 januari 2027 · ${C.schedule[0].start}–${rounds[rounds.length - 1].end}</div></div>
        </div>
        <div class="btn-row" style="margin-top:14px">
          ${mapButtons(v)}
        </div>
        <p class="note">${ICON.car}<span><b>Parkering:</b> ${esc(v.parking)}</span></p>
      </section>
      ${pushCard()}
      ${(C.morning || []).length ? `<section class="card info-card morning"><h3>${ICON.cal} Samling på morgonen</h3>
        <div class="morning-list">${C.morning.map((m) => `<div class="morning-item"><span class="mtime">${esc(m.time)}</span><div><b>${esc(m.title)}</b><div>${esc(m.text)}</div>${m.where ? `<p class="note">${ICON.pin}<span>${esc(m.where)}</span></p>` : ""}</div></div>`).join("")}</div>
      </section>` : ""}
      ${C.sales ? `<section class="card info-card sales-card"><h3>${ICON.cup} Fika, lunch &amp; smått – stöd Team 16</h3>
        <p style="margin:0 0 10px"><b>${esc(C.sales.text)}</b></p>
        <ul class="sales-list">${C.sales.items.map((i) => `<li><span class="when">${esc(i.when)}</span><span>${esc(i.what)}</span></li>`).join("")}</ul>
      </section>` : ""}
      ${C.leaderFika ? `<section class="card info-card"><h3>${ICON.cup} Ledarfika</h3>
        <p style="margin:0 0 10px"><b>${esc(C.leaderFika.text)}</b></p>
        <p class="note">${ICON.pin}<span>${esc(C.leaderFika.where)}</span></p>
        <div class="funk-warn" style="margin-top:10px">${ICON.target}<span>${esc(C.leaderFika.rule)}</span></div>
      </section>` : ""}
      ${C.buddy ? `<section class="card info-card buddy-card"><h3>${ICON.heart} ${esc(C.buddy.title)}</h3>
        <p class="buddy-sub">${esc(C.buddy.subtitle)}</p>
        <p style="margin:0">${esc(C.buddy.text)}</p>
      </section>` : ""}
      ${C.contests ? `<section class="card info-card"><h3>${ICON.trophy} Tävlingar &amp; trekamp</h3>
        <p style="margin:0 0 10px"><b>${esc(C.contests.text)}</b></p>
        ${C.contests.places.map((x) => `<p class="note">${ICON.pin}<span><b>${esc(x.name)}:</b> ${esc(x.where)}</span></p>`).join("")}
      </section>` : ""}
      ${C.water ? `<section class="card info-card"><h3>${ICON.drop} Fylla på vattenflaskor</h3>
        <p style="margin:0 0 10px"><b>${esc(C.water.text)}</b></p>
        <p class="note">${ICON.pin}<span>${esc(C.water.where)}</span></p>
      </section>` : ""}
      ${C.sharpening ? `<section class="card info-card"><h3>${ICON.skate} Skridskoslipning</h3>
        <p style="margin:0 0 10px"><b>${esc(C.sharpening.text)}</b></p>
        <p style="margin:0 0 12px">${esc(C.sharpening.emergency)}</p>
        <div class="btn-row">${C.sharpening.contacts.map((c) => `<a class="btn call" href="${esc(c.href)}">${ICON.phone}<span>Ring ${esc(c.name)}</span></a>`).join("")}</div>
      </section>` : ""}
      ${puckBanner(false)}
      <div class="grid grid-2">
        <div class="card info-card"><h3>${ICON.shirt} Matchinfo</h3><ul>${li(C.matchInfo)}</ul></div>
        <div class="card info-card"><h3>${ICON.ice} Speltider</h3><ul>${li(C.rules)}
          <li>Två matcher spelas samtidigt – Plan 1 och Plan 2</li>
          <li>${groupFormat()}</li></ul></div>
        <div class="card info-card"><h3>${ICON.food} Mat & dryck</h3><ul>${li(C.food)}
          <li>Lunchtider per lag finns i schemat och på lagens sidor</li></ul></div>
        <div class="card info-card"><h3>${ICON.phone} Kontakt</h3>
          <p style="margin:0 0 10px">Vid frågor, kontakta ${esc(k.role.toLowerCase())} <b>${esc(k.name)}</b>.</p>
          <div class="btn-row"><a class="btn" href="${esc(k.phoneHref)}">${ICON.phone} ${esc(k.phone)}</a>
          <a class="btn ghost" href="mailto:${esc(k.email)}">${ICON.mail} Maila</a></div>
          <p class="muted" style="margin:10px 0 0;font-size:13.5px;word-break:break-all">${esc(k.email)}</p></div>
      </div>
      ${C.jerseys ? `<a class="card jersey-link" href="#trojor">${shirtSvg("Röd")}${shirtSvg("Vit")}<span><b>Tröjfärger</b><small>Vilken tröja varje lag har i varje match – och vilka lag som byter</small></span><span class="go">›</span></a>` : ""}
      <div class="card info-card"><h3>${ICON.door} Omklädningsrum</h3>
        <div class="locker-list">${clubList().map(({ club, ids }) => `<div class="team-item">${avatar(ids[0])}
          <span class="name">${esc(club === "THH" ? "Tyresö Hanviken Hockey" : club)}</span>${lockerFor(club) ? `<span class="locker-nr">${esc(lockerText(club))}</span>` : `<span class="locker-nr tbd">Meddelas senare</span>`}</div>`).join("")}</div></div>
      <section class="card info-card share-card"><h3>${ICON.target} Dela appen</h3>
        <div class="share-row"><div class="share-qr" data-qr="${esc(appUrl())}"></div>
          <div><p style="margin:0 0 10px">Låt andra skanna QR-koden med mobilkameran, eller dela länken.</p>
          <div class="btn-row">${navigator.share ? `<button class="btn" id="share-app">Dela länk</button>` : `<button class="btn" id="copy-app">Kopiera länk</button>`}
          <a class="btn ghost" href="#affisch">${ICON.print} Affisch att skriva ut</a></div></div></div>
      </section>
      <div class="card info-card"><h3>Tips</h3><ul>
          <li>Följ ditt lag med ★ så markeras era matcher i schemat</li>
          <li>Lägg till lagets matcher i mobilens kalender från lagets sida</li>
          <li>Spara appen på hemskärmen och slå på notiser: <button class="linkbtn" id="install-again">Visa hur</button></li></ul></div>
      <p style="text-align:center;margin:4px 0 0">Vi ser fram emot en rolig och fartfylld hockeydag tillsammans! 🏒</p>
    </div>`;
    fillQR();
    bindPush();
    const sh = document.getElementById("share-app");
    if (sh) sh.addEventListener("click", () => navigator.share({ title: C.name, text: "Spelschema och info för THH Team 16 Cup", url: appUrl() }).catch(() => {}));
    const cp = document.getElementById("copy-app");
    if (cp) cp.addEventListener("click", async () => { try { await navigator.clipboard.writeText(appUrl()); cp.textContent = "Kopierad!"; } catch (e) { prompt("Kopiera länken:", appUrl()); } });
    const again = document.getElementById("install-again");
    if (again) again.addEventListener("click", () => showInstall(true));
  }

  // ---------- Fråga cupen (enkel frågehjälp utan AI) ----------
  // Känner igen vanliga ord i frågan och räknar fram svaret ur appens egen data (följer tidsjusteringen).
  const norm = (s) => String(s).toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[^a-z0-9: ]+/g, " ").replace(/\s+/g, " ").trim();
  // Smeknamn per klubb (normaliserade)
  const CLUB_WORDS = {
    "THH": ["thh", "hanviken", "tyreso hanviken", "tyreso"],
    "Väsby Hockey": ["vasby"], "Vallentuna Hockey": ["vallentuna"], "FOC Farsta": ["foc", "farsta"],
    "Djurgårdens IF": ["djurgarden", "djurgardens", "dif", "djurgaarden"], "Haninge Anchors": ["haninge", "anchors"],
    "Viggbyholm": ["viggbyholm", "viggby"], "Järna SK": ["jarna"], "Knivsta Spartans": ["knivsta", "spartans"],
    "Nyköpings SK": ["nykoping", "nykopings", "nsk"],
    "Älta IF": ["alta"],
  };
  const qClub = (club) => (club === "THH" ? "Tyresö Hanviken Hockey" : club);
  const hasWord = (q, w) => (" " + q + " ").includes(" " + w + " ") || (w.length >= 5 && q.includes(w));
  // Vilka lag frågan gäller: klubbnamn (+ ev. lagnummer), annars de lag man följer.
  function askTeams(q) {
    const found = [];
    for (const [club, words] of Object.entries(CLUB_WORDS)) {
      const w = words.find((x) => hasWord(q, x)); if (!w) continue;
      const ids = Object.keys(C.teams).filter((id) => team(id).club === club);
      const after = q.slice(q.indexOf(w) + w.length).match(/^[a-z ]{0,12}?(\d)\b/) || q.match(/\blag\s*(\d)\b/);
      const byNo = after && ids.filter((id) => team(id).team === `Lag ${after[1]}`);
      if (byNo && byNo.length) { found.push(...byNo); continue; }
      const fav = ids.filter((id) => isFav(id));
      found.push(...(fav.length ? fav : ids));
    }
    return { ids: [...new Set(found)], explicit: found.length > 0 };
  }
  const nowMin = () => { const st = dayStatus(); return st.phase === "live" || st.phase === "morning" ? st.min : st.phase === "after" ? 99999 : -1; };
  const vsLine = (g, id) => {
    const opp = g.home === id ? g.away : g.home, j = jerseyFor(g.round.no, id);
    return `<b>kl ${g.round.start}</b> på <span class="plan p${g.plan}">Plan ${g.plan}</span> mot <a href="#lag/${opp}">${esc(teamName(opp))}</a>, <a href="#match/${g.round.no}-${g.plan}">${sideText(g, id)}</a>${j ? ` · ${jerseyChip(j)}` : ""}${j && j.change ? ` <b class="q-warn">Byt till ${esc(j.color.toLowerCase())} tröja!</b>` : ""}`;
  };
  const delayNote = () => (delay.min ? `<p class="q-note">⏱ Schemat ligger ${delayText(delay.min)} – tiderna ovan är uppdaterade.</p>` : "");
  const teamLink = (id) => `<a href="#lag/${id}">${esc(teamName(id))}</a>`;
  const listJoin = (a) => (a.length > 1 ? a.slice(0, -1).join(", ") + " och " + a[a.length - 1] : a[0] || "");

  const TEAM_INTENTS = [
    { key: "jersey", words: ["troja", "trojor", "trojan", "trojfarg", "farg", "stall", "matchstall", "matchtroja"], answer: (id) => {
      const gs = gamesFor(id);
      return `<p><b>${teamLink(id)}</b> – matchtröja: ${jerseySummary(id) || "–"}</p><ul class="q-list">${gs.map((g) => `<li>${vsLine(g, id)}</li>`).join("")}</ul>`; } },
    { key: "lunch", words: ["lunch", "ata", "ater", "mat", "maten", "lunchen"], answer: (id) => {
      const l = lunchFor(id);
      return l ? `<p>🍽️ <b>${teamLink(id)}</b> äter lunch <b>kl ${l.start}</b> i föreningslokalen (ca 25 min) – ${esc(lunchNote(l.next))}.</p>` : `<p>${teamLink(id)} har ingen lunchtid i schemat.</p>`; } },
    { key: "locker", words: ["omkladningsrum", "omkladningsrummet", "rum", "rummet", "omklad", "byta om", "omkladning"], answer: (id) => {
      const r = lockerFor(team(id).club), shared = roomMates(team(id).club).map(qClub);
      return r ? `<p>🚪 <b>${teamLink(id)}</b> har <b>omklädningsrum ${esc(lockerText(team(id).club))}</b>${shared.length ? ` (delar med ${esc(listJoin(shared))})` : ""}.</p>` : `<p>Omklädningsrum för ${teamLink(id)} meddelas senare.</p>`; } },
    { key: "group", words: ["grupp", "gruppen", "motstandare", "moter", "mota", "niva"], answer: (id) => {
      const opp = [...new Set(gamesFor(id).map((g) => (g.home === id ? g.away : g.home)))];
      return `<p><b>${teamLink(id)}</b> spelar i <a href="#grupper">${esc(C.groups[team(id).group].name)}</a> och möter ${listJoin(opp.map(teamLink))}.</p>`; } },
    { key: "all", words: ["alla matcher", "matcherna", "schema", "schemat", "hela dagen", "hur manga matcher"], answer: (id) => {
      const gs = gamesFor(id), m = nowMin();
      return `<p><b>${teamLink(id)}</b> spelar ${gs.length} matcher:</p><ul class="q-list">${gs.map((g) => `<li${evEnd(g.round) <= m ? ' class="q-past"' : ""}>${vsLine(g, id)}</li>`).join("")}</ul>${delayNote()}`; } },
    { key: "next", words: ["nasta", "spelar", "match", "matchen", "nar borjar", "dags", "sen"], answer: (id) => {
      const m = nowMin(), gs = gamesFor(id), left = gs.filter((g) => evEnd(g.round) > m);
      if (!left.length) return `<p><b>${teamLink(id)}</b> har spelat klart för dagen. Bra kämpat! 🏒</p>`;
      const [n, ...rest] = left, live = m >= toMin(n.round.start) && m < evEnd(n.round);
      return `<p>${live ? "🔴 <b>Spelar just nu:</b>" : "🏒 <b>Nästa match:</b>"} ${teamLink(id)} ${vsLine(n, id)}</p>${rest.length ? `<p class="q-sub">Därefter:</p><ul class="q-list">${rest.map((g) => `<li>${vsLine(g, id)}</li>`).join("")}</ul>` : `<p class="q-sub">Det är lagets sista match för dagen.</p>`}${delayNote()}`; } },
  ];

  const GENERAL = [
    { words: ["forsen", "forsenat", "forsenad", "forsening", "ligger efter", "ligger fore", "ligger schemat", "schemat efter", "schemat fore", "tidsjustering", "i tid", "sent", "forsenade"], answer: () =>
      delay.min ? `<p>⏱ Schemat ligger just nu <b>${delayText(delay.min)}</b>. Alla tider i appen är redan uppdaterade.</p>` : `<p>✅ Inga förseningar är rapporterade – schemat gäller som det står.</p>` },
    { words: ["parkering", "parkera", "parkeringen", "bil"], answer: () => `<p>🚗 ${esc(C.venue.parking)}</p>${mapButtonsSmall()}` },
    { words: ["adress", "hitta", "karta", "vagbeskrivning", "ligger hallen", "var ar hallen", "fontana", "fontanahallen", "hitta dit", "aka"], answer: () =>
      `<p>📍 <b>${esc(C.venue.name)}</b>, ${esc(C.venue.address)}</p>${mapButtonsSmall()}<p class="q-note">🚗 ${esc(C.venue.parking)}</p>` },
    { words: ["puck", "puckar", "puckkastning", "puckkastningen", "kasta puck"], answer: () => puckEvent ?
      `<p>🏒 <b>${esc(C.puckThrow.title)} kl ${puckEvent.start}–${puckEvent.end}.</b> ${esc(C.puckThrow.reminder)}!</p><p>${esc(C.puckThrow.where)}</p>` : `<p>Ingen puckkastning finns i schemat.</p>` },
    { words: ["kafe", "kafeteria", "kiosk", "kaffe", "fika", "godis", "kopa", "handla", "forsaljning", "saljer", "dricka", "dryck", "hungrig", "korv", "varmkorv", "soppa", "gulasch", "gulaschsoppa", "frukost", "macka", "mackor", "frukostmacka", "frukostmackor", "swish"], answer: () =>
      `<p>☕ <b>${esc(C.sales.text)}</b></p><ul class="q-list">${C.sales.items.map((i) => `<li><b>${esc(i.when)}:</b> ${esc(i.what)}</li>`).join("")}</ul>${C.leaderFika ? `<p class="q-note">Ledare: ${esc(C.leaderFika.text)} ${esc(C.leaderFika.where)}</p>` : ""}` },
    { words: ["ledarfika", "ledare fika", "hyllan"], answer: () => `<p>☕ ${esc(C.leaderFika.text)}</p><p>${esc(C.leaderFika.where)}</p><p class="q-note">${esc(C.leaderFika.rule)}</p>` },
    { words: ["lunch", "lunchen", "lunchtider", "ata", "mat", "maten", "foreningslokal", "foreningslokalen", "mellanmal"], answer: () => {
      const ls = C.schedule.filter((e) => e.type === "lunch");
      return `<p>🍽️ Lunchen serveras i föreningslokalen – gå förbi alla omklädningsrum, ta trappan upp och sedan första dörren till vänster. Ca 25 min per sittning.</p>
        <ul class="q-list">${ls.map((e) => `<li><b>kl ${e.start}</b> – ${listJoin(e.teams.map(([t]) => teamLink(t)))}</li>`).join("")}</ul>${delayNote()}`; } },
    { words: ["regler", "regel", "speltid", "hur lange", "period", "perioder", "minuter", "spolning", "spolas", "rullande"], answer: () => {
      const rs = C.schedule.filter((e) => e.type === "resurface").map((e) => `${e.start}–${e.end}`);
      return `<ul class="q-list">${C.rules.map((r) => `<li>${esc(r)}</li>`).join("")}</ul>${rs.length ? `<p class="q-note">Spolning: ${rs.join(", ")}</p>` : ""}`; } },
    { words: ["kompis", "kompisen", "lagets kompis", "kompisar", "utse", "utses", "utmarkelse", "basta kompis", "snallast", "schyst", "schysst"], answer: () =>
      `<p>💛 <b>${esc(C.buddy.title)} – ${esc(C.buddy.subtitle)}</b></p><p>${esc(C.buddy.text)}</p>` },
    { words: ["tavling", "tavlingar", "tavlingarna", "tavla", "trekamp", "trekampen", "bortglomda", "bortglomda gangen"], answer: () =>
      `<p>🏆 <b>${esc(C.contests.text)}</b></p><ul class="q-list">${C.contests.places.map((x) => `<li><b>${esc(x.name)}:</b> ${esc(x.where)}</li>`).join("")}</ul>` },
    { words: ["lotteri", "lotteriet", "lott", "lotter", "lotterna", "vinst", "vinster", "vinna", "kopa puck", "kopa puckar", "kopa lotter"], answer: () =>
      `<p>🎟️ <b>${esc(C.puckThrow.where)}</b></p>${puckEvent ? `<p>Puckkastningen är kl ${puckEvent.start}–${puckEvent.end}.</p>` : ""}` },
    { words: ["toalett", "toaletter", "toaletten", "toa", "wc", "kissa", "bajsa", "dass"], answer: () =>
      `<p>🚻 ${esc(C.toilets)}</p>` },
    { words: ["vatten", "vattnet", "vattenflaska", "vattenflaskor", "vattenflaskan", "flaska", "flaskor", "flaskan", "fylla pa", "fyller pa", "pafyllning", "kran", "sliprum", "sliprummet", "torstig"], answer: () =>
      `<p>💧 <b>${esc(C.water.text)}</b></p><p>${esc(C.water.where)}</p>` },
    { words: ["slipa", "slipning", "skridsko", "skridskor", "skridskorna", "materialare", "slip"], answer: () =>
      `<p>⛸️ ${esc(C.sharpening.text)} ${esc(C.sharpening.emergency)}</p><div class="btn-row">${C.sharpening.contacts.map((c) => `<a class="btn" href="${esc(c.href)}">${ICON.phone} Ring ${esc(c.name)}</a>`).join("")}</div>` },
    { words: ["samling", "samlas", "ledargenomgang", "genomgang", "morgon", "morgonen", "borjar", "start", "startar", "oppnar", "nar ska vi vara"], answer: () =>
      `<ul class="q-list">${(C.morning || []).map((m) => `<li><b>kl ${esc(m.time)}</b> – ${esc(m.title)}: ${esc(m.text)}</li>`).join("")}<li><b>kl ${C.schedule[0].start}</b> – första matchen</li></ul>` },
    { words: ["slutar", "sista matchen", "sista match", "klart", "hem", "avslutning", "prisutdelning"], answer: () =>
      `<p>🏁 Sista omgången spelas <b>kl ${rounds[rounds.length - 1].start}–${rounds[rounds.length - 1].end}</b>.</p>${delayNote()}` },
    { words: ["nu", "just nu", "pagar", "vad hander"], answer: () => {
      const m = nowMin();
      if (m < 0) return `<p>Cupen spelas <b>lördag 9 januari 2027</b>. Första matchen börjar kl ${C.schedule[0].start}.</p>`;
      if (m === 99999) return `<p>Cupen är slut för i år – tack för i dag! 🏒</p>`;
      const cur = C.schedule.find((e) => e.type !== "lunch" && slotState(e, m) === "now"), next = rounds.find((r) => toMin(r.start) > m);
      const g = (r) => `<ul class="q-list">${r.games.map((x) => `<li><span class="plan p${x[0]}">Plan ${x[0]}</span> ${teamLink(x[2])} – ${teamLink(x[3])}</li>`).join("")}</ul>`;
      return `${cur ? cur.type === "round" ? `<p>🔴 <b>Pågår nu</b> (omgång ${cur.no}, till ${cur.end}):</p>${g(cur)}` : `<p>Just nu: ${cur.type === "puck" ? "puckkastning" : "spolning"} till ${cur.end}.</p>` : `<p>Ingen match pågår just nu.</p>`}
        ${next ? `<p class="q-sub">Nästa omgång kl ${next.start}:</p>${g(next)}` : ""}`; } },
    { words: ["kontakt", "kontakta", "kontaktperson", "ring", "ringa", "telefon", "mail", "mejl", "fraga nagon", "ansvarig", "ansvarar", "huvudansvarig", "cupansvarig", "arrangor", "arrangerar", "bestammer", "vem bestammer", "bestamma", "chef", "chefen", "basen", "ledning", "ledningen", "styr", "fixar"], answer: () =>
      `<p>📞 Kontaktperson för cupen är THH:s ${esc(C.contact.role.toLowerCase())} <b>${esc(C.contact.name)}</b> – hör av dig till ${esc(C.contact.name.split(" ")[0])} vid frågor.</p><div class="btn-row"><a class="btn" href="${esc(C.contact.phoneHref)}">${ICON.phone} ${esc(C.contact.phone)}</a><a class="btn ghost" href="mailto:${esc(C.contact.email)}">${ICON.mail} Maila</a></div>` },
    { words: ["toalett", "toaletter", "toa", "wc"], answer: () => `<p>Det finns ingen information om toaletter i appen – fråga någon funktionär i hallen.</p>` },
    { words: ["omkladningsrum", "rum", "omklad"], answer: () =>
      `<ul class="q-list">${clubList().map(({ club }) => `<li>${esc(qClub(club))}: <b>${lockerFor(club) ? "rum " + esc(lockerText(club)) : "meddelas senare"}</b></li>`).join("")}</ul>` },
    { words: ["troja", "trojor", "farg", "stall"], answer: () => `<p>Varje lags tröja i varje match finns på <a href="#trojor">tröjsidan</a>. Skriv lagets namn, t.ex. ”vilken tröja har ${esc(teamName(Object.keys(C.teams)[0]))}”.</p>` },
    { words: ["grupp", "grupper", "lag", "vilka lag", "deltar"], answer: () => `<p>${Object.keys(C.teams).length} lag i ${Object.keys(C.groups).length} grupper – se <a href="#grupper">Grupper</a>.</p>` },
    { words: ["notis", "notiser", "pushnotis", "aviseringar"], answer: () => `<p>🔔 Slå på notiser under <a href="#info">Info</a>. Följer du ett lag med ★ får du en notis 10 min före lagets matcher och när det är dags för lunch.</p>` },
    { words: ["hej", "hallo", "tjena", "tja"], answer: () => `<p>Hej! 👋 Fråga om matcher, tider, lunch, omklädningsrum, tröjor, parkering och annat om cupen.</p>` },
  ];
  const mapButtonsSmall = () => `<div class="btn-row"><a class="btn ghost" href="${esc(C.venue.googleMaps)}" target="_blank" rel="noopener">${ICON.pin} Google Maps</a><a class="btn ghost" href="${esc(C.venue.appleMaps)}" target="_blank" rel="noopener">${ICON.pin} Apple Kartor</a></div>`;
  const matchWords = (q, words) => words.some((w) => hasWord(q, w));

  // Returnerar { html } eller { askTeam: true } när laget saknas.
  function answerQuestion(raw) {
    const q = norm(raw);
    if (!q) return { html: "" };
    const { ids, explicit } = askTeams(q);
    const aboutUs = explicit || /\b(mitt lag|vart lag|vi|vara|mitt)\b/.test(q);
    let intent = TEAM_INTENTS.find((it) => matchWords(q, it.words));
    const general = GENERAL.find((it) => matchWords(q, it.words));
    // Bara lagnamn eller "mitt lag" utan ämne = nästa match
    if (!intent && !general && aboutUs) intent = TEAM_INTENTS.find((it) => it.key === "next");
    // Lagfrågor när ett lag nämns (eller "vi/mitt lag"), annars vinner allmänna svar
    if (intent && (aboutUs || !general)) {
      const use = ids.length ? ids : getFavs().filter((id) => team(id));
      if (!use.length) return { askTeam: true };
      return { html: use.slice(0, 4).map((id) => intent.answer(id)).join("") };
    }
    if (general) return { html: general.answer() };
    return { html: `<p>Det kan jag tyvärr inte svara på. 🤔 Prova att fråga om <b>matcher, lunch, omklädningsrum, tröjor, parkering, puckkastning</b> eller <b>kontakt</b> – eller tryck på en av frågorna nedan.</p>` };
  }

  state.chat = state.chat || [];
  function quickQuestions() {
    const favs = getFavs().filter((id) => team(id)), f = favs[0] && teamName(favs[0]);
    return (f ? [`När spelar ${f} nästa gång?`, `Vilken tröja har ${f}?`, `När äter ${f} lunch?`, `Vilket omklädningsrum har ${f}?`]
      : ["När spelar mitt lag nästa gång?"]).concat(["Vad händer just nu?", "Lunchtider", "Var parkerar jag?", "Var ligger hallen?", "När är puckkastningen?", "Fika & försäljning", "Ligger schemat efter?", "Kontakt"]);
  }
  function chatAsk(text) {
    text = String(text || "").trim().slice(0, 200); if (!text) return;
    const a = answerQuestion(text);
    state.chat.push({ who: "me", text });
    if (a.askTeam) state.chat.push({ who: "bot", ask: text, html: `<p>Vilket lag menar du? Tryck på laget – eller följ ditt lag med ★ så vet jag det nästa gång.</p>` });
    else state.chat.push({ who: "bot", html: a.html });
    state.chat = state.chat.slice(-30);
    renderTyra(true);
  }
  // "Gnistor" – den ikon som brukar användas för AI-assistenter/agenter
  const SPARKLE = `<svg class="sparkle" viewBox="0 0 24 24" aria-hidden="true"><path d="M10 3.5c.6 3.9 2.6 5.9 6.5 6.5-3.9.6-5.9 2.6-6.5 6.5-.6-3.9-2.6-5.9-6.5-6.5 3.9-.6 5.9-2.6 6.5-6.5z"/><path d="M18 13.5c.3 1.9 1.1 2.7 3 3-1.9.3-2.7 1.1-3 3-.3-1.9-1.1-2.7-3-3 1.9-.3 2.7-1.1 3-3z"/><path d="M18.5 2.5c.2 1.2.8 1.8 2 2-1.2.2-1.8.8-2 2-.2-1.2-.8-1.8-2-2 1.2-.2 1.8-.8 2-2z"/></svg>`;
  // Tyra – chattruta ovanpå appen (appen syns tonad i bakgrunden)
  function tyraEl() {
    let o = document.getElementById("tyra");
    if (o) return o;
    o = document.createElement("div"); o.id = "tyra"; o.className = "tyra no-print"; o.hidden = true;
    o.innerHTML = `<div class="tyra-backdrop" data-close></div>
      <section class="tyra-panel" role="dialog" aria-modal="true" aria-labelledby="tyra-name">
        <header class="tyra-head"><span class="tyra-av">${SPARKLE}</span><div><b id="tyra-name">Tyra</b><small>Svarar på frågor om cupen</small></div>
          <button class="tyra-x" data-close aria-label="Stäng">×</button></header>
        <div class="tyra-body" id="tyra-body"></div>
        <div class="q-chips q-quick" id="tyra-quick" aria-label="Vanliga frågor"></div>
        <form class="q-form tyra-form" id="q-form" autocomplete="off"><input id="q-in" type="text" enterkeyhint="send" maxlength="200" placeholder="Fråga Tyra, t.ex. ”När spelar Knivsta?”" aria-label="Din fråga till Tyra">
          <button class="btn" type="submit" aria-label="Skicka">${SPARKLE}</button></form>
      </section>`;
    document.body.appendChild(o);
    o.querySelectorAll("[data-close]").forEach((x) => x.addEventListener("click", closeTyra));
    o.querySelector("#q-form").addEventListener("submit", (e) => { e.preventDefault(); const i = o.querySelector("#q-in"); const v = i.value; i.value = ""; chatAsk(v); });
    return o;
  }
  function renderTyra(scroll) {
    const o = tyraEl(), body = o.querySelector("#tyra-body");
    const teamsPick = (ask) => `<div class="q-chips">${clubList().flatMap(({ ids }) => ids).map((id) => `<button class="q-chip team" data-q="${esc(ask + " " + teamName(id))}">${avatar(id)}${esc(teamName(id))}</button>`).join("")}</div>`;
    body.innerHTML = `<div class="q-log">
        <div class="q-msg bot"><p>Hej! Jag är Tyra 👋 Fråga mig om cupen – matcher, tider, lunch, omklädningsrum, tröjor, parkering med mera. Skriv en fråga eller tryck på en knapp.</p></div>
        ${state.chat.map((m, i) => m.who === "me" ? `<div class="q-msg me">${esc(m.text)}</div>` : `<div class="q-msg bot">${m.html}${m.ask && i === state.chat.length - 1 ? teamsPick(m.ask) : ""}</div>`).join("")}
      </div>
      ${state.chat.length ? `<button class="linkbtn q-clear" id="q-clear">Rensa samtalet</button>` : ""}
      <p class="muted q-foot">Tyra svarar utifrån appens schema och info. Vid andra frågor – kontakta ${esc(C.contact.name)}, ${esc(C.contact.phone)}.</p>`;
    o.querySelector("#tyra-quick").innerHTML = quickQuestions().map((x) => `<button class="q-chip" data-q="${esc(x)}">${esc(x)}</button>`).join("");
    o.querySelectorAll("#tyra-quick [data-q]").forEach((x) => x.addEventListener("click", () => chatAsk(x.dataset.q)));
    body.querySelectorAll("[data-q]").forEach((x) => x.addEventListener("click", () => chatAsk(x.dataset.q)));
    const clr = body.querySelector("#q-clear"); if (clr) clr.addEventListener("click", () => { state.chat = []; renderTyra(); });
    // Länkar i svaren (t.ex. till ett lag) stänger rutan så att man ser sidan
    body.querySelectorAll('a[href^="#"]').forEach((x) => x.addEventListener("click", () => closeTyra(true)));
    if (scroll) { const me = body.querySelectorAll(".q-msg.me"), last = me[me.length - 1]; if (last) body.scrollTop += last.getBoundingClientRect().top - body.getBoundingClientRect().top - 10; }
  }
  function openTyra() {
    const o = tyraEl(); renderTyra(); o.hidden = false; document.documentElement.classList.add("tyra-open");
    requestAnimationFrame(() => o.classList.add("show"));
    const body = o.querySelector("#tyra-body"); body.scrollTop = body.scrollHeight;
    if (window.matchMedia("(hover: hover)").matches) o.querySelector("#q-in").focus();
    askFab();
  }
  function closeTyra(keepHash) {
    const o = document.getElementById("tyra"); if (!o || o.hidden) return;
    o.classList.remove("show"); document.documentElement.classList.remove("tyra-open");
    setTimeout(() => { o.hidden = true; askFab(); }, 180);
    if (keepHash !== true && location.hash === "#fraga") history.replaceState(null, "", "#hem");
  }
  document.addEventListener("keydown", (e) => { if (e.key === "Escape") closeTyra(); });
  // Alla länkar till #fraga öppnar Tyra i stället för att byta sida
  document.addEventListener("click", (e) => { const a = e.target.closest && e.target.closest('a[href="#fraga"]'); if (a) { e.preventDefault(); openTyra(); } });
  // Flytande knapp "Tyra" (inte på funktionärs- eller utskriftssidorna, eller när rutan är öppen)
  let fabView = "hem";
  function askFab(view) {
    if (view) fabView = view;
    let b = document.getElementById("ask-fab");
    if (!b) { b = document.createElement("a"); b.id = "ask-fab"; b.className = "ask-fab no-print"; b.href = "#fraga"; b.setAttribute("aria-label", "Fråga Tyra");
      b.innerHTML = `${SPARKLE}<span>Tyra</span>`; document.body.appendChild(b); }
    const open = document.getElementById("tyra") && !document.getElementById("tyra").hidden;
    b.hidden = open || ["funk", "affisch", "skylt-hyllan", "skylt-rum"].includes(fabView);
  }

  // ---------- calendar export ----------
  function downloadICS(id) {
    const ymd = C.date.replace(/-/g, "");
    const hm = (t) => t.replace(":", "") + "00";
    const ics = (t) => String(t).replace(/\\/g, "\\\\").replace(/;/g, "\\;").replace(/,/g, "\\,").replace(/\n/g, "\\n");
    const lines = ["BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//THH Team 16 Cup//SV", "CALSCALE:GREGORIAN", "METHOD:PUBLISH", `X-WR-CALNAME:${ics(`${C.name} – ${teamName(id)}`)}`];
    const stamp = new Date().toISOString().replace(/[-:]/g, "").replace(/\.\d+/, "");
    // alarm = minuter före start, med egen text i påminnelsen
    const add = (uid, start, end, summary, desc, alarm, alarmText) => {
      lines.push("BEGIN:VEVENT", `UID:${uid}@thhteam16cup`, `DTSTAMP:${stamp}`,
        `DTSTART:${ymd}T${hm(start)}`, `DTEND:${ymd}T${hm(end)}`, `SUMMARY:${ics(summary)}`, `DESCRIPTION:${ics(desc)}`,
        `LOCATION:${ics(`${C.venue.name}, ${C.venue.address}`)}`);
      if (alarm != null) lines.push("BEGIN:VALARM", "ACTION:DISPLAY", `TRIGGER:-PT${alarm}M`, `DESCRIPTION:${ics(alarmText || summary)}`, "END:VALARM");
      lines.push("END:VEVENT");
    };
    const plus = (t, m) => { const x = toMin(t) + m; return `${String(Math.floor(x / 60)).padStart(2, "0")}:${String(x % 60).padStart(2, "0")}`; };
    const first = (C.morning || [])[0];
    if (first) add(`${id}-samling`, first.time, plus(first.time, 15), `📍 ${first.title} – ${C.venue.name}`, first.text, 30, `${first.title} kl ${first.time} i ${C.venue.name}`);
    for (const g of gamesFor(id)) {
      const opp = g.home === id ? g.away : g.home;
      const j = jerseyFor(g.round.no, id);
      const shirt = j ? ` · ${j.color} tröja` : "";
      const change = j && j.change ? `BYT TILL ${j.color.toUpperCase()} TRÖJA! ` : "";
      add(`${id}-r${g.round.no}`, g.round.start, g.round.end, `🏒 ${teamName(id)} – ${teamName(opp)}`,
        `${change}${C.name} · Omgång ${g.round.no} · Plan ${g.plan}${shirt}`,
        j && j.change ? 45 : 30, `${change}Match ${g.round.start} på Plan ${g.plan} mot ${teamName(opp)}${shirt}`);
    }
    const l = lunchFor(id);
    if (l) {
      const end = l.next || plus(l.start, 30);
      add(`${id}-lunch`, l.start, end, `🍽 Lunch – ${teamName(id)}`, `${C.name} · ${l.next ? `Nästa match ${l.next}` : "Klara för dagen"}`, 10, `Lunch kl ${l.start}`);
    }
    lines.push("END:VCALENDAR");
    const blob = new Blob([lines.join("\r\n")], { type: "text/calendar" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = `thh-cup-${id}.ics`;
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 10000);
  }

  // ---------- router ----------
  function render() {
    const hash = location.hash.replace(/^#/, "") || "hem";
    const [view, arg] = hash.split("/");
    const navView = view === "lag" ? "klubbar" : view === "match" ? "schema" : view;
    document.querySelectorAll(".nav a").forEach((a) => a.classList.toggle("active", a.dataset.view === navView));
    if (view === "schema") viewSchedule();
    else if (view === "lag" && arg) viewTeam(arg);
    else if (view === "match") viewMatch(arg);
    else if (view === "klubbar" || view === "lag") viewClubs();
    else if (view === "grupper") viewGroups();
    else if (view === "info") viewInfo();
    else if (view === "trojor" && C.jerseys) viewJerseys();
    else if (view === "funk") viewFunk(arg);
    else if (view === "affisch") viewPoster();
    else if (view === "skylt-hyllan") viewSignShelf();
    else if (view === "skylt-rum") viewDoorSigns(arg);
    else viewHome();
    askFab(view);
    if (view === "fraga") openTyra();
  }

  let lastHash = null;
  window.addEventListener("hashchange", () => {
    if (location.hash !== lastHash) window.scrollTo(0, 0);
    lastHash = location.hash;
    if (!funk.busy) { funk.msgStatus = ""; funk.smsOffer = ""; funk.lunchStatus = null; }
    viewSchedule.scrolled = false;
    render();
  });
  render();

  setInterval(tickCountdown, 1000);
  loadMessages();
  setTimeout(trackUsage, 1500);
  setInterval(loadMessages, 60000);
  setInterval(() => { if (funk.data && !document.hidden) { if (onWork()) loadWork(); if (onSquads()) loadSquads(); } }, 60000);
  // Live: schemat uppdateras var 15:e sekund (utan att sidan hoppar), övriga vyer varje minut.
  let lastMin = -1;
  setInterval(() => {
    const st = dayStatus();
    renderMsgbar();
    if (document.getElementById("timeline")) { applyLive(); return; }
    if ((st.phase === "live" || st.phase === "morning") && st.min !== lastMin && !document.querySelector("select:focus, input:focus") && !state.editFavs && !onFunk()) { lastMin = st.min; render(); }
  }, 15000);
  // När man kommer tillbaka till appen (t.ex. låser upp telefonen) – uppdatera direkt.
  document.addEventListener("visibilitychange", () => { if (!document.hidden) { loadMessages(); if (funk.data && onWork()) loadWork(); if (funk.data && onSquads()) loadSquads(); trackUsage(); applyLive(); if (!document.getElementById("timeline") && !onFunk()) render(); } });

  // ---------- guiden: lägg till på hemskärmen + slå på notiser ----------
  // En animerad film ritad i sidan (ingen videofil – liten, skarp och fungerar offline). Stegen väljs efter telefon,
  // iOS-version och webbläsare. Android: installation och notiser direkt i guiden. iPhone: Apple tillåter notiser först
  // när appen öppnats från hemskärmen, så där visas notissteget automatiskt vid första öppningen därifrån.
  const GUIDE_KEY = "thhcup.guideClosed", PUSH_ASK_KEY = "thhcup.pushAskClosed", GUIDE_PAUSE = 3 * 864e5;
  let deferredPrompt = null;
  const isStandalone = () => pushEnv().standalone;
  const ua = navigator.userAgent;
  const isIOS = pushEnv().ios;
  const isAndroid = /android/i.test(ua);
  const isMobile = isIOS || isAndroid;
  // Inbyggda webbläsare i andra appar (Facebook, Instagram m.fl.) kan inte lägga till på hemskärmen.
  const inApp = /FBAN|FBAV|FB_IAB|Instagram|Messenger|Snapchat|TikTok|musical_ly|LinkedInApp/i.test(ua) || (isAndroid && /; wv\)/.test(ua))
    || (isIOS && !isStandalone() && !/Safari\//.test(ua));
  const shareIcon = `<svg viewBox="0 0 24 24"><path d="M12 3v12M8 7l4-4 4 4M6 11H5a1 1 0 0 0-1 1v8a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1v-8a1 1 0 0 0-1-1h-1"/></svg>`;
  const plusIcon = `<svg viewBox="0 0 24 24"><rect x="4" y="4" width="16" height="16" rx="4"/><path d="M12 8v8M8 12h8"/></svg>`;
  const menuIcon = `<svg viewBox="0 0 24 24"><path d="M4 7h16M4 12h16M4 17h10"/></svg>`;
  const dotsH = `<svg viewBox="0 0 24 24"><circle cx="5" cy="12" r="1.3"/><circle cx="12" cy="12" r="1.3"/><circle cx="19" cy="12" r="1.3"/></svg>`;
  const dotsIcon = `<svg viewBox="0 0 24 24"><circle cx="12" cy="5" r="1"/><circle cx="12" cy="12" r="1"/><circle cx="12" cy="19" r="1"/></svg>`;

  const closedRecently = (key) => { try { const t = +localStorage.getItem(key); return !!t && Date.now() - t < GUIDE_PAUSE; } catch (e) { return false; } };
  const markClosed = (key) => { try { localStorage.setItem(key, String(Date.now())); } catch (e) {} };
  const canAskPush = () => pushEnv().supported && !(isIOS && !isStandalone());
  const pushIsOn = () => !!(pushState.sub && window.Notification && Notification.permission === "granted");

  // Guiden följer webbläsarens språk, så att knapparna heter samma sak som på telefonen: svenska, annars engelska.
  const gLang = /^sv/i.test(navigator.language || "sv") ? "sv" : "en";
  const T = (sv, en) => (gLang === "sv" ? sv : en);

  // --- filmens byggstenar: en liten ritad telefon ---
  const downIcon = `<svg viewBox="0 0 24 24"><path d="M5 9l7 7 7-7"/></svg>`;
  const chip = (icon) => `<span class="ico-chip">${icon}</span>`;
  const TAP = `<i class="g-tap"></i>`;
  const gHot = (html, cls = "") => `<span class="g-hot ${cls}">${html}${TAP}</span>`;
  const gPage = `<div class="g-page"><div class="g-top"><img src="assets/logo.png" alt=""><b>THH Team 16 Cup</b></div><div class="g-hero">${T("Lördag 9 januari", "Saturday 9 January")}</div><div class="g-line"></div><div class="g-line s"></div><div class="g-card"></div><div class="g-card"></div></div>`;
  const gBar = (left, right, top) => `<div class="g-bar${top ? " top" : ""}">${left}<span class="g-url">claessoderstrom.github.io</span>${right}</div>`;
  const gRow = (icon, text, hot) => `<div class="g-row${hot ? " hot" : ""}"><span>${text}</span>${icon}${hot ? TAP : ""}</div>`;
  const gSheet = (rows, cls = "") => `<div class="g-dim"></div><div class="g-sheet ${cls}">${rows}</div>`;
  const gGrey = `<em></em>`;
  const gApp = (name) => `<div class="g-addapp"><img src="assets/icon-192.png" alt=""><b>${name}</b></div>`;
  const gHome = `<div class="g-home">${'<span class="g-app"></span>'.repeat(9)}<span class="g-app cup"><img src="assets/icon-192.png" alt=""><small>THH Cup</small>${TAP}</span></div>`;
  const gNotis = `<div class="g-note"><img src="assets/icon-192.png" alt=""><span><b>${T("Match om 10 minuter", "Game in 10 minutes")}</b><small>${T("Ditt lag spelar snart", "Your team plays soon")}</small></span></div>`;
  const gPush = `${gPage}<div class="g-dim"></div><div class="g-ask"><b>🔔 ${T("Slå på notiser", "Turn on notifications")}</b><small>${T("Inför match, lunch och vid ändringar", "For games, lunch and changes")}</small><span class="g-btn">${T("Slå på", "Turn on")}${TAP}</span></div>${gNotis}`;

  function guideFlow() {
    const ADD = T("Lägg till på hemskärmen", "Add to Home Screen"), SHARE = T("Dela", "Share"), MORE = T("Visa mer", "View More");
    const home = { cap: T("Klart! Öppna <b>THH Cup</b> från hemskärmen", "Done! Open <b>THH Cup</b> from your Home Screen"), art: gHome };
    const pushScene = { cap: T("Tryck på <b>Slå på notiser</b> när appen öppnas", "Tap <b>Turn on notifications</b> when the app opens"), art: gPush };
    const page = (left, right, top) => gPage + gBar(left, right, top);

    if (inApp) {
      const target = isIOS ? "Safari" : "Chrome";
      return { kind: "inapp", scenes: [
        { cap: `${T("Du är inne i en annan app. Tryck på menyn", "You are inside another app. Tap the menu")} ${chip(isIOS ? dotsH : dotsIcon)}`, sub: T("Den sitter oftast uppe till höger.", "It is usually at the top right."), art: page("", gHot(isIOS ? dotsH : dotsIcon), true) },
        { cap: T(`Välj <b>Öppna i ${target}</b> eller <b>Öppna i webbläsare</b>`, `Choose <b>Open in ${target}</b> or <b>Open in browser</b>`), sub: T("Då fortsätter guiden där.", "The guide continues there."),
          art: gPage + gSheet(gRow(gGrey, T("Uppdatera", "Refresh")) + gRow(gGrey, T(`Öppna i ${target}`, `Open in ${target}`), true) + gRow(gGrey, T("Kopiera länk", "Copy link"))) },
      ] };
    }
    if (isIOS) {
      const i = iosInfo(), scenes = [];
      const direct = T(`Ser du ${chip(shareIcon)} direkt kan du trycka på den i stället.`, `If you already see ${chip(shareIcon)}, tap that instead.`);
      const share = { cap: `${T("Tryck på", "Tap")} <b>${SHARE}</b> ${chip(shareIcon)}`, art: gPage + gSheet(gRow(shareIcon, SHARE, true) + gRow(gGrey, T("Lägg till bokmärke", "Add Bookmark")) + gRow(gGrey, T("Sök på sidan", "Find on Page"))) };
      if (i.other && !i.canInstall) scenes.push({ cap: T("Öppna sidan i <b>Safari</b>", "Open this page in <b>Safari</b>"), sub: T("Kopiera länken här nedanför och klistra in den i Safari.", "Copy the link below and paste it into Safari."), art: page("", "", true) });
      if (i.ipad && !i.other) scenes.push({ cap: T(`Tryck på <b>Dela</b> ${chip(shareIcon)} uppe till höger`, `Tap <b>Share</b> ${chip(shareIcon)} at the top right`), art: page("", gHot(shareIcon), true) });
      else if (i.other && i.canInstall) scenes.push({ cap: T(`Tryck på <b>Dela</b> ${chip(shareIcon)} i adressfältet`, `Tap <b>Share</b> ${chip(shareIcon)} in the address bar`), sub: T("Syns den inte finns den i webbläsarens meny.", "If you don't see it, look in the browser menu."), art: page("", gHot(shareIcon), true) });
      else if (i.safari && i.v27) scenes.push({ cap: T(`Tryck på menyikonen ${chip(menuIcon)} i adressfältet`, `Tap the menu icon ${chip(menuIcon)} in the address bar`), sub: direct, art: page(gHot(menuIcon), "") }, share);
      else if (i.safari && i.modern) scenes.push({ cap: T(`Tryck på ${chip(dotsH)} längst ner till höger`, `Tap ${chip(dotsH)} at the bottom right`), sub: direct, art: page("", gHot(dotsH)) }, share);
      else scenes.push({ cap: T(`Tryck på <b>Dela</b> ${chip(shareIcon)} längst ner`, `Tap <b>Share</b> ${chip(shareIcon)} at the bottom`), sub: T("Syns inte knappen? Tryck längst ner på skärmen.", "Can't see it? Tap the very bottom of the screen."), art: gPage + `<div class="g-bar tools"><span>‹</span><span>›</span>${gHot(shareIcon)}${gGrey}${gGrey}</div>` });
      // iOS 26 och senare: delningsmenyn visar bara några val, resten ligger bakom "Visa mer" (pil ner)
      if (i.modern) scenes.push({ cap: `${i.v27 ? T("Tryck på", "Tap") : T("Tryck eventuellt på", "You may need to tap")} <b>${MORE}</b> ${chip(downIcon)}`, sub: T(`Ser du <b>${ADD}</b> direkt kan du hoppa över det här.`, `If you already see <b>${ADD}</b>, skip this step.`),
        art: gPage + gSheet(`${gApp("THH Team 16 Cup")}<div class="g-people">${"<em></em>".repeat(4)}</div><div class="g-acts"><span>${gGrey}<small>${T("Kopiera", "Copy")}</small></span><span>${gGrey}<small>${T("Bokmärke", "Bookmark")}</small></span><span>${gHot(downIcon, "round")}<small><b>${MORE}</b></small></span></div>`) });
      scenes.push({ cap: `${T("Välj", "Choose")} <b>${ADD}</b> ${chip(plusIcon)}`, sub: i.modern ? T("Syns det inte? Scrolla ner i listan.", "Can't see it? Scroll down the list.") : T(`Syns det inte? Scrolla ner, eller tryck på <b>${MORE}</b> om det finns.`, `Can't see it? Scroll down, or tap <b>${MORE}</b> if it's there.`),
        art: gPage + gSheet(gRow(gGrey, T("Kopiera", "Copy")) + gRow(gGrey, T("Lägg till bokmärke", "Add Bookmark")) + gRow(plusIcon, ADD, true) + gRow(gGrey, T("Skriv ut", "Print")), "tall") });
      scenes.push({ cap: T("Tryck på <b>Lägg till</b> uppe till höger", "Tap <b>Add</b> at the top right"), sub: i.modern ? T("Låt <b>Öppna som webbapp</b> vara påslaget.", "Leave <b>Open as Web App</b> switched on.") : "",
        art: gPage + gSheet(`<div class="g-addhead"><span>${T("Avbryt", "Cancel")}</span>${gHot(T("Lägg till", "Add"), "txt")}</div>${gApp("THH Cup")}${i.modern ? `<div class="g-row"><span>${T("Öppna som webbapp", "Open as Web App")}</span><i class="g-toggle"></i></div>` : ""}`, "full") });
      scenes.push(home);
      if (!i.ver || i.ver >= 16.04) scenes.push(pushScene);
      return { kind: "ios", copy: i.other && !i.canInstall, old: !!i.ver && i.ver < 16.04, scenes };
    }
    const DROID = T("Lägg till på startskärmen", "Add to Home screen"), INST = T("Installera", "Install");
    const confirmArt = gPage + `<div class="g-dim"></div><div class="g-ask">${gApp("THH Cup")}<span class="g-btn">${INST}${TAP}</span></div>`;
    const last = [{ cap: T("Klart! Appen ligger bland dina andra appar", "Done! The app is with your other apps"), art: gHome }, { cap: T("Slå på notiser i nästa steg", "Turn on notifications in the next step"), art: gPush }];
    if (deferredPrompt) return { kind: "prompt", scenes: [
      { cap: T("Tryck på <b>Lägg till på hemskärmen</b> här nedanför", "Tap <b>Add to Home screen</b> below"), art: gPage + `<div class="g-ask low"><b>THH Team 16 Cup</b><span class="g-btn">${T("Lägg till på hemskärmen", "Add to Home screen")}${TAP}</span></div>` },
      { cap: T("Tryck på <b>Installera</b> när telefonen frågar", "Tap <b>Install</b> when your phone asks"), art: confirmArt }, ...last,
    ] };
    const samsung = /SamsungBrowser/.test(ua), firefox = /Firefox/.test(ua);
    return { kind: "android", scenes: [
      samsung ? { cap: T(`Tryck på menyn ${chip(menuIcon)} längst ner till höger`, `Tap the menu ${chip(menuIcon)} at the bottom right`), art: page("", gHot(menuIcon)) }
        : { cap: `${T("Tryck på menyn", "Tap the menu")} ${chip(dotsIcon)} ${firefox ? T("vid adressfältet", "by the address bar") : T("uppe till höger", "at the top right")}`, art: page("", gHot(dotsIcon), true) },
      { cap: `${T("Välj", "Choose")} <b>${DROID}</b> ${T("eller", "or")} <b>${INST}</b>`, sub: samsung ? T("I vissa versioner: <b>Lägg till sida</b> och sedan <b>Startskärm</b>.", "In some versions: <b>Add page to</b>, then <b>Home screen</b>.") : T("Scrolla ner i menyn om du inte ser det.", "Scroll down the menu if you don't see it."),
        art: gPage + gSheet(gRow(gGrey, T("Bokmärken", "Bookmarks")) + gRow(gGrey, T("Historik", "History")) + gRow(plusIcon, DROID, true) + gRow(gGrey, T("Inställningar", "Settings")), samsung ? "" : "menu") },
      { cap: T("Bekräfta med <b>Installera</b> eller <b>Lägg till</b>", "Confirm with <b>Install</b> or <b>Add</b>"), art: confirmArt }, ...last,
    ] };
  }

  let guide = null; // { view: "film" | "steps" | "push" | "done", flow, i, paused, busy, error, opener }
  function closeGuide(remember) {
    if (!guide) return;
    const { view, opener } = guide;
    guide = null;
    const el = document.getElementById("guide");
    if (el) el.remove();
    document.documentElement.classList.remove("guide-open");
    if (remember) { if (view !== "push" || !isStandalone()) markClosed(GUIDE_KEY); if (view === "push") markClosed(PUSH_ASK_KEY); }
    if (opener && opener.isConnected) opener.focus();
  }
  function openGuide(view) {
    guide = { view, flow: view === "film" ? guideFlow() : null, i: 0, paused: false, busy: false, error: "", opener: guide ? guide.opener : document.activeElement };
    drawGuide();
  }
  function guidePush() { // sista steget: notiser (eller klart om de redan är på / inte stöds)
    openGuide(pushIsOn() || !canAskPush() ? "done" : "push");
  }
  async function guideInstall() {
    const p = deferredPrompt;
    if (!p) return;
    deferredPrompt = null; // webbläsaren låter frågan visas bara en gång
    try {
      p.prompt();
      const r = await p.userChoice;
      if (!guide) return;
      if (r && r.outcome === "accepted") { markClosed(GUIDE_KEY); guidePush(); } else openGuide("film");
    } catch (e) { if (guide) openGuide("film"); }
  }
  async function guidePushOn() {
    const g = guide;
    g.busy = true; g.error = ""; drawGuide();
    try { await pushOn(); pushState.checked = true; g.view = "done"; } catch (e) { g.error = gLang === "sv" && e.message ? e.message : Notification.permission === "default" ? T("Du behöver trycka Tillåt för att få notiser.", "You need to tap Allow to get notifications.") : T("Det gick inte att slå på notiser.", "Notifications could not be turned on."); }
    g.busy = false;
    if (guide === g) drawGuide();
    if (!onFunk()) render();
  }

  function guideBody() {
    const g = guide, f = g.flow;
    const teamPick = () => `<label class="g-pick">${T(`Vilket lag vill du få notiser om?`, `Which team do you want notifications for?`)}
      <select class="select" data-g="team"><option value="">${T(`Välj lag (valfritt)`, `Choose team (optional)`)}</option>${Object.keys(C.groups).map((k) => `<optgroup label="${esc(C.groups[k].name)}">${
        Object.keys(C.teams).filter((id) => team(id).group === k).map((id) => `<option value="${id}"${isFav(id) ? " selected" : ""}>${esc(teamName(id))}</option>`).join("")}</optgroup>`).join("")}</select></label>`;
    if (g.view === "push") {
      const blocked = window.Notification && Notification.permission === "denied";
      return `<div class="g-bell" aria-hidden="true">🔔</div>
        <h2 tabindex="-1">${isStandalone() ? T("Sista steget: slå på notiser", "Last step: turn on notifications") : T("Slå på notiser", "Turn on notifications")}</h2>
        <p>${T(`Få en notis 10 minuter före match, när det är lunch och om schemat ändras.`, `Get notified 10 minutes before a game, at lunch time and if the schedule changes. Notifications are in Swedish.`)}</p>
        ${blocked ? `<p class="funk-status err">${T(`Notiser är blockerade. Tillåt dem för appen i telefonens inställningar och öppna appen igen.`, `Notifications are blocked. Allow them for the app in your phone settings, then open the app again.`)}</p>` : `${
          g.pick || !getFavs().length ? teamPick() : `<p>${T("Du följer", "You follow")} <b>${getFavs().filter((id) => team(id)).map((id) => esc(teamName(id))).join(", ")}</b>.</p>`}
        ${g.error ? `<p class="funk-status err">${esc(g.error)}</p>` : ""}
        <button class="btn g-main" data-g="push-on" ${g.busy ? "disabled" : ""}>${g.busy ? T("Slår på…", "Turning on…") : `🔔 ${T("Slå på notiser", "Turn on notifications")}`}</button>
        <p class="muted g-small">${T(`Telefonen frågar om lov. Tryck på <b>Tillåt</b>.`, `Your phone will ask for permission. Tap <b>Allow</b>.`)}</p>`}
        <button class="btn ghost g-main" data-g="close">${blocked ? T("Stäng", "Close") : T("Inte nu", "Not now")}</button>`;
    }
    if (g.view === "done") {
      const on = pushIsOn();
      return `<div class="g-bell ok" aria-hidden="true">✓</div><h2 tabindex="-1">${T(`Allt är klart!`, `All done!`)}</h2>
        <p>${on ? `${T("Notiser är på", "Notifications are on")}${getFavs().length ? ` ${T("för", "for")} <b>${getFavs().filter((id) => team(id)).map((id) => esc(teamName(id))).join(", ")}</b>` : T(". Följ ett lag med ★ för att få notis före lagets matcher", ". Follow a team with ★ to get notified before its games")}.` : T("Öppna THH Cup från hemskärmen nästa gång.", "Open THH Cup from your home screen next time.")}</p>
        <button class="btn g-main" data-g="close">${T("Till appen", "Go to the app")}</button>`;
    }
    const url = location.origin + location.pathname;
    const actions = f.kind === "prompt" ? `<button class="btn g-main" data-g="install">${plusIcon} ${T("Lägg till på hemskärmen", "Add to Home screen")}</button>`
      : f.kind === "inapp" || f.copy ? `${f.kind === "inapp" && isAndroid ? `<a class="btn g-main" href="intent://${esc(location.host + location.pathname)}#Intent;scheme=https;package=com.android.chrome;S.browser_fallback_url=${encodeURIComponent(url)};end">${T("Öppna i Chrome", "Open in Chrome")}</a>` : ""}
        <button class="btn ${isAndroid ? "ghost " : ""}g-main" data-g="copy">${T("Kopiera länken", "Copy link")}</button>` : "";
    const toPush = (f.kind === "prompt" || f.kind === "android") && canAskPush() && !pushIsOn() ? `<button class="btn ${f.kind === "prompt" ? "ghost " : ""}g-main" data-g="to-push">🔔 ${T("Slå på notiser direkt", "Turn on notifications now")}</button>` : "";
    const oldNote = f.old ? `<p class="muted g-small">${T(`Notiser kräver iOS 16.4 eller senare. Appen fungerar ändå.`, `Notifications need iOS 16.4 or later. The app still works.`)}</p>` : "";
    if (g.view === "steps") return `<h2 tabindex="-1">${f.kind === "inapp" ? T("Öppna i webbläsaren först", "Open in your browser first") : T("Nu är det din tur", "Now it's your turn")}</h2>
      <ol class="g-steps">${f.scenes.map((s) => `<li><span>${s.cap}${s.sub ? `<small>${s.sub}</small>` : ""}</span></li>`).join("")}</ol>${oldNote}
      ${actions}${toPush}
      <div class="g-foot"><button class="linkbtn" data-g="replay">${T(`Visa filmen igen`, `Watch again`)}</button><button class="linkbtn" data-g="close">${T("Stäng", "Close")}</button></div>`;
    const s = f.scenes[g.i];
    return `<div class="g-prog" aria-hidden="true">${f.scenes.map((_, n) => `<i class="${n < g.i ? "full" : n === g.i ? "run" : ""}"><b></b></i>`).join("")}</div>
      <h2 tabindex="-1" class="g-title">${f.kind === "inapp" ? T("Öppna i webbläsaren först", "Open in your browser first") : T("Så får du cupen som app", "Get the cup as an app")}</h2>
      <div class="g-phone" aria-hidden="true"><div class="g-screen">${s.art}</div></div>
      <div class="g-cap" aria-live="polite"><p><b class="g-num">${g.i + 1}</b><span>${s.cap}</span></p>${s.sub ? `<small>${s.sub}</small>` : ""}</div>
      ${actions}
      <div class="g-ctrl"><button data-g="prev" ${g.i ? "" : "disabled"} aria-label="${T("Föregående steg", "Previous step")}">‹</button>
        <button data-g="pause" aria-label="${g.paused ? T("Spela", "Play") : T("Pausa", "Pause")}">${g.paused ? "▶" : "❚❚"}</button>
        <button data-g="next" aria-label="${T("Nästa steg", "Next step")}">›</button></div>`;
  }
  function drawGuide() {
    let el = document.getElementById("guide");
    const fresh = !el, prevView = el && el.dataset.view, focused = el && el.contains(document.activeElement) && document.activeElement.dataset.g;
    if (fresh) {
      el = document.createElement("div");
      el.id = "guide";
      el.lang = gLang;
      el.setAttribute("role", "dialog");
      el.setAttribute("aria-modal", "true");
      el.setAttribute("aria-label", T("Lägg till appen och slå på notiser", "Add the app and turn on notifications"));
      el.addEventListener("click", guideClick);
      el.addEventListener("change", (e) => { if (e.target.dataset.g === "team") { guide.pick = true; setFavs(e.target.value ? [e.target.value] : []); trackUsage(); if (!onFunk()) render(); } });
      el.addEventListener("keydown", (e) => {
        if (e.key === "Escape") return closeGuide(true);
        if (e.key !== "Tab") return;
        const all = [...el.querySelectorAll("button:not([disabled]), a[href], select")], a = document.activeElement;
        if (e.shiftKey ? a === all[0] || !all.includes(a) : a === all[all.length - 1]) { e.preventDefault(); all[e.shiftKey ? all.length - 1 : 0].focus(); }
      });
      // Förloppsstrecket är filmens klocka: när det är fullt visas nästa scen.
      el.addEventListener("animationend", (e) => { if (e.animationName === "g-run" && guide && guide.view === "film") guideStep(1); });
      document.body.appendChild(el);
      document.documentElement.classList.add("guide-open");
    }
    el.className = guide.paused ? "paused" : "";
    el.dataset.view = guide.view;
    el.innerHTML = `<div class="g-box"><button class="install-x" data-g="close" aria-label="${T("Stäng", "Close")}">×</button>${guideBody()}</div>`;
    const target = (prevView === guide.view && focused && el.querySelector(`[data-g="${focused}"]:not([disabled])`)) || (prevView !== guide.view && el.querySelector("h2"));
    if (target) target.focus({ preventScroll: true });
  }
  function guideStep(d) {
    if (guide.i + d >= guide.flow.scenes.length) guide.view = "steps"; else guide.i = Math.max(0, guide.i + d);
    drawGuide();
  }
  function guideClick(e) {
    const b = e.target.closest("[data-g]"), act = b && b.dataset.g;
    if (act === "close") closeGuide(true);
    else if (act === "next" || act === "prev") guideStep(act === "next" ? 1 : -1);
    else if (act === "pause") { // rita inte om – då skulle scenen börja om från början
      guide.paused = !guide.paused;
      document.getElementById("guide").classList.toggle("paused", guide.paused);
      b.textContent = guide.paused ? "▶" : "❚❚"; b.setAttribute("aria-label", guide.paused ? T("Spela", "Play") : T("Pausa", "Pause"));
    }
    else if (act === "replay") { guide.view = "film"; guide.i = 0; guide.paused = false; drawGuide(); }
    else if (act === "install") guideInstall();
    else if (act === "to-push") guidePush();
    else if (act === "push-on") guidePushOn();
    else if (act === "copy") {
      const url = location.origin + location.pathname;
      (navigator.clipboard ? navigator.clipboard.writeText(url) : Promise.reject()).then(() => { b.textContent = T("Kopierad ✓", "Copied ✓"); }).catch(() => { prompt(T("Kopiera länken:", "Copy the link:"), url); });
    }
  }

  // force: användaren bad om det (knapp i appen). Annars visas guiden vid första besöket och igen tidigast efter tre dagar.
  async function showInstall(force) {
    if (guide || (!force && onFunk())) return;
    if (isStandalone()) {
      if (!force && closedRecently(PUSH_ASK_KEY)) return;
      if (canAskPush() && !pushState.checked) await pushCheck();
      if (guide) return;
      if (force) guidePush();
      else if (canAskPush() && !pushIsOn() && Notification.permission !== "denied") openGuide("push");
      return;
    }
    if (!force && (closedRecently(GUIDE_KEY) || (!deferredPrompt && !isMobile))) return;
    if (canAskPush() && !pushState.checked) pushCheck(); // så att vi vet om notiserna redan är på i slutet
    openGuide("film");
  }
  window.addEventListener("beforeinstallprompt", (e) => {
    e.preventDefault();
    deferredPrompt = e;
    if (guide && guide.view !== "push" && guide.view !== "done") openGuide("film"); // byt till installation med ett tryck
    else showInstall(false);
  });
  window.addEventListener("appinstalled", () => {
    deferredPrompt = null; markClosed(GUIDE_KEY);
    if (guide && (guide.view === "film" || guide.view === "steps")) guidePush();
  });
  // Lite väntan så att Android hinner erbjuda installation med ett tryck innan guiden visas
  setTimeout(() => showInstall(false), isAndroid ? 2000 : 1200);

  if ("serviceWorker" in navigator && location.protocol === "https:") {
    // Ny version publicerad: ladda om sidan en gång automatiskt så att man inte fastnar på en gammal version.
    const hadController = !!navigator.serviceWorker.controller;
    let reloaded = false;
    // Notis mottagen medan appen är öppen: hämta meddelanden nu och igen när GitHub Pages hunnit publicera.
    navigator.serviceWorker.addEventListener("message", (ev) => {
      if (ev.data && ev.data.type === "refresh") { [0, 45000, 100000].forEach((t) => setTimeout(loadMessages, t)); if (funk.data && onWork()) loadWork(); }
    });
    navigator.serviceWorker.addEventListener("controllerchange", () => {
      if (hadController && !reloaded) { reloaded = true; location.reload(); }
    });
    navigator.serviceWorker.register("sw.js", { updateViaCache: "none" }).then((r) => {
      r.update();
      document.addEventListener("visibilitychange", () => { if (!document.hidden) r.update(); });
    }).catch(() => {});
  }
})();
