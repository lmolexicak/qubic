# Čo je nové — Qubic 3D Piškvorky 4×4×4

- **2026-12-16 — Natáčanie a šírka 3D veže:**
  - SVG 3D veža (`public/js/tower-svg.js`) používa parametrickú projekciu s dynamickým `viewBox`om, rozostupom poschodí a painter's algorithm zoradením guľôčok podľa hĺbky.
  - Pridané kompaktné ovládanie pohľadu pod doskou (**Natočenie** `-45°..+45°`, predvolene `-45°`; **Šírka** `100 %..180 %`, predvolene `150 %`, s tlačidlom **Reset**) s ukladaním do `localStorage`.

- **2026-12-16 — FeedbackHub widget:**
  - Pridaný plávajúci Bug & Idea widget z FeedbackHubu (`data-project="qubic"`) do `public/index.html` a `public/game.html`.

- **2026-12-15 — Oprava presmerovania na `/admin` a `/g/:id`:**
  - Worker po overení Cloudflare Access obsluhuje `/admin`, `/admin/` aj `/admin.html` priamo cez `env.ASSETS.fetch` na čistú cestu `/admin` (a `/g/:id` na `/game`), čím sa odstránila nekonečná slučka presmerovaní (`ERR_TOO_MANY_REDIRECTS`).

- **2026-12-15 — Stabilný slot 2-krokového potvrdzovania:**
  - Potvrdzovacia lišta pri zapnutom 2-krokovom potvrdzovaní rezervuje pevnú výšku (`46px`) s jedným riadkom na mobile aj PC a zobrazuje nenápadnú nápovedu pred výberom ťahu, čím sa odstránilo poskakovanie rozloženia (layout shift).

- **2026-12-14 — Interaktívna 3D SVG veža (v2):**
  - Nahradenie otočnej `<canvas>` kocky a 4 plochých mriežok jednou veľkou interaktívnou SVG 3D vežou (`public/js/tower-svg.js`) zo 4 šikmých poschodí priamo nad sebou (`P4`–`P1`) v tmavom retro-tech dizajne.
  - 3D farebné guľôčky s odleskom a dopadajúcim tieňom (azúrová pre `X`, oranžovo-koralová pre `O`), zjednotené s odznakmi v stavovej lište a skóre série.
  - Priamo v SVG integrovaný vertikálny lúč a podsvietenie stĺpca cez všetky 4 poschodia, duch ťahu (aj pre 2-krokové potvrdzovanie), prstenec posledného ťahu a svietiaca výherná čiara.

- **2026-12-14 — Úvodné vydanie (v1):**
  - Zdieľaný herný engine 4×4×4 so 76 výhernými líniami a lokálny AI bot (Ľahký, Stredný, Ťažký s heuristikou a Alpha-Beta Minimaxom).
  - Online multiplayer cez Cloudflare Workers + D1 s optimistic lockingom, priebežným skóre série, odvetou jedným klikom, Undo, Vzdaním sa a zdieľaním osobného odkazu.
  - Hybridné 3D rozhranie: 4 klikateľné poschodia s vertikálnym podsvietením stĺpca, interaktívna otočná 3D kocka na `<canvas>`, 2-krokové potvrdzovanie na dotyku, krokový Replay prehrávač, pravidlá a syntetické zvuky.
  - Administrátorský prehľad `/admin` chránený cez Cloudflare Access.
