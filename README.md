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

## Ny version
När du ändrar filer: höj versionsnumret `?v=` i `index.html` och `CACHE` i `sw.js`,
så hämtar alla telefoner den nya versionen direkt.
