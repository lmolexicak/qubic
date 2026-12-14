# Čo je nové — Qubic 3D Piškvorky 4×4×4

- **2026-12-14 — Úvodné vydanie (v1):**
  - Zdieľaný herný engine 4×4×4 so 76 výhernými líniami a lokálny AI bot (Ľahký, Stredný, Ťažký s heuristikou a Alpha-Beta Minimaxom).
  - Online multiplayer cez Cloudflare Workers + D1 s optimistic lockingom, priebežným skóre série, odvetou jedným klikom, Undo, Vzdaním sa a zdieľaním osobného odkazu.
  - Hybridné 3D rozhranie: 4 klikateľné poschodia s vertikálnym podsvietením stĺpca, interaktívna otočná 3D kocka na `<canvas>`, 2-krokové potvrdzovanie na dotyku, krokový Replay prehrávač, pravidlá a syntetické zvuky.
  - Administrátorský prehľad `/admin` chránený cez Cloudflare Access.
