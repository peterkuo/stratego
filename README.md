# Stratego (`stratego`)

Play online: https://peterkuo.github.io/stratego/ · More apps: https://peterkuo.github.io/webApps/

A zero-server, offline-capable **Classic Western Stratego** two-player tactical board game built with `webapp-kit` (MIT License).

## Features
- **Classic Stratego Rules**: 10×10 board with twin 2×2 lakes, Standard (40-piece) & Quick Battle (10-piece) variants, Spy(1) defeats Marshal(10) on attack, Miner(3) defuses Bomb(B), Scout(2) long-range orthogonal movement & attack, and Two-Square Rule enforcement.
- **Bayesian Belief-Space AI (Lv.1–Lv.6)**: Strictly zero-leak public-information Sinkhorn belief tracker + 3-ply Expecti-Alpha-Beta search + opponent-behavior inference + emergency flag interception, calibrated monotonically via `tools/calibrate-levels.mjs`.
- **Anti-Cheat Online P2P**: 4-character room code, QR code join, up to 8 zero-leak spectators, and pure-JS FIPS 180-4 SHA-256 Commit-Reveal setup locking with per-combat single-square proofs and endgame full audit.
- **Complete Chess-Aligned Suite**: Interactive click/drag formation setup, Study Classics library (search, filter, autoplay, guess-the-move, fog/full view toggle, play-from-here + return), Endgame Setup, Save/Load with direct paste import, 2P Computer Assist (with online mutual consent), `opponentLevel` win-rate evaluation, scrollable interactive Battle Log, 18 languages, and single-file `offline.html`.

## Local Preview & Verification
```powershell
node tools/offline.mjs
node --test tests/differential.test.mjs tests/invariants.test.mjs tests/tactics.test.mjs tests/p2p.test.mjs tools/verify.mjs
node tests/mutation.mjs
node tools/calibrate-levels.mjs
node tools/preview.mjs 4197 --lan 192.168.1.25
```

## License
MIT © 2026 TaiOne
