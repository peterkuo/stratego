'use strict';

(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory(require('./engine.js'));
  } else {
    root.StrategoPVP = factory(root.StrategoEngine);
  }
}(typeof globalThis !== 'undefined' ? globalThis : this, function (Engine) {
  const ROOM_PREFIX = 'taione-stg-v1-';
  const CODE_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  const MAX_SPECTATORS = 8;
  const HEARTBEAT_MS = 5000;
  const TIMEOUT_MS = 18000;
  const PEERJS_URL = 'https://unpkg.com/peerjs@1.5.4/dist/peerjs.min.js';

  function generateRoomCode() {
    let out = '';
    for (let i = 0; i < 4; i++) {
      out += CODE_CHARS[Math.floor(Math.random() * CODE_CHARS.length)];
    }
    return out;
  }

  let peerJsPromise = null;
  function loadPeerJS() {
    if (typeof window === 'undefined') return Promise.reject(new Error('No browser window'));
    if (window.Peer) return Promise.resolve(window.Peer);
    if (peerJsPromise) return peerJsPromise;
    peerJsPromise = new Promise((resolve, reject) => {
      const s = document.createElement('script');
      s.setAttribute('src', PEERJS_URL);
      s.async = true;
      s.onload = () => (window.Peer ? resolve(window.Peer) : reject(new Error('PeerJS load failed')));
      s.onerror = () => { peerJsPromise = null; reject(new Error('PeerJS CDN unreachable')); };
      document.head.appendChild(s);
    });
    return peerJsPromise;
  }

  // ---- Pure Protocol / Anti-Cheat State Machine (Fully Testable Headless) ----
  function createProtocolSession(opts) {
    const role = opts.role; // 'host' (RED) | 'guest' (BLUE) | 'spectator'
    const mySide = role === 'host' ? Engine.RED : role === 'guest' ? Engine.BLUE : 'spectator';
    const roomCode = opts.roomCode || 'TEST';
    const matchId = opts.matchId || Engine.randomNonceHex(8);
    const variant = opts.variant || 'standard';

    const session = {
      role,
      mySide,
      roomCode,
      matchId,
      variant,
      seqOut: 0,
      lastPeerSeq: 0,
      seenNonces: new Set(),
      localSetup: null,
      localCommit: null, // { commitment, sqCommits, rootNonce }
      peerCommit: null,  // { commitment, sqCommits }
      peerReady: false,
      localReady: false,
      matchStarted: false,
      cheatDetected: false,
      cheatReason: null,
      assistMode: 'off', // 'off' | 'both' | 'R' | 'B'
      pendingAssistRequest: null,
      auditPassed: null
    };

    function nextEnvelope(type, payload) {
      session.seqOut++;
      return {
        v: 1,
        roomCode: session.roomCode,
        matchId: session.matchId,
        seq: session.seqOut,
        nonce: Engine.randomNonceHex(8),
        type,
        payload
      };
    }

    function validateEnvelope(msg) {
      if (!msg || typeof msg !== 'object') return { ok: false, reason: 'malformed' };
      if (msg.v !== 1) return { ok: false, reason: 'version_mismatch' };
      if (msg.roomCode !== session.roomCode) return { ok: false, reason: 'wrong_room' };
      if (msg.matchId !== session.matchId && msg.type !== 'hello' && msg.type !== 'rematch') {
        return { ok: false, reason: 'stale_match' };
      }
      if (typeof msg.seq !== 'number' || !Number.isInteger(msg.seq) || msg.seq <= 0) {
        return { ok: false, reason: 'bad_seq' };
      }
      if (msg.seq <= session.lastPeerSeq) {
        return { ok: false, reason: 'duplicate_or_out_of_order' };
      }
      if (typeof msg.nonce === 'string' && session.seenNonces.has(msg.nonce)) {
        return { ok: false, reason: 'replay_nonce' };
      }
      session.lastPeerSeq = msg.seq;
      if (typeof msg.nonce === 'string') session.seenNonces.add(msg.nonce);
      return { ok: true };
    }

    function commitLocalSetup(setup) {
      if (mySide !== Engine.RED && mySide !== Engine.BLUE) throw new Error('Spectator cannot commit setup');
      if (!Engine.validateSetupList(setup, mySide, session.variant)) {
        throw new Error('Invalid local setup');
      }
      const rootNonce = Engine.randomNonceHex(16);
      const commit = Engine.buildSetupCommitment({
        roomCode: session.roomCode,
        matchId: session.matchId,
        side: mySide,
        setup,
        rootNonce,
        variant: session.variant
      });
      session.localSetup = setup.map(x => ({ sq: x.sq, rank: x.rank }));
      session.localCommit = commit;
      session.localReady = true;
      // Only send commitment + sqCommits + occupied squares (NEVER ranks or nonces!)
      const occupied = setup.map(x => x.sq).sort((a, b) => a - b);
      return nextEnvelope('commit', {
        side: mySide,
        variant: session.variant,
        commitment: commit.commitment,
        sqCommits: commit.sqCommits,
        occupied
      });
    }

    function receivePeerCommit(payload) {
      if (!payload || typeof payload.commitment !== 'string' || !payload.sqCommits || !Array.isArray(payload.occupied)) {
        return { ok: false, reason: 'invalid_commit_payload' };
      }
      const peerSide = Engine.otherSide(mySide);
      const expectedTotal = (Engine.VARIANTS[session.variant] || Engine.VARIANTS.standard).total;
      if (payload.occupied.length !== expectedTotal) {
        return { ok: false, reason: 'wrong_piece_count' };
      }
      const seen = new Set();
      for (const sq of payload.occupied) {
        if (!Engine.isSetupZone(peerSide, sq) || seen.has(sq)) {
          return { ok: false, reason: 'invalid_setup_zone' };
        }
        seen.add(sq);
        if (typeof payload.sqCommits[sq] !== 'string') {
          return { ok: false, reason: 'missing_sq_commit' };
        }
      }
      // Verify commitment matches sqCommits
      const sorted = [...payload.occupied].sort((a, b) => a - b);
      const parts = [session.roomCode, session.matchId, peerSide, session.variant];
      for (const sq of sorted) parts.push(sq + ':' + payload.sqCommits[sq]);
      if (Engine.sha256Hex(parts.join('|')) !== payload.commitment) {
        session.cheatDetected = true;
        session.cheatReason = 'commit_hash_mismatch';
        return { ok: false, reason: 'commit_hash_mismatch' };
      }
      session.peerCommit = {
        commitment: payload.commitment,
        sqCommits: { ...payload.sqCommits },
        occupied: sorted
      };
      session.peerReady = true;
      return { ok: true };
    }

    function createSquareProof(originSq, rank) {
      if (!session.localCommit) throw new Error('No local commit');
      const sqNonce = Engine.deriveSquareNonce(session.localCommit.rootNonce, originSq);
      return { originSq, rank, sqNonce };
    }

    function verifyPeerSquareProof(proof) {
      if (!session.peerCommit || !proof) return false;
      const peerSide = Engine.otherSide(mySide);
      const ok = Engine.verifySquareReveal({
        roomCode: session.roomCode,
        matchId: session.matchId,
        side: peerSide,
        originSq: proof.originSq,
        rank: proof.rank,
        sqNonce: proof.sqNonce,
        sqCommits: session.peerCommit.sqCommits
      });
      if (!ok) {
        session.cheatDetected = true;
        session.cheatReason = 'combat_reveal_mismatch';
      }
      return ok;
    }

    function buildEndgameAuditReveal() {
      if (!session.localCommit || !session.localSetup) return null;
      return nextEnvelope('audit_reveal', {
        side: mySide,
        setup: session.localSetup,
        rootNonce: session.localCommit.rootNonce
      });
    }

    function verifyPeerEndgameAudit(payload) {
      if (!session.peerCommit || !payload) return false;
      const peerSide = Engine.otherSide(mySide);
      const ok = Engine.verifyFullSetup({
        roomCode: session.roomCode,
        matchId: session.matchId,
        side: peerSide,
        setup: payload.setup,
        rootNonce: payload.rootNonce,
        commitment: session.peerCommit.commitment,
        sqCommits: session.peerCommit.sqCommits,
        variant: session.variant
      });
      session.auditPassed = ok;
      if (!ok) {
        session.cheatDetected = true;
        session.cheatReason = 'endgame_audit_failed';
      }
      return ok;
    }

    // Build a strictly zero-leak spectator broadcast snapshot
    function buildSpectatorSnapshot(state) {
      const safe = Engine.sanitizeStateForViewer(state, 'spectator');
      return {
        type: 'spectator_sync',
        roomCode: session.roomCode,
        matchId: session.matchId,
        state: safe
      };
    }

    return {
      session,
      nextEnvelope,
      validateEnvelope,
      commitLocalSetup,
      receivePeerCommit,
      createSquareProof,
      verifyPeerSquareProof,
      buildEndgameAuditReveal,
      verifyPeerEndgameAudit,
      buildSpectatorSnapshot
    };
  }

  // ---- Browser WebRTC PeerJS Controller ----
  function createController(callbacks) {
    const cb = callbacks || {};
    let peer = null;
    let peerConn = null;
    let spectators = [];
    let proto = null;
    let role = null;
    let roomCode = null;
    let heartbeatTimer = null;
    let lastPong = 0;
    let destroyed = false;

    function emit(name, data) {
      if (typeof cb[name] === 'function') cb[name](data);
    }

    function stopHeartbeat() {
      if (heartbeatTimer) { clearInterval(heartbeatTimer); heartbeatTimer = null; }
    }

    function startHeartbeat() {
      stopHeartbeat();
      lastPong = Date.now();
      heartbeatTimer = setInterval(() => {
        if (!peerConn || !peerConn.open) return;
        if (Date.now() - lastPong > TIMEOUT_MS) {
          stopHeartbeat();
          emit('onPeerTimeout', { roomCode });
          return;
        }
        try { peerConn.send({ v: 1, type: 'ping', t: Date.now() }); } catch {}
      }, HEARTBEAT_MS);
    }

    function bindPeerConn(conn) {
      peerConn = conn;
      conn.on('data', msg => {
        if (!msg || typeof msg !== 'object') return;
        if (msg.type === 'ping') {
          try { conn.send({ v: 1, type: 'pong', t: msg.t }); } catch {}
          return;
        }
        if (msg.type === 'pong') {
          lastPong = Date.now();
          return;
        }
        lastPong = Date.now();
        if (role === 'spectator') {
          if (msg.type === 'spectator_sync') emit('onSpectatorSync', msg);
          return;
        }
        if (proto) {
          const v = proto.validateEnvelope(msg);
          if (!v.ok) {
            emit('onProtocolReject', { reason: v.reason, msg });
            return;
          }
        }
        emit('onMessage', msg);
      });
      conn.on('close', () => {
        stopHeartbeat();
        if (!destroyed) emit('onPeerDisconnect', { roomCode, selfOffline: typeof navigator !== 'undefined' && navigator.onLine === false });
      });
      conn.on('error', err => {
        emit('onError', { error: err && err.message ? err.message : String(err) });
      });
      startHeartbeat();
    }

    async function hostRoom(variant) {
      disconnect();
      destroyed = false;
      const Peer = await loadPeerJS();
      roomCode = generateRoomCode();
      role = 'host';
      proto = createProtocolSession({ role: 'host', roomCode, variant: variant || 'standard' });
      return new Promise((resolve, reject) => {
        peer = new Peer(ROOM_PREFIX + roomCode, { debug: 0 });
        peer.on('open', () => {
          emit('onRoomReady', { roomCode, role: 'host', matchId: proto.session.matchId });
          resolve({ roomCode, role: 'host', matchId: proto.session.matchId });
        });
        peer.on('connection', conn => {
          const meta = conn.metadata || {};
          if (meta.spectator) {
            if (spectators.length >= MAX_SPECTATORS) {
              conn.on('open', () => {
                conn.send({ type: 'room_full' });
                setTimeout(() => conn.close(), 200);
              });
              return;
            }
            conn.on('open', () => {
              spectators.push(conn);
              emit('onSpectatorCount', { count: spectators.length });
              emit('onSpectatorJoin', { conn });
            });
            conn.on('close', () => {
              spectators = spectators.filter(c => c !== conn);
              emit('onSpectatorCount', { count: spectators.length });
            });
            return;
          }
          if (peerConn && peerConn.open) {
            // Room already has a guest; convert or reject
            conn.on('open', () => {
              conn.send({ type: 'room_busy' });
              setTimeout(() => conn.close(), 200);
            });
            return;
          }
          conn.on('open', () => {
            bindPeerConn(conn);
            const hello = proto.nextEnvelope('hello', {
              variant: proto.session.variant,
              matchId: proto.session.matchId
            });
            conn.send(hello);
            emit('onPeerConnected', { roomCode, role: 'host' });
          });
        });
        peer.on('error', err => {
          emit('onError', { error: err && err.message ? err.message : String(err) });
          reject(err);
        });
      });
    }

    async function joinRoom(code, asSpectator) {
      disconnect();
      destroyed = false;
      const Peer = await loadPeerJS();
      roomCode = String(code || '').trim().toUpperCase();
      role = asSpectator ? 'spectator' : 'guest';
      proto = createProtocolSession({ role, roomCode });
      return new Promise((resolve, reject) => {
        peer = new Peer(undefined, { debug: 0 });
        peer.on('open', () => {
          const conn = peer.connect(ROOM_PREFIX + roomCode, {
            reliable: true,
            metadata: { spectator: !!asSpectator }
          });
          conn.on('open', () => {
            bindPeerConn(conn);
            emit('onPeerConnected', { roomCode, role });
            resolve({ roomCode, role });
          });
          conn.on('error', reject);
        });
        peer.on('error', err => {
          emit('onError', { error: err && err.message ? err.message : String(err) });
          reject(err);
        });
      });
    }

    function send(type, payload) {
      if (!peerConn || !peerConn.open || !proto) return false;
      const env = proto.nextEnvelope(type, payload);
      peerConn.send(env);
      return env;
    }

    function sendRawEnvelope(env) {
      if (!peerConn || !peerConn.open) return false;
      peerConn.send(env);
      return true;
    }

    function broadcastSpectators(state) {
      if (!proto || spectators.length === 0) return;
      const snap = proto.buildSpectatorSnapshot(state);
      for (const s of spectators) {
        if (s && s.open) {
          try { s.send(snap); } catch {}
        }
      }
    }

    function disconnect() {
      destroyed = true;
      stopHeartbeat();
      for (const s of spectators) { try { s.close(); } catch {} }
      spectators = [];
      if (peerConn) { try { peerConn.close(); } catch {} peerConn = null; }
      if (peer) { try { peer.destroy(); } catch {} peer = null; }
      proto = null;
      role = null;
      roomCode = null;
    }

    return {
      hostRoom,
      joinRoom,
      send,
      sendRawEnvelope,
      broadcastSpectators,
      disconnect,
      getProto: () => proto,
      getRole: () => role,
      getRoomCode: () => roomCode,
      getSpectatorCount: () => spectators.length,
      isConnected: () => !!(peerConn && peerConn.open)
    };
  }

  return {
    ROOM_PREFIX,
    MAX_SPECTATORS,
    generateRoomCode,
    createProtocolSession,
    createController
  };
}));
