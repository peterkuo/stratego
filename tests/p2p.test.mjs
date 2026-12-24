import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const Engine = require('../engine.js');
const PVP = require('../pvp.js');

test('Gate 5a: FIPS 180-4 SHA-256 standard NIST test vectors', () => {
  assert.equal(
    Engine.sha256Hex(''),
    'e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855'
  );
  assert.equal(
    Engine.sha256Hex('abc'),
    'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad'
  );
  assert.equal(
    Engine.sha256Hex('abcdbcdecdefdefgefghfghighijhijkijkljklmklmnlmnomnopnopq'),
    '248d6a61d20638b8e5c026930c3e6039a33ce45964ff2167f6ecedd419db06c1'
  );
});

test('Gate 5b: SHA-256 Commit-Reveal full match & tampering detection', () => {
  const host = PVP.createProtocolSession({ role: 'host', roomCode: 'ABCD', matchId: 'm1', variant: 'quick' });
  const guest = PVP.createProtocolSession({ role: 'guest', roomCode: 'ABCD', matchId: 'm1', variant: 'quick' });

  const redSetup = Engine.templateToSetup(Engine.RED, 'quick', 0, false);
  const blueSetup = Engine.templateToSetup(Engine.BLUE, 'quick', 1, false);

  const hostCommitEnv = host.commitLocalSetup(redSetup);
  const guestCommitEnv = guest.commitLocalSetup(blueSetup);

  // Verify commit envelopes do NOT leak any ranks or nonces!
  const serializedHost = JSON.stringify(hostCommitEnv);
  assert.doesNotMatch(serializedHost, /rootNonce|sqNonce|"rank"/, 'Commit packet must never leak ranks or nonces');

  assert.equal(guest.validateEnvelope(hostCommitEnv).ok, true);
  assert.equal(guest.receivePeerCommit(hostCommitEnv.payload).ok, true);
  assert.equal(host.validateEnvelope(guestCommitEnv).ok, true);
  assert.equal(host.receivePeerCommit(guestCommitEnv.payload).ok, true);

  // Valid single-square combat proof
  const sampleRed = redSetup[0];
  const validProof = host.createSquareProof(sampleRed.sq, sampleRed.rank);
  assert.equal(guest.verifyPeerSquareProof(validProof), true);

  // Adversarial: forged rank in combat reveal MUST be detected!
  const forgedProof = { ...validProof, rank: validProof.rank === '10' ? '9' : '10' };
  assert.equal(guest.verifyPeerSquareProof(forgedProof), false);
  assert.equal(guest.session.cheatDetected, true);

  // Endgame full audit passes for honest setup, fails if a single piece was swapped!
  const auditEnv = host.buildEndgameAuditReveal();
  assert.equal(guest.verifyPeerEndgameAudit(auditEnv.payload), true);

  const tamperedSetup = redSetup.map(x => ({ ...x }));
  const otherIdx = tamperedSetup.findIndex(x => x.rank !== tamperedSetup[0].rank);
  const tmp = tamperedSetup[0].rank;
  tamperedSetup[0].rank = tamperedSetup[otherIdx].rank;
  tamperedSetup[otherIdx].rank = tmp;
  assert.equal(guest.verifyPeerEndgameAudit({ ...auditEnv.payload, setup: tamperedSetup }), false);
});

test('Gate 5c: P2P fault injection (duplicate, out-of-order, replay nonce, stale match, wrong room)', () => {
  const s = PVP.createProtocolSession({ role: 'guest', roomCode: 'XY23', matchId: 'matchA', variant: 'quick' });
  const m1 = { v: 1, roomCode: 'XY23', matchId: 'matchA', seq: 1, nonce: 'n1', type: 'move', payload: {} };
  assert.equal(s.validateEnvelope(m1).ok, true);
  // Duplicate seq
  assert.equal(s.validateEnvelope(m1).ok, false);
  // Replay nonce with higher seq
  assert.equal(s.validateEnvelope({ ...m1, seq: 2, nonce: 'n1' }).ok, false);
  // Valid seq 2
  assert.equal(s.validateEnvelope({ ...m1, seq: 2, nonce: 'n2' }).ok, true);
  // Out-of-order seq 1
  assert.equal(s.validateEnvelope({ ...m1, seq: 1, nonce: 'n3' }).ok, false);
  // Stale matchId
  assert.equal(s.validateEnvelope({ ...m1, seq: 3, nonce: 'n4', matchId: 'oldMatch' }).ok, false);
  // Wrong room
  assert.equal(s.validateEnvelope({ ...m1, seq: 3, nonce: 'n5', roomCode: 'ZZZZ' }).ok, false);
  // Malformed
  assert.equal(s.validateEnvelope(null).ok, false);
});

test('Gate 5d: Spectator snapshot strict zero-leak verification', () => {
  const host = PVP.createProtocolSession({ role: 'host', roomCode: 'SPEC', matchId: 'm2', variant: 'standard' });
  const st = Engine.createQuickStartState('standard', 999);
  const snap = host.buildSpectatorSnapshot(st);
  // During active game with 0 revealed pieces, EVERY piece in spectator snapshot must have rank === null!
  const nonNullRanks = snap.state.board.filter(p => p && p.rank !== null);
  assert.equal(nonNullRanks.length, 0, 'Spectator snapshot leaked unrevealed piece ranks!');
  const json = JSON.stringify(snap);
  assert.doesNotMatch(json, /rootNonce|sqNonce|sqCommits/, 'Spectator snapshot leaked cryptographic secrets!');
});
