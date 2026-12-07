// 《論語戰棋・墨韻》v3.5.2 — battle_pvp.js（杏壇演武、Firebase 跨機連線、宗師 AI、回合結算與勝負）

const PVP_ALTAR_TILES = [[4, 4], [3, 4], [5, 4], [4, 3], [4, 5]];
const PVP_ALTAR_SET = new Set(PVP_ALTAR_TILES.map(([r, c]) => `${r},${c}`));
const DATA_COMMANDER_AURAS = {
  p_zhonggong:  { name: '泰山之固', desc: '全隊防禦 +20%，【克己防禦】減傷升至 55%' },
  p_min:        { name: '蘆衣護心', desc: '全隊首次血量跌破 50% 時，自動獲得 65 點護盾、淨化 1 負面並 +1 階戰意' },
  p_yanzhengzai:{ name: '聖母慈光', desc: '全隊開局自帶 40 點護盾，且受治療量 +20%' },
  p_boniu:      { name: '克疾安身', desc: '全隊承受負面持續時間 -1 回合(最低1)，每回合首次淨化 +1 戰意' },
  p_ziyou:      { name: '弦歌鎮心', desc: '每大回合首次【太極合擊】雙方回血 15% 且絕招 CD -1，且全隊受控期間減傷 35%' },
  p_gong:       { name: '貨殖通神', desc: '全隊初始軍資金 +400 兩、暴擊率 +10%，且每持有 500 兩全隊（含召喚物）攻擊 +6%（上限 +18%）' },
  p_wo:         { name: '折衝樽俎', desc: '全隊普攻命中 35% 機率額外挫銳對手 -1 階' },
  p_ranyou:     { name: '足兵足食', desc: '全隊主動攻擊擊殺或暴擊時獲 30 護盾，並額外 +1 階戰意（每人每回合限 1 次）' },
  p_agu:        { name: '清流身法', desc: '全隊常駐閃避 +15%，閃避成功回復 10% 最大生命並挫銳進攻者 -1 階' },
  p_nanzi:      { name: '帷幕籌謀', desc: '全隊首回合減傷 15%，攻擊帶負面目標傷害 +15%' },
  p_lu:         { name: '勇冠三軍', desc: '全隊首回合及本回合移動 ≥3 格時，主動攻擊穿防 20% 且傷害 +10%' },
  p_zixia:      { name: '穿楊雅射', desc: '全隊射程 +1，且攻擊【灼燒】目標額外無視 20% 防禦' },
  p_taishan:    { name: '破苛伐暴', desc: '全隊對帶護盾目標傷害 +20%，且敵軍承受【灼燒】結算與爆燃傷害 +25%' },
  p_kong:       { name: '浩然正氣', desc: '全隊暴擊命中額外回血 10%，且【韋編三絕】不降戰意' },
  p_hui:        { name: '簞瓢樂道', desc: '全隊最大生命 +10%，且每人每回合首次受治療或淨化時絕招 CD -1' }
};
const DATA_HERO_PASSIVES = {
  p_kong:        '【韋編三絕】0 AP、戰意 ≥2 階（非主帥降 1 階，每場 2 次）任選八純卦＋全軍戰吼；天生陽/陰雙全。',
  p_lu:          '【逆命易卦・驚雷破陣】主帥或與主帥同卦時，首次殘血(<50%)或開大絕強改【震卦】！HP<50%反擊穿防 30%。',
  p_hui:         '【陋巷抵死】戰意達 2 階專武開鋒時獲 1 次抵死護盾；【一簞食】主目標再動且絕招 CD -1。',
  p_gong:        '【以財易卦】0 AP 耗 300 兩改寫天時（每場 1 次，無戰吼）；【重金買命】250 兩真傷斬殺（≤50%血×1.6）並挫銳 -1。',
  p_wo:          '【特權反擊・反唇相譏】受擊時可免費反擊 3 格內進攻者（CD 2），沉默 1 回合並挫銳 -1 階！',
  p_min:         '【常駐共患難＋援護盾擊】自動替周圍 2 格最低血友軍分攤 50% 傷害並每回合首傷 +1 戰意，隨即盾擊降攻 -20%！',
  p_boniu:       '【逆命易卦・天喪玄水】主帥或與主帥同卦時，首次殘血(<50%)強改【坎卦】！每回合替 2 格友吸硬控並 +1 戰意。',
  p_zhonggong:   '【逆命易卦・泰山鎮嶽】主帥或與主帥同卦時，首次殘血(<50%)強改【艮卦】＋45盾！免積水、站杏壇防+25%免擊退。',
  p_ranyou:      '【工兵箭塔】普攻觸發打帶跑並獲 25 盾；所建箭塔繼承 70% 血 / 85% 攻、射程 4。',
  p_ziyou:       '【雅樂清控】普攻為目標 2 格內全體友軍補 12% 血；【武城弦歌】解除所有控場並賦予 1 回合減傷 20%。',
  p_zixia:       '【狙擊盲區】普攻、絕招與反擊皆有【1 格近身盲區】；二階專武未移動時額外 +1 射程（達 5 格）。',
  p_nanzi:       '【逆命易卦・魅影傾澤】主帥或與主帥同卦時，戰意首滿 5 階強改【兌卦】！隱身出手傷+35%，絕招奪意混亂。',
  p_taishan:     '【逆命易卦・怒火焚天】主帥或與主帥同卦時，戰意首滿 5 階強改【離卦】！普攻竊盾 25，苛政十字真傷刷 CD。',
  p_agu:         '【逆命易卦・清風破局】主帥或與主帥同卦時，戰意首滿 5 階強改【巽卦】！專武閃+20%，贈佩試心 80% 閃反挫銳。',
  p_yanzhengzai: '【聖母群盾】普攻對戰意 ≥3 敵增傷 35% 並挫銳 -1；絕招十字群盾 +90 免控；大絕復活繼承 2 階戰意。'
};
let pvpModalContext = 'online'; // 'online' | 'tower15'
let pvpState = {
  activeTeam: 'player',
  firstTeam: 'player',
  scores: { player: 0, enemy: 0 },
  gold: { player: 1000, enemy: 1000 },
  hexFlipRemaining: { player: 3, enemy: 3 },
  hexFlipUsedThisTurn: { player: false, enemy: false },
  gongHexFlipRemaining: { player: 1, enemy: 1 },
  xinzhaiTurns: { player: 0, enemy: 0 },
  lastActionByTeam: { player: null, enemy: null },
  commanders: { player: 'p_kong', enemy: 'p_kong' },
  qibingLevel: { player: 0, enemy: 0 },
  usedCombos: { player: {}, enemy: {} },
  huiTaijiBoostUsed: { player: false, enemy: false },
  p1Picks: ['p_kong', 'p_lu', 'p_hui', 'p_zhonggong', 'p_zixia'],
  p2Picks: ['p_kong', 'p_lu', 'p_hui', 'p_nanzi', 'p_yanzhengzai'],
  p1Commander: 'p_kong',
  p2Commander: 'p_kong',
  pickingSide: 'player'
};
let pvpSwapSourceIdx = null;
let pvpDragSourceIdx = null;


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
  } catch (err) {
    console.error('Firebase init failed:', err);
    return null;
  }
}

let onlineCombatRng = null;
function combatRandom() {
  return onlineCombatRng ? onlineCombatRng() : Math.random();
}

let pvpLobbyMode = 'local'; // 'local' | 'online'
const ONLINE_SESSION_KEY = 'lunyu_online_pvp_session_v1';
let onlinePvp = {
  enabled: false,
  roomCode: null,
  myTeam: null, // 'player' (Host) | 'enemy' (Guest)
  seq: 0,
  isReplaying: false,
  activeRemoteEvent: null,
  roomRef: null,
  eventsRef: null,
  eventsHandler: null,
  waitingRef: null,
  waitingHandler: null,
  divRef: null,
  divHandler: null,
  connRef: null,
  connHandler: null,
  foePresenceRef: null,
  foePresenceHandler: null,
  wasDisconnected: false,
  opponentOnline: true,
  opponentOfflineSince: null,
  offlineCheckTimer: null,
  eventQueue: [],
  queueBusy: false,
  seenEventKeys: new Set()
};

function saveOnlineSession(roomCode, myTeam) {
  try {
    localStorage.setItem(ONLINE_SESSION_KEY, JSON.stringify({ roomCode, myTeam, savedAt: Date.now() }));
  } catch (e) {}
}
function clearOnlineSession() {
  try { localStorage.removeItem(ONLINE_SESSION_KEY); } catch (e) {}
}
function loadOnlineSession() {
  try {
    const raw = localStorage.getItem(ONLINE_SESSION_KEY);
    if (!raw) return null;
    const obj = JSON.parse(raw);
    if (!obj || !obj.roomCode || !obj.myTeam) return null;
    if (Date.now() - (obj.savedAt || 0) > 2 * 3600 * 1000) { clearOnlineSession(); return null; }
    return obj;
  } catch (e) { return null; }
}

function isPvpBattle() { return Boolean(activeStage && activeStage.isPvp); }
function isOnlinePvp() { return Boolean(isPvpBattle() && onlinePvp.enabled); }
function isAiPvpBattle() { return Boolean(activeStage && activeStage.isPvp && activeStage.isAiPvp); }
function isMyOnlineTurn() {
  if (isAiPvpBattle()) return pvpState.activeTeam === 'player';
  if (!isOnlinePvp()) return true;
  if (onlinePvp.isReplaying) return true;
  return pvpState.activeTeam === onlinePvp.myTeam;
}
function isBoardFlipped() {
  return Boolean(isOnlinePvp() && onlinePvp.myTeam === 'enemy');
}
function toViewPos(r, c) {
  return isBoardFlipped() ? { r: GRID_SIZE - 1 - r, c: GRID_SIZE - 1 - c } : { r, c };
}
function fromViewPos(vr, vc) {
  return isBoardFlipped() ? { r: GRID_SIZE - 1 - vr, c: GRID_SIZE - 1 - vc } : { r: vr, c: vc };
}
function isMyFriendlyUnit(u) {
  if (!u) return false;
  return isOnlinePvp() ? (u.team === onlinePvp.myTeam) : (u.team === 'player');
}

function showOnlineWaitToast(title, sub) {
  const sLayer = document.getElementById('screenVfxLayer');
  if (!sLayer) return;
  hideOnlineWaitToast();
  const el = document.createElement('div');
  el.className = 'online-wait-toast';
  el.id = 'onlineWaitToast';
  el.innerHTML = `<div class="online-wait-toast-title">${title}</div><div class="online-wait-toast-sub">${sub}</div>`;
  sLayer.appendChild(el);
}
function hideOnlineWaitToast() {
  const el = document.getElementById('onlineWaitToast');
  if (el) el.remove();
}

function cleanupOnlinePvpListeners(removeRoomIfHost = false, keepSession = false) {
  hideOnlineWaitToast();
  const awayBtn = document.getElementById('onlineAwayEndBtn');
  if (awayBtn) awayBtn.classList.remove('show');
  if (onlinePvp.offlineCheckTimer) { clearInterval(onlinePvp.offlineCheckTimer); onlinePvp.offlineCheckTimer = null; }
  if (onlinePvp.waitingRef && onlinePvp.waitingHandler) {
    onlinePvp.waitingRef.off('value', onlinePvp.waitingHandler);
  }
  if (onlinePvp.eventsRef && onlinePvp.eventsHandler) {
    onlinePvp.eventsRef.off('child_added', onlinePvp.eventsHandler);
  }
  if (onlinePvp.divRef && onlinePvp.divHandler) {
    onlinePvp.divRef.off('value', onlinePvp.divHandler);
  }
  if (onlinePvp.connRef && onlinePvp.connHandler) {
    onlinePvp.connRef.off('value', onlinePvp.connHandler);
  }
  if (onlinePvp.foePresenceRef && onlinePvp.foePresenceHandler) {
    onlinePvp.foePresenceRef.off('value', onlinePvp.foePresenceHandler);
  }
  if (onlinePvp.roomRef && onlinePvp.myTeam && !removeRoomIfHost) {
    onlinePvp.roomRef.child(`presence/${onlinePvp.myTeam}`).set({ online: false, ts: Date.now() }).catch(() => {});
  }
  if (removeRoomIfHost && onlinePvp.roomRef && onlinePvp.myTeam === 'player') {
    onlinePvp.roomRef.remove().catch(() => {});
  }
  if (!keepSession) clearOnlineSession();
  onlinePvp.enabled = false;
  onlinePvp.roomCode = null;
  onlinePvp.myTeam = null;
  onlinePvp.seq = 0;
  onlinePvp.isReplaying = false;
  onlinePvp.activeRemoteEvent = null;
  onlinePvp.roomRef = null;
  onlinePvp.eventsRef = null;
  onlinePvp.eventsHandler = null;
  onlinePvp.waitingRef = null;
  onlinePvp.waitingHandler = null;
  onlinePvp.divRef = null;
  onlinePvp.divHandler = null;
  onlinePvp.connRef = null;
  onlinePvp.connHandler = null;
  onlinePvp.foePresenceRef = null;
  onlinePvp.foePresenceHandler = null;
  onlinePvp.wasDisconnected = false;
  onlinePvp.opponentOnline = true;
  onlinePvp.opponentOfflineSince = null;
  onlinePvp.eventQueue = [];
  onlinePvp.queueBusy = false;
  onlinePvp.seenEventKeys.clear();
  onlineCombatRng = null;
}

function serializeOnlineSnapshot() {
  const cleanUnits = units.map(u => {
    const o = Object.assign({}, u);
    delete o.visX; delete o.visY; delete o.lungeX; delete o.lungeY; delete o.lungeScale;
    delete o.hitFlashUntil; delete o.shakeUntil; delete o.animTimer; delete o.animFrame;
    o.animState = (o.hp > 0) ? 'idle' : 'die';
    return o;
  });
  return {
    seq: onlinePvp.seq,
    ts: Date.now(),
    turnNumber,
    hexIndex,
    hexCountdown,
    summonCounter,
    sealCounter,
    hexSeals: hexSeals.map(s => ({ ...s })),
    grid: grid.map(row => [...row]),
    pvpState: {
      activeTeam: pvpState.activeTeam,
      firstTeam: pvpState.firstTeam,
      scores: { ...pvpState.scores },
      gold: { ...pvpState.gold },
      hexFlipRemaining: { ...pvpState.hexFlipRemaining },
      hexFlipUsedThisTurn: { ...pvpState.hexFlipUsedThisTurn },
      gongHexFlipRemaining: { ...pvpState.gongHexFlipRemaining },
      xinzhaiTurns: { ...pvpState.xinzhaiTurns },
      commanders: { ...pvpState.commanders },
      qibingLevel: { ...pvpState.qibingLevel },
      usedCombos: { player: { ...(pvpState.usedCombos?.player || {}) }, enemy: { ...(pvpState.usedCombos?.enemy || {}) } },
      huiTaijiBoostUsed: { ...(pvpState.huiTaijiBoostUsed || { player: false, enemy: false }) },
      lastActionByTeam: {
        player: pvpState.lastActionByTeam.player ? { ...pvpState.lastActionByTeam.player } : null,
        enemy: pvpState.lastActionByTeam.enemy ? { ...pvpState.lastActionByTeam.enemy } : null
      },
      p1Picks: [...pvpState.p1Picks],
      p2Picks: [...pvpState.p2Picks]
    },
    units: cleanUnits
  };
}

function pushOnlineSnapshot() {
  if (!isOnlinePvp() || !onlinePvp.roomRef || onlinePvp.isReplaying || gameState === STATE.GAME_OVER) return;
  try {
    onlinePvp.roomRef.child('snapshot').set(serializeOnlineSnapshot()).catch(err => console.error('snapshot write err:', err));
  } catch (e) { console.error('snapshot serialize err:', e); }
}

function applyOnlineSnapshot(snap) {
  if (!snap || !Array.isArray(snap.units)) return;
  onlinePvp.seq = snap.seq || 0;
  turnNumber = snap.turnNumber || 1;
  hexIndex = snap.hexIndex || 0;
  hexCountdown = snap.hexCountdown || 2;
  summonCounter = snap.summonCounter || 1;
  sealCounter = snap.sealCounter || 0;
  hexSeals = Array.isArray(snap.hexSeals) ? snap.hexSeals.map(s => ({ ...s })) : [];
  if (Array.isArray(snap.grid) && snap.grid.length === GRID_SIZE) {
    grid = snap.grid.map(row => Array.isArray(row) ? row.map(v => v || 0) : Array(GRID_SIZE).fill(0));
  }
  if (snap.pvpState) {
    pvpState.activeTeam = snap.pvpState.activeTeam || 'player';
    pvpState.firstTeam = snap.pvpState.firstTeam || 'player';
    pvpState.scores = Object.assign({ player: 0, enemy: 0 }, snap.pvpState.scores || {});
    pvpState.gold = Object.assign({ player: 1000, enemy: 1000 }, snap.pvpState.gold || {});
    pvpState.hexFlipRemaining = Object.assign({ player: 3, enemy: 3 }, snap.pvpState.hexFlipRemaining || {});
    pvpState.hexFlipUsedThisTurn = Object.assign({ player: false, enemy: false }, snap.pvpState.hexFlipUsedThisTurn || {});
    pvpState.gongHexFlipRemaining = Object.assign({ player: 1, enemy: 1 }, snap.pvpState.gongHexFlipRemaining || {});
    pvpState.xinzhaiTurns = Object.assign({ player: 0, enemy: 0 }, snap.pvpState.xinzhaiTurns || {});
    pvpState.commanders = Object.assign({ player: pvpState.p1Picks[0], enemy: pvpState.p2Picks[0] }, snap.pvpState.commanders || {});
    pvpState.qibingLevel = Object.assign({ player: 0, enemy: 0 }, snap.pvpState.qibingLevel || {});
    pvpState.usedCombos = { player: { ...(snap.pvpState.usedCombos?.player || {}) }, enemy: { ...(snap.pvpState.usedCombos?.enemy || {}) } };
    pvpState.huiTaijiBoostUsed = Object.assign({ player: false, enemy: false }, snap.pvpState.huiTaijiBoostUsed || {});
    pvpState.lastActionByTeam = {
      player: (snap.pvpState.lastActionByTeam && snap.pvpState.lastActionByTeam.player) || null,
      enemy: (snap.pvpState.lastActionByTeam && snap.pvpState.lastActionByTeam.enemy) || null
    };
    if (Array.isArray(snap.pvpState.p1Picks)) pvpState.p1Picks = [...snap.pvpState.p1Picks];
    if (Array.isArray(snap.pvpState.p2Picks)) pvpState.p2Picks = [...snap.pvpState.p2Picks];
  }
  units = snap.units.map(u => {
    const rest = Object.assign({
      jadeSlips: [], jadeSlotLvs: [0, 0, 0], enemyTraits: [],
      equip: { weapon: 'none', ritual: 'none', book: 'none' },
      lungeX: 0, lungeY: 0, lungeScale: 1, hitFlashUntil: 0, shakeUntil: 0, animTimer: 0, animFrame: 0
    }, u);
    rest.animState = (rest.hp > 0) ? 'idle' : 'die';
    if (rest.hp <= 0) rest.animFrame = ANIM_DEFS.die.count - 1;
    const vp0 = toViewPos(rest.r, rest.c);
    rest.visX = vp0.c * TILE_PX; rest.visY = vp0.r * TILE_PX;
    return rest;
  });
  fallenAllies = units.filter(u => isHumanControlledTeam(u.team) && u.hp <= 0 && !u.isTower && !u.isSummon);
  pendingMove = null; pendingAction = null; showCmdPopover = false;
  selectedUnitId = null; actionMode = 'move'; reachableTiles.clear(); targetableTiles.clear();
  document.getElementById('unitLayer').innerHTML = '';
  document.getElementById('hudLayer').innerHTML = '';
  document.getElementById('ghostLayer').innerHTML = '';
  unitAncMap.clear(); unitHudMap.clear(); unitCanvasDirty = true;
  awaitingOpeningDivination = false;
  applyHexagramTerrain();
  setState(STATE.PLAYER_TURN);
  renderAll();
}

function setupOnlinePresence() {
  const db = getFirebaseDb();
  if (!db || !onlinePvp.roomRef || !onlinePvp.myTeam) return;
  const myPresRef = onlinePvp.roomRef.child(`presence/${onlinePvp.myTeam}`);
  const foeTeam = onlinePvp.myTeam === 'player' ? 'enemy' : 'player';
  const foePresRef = onlinePvp.roomRef.child(`presence/${foeTeam}`);

  onlinePvp.connRef = db.ref('.info/connected');
  onlinePvp.connHandler = onlinePvp.connRef.on('value', snap => {
    const connected = Boolean(snap.val());
    if (connected) {
      myPresRef.onDisconnect().set({ online: false, ts: Date.now() }).catch(() => {});
      myPresRef.set({ online: true, ts: Date.now() }).catch(() => {});
      if (onlinePvp.wasDisconnected) {
        onlinePvp.wasDisconnected = false;
        syncLatestOnlineState();
      }
    } else {
      onlinePvp.wasDisconnected = true;
    }
  });

  onlinePvp.foePresenceRef = foePresRef;
  onlinePvp.foePresenceHandler = foePresRef.on('value', snap => {
    const val = snap.val();
    const isOnline = !val || val.online !== false;
    onlinePvp.opponentOnline = isOnline;
    const awayBtn = document.getElementById('onlineAwayEndBtn');
    if (isOnline) {
      onlinePvp.opponentOfflineSince = null;
      if (awayBtn) awayBtn.classList.remove('show');
    } else if (!onlinePvp.opponentOfflineSince) {
      onlinePvp.opponentOfflineSince = val.ts || Date.now();
    }
    if (currentScene === 'battle') renderBattleTop();
  });

  if (onlinePvp.offlineCheckTimer) clearInterval(onlinePvp.offlineCheckTimer);
  onlinePvp.offlineCheckTimer = setInterval(() => {
    if (!isOnlinePvp() || gameState === STATE.GAME_OVER) return;
    const awayBtn = document.getElementById('onlineAwayEndBtn');
    if (!awayBtn) return;
    if (!onlinePvp.opponentOnline && onlinePvp.opponentOfflineSince && (Date.now() - onlinePvp.opponentOfflineSince >= 60000)) {
      awayBtn.classList.add('show');
    } else {
      awayBtn.classList.remove('show');
    }
  }, 3000);
}

function confirmEndOfflineMatch() {
  if (!isOnlinePvp() || gameState === STATE.GAME_OVER) return;
  showInkDialog({
    seal: '離',
    sealTone: 'warn',
    title: '對手已持續離線超過 60 秒',
    bodyHtml: '是否要直接結束本場演武並判你獲勝？<br><span style="color:#9a9284; font-size:0.74rem;">若你想再等對手重連，按「繼續等待」即可。</span>',
    actions: [
      { label: '繼續等待', cls: '' },
      { label: '結束並判勝', cls: 'primary', onClick: () => {
        setState(STATE.GAME_OVER);
        clearOnlineSession();
        AudioManager.play('taiji');
        const awayBtn = document.getElementById('onlineAwayEndBtn');
        if (awayBtn) awayBtn.classList.remove('show');
        document.getElementById('endTitle').textContent = onlinePvp.myTeam === 'player' ? '🔵 甲方(你)獲勝！' : '🔴 乙方(你)獲勝！';
        document.getElementById('endSubtitle').innerHTML = '對手離線逾時未歸，已結束本場演武。';
        document.getElementById('btnEndNextTower').style.display = 'none';
        document.getElementById('btnEndRetry').style.display = 'none';
        document.getElementById('endOverlay').classList.add('show');
      }}
    ]
  });
}

async function syncLatestOnlineState() {
  if (!isOnlinePvp() || !onlinePvp.roomRef || gameState === STATE.GAME_OVER) return;
  if (actionLockBusy || onlinePvp.queueBusy || onlinePvp.isReplaying) return;
  try {
    const snapObj = (await onlinePvp.roomRef.child('snapshot').once('value')).val();
    if (snapObj && (snapObj.seq || 0) > onlinePvp.seq) {
      applyOnlineSnapshot(snapObj);
      addLog(`🔄 已自動同步至最新戰局（第 ${turnNumber} 大回合）`, 'hex');
    }
    const evSnap = await onlinePvp.roomRef.child('events').once('value');
    const evMap = evSnap.val() || {};
    const pendingTail = [];
    Object.keys(evMap).forEach(k => {
      const ev = evMap[k];
      if (!ev || onlinePvp.seenEventKeys.has(k)) return;
      if ((ev.seq || 0) <= onlinePvp.seq) {
        onlinePvp.seenEventKeys.add(k);
      } else if (ev.sender !== onlinePvp.myTeam) {
        onlinePvp.seenEventKeys.add(k);
        pendingTail.push(ev);
      }
    });
    if (pendingTail.length > 0) {
      pendingTail.sort((a, b) => (a.seq || 0) - (b.seq || 0));
      onlinePvp.eventQueue.push(...pendingTail);
      processOnlineEventQueue();
    }
  } catch (e) { console.error('syncLatestOnlineState err:', e); }
}

document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'visible' && isOnlinePvp() && gameState !== STATE.GAME_OVER) {
    syncLatestOnlineState();
  }
});

async function checkPendingOnlineReconnect() {
  const sess = loadOnlineSession();
  if (!sess) return;
  const db = getFirebaseDb();
  if (!db) return;
  try {
    const snap = await db.ref(`rooms/${sess.roomCode}`).once('value');
    const val = snap.val();
    if (!val || val.status !== 'ready') {
      clearOnlineSession();
      return;
    }
    showInkDialog({
      seal: '連',
      sealTone: 'info',
      title: `偵測到未結束的演武（房號 ${sess.roomCode}）`,
      bodyHtml: `系統偵測到你剛才在房號 <strong>${sess.roomCode}</strong> 有一場尚未結束的 5v5 連線演武（你是 <strong>${sess.myTeam === 'player' ? '甲方' : '乙方'}</strong>），是否立即重連回到戰局？`,
      actions: [
        { label: '放棄對局', cls: 'danger', onClick: () => clearOnlineSession() },
        { label: '⚡ 立即重連戰局', cls: 'primary', onClick: () => reconnectOnlinePvpRoom(sess.roomCode, sess.myTeam, val) }
      ]
    });
  } catch (e) {}
}

async function reconnectOnlinePvpRoom(code, myTeam, roomVal) {
  const db = getFirebaseDb();
  if (!db) return;
  const rRef = db.ref(`rooms/${code}`);
  onlinePvp.enabled = true;
  onlinePvp.roomCode = code;
  onlinePvp.myTeam = myTeam;
  onlinePvp.roomRef = rRef;
  onlinePvp.seq = 0;
  pvpState.p1Picks = Array.isArray(roomVal.hostPicks) ? [...roomVal.hostPicks] : pvpState.p1Picks;
  pvpState.p2Picks = Array.isArray(roomVal.guestPicks) ? [...roomVal.guestPicks] : pvpState.p2Picks;
  pvpState.p1Commander = (roomVal.hostCommander && pvpState.p1Picks.includes(roomVal.hostCommander)) ? roomVal.hostCommander : (pvpState.p1Picks[0] || 'p_kong');
  pvpState.p2Commander = (roomVal.guestCommander && pvpState.p2Picks.includes(roomVal.guestCommander)) ? roomVal.guestCommander : (pvpState.p2Picks[0] || 'p_kong');
  saveOnlineSession(code, myTeam);

  const pvpStage = {
    id: 'pvp_xingtan_online',
    isPvp: true,
    randomStartHex: true,
    cityLabel: `連線房 ${code}`,
    region: '跨機連線・5v5 公平演武',
    name: `杏壇演武（房號 ${code}）`,
    enemyScale: 1.0,
    startHex: null,
    victoryType: 'pvp',
    obstacles: [[2, 2], [2, 6], [6, 2], [6, 6]],
    modifiers: { lockHexagram: null, starvationPct: 0, banNormalHeal: false },
    playerSlots: [[7, 2], [7, 3], [7, 4], [7, 5], [7, 6]],
    enemySpawns: []
  };

  activeStage = pvpStage;
  resetBattleGoalState();
  document.getElementById('endOverlay').classList.remove('show');
  switchScene('battle');
  camZoomMode = 'closeup';
  const zBtn = document.getElementById('btnZoomToggle');
  if (zBtn) { zBtn.textContent = '🔍全盤'; zBtn.classList.remove('overview'); }
  initBoardPointerControls();
  document.getElementById('logBox').innerHTML = '';
  clearThreatPool(); VfxEngine.clear();
  resizeBoard();

  const freshSnap = (await rRef.child('snapshot').once('value')).val();
  if (freshSnap && Array.isArray(freshSnap.units)) {
    applyOnlineSnapshot(freshSnap);
    addLog(`⚡ 已重連至房號 ${code}（還原至第 ${turnNumber} 大回合）！`, 'taiji');
  } else {
    launchPvpStage(pvpStage, roomVal.divination && roomVal.divination.result ? roomVal.divination : null);
  }

  onlinePvp.seenEventKeys.clear();
  onlinePvp.eventQueue = [];
  onlinePvp.queueBusy = false;
  const evMap = (await rRef.child('events').once('value')).val() || {};
  const tailEvents = [];
  Object.keys(evMap).forEach(k => {
    const ev = evMap[k];
    onlinePvp.seenEventKeys.add(k);
    if (ev && (ev.seq || 0) > onlinePvp.seq && ev.sender !== myTeam) {
      tailEvents.push(ev);
    }
  });
  const evRef = rRef.child('events');
  onlinePvp.eventsRef = evRef;
  onlinePvp.eventsHandler = evRef.on('child_added', snap => {
    const k = snap.key, ev = snap.val();
    if (!ev || onlinePvp.seenEventKeys.has(k)) return;
    onlinePvp.seenEventKeys.add(k);
    if (ev.sender === onlinePvp.myTeam) return;
    onlinePvp.eventQueue.push(ev);
    processOnlineEventQueue();
  });

  setupOnlinePresence();
  startAnimLoop();
  const myInitUnits = units.filter(u => u.team === myTeam && u.hp > 0);
  const focusLead = myInitUnits[Math.floor(myInitUnits.length / 2)] || myInitUnits[0];
  if (focusLead) focusCameraOn(focusLead.r, focusLead.c, true);
  renderAll();

  if (tailEvents.length > 0) {
    tailEvents.sort((a, b) => (a.seq || 0) - (b.seq || 0));
    onlinePvp.eventQueue.push(...tailEvents);
    processOnlineEventQueue();
  }
}

function closePvpSetupModal() {
  if (onlinePvp.waitingRef) cancelOnlinePvpRoom();
  closeModal('pvpSetupModal');
}

function switchPvpLobbyMode() { renderPvpSetupModal(); }

function copyOnlineRoomCode() {
  if (!onlinePvp.roomCode) return;
  if (navigator.clipboard && navigator.clipboard.writeText) {
    navigator.clipboard.writeText(onlinePvp.roomCode).catch(() => {});
  }
  showInkDialog({ seal: '房', sealTone: 'info', title: `已複製房號：${onlinePvp.roomCode}`, bodyHtml: '快將這組 4 碼房號傳給對手，對手在「跨機連線」輸入即可開戰！', actions: [{ label: '好的', cls: 'primary' }] });
}

function cancelOnlinePvpRoom() {
  cleanupOnlinePvpListeners(true);
  const idleV = document.getElementById('pvpOnlineIdleView');
  const waitV = document.getElementById('pvpOnlineWaitingView');
  if (idleV) idleV.style.display = 'flex';
  if (waitV) waitV.style.display = 'none';
  const msg = document.getElementById('pvpOnlineStatusMsg');
  if (msg) msg.textContent = '已取消房間。';
}

async function createOnlinePvpRoom() {
  if (pvpState.p1Picks.length !== 5) {
    const msg = document.getElementById('pvpOnlineStatusMsg');
    if (msg) msg.textContent = '⚠ 請先選滿 5 名出戰武將！';
    return;
  }
  const db = getFirebaseDb();
  if (!db) {
    showInkDialog({ seal: '網', sealTone: 'warn', title: '無法連線至 Firebase', bodyHtml: '請確認裝置已連上網際網路，並重新整理頁面後再試。', actions: [{ label: '知道了', cls: 'primary' }] });
    return;
  }
  const msg = document.getElementById('pvpOnlineStatusMsg');
  if (msg) msg.textContent = '連線建立房間中…';
  try {
    let code = null;
    for (let attempt = 0; attempt < 8; attempt++) {
      const candidate = String(1000 + Math.floor(Math.random() * 9000));
      const snap = await db.ref(`rooms/${candidate}`).once('value');
      const val = snap.val();
      if (!val || (Date.now() - (val.createdAt || 0) > 2 * 3600 * 1000)) {
        code = candidate;
        break;
      }
    }
    if (!code) throw new Error('暫無可用房號，請重試');
    const rRef = db.ref(`rooms/${code}`);
    const myHostCmd = getSelectedP1Commander() || pvpState.p1Picks[0];
    pvpState.p1Commander = myHostCmd;
    await rRef.set({
      status: 'waiting',
      createdAt: Date.now(),
      hostPicks: [...pvpState.p1Picks],
      hostCommander: myHostCmd,
      guestPicks: null,
      guestCommander: null,
      divination: null
    });
    onlinePvp.enabled = true;
    onlinePvp.roomCode = code;
    onlinePvp.myTeam = 'player';
    onlinePvp.roomRef = rRef;
    onlinePvp.waitingRef = rRef;
    document.getElementById('pvpHostedCodeDisplay').textContent = code;
    document.getElementById('pvpOnlineIdleView').style.display = 'none';
    document.getElementById('pvpOnlineWaitingView').style.display = 'flex';
    AudioManager.play('guqin');

    onlinePvp.waitingHandler = rRef.on('value', snap => {
      const val = snap.val();
      if (!val) return;
      if (val.status === 'ready' && Array.isArray(val.guestPicks) && val.guestPicks.length === 5) {
        rRef.off('value', onlinePvp.waitingHandler);
        onlinePvp.waitingRef = null;
        onlinePvp.waitingHandler = null;
        pvpState.p2Picks = [...val.guestPicks];
        pvpState.p2Commander = (val.guestCommander && pvpState.p2Picks.includes(val.guestCommander)) ? val.guestCommander : (pvpState.p2Picks[0] || 'p_kong');
        closeModal('pvpSetupModal');
        launchOnlinePvpBattle();
      }
    });
  } catch (err) {
    cleanupOnlinePvpListeners(false);
    if (msg) msg.textContent = `建立失敗：${err.message || err}`;
  }
}

async function joinOnlinePvpRoom() {
  if (pvpState.p1Picks.length !== 5) {
    const msg = document.getElementById('pvpOnlineStatusMsg');
    if (msg) msg.textContent = '⚠ 請先選滿你的 5 名出戰武將！';
    return;
  }
  const input = document.getElementById('pvpJoinCodeInput');
  const code = (input ? input.value : '').trim();
  if (!/^\d{4}$/.test(code)) {
    const msg = document.getElementById('pvpOnlineStatusMsg');
    if (msg) msg.textContent = '⚠ 請輸入正確的 4 位數字房號！';
    return;
  }
  const db = getFirebaseDb();
  if (!db) {
    showInkDialog({ seal: '網', sealTone: 'warn', title: '無法連線至 Firebase', bodyHtml: '請確認裝置已連上網際網路。', actions: [{ label: '知道了', cls: 'primary' }] });
    return;
  }
  const msg = document.getElementById('pvpOnlineStatusMsg');
  if (msg) msg.textContent = `正在加入房間 ${code}…`;
  try {
    const rRef = db.ref(`rooms/${code}`);
    const snap = await rRef.once('value');
    const val = snap.val();
    if (!val) {
      if (msg) msg.textContent = `✕ 找不到房號 ${code}，請確認房主是否已建立房間。`;
      return;
    }
    if (val.status !== 'waiting') {
      if (msg) msg.textContent = `✕ 房間 ${code} 已開戰或已滿員。`;
      return;
    }
    const myGuestPicks = [...pvpState.p1Picks];
    const myGuestCmd = getSelectedP1Commander() || myGuestPicks[0];
    await rRef.update({ guestPicks: myGuestPicks, guestCommander: myGuestCmd, status: 'ready' });
    onlinePvp.enabled = true;
    onlinePvp.roomCode = code;
    onlinePvp.myTeam = 'enemy';
    onlinePvp.roomRef = rRef;
    pvpState.p1Picks = [...val.hostPicks];
    pvpState.p1Commander = (val.hostCommander && pvpState.p1Picks.includes(val.hostCommander)) ? val.hostCommander : (pvpState.p1Picks[0] || 'p_kong');
    pvpState.p2Picks = myGuestPicks;
    pvpState.p2Commander = myGuestCmd;
    AudioManager.play('taiji');
    closeModal('pvpSetupModal');
    launchOnlinePvpBattle();
  } catch (err) {
    cleanupOnlinePvpListeners(false);
    if (msg) msg.textContent = `加入失敗：${err.message || err}`;
  }
}

function launchOnlinePvpBattle() {
  const pvpStage = {
    id: 'pvp_xingtan_online',
    isPvp: true,
    randomStartHex: true,
    cityLabel: `連線房 ${onlinePvp.roomCode}`,
    region: '跨機連線・5v5 公平演武',
    name: `杏壇演武（房號 ${onlinePvp.roomCode}）`,
    enemyScale: 1.0,
    startHex: null,
    victoryType: 'pvp',
    obstacles: [[2, 2], [2, 6], [6, 2], [6, 6]],
    modifiers: { lockHexagram: null, starvationPct: 0, banNormalHeal: false },
    playerSlots: [[7, 2], [7, 3], [7, 4], [7, 5], [7, 6]],
    enemySpawns: []
  };
  onlinePvp.seq = 0;
  onlinePvp.seenEventKeys.clear();
  onlinePvp.eventQueue = [];
  onlinePvp.queueBusy = false;
  saveOnlineSession(onlinePvp.roomCode, onlinePvp.myTeam);
  const evRef = onlinePvp.roomRef.child('events');
  onlinePvp.eventsRef = evRef;
  onlinePvp.eventsHandler = evRef.on('child_added', snap => {
    const k = snap.key, ev = snap.val();
    if (!ev || onlinePvp.seenEventKeys.has(k)) return;
    onlinePvp.seenEventKeys.add(k);
    if (ev.sender === onlinePvp.myTeam) return;
    onlinePvp.eventQueue.push(ev);
    processOnlineEventQueue();
  });
  setupOnlinePresence();
  launchPvpStage(pvpStage);
}

function sendOnlinePvpEvent(evObj) {
  if (!isOnlinePvp() || !onlinePvp.eventsRef || onlinePvp.isReplaying) return;
  onlinePvp.seq = (onlinePvp.seq || 0) + 1;
  const payload = Object.assign({ sender: onlinePvp.myTeam, seq: onlinePvp.seq, ts: Date.now() }, evObj);
  onlinePvp.eventsRef.push(payload).catch(err => console.error('sendOnlinePvpEvent error:', err));
}

function waitForRemoteCounterChoice(reqId, enemyName) {
  return new Promise(resolve => {
    showOnlineWaitToast('⏳ 等待對手選擇反擊', `已向【${enemyName}】發起攻擊，靜候對手決定反擊招式…`);
    const resRef = onlinePvp.roomRef.child(`counterRes/${reqId}`);
    let settled = false;
    const handler = resRef.on('value', snap => {
      const val = snap.val();
      if (!settled && val && val.choice) {
        settled = true;
        resRef.off('value', handler);
        hideOnlineWaitToast();
        resolve(val.choice);
      }
    });
  });
}

async function processOnlineEventQueue() {
  if (onlinePvp.queueBusy || !isOnlinePvp()) return;
  onlinePvp.queueBusy = true;
  try {
    while (onlinePvp.eventQueue.length > 0 && isOnlinePvp() && gameState !== STATE.GAME_OVER) {
      while (actionLockBusy || gameState === STATE.ANIMATION_BUSY) {
        await sleep(80);
      }
      if (!isOnlinePvp() || gameState === STATE.GAME_OVER) break;
      const ev = onlinePvp.eventQueue.shift();
      if (ev.seq && ev.seq > onlinePvp.seq) onlinePvp.seq = ev.seq;
      onlinePvp.isReplaying = true;
      onlinePvp.activeRemoteEvent = ev;
      if (ev.rngSeed) onlineCombatRng = makeFloorRng(ev.rngSeed);
      try {
        if (ev.type === 'forfeit') {
          clearOnlineSession();
          setState(STATE.GAME_OVER);
          AudioManager.play('taiji');
          document.getElementById('endTitle').textContent = onlinePvp.myTeam === 'player' ? '🔵 甲方(你)不戰而勝！' : '🔴 乙方(你)不戰而勝！';
          document.getElementById('endSubtitle').innerHTML = `對手【${getPvpTeamLabel(ev.sender)}】已撤退認輸！`;
          document.getElementById('btnEndNextTower').style.display = 'none';
          document.getElementById('btnEndRetry').style.display = 'none';
          document.getElementById('endOverlay').classList.add('show');
          break;
        } else if (ev.type === 'hex_flip') {
          await executeWeibianSanzhuo(ev.hexIdx);
        } else if (ev.type === 'gong_hex_flip') {
          await executeGongHexFlip(ev.hexIdx);
        } else if (ev.type === 'post_move') {
          const u = getUnitById(ev.unitId);
          if (u && Array.isArray(ev.movePath) && ev.movePath.length > 0) {
            await moveUnitSmooth(u, ev.movePath, true);
          }
        } else if (ev.type === 'wait') {
          const u = getUnitById(ev.unitId);
          if (u) {
            if (Array.isArray(ev.movePath) && ev.movePath.length > 0) {
              await moveUnitSmooth(u, ev.movePath, true);
            }
            selectedUnitId = u.id;
            doWait();
          }
        } else if (ev.type === 'action') {
          const u = getUnitById(ev.unitId);
          if (u) {
            if (Array.isArray(ev.movePath) && ev.movePath.length > 0) {
              await moveUnitSmooth(u, ev.movePath, true);
            }
            if (ev.mode === 'combo') {
              activeComboDef = getAvailableCombo(u);
            }
            await executePlayerAction(u, ev.mode, ev.tr, ev.tc);
          }
        }
      } catch (err) {
        console.error('Online replay error:', err);
      } finally {
        onlineCombatRng = null;
        onlinePvp.activeRemoteEvent = null;
        onlinePvp.isReplaying = false;
      }
      await sleep(80);
    }
  } finally {
    onlinePvp.queueBusy = false;
  }
}
function getActiveControlTeam() { return isPvpBattle() ? pvpState.activeTeam : 'player'; }
function getAllyTeam(u) { return u ? u.team : 'player'; }
function getFoeTeam(u) { return (u && u.team === 'enemy') ? 'player' : 'enemy'; }
function isHumanControlledTeam(team) { return team === 'player' || (isPvpBattle() && team === 'enemy'); }
function getHeroKey(u) { return u ? (u.baseHeroId || u.id) : ''; }
function getTeamUnitByHero(team, heroId) {
  return units.find(u => u.team === team && u.hp > 0 && (u.baseHeroId || u.id) === heroId) || null;
}
function getTeamGold(team) {
  return isPvpBattle() ? (pvpState.gold[team] || 0) : saveData.gold;
}
function addTeamGold(team, delta) {
  if (isPvpBattle()) {
    pvpState.gold[team] = Math.max(0, (pvpState.gold[team] || 0) + delta);
  } else {
    saveData.gold = Math.max(0, saveData.gold + delta);
    persistSave();
  }
}
function getTeamBondLv(team, bondId) {
  if (isPvpBattle()) return 2;
  return saveData.bonds[bondId] || 1;
}
function getTeamHexFlipRemaining(team) {
  return isPvpBattle() ? (pvpState.hexFlipRemaining[team] || 0) : hexFlipRemaining;
}
function isTeamHexFlipUsed(team) {
  return isPvpBattle() ? Boolean(pvpState.hexFlipUsedThisTurn[team]) : hexFlipUsedThisTurn;
}
function getTeamLastAction(team) {
  return isPvpBattle() ? pvpState.lastActionByTeam[team] : lastPlayerAction;
}
function setTeamLastAction(team, rec) {
  if (isPvpBattle()) pvpState.lastActionByTeam[team] = rec;
  else lastPlayerAction = rec;
}
function canTriggerTaiji(yy1, yy2) {
  if (!yy1 || !yy2) return false;
  return (yy1.includes('陽') && yy2.includes('陰')) || (yy1.includes('陰') && yy2.includes('陽'));
}
function getTeamPureAspect(team) {
  if (!team || !isHumanControlledTeam(team)) return null;
  const formal = units.filter(u => u.team === team && u.hp > 0 && !u.isTower && !u.isSummon && !u.isNeutral);
  if (!formal.length) return null;
  if (formal.length === 1) {
    const yy = getEffectiveYinYang(formal[0]) || '';
    if (yy.includes('陽') && yy.includes('陰')) return 'dual';
  }
  if (formal.every(u => { const yy = getEffectiveYinYang(u) || ''; return yy.includes('陽') && !yy.includes('陰'); })) return 'yang';
  if (formal.every(u => { const yy = getEffectiveYinYang(u) || ''; return yy.includes('陰') && !yy.includes('陽'); })) return 'yin';
  return null;
}
function tryTriggerPureAspectMorale(u, kind, reasonText) {
  if (!u || u.hp <= 0 || u.isTower || u.isSummon || u.isNeutral || u.pureAspectQiUsedThisRound || !actionLockBusy) return false;
  const asp = getTeamPureAspect(u.team);
  if (asp !== kind && asp !== 'dual') return false;
  u.pureAspectQiUsedThisRound = true;
  const tag = (asp === 'dual') ? '太極歸一' : ((kind === 'yang') ? '純陽無極' : '純陰歸元');
  const icon = (asp === 'dual') ? '☯' : ((kind === 'yang') ? '🔥' : '🌊');
  gainMorale(u, 1, tag);
  addLog(`${icon} 【${tag}】${u.name} ${reasonText}，額外獲得 +1 階戰意！`, 'taiji');
  return true;
}
function getPvpTeamLabel(team) {
  return team === 'player' ? '甲方(南軍)' : '乙方(北軍)';
}
function getFairPvpProgForHero(heroId) {
  const tpl = DATA_UNITS[heroId];
  const exEq = Object.values(DATA_EQUIPS).find(e => e.exclusiveFor === heroId);
  const natalId = tpl ? (TRIGRAM_NATAL_JADE_ID[tpl.trigram] || 'none') : 'none';
  return {
    lv: 15, exp: 0, liuyiPts: 0, wudaoPts: 0,
    equip: { weapon: exEq ? exEq.id : 'none', ritual: 'none', book: 'none' },
    inner: { li: 3, yue: 3, she: 3, yu: 2, shu: 3, num: 2 },
    jadeSlots: [natalId, 'none', 'none'],
    jadeSlotLvs: [3, 3, 3]
  };
}
function getCurrentPvpPickLimit() {
  if (pvpModalContext === 'campaign') {
    const d = DATA_DOJO_CONFIG[activeCampaignDojoId];
    const req = d ? d.size : 5;
    const recCnt = Object.keys(saveData.roster || {}).length;
    return Math.max(1, Math.min(req, recCnt));
  }
  return 5;
}
function getFormationLayout(lim) {
  if (lim <= 3) {
    return {
      visualOrder: [1, 0, 2],
      labels: ['中軍', '左翼', '右翼'],
      centerIdx: 0
    };
  }
  if (lim === 4) {
    return {
      visualOrder: [2, 0, 1, 3],
      labels: ['中左', '中右', '最左', '最右'],
      centerIdx: -1
    };
  }
  return {
    visualOrder: [3, 1, 0, 2, 4],
    labels: ['中軍', '中左', '中右', '最左', '最右'],
    centerIdx: 0
  };
}

function getSelectedP1Commander() {
  if (pvpState.p1Commander && pvpState.p1Picks.includes(pvpState.p1Commander)) {
    return pvpState.p1Commander;
  }
  const fb = pvpState.p1Picks[0] || null;
  pvpState.p1Commander = fb;
  return fb;
}

function ensurePvpPresets() {
  if (!Array.isArray(saveData.pvpPresets) || saveData.pvpPresets.length !== 3) {
    saveData.pvpPresets = DEFAULT_PVP_PRESETS.map(p => ({ name: p.name, picks: [...p.picks], commander: p.commander || p.picks[0] }));
  }
  if (typeof saveData.pvpActivePreset !== 'number' || saveData.pvpActivePreset < 0 || saveData.pvpActivePreset > 2) {
    saveData.pvpActivePreset = 0;
  }
  return saveData.pvpPresets;
}

function syncCurrentPvpPreset() {
  if (pvpModalContext === 'campaign') return;
  const presets = ensurePvpPresets();
  const idx = saveData.pvpActivePreset || 0;
  presets[idx].picks = [...pvpState.p1Picks].slice(0, 5);
  presets[idx].commander = getSelectedP1Commander();
  persistSave();
}

function selectPvpPreset(idx) {
  const presets = ensurePvpPresets();
  if (idx < 0 || idx >= presets.length) return;
  saveData.pvpActivePreset = idx;
  pvpSwapSourceIdx = null;
  pvpState.p1Picks = [...presets[idx].picks].filter(id => ALL_PLAYER_IDS.includes(id)).slice(0, 5);
  pvpState.p1Commander = (presets[idx].commander && pvpState.p1Picks.includes(presets[idx].commander))
    ? presets[idx].commander
    : (pvpState.p1Picks[0] || null);
  persistSave();
  AudioManager.play('guqin');
  renderPvpSetupModal();
}

function swapPvpSlots(idxA, idxB) {
  if (idxA === idxB || idxA < 0 || idxB < 0 || idxA >= pvpState.p1Picks.length || idxB >= pvpState.p1Picks.length) return;
  const tmp = pvpState.p1Picks[idxA];
  pvpState.p1Picks[idxA] = pvpState.p1Picks[idxB];
  pvpState.p1Picks[idxB] = tmp;
  pvpSwapSourceIdx = null;
  syncCurrentPvpPreset();
  AudioManager.play('guqin');
  renderPvpSetupModal();
}

function onPvpSlotClick(slotIdx) {
  if (slotIdx < 0 || slotIdx >= pvpState.p1Picks.length) return;
  if (pvpSwapSourceIdx === null) {
    pvpSwapSourceIdx = slotIdx;
    AudioManager.play('click');
    renderPvpSetupModal();
  } else if (pvpSwapSourceIdx === slotIdx) {
    pvpSwapSourceIdx = null;
    AudioManager.play('undo');
    renderPvpSetupModal();
  } else {
    swapPvpSlots(pvpSwapSourceIdx, slotIdx);
  }
}

function removePvpHeroAt(slotIdx) {
  if (slotIdx < 0 || slotIdx >= pvpState.p1Picks.length) return;
  const removed = pvpState.p1Picks.splice(slotIdx, 1)[0];
  if (pvpState.p1Commander === removed) {
    pvpState.p1Commander = pvpState.p1Picks[0] || null;
  }
  pvpSwapSourceIdx = null;
  syncCurrentPvpPreset();
  AudioManager.play('undo');
  renderPvpSetupModal();
}

function onPvpSlotDragStart(e, slotIdx) {
  pvpDragSourceIdx = slotIdx;
  if (e.dataTransfer) {
    e.dataTransfer.effectAllowed = 'move';
    try { e.dataTransfer.setData('text/plain', String(slotIdx)); } catch (err) {}
  }
}

function onPvpSlotDragOver(e, slotIdx) {
  if (pvpDragSourceIdx === null || pvpDragSourceIdx === slotIdx || slotIdx >= pvpState.p1Picks.length) return;
  e.preventDefault();
  if (e.currentTarget) e.currentTarget.classList.add('drag-over');
}

function onPvpSlotDragLeave(e) {
  if (e.currentTarget) e.currentTarget.classList.remove('drag-over');
}

function onPvpSlotDrop(e, slotIdx) {
  e.preventDefault();
  if (e.currentTarget) e.currentTarget.classList.remove('drag-over');
  if (pvpDragSourceIdx !== null && pvpDragSourceIdx !== slotIdx && slotIdx < pvpState.p1Picks.length) {
    swapPvpSlots(pvpDragSourceIdx, slotIdx);
  }
  pvpDragSourceIdx = null;
}

function onPvpSlotDragEnd() {
  pvpDragSourceIdx = null;
  document.querySelectorAll('#pvpFormationSlots .pvp-slot-item.drag-over').forEach(el => el.classList.remove('drag-over'));
}

function promotePvpCommander(slotIdx) {
  if (slotIdx < 0 || slotIdx >= pvpState.p1Picks.length) return;
  pvpState.p1Commander = pvpState.p1Picks[slotIdx];
  pvpSwapSourceIdx = null;
  syncCurrentPvpPreset();
  AudioManager.play('taiji');
  renderPvpSetupModal();
}

function setPvpCommanderById(heroId) {
  if (pvpModalContext === 'campaign' && !saveData.roster[heroId]) {
    AudioManager.play('bell');
    return;
  }
  const lim = getCurrentPvpPickLimit();
  const idx = pvpState.p1Picks.indexOf(heroId);
  if (idx >= 0) {
    // 獨立設帥：僅切換主帥星標，不改變任何人的站位！
    pvpState.p1Commander = heroId;
  } else if (pvpState.p1Picks.length < lim) {
    pvpState.p1Picks.push(heroId);
    pvpState.p1Commander = heroId;
  } else {
    const curCmd = getSelectedP1Commander();
    const curIdx = Math.max(0, pvpState.p1Picks.indexOf(curCmd));
    pvpState.p1Picks[curIdx] = heroId;
    pvpState.p1Commander = heroId;
  }
  pvpSwapSourceIdx = null;
  syncCurrentPvpPreset();
  AudioManager.play('taiji');
  renderPvpSetupModal();
}

function openAllCommanderAurasDialog() {
  const curCmd = getSelectedP1Commander();
  const rows = ALL_PLAYER_IDS.map(hid => {
    const tpl = DATA_UNITS[hid];
    const aura = DATA_COMMANDER_AURAS[hid];
    if (!tpl || !aura) return '';
    const isCur = (hid === curCmd);
    const locked = (pvpModalContext === 'campaign' && !saveData.roster[hid]);
    return `
      <div class="pvp-aura-row${isCur ? ' active' : ''}${locked ? ' locked' : ''}">
        ${buildAvatarHtml(hid, 'sm', false)}
        <div class="pvp-aura-info">
          <div class="pvp-aura-title"><strong>${tpl.name}</strong>・<span>${aura.name}</span></div>
          <div class="pvp-aura-desc">${aura.desc}</div>
        </div>
        <button type="button" class="pvp-aura-pick-btn${isCur ? ' cur' : ''}" ${(isCur || locked) ? 'disabled' : ''} onclick="setPvpCommanderById('${hid}'); closeInkDialog();">
          ${isCur ? '目前主帥' : (locked ? '未解鎖' : '★ 設為主帥')}
        </button>
      </div>`;
  }).join('');
  showInkDialog({
    seal: '帥',
    sealTone: 'warn',
    title: '👑 十五名將・主帥光環總覽',
    bodyHtml: `<div style="font-size:0.72rem; color:#9a9284; margin-bottom:6px;">主帥星標獨立於陣前站位，點右側按鈕即可直接指定主帥（不影響站位）：</div><div class="pvp-aura-list">${rows}</div>`,
    actions: [{ label: '關閉', cls: 'primary' }]
  });
}

function clearPvpPicks() {
  if (!pvpState.p1Picks.length) return;
  pvpState.p1Picks = [];
  pvpState.p1Commander = null;
  pvpSwapSourceIdx = null;
  syncCurrentPvpPreset();
  AudioManager.play('undo');
  renderPvpSetupModal();
}

function getActiveCombosForPicks(picks) {
  const set = new Set(picks || []);
  const reqMap = {
    kong_hui: ['p_kong', 'p_hui'],
    kong_lu: ['p_kong', 'p_lu'],
    gong_wo: ['p_gong', 'p_wo'],
    ziyou_zixia: ['p_ziyou', 'p_zixia'],
    trio: ['p_kong', 'p_lu', 'p_hui'],
    kong_nanzi: ['p_kong', 'p_nanzi'],
    lu_taishan: ['p_lu', 'p_taishan'],
    min_boniu: ['p_min', 'p_boniu'],
    zhonggong_ranyou: ['p_zhonggong', 'p_ranyou'],
    agu_yanzhengzai: ['p_agu', 'p_yanzhengzai']
  };
  return BOND_PAIRS.filter(bp => {
    const req = reqMap[bp.id];
    return req && req.every(id => set.has(id));
  });
}

function openPvpRulesDialog() {
  showInkDialog({
    seal: '規',
    sealTone: 'info',
    title: '⚔ 杏壇演武・5v5 公平對戰規則',
    bodyHtml: `
      <div style="display:flex; flex-direction:column; gap:7px; font-size:0.78rem; line-height:1.55;">
        <div>• <strong>浩然戰意（0～5階）</strong>：全員 0 階開局，絕無首回合秒殺！普攻/克己(每回合限1次)/太極/擊殺漲戰意；<strong>2 階開鋒專武＋絕招(CD2)</strong>、<strong>4 階開大絕(CD3・落2階)</strong>與合體奧義。</div><div>• <strong>遺志傳承與孤軍雙動</strong>：隊友陣亡觸發【遺志】全隊 +1 戰意/+15%盾/CD-1；僅剩 1～2 人且落後 ≥2 人啟動【孤軍覺醒】2 AP 雙動＋杏壇權重 ×2！</div>
        <div>• <strong>交替單隻行動</strong>：開局卜陰陽定先手（純粹互補制），雙方每次輪流操作 1 位武將，直到全場行動點耗盡結算大回合。</div>
        <div>• <strong>中軍陣列＋獨立設帥</strong>：站位順序為 <strong>#1中軍(正中) / #2中左 / #3中右 / #4最左 / #5最右</strong>；點選陣容席中兩位武將即可互換站位，點「☆設帥」獨立指定主帥光環（不影響站位）。</div>
        <div>• <strong>雙重勝利條件</strong>：全滅對手，或佔領中央<strong>【杏壇十字 5 格】</strong>人多者 +1 分、<strong>平手雙方皆不加分</strong>，先滿 <strong>3 分</strong>即勝（<strong>第 1 大回合為佈陣期不計分，第 2 大回合起正式計分</strong>）！</div>
        <div>• <strong>精選隊伍儲存</strong>：上方【陣一／陣二／陣三】會即時自動儲存於本機，下次開戰一鍵秒換流派。</div>
      </div>`,
    actions: [{ label: '明白了', cls: 'primary' }]
  });
}

function openPvpSetupModal(context = 'online', stageId = null) {
  pvpModalContext = context;
  if (stageId) activeCampaignDojoId = stageId;
  pvpState.pickingSide = 'player';
  const lim = getCurrentPvpPickLimit();
  const statusEl = document.getElementById('pvpOnlineStatusMsg');
  if (statusEl) statusEl.textContent = '';

  pvpSwapSourceIdx = null;
  if (context === 'campaign') {
    const owned = ALL_PLAYER_IDS.filter(id => saveData.roster[id]);
    const prevValid = (pvpState.p1Picks || []).filter(id => owned.includes(id));
    const picks = [...prevValid].slice(0, lim);
    for (const id of owned) {
      if (picks.length >= lim) break;
      if (!picks.includes(id)) picks.push(id);
    }
    pvpState.p1Picks = picks;
    pvpState.p1Commander = (pvpState.p1Commander && picks.includes(pvpState.p1Commander)) ? pvpState.p1Commander : (picks[0] || null);
  } else {
    const presets = ensurePvpPresets();
    const curPreset = presets[saveData.pvpActivePreset || 0];
    pvpState.p1Picks = [...(curPreset?.picks || [])].filter(id => ALL_PLAYER_IDS.includes(id)).slice(0, 5);
    pvpState.p1Commander = (curPreset?.commander && pvpState.p1Picks.includes(curPreset.commander))
      ? curPreset.commander
      : (pvpState.p1Picks[0] || null);
  }
  renderPvpSetupModal();
  document.getElementById('pvpSetupModal').classList.add('show');
}
async function confirmStartCampaignDojo() {
  const lim = getCurrentPvpPickLimit();
  if (pvpState.p1Picks.length !== lim) return;
  const baseSt = DATA_STAGES.find(s => s.id === activeCampaignDojoId) || DATA_STAGES[0];
  const dojo = DATA_DOJO_CONFIG[baseSt.id] || { size: 5, aiTier: 'master', startHex: 'qian', enemyPicks: ['p_kong','p_lu','p_hui','p_zixia','p_zhonggong'], style: '名將對決' };
  cleanupOnlinePvpListeners(false);
  closeModal('pvpSetupModal');
  const stStory = typeof DATA_STORIES !== 'undefined' && DATA_STORIES[baseSt.id]?.preBattle;
  if (stStory && !(saveData.seenStories || []).includes(baseSt.id + '_pre')) {
    await StoryEngine.play(stStory, baseSt.id + '_pre', true);
  }
  pvpState.p1Commander = getSelectedP1Commander() || pvpState.p1Picks[0];
  pvpState.p2Picks = [...dojo.enemyPicks];
  pvpState.p2Commander = pvpState.p2Picks[0] || 'p_kong';
  const dojoStage = Object.assign({}, baseSt, {
    isPvp: true,
    isAiPvp: true,
    isCampaignDojo: true,
    aiTier: dojo.aiTier,
    teamSize: dojo.size,
    startHex: dojo.startHex || 'qian',
    victoryType: 'pvp',
    obstacles: [[2, 2], [2, 6], [6, 2], [6, 6]],
    modifiers: { lockHexagram: null, starvationPct: 0, banNormalHeal: false }
  });
  launchPvpStage(dojoStage);
}
function startTower15MirrorMatch() {
  if (pvpState.p1Picks.length !== 5) return;
  const fl = getTowerFloorDef(15);
  cleanupOnlinePvpListeners(false);
  closeModal('pvpSetupModal');
  pvpState.p1Commander = getSelectedP1Commander() || pvpState.p1Picks[0];
  pvpState.p2Picks = [...pvpState.p1Picks];
  pvpState.p2Commander = pvpState.p1Commander;
  const stage15 = {
    id: 'tower_f15',
    isTowerFloor: true,
    isPvp: true,
    isAiPvp: true,
    floor: 15,
    realm: fl ? fl.realm : '知命境',
    milestone: true,
    affixes: [],
    dutyUnits: [],
    cityLabel: '天道15F・鏡像演武',
    region: '知命境・5v5 宗師鏡像演武',
    name: '孔門心魔鏡像戰（公平滿配 5v5）',
    enemyScale: 1.0,
    randomStartHex: true,
    startHex: null,
    victoryType: 'pvp',
    rewardGold: 600 + 15 * 90,
    rewardExp: 180 + 15 * 25,
    obstacles: [[2, 2], [2, 6], [6, 2], [6, 6]],
    modifiers: { lockHexagram: null, starvationPct: 0, banNormalHeal: false },
    playerSlots: [[7, 2], [7, 3], [7, 4], [7, 5], [7, 6]],
    enemySpawns: []
  };
  launchPvpStage(stage15);
}
function resolveAiPracticeEnemyPicks(mode) {
  const presets = ensurePvpPresets();
  const metaMap = {
    meta_control: ['p_kong', 'p_lu', 'p_wo', 'p_nanzi', 'p_hui'],
    meta_tank:    ['p_zhonggong', 'p_min', 'p_boniu', 'p_yanzhengzai', 'p_taishan'],
    meta_dodge:   ['p_agu', 'p_zixia', 'p_ziyou', 'p_ranyou', 'p_gong']
  };
  if (mode === 'mirror') return [...pvpState.p1Picks];
  if (metaMap[mode]) return [...metaMap[mode]];
  if (mode && mode.startsWith('preset_')) {
    const idx = Number(mode.split('_')[1]);
    const p = presets[idx];
    if (p && Array.isArray(p.picks) && p.picks.length === 5) return [...p.picks];
  }
  // smart_rand: 智慧抽出一支陰陽互補、含坦/輸出/輔助的平衡 5 人強陣
  const tanks = ['p_zhonggong', 'p_min', 'p_boniu'];
  const supports = ['p_hui', 'p_yanzhengzai', 'p_ziyou', 'p_kong'];
  const carries = ['p_lu', 'p_zixia', 'p_agu', 'p_nanzi', 'p_taishan', 'p_wo', 'p_gong', 'p_ranyou'];
  const pickOne = arr => arr[Math.floor(Math.random() * arr.length)];
  const chosen = [];
  const addUniq = id => { if (id && !chosen.includes(id)) chosen.push(id); };
  addUniq(pickOne(tanks));
  addUniq(pickOne(supports));
  const pool = [...ALL_PLAYER_IDS].sort(() => Math.random() - 0.5);
  for (const id of carries.sort(() => Math.random() - 0.5)) {
    if (chosen.length >= 5) break;
    addUniq(id);
  }
  for (const id of pool) {
    if (chosen.length >= 5) break;
    addUniq(id);
  }
  // 確保至少同時擁有陽與陰以觸發太極合擊
  const hasYang = chosen.some(id => (DATA_UNITS[id]?.yinYang || '').includes('陽'));
  const hasYin = chosen.some(id => (DATA_UNITS[id]?.yinYang || '').includes('陰'));
  if (!hasYang) chosen[chosen.length - 1] = 'p_lu';
  if (!hasYin) chosen[chosen.length - 1] = 'p_hui';
  return chosen.slice(0, 5);
}
function startAiPvpPracticeMatch() {
  if (pvpState.p1Picks.length !== 5) {
    const msg = document.getElementById('pvpOnlineStatusMsg');
    if (msg) msg.textContent = '⚠ 請先選滿 5 名出戰武將！';
    return;
  }
  const selEl = document.getElementById('pvpAiPresetSelect');
  const aiMode = selEl ? selEl.value : 'smart_rand';
  const modeNames = {
    smart_rand: '隨機強陣',
    mirror: '鏡像同陣',
    preset_0: '陣一',
    preset_1: '陣二',
    preset_2: '陣三',
    meta_control: '強控爆發陣',
    meta_tank: '鐵壁反打陣',
    meta_dodge: '清流閃反陣'
  };
  if (aiMode.startsWith('preset_')) {
    const idx = Number(aiMode.split('_')[1]);
    const p = ensurePvpPresets()[idx];
    if (!p || !Array.isArray(p.picks) || p.picks.length !== 5) {
      const msg = document.getElementById('pvpOnlineStatusMsg');
      if (msg) msg.textContent = `⚠ 【${p?.name || '該陣容'}】尚未選滿 5 人，請先編滿或改選其他電腦陣容！`;
      AudioManager.play('bell');
      return;
    }
  }
  cleanupOnlinePvpListeners(false);
  closeModal('pvpSetupModal');
  pvpState.p1Commander = getSelectedP1Commander() || pvpState.p1Picks[0];
  pvpState.p2Picks = resolveAiPracticeEnemyPicks(aiMode);
  if (aiMode === 'mirror') pvpState.p2Commander = pvpState.p1Commander;
  else if (aiMode.startsWith('preset_')) { const _pr = ensurePvpPresets()[Number(aiMode.split('_')[1])]; pvpState.p2Commander = (_pr?.commander && pvpState.p2Picks.includes(_pr.commander)) ? _pr.commander : pvpState.p2Picks[0]; }
  else pvpState.p2Commander = pvpState.p2Picks[0] || 'p_kong';
  const aiLabel = modeNames[aiMode] || '宗師電腦';
  const stageAi = {
    id: 'pvp_ai_practice',
    isPvp: true,
    isAiPvp: true,
    isPracticeAi: true,
    aiTier: 'master',
    aiModeName: aiLabel,
    cityLabel: `電腦演武・${aiLabel}`,
    region: '單人測陣・5v5 宗師電腦對決',
    name: `杏壇演武・對戰電腦（${aiLabel}）`,
    enemyScale: 1.0,
    randomStartHex: true,
    startHex: null,
    victoryType: 'pvp',
    obstacles: [[2, 2], [2, 6], [6, 2], [6, 6]],
    modifiers: { lockHexagram: null, starvationPct: 0, banNormalHeal: false },
    playerSlots: [[7, 2], [7, 3], [7, 4], [7, 5], [7, 6]],
    enemySpawns: []
  };
  launchPvpStage(stageAi);
}
function switchPvpPickSide(side) {
  pvpState.pickingSide = side;
  renderPvpSetupModal();
}
function togglePvpHeroPick(heroId) {
  if (pvpModalContext === 'campaign' && !saveData.roster[heroId]) {
    AudioManager.play('bell');
    return;
  }
  const arr = pvpState.pickingSide === 'player' ? pvpState.p1Picks : pvpState.p2Picks;
  const lim = getCurrentPvpPickLimit();
  const idx = arr.indexOf(heroId);
  if (idx >= 0) {
    arr.splice(idx, 1);
    if (pvpState.p1Commander === heroId) pvpState.p1Commander = arr[0] || null;
    AudioManager.play('undo');
  } else {
    if (arr.length >= lim) {
      AudioManager.play('bell');
      return;
    }
    arr.push(heroId);
    if (!pvpState.p1Commander || !arr.includes(pvpState.p1Commander)) pvpState.p1Commander = arr[0];
    AudioManager.play('guqin');
  }
  pvpSwapSourceIdx = null;
  syncCurrentPvpPreset();
  renderPvpSetupModal();
}
function randomizePvpSide() {
  const lim = getCurrentPvpPickLimit();
  const pool = pvpModalContext === 'campaign'
    ? ALL_PLAYER_IDS.filter(id => saveData.roster[id])
    : [...ALL_PLAYER_IDS];
  for (let i = pool.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [pool[i], pool[j]] = [pool[j], pool[i]];
  }
  const picks = pool.slice(0, lim);
  if (pvpState.pickingSide === 'player') { pvpState.p1Picks = picks; pvpState.p1Commander = picks[0] || null; }
  else { pvpState.p2Picks = picks; pvpState.p2Commander = picks[0] || null; }
  pvpSwapSourceIdx = null;
  syncCurrentPvpPreset();
  AudioManager.play('guqin');
  renderPvpSetupModal();
}
function renderPvpSetupModal() {
  pvpState.pickingSide = 'player';
  const arr = pvpState.p1Picks;
  const isT15 = (pvpModalContext === 'tower15');
  const isCamp = (pvpModalContext === 'campaign');
  const lim = getCurrentPvpPickLimit();

  const titEl = document.getElementById('pvpModalTitle');
  const onlPanel = document.getElementById('pvpOnlinePanel');
  const t15Panel = document.getElementById('pvpTower15Panel');
  const campPanel = document.getElementById('pvpCampaignPanel');
  const intelBox = document.getElementById('pvpEnemyIntelBox');
  const presetTabs = document.getElementById('pvpPresetTabs');
  const stObj = isCamp ? (DATA_STAGES.find(s => s.id === activeCampaignDojoId) || DATA_STAGES[0]) : null;
  const dojo = isCamp && stObj ? DATA_DOJO_CONFIG[stObj.id] : null;

  if (titEl) titEl.textContent = isCamp && stObj
    ? `⚔ ${stObj.cityLabel}・點將台`
    : (isT15 ? '🗼 15F 心魔鏡像・點將台' : '⚔ 杏壇演武・點將台');
  if (onlPanel) onlPanel.style.display = (!isT15 && !isCamp) ? 'flex' : 'none';
  if (t15Panel) t15Panel.style.display = isT15 ? 'flex' : 'none';
  if (campPanel) campPanel.style.display = isCamp ? 'flex' : 'none';
  if (presetTabs) {
    presetTabs.style.display = isCamp ? 'none' : 'flex';
    if (!isCamp) {
      const presets = ensurePvpPresets();
      const curIdx = saveData.pvpActivePreset || 0;
      presetTabs.querySelectorAll('.pvp-preset-tab').forEach((btn, i) => {
        btn.classList.toggle('active', i === curIdx);
        const cnt = (presets[i]?.picks || []).length;
        btn.innerHTML = `${presets[i]?.name || `陣${i + 1}`}<span class="pvp-tab-cnt">${cnt}/5</span>`;
      });
    }
  }
  if (intelBox) {
    if (isCamp && dojo) {
      intelBox.style.display = 'block';
      const eCmdId = dojo.enemyPicks[0];
      const eAura = DATA_COMMANDER_AURAS[eCmdId];
      const hName = DATA_HEXAGRAMS.find(h => h.id === dojo.startHex)?.name || '乾卦';
      const eNames = dojo.enemyPicks.map((id, i) => i === 0 ? `👑${DATA_UNITS[id]?.name}` : DATA_UNITS[id]?.name).join('、');
      intelBox.innerHTML = `<div>🚩 <strong>敵方【${dojo.style}】</strong>（${hName}）：${eNames}</div><div style="color:#ffb3c4; margin-top:2px;">敵帥【${eAura?.name}】：${eAura?.desc}</div>`;
    } else {
      intelBox.style.display = 'none';
    }
  }

  const onlCnt = document.getElementById('pvpOnlinePickCount');
  if (onlCnt) {
    onlCnt.textContent = `${arr.length}/${lim}`;
    onlCnt.classList.toggle('ready', arr.length === lim);
  }
  const createBtn = document.getElementById('btnCreateOnlineRoom');
  const joinBtn = document.getElementById('btnJoinOnlineRoom');
  const aiBtn = document.getElementById('btnStartAiPvp');
  const aiSel = document.getElementById('pvpAiPresetSelect');
  const t15Btn = document.getElementById('btnStartTower15Mirror');
  const campBtn = document.getElementById('btnStartCampaignDojo');
  if (createBtn) createBtn.disabled = (arr.length !== 5);
  if (joinBtn) joinBtn.disabled = (arr.length !== 5);
  if (aiBtn) aiBtn.disabled = (arr.length !== 5);
  if (aiSel && !isCamp) {
    const ps = ensurePvpPresets();
    [0, 1, 2].forEach(i => {
      const opt = aiSel.querySelector(`option[value="preset_${i}"]`);
      if (opt) {
        const cnt = (ps[i]?.picks || []).length;
        opt.textContent = `📋 電腦：對打【${ps[i]?.name || `陣${i+1}`}】(${cnt}/5)`;
      }
    });
  }
  if (t15Btn) t15Btn.disabled = (arr.length !== 5);
  if (campBtn) campBtn.disabled = (arr.length !== lim);

  const getYyMeta = (tpl) => {
    const yy = tpl ? (tpl.yinYang || '') : '';
    if (yy.includes('陽') && yy.includes('陰')) return { cls: 'yy-dual', label: '陰陽', short: '雙' };
    if (yy.includes('陽')) return { cls: 'yy-yang', label: '陽', short: '陽' };
    return { cls: 'yy-yin', label: '陰', short: '陰' };
  };

  // 1. 渲染陣前站位橫排（依實際棋盤由左至右排序：最左 #4 ｜ 中左 #2 ｜ 中軍 #1 ｜ 中右 #3 ｜ 最右 #5）
  const layout = getFormationLayout(lim);
  const cmdId = getSelectedP1Commander();
  if (pvpSwapSourceIdx !== null && pvpSwapSourceIdx >= arr.length) pvpSwapSourceIdx = null;
  const hintEl = document.getElementById('pvpFormationHint');
  if (hintEl) {
    if (pvpSwapSourceIdx !== null && arr[pvpSwapSourceIdx]) {
      const sTpl = DATA_UNITS[arr[pvpSwapSourceIdx]];
      hintEl.textContent = `⇄ 已選【${sTpl?.name || ''}・${layout.labels[pvpSwapSourceIdx]}】→ 點另一將互換位置（再點自己取消）`;
      hintEl.classList.add('swapping');
    } else {
      hintEl.textContent = '⚔ 陣前站位（與棋盤左右一致）｜點兩將換位・點 ☆ 獨立設帥';
      hintEl.classList.remove('swapping');
    }
  }
  const formEl = document.getElementById('pvpFormationSlots');
  if (formEl) {
    formEl.className = 'pvp-formation-bar' + (lim <= 3 ? ' cols-3' : (lim === 4 ? ' cols-4' : ''));
    let fHtml = '';
    layout.visualOrder.forEach(i => {
      const hid = arr[i];
      const tpl = hid ? DATA_UNITS[hid] : null;
      const posLbl = layout.labels[i] || `席${i + 1}`;
      const isCenter = (i === layout.centerIdx);
      const isCmd = Boolean(hid && hid === cmdId);
      const isSwapSrc = (pvpSwapSourceIdx === i);
      const isSwapTgt = (pvpSwapSourceIdx !== null && pvpSwapSourceIdx !== i && Boolean(tpl));
      const itemCls = `pvp-slot-item${tpl ? '' : ' empty'}${isCmd ? ' is-cmd' : ''}${isCenter ? ' is-center' : ''}${isSwapSrc ? ' swap-src' : ''}${isSwapTgt ? ' swap-target' : ''}`;
      if (tpl) {
        const ym = getYyMeta(tpl);
        fHtml += `
          <div class="${itemCls}" draggable="true" ondragstart="onPvpSlotDragStart(event,${i})" ondragover="onPvpSlotDragOver(event,${i})" ondragleave="onPvpSlotDragLeave(event)" ondrop="onPvpSlotDrop(event,${i})" ondragend="onPvpSlotDragEnd()">
            <span class="pvp-slot-pos">${isCenter ? '◆' : ''}${posLbl}</span>
            <div class="pvp-slot-circle-wrap">
              <button type="button" class="pvp-slot-circle filled" onclick="onPvpSlotClick(${i})" title="點擊選取並與其他名將互換位置（可拖曳）">
                ${isCmd ? '<span class="pvp-slot-crown">★</span>' : `<span class="pvp-slot-idx">#${i + 1}</span>`}
                ${buildAvatarHtml(hid, 'sm', false)}
                <span class="pvp-slot-yy ${ym.cls}">${ym.short}</span>
              </button>
              <button type="button" class="pvp-slot-remove" onclick="event.stopPropagation(); removePvpHeroAt(${i})" title="移出陣容">×</button>
            </div>
            <div class="pvp-slot-foot">
              <span class="pvp-slot-name">${tpl.name}</span>
              <button type="button" class="pvp-star-btn${isCmd ? ' active' : ''}" onclick="event.stopPropagation(); promotePvpCommander(${i})" title="設為主帥（不影響站位）">${isCmd ? '★主帥' : '☆設帥'}</button>
            </div>
          </div>`;
      } else {
        fHtml += `
          <div class="${itemCls}">
            <span class="pvp-slot-pos">${isCenter ? '◆' : ''}${posLbl}</span>
            <div class="pvp-slot-circle empty"><span>#${i + 1}</span></div>
            <div class="pvp-slot-foot"><span class="pvp-slot-name muted">${posLbl}</span></div>
          </div>`;
      }
    });
    formEl.innerHTML = fHtml;
  }

  // 2. 渲染動態主帥光環 ＋ 陰陽平衡統計 ＋ 本陣合體奧義膠囊
  const cmdBox = document.getElementById('pvpCommanderPreview');
  if (cmdBox) {
    const cmdTpl = cmdId ? DATA_UNITS[cmdId] : null;
    const aura = cmdId ? DATA_COMMANDER_AURAS[cmdId] : null;
    const activeCombos = getActiveCombosForPicks(arr);
    let yangCnt = 0, yinCnt = 0, dualCnt = 0;
    arr.forEach(hid => {
      const yy = DATA_UNITS[hid]?.yinYang || '';
      if (yy.includes('陽') && yy.includes('陰')) dualCnt++;
      else if (yy.includes('陽')) yangCnt++;
      else if (yy.includes('陰')) yinCnt++;
    });
    const canTaiji = (dualCnt > 0 && arr.length >= 2) || (yangCnt > 0 && yinCnt > 0);
    const pureBadge = (arr.length >= 2 && !canTaiji)
      ? (yangCnt === arr.length ? ' <b class="t-yang">🔥純陽無極</b>' : (yinCnt === arr.length ? ' <b class="t-yin">🌊純陰歸元</b>' : ''))
      : '';
    const yyBalancePill = arr.length > 0
      ? `<span class="pvp-yy-summary ${arr.length >= 2 ? 'ok' : ''}">☯ <b class="t-yang">陽${yangCnt}</b>・<b class="t-yin">陰${yinCnt}</b>${dualCnt ? `・<b class="t-dual">雙${dualCnt}</b>` : ''}${pureBadge}</span>`
      : '';
    const cmdLine = `
      <div class="pvp-syn-head">
        <div class="pvp-syn-cmd${cmdTpl && aura ? '' : ' muted'}">${
          cmdTpl && aura
            ? `👑 <strong>${cmdTpl.name}・${aura.name}</strong>：${aura.desc}`
            : '請點選下方名將入陣（點 ☆ 獨立指定主帥）'
        }</div>
        <button type="button" class="pvp-aura-all-btn" onclick="openAllCommanderAurasDialog()">👑 光環總覽</button>
      </div>`;
    const tagsHtml = yyBalancePill + activeCombos.map(c => `<span class="pvp-combo-pill">☯ ${c.comboName}</span>`).join('');
    const comboLine = tagsHtml ? `<div class="pvp-syn-combos">${tagsHtml}</div>` : '';
    cmdBox.innerHTML = cmdLine + comboLine;
  }

  // 3. 渲染 15 名將 5×3 一屏無捲軸點將盤（強化陰陽冷暖高對比辨識）
  const gridEl = document.getElementById('pvpPickGrid');
  if (!gridEl) return;
  gridEl.innerHTML = '';
  ALL_PLAYER_IDS.forEach(hid => {
    const tpl = DATA_UNITS[hid];
    const st = getPvpHeroStatSummary(hid);
    const ym = getYyMeta(tpl);
    const lockedCamp = (pvpModalContext === 'campaign' && !saveData.roster[hid]);
    const pickIdx = arr.indexOf(hid);
    const isPicked = pickIdx >= 0;
    const isCardCmd = (isPicked && hid === cmdId);
    const isRanged = st.range >= 2;
    const card = document.createElement('div');
    card.className = `pvp-pick-card ${ym.cls}` + (isPicked ? (isCardCmd ? ' picked-cmd' : ' picked-p1') : '');
    if (lockedCamp) card.style.opacity = '0.35';
    card.onclick = () => togglePvpHeroPick(hid);
    const posShort = isPicked ? (layout.labels[pickIdx] || `#${pickIdx + 1}`) : '';
    card.innerHTML = `
      ${isPicked ? `<span class="pvp-pick-num">${isCardCmd ? '★' : ''}${posShort}</span>` : `<span class="pvp-pick-rng ${isRanged ? 'ranged' : 'melee'}">${isRanged ? '遠' : '近'}</span>`}
      <span class="pvp-yy-badge ${ym.cls}">${ym.label}</span>
      ${buildAvatarHtml(hid, 'sm', false)}
      <button type="button" class="pvp-info-btn" title="查看滿配履歷" onclick="event.stopPropagation(); openPvpHeroPreview('${hid}')">i</button>
      <div class="pvp-pick-name">${tpl.name}</div>`;
    gridEl.appendChild(card);
  });
  refreshAllSpriteCanvases();
}
function startPvpMatch() {
  if (pvpState.p1Picks.length !== 5 || pvpState.p2Picks.length !== 5) return;
  cleanupOnlinePvpListeners(false);
  closeModal('pvpSetupModal');
  const pvpStage = {
    id: 'pvp_xingtan',
    isPvp: true,
    randomStartHex: true,
    cityLabel: '杏壇演武',
    region: '公平競技・5v5 交替對決',
    name: '杏壇演武（同機雙人）',
    enemyScale: 1.0,
    startHex: null,
    victoryType: 'pvp',
    obstacles: [[2, 2], [2, 6], [6, 2], [6, 6]],
    modifiers: { lockHexagram: null, starvationPct: 0, banNormalHeal: false },
    playerSlots: [[7, 2], [7, 3], [7, 4], [7, 5], [7, 6]],
    enemySpawns: []
  };
  launchPvpStage(pvpStage);
}
function launchPvpStage(stageObj, presetDiv = null) {
  activeStage = stageObj;
  resetBattleGoalState();
  document.getElementById('endOverlay').classList.remove('show');
  switchScene('battle');
  turnNumber = 1;
  const presetDivRes = (presetDiv && typeof presetDiv === 'object') ? presetDiv.result : presetDiv;
  const presetHexIdx = (presetDiv && typeof presetDiv === 'object' && typeof presetDiv.hexIdx === 'number') ? presetDiv.hexIdx : null;
  const needRollHex = Boolean(activeStage.randomStartHex);
  if (needRollHex && presetHexIdx === null) {
    awaitingOpeningDivination = true;
    hexIndex = 0;
  } else {
    awaitingOpeningDivination = false;
    const stHexIdx = (presetHexIdx !== null) ? presetHexIdx : DATA_HEXAGRAMS.findIndex(h => h.id === (activeStage.startHex || 'qian'));
    hexIndex = (stHexIdx >= 0 && stHexIdx < DATA_HEXAGRAMS.length) ? stHexIdx : 0;
  }
  hexLockedByStage = false; hexCountdown = 2;
  const maxFlips = (pvpState.p1Picks.length <= 3) ? 1 : 2;
  hexFlipRemaining = maxFlips; hexFlipUsedThisTurn = false; forecastVisible = false; xinzhaiDomainTurns = 0;
  pvpState.scores = { player: 0, enemy: 0 };
  const p1CmdId = (pvpState.p1Commander && pvpState.p1Picks.includes(pvpState.p1Commander)) ? pvpState.p1Commander : (pvpState.p1Picks[0] || 'p_kong');
  const p2CmdId = (pvpState.p2Commander && pvpState.p2Picks.includes(pvpState.p2Commander)) ? pvpState.p2Commander : (pvpState.p2Picks[0] || 'p_kong');
  pvpState.commanders = { player: p1CmdId, enemy: p2CmdId };
  const isDojoNoEnemyQb = Boolean(activeStage && activeStage.isCampaignDojo);
  pvpState.qibingLevel = {
    player: getQibingLevelForPicks(pvpState.p1Picks),
    enemy: isDojoNoEnemyQb ? 0 : getQibingLevelForPicks(pvpState.p2Picks)
  };
  pvpState.gold = {
    player: 1000 + (pvpState.commanders.player === 'p_gong' ? 400 : 0),
    enemy: 1000 + (pvpState.commanders.enemy === 'p_gong' ? 400 : 0)
  };
  pvpState.hexFlipRemaining = { player: maxFlips, enemy: maxFlips };
  pvpState.hexFlipUsedThisTurn = { player: false, enemy: false };
  pvpState.gongHexFlipRemaining = { player: 1, enemy: 1 };
  pvpState.xinzhaiTurns = { player: 0, enemy: 0 };
  pvpState.lastActionByTeam = { player: null, enemy: null };
  pvpState.usedCombos = { player: {}, enemy: {} };
  pvpState.huiTaijiBoostUsed = { player: false, enemy: false };
  aiPvpThinking = false;
  selectedUnitId = null; actionMode = 'move'; activeComboDef = null; pendingMove = null;
  activeSkillPen40 = false; activeUltOrCombo = false; ultAlertPendingIds.clear(); reinforcementWaveIdx = 0; bossTelegraphs = [];
  reachableTiles.clear(); targetableTiles.clear(); lastPlayerAction = null;

  grid = Array.from({ length: GRID_SIZE }, () => Array(GRID_SIZE).fill(0));
  (activeStage.obstacles || []).forEach(([r, c]) => { grid[r][c] = 1; });
  if (!awaitingOpeningDivination) applyHexagramTerrain();

  units = []; fallenAllies = [];
  const getSymSlots = (row, cnt, mirrorCols = false) => {
    // v3.5 中軍置中：#1中軍(4)、#2中左(3)、#3中右(5)、#4最左(2)、#5最右(6)；北軍鏡像對應 180° 翻轉視角
    let cols = [4, 3, 5, 2, 6];
    if (cnt <= 3) cols = [4, 3, 5];
    else if (cnt === 4) cols = [3, 5, 2, 6];
    return cols.map(c => [row, mirrorCols ? (GRID_SIZE - 1 - c) : c]);
  };
  const p1Slots = getSymSlots(7, pvpState.p1Picks.length, false);
  const p2Slots = getSymSlots(1, pvpState.p2Picks.length, true);
  const aiMirror = isAiPvpBattle();
  const isDojo = Boolean(activeStage && activeStage.isCampaignDojo);
  const applyPvpTeamStartBonuses = (u, teamKey) => {
    const cmd = pvpState.commanders[teamKey];
    const qb = pvpState.qibingLevel[teamKey] || 0;
    let hpMult = 1.0;
    if (cmd === 'p_hui') hpMult += 0.10;
    if (qb === 1) hpMult += 0.12;
    else if (qb >= 2) hpMult += 0.25;
    if (hpMult > 1.0) {
      u.maxHp = Math.round(u.maxHp * hpMult);
      u.hp = u.maxHp;
    }
    // v3.0 全員開局 0 階戰意（孔子主帥改為太極額外回血15%且韋編三絕不降戰意）
    if (cmd === 'p_yanzhengzai') u.shield = (u.shield || 0) + 40;
    if (qb === 1) u.shield = (u.shield || 0) + 45;
    else if (qb >= 2) {
      u.shield = (u.shield || 0) + 70;
      u.haoranGuard = 1;
    }
    if (hasJade(u, 'jade_houde')) u.shield = (u.shield || 0) + Math.round(u.maxHp * 0.15);
  };
  pvpState.p1Picks.forEach((hid, idx) => {
    const slot = p1Slots[idx];
    const prog = getFairPvpProgForHero(hid);
    const u = instantiateUnit(DATA_UNITS[hid], slot[0], slot[1], `p1_${hid}_${idx}`, prog);
    u.team = 'player'; u.baseHeroId = hid; u.name = aiMirror ? DATA_UNITS[hid].name : ('甲·' + DATA_UNITS[hid].name);
    const vp0 = toViewPos(u.r, u.c); u.visX = vp0.c * TILE_PX; u.visY = vp0.r * TILE_PX;
    applyPvpTeamStartBonuses(u, 'player');
    units.push(u);
  });
  pvpState.p2Picks.forEach((hid, idx) => {
    const slot = p2Slots[idx];
    const prog = getFairPvpProgForHero(hid);
    const u = instantiateUnit(DATA_UNITS[hid], slot[0], slot[1], `p2_${hid}_${idx}`, prog);
    u.team = 'enemy'; u.baseHeroId = hid; u.name = isDojo ? ('敵·' + DATA_UNITS[hid].name) : (activeStage?.isPracticeAi ? ('電腦·' + DATA_UNITS[hid].name) : (aiMirror ? ('心魔·' + DATA_UNITS[hid].name) : ('乙·' + DATA_UNITS[hid].name))); u.facingLeft = true;
    const vp0 = toViewPos(u.r, u.c); u.visX = vp0.c * TILE_PX; u.visY = vp0.r * TILE_PX;
    applyPvpTeamStartBonuses(u, 'enemy');
    units.push(u);
  });
  // v2.0 東西翼對稱中立靈獸：(4,1) 洛水靈龜 ＋ (4,7) 泰山白虎
  const spawnNeutralBeast = (tplKey, r, c, uid) => {
    const tpl = DATA_UNITS[tplKey];
    if (!tpl || getUnitAt(r, c)) return null;
    const nu = instantiateUnit(tpl, r, c, uid, null, 1.0);
    nu.team = 'neutral'; nu.isNeutral = true; nu.neutralKind = tpl.neutralKind;
    nu.ap = 0; nu.maxAp = 0; nu.acted = true;
    const vpn = toViewPos(r, c); nu.visX = vpn.c * TILE_PX; nu.visY = vpn.r * TILE_PX;
    units.push(nu);
    return nu;
  };
  spawnNeutralBeast('neutral_turtle', 4, 1, 'n_turtle_1');
  spawnNeutralBeast('neutral_tiger',  4, 7, 'n_tiger_1');
  hexSeals = []; sealCounter = 0;
  if (!awaitingOpeningDivination) {
    const initSealRng = isOnlinePvp() ? makeFloorRng(Number(onlinePvp.roomCode || 1) * 7919 + 42 + hexIndex * 31) : Math.random;
    spawnHexSealsForHex(getHex().id, initSealRng);
  } else {
    renderHexSeals();
  }

  document.getElementById('logBox').innerHTML = ''; document.getElementById('unitLayer').innerHTML = '';
  document.getElementById('hudLayer').innerHTML = ''; document.getElementById('ghostLayer').innerHTML = '';
  unitAncMap.clear(); unitHudMap.clear(); unitCanvasDirty = true;
  clearThreatPool(); VfxEngine.clear();
  document.getElementById('forecastBar').style.display = 'none';
  addLog(`=== ⚔ 杏壇演武 5v5 公平對決開戰 ===`, 'hex');
  const p1Cmd = DATA_UNITS[pvpState.commanders.player]?.name || '';
  const p1Aura = DATA_COMMANDER_AURAS[pvpState.commanders.player]?.name || '';
  const p2Cmd = DATA_UNITS[pvpState.commanders.enemy]?.name || '';
  const p2Aura = DATA_COMMANDER_AURAS[pvpState.commanders.enemy]?.name || '';
  addLog(`👑 甲方主帥【${p1Cmd}・${p1Aura}】${pvpState.qibingLevel.player ? `（奇兵不器Lv.${pvpState.qibingLevel.player}）` : ''} VS 乙方主帥【${p2Cmd}・${p2Aura}】${pvpState.qibingLevel.enemy ? `（奇兵不器Lv.${pvpState.qibingLevel.enemy}）` : ''}`, 'taiji');
  camZoomMode = 'closeup';
  pendingAction = null; showCmdPopover = false;
  const zBtn = document.getElementById('btnZoomToggle');
  if (zBtn) { zBtn.textContent = '🔍全盤'; zBtn.classList.remove('overview'); }
  initBoardPointerControls();
  setState(STATE.ANIMATION_BUSY);
  resizeBoard();
  const myTeamKey = isOnlinePvp() ? onlinePvp.myTeam : 'player';
  const myInitUnits = units.filter(u => u.team === myTeamKey && u.hp > 0);
  const focusLead = myInitUnits[Math.floor(myInitUnits.length / 2)] || myInitUnits[0];
  if (focusLead) focusCameraOn(focusLead.r, focusLead.c, true);
  renderAll(); startAnimLoop();
  (async () => {
    let divRes = presetDivRes || 'yang';
    let rolledHexIdx = presetHexIdx;
    if (!presetDivRes) {
      if (isOnlinePvp()) {
        if (onlinePvp.myTeam === 'player') {
          const dOut = await playYinYangDivination({ rollHex: needRollHex });
          divRes = (dOut && typeof dOut === 'object') ? dOut.side : dOut;
          rolledHexIdx = (dOut && typeof dOut === 'object') ? dOut.hexIdx : null;
          onlinePvp.roomRef.child('divination').set({ result: divRes, hexIdx: rolledHexIdx }).catch(() => {});
        } else {
          showOnlineWaitToast('☯ 等待房主卜陰陽定天時', `房號 ${onlinePvp.roomCode}｜靜候甲方(南軍)親手擲卦決定先手與開局卦象…`);
          const dVal = await new Promise(resolve => {
            const dRef = onlinePvp.roomRef.child('divination');
            onlinePvp.divRef = dRef;
            onlinePvp.divHandler = dRef.on('value', snap => {
              const v = snap.val();
              if (v && v.result) {
                dRef.off('value', onlinePvp.divHandler);
                onlinePvp.divRef = null; onlinePvp.divHandler = null;
                hideOnlineWaitToast();
                resolve(v);
              }
            });
          });
          divRes = dVal.result;
          rolledHexIdx = (typeof dVal.hexIdx === 'number') ? dVal.hexIdx : null;
          AudioManager.play(divRes === 'yang' ? 'taiji' : 'bell');
        }
      } else {
        const dOut = await playYinYangDivination({ rollHex: needRollHex });
        divRes = (dOut && typeof dOut === 'object') ? dOut.side : dOut;
        rolledHexIdx = (dOut && typeof dOut === 'object') ? dOut.hexIdx : null;
      }
    }
    if (needRollHex) {
      hexIndex = (typeof rolledHexIdx === 'number' && rolledHexIdx >= 0 && rolledHexIdx < DATA_HEXAGRAMS.length)
        ? rolledHexIdx
        : Math.floor(Math.random() * DATA_HEXAGRAMS.length);
      awaitingOpeningDivination = false;
      applyHexagramTerrain();
      const postSealRng = isOnlinePvp() ? makeFloorRng(Number(onlinePvp.roomCode || 1) * 7919 + 42 + hexIndex * 31) : Math.random;
      spawnHexSealsForHex(getHex().id, postSealRng);
    } else {
      awaitingOpeningDivination = false;
    }
    applyKunPureHexEntryShields();
    units.forEach(u => {
      if (u.hp > 0 && (u.trigram === 'kun' || u.isSummon)) {
        const kSh = getFormationVal(u.team, 'kun', 35, 55);
        if (kSh > 0) u.shield = (u.shield || 0) + kSh;
      }
    });
    pvpState.firstTeam = (divRes === 'yang') ? 'player' : 'enemy';
    pvpState.activeTeam = pvpState.firstTeam;
    addLog(`☯ 開局卜卦：卜得【${divRes === 'yang' ? '陽象' : '陰象'}】由【${getPvpTeamLabel(pvpState.firstTeam)}】先動第 1 隻，開局天時為【${getHex().name}】（${getHex().desc}）！`, 'hex');
    setState(STATE.PLAYER_TURN);
    renderAll();
    if (isOnlinePvp() && onlinePvp.myTeam === 'player' && !presetDivRes) {
      pushOnlineSnapshot();
    }
    const aiFoeTag = activeStage?.isPracticeAi ? '宗師電腦搶先出手！' : '心魔鏡像搶先出手！';
    const myTag = isAiPvpBattle()
      ? (pvpState.activeTeam === 'player' ? '我方先手出擊！' : aiFoeTag)
      : (isOnlinePvp() ? (pvpState.activeTeam === onlinePvp.myTeam ? '輪到你先手出擊！' : '對手先手，請稍候') : '先手出擊');
    await showPvpTurnBanner(pvpState.activeTeam, `第 ${turnNumber} 大回合・${myTag}｜${getHex().name}`);
    if (isAiPvpBattle() && pvpState.activeTeam === 'enemy' && gameState !== STATE.GAME_OVER) {
      scheduleAiPvpTurn(160);
    }
  })();
}
function showPvpTurnBanner(team, subText) {
  return new Promise(resolve => {
    const sLayer = document.getElementById('screenVfxLayer');
    if (!sLayer) { resolve(); return; }
    sLayer.querySelectorAll('.turn-banner').forEach(el => el.remove());
    const div = document.createElement('div');
    div.className = `turn-banner ${team}`;
    const aiTurnTitle = activeStage?.isPracticeAi ? '電腦行動' : '心魔行動';
    const bTitle = isAiPvpBattle() ? (team === 'player' ? '我方行動' : aiTurnTitle) : (team === 'player' ? '甲方行動' : '乙方行動');
    div.innerHTML = `<div class="turn-banner-title">${bTitle}</div><div class="turn-banner-sub">${subText}</div>`;
    sLayer.appendChild(div);
    setTimeout(() => { div.remove(); resolve(); }, 820);
  });
}
function getTeamActionableUnits(team) {
  return units.filter(u => u.team === team && u.hp > 0 && !u.isTower && !u.stunned && u.sleepTurns <= 0 && (u.ap > 0 || u.postMoveOnly));
}
async function advancePvpTurnAfterAction(actedUnit) {
  if (!isPvpBattle() || gameState === STATE.GAME_OVER) return;
  if (checkVictoryOrDefeat()) return;
  if (actedUnit && actedUnit.hp > 0 && actedUnit.postMoveOnly) {
    if (isAiPvpBattle() && actedUnit.team === 'enemy') {
      await executeAiPvpPostMove(actedUnit);
      if (gameState === STATE.GAME_OVER) return;
    } else {
      selectedUnitId = actedUnit.id;
      reachableTiles = computeReachable(actedUnit);
      setState(STATE.PLAYER_TURN);
      renderAll();
      return;
    }
  }
  pendingMove = null; pendingAction = null; showCmdPopover = false;
  selectedUnitId = null; reachableTiles.clear(); targetableTiles.clear(); actionMode = 'move';
  const curTeam = actedUnit ? actedUnit.team : pvpState.activeTeam;
  const foeTeam = curTeam === 'player' ? 'enemy' : 'player';
  const foeReady = getTeamActionableUnits(foeTeam);
  const curReady = getTeamActionableUnits(curTeam);

  if (foeReady.length > 0) {
    pvpState.activeTeam = foeTeam;
    setState(STATE.PLAYER_TURN);
    renderAll();
    pushOnlineSnapshot();
    if (isAiPvpBattle() && foeTeam === 'enemy') {
      scheduleAiPvpTurn(160);
      return;
    }
    if (!isOnlinePvp() || foeTeam === onlinePvp.myTeam) {
      focusCameraOn(foeReady[0].r, foeReady[0].c);
    }
    const subT = isAiPvpBattle()
      ? `第 ${turnNumber} 大回合・輪到你出擊！(剩 ${foeReady.length} 員)`
      : (isOnlinePvp()
        ? (foeTeam === onlinePvp.myTeam ? `第 ${turnNumber} 大回合・輪到你出擊！(剩 ${foeReady.length} 員)` : `第 ${turnNumber} 大回合・等待對手行動`)
        : `第 ${turnNumber} 大回合・尚餘 ${foeReady.length} 員可行動`);
    showPvpTurnBanner(foeTeam, subT);
    return;
  }
  if (curReady.length > 0) {
    pvpState.activeTeam = curTeam;
    setState(STATE.PLAYER_TURN);
    renderAll();
    pushOnlineSnapshot();
    if (isAiPvpBattle() && curTeam === 'enemy') {
      scheduleAiPvpTurn(160);
      return;
    }
    if (!isOnlinePvp() || curTeam === onlinePvp.myTeam) {
      focusCameraOn(curReady[0].r, curReady[0].c);
    }
    spawnFloatText(curReady[0].r, curReady[0].c, `${getPvpTeamLabel(curTeam)}尾動！`, 'taiji');
    return;
  }
  await endPvpBigRound();
}
function showBigRoundEndBanner(roundNum, subText) {
  return new Promise(resolve => {
    const sLayer = document.getElementById('screenVfxLayer');
    if (!sLayer) { resolve(); return; }
    sLayer.querySelectorAll('.turn-banner').forEach(el => el.remove());
    AudioManager.play('bell');
    const div = document.createElement('div');
    div.className = 'turn-banner round-end';
    div.innerHTML = `<div class="turn-banner-title">第 ${roundNum} 大回合結算</div><div class="turn-banner-sub">${subText}</div>`;
    sLayer.appendChild(div);
    setTimeout(() => { div.remove(); resolve(); }, 1050);
  });
}
async function endPvpBigRound() {
  if (!isPvpBattle() || gameState === STATE.GAME_OVER) return;
  setState(STATE.TURN_END_CHECK);
  await showBigRoundEndBanner(turnNumber, turnNumber === 1 ? '靈獸・箭塔・灼燒內傷結算（佈陣期）' : '靈獸・箭塔・灼燒內傷與杏壇計分');
  units.filter(p => p.hp > 0 && !p.isTower && hasJade(p, 'jade_houde')).forEach(holder => {
    units.filter(a => a.team === holder.team && a.hp > 0 && !a.isTower && manhattan(holder.r, holder.c, a.r, a.c) <= 2).forEach(a => {
      a.shield = (a.shield || 0) + 25;
      spawnFloatText(a.r, a.c, '厚德+25盾', 'heal');
    });
  });
  units.filter(p => p.hp > 0 && !p.isTower && hasJade(p, 'jade_budong') && PVP_ALTAR_SET.has(keyOf(p.r, p.c))).forEach(p => {
    p.shield = (p.shield || 0) + 40;
    spawnFloatText(p.r, p.c, '不動杏壇+40盾', 'taiji');
  });
  // v2.0 尾刀洛水靈龜永久【龜甲】：每大回合 +35 護盾
  units.filter(u => u.hp > 0 && u.hasTurtleShell).forEach(u => {
    u.shield = (u.shield || 0) + 35;
    spawnFloatText(u.r, u.c, '龜甲+35盾', 'heal');
  });
  // v2.0 守土型中立靈獸大回合結算：拍擊相鄰 1 格內的武將
  for (const beast of units.filter(u => u.isNeutral && u.hp > 0 && !u.stunned && u.sleepTurns <= 0)) {
    const adj = units.filter(x => x.team !== 'neutral' && x.hp > 0 && !x.isTower && manhattan(beast.r, beast.c, x.r, x.c) <= (beast.range || 1)).sort((a, b) => a.hp - b.hp)[0];
    if (adj) {
      focusCameraOn(beast.r, beast.c);
      await sleep(120);
      spawnFloatText(beast.r, beast.c, `${beast.name}守土拍擊！`, 'dmg');
      await playLunge(beast, adj.r, adj.c);
      const bDmg = calcDamage(getEffectiveStats(beast).atk, getEffectiveStats(adj).def, false, adj, beast);
      await applyDamage(adj, bDmg, false, false, beast);
      if (checkVictoryOrDefeat()) return;
    }
  }
  for (const tower of units.filter(u => u.isTower && u.hp > 0)) {
    const twRange = tower.range || 3;
    const nearFoe = units.filter(e => e.team !== tower.team && e.hp > 0 && manhattan(tower.r, tower.c, e.r, e.c) <= twRange).sort((a, b) => a.hp - b.hp)[0];
    if (nearFoe) {
      await playAttackVfx(tower, nearFoe);
      const dmg = calcDamage(getEffectiveStats(tower).atk, getEffectiveStats(nearFoe).def, false, nearFoe);
      await applyDamage(nearFoe, dmg, false, false, tower);
      if (checkVictoryOrDefeat()) return;
    }
  }
  for (const u of units.filter(x => x.hp > 0 && (x.burnTurns > 0 || x.internalBleedTurns > 0 || x.harshTaxTurns > 0))) {
    if (u.hp <= 0) continue;
    focusCameraOn(u.r, u.c);
    await sleep(420);
    if (u.burnTurns > 0) {
      const bStacks = Math.max(1, u.burnStacks || 1);
      u.burnTurns--;
      if (u.burnTurns <= 0) u.burnStacks = 0;
      const isLiKan = (getUnitHexKey(u) === 'li_kan');
      const oppBurnT = (u.team === 'player') ? 'enemy' : 'player';
      const tsBurnM = (isPvpBattle() && getTeamCommander(oppBurnT) === 'p_taishan') ? 1.25 : 1.0;
      const baseBurn = Math.max(12 * bStacks, Math.round(u.maxHp * 0.08 * bStacks * tsBurnM));
      const burnDmg = isLiKan ? Math.max(1, Math.round(baseBurn * 0.5)) : baseBurn;
      VfxEngine.spawnRipple(u.r, u.c, '#f07167', 3, false);
      VfxEngine.spawnHitSparks(u.r, u.c, bStacks >= 3);
      triggerCameraShake(bStacks >= 3 ? 6 : 4, 180);
      spawnFloatText(u.r, u.c, isLiKan ? `🔥未濟減半×${bStacks} -${burnDmg}` : (bStacks > 1 ? `🔥灼燒×${bStacks} -${burnDmg}` : `🔥灼燒-${burnDmg}`), bStacks >= 3 ? 'crit' : 'dmg');
      u._isBurnHit = true;
      await applyDamage(u, burnDmg, false, true, null);
      u._isBurnHit = false;
      await sleep(640);
    }
    if (u.hp > 0 && u.internalBleedTurns > 0) {
      const blStacks = Math.max(1, u.bleedStacks || 1);
      u.internalBleedTurns--;
      if (u.internalBleedTurns <= 0) u.bleedStacks = 0;
      const bleedDmg = Math.max(8 * blStacks, Math.round(u.maxHp * 0.05 * blStacks));
      VfxEngine.spawnRipple(u.r, u.c, '#c83e37', 2, false);
      triggerCameraShake(blStacks >= 3 ? 5 : 3, 160);
      spawnFloatText(u.r, u.c, blStacks > 1 ? `🩸內傷×${blStacks} -${bleedDmg}` : `🩸內傷-${bleedDmg}`, blStacks >= 3 ? 'crit' : 'dmg');
      u._isBleedHit = true;
      await applyDamage(u, bleedDmg, false, true, null);
      u._isBleedHit = false;
      await sleep(640);
    }
    if (u.hp > 0 && u.harshTaxTurns > 0) {
      u.harshTaxTurns--;
      VfxEngine.spawnClaw(u.r, u.c, '#c83e37');
      triggerCameraShake(4, 160);
      spawnFloatText(u.r, u.c, '猛虎撕咬 -45', 'dmg');
      drainEnemyShaQi(u, 20, '苛政化氣');
      u._isHarshTaxHit = true;
      await applyDamage(u, 45, false, true, null);
      u._isHarshTaxHit = false;
      if (u.hp <= 0) {
        const oppT = u.team === 'player' ? 'enemy' : 'player';
        const tsUnit = getTeamUnitByHero(oppT, 'p_taishan');
        if (tsUnit && hasExclusiveActive(tsUnit, 'ex_taishan')) {
          gainMorale(tsUnit, 1, '苛政咒殺');
        }
      }
      await sleep(640);
    }
  }
  if (checkVictoryOrDefeat()) return;

  if (turnNumber === 1) {
    spawnFloatText(4, 4, '🏛 第1回合佈陣期・T2起計分', 'info');
    addLog('🏛 第 1 大回合結算：開局佈陣期，杏壇暫不計分（第 2 大回合起正式搶分）！', 'hex');
  } else {
    const p1Lw = getLoneWolfTier('player'), p2Lw = getLoneWolfTier('enemy');
    const p1AltarUnits = units.filter(u => u.team === 'player' && u.hp > 0 && !u.isTower && !u.isSummon && PVP_ALTAR_SET.has(keyOf(u.r, u.c)));
    const p2AltarUnits = units.filter(u => u.team === 'enemy' && u.hp > 0 && !u.isTower && !u.isSummon && PVP_ALTAR_SET.has(keyOf(u.r, u.c)));
    const p1Altar = p1AltarUnits.length * p1Lw.altarWeight;
    const p2Altar = p2AltarUnits.length * p2Lw.altarWeight;
    if (p1Altar > p2Altar) {
      pvpState.scores.player++;
      AudioManager.play('taiji');
      spawnVfx(4, 4, true, `甲方佔領杏壇！(${pvpState.scores.player}/3)`, 'domain', '#6ea8a1');
      addLog(`🚩 第 ${turnNumber} 大回合結算：甲方以 ${p1Altar}:${p2Altar} 佔領杏壇，禮樂分 +1（${pvpState.scores.player}/3）！`, 'taiji');
    } else if (p2Altar > p1Altar) {
      pvpState.scores.enemy++;
      AudioManager.play('taiji');
      spawnVfx(4, 4, true, `乙方佔領杏壇！(${pvpState.scores.enemy}/3)`, 'domain', '#e07b74');
      addLog(`🚩 第 ${turnNumber} 大回合結算：乙方以 ${p2Altar}:${p1Altar} 佔領杏壇，禮樂分 +1（${pvpState.scores.enemy}/3）！`, 'enemy');
    } else {
      spawnFloatText(4, 4, `杏壇平手 (${p1Altar}:${p2Altar})`, 'info');
      addLog(`⚖ 第 ${turnNumber} 大回合結算：杏壇爭奪平手（${p1Altar}:${p2Altar}），雙方皆未得分。`, 'hex');
    }
  }
  renderBattleTop();
  await sleep(850);
  if (checkVictoryOrDefeat()) return;

  turnNumber++;
  if (turnNumber === 2) {
    AudioManager.play('taiji');
    spawnVfx(4, 4, false, '🏛 杏壇啟禮・正式計分！', 'domain', '#ecd29b');
    addLog('🏛 第 2 大回合開始：杏壇啟禮，本回合結算起正式計分！', 'taiji');
  }
  // 第 4 大回合若東西兩翼中立靈獸皆已清空，刷新中立聖獸【西狩麒麟】
  if (turnNumber === 4 && !units.some(u => u.isNeutral && u.hp > 0)) {
    const spot = !getUnitAt(4, 1) ? [4, 1] : (!getUnitAt(4, 7) ? [4, 7] : null);
    if (spot) {
      const qTpl = DATA_UNITS.neutral_qilin;
      const qu = instantiateUnit(qTpl, spot[0], spot[1], 'n_qilin_1', null, 1.0);
      qu.team = 'neutral'; qu.isNeutral = true; qu.neutralKind = 'qilin';
      qu.ap = 0; qu.maxAp = 0; qu.acted = true;
      const vpq = toViewPos(spot[0], spot[1]); qu.visX = vpq.c * TILE_PX; qu.visY = vpq.r * TILE_PX;
      units.push(qu);
      focusCameraOn(spot[0], spot[1]);
      spawnVfx(spot[0], spot[1], true, '🦄 西狩麒麟降臨！', 'domain', '#c792d4');
      addLog('🦄 第 4 大回合中立聖獸【西狩麒麟】現身戰場！尾刀擊破直接 +1 杏壇積分！', 'ult');
    }
  }
  pvpState.hexFlipUsedThisTurn = { player: false, enemy: false };
  pvpState.huiTaijiBoostUsed = { player: false, enemy: false };
  pvpState.lastActionByTeam = { player: null, enemy: null };
  if (pvpState.xinzhaiTurns.player > 0) pvpState.xinzhaiTurns.player--;
  if (pvpState.xinzhaiTurns.enemy > 0) pvpState.xinzhaiTurns.enemy--;
  hexCountdown--;
  if (hexCountdown <= 0) {
    hexIndex = (hexIndex + 1) % DATA_HEXAGRAMS.length;
    hexCountdown = 2;
    applyHexagramTerrain(); AudioManager.play('bell');
    addLog(`⚡ 天時變卦為【${getHex().name}】`, 'hex');
    const rotRng = isOnlinePvp() ? makeFloorRng(Number(onlinePvp.roomCode || 1) * 131 + turnNumber * 97 + hexIndex * 17) : Math.random;
    spawnHexSealsForHex(getHex().id, rotRng);
  }
  const nextLwP1 = getLoneWolfTier('player'), nextLwP2 = getLoneWolfTier('enemy');
  units.forEach(u => {
    if (u.hp <= 0) return;
    const ulw = u.team === 'player' ? nextLwP1 : (u.team === 'enemy' ? nextLwP2 : null);
    const isFormal = !u.isTower && !u.isSummon && !u.isNeutral;
    u.ap = u.isTower ? 0 : (u.maxAp + (isFormal && ulw ? ulw.extraAp : 0));
    if (isFormal && ulw && ulw.autoHaoran) u.haoranGuard = Math.max(u.haoranGuard || 0, 1);
    u.moved = false; u.acted = false; u.hasActedThisTurn = false;
    u.postMoveOnly = false; u.moveDistThisTurn = 0; u.leiliDodgeBoost = false;
    u.unactedGuardUsed = false; u.extraActUsedThisRound = false; u.guardCountThisRound = 0; u.boniuAbsorbUsedThisRound = false;
    u.minShareQiThisRound = false; u.kejiQiUsedThisRound = false; u.ultUsedThisRound = false; u.secondActionThisRound = false; u.boniuCmdCleanseUsed = false; u.hexQianBonusUsed = false; u.hexXunDrainUsed = false; u.hexLiKanHitUsed = false; u.pureAspectQiUsedThisRound = false; u.dotBurstCountThisRound = 0; u.qianCritPenUsed = false; u.kanCleanseBurstUsed = false; u.huiCmdCdUsed = false; u.ranyouCmdQiUsed = false;
    if (u.skillCd > 0) u.skillCd--;
    if (u.ultCd > 0) u.ultCd--;
    if (u.retortCd > 0) u.retortCd--;
    if (u.liWarcryTurns > 0) u.liWarcryTurns--;
    clearUnitTempSealBuffs(u);
    if (u.stunned) u.stunned = false;
    if (u.delayedStun) {
      u.delayedStun = false;
      if (!tryBlockHardCC(u, '延暈')) {
        u.stunned = true;
        spawnFloatText(u.r, u.c, '延暈發作！', 'info');
      }
    }
    ['sleepTurns','confusedTurns','buffTurns','hasteBuffTurns','defBreakTurns','invincibleTurns','lockHpTurns','vulnerableTurns','frozenTurns','silenceTurns','shakenTurns','doubtTurns','grievousTurns','slowMoveTurns','reflectTurns','defStanceTurns','fortressTurns','armorBrokenTurns','tauntTurns','dodgeTurns','dodgeCounterTurns','stealthTurns','linkTurns','atkDownTurns','wuchengGuardTurns','reviveGuardTurns','sealDmgRedTurns'].forEach(k => {
      if (u[k] > 0) u[k]--;
    });
    if ((u.shield || 0) <= 0) u.motherShieldActive = false;
    if (u.linkTurns <= 0) u.linkGuardianId = null;
    if (u.buffTurns <= 0) u.yaAtkBonus = 0;
    if (u.shield <= 0) u.thornsShield = 0;
    if (!u.isTower && u.fortressTurns > 0) {
      const hh = Math.min(u.maxHp - u.hp, Math.round(u.maxHp * 0.15));
      if (hh > 0) u.hp += hh;
    }
    if (!u.isTower && hasJade(u, 'jade_houde')) {
      u.shield = (u.shield || 0) + Math.round(u.maxHp * 0.15);
    }
    if (u.trigram === 'kun' || u.isSummon) {
      const kunRSh = getFormationVal(u.team, 'kun', 35, 55);
      if (kunRSh > 0) {
        u.shield = (u.shield || 0) + kunRSh;
        spawnFloatText(u.r, u.c, `🌍坤陣+${kunRSh}盾`, 'heal');
      }
    }
    if (!u.isTower && hasJade(u, 'jade_shizhe')) {
      const hh = Math.min(u.maxHp - u.hp, Math.round(u.maxHp * 0.08));
      if (hh > 0) u.hp += hh;
      if (u.stunned) { u.stunned = false; } else if (u.delayedStun) { u.delayedStun = false; } else {
        const debuffKeys = ['defBreakTurns','burnTurns','internalBleedTurns','vulnerableTurns','confusedTurns','frozenTurns','silenceTurns','shakenTurns','doubtTurns'];
        for (const dk of debuffKeys) { if (u[dk] > 0) { clearSingleDebuffKey(u, dk, true); break; } }
      }
    }
  });
  applyKunPureHexEntryShields();
  pvpState.activeTeam = pvpState.firstTeam;
  if (getTeamActionableUnits(pvpState.activeTeam).length === 0) {
    pvpState.activeTeam = (pvpState.firstTeam === 'player') ? 'enemy' : 'player';
  }
  setState(STATE.PLAYER_TURN);
  renderAll();
  pushOnlineSnapshot();
  await showPvpTurnBanner(pvpState.activeTeam, `第 ${turnNumber} 大回合・天時【${getHex().name}】`);
  if (isAiPvpBattle() && pvpState.activeTeam === 'enemy' && gameState !== STATE.GAME_OVER) {
    scheduleAiPvpTurn(220);
  }
}

// ============================================================================
// v3.1 宗師級零延遲演武 AI 大腦（支援電腦演武測陣 / 天道15F鏡像 / 道館挑戰）
// 具備：威脅熱度圖、v3.0 戰意斷點、孤軍權重、0-AP 雙人切卦、擋刀/隱身/無敵/閃反感知、行動順位排程
// ============================================================================
let aiPvpThinking = false;
let aiPvpScheduleTimer = null;
function scheduleAiPvpTurn(delay = 240) {
  if (aiPvpScheduleTimer) { clearTimeout(aiPvpScheduleTimer); aiPvpScheduleTimer = null; }
  aiPvpScheduleTimer = setTimeout(() => {
    aiPvpScheduleTimer = null;
    if (!isAiPvpBattle() || gameState === STATE.GAME_OVER || pvpState.activeTeam !== 'enemy') return;
    if (aiPvpThinking || actionLockBusy || gameState === STATE.ANIMATION_BUSY || gameState === STATE.TURN_END_CHECK) {
      scheduleAiPvpTurn(120);
      return;
    }
    runAiPvpSingleTurn();
  }, delay);
}

function getAiHeroRole(u) {
  const hk = getHeroKey(u);
  if (['p_zhonggong', 'p_min', 'p_boniu'].includes(hk)) return 'tank';
  if (['p_hui', 'p_yanzhengzai', 'p_ziyou'].includes(hk)) return 'support';
  if (['p_zixia', 'p_ranyou', 'p_taishan', 'p_gong', 'p_wo'].includes(hk)) return 'ranged';
  return 'carry';
}

function getAiTargetPriority(t) {
  if (!t || t.hp <= 0) return 0;
  const hk = getHeroKey(t);
  let p = 1.0;
  if (['p_hui', 'p_yanzhengzai', 'p_zixia', 'p_kong'].includes(hk)) p += 0.28;
  else if (['p_lu', 'p_nanzi', 'p_agu', 'p_taishan'].includes(hk)) p += 0.18;
  if ((t.qi || 0) >= 4) p += 0.35;
  else if ((t.qi || 0) >= 2) p += 0.15;
  if (t.ap > 0 && !t.acted && !t.stunned && t.sleepTurns <= 0) p += 0.20;
  if (PVP_ALTAR_SET.has(keyOf(t.r, t.c))) p += 0.22;
  return p;
}

function findRedirectingZhonggong(target, isTrue = false) {
  if (isTrue || !target || target.isTower || target.isNeutral) return null;
  return units.find(z =>
    z.team === target.team && z.hp > 0 && !z.isTower && z.id !== target.id &&
    getHeroKey(z) === 'p_zhonggong' && !z.stunned && z.sleepTurns <= 0 && z.silenceTurns <= 0 &&
    (z.fortressTurns > 0 || (z.guardCountThisRound || 0) < 2) &&
    manhattan(z.r, z.c, target.r, target.c) <= (z.fortressTurns > 0 ? 2 : 1)
  ) || null;
}

function estimateAiIncomingThreatMap(foes) {
  // 估算「尚未行動的敵軍」對每一格的即時威脅值（兼顧速度：僅掃描活著且未受控的敵軍）
  const map = Array.from({ length: GRID_SIZE }, () => new Float32Array(GRID_SIZE));
  const activeFoes = foes.filter(f => f.hp > 0 && !f.isTower && !f.stunned && f.sleepTurns <= 0 && f.ap > 0 && !f.acted);
  for (const f of activeFoes) {
    const fs = getEffectiveStats(f);
    const maxReach = fs.move + fs.range;
    const isZixia = (getHeroKey(f) === 'p_zixia');
    const threatPower = fs.atk * (f.qi >= 4 ? 1.55 : (f.qi >= 2 ? 1.25 : 1.0)) * (f.ap >= 2 ? 1.35 : 1.0);
    for (let r = 0; r < GRID_SIZE; r++) {
      for (let c = 0; c < GRID_SIZE; c++) {
        const d = manhattan(f.r, f.c, r, c);
        if (d <= maxReach) {
          if (isZixia && d <= 1 && fs.move <= 1) continue;
          const falloff = d <= fs.range ? 1.0 : 0.78;
          map[r][c] += threatPower * falloff;
        }
      }
    }
  }
  return map;
}

function chooseAiPvpCounter(defender, attacker) {
  if (!defender || !attacker || defender.hp <= 0 || attacker.hp <= 0) return 'none';
  if (defender.stunned || defender.sleepTurns > 0) return 'none';
  const aStats = getEffectiveStats(attacker), dStats = getEffectiveStats(defender);
  const bSk = DATA_SKILLS[attacker.basicId];
  const estInDmg = calcDamage(aStats.atk * (bSk?.mult || 1.15), dStats.def, false, defender, attacker);
  const effHp = defender.hp + (defender.shield || 0);
  const dist = manhattan(defender.r, defender.c, attacker.r, attacker.c);
  const hkDef = getHeroKey(defender);
  const minAiDefR = (isPvpBattle() && hkDef === 'p_zixia') ? 2 : 1;
  const canBasic = dist >= minAiDefR && dist <= dStats.range;
  const skElig = getCounterSkillEligibility(defender, attacker);

  // 1. 若不防禦會暴斃、但防禦能活下來 -> 必選克己防禦
  const kejiMult = getKejiDefendMult(defender);
  const estDefDmg = Math.max(1, Math.round(estInDmg * kejiMult));
  if (defender.lockHpTurns <= 0 && !defender.fatalShield && defender.dodgeCounterTurns <= 0) {
    if (estInDmg >= effHp && estDefDmg < effHp) return 'defend';
  }

  // 2. 評估【克己防禦】價值（減傷 + 免控免破防 + 每大回合首防 +1 戰意，於 1/3 戰意斷點極香）
  const atkHasControl = ['kong_adaptive', 'wo_confuse', 'nanzi_chime', 'min_guard'].includes(bSk?.type);
  const canKejiQi = !defender.kejiQiUsedThisRound;
  const moraleBreakBonus = canKejiQi ? ((defender.qi === 1 || defender.qi === 3) ? 34 : (defender.qi < 4 ? 18 : 4)) : 0;
  const lowHpSafety = (defender.hp / defender.maxHp < 0.55) ? 28 : 0;
  let bestChoice = 'defend';
  let bestScore = estInDmg * (1 - kejiMult) * 1.15 + moraleBreakBonus + lowHpSafety + (atkHasControl ? 26 : 0);

  // 3. 評估【普攻反擊】價值（能反殺、仲弓反震、子路殘血穿防、對敵挫銳）
  if (canBasic && attacker.lockHpTurns <= 0 && attacker.dodgeCounterTurns <= 0) {
    const dbSk = DATA_SKILLS[defender.basicId];
    let pen = 0;
    if (dbSk?.type === 'armor_pierce') pen = 0.45;
    if (hkDef === 'p_lu' && defender.hp < defender.maxHp * 0.5) pen = Math.max(pen, 0.30);
    let mult = (dbSk?.mult || 1.15) * (hasJade(defender, 'jade_budong') ? 1.4 : 1.0);
    if (dbSk?.type === 'yan_purify') mult *= getYanPurifyMult(attacker);
    const myDmg = calcDamage(dStats.atk * mult, aStats.def * (1 - pen), isJadeAwakened(defender, 'jade_budong'), attacker, defender);
    let bScore = myDmg * 1.05 + 10;
    const foeEffHp = attacker.hp + (attacker.shield || 0);
    if (myDmg >= foeEffHp && attacker.lockHpTurns <= 0 && !attacker.fatalShield) bScore += 210;
    if (hkDef === 'p_zhonggong' && (defender.fortressTurns > 0 || defender.thornsShield > 0) && dist <= 1) {
      bScore += 55 + Math.round(dStats.def * 0.45);
    }
    if (['kong_adaptive', 'wo_confuse', 'nanzi_chime', 'yan_purify'].includes(dbSk?.type) && (attacker.qi || 0) >= 2) bScore += 28;
    if (hasJade(attacker, 'jade_minxing')) bScore -= 25;
    if (bScore > bestScore) { bestScore = bScore; bestChoice = 'basic'; }
  }

  // 4. 評估宰我特權反擊【反唇相譏】（免費沉默 + 挫銳 -1 階）
  if (skElig.available && skElig.sk && skElig.sk.type === 'wo_retort') {
    let sScore = 72 + (attacker.qi >= 4 ? 65 : (attacker.qi >= 2 ? 40 : 12));
    if (attacker.ap > 1) sScore += 25;
    if (sScore > bestScore) { bestScore = sScore; bestChoice = 'skill'; }
  }
  return bestChoice;
}

async function considerAiKongHexFlip() {
  const kong = getTeamUnitByHero('enemy', 'p_kong');
  if (!kong || !canKongHexFlip(kong)) return;
  const allies = units.filter(u => u.team === 'enemy' && u.hp > 0 && !u.isTower);
  const foes = units.filter(u => u.team === 'player' && u.hp > 0 && !u.isTower);
  if (!allies.length || !foes.length) return;

  const isKongCmd = getTeamCommander('enemy') === 'p_kong';
  // 非主帥切卦會降孔子 1 階戰意：若孔子剛好 2 階且還沒行動，避免把自己降回 1 階鎖掉絕招與專武
  if (!isKongCmd && kong.qi === 2 && kong.ap > 0 && !kong.acted && allies.every(a => a.hp / a.maxHp > 0.55)) return;

  const avgHpPct = allies.reduce((s, u) => s + (u.hp / u.maxHp), 0) / allies.length;
  const actedAllies = allies.filter(u => u.acted && u.ap <= 0).length;
  const readyAllies = allies.filter(u => u.ap > 0 && !u.acted && !u.stunned && u.sleepTurns <= 0);
  const myAltar = allies.filter(u => !u.isSummon && PVP_ALTAR_SET.has(keyOf(u.r, u.c))).length;
  const foeAltar = foes.filter(u => !u.isSummon && PVP_ALTAR_SET.has(keyOf(u.r, u.c))).length;
  const curHexId = getHex().id;
  const scoreHexForAi = (hid) => {
    let sc = 0;
    allies.forEach(a => {
      const t = getUnitHexTier(a, hid);
      if (t === 'pure') sc += 22;
      else if (t === 'counter') sc += 15;
    });
    foes.forEach(f => {
      const t = getUnitHexTier(f, hid);
      if (t === 'pure') sc -= 14;
      else if (t === 'counter') sc -= 9;
    });
    if (hid === 'dui' && avgHpPct < 0.65) sc += 38;
    if (hid === 'gen' && myAltar > foeAltar && readyAllies.length <= 2) sc += 34;
    if (hid === 'qian' && readyAllies.filter(u => u.qi >= 2).length >= 2) sc += 26;
    if (hid === 'li' && foes.some(f => getEffectiveStats(f).def >= 28)) sc += 24;
    if (hid === 'xun' && actedAllies >= 2 && readyAllies.length >= 1) sc += 22;
    if (hid === 'kan' && foes.filter(f => f.ap > 0 && getEffectiveStats(f).range === 1).length >= 3 && turnNumber >= 2) sc += 22;
    return sc;
  };
  const curSc = scoreHexForAi(curHexId);
  let pickId = null, bestSc = curSc + 24;
  DATA_HEXAGRAMS.forEach(h => {
    if (h.id === curHexId) return;
    const s = scoreHexForAi(h.id);
    if (s > bestSc) { bestSc = s; pickId = h.id; }
  });

  if (pickId) {
    const idx = DATA_HEXAGRAMS.findIndex(h => h.id === pickId);
    if (idx >= 0) {
      focusCameraOn(kong.r, kong.c);
      await sleep(170);
      await executeWeibianSanzhuo(idx);
      await sleep(200);
    }
  }
}

async function considerAiGongHexFlip() {
  const gong = getTeamUnitByHero('enemy', 'p_gong');
  if (!gong || !canGongHexFlip(gong)) return;
  const allies = units.filter(u => u.team === 'enemy' && u.hp > 0 && !u.isTower);
  const foes = units.filter(u => u.team === 'player' && u.hp > 0 && !u.isTower);
  if (!allies.length || !foes.length) return;
  const curHex = getHex();
  const foeSynNow = foes.filter(f => { const t = getUnitHexTier(f, curHex.id); return t === 'pure' || t === 'counter'; }).length;
  const foeAltar = foes.filter(u => !u.isSummon && PVP_ALTAR_SET.has(keyOf(u.r, u.c))).length;
  const myAltar = allies.filter(u => !u.isSummon && PVP_ALTAR_SET.has(keyOf(u.r, u.c))).length;
  if (foeSynNow < 2 && !(curHex.id === 'gen' && foeAltar > myAltar) && !(curHex.id === 'dui' && foes.some(f => f.hp < f.maxHp * 0.6))) return;

  const avgHpPct = allies.reduce((s, u) => s + (u.hp / u.maxHp), 0) / allies.length;
  let pickId = null, bestSc = -999;
  DATA_HEXAGRAMS.forEach(h => {
    if (h.id === curHex.id) return;
    let sc = 0;
    allies.forEach(a => { const t = getUnitHexTier(a, h.id); if (t === 'pure') sc += 20; else if (t === 'counter') sc += 14; });
    foes.forEach(f => { const t = getUnitHexTier(f, h.id); if (t === 'pure') sc -= 16; else if (t === 'counter') sc -= 10; });
    if (h.id === 'dui' && avgHpPct < 0.62) sc += 24;
    if (h.id === 'gen' && myAltar > foeAltar) sc += 22;
    if (sc > bestSc) { bestSc = sc; pickId = h.id; }
  });
  const idx = DATA_HEXAGRAMS.findIndex(h => h.id === pickId);
  if (idx >= 0) {
    focusCameraOn(gong.r, gong.c);
    await sleep(160);
    await executeGongHexFlip(idx);
    await sleep(180);
  }
}

async function executeAiPvpPostMove(u) {
  if (!u || u.hp <= 0 || !u.postMoveOnly) return;
  const reach = computeReachable(u);
  const foes = units.filter(e => e.team === 'player' && e.hp > 0 && !e.isTower);
  const threatMap = estimateAiIncomingThreatMap(foes);
  const myAltar = units.filter(a => a.team === 'enemy' && a.hp > 0 && !a.isTower && !a.isSummon && PVP_ALTAR_SET.has(keyOf(a.r, a.c))).length;
  const foeAltar = foes.filter(f => !f.isSummon && PVP_ALTAR_SET.has(keyOf(f.r, f.c))).length;
  const altarUrg = (myAltar <= foeAltar) ? 58 : 22;
  let bestPath = null, bestSc = -9999;
  for (const [k, info] of reach.entries()) {
    const [r, c] = k.split(',').map(Number);
    const minFoeD = foes.length ? Math.min(...foes.map(f => manhattan(r, c, f.r, f.c))) : 3;
    const danger = threatMap[r][c];
    let sc = minFoeD * 14 - danger * (u.hp < u.maxHp * 0.5 ? 0.55 : 0.25);
    if (PVP_ALTAR_SET.has(k)) sc += altarUrg;
    if (getHexSealAt(r, c)) sc += 36;
    if (sc > bestSc) { bestSc = sc; bestPath = info.path; }
  }
  if (bestPath && bestPath.length > 0) {
    await moveUnitSmooth(u, bestPath, false);
    if (isJadeAwakened(u, 'jade_leili')) {
      u.dodgeTurns = Math.max(u.dodgeTurns, 1);
      u.leiliDodgeBoost = true;
      gainMorale(u, 1);
      spawnFloatText(u.r, u.c, '雷厲閃避+35%/+1戰意', 'taiji');
    }
  }
  u.postMoveOnly = false;
}

function scoreAiTilePosition(u, r, c, foes, allies, altarUrgency, threatMap) {
  let sc = 0;
  const k = keyOf(r, c);
  const hk = getHeroKey(u);
  const role = getAiHeroRole(u);
  const s = getEffectiveStats(u);
  const hpPct = u.hp / u.maxHp;

  // 1. 杏壇站位價值（仲弓站壇有 +25%防＋免擊退；脆皮低血避免硬站高危杏壇）
  if (PVP_ALTAR_SET.has(k)) {
    const isCenter = (r === 4 && c === 4);
    let altarVal = altarUrgency + (isCenter ? 14 : 0);
    if (hk === 'p_zhonggong') altarVal += 45;
    else if (role === 'tank') altarVal += 20;
    else if (role === 'ranged' && hpPct < 0.5) altarVal -= 22;
    sc += altarVal;
  }

  // 2. 卦印撿取價值
  const tileSeal = (!u.isTower && !u.isSummon) ? getHexSealAt(r, c) : null;
  if (tileSeal) {
    let sVal = 40;
    if (tileSeal.hexId === 'dui' && hpPct < 0.72) sVal = 70;
    else if (tileSeal.hexId === 'kan' && (u.qi < 4 || (u.skillCd || 0) > 0)) sVal = 68;
    else if ((tileSeal.hexId === 'qian' || tileSeal.hexId === 'li') && hpPct >= 0.45) sVal = 56;
    else if (tileSeal.hexId === 'kun' && (hpPct < 0.75 || countUnitDebuffs(u) > 0)) sVal = 58;
    sc += sVal;
  }

  // 3. 射程與走位距離（特別處理子夏 1 格近身盲區與不動 +1 射程）
  const minFoeD = foes.length ? Math.min(...foes.map(f => manhattan(r, c, f.r, f.c))) : 4;
  const idealD = role === 'tank' ? 1 : Math.max(1, s.range);
  sc -= Math.abs(minFoeD - idealD) * (role === 'ranged' ? 11 : 7);
  if (hk === 'p_zixia') {
    if (minFoeD <= 1) sc -= 85;
    if (r === u.r && c === u.c && hasExclusiveActive(u, 'ex_zixia')) sc += 22;
  }
  if (hk === 'p_zhonggong' && r === u.r && c === u.c && hasJade(u, 'jade_budong')) sc += 18;

  // 4. 敵軍威脅熱度圖規避（避免殘血/脆皮走進敵軍 4 戰意大絕或集火秒殺圈）
  const danger = threatMap ? threatMap[r][c] : 0;
  if (danger > 0) {
    const effHp = u.hp + (u.shield || 0);
    const riskWeight = role === 'tank' ? 0.08 : (role === 'support' ? 0.34 : 0.24);
    sc -= danger * riskWeight * (hpPct < 0.5 ? 1.65 : 1.0);
    if (danger >= effHp * 1.15 && u.lockHpTurns <= 0 && !u.fatalShield) {
      sc -= (role === 'tank' ? 28 : 68);
    }
  }

  // 5. 團隊協同站位：仲弓護衛脆皮、閔子騫 2 格共患難、太極合擊貼身、合體搭檔靠攏
  if (hk === 'p_zhonggong') {
    const guarded = allies.filter(a => a.id !== u.id && getAiHeroRole(a) !== 'tank' && manhattan(r, c, a.r, a.c) === 1).length;
    sc += guarded * 22;
  } else if (hk === 'p_min') {
    const linked = allies.filter(a => a.id !== u.id && manhattan(r, c, a.r, a.c) <= 2).length;
    sc += Math.min(3, linked) * 14;
  } else if (role !== 'tank') {
    const nearZhong = allies.some(a => a.id !== u.id && getHeroKey(a) === 'p_zhonggong' && manhattan(r, c, a.r, a.c) <= (a.fortressTurns > 0 ? 2 : 1));
    if (nearZhong) sc += 20;
  }

  const lastRec = getTeamLastAction('enemy');
  if (lastRec && lastRec.unitId !== u.id) {
    const prevU = getUnitById(lastRec.unitId);
    if (prevU && prevU.team === 'enemy' && canTriggerTaiji(getEffectiveYinYang(prevU), getEffectiveYinYang(u))) {
      if (manhattan(r, c, prevU.r, prevU.c) === 1) sc += 32;
    }
  }
  if (u.qi >= 3) {
    const nearReadyPartner = allies.some(a => a.id !== u.id && a.qi >= 3 && manhattan(r, c, a.r, a.c) === 1);
    if (nearReadyPartner) sc += 14;
  }
  return sc;
}

function evaluateAiSingleAction(u, candR, candC, mode, tr, tc, allies, foes, altarUrgency, basePosScore) {
  const stats = getEffectiveStats(u);
  let sc = basePosScore;
  const target = getUnitAt(tr, tc);
  const hk = getHeroKey(u);

  // 太極合擊檢查（觸發即 +真傷 + 雙方 +1 戰意 + 化敵氣）
  const lastRec = getTeamLastAction('enemy');
  let taijiBonus = 0;
  if (lastRec && lastRec.unitId !== u.id && mode !== 'wait') {
    const prevU = getUnitById(lastRec.unitId);
    if (prevU && prevU.team === 'enemy' && manhattan(candR, candC, prevU.r, prevU.c) === 1 && canTriggerTaiji(getEffectiveYinYang(prevU), getEffectiveYinYang(u))) {
      taijiBonus = 78 + (u.qi === 1 || u.qi === 3 ? 20 : 0);
    }
  }

  // 節奏順序加成：優先搶救危急友軍、或讓高戰意/高威脅單點先手
  const readyAlliesCnt = allies.filter(a => a.ap > 0 && !a.acted).length;

  if (mode === 'combo') {
    const cb = getAvailableCombo(u);
    if (!cb) return -9999;
    if (cb.needTarget && !target) return -9999;
    sc += 235 + taijiBonus;
    if (cb.id === 'combo_kong_hui') {
      const missingTot = allies.reduce((s, a) => s + (a.maxHp - a.hp), 0);
      sc += missingTot * 0.45 + foes.length * 36;
    } else if (cb.id === 'combo_ziyou_zixia' || cb.id === 'combo_kong_nanzi' || cb.id === 'combo_zhonggong_ranyou') {
      sc += foes.length * 42;
    } else if (target && target.team === 'player') {
      sc += getAiTargetPriority(target) * 55;
      if (target.hp < target.maxHp * 0.30 && u.basicId) sc -= 80; // 別拿合體技殺殘血小兵
    }
    return sc;
  }

  if (mode === 'basic') {
    if (!target || (target.team !== 'player' && !target.isNeutral)) return -9999;
    if (target.invincibleTurns > 0) sc -= 35;
    if (target.isNeutral) {
      const sk = DATA_SKILLS[u.basicId];
      const estD = calcDamage(stats.atk * (sk?.mult || 1.15), getEffectiveStats(target).def, false, target, u);
      let nSc = basePosScore + estD * 0.72 + (u.qi === 1 || u.qi === 3 ? 28 : 16);
      if (estD >= target.hp) nSc += (target.neutralKind === 'qilin' ? 320 : 210);
      else if (target.neutralKind === 'turtle' && target.hp > target.maxHp * 0.6) nSc -= 35; // 避開無意義撞靈龜反傷
      return nSc;
    }
    if (target.stealthTurns > 0) return -9999;
    // 避開正在開【贈佩試心】(80%閃避反擊) 或【結纓而死】(鎖血140%反擊) 的目標
    if (target.dodgeCounterTurns > 0) sc -= 125;
    if (target.lockHpTurns > 0) sc -= 130;

    // 若目標旁邊有仲弓擋刀，實際承受傷害者會是仲弓
    const guardZ = findRedirectingZhonggong(target, false);
    const actualT = guardZ || target;
    const sk = DATA_SKILLS[u.basicId];
    const tStats = getEffectiveStats(actualT);
    let mult = sk?.mult || 1.15;
    if (sk?.type === 'zhong_still' && candR === u.r && candC === u.c) mult *= 1.5;
    if (sk?.type === 'yan_purify') mult *= getYanPurifyMult(actualT);
    if (u.stealthTurns > 0) mult *= 1.35;
    const dmg = calcDamage(stats.atk * mult, tStats.def, false, actualT, u);
    const effHp = actualT.hp + (actualT.shield || 0);
    const prio = getAiTargetPriority(actualT);

    // 戰意累積價值：普攻穩定 +1 戰意，若剛好跨過 2 階（開專武+絕招）或 4 階（開大絕）加分
    const moraleGainVal = (u.qi === 1 || u.qi === 3) ? 38 : (u.qi < 4 ? 18 : 4);
    sc += dmg * 1.18 * prio + taijiBonus + moraleGainVal;

    // 擊殺加權：擊殺未行動高威脅敵軍直接讓對手少 1 動 + 遺志計算 + AI +2 戰意！
    if (dmg >= effHp && actualT.lockHpTurns <= 0 && !actualT.fatalShield) {
      sc += 225 * prio + (actualT.ap > 0 && !actualT.acted ? 70 : 0);
    }
    if (['kong_adaptive', 'wo_confuse', 'nanzi_chime', 'yan_purify'].includes(sk?.type) && (actualT.qi || 0) >= 2) sc += 32;
    if (sk?.type === 'taishan_wail' && (actualT.shield || 0) > 0) sc += 36;
    if (sk?.type === 'hit_and_run') sc += 26;

    // 反擊風險估算（目標存活且射程內可反打）
    if (dmg < effHp && !actualT.stunned && actualT.sleepTurns <= 0) {
      const dist = manhattan(candR, candC, actualT.r, actualT.c);
      const minR = (getHeroKey(actualT) === 'p_zixia') ? 2 : 1;
      if (dist >= minR && dist <= tStats.range) {
        const counterDmg = calcDamage(tStats.atk * 1.1, stats.def, false, u, actualT) * (hasJade(u, 'jade_minxing') ? 0.65 : 1.0);
        sc -= counterDmg * 0.42;
        if (counterDmg >= u.hp + (u.shield || 0) && u.lockHpTurns <= 0 && !u.fatalShield) sc -= 140;
      }
    }
    return sc;
  }

  const sk = DATA_SKILLS[mode === 'skill' ? u.skillId : u.ultId];
  if (!sk) return -9999;
  const isUlt = (mode === 'ult');

  // 輔助 / 護盾 / 控場 / 領域類技能
  if (sk.type === 'heal_ap_aoe') {
    const affected = allies.filter(a => manhattan(tr, tc, a.r, a.c) <= 1);
    const primary = getUnitAt(tr, tc);
    let val = 0;
    affected.forEach(a => {
      val += (a.maxHp - a.hp) * 0.95 + countUnitDebuffs(a) * 26;
    });
    if (primary && primary.team === 'enemy') {
      if (primary.acted && primary.ap <= 0 && !primary.extraActUsedThisRound) {
        // 讓剛動完的強輸出立刻再動＋CD-1！
        val += 115 + (primary.qi >= 2 ? 35 : 0) + (getAiHeroRole(primary) === 'carry' || getAiHeroRole(primary) === 'ranged' ? 28 : 0);
      } else {
        val += 15;
      }
    }
    return sc + val + (affected.length >= 2 ? 32 : 0);
  }
  if (sk.type === 'aoe_buff') {
    const affected = allies.filter(a => manhattan(candR, candC, a.r, a.c) <= sk.range);
    const center = getUnitAt(tr, tc);
    let val = affected.reduce((s, a) => s + 26 + countUnitDebuffs(a) * 30 + (a.maxHp - a.hp) * 0.48 + (a.ap > 0 ? 18 : 0), 0);
    if (center && center.team === 'enemy' && (center.qi === 1 || center.qi === 3)) val += 36;
    return sc + val;
  }
  if (sk.type === 'mother_shield') {
    if (!target || target.team !== 'enemy') return -9999;
    const grp = allies.filter(a => manhattan(tr, tc, a.r, a.c) <= 1);
    return sc + grp.reduce((s, a) => s + 44 + (a.maxHp - a.hp) * 0.62 + countUnitDebuffs(a) * 30 + (PVP_ALTAR_SET.has(keyOf(a.r, a.c)) ? 26 : 0), 0);
  }
  if (sk.type === 'link_guard') {
    if (!target || target.team !== 'enemy') return -9999;
    if (target.id === u.id) return isSoloHeroOnTeam(u) ? (sc + 75 + (u.maxHp - u.hp) * 0.65) : -9999;
    return sc + (target.maxHp - target.hp) * 0.85 + (target.hp < target.maxHp * 0.65 ? 65 : 22);
  }
  if (sk.type === 'wucheng_buff') {
    const affected = allies.filter(a => manhattan(candR, candC, a.r, a.c) <= sk.range);
    return sc + affected.reduce((s, a) => s + 34 + (a.ap > 0 ? 16 : 0) + ((a.stunned || a.confusedTurns > 0 || a.frozenTurns > 0 || a.silenceTurns > 0) ? 58 : 0), 0);
  }
  if (sk.type === 'fortress_stance') return sc + (PVP_ALTAR_SET.has(keyOf(candR, candC)) ? 98 : 26);
  if (sk.type === 'counter_stance') {
    const nearFoes = foes.filter(f => f.ap > 0 && manhattan(candR, candC, f.r, f.c) <= 3).length;
    return sc + nearFoes * 48 + (PVP_ALTAR_SET.has(keyOf(candR, candC)) ? 32 : 0);
  }
  if (sk.type === 'absorb_debuffs') {
    const tot = allies.reduce((s, a) => s + (manhattan(candR, candC, a.r, a.c) <= 3 ? countUnitDebuffs(a) : 0), 0);
    return sc + (tot > 0 ? (tot * 62 + 30) : (u.hp < u.maxHp * 0.65 ? 54 : -10));
  }
  if (sk.type === 'domain') {
    const hurtAllies = allies.filter(a => a.hp < a.maxHp * 0.65).length;
    const debTot = allies.reduce((s, a) => s + countUnitDebuffs(a), 0);
    const soloFoes = isSoloHeroOnTeam(u) ? foes.filter(f => manhattan(candR, candC, f.r, f.c) <= 3).length : 0;
    return sc + 95 + hurtAllies * 45 + debTot * 24 + soloFoes * 72;
  }
  if (sk.type === 'revive_aura') {
    const deadAllies = units.filter(a => a.team === 'enemy' && a.hp <= 0 && !a.isTower && !a.isSummon).length;
    const missingTot = allies.reduce((s, a) => s + (a.maxHp - a.hp), 0);
    return sc + (deadAllies > 0 ? 270 : (missingTot * 0.58 + 30));
  }
  if (sk.type === 'self_berserk') return sc + (u.hp < u.maxHp * 0.6 ? 195 : 135);
  if (sk.type === 'taunt_thorns') {
    const nearFoes = foes.filter(f => manhattan(candR, candC, f.r, f.c) <= 3).length;
    const soloB = isSoloHeroOnTeam(u) ? nearFoes * 55 : 0;
    return nearFoes > 0 ? (sc + nearFoes * 65 + soloB + (PVP_ALTAR_SET.has(keyOf(candR, candC)) ? 55 : 0)) : -9999;
  }
  if (sk.type === 'frost_domain') {
    const nearFoes = foes.filter(f => manhattan(candR, candC, f.r, f.c) <= 3);
    const soloB = isSoloHeroOnTeam(u) ? nearFoes.length * 55 : 0;
    return nearFoes.length > 0 ? (sc + nearFoes.reduce((s, f) => s + 64 * getAiTargetPriority(f), 0) + soloB) : -9999;
  }
  if (sk.type === 'detonate_debuffs') {
    const myDeb = countUnitDebuffs(u);
    const nearFoes = foes.filter(f => manhattan(candR, candC, f.r, f.c) <= 4);
    const floorB = (myDeb === 0 || isSoloHeroOnTeam(u)) ? nearFoes.length * 36 : 0;
    return nearFoes.length > 0 ? (sc + myDeb * 58 + nearFoes.length * 46 + floorB) : -9999;
  }
  if (sk.type === 'ya_music_all' || sk.type === 'nanzi_assassinate') {
    const nearF = foes.filter(f => manhattan(candR, candC, f.r, f.c) <= 3);
    if (!nearF.length) return -9999;
    let val = nearF.reduce((s, f) => s + 64 * getAiTargetPriority(f), 0) + taijiBonus;
    if (sk.type === 'ya_music_all') val += allies.filter(a => a.id !== u.id && manhattan(candR, candC, a.r, a.c) <= 3).length * 26;
    if (sk.type === 'nanzi_assassinate') val += nearF.filter(f => f.qi >= 3 && f.shield > 0).length * 40;
    return sc + val;
  }
  if (sk.type === 'harsh_tax_curse') {
    const hitF = foes.filter(f => manhattan(tr, tc, f.r, f.c) <= 1);
    if (!hitF.length) return -9999;
    let val = hitF.reduce((s, f) => s + 66 * getAiTargetPriority(f) + ((f.shield > 0 ? 22 : 0)) + (f.hp <= 55 ? 115 : 0), 0) + taijiBonus;
    return sc + val;
  }
  if (sk.type === 'summon_chariots' || sk.type === 'build_tower') {
    return sc + (sk.type === 'summon_chariots' ? 145 : 78) + (PVP_ALTAR_SET.has(keyOf(tr, tc)) ? 28 : 0);
  }
  if (sk.type === 'line_true' || sk.type === 'full_line_arrow') {
    const dr = Math.sign(tr - candR), dc = Math.sign(tc - candC);
    if (dr === 0 && dc === 0) return -9999;
    const maxL = sk.type === 'full_line_arrow' ? 6 : sk.range;
    const hits = [];
    for (let st = 1; st <= maxL; st++) {
      const nr = candR + dr * st, nc = candC + dc * st;
      if (nr < 0 || nr >= GRID_SIZE || nc < 0 || nc >= GRID_SIZE) break;
      const occ = getUnitAt(nr, nc);
      if (occ && occ.team === 'player') hits.push(occ);
    }
    if (!hits.length) return -9999;
    const estLineDmg = sk.type === 'line_true' ? Math.round(stats.atk * 1.85 + Math.floor(u.hp * 0.5)) : Math.round(stats.atk * 2.1 * (hits.length === 1 ? 1.3 : 1.0));
    let val = taijiBonus;
    hits.forEach(h => {
      const p = getAiTargetPriority(h);
      val += Math.min(h.hp + (h.shield || 0), estLineDmg) * 0.85 * p + 42;
      if (estLineDmg >= h.hp + (sk.type === 'line_true' ? 0 : (h.shield || 0)) && h.lockHpTurns <= 0) val += 165 * p;
    });
    if (sk.type === 'line_true' && u.hp > u.maxHp * 0.68 && hits.length === 1 && estLineDmg < hits[0].hp) val -= 85;
    return sc + val;
  }
  if (sk.type === 'siege_3x3') {
    const hits = foes.filter(f => Math.abs(f.r - tr) <= 1 && Math.abs(f.c - tc) <= 1);
    return hits.length > 0 ? (sc + hits.reduce((s, f) => s + 92 * getAiTargetPriority(f), 0) + taijiBonus) : -9999;
  }
  if (['charge_stun', 'bribe', 'sleep', 'infight', 'mark_vuln', 'stealth_charm', 'three_tigers', 'agu_five_hits'].includes(sk.type)) {
    if (!target || target.team !== 'player' || target.stealthTurns > 0) return -9999;
    const prio = getAiTargetPriority(target);
    let val = 68 * prio + taijiBonus;
    if (sk.type === 'charge_stun') {
      const dmg = calcDamage(stats.atk * sk.mult, getEffectiveStats(target).def * 0.7, false, target, u);
      val = dmg * 1.18 * prio + 58 + (dmg >= target.hp + (target.shield || 0) ? 185 * prio : 0);
    } else if (sk.type === 'bribe') {
      const isEx = (target.hp / target.maxHp) <= 0.50;
      const dmg = Math.round(stats.atk * 1.20 * (isEx ? 1.60 : 1.0));
      val = dmg * 1.18 * prio + (isEx ? 45 : 18) + (dmg >= target.hp ? 205 * prio : 0);
    } else if (sk.type === 'sleep' || sk.type === 'stealth_charm') {
      val = 88 * prio + (target.ap > 0 ? 45 : 0) + (target.qi >= 3 ? 35 : 0);
    } else if (sk.type === 'infight') {
      const near = foes.filter(f => manhattan(tr, tc, f.r, f.c) <= 1).length;
      val = near * 86 + 38;
    } else if (sk.type === 'three_tigers' || sk.type === 'agu_five_hits') {
      val = 155 * prio + (target.shield > 0 ? 48 : 0) + (target.qi >= 3 ? 36 : 0);
      if (isUlt && target.hp < target.maxHp * 0.25) val -= 70; // 避免大絕浪費在殘血上
    } else if (sk.type === 'mark_vuln') {
      const dmg = calcDamage(stats.atk * 1.35, getEffectiveStats(target).def * 0.55, false, target, u);
      val = dmg * 1.15 * prio + (readyAlliesCnt >= 2 ? 42 : 18) + (dmg >= target.hp + (target.shield || 0) ? 175 * prio : 0);
    }
    return sc + val;
  }
  return -9999;
}

async function runAiPvpSingleTurn() {
  if (!isAiPvpBattle() || gameState === STATE.GAME_OVER || pvpState.activeTeam !== 'enemy' || aiPvpThinking) return;
  aiPvpThinking = true;
  try {
    let waitGuard = 0;
    while ((actionLockBusy || gameState === STATE.ANIMATION_BUSY || gameState === STATE.TURN_END_CHECK) && waitGuard < 60) {
      await sleep(70);
      waitGuard++;
    }
    if (!isAiPvpBattle() || gameState === STATE.GAME_OVER || pvpState.activeTeam !== 'enemy') return;
    if (gameState !== STATE.PLAYER_TURN && !actionLockBusy) setState(STATE.PLAYER_TURN);

    const aiTier = (activeStage && activeStage.aiTier) || 'master';
    if (aiTier !== 'novice') {
      await considerAiKongHexFlip();
      if (gameState === STATE.GAME_OVER) return;
      await considerAiGongHexFlip();
      if (gameState === STATE.GAME_OVER) return;
    }

    const readyUnits = getTeamActionableUnits('enemy');
    if (!readyUnits.length) {
      await advancePvpTurnAfterAction(null);
      return;
    }

    const allies = units.filter(u => u.team === 'enemy' && u.hp > 0 && !u.isTower);
    const foes = units.filter(u => u.team === 'player' && u.hp > 0 && !u.isTower);
    const myLw = getLoneWolfTier('enemy'), foeLw = getLoneWolfTier('player');
    const myAltar = allies.filter(u => !u.isSummon && PVP_ALTAR_SET.has(keyOf(u.r, u.c))).length * myLw.altarWeight;
    const foeAltar = foes.filter(u => !u.isSummon && PVP_ALTAR_SET.has(keyOf(u.r, u.c))).length * foeLw.altarWeight;
    const matchPointUrg = (pvpState.scores.player >= 2 || pvpState.scores.enemy >= 2) ? 38 : 0;
    const altarUrgency = (turnNumber === 1) ? 16 : (((myAltar <= foeAltar) ? (readyUnits.length <= 2 ? 96 : 62) : 26) + matchPointUrg);
    const threatMap = estimateAiIncomingThreatMap(foes);

    let bestPlan = null;

    for (const u of readyUnits) {
      const reach = computeReachable(u);
      const rawPos = [{ r: u.r, c: u.c, path: [] }];
      for (const [k, info] of reach.entries()) {
        const [r, c] = k.split(',').map(Number);
        rawPos.push({ r, c, path: info.path });
      }
      rawPos.forEach(p => { p.posScore = scoreAiTilePosition(u, p.r, p.c, foes, allies, altarUrgency, threatMap); });
      rawPos.sort((a, b) => b.posScore - a.posScore);
      const candPositions = rawPos.slice(0, 14);

      // 行動順位微調：處於致命危險的未動角色優先搶動；顏回(再動)略延後到主力動完再出場
      const curDanger = threatMap[u.r][u.c];
      let tempoBonus = 0;
      if (curDanger >= (u.hp + (u.shield || 0)) * 0.95) tempoBonus += 32;
      if (getHeroKey(u) === 'p_hui' && allies.every(a => a.ap > 0) && readyUnits.length > 1) tempoBonus -= 28;

      const origR = u.r, origC = u.c;
      const modesToTry = [];
      if (getAvailableCombo(u)) modesToTry.push('combo');
      const ultSk = u.ultId ? DATA_SKILLS[u.ultId] : null;
      if (ultSk && u.silenceTurns <= 0 && u.doubtTurns <= 0 && u.confusedTurns <= 0 && (u.ultCd || 0) <= 0 && !u.ultUsedThisRound && u.qi >= (ultSk.qiCost || 4) && (getTeamGold(u.team) >= getEffectiveSkillGoldCost(u, ultSk))) {
        modesToTry.push('ult');
      }
      const actSk = u.skillId ? DATA_SKILLS[u.skillId] : null;
      if (actSk && u.silenceTurns <= 0 && u.doubtTurns <= 0 && u.confusedTurns <= 0 && (u.skillCd || 0) <= 0 && u.qi >= (actSk.qiCost || 2) && (!actSk.goldCost || getTeamGold(u.team) >= actSk.goldCost)) {
        modesToTry.push('skill');
      }
      if (u.basicId) modesToTry.push('basic');

      for (const pos of candPositions) {
        u.r = pos.r; u.c = pos.c;
        const waitScore = pos.posScore + tempoBonus + (u.hp < u.maxHp * 0.5 ? 28 : 4) + (countUnitDebuffs(u) > 0 ? 18 : 0);
        if (!bestPlan || waitScore > bestPlan.score) {
          bestPlan = { unit: u, path: pos.path, mode: 'wait', tr: pos.r, tc: pos.c, score: waitScore };
        }
        for (const m of modesToTry) {
          const tSet = computeTargetable(u, m);
          for (const tk of tSet) {
            const [tr, tc] = tk.split(',').map(Number);
            const sc = evaluateAiSingleAction(u, pos.r, pos.c, m, tr, tc, allies, foes, altarUrgency, pos.posScore) + tempoBonus;
            if (!bestPlan || sc > bestPlan.score) {
              bestPlan = { unit: u, path: pos.path, mode: m, tr, tc, score: sc };
            }
          }
        }
      }
      u.r = origR; u.c = origC;
    }

    if (!bestPlan) {
      const fb = readyUnits[0];
      setState(STATE.PLAYER_TURN);
      selectedUnitId = fb.id;
      await doWait(true);
      return;
    }

    const u = bestPlan.unit;
    focusCameraOn(u.r, u.c);
    await sleep(110);
    if (bestPlan.path && bestPlan.path.length > 0) {
      await moveUnitSmooth(u, bestPlan.path, false);
      if (gameState === STATE.GAME_OVER || u.hp <= 0) return;
    }
    if (bestPlan.mode === 'wait') {
      setState(STATE.PLAYER_TURN);
      selectedUnitId = u.id;
      await doWait(true);
    } else {
      if (bestPlan.mode === 'combo') {
        activeComboDef = getAvailableCombo(u);
        if (!activeComboDef) {
          setState(STATE.PLAYER_TURN);
          selectedUnitId = u.id;
          await doWait(true);
          return;
        }
      }
      await executePlayerAction(u, bestPlan.mode, bestPlan.tr, bestPlan.tc);
    }
  } catch (err) {
    console.error('AI PvP turn error:', err);
    const fb = getTeamActionableUnits('enemy')[0];
    if (fb) {
      setState(STATE.PLAYER_TURN);
      selectedUnitId = fb.id;
      await doWait(true);
    } else {
      await advancePvpTurnAfterAction(null);
    }
  } finally {
    aiPvpThinking = false;
  }
}


function getStageReinforcementWaves(st = activeStage) {
  if (!st) return [];
  if (Array.isArray(st.reinforcementWaves) && st.reinforcementWaves.length > 0) return st.reinforcementWaves;
  if (Array.isArray(st.reinforcements) && st.reinforcements.length > 0) return [st.reinforcements];
  return [];
}

function hasPendingReinforcements() {
  const waves = getStageReinforcementWaves();
  return reinforcementWaveIdx < waves.length;
}

function getPendingReinforcementWaveCount() {
  const waves = getStageReinforcementWaves();
  return Math.max(0, waves.length - reinforcementWaveIdx);
}

function getPendingReinforcementCount() {
  const waves = getStageReinforcementWaves();
  let total = 0;
  for (let i = reinforcementWaveIdx; i < waves.length; i++) {
    total += (waves[i] ? waves[i].length : 0);
  }
  return total;
}

function findNearestEmptyTile(r, c) {
  if (r >= 0 && r < GRID_SIZE && c >= 0 && c < GRID_SIZE && grid[r][c] !== 1 && grid[r][c] !== 3 && !getUnitAt(r, c)) {
    return { r, c };
  }
  for (let rad = 1; rad <= 5; rad++) {
    for (let dr = -rad; dr <= rad; dr++) {
      for (let dc = -rad; dc <= rad; dc++) {
        if (Math.abs(dr) !== rad && Math.abs(dc) !== rad) continue;
        const nr = r + dr, nc = c + dc;
        if (nr >= 0 && nr < GRID_SIZE && nc >= 0 && nc < GRID_SIZE && grid[nr][nc] !== 1 && grid[nr][nc] !== 3 && !getUnitAt(nr, nc)) {
          return { r: nr, c: nc };
        }
      }
    }
  }
  return null;
}

function showAmbushBanner(count, waveNum, totalWaves, fromEnemyTurn) {
  return new Promise(resolve => {
    const sLayer = document.getElementById('screenVfxLayer');
    if (!sLayer) { resolve(); return; }
    sLayer.querySelectorAll('.turn-banner').forEach(el => el.remove());
    const div = document.createElement('div');
    div.className = 'turn-banner enemy';
    const waveLabel = totalWaves > 1 ? `第 ${waveNum}/${totalWaves} 波伏兵` : '伏兵增援';
    const modeHint = fromEnemyTurn ? '敵回合奇襲・立即行動！' : '附百分比護盾＋奇襲減傷50%';
    div.innerHTML = `<div class="turn-banner-title">伏兵四起！</div><div class="turn-banner-sub">${waveLabel} ×${count} 殺出（${modeHint}）</div>`;
    sLayer.appendChild(div);
    setTimeout(() => { div.remove(); resolve(); }, 1050);
  });
}

function spawnReinforcementsCore(fromEnemyTurn = false) {
  if (!hasPendingReinforcements()) return [];
  const waves = getStageReinforcementWaves();
  const waveList = waves[reinforcementWaveIdx] || [];
  const curWaveNum = reinforcementWaveIdx + 1;
  reinforcementWaveIdx++;
  const stageScale = activeStage.enemyScale || 1.0;
  const isHighTower = Boolean(activeStage.isTowerFloor && activeStage.floor >= 16);
  const isMidTower = Boolean(activeStage.isTowerFloor && activeStage.floor >= 11);
  const shieldPct = isHighTower ? 0.30 : 0.25;
  const spawned = [];
  waveList.forEach((sp, idx) => {
    const spot = findNearestEmptyTile(sp.r, sp.c);
    if (!spot) return;
    const u = instantiateUnit(DATA_UNITS[sp.tpl], spot.r, spot.c, `e_reinf_w${curWaveNum}_${sp.tpl}_${idx}_${Date.now()}`, null, stageScale, sp.eliteSkill || null, sp.mirrorTpl || null);
    if (sp.name) u.name = sp.name;
    u.qi = Math.max(u.qi || 0, 25);
    const bonusSh = Math.max(45, Math.round(u.maxHp * shieldPct));
    u.shield = (u.shield || 0) + bonusSh;
    if (hasActiveAffix('hollow_fierce')) u.shield += 30;
    // 我方回合中觸發的伏兵自帶【奇襲減傷 50%】，撐過本回合避免剛現身就被順手秒殺
    if (!fromEnemyTurn) u.ambushGuard = true;
    // 天道之塔 11F+（或指定 instantOverwatch）伏兵弓手進場即刻【張弓警戒】封鎖空間
    if (!fromEnemyTurn && u.enemyType === 'archer' && (isMidTower || sp.instantOverwatch)) {
      u.overwatch = true;
    }
    u._spawnShieldAmt = bonusSh;
    units.push(u);
    spawned.push(u);
  });
  return spawned;
}

async function checkAndSpawnReinforcements(forceTrigger = false, fromEnemyTurn = false) {
  if (!hasPendingReinforcements()) return false;
  const eAlive = units.filter(u => u.team === 'enemy' && u.hp > 0).length;
  const threshold = fromEnemyTurn ? 3 : 2;
  if (!forceTrigger && eAlive > threshold) return false;
  const totalWaves = getStageReinforcementWaves().length;
  const waveNum = reinforcementWaveIdx + 1;
  const spawned = spawnReinforcementsCore(fromEnemyTurn);
  if (!spawned.length) return false;
  AudioManager.play('ult');
  triggerCameraShake(6, 220);
  await showAmbushBanner(spawned.length, waveNum, totalWaves, fromEnemyTurn);
  for (const u of spawned) {
    focusCameraOn(u.r, u.c);
    VfxEngine.spawnSkyPillar(u.r, u.c, '#c83e37', false);
    const shTag = `+${u._spawnShieldAmt || 45}盾${u.ambushGuard ? '/減傷' : ''}${u.overwatch ? '/戒' : ''}`;
    spawnFloatText(u.r, u.c, `伏兵！${shTag}`, 'dmg');
    renderUnits();
    await sleep(145);
  }
  renderGrid();
  renderBattleTop();
  addLog(`⚠ 【第 ${waveNum}/${totalWaves} 波伏兵增援】${spawned.map(u => u.name).join('、')} 殺出（${fromEnemyTurn ? '敵回合奇襲立即行動' : '附百分比護盾＋首回合奇襲減傷50%'}）！`, 'enemy');
  return true;
}

function shouldBossHexSteal() {
  if (!activeStage) return false;
  if (activeStage.isTowerFloor) return activeStage.floor >= 11;
  return (activeStage.enemyScale || 1) >= 2.0;
}

async function bossFlipHexagram(boss) {
  const playerJadeTrigrams = new Set();
  units.filter(p => p.team === 'player' && p.hp > 0 && Array.isArray(p.jadeSlips)).forEach(p => {
    p.jadeSlips.forEach(jid => { if (DATA_JADE_SLIPS[jid]) playerJadeTrigrams.add(DATA_JADE_SLIPS[jid].trigram); });
  });
  const preferred = ['li', 'qian', 'kun', 'kan', 'zhen', 'gen', 'dui', 'xun'];
  const curId = getHex().id;
  let pickId = preferred.find(id => id !== curId && !playerJadeTrigrams.has(id))
    || preferred.find(id => id !== curId)
    || 'li';
  const idx = DATA_HEXAGRAMS.findIndex(h => h.id === pickId);
  if (idx < 0) return;
  hexIndex = idx;
  hexCountdown = hasActiveAffix('time_flows') ? 1 : 2;
  applyHexagramTerrain();
  AudioManager.play('ult');
  triggerCameraShake(7, 240);
  spawnVfx(boss.r, boss.c, true, `逆天改命・${getHex().name}！`, 'domain', '#c83e37');
  addLog(`⚠ ${boss.name} 發動【逆天改命】，強行將天時改寫為【${getHex().name}】！`, 'hex');
  renderBattleTop();
  renderGrid();
  await sleep(360);
}

function buildBossTelegraphTiles(players) {
  let bestCenter = players[0], bestHits = -1;
  for (const p of players) {
    const cnt = players.filter(o => Math.abs(o.r - p.r) <= 1 && Math.abs(o.c - p.c) <= 1).length;
    if (cnt > bestHits) { bestHits = cnt; bestCenter = p; }
  }
  const tiles = [];
  for (let dr = -1; dr <= 1; dr++) {
    for (let dc = -1; dc <= 1; dc++) {
      const nr = bestCenter.r + dr, nc = bestCenter.c + dc;
      if (nr >= 0 && nr < GRID_SIZE && nc >= 0 && nc < GRID_SIZE && grid[nr][nc] !== 1) {
        tiles.push({ r: nr, c: nc });
      }
    }
  }
  return tiles;
}

async function runEnemyTurnPhase(bannerTurn = turnNumber, isOpeningEnemyTurn = false) {
  // v1.26 敵軍回合開頭奇襲判定：非首回合開局先攻時，若殘敵 ≤3 或天道之塔達增援回合節點，於敵回合直接殺出並立即行動！
  if (!isOpeningEnemyTurn && hasPendingReinforcements()) {
    const curE = units.filter(u => u.team === 'enemy' && u.hp > 0).length;
    const towerTurnTrigger = Boolean(activeStage && activeStage.isTowerFloor && turnNumber >= 2 + reinforcementWaveIdx * 2);
    if (curE <= 3 || towerTurnTrigger) {
      setState(STATE.ENEMY_TURN);
      await checkAndSpawnReinforcements(true, true);
    }
  }

  const aliveEnemiesForTurn = units.filter(u => u.team === 'enemy' && u.hp > 0);
  const skipEmptyEnemyTurn = (aliveEnemiesForTurn.length === 0);
  if (!skipEmptyEnemyTurn) {
    setState(STATE.ENEMY_TURN); AudioManager.play('bell');
    addLog(`--- 第 ${bannerTurn} 回合：${isOpeningEnemyTurn ? '敵軍搶先發難' : '敵軍行動'} ---`, 'enemy');
    await showTurnBanner('enemy', bannerTurn);
  }

  const enemyMoveToward = async (enemy, destR, destC, players, kiteMode = false) => {
    const eStats = getEffectiveStats(enemy);
    const eRange = eStats.range;
    const curDist = manhattan(enemy.r, enemy.c, destR, destC);
    const needMove = (curDist > eRange) || (kiteMode && curDist === 1);
    if (!needMove || eStats.move <= 0) return;
    const reach = computeReachable(enemy);
    let bestMove = null;
    let bestSc = kiteMode ? (curDist >= 2 && curDist <= eRange ? -8 : curDist * 2) : curDist * 2;
    for (const [k, info] of reach.entries()) {
      const [rr, cc] = k.split(',').map(Number);
      const d = manhattan(rr, cc, destR, destC);
      let sc = d * 2;
      if (kiteMode) {
        const minAnyP = Math.min(...players.map(p => manhattan(rr, cc, p.r, p.c)));
        sc = (d >= 2 && d <= eRange) ? (-10 - minAnyP) : (d * 2 - minAnyP * 0.3);
      }
      if (sc < bestSc) { bestSc = sc; bestMove = info.path; }
    }
    if (bestMove && bestMove.length) {
      enemy._movedStepsThisTurn = (enemy._movedStepsThisTurn || 0) + bestMove.length;
      await moveUnitSmooth(enemy, bestMove, false);
      setState(STATE.ENEMY_TURN);
    }
  };

  for (const enemy of aliveEnemiesForTurn) {
    if (checkVictoryOrDefeat() || enemy.hp <= 0) return skipEmptyEnemyTurn;
    enemy.overwatch = false;
    enemy.ambushGuard = false;
    const isPhase2DoubleBoss = Boolean(enemy.enemyType === 'boss' && enemy.phase === 2 && activeStage && activeStage.isTowerFloor && activeStage.floor >= 15);
    const maxEnemyActs = isPhase2DoubleBoss ? 2 : 1;

    for (let actIdx = 0; actIdx < maxEnemyActs; actIdx++) {
      if (checkVictoryOrDefeat() || enemy.hp <= 0) break;
      if (actIdx === 1) {
        spawnFloatText(enemy.r, enemy.c, '⚡ 首領二動！', 'dmg');
        addLog(`⚠ ${enemy.name} 觸發二階段【雙重行動】！`, 'enemy');
        await sleep(200);
      }
      let enemyActedThisRound = false;
      enemy._movedStepsThisTurn = 0;
      enemy._shieldBreak2x = false;
      focusCameraOn(enemy.r, enemy.c);
      await sleep(170);

      // 泰山婦人【苛政猛於虎】敵軍行動時觸發猛虎撕咬（每回合首動觸發＋削 20 煞氣）
      if (actIdx === 0 && enemy.harshTaxTurns > 0) {
        const tsUnit = getUnitById('p_taishan');
        const tsEx = Boolean(tsUnit && tsUnit.equip && tsUnit.equip.weapon === 'ex_taishan');
        spawnFloatText(enemy.r, enemy.c, '猛虎撕咬！', 'dmg');
        drainEnemyShaQi(enemy, 20);
        await applyDamage(enemy, tsEx ? 45 : 28, false, true, null);
        if (enemy.hp <= 0 && tsEx && tsUnit && tsUnit.hp > 0) {
          gainMorale(tsUnit, 1, '泣血');
        }
        if (checkVictoryOrDefeat() || enemy.hp <= 0) break;
      }

      // 檢查首領是否有待引爆的【赤紅死域】
      const pendTeleIdx = bossTelegraphs.findIndex(bt => bt.bossId === enemy.id);
      if (enemy.stunned || enemy.sleepTurns > 0) {
        if (pendTeleIdx >= 0) {
          bossTelegraphs.splice(pendTeleIdx, 1);
          enemy.defBreakTurns = Math.max(enemy.defBreakTurns, 2);
          renderGrid();
          spawnFloatText(enemy.r, enemy.c, '死域中斷・反噬破防！', 'taiji');
          addLog(`✓ ${enemy.name} 因受控，【赤紅死域】蓄力被打斷並陷入破防！`, 'player');
        }
        if (enemy.stunned) { enemy.stunned = false; spawnFloatText(enemy.r, enemy.c, '暈眩', 'info'); }
        else { enemy.sleepTurns--; spawnFloatText(enemy.r, enemy.c, 'Zzz', 'info'); }
        break;
      }
      if (pendTeleIdx >= 0) {
        const tele = bossTelegraphs.splice(pendTeleIdx, 1)[0];
        renderGrid();
        if (enemy.silenceTurns > 0 || enemy.doubtTurns > 0) {
          enemy.defBreakTurns = Math.max(enemy.defBreakTurns, 2);
          spawnFloatText(enemy.r, enemy.c, '沉默斷招・反噬破防！', 'taiji');
          addLog(`✓ ${enemy.name} 處於沉默／懷疑狀態，【赤紅死域】蓄力中斷並反噬破防！`, 'player');
        } else {
          await playAnimWithHitSync(enemy, 'cast', async () => {
            AudioManager.play('thunder'); triggerImpactFrame(); triggerCameraShake(9, 280);
            spawnVfx(enemy.r, enemy.c, true, '赤紅死域・天崩引爆！', 'domain', '#c83e37');
            const tMult = enemy.phase === 2 ? 1.85 : 1.65;
            for (const cell of tele.tiles) {
              VfxEngine.spawnSkyPillar(cell.r, cell.c, '#c83e37', true);
              VfxEngine.spawnGroundScar(cell.r, cell.c, 'crack', '#c83e37', 1.3);
              if (grid[cell.r][cell.c] === 3) grid[cell.r][cell.c] = 0;
              const occ = getUnitAt(cell.r, cell.c);
              if (occ && occ.team === 'player' && occ.hp > 0) {
                const dmg = calcDamage(getEffectiveStats(enemy).atk * tMult, getEffectiveStats(occ).def * 0.55, false, occ);
                await applyDamage(occ, dmg, false, false, enemy);
                if (occ.hp > 0 && !occ.isTower && !(occ.shield > 0 && isJadeAwakened(occ, 'jade_houde'))) {
                  occ.stunned = true;
                  spawnFloatText(occ.r, occ.c, '死域暈眩！', 'dmg');
                }
              }
            }
            renderGrid();
            addLog(`🔥 ${enemy.name} 引爆【赤紅死域・天崩】！紅區我軍遭毀滅打擊並暈眩！`, 'enemy');
          });
          if (checkVictoryOrDefeat()) return skipEmptyEnemyTurn;
          await sleep(160);
          continue;
        }
      }

      // 混亂狀態（宰我／南子）：隨機攻擊最近的單位（含敵友）
      if (enemy.confusedTurns > 0) {
        enemy.confusedTurns--;
        const others = units.filter(u => u.hp > 0 && u.id !== enemy.id && u.stealthTurns <= 0).sort((a, b) => manhattan(enemy.r, enemy.c, a.r, a.c) - manhattan(enemy.r, enemy.c, b.r, b.c));
        const eRange = getEffectiveStats(enemy).range;
        const inR = others.find(o => manhattan(enemy.r, enemy.c, o.r, o.c) <= eRange);
        if (inR) {
          spawnFloatText(enemy.r, enemy.c, '混亂互打！', 'taiji');
          await playLunge(enemy, inR.r, inR.c);
          await applyDamage(inR, calcDamage(getEffectiveStats(enemy).atk, getEffectiveStats(inR).def, false, inR), false, false, enemy);
        } else {
          spawnFloatText(enemy.r, enemy.c, '混亂迷失', 'info');
        }
        continue;
      }

      const players = units.filter(u => u.team === 'player' && u.hp > 0 && u.stealthTurns <= 0);
      if (!players.length) break;
      const taunter = players.find(p => p.tauntTurns > 0 && manhattan(enemy.r, enemy.c, p.r, p.c) <= 4);
      const eStats = getEffectiveStats(enemy);
      const eRange = eStats.range;
      const hex = getHex();
      const canCast = (enemy.silenceTurns <= 0 && enemy.doubtTurns <= 0);
      const wantUlt = canCast && (enemy.qi >= 100);
      const skillCost = (enemy.enemyType === 'strategist' ? 45 : 50);
      const wantSkill = canCast && !wantUlt && (enemy.qi >= skillCost);

      // 目標評分
      const scoreTarget = p => {
        const d = manhattan(enemy.r, enemy.c, p.r, p.c);
        const hpPct = p.hp / p.maxHp;
        if (enemy.enemyType === 'cavalry') return d * 1.1 + getEffectiveStats(p).def * 0.32 + hpPct * 2.5 - (p.id === 'p_hui' || p.id === 'p_zixia' ? 2.5 : 0);
        if (enemy.enemyType === 'archer')  return d * 0.9 + hpPct * 3.0 + (p.id === 'p_hui' ? -3.0 : 0);
        return d * 1.4 + hpPct * 2.2;
      };
      const primaryTarget = taunter || [...players].sort((a, b) => scoreTarget(a) - scoreTarget(b))[0];

      // ==================== 階段一：100 煞氣大絕（全 6 兵種） ====================
      if (wantUlt) {
        if (enemy.enemyType === 'boss' && !bossTelegraphs.some(bt => bt.bossId === enemy.id)) {
          const teleTiles = buildBossTelegraphTiles(players);
          if (teleTiles.length > 0) {
            enemy.qi = 0; enemyActedThisRound = true;
            const bSh = Math.round(enemy.maxHp * 0.30);
            enemy.shield = (enemy.shield || 0) + bSh;
            bossTelegraphs.push({ bossId: enemy.id, tiles: teleTiles });
            await playAnimWithHitSync(enemy, 'cast', async () => {
              AudioManager.play('ult'); triggerCameraShake(6, 200);
              spawnVfx(enemy.r, enemy.c, true, '大絕・赤紅死域！', 'domain', '#c83e37');
              spawnFloatText(enemy.r, enemy.c, `蓄力＋${bSh}盾`, 'dmg');
              renderGrid(); renderUnits();
              addLog(`🔥 ${enemy.name} 耗盡 100 煞氣發動大絕【赤紅死域・天崩】！自獲 ${bSh} 護盾並標記 3×3 紅區，下回合引爆！`, 'enemy');
            });
          }
        } else if (enemy.enemyType === 'soldier') {
          enemy.qi = 0; enemyActedThisRound = true;
          const alliesNear = units.filter(a => a.team === 'enemy' && a.hp > 0 && manhattan(enemy.r, enemy.c, a.r, a.c) <= 2);
          await playAnimWithHitSync(enemy, 'cast', async () => {
            AudioManager.play('bell');
            spawnVfx(enemy.r, enemy.c, false, '', 'domain', '#d4af6a');
            spawnFloatText(enemy.r, enemy.c, '大絕・不動鐵壁陣！', 'dmg');
            enemy.reflectTurns = 1;
            alliesNear.forEach(a => {
              const sh = Math.round(a.maxHp * 0.30);
              a.shield = (a.shield || 0) + sh;
              a.defStanceTurns = Math.max(a.defStanceTurns, 1);
              spawnFloatText(a.r, a.c, `+${sh}盾/防姿`, 'info');
            });
            renderUnits();
            addLog(`⚠ ${enemy.name} 發動大絕【不動鐵壁陣】！周圍敵軍獲 30% 護盾與防禦姿態，自身獲 1 回合 30% 反傷！`, 'enemy');
          });
        } else if (enemy.enemyType === 'strategist') {
          enemy.qi = 0; enemyActedThisRound = true;
          await playAnimWithHitSync(enemy, 'cast', async () => {
            AudioManager.play('ult'); triggerCameraShake(4, 160);
            spawnVfx(enemy.r, enemy.c, false, '', 'domain', '#9370a8');
            spawnFloatText(enemy.r, enemy.c, '大絕・禮崩樂壞咒！', 'dmg');
            units.filter(a => a.team === 'enemy' && a.hp > 0 && manhattan(enemy.r, enemy.c, a.r, a.c) <= 3).forEach(a => {
              const hh = Math.min(a.maxHp - a.hp, Math.round(a.maxHp * 0.20 * hex.healMult));
              a.hp += hh;
              if (a.id !== enemy.id) gainEnemyShaQi(a, 12);
              spawnFloatText(a.r, a.c, `咒癒+${hh}/+12煞`, 'heal');
            });
            players.filter(p => !p.isTower && manhattan(enemy.r, enemy.c, p.r, p.c) <= 3).forEach(p => {
              loseMorale(p, 1, '禮崩挫銳');
              if (!hasZhouJadeBonus(p) && !(p.shield > 0 && isJadeAwakened(p, 'jade_houde'))) p.silenceTurns = Math.max(p.silenceTurns, 1);
              spawnFloatText(p.r, p.c, '沉默・挫銳！', 'dmg');
            });
            renderUnits();
            addLog(`⚠ ${enemy.name} 發動大絕【禮崩樂壞咒】！周圍敵軍回血+12煞氣，我軍沉默 1 回合並挫銳 -1 階！`, 'enemy');
          });
        } else if (enemy.enemyType === 'archer') {
          await enemyMoveToward(enemy, primaryTarget.r, primaryTarget.c, players, true);
          const inR = players.filter(p => manhattan(enemy.r, enemy.c, p.r, p.c) <= eRange);
          if (inR.length) {
            const center = inR.sort((a, b) => {
              const ca = players.filter(o => manhattan(a.r, a.c, o.r, o.c) <= 1).length;
              const cb = players.filter(o => manhattan(b.r, b.c, o.r, o.c) <= 1).length;
              return cb - ca;
            })[0];
            enemy.qi = 0; enemyActedThisRound = true;
            await playAnimWithHitSync(enemy, 'cast', async () => {
              AudioManager.play('slash');
              VfxEngine.spawnArrowRain(center.r, center.c, 18, '#e0527a');
              spawnFloatText(enemy.r, enemy.c, '大絕・百步封鎖雨！', 'dmg');
              const hitList = players.filter(p => manhattan(center.r, center.c, p.r, p.c) <= 1);
              for (const p of hitList) {
                const dmg = calcDamage(getEffectiveStats(enemy).atk * 1.35, getEffectiveStats(p).def, false, p);
                await applyDamage(p, dmg, false, false, enemy);
                if (p.hp > 0) {
                  p.grievousTurns = Math.max(p.grievousTurns, 2);
                  if (!(p.shield > 0 && isJadeAwakened(p, 'jade_houde'))) p.defBreakTurns = Math.max(p.defBreakTurns, 2);
                }
              }
              addLog(`⚠ ${enemy.name} 發動大絕【百步封鎖雨】轟擊 ${hitList.map(x => x.name).join('、')}，附加重傷與破防！`, 'enemy');
            });
          }
        } else if (enemy.enemyType === 'cavalry') {
          // 尋找直線 4 格內可衝鋒貫穿的方向
          let bestDir = null, bestLineHits = [], bestEnd = null;
          for (const [dr, dc] of [[-1,0],[1,0],[0,-1],[0,1]]) {
            const lineHits = [];
            let lastEmpty = null;
            for (let step = 1; step <= 4; step++) {
              const nr = enemy.r + dr * step, nc = enemy.c + dc * step;
              if (nr < 0 || nr >= GRID_SIZE || nc < 0 || nc >= GRID_SIZE || grid[nr][nc] === 1 || grid[nr][nc] === 3) break;
              const occ = getUnitAt(nr, nc);
              if (occ && occ.team === 'player' && occ.stealthTurns <= 0) lineHits.push(occ);
              else if (!occ) lastEmpty = { r: nr, c: nc };
            }
            if (lineHits.length > bestLineHits.length) { bestLineHits = lineHits; bestDir = [dr, dc]; bestEnd = lastEmpty; }
          }
          if (bestLineHits.length > 0) {
            enemy.qi = 0; enemyActedThisRound = true;
            await playAnimWithHitSync(enemy, 'cast', async () => {
              AudioManager.play('ult'); triggerCameraShake(5, 180);
              spawnFloatText(enemy.r, enemy.c, '大絕・鐵騎踏陣！', 'dmg');
              const origR = enemy.r, origC = enemy.c;
              if (bestEnd) { enemy.r = bestEnd.r; enemy.c = bestEnd.c; VfxEngine.spawnDashTrail(origR, origC, enemy.r, enemy.c, '#e0527a'); }
              for (let idx = 0; idx < bestLineHits.length; idx++) {
                const p = bestLineHits[idx];
                if (p.shield > 0) { p.shield = 0; spawnFloatText(p.r, p.c, '碎盾！', 'dmg'); }
                const dmg = calcDamage(getEffectiveStats(enemy).atk * 1.45, getEffectiveStats(p).def, false, p);
                await applyDamage(p, dmg, false, false, enemy);
                if (idx === 0 && p.hp > 0 && !p.isTower && !(p.shield > 0 && isJadeAwakened(p, 'jade_houde'))) {
                  p.stunned = true; spawnFloatText(p.r, p.c, '踏陣暈眩！', 'dmg');
                }
              }
              renderUnits();
              addLog(`⚠ ${enemy.name} 發動大絕【鐵騎踏陣】直線貫穿 ${bestLineHits.map(x => x.name).join('、')}，碎盾並暈眩首當其衝者！`, 'enemy');
            });
          }
        } else if (enemy.enemyType === 'elite') {
          await enemyMoveToward(enemy, primaryTarget.r, primaryTarget.c, players, false);
          const adjP = players.filter(p => manhattan(enemy.r, enemy.c, p.r, p.c) <= 1);
          if (adjP.length > 0) {
            enemy.qi = 0; enemyActedThisRound = true;
            await playAnimWithHitSync(enemy, 'cast', async () => {
              AudioManager.play('ult'); triggerImpactFrame(); triggerCameraShake(7, 220);
              spawnVfx(enemy.r, enemy.c, true, '破陣無雙斬！', 'slash', '#c83e37');
              const soloMult = adjP.length === 1 ? 1.25 : 1.0;
              for (const p of adjP) {
                const dmg = calcDamage(getEffectiveStats(enemy).atk * 1.60 * soloMult, getEffectiveStats(p).def * 0.75, false, p);
                await applyDamage(p, dmg, false, false, enemy);
                if (p.hp > 0 && !p.isTower && !(p.shield > 0 && isJadeAwakened(p, 'jade_houde'))) {
                  const kr = p.r + Math.sign(p.r - enemy.r), kc = p.c + Math.sign(p.c - enemy.c);
                  if (kr >= 0 && kr < GRID_SIZE && kc >= 0 && kc < GRID_SIZE && grid[kr][kc] === 0 && !getUnitAt(kr, kc)) {
                    p.r = kr; p.c = kc;
                  }
                  if (adjP.length === 1) { p.stunned = true; spawnFloatText(p.r, p.c, '無雙暈眩！', 'dmg'); }
                }
              }
              renderUnits();
              addLog(`🔥 ${enemy.name} 耗盡 100 煞氣發動大絕【破陣無雙斬】橫掃 ${adjP.map(x => x.name).join('、')}！`, 'enemy');
            });
          }
        }
      }

      if (checkVictoryOrDefeat() || enemy.hp <= 0) { if (gameState === STATE.GAME_OVER) return skipEmptyEnemyTurn; break; }

      // ==================== 階段二：45～50 煞氣招式 ====================
      if (!enemyActedThisRound && wantSkill) {
        if (enemy.enemyType === 'boss') {
          await enemyMoveToward(enemy, primaryTarget.r, primaryTarget.c, players, false);
          enemy.qi = Math.max(0, enemy.qi - 50); enemyActedThisRound = true;
          await bossFlipHexagram(enemy);
          const nearP = players.filter(p => manhattan(enemy.r, enemy.c, p.r, p.c) <= 2);
          for (const p of nearP) {
            const dmg = calcDamage(getEffectiveStats(enemy).atk * 1.15, getEffectiveStats(p).def, false, p);
            await applyDamage(p, dmg, false, false, enemy);
            if (p.hp > 0 && !p.isTower) { loseMorale(p, 1, '逆天挫銳'); }
          }
          addLog(`⚠ ${enemy.name} 耗 50 煞氣發動【逆天改命】搶卦並震傷周圍我軍！`, 'enemy');
        } else if (enemy.enemyType === 'elite' && enemy.eliteSkill === 'rally') {
          const alliesNear = units.filter(a => a.team === 'enemy' && a.hp > 0 && manhattan(enemy.r, enemy.c, a.r, a.c) <= 3);
          if (alliesNear.length >= 2) {
            enemy.qi = Math.max(0, enemy.qi - 50); enemyActedThisRound = true;
            await playAnimWithHitSync(enemy, 'cast', async () => {
              AudioManager.play('ult'); spawnVfx(enemy.r, enemy.c, true, '三軍號令！', 'domain', '#d4af6a');
              alliesNear.forEach(a => {
                a.buffTurns = Math.max(a.buffTurns, 2);
                const sh = Math.round(a.maxHp * 0.20);
                a.shield = (a.shield || 0) + sh;
                if (a.id !== enemy.id) gainEnemyShaQi(a, 10);
                spawnFloatText(a.r, a.c, `攻防↑/+${sh}盾`, 'taiji');
              });
              renderUnits();
              addLog(`⚠ ${enemy.name} 發動【三軍號令】！周圍敵軍攻防+20%、獲 20% 護盾與 +10 煞氣！`, 'enemy');
            });
          }
        } else if (enemy.enemyType === 'strategist' && !taunter) {
          const hurtAlly = units.filter(a => a.team === 'enemy' && a.hp > 0 && a.hp < a.maxHp * 0.65).sort((a, b) => (a.hp / a.maxHp) - (b.hp / b.maxHp))[0];
          const drainCand = players.filter(p => !p.isTower && (p.qi >= 3 || p.shield >= 35)).sort((a, b) => (b.qi * 20 + b.shield) - (a.qi * 20 + a.shield))[0];
          if (hurtAlly) {
            await enemyMoveToward(enemy, hurtAlly.r, hurtAlly.c, players, true);
            if (manhattan(enemy.r, enemy.c, hurtAlly.r, hurtAlly.c) <= eRange) {
              enemy.qi = Math.max(0, enemy.qi - 45); enemyActedThisRound = true;
              await playAnimWithHitSync(enemy, 'cast', async () => {
                AudioManager.play('bell');
                const healAmt = Math.min(hurtAlly.maxHp - hurtAlly.hp, Math.round(hurtAlly.maxHp * 0.35 * hex.healMult));
                hurtAlly.hp += healAmt; clearUnitDebuffs(hurtAlly);
                hurtAlly.buffTurns = Math.max(hurtAlly.buffTurns, 1);
                spawnFloatText(hurtAlly.r, hurtAlly.c, `回春淨化+${healAmt}`, 'heal');
                addLog(`${enemy.name} 施展【回春淨化】為 ${hurtAlly.name} 回復 ${healAmt} HP 並清除負面狀態！`, 'enemy');
              });
            }
          } else if (drainCand) {
            await enemyMoveToward(enemy, drainCand.r, drainCand.c, players, true);
            if (manhattan(enemy.r, enemy.c, drainCand.r, drainCand.c) <= eRange) {
              enemy.qi = Math.max(0, enemy.qi - 45); enemyActedThisRound = true;
              await playAnimWithHitSync(enemy, 'cast', async () => {
                AudioManager.play('bell');
                await VfxEngine.fireProjectile(enemy.r, enemy.c, drainCand.r, drainCand.c, 'orb', '#9370a8');
                const drained = loseMorale(drainCand, 1, '奪意');
                let dispelled = '';
                if (drainCand.buffTurns > 0) { drainCand.buffTurns = 0; dispelled = '・消受教'; }
                else if (drainCand.hasteBuffTurns > 0) { drainCand.hasteBuffTurns = 0; dispelled = '・消弦歌'; }
                else if (drainCand.defStanceTurns > 0) { drainCand.defStanceTurns = 0; dispelled = '・消防姿'; }
                else if (drainCand.dodgeTurns > 0) { drainCand.dodgeTurns = 0; dispelled = '・消閃避'; }
                const dDmg = calcDamage(eStats.atk * 0.75, getEffectiveStats(drainCand).def, false, drainCand);
                await applyDamage(drainCand, dDmg, false, false, enemy);
                if (drainCand.hp > 0) spawnFloatText(drainCand.r, drainCand.c, `奪氣-${drained}${dispelled}`, 'dmg');
                addLog(`⚠ ${enemy.name} 對 ${drainCand.name} 施展【奪氣驅散】，抽走 ${drained} 氣${dispelled}並造成 ${dDmg} 傷！`, 'enemy');
              });
            }
          }
        }
      }

      if (checkVictoryOrDefeat() || enemy.hp <= 0) { if (gameState === STATE.GAME_OVER) return skipEmptyEnemyTurn; break; }

      // ==================== 階段三：走位 ＋ 單體招式或普攻 ====================
      if (!enemyActedThisRound) {
        const isKiter = (enemy.enemyType === 'archer' || enemy.enemyType === 'strategist');
        await enemyMoveToward(enemy, primaryTarget.r, primaryTarget.c, players, isKiter);
        const inRange = players.filter(u => manhattan(enemy.r, enemy.c, u.r, u.c) <= eRange);
        if (inRange.length) {
          enemyActedThisRound = true;
          const atkT = (taunter && inRange.includes(taunter)) ? taunter : [...inRange].sort((a, b) => {
            const estA = calcDamage(getEffectiveStats(enemy).atk, getEffectiveStats(a).def, false, a);
            const estB = calcDamage(getEffectiveStats(enemy).atk, getEffectiveStats(b).def, false, b);
            const killA = a.hp <= estA * 1.15 ? -100 : 0;
            const killB = b.hp <= estB * 1.15 ? -100 : 0;
            const huiA = (enemy.enemyType === 'archer' || enemy.enemyType === 'cavalry') && a.id === 'p_hui' ? -30 : 0;
            const huiB = (enemy.enemyType === 'archer' || enemy.enemyType === 'cavalry') && b.id === 'p_hui' ? -30 : 0;
            return (killA + huiA + a.hp) - (killB + huiB + b.hp);
          })[0];

          const useSingleSkill = wantSkill && ['soldier', 'archer', 'cavalry', 'elite'].includes(enemy.enemyType);
          const isCrush = useSingleSkill && enemy.enemyType === 'elite';

          let counterChoice = 'none';
          if (atkT.team === 'player' && !atkT.isTower && !atkT.stunned && atkT.sleepTurns <= 0) {
            focusCameraOn(atkT.r, atkT.c);
            counterChoice = await promptPlayerCounter(enemy, atkT, useSingleSkill);
            if (counterChoice === 'defend') {
              applyKejiDefendQi(atkT);
            }
          }

          if (useSingleSkill) enemy.qi = Math.max(0, enemy.qi - 50);
          else gainEnemyShaQi(enemy, 12 + Math.floor((hex.bonusQi || 0) / 2));

          const enemyCritChance = Math.min(0.22, hex.critRate * 0.55 + (enemy.enemyType === 'cavalry' || enemy.enemyType === 'elite' ? 0.06 : 0));
          const isCrit = Math.random() < enemyCritChance;
          await playAnimWithHitSync(enemy, useSingleSkill ? 'cast' : 'attack', async () => {
            await playLunge(enemy, atkT.r, atkT.c);
            const isCavBreak = Boolean(enemy.enemyType === 'cavalry' && (enemy._movedStepsThisTurn || 0) >= 3);
            enemy._shieldBreak2x = isCavBreak;
            let mult = 1.0, defPen = 0, moveLabel = (DATA_ENEMY_SKILLS[enemy.enemyType]?.basic?.name || '攻擊');
            if (useSingleSkill) {
              if (enemy.enemyType === 'elite') { mult = 1.45; defPen = 0.35; moveLabel = '裂甲重擊'; }
              else if (enemy.enemyType === 'soldier') { mult = 1.15; moveLabel = '盾牆震退'; }
              else if (enemy.enemyType === 'archer') { mult = 1.25; defPen = 0.30; moveLabel = '穿雲釘足箭'; }
              else if (enemy.enemyType === 'cavalry') { mult = 1.30; moveLabel = '鑿穿奔襲'; }
            } else {
              if (enemy.enemyType === 'boss') mult = 1.10;
              else if (enemy.enemyType === 'elite') mult = 1.05;
              else if (enemy.enemyType === 'strategist') mult = 0.95;
            }
            if (isCavBreak) mult *= 1.30;

            let dmg = calcDamage(getEffectiveStats(enemy).atk * mult, getEffectiveStats(atkT).def * (1 - defPen), isCrit, atkT, enemy);
            if (counterChoice === 'defend') {
              dmg = Math.max(1, Math.round(dmg * getKejiDefendMult(atkT)));
              atkT._kejiDefending = true;
            }
            if (useSingleSkill) {
              triggerCameraShake(5, 180);
              spawnVfx(atkT.r, atkT.c, isCrush, isCrush ? '裂甲重擊！' : '', 'slash', '#e0527a');
              if (!isCrush) spawnFloatText(enemy.r, enemy.c, `【${moveLabel}】`, 'dmg');
            } else {
              if (isCavBreak) spawnFloatText(enemy.r, enemy.c, '破盾突襲！', 'dmg');
              await playAttackVfx(enemy, atkT);
            }
            await applyDamage(atkT, dmg, isCrit, false, enemy);
            enemy._shieldBreak2x = false;

            // 招式與普攻附加效果
            if (enemy.enemyType === 'boss' && !useSingleSkill && enemy.hp > 0 && dmg > 0) {
              const ls = Math.min(enemy.maxHp - enemy.hp, Math.max(6, Math.round(dmg * 0.20)));
              if (ls > 0) { enemy.hp += ls; spawnFloatText(enemy.r, enemy.c, `噬魂+${ls}`, 'heal'); }
            }
            if (useSingleSkill && enemy.enemyType === 'soldier' && enemy.hp > 0) {
              const sSh = Math.round(enemy.maxHp * 0.25);
              enemy.shield = (enemy.shield || 0) + sSh;
              spawnFloatText(enemy.r, enemy.c, `+${sSh}盾`, 'info');
              if (atkT.hp > 0 && !atkT.isTower && !(atkT.shield > 0 && isJadeAwakened(atkT, 'jade_houde'))) {
                const kr = atkT.r + Math.sign(atkT.r - enemy.r), kc = atkT.c + Math.sign(atkT.c - enemy.c);
                if (kr >= 0 && kr < GRID_SIZE && kc >= 0 && kc < GRID_SIZE && grid[kr][kc] === 0 && !getUnitAt(kr, kc)) {
                  atkT.r = kr; atkT.c = kc; renderUnits(); spawnFloatText(atkT.r, atkT.c, '震退！', 'info');
                }
              }
            }
            if (useSingleSkill && enemy.enemyType === 'archer' && atkT.hp > 0) {
              atkT.slowMoveTurns = Math.max(atkT.slowMoveTurns, 2);
              spawnFloatText(atkT.r, atkT.c, '釘足移-1！', 'dmg');
            }
            if (useSingleSkill && enemy.enemyType === 'cavalry') {
              if (atkT.hp > 0) { await applyBleedStack(atkT, 2, 1, enemy); }
              const br = atkT.r + Math.sign(atkT.r - enemy.r), bc = atkT.c + Math.sign(atkT.c - enemy.c);
              if (enemy.hp > 0 && br >= 0 && br < GRID_SIZE && bc >= 0 && bc < GRID_SIZE && grid[br][bc] === 0 && !getUnitAt(br, bc)) {
                enemy.r = br; enemy.c = bc; renderUnits(); spawnFloatText(enemy.r, enemy.c, '鑿穿！', 'dmg');
              }
            }
            if (atkT.hp > 0 && (isCrush || (enemy.enemyType === 'strategist' && Math.random() < 0.5))) {
              if (atkT._kejiDefending) {
                spawnFloatText(atkT.r, atkT.c, '克己免破防！', 'info');
              } else if (!(atkT.shield > 0 && isJadeAwakened(atkT, 'jade_houde'))) {
                atkT.defBreakTurns = Math.max(atkT.defBreakTurns, isCrush ? 2 : 1);
                spawnFloatText(atkT.r, atkT.c, '破防！', 'info');
              }
            }
            atkT._kejiDefending = false;
            if (atkT.hp > 0 && enemy.enemyType === 'archer') {
              atkT.grievousTurns = Math.max(atkT.grievousTurns, 2);
              spawnFloatText(atkT.r, atkT.c, '毒矢重傷！', 'info');
            }
            if (atkT.hp > 0 && hasActiveAffix('inner_trouble') && Math.random() < 0.5) {
              if (Math.random() < 0.5) { await applyBleedStack(atkT, 2, 1, enemy); }
              else { atkT.defBreakTurns = Math.max(atkT.defBreakTurns, 2); spawnFloatText(atkT.r, atkT.c, '蕭牆・破防', 'info'); }
            }
            addLog(`${enemy.name}【${moveLabel}】攻擊 ${atkT.name} 造成 ${dmg} 傷${counterChoice === 'defend' ? '（防禦減傷）' : ''}${isCrit ? '（暴擊！）' : ''}。`, 'enemy');
          });

          if ((counterChoice === 'basic' || counterChoice === 'skill') && atkT.hp > 0 && enemy.hp > 0 && enemy.team === 'enemy') {
            await sleep(140);
            await executePlayerCounter(atkT, enemy, counterChoice);
            if (checkVictoryOrDefeat()) return skipEmptyEnemyTurn;
          }
        } else if (enemy.hp > 0) {
          // 未攻擊未放招 -> 待機蓄煞氣 (+8 / 原地 +12)
          const idleQi = ((enemy._movedStepsThisTurn || 0) > 0 ? 8 : 12) + Math.floor((hex.bonusQi || 0) / 2);
          gainEnemyShaQi(enemy, idleQi);
          if (enemy.enemyType === 'archer' && !enemy.stunned && enemy.sleepTurns <= 0 && enemy.frozenTurns <= 0) {
            enemy.overwatch = true;
            AudioManager.play('bell');
            spawnFloatText(enemy.r, enemy.c, `🏹 張弓警戒 +${idleQi}煞`, 'dmg');
            addLog(`⚠ ${enemy.name} 進入【張弓警戒】並蓄煞氣 +${idleQi}！`, 'enemy');
            renderGrid(); renderUnits();
          }
        }
      }
      renderUnits();
      await sleep(125);
    }
  }
  units.filter(u => u.team === 'player' && u.firstTurnGuardTurns > 0).forEach(u => { u.firstTurnGuardTurns--; });
  renderUnits();
  return skipEmptyEnemyTurn;
}

async function endPlayerTurn() {
  if (actionLockBusy || gameState !== STATE.PLAYER_TURN) return;
  if (isPvpBattle()) {
    const actT = pvpState.activeTeam;
    const sel = getUnitById(selectedUnitId);
    const targetU = (sel && sel.team === actT && sel.ap > 0 && !sel.acted && !sel.stunned && sel.sleepTurns <= 0)
      ? sel
      : getTeamActionableUnits(actT)[0];
    if (targetU) {
      selectedUnitId = targetU.id;
      doWait();
    } else {
      await advancePvpTurnAfterAction(null);
    }
    return;
  }
  actionLockBusy = true;
  pendingMove = null; pendingAction = null; showCmdPopover = false; selectedUnitId = null; reachableTiles.clear(); targetableTiles.clear(); actionMode = 'move'; renderAll();

  try {

  // v1.24 結束回合自動調息（含再動剩餘 AP）：未移動 -> 原地調息(+40氣)；已移動 -> 待機調息(+20氣)
  const autoRestUnits = units.filter(u =>
    u.team === 'player' && u.hp > 0 && !u.isTower &&
    !u.stunned && u.sleepTurns <= 0 &&
    !u.acted && u.ap > 0
  );
  if (autoRestUnits.length > 0) {
    const bonusQi = getHex().bonusQi || 0;
    AudioManager.play('guqin');
    const restLogs = [];
    autoRestUnits.forEach(u => {
      u.ap = 0; u.moved = true; u.acted = true; u.hasActedThisTurn = true; u.postMoveOnly = false;
      const rh = applyHealAmount(u, Math.max(12, Math.round(u.maxHp * 0.10)));
      spawnFloatText(u.r, u.c, `調息+${rh}血`, 'heal');
      restLogs.push(`${u.name}(+${rh}血)`);
    });
    renderUnits();
    addLog(`自動調息：${restLogs.join('、')}。`, 'player');
    await sleep(320);
  }

  // 《厚德載物》：我方回合結束時為周圍 2 格友軍賦予 25 點護盾
  units.filter(p => p.team === 'player' && p.hp > 0 && !p.isTower && hasJade(p, 'jade_houde')).forEach(holder => {
    units.filter(a => a.team === 'player' && a.hp > 0 && !a.isTower && manhattan(holder.r, holder.c, a.r, a.c) <= 2).forEach(a => {
      a.shield = (a.shield || 0) + 25;
      spawnFloatText(a.r, a.c, '厚德+25盾', 'heal');
    });
  });
  // 冉有【瞭望箭塔】於玩家回合結束自動射擊 3 格內敵軍
  for (const tower of units.filter(u => u.team === 'player' && u.isTower && u.hp > 0)) {
    const twRange = tower.range || 3;
    const nearE = units.filter(e => e.team === 'enemy' && e.hp > 0 && manhattan(tower.r, tower.c, e.r, e.c) <= twRange).sort((a, b) => a.hp - b.hp)[0];
    if (nearE) {
      focusCameraOn(tower.r, tower.c);
      await sleep(160);
      await playAttackVfx(tower, nearE);
      const dmg = calcDamage(getEffectiveStats(tower).atk, getEffectiveStats(nearE).def, false, nearE);
      await applyDamage(nearE, dmg, false, false, tower);
      addLog(`瞭望箭塔自動射擊 ${nearE.name} 造成 ${dmg} 傷。`, 'player');
      await checkAndSpawnReinforcements(false);
      if (checkVictoryOrDefeat()) return;
    }
  }

  const skipEmptyEnemyTurn = await runEnemyTurnPhase(battleEnemyFirst ? turnNumber + 1 : turnNumber, false);
  if (gameState === STATE.GAME_OVER) return;

  setState(STATE.TURN_END_CHECK);
  const pveDotUnits = units.filter(x => x.hp > 0 && (x.burnTurns > 0 || x.internalBleedTurns > 0));
  if (pveDotUnits.length > 0) {
    await showBigRoundEndBanner(turnNumber, '回合末灼燒・內傷結算');
  }
  for (const u of pveDotUnits) {
    if (u.hp <= 0) continue;
    focusCameraOn(u.r, u.c);
    await sleep(420);
    if (u.burnTurns > 0) {
      const bStacks = Math.max(1, u.burnStacks || 1);
      u.burnTurns--;
      if (u.burnTurns <= 0) u.burnStacks = 0;
      const isLiKan = (getUnitHexKey(u) === 'li_kan');
      const oppBurnT = (u.team === 'player') ? 'enemy' : 'player';
      const tsBurnM = (isPvpBattle() && getTeamCommander(oppBurnT) === 'p_taishan') ? 1.25 : 1.0;
      const baseBurn = Math.max(12 * bStacks, Math.round(u.maxHp * 0.08 * bStacks * tsBurnM));
      const burnDmg = isLiKan ? Math.max(1, Math.round(baseBurn * 0.5)) : baseBurn;
      VfxEngine.spawnRipple(u.r, u.c, '#f07167', 3, false);
      VfxEngine.spawnHitSparks(u.r, u.c, bStacks >= 3);
      triggerCameraShake(bStacks >= 3 ? 6 : 4, 180);
      spawnFloatText(u.r, u.c, isLiKan ? `🔥未濟減半×${bStacks} -${burnDmg}` : (bStacks > 1 ? `🔥灼燒×${bStacks} -${burnDmg}` : `🔥灼燒-${burnDmg}`), bStacks >= 3 ? 'crit' : 'dmg');
      u._isBurnHit = true;
      await applyDamage(u, burnDmg, false, true, null);
      u._isBurnHit = false;
      await sleep(640);
    }
    if (u.hp > 0 && u.internalBleedTurns > 0) {
      const blStacks = Math.max(1, u.bleedStacks || 1);
      u.internalBleedTurns--;
      if (u.internalBleedTurns <= 0) u.bleedStacks = 0;
      const bleedDmg = Math.max(8 * blStacks, Math.round(u.maxHp * 0.05 * blStacks));
      VfxEngine.spawnRipple(u.r, u.c, '#c83e37', 2, false);
      triggerCameraShake(blStacks >= 3 ? 5 : 3, 160);
      spawnFloatText(u.r, u.c, blStacks > 1 ? `🩸內傷×${blStacks} -${bleedDmg}` : `🩸內傷-${bleedDmg}`, blStacks >= 3 ? 'crit' : 'dmg');
      u._isBleedHit = true;
      await applyDamage(u, bleedDmg, false, true, null);
      u._isBleedHit = false;
      await sleep(640);
    }
  }
  await checkAndSpawnReinforcements(false);
  if (checkVictoryOrDefeat()) return;

  turnNumber++; hexFlipUsedThisTurn = false; if (xinzhaiDomainTurns > 0) xinzhaiDomainTurns--;
  if (activeStage.primaryGoal && activeStage.primaryGoal.type === 'turn_limit' && turnNumber > getEffectiveTurnLimit()) {
    battleGoalState.failedReason = `【${activeStage.primaryGoal.title}】失敗：已超過 ${getEffectiveTurnLimit()} 回合仍未全滅敵軍！`;
    checkVictoryOrDefeat();
    return;
  }
  if (activeStage.victoryType === 'survive' && turnNumber > activeStage.surviveTurns) { triggerBattleVictory(); return; }

  if (!hexLockedByStage) {
    hexCountdown--;
    if (hexCountdown <= 0) {
      hexIndex = (hexIndex + 1) % DATA_HEXAGRAMS.length;
      hexCountdown = hasActiveAffix('time_flows') ? 1 : 2;
      applyHexagramTerrain(); AudioManager.play('bell');
      addLog(`⚡ 天時變卦為【${getHex().name}】${hasActiveAffix('time_flows') ? '（逝者如斯）' : ''}`, 'hex');
      spawnHexSealsForHex(getHex().id, Math.random);
    }
  }
  lastPlayerAction = null;
  units.forEach(u => {
    if (u.hp <= 0) return;
    u.ap = u.isTower ? 0 : u.maxAp; u.moved = false; u.acted = false; u.hasActedThisTurn = false; u.chunqiuPendingExtra = false; u.postMoveOnly = false; u.moveDistThisTurn = 0; u.chunqiuExtraUsed = false; u.ultAlert = false; u.minShareQiThisRound = false; u.kejiQiUsedThisRound = false; u.ultUsedThisRound = false; u.secondActionThisRound = false; if (u.skillCd > 0) u.skillCd--; if (u.ultCd > 0) u.ultCd--; if (u.retortCd > 0) u.retortCd--; if (u.liWarcryTurns > 0) u.liWarcryTurns--;
    if (u.team === 'enemy' && hasEnemyTrait(u, 'cicada')) u.cicadaReady = true;
    ['buffTurns','hasteBuffTurns','defBreakTurns','invincibleTurns','lockHpTurns','vulnerableTurns','frozenTurns','silenceTurns','harshTaxTurns','shakenTurns','doubtTurns','grievousTurns','slowMoveTurns','reflectTurns','defStanceTurns','fortressTurns','armorBrokenTurns','tauntTurns','dodgeTurns','dodgeCounterTurns','stealthTurns','linkTurns','sealDmgRedTurns'].forEach(k => {
      if (u[k] > 0) u[k]--;
    });
    if (u.linkTurns <= 0) u.linkGuardianId = null;
    if (u.buffTurns <= 0) u.yaAtkBonus = 0;
    if (u.shield <= 0) u.thornsShield = 0;
  });
  if (activeStage.modifiers && activeStage.modifiers.starvationPct > 0) {
    units.filter(u => u.team === 'player' && u.hp > 0 && !u.isTower).forEach(u => {
      const loss = Math.round(u.maxHp * activeStage.modifiers.starvationPct);
      u.hp = Math.max(1, u.hp - loss); spawnFloatText(u.r, u.c, `飢餓-${loss}`, 'dmg');
    });
    updateGoalProgress();
    if (checkVictoryOrDefeat()) return;
  }
  // 【食無求飽】每回合我方損失 8% 最大生命
  if (hasActiveAffix('no_full_belly')) {
    units.filter(u => u.team === 'player' && u.hp > 0 && !u.isTower).forEach(u => {
      const loss = Math.max(5, Math.round(u.maxHp * 0.08));
      u.hp = Math.max(1, u.hp - loss); spawnFloatText(u.r, u.c, `食無求飽-${loss}`, 'dmg');
    });
  }
  // 【色厲內荏】每回合開始敵軍獲得 30 護盾
  if (hasActiveAffix('hollow_fierce')) {
    units.filter(e => e.team === 'enemy' && e.hp > 0).forEach(e => {
      e.shield = (e.shield || 0) + 30;
      spawnFloatText(e.r, e.c, '色厲+30盾', 'info');
    });
  }
  // 【杏壇古琴・真】每回合開始為自身與周圍 2 格我方回復 +20 氣與 10% HP
  units.filter(p => p.team === 'player' && p.hp > 0 && !p.isTower && p.equip && p.equip.ritual === 'xingtan_guqin').forEach(holder => {
    units.filter(a => a.team === 'player' && a.hp > 0 && !a.isTower && manhattan(holder.r, holder.c, a.r, a.c) <= 2).forEach(a => {
      const hh = Math.min(a.maxHp - a.hp, Math.round(a.maxHp * 0.10));
      a.hp += hh;
      gainMorale(a, 1);
      spawnFloatText(a.r, a.c, `古琴+${hh}HP/+1戰意`, 'heal');
    });
  });
  // 【南面玄鐵重劍】仲弓宗廟之器狀態每回合回血 15%
  units.filter(p => p.team === 'player' && p.hp > 0 && p.fortressTurns > 0 && p.equip && p.equip.weapon === 'ex_zhonggong').forEach(zg => {
    const hh = Math.min(zg.maxHp - zg.hp, Math.round(zg.maxHp * 0.15));
    if (hh > 0) { zg.hp += hh; spawnFloatText(zg.r, zg.c, `重劍回血+${hh}`, 'heal'); }
  });
  // v1.27 玉簡每回合開始觸發（《厚德載物》《克己復禮》）
  units.filter(p => p.team === 'player' && p.hp > 0 && !p.isTower).forEach(p => {
    p.leiliDodgeBoost = false;
    p.pureAspectQiUsedThisRound = false; p.dotBurstCountThisRound = 0;
    if (hasJade(p, 'jade_houde')) {
      const sh = Math.round(p.maxHp * 0.15);
      p.shield = (p.shield || 0) + sh;
      spawnFloatText(p.r, p.c, `厚德+${sh}盾`, 'heal');
    }
  });
  const firstP = units.find(u => u.team === 'player' && u.hp > 0 && !u.isTower);
  if (firstP) focusCameraOn(firstP.r, firstP.c);
  const turnStory = DATA_STORIES[activeStage?.id]?.midBattle?.[`turn${turnNumber}`];
  if (turnStory) {
    await StoryEngine.play(turnStory, `${activeStage.id}_turn${turnNumber}`, false);
  }
  if (gameState !== STATE.GAME_OVER) {
    setState(STATE.PLAYER_TURN); renderAll();
    if (!skipEmptyEnemyTurn) showTurnBanner('player', turnNumber);
  }
  } catch (err) {
    console.error('endPlayerTurn error:', err);
    addLog(`⚠ 回合切換異常已自動恢復：${err?.message || err}`, 'enemy');
  } finally {
    actionLockBusy = false;
    setUltSpotlight(false);
    if (counterResolveFn) {
      const fn = counterResolveFn;
      counterResolveFn = null;
      fn('defend');
    }
    closeModal('counterModal');
    if (gameState !== STATE.GAME_OVER && currentScene === 'battle') {
      if (!checkVictoryOrDefeat()) {
        setState(STATE.PLAYER_TURN);
        renderAll();
      }
    }
  }
}

function triggerBattleDefeat(titleText, subtitleHtml) {
  setState(STATE.GAME_OVER);
  const isTw = Boolean(activeStage && activeStage.isTowerFloor);
  const btnRet = document.getElementById('btnEndReturn');
  const btnNxt = document.getElementById('btnEndNextTower');
  if (btnRet) btnRet.textContent = isTw ? '返回天道之塔' : '返回春秋輿圖';
  if (btnNxt) btnNxt.style.display = 'none';
  document.getElementById('endTitle').textContent = titleText;
  document.getElementById('endSubtitle').innerHTML = subtitleHtml;
  document.getElementById('endOverlay').classList.add('show');
}

function checkVictoryOrDefeat() {
  if (gameState === STATE.GAME_OVER) return true;
  if (isPvpBattle()) {
    const p1Alive = units.filter(u => u.team === 'player' && u.hp > 0 && !u.isTower).length;
    const p2Alive = units.filter(u => u.team === 'enemy' && u.hp > 0 && !u.isTower).length;
    let winner = null, reason = '';
    const isMirror = isAiPvpBattle();
    const isPractice = Boolean(activeStage && activeStage.isPracticeAi);
    if (p2Alive === 0) { winner = 'player'; reason = isPractice ? '全滅宗師電腦！' : (isMirror ? '全滅心魔鏡像！' : '全滅乙方(北軍)！'); }
    else if (p1Alive === 0) { winner = 'enemy'; reason = isMirror ? '我方全軍覆沒！' : '全滅甲方(南軍)！'; }
    else if (pvpState.scores.player >= 3) { winner = 'player'; reason = `率先佔領杏壇達 ${pvpState.scores.player} 分！`; }
    else if (pvpState.scores.enemy >= 3) { winner = 'enemy'; reason = `率先佔領杏壇達 ${pvpState.scores.enemy} 分！`; }
    if (winner) {
      aiPvpThinking = false;
      if (isMirror && (activeStage.isTowerFloor || activeStage.isCampaignDojo)) {
        if (winner === 'player') {
          triggerBattleVictory();
        } else {
          const foeLbl = activeStage.isCampaignDojo ? '敵方道館' : '心魔鏡像';
          const retryHint = activeStage.isCampaignDojo
            ? '善用【克己防禦】、走位搶佔中央杏壇，並爭奪東西翼中立靈獸逆轉劣勢！'
            : '可重新挑選 5 人陣容與 #1 主帥光環後再戰！';
          triggerBattleDefeat(`${foeLbl}獲勝`, `${reason}<br>最終杏壇積分：<strong>我方 ${pvpState.scores.player} ： ${pvpState.scores.enemy} 敵方</strong>（共 ${turnNumber} 大回合）<br>${retryHint}`);
        }
        return true;
      }
      setState(STATE.GAME_OVER);
      clearOnlineSession();
      const awayBtn = document.getElementById('onlineAwayEndBtn');
      if (awayBtn) awayBtn.classList.remove('show');
      AudioManager.play('taiji');
      const btnRet = document.getElementById('btnEndReturn');
      const btnNxt = document.getElementById('btnEndNextTower');
      const btnRetry = document.getElementById('btnEndRetry');
      if (btnRet) btnRet.textContent = '返回春秋輿圖';
      if (btnNxt) btnNxt.style.display = 'none';
      if (btnRetry) btnRetry.style.display = isOnlinePvp() ? 'none' : '';
      document.getElementById('endTitle').textContent = isPractice
        ? (winner === 'player' ? '🔵 我方擊敗電腦！' : '🤖 宗師電腦獲勝！')
        : (winner === 'player' ? '🔵 甲方(南軍)獲勝！' : '🔴 乙方(北軍)獲勝！');
      document.getElementById('endSubtitle').innerHTML = isPractice
        ? `${reason}<br>最終杏壇積分：<strong>我方 ${pvpState.scores.player} ： ${pvpState.scores.enemy} 電腦</strong>（共 ${turnNumber} 大回合）`
        : `${reason}<br>最終杏壇積分：<strong>甲方 ${pvpState.scores.player} ： ${pvpState.scores.enemy} 乙方</strong>（共 ${turnNumber} 大回合）`;
      document.getElementById('endOverlay').classList.add('show');
      return true;
    }
    return false;
  }
  updateGoalProgress();
  const goal = activeStage && activeStage.primaryGoal;
  const pAlive = units.filter(u => u.team === 'player' && u.hp > 0 && !u.isTower).length;
  const eAlive = units.filter(u => u.team === 'enemy' && u.hp > 0).length;

  if (battleGoalState.failedReason) {
    triggerBattleDefeat('條件未達成', `<strong style="color:#ff8a84;">${battleGoalState.failedReason}</strong><br>本關為雙重強制條件，請調整戰術後重戰！`);
    return true;
  }
  if (pAlive === 0) {
    const isTw = Boolean(activeStage && activeStage.isTowerFloor);
    triggerBattleDefeat('全軍覆沒', isTw ? '可回營地針對本層【天命詞條】與【值日生】調整陣容再戰！' : '可回營地點亮天賦、購買裝備後再戰！');
    return true;
  }
  if (eAlive === 0) {
    if (hasPendingReinforcements()) {
      const sp = spawnReinforcementsCore();
      if (sp.length > 0) {
        renderUnits();
        renderBattleTop();
        addLog(`⚠ 【分波伏兵增援】${sp.map(u => u.name).join('、')} 自兩翼殺出！`, 'enemy');
        return false;
      }
    }
    if (goal) {
      if (goal.type === 'reach_tile' && !battleGoalState.tileReached) {
        if (!battleGoalState.clearedWaitTileNotified) {
          battleGoalState.clearedWaitTileNotified = true;
          AudioManager.play('taiji');
          focusCameraOn(goal.r, goal.c);
          spawnFloatText(goal.r, goal.c, `🚩 敵已全滅！踏上${goal.tileName}即勝`, 'taiji');
          addLog(`🚩 敵軍已全滅！請派任一武將踏上【${goal.tileName}】完成佔領（已自動跳過敵軍回合）。`, 'taiji');
        }
        return false;
      }
      if (goal.type === 'taiji_count' && battleGoalState.taijiCount < goal.targetCount) {
        triggerBattleDefeat('條件未達成', `<strong style="color:#ff8a84;">【${goal.title}】失敗：清場時僅觸發 ${battleGoalState.taijiCount}/${goal.targetCount} 次【太極合擊】！</strong><br>請善用陽先手＋相鄰陰出手順序累積合擊。`);
        return true;
      }
      if (goal.type === 'finish_hex' && !goal.hexIds.includes(getHex().id)) {
        triggerBattleDefeat('條件未達成', `<strong style="color:#ff8a84;">【${goal.title}】失敗：擊破最後一名敵軍時天時為【${getHex().name}】，並非【${goal.hexNames}】！</strong><br>建議保留孔子【韋編三絕】於收尾回合切卦。`);
        return true;
      }
      if (goal.type === 'first_kill' && !battleGoalState.firstKillSuccess) {
        triggerBattleDefeat('條件未達成', `<strong style="color:#ff8a84;">【${goal.title}】失敗：未能優先斬首【${goal.targetName}】！</strong>`);
        return true;
      }
      if (goal.type === 'turn_limit' && turnNumber > getEffectiveTurnLimit()) {
        triggerBattleDefeat('條件未達成', `<strong style="color:#ff8a84;">【${goal.title}】失敗：已超過 ${getEffectiveTurnLimit()} 回合限制！</strong>`);
        return true;
      }
    }
    triggerBattleVictory();
    return true;
  }
  return false;
}

async function triggerBattleVictory() {
  setState(STATE.GAME_OVER);
  const isTower = Boolean(activeStage && activeStage.isTowerFloor);
  let isFirstClear = false;
  if (isTower) {
    if (!saveData.tower) saveData.tower = { maxCleared: 0, claimedMilestones: [], titleUnlocked: false };
    isFirstClear = activeStage.floor > (saveData.tower.maxCleared || 0);
    if (isFirstClear) saveData.tower.maxCleared = activeStage.floor;
  } else {
    isFirstClear = !saveData.clearedStages.includes(activeStage.id);
    if (isFirstClear) saveData.clearedStages.push(activeStage.id);
  }
  saveData.gold += activeStage.rewardGold;

  let recruitBanner = '';
  if (!isTower && activeStage.firstClearRecruit && recruitUnitToRoster(activeStage.firstClearRecruit)) {
    const rec = DATA_UNITS[activeStage.firstClearRecruit];
    recruitBanner = `<div class="recruit-callout">🎉 【列國收徒】新名將 <strong>${rec.name}</strong>（${rec.role}）正式拜入孔門！</div>`;
  }

  let dropMsg = '';
  if (isFirstClear && activeStage.firstClearEquip) {
    const eid = activeStage.firstClearEquip;
    saveData.equipInventory[eid] = (saveData.equipInventory[eid] || 0) + 1;
    dropMsg += ` 🎁 首通獲得【${DATA_EQUIPS[eid].name}】！`;
  }
  if (!isTower && activeStage.dropMaterial && DATA_MATERIALS[activeStage.dropMaterial]) {
    const mid = activeStage.dropMaterial;
    if (!saveData.materials) saveData.materials = {};
    const exEq = Object.values(DATA_EQUIPS).find(e => e.forgeRecipe && e.forgeRecipe.matId === mid);
    const alreadyDone = exEq && (saveData.equipInventory[exEq.id] || 0) > 0;
    if (!alreadyDone && (saveData.materials[mid] || 0) === 0) {
      saveData.materials[mid] = 1;
      dropMsg += ` 🔨 獲得鍛造素材【${DATA_MATERIALS[mid].name}】！`;
    }
  }
  if (!isTower) {
    const stageJade = getJadeForStage(activeStage.id);
    if (stageJade) {
      if (!saveData.jadeSlips) saveData.jadeSlips = {};
      if (!saveData.jadeSlips[stageJade.id]) {
        saveData.jadeSlips[stageJade.id] = 1;
        dropMsg += ` ☯ 獲得【${TRIGRAM_LABELS[stageJade.trigram]}卦玉簡・${stageJade.name}】！`;
      }
    }
  }
  if (isFirstClear && activeStage.firstClearBonusItems) {
    const bNames = { suxiu: '束脩', bento: '簞食瓢飲', yarrow: '蓍草', potion: '一般傷藥' };
    const parts = [];
    Object.entries(activeStage.firstClearBonusItems).forEach(([k, cnt]) => {
      saveData.items[k] = (saveData.items[k] || 0) + cnt;
      parts.push(`${bNames[k] || k}×${cnt}`);
    });
    if (parts.length) dropMsg += ` 🎁 首通補給：${parts.join('、')}！`;
  }

  // 天道之塔每 5 層里程碑首通突破獎勵
  if (isTower && activeStage.milestone && !saveData.tower.claimedMilestones.includes(activeStage.floor)) {
    saveData.tower.claimedMilestones.push(activeStage.floor);
    if (activeStage.floor === 5) {
      Object.values(saveData.roster).forEach(r => { r.liuyiPts = (r.liuyiPts || 0) + 2; });
      saveData.items.suxiu = (saveData.items.suxiu || 0) + 3;
      recruitBanner = `<div class="recruit-callout">🏆 【而立境突破】全軍永久 +2 六藝點 ＋ 束脩 ×3！</div>`;
    } else if (activeStage.floor === 10) {
      saveData.equipInventory.chunqiu_pen = (saveData.equipInventory.chunqiu_pen || 0) + 1;
      recruitBanner = `<div class="recruit-callout">🏆 【不惑境突破】獲得超越神兵【春秋筆・真】（攻+24、穿防50%、擊殺+1戰意並再動）！</div>`;
    } else if (activeStage.floor === 15) {
      saveData.equipInventory.xingtan_guqin = (saveData.equipInventory.xingtan_guqin || 0) + 1;
      recruitBanner = `<div class="recruit-callout">🏆 【知命境突破】獲得超越禮器【杏壇古琴・真】（每回合周圍2格+1戰意並回血10%）！</div>`;
    } else if (activeStage.floor === 20) {
      saveData.tower.titleUnlocked = true;
      saveData.equipInventory.tai_chu_sword = (saveData.equipInventory.tai_chu_sword || 0) + 1;
      recruitBanner = `<div class="recruit-callout">👑 【從心境登頂】獲得終極神兵【太初・獲麟神劍】（攻+32、暴+25%、追擊35%真傷＋免死滿戰意）並加冕【萬世師表】！<br>🔥 已正式解鎖【無盡天道・21F+ 深淵試刀場】！</div>`;
    }
  }
  if (isTower && activeStage.floor >= 21 && isFirstClear) {
    let extraEndless = '';
    if (activeStage.floor % 5 === 0) {
      Object.values(saveData.roster).forEach(r => { r.wudaoPts = (r.wudaoPts || 0) + 1; });
      saveData.items.suxiu = (saveData.items.suxiu || 0) + 2;
      saveData.items.bento = (saveData.items.bento || 0) + 2;
      extraEndless = `<br>🎁 【每五層深淵首破】全軍永久 +1 悟道點、束脩 ×2、簞食瓢飲 ×2！`;
    }
    recruitBanner = `<div class="recruit-callout">🔥 【無盡天道・新紀錄】成功突破 <strong>第 ${activeStage.floor} 層</strong>，刷新歷史最高紀錄！${extraEndless}</div>`;
  }

  // 出戰弟子獲得 100% EXP，板凳弟子「孔門共修」同步獲得 50% EXP
  const lvUps = [];
  Object.keys(saveData.roster).forEach(id => {
    const p = saveData.roster[id];
    const isDep = saveData.deployedIds.includes(id);
    p.exp += isDep ? activeStage.rewardExp : Math.round(activeStage.rewardExp * 0.5);
    while (p.exp >= p.lv * 100) { p.exp -= p.lv * 100; p.lv++; p.liuyiPts++; p.wudaoPts++; lvUps.push(`${DATA_UNITS[id].name}→Lv.${p.lv}`); }
  });
  persistSave();

  const postStory = DATA_STORIES[activeStage.id]?.postBattle;
  if (postStory) {
    await StoryEngine.play(postStory, `${activeStage.id}_post`, false);
  }

  const isGrandFinale = activeStage.id === 'taishan_huolin';
  const btnReturn = document.getElementById('btnEndReturn');
  const btnNextTw = document.getElementById('btnEndNextTower');
  if (isTower) {
    document.getElementById('endTitle').textContent = activeStage.floor === 20
      ? '👑 萬世師表・登頂天道！'
      : (activeStage.floor >= 21 ? `🔥 突破無盡第 ${activeStage.floor} 層！` : `🗼 突破第 ${activeStage.floor} 層！`);
    if (btnReturn) btnReturn.textContent = '返回天道之塔';
    if (btnNextTw) {
      btnNextTw.style.display = 'inline-flex';
      btnNextTw.textContent = activeStage.floor === 20 ? '🔥 踏入無盡 21F' : `⚔ 挑戰第 ${activeStage.floor + 1} 層`;
    }
  } else {
    document.getElementById('endTitle').textContent = isGrandFinale ? '🏆 獲麟絕筆・解鎖天道之塔！' : '🚩 攻克城池！';
    if (btnReturn) btnReturn.textContent = '返回春秋輿圖';
    if (btnNextTw) btnNextTw.style.display = 'none';
  }

  document.getElementById('endSubtitle').innerHTML =
    `${recruitBanner}<div style="margin-top:6px;">獲得 ${activeStage.rewardGold} 兩與 ${activeStage.rewardExp} EXP（板凳共修 50%）。${dropMsg}` +
    (isGrandFinale ? '<br><strong style="color:#ecd29b;">🗼 春秋輿圖右上角已正式解鎖【天道之塔（20層）】！</strong>' : '') +
    (lvUps.length ? `<br>升級：${lvUps.join('、')}` : '') + `</div>`;
  document.getElementById('endOverlay').classList.add('show');
}
function finishBattleAndReturn() {
  if (isOnlinePvp()) cleanupOnlinePvpListeners(true);
  const btnRetry = document.getElementById('btnEndRetry');
  if (btnRetry) btnRetry.style.display = '';
  if (activeStage && activeStage.isTowerFloor) switchScene('tower');
  else switchScene('map');
}
