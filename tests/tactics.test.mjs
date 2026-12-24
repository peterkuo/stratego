import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const Engine = require('../engine.js');
const AI = require('../ai.js');

test('Gate 3a: Tactical regressions (Flag capture, Scout snipe, Miner-Bomb, Spy-Marshal)', () => {
  const cases = [
    { name: 'Flag capture', pos: 'STG1|quick|R|4:BFr,3:BB,5:BB,14:R6r,64:R2,95:RF,94:RB,85:RB', from: 14, to: 4 },
    { name: 'Scout snipe', pos: 'STG1|quick|R|4:BFr,3:BB,5:BB,64:R2r,65:R9r,95:RF,94:RB,85:RB', from: 64, to: 4 },
    { name: 'Miner defuses Bomb', pos: 'STG1|quick|R|0:BF,1:BBr,10:BBr,15:B4r,20:R3r,65:R9r,95:RF,94:RB,85:RB', from: 20, to: 10 },
    { name: 'Spy kills Marshal', pos: 'STG1|quick|R|0:BF,1:BB,10:BB,34:B10r,44:R1r,75:R9r,95:RF,94:RB,85:RB', from: 44, to: 34 }
  ];
  for (let lv = 3; lv <= 6; lv++) {
    for (const c of cases) {
      const st = Engine.decodePosition(c.pos);
      const m = AI.chooseMove(st, lv, { seed: 99 });
      assert.equal(m.from, c.from, `Lv.${lv} ${c.name} from`);
      assert.equal(m.to, c.to, `Lv.${lv} ${c.name} to`);
    }
  }
});

test('Gate 3b: Strict Zero-Leak AI & Evaluation (cannot peek at hidden opponent ranks)', () => {
  const st1 = Engine.createQuickStartState('standard', 321);
  const st2 = Engine.cloneState(st1);
  // Swap Blue's unrevealed Marshal and Flag behind the fog
  let flagSq = -1, marshalSq = -1;
  for (let sq = 0; sq < 100; sq++) {
    const p = st2.board[sq];
    if (p && p.side === Engine.BLUE && p.rank === 'F') flagSq = sq;
    if (p && p.side === Engine.BLUE && p.rank === '10') marshalSq = sq;
  }
  assert.ok(flagSq >= 0 && marshalSq >= 0);
  st2.board[flagSq].rank = '10';
  st2.board[marshalSq].rank = 'F';

  // Red's Lv.6 AI and Evaluate must produce 100% IDENTICAL output!
  const m1 = AI.chooseMove(st1, 6);
  const m2 = AI.chooseMove(st2, 6);
  assert.equal(m1.from, m2.from);
  assert.equal(m1.to, m2.to);

  const e1 = AI.evaluatePosition(st1, { side: Engine.RED, opponentLevel: 3 });
  const e2 = AI.evaluatePosition(st2, { side: Engine.RED, opponentLevel: 3 });
  assert.equal(e1.winProb, e2.winProb);
  assert.equal(e1.bestMove.from, e2.bestMove.from);
  assert.equal(e1.bestMove.to, e2.bestMove.to);
});

test('Gate 3c: opponentLevel win-rate monotonicity without masking flag blunder', () => {
  const opening = Engine.createQuickStartState('standard', 555);
  const probs = [1, 2, 3, 4, 5, 6].map(lv => AI.evaluatePosition(opening, { side: Engine.RED, opponentLevel: lv }).winProb);
  for (let i = 0; i < probs.length - 1; i++) {
    assert.ok(probs[i] >= probs[i + 1], `Expected winProb vs Lv.${i + 1} >= vs Lv.${i + 2}`);
  }
  assert.ok(probs[0] > probs[5] + 0.15, 'Lv.1 vs Lv.6 spread must be meaningful');
});
