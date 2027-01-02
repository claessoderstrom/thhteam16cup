# THH Team 16 Cup

Webbapp för THH Team 16 Cup – Tyresö Hanviken Hockey, lördag 9 januari 2027.

Spelschema, gruppindelning, lagsidor (med "följ laget" och kalenderexport) samt länk till cupens infosida.
Mobilanpassad, fungerar på dator och kan sparas på hemskärmen. Fungerar offline efter första besöket.

## Publicera med GitHub Pages
1. Gå till **Settings → Pages** i repot.
2. Under *Build and deployment*: välj **Deploy from a branch**, branch **main**, mapp **/ (root)**. Spara.
3. Efter någon minut finns appen på `https://claessoderstrom.github.io/thhteam16cup/`.

## Ändra innehåll
All data finns i `data.js`:
- **Omklädningsrum:** fyll i numret under `lockerRooms` (t.ex. `"Järna SK": "4"`). `null` visas som "Meddelas senare".
- **Schema:** `schedule` – omgångar, spolning, lunch (`[lag, nästa match]`, `null` = klara för dagen) och puckkastning.
- Lag, grupper, klubbmärken, kontakt och plats.

## Testa "live-läget"
Lägg till `?now=2027-01-09T10:05` i adressen för att se hur appen ser ut under cupdagen.

## Guiden för hemskärm och notiser
Vid första besöket på mobilen visas en animerad guide (`guideFlow` i `app.js`) som anpassas efter telefon, iOS-version, webbläsare och språk (svenska, annars engelska).
Den visas igen tidigast tre dagar efter att man stängt den, och kan alltid öppnas från Info → *Visa hur*.
På iPhone går notiser bara att slå på när appen öppnats från hemskärmen, så frågan kommer vid första öppningen därifrån.

## Matchkartan
Matchnotisen säger plan, motståndare och sida. Ett tryck öppnar `#match/<omgång>-<plan>`, där en animerad karta visar planen
och lagens sidor (`viewMatch` i `app.js`). Regeln för sidorna är `entranceTeam` i `data.js`: THH har alltid sidan mot entrén,
annars laget som står först i schemat. Efter ändring: kör `node tools/build-notify.mjs` och ladda upp `tools/push-worker.js`
om notistexten ändrats. På Android visas också en kartbild i notisen (`assets/notify/karta-*.png`, byggs med
`node tools/build-maps.mjs`, kräver Playwright).

## Ny version
När du ändrar filer: höj versionsnumret `?v=` i `index.html` och `CACHE` i `sw.js`,
så hämtar alla telefoner den nya versionen direkt.

## Meddelanden under dagen

Funktionärssidan (`#funk`) är en knappmeny där varje del har en egen undersida, t.ex. `#funk/lunch` (`viewFunk` i `app.js`).

Funktionärer publicerar meddelanden under *Meddelanden* (`#funk/meddelanden`). De sparas i `messages.json`
i repot via GitHubs API och visas som en banner för alla (appen hämtar filen varje minut).
Varje meddelande har en **Dela**-knapp som öppnar telefonens delningsmeny med texten och en länk till appen.

Efter publicering (och vid tidsjustering) kan samma text skickas som SMS till klubbarnas kontaktpersoner. Appen öppnar
telefonens SMS-app med nummer och text ifyllda (`openSms` i `app.js`), så inget skickas av appen och ingen SMS-tjänst behövs.
Varje kontaktperson får ett eget SMS, så att ingen ser någon annans nummer.

Första gången behövs en GitHub-nyckel (fine-grained personal access token) med
**Contents: Read and write** för bara det här repot. Den klistras in på funktionärssidan och
sparas krypterad i `funk-token.enc.json` – den kan bara låsas upp med funktionärsinloggningen.

`tools/funk.mjs encrypt` återanvänder den befintliga datanyckeln, så nyckeln fortsätter fungera
när funktionärsdatan uppdateras.

## Laguppställningarna
Uttagningen görs i Lagappen, som sparar den i SharePoint-listan *Matcher*. Notistjänsten (`/squads` i `tools/push-worker.js`) hittar
raderna på cupens datum och skickar bara lagnummer och namn till *Laguppställning* (`#funk/lag`). Nivåer klipps bort på servern.
Namnen visas bara för inloggade och får aldrig läggas i repot.

## Arbetsschemat för föräldrarna
SharePoint-listan *Arbetsschema* är källan (`WORK_LIST` i `tools/push-worker.js`). Notistjänsten läser den, appen visar den under
*Arbetsschema* (`#funk/arbete`) för inloggade, och den som valt sitt namn får en notis när de egna passen ändras.
Listan har en rad per person och pass med kolumnerna *Uppgift, Dag, Start, Slut, Plats, Namn, Anteckning*.
Namnet är spelarens; *Alla* = gemensamt pass. *Start* kan vara "Hela dagen" och *Slut* "klart". Schemat och namnen får aldrig läggas i repot.

Under *Användning* finns en adminvy (`#funk/admin`) som visar vilka namn i schemat som är valda på någon enhet. Notistjänsten
lämnar bara ut uppgifterna mot ett eget adminlösenord, skilt från både inloggningen och meddelandelösenordet. Det väljs med en
engångskod (KV-nyckeln `adm-code`).
