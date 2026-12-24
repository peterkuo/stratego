# Stratego (`stratego`) v001 — 6-Gate Quality Audit & Calibration Report

- **Date**: 2026-12-25
- **Version**: `v001` (MIT License)
- **Scope**: Classic Western Stratego (10×10 twin-lake board, Standard 40-piece & Quick Battle 10-piece), Bayesian Belief-Space Expecti-Alpha-Beta AI (L1–L6), Pure-JS FIPS 180-4 SHA-256 Commit-Reveal P2P + up to 8 zero-leak spectators, Study Classics, Endgame Setup, Save/Load, 18 locales, `offline.html`.

## 6-Gate Quality Verification Summary

| Gate | Description | Result | Evidence |
| --- | --- | --- | --- |
| **1. Independent Reference Model Differential** | `tests/differential.test.mjs` — 2,000 headless games (>20,000 plies) against independent rules engine | **PASS** | 0 move/combat/board mismatches; full coverage of Spy×Marshal, Miner×Bomb, Non-Miner×Bomb, Equal Draw, Flag capture, No-Moves, Lakes, Scout multi-step, Two-Square Rule |
| **2. Property-Based Invariants & Symmetry** | `tests/invariants.test.mjs` — piece conservation, lakes empty, Undo/Redo round-trip, 180° flip symmetry, Two-Square Rule, Export/Import & 8 Classics legality | **PASS** | 4/4 suites passed |
| **3. AI Strength & Tactical Regression** | `tests/tactics.test.mjs` — L3–L6 0% miss on Flag/Scout/Miner/Spy tactics, strict zero-leak AI/Eval verification, `opponentLevel` win-rate monotonicity | **PASS** | 3/3 suites passed |
| **4. Isolated Targeted Mutation Testing** | `tests/mutation.mjs` — 12 P0/P1 mutants in isolated temp directory | **PASS** | **12 / 12 KILLED (100.0%)** |
| **5. P2P Fault Injection & Anti-Cheat** | `tests/p2p.test.mjs` — NIST SHA-256 vectors, Commit-Reveal forgery detection, duplicate/out-of-order/replay/stale/wrong-room rejection, Spectator zero-leak | **PASS** | 4/4 suites passed |
| **6. webapp-kit & Real-Browser Dual-Viewport E2E** | `tools/verify.mjs` (18/18) + live Chromium at `1280×800` & `390×844` on `http://192.168.1.25:4197` | **PASS** | 0 console/page/network errors, 0px horizontal overflow, `#shareQrBox svg` rendered at `158.29×158.29px`, click & drag setup, AI play, Eval `opponentLevel` (Lv.1 79% vs Lv.6 58%), Import, Study + Return, Endgame all verified |

## L1–L6 Calibration (`tools/calibrate-levels.mjs`, 30 games/pair)

- **Tactical Reflexes (L3–L6)**: `16 / 16 (100.0%)` — 0% miss rate
- **Determinism (L4–L6 × 5 + Eval consistency)**: **PASS**
- **Adjacent Win Rates (Target: 65%–92%)**:
  - `Lv.2 vs Lv.1`: `20.0 / 30` (**66.7%**) — PASS
  - `Lv.3 vs Lv.2`: `25.0 / 30` (**83.3%**) — PASS
  - `Lv.4 vs Lv.3`: `20.0 / 30` (**66.7%**) — PASS
  - `Lv.5 vs Lv.4`: `22.0 / 30` (**73.3%**) — PASS
  - `Lv.6 vs Lv.5`: `19.5 / 30` (**65.0%**) — PASS
- **P95 Latency**:
  - `Lv.1–Lv.5`: `≤ 0.1 ms` (limit `≤ 400 ms`) — PASS
  - `Lv.6`: `4.4 ms` (limit `≤ 1000 ms`) — PASS
- **`opponentLevel` Eval Spread**: vs Lv.1 = `78.9%`, vs Lv.6 = `57.2%` — PASS
