import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const Engine = require('../engine.js');
const AI = require('../ai.js');

const GAMES_PER_PAIR = Number(process.env.CALIBRATE_GAMES || 20);
const MAX_PLIES = 180;

function playMatch(highLv, lowLv, gameIdx) {
  const pairIdx = Math.floor(gameIdx / 2);
  const rngR = Engine.createRng(10000 + highLv * 1000 + lowLv * 100 + pairIdx * 37 + 1);
  const rngB = Engine.createRng(10000 + highLv * 1000 + lowLv * 100 + pairIdx * 37 + 2);
  const state = Engine.createEmptyState('quick');
  const highSide = gameIdx % 2 === 0 ? Engine.RED : Engine.BLUE;
  const redLv = highSide === Engine.RED ? highLv : lowLv;
  const blueLv = highSide === Engine.BLUE ? highLv : lowLv;
  const redSetup = AI.chooseSetup(Engine.RED, 'quick', redLv, rngR);
  const blueSetup = AI.chooseSetup(Engine.BLUE, 'quick', blueLv, rngB);
  Engine.applySetupToState(state, Engine.RED, redSetup);
  Engine.applySetupToState(state, Engine.BLUE, blueSetup);
  Engine.startMatch(state, Engine.RED);
  const times = { [highLv]: [], [lowLv]: [] };

  let plies = 0;
  while (state.phase === 'playing' && plies < MAX_PLIES) {
    const lv = state.turn === highSide ? highLv : lowLv;
    const t0 = performance.now();
    const move = AI.chooseMove(state, lv, { seed: 50000 + gameIdx * 997 + plies });
    const dt = performance.now() - t0;
    times[lv].push(dt);
    if (!move) break;
    Engine.applyMove(state, move.from, move.to);
    plies++;
  }

  let highPoints = 0.5;
  if (state.winner === highSide) highPoints = 1;
  else if (state.winner === Engine.otherSide(highSide)) highPoints = 0;
  else {
    // Adjudicate unfinished games by clear material advantage
    const ev = AI.evaluatePosition(state, { side: highSide, omniscient: true, evalLevel: 4 });
    if (ev.score > 250) highPoints = 1;
    else if (ev.score < -250) highPoints = 0;
  }
  return { highPoints, times };
}

function percentile(arr, p) {
  if (!arr.length) return 0;
  const s = [...arr].sort((a, b) => a - b);
  return s[Math.min(s.length - 1, Math.floor(s.length * p))];
}

function runTacticalChecks() {
  const puzzles = [
    {
      name: 'Capture revealed Flag immediately',
      setup: 'STG1|quick|R|4:BFr,3:BB,5:BB,14:R6r,64:R2,95:RF,94:RB,85:RB',
      expectedFrom: 14, expectedTo: 4
    },
    {
      name: 'Scout snipes revealed Flag',
      setup: 'STG1|quick|R|4:BFr,3:BB,5:BB,64:R2r,65:R9r,95:RF,94:RB,85:RB',
      expectedFrom: 64, expectedTo: 4
    },
    {
      name: 'Miner defuses revealed Bomb',
      setup: 'STG1|quick|R|0:BF,1:BBr,10:BBr,15:B4r,20:R3r,65:R9r,95:RF,94:RB,85:RB',
      expectedFrom: 20, expectedTo: 10
    },
    {
      name: 'Spy kills revealed Marshal',
      setup: 'STG1|quick|R|0:BF,1:BB,10:BB,34:B10r,44:R1r,75:R9r,95:RF,94:RB,85:RB',
      expectedFrom: 44, expectedTo: 34
    }
  ];

  let total = 0, passed = 0;
  for (let lv = 3; lv <= 6; lv++) {
    for (const p of puzzles) {
      total++;
      const st = Engine.decodePosition(p.setup);
      const m = AI.chooseMove(st, lv, { seed: 42 });
      const ok = m && m.from === p.expectedFrom && m.to === p.expectedTo;
      if (ok) passed++;
      else console.error(`  [FAIL] Lv.${lv} missed ${p.name}: got ${m ? m.from + '->' + m.to : 'null'}`);
    }
  }
  return { total, passed };
}

function runDeterminismCheck() {
  const st = Engine.createQuickStartState('standard', 777);
  for (let lv = 4; lv <= 6; lv++) {
    const first = AI.chooseMove(st, lv);
    for (let r = 0; r < 5; r++) {
      const again = AI.chooseMove(st, lv);
      assert.equal(again.from, first.from, `Lv.${lv} non-deterministic from`);
      assert.equal(again.to, first.to, `Lv.${lv} non-deterministic to`);
    }
  }
  // Check L6 matches evaluatePosition bestMove on same public view
  const l6 = AI.chooseMove(st, 6);
  const ev = AI.evaluatePosition(st, { side: st.turn, evalLevel: 6, opponentLevel: 6 });
  assert.equal(ev.bestMove.from, l6.from, 'Eval bestMove.from must match Lv.6');
  assert.equal(ev.bestMove.to, l6.to, 'Eval bestMove.to must match Lv.6');
  return true;
}

console.log(`=== Stratego AI Level Calibration (${GAMES_PER_PAIR} games/pair) ===`);
const tact = runTacticalChecks();
console.log(`Tactical reflexes (L3-L6): ${tact.passed}/${tact.total} (${((tact.passed / tact.total) * 100).toFixed(1)}%)`);
assert.equal(tact.passed, tact.total, 'L3-L6 must have 0% tactical miss rate');

runDeterminismCheck();
console.log('Determinism (L4-L6 x5 + Eval consistency): PASS');

const allTimes = { 1: [], 2: [], 3: [], 4: [], 5: [], 6: [] };
let allPairsOk = true;
const pairs = [[2, 1], [3, 2], [4, 3], [5, 4], [6, 5]];

for (const [hi, lo] of pairs) {
  let pts = 0;
  for (let g = 0; g < GAMES_PER_PAIR; g++) {
    const res = playMatch(hi, lo, g);
    pts += res.highPoints;
    allTimes[hi].push(...res.times[hi]);
    allTimes[lo].push(...res.times[lo]);
  }
  const rate = (pts / GAMES_PER_PAIR) * 100;
  const ok = rate >= 65 && rate <= 92;
  if (!ok) allPairsOk = false;
  console.log(`  Lv.${hi} vs Lv.${lo}: ${pts.toFixed(1)}/${GAMES_PER_PAIR} (${rate.toFixed(1)}%) ${ok ? 'PASS' : 'OUT_OF_RANGE (65-92%)'}`);
}

let latencyOk = true;
for (let lv = 1; lv <= 6; lv++) {
  const p95 = percentile(allTimes[lv], 0.95);
  const limit = lv <= 5 ? 400 : 1000;
  const ok = p95 <= limit;
  if (!ok) latencyOk = false;
  console.log(`  Lv.${lv} P95 latency: ${p95.toFixed(1)}ms (limit <= ${limit}ms) ${ok ? 'PASS' : 'FAIL'}`);
}

// Check opponentLevel win rate scaling on balanced opening
const opening = Engine.createQuickStartState('standard', 123);
const evLv1 = AI.evaluatePosition(opening, { side: Engine.RED, opponentLevel: 1 });
const evLv6 = AI.evaluatePosition(opening, { side: Engine.RED, opponentLevel: 6 });
console.log(`  Eval opponentLevel check: vs Lv.1 = ${(evLv1.winProb * 100).toFixed(1)}%, vs Lv.6 = ${(evLv6.winProb * 100).toFixed(1)}%`);
assert.ok(evLv1.winProb > evLv6.winProb + 0.15, 'opponentLevel=1 must yield higher expected win rate than Lv.6');

if (!allPairsOk || !latencyOk) {
  console.error('CALIBRATION FAILED — tune LEVEL_CONFIG in ai.js');
  process.exit(1);
}
console.log('=== ALL CALIBRATION GATES PASSED ===');
