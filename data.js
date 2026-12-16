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
    "Två nivåer: Lätt/Medel och Svår.",
    "Matchtröjor: ta med både hemma- och bortatröjor.",
  ],
  food: [
    "Lunch och mellanmål ingår till spelare och ledare.",
    "Lunchen serveras i föreningslokalen – samma lokal som ledargenomgången på morgonen: gå förbi alla omklädningsrum, ta trappan upp och sedan första dörren till vänster.",
    "Det är lite kort om tid att äta – varje sittning har ca 25 minuter. Kom i tid till ert lags lunchtid (se ert lag i appen) så att alla hinner äta.",
  ],
  // Samling och ledargenomgång på morgonen – visas under Info (och i funktionärsdelens hålltider)
  morning: [
    { time: "08:00", title: "Samling för alla lag", text: "Alla lag samlas i Fontanahallen." },
    { time: "08:15", title: "Ledargenomgång", text: "Minst en ledare per klubb är med på en genomgång av dagen i föreningslokalen.",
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
  },

  // Matchtröjor per klubb: [primär, sekundär]. Källa: klubbarnas registrerade färger hos Svenska Ishockeyförbundet
  // (stats.swehockey.se). Djurgården enligt arrangören (gul/vit). Appen räknar själv ut vilken tröja varje lag
  // ska ha i varje match så att färgerna aldrig krockar och inget lag behöver byta mer än en gång.
  // Tillåtna färger: Röd, Vit, Gul, Grön, Lila, Blå, Svart, Orange, Grå, Ljusblå
  // Hemmaklubben spelar i sitt primära ställ (rött) i alla matcher om det går – andra lag byter hellre.
  homeClub: "THH",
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
  },

  rules: [
    "Lätt/Medel: 2 × 8 min",
    "Svår: 2 × 12 min (längre speltid pga färre lag, dvs färre matcher)",
    "Rullande speltid – klockan stoppas inte, med 1 minuts paus mellan perioderna",
    "Spolning efter var 3:e omgång (15 min)",
  ],

  groups: {
    A: { name: "Lätt/Medel grupp A", short: "Grupp A", level: "Lätt/Medel" },
    B: { name: "Lätt/Medel grupp B", short: "Grupp B", level: "Lätt/Medel" },
    C: { name: "Svår grupp C", short: "Grupp C", level: "Svår" },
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
  },

  // id: { club, team, group }
  teams: {
    "vasby1":      { club: "Väsby Hockey",          team: "Lag 1", group: "A" },
    "dif1":        { club: "Djurgårdens IF", team: "Lag 1", group: "A" },
    "haninge1":    { club: "Haninge Anchors",       team: "Lag 1", group: "A" },
    "vallentuna2": { club: "Vallentuna Hockey",     team: "Lag 2", group: "A" },
    "thh2":        { club: "THH",                   team: "Lag 2", group: "A" },
    "jarna3":      { club: "Järna SK",              team: "Lag 3", group: "A" },
    "knivsta1":    { club: "Knivsta Spartans",      team: "Lag 1", group: "A" },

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
  // type "lunch": teams = [[teamId, nästa match], ...]
  // Ändras omgångar eller luncher: kör "node tools/build-notify.mjs" (match- och lunchnotiserna läser notify.json).
  schedule: [
    { type: "round", no: 1, start: "09:00", end: "09:25", games: [
      [1, "C", "haninge2", "jarna1"],
      [2, "C", "viggbyholm2", "thh3"] ] },
    { type: "round", no: 2, start: "09:32", end: "09:49", games: [
      [1, "B", "thh1", "vasby2"],
      [2, "A", "thh2", "jarna3"] ] },
    { type: "round", no: 3, start: "09:56", end: "10:21", games: [
      [1, "C", "haninge2", "viggbyholm2"],
      [2, "C", "jarna1", "thh3"] ] },
    { type: "resurface", start: "10:28", end: "10:43" },
    { type: "round", no: 4, start: "10:43", end: "11:00", games: [
      [1, "A", "haninge1", "jarna3"],
      [2, "B", "vasby2", "viggbyholm1"] ] },
    // Lunch: [lag, nästa match] – null = klara för dagen. Kör "node tools/build-notify.mjs" efter ändringar (automatiska lunchnotiser). Fem sittningar à 25 min som inte överlappar (max ca 35 personer; 12:00 ca 40 med Knivsta).
    { type: "lunch", start: "11:00", teams: [
      ["thh1", "12:18"], ["vasby1", "12:42"], ["foc1", "13:45"] ] },
    { type: "round", no: 5, start: "11:07", end: "11:32", games: [
      [1, "C", "jarna1", "viggbyholm2"],
      [2, "C", "haninge2", "thh3"] ] },
    { type: "round", no: 6, start: "11:39", end: "11:56", games: [
      [1, "A", "jarna3", "vallentuna2"],
      [2, "A", "knivsta1", "thh2"] ] },
    { type: "lunch", start: "12:00", teams: [
      ["jarna3", "12:42"], ["vallentuna2", "13:06"], ["thh2", "13:06"], ["knivsta1", "13:45"] ] },
    { type: "resurface", start: "12:03", end: "12:18" },
    { type: "round", no: 7, start: "12:18", end: "12:35", games: [
      [1, "B", "vallentuna1", "vasby2"],
      [2, "B", "thh1", "viggbyholm1"] ] },
    { type: "lunch", start: "12:25", teams: [
      ["jarna1", null], ["haninge2", null], ["viggbyholm2", null], ["jarna2", "13:06"] ] },
    { type: "round", no: 8, start: "12:42", end: "12:59", games: [
      [1, "A", "haninge1", "vasby1"],
      [2, "A", "jarna3", "dif1"] ] },
    { type: "lunch", start: "12:50", teams: [
      ["vasby2", "13:45"], ["viggbyholm1", "14:09"], ["vallentuna1", "14:09"] ] },
    { type: "round", no: 9, start: "13:06", end: "13:23", games: [
      [1, "A", "thh2", "vallentuna2"],
      [2, "B", "thh1", "jarna2"] ] },
    { type: "lunch", start: "13:15", teams: [
      ["dif1", "14:09"], ["haninge1", "14:09"], ["thh3", null] ] },
    { type: "resurface", start: "13:30", end: "13:45" },
    { type: "round", no: 10, start: "13:45", end: "14:02", games: [
      [1, "A", "knivsta1", "jarna3"],
      [2, "B", "foc1", "vasby2"] ] },
    { type: "round", no: 11, start: "14:09", end: "14:26", games: [
      [1, "A", "dif1", "haninge1"],
      [2, "B", "viggbyholm1", "vallentuna1"] ] },
    { type: "round", no: 12, start: "14:33", end: "14:50", games: [
      [1, "B", "vasby2", "jarna2"],
      [2, "A", "vallentuna2", "vasby1"] ] },
    { type: "puck", start: "14:57", end: "15:07" },
    { type: "resurface", start: "15:07", end: "15:22" },
    { type: "round", no: 13, start: "15:22", end: "15:39", games: [
      [1, "B", "thh1", "foc1"],
      [2, "A", "thh2", "dif1"] ] },
    { type: "round", no: 14, start: "15:46", end: "16:03", games: [
      [1, "A", "vallentuna2", "haninge1"],
      [2, "B", "jarna2", "vallentuna1"] ] },
    { type: "round", no: 15, start: "16:10", end: "16:27", games: [
      [1, "A", "knivsta1", "vasby1"],
      [2, "B", "viggbyholm1", "foc1"] ] },
    { type: "resurface", start: "16:34", end: "16:49" },
    { type: "round", no: 16, start: "16:49", end: "17:06", games: [
      [1, "B", "foc1", "jarna2"],
      [2, "B", "thh1", "vallentuna1"] ] },
    { type: "round", no: 17, start: "17:13", end: "17:30", games: [
      [1, "A", "knivsta1", "dif1"],
      [2, "A", "thh2", "vasby1"] ] },
    { type: "round", no: 18, start: "17:37", end: "17:54", games: [
      [1, "B", "vallentuna1", "foc1"],
      [2, "B", "jarna2", "viggbyholm1"] ] },
    { type: "resurface", start: "18:01", end: "18:16" },
    { type: "round", no: 19, start: "18:16", end: "18:33", games: [
      [1, "A", "knivsta1", "vallentuna2"],
      [2, "A", "thh2", "haninge1"] ] },
    { type: "round", no: 20, start: "18:40", end: "18:57", games: [
      [1, "A", "vasby1", "dif1"] ] },
  ],
};
