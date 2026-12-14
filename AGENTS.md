# AGENTS.md — Qubic 3D Piškvorky 4×4×4

## Architektúra a pravidlá
- **Stack:** Zero-build Vanilla HTML5/CSS3/JS (ES Modules) + Cloudflare Workers (`[assets]` na `./public`) + Cloudflare D1 (`DB`).
- **Single Source of Truth:** `public/js/qubic-engine.js` nesmie mať žiadne DOM ani Node závislosti — importuje ho frontend aj Worker (`../public/js/qubic-engine.js`).
- **Bezpečnosť:**
  - `x_token` a `o_token` sa nikdy nevracajú v `GET` odpovediach; len raz pri vytvorení (`POST /api/games`) alebo pripojení (`POST /api/games/:id/join`).
  - Optimistic locking cez `version` na všetkých mutujúcich endpointoch (`409 Conflict` pri nesúlade).
  - `/admin`, `/admin.html` a `/api/admin/*` vyžadujú hlavičku `Cf-Access-Authenticated-User-Email` (bypass len pre `localhost` / `127.0.0.1`).
- **Frontend hygiena:**
  - Všetky lokálne CSS, JS a favicon odkazy v HTML používajú cache-busting `?v=N` (pri zmene navýšiť verziu).
  - Žiadny build krok, žiadne externé JS frameworky, žiadny mŕtvy alebo zakomentovaný kód.
  - Zmeny dokumentovať v `whatsnew.md`.

## Overovanie
- Syntaktická kontrola všetkých `.js` a `.mjs` súborov: `node --check <file>`
- Unit testy enginu a AI bota: `node tests/engine.test.mjs`
- Lokálny beh: `npx wrangler dev`
- Migrácie D1:
  - Lokálne: `npx wrangler d1 execute qubic-db --local --file=migrations/0001_init.sql`
  - Produkcia: `npx wrangler d1 execute qubic-db --remote --file=migrations/0001_init.sql`
