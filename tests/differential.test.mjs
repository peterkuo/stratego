import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const Engine = require('../engine.js');

// ---- Completely Independent Reference Model (does NOT call Engine rules) ----
const REF_LAKES = [42, 43, 52, 53, 46, 47, 56, 57];
const REF_VAL = { F: 0, '1': 1, '2': 2, '3': 3, '4': 4, '5': 5, '6': 6, '7': 7, '8': 8, '9': 9, '10': 10, B: 11 };

function refCombat(att, def) {
  if (def === 'F') return 'win';
  if (def === 'B') return att === '3' ? 'win' : 'loss';
  if (att === '1' && def === '10') return 'win';
  if (att === def) return 'draw';
  return REF_VAL[att] > REF_VAL[def] ? 'win' : 'loss';
}

function refLegalMoves(board, side, shuttle) {
  const out = [];
  for (let sq = 0; sq < 100; sq++) {
    const p = board[sq];
    if (!p || p.side !== side || p.rank === 'F' || p.rank === 'B') continue;
    const r = Math.floor(sq / 10), c = sq % 10;
    const maxS = p.rank === '2' ? 9 : 1;
    for (const [dr, dc] of [[-1, 0], [1, 0], [0, -1], [0, 1]]) {
      for (let k = 1; k <= maxS; k++) {
        const nr = r + dr * k, nc = c + dc * k;
        if (nr < 0 || nr > 9 || nc < 0 || nc > 9) break;
        const nsq = nr * 10 + nc;
        if (REF_LAKES.includes(nsq)) break;
        const tgt = board[nsq];
        // Check two-square rule independently
        let blocked = false;
        if (shuttle.length >= 2) {
          const m2 = shuttle[shuttle.length - 1];
          const m1 = shuttle[shuttle.length - 2];
          if (m1.id === p.id && m2.id === p.id && m1.from === m2.to && m1.to === m2.from && sq === m1.from && nsq === m1.to) {
            blocked = true;
          }
        }
        if (tgt) {
          if (tgt.side !== side && !blocked) out.push(sq + ':' + nsq);
          break;
        } else {
          if (!blocked) out.push(sq + ':' + nsq);
        }
      }
    }
  }
  return out.sort();
}

test('Gate 1: Independent Reference Model differential testing (2000 games)', () => {
  const TOTAL_GAMES = 2000;
  let totalPlies = 0;
  let flagWins = 0, noMoveWins = 0, spyKills = 0, minerDefuses = 0, bombKills = 0, equalDraws = 0;

  for (let g = 0; g < TOTAL_GAMES; g++) {
    const rng = Engine.createRng(2026000 + g * 13);
    const variant = g % 5 === 0 ? 'standard' : 'quick';
    const st = Engine.createEmptyState(variant);
    Engine.applySetupToState(st, Engine.RED, Engine.generatePureRandomSetup(Engine.RED, variant, rng));
    Engine.applySetupToState(st, Engine.BLUE, Engine.generatePureRandomSetup(Engine.BLUE, variant, rng));
    Engine.startMatch(st, Engine.RED);

    // Mirror state in independent reference model
    const refBoard = st.board.map(p => (p ? { id: p.id, side: p.side, rank: p.rank } : null));
    const refShuttle = { R: [], B: [] };
    let plies = 0;

    while (st.phase === 'playing' && plies < 80) {
      const side = st.turn;
      const engRaw = Engine.generateLegalMoves(st, side);
      const engMoves = engRaw.map(m => m.from + ':' + m.to).sort();
      const refMoves = refLegalMoves(refBoard, side, refShuttle[side]);
      assert.deepEqual(engMoves, refMoves, `Move mismatch at game ${g} ply ${plies}`);
      if (engMoves.length === 0) break;

      const attacks = engRaw.filter(m => m.isAttack);
      const chosenObj = (attacks.length > 0 && rng() < 0.55)
        ? attacks[Math.floor(rng() * attacks.length)]
        : engRaw[Math.floor(rng() * engRaw.length)];
      const from = chosenObj.from, to = chosenObj.to;

      // Apply in reference model
      const att = refBoard[from];
      const def = refBoard[to];
      let expectedOutcome = null;
      if (!def) {
        refBoard[to] = att;
        refBoard[from] = null;
      } else {
        expectedOutcome = refCombat(att.rank, def.rank);
        if (att.rank === '1' && def.rank === '10') spyKills++;
        if (att.rank === '3' && def.rank === 'B') minerDefuses++;
        if (att.rank !== '3' && def.rank === 'B') bombKills++;
        if (att.rank === def.rank) equalDraws++;
        if (expectedOutcome === 'win') {
          refBoard[to] = att;
          refBoard[from] = null;
        } else if (expectedOutcome === 'loss') {
          refBoard[from] = null;
        } else {
          refBoard[from] = null;
          refBoard[to] = null;
        }
      }
      refShuttle[side].push({ id: att.id, from, to });
      if (refShuttle[side].length > 4) refShuttle[side].shift();

      // Apply in Engine
      const rec = Engine.applyMove(st, from, to);
      assert.equal(rec.outcome, expectedOutcome, `Combat outcome mismatch at game ${g} ply ${plies}`);

      // Compare every single board square
      for (let sq = 0; sq < 100; sq++) {
        const ep = st.board[sq], rp = refBoard[sq];
        assert.equal(ep ? ep.id + ':' + ep.rank : null, rp ? rp.id + ':' + rp.rank : null, `Board mismatch at sq ${sq}`);
      }
      totalPlies++;
      plies++;
    }
    if (st.winReason === 'flag') flagWins++;
    if (st.winReason === 'no_moves') noMoveWins++;
  }

  assert.ok(totalPlies > 20000, 'Expected >20k plies simulated, got ' + totalPlies);
  assert.ok(flagWins > 50, 'Expected flag wins coverage');
  assert.ok(minerDefuses > 50, 'Expected miner defuse coverage');
  assert.ok(bombKills > 50, 'Expected bomb kill coverage');
  assert.ok(spyKills > 5, 'Expected spy-kills-marshal coverage');
  assert.ok(equalDraws > 50, 'Expected equal-rank draw coverage');
});
