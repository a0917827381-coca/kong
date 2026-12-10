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
  let sc = 0;

  if (mv.target && mv.outcome) {
    const tVal = PIECE_TYPES[mv.target.pieceType].aiVal;
    const k = mv.outcome.kind;
    if (k === 'immune') return -99999;
    if (k === 'bounce') return -120;
    if (k === 'counter') return -myVal * 1.4 - 200; // 絕不白白撞死在反殺上
    if (k === 'mutual') {
      sc += (tVal - myVal) * 1.15;
    } else if (k === 'sub_kill') {
      // 閔子騫替死並凍結我方 1 回合
      sc += PIECE_TYPES.elephant.aiVal - 140;
    } else if (k === 'kill') {
      sc += tVal * 1.35;
      if (mv.target.heroId === 'p_kong') return 999999; // 直接斬首孔子！
      if (mv.target.heroId === 'p_wo' && !mv.target.skillSealed && myVal >= 450) sc -= 120;
    }
  }

  // 推進與控中加分
  const pKong = units.find(x => x.alive && x.team === 'player' && x.heroId === 'p_kong');
  if (pKong && u.pieceType !== 'king' && u.pieceType !== 'advisor' && u.pieceType !== 'elephant') {
    const dBefore = manhattan(u.r, u.c, pKong.r, pKong.c);
    const dAfter = manhattan(mv.r, mv.c, pKong.r, pKong.c);
    sc += (dBefore - dAfter) * 14;
  }

  // 保護己方孔子（若正被將軍，優先逃離或吃掉威脅者）
  if (checkedKingPos && u.heroId === 'p_kong') {
    const safeAfter = !isTileThreatenedBy(mv.r, mv.c, 'player');
    sc += safeAfter ? 2500 : -2000;
  }

  // 中階 / 宗師級：避免走完後白送大子（簡易 1 步安全檢查）
  if (tier !== 'puzzle') {
    const origR = u.r, origC = u.c;
    const savedTarget = mv.target;
    u.r = mv.r; u.c = mv.c;
    if (savedTarget && mv.outcome && mv.outcome.kind === 'kill') savedTarget.alive = false;
    const danger = isTileThreatenedBy(u.r, u.c, 'player');
    const stillChecked = Boolean(checkKingUnderThreat('enemy'));
    if (savedTarget) savedTarget.alive = true;
    u.r = origR; u.c = origC;

    if (stillChecked) sc -= 3500;
    if (danger) {
      // 若落點有太極護體或仲弓反殺則不怕近戰威脅
      const safeCounter = (u.heroId === 'p_zhonggong' && !u.skillSealed) || (getHex().id === 'zhen' && u.heroId === 'p_lu' && !u.skillSealed);
      sc -= safeCounter ? (myVal * 0.15) : (myVal * (tier === 'master' ? 0.82 : 0.55));
    }
  } else {
    // 殘局層略微帶隨機性，讓玩家有爽快破陣體驗
    sc += (Math.random() - 0.5) * 40;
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
}
function closeOnlineArenaModal() {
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
  if (onlineRoom.eventsRef && onlineRoom.eventsHandler) onlineRoom.eventsRef.off('child_added', onlineRoom.eventsHandler);
  if (onlineRoom.connRef && onlineRoom.connHandler) onlineRoom.connRef.off('value', onlineRoom.connHandler);
  if (onlineRoom.foePresRef && onlineRoom.foePresHandler) onlineRoom.foePresRef.off('value', onlineRoom.foePresHandler);
  if (removeIfHost && onlineRoom.roomRef && onlineRoom.myTeam === 'player') onlineRoom.roomRef.remove().catch(() => {});
  if (!keepSession) clearOnlineSession();
  Object.assign(onlineRoom, {
    enabled: false, roomCode: null, myTeam: null, seq: 0, isReplaying: false,
    roomRef: null, eventsRef: null, eventsHandler: null, waitingRef: null, waitingHandler: null,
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
      const snap = await db.ref(`xq_rooms/${cand}`).once('value');
      const v = snap.val();
      if (!v || Date.now() - (v.createdAt || 0) > 2 * 3600 * 1000) { code = cand; break; }
    }
    if (!code) throw new Error('暫無可用房號');
    const startHexIdx = Math.floor(Math.random() * DATA_HEXAGRAMS.length);
    const rRef = db.ref(`xq_rooms/${code}`);
    await rRef.set({ status: 'waiting', createdAt: Date.now(), startHexIdx });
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
    const rRef = db.ref(`xq_rooms/${code}`);
    const snap = await rRef.once('value');
    const v = snap.val();
    if (!v) { if (msg) msg.textContent = `✕ 找不到房號 ${code}`; return; }
    if (v.status !== 'waiting') { if (msg) msg.textContent = `✕ 房間 ${code} 已開戰`; return; }
    await rRef.update({ status: 'ready' });
    onlineRoom.enabled = true; onlineRoom.roomCode = code; onlineRoom.myTeam = 'enemy'; onlineRoom.roomRef = rRef;
    AudioManager.play('taiji');
    closeModal('onlineArenaModal');
    startOnlineMatch(v.startHexIdx || 0);
  } catch (err) {
    cleanupOnlineListeners(false);
    if (msg) msg.textContent = `加入失敗：${err.message || err}`;
  }
}

function startOnlineMatch(startHexIdx) {
  onlineRoom.seq = 0; onlineRoom.seenKeys.clear(); onlineRoom.queue = []; onlineRoom.queueBusy = false;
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
  setupOnlinePresence();
  launchXiangqiMatch({
    mode: 'online',
    title: `跨機對弈（房號 ${onlineRoom.roomCode}）`,
    presetHexIdx: startHexIdx,
    tip: onlineRoom.myTeam === 'player' ? '你是先手（南軍），請先走第一步！' : '你是後手（北軍），已自動翻轉視角！'
  });
}

function sendOnlineEvent(obj) {
  if (!isOnlineMode() || !onlineRoom.eventsRef || onlineRoom.isReplaying) return;
  onlineRoom.seq++;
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
    seq: onlineRoom.seq, plyCount, activeTeam, hexIndex, hexCountdown, graveyard, units: cleanUnits
  }).catch(() => {});
}

async function processOnlineQueue() {
  if (onlineRoom.queueBusy || !isOnlineMode()) return;
  onlineRoom.queueBusy = true;
  try {
    while (onlineRoom.queue.length > 0 && isOnlineMode() && gameState !== STATE.GAME_OVER) {
      while (actionLockBusy) await sleep(60);
      const ev = onlineRoom.queue.shift();
      onlineRoom.isReplaying = true;
      try {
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
          if (u) {
            VfxEngine.spawnDashTrail(u.r, u.c, ev.tr, ev.tc, '#f0a45d');
            await glideUnitTo(u, ev.tr, ev.tc, false, 0.20);
            renderAll();
          }
        } else if (ev.type === 'hex_flip') {
          const u = getUnitById(ev.unitId);
          if (u) await executeActiveHexFlip(u, ev.hexIdx, true);
        } else if (ev.type === 'revive') {
          await executeActiveRevive(ev.unitId, ev.heroId, true);
        } else if (ev.type === 'swap') {
          await executeActiveSwap(ev.unitId, ev.allyId, true);
        }
      } finally {
        onlineRoom.isReplaying = false;
      }
    }
  } finally {
    onlineRoom.queueBusy = false;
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
    const v = (await db.ref(`xq_rooms/${sess.code}`).once('value')).val();
    if (!v || v.status !== 'ready' || !v.snapshot) { clearOnlineSession(); return; }
    showInkDialog({
      seal: '連', sealTone: 'info', title: `偵測到未結束的象棋對弈（房號 ${sess.code}）`,
      bodyHtml: `是否立即重連回到房號 <strong>${sess.code}</strong> 的戰局？`,
      actions: [
        { label: '放棄', cls: 'danger', onClick: () => clearOnlineSession() },
        { label: '⚡ 立即重連', cls: 'primary', onClick: () => {
          onlineRoom.enabled = true; onlineRoom.roomCode = sess.code; onlineRoom.myTeam = sess.team;
          onlineRoom.roomRef = db.ref(`xq_rooms/${sess.code}`);
          startOnlineMatch(v.startHexIdx || 0);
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
