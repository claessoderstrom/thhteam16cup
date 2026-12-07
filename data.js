// THH Team 16 Cup – all cup data in one place.
// Edit this file to change teams, groups or the schedule.

window.CUP = {
  name: "THH Team 16 Cup",
  date: "2027-01-09", // lördag 9 januari 2027
  infoUrl: "https://sway.cloud.microsoft/jJUwZgTWDhZBV3FE?ref=Link",
  venue: {
    name: "Fontanahallen",
    address: "Skolvägen 33, 135 55 Tyresö",
    appleMaps: "https://maps.apple.com/?address=Skolv%C3%A4gen%2033,%20135%2055%20Tyres%C3%B6,%20Sweden&ll=59.225483,18.219935&q=Skolv%C3%A4gen%2033",
    googleMaps: "https://maps.app.goo.gl/8gCnpkyDYPBjbGdE6",
    parking: "Parkering finns och är gratis, dock finns det begränsat med platser så tänk på hur ni parkerar så att alla får plats. ❤️",
  },
  contact: {
    name: "Frida Östhem",
    role: "Lagledare",
    phone: "073 555 88 60",
    phoneHref: "tel:+46735558860",
    email: "thhteam16@hanvikenssk.se",
  },
  matchInfo: [
    "Ishockeyförbundets riktlinjer för U11, barn födda 2016. (Undantag kan ges, kontakta oss.)",
    "Två nivåer: svår och medel/lätt.",
    "Matchtröjor: ta med både hemma- och bortatröjor.",
  ],
  food: [
    "Lunch och mellanmål ingår till spelare och ledare.",
    "Kafeteria finns i ishallen med försäljning av mat, dryck och annat tilltugg.",
  ],
  fee: {
    lines: [
      "Lag 1: 2 500 kr/lag + 200 kr/spelare",
      "Lag 2: 2 000 kr/lag + 200 kr/spelare",
      "I avgiften ingår 8 spelare (inkl. målvakt) + 2 ledare, samt lunch till spelare och ledare.",
      "Fler ledare per lag: 200 kr/ledare.",
    ],
    payment: "Betalning till THH16:s konto i Swedbank – clearing 8327-9, kontonummer 764 950 756-8. Det går också bra att swisha.",
    terms: [
      "Anmälan är bindande och blir giltig först när betalningen har kommit in.",
      "Avanmälan sker skriftligen via e-post eller, helst, via telefon till Frida Östhem.",
    ],
  },
  rules: [
    "Lätt/Medel: 2 × 8 min",
    "Svår: 2 × 12 min (längre speltid pga färre lag, dvs färre matcher)",
    "Spolning efter var 3:e omgång (15 min)",
  ],

  groups: {
    A: { name: "Lätt/Medel grupp A", short: "Grupp A", level: "Lätt/Medel" },
    B: { name: "Lätt/Medel grupp B", short: "Grupp B", level: "Lätt/Medel" },
    C: { name: "Svår grupp C", short: "Grupp C", level: "Svår" },
  },

  // Klubbmärken. Lägg en bildfil i assets/clubs/ och lägg till klubben här.
  // Klubbar utan märke visar en förkortning i klubbfärg.
  clubLogos: {
    "THH": "assets/logo.png",
    "Väsby Hockey": "assets/clubs/vasby.svg",
    "Djurgårdens IF lag 16": "assets/clubs/dif.svg",
    "Haninge Anchors": "assets/clubs/haninge.svg",
    "Vallentuna Hockey": "assets/clubs/vallentuna.svg",
    "Viggbyholm": "assets/clubs/viggbyholm.svg",
    "FOC Farsta": "assets/clubs/foc.png",
    "Järna SK": "assets/clubs/jarna.png",
  },

  // id: { club, team, group }
  teams: {
    "vasby1":      { club: "Väsby Hockey",          team: "Lag 1", group: "A" },
    "dif1":        { club: "Djurgårdens IF lag 16", team: "Lag 1", group: "A" },
    "haninge1":    { club: "Haninge Anchors",       team: "Lag 1", group: "A" },
    "vallentuna2": { club: "Vallentuna Hockey",     team: "Lag 2", group: "A" },
    "thh2":        { club: "THH",                   team: "Lag 2", group: "A" },
    "jarna3":      { club: "Järna SK",              team: "Lag 3", group: "A" },

    "vallentuna1": { club: "Vallentuna Hockey",     team: "Lag 1", group: "B" },
    "foc1":        { club: "FOC Farsta",            team: "Lag 1", group: "B" },
    "viggbyholm1": { club: "Viggbyholm",            team: "Lag 1", group: "B" },
    "thh1":        { club: "THH",                   team: "Lag 1", group: "B" },
    "vasby2":      { club: "Väsby Hockey",          team: "Lag 2", group: "B" },
    "jarna2":      { club: "Järna SK",              team: "Lag 2", group: "B" },

    "jarna1":      { club: "Järna SK",              team: "Lag 1", group: "C" },
    "haninge2":    { club: "Haninge Anchors",       team: "Lag 2", group: "C" },
    "viggbyholm2": { club: "Viggbyholm",            team: "Lag 2", group: "C" },
    "thh3":        { club: "THH",                   team: "Lag 3", group: "C" },
  },

  // Chronological list of events.
  // type "round": games = [[plan, group, home, away], ...]
  // type "resurface": spolning
  // type "lunch": teams = [[teamId, backAt], ...]
  schedule: [
    { type: "round", no: 1, start: "08:00", end: "08:17", games: [
      [1, "A", "vasby1", "dif1"],
      [2, "A", "haninge1", "vallentuna2"] ] },
    { type: "round", no: 2, start: "08:24", end: "08:41", games: [
      [1, "A", "jarna3", "thh2"],
      [2, "B", "viggbyholm1", "foc1"] ] },
    { type: "round", no: 3, start: "08:48", end: "09:05", games: [
      [1, "B", "jarna2", "vasby2"],
      [2, "B", "thh1", "vallentuna1"] ] },
    { type: "resurface", start: "09:12", end: "09:27" },
    { type: "round", no: 4, start: "09:27", end: "09:52", games: [
      [1, "C", "viggbyholm2", "haninge2"],
      [2, "C", "jarna1", "thh3"] ] },
    { type: "round", no: 5, start: "09:59", end: "10:16", games: [
      [1, "A", "vasby1", "haninge1"],
      [2, "A", "jarna3", "dif1"] ] },
    { type: "round", no: 6, start: "10:23", end: "10:40", games: [
      [1, "A", "thh2", "vallentuna2"],
      [2, "B", "viggbyholm1", "jarna2"] ] },
    { type: "resurface", start: "10:47", end: "11:02" },
    { type: "round", no: 7, start: "11:02", end: "11:19", games: [
      [1, "B", "thh1", "foc1"],
      [2, "B", "vallentuna1", "vasby2"] ] },
    { type: "lunch", start: "11:19", teams: [
      ["foc1", "13:01"], ["thh1", "12:37"], ["vallentuna1", "13:01"], ["vasby2", "13:01"] ] },
    { type: "round", no: 8, start: "11:26", end: "11:43", games: [
      [1, "A", "vasby1", "jarna3"],
      [2, "A", "thh2", "haninge1"] ] },
    { type: "lunch", start: "11:43", teams: [
      ["haninge1", "14:04"], ["jarna3", "13:25"], ["thh2", "13:25"], ["vasby1", "13:25"] ] },
    { type: "round", no: 9, start: "11:50", end: "12:15", games: [
      [1, "C", "viggbyholm2", "jarna1"],
      [2, "C", "thh3", "haninge2"] ] },
    { type: "lunch", start: "12:15", teams: [
      ["haninge2", "14:28"], ["jarna1", "14:28"], ["thh3", "14:28"], ["viggbyholm2", "14:28"] ] },
    { type: "resurface", start: "12:22", end: "12:37" },
    { type: "round", no: 10, start: "12:37", end: "12:54", games: [
      [1, "A", "vallentuna2", "dif1"],
      [2, "B", "viggbyholm1", "thh1"] ] },
    { type: "lunch", start: "12:54", teams: [
      ["dif1", "14:04"], ["vallentuna2", "13:25"], ["viggbyholm1", "14:04"] ] },
    { type: "round", no: 11, start: "13:01", end: "13:18", games: [
      [1, "B", "vallentuna1", "jarna2"],
      [2, "B", "vasby2", "foc1"] ] },
    { type: "lunch", start: "13:18", teams: [
      ["jarna2", "15:00"] ] },
    { type: "round", no: 12, start: "13:25", end: "13:42", games: [
      [1, "A", "vasby1", "thh2"],
      [2, "A", "vallentuna2", "jarna3"] ] },
    { type: "resurface", start: "13:49", end: "14:04" },
    { type: "round", no: 13, start: "14:04", end: "14:21", games: [
      [1, "A", "dif1", "haninge1"],
      [2, "B", "viggbyholm1", "vallentuna1"] ] },
    { type: "round", no: 14, start: "14:28", end: "14:53", games: [
      [1, "C", "viggbyholm2", "thh3"],
      [2, "C", "haninge2", "jarna1"] ] },
    { type: "round", no: 15, start: "15:00", end: "15:17", games: [
      [1, "B", "vasby2", "thh1"],
      [2, "B", "foc1", "jarna2"] ] },
    { type: "resurface", start: "15:24", end: "15:39" },
    { type: "round", no: 16, start: "15:39", end: "15:56", games: [
      [1, "A", "vasby1", "vallentuna2"],
      [2, "A", "dif1", "thh2"] ] },
    { type: "round", no: 17, start: "16:03", end: "16:20", games: [
      [1, "A", "haninge1", "jarna3"],
      [2, "B", "viggbyholm1", "vasby2"] ] },
    { type: "round", no: 18, start: "16:27", end: "16:44", games: [
      [1, "B", "foc1", "vallentuna1"],
      [2, "B", "jarna2", "thh1"] ] },
  ],
};
