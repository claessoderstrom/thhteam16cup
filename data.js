// THH Team 16 Cup – all cup data in one place.
// Edit this file to change teams, groups or the schedule.

window.CUP = {
  name: "THH Team 16 Cup",
  // GitHub-repot där appen ligger (används av funktionärssidan för att publicera meddelanden).
  // På GitHub Pages räknas det ut automatiskt från adressen; detta är reserv.
  repo: "claessoderstrom/thhteam16cup",
  appUrl: "https://claessoderstrom.github.io/thhteam16cup/",
  // Pushnotiser (Cloudflare Worker, se tools/push-worker.js). Den publika nyckeln är inte hemlig.
  push: { url: "https://thh-cup-push.thhcup.workers.dev", vapid: "BJ9-UBA98CyLXGHExDr0-Xh3_YWXu9so_COzEXxj3YEYORu7xdfty32BxyR6Ml1lPwT713SIV1pDpenV17tXczI" },
  date: "2027-01-09", // lördag 9 januari 2027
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
    "Matchtröjor: ta med både hemma- och bortatröjor.",
  ],
  food: [
    "Lunch och mellanmål ingår till spelare och ledare.",
    "Lunchen serveras i föreningslokalen – samma lokal som ledargenomgången på morgonen: gå förbi alla omklädningsrum, ta trappan upp och sedan första dörren till vänster.",
    "Det är lite kort om tid att äta – varje sittning har ca 25 minuter. Kom i tid till ert lags lunchtid (se ert lag i appen) så att alla hinner äta.",
  ],
  // Samling och ledargenomgång på morgonen – visas under Info (och i funktionärsdelens hålltider)
  morning: [
    { time: "08:00", title: "Samling", text: "Alla klubbar utom Djurgården och FOC samlas i Fontanahallen. Djurgården och FOC spelar först på eftermiddagen och kommer lagom till sin lunch (FOC 13:15, Djurgården 13:45)." },
    { time: "08:15", title: "Ledargenomgång", text: "Minst en ledare per klubb är med på en genomgång av dagen i föreningslokalen. Djurgården och FOC får sin genomgång på plats när de kommer.",
      where: "Föreningslokalen: gå förbi alla omklädningsrum, ta trappan upp och sedan första dörren till vänster." },
  ],
  // Ledarfika – visas under Info
  leaderFika: {
    text: "Vi bjuder alla ledare på kaffe och kaka.",
    where: "Uppe vid vårt förråd på hyllan: gå förbi omklädningsrummen, uppför trappan och fortsätt sedan upp till höger.",
    rule: "Hyllan är enbart för ledare – inga barn får gå upp i trappan annat än vid lunch. Det sitter en skylt vid trappan.",
  },
  // Försäljning i hallen (Team 16 säljer) – visas under Info, på rinkkartan och i Tyra
  sales: {
    text: "Vi har försäljning av fika, lunch och annat smått direkt till höger innanför entrén. Stöd gärna Team 16 genom att handla direkt från oss!",
    items: [
      { when: "Morgon", what: "Kaffe och frukostmackor" },
      { when: "Under dagen", what: "Varmkorv, gulaschsoppa och fika – plus lite annat smått" },
    ],
  },
  // Tävlingar i hallen – visas under Info, på rinkkartan och i Tyra
  contests: {
    text: "Under dagen har vi tävlingar och trekamp i hallen – kom förbi och var med!",
    places: [
      { name: "Trekamp", where: "I bortglömda gången – hörnet rakt över isen från entrén, på båssidan vid samma kortsida som sliprummet." },
      { name: "Tävlingar", where: "Längst in, bortanför läktaren vid publiktoaletterna." },
    ],
  },
  toilets: "Publiktoaletterna ligger längst in, bortanför läktaren – där har vi också tävlingar.",
  // Lagets kompis – visas under Info och i Tyra
  buddy: {
    title: "Lagets kompis",
    subtitle: "Både på och utanför isen",
    text: "Ledarna i varje lag utser under dagen en spelare som blir Lagets kompis – någon som har varit en extra bra kompis både på och utanför isen.",
  },
  // Vattenpåfyllning – visas under Info, på rinkkartan och i Tyra
  water: {
    text: "Vattenflaskorna fyller ni på i sliprummet.",
    where: "Sliprummet ligger mitt på kortsidan precis under matchklockan – kortsidan mittemot Hyllan.",
  },
  // Skridskoslipning – visas under Info med ring-knappar
  sharpening: {
    text: "Vi rekommenderar att alla spelare slipar skridskorna före cupen så att det är klart.",
    emergency: "Om skridskorna i nödfall behöver slipas om under dagen, kontakta våra materialare:",
    contacts: [
      { name: "Jocke", phone: "070 847 04 58", href: "tel:+46708470458" },
      { name: "Per", phone: "070 307 73 07", href: "tel:+46703077307" },
    ],
  },
  // Puckkastning – lyfts fram på startsidan, i schemat och under info
  puckThrow: {
    title: "Puckkastning",
    reminder: "Glöm inte att köpa puckar till puckkastningen",
    where: "Puckar och lotter köper du rakt fram innanför entrén – utanför kafeterian/vaktis.",
    whereShort: "Puckar & lotter: rakt fram innanför entrén.",
  },

  // Omklädningsrum per klubb. null = inte bestämt än (visas som "Meddelas senare").
  // Antal spelare per klubb – visas på sidan Klubbar (håll i synk med funktionärsdatan)
  clubPlayers: {
    "Väsby Hockey": 15,
    "Vallentuna Hockey": 16,
    "FOC Farsta": 9,
    "Djurgårdens IF": 9,
    "Haninge Anchors": 14,
    "Viggbyholm": 14,
    "Järna SK": 22,
    "THH": 20,
    "Knivsta Spartans": 10,
    "Nyköpings SK": 10,
  },
  // Antal för klubbar som ännu inte ligger i den krypterade funktionärsfilen (används bara på funktionärssidan).
  // Finns klubben i funk.enc.json gäller den i stället.
  clubCounts: {
    "Nyköpings SK": { players: 10, leaders: 2 },
    "Älta IF": { players: 9, leaders: 2 }, // preliminärt – högst så många, exakt antal kommer
  },
  // Omklädningsrum efter storlek: 10 & 9 störst, sedan 7 & 8, 4 & 5, minst 3 & 6. Största klubbarna i största rummen.
  lockerRooms: {
    "THH": "10",
    "Djurgårdens IF": "6",
    "FOC Farsta": "3",
    "Haninge Anchors": "5",
    "Järna SK": "8",
    "Vallentuna Hockey": "7",
    "Viggbyholm": "4",
    "Väsby Hockey": "9",
    "Knivsta Spartans": "9", // delar rum 9 med Väsby Hockey
    "Nyköpings SK": "2", // domarrummet
    "Älta IF": "6", // förmiddagen – Djurgården tar över rummet efter dem
  },
  // Klubbar som bara har sitt rum en del av dagen (from/until). Klubbar i samma rum räknas då inte som att de delar rum.
  lockerTimes: {
    "Älta IF": { until: "13:40" },
    "Djurgårdens IF": { from: "13:45" },
  },

  // Matchtröjor per klubb: [primär, sekundär]. Källa: klubbarnas registrerade färger hos Svenska Ishockeyförbundet
  // (stats.swehockey.se). Djurgården enligt arrangören (gul/vit). Appen räknar själv ut vilken tröja varje lag
  // ska ha i varje match så att färgerna aldrig krockar och inget lag behöver byta mer än en gång.
  // Tillåtna färger: Röd, Vit, Gul, Grön, Lila, Blå, Svart, Orange, Grå, Ljusblå
  // Hemmaklubben spelar i sitt primära ställ (rött) i alla matcher om det går – andra lag byter hellre.
  homeClub: "THH",
  // Sida på planen (spelet går på tvären, ett mål vid varje långsida). THH har alltid sidan mot entrén & försäljningen.
  // I övriga matcher gäller laget som står först i schemat. Det andra laget har sidan mot båsen.
  // Ändras regeln: kör "node tools/build-notify.mjs" (matchnotiserna läser sidan ur notify.json).
  entranceTeam(home, away) {
    return this.teams[away].club === this.homeClub && this.teams[home].club !== this.homeClub ? away : home;
  },
  jerseys: {
    "THH": ["Röd", "Vit"],
    "Djurgårdens IF": ["Gul", "Vit"],
    "FOC Farsta": ["Blå", "Vit"],
    "Haninge Anchors": ["Lila", "Vit"],
    "Järna SK": ["Röd", "Vit"],
    "Vallentuna Hockey": ["Röd", "Vit"],
    "Viggbyholm": ["Röd", "Vit"],
    "Väsby Hockey": ["Grön", "Vit"],
    "Knivsta Spartans": ["Mörkgrå", "Vit"],
    "Nyköpings SK": ["Svart", "Vit"],
    "Älta IF": ["Svart", "Vit"],
  },

  rules: [
    "Grupp A och C: 2 × 10 min",
    "Grupp B: 2 × 8 min (kortare matcher eftersom lagen spelar fler)",
    "Rullande speltid – klockan stoppas inte, med 1 minuts paus mellan perioderna",
    "Spolning efter var 3:e omgång (15 min)",
  ],

  // Kalla aldrig grupperna för nivåer i appen – bara Grupp A–C.
  groups: {
    A: { name: "Grupp A", short: "Grupp A", length: "2 × 10 min" },
    B: { name: "Grupp B", short: "Grupp B", length: "2 × 8 min" },
    C: { name: "Grupp C", short: "Grupp C", length: "2 × 10 min" },
  },

  // Klubbmärken. Lägg en bildfil i assets/clubs/ och lägg till klubben här.
  // Klubbar utan märke visar en förkortning i klubbfärg.
  // Klubbarnas färger från loggorna: [huvudfärg, accentfärg] – används på dörrskyltarna
  clubColors: {
    "THH": ["#c8102e", "#b08d57"],
    "Väsby Hockey": ["#c61d23", "#009650"],
    "Djurgårdens IF": ["#0568af", "#ffd200"],
    "Haninge Anchors": ["#005191", "#870337"],
    "Vallentuna Hockey": ["#e92900", "#17181c"],
    "Viggbyholm": ["#101d82", "#d50524"],
    "FOC Farsta": ["#0d2844", "#c8202f"],
    "Järna SK": ["#9b1111", "#17181c"],
    "Knivsta Spartans": ["#17181c", "#a5865c"],
    "Nyköpings SK": ["#970808", "#17181c"],
    "Älta IF": ["#17181c", "#ffd200"],
  },
  // Större logga där det finns plats (dörrskyltar)
  clubLogosLarge: {
    "FOC Farsta": "assets/clubs/foc-full.png",
  },
  clubLogos: {
    "THH": "assets/logo.png",
    "Väsby Hockey": "assets/clubs/vasby.svg",
    "Djurgårdens IF": "assets/clubs/dif.svg",
    "Haninge Anchors": "assets/clubs/haninge.svg",
    "Vallentuna Hockey": "assets/clubs/vallentuna.svg",
    "Viggbyholm": "assets/clubs/viggbyholm.svg",
    "FOC Farsta": "assets/clubs/foc.png",
    "Järna SK": "assets/clubs/jarna.png",
    "Knivsta Spartans": "assets/clubs/knivsta.png",
    "Nyköpings SK": "assets/clubs/nykoping.png",
    "Älta IF": "assets/clubs/alta.png",
  },

  // id: { club, team, group }
  teams: {
    "vasby1": { club: "Väsby Hockey", team: "Lag 1", group: "A" },
    "vallentuna2": { club: "Vallentuna Hockey", team: "Lag 2", group: "A" },
    "knivsta1": { club: "Knivsta Spartans", team: "Lag 1", group: "A" },
    "nykoping1": { club: "Nyköpings SK", team: "Lag 1", group: "A" },
    "thh2": { club: "THH", team: "Lag 2", group: "A" },

    "vasby2": { club: "Väsby Hockey", team: "Lag 2", group: "B" },
    "dif1": { club: "Djurgårdens IF", team: "Lag 1", group: "B" },
    "haninge1": { club: "Haninge Anchors", team: "Lag 1", group: "B" },
    "foc1": { club: "FOC Farsta", team: "Lag 1", group: "B" },
    "jarna3": { club: "Järna SK", team: "Lag 3", group: "B" },
    "vallentuna1": { club: "Vallentuna Hockey", team: "Lag 1", group: "B" },
    "viggbyholm1": { club: "Viggbyholm", team: "Lag 1", group: "B" },
    "jarna2": { club: "Järna SK", team: "Lag 2", group: "B" },
    "thh1": { club: "THH", team: "Lag 1", group: "B" },

    "jarna1": { club: "Järna SK", team: "Lag 1", group: "C" },
    "haninge2": { club: "Haninge Anchors", team: "Lag 2", group: "C" },
    "viggbyholm2": { club: "Viggbyholm", team: "Lag 2", group: "C" },
    "thh3": { club: "THH", team: "Lag 3", group: "C" },
    "alta1": { club: "Älta IF", team: "Lag 1", group: "C" },
  },

  // Chronological list of events.
  // type "round": games = [[plan, group, home, away], ...]
  // THH:s matcher ligger alltid på plan 2 (önskemål från arrangören).
  // type "resurface": spolning
  // type "lunch": teams = [[teamId, nästa match], ...]
  // Ändras omgångar eller luncher: kör "node tools/build-notify.mjs" (match- och lunchnotiserna läser notify.json).
  // Lunch: [lag, nästa match] – null = klara för dagen. Kör "node tools/build-notify.mjs" efter ändringar.
  schedule: [
    { type: "round", no: 1, start: "09:00", end: "09:21", games: [
      [1, "A", "knivsta1", "nykoping1"],
      [2, "C", "alta1", "haninge2"] ] },
    { type: "round", no: 2, start: "09:28", end: "09:49", games: [
      [1, "A", "vallentuna2", "vasby1"],
      [2, "C", "thh3", "viggbyholm2"] ] },
    { type: "round", no: 3, start: "09:56", end: "10:17", games: [
      [1, "C", "jarna1", "alta1"],
      [2, "A", "thh2", "knivsta1"] ] },
    { type: "resurface", start: "10:24", end: "10:39" },
    { type: "round", no: 4, start: "10:39", end: "11:00", games: [
      [1, "A", "nykoping1", "vasby1"],
      [2, "C", "haninge2", "thh3"] ] },
    { type: "round", no: 5, start: "11:07", end: "11:28", games: [
      [1, "C", "viggbyholm2", "jarna1"],
      [2, "A", "thh2", "vallentuna2"] ] },
    { type: "lunch", start: "11:10", teams: [
      ["nykoping1", "12:18"], ["jarna2", "14:25"], ["haninge2", "12:18"] ] },
    { type: "round", no: 6, start: "11:35", end: "11:56", games: [
      [1, "A", "vasby1", "knivsta1"],
      [2, "C", "alta1", "thh3"] ] },
    { type: "lunch", start: "11:35", teams: [
      ["thh2", "12:46"], ["haninge1", "14:49"], ["jarna3", "14:49"], ["viggbyholm2", "12:46"] ] },
    { type: "resurface", start: "12:03", end: "12:18" },
    { type: "lunch", start: "12:10", teams: [
      ["knivsta1", "13:14"], ["vasby2", "14:25"], ["viggbyholm1", "14:25"], ["thh3", "13:14"] ] },
    { type: "round", no: 7, start: "12:18", end: "12:39", games: [
      [1, "C", "haninge2", "jarna1"],
      [2, "A", "nykoping1", "vallentuna2"] ] },
    { type: "round", no: 8, start: "12:46", end: "13:07", games: [
      [1, "C", "viggbyholm2", "alta1"],
      [2, "A", "vasby1", "thh2"] ] },
    { type: "round", no: 9, start: "13:14", end: "13:35", games: [
      [1, "A", "knivsta1", "vallentuna2"],
      [2, "C", "jarna1", "thh3"] ] },
    { type: "lunch", start: "13:15", teams: [
      ["vasby1", null], ["foc1", "14:25"], ["vallentuna1", "14:49"], ["alta1", null] ] },
    { type: "resurface", start: "13:42", end: "13:57" },
    { type: "lunch", start: "13:45", teams: [
      ["vallentuna2", null], ["dif1", "14:49"], ["thh1", "16:26"], ["jarna1", null] ] },
    { type: "round", no: 10, start: "13:57", end: "14:18", games: [
      [1, "C", "haninge2", "viggbyholm2"],
      [2, "A", "nykoping1", "thh2"] ] },
    { type: "round", no: 11, start: "14:25", end: "14:42", games: [
      [1, "B", "foc1", "vasby2"],
      [2, "B", "jarna2", "viggbyholm1"] ] },
    { type: "round", no: 12, start: "14:49", end: "15:06", games: [
      [1, "B", "dif1", "haninge1"],
      [2, "B", "jarna3", "vallentuna1"] ] },
    { type: "puck", start: "15:13", end: "15:23" },
    { type: "resurface", start: "15:23", end: "15:38" },
    { type: "round", no: 13, start: "15:38", end: "15:55", games: [
      [1, "B", "vasby2", "jarna2"],
      [2, "B", "viggbyholm1", "foc1"] ] },
    { type: "round", no: 14, start: "16:02", end: "16:19", games: [
      [1, "B", "dif1", "jarna3"],
      [2, "B", "haninge1", "vallentuna1"] ] },
    { type: "round", no: 15, start: "16:26", end: "16:43", games: [
      [1, "B", "vasby2", "viggbyholm1"],
      [2, "B", "thh1", "foc1"] ] },
    { type: "resurface", start: "16:50", end: "17:05" },
    { type: "round", no: 16, start: "17:05", end: "17:22", games: [
      [1, "B", "vallentuna1", "dif1"],
      [2, "B", "haninge1", "jarna2"] ] },
    { type: "round", no: 17, start: "17:29", end: "17:46", games: [
      [1, "B", "jarna3", "viggbyholm1"],
      [2, "B", "thh1", "vasby2"] ] },
    { type: "round", no: 18, start: "17:53", end: "18:10", games: [
      [1, "B", "jarna2", "vallentuna1"],
      [2, "B", "foc1", "dif1"] ] },
    { type: "resurface", start: "18:17", end: "18:32" },
    { type: "round", no: 19, start: "18:32", end: "18:49", games: [
      [1, "B", "viggbyholm1", "haninge1"],
      [2, "B", "jarna3", "thh1"] ] },
    { type: "round", no: 20, start: "18:56", end: "19:13", games: [
      [1, "B", "vallentuna1", "vasby2"],
      [2, "B", "dif1", "jarna2"] ] },
    { type: "round", no: 21, start: "19:20", end: "19:37", games: [
      [1, "B", "foc1", "jarna3"],
      [2, "B", "haninge1", "thh1"] ] },
  ],
};
