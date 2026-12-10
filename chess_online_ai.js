// 《論語象棋・墨韻》v5.0 — 象棋 AI 大腦（殘局 / 陰陽演武 / 宗師級）與 Firebase 4 碼跨機連線

// ============================================================================
// 一、 論語象棋 AI 引擎（感知反殺 / 同歸 / 替死 / 將軍 / 主動切卦與復活）
// ============================================================================
let aiThinkTimer = null;
let aiBusy = false;

function scheduleAiTurn(delay = 300) {
  if (aiThinkTimer) { clearTimeout(aiThinkTimer); aiThinkTimer = null; }
  aiThinkTimer = setTimeout(() => {
    aiThinkTimer = null;
    if (!isAiMode() || gameState !== STATE.TURN || activeTeam !== 'enemy' || aiBusy || actionLockBusy) return;
    runAiSingleMove();
  }, delay);
}

function chooseAiPostMove(u, options) {
  if (!options || !options.length) return null;
  if (u.heroId === 'p_lu') {
    // 子路貫穿：只要前方更接近玩家孔子就衝！
    const pKong = units.find(x => x.alive && x.team === 'player' && x.heroId === 'p_kong');
    if (pKong && manhattan(options[0].r, options[0].c, pKong.r, pKong.c) < manhattan(u.r, u.c, pKong.r, pKong.c)) {
      return options[0];
    }
    return null;
  }
  if (u.heroId === 'p_ranyou') {
    // 冉有打帶跑：若目前位置會被敵方白吃，立刻後退
    const safe = options.find(opt => !isTileThreatenedBy(opt.r, opt.c, 'player'));
    return safe || options[options.length - 1];
  }
  return null;
}

function isTileThreatenedBy(r, c, attackerTeam) {
  const foes = units.filter(u => u.alive && u.team === attackerTeam);
  for (const f of foes) {
    const mvs = getLegalMoves(f);
    if (mvs.some(m => m.r === r && m.c === c && (!m.outcome || ['kill', 'mutual', 'sub_kill'].includes(m.outcome.kind)))) {
      return true;
    }
  }
  return false;
}

function scoreAiCandidateMove(u, mv, tier) {
  const myVal = PIECE_TYPES[u.pieceType].aiVal;
  const isFullOpening = (activeMatch && activeMatch.mode !== 'puzzle' && plyCount <= 8);
  let sc = 0;

  if (mv.target && mv.outcome) {
    const tVal = PIECE_TYPES[mv.target.pieceType].aiVal;
    const k = mv.outcome.kind;
    if (k === 'immune') return -99999;
    if (k === 'bounce') return -180;
    if (k === 'counter') return -myVal * 1.5 - 300; // 絕不白白撞死在反殺上
    if (k === 'mutual') {
      sc += (tVal - myVal) * 1.15;
    } else if (k === 'sub_kill') {
      // 閔子騫替死並凍結我方 1 回合
      sc += PIECE_TYPES.elephant.aiVal - 160;
    } else if (k === 'kill') {
      if (mv.target.heroId === 'p_kong') return 999999; // 直接斬首孔子！
      sc += tVal; // 精準以真實子力計價（不再虛胖 1.35 倍導致亂換大子）
      if (mv.target.heroId === 'p_wo' && !mv.target.skillSealed && myVal >= 450) sc -= 140;
    }
  }

  // 推進與控中加分（炮不盲目衝底線，改重陣位與開局出子）
  const pKong = units.find(x => x.alive && x.team === 'player' && x.heroId === 'p_kong');
  if (pKong && u.pieceType !== 'king' && u.pieceType !== 'advisor' && u.pieceType !== 'elephant') {
    const dBefore = manhattan(u.r, u.c, pKong.r, pKong.c);
    const dAfter = manhattan(mv.r, mv.c, pKong.r, pKong.c);
    const advW = (u.pieceType === 'cannon') ? 4 : 11;
    sc += (dBefore - dAfter) * advW;
  }

  // 9F / 10F 完整對弈開局棋理：當頭炮、屏風馬、出直車
  if (isFullOpening && !mv.target) {
    if (u.pieceType === 'cannon' && mv.c === 4 && mv.r <= 4) sc += 72; // 當頭炮鎖中路
    if (u.pieceType === 'horse' && u.r === 0 && mv.r === 2 && (mv.c === 2 || mv.c === 6)) sc += 78; // 屏風馬護中
    if (u.pieceType === 'chariot' && u.r === 0 && (u.c === 0 || u.c === 8) && (mv.r >= 1 || mv.c === 1 || mv.c === 7)) sc += 56; // 亮車出動
    if ((u.pieceType === 'advisor' || u.pieceType === 'elephant') && mv.r <= 2 && mv.c === 4) sc += 32; // 補仕飛相
  }

  // 保護己方孔子（若正被將軍，優先逃離或吃掉威脅者）
  if (checkedKingPos && u.heroId === 'p_kong') {
    const safeAfter = !isTileThreatenedBy(mv.r, mv.c, 'player');
    sc += safeAfter ? 2500 : -2000;
  }

  // 全難度皆執行 1 步戰術預判：必解將軍、精算兌子盈虧、嚴禁虧本送大子！
  const origR = u.r, origC = u.c;
  const savedTarget = mv.target;
  u.r = mv.r; u.c = mv.c;
  if (savedTarget && mv.outcome && mv.outcome.kind === 'kill') savedTarget.alive = false;
  const danger = isTileThreatenedBy(u.r, u.c, 'player');
  const stillChecked = Boolean(checkKingUnderThreat('enemy'));
  const createsCheck = Boolean(checkKingUnderThreat('player'));
  const safeCounterAtDest = (u.heroId === 'p_zhonggong' && !u.skillSealed)
    || (getHex().id === 'zhen' && u.heroId === 'p_lu' && !u.skillSealed)
    || hasTaijiGuard(u);
  if (savedTarget) savedTarget.alive = true;
  u.r = origR; u.c = origC;

  if (stillChecked) sc -= 4200;
  if (createsCheck) sc += 220;

  if (danger) {
    // 嚴禁 9F / 10F 開局炮直接跳底換馬／送頭！
    if (isFullOpening && u.pieceType === 'cannon' && mv.target && mv.target.pieceType !== 'chariot' && mv.target.pieceType !== 'king') {
      return -3500;
    }
    if (safeCounterAtDest) {
      sc -= myVal * 0.14;
    } else {
      // 只要落點會被反吃，就必須扣足自身子力價值（9F/10F 絕不做炮換馬、車換馬這種虧本交易）
      const riskMul = (tier === 'puzzle') ? 0.92 : 1.15;
      sc -= myVal * riskMul;
      // 額外懲罰「用高價子換低價子」的蠢交換
      if (mv.target && PIECE_TYPES[mv.target.pieceType].aiVal < myVal) {
        sc -= (myVal - PIECE_TYPES[mv.target.pieceType].aiVal) * 0.8 + 120;
      }
    }
  } else if (mv.target && mv.outcome && mv.outcome.kind === 'kill') {
    // 無傷白吃額外獎勵
    sc += 95;
  }

  return sc + (Math.random() * 8);
}

async function runAiSingleMove() {
  if (!isAiMode() || gameState !== STATE.TURN || activeTeam !== 'enemy' || aiBusy) return;
  aiBusy = true;
  try {
    const tier = activeMatch?.aiTier || 'medium';
    const myUnits = units.filter(u => u.alive && u.team === 'enemy');

    // 宗師 / 中階 AI：若陣亡了車或炮且顏回可復活，優先復活大子！
    if (tier !== 'puzzle' && !checkedKingPos) {
      const hui = myUnits.find(u => u.heroId === 'p_hui' && u.activeUsesLeft > 0 && !u.skillSealed);
      if (hui && getEmptyPalaceSpots('enemy').length > 0) {
        const bigDead = graveyard.enemy.find(hid => PIECE_TYPES[DATA_UNITS[hid].pieceType].isMajor && hid !== 'p_kong');
        if (bigDead) {
          focusCameraOn(hui.r, hui.c);
          await sleep(220);
          await executeActiveRevive(hui.id, bigDead, true);
          return;
        }
      }
    }

    // 收集所有合法走法並評分
    let best = null;
    for (const u of myUnits) {
      const mvs = getLegalMoves(u);
      for (const mv of mvs) {
        if (mv.target && mv.outcome && mv.outcome.kind === 'immune') continue;
        const sc = scoreAiCandidateMove(u, mv, tier);
        if (!best || sc > best.score) best = { unit: u, mv, score: sc };
      }
    }

    // 宗師 AI：若被艮卦擋住或無好棋，孔子主動切乾卦破反殺！
    if (tier === 'master' && !lockedHexId && best && best.score < 200) {
      const kong = myUnits.find(u => u.heroId === 'p_kong' && u.activeUsesLeft > 0 && !u.skillSealed);
      if (kong && getHex().id !== 'qian' && Math.random() < 0.25) {
        focusCameraOn(kong.r, kong.c);
        await sleep(200);
        await executeActiveHexFlip(kong, 0, true);
        return;
      }
    }

    if (!best) {
      // 無子可動：自動換手
      addLog('🤖 敵軍全數受制無法移動，自動換手！', 'info');
      await finalizeTurnAfterAction('enemy');
      return;
    }

    focusCameraOn(best.unit.r, best.unit.c);
    spawnFloatText(best.unit.r, best.unit.c, `${best.unit.name}出招！`, 'info');
    await sleep(320);
    if (gameState !== STATE.TURN || activeTeam !== 'enemy') return;
    await executeMove(best.unit, best.mv.r, best.mv.c, true);
  } catch (err) {
    console.error('AI move err:', err);
  } finally {
    aiBusy = false;
  }
}

// ============================================================================
// 二、 Firebase 4 碼跨機連線（免選角、即時 15v15 論語象棋對弈＋斷線重連）
// ============================================================================
const FIREBASE_CONFIG = {
  apiKey: "AIzaSyDdCwbSSzf7-Skbcjnlx33DjPDA_chXuLc",
  authDomain: "lunyu-tactics.firebaseapp.com",
  databaseURL: "https://lunyu-tactics-default-rtdb.asia-southeast1.firebasedatabase.app",
  projectId: "lunyu-tactics",
  storageBucket: "lunyu-tactics.firebasestorage.app",
  messagingSenderId: "1016643348394",
  appId: "1:1016643348394:web:6980c28c66d455e3d42dd3",
  measurementId: "G-NNE21MVLLY"
};
let firebaseDbInstance = null;
function getFirebaseDb() {
  if (firebaseDbInstance) return firebaseDbInstance;
  if (typeof firebase === 'undefined' || !firebase.initializeApp) return null;
  try {
    if (!firebase.apps || firebase.apps.length === 0) firebase.initializeApp(FIREBASE_CONFIG);
    firebaseDbInstance = firebase.database();
    return firebaseDbInstance;
  } catch (err) { return null; }
}

const ONLINE_SESSION_KEY = 'lunyu_xiangqi_online_v50';
let onlineRoom = {
  enabled: false, roomCode: null, myTeam: null, seq: 0,
  isReplaying: false, roomRef: null,
  eventsRef: null, eventsHandler: null,
  waitingRef: null, waitingHandler: null,
  divRef: null, divHandler: null,
  snapRef: null, snapHandler: null, pendingSnapshot: null,
  connRef: null, connHandler: null,
  foePresRef: null, foePresHandler: null,
  opponentOnline: true, opponentOfflineSince: null, offlineTimer: null,
  seenKeys: new Set(), queue: [], queueBusy: false
};

function saveOnlineSession(code, team) {
  try { localStorage.setItem(ONLINE_SESSION_KEY, JSON.stringify({ code, team, ts: Date.now() })); } catch (e) {}
}
function clearOnlineSession() {
  try { localStorage.removeItem(ONLINE_SESSION_KEY); } catch (e) {}
}
function loadOnlineSession() {
  try {
    const o = JSON.parse(localStorage.getItem(ONLINE_SESSION_KEY) || 'null');
    if (!o || !o.code || !o.team || Date.now() - (o.ts || 0) > 2 * 3600 * 1000) return null;
    return o;
  } catch (e) { return null; }
}

function openOnlineArenaModal() {
  AudioManager.play('guqin');
  const msg = document.getElementById('pvpOnlineStatusMsg');
  if (msg) msg.textContent = '';
  document.getElementById('pvpOnlineIdleView').style.display = 'flex';
  document.getElementById('pvpOnlineWaitingView').style.display = 'none';
  document.getElementById('onlineArenaModal').classList.add('show');
  startArenaShowcase();
}
function closeOnlineArenaModal() {
  stopArenaShowcase();
  if (onlineRoom.waitingRef) cancelOnlineRoom();
  closeModal('onlineArenaModal');
}
function copyOnlineRoomCode() {
  if (!onlineRoom.roomCode) return;
  if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(onlineRoom.roomCode).catch(() => {});
  showInkDialog({ seal: '房', sealTone: 'info', title: `已複製房號：${onlineRoom.roomCode}`, bodyHtml: '傳給對手輸入 4 碼即可開弈！', actions: [{ label: '好的', cls: 'primary' }] });
}
function cancelOnlineRoom() {
  cleanupOnlineListeners(true);
  document.getElementById('pvpOnlineIdleView').style.display = 'flex';
  document.getElementById('pvpOnlineWaitingView').style.display = 'none';
}

function cleanupOnlineListeners(removeIfHost = false, keepSession = false) {
  const awayBtn = document.getElementById('onlineAwayEndBtn');
  if (awayBtn) awayBtn.classList.remove('show');
  if (onlineRoom.offlineTimer) { clearInterval(onlineRoom.offlineTimer); onlineRoom.offlineTimer = null; }
  if (onlineRoom.waitingRef && onlineRoom.waitingHandler) onlineRoom.waitingRef.off('value', onlineRoom.waitingHandler);
  if (onlineRoom.divRef && onlineRoom.divHandler) onlineRoom.divRef.off('value', onlineRoom.divHandler);
  if (onlineRoom.snapRef && onlineRoom.snapHandler) onlineRoom.snapRef.off('value', onlineRoom.snapHandler);
  if (typeof hideOnlineWaitToast === 'function') hideOnlineWaitToast();
  if (onlineRoom.eventsRef && onlineRoom.eventsHandler) onlineRoom.eventsRef.off('child_added', onlineRoom.eventsHandler);
  if (onlineRoom.connRef && onlineRoom.connHandler) onlineRoom.connRef.off('value', onlineRoom.connHandler);
  if (onlineRoom.foePresRef && onlineRoom.foePresHandler) onlineRoom.foePresRef.off('value', onlineRoom.foePresHandler);
  if (removeIfHost && onlineRoom.roomRef && onlineRoom.myTeam === 'player') onlineRoom.roomRef.remove().catch(() => {});
  if (!keepSession) clearOnlineSession();
  Object.assign(onlineRoom, {
    enabled: false, roomCode: null, myTeam: null, seq: 0, isReplaying: false,
    roomRef: null, eventsRef: null, eventsHandler: null, waitingRef: null, waitingHandler: null, divRef: null, divHandler: null, snapRef: null, snapHandler: null, pendingSnapshot: null,
    connRef: null, connHandler: null, foePresRef: null, foePresHandler: null,
    opponentOnline: true, opponentOfflineSince: null, queue: [], queueBusy: false
  });
  onlineRoom.seenKeys.clear();
}

async function createOnlineRoom() {
  const db = getFirebaseDb();
  const msg = document.getElementById('pvpOnlineStatusMsg');
  if (!db) { if (msg) msg.textContent = '⚠ 無法連線 Firebase，請確認網路。'; return; }
  if (msg) msg.textContent = '建立房間中…';
  try {
    let code = null;
    for (let i = 0; i < 8; i++) {
      const cand = String(1000 + Math.floor(Math.random() * 9000));
      const snap = await db.ref(`rooms/${cand}`).once('value');
      const v = snap.val();
      if (!v || Date.now() - (v.createdAt || 0) > 2 * 3600 * 1000) { code = cand; break; }
    }
    if (!code) throw new Error('暫無可用房號');
    const startHexIdx = Math.floor(Math.random() * DATA_HEXAGRAMS.length);
    const rRef = db.ref(`rooms/${code}`);
    await rRef.set({ status: 'waiting', gameType: 'xiangqi_v5', createdAt: Date.now(), startHexIdx });
    onlineRoom.enabled = true; onlineRoom.roomCode = code; onlineRoom.myTeam = 'player';
    onlineRoom.roomRef = rRef; onlineRoom.waitingRef = rRef;
    document.getElementById('pvpHostedCodeDisplay').textContent = code;
    document.getElementById('pvpOnlineIdleView').style.display = 'none';
    document.getElementById('pvpOnlineWaitingView').style.display = 'flex';
    AudioManager.play('guqin');

    onlineRoom.waitingHandler = rRef.on('value', snap => {
      const v = snap.val();
      if (v && v.status === 'ready') {
        rRef.off('value', onlineRoom.waitingHandler);
        onlineRoom.waitingRef = null; onlineRoom.waitingHandler = null;
        stopArenaShowcase();
        closeModal('onlineArenaModal');
        startOnlineMatch(v.startHexIdx || 0);
      }
    });
  } catch (err) {
    cleanupOnlineListeners(false);
    if (msg) msg.textContent = `建立失敗：${err.message || err}`;
  }
}

async function joinOnlineRoom() {
  const code = (document.getElementById('pvpJoinCodeInput')?.value || '').trim();
  const msg = document.getElementById('pvpOnlineStatusMsg');
  if (!/^\d{4}$/.test(code)) { if (msg) msg.textContent = '⚠ 請輸入 4 位數字房號！'; return; }
  const db = getFirebaseDb();
  if (!db) { if (msg) msg.textContent = '⚠ 無法連線 Firebase。'; return; }
  if (msg) msg.textContent = `正在加入房號 ${code}…`;
  try {
    const rRef = db.ref(`rooms/${code}`);
    const snap = await rRef.once('value');
    const v = snap.val();
    if (!v) { if (msg) msg.textContent = `✕ 找不到房號 ${code}`; return; }
    if (v.status !== 'waiting') { if (msg) msg.textContent = `✕ 房間 ${code} 已開戰`; return; }
    await rRef.update({ status: 'ready' });
    onlineRoom.enabled = true; onlineRoom.roomCode = code; onlineRoom.myTeam = 'enemy'; onlineRoom.roomRef = rRef;
    AudioManager.play('taiji');
    stopArenaShowcase();
    closeModal('onlineArenaModal');
    startOnlineMatch(v.startHexIdx || 0);
  } catch (err) {
    cleanupOnlineListeners(false);
    if (msg) msg.textContent = `加入失敗：${err.message || err}`;
  }
}

function startOnlineMatch(startHexIdx, skipDiv = false) {
  onlineRoom.seq = 0; onlineRoom.seenKeys.clear(); onlineRoom.queue = []; onlineRoom.queueBusy = false; onlineRoom.pendingSnapshot = null;
  saveOnlineSession(onlineRoom.roomCode, onlineRoom.myTeam);
  const evRef = onlineRoom.roomRef.child('events');
  onlineRoom.eventsRef = evRef;
  onlineRoom.eventsHandler = evRef.on('child_added', snap => {
    const k = snap.key, ev = snap.val();
    if (!ev || onlineRoom.seenKeys.has(k)) return;
    onlineRoom.seenKeys.add(k);
    if (ev.sender === onlineRoom.myTeam) return;
    onlineRoom.queue.push(ev);
    processOnlineQueue();
  });
  attachOnlineSnapshotListener(onlineRoom.roomRef);
  setupOnlinePresence();
  launchXiangqiMatch({
    mode: 'online',
    title: `跨機對弈（房號 ${onlineRoom.roomCode}）`,
    presetHexIdx: startHexIdx,
    skipDivination: skipDiv,
    tip: onlineRoom.myTeam === 'player' ? '房主請先親手擲卦定先後手與天時！' : '靜候房主擲卦定先後手與天時！'
  });
}

function sendOnlineEvent(obj) {
  if (!isOnlineMode() || !onlineRoom.eventsRef || onlineRoom.isReplaying) return;
  onlineRoom.seq = (onlineRoom.seq || 0) + 1;
  onlineRoom.eventsRef.push(Object.assign({ sender: onlineRoom.myTeam, seq: onlineRoom.seq, ts: Date.now() }, obj)).catch(() => {});
}

function pushOnlineSnapshot() {
  if (!isOnlineMode() || !onlineRoom.roomRef || onlineRoom.isReplaying || gameState === STATE.GAME_OVER) return;
  const cleanUnits = units.map(u => ({
    id: u.id, heroId: u.heroId, team: u.team, r: u.r, c: u.c, alive: u.alive,
    activeUsesLeft: u.activeUsesLeft, aguCounterUsed: u.aguCounterUsed,
    skillSealed: u.skillSealed, frozenTurns: u.frozenTurns, noCaptureTurns: u.noCaptureTurns
  }));
  onlineRoom.roomRef.child('snapshot').set({
    sender: onlineRoom.myTeam,
    seq: onlineRoom.seq, plyCount, activeTeam, hexIndex, hexCountdown, graveyard, units: cleanUnits
  }).catch(() => {});
}

function attachOnlineSnapshotListener(rRef) {
  if (!rRef) return;
  if (onlineRoom.snapRef && onlineRoom.snapHandler) {
    onlineRoom.snapRef.off('value', onlineRoom.snapHandler);
  }
  const sRef = rRef.child('snapshot');
  onlineRoom.snapRef = sRef;
  onlineRoom.snapHandler = sRef.on('value', snap => {
    const val = snap.val();
    if (!val || !Array.isArray(val.units) || !isOnlineMode() || gameState === STATE.GAME_OVER) return;
    if (val.sender === onlineRoom.myTeam) return;
    if ((val.plyCount || 1) < plyCount) return;
    if ((val.plyCount || 1) === plyCount && val.activeTeam === activeTeam && val.hexIndex === hexIndex) return;
    if (awaitingOpeningDivination || actionLockBusy || onlineRoom.queueBusy || onlineRoom.isReplaying || remotePostMovePending || postMoveUnitId) {
      onlineRoom.pendingSnapshot = val;
      return;
    }
    // 延遲 500ms 給正常動畫事件優先重播；若 500ms 後仍落後則自動快照自癒，徹底杜絕卡死！
    onlineRoom.pendingSnapshot = val;
    setTimeout(() => flushPendingOnlineSnapshot(), 520);
  });
}

function flushPendingOnlineSnapshot() {
  if (!isOnlineMode() || !onlineRoom.pendingSnapshot || gameState === STATE.GAME_OVER) return false;
  if (awaitingOpeningDivination || actionLockBusy || onlineRoom.queueBusy || onlineRoom.isReplaying || remotePostMovePending || postMoveUnitId) {
    return false;
  }
  const sn = onlineRoom.pendingSnapshot;
  onlineRoom.pendingSnapshot = null;
  if ((sn.plyCount || 1) > plyCount || ((sn.plyCount || 1) === plyCount && (sn.activeTeam !== activeTeam || sn.hexIndex !== hexIndex))) {
    applyOnlineSnapshot(sn);
    return true;
  }
  return false;
}

function applyOnlineSnapshot(sn) {
  if (!sn || !Array.isArray(sn.units)) return;
  if (typeof sn.seq === 'number' && sn.seq > onlineRoom.seq) onlineRoom.seq = sn.seq;
  plyCount = sn.plyCount || 1;
  activeTeam = sn.activeTeam || 'player';
  hexIndex = (typeof sn.hexIndex === 'number') ? sn.hexIndex : 0;
  hexCountdown = (typeof sn.hexCountdown === 'number') ? sn.hexCountdown : HEX_ROTATE_PLIES;
  graveyard = {
    player: Array.isArray(sn.graveyard?.player) ? [...sn.graveyard.player] : [],
    enemy: Array.isArray(sn.graveyard?.enemy) ? [...sn.graveyard.enemy] : []
  };
  units = sn.units.map(su => {
    const p = createPiece(su.heroId, su.team, su.r, su.c);
    Object.assign(p, su);
    return p;
  });
  selectedUnitId = null; currentLegalMoves = [];
  postMoveUnitId = null; postMoveTargets = []; remotePostMovePending = false;
  swapModeUnitId = null; swapTargetIds = [];
  actionLockBusy = false;
  gameState = STATE.TURN;
  const chk = checkKingUnderThreat(activeTeam);
  checkedKingPos = chk ? { r: chk.king.r, c: chk.king.c } : null;
  renderAll();
}

async function manualSyncOnlineBoard() {
  if (!isOnlineMode() || !onlineRoom.roomRef) return;
  try {
    const sn = (await onlineRoom.roomRef.child('snapshot').once('value')).val();
    if (sn && Array.isArray(sn.units)) {
      applyOnlineSnapshot(sn);
      addLog('🔄 已從雲端同步最新棋盤狀態！', 'taiji');
    }
  } catch (e) {}
}

async function processOnlineQueue() {
  if (onlineRoom.queueBusy || !isOnlineMode()) return;
  onlineRoom.queueBusy = true;
  try {
    while (onlineRoom.queue.length > 0 && isOnlineMode() && gameState !== STATE.GAME_OVER) {
      while (actionLockBusy || awaitingOpeningDivination || postMoveUnitId) {
        if (!isOnlineMode() || gameState === STATE.GAME_OVER) return;
        await sleep(60);
      }
      const ev = onlineRoom.queue.shift();
      if (ev.seq && ev.seq > onlineRoom.seq) onlineRoom.seq = ev.seq;
      onlineRoom.isReplaying = true;
      try {
        // 重播前校對天時卦象，避免兩端卦象不同步導致誤判
        if (typeof ev.hexIndex === 'number' && ev.type === 'move') {
          hexIndex = ev.hexIndex;
        }
        if (typeof ev.hexCountdown === 'number' && ev.type === 'move') {
          hexCountdown = ev.hexCountdown;
        }
        if (ev.type === 'forfeit') {
          clearOnlineSession();
          gameState = STATE.GAME_OVER;
          document.getElementById('endTitle').textContent = '🏆 對手認輸・不戰而勝！';
          document.getElementById('endSubtitle').textContent = '對方已主動撤退離場。';
          document.getElementById('endOverlay').classList.add('show');
          break;
        } else if (ev.type === 'move') {
          const u = getUnitById(ev.unitId);
          if (u) await executeMove(u, ev.tr, ev.tc, true);
        } else if (ev.type === 'post_move') {
          const u = getUnitById(ev.unitId);
          remotePostMovePending = false;
          if (u) {
            actionLockBusy = true;
            try {
              VfxEngine.spawnDashTrail(u.r, u.c, ev.tr, ev.tc, '#f0a45d');
              await glideUnitTo(u, ev.tr, ev.tc, false, 0.20);
              spawnFloatText(u.r, u.c, u.heroId === 'p_lu' ? '貫穿！' : '打帶跑！', 'taiji');
              await finalizeTurnAfterAction(u.team);
            } finally {
              actionLockBusy = false;
            }
          }
        } else if (ev.type === 'post_stay') {
          const u = getUnitById(ev.unitId);
          remotePostMovePending = false;
          if (u) {
            actionLockBusy = true;
            try {
              await finalizeTurnAfterAction(u.team);
            } finally {
              actionLockBusy = false;
            }
          }
        } else if (ev.type === 'hex_flip') {
          const u = getUnitById(ev.unitId);
          if (u) await executeActiveHexFlip(u, ev.hexIdx, true);
        } else if (ev.type === 'revive') {
          await executeActiveRevive(ev.unitId, ev.heroId, true);
        } else if (ev.type === 'swap') {
          await executeActiveSwap(ev.unitId, ev.allyId, true);
        }
      } catch (err) {
        console.error('Online replay err:', err);
        actionLockBusy = false;
        remotePostMovePending = false;
        gameState = STATE.TURN;
      } finally {
        onlineRoom.isReplaying = false;
      }
    }
  } finally {
    onlineRoom.queueBusy = false;
    setTimeout(() => flushPendingOnlineSnapshot(), 60);
  }
}

function setupOnlinePresence() {
  const db = getFirebaseDb();
  if (!db || !onlineRoom.roomRef || !onlineRoom.myTeam) return;
  const myPres = onlineRoom.roomRef.child(`presence/${onlineRoom.myTeam}`);
  const foeT = onlineRoom.myTeam === 'player' ? 'enemy' : 'player';
  const foePres = onlineRoom.roomRef.child(`presence/${foeT}`);
  onlineRoom.connRef = db.ref('.info/connected');
  onlineRoom.connHandler = onlineRoom.connRef.on('value', s => {
    if (s.val()) {
      myPres.onDisconnect().set({ online: false, ts: Date.now() }).catch(() => {});
      myPres.set({ online: true, ts: Date.now() }).catch(() => {});
    }
  });
  onlineRoom.foePresRef = foePres;
  onlineRoom.foePresHandler = foePres.on('value', s => {
    const v = s.val();
    onlineRoom.opponentOnline = !v || v.online !== false;
    if (onlineRoom.opponentOnline) onlineRoom.opponentOfflineSince = null;
    else if (!onlineRoom.opponentOfflineSince) onlineRoom.opponentOfflineSince = v.ts || Date.now();
    if (currentScene === 'battle') renderTopBar();
  });
  onlineRoom.offlineTimer = setInterval(() => {
    const btn = document.getElementById('onlineAwayEndBtn');
    if (!btn || !isOnlineMode() || gameState === STATE.GAME_OVER) return;
    btn.classList.toggle('show', Boolean(!onlineRoom.opponentOnline && onlineRoom.opponentOfflineSince && Date.now() - onlineRoom.opponentOfflineSince >= 45000));
  }, 3000);
}

function confirmEndOfflineMatch() {
  if (!isOnlineMode() || gameState === STATE.GAME_OVER) return;
  showInkDialog({
    seal: '離', sealTone: 'warn', title: '對手離線超過 45 秒',
    bodyHtml: '是否結束本局並判你獲勝？',
    actions: [
      { label: '繼續等待' },
      { label: '結束並判勝', cls: 'primary', onClick: () => {
        gameState = STATE.GAME_OVER; clearOnlineSession();
        document.getElementById('endTitle').textContent = '🏆 對手逾時離線・獲勝！';
        document.getElementById('endSubtitle').textContent = '對手離線逾時未歸，已結束本局。';
        document.getElementById('endOverlay').classList.add('show');
      }}
    ]
  });
}

async function checkPendingOnlineReconnect() {
  const sess = loadOnlineSession();
  if (!sess) return;
  const db = getFirebaseDb();
  if (!db) return;
  try {
    const v = (await db.ref(`rooms/${sess.code}`).once('value')).val();
    if (!v || v.status !== 'ready' || !v.snapshot) { clearOnlineSession(); return; }
    showInkDialog({
      seal: '連', sealTone: 'info', title: `偵測到未結束的象棋對弈（房號 ${sess.code}）`,
      bodyHtml: `是否立即重連回到房號 <strong>${sess.code}</strong> 的戰局？`,
      actions: [
        { label: '放棄', cls: 'danger', onClick: () => clearOnlineSession() },
        { label: '⚡ 立即重連', cls: 'primary', onClick: () => {
          onlineRoom.enabled = true; onlineRoom.roomCode = sess.code; onlineRoom.myTeam = sess.team;
          onlineRoom.roomRef = db.ref(`rooms/${sess.code}`);
          startOnlineMatch(v.startHexIdx || 0, true);
          const sn = v.snapshot;
          if (sn && Array.isArray(sn.units)) {
            plyCount = sn.plyCount || 1; activeTeam = sn.activeTeam || 'player';
            hexIndex = sn.hexIndex || 0; hexCountdown = sn.hexCountdown || HEX_ROTATE_PLIES;
            graveyard = sn.graveyard || { player: [], enemy: [] };
            units = sn.units.map(su => {
              const p = createPiece(su.heroId, su.team, su.r, su.c);
              Object.assign(p, su);
              return p;
            });
            renderAll();
          }
        }}
      ]
    });
  } catch (e) {}
}


// ============================================================================
// 三、 演武之塔・實時像素演武台（15 位孔門名將真實精靈圖輪流施展專屬大絕）
// ============================================================================
let arenaShowcaseRaf = null;
let arenaShowcaseState = null;

function startArenaShowcase() {
  stopArenaShowcase();
  const cvs = document.getElementById('arenaStageCanvas');
  if (!cvs) return;
  arenaShowcaseState = {
    idx: 0,
    phase: 'enter', // 'enter' | 'cast' | 'recover' | 'exit'
    phaseT: 0,
    animFrame: 0,
    animTimer: 0,
    shakeT: 0,
    flashAlpha: 0,
    particles: [],
    lastTs: 0,
    dummyHitT: 0
  };
  syncArenaShowcaseLabels();
  const loop = (ts) => {
    const st = arenaShowcaseState;
    if (!st) return;
    if (!st.lastTs) st.lastTs = ts;
    const dt = Math.min(0.05, (ts - st.lastTs) / 1000);
    st.lastTs = ts;
    updateArenaShowcase(st, dt);
    drawArenaShowcase(cvs, st, ts);
    arenaShowcaseRaf = requestAnimationFrame(loop);
  };
  arenaShowcaseRaf = requestAnimationFrame(loop);
}

function stopArenaShowcase() {
  if (arenaShowcaseRaf) {
    cancelAnimationFrame(arenaShowcaseRaf);
    arenaShowcaseRaf = null;
  }
  arenaShowcaseState = null;
}

function nextArenaShowcaseHero() {
  if (!arenaShowcaseState) return;
  arenaShowcaseState.idx = (arenaShowcaseState.idx + 1) % ALL_PLAYER_IDS.length;
  arenaShowcaseState.phase = 'enter';
  arenaShowcaseState.phaseT = 0;
  arenaShowcaseState.animFrame = 0;
  arenaShowcaseState.animTimer = 0;
  arenaShowcaseState.particles = [];
  arenaShowcaseState.shakeT = 0;
  arenaShowcaseState.flashAlpha = 0;
  arenaShowcaseState.dummyHitT = 0;
  AudioManager.play('click');
  syncArenaShowcaseLabels();
}

function syncArenaShowcaseLabels() {
  const st = arenaShowcaseState;
  if (!st) return;
  const hid = ALL_PLAYER_IDS[st.idx];
  const tpl = DATA_UNITS[hid];
  if (!tpl) return;
  const pt = PIECE_TYPES[tpl.pieceType];
  const tagEl = document.getElementById('arenaStageHeroTag');
  const cntEl = document.getElementById('arenaStageCounter');
  const ultEl = document.getElementById('arenaStageUltName');
  const skEl = document.getElementById('arenaStageSkillLine');
  const banEl = document.getElementById('arenaStageUltBanner');
  if (tagEl) tagEl.textContent = `${pt.stamp}・${tpl.name}（${tpl.yinYang}）`;
  if (cntEl) cntEl.textContent = `${st.idx + 1} / ${ALL_PLAYER_IDS.length}・點擊切角 ›`;
  if (ultEl) {
    ultEl.textContent = tpl.ultTitle;
    ultEl.style.color = tpl.ultColor || '#ecd29b';
  }
  if (skEl) skEl.textContent = `【${tpl.skillName}】${tpl.skillDesc.slice(0, 26)}${tpl.skillDesc.length > 26 ? '…' : ''}`;
  if (banEl) banEl.classList.remove('casting');
}

function spawnArenaStageParticles(st, x, y, color, count = 18, shape = 'dot') {
  for (let i = 0; i < count; i++) {
    const a = Math.random() * Math.PI * 2;
    const spd = 40 + Math.random() * 140;
    st.particles.push({
      x: x + (Math.random() - 0.5) * 20,
      y: y + (Math.random() - 0.5) * 20,
      vx: Math.cos(a) * spd,
      vy: Math.sin(a) * spd - 20,
      size: 2.2 + Math.random() * 4.2,
      color: i % 3 === 0 ? '#fff5dc' : (i % 3 === 1 ? color : '#141312'),
      t: 0,
      dur: 0.35 + Math.random() * 0.35,
      shape
    });
  }
}

function updateArenaShowcase(st, dt) {
  const hid = ALL_PLAYER_IDS[st.idx];
  const tpl = DATA_UNITS[hid];
  const style = tpl?.vfxStyle || 'lu_pierce';
  const color = tpl?.ultColor || '#ecd29b';
  const isCastAnim = ['kong_beam', 'zixia_beam', 'domain_pillar', 'frost_domain', 'boniu_curse', 'gong_gold', 'ripple_seal', 'ziyou_music'].includes(style);
  const actAnimName = isCastAnim ? 'cast' : 'attack';

  st.phaseT += dt;
  if (st.shakeT > 0) st.shakeT = Math.max(0, st.shakeT - dt);
  if (st.flashAlpha > 0) st.flashAlpha = Math.max(0, st.flashAlpha - dt * 2.8);
  if (st.dummyHitT > 0) st.dummyHitT = Math.max(0, st.dummyHitT - dt);

  // 更新粒子
  for (let i = st.particles.length - 1; i >= 0; i--) {
    const p = st.particles[i];
    p.t += dt;
    if (p.t >= p.dur) { st.particles.splice(i, 1); continue; }
    p.x += p.vx * dt; p.y += p.vy * dt;
    p.vx *= 0.93; p.vy *= 0.93;
  }

  let curAnim = 'idle';
  if (st.phase === 'enter') {
    curAnim = 'walk';
    if (st.phaseT >= 0.48) {
      st.phase = 'cast';
      st.phaseT = 0;
      st.animFrame = 0;
      st.animTimer = 0;
      st.shakeT = 0.24;
      st.flashAlpha = 0.52;
      st.dummyHitT = 0.35;
      spawnArenaStageParticles(st, 286, 126, color, 20, style === 'nanzi_petal' ? 'petal' : 'dot');
      const banEl = document.getElementById('arenaStageUltBanner');
      if (banEl) banEl.classList.add('casting');
    }
  } else if (st.phase === 'cast') {
    curAnim = actAnimName;
    if (st.phaseT >= 1.15) {
      st.phase = 'recover';
      st.phaseT = 0;
      st.animFrame = 0;
      st.animTimer = 0;
      const banEl = document.getElementById('arenaStageUltBanner');
      if (banEl) banEl.classList.remove('casting');
    }
  } else if (st.phase === 'recover') {
    curAnim = 'idle';
    if (st.phaseT >= 0.55) {
      st.phase = 'exit';
      st.phaseT = 0;
      st.animFrame = 0;
      st.animTimer = 0;
    }
  } else if (st.phase === 'exit') {
    curAnim = 'walk';
    if (st.phaseT >= 0.38) {
      st.idx = (st.idx + 1) % ALL_PLAYER_IDS.length;
      st.phase = 'enter';
      st.phaseT = 0;
      st.animFrame = 0;
      st.animTimer = 0;
      st.particles = [];
      syncArenaShowcaseLabels();
    }
  }

  const def = ANIM_DEFS[curAnim] || ANIM_DEFS.idle;
  st.animTimer += dt;
  if (st.animTimer >= 1 / def.fps) {
    st.animTimer -= 1 / def.fps;
    st.animFrame++;
    if (st.animFrame >= def.count) {
      st.animFrame = def.loop ? 0 : (def.count - 1);
    }
  }
}

function drawArenaShowcase(cvs, st, ts) {
  const ctx = cvs.getContext('2d');
  const W = cvs.width, H = cvs.height;
  ctx.clearRect(0, 0, W, H);

  const hid = ALL_PLAYER_IDS[st.idx];
  const tpl = DATA_UNITS[hid];
  if (!tpl) return;
  const style = tpl.vfxStyle || 'lu_pierce';
  const color = tpl.ultColor || '#ecd29b';
  const glyph = tpl.ultGlyph || tpl.char;

  ctx.save();
  // 施放大絕時微震屏
  if (st.shakeT > 0) {
    const mag = (st.shakeT / 0.24) * 5;
    ctx.translate((Math.random() - 0.5) * mag * 2, (Math.random() - 0.5) * mag * 2);
  }

  // 1. 暗黑水墨演武夜空＋遠山剪影
  const bgGrad = ctx.createLinearGradient(0, 0, 0, H);
  bgGrad.addColorStop(0, '#0a0d11');
  bgGrad.addColorStop(0.55, '#171614');
  bgGrad.addColorStop(1, '#0c0b0a');
  ctx.fillStyle = bgGrad;
  ctx.fillRect(0, 0, W, H);

  // 水墨遠山
  ctx.fillStyle = 'rgba(28, 34, 38, 0.55)';
  ctx.beginPath();
  ctx.moveTo(0, 124); ctx.quadraticCurveTo(65, 62, 140, 108);
  ctx.quadraticCurveTo(220, 48, 300, 102);
  ctx.quadraticCurveTo(365, 64, W, 118);
  ctx.lineTo(W, H); ctx.lineTo(0, H); ctx.closePath();
  ctx.fill();

  // 背景淡金光暈（隨角色屬性變色）
  const halo = ctx.createRadialGradient(W * 0.5, 96, 12, W * 0.5, 96, 175);
  halo.addColorStop(0, st.phase === 'cast' ? 'rgba(236, 210, 155, 0.24)' : 'rgba(212, 175, 106, 0.11)');
  halo.addColorStop(1, 'rgba(0, 0, 0, 0)');
  ctx.fillStyle = halo;
  ctx.fillRect(0, 0, W, H);

  // 兩側紅燈籠微光
  [36, W - 36].forEach(lx => {
    const lg = ctx.createRadialGradient(lx, 54, 2, lx, 54, 34);
    lg.addColorStop(0, 'rgba(255, 198, 105, 0.42)');
    lg.addColorStop(1, 'rgba(200, 62, 55, 0)');
    ctx.fillStyle = lg;
    ctx.fillRect(lx - 36, 18, 72, 72);
    ctx.fillStyle = '#a82822';
    ctx.strokeStyle = '#ecd29b';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.roundRect ? ctx.roundRect(lx - 7, 42, 14, 20, 5) : ctx.rect(lx - 7, 42, 14, 20);
    ctx.fill(); ctx.stroke();
  });

  // 2. 中央青石圓形演武台＋太極八卦地紋
  ctx.save();
  ctx.beginPath();
  ctx.ellipse(W * 0.5, 158, 182, 46, 0, 0, Math.PI * 2);
  const stageGrad = ctx.createRadialGradient(W * 0.5, 146, 16, W * 0.5, 158, 185);
  stageGrad.addColorStop(0, '#2c2822');
  stageGrad.addColorStop(0.75, '#1c1a16');
  stageGrad.addColorStop(1, '#100f0d');
  ctx.fillStyle = stageGrad;
  ctx.fill();
  ctx.lineWidth = 2.5;
  ctx.strokeStyle = st.phase === 'cast' ? color : '#7a633d';
  ctx.stroke();

  // 內圈八卦虛線
  ctx.setLineDash([7, 6]);
  ctx.lineWidth = 1.3;
  ctx.strokeStyle = 'rgba(212, 175, 106, 0.35)';
  ctx.beginPath();
  ctx.ellipse(W * 0.5, 158, 134, 32, 0, 0, Math.PI * 2);
  ctx.stroke();
  ctx.setLineDash([]);

  // 演武台石階底座邊緣
  ctx.fillStyle = '#141210';
  ctx.fillRect(W * 0.5 - 120, 198, 240, 16);
  ctx.strokeStyle = 'rgba(212, 175, 106, 0.25)';
  ctx.lineWidth = 1;
  ctx.strokeRect(W * 0.5 - 120, 198, 240, 16);
  ctx.restore();

  // 3. 右側練功木人靶（受擊會震動與閃白！）
  const dummyX = 294 + (st.dummyHitT > 0 ? Math.sin(ts * 0.14) * 6 : 0);
  const dummyY = 148;
  ctx.save();
  // 底座陰影
  ctx.fillStyle = 'rgba(0,0,0,0.55)';
  ctx.beginPath(); ctx.ellipse(dummyX, dummyY + 12, 22, 7, 0, 0, Math.PI * 2); ctx.fill();
  // 靶柱與甲冑木人
  ctx.fillStyle = st.dummyHitT > 0.18 ? '#fff2d6' : '#4a3522';
  ctx.strokeStyle = st.dummyHitT > 0.18 ? color : '#8c6d3b';
  ctx.lineWidth = 2;
  ctx.fillRect(dummyX - 6, dummyY - 36, 12, 48);
  ctx.strokeRect(dummyX - 6, dummyY - 36, 12, 48);
  // 橫木臂
  ctx.fillRect(dummyX - 20, dummyY - 24, 40, 8);
  ctx.strokeRect(dummyX - 20, dummyY - 24, 40, 8);
  // 靶頭
  ctx.beginPath(); ctx.arc(dummyX, dummyY - 44, 11, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
  ctx.fillStyle = '#ecd29b';
  ctx.font = '900 11px "Noto Serif TC", serif';
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.fillText('靶', dummyX, dummyY - 44);
  ctx.restore();

  // 4. 計算角色站位與透明度
  let heroX = 136, heroY = 114, heroAlpha = 1;
  let curAnim = 'idle';
  const isCastAnim = ['kong_beam', 'zixia_beam', 'domain_pillar', 'frost_domain', 'boniu_curse', 'gong_gold', 'ripple_seal', 'ziyou_music'].includes(style);
  if (st.phase === 'enter') {
    const p = Math.min(1, st.phaseT / 0.48);
    const ease = 1 - Math.pow(1 - p, 3);
    heroX = 36 + (136 - 36) * ease;
    heroAlpha = Math.min(1, p * 2.2);
    curAnim = 'walk';
  } else if (st.phase === 'cast') {
    curAnim = isCastAnim ? 'cast' : 'attack';
    // 近戰角色微微前衝
    if (!isCastAnim && st.phaseT < 0.35) {
      heroX = 136 + Math.sin((st.phaseT / 0.35) * Math.PI) * 42;
    }
  } else if (st.phase === 'exit') {
    const p = Math.min(1, st.phaseT / 0.38);
    heroX = 136 - p * 85;
    heroAlpha = Math.max(0, 1 - p);
    curAnim = 'walk';
  }

  // 5. 繪製真實像素名將精靈圖（100% 沿用玩家自己的 128×128 圖集！）
  const sheet = getSpriteSheetFor(hid);
  ctx.save();
  ctx.globalAlpha = heroAlpha;
  // 腳底光影
  ctx.fillStyle = 'rgba(0,0,0,0.58)';
  ctx.beginPath(); ctx.ellipse(heroX, 160, 28, 9, 0, 0, Math.PI * 2); ctx.fill();
  if (sheet) {
    ctx.imageSmoothingEnabled = false;
    const def = ANIM_DEFS[curAnim] || ANIM_DEFS.idle;
    const fIdx = def.start + (st.animFrame % def.count);
    const sx = (fIdx % 6) * 128, sy = Math.floor(fIdx / 6) * 128;
    const drawSize = 116;
    ctx.drawImage(sheet, sx, sy, 128, 128, heroX - drawSize / 2, heroY - drawSize / 2 + 4, drawSize, drawSize);
  } else {
    ctx.fillStyle = tpl.color;
    ctx.strokeStyle = '#ecd29b';
    ctx.lineWidth = 3;
    ctx.beginPath(); ctx.arc(heroX, 126, 26, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
    ctx.fillStyle = '#fff';
    ctx.font = '900 24px "Noto Serif TC", serif';
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText(tpl.char, heroX, 128);
  }
  ctx.restore();

  // 6. 施放階段：繪製該角色專屬水墨大絕特效！
  if (st.phase === 'cast') {
    const prog = Math.min(1, st.phaseT / 1.15);
    const alpha = prog < 0.15 ? prog / 0.15 : Math.max(0, 1 - Math.pow((prog - 0.15) / 0.85, 1.35));
    const tx = 294, ty = 128;

    ctx.save();
    ctx.globalAlpha = alpha;
    if (style === 'kong_beam' || style === 'zixia_beam') {
      // 竹簡＋貫穿光束＋天柱
      if (style === 'kong_beam') {
        for (let b = 0; b < 3; b++) {
          const bx = heroX + 42 + b * 44;
          ctx.fillStyle = 'rgba(20,16,12,0.85)'; ctx.strokeStyle = color; ctx.lineWidth = 2;
          ctx.fillRect(bx - 6, ty - 18, 12, 34); ctx.strokeRect(bx - 6, ty - 18, 12, 34);
        }
      }
      ctx.lineCap = 'round';
      ctx.strokeStyle = '#090a0b'; ctx.lineWidth = 30 * (1 - prog * 0.55);
      ctx.beginPath(); ctx.moveTo(heroX + 26, ty); ctx.lineTo(tx + 38, ty); ctx.stroke();
      ctx.globalCompositeOperation = 'lighter';
      ctx.strokeStyle = color; ctx.lineWidth = 20 * (1 - prog * 0.55);
      ctx.beginPath(); ctx.moveTo(heroX + 26, ty); ctx.lineTo(tx + 38, ty); ctx.stroke();
      ctx.strokeStyle = '#fffaf0'; ctx.lineWidth = 7 * (1 - prog * 0.65);
      ctx.beginPath(); ctx.moveTo(heroX + 26, ty); ctx.lineTo(tx + 38, ty); ctx.stroke();
    } else if (style === 'lu_pierce' || style === 'agu_dash') {
      // 猛槍貫穿 / 疾風殘影十字斬
      ctx.lineCap = 'round';
      ctx.strokeStyle = color; ctx.lineWidth = 14 * (1 - prog * 0.5);
      ctx.beginPath(); ctx.moveTo(heroX + 16, ty); ctx.lineTo(tx + 30, ty); ctx.stroke();
      ctx.translate(tx, ty);
      [-0.72, 0.72].forEach(rot => {
        ctx.save(); ctx.rotate(rot);
        ctx.strokeStyle = color; ctx.lineWidth = 9 * (1 - prog * 0.5);
        ctx.beginPath(); ctx.moveTo(-48, 0); ctx.lineTo(48, 0); ctx.stroke();
        ctx.strokeStyle = '#fffaf0'; ctx.lineWidth = 3;
        ctx.beginPath(); ctx.moveTo(-40, 0); ctx.lineTo(40, 0); ctx.stroke();
        ctx.restore();
      });
    } else if (style === 'taishan_claw') {
      // 猛虎三道血爪
      ctx.translate(tx, ty); ctx.rotate(-0.52);
      for (let k = -1; k <= 1; k++) {
        ctx.strokeStyle = '#0b0c0d'; ctx.lineWidth = 9; ctx.lineCap = 'round';
        ctx.beginPath(); ctx.moveTo(-36, k * 14); ctx.lineTo(44, k * 14); ctx.stroke();
        ctx.strokeStyle = '#e04840'; ctx.lineWidth = 4;
        ctx.beginPath(); ctx.moveTo(-36, k * 14); ctx.lineTo(44, k * 14); ctx.stroke();
      }
    } else if (style === 'nanzi_petal') {
      // 紅粉花瓣十字斬
      ctx.translate(tx, ty);
      [-0.7, 0.7].forEach(rot => {
        ctx.save(); ctx.rotate(rot);
        ctx.strokeStyle = '#e0827c'; ctx.lineWidth = 8 * (1 - prog * 0.5);
        ctx.beginPath(); ctx.moveTo(-46, 0); ctx.lineTo(46, 0); ctx.stroke();
        ctx.restore();
      });
    } else if (style === 'ranyou_rain') {
      // 萬箭齊發斜落箭雨
      for (let a = 0; a < 9; a++) {
        const ax = tx - 46 + a * 12;
        const ay = 34 + ((prog * 220 + a * 28) % 130);
        ctx.strokeStyle = a % 2 === 0 ? '#ecd29b' : color; ctx.lineWidth = 2.6;
        ctx.beginPath(); ctx.moveTo(ax - 24, ay - 36); ctx.lineTo(ax, ay); ctx.stroke();
      }
    } else {
      // 天柱＋八卦領域擴散（仲弓、閔子騫、冉伯牛、顏回、顏徵在、子貢、宰我、子游）
      ctx.globalCompositeOperation = 'lighter';
      const pw = 34 * (1 - prog * 0.5);
      const pg = ctx.createLinearGradient(tx - pw, ty, tx + pw, ty);
      pg.addColorStop(0, 'rgba(0,0,0,0)'); pg.addColorStop(0.5, color); pg.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = pg; ctx.fillRect(tx - pw, 0, pw * 2, ty + 32);
      ctx.strokeStyle = color; ctx.lineWidth = 3;
      ctx.beginPath(); ctx.ellipse(tx, 154, 24 + prog * 56, 10 + prog * 18, 0, 0, Math.PI * 2); ctx.stroke();
    }
    ctx.restore();

    // 炸出書法墨印大字
    ctx.save();
    const gScale = prog < 0.2 ? (1.45 - prog * 2.2) : (1.0 + prog * 0.12);
    ctx.translate(tx, ty - 24);
    ctx.scale(gScale, gScale);
    ctx.globalAlpha = alpha;
    ctx.font = '900 50px "Noto Serif TC", "KaiTi", serif';
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.strokeStyle = '#09090b'; ctx.lineWidth = 7; ctx.strokeText(glyph, 0, 0);
    ctx.fillStyle = color; ctx.fillText(glyph, 0, 0);
    ctx.restore();
  }

  // 7. 水墨粒子
  for (let i = 0; i < st.particles.length; i++) {
    const p = st.particles[i];
    ctx.save();
    ctx.globalAlpha = Math.max(0, 1 - p.t / p.dur);
    ctx.fillStyle = p.color;
    ctx.beginPath();
    if (p.shape === 'petal') ctx.ellipse(p.x, p.y, p.size * 1.4, p.size * 0.65, p.t * 5, 0, Math.PI * 2);
    else ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  // 8. 瞬閃白光
  if (st.flashAlpha > 0) {
    ctx.fillStyle = `rgba(255, 248, 232, ${st.flashAlpha.toFixed(2)})`;
    ctx.fillRect(0, 0, W, H);
  }
  ctx.restore();
}
