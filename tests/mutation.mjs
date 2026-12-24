import assert from 'node:assert/strict';
import { readFileSync, writeFileSync, mkdtempSync, rmSync, copyFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { spawnSync } from 'node:child_process';

const MUTANTS = [
  { id: 'M01', name: 'Spy fails to kill Marshal', target: "if (attRank === '1' && defRank === '10') return 'win';", repl: "if (attRank === '1' && defRank === '10') return 'loss';" },
  { id: 'M02', name: 'Miner dies to Bomb', target: "if (defRank === 'B') return attRank === '3' ? 'win' : 'loss';", repl: "if (defRank === 'B') return 'loss';" },
  { id: 'M03', name: 'Non-miner survives Bomb', target: "if (defRank === 'B') return attRank === '3' ? 'win' : 'loss';", repl: "if (defRank === 'B') return 'win';" },
  { id: 'M04', name: 'Equal ranks do not draw', target: "if (attRank === defRank) return 'draw';", repl: "if (attRank === defRank) return 'win';" },
  { id: 'M05', name: 'Flag capture does not win', target: "if (def.rank === 'F') {", repl: "if (false && def.rank === 'F') {" },
  { id: 'M06', name: 'Lakes become passable', target: 'return LAKE_SQUARES.has(sq);', repl: 'return false;' },
  { id: 'M07', name: 'Scout limited to 1 step', target: "const maxSteps = p.rank === '2' ? 9 : 1;", repl: 'const maxSteps = 1;' },
  { id: 'M08', name: 'Scout can jump over pieces', target: 'break; // Cannot jump over any piece', repl: '// mutated: no break' },
  { id: 'M09', name: 'Two-Square Rule disabled', target: 'from === m1.from && to === m1.to) {', repl: 'false) {' },
  { id: 'M10', name: 'SHA-256 reveal check bypassed', target: 'return expected === sqCommits[originSq];', repl: 'return true;' },
  { id: 'M11', name: 'Spectator leaks hidden ranks', target: 'const visible = omniscient || p.side === viewerSide || p.revealed;', repl: 'const visible = true;' },
  { id: 'M12', name: 'No-moves win check disabled', target: 'else if (generateLegalMoves(state, state.turn).length === 0) {', repl: 'else if (false) {' }
];

const workDir = mkdtempSync(join(tmpdir(), 'stratego-mut-'));
try {
  // Copy project JS & test files into isolated temp workspace
  for (const f of ['engine.js', 'ai.js', 'classics.js', 'pvp.js']) {
    copyFileSync(f, join(workDir, f));
  }
  const origEngine = readFileSync('engine.js', 'utf8');
  let killed = 0;

  // Lightweight targeted runner executed inside isolated workDir
  const harness = `
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const E = require('./engine.js');
const PVP = require('./pvp.js');

// Combat rules
assert.equal(E.resolveCombat('1', '10'), 'win');
assert.equal(E.resolveCombat('10', '1'), 'win');
assert.equal(E.resolveCombat('3', 'B'), 'win');
assert.equal(E.resolveCombat('10', 'B'), 'loss');
assert.equal(E.resolveCombat('6', '6'), 'draw');

// Flag win
{
  const s = E.decodePosition('STG1|quick|R|4:BFr,14:R6r,95:RF');
  E.applyMove(s, 14, 4);
  assert.equal(s.winner, 'R');
  assert.equal(s.winReason, 'flag');
}

// Lakes blocked
assert.equal(E.isLake(42), true);
{
  const s = E.decodePosition('STG1|quick|R|0:BF,32:R6r,95:RF');
  assert.equal(E.isLegalMove(s, 32, 42, 'R'), false);
}

// Scout multi-step & cannot jump
{
  const s = E.decodePosition('STG1|quick|R|0:BF,44:R5r,64:R2r,95:RF');
  const ms = E.generateLegalMoves(s, 'R').filter(m => m.from === 64).map(m => m.to);
  assert.ok(ms.includes(54) && !ms.includes(34));
  const s2 = E.decodePosition('STG1|quick|R|0:BF,64:R2r,95:RF');
  const ms2 = E.generateLegalMoves(s2, 'R').filter(m => m.from === 64).map(m => m.to);
  assert.ok(ms2.includes(24));
}

// Two-Square Rule
{
  const s = E.decodePosition('STG1|quick|R|0:BF,25:B5r,75:R8r,95:RF');
  E.applyMove(s, 75, 65); E.applyMove(s, 25, 24);
  E.applyMove(s, 65, 75); E.applyMove(s, 24, 25);
  assert.equal(E.generateLegalMoves(s, 'R').some(m => m.from === 75 && m.to === 65), false);
}

// SHA-256 reveal verification
{
  const host = PVP.createProtocolSession({ role: 'host', roomCode: 'ABCD', matchId: 'm1', variant: 'quick' });
  const guest = PVP.createProtocolSession({ role: 'guest', roomCode: 'ABCD', matchId: 'm1', variant: 'quick' });
  const rs = E.templateToSetup('R', 'quick', 0, false);
  const env = host.commitLocalSetup(rs);
  guest.receivePeerCommit(env.payload);
  const p = host.createSquareProof(rs[0].sq, rs[0].rank);
  assert.equal(guest.verifyPeerSquareProof({ ...p, rank: p.rank === '10' ? '9' : '10' }), false);
}

// Spectator zero-leak
{
  const s = E.createQuickStartState('quick', 123);
  const safe = E.sanitizeStateForViewer(s, 'spectator');
  assert.equal(safe.board.filter(p => p && p.rank !== null).length, 0);
}

// No-moves victory
{
  const s = E.decodePosition('STG1|quick|R|0:BF,1:BB,25:B4r,35:R8r,95:RF');
  E.applyMove(s, 35, 25);
  assert.equal(s.winner, 'R');
  assert.equal(s.winReason, 'no_moves');
}
`;
  writeFileSync(join(workDir, 'harness.mjs'), harness, 'utf8');

  // Baseline must pass!
  const base = spawnSync(process.execPath, ['harness.mjs'], { cwd: workDir, encoding: 'utf8' });
  assert.equal(base.status, 0, 'Baseline harness failed: ' + base.stderr);

  console.log('=== Gate 4: Isolated Mutation Testing (12 P0/P1 Mutants) ===');
  for (const m of MUTANTS) {
    assert.ok(origEngine.includes(m.target), `Mutant ${m.id} target not found in engine.js`);
    const mutated = origEngine.replace(m.target, m.repl);
    writeFileSync(join(workDir, 'engine.js'), mutated, 'utf8');
    const res = spawnSync(process.execPath, ['harness.mjs'], { cwd: workDir, encoding: 'utf8' });
    const isKilled = res.status !== 0;
    if (isKilled) killed++;
    console.log(`  ${m.id} [${isKilled ? 'KILLED' : 'SURVIVED'}] ${m.name}`);
  }
  console.log(`Result: ${killed}/${MUTANTS.length} KILLED (${((killed / MUTANTS.length) * 100).toFixed(1)}%)`);
  assert.equal(killed, MUTANTS.length, 'All 12 mutants must be KILLED!');
} finally {
  rmSync(workDir, { recursive: true, force: true });
}
