'use strict';

(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory();
  } else {
    root.StrategoEngine = factory();
  }
}(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  const ROWS = 10;
  const COLS = 10;
  const BOARD_SIZE = 100;
  const RED = 'R';
  const BLUE = 'B';
  const FILES = 'ABCDEFGHIJ';

  // Twin 2x2 central lakes
  const LAKE_SQUARES = new Set([42, 43, 52, 53, 46, 47, 56, 57]);

  const RANKS = ['F', '1', '2', '3', '4', '5', '6', '7', '8', '9', '10', 'B'];
  const RANK_STRENGTH = Object.freeze({
    F: 0, '1': 1, '2': 2, '3': 3, '4': 4, '5': 5,
    '6': 6, '7': 7, '8': 8, '9': 9, '10': 10, B: 11
  });

  const VARIANTS = Object.freeze({
    standard: Object.freeze({
      id: 'standard',
      total: 40,
      counts: Object.freeze({
        F: 1, B: 6, '1': 1, '2': 8, '3': 5, '4': 4,
        '5': 4, '6': 4, '7': 3, '8': 2, '9': 1, '10': 1
      })
    }),
    quick: Object.freeze({
      id: 'quick',
      total: 10,
      counts: Object.freeze({
        F: 1, B: 2, '1': 1, '2': 2, '3': 2, '4': 0,
        '5': 0, '6': 0, '7': 0, '8': 0, '9': 1, '10': 1
      })
    })
  });

  const DIRS = [
    [-1, 0], [1, 0], [0, -1], [0, 1]
  ];

  function otherSide(side) {
    return side === RED ? BLUE : RED;
  }

  function isLake(sq) {
    return LAKE_SQUARES.has(sq);
  }

  function rcToSq(r, c) {
    return r * COLS + c;
  }

  function sqToRC(sq) {
    return [Math.floor(sq / COLS), sq % COLS];
  }

  function sqToCoord(sq) {
    const r = Math.floor(sq / COLS);
    const c = sq % COLS;
    return FILES[c] + (10 - r);
  }

  function coordToSq(coord) {
    if (typeof coord !== 'string') return -1;
    const m = /^([A-Ja-j])(10|[1-9])$/.exec(coord.trim());
    if (!m) return -1;
    const c = FILES.indexOf(m[1].toUpperCase());
    const r = 10 - Number(m[2]);
    return rcToSq(r, c);
  }

  function isSetupZone(side, sq) {
    if (sq < 0 || sq >= BOARD_SIZE || isLake(sq)) return false;
    const r = Math.floor(sq / COLS);
    return side === RED ? r >= 6 && r <= 9 : r >= 0 && r <= 3;
  }

  function isMovableRank(rank) {
    return rank !== null && rank !== undefined && rank !== 'F' && rank !== 'B';
  }

  function resolveCombat(attRank, defRank) {
    if (defRank === 'F') return 'win';
    if (defRank === 'B') return attRank === '3' ? 'win' : 'loss';
    if (attRank === '1' && defRank === '10') return 'win';
    if (attRank === defRank) return 'draw';
    return RANK_STRENGTH[attRank] > RANK_STRENGTH[defRank] ? 'win' : 'loss';
  }

  // ---- Pure JS FIPS 180-4 SHA-256 ----
  const SHA256_K = new Uint32Array([
    0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5,
    0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174,
    0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
    0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967,
    0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85,
    0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
    0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3,
    0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2
  ]);

  function utf8Bytes(str) {
    const out = [];
    for (let i = 0; i < str.length; i++) {
      let c = str.charCodeAt(i);
      if (c < 0x80) {
        out.push(c);
      } else if (c < 0x800) {
        out.push(0xc0 | (c >> 6), 0x80 | (c & 0x3f));
      } else if (c >= 0xd800 && c <= 0xdbff && i + 1 < str.length) {
        const c2 = str.charCodeAt(++i);
        const cp = 0x10000 + (((c & 0x3ff) << 10) | (c2 & 0x3ff));
        out.push(0xf0 | (cp >> 18), 0x80 | ((cp >> 12) & 0x3f), 0x80 | ((cp >> 6) & 0x3f), 0x80 | (cp & 0x3f));
      } else {
        out.push(0xe0 | (c >> 12), 0x80 | ((c >> 6) & 0x3f), 0x80 | (c & 0x3f));
      }
    }
    return new Uint8Array(out);
  }

  function sha256Hex(input) {
    const bytes = typeof input === 'string' ? utf8Bytes(input) : input;
    const bitLen = bytes.length * 8;
    const paddedLen = Math.ceil((bytes.length + 9) / 64) * 64;
    const buf = new Uint8Array(paddedLen);
    buf.set(bytes);
    buf[bytes.length] = 0x80;
    const view = new DataView(buf.buffer);
    view.setUint32(paddedLen - 8, Math.floor(bitLen / 0x100000000), false);
    view.setUint32(paddedLen - 4, bitLen >>> 0, false);

    let h0 = 0x6a09e667, h1 = 0xbb67ae85, h2 = 0x3c6ef372, h3 = 0xa54ff53a;
    let h4 = 0x510e527f, h5 = 0x9b05688c, h6 = 0x1f83d9ab, h7 = 0x5be0cd19;
    const w = new Uint32Array(64);

    for (let off = 0; off < paddedLen; off += 64) {
      for (let i = 0; i < 16; i++) w[i] = view.getUint32(off + i * 4, false);
      for (let i = 16; i < 64; i++) {
        const s0 = ((w[i - 15] >>> 7) | (w[i - 15] << 25)) ^ ((w[i - 15] >>> 18) | (w[i - 15] << 14)) ^ (w[i - 15] >>> 3);
        const s1 = ((w[i - 2] >>> 17) | (w[i - 2] << 15)) ^ ((w[i - 2] >>> 19) | (w[i - 2] << 13)) ^ (w[i - 2] >>> 10);
        w[i] = (w[i - 16] + s0 + w[i - 7] + s1) >>> 0;
      }
      let a = h0, b = h1, c = h2, d = h3, e = h4, f = h5, g = h6, h = h7;
      for (let i = 0; i < 64; i++) {
        const S1 = ((e >>> 6) | (e << 26)) ^ ((e >>> 11) | (e << 21)) ^ ((e >>> 25) | (e << 7));
        const ch = (e & f) ^ (~e & g);
        const t1 = (h + S1 + ch + SHA256_K[i] + w[i]) >>> 0;
        const S0 = ((a >>> 2) | (a << 30)) ^ ((a >>> 13) | (a << 19)) ^ ((a >>> 22) | (a << 10));
        const maj = (a & b) ^ (a & c) ^ (b & c);
        const t2 = (S0 + maj) >>> 0;
        h = g; g = f; f = e; e = (d + t1) >>> 0;
        d = c; c = b; b = a; a = (t1 + t2) >>> 0;
      }
      h0 = (h0 + a) >>> 0; h1 = (h1 + b) >>> 0; h2 = (h2 + c) >>> 0; h3 = (h3 + d) >>> 0;
      h4 = (h4 + e) >>> 0; h5 = (h5 + f) >>> 0; h6 = (h6 + g) >>> 0; h7 = (h7 + h) >>> 0;
    }
    const hs = [h0, h1, h2, h3, h4, h5, h6, h7];
    return hs.map(v => v.toString(16).padStart(8, '0')).join('');
  }

  function randomNonceHex(bytes) {
    const n = bytes || 16;
    const arr = new Uint8Array(n);
    if (typeof crypto !== 'undefined' && crypto.getRandomValues) {
      crypto.getRandomValues(arr);
    } else {
      for (let i = 0; i < n; i++) arr[i] = Math.floor(Math.random() * 256);
    }
    return Array.from(arr, b => b.toString(16).padStart(2, '0')).join('');
  }

  // ---- Anti-Cheat Commit-Reveal ----
  function deriveSquareNonce(rootNonce, sq) {
    return sha256Hex('sq|' + rootNonce + '|' + sq);
  }

  function computeSquareCommit(roomCode, matchId, side, sq, rank, sqNonce) {
    return sha256Hex([roomCode, matchId, side, sq, rank, sqNonce].join('|'));
  }

  function validateSetupList(setup, side, variantId) {
    const v = VARIANTS[variantId] || VARIANTS.standard;
    if (!Array.isArray(setup) || setup.length !== v.total) return false;
    const seen = new Set();
    const counts = {};
    for (const r of RANKS) counts[r] = 0;
    for (const item of setup) {
      if (!item || typeof item.sq !== 'number' || !Number.isInteger(item.sq)) return false;
      if (!isSetupZone(side, item.sq) || seen.has(item.sq)) return false;
      if (!Object.prototype.hasOwnProperty.call(counts, item.rank)) return false;
      seen.add(item.sq);
      counts[item.rank]++;
    }
    for (const r of RANKS) {
      if (counts[r] !== v.counts[r]) return false;
    }
    return true;
  }

  function buildSetupCommitment({ roomCode, matchId, side, setup, rootNonce, variant }) {
    const nonce = rootNonce || randomNonceHex(16);
    const sorted = [...setup].sort((a, b) => a.sq - b.sq);
    const sqCommits = {};
    const parts = [roomCode, matchId, side, variant || 'standard'];
    for (const item of sorted) {
      const sqNonce = deriveSquareNonce(nonce, item.sq);
      const sc = computeSquareCommit(roomCode, matchId, side, item.sq, item.rank, sqNonce);
      sqCommits[item.sq] = sc;
      parts.push(item.sq + ':' + sc);
    }
    const commitment = sha256Hex(parts.join('|'));
    return { commitment, sqCommits, rootNonce: nonce };
  }

  function verifySquareReveal({ roomCode, matchId, side, originSq, rank, sqNonce, sqCommits }) {
    if (!sqCommits || typeof sqCommits[originSq] !== 'string') return false;
    const expected = computeSquareCommit(roomCode, matchId, side, originSq, rank, sqNonce);
    return expected === sqCommits[originSq];
  }

  function verifyFullSetup({ roomCode, matchId, side, setup, rootNonce, commitment, sqCommits, variant }) {
    if (!validateSetupList(setup, side, variant || 'standard')) return false;
    const rebuilt = buildSetupCommitment({ roomCode, matchId, side, setup, rootNonce, variant: variant || 'standard' });
    if (rebuilt.commitment !== commitment) return false;
    const keysA = Object.keys(rebuilt.sqCommits).sort();
    const keysB = Object.keys(sqCommits || {}).sort();
    if (keysA.length !== keysB.length) return false;
    for (let i = 0; i < keysA.length; i++) {
      if (keysA[i] !== keysB[i] || rebuilt.sqCommits[keysA[i]] !== sqCommits[keysB[i]]) return false;
    }
    return true;
  }

  // ---- Seeded PRNG (Mulberry32) ----
  function createRng(seed) {
    let a = (seed >>> 0) || 1;
    return function () {
      a |= 0; a = (a + 0x6D2B79F5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  // ---- Master-level Opening Setup Templates (Red perspective rows 6..9; mirrored 180deg for Blue) ----
  // Rows 6..9, 10 cols each (row 6 is front line, row 9 is back line)
  const STANDARD_TEMPLATES = [
    {
      id: 'fortress',
      nameKey: 'tplFortress',
      rows: [
        ['2', '4', '2', '6', '2', '2', '5', '2', '4', '2'],
        ['5', '8', '9', '3', '7', '10', '1', '7', '8', '5'],
        ['3', '6', '4', 'B', '6', '4', '3', 'B', 'B', '6'],
        ['2', '3', 'B', '7', '5', '3', '2', 'B', 'F', 'B']
      ]
    },
    {
      id: 'flank',
      nameKey: 'tplFlank',
      rows: [
        ['2', '2', '5', '2', '4', '4', '2', '5', '2', '2'],
        ['9', '7', '6', '3', '8', '10', '1', '6', '7', '8'],
        ['B', 'B', '3', '5', '6', '4', '3', '4', 'B', '6'],
        ['F', 'B', '2', '3', '7', '5', '3', 'B', '2', 'B']
      ]
    },
    {
      id: 'deception',
      nameKey: 'tplDeception',
      rows: [
        ['2', '5', '2', '7', '2', '2', '6', '2', '5', '2'],
        ['6', '10', '1', '4', '8', '9', '4', '7', '8', '6'],
        ['B', '3', 'B', '5', '3', '4', 'B', '3', '4', '5'],
        ['B', '7', '2', '3', 'B', 'F', 'B', '6', '3', '2']
      ]
    },
    {
      id: 'blitz',
      nameKey: 'tplBlitz',
      rows: [
        ['2', '6', '2', '8', '2', '2', '9', '2', '6', '2'],
        ['7', '10', '1', '5', '7', '8', '5', '4', '7', '4'],
        ['4', '3', '6', '3', '5', 'B', 'B', 'B', '3', '6'],
        ['2', '5', '4', '3', '2', '3', 'B', 'F', 'B', 'B']
      ]
    }
  ];

  const QUICK_TEMPLATES = [
    {
      id: 'quick_fortress',
      nameKey: 'tplFortress',
      // [rowOffset 0..3 (from row 6..9), col, rank]
      placements: [
        [0, 1, '2'], [0, 5, '2'], [0, 8, '9'],
        [1, 3, '10'], [1, 4, '1'], [1, 7, '3'],
        [2, 2, '3'], [2, 8, 'B'],
        [3, 7, 'B'], [3, 8, 'F']
      ]
    },
    {
      id: 'quick_flank',
      nameKey: 'tplFlank',
      placements: [
        [0, 1, '9'], [0, 4, '2'], [0, 8, '2'],
        [1, 2, '3'], [1, 5, '10'], [1, 6, '1'],
        [2, 1, 'B'], [2, 7, '3'],
        [3, 1, 'F'], [3, 2, 'B']
      ]
    }
  ];

  function templateToSetup(side, variantId, templateIndex, mirrorHorizontal) {
    const list = [];
    if (variantId === 'quick') {
      const tpl = QUICK_TEMPLATES[Math.abs(templateIndex || 0) % QUICK_TEMPLATES.length];
      for (const [dr, c0, rank] of tpl.placements) {
        const c = mirrorHorizontal ? (9 - c0) : c0;
        const r = side === RED ? (6 + dr) : (3 - dr);
        list.push({ sq: rcToSq(r, c), rank });
      }
      return list;
    }
    const tpl = STANDARD_TEMPLATES[Math.abs(templateIndex || 0) % STANDARD_TEMPLATES.length];
    for (let dr = 0; dr < 4; dr++) {
      for (let c0 = 0; c0 < 10; c0++) {
        const c = mirrorHorizontal ? (9 - c0) : c0;
        const r = side === RED ? (6 + dr) : (3 - dr);
        list.push({ sq: rcToSq(r, c), rank: tpl.rows[dr][c0] });
      }
    }
    return list;
  }

  function generateSmartRandomSetup(side, variantId, rng) {
    const rand = rng || Math.random;
    const tplIdx = Math.floor(rand() * (variantId === 'quick' ? QUICK_TEMPLATES.length : STANDARD_TEMPLATES.length));
    const mirror = rand() < 0.5;
    const setup = templateToSetup(side, variantId, tplIdx, mirror);
    // Slightly perturb non-flag/non-bomb pieces within same row band for variety
    const movableIdx = [];
    for (let i = 0; i < setup.length; i++) {
      if (setup[i].rank !== 'F' && setup[i].rank !== 'B') movableIdx.push(i);
    }
    const swaps = variantId === 'quick' ? 2 : 6;
    for (let s = 0; s < swaps && movableIdx.length >= 2; s++) {
      const a = movableIdx[Math.floor(rand() * movableIdx.length)];
      const b = movableIdx[Math.floor(rand() * movableIdx.length)];
      const tmp = setup[a].rank;
      setup[a].rank = setup[b].rank;
      setup[b].rank = tmp;
    }
    return setup;
  }

  function generatePureRandomSetup(side, variantId, rng) {
    const rand = rng || Math.random;
    const v = VARIANTS[variantId] || VARIANTS.standard;
    const ranks = [];
    for (const r of RANKS) {
      for (let i = 0; i < v.counts[r]; i++) ranks.push(r);
    }
    const zone = [];
    const rStart = side === RED ? 6 : 0;
    for (let r = rStart; r < rStart + 4; r++) {
      for (let c = 0; c < 10; c++) zone.push(rcToSq(r, c));
    }
    // Fisher-Yates shuffle both
    for (let i = zone.length - 1; i > 0; i--) {
      const j = Math.floor(rand() * (i + 1));
      [zone[i], zone[j]] = [zone[j], zone[i]];
    }
    for (let i = ranks.length - 1; i > 0; i--) {
      const j = Math.floor(rand() * (i + 1));
      [ranks[i], ranks[j]] = [ranks[j], ranks[i]];
    }
    const setup = [];
    for (let i = 0; i < ranks.length; i++) {
      setup.push({ sq: zone[i], rank: ranks[i] });
    }
    return setup;
  }

  // ---- Game State ----
  function createEmptyState(variantId) {
    return {
      variant: VARIANTS[variantId] ? variantId : 'standard',
      phase: 'setup', // 'setup' | 'playing' | 'over'
      turn: RED,
      board: new Array(BOARD_SIZE).fill(null),
      history: [],
      redoStack: [],
      winner: null, // RED | BLUE | 'D' | null
      winReason: null, // 'flag' | 'no_moves' | 'resign' | 'timeout' | 'draw_limit' | 'cheat' | null
      noCombatPlies: 0,
      shuttle: { R: [], B: [] },
      initialBoard: null,
      nextId: 1
    };
  }

  function clonePiece(p) {
    return p ? {
      id: p.id, side: p.side, rank: p.rank,
      revealed: !!p.revealed, moved: !!p.moved,
      originSq: p.originSq
    } : null;
  }

  function cloneState(state) {
    return {
      variant: state.variant,
      phase: state.phase,
      turn: state.turn,
      board: state.board.map(clonePiece),
      history: state.history.map(h => ({ ...h })),
      redoStack: state.redoStack.map(h => ({ ...h })),
      winner: state.winner,
      winReason: state.winReason,
      noCombatPlies: state.noCombatPlies,
      shuttle: {
        R: state.shuttle.R.map(s => ({ ...s })),
        B: state.shuttle.B.map(s => ({ ...s }))
      },
      initialBoard: state.initialBoard ? state.initialBoard.map(clonePiece) : null,
      nextId: state.nextId
    };
  }

  function applySetupToState(state, side, setup) {
    if (!validateSetupList(setup, side, state.variant)) {
      throw new Error('Invalid setup for side ' + side);
    }
    // Clear existing pieces of that side
    for (let sq = 0; sq < BOARD_SIZE; sq++) {
      if (state.board[sq] && state.board[sq].side === side) {
        state.board[sq] = null;
      }
    }
    const sorted = [...setup].sort((a, b) => a.sq - b.sq);
    for (const item of sorted) {
      state.board[item.sq] = {
        id: side + state.nextId++,
        side,
        rank: item.rank,
        revealed: false,
        moved: false,
        originSq: item.sq
      };
    }
    return state;
  }

  function startMatch(state, firstTurn) {
    state.phase = 'playing';
    state.turn = firstTurn === BLUE ? BLUE : RED;
    state.winner = null;
    state.winReason = null;
    state.noCombatPlies = 0;
    state.history = [];
    state.redoStack = [];
    state.shuttle = { R: [], B: [] };
    state.initialBoard = state.board.map(clonePiece);
    // Check immediate no-moves (edge case for custom endgame)
    if (generateLegalMoves(state, state.turn).length === 0) {
      state.phase = 'over';
      state.winner = otherSide(state.turn);
      state.winReason = 'no_moves';
    }
    return state;
  }

  function createQuickStartState(variantId, seed) {
    const rng = seed != null ? createRng(seed) : Math.random;
    const state = createEmptyState(variantId || 'standard');
    applySetupToState(state, RED, generateSmartRandomSetup(RED, state.variant, rng));
    applySetupToState(state, BLUE, generateSmartRandomSetup(BLUE, state.variant, rng));
    startMatch(state, RED);
    return state;
  }

  // Two-square rule check: forbid 3rd consecutive shuttle A->B after A->B, B->A
  function isTwoSquareForbidden(state, side, pieceId, from, to) {
    const sh = state.shuttle && state.shuttle[side];
    if (!sh || sh.length < 2) return false;
    const m2 = sh[sh.length - 1];
    const m1 = sh[sh.length - 2];
    if (m1.pieceId === pieceId && m2.pieceId === pieceId &&
        m1.from === m2.to && m1.to === m2.from &&
        from === m1.from && to === m1.to) {
      return true;
    }
    return false;
  }

  function generateLegalMoves(state, side) {
    const s = side || state.turn;
    if (state.phase === 'over') return [];
    const moves = [];
    for (let sq = 0; sq < BOARD_SIZE; sq++) {
      const p = state.board[sq];
      if (!p || p.side !== s || !isMovableRank(p.rank)) continue;
      const r = Math.floor(sq / COLS);
      const c = sq % COLS;
      const maxSteps = p.rank === '2' ? 9 : 1;
      for (let d = 0; d < 4; d++) {
        const dr = DIRS[d][0];
        const dc = DIRS[d][1];
        for (let step = 1; step <= maxSteps; step++) {
          const nr = r + dr * step;
          const nc = c + dc * step;
          if (nr < 0 || nr >= ROWS || nc < 0 || nc >= COLS) break;
          const nsq = nr * COLS + nc;
          if (isLake(nsq)) break;
          const target = state.board[nsq];
          if (target) {
            if (target.side !== s) {
              if (!isTwoSquareForbidden(state, s, p.id, sq, nsq)) {
                moves.push({ from: sq, to: nsq, isAttack: true, dist: step });
              }
            }
            break; // Cannot jump over any piece
          } else {
            if (!isTwoSquareForbidden(state, s, p.id, sq, nsq)) {
              moves.push({ from: sq, to: nsq, isAttack: false, dist: step });
            }
          }
        }
      }
    }
    return moves;
  }

  function isLegalMove(state, from, to, side) {
    const s = side || state.turn;
    if (state.phase !== 'playing' || state.winner !== null) return false;
    const p = state.board[from];
    if (!p || p.side !== s || !isMovableRank(p.rank)) return false;
    if (to < 0 || to >= BOARD_SIZE || from === to || isLake(to)) return false;
    const r1 = Math.floor(from / COLS), c1 = from % COLS;
    const r2 = Math.floor(to / COLS), c2 = to % COLS;
    if (r1 !== r2 && c1 !== c2) return false;
    const dist = Math.abs(r2 - r1) + Math.abs(c2 - c1);
    if (dist > 1 && p.rank !== '2') return false;
    const dr = Math.sign(r2 - r1);
    const dc = Math.sign(c2 - c1);
    for (let step = 1; step < dist; step++) {
      const msq = (r1 + dr * step) * COLS + (c1 + dc * step);
      if (isLake(msq) || state.board[msq] !== null) return false;
    }
    const target = state.board[to];
    if (target && target.side === s) return false;
    if (isTwoSquareForbidden(state, s, p.id, from, to)) return false;
    return true;
  }

  function applyMove(state, from, to, opts) {
    const options = opts || {};
    if (!isLegalMove(state, from, to, state.turn)) {
      throw new Error('Illegal move: ' + from + ' -> ' + to);
    }
    const side = state.turn;
    const att = state.board[from];
    const def = state.board[to];
    const r1 = Math.floor(from / COLS), c1 = from % COLS;
    const r2 = Math.floor(to / COLS), c2 = to % COLS;
    const dist = Math.abs(r2 - r1) + Math.abs(c2 - c1);

    const record = {
      ply: state.history.length + 1,
      side,
      from,
      to,
      dist,
      pieceId: att.id,
      attRank: att.rank,
      attPrevRevealed: att.revealed,
      attPrevMoved: att.moved,
      defPiece: def ? clonePiece(def) : null,
      defRank: def ? def.rank : null,
      outcome: null, // null | 'win' | 'loss' | 'draw'
      prevNoCombatPlies: state.noCombatPlies,
      prevShuttle: state.shuttle[side].map(s => ({ ...s })),
      prevWinner: state.winner,
      prevWinReason: state.winReason,
      prevPhase: state.phase
    };

    att.moved = true;
    if (dist > 1) att.revealed = true;

    if (!def) {
      state.board[to] = att;
      state.board[from] = null;
      state.noCombatPlies++;
    } else {
      const outcome = resolveCombat(att.rank, def.rank);
      record.outcome = outcome;
      state.noCombatPlies = 0;
      if (outcome === 'win') {
        att.revealed = true;
        state.board[to] = att;
        state.board[from] = null;
        if (def.rank === 'F') {
          state.winner = side;
          state.winReason = 'flag';
          state.phase = 'over';
        }
      } else if (outcome === 'loss') {
        def.revealed = true;
        state.board[from] = null;
      } else {
        // draw: both removed
        state.board[from] = null;
        state.board[to] = null;
      }
    }

    // Update shuttle history for side
    const sh = state.shuttle[side];
    sh.push({ pieceId: att.id, from, to });
    if (sh.length > 4) sh.shift();

    state.history.push(record);
    if (!options.keepRedo) state.redoStack = [];

    if (state.phase !== 'over') {
      state.turn = otherSide(side);
      if (state.noCombatPlies >= 200) {
        state.phase = 'over';
        state.winner = 'D';
        state.winReason = 'draw_limit';
      } else if (generateLegalMoves(state, state.turn).length === 0) {
        state.phase = 'over';
        state.winner = side;
        state.winReason = 'no_moves';
      }
    }

    return record;
  }

  function undoMove(state) {
    if (state.history.length === 0) return null;
    const rec = state.history.pop();
    state.phase = rec.prevPhase;
    state.turn = rec.side;
    state.winner = rec.prevWinner;
    state.winReason = rec.prevWinReason;
    state.noCombatPlies = rec.prevNoCombatPlies;
    state.shuttle[rec.side] = rec.prevShuttle.map(s => ({ ...s }));

    // Reconstruct attacker
    let att = null;
    if (!rec.outcome || rec.outcome === 'win') {
      att = state.board[rec.to];
      att.revealed = rec.attPrevRevealed;
      att.moved = rec.attPrevMoved;
    } else {
      att = {
        id: rec.pieceId,
        side: rec.side,
        rank: rec.attRank,
        revealed: rec.attPrevRevealed,
        moved: rec.attPrevMoved,
        originSq: rec.from
      };
    }
    state.board[rec.from] = att;
    state.board[rec.to] = rec.defPiece ? clonePiece(rec.defPiece) : null;

    state.redoStack.push(rec);
    return rec;
  }

  function redoMove(state) {
    if (state.redoStack.length === 0) return null;
    const rec = state.redoStack.pop();
    return applyMove(state, rec.from, rec.to, { keepRedo: true });
  }

  function getStateAtPly(state, targetPly) {
    const s = cloneState(state);
    while (s.history.length > targetPly) undoMove(s);
    while (s.history.length < targetPly && s.redoStack.length > 0) redoMove(s);
    return s;
  }

  // ---- Privacy-Safe Sanitization (Zero-Leak for Players & Spectators) ----
  function sanitizeStateForViewer(state, viewerSide) {
    const omniscient = viewerSide === 'omniscient' || state.phase === 'over';
    const board = state.board.map(p => {
      if (!p) return null;
      const visible = omniscient || p.side === viewerSide || p.revealed;
      return {
        id: p.id,
        side: p.side,
        rank: visible ? p.rank : null,
        revealed: !!p.revealed,
        moved: !!p.moved
      };
    });
    const history = state.history.map(h => {
      const showAtt = omniscient || h.side === viewerSide || h.outcome !== null || h.dist > 1;
      return {
        ply: h.ply,
        side: h.side,
        from: h.from,
        to: h.to,
        dist: h.dist,
        attRank: showAtt ? h.attRank : null,
        defRank: h.outcome !== null ? h.defRank : null,
        outcome: h.outcome
      };
    });
    return {
      variant: state.variant,
      phase: state.phase,
      turn: state.turn,
      board,
      history,
      redoStack: [],
      winner: state.winner,
      winReason: state.winReason,
      noCombatPlies: state.noCombatPlies,
      shuttle: state.shuttle ? {
        R: state.shuttle.R.map(s => ({ ...s })),
        B: state.shuttle.B.map(s => ({ ...s }))
      } : { R: [], B: [] },
      initialBoard: null,
      nextId: state.nextId || 1
    };
  }

  // ---- Remaining Unknown Piece Counts (Strictly Public Info) ----
  function getPublicPieceCounts(state, targetSide) {
    const v = VARIANTS[state.variant] || VARIANTS.standard;
    const remainingTotal = { ...v.counts };
    const remainingUnrevealed = { ...v.counts };
    // Subtract captured pieces of targetSide from history
    for (const h of state.history) {
      if (!h.outcome) continue;
      if (h.side === targetSide && (h.outcome === 'loss' || h.outcome === 'draw')) {
        remainingTotal[h.attRank] = Math.max(0, (remainingTotal[h.attRank] || 0) - 1);
        remainingUnrevealed[h.attRank] = Math.max(0, (remainingUnrevealed[h.attRank] || 0) - 1);
      } else if (h.side !== targetSide && (h.outcome === 'win' || h.outcome === 'draw')) {
        remainingTotal[h.defRank] = Math.max(0, (remainingTotal[h.defRank] || 0) - 1);
        remainingUnrevealed[h.defRank] = Math.max(0, (remainingUnrevealed[h.defRank] || 0) - 1);
      }
    }
    // Subtract currently alive & revealed pieces of targetSide
    let unrevealedOnBoard = 0;
    for (let sq = 0; sq < BOARD_SIZE; sq++) {
      const p = state.board[sq];
      if (p && p.side === targetSide) {
        if (p.revealed && p.rank) {
          remainingUnrevealed[p.rank] = Math.max(0, (remainingUnrevealed[p.rank] || 0) - 1);
        } else {
          unrevealedOnBoard++;
        }
      }
    }
    return { remainingTotal, remainingUnrevealed, unrevealedOnBoard };
  }

  // ---- Portable Position Code & Text Record Import/Export ----
  // Format: STG1|<variant>|<turn>|<sq>:<side><rank><flags>,...
  // flags: r (revealed), m (moved)
  function encodePosition(state, opts) {
    const viewer = (opts && opts.viewer) || 'omniscient';
    const sourceState = viewer === 'omniscient' ? state : sanitizeStateForViewer(state, viewer);
    const items = [];
    for (let sq = 0; sq < BOARD_SIZE; sq++) {
      const p = sourceState.board[sq];
      if (!p) continue;
      const rStr = p.rank || '?';
      const fl = (p.revealed ? 'r' : '') + (p.moved ? 'm' : '');
      items.push(sq + ':' + p.side + rStr + fl);
    }
    return ['STG1', sourceState.variant, sourceState.turn, items.join(',')].join('|');
  }

  function decodePosition(code) {
    if (typeof code !== 'string') throw new Error('Invalid position code');
    const parts = code.trim().split('|');
    if (parts.length < 4 || parts[0] !== 'STG1') throw new Error('Unknown format');
    const variant = VARIANTS[parts[1]] ? parts[1] : 'standard';
    const turn = parts[2] === BLUE ? BLUE : RED;
    const state = createEmptyState(variant);
    state.turn = turn;
    state.phase = 'playing';
    let hasHiddenUnknowns = false;
    const items = parts[3] ? parts[3].split(',').filter(Boolean) : [];
    for (const item of items) {
      const m = /^(\d{1,2}):([RB])(10|[1-9FB?])(r?)(m?)$/.exec(item.trim());
      if (!m) throw new Error('Malformed piece token: ' + item);
      const sq = Number(m[1]);
      if (sq < 0 || sq >= BOARD_SIZE || isLake(sq)) throw new Error('Invalid square: ' + sq);
      const isUnknown = m[3] === '?';
      if (isUnknown) hasHiddenUnknowns = true;
      state.board[sq] = {
        id: m[2] + state.nextId++,
        side: m[2],
        rank: isUnknown ? null : m[3],
        revealed: m[4] === 'r',
        moved: m[5] === 'm',
        originSq: sq
      };
    }
    state.hasHiddenUnknowns = hasHiddenUnknowns;
    state.initialBoard = state.board.map(clonePiece);
    if (!hasHiddenUnknowns && generateLegalMoves(state, state.turn).length === 0) {
      state.phase = 'over';
      state.winner = otherSide(state.turn);
      state.winReason = 'no_moves';
    }
    return state;
  }

  function formatMoveNotation(h) {
    const f = sqToCoord(h.from);
    const t = sqToCoord(h.to);
    if (!h.outcome) return f + '-' + t;
    const res = h.outcome === 'win' ? '>' : h.outcome === 'loss' ? '<' : '=';
    return f + 'x' + t + '(' + (h.attRank || '?') + res + (h.defRank || '?') + ')';
  }

  function exportGameText(state, opts) {
    const viewer = (opts && opts.viewer) || 'omniscient';
    const lines = [];
    lines.push('[Game "Stratego"]');
    lines.push('[Variant "' + state.variant + '"]');
    if (state.initialBoard && viewer === 'omniscient') {
      const initS = createEmptyState(state.variant);
      initS.board = state.initialBoard.map(clonePiece);
      initS.turn = RED;
      lines.push('[Setup "' + encodePosition(initS, { viewer: 'omniscient' }) + '"]');
    } else {
      lines.push('[Position "' + encodePosition(state, { viewer }) + '"]');
    }
    if (state.winner) {
      lines.push('[Result "' + (state.winner === RED ? '1-0' : state.winner === BLUE ? '0-1' : '1/2-1/2') + '"]');
    }
    lines.push('');
    const hist = viewer === 'omniscient' ? state.history : sanitizeStateForViewer(state, viewer).history;
    const moveTokens = [];
    for (let i = 0; i < hist.length; i += 2) {
      const num = Math.floor(i / 2) + 1;
      const m1 = formatMoveNotation(hist[i]);
      const m2 = hist[i + 1] ? ' ' + formatMoveNotation(hist[i + 1]) : '';
      moveTokens.push(num + '. ' + m1 + m2);
    }
    lines.push(moveTokens.join(' '));
    return lines.join('\n').trim() + '\n';
  }

  function importGameText(text) {
    if (typeof text !== 'string' || !text.trim()) throw new Error('Empty input');
    const trimmed = text.trim();
    if (trimmed.startsWith('STG1|')) {
      return decodePosition(trimmed);
    }
    const setupMatch = /\[Setup\s+"(STG1\|[^"]+)"\]/.exec(trimmed);
    const posMatch = /\[Position\s+"(STG1\|[^"]+)"\]/.exec(trimmed);
    if (!setupMatch && !posMatch) {
      const anyCode = /(STG1\|[^\s"]+)/.exec(trimmed);
      if (anyCode) return decodePosition(anyCode[1]);
      throw new Error('No Stratego position or setup found');
    }
    const state = decodePosition(setupMatch ? setupMatch[1] : posMatch[1]);
    if (setupMatch) {
      const body = trimmed.replace(/\[[^\]]*\]/g, ' ');
      const moveRe = /([A-Ja-j](?:10|[1-9]))[-x×]([A-Ja-j](?:10|[1-9]))/g;
      let m;
      while ((m = moveRe.exec(body)) !== null) {
        const from = coordToSq(m[1]);
        const to = coordToSq(m[2]);
        if (state.phase === 'playing' && isLegalMove(state, from, to, state.turn)) {
          applyMove(state, from, to);
        } else {
          break;
        }
      }
    }
    return state;
  }

  // ---- Board Symmetry Helper (180-degree rotation / color flip) ----
  function flipState180(state) {
    const s = createEmptyState(state.variant);
    s.phase = state.phase;
    s.turn = otherSide(state.turn);
    s.winner = state.winner === RED ? BLUE : state.winner === BLUE ? RED : state.winner;
    s.winReason = state.winReason;
    s.noCombatPlies = state.noCombatPlies;
    for (let sq = 0; sq < BOARD_SIZE; sq++) {
      const p = state.board[sq];
      if (!p) continue;
      const nsq = 99 - sq;
      s.board[nsq] = {
        id: otherSide(p.side) + p.id.slice(1),
        side: otherSide(p.side),
        rank: p.rank,
        revealed: p.revealed,
        moved: p.moved,
        originSq: 99 - p.originSq
      };
    }
    s.initialBoard = s.board.map(clonePiece);
    return s;
  }

  return {
    ROWS, COLS, BOARD_SIZE, RED, BLUE, FILES, LAKE_SQUARES,
    RANKS, RANK_STRENGTH, VARIANTS, STANDARD_TEMPLATES, QUICK_TEMPLATES,
    otherSide, isLake, rcToSq, sqToRC, sqToCoord, coordToSq,
    isSetupZone, isMovableRank, resolveCombat,
    sha256Hex, randomNonceHex, deriveSquareNonce, computeSquareCommit,
    validateSetupList, buildSetupCommitment, verifySquareReveal, verifyFullSetup,
    createRng, templateToSetup, generateSmartRandomSetup, generatePureRandomSetup,
    createEmptyState, cloneState, applySetupToState, startMatch, createQuickStartState,
    generateLegalMoves, isLegalMove, applyMove, undoMove, redoMove, getStateAtPly,
    sanitizeStateForViewer, getPublicPieceCounts,
    encodePosition, decodePosition, formatMoveNotation, exportGameText, importGameText,
    flipState180
  };
}));
