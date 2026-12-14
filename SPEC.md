# SPEC.md — Qubic 3D Piškvorky 4×4×4 (`qubic.olexicak.link`)

## 1. Cieľ a architektúra
Online aj lokálna hra **3D Piškvorky 4×4×4 (Qubic — 4 v rade)** bez gravitácie, na zero-build Cloudflare stacku:
- **Režimy:** Online (2 hráči na pokračovanie cez odkaz bez registrácie), Lokálny Pass & Play (2 hráči na jednom zariadení) a Hra proti lokálnemu AI botovi (Ľahký / Stredný / Ťažký — 100 % v prehliadači bez externých API).
- **Doména:** `qubic.olexicak.link`
- **Frontend:** Zero-build Vanilla HTML5, CSS3, Vanilla JS (ES Modules). Žiadne frameworky, žiadny Three.js, žiadny build krok.
- **Backend:** Cloudflare Workers + Static Assets (`[assets]` v `wrangler.toml`) + Cloudflare D1 (SQLite).
- **Single Source of Truth:** `public/js/qubic-engine.js` je čistý ES modul bez DOM/Node závislostí, ktorý importuje prehliadač aj Worker (`../public/js/qubic-engine.js`).
- **Ochrana `/admin`:** Cloudflare Access na `/admin`, `/admin.html` a `/api/admin/*` + overenie hlavičky `Cf-Access-Authenticated-User-Email` vo Workeri (bypass len pre `localhost` / `127.0.0.1`).

---

## 2. Štruktúra projektu
- `wrangler.toml` — konfigurácia Workera, D1 binding `DB`, `[assets]` na `./public`, `run_worker_first = ["/api/*", "/g/*", "/admin", "/admin/*"]`
- `migrations/0001_init.sql` — SQL schéma D1 databázy
- `src/worker.js` — router pre API, čisté URL (`/g/:id` -> `game.html`, `/admin` -> `admin.html`) a Cloudflare Access kontrolu
- `src/api/games.js` — zakladanie, pripojenie, ťahy, undo, vzdanie sa, odveta (rematch) a zoznam mojich hier
- `src/api/admin.js` — štatistiky návštev a správa miestností
- `public/index.html` — úvodná stránka (Online miestnosť, Moje rozohrané hry, Proti AI botovi, Lokálny Pass & Play)
- `public/game.html` — herná obrazovka pre všetky 3 režimy
- `public/admin.html` — administrátorský prehľad
- `public/css/style.css` — responzívne štýly (mobile-first, tmavý čistý technický alebo kontrastný svetlý dizajn, jasné farebné rozlíšenie X a O)
- `public/js/qubic-engine.js` — zdieľaný engine (64 políčok, 76 výherných línií, validácia ťahov, detekcia výhry/remízy)
- `public/js/bot.js` — lokálny AI bot (Ľahký / Stredný / Ťažký — heuristika 76 línií + Alpha-Beta Minimax)
- `public/js/cube-3d.js` — interaktívna otočná 3D kocka na HTML5 `<canvas>` (čistá 3D rotácia + perspektíva + painter's algorithm, bez externých knižníc)
- `public/js/rules-modal.js` — stručný modál `? Pravidlá` (4 poschodia, typy výherných línií vrátane priestorových uhlopriečok)
- `public/js/sound.js` — jemné syntetické zvuky (položenie kameňa, výhra) cez Web Audio API
- `public/js/storage.js` — `localStorage` pre tokeny, zoznam rozohraných hier, stav Pass & Play / Bot hier, nastavenia a denný príznak návštevy
- `public/js/home.js`, `public/js/game.js`, `public/js/admin.js` — logika jednotlivých stránok
- `tests/engine.test.mjs` — Node unit testy pre engine a bota
- `AGENTS.md`, `whatsnew.md`

---

## 3. Databázová schéma (`migrations/0001_init.sql`)

```sql
CREATE TABLE IF NOT EXISTS games (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'waiting' CHECK (status IN ('waiting', 'playing', 'finished')),
  turn TEXT NOT NULL DEFAULT 'X' CHECK (turn IN ('X', 'O')),
  starting_player TEXT NOT NULL DEFAULT 'X' CHECK (starting_player IN ('X', 'O')),
  x_token TEXT,
  o_token TEXT,
  moves_json TEXT NOT NULL DEFAULT '[]',
  winner TEXT CHECK (winner IN ('X', 'O', 'draw') OR winner IS NULL),
  winning_line_json TEXT,
  end_reason TEXT CHECK (end_reason IN ('line', 'draw', 'resign') OR end_reason IS NULL),
  undo_requested_by TEXT CHECK (undo_requested_by IN ('X', 'O') OR undo_requested_by IS NULL),
  rematch_x INTEGER NOT NULL DEFAULT 0,
  rematch_o INTEGER NOT NULL DEFAULT 0,
  series_x_wins INTEGER NOT NULL DEFAULT 0,
  series_o_wins INTEGER NOT NULL DEFAULT 0,
  series_draws INTEGER NOT NULL DEFAULT 0,
  round_number INTEGER NOT NULL DEFAULT 1,
  move_count INTEGER NOT NULL DEFAULT 0,
  version INTEGER NOT NULL DEFAULT 1,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_games_updated_at ON games(updated_at DESC);
CREATE INDEX IF NOT EXISTS idx_games_status ON games(status);

CREATE TABLE IF NOT EXISTS visits_daily (
  day TEXT PRIMARY KEY,
  unique_visits INTEGER NOT NULL DEFAULT 0,
  page_views INTEGER NOT NULL DEFAULT 0
);
```

### Formát `moves_json`
Pole JSON objektov (max 64 prvkov):
`{"n": 1, "p": "X", "x": 1, "y": 2, "z": 0, "t": 1734200000000}`
- `z`: poschodie `0..3` (zobrazované ako Poschodie 1..4)
- `y`: riadok `0..3`
- `x`: stĺpec `0..3`
- Lineárny index políčka: `idx = z * 16 + y * 4 + x` (`0..63`).

---

## 4. Herný engine (`public/js/qubic-engine.js`)
Čisté deterministické funkcie:

1. **Predpočítaná konštanta `WINNING_LINES`:**
   - Presne **76** štvoríc indexov `[a, b, c, d]`:
     - 16 priamok v smere X (pre každé `z, y`)
     - 16 priamok v smere Y (pre každé `z, x`)
     - 16 priamok v smere Z (stĺpce cez poschodia pre každé `y, x`)
     - 8 rovinných uhlopriečok XY (2 na každom poschodí `z`)
     - 8 rovinných uhlopriečok XZ (2 v každom riadku `y`)
     - 8 rovinných uhlopriečok YZ (2 v každom stĺpci `x`)
     - 4 hlavné priestorové uhlopriečky cez celú kocku (`(0,0,0)-(3,3,3)` atď.)
2. **`replayMoves(moves)`:**
   - Vytvorí 64-prvkové pole `board` (`null | 'X' | 'O'`), aplikuje ťahy, skontroluje výhru a remízu.
   - Vracia `{ board, winner, winningLine, lastMove, moveCount }`.
   - Pozor: pri viacerých súčasných výherných líniách v jednom ťahu vráti aspoň prvú (prípadne zjednotenie všetkých výherných indexov pre zvýraznenie).
3. **`validateMove(board, x, y, z)`:**
   - Kontrola rozsahu `0..3` a či je políčko `board[idx] === null`.
4. **Pomocná funkcia `coordToLabel(x, y, z)`:**
   - Čitateľný popis pre históriu/UI, napr. `P1 · B3` (poschodie 1–4, stĺpec A–D, riadok 1–4).

---

## 5. Lokálny AI Bot (`public/js/bot.js`)
Beží výhradne v prehliadači, bez API volaní, odpoveď do ~50 ms (v UI pridať krátke vizuálne oneskorenie ~250–350 ms, aby ťah pôsobil prirodzene).

- **Heuristická funkcia `evaluateBoard(board, botColor)`:**
  - Prejde všetkých 76 línií v `WINNING_LINES`.
  - Línia obsahujúca oba symboly (`X` aj `O`) je mŕtva = `0` bodov.
  - Čistá línia s 1 / 2 / 3 kameňmi bota: `+10` / `+100` / `+1500`.
  - Čistá línia s 1 / 2 / 3 kameňmi súpera: `-12` / `-130` / `-2000` (mierne obranná váha, aby blokoval hrozby).
  - Výhra bota: `+100000`, výhra súpera: `-100000`.
- **Tri úrovne obtiažnosti (`getBestMove(board, botColor, difficulty)`):**
  1. **`easy` (Ľahký):** Ak má okamžitú výhru (3 v rade), zahrá ju. Inak s ~65 % pravdepodobnosťou zablokuje súperovu okamžitú hrozbu, alebo vyberie jeden z top 6 najlepšie ohodnotených ťahov náhodne (vhodné aj pre začiatočníkov a deti).
  2. **`medium` (Stredný):** Okamžitá výhra -> okamžitý blok súpera -> hĺbka 2 (Minimax s Alpha-Beta orezávaním a zoradením kandidátov podľa heuristiky). Hrá rozumne, ale dá sa prekabátiť dvojitou vidličkou.
  3. **`hard` (Ťažký):** Okamžitá výhra -> okamžitý blok súpera -> detekcia vlastnej a súperovej vidličky (ťah vytvárajúci 2+ hrozby naraz) -> Alpha-Beta Minimax do hĺbky 3 (prípadne 4 v neskoršej fáze, obmedzené na top 12–16 kandidátskych ťahov + časový limit ~150 ms, aby nikdy nezasekol UI).

---

## 6. Bezpečnosť, tokeny a REST API (`src/api/games.js`, `src/api/admin.js`)
Rovnaký osvedčený model ako pri Go:
- Kód miestnosti: 6 znakov bez `0, O, 1, l, I`.
- Tajné tokeny (`x_token`, `o_token`): 32-znakový kryptografický hex, NIKDY sa nevracajú v `GET`, len raz pri `POST /api/games` alebo `POST /api/games/:id/join`.
- Identifikácia hlavičkou `X-Player-Token` -> rola `X`, `O`, alebo `spectator`.
- Prenos medzi zariadeniami cez `#token=...` s okamžitým vyčistením URL cez `history.replaceState`.
- Optimistic locking cez `version` (pri konflikte `409 Conflict`).

### Endpointy
- `POST /api/visit` — `{ isUniqueToday }` -> inkrementuje `visits_daily`.
- `POST /api/games` — `{ name, creatorSymbol: "X"|"O"|"random" }` -> vráti `{ id, role, token, game }`.
- `POST /api/games/batch` — `{ items: [{ id, token }] }` -> kompaktný stav pre *Moje rozohrané hry* (vrátane priebežného skóre série a indikátora „Si na ťahu“).
- `GET /api/games/:id?version=<num>` — ak sa `version` zhoduje, vráti `{ unchanged: true, version }`. Inak celý verejný stav vrátane `series` skóre a stavu žiadosti o odvetu (`rematch_x`, `rematch_o`).
- `POST /api/games/:id/join` — obsadí voľné miesto, prepne `status = 'playing'`.
- `POST /api/games/:id/move` — `{ x, y, z, version }` -> validuje ťah, pri výhre alebo 64. ťahu (remíze) nastaví `status = 'finished'`, zapíše `winner`, `winning_line_json`, `end_reason` a pripočíta +1 do `series_x_wins` / `series_o_wins` / `series_draws`.
- `POST /api/games/:id/undo` — `{ action: "request"|"approve"|"reject", version }` (len počas `playing` a pri `move_count > 0`).
- `POST /api/games/:id/resign` — `{ version }` -> ukončí aktuálne kolo, pripočíta bod súperovi do `series_*_wins`.
- `POST /api/games/:id/rematch` — `{ version }` (len keď je `status === 'finished'`):
  - Nastaví `rematch_x = 1` alebo `rematch_o = 1` podľa volajúceho.
  - Ak sú obaja `1`: zvýši `round_number + 1`, prehodí `starting_player` (`X` <-> `O`), nastaví `turn = new_starting_player`, vyčistí `moves_json = '[]'`, `move_count = 0`, `winner = NULL`, `winning_line_json = NULL`, `end_reason = NULL`, `undo_requested_by = NULL`, `rematch_x = 0`, `rematch_o = 0`, `status = 'playing'`.
- `GET /api/admin/stats` & `DELETE /api/admin/games/:id` (chránené Cloudflare Access) — denné/7d/celkové návštevy, celkový počet miestností aj odohraných kôl (`SUM(round_number)`), aktívne/dohrané hry, tabuľka miestností s akciami *Otvoriť ako divák* a *Zmazať*.

---

## 7. Frontend a UX požiadavky

### Úvodná stránka (`public/index.html`)
Tri prehľadné karty/sekcie + *Moje rozohrané hry*:
1. **Online hra (s bratom / priateľom):** voliteľný názov miestnosti, výber symbolu (`X` / `O` / `Náhodne`), tlačidlo *Vytvoriť miestnosť*.
2. **Proti AI botovi:** výber obtiažnosti (**Ľahký**, **Stredný**, **Ťažký**), výber symbolu (`X` začína / `O` druhý), tlačidlo *Spustiť hru proti botovi*.
3. **Lokálna hra (Pass & Play):** tlačidlo *Hrať dvaja na jednom zariadení* (otvorí `/game.html?mode=local`).
4. **Moje rozohrané online hry:** z `localStorage`, s indikátorom **„Si na ťahu“**, skóre série a možnosťou odobrať zo zoznamu.

### Herná obrazovka (`public/game.html`) — Hybridné 3D UX
- **4 klikateľné poschodia (Poschodie 1 až 4):**
  - Na PC zobrazené prehľadne vedľa seba alebo v 2×2 mriežke vedľa 3D kocky; na mobile 2×2 mriežka nad/pod 3D kockou tak, aby sa hralo pohodlne bez zoomovania.
  - Každé poschodie má jasný štítok (`Poschodie 1 (spodok)` až `Poschodie 4 (vrch)`) a súradnice `A–D`, `1–4`.
  - **Vertikálny pomocník (Column highlight):** Pri hoveri (PC) alebo vybraní ducha (mobil) na súradnici `(x, y)` sa jemne podsvieti rovnaký stĺpec `(x, y)` na všetkých 4 poschodiach — hráč hneď vidí zvislé hrozby.
  - **Posledný ťah:** Výrazný pulzujúci alebo kontrastný obrys na poslednom položenom kameni.
  - **Výherná štvorica:** Po výhre sa rozsvietia presne tie 4 políčka cez príslušné poschodia.
- **Synchronizovaná otočná 3D kocka (`public/js/cube-3d.js`):**
  - Vykreslená na `<canvas>` (ostrý Retina/DPR scaling).
  - Plynulé otáčanie ťahaním myšou aj prstom (`pointer` eventy) + tlačidlo *Reset pohľadu* a 2–3 prednastavené uhly (napr. izometrický / zvrchu).
  - Zobrazuje jemnú drôtenú mriežku 4 poschodí, farebné 3D guľôčky pre `X` a `O` (zoradené podľa hĺbky Z, s jemným odleskom), polopriehľadného ducha pri hoveri/výbere, zvýraznený posledný ťah a výraznú spojnicu cez výhernú štvoricu.
  - Na mobile možnosť 3D kocku jedným klikom zbaliť/rozbaliť, ak si chce hráč maximalizovať poschodia.
- **2-krokové potvrdzovanie na dotyku:** Automaticky zapnuté na dotykových obrazovkách (s prepínačom v lište), aby na mobile nevznikali misclicky.
- **Odveta jedným klikom (Rematch):**
  - Po dohraní partie banner s výsledkom a priebežným skóre série (`Kolo 3 · X 2 : 1 O`).
  - V online móde tlačidlo **Hrať odvetu** (po kliknutí zobrazí *"Čakám na potvrdenie súpera..."*, po kliknutí druhého sa hra okamžite resetuje do ďalšieho kola s prehodeným začínajúcim).
  - V Bot a Pass & Play móde okamžitá odveta jedným klikom s prehodením začínajúceho a priebežným skóre.
- **Krokový prehrávač (Replay):**
  - Kompaktná lišta (`|<`, `<`, `▶/⏸`, `>`, `>|`, posuvník `Ťah X / Y`, klávesové šípky) automaticky viditeľná po dohraní hry a voliteľne rozbaliteľná počas hry. Synchronizuje aj 4 poschodia, aj 3D kocku!
- **Adaptívny polling (online mód):** Rovnaká logika ako v Go (`visibilityState === 'hidden'` zastaví polling; aktívna hra 2,5 s -> 5 s -> 15 s; zmena titulku `🔴 Si na ťahu! | Qubic`).
- **Zdieľanie:** *Pozvať / Pripomenúť súperovi* (čistý link `/g/:id`) + *Skopírovať môj osobný odkaz* (`#token=...`).

---

## 8. Testovanie a hygiena kódu
- `tests/engine.test.mjs`: overiť, že `WINNING_LINES.length === 76`, všetky línie sú unikátne a majú 4 unikátne indexy v `0..63`; otestovať výhru na rovnej línii, rovinnej uhlopriečke aj priestorovej 3D uhlopriečke; otestovať, že AI bot (stredný/ťažký) vždy vezme okamžitú výhru a vždy zablokuje súperovu 3-v-rade hrozbu.
- Cache-busting `?v=1` na všetkých lokálnych CSS/JS odkazoch v HTML.
- Žiadny mŕtvy/zakomentovaný kód.
- Overiť syntax všetkých `.js` a `.mjs` súborov cez `node --check` a spustiť `node tests/engine.test.mjs`.
- Pridať `AGENTS.md` a `whatsnew.md`.
- **Prísny zákaz spúšťania automatizovaného prehliadača alebo screenshotov.**