'use strict';

(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory(require('./engine.js'));
  } else {
    root.StrategoAI = factory(root.StrategoEngine);
  }
}(typeof globalThis !== 'undefined' ? globalThis : this, function (Engine) {
  const {
    ROWS, COLS, BOARD_SIZE, RED, BLUE, RANKS,
    otherSide, isLake, resolveCombat, isMovableRank,
    generateLegalMoves, sanitizeStateForViewer, getPublicPieceCounts,
    createRng, cloneState
  } = Engine;

  const BASE_VALUE = Object.freeze({
    F: 12000,
    '10': 960,
    '9': 760,
    '8': 560,
    '7': 420,
    '6': 310,
    '5': 230,
    '4': 170,
    '3': 380,
    '2': 160,
    '1': 390,
    B: 280
  });

  // Clean skill stratification: each tier adds real Stratego capability
  const LEVEL_CONFIG = Object.freeze({
    1: { deterministic: false, depth: 1, rootLimit: 10, innerLimit: 6,  maxNodes: 80,    temp: 260, topK: 12, blunderRate: 0.45, combatNoise: 250, ignoreCombat: true,  ignoreHiddenEV: true,  tacticalReflex: false, useMovedFilter: false, useHistoryInfer: false, beliefIters: 0, riskScale: 0.40, recaptureW: 0.0,  coordW: 0.0,  chaseW: 0.0,  fortressW: 0.0, flagDefW: 0.0, gmEndgame: false },
    2: { deterministic: false, depth: 1, rootLimit: 10, innerLimit: 6,  maxNodes: 150,   temp: 130, topK: 6,  blunderRate: 0.22, combatNoise: 120, ignoreCombat: false, ignoreHiddenEV: true,  tacticalReflex: false, useMovedFilter: false, useHistoryInfer: false, beliefIters: 0, riskScale: 0.65, recaptureW: 0.0,  coordW: 0.0,  chaseW: 0.0,  fortressW: 0.0, flagDefW: 0.0, gmEndgame: false },
    3: { deterministic: false, depth: 1, rootLimit: 10, innerLimit: 6,  maxNodes: 260,   temp: 60,  topK: 4,  blunderRate: 0.12, combatNoise: 45,  ignoreCombat: false, ignoreHiddenEV: false, tacticalReflex: true,  useMovedFilter: false, useHistoryInfer: false, beliefIters: 0, riskScale: 0.78, recaptureW: 0.0,  coordW: 0.0,  chaseW: 0.0,  fortressW: 0.0, flagDefW: 0.0, gmEndgame: false },
    4: { deterministic: true,  depth: 1, rootLimit: 12, innerLimit: 8,  maxNodes: 600,   temp: 0,   topK: 1,  blunderRate: 0.0,  combatNoise: 0,   ignoreCombat: false, ignoreHiddenEV: false, tacticalReflex: true,  useMovedFilter: false, useHistoryInfer: false, beliefIters: 0, riskScale: 0.82, recaptureW: 0.25, coordW: 0.0,  chaseW: 0.0,  fortressW: 0.0, flagDefW: 0.0, gmEndgame: false },
    5: { deterministic: true,  depth: 1, rootLimit: 14, innerLimit: 8,  maxNodes: 1000,  temp: 0,   topK: 1,  blunderRate: 0.0,  combatNoise: 0,   ignoreCombat: false, ignoreHiddenEV: false, tacticalReflex: true,  useMovedFilter: true,  useHistoryInfer: false, beliefIters: 2, riskScale: 0.88, recaptureW: 0.55, coordW: 0.0,  chaseW: 0.0,  fortressW: 0.0, flagDefW: 0.0, gmEndgame: false },
    6: { deterministic: true,  depth: 3, rootLimit: 18, innerLimit: 10, maxNodes: 28000, temp: 0,   topK: 1,  blunderRate: 0.0,  combatNoise: 0,   ignoreCombat: false, ignoreHiddenEV: false, tacticalReflex: true,  useMovedFilter: true,  useHistoryInfer: true,  beliefIters: 4, riskScale: 0.96, recaptureW: 1.05, coordW: 1.25, chaseW: 1.35, fortressW: 1.35, flagDefW: 1.6, gmEndgame: true  }
  });

  const OPP_SCORE_BONUS = Object.freeze({
    1: 980,
    2: 600,
    3: 340,
    4: 160,
    5: 65,
    6: 0
  });

  const DIRS = [[-1, 0], [1, 0], [0, -1], [0, 1]];

  function dynamicPieceValue(rank, ownCounts, oppCounts) {
    let v = BASE_VALUE[rank] || 100;
    if (rank === '1') {
      v = (oppCounts['10'] || 0) > 0 ? 440 : 70;
    } else if (rank === '3') {
      const oppBombs = oppCounts.B || 0;
      const myMiners = ownCounts['3'] || 1;
      if (oppBombs > 0) v = myMiners <= 1 ? 680 : myMiners === 2 ? 490 : 380;
      else v = 135;
    } else if (rank === '10') {
      if ((oppCounts['1'] || 0) === 0) v = 1220;
    } else if (rank === '9') {
      if ((oppCounts['10'] || 0) === 0) v = 940;
    }
    return v;
  }

  function hashPublicView(viewState) {
    let h = 2166136261 >>> 0;
    const mix = x => { h ^= (x & 0xff); h = Math.imul(h, 16777619) >>> 0; };
    mix(viewState.turn === RED ? 1 : 2);
    mix(viewState.history ? viewState.history.length : 0);
    for (let sq = 0; sq < BOARD_SIZE; sq++) {
      const p = viewState.board[sq];
      if (!p) continue;
      mix(sq);
      mix(p.side === RED ? 1 : 2);
      mix(p.rank ? p.rank.charCodeAt(0) : 63);
      mix((p.moved ? 2 : 0) | (p.revealed ? 1 : 0));
    }
    return h >>> 0;
  }

  // ---- Bayesian Hidden-Piece Belief Tracker (Sinkhorn Iterative Fitting + Move-History Inference) ----
  function computeBeliefs(viewState, oppSide, iters, useMovedFilter, useHistoryInfer) {
    const movedFilter = useMovedFilter !== false;
    const histInfer = useHistoryInfer !== false;
    const pub = getPublicPieceCounts(viewState, oppSide);
    const rem = pub.remainingUnrevealed;
    const hiddenSqs = [];
    const beliefs = new Map();

    for (let sq = 0; sq < BOARD_SIZE; sq++) {
      const p = viewState.board[sq];
      if (!p || p.side !== oppSide) continue;
      if (p.revealed && p.rank) {
        const exact = {};
        for (const r of RANKS) exact[r] = r === p.rank ? 1 : 0;
        beliefs.set(sq, exact);
      } else {
        hiddenSqs.push({ sq, moved: !!p.moved });
      }
    }

    if (hiddenSqs.length === 0) return { beliefs, rem, hiddenSqs };

    const matrix = [];
    for (const item of hiddenSqs) {
      const r = Math.floor(item.sq / COLS);
      const c = item.sq % COLS;
      const depth = oppSide === BLUE ? r : (9 - r);

      let adjUnmoved = 0;
      let adjEdges = 0;
      for (let d = 0; d < 4; d++) {
        const nr = r + DIRS[d][0], nc = c + DIRS[d][1];
        if (nr < 0 || nr >= ROWS || nc < 0 || nc >= COLS) adjEdges++;
        else {
          const np = viewState.board[nr * COLS + nc];
          if (np && np.side === oppSide && !np.moved) adjUnmoved++;
        }
      }

      const row = {};
      let rowSum = 0;
      for (const rank of RANKS) {
        const count = rem[rank] || 0;
        if (count <= 0 || (movedFilter && item.moved && !isMovableRank(rank))) {
          row[rank] = 0;
          continue;
        }
        let w = count;
        if (movedFilter && !item.moved) {
          if (rank === 'F') {
            if (depth === 0) w *= 4.8 + adjUnmoved * 1.6 + adjEdges * 0.9;
            else if (depth === 1) w *= 1.1 + adjUnmoved * 0.4;
            else w *= 0.08;
          } else if (rank === 'B') {
            if (depth === 0) w *= 2.6 + adjUnmoved * 0.6;
            else if (depth === 1) w *= 2.3 + adjUnmoved * 0.5;
            else if (depth === 2) w *= 1.0;
            else w *= 0.35;
          } else if (rank === '2') {
            w *= depth >= 3 ? 2.1 : 0.8;
          } else if (rank === '10' || rank === '9') {
            w *= depth >= 2 ? 1.4 : 0.7;
          }
        } else if (histInfer) {
          if (rank === '2') w *= 1.15;
          if (rank === '10' || rank === '9' || rank === '8') w *= depth >= 4 ? 1.45 : 1.08;
          // Behavioral inference: if this moved enemy piece sits right next to our revealed high piece, it likely beats it
          const mySide = otherSide(oppSide);
          for (let d = 0; d < 4; d++) {
            const nr = r + DIRS[d][0], nc = c + DIRS[d][1];
            if (nr < 0 || nr >= ROWS || nc < 0 || nc >= COLS) continue;
            const mp = viewState.board[nr * COLS + nc];
            if (mp && mp.side === mySide && mp.revealed && isMovableRank(mp.rank)) {
              const res = resolveCombat(rank, mp.rank);
              if (res === 'win') w *= 1.55;
              else if (res === 'loss') w *= 0.65;
            }
          }
        }
        row[rank] = w;
        rowSum += w;
      }
      if (rowSum <= 0) {
        for (const rank of RANKS) {
          row[rank] = (item.moved && !isMovableRank(rank)) ? 0 : 1;
          rowSum += row[rank];
        }
      }
      for (const rank of RANKS) row[rank] /= (rowSum || 1);
      matrix.push(row);
    }

    const passes = iters || 0;
    for (let it = 0; it < passes; it++) {
      for (const rank of RANKS) {
        const target = rem[rank] || 0;
        if (target <= 0) continue;
        let colSum = 0;
        for (let i = 0; i < matrix.length; i++) colSum += matrix[i][rank];
        if (colSum > 1e-6) {
          const f = target / colSum;
          for (let i = 0; i < matrix.length; i++) matrix[i][rank] *= f;
        }
      }
      for (let i = 0; i < matrix.length; i++) {
        let rowSum = 0;
        for (const rank of RANKS) rowSum += matrix[i][rank];
        if (rowSum > 1e-6) {
          for (const rank of RANKS) matrix[i][rank] /= rowSum;
        }
      }
    }

    for (let i = 0; i < hiddenSqs.length; i++) {
      beliefs.set(hiddenSqs[i].sq, matrix[i]);
    }
    return { beliefs, rem, hiddenSqs };
  }

  // ---- Combat Probability & Expected Value ----
  function combatDistribution(attRank, defDist, ownCounts, oppCounts, riskScale) {
    const attVal = dynamicPieceValue(attRank, ownCounts, oppCounts);
    let pWin = 0, pLoss = 0, pDraw = 0, pFlag = 0, ev = 0;
    for (let i = 0; i < RANKS.length; i++) {
      const r = RANKS[i];
      const prob = defDist[r];
      if (!prob || prob < 1e-5) continue;
      const defVal = dynamicPieceValue(r, oppCounts, ownCounts);
      const out = resolveCombat(attRank, r);
      if (out === 'win') {
        pWin += prob;
        if (r === 'F') {
          pFlag += prob;
          // Only give instant-win +60000 when Flag is certain (revealed); speculative Flag probability uses realistic tactical weight
          ev += prob >= 0.95 ? 60000 : prob * 1400;
        } else {
          ev += prob * defVal;
          if (attRank === '3' && r === 'B') ev += prob * 200;
          if (attRank === '1' && r === '10') ev += prob * 420;
        }
      } else if (out === 'loss') {
        pLoss += prob;
        ev -= prob * attVal * riskScale;
      } else {
        pDraw += prob;
        ev += prob * ((defVal - attVal) + (attRank === '10' ? -55 : 20));
      }
    }
    return { pWin, pLoss, pDraw, pFlag, ev };
  }

  function recapturePenalty(board, sq, mySide, myRank, beliefs, ownCounts, oppCounts, riskScale) {
    const r = Math.floor(sq / COLS), c = sq % COLS;
    const myVal = dynamicPieceValue(myRank, ownCounts, oppCounts);
    let maxDanger = 0;
    for (let d = 0; d < 4; d++) {
      const nr = r + DIRS[d][0], nc = c + DIRS[d][1];
      if (nr < 0 || nr >= ROWS || nc < 0 || nc >= COLS) continue;
      const nsq = nr * COLS + nc;
      const ep = board[nsq];
      if (!ep || ep.side === mySide) continue;
      // Only treat revealed enemies at full threat; unrevealed enemies apply reduced threat so Scouts/Miners don't get paralyzed
      const threatWeight = ep.revealed ? 1.0 : (myRank === '10' || myRank === '9' || myRank === '8' || myRank === '1' ? 0.55 : 0.18);
      const dist = beliefs.get(nsq);
      if (!dist) continue;
      let killProb = 0;
      for (let i = 0; i < RANKS.length; i++) {
        const er = RANKS[i];
        if (!isMovableRank(er)) continue;
        const p = dist[er];
        if (!p || p < 1e-4) continue;
        const res = resolveCombat(er, myRank);
        if (res === 'win') killProb += p;
        else if (res === 'draw') killProb += p * 0.45;
      }
      const weighted = killProb * threatWeight;
      if (weighted > maxDanger) maxDanger = weighted;
    }
    return maxDanger * myVal * 0.72 * riskScale;
  }

  // ---- Belief-Space Static Evaluation (Strictly Zero-Leak) ----
  function evalBeliefBoard(board, beliefs, rootSide, ownCounts, oppCounts, cfg) {
    const oppSide = otherSide(rootSide);
    let score = 0;
    let myFlagSq = -1;
    let oppMarshalSq = -1;
    const myMovables = [];
    const oppRevealed = [];
    const oppUnmoved = [];
    const oppBombs = [];
    let myMovableCount = 0;
    let oppMovableEst = 0;

    for (let sq = 0; sq < BOARD_SIZE; sq++) {
      const p = board[sq];
      if (!p) continue;
      if (p.side === rootSide) {
        score += (p.rank === 'F' ? 1400 : dynamicPieceValue(p.rank, ownCounts, oppCounts));
        if (p.rank === 'F') myFlagSq = sq;
        else if (isMovableRank(p.rank)) {
          myMovableCount++;
          myMovables.push({ sq, p });
        }
        if (!p.revealed && (p.rank === '1' || p.rank === '10' || p.rank === '3')) score += 22;
      } else {
        const dist = beliefs.get(sq);
        let evVal = 240;
        let pMov = 0.8;
        if (dist) {
          evVal = 0; pMov = 0;
          for (let i = 0; i < RANKS.length; i++) {
            const r = RANKS[i], pr = dist[r];
            if (!pr) continue;
            // Never inflate unrevealed enemy piece value with 12000 Flag constant!
            const rv = (r === 'F' && !p.revealed) ? 1400 : dynamicPieceValue(r, oppCounts, ownCounts);
            evVal += pr * rv;
            if (isMovableRank(r)) pMov += pr;
          }
        }
        score -= evVal;
        oppMovableEst += pMov;
        if (p.revealed && p.rank) {
          oppRevealed.push({ sq, p });
          if (p.rank === '10') oppMarshalSq = sq;
          if (p.rank === 'B') oppBombs.push(sq);
        } else if (!p.moved) {
          oppUnmoved.push({ sq, dist });
        }
      }
    }

    if (myMovableCount === 0) return -45000;
    if (oppMovableEst < 0.05) return 45000;

    const myFlagR = myFlagSq >= 0 ? Math.floor(myFlagSq / COLS) : (rootSide === RED ? 9 : 0);
    const myFlagC = myFlagSq >= 0 ? (myFlagSq % COLS) : 4;
    const oppBackR = oppSide === BLUE ? 0 : 9;

    // Positional & strategic evaluation
    for (let i = 0; i < myMovables.length; i++) {
      const { sq, p } = myMovables[i];
      const r = Math.floor(sq / COLS), c = sq % COLS;
      const distBack = Math.abs(r - oppBackR);
      score += (9 - distBack) * (p.rank === '3' ? 7 : p.rank === '2' ? 5 : 9);

      // Immediate danger penalty
      if (cfg.recaptureW > 0) {
        score -= recapturePenalty(board, sq, rootSide, p.rank, beliefs, ownCounts, oppCounts, cfg.riskScale) * 0.45 * cfg.recaptureW;
      }

      // Dominant piece hunting: chase revealed weaker enemy pieces!
      if (cfg.chaseW > 0 && oppRevealed.length > 0) {
        let bestHunt = 0;
        for (let j = 0; j < oppRevealed.length; j++) {
          const ep = oppRevealed[j];
          if (resolveCombat(p.rank, ep.p.rank) === 'win') {
            const d = Math.abs(r - Math.floor(ep.sq / COLS)) + Math.abs(c - (ep.sq % COLS));
            const targetW = ep.p.rank === 'F' ? 200 : ep.p.rank === '10' ? 90 : ep.p.rank === 'B' ? 70 : 45;
            const h = Math.max(0, 12 - d) * (targetW / 4);
            if (h > bestHunt) bestHunt = h;
          }
        }
        score += bestHunt * cfg.chaseW;
      }

      // Spy shadows revealed Marshal
      if (cfg.coordW > 0 && p.rank === '1' && oppMarshalSq >= 0) {
        const d = Math.abs(r - Math.floor(oppMarshalSq / COLS)) + Math.abs(c - (oppMarshalSq % COLS));
        score += (d === 2 ? 120 : Math.max(0, 12 - d) * 14) * cfg.coordW;
      }

      // Miner approaches revealed bombs or suspected fortress
      if (cfg.fortressW > 0 && p.rank === '3') {
        if (oppBombs.length > 0) {
          let bestD = 20;
          for (const bsq of oppBombs) {
            const d = Math.abs(r - Math.floor(bsq / COLS)) + Math.abs(c - (bsq % COLS));
            if (d < bestD) bestD = d;
          }
          score += Math.max(0, 14 - bestD) * 16 * cfg.fortressW;
        } else if (oppUnmoved.length > 0) {
          let bestF = 0;
          for (const u of oppUnmoved) {
            const pF = u.dist ? (u.dist.F || 0) + (u.dist.B || 0) * 0.5 : 0.1;
            const d = Math.abs(r - Math.floor(u.sq / COLS)) + Math.abs(c - (u.sq % COLS));
            const g = Math.max(0, 12 - d) * pF * 35;
            if (g > bestF) bestF = g;
          }
          score += bestF * cfg.fortressW;
        }
      }
    }

    // Emergency Flag Defense Interception: penalize enemy infiltrators near our Flag and reward interceptors
    const infiltrators = [];
    for (let sq = 0; sq < BOARD_SIZE; sq++) {
      const p = board[sq];
      if (!p || p.side !== oppSide || !p.moved) continue;
      const d = Math.abs(Math.floor(sq / COLS) - myFlagR) + Math.abs((sq % COLS) - myFlagC);
      if (d === 1) { score -= 18000 * (cfg.flagDefW || 0.2); infiltrators.push({ sq, d }); }
      else if (d === 2) { score -= 950 * (cfg.flagDefW || 0.2); infiltrators.push({ sq, d }); }
      else if (d <= 4) { score -= (5 - d) * 140 * (cfg.flagDefW || 0.2); infiltrators.push({ sq, d }); }
    }
    if (cfg.flagDefW > 0 && infiltrators.length > 0) {
      for (let i = 0; i < myMovables.length; i++) {
        const { sq, p } = myMovables[i];
        const r = Math.floor(sq / COLS), c = sq % COLS;
        for (const inf of infiltrators) {
          const id = Math.abs(r - Math.floor(inf.sq / COLS)) + Math.abs(c - (inf.sq % COLS));
          const rankBonus = (p.rank === '10' || p.rank === '9' || p.rank === '8' || p.rank === '7') ? 1.4 : 0.9;
          score += Math.max(0, 10 - id) * 28 * rankBonus * cfg.flagDefW;
        }
      }
    }

    return score;
  }

  // ---- Belief-Space Move Generator (for Search Nodes) ----
  function generateSearchMoves(board, side, beliefs, isOpp) {
    const moves = [];
    for (let sq = 0; sq < BOARD_SIZE; sq++) {
      const p = board[sq];
      if (!p || p.side !== side) continue;
      let canMove = true;
      let isScout = false;
      if (!isOpp) {
        canMove = isMovableRank(p.rank);
        isScout = p.rank === '2';
      } else if (p.revealed && p.rank) {
        canMove = isMovableRank(p.rank);
        isScout = p.rank === '2';
      } else {
        const dist = beliefs.get(sq);
        if (dist) {
          const pImmov = (dist.F || 0) + (dist.B || 0);
          if (pImmov > 0.85) canMove = false;
          isScout = (dist['2'] || 0) > 0.45;
        }
      }
      if (!canMove) continue;
      const r = Math.floor(sq / COLS), c = sq % COLS;
      const maxSteps = isScout ? 9 : 1;
      for (let d = 0; d < 4; d++) {
        const dr = DIRS[d][0], dc = DIRS[d][1];
        for (let step = 1; step <= maxSteps; step++) {
          const nr = r + dr * step, nc = c + dc * step;
          if (nr < 0 || nr >= ROWS || nc < 0 || nc >= COLS) break;
          const nsq = nr * COLS + nc;
          if (isLake(nsq)) break;
          const t = board[nsq];
          if (t) {
            if (t.side !== side) moves.push({ from: sq, to: nsq, isAttack: true, dist: step });
            break;
          } else {
            moves.push({ from: sq, to: nsq, isAttack: false, dist: step });
          }
        }
      }
    }
    return moves;
  }

  // ---- True Belief-Space Expecti-Alpha-Beta Search (L5 & L6) ----
  function beliefSearch(board, beliefs, depth, alpha, beta, maximizing, rootSide, ownCounts, oppCounts, cfg, budget) {
    budget.nodes++;
    if (depth <= 0 || budget.nodes >= budget.maxNodes) {
      return evalBeliefBoard(board, beliefs, rootSide, ownCounts, oppCounts, cfg);
    }

    const oppSide = otherSide(rootSide);
    const turnSide = maximizing ? rootSide : oppSide;
    const moves = generateSearchMoves(board, turnSide, beliefs, !maximizing);
    if (moves.length === 0) return maximizing ? -45000 : 45000;

    // Order moves: attacks & forward advances first
    moves.sort((a, b) => {
      const wa = (a.isAttack ? 1000 : 0) + (maximizing ? (Math.floor(a.from / COLS) - Math.floor(a.to / COLS)) : (Math.floor(a.to / COLS) - Math.floor(a.from / COLS))) * (rootSide === RED ? 10 : -10);
      const wb = (b.isAttack ? 1000 : 0) + (maximizing ? (Math.floor(b.from / COLS) - Math.floor(b.to / COLS)) : (Math.floor(b.to / COLS) - Math.floor(b.from / COLS))) * (rootSide === RED ? 10 : -10);
      return wb - wa;
    });

    const limit = depth >= 2 ? Math.min(moves.length, cfg.innerLimit || 10) : Math.min(moves.length, Math.max(6, (cfg.innerLimit || 10) - 2));

    if (maximizing) {
      let best = -Infinity;
      for (let i = 0; i < limit; i++) {
        const m = moves[i];
        const att = board[m.from];
        const def = board[m.to];
        let val;

        if (!def) {
          board[m.to] = att;
          board[m.from] = null;
          val = beliefSearch(board, beliefs, depth - 1, alpha, beta, false, rootSide, ownCounts, oppCounts, cfg, budget);
          board[m.from] = att;
          board[m.to] = null;
        } else {
          const defDist = beliefs.get(m.to);
          const cd = defDist ? combatDistribution(att.rank, defDist, ownCounts, oppCounts, cfg.riskScale) : { pWin: 0.5, pLoss: 0.5, pDraw: 0, pFlag: 0, ev: 0 };
          if (cd.pFlag > 0.95) {
            val = 50000 + depth * 100;
          } else {
            // Expected continuation over win/loss/draw outcomes (strictly normalized)
            let expVal = 0, wSum = 0;
            if (cd.pWin > 0.04) {
              const savedDefBelief = beliefs.get(m.to);
              beliefs.delete(m.to);
              board[m.to] = att;
              board[m.from] = null;
              const vWin = beliefSearch(board, beliefs, depth - 1, alpha, beta, false, rootSide, ownCounts, oppCounts, cfg, budget);
              board[m.from] = att;
              board[m.to] = def;
              if (savedDefBelief) beliefs.set(m.to, savedDefBelief);
              expVal += cd.pWin * (vWin + (cd.pFlag >= 0.95 ? 40000 : (cd.pFlag / cd.pWin) * 1400));
              wSum += cd.pWin;
            }
            if (cd.pLoss > 0.04) {
              board[m.from] = null;
              const vLoss = beliefSearch(board, beliefs, depth - 1, alpha, beta, false, rootSide, ownCounts, oppCounts, cfg, budget);
              board[m.from] = att;
              expVal += cd.pLoss * vLoss;
              wSum += cd.pLoss;
            }
            if (cd.pDraw > 0.04) {
              const savedDefBelief = beliefs.get(m.to);
              beliefs.delete(m.to);
              board[m.from] = null;
              board[m.to] = null;
              const vDraw = beliefSearch(board, beliefs, depth - 1, alpha, beta, false, rootSide, ownCounts, oppCounts, cfg, budget);
              board[m.from] = att;
              board[m.to] = def;
              if (savedDefBelief) beliefs.set(m.to, savedDefBelief);
              expVal += cd.pDraw * vDraw;
              wSum += cd.pDraw;
            }
            val = wSum > 0 ? (expVal / wSum) : evalBeliefBoard(board, beliefs, rootSide, ownCounts, oppCounts, cfg);
            if (!def.revealed && att.rank === '2') val += 45;
            if (!def.revealed && (att.rank === '10' || att.rank === '9')) val -= 40 * cfg.riskScale;
          }
        }
        if (val > best) best = val;
        if (val > alpha) alpha = val;
        if (beta <= alpha || budget.nodes >= budget.maxNodes) break;
      }
      return best;
    } else {
      // Minimizing: opponent's turn
      let best = Infinity;
      for (let i = 0; i < limit; i++) {
        const m = moves[i];
        const att = board[m.from];
        const def = board[m.to];
        const attDist = beliefs.get(m.from);
        let val;

        if (!def) {
          board[m.to] = att;
          board[m.from] = null;
          if (attDist) { beliefs.set(m.to, attDist); beliefs.delete(m.from); }
          val = beliefSearch(board, beliefs, depth - 1, alpha, beta, true, rootSide, ownCounts, oppCounts, cfg, budget);
          board[m.from] = att;
          board[m.to] = null;
          if (attDist) { beliefs.set(m.from, attDist); beliefs.delete(m.to); }
        } else {
          // Opponent attacks our piece def
          let pOppWin = 0, pOppLoss = 0, pDraw = 0;
          if (attDist) {
            for (let k = 0; k < RANKS.length; k++) {
              const er = RANKS[k], pr = attDist[er];
              if (!pr || !isMovableRank(er)) continue;
              const res = resolveCombat(er, def.rank);
              if (res === 'win') pOppWin += pr;
              else if (res === 'loss') pOppLoss += pr;
              else pDraw += pr;
            }
            const tot = pOppWin + pOppLoss + pDraw;
            if (tot > 1e-6) { pOppWin /= tot; pOppLoss /= tot; pDraw /= tot; }
          } else { pOppWin = 0.5; pOppLoss = 0.5; }

          if (def.rank === 'F') {
            val = -50000 - depth * 100;
          } else {
            let expVal = 0;
            if (pOppWin > 0.05) {
              board[m.to] = att;
              board[m.from] = null;
              if (attDist) { beliefs.set(m.to, attDist); beliefs.delete(m.from); }
              const vW = beliefSearch(board, beliefs, depth - 1, alpha, beta, true, rootSide, ownCounts, oppCounts, cfg, budget);
              board[m.from] = att;
              board[m.to] = def;
              if (attDist) { beliefs.set(m.from, attDist); beliefs.delete(m.to); }
              expVal += pOppWin * vW;
            }
            if (pOppLoss > 0.05) {
              board[m.from] = null;
              if (attDist) beliefs.delete(m.from);
              const vL = beliefSearch(board, beliefs, depth - 1, alpha, beta, true, rootSide, ownCounts, oppCounts, cfg, budget);
              board[m.from] = att;
              if (attDist) beliefs.set(m.from, attDist);
              expVal += pOppLoss * vL;
            }
            if (pDraw > 0.05) {
              board[m.from] = null;
              board[m.to] = null;
              if (attDist) beliefs.delete(m.from);
              const vD = beliefSearch(board, beliefs, depth - 1, alpha, beta, true, rootSide, ownCounts, oppCounts, cfg, budget);
              board[m.from] = att;
              board[m.to] = def;
              if (attDist) beliefs.set(m.from, attDist);
              expVal += pDraw * vD;
            }
            val = expVal;
          }
        }
        if (val < best) best = val;
        if (val < beta) beta = val;
        if (beta <= alpha || budget.nodes >= budget.maxNodes) break;
      }
      return best;
    }
  }

  // ---- Immediate 1-Ply Bayesian Move Scoring ----
  function scoreRootMovesBayesian(viewState, side, cfg, beliefs, ownCounts, oppCounts) {
    const oppSide = otherSide(side);
    const moves = generateLegalMoves(viewState, side);
    if (moves.length === 0) return [];

    let myFlagSq = -1;
    let oppMarshalSq = -1;
    const suspectedFlags = [];
    const revealedBombs = [];
    const revealedEnemies = [];

    for (let sq = 0; sq < BOARD_SIZE; sq++) {
      const p = viewState.board[sq];
      if (!p) continue;
      if (p.side === side && p.rank === 'F') myFlagSq = sq;
      if (p.side === oppSide) {
        if (p.revealed && p.rank) {
          revealedEnemies.push({ sq, p });
          if (p.rank === '10') oppMarshalSq = sq;
          if (p.rank === 'B') revealedBombs.push(sq);
        }
        const b = beliefs.get(sq);
        if (b && (b.F || 0) >= 0.10) suspectedFlags.push({ sq, prob: b.F });
      }
    }

    const flagThreatSqs = new Set();
    if (myFlagSq >= 0) {
      const fr = Math.floor(myFlagSq / COLS), fc = myFlagSq % COLS;
      for (let d = 0; d < 4; d++) {
        const nr = fr + DIRS[d][0], nc = fc + DIRS[d][1];
        if (nr >= 0 && nr < ROWS && nc >= 0 && nc < COLS) {
          const ep = viewState.board[nr * COLS + nc];
          if (ep && ep.side === oppSide) flagThreatSqs.add(nr * COLS + nc);
        }
      }
    }

    const scored = [];
    for (const m of moves) {
      const att = viewState.board[m.from];
      const def = viewState.board[m.to];
      let s = 0;

      if (def) {
        const b = beliefs.get(m.to);
        if (cfg.tacticalReflex && def.revealed && def.rank === 'F') {
          s += 100000;
        } else if (cfg.tacticalReflex && def.revealed && att.rank === '1' && def.rank === '10') {
          s += 12000;
        } else if (cfg.tacticalReflex && def.revealed && att.rank === '3' && def.rank === 'B') {
          s += 3800;
        }
        if (cfg.tacticalReflex && flagThreatSqs.has(m.to)) {
          const cdDef = b ? combatDistribution(att.rank, b, ownCounts, oppCounts, 0.5) : { ev: 0 };
          if (cdDef.ev > -450) s += 5500;
        }
        if (b) {
          if (cfg.ignoreCombat) {
            s += 40;
          } else if (cfg.ignoreHiddenEV && !def.revealed) {
            s += 35;
          } else {
            const cd = combatDistribution(att.rank, b, ownCounts, oppCounts, cfg.riskScale);
            s += cd.ev;
            if (!def.revealed) {
              if (att.rank === '2') s += 65;
              else if (att.rank === '4' || att.rank === '5') s += 25;
              else if (att.rank === '10' || att.rank === '9') {
                // GM discipline: never suicide Marshal/General into an unmoved back-row piece while Bombs exist
                if (cfg.gmEndgame && !def.moved && (oppCounts.B || 0) > 0) s -= 320;
                else s -= 50 * cfg.riskScale;
              }
            }
            // GM Berserker: when enemy Spy & Marshal are dead, our Marshal hunts every movable piece aggressively
            if (cfg.gmEndgame && att.rank === '10' && (oppCounts['1'] || 0) === 0 && (oppCounts['10'] || 0) === 0 && def.moved) {
              s += 280;
            }
            if (cfg.recaptureW > 0 && cd.pWin > 0.1) {
              s -= cd.pWin * recapturePenalty(viewState.board, m.to, side, att.rank, beliefs, ownCounts, oppCounts, cfg.riskScale) * cfg.recaptureW;
            }
          }
        }
      } else {
        const r1 = Math.floor(m.from / COLS), c1 = m.from % COLS;
        const r2 = Math.floor(m.to / COLS), c2 = m.to % COLS;
        const forward = side === RED ? (r1 - r2) : (r2 - r1);
        s += forward * 26;

        if (cfg.recaptureW > 0) {
          const beforeD = recapturePenalty(viewState.board, m.from, side, att.rank, beliefs, ownCounts, oppCounts, cfg.riskScale);
          const afterD = recapturePenalty(viewState.board, m.to, side, att.rank, beliefs, ownCounts, oppCounts, cfg.riskScale);
          s += (beforeD - afterD) * 0.90 * cfg.recaptureW;
        }

        if (cfg.chaseW > 0 && revealedEnemies.length > 0) {
          let bestGain = 0;
          for (const ep of revealedEnemies) {
            if (resolveCombat(att.rank, ep.p.rank) === 'win') {
              const er = Math.floor(ep.sq / COLS), ec = ep.sq % COLS;
              const dBefore = Math.abs(r1 - er) + Math.abs(c1 - ec);
              const dAfter = Math.abs(r2 - er) + Math.abs(c2 - ec);
              const g = (dBefore - dAfter) * (ep.p.rank === 'F' ? 240 : ep.p.rank === '10' ? 110 : 65);
              if (g > bestGain) bestGain = g;
            }
          }
          s += bestGain * cfg.chaseW;
        }

        if (cfg.fortressW > 0 && suspectedFlags.length > 0) {
          let bestGain = 0;
          for (const sf of suspectedFlags) {
            const sr = Math.floor(sf.sq / COLS), sc = sf.sq % COLS;
            const dBefore = Math.abs(r1 - sr) + Math.abs(c1 - sc);
            const dAfter = Math.abs(r2 - sr) + Math.abs(c2 - sc);
            const g = (dBefore - dAfter) * sf.prob * (att.rank === '3' ? 75 : 40);
            if (g > bestGain) bestGain = g;
          }
          s += bestGain * cfg.fortressW;
        }

        if (cfg.coordW > 0 && att.rank === '1' && oppMarshalSq >= 0) {
          const mr = Math.floor(oppMarshalSq / COLS), mc = oppMarshalSq % COLS;
          const dBefore = Math.abs(r1 - mr) + Math.abs(c1 - mc);
          const dAfter = Math.abs(r2 - mr) + Math.abs(c2 - mc);
          if (dAfter === 2) s += 135 * cfg.coordW;
          else if (dAfter < dBefore && dAfter >= 2) s += 55 * cfg.coordW;
        }

        if (cfg.coordW > 0 && att.rank === '3' && revealedBombs.length > 0) {
          let bestGain = 0;
          for (const bsq of revealedBombs) {
            const br = Math.floor(bsq / COLS), bc = bsq % COLS;
            const dBefore = Math.abs(r1 - br) + Math.abs(c1 - bc);
            const dAfter = Math.abs(r2 - br) + Math.abs(c2 - bc);
            const g = (dBefore - dAfter) * 75 * cfg.coordW;
            if (g > bestGain) bestGain = g;
          }
          s += bestGain;
        }

        if (cfg.flagDefW > 0 && myFlagSq >= 0) {
          const fr = Math.floor(myFlagSq / COLS), fc = myFlagSq % COLS;
          for (let esq = 0; esq < BOARD_SIZE; esq++) {
            const ep = viewState.board[esq];
            if (!ep || ep.side !== oppSide || !ep.moved) continue;
            const dFlag = Math.abs(Math.floor(esq / COLS) - fr) + Math.abs((esq % COLS) - fc);
            if (dFlag <= 4) {
              const dBefore = Math.abs(r1 - Math.floor(esq / COLS)) + Math.abs(c1 - (esq % COLS));
              const dAfter = Math.abs(r2 - Math.floor(esq / COLS)) + Math.abs(c2 - (esq % COLS));
              if (dAfter < dBefore) s += (5 - dFlag) * 65 * cfg.flagDefW;
            }
          }
        }

        if (m.dist > 1 && !att.revealed) s -= 15;
      }

      s += ((m.from * 101 + m.to) % 7) * 0.001;
      scored.push({ move: m, score: s });
    }

    scored.sort((a, b) => b.score - a.score);
    return scored;
  }

  // ---- Main Move Selection API ----
  function chooseMove(state, level, opts) {
    const options = opts || {};
    const lv = Math.max(1, Math.min(6, Math.round(level || 3)));
    const cfg = LEVEL_CONFIG[lv];
    const side = options.side || state.turn;
    const oppSide = otherSide(side);

    const viewState = options.omniscient ? cloneState(state) : sanitizeStateForViewer(state, side);
    if (viewState.phase !== 'playing' || viewState.turn !== side) return null;

    const ownPub = getPublicPieceCounts(viewState, side);
    const oppPub = getPublicPieceCounts(viewState, oppSide);
    const { beliefs } = computeBeliefs(viewState, oppSide, cfg.beliefIters, cfg.useMovedFilter, cfg.useHistoryInfer);

    const scored = scoreRootMovesBayesian(viewState, side, cfg, beliefs, ownPub.remainingTotal, oppPub.remainingTotal);
    if (scored.length === 0) return null;

    if (cfg.tacticalReflex && scored[0].score >= 50000) {
      return { from: scored[0].move.from, to: scored[0].move.to, score: scored[0].score, level: lv, nodes: scored.length };
    }

    let totalNodes = scored.length;

    // Multi-ply Belief-Space Expecti-Alpha-Beta for L5 & L6
    if (cfg.depth >= 2 && scored.length > 1) {
      const rootLimit = Math.min(scored.length, cfg.rootLimit || 12);
      const candidates = scored.slice(0, rootLimit);
      const board = viewState.board.map(p => (p ? { ...p } : null));
      const perMoveMax = Math.max(400, Math.floor(cfg.maxNodes / candidates.length));
      let bestSearchAlpha = -Infinity;

      for (let i = 0; i < candidates.length; i++) {
        const budget = { nodes: 0, maxNodes: perMoveMax };
        const m = candidates[i].move;
        const att = board[m.from];
        const def = board[m.to];
        let searchVal;

        if (!def) {
          board[m.to] = att;
          board[m.from] = null;
          searchVal = beliefSearch(board, beliefs, cfg.depth - 1, bestSearchAlpha, Infinity, false, side, ownPub.remainingTotal, oppPub.remainingTotal, cfg, budget);
          board[m.from] = att;
          board[m.to] = null;
        } else {
          const defDist = beliefs.get(m.to);
          const cd = defDist ? combatDistribution(att.rank, defDist, ownPub.remainingTotal, oppPub.remainingTotal, cfg.riskScale) : { pWin: 0.5, pLoss: 0.5, pDraw: 0, pFlag: 0, ev: 0 };
          let expVal = 0, wSum = 0;
          if (cd.pWin > 0.04) {
            const savedDefBelief = beliefs.get(m.to);
            beliefs.delete(m.to);
            board[m.to] = att;
            board[m.from] = null;
            const vW = beliefSearch(board, beliefs, cfg.depth - 1, -Infinity, Infinity, false, side, ownPub.remainingTotal, oppPub.remainingTotal, cfg, budget);
            board[m.from] = att;
            board[m.to] = def;
            if (savedDefBelief) beliefs.set(m.to, savedDefBelief);
            expVal += cd.pWin * (vW + (cd.pFlag >= 0.95 ? 40000 : (cd.pFlag / cd.pWin) * 1400));
            wSum += cd.pWin;
          }
          if (cd.pLoss > 0.04) {
            board[m.from] = null;
            const vL = beliefSearch(board, beliefs, cfg.depth - 1, -Infinity, Infinity, false, side, ownPub.remainingTotal, oppPub.remainingTotal, cfg, budget);
            board[m.from] = att;
            expVal += cd.pLoss * vL;
            wSum += cd.pLoss;
          }
          if (cd.pDraw > 0.04) {
            const savedDefBelief = beliefs.get(m.to);
            beliefs.delete(m.to);
            board[m.from] = null;
            board[m.to] = null;
            const vD = beliefSearch(board, beliefs, cfg.depth - 1, -Infinity, Infinity, false, side, ownPub.remainingTotal, oppPub.remainingTotal, cfg, budget);
            board[m.from] = att;
            board[m.to] = def;
            if (savedDefBelief) beliefs.set(m.to, savedDefBelief);
            expVal += cd.pDraw * vD;
            wSum += cd.pDraw;
          }
          searchVal = wSum > 0 ? (expVal / wSum) : evalBeliefBoard(board, beliefs, side, ownPub.remainingTotal, oppPub.remainingTotal, cfg);
        }

        // Blend search value with immediate tactical bonus (preserving Spy-Marshal / Miner-Bomb reflexes)
        const reflexBonus = candidates[i].score > 2500 ? candidates[i].score * 0.25 : 0;
        candidates[i].combined = searchVal + reflexBonus + candidates[i].score * 0.12;
        if (searchVal > bestSearchAlpha) bestSearchAlpha = searchVal;
        totalNodes += budget.nodes;
      }

      candidates.sort((a, b) => (b.combined ?? -Infinity) - (a.combined ?? -Infinity));
      const best = candidates[0];
      return { from: best.move.from, to: best.move.to, score: best.combined, level: lv, nodes: totalNodes };
    }

    // L1–L3: Controlled evaluation noise & inaccuracy (never overrides forced tactical reflexes on L3)
    const stateHash = hashPublicView(viewState);
    const rng = cfg.deterministic
      ? createRng(stateHash ^ (lv * 0x9e3779b9))
      : createRng(options.seed != null ? (options.seed ^ stateHash) : ((Date.now() ^ (Math.random() * 0xffffffff)) >>> 0));

    if (!cfg.deterministic && (cfg.temp > 0 || cfg.blunderRate > 0 || cfg.combatNoise > 0) && scored.length > 1) {
      if (cfg.tacticalReflex && scored[0].score > 2000 && scored[0].score - scored[1].score > 1000) {
        return { from: scored[0].move.from, to: scored[0].move.to, score: scored[0].score, level: lv, nodes: totalNodes };
      }
      if (cfg.combatNoise > 0) {
        const noisy = scored.map(item => ({
          move: item.move,
          score: item.score + (rng() - 0.5) * 2 * cfg.combatNoise
        }));
        noisy.sort((a, b) => b.score - a.score);
        if (cfg.blunderRate > 0 && rng() < cfg.blunderRate) {
          const startIdx = Math.min(noisy.length - 1, Math.max(1, Math.floor(noisy.length * 0.4)));
          const idx = startIdx + Math.floor(rng() * (noisy.length - startIdx));
          return { from: noisy[idx].move.from, to: noisy[idx].move.to, score: noisy[idx].score, level: lv, nodes: totalNodes };
        }
        return { from: noisy[0].move.from, to: noisy[0].move.to, score: noisy[0].score, level: lv, nodes: totalNodes };
      }
      let sumW = 0;
      const weights = pool.map(item => {
        const w = Math.exp(Math.max(-20, (item.score - maxS) / cfg.temp));
        sumW += w;
        return w;
      });
      let pick = rng() * sumW;
      for (let i = 0; i < pool.length; i++) {
        pick -= weights[i];
        if (pick <= 0) {
          return { from: pool[i].move.from, to: pool[i].move.to, score: pool[i].score, level: lv, nodes: totalNodes };
        }
      }
    }

    return { from: scored[0].move.from, to: scored[0].move.to, score: scored[0].score, level: lv, nodes: totalNodes };
  }

  // ---- Position Evaluation (Supports opponentLevel & Strict Zero-Leak) ----
  function evaluatePosition(state, opts) {
    const options = opts || {};
    const side = options.side || state.turn;
    const evalLevel = Math.max(4, Math.min(6, options.evalLevel || 6));
    const oppLevel = options.opponentLevel != null ? Math.max(1, Math.min(6, options.opponentLevel)) : 6;

    if (state.phase === 'over') {
      const pSide = state.winner === side ? 1 : state.winner === otherSide(side) ? 0 : 0.5;
      return {
        side,
        winProb: pSide,
        objectiveWinProb: pSide,
        score: state.winner === side ? 50000 : state.winner === otherSide(side) ? -50000 : 0,
        bestMove: null
      };
    }

    const viewState = options.omniscient ? cloneState(state) : sanitizeStateForViewer(state, side);
    const oppSide = otherSide(side);
    const ownPub = getPublicPieceCounts(viewState, side);
    const oppPub = getPublicPieceCounts(viewState, oppSide);
    const { beliefs } = computeBeliefs(viewState, oppSide, 4);

    let matDiff = 0;
    for (const r of RANKS) {
      if (r === 'F') continue;
      matDiff += (ownPub.remainingTotal[r] || 0) * dynamicPieceValue(r, ownPub.remainingTotal, oppPub.remainingTotal);
      matDiff -= (oppPub.remainingTotal[r] || 0) * dynamicPieceValue(r, oppPub.remainingTotal, ownPub.remainingTotal);
    }

    const best = chooseMove(viewState, evalLevel, { side, omniscient: !!options.omniscient });
    let rawScore = matDiff * 0.55 + (best ? Math.max(-2500, Math.min(2500, best.score * 0.35)) : 0);
    if (best && best.score >= 50000) rawScore = 50000;

    let myFlagSq = -1;
    for (let sq = 0; sq < BOARD_SIZE; sq++) {
      const p = viewState.board[sq];
      if (p && p.side === side && p.rank === 'F') { myFlagSq = sq; break; }
    }
    let urgentFlagDanger = false;
    if (myFlagSq >= 0) {
      const fr = Math.floor(myFlagSq / COLS), fc = myFlagSq % COLS;
      for (let d = 0; d < 4; d++) {
        const nr = fr + DIRS[d][0], nc = fc + DIRS[d][1];
        if (nr >= 0 && nr < ROWS && nc >= 0 && nc < COLS) {
          const ep = viewState.board[nr * COLS + nc];
          if (ep && ep.side === oppSide) urgentFlagDanger = true;
        }
      }
    }

    const objectiveWinProb = 1 / (1 + Math.exp(-rawScore / 950));
    let adjustedScore = rawScore;
    if (!urgentFlagDanger && rawScore > -1800 && rawScore < 10000) {
      adjustedScore += (OPP_SCORE_BONUS[oppLevel] || 0);
    }
    const winProb = Math.max(0.01, Math.min(0.99, 1 / (1 + Math.exp(-adjustedScore / 950))));

    return {
      side,
      winProb,
      objectiveWinProb,
      score: Math.round(rawScore),
      bestMove: best ? { from: best.from, to: best.to } : null,
      beliefs
    };
  }

  // ---- Level-Aware Opening Setup Generator ----
  function chooseSetup(side, variantId, level, rng) {
    const lv = Math.max(1, Math.min(6, Math.round(level || 3)));
    const rand = rng || Math.random;
    if (lv <= 1) {
      return Engine.generatePureRandomSetup(side, variantId, rand);
    }
    if (lv === 2) {
      // Amateur: random setup but Flag is placed in back 2 rows
      const setup = Engine.generatePureRandomSetup(side, variantId, rand);
      const backRow = side === RED ? 9 : 0;
      const flagIdx = setup.findIndex(x => x.rank === 'F');
      const backIdx = setup.findIndex(x => Math.floor(x.sq / COLS) === backRow);
      if (flagIdx >= 0 && backIdx >= 0 && flagIdx !== backIdx) {
        const tmp = setup[flagIdx].rank;
        setup[flagIdx].rank = setup[backIdx].rank;
        setup[backIdx].rank = tmp;
      }
      return setup;
    }
    if (lv === 3) {
      // Intermediate: template with wider random swaps
      const setup = Engine.generateSmartRandomSetup(side, variantId, rand);
      const mov = setup.map((x, i) => (x.rank !== 'F' && x.rank !== 'B' ? i : -1)).filter(i => i >= 0);
      for (let s = 0; s < 4 && mov.length >= 2; s++) {
        const a = mov[Math.floor(rand() * mov.length)];
        const b = mov[Math.floor(rand() * mov.length)];
        const tmp = setup[a].rank; setup[a].rank = setup[b].rank; setup[b].rank = tmp;
      }
      return setup;
    }
    // L4-L6: Grandmaster fortress / flank / deception templates
    return Engine.generateSmartRandomSetup(side, variantId, rand);
  }

  return {
    BASE_VALUE,
    LEVEL_CONFIG,
    OPP_SCORE_BONUS,
    computeBeliefs,
    chooseSetup,
    chooseMove,
    evaluatePosition
  };
}));
