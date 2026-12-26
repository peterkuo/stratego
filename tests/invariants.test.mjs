import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const Engine = require('../engine.js');
const Classics = require('../classics.js');

test('Gate 2a: Piece conservation, lakes always empty, Undo/Redo strict symmetry', () => {
  const rng = Engine.createRng(424242);
  for (let g = 0; g < 30; g++) {
    const st = Engine.createQuickStartState(g % 2 === 0 ? 'standard' : 'quick', 100 + g);
    const snapshots = [Engine.encodePosition(st, { viewer: 'omniscient' })];
    let prevCount = st.board.filter(Boolean).length;

    for (let ply = 0; ply < 40 && st.phase === 'playing'; ply++) {
      const moves = Engine.generateLegalMoves(st, st.turn);
      if (moves.length === 0) break;
      const m = moves[Math.floor(rng() * moves.length)];
      Engine.applyMove(st, m.from, m.to);
      // Invariant: lakes must ALWAYS be empty
      for (const lsq of Engine.LAKE_SQUARES) {
        assert.equal(st.board[lsq], null, 'Lake square must remain empty');
      }
      // Invariant: total pieces never increase
      const curCount = st.board.filter(Boolean).length;
      assert.ok(curCount <= prevCount, 'Pieces must never be created');
      prevCount = curCount;
      snapshots.push(Engine.encodePosition(st, { viewer: 'omniscient' }));
    }

    // Endgame lock invariant
    if (st.phase === 'over') {
      assert.equal(Engine.generateLegalMoves(st, st.turn).length, 0, 'No legal moves after game over');
    }

    // Undo all the way back and compare every single snapshot
    for (let i = snapshots.length - 2; i >= 0; i--) {
      Engine.undoMove(st);
      assert.equal(Engine.encodePosition(st, { viewer: 'omniscient' }), snapshots[i], 'Undo mismatch at ply ' + i);
    }

    // Redo all the way forward and compare every single snapshot
    for (let i = 1; i < snapshots.length; i++) {
      Engine.redoMove(st);
      assert.equal(Engine.encodePosition(st, { viewer: 'omniscient' }), snapshots[i], 'Redo mismatch at ply ' + i);
    }
  }
});

test('Gate 2b: 180-degree board rotation / color-flip symmetry', () => {
  for (let i = 0; i < 20; i++) {
    const st = Engine.createQuickStartState(i % 2 === 0 ? 'standard' : 'quick', 500 + i);
    const flipped = Engine.flipState180(st);
    const m1 = Engine.generateLegalMoves(st, st.turn).map(m => (99 - m.from) + ':' + (99 - m.to)).sort();
    const m2 = Engine.generateLegalMoves(flipped, flipped.turn).map(m => m.from + ':' + m.to).sort();
    assert.deepEqual(m1, m2, '180-degree rotation must preserve exact legal moves');
  }
});

test('Gate 2c: Two-Square Rule forbids 3rd consecutive shuttle', () => {
  const st = Engine.decodePosition('STG1|quick|R|0:BF,1:BB,10:BB,25:B5r,75:R8r,99:RF,89:RB,98:RB');
  // Red: 75->65, Blue: 25->24, Red: 65->75, Blue: 24->25 => Red 75->65 must be forbidden!
  Engine.applyMove(st, 75, 65);
  Engine.applyMove(st, 25, 24);
  Engine.applyMove(st, 65, 75);
  Engine.applyMove(st, 24, 25);
  assert.equal(Engine.isLegalMove(st, 75, 65, Engine.RED), false, '3rd shuttle A->B must be forbidden');
  assert.equal(Engine.isLegalMove(st, 75, 74, Engine.RED), true, 'Moving to another square must remain legal');
});

test('Gate 2d: Export/Import text record & Classics library 100% legal', () => {
  for (const study of Classics.CLASSICS) {
    const st = Engine.decodePosition(study.setup);
    for (const mv of study.moves) {
      const [fStr, tStr] = mv.split('-');
      const from = Engine.coordToSq(fStr), to = Engine.coordToSq(tStr);
      assert.equal(Engine.isLegalMove(st, from, to, st.turn), true, `Classics ${study.id} illegal move ${mv}`);
      Engine.applyMove(st, from, to);
    }
    const exported = Engine.exportGameText(st, { viewer: 'omniscient' });
    const restored = Engine.importGameText(exported);
    assert.equal(Engine.encodePosition(restored, { viewer: 'omniscient' }), Engine.encodePosition(st, { viewer: 'omniscient' }));
    assert.equal(restored.history.length, st.history.length);
  }
});

test('Gate 2e: decodePosition preserves unknown hidden ranks (?) without mutating to rank 4', () => {
  const code = 'STG1|quick|R|0:B?,1:B?,25:B5r,75:R8r,99:RF';
  const st = Engine.decodePosition(code);
  assert.equal(st.hasHiddenUnknowns, true);
  assert.equal(st.board[0].rank, null);
  assert.equal(st.board[1].rank, null);
  assert.equal(st.board[25].rank, '5');
  assert.equal(st.board[99].rank, 'F');
  assert.equal(Engine.encodePosition(st, { viewer: 'omniscient' }), code);
});
