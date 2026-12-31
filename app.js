'use strict';

(function () {
  const Engine = window.StrategoEngine;
  const AI = window.StrategoAI;
  const Classics = window.StrategoClassics;
  const PVP = window.StrategoPVP || null;

  const STORAGE_LANG = 'stratego:lang';
  const STORAGE_STATE = 'stratego:state:v1';
  const STORAGE_BG = 'stratego:bg:v1';
  const STATE_SCHEMA_VERSION = 1;

  // R163: Eye-care background + functional chrome palettes
  const BG_PRESETS = {
    warm: { bg: '#f4f1e8', surface: '#fbf9f4', surfaceAlt: '#ece7da', ink: '#2c2a26', muted: '#5f5a50', line: '#d5cfc0', accent: '#38574a', accentHover: '#2c453a', accentInk: '#f4f1e8', dark: false },
    parchment: { bg: '#dfd9cb', surface: '#e8e2d5', surfaceAlt: '#d5cebe', ink: '#27231e', muted: '#524b41', line: '#c4bba8', accent: '#355245', accentHover: '#294036', accentInk: '#f4f1e8', dark: false },
    sage: { bg: '#d3dfd4', surface: '#dfe9e0', surfaceAlt: '#c8d6c9', ink: '#1e2820', muted: '#465448', line: '#b4c6b6', accent: '#2c5540', accentHover: '#224232', accentInk: '#f4f1e8', dark: false },
    slate: { bg: '#d4dce3', surface: '#e0e7ed', surfaceAlt: '#c8d2dc', ink: '#1d252d', muted: '#47535f', line: '#b2beca', accent: '#2b4f6e', accentHover: '#213f58', accentInk: '#f4f1e8', dark: false },
    walnut: { bg: '#231f1b', surface: '#2e2923', surfaceAlt: '#3a332b', ink: '#f3ece0', muted: '#c2b6a3', line: '#4d443a', accent: '#7da68d', accentHover: '#6a947a', accentInk: '#141c17', dark: true },
    charcoal: { bg: '#161918', surface: '#202523', surfaceAlt: '#2a312e', ink: '#eef1ed', muted: '#b1bbb5', line: '#3b4440', accent: '#7bb396', accentHover: '#67a083', accentInk: '#111814', dark: true }
  };
  const BG_SWATCH_KEYS = { warm: 'bgWarm', parchment: 'bgParchment', sage: 'bgSage', slate: 'bgSlate', walnut: 'bgWalnut', charcoal: 'bgCharcoal' };
  let bgTheme = 'warm';
  let bgCustom = '#f4f1e8';
  function hexToRgb(hex) {
    const clean = /^#?([0-9a-f]{6})$/i.exec(String(hex || ''));
    if (!clean) return null;
    const n = parseInt(clean[1], 16);
    return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
  }
  function rgbToHex(r, g, b) {
    const c = v => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, '0');
    return '#' + c(r) + c(g) + c(b);
  }
  function relLum([r, g, b]) {
    const f = c => { const s = c / 255; return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4); };
    return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b);
  }
  function shiftRgb(rgb, d) { return [rgb[0] + d, rgb[1] + d, rgb[2] + d]; }
  function deriveCustomPalette(hex) {
    const rgb = hexToRgb(hex) || [244, 241, 232];
    const dark = relLum(rgb) < 0.32;
    return {
      bg: rgbToHex(...rgb),
      surface: rgbToHex(...shiftRgb(rgb, dark ? 14 : 11)),
      surfaceAlt: rgbToHex(...shiftRgb(rgb, dark ? 26 : -14)),
      line: rgbToHex(...shiftRgb(rgb, dark ? 44 : -32)),
      ink: dark ? '#f2f0eb' : '#1f1d1a',
      muted: dark ? '#c2beb5' : '#4a4640',
      accent: dark ? '#7cb396' : '#2f5242',
      accentHover: dark ? '#67a083' : '#244033',
      accentInk: dark ? '#101814' : '#ffffff',
      dark
    };
  }
  function saveBgTheme() {
    safeSetItem(STORAGE_BG, JSON.stringify({ bgTheme, bgCustom }));
  }
  function loadBgTheme() {
    try {
      const raw = safeGetItem(STORAGE_BG);
      if (!raw) return;
      const obj = JSON.parse(raw);
      if (obj && (obj.bgTheme === 'custom' || Object.hasOwn(BG_PRESETS, obj.bgTheme))) bgTheme = obj.bgTheme;
      if (obj && typeof obj.bgCustom === 'string' && /^#[0-9a-f]{6}$/i.test(obj.bgCustom)) bgCustom = obj.bgCustom;
    } catch {}
  }
  function applyBgTheme(themeKey, customHex) {
    const p = themeKey === 'custom' ? deriveCustomPalette(customHex) : (BG_PRESETS[themeKey] || BG_PRESETS.warm);
    const root = document.documentElement.style;
    root.setProperty('--bg', p.bg);
    root.setProperty('--surface', p.surface);
    root.setProperty('--surface-alt', p.surfaceAlt);
    root.setProperty('--ink', p.ink);
    root.setProperty('--muted', p.muted);
    root.setProperty('--line', p.line);
    root.setProperty('--border', p.line);
    root.setProperty('--accent', p.accent);
    root.setProperty('--accent-hover', p.accentHover);
    root.setProperty('--accent-ink', p.accentInk);
    document.body.dataset.bgDark = p.dark ? '1' : '0';
    const meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.setAttribute('content', p.bg);
    for (const sw of document.querySelectorAll('.bg-swatch')) {
      sw.setAttribute('aria-checked', sw.dataset.bgTheme === themeKey ? 'true' : 'false');
    }
    if ($('bgColorPicker')) {
      $('bgColorPicker').value = themeKey === 'custom' && /^#[0-9a-f]{6}$/i.test(customHex || '') ? customHex : p.bg;
    }
  }
  function bindBgThemeControls() {
    for (const sw of document.querySelectorAll('.bg-swatch')) {
      sw.addEventListener('click', () => {
        bgTheme = sw.dataset.bgTheme || 'warm';
        saveBgTheme();
        applyBgTheme(bgTheme, bgCustom);
      });
    }
    if ($('bgColorPicker')) {
      $('bgColorPicker').addEventListener('input', () => {
        bgTheme = 'custom';
        bgCustom = $('bgColorPicker').value;
        saveBgTheme();
        applyBgTheme('custom', bgCustom);
      });
    }
  }
  const CANONICAL_URL = 'https://peterkuo.github.io/stratego/';
  const VALID_ASSIST_MODES = ['off', 'both', 'R', 'B'];
  const RANKS_ORDER = ['10', '9', '8', '7', '6', '5', '4', '3', '2', '1', 'B', 'F'];

  function safeGetItem(key) {
    try { return localStorage.getItem(key); } catch { return null; }
  }
  function safeSetItem(key, value) {
    try { localStorage.setItem(key, value); } catch {}
  }
  function safeRemoveItem(key) {
    try { localStorage.removeItem(key); } catch {}
  }
  function getCleanBaseUrl() {
    if (/^https?:$/.test(location.protocol) && location.origin && location.origin !== 'null') {
      return location.origin + location.pathname;
    }
    return CANONICAL_URL;
  }

  let currentLang = 'en';
  let mode = 'ai'; // 'ai' | 'local' | 'pvp' | 'study' | 'endgame'
  let variant = 'standard'; // 'standard' | 'quick'
  let aiLevel = 3;
  let evalLevel = 6;
  let evalOn = false;
  let flipped = false;
  let assistMode = 'off'; // 'off' | 'both' | 'R' | 'B'
  let localPlayerSide = Engine.RED;

  let state = Engine.createEmptyState('standard');
  let viewPly = null; // null = live tip, number = inspecting history ply
  let selectedSq = null;
  let setupSelectedRank = 'F';
  let setupActiveSide = Engine.RED;
  let dragFromSq = null;
  let lastCombatMsg = '';
  let lastEval = null;
  let aiThinking = false;
  let aiTimer = null;

  // Local 2P privacy curtain
  let curtainPendingSide = null;

  // Study mode state
  let studyCurrent = null;
  let studyStep = 0;
  let studyAutoTimer = null;
  let studyGuessMode = false;
  let studyOmniscient = true;
  let savedStudyContext = null;

  // Endgame setup state
  let egEraseMode = false;

  // P2P state
  let pvpCtrl = null;
  let pvpRole = null; // 'host' | 'guest' | 'spectator'
  let pvpMySide = Engine.RED;
  let pvpRoomCode = null;
  let pvpPeerReady = false;
  let pvpLocalReady = false;
  let pvpSpectatorCount = 0;
  let pvpPendingCombat = null;
  let pvpBannerMsg = '';
  let pvpSpectatorState = null;

  // DOM refs
  const $ = id => document.getElementById(id);

  function t(key, vars) {
    const dict = (typeof messages !== 'undefined' && (messages[currentLang] || messages.en)) || {};
    let str = dict[key] || (typeof messages !== 'undefined' && messages.en && messages.en[key]) || key;
    if (vars) {
      for (const [k, v] of Object.entries(vars)) {
        str = str.replaceAll('{' + k + '}', String(v));
      }
    }
    return str;
  }

  function rankLabel(rank) {
    if (!rank) return '?';
    return t('r' + rank);
  }

  function sideLabel(side) {
    return side === Engine.RED ? t('sideRed') : t('sideBlue');
  }

  function assistLabel(m) {
    if (m === 'both') return t('assistBoth');
    if (m === 'R') return t('assistRed');
    if (m === 'B') return t('assistBlue');
    return t('assistOff');
  }

  // ---- Two-Step Confirmation Helper (R099: no modal interruption, prevents accidental loss) ----
  const confirmTimers = new Map();
  function resetConfirm(btn) {
    if (!btn) return;
    const timer = confirmTimers.get(btn);
    if (timer) clearTimeout(timer);
    confirmTimers.delete(btn);
    btn.classList.remove('btn-confirm');
    delete btn.dataset.confirmArmed;
    const key = btn.getAttribute('data-text');
    if (key) btn.textContent = t(key);
  }
  function resetAllConfirms() {
    for (const btn of Array.from(confirmTimers.keys())) resetConfirm(btn);
  }
  function armOrConfirm(btn, onConfirm) {
    if (!btn) { onConfirm(); return; }
    if (btn.dataset.confirmArmed === '1') {
      resetConfirm(btn);
      onConfirm();
      return;
    }
    btn.dataset.confirmArmed = '1';
    btn.classList.add('btn-confirm');
    btn.textContent = t('confirmAgain');
    const prev = confirmTimers.get(btn);
    if (prev) clearTimeout(prev);
    confirmTimers.set(btn, setTimeout(() => resetConfirm(btn), 2500));
  }

  // ---- Top-layer Near-Trigger Toast (~1.8s smooth fade, zero layout shift) ----
  let toastTimer = null;
  let toastFadeTimer = null;
  function showToast(msg, anchorEl) {
    const el = $('appToast');
    if (!el) return;
    if (toastTimer) clearTimeout(toastTimer);
    if (toastFadeTimer) clearTimeout(toastFadeTimer);
    el.classList.remove('toast-hiding');
    el.textContent = msg;
    try {
      if (el.matches(':popover-open')) el.hidePopover();
      el.showPopover();
    } catch {
      el.style.display = 'block';
    }
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    if (anchorEl && anchorEl.getBoundingClientRect) {
      const rect = anchorEl.getBoundingClientRect();
      const tw = el.offsetWidth || 160;
      const th = el.offsetHeight || 36;
      const left = Math.max(8, Math.min(vw - tw - 8, rect.left + rect.width / 2 - tw / 2));
      const top = rect.bottom + 8 + th < vh ? rect.bottom + 8 : Math.max(8, rect.top - th - 8);
      el.style.left = left + 'px';
      el.style.top = top + 'px';
    } else {
      el.style.left = Math.max(8, (vw - (el.offsetWidth || 160)) / 2) + 'px';
      el.style.top = '56px';
    }
    toastFadeTimer = setTimeout(() => {
      el.classList.add('toast-hiding');
    }, 1620);
    toastTimer = setTimeout(() => {
      try { if (el.matches(':popover-open')) el.hidePopover(); } catch { el.style.display = 'none'; }
      el.classList.remove('toast-hiding');
    }, 1800);
  }

  // ---- QR Helper (Direct QrEncode(url, 'svg') call) ----
  function renderQR(container, url) {
    if (!container) return;
    container.innerHTML = '';
    const enc = typeof QrEncode === 'function' ? QrEncode : (typeof window !== 'undefined' ? window.QrEncode : null);
    if (typeof enc === 'function' && url) {
      try {
        const svg = enc(url, 'svg', { ecc: 'low', border: 2 });
        if (typeof svg === 'string' && svg.includes('<svg')) {
          container.innerHTML = svg;
          return;
        }
      } catch (err) {
        console.warn('QR render failed:', err);
      }
    }
    const fallback = document.createElement('span');
    fallback.textContent = url || '';
    fallback.style.fontSize = '0.7rem';
    fallback.style.wordBreak = 'break-all';
    container.appendChild(fallback);
  }

  // ---- Language & Metadata ----
  function initLanguages() {
    const sel = $('language');
    sel.innerHTML = '';
    const autoOpt = document.createElement('option');
    autoOpt.value = 'auto';
    autoOpt.textContent = t('auto');
    sel.appendChild(autoOpt);

    for (const [code, dict] of Object.entries(messages)) {
      const opt = document.createElement('option');
      opt.value = code;
      opt.textContent = dict.name || code;
      sel.appendChild(opt);
    }

    const params = new URLSearchParams(location.search);
    const paramLang = matchLanguage(params.get('lang'));
    const saved = safeGetItem(STORAGE_LANG);
    if (paramLang) {
      currentLang = paramLang;
      sel.value = paramLang;
    } else if (saved && saved !== 'auto' && messages[saved]) {
      currentLang = saved;
      sel.value = saved;
    } else {
      currentLang = detectLanguage(navigator.languages, navigator.language);
      sel.value = 'auto';
    }
    applyTranslations();

    sel.addEventListener('change', () => {
      const v = sel.value;
      safeSetItem(STORAGE_LANG, v);
      currentLang = v === 'auto' ? detectLanguage(navigator.languages, navigator.language) : v;
      applyTranslations();
      renderAll();
    });
  }

  function applyTranslations() {
    document.documentElement.lang = currentLang;
    document.documentElement.dir = currentLang === 'ar' ? 'rtl' : 'ltr';
    document.title = t('appTitle');
    const autoOpt = $('language').querySelector('option[value="auto"]');
    if (autoOpt) autoOpt.textContent = t('auto');

    for (const el of document.querySelectorAll('[data-text]')) {
      const key = el.getAttribute('data-text');
      if (key) el.textContent = t(key);
    }
    const verEl = $('version');
    if (verEl && typeof RELEASE === 'string') {
      verEl.textContent = RELEASE + ' by TaiOne';
    }
    const shareBtn = $('shareBtn');
    if (shareBtn) {
      shareBtn.setAttribute('aria-label', t('shareTitle'));
      shareBtn.setAttribute('title', t('shareTitle'));
    }
    const helpBtn = $('help');
    if (helpBtn) helpBtn.setAttribute('aria-label', t('help'));
    const langSel = $('language');
    if (langSel) langSel.setAttribute('aria-label', t('language'));
    for (const closeBtn of document.querySelectorAll('dialog button[aria-label]')) {
      if (closeBtn.id === 'close' || closeBtn.getAttribute('type') === 'submit' || closeBtn.id === 'errDismissBtn') {
        closeBtn.setAttribute('aria-label', t('close'));
      }
    }
    const errDismiss = $('errDismissBtn');
    if (errDismiss) errDismiss.setAttribute('aria-label', t('close'));
    const other = $('moreApps');
    if (other) {
      other.setAttribute('href', 'https://peterkuo.github.io/webApps/');
      other.setAttribute('aria-label', t('otherApps'));
    }
    for (const sw of document.querySelectorAll('.bg-swatch')) {
      const lbl = t(BG_SWATCH_KEYS[sw.dataset.bgTheme] || 'bgWarm');
      if (lbl) { sw.setAttribute('aria-label', lbl); sw.title = lbl; }
    }
    if ($('bgThemeSwatches')) $('bgThemeSwatches').setAttribute('aria-label', t('bgThemeLabel'));
    if ($('bgColorPicker')) { $('bgColorPicker').setAttribute('aria-label', t('bgCustom')); $('bgColorPicker').title = t('bgCustom'); }
    populateTemplateSelect();
    populateEndgameRankSelect();
    populateStudyCategories();
  }

  function populateTemplateSelect() {
    const sel = $('templateSelect');
    if (!sel) return;
    const prev = sel.value;
    sel.innerHTML = '';
    const list = variant === 'quick' ? Engine.QUICK_TEMPLATES : Engine.STANDARD_TEMPLATES;
    list.forEach((tpl, idx) => {
      const opt = document.createElement('option');
      opt.value = String(idx);
      opt.textContent = t(tpl.nameKey);
      sel.appendChild(opt);
    });
    if (prev && sel.querySelector('option[value="' + prev + '"]')) sel.value = prev;
  }

  function populateEndgameRankSelect() {
    const sel = $('egRank');
    if (!sel) return;
    const prev = sel.value;
    sel.innerHTML = '';
    for (const r of RANKS_ORDER) {
      const opt = document.createElement('option');
      opt.value = r;
      opt.textContent = r + ' · ' + rankLabel(r);
      sel.appendChild(opt);
    }
    if (prev) sel.value = prev;
  }

  function populateStudyCategories() {
    const sel = $('studyCategory');
    if (!sel) return;
    const prev = sel.value || 'all';
    sel.innerHTML = '';
    const cats = [
      ['all', 'catAll'],
      ['tactics', 'catTactics'],
      ['endgame', 'catEndgame'],
      ['opening', 'catOpening'],
      ['defense', 'catDefense']
    ];
    for (const [val, key] of cats) {
      const opt = document.createElement('option');
      opt.value = val;
      opt.textContent = t(key);
      sel.appendChild(opt);
    }
    sel.value = prev;
  }

  // ---- Active Displayed State & Viewer Perspective (Strict Zero-Leak) ----
  function getActiveState() {
    if (mode === 'pvp' && pvpRole === 'spectator' && pvpSpectatorState) {
      return pvpSpectatorState;
    }
    if (viewPly !== null && viewPly < state.history.length) {
      return Engine.getStateAtPly(state, viewPly);
    }
    return state;
  }

  function getViewerSide() {
    if (mode === 'endgame') return 'omniscient';
    if (mode === 'study') return studyOmniscient ? 'omniscient' : Engine.RED;
    if (mode === 'pvp') {
      if (pvpRole === 'spectator') return 'spectator';
      return pvpMySide;
    }
    if (mode === 'local') {
      if (state.phase === 'setup') return setupActiveSide;
      if (state.phase === 'over') return 'omniscient';
      if (curtainPendingSide) return 'spectator';
      return state.turn;
    }
    // Single-player vs AI
    if (state.phase === 'over') return 'omniscient';
    return localPlayerSide;
  }

  function isEvalAllowed() {
    if (mode === 'pvp' && pvpRole === 'spectator') return false;
    if (mode === 'local' || mode === 'pvp') {
      if (assistMode === 'off') return false;
      const side = mode === 'pvp' ? pvpMySide : state.turn;
      if (assistMode === 'R' && side !== Engine.RED) return false;
      if (assistMode === 'B' && side !== Engine.BLUE) return false;
    }
    return true;
  }

  // ---- Setup Helpers ----
  function getRemainingSetupCounts(side) {
    const v = Engine.VARIANTS[variant] || Engine.VARIANTS.standard;
    const rem = { ...v.counts };
    for (let sq = 0; sq < Engine.BOARD_SIZE; sq++) {
      const p = state.board[sq];
      if (p && p.side === side && rem[p.rank] > 0) rem[p.rank]--;
    }
    return rem;
  }

  function totalRemainingSetup(side) {
    const rem = getRemainingSetupCounts(side);
    return Object.values(rem).reduce((a, b) => a + b, 0);
  }

  function extractSideSetup(side) {
    const list = [];
    for (let sq = 0; sq < Engine.BOARD_SIZE; sq++) {
      const p = state.board[sq];
      if (p && p.side === side) list.push({ sq, rank: p.rank });
    }
    return list;
  }

  function autoPickNextRank(side) {
    const rem = getRemainingSetupCounts(side);
    if (rem[setupSelectedRank] > 0) return;
    for (const r of RANKS_ORDER) {
      if (rem[r] > 0) { setupSelectedRank = r; return; }
    }
  }

  function startNewGame(opts) {
    const o = opts || {};
    stopAI();
    stopStudyAuto();
    resetAllConfirms();
    viewPly = null;
    selectedSq = null;
    lastCombatMsg = '';
    lastEval = null;
    curtainPendingSide = null;
    if (!o.keepStudyReturn) savedStudyContext = null;
    if (mode !== 'pvp') {
      localPlayerSide = Engine.RED;
      flipped = false;
    }

    state = Engine.createEmptyState(variant);
    if (mode === 'pvp') {
      setupActiveSide = pvpMySide;
      pvpLocalReady = false;
      pvpPeerReady = false;
      pvpPendingCombat = null;
      const tpl = Engine.templateToSetup(pvpMySide, variant, 0, false);
      Engine.applySetupToState(state, pvpMySide, tpl);
    } else if (mode === 'local') {
      setupActiveSide = Engine.RED;
      const tplR = Engine.templateToSetup(Engine.RED, variant, 0, false);
      Engine.applySetupToState(state, Engine.RED, tplR);
    } else if (mode === 'endgame') {
      state.phase = 'setup';
      // Start with a clean minimal template so user can tweak immediately
      Engine.applySetupToState(state, Engine.RED, Engine.templateToSetup(Engine.RED, 'quick', 0, false));
      Engine.applySetupToState(state, Engine.BLUE, Engine.templateToSetup(Engine.BLUE, 'quick', 1, false));
    } else if (mode === 'study') {
      loadStudy(studyCurrent || Classics.CLASSICS[0]);
      return;
    } else {
      // Single vs AI: pre-fill player's Red formation with default template so player can edit/drag or start immediately!
      setupActiveSide = localPlayerSide;
      const tpl = Engine.templateToSetup(localPlayerSide, variant, 0, false);
      Engine.applySetupToState(state, localPlayerSide, tpl);
      const aiSide = Engine.otherSide(localPlayerSide);
      Engine.applySetupToState(state, aiSide, AI.chooseSetup(aiSide, variant, aiLevel));
    }
    autoPickNextRank(setupActiveSide);
    saveLocalState();
    renderAll();
  }

  // ---- Move Execution ----
  function executeMove(from, to, opts) {
    const o = opts || {};
    // If inspecting history in local/ai mode, branch from viewPly
    if (viewPly !== null && viewPly < state.history.length && mode !== 'pvp') {
      state = Engine.getStateAtPly(state, viewPly);
      viewPly = null;
    }

    if (mode === 'study' && studyGuessMode && studyCurrent && !o.fromStudyNav) {
      const expectedStr = studyCurrent.moves[studyStep];
      const moveStr = Engine.sqToCoord(from) + '-' + Engine.sqToCoord(to);
      if (expectedStr && moveStr === expectedStr) {
        showToast(t('guessCorrect'));
        studyStep++;
        Engine.applyMove(state, from, to);
        selectedSq = null;
        renderAll();
      } else {
        showToast(t('guessWrong', { move: expectedStr || '' }));
      }
      return;
    }

    // Online P2P move handling (Commit-Reveal)
    if (mode === 'pvp' && !o.fromRemote) {
      if (pvpRole === 'spectator' || state.turn !== pvpMySide) return;
      if (!Engine.isLegalMove(state, from, to, pvpMySide)) return;
      const att = state.board[from];
      const def = state.board[to];
      const proto = pvpCtrl && pvpCtrl.getProto();
      if (!proto) return;

      if (!def) {
        const rec = Engine.applyMove(state, from, to);
        pvpCtrl.send('move', { from, to, dist: rec.dist });
        if (pvpRole === 'host') pvpCtrl.broadcastSpectators(state);
        afterMoveCommon(rec);
      } else {
        // Combat! Send attack + single-square proof ONLY for our attacker
        const proof = proto.createSquareProof(att.originSq, att.rank);
        pvpPendingCombat = { from, to, attProof: proof };
        pvpCtrl.send('attack_req', { from, to, attProof: proof });
        selectedSq = null;
        renderAll();
      }
      return;
    }

    if (!Engine.isLegalMove(state, from, to, state.turn)) return;
    const rec = Engine.applyMove(state, from, to);
    afterMoveCommon(rec);
  }

  function afterMoveCommon(rec) {
    selectedSq = null;
    if (rec && rec.outcome) {
      const attStr = sideLabel(rec.side) + ' ' + rankLabel(rec.attRank) + '(' + rec.attRank + ')';
      const defStr = sideLabel(Engine.otherSide(rec.side)) + ' ' + rankLabel(rec.defRank) + '(' + rec.defRank + ')';
      lastCombatMsg = rec.outcome === 'win'
        ? t('combatWin', { att: attStr, def: defStr })
        : rec.outcome === 'loss'
          ? t('combatLoss', { att: attStr, def: defStr })
          : t('combatDraw', { att: attStr, def: defStr });
    } else {
      lastCombatMsg = '';
    }

    if (state.phase === 'over' && mode === 'pvp' && pvpCtrl && pvpCtrl.getProto()) {
      const env = pvpCtrl.getProto().buildEndgameAuditReveal();
      if (env) pvpCtrl.sendRawEnvelope(env);
      if (pvpRole === 'host') pvpCtrl.broadcastSpectators(state);
    }

    if (mode === 'local' && state.phase === 'playing') {
      curtainPendingSide = state.turn;
    }

    saveLocalState();
    renderAll();

    if (mode === 'ai' && state.phase === 'playing' && state.turn !== localPlayerSide) {
      scheduleAIMove();
    }
  }

  function stopAI() {
    if (aiTimer) { clearTimeout(aiTimer); aiTimer = null; }
    aiThinking = false;
  }

  function scheduleAIMove() {
    stopAI();
    aiThinking = true;
    const scheduledGame = state;
    const timer = aiTimer = setTimeout(() => {
      if (aiTimer !== timer || state !== scheduledGame || mode !== 'ai' || state.turn === localPlayerSide) return;
      aiThinking = false;
      if (state.phase !== 'playing') return;
      const move = AI.chooseMove(state, aiLevel);
      if (move) executeMove(move.from, move.to);
    }, 180);
  }

  // ---- Evaluation Computation ----
  function refreshEvaluation() {
    const box = $('evalBox');
    const thinBar = $('evalBar');
    const thinFill = $('evalBarThinFill');
    if (!evalOn || !isEvalAllowed()) {
      lastEval = null;
      box.hidden = true;
      if (thinBar) thinBar.hidden = true;
      return;
    }
    const active = getActiveState();
    if (active.phase !== 'playing' && active.phase !== 'over') {
      lastEval = null;
      box.hidden = true;
      if (thinBar) thinBar.hidden = true;
      return;
    }
    const viewer = getViewerSide();
    const side = viewer === 'omniscient' ? active.turn : viewer;
    const oppLv = mode === 'ai' ? aiLevel : 6;
    lastEval = AI.evaluatePosition(active, {
      side,
      evalLevel,
      opponentLevel: oppLv,
      omniscient: viewer === 'omniscient'
    });

    box.hidden = false;
    const redProb = side === Engine.RED ? lastEval.winProb : (1 - lastEval.winProb);
    const pct = Math.round(lastEval.winProb * 100);
    const redPct = Math.round(redProb * 100);
    $('evalPct').textContent = sideLabel(side) + ' ' + pct + '%';
    $('evalBarFill').style.width = redPct + '%';
    if (thinBar && thinFill) {
      thinBar.hidden = false;
      const isDesk = window.matchMedia && window.matchMedia('(min-width: 821px)').matches;
      thinFill.style.width = isDesk ? '100%' : (redPct + '%');
      thinFill.style.height = isDesk ? (redPct + '%') : '100%';
    }
    const moveStr = lastEval.bestMove
      ? Engine.sqToCoord(lastEval.bestMove.from) + '→' + Engine.sqToCoord(lastEval.bestMove.to)
      : '—';
    $('evalDetail').textContent = mode === 'ai' && aiLevel < 6
      ? t('evalVsLevel', { lv: aiLevel, move: moveStr })
      : t('evalZeroLeak', { move: moveStr });
  }

  // ---- Rendering ----
  function renderAll() {
    renderModeBadge();
    renderBars();
    renderStatus();
    refreshEvaluation();
    renderBoard();
    renderSetupPanel();
    renderButtons();
    renderMoveLog();
    renderCurtain();
  }

  function renderModeBadge() {
    const map = {
      ai: 'modeAI',
      local: 'modeLocal',
      pvp: pvpRole === 'spectator' ? 'modeSpectator' : 'modePVP',
      study: 'modeStudy',
      endgame: 'modeEndgame'
    };
    $('modeBadge').textContent = t(map[mode] || 'modeAI');
    $('levelSelect').hidden = mode !== 'ai';
  }

  function renderBars() {
    $('studyBar').hidden = mode !== 'study';
    $('endgameBar').hidden = mode !== 'endgame';
    $('returnStudyBar').hidden = !(savedStudyContext && mode !== 'study');
    if (mode === 'study') renderStudyChips();
  }

  function renderStatus() {
    const active = getActiveState();
    const dot = $('turnDot');
    const txt = $('statusText');
    dot.className = 'turn-dot ' + (active.turn === Engine.RED ? 'red' : 'blue');

    if (active.phase === 'setup') {
      txt.textContent = setupActiveSide === Engine.RED ? t('setupRed') : t('setupBlue');
    } else if (active.phase === 'over') {
      if (active.winner === 'D') txt.textContent = t('winDraw');
      else if (active.winReason === 'flag') txt.textContent = t('winFlag', { side: sideLabel(active.winner) });
      else if (active.winReason === 'no_moves') txt.textContent = t('winNoMoves', { side: sideLabel(active.winner) });
      else txt.textContent = t('winResign', { side: sideLabel(active.winner) });
    } else {
      txt.textContent = active.turn === Engine.RED ? t('turnRed') : t('turnBlue');
    }

    const cb = $('combatBanner');
    if (lastCombatMsg) { cb.hidden = false; cb.textContent = lastCombatMsg; }
    else cb.hidden = true;

    const pb = $('pvpBanner');
    if (mode === 'pvp' && pvpBannerMsg) { pb.hidden = false; pb.textContent = pvpBannerMsg; }
    else pb.hidden = true;
  }

  function renderCurtain() {
    const el = $('curtain');
    if (mode === 'local' && curtainPendingSide && ['setup', 'playing'].includes(state.phase)) {
      el.hidden = false;
      $('curtainText').textContent = t('curtainHandover', { side: sideLabel(curtainPendingSide) });
    } else {
      el.hidden = true;
    }
  }

  function renderBoard() {
    const boardEl = $('board');
    const active = getActiveState();
    const viewer = getViewerSide();
    const viewState = viewer === 'omniscient' ? active : Engine.sanitizeStateForViewer(active, viewer);

    // Legal targets for selected square
    const legalTargets = new Map();
    if (selectedSq !== null && active.phase === 'playing' && !curtainPendingSide) {
      const canControl = (mode === 'ai' && active.turn === localPlayerSide) ||
        mode === 'local' ||
        (mode === 'pvp' && pvpRole !== 'spectator' && active.turn === pvpMySide) ||
        (mode === 'study' && studyGuessMode);
      if (canControl) {
        const moves = Engine.generateLegalMoves(active, active.turn);
        for (const m of moves) {
          if (m.from === selectedSq) legalTargets.set(m.to, m.isAttack);
        }
      }
    }

    const lastMove = active.history && active.history.length > 0 ? active.history[active.history.length - 1] : null;
    const bestMove = evalOn && lastEval && lastEval.bestMove ? lastEval.bestMove : null;

    boardEl.innerHTML = '';
    for (let vi = 0; vi < Engine.BOARD_SIZE; vi++) {
      const sq = flipped ? (99 - vi) : vi;
      const r = Math.floor(sq / Engine.COLS);
      const c = sq % Engine.COLS;
      const cell = document.createElement('div');
      cell.className = 'cell' + ((r + c) % 2 === 1 ? ' alt' : '');
      cell.dataset.sq = String(sq);
      cell.setAttribute('role', 'gridcell');

      if (Engine.isLake(sq)) {
        cell.classList.add('lake');
        boardEl.appendChild(cell);
        continue;
      }

      if (active.phase === 'setup' && mode !== 'endgame' && Engine.isSetupZone(setupActiveSide, sq)) {
        cell.classList.add('setup-zone');
      }
      if (selectedSq === sq) cell.classList.add('selected');
      if (lastMove && lastMove.from === sq) cell.classList.add('last-from');
      if (lastMove && lastMove.to === sq) cell.classList.add('last-to');
      if (bestMove && bestMove.from === sq) cell.classList.add('best-from');
      if (bestMove && bestMove.to === sq) cell.classList.add('best-to');
      if (legalTargets.has(sq)) {
        cell.classList.add(legalTargets.get(sq) ? 'legal-attack' : 'legal-move');
      }

      // Edge coordinates
      const vr = Math.floor(vi / Engine.COLS), vc = vi % Engine.COLS;
      if (vr === 9) {
        const fl = document.createElement('span');
        fl.className = 'coord-lbl coord-file';
        fl.textContent = Engine.FILES[c];
        cell.appendChild(fl);
      }
      if (vc === 0) {
        const rl = document.createElement('span');
        rl.className = 'coord-lbl coord-rank';
        rl.textContent = String(10 - r);
        cell.appendChild(rl);
      }

      const p = mode === 'local' && curtainPendingSide ? null : viewState.board[sq];
      if (p) {
        const pEl = document.createElement('div');
        pEl.className = 'piece ' + (p.side === Engine.RED ? 'red' : 'blue');
        if (!p.rank) pEl.classList.add('hidden-rank');
        if (p.revealed) pEl.classList.add('revealed-mark');
        if (p.rank === '1') pEl.classList.add('special-spy');
        else if (p.rank === '2') pEl.classList.add('special-scout');
        else if (p.rank === '3') pEl.classList.add('special-miner');

        const rSpan = document.createElement('span');
        rSpan.className = 'piece-rank';
        rSpan.textContent = p.rank ? (p.rank === 'F' ? '⚑' : p.rank === 'B' ? '✹' : p.rank) : '?';
        pEl.appendChild(rSpan);

        if (p.rank) {
          const sub = document.createElement('span');
          sub.className = 'piece-sub' + ((p.rank === '1' || p.rank === '2' || p.rank === '3') ? ' piece-sub-special' : '');
          sub.textContent = rankLabel(p.rank);
          pEl.appendChild(sub);
        }
        cell.appendChild(pEl);
      }

      boardEl.appendChild(cell);
    }
  }

  function renderSetupPanel() {
    const panel = $('setupPanel');
    const show = state.phase === 'setup' && mode !== 'endgame' && !(mode === 'pvp' && pvpRole === 'spectator');
    panel.hidden = !show || (mode === 'local' && !!curtainPendingSide);
    const bc = $('battleControls');
    const buc = $('battleUtilControls');
    if (bc) bc.hidden = show;
    if (buc) buc.hidden = show;
    if (!show) return;

    const rem = getRemainingSetupCounts(setupActiveSide);
    const totalLeft = Object.values(rem).reduce((a, b) => a + b, 0);
    $('setupCount').textContent = t('setupRemaining', { n: totalLeft });
    $('btnReadyBattle').disabled = totalLeft > 0 || (mode === 'pvp' && pvpLocalReady);

    const tray = $('setupTray');
    tray.innerHTML = '';
    for (const r of RANKS_ORDER) {
      const maxCount = (Engine.VARIANTS[variant] || Engine.VARIANTS.standard).counts[r];
      if (!maxCount) continue;
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'tray-chip' + (setupSelectedRank === r ? ' active' : '');
      btn.disabled = rem[r] === 0;
      btn.textContent = r + ' ' + rankLabel(r) + ' ×' + rem[r];
      btn.addEventListener('click', () => {
        setupSelectedRank = r;
        renderSetupPanel();
      });
      tray.appendChild(btn);
    }
  }

  function renderButtons() {
    const isPvp = mode === 'pvp';
    const isStudy = mode === 'study';
    const live = viewPly === null;
    const curPly = live ? state.history.length : viewPly;
    $('btnUndo').disabled = isStudy
      ? (!studyCurrent || studyStep <= 0)
      : (isPvp || state.phase === 'setup' || curPly === 0);
    $('btnForward').disabled = isStudy
      ? (!studyCurrent || studyStep >= studyCurrent.moves.length)
      : (isPvp || state.phase === 'setup' || (live && state.redoStack.length === 0) || (!live && curPly >= state.history.length));
    $('btnEval').disabled = !isEvalAllowed();
    $('btnEval').setAttribute('aria-pressed', String(evalOn));
    $('btnAiMove').disabled = state.phase !== 'playing' || isPvp || mode === 'endgame';
    $('btnResign').disabled = state.phase !== 'playing' || isStudy || mode === 'endgame' || (isPvp && pvpRole === 'spectator');
  }

  function renderMoveLog() {
    const log = $('moveLog');
    const viewer = getViewerSide();
    const sourceState = mode === 'pvp' && pvpRole === 'spectator' && pvpSpectatorState ? pvpSpectatorState : state;
    const safeHist = viewer === 'omniscient' ? sourceState.history : Engine.sanitizeStateForViewer(sourceState, viewer).history;
    $('plyCounter').textContent = String(safeHist.length);
    log.innerHTML = '';

    const activePly = viewPly === null ? safeHist.length : viewPly;
    for (let i = 0; i < safeHist.length; i += 2) {
      const li = document.createElement('li');
      li.className = 'move-row';
      const num = document.createElement('span');
      num.className = 'move-num';
      num.textContent = (Math.floor(i / 2) + 1) + '.';
      li.appendChild(num);

      for (let j = 0; j < 2; j++) {
        const h = safeHist[i + j];
        if (!h) {
          li.appendChild(document.createElement('span'));
          continue;
        }
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'move-btn' + (h.outcome ? ' combat' : '') + (activePly === h.ply ? ' active' : '');
        btn.textContent = Engine.formatMoveNotation(h);
        btn.addEventListener('click', () => {
          if (mode === 'pvp' && pvpRole === 'spectator') return;
          viewPly = h.ply === state.history.length ? null : h.ply;
          selectedSq = null;
          renderAll();
        });
        li.appendChild(btn);
      }
      log.appendChild(li);
    }
    if (viewPly === null) log.scrollTop = log.scrollHeight;
  }

  // ---- Board Pointer Interaction (Click + Drag-and-Drop for Setup) ----
  function handleSetupClick(sq) {
    if (!Engine.isSetupZone(setupActiveSide, sq)) return;
    if (mode === 'pvp' && pvpLocalReady) return;
    const existing = state.board[sq];

    if (selectedSq !== null) {
      if (selectedSq === sq) {
        selectedSq = null;
      } else {
        // Swap or move existing piece
        const tmp = state.board[selectedSq];
        state.board[selectedSq] = state.board[sq];
        state.board[sq] = tmp;
        if (state.board[sq]) state.board[sq].originSq = sq;
        if (state.board[selectedSq]) state.board[selectedSq].originSq = selectedSq;
        selectedSq = null;
      }
      renderAll();
      return;
    }

    if (existing && existing.side === setupActiveSide) {
      selectedSq = sq;
      renderAll();
    } else if (!existing) {
      const rem = getRemainingSetupCounts(setupActiveSide);
      if (rem[setupSelectedRank] > 0) {
        state.board[sq] = {
          id: setupActiveSide + state.nextId++,
          side: setupActiveSide,
          rank: setupSelectedRank,
          revealed: false,
          moved: false,
          originSq: sq
        };
        autoPickNextRank(setupActiveSide);
        renderAll();
      }
    }
  }

  function handleEndgameClick(sq) {
    if (Engine.isLake(sq)) return;
    if (egEraseMode) {
      state.board[sq] = null;
    } else {
      const side = $('egSide').value === Engine.BLUE ? Engine.BLUE : Engine.RED;
      const rank = $('egRank').value || '4';
      const revealed = $('egRevealed').checked;
      state.board[sq] = {
        id: side + state.nextId++,
        side,
        rank,
        revealed,
        moved: false,
        originSq: sq
      };
    }
    renderAll();
  }

  function handlePlayClick(sq) {
    if (curtainPendingSide) return;
    const active = getActiveState();
    if (active.phase !== 'playing') return;
    if (mode === 'ai' && active.turn !== localPlayerSide) return;
    if (mode === 'pvp' && (pvpRole === 'spectator' || active.turn !== pvpMySide)) return;
    if (mode === 'study' && !studyGuessMode) return;

    const p = active.board[sq];
    if (selectedSq === null) {
      if (p && p.side === active.turn && Engine.isMovableRank(p.rank)) {
        selectedSq = sq;
        renderBoard();
      }
      return;
    }

    if (selectedSq === sq) {
      selectedSq = null;
      renderBoard();
      return;
    }

    if (p && p.side === active.turn && Engine.isMovableRank(p.rank)) {
      selectedSq = sq;
      renderBoard();
      return;
    }

    if (Engine.isLegalMove(active, selectedSq, sq, active.turn)) {
      executeMove(selectedSq, sq);
    } else {
      selectedSq = null;
      renderBoard();
    }
  }

  function bindBoardEvents() {
    const boardEl = $('board');
    let pointerDownSq = null;
    let movedDuringDrag = false;

    boardEl.addEventListener('pointerdown', e => {
      const cell = e.target.closest('.cell');
      if (!cell || cell.classList.contains('lake')) return;
      const sq = Number(cell.dataset.sq);
      pointerDownSq = sq;
      movedDuringDrag = false;

      if (state.phase === 'setup' && mode !== 'endgame' && Engine.isSetupZone(setupActiveSide, sq) &&
          state.board[sq] && state.board[sq].side === setupActiveSide && !(mode === 'pvp' && pvpLocalReady)) {
        dragFromSq = sq;
      } else {
        dragFromSq = null;
      }
    });

    boardEl.addEventListener('pointermove', e => {
      if (dragFromSq === null) return;
      const el = document.elementFromPoint(e.clientX, e.clientY);
      const cell = el && el.closest && el.closest('.cell');
      for (const prev of boardEl.querySelectorAll('.drag-over')) prev.classList.remove('drag-over');
      if (cell && !cell.classList.contains('lake')) {
        const sq = Number(cell.dataset.sq);
        if (sq !== dragFromSq && Engine.isSetupZone(setupActiveSide, sq)) {
          movedDuringDrag = true;
          cell.classList.add('drag-over');
        }
      }
    });

    const handlePointerEnd = e => {
      for (const prev of boardEl.querySelectorAll('.drag-over')) prev.classList.remove('drag-over');
      if (dragFromSq === null && pointerDownSq === null) return;
      const el = document.elementFromPoint(e.clientX, e.clientY);
      const cell = el && el.closest && el.closest('.cell');
      const dropSq = cell && !cell.classList.contains('lake') ? Number(cell.dataset.sq) : null;

      if (dragFromSq !== null && movedDuringDrag && dropSq !== null && dropSq !== dragFromSq &&
          Engine.isSetupZone(setupActiveSide, dropSq)) {
        const tmp = state.board[dragFromSq];
        state.board[dragFromSq] = state.board[dropSq];
        state.board[dropSq] = tmp;
        if (state.board[dropSq]) state.board[dropSq].originSq = dropSq;
        if (state.board[dragFromSq]) state.board[dragFromSq].originSq = dragFromSq;
        selectedSq = null;
        dragFromSq = null;
        pointerDownSq = null;
        renderAll();
        return;
      }

      const wasInsideBoard = Boolean(cell);
      dragFromSq = null;
      if (pointerDownSq !== null) {
        const clickSq = pointerDownSq;
        pointerDownSq = null;
        if (wasInsideBoard && !movedDuringDrag) {
          if (mode === 'endgame') handleEndgameClick(clickSq);
          else if (state.phase === 'setup') handleSetupClick(clickSq);
          else handlePlayClick(clickSq);
        }
      }
    };

    document.addEventListener('pointerup', handlePointerEnd);
    document.addEventListener('pointercancel', () => {
      for (const prev of boardEl.querySelectorAll('.drag-over')) prev.classList.remove('drag-over');
      dragFromSq = null;
      pointerDownSq = null;
      movedDuringDrag = false;
    });
  }

  // ---- Study Mode ----
  function renderStudyChips() {
    const cat = $('studyCategory').value || 'all';
    const q = ($('studySearch').value || '').trim().toLowerCase();
    const listEl = $('studyList');
    listEl.innerHTML = '';

    const filtered = Classics.CLASSICS.filter(c => {
      if (cat !== 'all' && c.category !== cat) return false;
      if (q) {
        const hay = (Classics.getTitle(c, currentLang) + ' ' + Classics.getSummary(c, currentLang)).toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });

    for (const item of filtered) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'study-chip' + (studyCurrent && studyCurrent.id === item.id ? ' active' : '');
      btn.textContent = Classics.getTitle(item, currentLang);
      btn.addEventListener('click', () => loadStudy(item));
      listEl.appendChild(btn);
    }

    $('studySummary').textContent = studyCurrent ? Classics.getSummary(studyCurrent, currentLang) : '';
    $('studyFog').textContent = studyOmniscient ? t('studyOmniscient') : t('studyFog');
    $('studyGuess').setAttribute('aria-pressed', String(studyGuessMode));
  }

  function loadStudy(study) {
    stopStudyAuto();
    studyCurrent = study;
    studyStep = 0;
    viewPly = null;
    selectedSq = null;
    lastCombatMsg = '';
    state = Engine.decodePosition(study.setup);
    renderAll();
  }

  function studyStepForward() {
    if (!studyCurrent || studyStep >= studyCurrent.moves.length) {
      stopStudyAuto();
      return false;
    }
    const [fStr, tStr] = studyCurrent.moves[studyStep].split('-');
    const from = Engine.coordToSq(fStr), to = Engine.coordToSq(tStr);
    if (Engine.isLegalMove(state, from, to, state.turn)) {
      Engine.applyMove(state, from, to);
      studyStep++;
      renderAll();
      return true;
    }
    stopStudyAuto();
    return false;
  }

  function stopStudyAuto() {
    if (studyAutoTimer) { clearInterval(studyAutoTimer); studyAutoTimer = null; }
  }

  // ---- P2P Integration ----
  function ensurePvpController() {
    if (!PVP) {
      showToast(t('pvpOfflineUnavailable'));
      return null;
    }
    if (pvpCtrl) return pvpCtrl;
    pvpCtrl = PVP.createController({
      onRoomReady({ roomCode }) {
        pvpRoomCode = roomCode;
        pvpRole = 'host';
        pvpMySide = Engine.RED;
        flipped = false;
        showPvpRoomInfo(roomCode);
        $('pvpStatusText').textContent = t('pvpWaitPeer', { code: roomCode });
        pvpBannerMsg = t('pvpWaitPeer', { code: roomCode });
        renderAll();
      },
      onPeerConnected({ roomCode, role }) {
        pvpRoomCode = roomCode;
        pvpRole = role;
        if (role === 'guest') {
          pvpMySide = Engine.BLUE;
          flipped = true;
        } else if (role === 'spectator') {
          pvpMySide = 'spectator';
          flipped = false;
        }
        mode = 'pvp';
        $('pvpStatusText').textContent = t('pvpConnected', { code: roomCode });
        pvpBannerMsg = t('pvpConnected', { code: roomCode });
        if (role !== 'spectator') startNewGame();
        else renderAll();
      },
      onSpectatorCount({ count }) {
        pvpSpectatorCount = count;
        if (state.phase === 'playing') {
          pvpBannerMsg = t('pvpLocked', { n: pvpSpectatorCount });
          renderStatus();
        }
      },
      onSpectatorJoin() {
        if (pvpRole === 'host' && pvpCtrl) pvpCtrl.broadcastSpectators(state);
      },
      onSpectatorSync(msg) {
        pvpSpectatorState = msg.state;
        pvpBannerMsg = t('pvpLocked', { n: pvpSpectatorCount });
        renderAll();
      },
      onMessage(msg) {
        handlePvpMessage(msg);
      },
      onPeerTimeout() {
        pvpBannerMsg = t('pvpPeerTimeout');
        showToast(pvpBannerMsg);
        renderStatus();
      },
      onPeerDisconnect({ selfOffline }) {
        pvpBannerMsg = selfOffline ? t('pvpSelfOffline') : t('pvpPeerDisconnected');
        showToast(pvpBannerMsg);
        renderStatus();
      },
      onError({ error }) {
        $('pvpStatusText').textContent = error;
        showToast(error);
      }
    });
    return pvpCtrl;
  }

  function handlePvpMessage(msg) {
    const proto = pvpCtrl && pvpCtrl.getProto();
    if (!proto) return;

    if (msg.type === 'hello') {
      variant = msg.payload.variant || 'standard';
      proto.session.matchId = msg.payload.matchId;
      proto.session.variant = variant;
      startNewGame();
    } else if (msg.type === 'commit') {
      const res = proto.receivePeerCommit(msg.payload);
      if (!res.ok) {
        pvpBannerMsg = t('pvpCheat');
        showToast(pvpBannerMsg);
        renderStatus();
        return;
      }
      // Place hidden enemy pieces at their committed occupied squares
      const peerSide = Engine.otherSide(pvpMySide);
      for (const sq of msg.payload.occupied) {
        state.board[sq] = {
          id: peerSide + state.nextId++,
          side: peerSide,
          rank: '4', // Placeholder; hidden from viewer until verified reveal!
          revealed: false,
          moved: false,
          originSq: sq
        };
      }
      pvpPeerReady = true;
      tryStartPvpBattle();
    } else if (msg.type === 'move') {
      const { from, to } = msg.payload;
      if (Engine.isLegalMove(state, from, to, state.turn)) {
        const rec = Engine.applyMove(state, from, to);
        if (pvpRole === 'host') pvpCtrl.broadcastSpectators(state);
        afterMoveCommon(rec);
      }
    } else if (msg.type === 'attack_req') {
      const { from, to, attProof } = msg.payload;
      if (!proto.verifyPeerSquareProof(attProof)) {
        pvpBannerMsg = t('pvpCheat');
        state.phase = 'over';
        state.winner = pvpMySide;
        state.winReason = 'cheat';
        showToast(pvpBannerMsg);
        renderAll();
        return;
      }
      // Set verified attacker rank on board, generate our defender proof, reply & resolve
      const att = state.board[from];
      const def = state.board[to];
      if (!att || !def) return;
      att.rank = attProof.rank;
      const defProof = proto.createSquareProof(def.originSq, def.rank);
      pvpCtrl.send('attack_res', { from, to, defProof });
      const rec = Engine.applyMove(state, from, to);
      if (pvpRole === 'host') pvpCtrl.broadcastSpectators(state);
      afterMoveCommon(rec);
    } else if (msg.type === 'attack_res') {
      if (!pvpPendingCombat) return;
      const { from, to, defProof } = msg.payload;
      pvpPendingCombat = null;
      if (!proto.verifyPeerSquareProof(defProof)) {
        pvpBannerMsg = t('pvpCheat');
        state.phase = 'over';
        state.winner = pvpMySide;
        state.winReason = 'cheat';
        showToast(pvpBannerMsg);
        renderAll();
        return;
      }
      const def = state.board[to];
      if (def) def.rank = defProof.rank;
      const rec = Engine.applyMove(state, from, to);
      if (pvpRole === 'host') pvpCtrl.broadcastSpectators(state);
      afterMoveCommon(rec);
    } else if (msg.type === 'resign') {
      state.phase = 'over';
      state.winner = pvpMySide;
      state.winReason = 'resign';
      const env = proto.buildEndgameAuditReveal();
      if (env) pvpCtrl.sendRawEnvelope(env);
      if (pvpRole === 'host') pvpCtrl.broadcastSpectators(state);
      renderAll();
    } else if (msg.type === 'audit_reveal') {
      const ok = proto.verifyPeerEndgameAudit(msg.payload);
      pvpBannerMsg = ok ? t('pvpAuditOk') : t('pvpCheat');
      if (ok && msg.payload && Array.isArray(msg.payload.setup)) {
        const peerSide = Engine.otherSide(pvpMySide);
        const rankByOrigin = new Map(msg.payload.setup.map(item => [item.sq, item.rank]));
        for (let sq = 0; sq < Engine.BOARD_SIZE; sq++) {
          const p = state.board[sq];
          if (p && p.side === peerSide && rankByOrigin.has(p.originSq)) {
            p.rank = rankByOrigin.get(p.originSq);
            p.revealed = true;
          }
        }
      }
      if (state.phase === 'playing') {
        state.phase = 'over';
        state.winner = pvpMySide;
        state.winReason = ok ? 'no_moves' : 'cheat';
        if (pvpRole === 'host' && pvpCtrl) pvpCtrl.broadcastSpectators(state);
      }
      showToast(pvpBannerMsg);
      renderAll();
    } else if (msg.type === 'assist_req') {
      const reqMode = msg.payload.assistMode;
      $('assistConsentMsg').textContent = t('assistConsentPrompt', { mode: assistLabel(reqMode) });
      $('assistConsentDialog').dataset.reqMode = reqMode;
      $('assistConsentDialog').showModal();
    } else if (msg.type === 'assist_res') {
      if ($('assistConsentDialog').open) $('assistConsentDialog').close();
      if (msg.payload.accepted) {
        assistMode = msg.payload.assistMode;
        $('assistSelect').value = assistMode;
        showToast(t('assistAccepted', { mode: assistLabel(assistMode) }));
      } else {
        $('assistSelect').value = assistMode;
        showToast(t('assistDeclined'));
      }
      renderAll();
    }
  }

  function tryStartPvpBattle() {
    if (pvpLocalReady && pvpPeerReady) {
      Engine.startMatch(state, Engine.RED);
      pvpBannerMsg = t('pvpLocked', { n: pvpSpectatorCount });
      if (pvpRole === 'host' && pvpCtrl) pvpCtrl.broadcastSpectators(state);
      renderAll();
    } else if (pvpLocalReady) {
      pvpBannerMsg = t('pvpWaitCommit');
      renderAll();
    }
  }

  function showPvpRoomInfo(code) {
    $('pvpRoomInfo').hidden = false;
    $('roomCodeText').textContent = code;
    const base = getCleanBaseUrl();
    const joinUrl = base + '?room=' + code;
    renderQR($('pvpQrBox'), joinUrl);
  }

  // ---- Save / Restore State (schemaVersion + safe migration/fallback) ----
  function saveLocalState() {
    if (mode === 'pvp' || mode === 'study' || mode === 'endgame') return;
    try {
      safeSetItem(STORAGE_STATE, JSON.stringify({
        schemaVersion: STATE_SCHEMA_VERSION,
        mode, variant, aiLevel, assistMode,
        code: Engine.encodePosition(state, { viewer: 'omniscient' }),
        phase: state.phase
      }));
    } catch {}
  }

  function restoreFromUrlOrStorage() {
    const params = new URLSearchParams(location.search);
    const room = params.get('room');
    if (room && PVP) {
      const spectate = params.get('spectate') === '1';
      mode = 'pvp';
      $('pvpPanel').hidden = false;
      const ctrl = ensurePvpController();
      if (ctrl) ctrl.joinRoom(room, spectate).catch(err => showToast(err.message));
      return true;
    }
    const hash = location.hash || '';
    const posMatch = /pos=([^&]+)/.exec(hash);
    if (posMatch) {
      try {
        const decoded = decodeURIComponent(posMatch[1]);
        state = Engine.decodePosition(decoded);
        variant = state.variant;
        if (state.hasHiddenUnknowns) {
          mode = 'endgame';
          state.phase = 'setup';
          renderAll();
          showToast(t('importHiddenPrompt'));
        } else {
          mode = 'ai';
          renderAll();
        }
        return true;
      } catch {}
    }
    try {
      const raw = safeGetItem(STORAGE_STATE);
      if (raw) {
        const saved = JSON.parse(raw);
        if (saved && typeof saved === 'object') {
          const schema = saved.schemaVersion === undefined ? 1 : Number(saved.schemaVersion);
          if (Number.isInteger(schema) && schema >= 1 && schema <= STATE_SCHEMA_VERSION &&
              typeof saved.code === 'string' && saved.phase === 'playing') {
            const restored = Engine.decodePosition(saved.code);
            mode = saved.mode === 'local' ? 'local' : 'ai';
            variant = saved.variant === 'quick' ? 'quick' : 'standard';
            const parsedLv = Math.round(Number(saved.aiLevel));
            aiLevel = parsedLv >= 1 && parsedLv <= 6 ? parsedLv : 3;
            assistMode = VALID_ASSIST_MODES.includes(saved.assistMode) ? saved.assistMode : 'off';
            $('levelSelect').value = String(aiLevel);
            $('assistSelect').value = assistMode;
            state = restored;
            renderAll();
            return true;
          }
        }
      }
    } catch {
      safeRemoveItem(STORAGE_STATE);
    }
    return false;
  }

  // Expose busy guard for site.js update check
  window.isGameBusy = function () {
    return state && state.phase === 'playing' && state.history.length > 0;
  };

  // ---- Bind All Controls ----
  function bindControls() {
    bindBoardEvents();

    $('levelSelect').addEventListener('change', e => {
      aiLevel = Number(e.target.value) || 3;
      saveLocalState();
      renderAll();
    });

    $('evalLevelSelect').addEventListener('change', e => {
      evalLevel = Number(e.target.value) || 6;
      renderAll();
    });

    $('btnEval').addEventListener('click', () => {
      if (!isEvalAllowed()) return;
      evalOn = !evalOn;
      renderAll();
    });

    $('btnUndo').addEventListener('click', () => {
      if (mode === 'study') {
        if (!studyCurrent || studyStep <= 0) return;
        stopStudyAuto();
        Engine.undoMove(state);
        studyStep--;
        renderAll();
        return;
      }
      if (mode === 'pvp' || state.phase === 'setup') return;
      stopAI();
      const cur = viewPly === null ? state.history.length : viewPly;
      if (cur <= 0) return;
      if (mode === 'ai' && viewPly === null && state.history.length >= 2 && state.turn === localPlayerSide) {
        Engine.undoMove(state);
        Engine.undoMove(state);
      } else if (viewPly === null) {
        Engine.undoMove(state);
      } else {
        viewPly = Math.max(0, viewPly - 1);
      }
      selectedSq = null;
      lastCombatMsg = '';
      saveLocalState();
      renderAll();
    });

    $('btnForward').addEventListener('click', () => {
      if (mode === 'study') {
        stopStudyAuto();
        studyStepForward();
        return;
      }
      if (mode === 'pvp' || state.phase === 'setup') return;
      stopAI();
      if (viewPly !== null) {
        viewPly = viewPly + 1 >= state.history.length ? null : viewPly + 1;
      } else if (state.redoStack.length > 0) {
        Engine.redoMove(state);
      }
      selectedSq = null;
      saveLocalState();
      renderAll();
    });

    $('btnFlip').addEventListener('click', () => {
      flipped = !flipped;
      renderBoard();
    });

    $('btnNewGame').addEventListener('click', e => {
      if (mode === 'pvp' && pvpCtrl && pvpCtrl.isConnected() && state.phase === 'playing') {
        showToast(t('pvpNewGameBlocked'), e.currentTarget);
        return;
      }
      const doRestart = () => {
        if (mode === 'study') loadStudy(studyCurrent || Classics.CLASSICS[0]);
        else startNewGame();
      };
      if (state.phase === 'playing' && state.history.length > 0) {
        armOrConfirm(e.currentTarget, doRestart);
      } else {
        doRestart();
      }
    });

    $('btnMode').addEventListener('click', () => {
      $('pvpPanel').hidden = mode !== 'pvp';
      for (const b of document.querySelectorAll('.seg-btn[data-variant]')) {
        b.classList.toggle('active', b.dataset.variant === variant);
      }
      $('modeDialog').showModal();
    });

    $('btnAiMove').addEventListener('click', () => {
      if (state.phase !== 'playing' || mode === 'pvp') return;
      if (viewPly !== null && viewPly < state.history.length) {
        state = Engine.getStateAtPly(state, viewPly);
        viewPly = null;
      }
      const m = AI.chooseMove(state, evalLevel);
      if (m) executeMove(m.from, m.to);
    });

    $('btnResign').addEventListener('click', e => {
      if (state.phase !== 'playing') return;
      armOrConfirm(e.currentTarget, () => {
        if (state.phase !== 'playing') return;
        const loser = mode === 'pvp' ? pvpMySide : (mode === 'ai' ? localPlayerSide : state.turn);
        state.phase = 'over';
        state.winner = Engine.otherSide(loser);
        state.winReason = 'resign';
        if (mode === 'pvp' && pvpCtrl) {
          pvpCtrl.send('resign', {});
          const env = pvpCtrl.getProto() && pvpCtrl.getProto().buildEndgameAuditReveal();
          if (env) pvpCtrl.sendRawEnvelope(env);
          if (pvpRole === 'host') pvpCtrl.broadcastSpectators(state);
        }
        saveLocalState();
        renderAll();
      });
    });

    // Setup controls
    $('templateSelect').addEventListener('change', e => {
      const idx = Number(e.target.value) || 0;
      Engine.applySetupToState(state, setupActiveSide, Engine.templateToSetup(setupActiveSide, variant, idx, false));
      selectedSq = null;
      renderAll();
    });

    $('btnRandomSetup').addEventListener('click', () => {
      Engine.applySetupToState(state, setupActiveSide, Engine.generateSmartRandomSetup(setupActiveSide, variant));
      selectedSq = null;
      renderAll();
    });

    $('btnClearSetup').addEventListener('click', e => {
      const hasAny = state.board.some(p => p && p.side === setupActiveSide);
      if (!hasAny) return;
      armOrConfirm(e.currentTarget, () => {
        for (let sq = 0; sq < Engine.BOARD_SIZE; sq++) {
          if (state.board[sq] && state.board[sq].side === setupActiveSide) state.board[sq] = null;
        }
        selectedSq = null;
        autoPickNextRank(setupActiveSide);
        renderAll();
      });
    });

    $('btnReadyBattle').addEventListener('click', e => {
      if (curtainPendingSide || totalRemainingSetup(setupActiveSide) > 0) return;
      resetAllConfirms();
      if (mode === 'local' && setupActiveSide === Engine.RED) {
        setupActiveSide = Engine.BLUE;
        flipped = true;
        Engine.applySetupToState(state, Engine.BLUE, Engine.templateToSetup(Engine.BLUE, variant, 0, false));
        selectedSq = null;
        curtainPendingSide = Engine.BLUE;
        renderAll();
        $('curtainConfirm').focus();
        return;
      }
      if (mode === 'local' && setupActiveSide === Engine.BLUE) {
        flipped = false;
        Engine.startMatch(state, Engine.RED);
        curtainPendingSide = Engine.RED;
        renderAll();
        return;
      }
      if (mode === 'pvp' && pvpCtrl && pvpCtrl.getProto()) {
        const setupList = extractSideSetup(pvpMySide);
        const env = pvpCtrl.getProto().commitLocalSetup(setupList);
        pvpCtrl.sendRawEnvelope(env);
        pvpLocalReady = true;
        tryStartPvpBattle();
        return;
      }
      Engine.startMatch(state, Engine.RED);
      saveLocalState();
      renderAll();
    });

    $('curtainConfirm').addEventListener('click', () => {
      curtainPendingSide = null;
      flipped = (state.phase === 'setup' ? setupActiveSide : state.turn) === Engine.BLUE;
      renderAll();
    });

    // Mode dialog controls
    for (const btn of document.querySelectorAll('.seg-btn[data-variant]')) {
      btn.addEventListener('click', () => {
        variant = btn.dataset.variant;
        for (const b of document.querySelectorAll('.seg-btn[data-variant]')) {
          b.classList.toggle('active', b === btn);
        }
        populateTemplateSelect();
        if (mode !== 'pvp' && mode !== 'study') startNewGame();
      });
    }

    for (const btn of document.querySelectorAll('.mode-card[data-mode]')) {
      btn.addEventListener('click', () => {
        const nextMode = btn.dataset.mode;
        if (nextMode === 'pvp') {
          stopAI();
          mode = 'pvp';
          $('pvpPanel').hidden = false;
          renderModeBadge();
          return;
        }
        if (pvpCtrl) { pvpCtrl.disconnect(); pvpCtrl = null; }
        mode = nextMode;
        $('modeDialog').close();
        startNewGame();
      });
    }

    $('assistSelect').addEventListener('change', e => {
      const next = e.target.value;
      if (mode === 'pvp' && pvpCtrl && pvpCtrl.isConnected()) {
        pvpCtrl.send('assist_req', { assistMode: next });
        showToast(t('assistWaiting'), e.target);
        return;
      }
      assistMode = next;
      if (!isEvalAllowed()) evalOn = false;
      saveLocalState();
      renderAll();
    });

    $('btnAssistAccept').addEventListener('click', () => {
      const dlg = $('assistConsentDialog');
      const reqMode = dlg.dataset.reqMode || 'off';
      assistMode = reqMode;
      $('assistSelect').value = assistMode;
      if (pvpCtrl) pvpCtrl.send('assist_res', { accepted: true, assistMode });
      dlg.close();
      showToast(t('assistAccepted', { mode: assistLabel(assistMode) }));
      renderAll();
    });

    $('btnAssistDecline').addEventListener('click', () => {
      const dlg = $('assistConsentDialog');
      if (pvpCtrl) pvpCtrl.send('assist_res', { accepted: false, assistMode });
      dlg.close();
    });

    // P2P room buttons
    $('btnHostRoom').addEventListener('click', () => {
      const ctrl = ensurePvpController();
      if (ctrl) ctrl.hostRoom(variant).catch(err => showToast(err.message));
    });
    $('btnJoinRoom').addEventListener('click', () => {
      const code = $('joinCodeInput').value.trim().toUpperCase();
      if (code.length !== 4) return;
      const ctrl = ensurePvpController();
      if (ctrl) ctrl.joinRoom(code, false).then(() => $('modeDialog').close()).catch(err => showToast(err.message));
    });
    $('btnSpectateRoom').addEventListener('click', () => {
      const code = $('joinCodeInput').value.trim().toUpperCase();
      if (code.length !== 4) return;
      const ctrl = ensurePvpController();
      if (ctrl) ctrl.joinRoom(code, true).then(() => $('modeDialog').close()).catch(err => showToast(err.message));
    });
    $('btnCopyRoomLink').addEventListener('click', e => {
      const url = getCleanBaseUrl() + '?room=' + pvpRoomCode;
      copyText(url, e.currentTarget);
    });
    $('btnCopySpecLink').addEventListener('click', e => {
      const url = getCleanBaseUrl() + '?room=' + pvpRoomCode + '&spectate=1';
      copyText(url, e.currentTarget);
    });
    $('btnLeaveRoom').addEventListener('click', () => {
      if (pvpCtrl) { pvpCtrl.disconnect(); pvpCtrl = null; }
      $('pvpRoomInfo').hidden = true;
      pvpRoomCode = null;
      mode = 'ai';
      startNewGame();
    });

    // Study controls
    $('studyCategory').addEventListener('change', renderStudyChips);
    $('studySearch').addEventListener('input', renderStudyChips);
    $('studyFirst').addEventListener('click', () => { if (studyCurrent) loadStudy(studyCurrent); });
    $('studyPrev').addEventListener('click', () => {
      if (!studyCurrent || studyStep <= 0) return;
      stopStudyAuto();
      Engine.undoMove(state);
      studyStep--;
      renderAll();
    });
    $('studyNext').addEventListener('click', () => { stopStudyAuto(); studyStepForward(); });
    $('studyAuto').addEventListener('click', () => {
      if (studyAutoTimer) { stopStudyAuto(); return; }
      studyAutoTimer = setInterval(() => { if (!studyStepForward()) stopStudyAuto(); }, 900);
    });
    $('studyGuess').addEventListener('click', () => {
      studyGuessMode = !studyGuessMode;
      renderAll();
    });
    $('studyFog').addEventListener('click', () => {
      studyOmniscient = !studyOmniscient;
      renderAll();
    });
    $('studyPlayFromHere').addEventListener('click', () => {
      savedStudyContext = { study: studyCurrent, step: studyStep };
      mode = 'ai';
      localPlayerSide = state.turn;
      renderAll();
    });
    $('returnStudyBtn').addEventListener('click', () => {
      if (!savedStudyContext) return;
      const ctx = savedStudyContext;
      savedStudyContext = null;
      mode = 'study';
      loadStudy(ctx.study);
      for (let i = 0; i < ctx.step; i++) studyStepForward();
    });

    // Endgame controls
    $('egErase').addEventListener('click', e => {
      egEraseMode = !egEraseMode;
      e.currentTarget.setAttribute('aria-pressed', String(egEraseMode));
    });
    $('egClear').addEventListener('click', () => {
      state.board = new Array(Engine.BOARD_SIZE).fill(null);
      renderAll();
    });
    $('egStart').addEventListener('click', e => {
      if (state.board.some(p => p && !p.rank)) {
        showToast(t('importHiddenPrompt'), e.currentTarget);
        return;
      }
      const first = $('egTurn').value === Engine.BLUE ? Engine.BLUE : Engine.RED;
      mode = 'ai';
      localPlayerSide = first;
      flipped = first === Engine.BLUE;
      Engine.startMatch(state, first);
      saveLocalState();
      renderAll();
    });

    // Save / Load (#ioDialog)
    $('btnIO').addEventListener('click', () => {
      const viewer = getViewerSide();
      $('ioText').value = Engine.exportGameText(state, { viewer });
      $('ioDialog').showModal();
    });
    $('btnCopyPos').addEventListener('click', e => {
      const code = Engine.encodePosition(state, { viewer: getViewerSide() });
      $('ioText').value = code;
      copyText(code, e.currentTarget);
    });
    $('btnCopyRecord').addEventListener('click', e => {
      const rec = Engine.exportGameText(state, { viewer: getViewerSide() });
      $('ioText').value = rec;
      copyText(rec, e.currentTarget);
    });
    $('btnDownloadTxt').addEventListener('click', e => {
      const rec = Engine.exportGameText(state, { viewer: getViewerSide() });
      const blob = new Blob([rec], { type: 'text/plain;charset=utf-8' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.setAttribute('href', url);
      a.setAttribute('download', 'stratego-record.txt');
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
      showToast(t('downloadTxt'), e.currentTarget);
    });
    $('btnImportText').addEventListener('click', e => {
      try {
        const restored = Engine.importGameText($('ioText').value);
        stopAI();
        state = restored;
        variant = state.variant;
        viewPly = null;
        if (mode === 'pvp') {
          if (pvpCtrl) { pvpCtrl.disconnect(); pvpCtrl = null; }
          mode = 'ai';
        }
        $('ioDialog').close();
        if (restored.hasHiddenUnknowns) {
          mode = 'endgame';
          state.phase = 'setup';
          renderAll();
          showToast(t('importHiddenPrompt'), $('btnIO'));
        } else {
          saveLocalState();
          renderAll();
          showToast(t('imported'), $('btnIO'));
        }
      } catch {
        showToast(t('importFailed'), e.currentTarget);
      }
    });

    // Independent Share Dialog (R053: native share preserves room/pos URL + QR + record)
    $('shareBtn').addEventListener('click', () => {
      const base = getCleanBaseUrl();
      let shareUrl;
      if (mode === 'pvp' && pvpRoomCode) {
        shareUrl = base + '?room=' + pvpRoomCode;
      } else if (mode === 'endgame' || (mode === 'study' && studyOmniscient) || state.phase === 'over') {
        const code = Engine.encodePosition(state, { viewer: 'omniscient' });
        shareUrl = base + '#pos=' + encodeURIComponent(code);
      } else {
        shareUrl = base;
      }
      $('shareUrlInput').value = shareUrl;
      renderQR($('shareQrBox'), shareUrl);
      $('shareDialog').showModal();
    });
    $('btnNativeShare').addEventListener('click', e => {
      const anchor = e.currentTarget;
      const shareUrl = ($('shareUrlInput') && $('shareUrlInput').value) || getCleanBaseUrl();
      if (navigator.share) {
        navigator.share({
          title: t('appTitle'),
          text: t('shareText'),
          url: shareUrl
        }).catch(err => {
          if (err && err.name === 'AbortError') return;
          copyText(shareUrl, anchor);
        });
      } else {
        copyText(shareUrl, anchor);
      }
    });
    $('btnShareCopyUrl').addEventListener('click', e => copyText($('shareUrlInput').value, e.currentTarget));
    $('btnShareCopyRecord').addEventListener('click', e => copyText(Engine.exportGameText(state, { viewer: getViewerSide() }), e.currentTarget));

    // Help Dialog
    $('help').addEventListener('click', () => $('helpDialog').showModal());

    // Error escape hatch controls
    const errReset = $('errResetBtn');
    if (errReset) errReset.addEventListener('click', () => {
      safeRemoveItem(STORAGE_STATE);
      safeRemoveItem(STORAGE_LANG);
      history.go(0);
    });
    const errReload = $('errReloadBtn');
    if (errReload) errReload.addEventListener('click', () => history.go(0));
    const errDismiss = $('errDismissBtn');
    if (errDismiss) errDismiss.addEventListener('click', () => {
      const banner = $('errorBanner');
      if (banner) banner.hidden = true;
    });

    // Global keyboard shortcuts: '?' opens Help, 'Esc' clears selection when no dialog open
    document.addEventListener('keydown', e => {
      if (e.defaultPrevented || e.ctrlKey || e.metaKey || e.altKey) return;
      const tag = (e.target && e.target.tagName) ? e.target.tagName.toLowerCase() : '';
      const editable = tag === 'input' || tag === 'textarea' || tag === 'select' || (e.target && e.target.isContentEditable);
      if (e.key === '?' && !editable) {
        const helpDlg = $('helpDialog');
        if (helpDlg && !helpDlg.open) {
          e.preventDefault();
          helpDlg.showModal();
        }
        return;
      }
      if (e.key === 'Escape' && !document.querySelector('dialog[open]')) {
        if (selectedSq !== null || egEraseMode) {
          selectedSq = null;
          if (egEraseMode) {
            egEraseMode = false;
            const eraseBtn = $('egErase');
            if (eraseBtn) eraseBtn.setAttribute('aria-pressed', 'false');
          }
          renderAll();
        }
      }
    });
  }

  function copyText(text, anchor) {
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).then(() => showToast(t('copied'), anchor)).catch(() => fallbackCopy(text, anchor));
    } else {
      fallbackCopy(text, anchor);
    }
  }

  function fallbackCopy(text, anchor) {
    const ta = document.createElement('textarea');
    ta.value = text;
    ta.style.position = 'fixed';
    ta.style.opacity = '0';
    document.body.appendChild(ta);
    ta.select();
    try { document.execCommand('copy'); showToast(t('copied'), anchor); } catch {}
    ta.remove();
  }

  function showErrorBanner(err) {
    if (err && (err.name === 'AbortError' || /ResizeObserver/i.test(String(err.message || err)))) return;
    const banner = $('errorBanner');
    if (banner) banner.hidden = false;
  }

  window.addEventListener('error', event => showErrorBanner(event && (event.error || event.message)));
  window.addEventListener('unhandledrejection', event => showErrorBanner(event && event.reason));

  // ---- Init ----
  function init() {
    loadBgTheme();
    applyBgTheme(bgTheme, bgCustom);
    initLanguages();
    bindControls();
    bindBgThemeControls();
    if (!restoreFromUrlOrStorage()) {
      startNewGame();
    }
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init, { once: true });
  } else {
    init();
  }
})();
