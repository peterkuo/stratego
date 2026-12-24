# Stratego (`stratego`) — Project Agent Rules

- Follow `C:\projects\AGENTS.md`, `C:\projects\webApp\AGENTS.md`, and `C:\projects\webApp\webapp-kit\docs\TWO-PLAYER-GAME-SPEC.md`.
- **Project-specific rules & confirmed details**:
  - Classic Western Stratego (10×10 twin-lake board, Standard 40-piece & Quick Battle 10-piece).
  - Pure JS single lightweight edition (MIT); no separate `*-master` WASM edition required.
  - Zero-leak guarantee: AI, Evaluation, 2P Computer Assist, and P2P Spectators must strictly operate on `Engine.sanitizeStateForViewer` (never peeking at unrevealed opponent pieces or cryptographic nonces).
  - Online P2P disables unilateral undo to prevent hidden-piece probing.
  - `offline.html` intentionally excludes `pvp.js` (WebRTC requires internet connectivity).
  - R053: Share button is placed in the top header bar (interactive/room/endgame sharing).
- **Commands**:
  - Rebuild offline bundle: `node tools/offline.mjs`
  - Verify all gates: `node --test tests/differential.test.mjs tests/invariants.test.mjs tests/tactics.test.mjs tests/p2p.test.mjs tools/verify.mjs`
  - Mutation test: `node tests/mutation.mjs`
  - AI calibration: `node tools/calibrate-levels.mjs`
  - LAN preview: `node tools/preview.mjs 4197 --lan 192.168.1.25`
