// 《論語戰棋・墨韻》v3.2 — 天人合一六十四重卦 / 浩然戰意 / 孤軍翻盤 / 專武二階開鋒
// ============================================================================
// 五、 響應式棋盤與戰鬥引擎（含悔步、幀機、Hitstop、震屏）
// ============================================================================
// ---- v0.4 攝影機系統（4×4 特寫 / 全盤俯瞰切換、拖曳慣性、自動跟隨、邊緣預警） ----
let camZoomMode = 'closeup'; // 'closeup' | 'overview'
let camX = 0, camY = 0, camScale = 1;
let camTargetX = null, camTargetY = null;
let camVelX = 0, camVelY = 0;
let camDragActive = false, camDragMoved = false;
let camPointerId = null, camStartClientX = 0, camStartClientY = 0, camLastClientX = 0, camLastClientY = 0, camLastTs = 0;
let showCmdPopover = false;
let pendingAction = null; // { unitId, mode, r, c }

let cachedVpW = 0, cachedVpH = 0;
let cachedCamLayer = null, cachedThreatLayer = null;
let cachedQuickPill = null, cachedCmdCard = null;

function refreshViewportCache() {
  const vp = document.getElementById('boardViewport');
  if (!vp) return;
  cachedVpW = vp.clientWidth || 400;
  cachedVpH = vp.clientHeight || 520;
}

function getViewportSize() {
  if (cachedVpW <= 0 || cachedVpH <= 0) refreshViewportCache();
  return { w: cachedVpW || 400, h: cachedVpH || 520 };
}

function computeCameraScale() {
  const { w, h } = getViewportSize();
  if (camZoomMode === 'overview') {
    return Math.min(w / WORLD_PX, h / WORLD_PX);
  }
  // 特寫模式：橫向固定 4 格 (512px) 等比縮放至視窗寬度，縱向自然撐滿（約 5~5.5 格），128×128 1:1 不變形
  return w / (TILE_PX * 4);
}

function clampCamera(x, y) {
  const { w, h } = getViewportSize();
  const scaledW = WORLD_PX * camScale;
  const scaledH = WORLD_PX * camScale;
  let cx = x, cy = y;
  if (scaledW <= w) {
    cx = (w - scaledW) / 2;
  } else {
    cx = Math.min(0, Math.max(w - scaledW, cx));
  }
  if (scaledH <= h) {
    cy = (h - scaledH) / 2;
  } else {
    const padTop = 10, padBot = 20;
    cy = Math.min(padTop, Math.max(h - scaledH - padBot, cy));
  }
  return { x: cx, y: cy };
}

function applyCameraTransform() {
  const cl = cachedCamLayer || (cachedCamLayer = document.getElementById('cameraLayer'));
  if (!cl) return;
  cl.style.transform = `translate3d(${camX.toFixed(1)}px, ${camY.toFixed(1)}px, 0) scale(${camScale.toFixed(4)})`;
  renderThreatIndicators();
  updateFloatingUiPosition();
}

function focusCameraOn(r, c, immediate = false) {
  camScale = computeCameraScale();
  const { w, h } = getViewportSize();
  const vp = toViewPos(r, c);
  const worldCX = (vp.c + 0.5) * TILE_PX;
  const worldCY = (vp.r + 0.5) * TILE_PX;
  const desired = clampCamera(w / 2 - worldCX * camScale, h / 2 - worldCY * camScale);
  camVelX = 0; camVelY = 0;
  if (immediate || camZoomMode === 'overview') {
    camX = desired.x; camY = desired.y;
    camTargetX = null; camTargetY = null;
    applyCameraTransform();
  } else {
    camTargetX = desired.x; camTargetY = desired.y;
  }
}

function isTileNearEdge(r, c) {
  if (camZoomMode === 'overview') return false;
  const { w, h } = getViewportSize();
  const vp = toViewPos(r, c);
  const sx = camX + (vp.c + 0.5) * TILE_PX * camScale;
  const sy = camY + (vp.r + 0.5) * TILE_PX * camScale;
  const padX = TILE_PX * camScale * 0.85;
  const padY = TILE_PX * camScale * 0.95;
  return (sx < padX || sx > w - padX || sy < padY || sy > h - padY);
}

function toggleCameraZoom() {
  camZoomMode = (camZoomMode === 'closeup') ? 'overview' : 'closeup';
  const btn = document.getElementById('btnZoomToggle');
  if (btn) {
    btn.textContent = camZoomMode === 'overview' ? '🔎特寫' : '🔍全盤';
    btn.classList.toggle('overview', camZoomMode === 'overview');
  }
  camScale = computeCameraScale();
  const sel = getUnitById(selectedUnitId) || units.find(u => isMyFriendlyUnit(u) && u.hp > 0);
  if (camZoomMode === 'overview') {
    const c = clampCamera(0, 0);
    camX = c.x; camY = c.y; camTargetX = null; camTargetY = null;
    applyCameraTransform();
  } else if (sel) {
    focusCameraOn(sel.r, sel.c, true);
  } else {
    focusCameraOn(4, 4, true);
  }
}

function resizeBoard() {
  if (currentScene !== 'battle') return;
  refreshViewportCache();
  camScale = computeCameraScale();
  const clamped = clampCamera(camX, camY);
  camX = clamped.x; camY = clamped.y;
  applyCameraTransform();
}
window.addEventListener('resize', resizeBoard);

function tickCameraMotion() {
  if (currentScene !== 'battle') return;
  let moved = false;
  if (camTargetX !== null && camTargetY !== null && !camDragActive) {
    const dx = camTargetX - camX, dy = camTargetY - camY;
    if (Math.hypot(dx, dy) < 0.8) {
      camX = camTargetX; camY = camTargetY;
      camTargetX = null; camTargetY = null;
    } else {
      camX += dx * 0.18; camY += dy * 0.18;
    }
    moved = true;
  } else if (!camDragActive && (Math.abs(camVelX) > 0.25 || Math.abs(camVelY) > 0.25)) {
    camX += camVelX; camY += camVelY;
    camVelX *= 0.88; camVelY *= 0.88;
    const cl = clampCamera(camX, camY);
    if (cl.x !== camX) { camX = cl.x; camVelX = 0; }
    if (cl.y !== camY) { camY = cl.y; camVelY = 0; }
    moved = true;
  }
  if (moved) applyCameraTransform();
}

function initBoardPointerControls() {
  const vp = document.getElementById('boardViewport');
  if (!vp || vp.dataset.ptrBound) return;
  vp.dataset.ptrBound = '1';
  if (typeof ResizeObserver !== 'undefined') {
    const ro = new ResizeObserver(() => {
      if (currentScene === 'battle') resizeBoard();
    });
    ro.observe(vp);
  }

  vp.addEventListener('pointerdown', e => {
    if (e.button !== 0 && e.pointerType === 'mouse') return;
    if (e.target.closest('.cmd-popover, .quick-action-pill, .preview-banner, .threat-pill, .overlay, .yinyang-div-overlay')) return;
    camPointerId = e.pointerId;
    camDragActive = true;
    camDragMoved = false;
    camStartClientX = camLastClientX = e.clientX;
    camStartClientY = camLastClientY = e.clientY;
    camLastTs = performance.now();
    camVelX = 0; camVelY = 0;
    camTargetX = null; camTargetY = null;
    try { vp.setPointerCapture(e.pointerId); } catch (err) {}
  });

  vp.addEventListener('pointermove', e => {
    if (!camDragActive || e.pointerId !== camPointerId) return;
    const totalDist = Math.hypot(e.clientX - camStartClientX, e.clientY - camStartClientY);
    if (totalDist >= 8) camDragMoved = true;
    if (camDragMoved && camZoomMode === 'closeup') {
      const dx = e.clientX - camLastClientX;
      const dy = e.clientY - camLastClientY;
      const clamped = clampCamera(camX + dx, camY + dy);
      camX = clamped.x; camY = clamped.y;
      const now = performance.now();
      const dt = Math.max(8, now - camLastTs);
      camVelX = dx * (16 / dt);
      camVelY = dy * (16 / dt);
      camLastTs = now;
      applyCameraTransform();
    }
    camLastClientX = e.clientX;
    camLastClientY = e.clientY;
  });

  const finishPointer = e => {
    if (!camDragActive || e.pointerId !== camPointerId) return;
    camDragActive = false;
    try { vp.releasePointerCapture(e.pointerId); } catch (err) {}
    if (!camDragMoved) {
      const rect = vp.getBoundingClientRect();
      const wx = (e.clientX - rect.left - camX) / camScale;
      const wy = (e.clientY - rect.top - camY) / camScale;
      const vc = Math.floor(wx / TILE_PX);
      const vr = Math.floor(wy / TILE_PX);
      if (vr >= 0 && vr < GRID_SIZE && vc >= 0 && vc < GRID_SIZE) {
        const lp = fromViewPos(vr, vc);
        onTileClick(lp.r, lp.c);
      }
    }
  };
  vp.addEventListener('pointerup', finishPointer);
  vp.addEventListener('pointercancel', finishPointer);
}

function toggleHexDescToast() {
  const hex = getHex();
  const sel = getUnitById(selectedUnitId) || units.find(u => isMyFriendlyUnit(u) && u.hp > 0);
  if (sel) spawnFloatText(sel.r, sel.c, `${hex.name}：${hex.desc}`, 'info');
}

const STATE = { PLAYER_TURN: 'PLAYER_TURN', ANIMATION_BUSY: 'ANIMATION_BUSY', ENEMY_TURN: 'ENEMY_TURN', TURN_END_CHECK: 'TURN_END_CHECK', GAME_OVER: 'GAME_OVER' };
let activeStage = null, gameState = STATE.PLAYER_TURN, turnNumber = 1;
let hexIndex = 0, hexCountdown = 2, hexLockedByStage = false, hexFlipRemaining = 2, hexFlipUsedThisTurn = false, awaitingOpeningDivination = false;
let forecastVisible = false, xinzhaiDomainTurns = 0, summonCounter = 1, showGuides = false;
let grid = [], units = [], fallenAllies = [], selectedUnitId = null, actionMode = 'move', activeComboDef = null;
let reachableTiles = new Map(), targetableTiles = new Set(), lastPlayerAction = null, pendingMove = null;
let battleGoalState = {
  tileReached: false, allyDied: false, taijiCount: 0,
  firstKillChecked: false, firstKillSuccess: false,
  kongHpViolated: false, comboUses: 0, failedReason: null,
  clearedWaitTileNotified: false
};
let battleEnemyFirst = false;
let battleTurnLimitBonus = 0;
const PVP_ALTAR_TILES = [[4, 4], [3, 4], [5, 4], [4, 3], [4, 5]];
const PVP_ALTAR_SET = new Set(PVP_ALTAR_TILES.map(([r, c]) => `${r},${c}`));
const DATA_COMMANDER_AURAS = {
  p_zhonggong:  { name: '泰山之固', desc: '全隊防禦 +20%，【克己防禦】減傷升至 55%' },
  p_min:        { name: '蘆衣護心', desc: '全隊首次血量跌破 50% 時，自動獲得 65 點護盾' },
  p_yanzhengzai:{ name: '聖母慈光', desc: '全隊開局自帶 40 點護盾，且受治療量 +20%' },
  p_boniu:      { name: '克疾安身', desc: '全隊承受負面持續時間 -1 回合(最低1)，每回合首次淨化 +1 戰意' },
  p_ziyou:      { name: '弦歌鎮心', desc: '全隊首回合移動 +1，且受控期間減傷 35%' },
  p_gong:       { name: '貨殖通神', desc: '全隊初始軍資金 +400 兩，且全隊暴擊率 +10%' },
  p_wo:         { name: '折衝樽俎', desc: '全隊普攻命中 35% 機率額外挫銳對手 -1 階' },
  p_ranyou:     { name: '足兵足食', desc: '全隊主動攻擊後若擊殺或破盾，獲得 25 點護盾' },
  p_agu:        { name: '清流身法', desc: '全隊常駐閃避 +12%，閃避成功回復 10% 最大生命' },
  p_nanzi:      { name: '帷幕籌謀', desc: '全隊首回合減傷 15%，攻擊帶負面目標傷害 +15%' },
  p_lu:         { name: '勇冠三軍', desc: '全隊近戰攻擊無視 15% 防禦，普攻反擊傷害 +15%' },
  p_zixia:      { name: '穿楊雅射', desc: '全隊射程 +1，暴擊率 +5%' },
  p_taishan:    { name: '破苛伐暴', desc: '全隊對帶有護盾的敵軍傷害 +25%' },
  p_kong:       { name: '浩然正氣', desc: '全隊觸發太極合擊額外回血 15%，且【韋編三絕】不降戰意' },
  p_hui:        { name: '簞瓢樂道', desc: '全隊最大生命 +8%' }
};
const DATA_HERO_PASSIVES = {
  p_kong:        '【韋編三絕】0 AP、戰意 ≥2 階（非主帥降 1 階，每場 2 次）任選八純卦＋全軍戰吼；天生陽/陰雙全。',
  p_lu:          '【不屈反擊】HP < 50% 時反擊自帶穿防 30%；二階專武普攻必暴，大絕不限血量可開。',
  p_hui:         '【陋巷抵死】戰意達 2 階專武開鋒時獲 1 次抵死護盾；【一簞食】主目標再動且絕招 CD -1。',
  p_gong:        '【以財易卦】0 AP 耗 300 兩改寫天時（每場 1 次，無戰吼）；【重金買命】250 兩真傷斬殺（≤50%血×1.6）並挫銳 -1。',
  p_wo:          '【特權反擊・反唇相譏】受擊時可免費反擊 3 格內進攻者（CD 2），沉默 1 回合並挫銳 -1 階！',
  p_min:         '【常駐共患難＋援護盾擊】自動替周圍 2 格最低血友軍分攤 50% 傷害並每回合首傷 +1 戰意，隨即盾擊降攻 -20%！',
  p_boniu:       '【斯疾我承】每大回合 1 次自動替 2 格內友軍吸收硬控並反賺 +1 戰意；絕招 0 負面亦保底回血 20%＋45 盾。',
  p_zhonggong:   '【杏壇坐鎮＋涉水不滯】免疫坎卦積水；站中央杏壇防 +25% 且免擊退；開宗廟/反傷盾反擊近戰震退並附防禦 45% 真傷。',
  p_ranyou:      '【工兵箭塔】普攻觸發打帶跑並獲 25 盾；所建箭塔繼承 70% 血 / 85% 攻、射程 4。',
  p_ziyou:       '【雅樂清控】普攻為目標 2 格內全體友軍補 12% 血；【武城弦歌】解除所有控場並賦予 1 回合減傷 20%。',
  p_zixia:       '【狙擊盲區】普攻、絕招與反擊皆有【1 格近身盲區】；二階專武未移動時額外 +1 射程（達 5 格）。',
  p_nanzi:       '【帷幕暗刃】隱身無法被單體鎖定且出手傷 +35%；絕招奪取目標 1 階戰意並混亂（封絕招大絕、普攻 -35%）。',
  p_taishan:     '【哀歌竊盾】普攻命中帶護盾敵軍竊取最多 25 盾；【苛政】3 格十字真傷挫銳，擊殺立刻刷新 CD！',
  p_agu:         '【浣紗身法】二階專武常駐閃避 +20%；【贈佩試心】80% 閃避並發動 160% 機鋒反擊，挫銳 -1 且自身 +1 戰意。',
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
  p1Picks: ['p_kong', 'p_lu', 'p_hui', 'p_zhonggong', 'p_zixia'],
  p2Picks: ['p_kong', 'p_lu', 'p_hui', 'p_nanzi', 'p_yanzhengzai'],
  p1Commander: 'p_kong',
  p2Commander: 'p_kong',
  pickingSide: 'player'
};
let pvpSwapSourceIdx = null;
let pvpDragSourceIdx = null;

function getTeamCommander(team) {
  return isPvpBattle() ? (pvpState.commanders?.[team] || null) : null;
}
function getTeamCmdCritBonus(team) {
  if (!isPvpBattle()) return 0;
  const cmd = getTeamCommander(team);
  if (cmd === 'p_gong') return 0.10;
  if (cmd === 'p_zixia') return 0.05;
  return 0;
}
function getQibingLevelForPicks(picks) {
  return 0; // v2.4 全角大平衡後全面廢除【奇兵不器】人工補償，回歸 100% 公平對戰
}
function getKejiDefendMult(unit) {
  const isZhongCmd = isPvpBattle() && getTeamCommander(unit.team) === 'p_zhonggong';
  return isZhongCmd ? 0.45 : 0.55; // 55% or 45% damage reduction
}
function getKejiDefendPct(unit) {
  return (isPvpBattle() && getTeamCommander(unit.team) === 'p_zhonggong') ? 55 : 45;
}
function getLoneWolfTier(team) {
  const neutralRes = { behind: 0, alive: 5, dmgMult: 1.0, dmgTakenMult: 1.0, extraAp: 0, altarWeight: 1, immuneMoraleDrop: false, autoHaoran: false, label: '' };
  if (!isPvpBattle() || !team || team === 'neutral') return neutralRes;
  const opp = (team === 'player') ? 'enemy' : 'player';
  const myAlive = units.filter(u => u.team === team && u.hp > 0 && !u.isTower && !u.isSummon && !u.isNeutral).length;
  const oppAlive = units.filter(u => u.team === opp && u.hp > 0 && !u.isTower && !u.isSummon && !u.isNeutral).length;
  const behind = oppAlive - myAlive;
  if (behind <= 0 || myAlive <= 0) return { ...neutralRes, alive: myAlive };
  if (behind === 1) return { behind, alive: myAlive, dmgMult: 1.10, dmgTakenMult: 0.90, extraAp: 0, altarWeight: 1, immuneMoraleDrop: false, autoHaoran: false, label: '固窮Ⅰ(傷±10%)' };
  if (myAlive >= 3) return { behind, alive: myAlive, dmgMult: 1.18, dmgTakenMult: 0.82, extraAp: 0, altarWeight: 1, immuneMoraleDrop: false, autoHaoran: true, label: '固窮Ⅱ(傷±18%/免控)' };
  if (myAlive === 2) return { behind, alive: myAlive, dmgMult: 1.25, dmgTakenMult: 0.75, extraAp: 1, altarWeight: 2, immuneMoraleDrop: true, autoHaoran: true, label: '🔥孤軍覺醒(2AP/壇×2/±25%)' };
  return { behind, alive: myAlive, dmgMult: 1.35, dmgTakenMult: 0.65, extraAp: 1, altarWeight: 2, immuneMoraleDrop: true, autoHaoran: true, label: '🔥孤軍絕境(2AP/壇×2/±35%)' };
}
function triggerLegacyInheritance(fallen) {
  if (!fallen || fallen.isTower || fallen.isSummon || fallen.isNeutral || !isHumanControlledTeam(fallen.team)) return;
  const survivors = units.filter(u => u.team === fallen.team && u.hp > 0 && !u.isTower && !u.isSummon && u.id !== fallen.id);
  if (!survivors.length) return;
  survivors.forEach(s => {
    gainMorale(s, 1);
    const sh = Math.round(s.maxHp * 0.15);
    s.shield = (s.shield || 0) + sh;
    s.skillCd = Math.max(0, (s.skillCd || 0) - 1);
    s.ultCd = Math.max(0, (s.ultCd || 0) - 1);
    spawnFloatText(s.r, s.c, `遺志：+1戰意 +${sh}盾 CD-1`, 'taiji');
  });
  addLog(`🔥 【遺志傳承】${fallen.name} 壯烈成仁！存活友軍全體戰意 +1、獲 15% 護盾且全技能 CD -1！`, 'taiji');
}
function applyKejiDefendQi(unit) {
  if (!unit) return;
  if (!unit.kejiQiUsedThisRound) {
    unit.kejiQiUsedThisRound = true;
    gainMorale(unit, 1);
    spawnFloatText(unit.r, unit.c, '🛡 克己防禦 +1戰意', 'info');
  } else {
    spawnFloatText(unit.r, unit.c, '🛡 克己防禦（本回合已漲意）', 'info');
  }
}
function getBoniuAdjustedDebuffTurns(target, rawTurns) {
  if (!target || rawTurns <= 1) return rawTurns;
  if (isPvpBattle() && getTeamCommander(target.team) === 'p_boniu') {
    return Math.max(1, rawTurns - 1);
  }
  return rawTurns;
}
function tryBlockHardCC(target, ccLabel = '控場') {
  if (!target || target.hp <= 0) return false;
  if (getUnitHexKey(target) === 'gen_gen' && !target.moved) {
    spawnFloatText(target.r, target.c, `艮為山免${ccLabel}！`, 'taiji');
    return true;
  }
  if (target._kejiDefending) {
    spawnFloatText(target.r, target.c, `克己免${ccLabel}！`, 'taiji');
    return true;
  }
  if (target.shield > 0 && target.motherShieldActive) {
    spawnFloatText(target.r, target.c, `禮容免${ccLabel}！`, 'taiji');
    return true;
  }
  if (target.haoranGuard > 0) {
    target.haoranGuard--;
    gainMorale(target, 1);
    spawnFloatText(target.r, target.c, '浩然護體免控+1戰意！', 'taiji');
    addLog(`★ ${target.name} 觸發【浩然護體】，免疫${ccLabel}並獲得 +1 戰意！`, 'taiji');
    return true;
  }
  if (isPvpBattle()) {
    const boniu = units.find(b =>
      b.team === target.team && b.hp > 0 && !b.isTower &&
      getHeroKey(b) === 'p_boniu' && !b.stunned && b.sleepTurns <= 0 &&
      !b.boniuAbsorbUsedThisRound && manhattan(b.r, b.c, target.r, target.c) <= 2
    );
    if (boniu) {
      boniu.boniuAbsorbUsedThisRound = true;
      gainMorale(boniu, 1);
      spawnFloatText(boniu.r, boniu.c, '斯疾我承+1戰意！', 'taiji');
      if (boniu.id !== target.id) spawnFloatText(target.r, target.c, '伯牛承控！', 'heal');
      addLog(`★ ${boniu.name} 觸發【斯疾我承】，替 ${target.name} 吸收${ccLabel}並獲得 +1 戰意！`, 'taiji');
      return true;
    }
  }
  return false;
}
function isImmuneToKnockback(u) {
  if (!u || u.isNeutral) return true;
  if (getUnitHexKey(u) === 'gen_gen' && !u.moved) return true;
  if (u.shield > 0 && isJadeAwakened(u, 'jade_houde')) return true;
  if (isPvpBattle() && getHeroKey(u) === 'p_zhonggong' && PVP_ALTAR_SET.has(keyOf(u.r, u.c))) return true;
  return false;
}

function applyKunPureHexEntryShields() {
  if (getHex().id !== 'kun' || awaitingOpeningDivination) return;
  units.filter(u => u.hp > 0 && isHumanControlledTeam(u.team) && getUnitHexKey(u) === 'kun_kun').forEach(u => {
    u.shield = (u.shield || 0) + 45;
    spawnFloatText(u.r, u.c, '坤為地+45盾', 'heal');
  });
}

function triggerDuiGenSympathy(u) {
  if (!u || u.hp <= 0 || getUnitHexKey(u) !== 'dui_gen') return;
  const h = applyHealAmount(u, Math.round(u.maxHp * 0.08), u);
  const needy = units.filter(a => a.team === u.team && a.hp > 0 && !a.isTower && a.id !== u.id && manhattan(u.r, u.c, a.r, a.c) <= 2)
    .sort((a, b) => (a.hp / a.maxHp) - (b.hp / b.maxHp))[0];
  if (needy) {
    needy.shield = (needy.shield || 0) + 25;
    spawnFloatText(needy.r, needy.c, '澤山咸+25盾', 'heal');
  }
  if (h > 0) spawnFloatText(u.r, u.c, `澤山咸+${h}血`, 'heal');
}

function applyPostActionCompoundHex(u, primaryEnemy) {
  if (!u || u.hp <= 0 || !isHumanControlledTeam(u.team)) return;
  const hk = getUnitHexKey(u);
  if (hk === 'qian_qian' && !u.hexQianBonusUsed) {
    u.hexQianBonusUsed = true;
    gainMorale(u, 1, '乾為天');
  } else if (hk === 'kan_kan') {
    const debKeys = ['defBreakTurns','burnTurns','internalBleedTurns','vulnerableTurns','confusedTurns','frozenTurns','silenceTurns','shakenTurns','doubtTurns','grievousTurns','atkDownTurns'];
    let cleansed = false;
    for (const dk of debKeys) { if ((u[dk] || 0) > 0) { u[dk] = 0; if (dk === 'burnTurns') u.burnStacks = 0; cleansed = true; break; } }
    const h = applyHealAmount(u, Math.round(u.maxHp * 0.08), u);
    if (cleansed || h > 0) spawnFloatText(u.r, u.c, `坎為水${cleansed ? '淨' : ''}${h > 0 ? `+${h}血` : ''}`, 'heal');
  } else if (hk === 'kun_qian') {
    const needy = units.filter(a => a.team === u.team && a.hp > 0 && !a.isTower && manhattan(u.r, u.c, a.r, a.c) <= 2)
      .sort((a, b) => (a.hp / a.maxHp) - (b.hp / b.maxHp))[0];
    if (needy) {
      const h = applyHealAmount(needy, Math.round(needy.maxHp * 0.12), u);
      if (h > 0) spawnFloatText(needy.r, needy.c, `地天泰+${h}血`, 'heal');
    }
  } else if (hk === 'qian_kun' && primaryEnemy) {
    u.shield = (u.shield || 0) + 35;
    spawnFloatText(u.r, u.c, '天地否+35盾', 'heal');
  }
}

const MAX_BURN_STACKS = 5;
function applyBurnStack(target, turns = 2, stacks = 1) {
  if (!target || target.hp <= 0 || stacks <= 0) return;
  const cur = (target.burnTurns > 0) ? Math.max(1, target.burnStacks || 1) : 0;
  const next = Math.min(MAX_BURN_STACKS, cur + stacks);
  target.burnStacks = next;
  target.burnTurns = Math.max(target.burnTurns || 0, turns);
  spawnFloatText(target.r, target.c, next > 1 ? `🔥灼燒×${next}` : '🔥灼燒', 'info');
}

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
        <div>• <strong>雙重勝利條件</strong>：全滅對手，或佔領中央<strong>【杏壇十字 5 格】</strong>先滿 <strong>3 分</strong>即勝（<strong>第 1 大回合為佈陣期不計分，第 2 大回合起正式計分</strong>）！</div>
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
    if (cmd === 'p_hui') hpMult += 0.08;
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
      runAiPvpSingleTurn();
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
      setTimeout(() => runAiPvpSingleTurn(), 240);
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
      setTimeout(() => runAiPvpSingleTurn(), 240);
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
async function endPvpBigRound() {
  if (!isPvpBattle() || gameState === STATE.GAME_OVER) return;
  setState(STATE.TURN_END_CHECK);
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
    if (u.burnTurns > 0) {
      const bStacks = Math.max(1, u.burnStacks || 1);
      u.burnTurns--;
      if (u.burnTurns <= 0) u.burnStacks = 0;
      if (getUnitHexKey(u) === 'li_kan') spawnFloatText(u.r, u.c, '火水未濟免灼', 'info');
      else {
        const burnDmg = Math.max(12 * bStacks, Math.round(u.maxHp * 0.08 * bStacks));
        spawnFloatText(u.r, u.c, bStacks > 1 ? `🔥灼燒×${bStacks} -${burnDmg}` : `🔥灼燒-${burnDmg}`, 'dmg');
        u._isBurnHit = true;
        await applyDamage(u, burnDmg, false, true, null);
        u._isBurnHit = false;
      }
    }
    if (u.hp > 0 && u.internalBleedTurns > 0) { u.internalBleedTurns--; await applyDamage(u, Math.max(5, Math.round(u.maxHp * 0.05)), false, true, null); }
    if (u.hp > 0 && u.harshTaxTurns > 0) {
      u.harshTaxTurns--;
      spawnFloatText(u.r, u.c, '猛虎撕咬！', 'dmg');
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
  await sleep(420);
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
    u.minShareQiThisRound = false; u.kejiQiUsedThisRound = false; u.ultUsedThisRound = false; u.secondActionThisRound = false; u.boniuCmdCleanseUsed = false; u.hexQianBonusUsed = false; u.hexXunDrainUsed = false; u.hexLiKanHitUsed = false; u.pureAspectQiUsedThisRound = false;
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
    if (!u.isTower && hasJade(u, 'jade_shizhe')) {
      const hh = Math.min(u.maxHp - u.hp, Math.round(u.maxHp * 0.08));
      if (hh > 0) u.hp += hh;
      if (u.stunned) { u.stunned = false; } else if (u.delayedStun) { u.delayedStun = false; } else {
        const debuffKeys = ['defBreakTurns','burnTurns','internalBleedTurns','vulnerableTurns','confusedTurns','frozenTurns','silenceTurns','shakenTurns','doubtTurns'];
        for (const dk of debuffKeys) { if (u[dk] > 0) { u[dk] = 0; if (dk === 'burnTurns') u.burnStacks = 0; break; } }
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
    setTimeout(() => runAiPvpSingleTurn(), 220);
  }
}

// ============================================================================
// v3.1 宗師級零延遲演武 AI 大腦（支援電腦演武測陣 / 天道15F鏡像 / 道館挑戰）
// 具備：威脅熱度圖、v3.0 戰意斷點、孤軍權重、0-AP 雙人切卦、擋刀/隱身/無敵/閃反感知、行動順位排程
// ============================================================================
let aiPvpThinking = false;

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
  if (defender.lockHpTurns <= 0 && !defender.fatalShield && defender.invincibleTurns <= 0 && defender.dodgeCounterTurns <= 0) {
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
  if (canBasic && attacker.invincibleTurns <= 0 && attacker.lockHpTurns <= 0 && attacker.dodgeCounterTurns <= 0) {
    const dbSk = DATA_SKILLS[defender.basicId];
    let pen = 0;
    if (dbSk?.type === 'armor_pierce') pen = 0.45;
    if (hkDef === 'p_lu' && defender.hp < defender.maxHp * 0.5) pen = Math.max(pen, 0.30);
    if (getTeamCommander(defender.team) === 'p_lu' && (dbSk?.range || 1) <= 1) pen = Math.max(pen, 0.15);
    let mult = (dbSk?.mult || 1.15) * (hasJade(defender, 'jade_budong') ? 1.4 : 1.0) * (getTeamCommander(defender.team) === 'p_lu' ? 1.15 : 1.0);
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
    await moveUnitSmooth(u, bestPath, true);
  } else {
    u.postMoveOnly = false;
  }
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
    if (danger >= effHp * 1.15 && u.lockHpTurns <= 0 && !u.fatalShield && u.invincibleTurns <= 0) {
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
    if (cb.needTarget && (!target || target.invincibleTurns > 0)) return -9999;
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
    if (target.invincibleTurns > 0) return -500;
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
    const soloFoes = isSoloHeroOnTeam(u) ? foes.filter(f => f.invincibleTurns <= 0 && manhattan(candR, candC, f.r, f.c) <= 3).length : 0;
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
    const nearFoes = foes.filter(f => f.invincibleTurns <= 0 && manhattan(candR, candC, f.r, f.c) <= 3);
    const soloB = isSoloHeroOnTeam(u) ? nearFoes.length * 55 : 0;
    return nearFoes.length > 0 ? (sc + nearFoes.reduce((s, f) => s + 64 * getAiTargetPriority(f), 0) + soloB) : -9999;
  }
  if (sk.type === 'detonate_debuffs') {
    const myDeb = countUnitDebuffs(u);
    const nearFoes = foes.filter(f => f.invincibleTurns <= 0 && manhattan(candR, candC, f.r, f.c) <= 4);
    const floorB = (myDeb === 0 || isSoloHeroOnTeam(u)) ? nearFoes.length * 36 : 0;
    return nearFoes.length > 0 ? (sc + myDeb * 58 + nearFoes.length * 46 + floorB) : -9999;
  }
  if (sk.type === 'ya_music_all' || sk.type === 'nanzi_assassinate') {
    const nearF = foes.filter(f => f.invincibleTurns <= 0 && manhattan(candR, candC, f.r, f.c) <= 3);
    if (!nearF.length) return -9999;
    let val = nearF.reduce((s, f) => s + 64 * getAiTargetPriority(f), 0) + taijiBonus;
    if (sk.type === 'ya_music_all') val += allies.filter(a => a.id !== u.id && manhattan(candR, candC, a.r, a.c) <= 3).length * 26;
    if (sk.type === 'nanzi_assassinate') val += nearF.filter(f => f.qi >= 3 && f.shield > 0).length * 40;
    return sc + val;
  }
  if (sk.type === 'harsh_tax_curse') {
    const hitF = foes.filter(f => f.invincibleTurns <= 0 && manhattan(tr, tc, f.r, f.c) <= 1);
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
      if (occ && occ.team === 'player' && occ.invincibleTurns <= 0) hits.push(occ);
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
    const hits = foes.filter(f => f.invincibleTurns <= 0 && Math.abs(f.r - tr) <= 1 && Math.abs(f.c - tc) <= 1);
    return hits.length > 0 ? (sc + hits.reduce((s, f) => s + 92 * getAiTargetPriority(f), 0) + taijiBonus) : -9999;
  }
  if (['charge_stun', 'bribe', 'sleep', 'infight', 'mark_vuln', 'stealth_charm', 'three_tigers', 'agu_five_hits'].includes(sk.type)) {
    if (!target || target.team !== 'player' || target.invincibleTurns > 0 || target.stealthTurns > 0) return -9999;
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
    while (actionLockBusy || gameState === STATE.ANIMATION_BUSY) {
      await sleep(70);
    }
    if (!isAiPvpBattle() || gameState === STATE.GAME_OVER || pvpState.activeTeam !== 'enemy') return;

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
      selectedUnitId = fb.id;
      doWait();
      return;
    }

    const u = bestPlan.unit;
    focusCameraOn(u.r, u.c);
    await sleep(180);
    if (bestPlan.path && bestPlan.path.length > 0) {
      await moveUnitSmooth(u, bestPlan.path, false);
    }
    if (bestPlan.mode === 'wait') {
      selectedUnitId = u.id;
      doWait();
    } else {
      if (bestPlan.mode === 'combo') activeComboDef = getAvailableCombo(u);
      await executePlayerAction(u, bestPlan.mode, bestPlan.tr, bestPlan.tc);
    }
  } catch (err) {
    console.error('AI PvP turn error:', err);
    const fb = getTeamActionableUnits('enemy')[0];
    if (fb) { selectedUnitId = fb.id; doWait(); }
    else await advancePvpTurnAfterAction(null);
  } finally {
    aiPvpThinking = false;
  }
}

function getEffectiveTurnLimit(st = activeStage) {
  if (!st || !st.primaryGoal || st.primaryGoal.type !== 'turn_limit') return null;
  return st.primaryGoal.maxTurns + battleTurnLimitBonus;
}

function playYinYangDivination(opts = {}) {
  const rollHex = Boolean(opts && opts.rollHex);
  return new Promise(resolve => {
    const hasTurnLim = Boolean(activeStage && activeStage.primaryGoal && activeStage.primaryGoal.type === 'turn_limit');
    const sLayer = document.getElementById('screenVfxLayer');
    if (!sLayer) {
      const fbSide = Math.random() < 0.5 ? 'yang' : 'yin';
      resolve(rollHex ? { side: fbSide, hexIdx: Math.floor(Math.random() * DATA_HEXAGRAMS.length) } : fbSide);
      return;
    }
    sLayer.querySelectorAll('.yinyang-div-overlay').forEach(el => el.remove());

    const div = document.createElement('div');
    div.className = 'yinyang-div-overlay';
    div.style.cursor = 'default';
    const isPvp = isPvpBattle();
    div.innerHTML = `
      <div style="font-family:var(--font-serif); font-size:0.84rem; color:#d4af6a; letter-spacing:3px;">${rollHex ? '杏壇演武・開局卜陰陽定天時' : (isPvp ? '杏壇演武・開局卜陰陽' : '開局卜陰陽・親手定先手')}</div>
      <div class="yinyang-coin idle" id="yyCoinEl" title="點擊擲卦"><div class="yinyang-coin-glyph" id="yyGlyphEl">☯</div></div>
      <div class="yinyang-div-title" id="yyTitleEl">${rollHex ? '請親手擲卦・卜陰陽定天時' : '請親手擲卦・卜陰陽'}</div>
      <div class="yinyang-div-sub" id="yySubEl">${isPvp
        ? `<strong style="color:#9dd4cc;">【陽象】</strong>甲方(南軍)先動第 1 隻・搶佔先機<br><strong style="color:#ffb3c4;">【陰象】</strong>乙方(北軍)先動第 1 隻・甲方握尾動權（純粹互補制）${rollHex ? '<br><span style="color:#ecd29b;">☯ 同時隨機卜出本場【開局八純卦】天時！</span>' : ''}`
        : `<strong style="color:#ecd29b;">【陽象】</strong>我方先攻，搶佔先機<br><strong style="color:#ffb3c4;">【陰象】</strong>敵軍先攻（獲<strong>前 2 回合減傷 30%</strong>${hasTurnLim ? ' ＋ <strong>回合上限 +1</strong>' : ''}）`
      }</div>
      <button class="btn primary yinyang-div-btn" id="yyActionBtn">${rollHex ? '☯ 擲卦定先手與天時' : '☯ 擲卦定先手'}</button>`;

    let phase = 'ready'; // 'ready' | 'spinning' | 'done'
    let finalResult = null;
    let finalHexIdx = null;
    let flipTimer = null;

    const coinEl = div.querySelector('#yyCoinEl');
    const glyphEl = div.querySelector('#yyGlyphEl');
    const titleEl = div.querySelector('#yyTitleEl');
    const subEl = div.querySelector('#yySubEl');
    const btnEl = div.querySelector('#yyActionBtn');

    const finish = () => {
      if (phase !== 'done') return;
      phase = 'closed';
      if (flipTimer) clearInterval(flipTimer);
      div.remove();
      resolve(rollHex ? { side: finalResult, hexIdx: finalHexIdx } : finalResult);
    };

    const triggerThrow = (e) => {
      if (e) e.stopPropagation();
      if (phase !== 'ready') return;
      phase = 'spinning';
      finalResult = Math.random() < 0.5 ? 'yang' : 'yin';
      finalHexIdx = rollHex ? Math.floor(Math.random() * DATA_HEXAGRAMS.length) : null;
      AudioManager.play('guqin');
      coinEl.className = 'yinyang-coin spinning';
      titleEl.textContent = rollHex ? '陰陽翻轉・八純卦將現…' : '陰陽翻轉・卦象將現…';
      btnEl.disabled = true;
      btnEl.textContent = '擲卦中…';

      let tick = 0;
      flipTimer = setInterval(() => {
        tick++;
        glyphEl.textContent = (tick % 2 === 0) ? '陽' : '陰';
        if (rollHex) {
          const previewH = DATA_HEXAGRAMS[tick % DATA_HEXAGRAMS.length];
          titleEl.textContent = `陰陽翻轉・天時【${previewH.name}】…`;
        }
      }, 85);

      setTimeout(() => {
        if (flipTimer) { clearInterval(flipTimer); flipTimer = null; }
        phase = 'done';
        const isYang = (finalResult === 'yang');
        AudioManager.play(isYang ? 'taiji' : 'bell');
        div.className = 'yinyang-div-overlay ' + finalResult;
        div.style.cursor = 'pointer';
        coinEl.className = 'yinyang-coin ' + finalResult;
        glyphEl.textContent = isYang ? '陽' : '陰';
        if (rollHex && finalHexIdx !== null) {
          hexIndex = finalHexIdx;
          awaitingOpeningDivination = false;
          applyHexagramTerrain();
          renderBattleTop();
          renderGrid();
        }
        if (isPvp) {
          const h = (rollHex && finalHexIdx !== null) ? DATA_HEXAGRAMS[finalHexIdx] : null;
          titleEl.textContent = isYang ? '卜得【陽象】・甲方先動！' : '卜得【陰象】・乙方先動！';
          const orderTxt = isYang
            ? '甲方(南軍)搶先動第 1 隻；乙方(北軍)握有大回合尾動權！'
            : '乙方(北軍)搶先動第 1 隻；甲方(南軍)握有大回合尾動權！';
          const hexBox = h
            ? `<div style="margin-top:8px; padding:6px 10px; border-radius:6px; background:rgba(28,22,14,0.92); border:1px solid #d4af6a;"><div style="color:#ffd98a; font-weight:900; font-size:0.86rem;">☯ 開局天時：【${h.name}】</div><div style="color:#d6cebf; font-size:0.74rem; margin-top:2px;">${h.desc}</div></div>`
            : '';
          subEl.innerHTML = orderTxt + hexBox;
          btnEl.disabled = false;
          btnEl.className = 'btn ' + (isYang ? 'gold' : 'primary') + ' yinyang-div-btn';
          btnEl.textContent = '⚔ 開始演武';
        } else {
          titleEl.textContent = isYang ? '卜得【陽象】・我方先攻！' : '卜得【陰象】・敵軍先攻！';
          subEl.innerHTML = isYang
            ? '乾陽啟泰，孔門弟子搶佔先機！'
            : `後發制人補償：<strong>前 2 回合全軍減傷 30%</strong>${hasTurnLim ? ' ＋ <strong>回合上限 +1</strong>' : ''}`;
          btnEl.disabled = false;
          btnEl.className = 'btn ' + (isYang ? 'gold' : 'primary') + ' yinyang-div-btn';
          btnEl.textContent = isYang ? '⚔ 搶先出擊' : '🛡 迎敵開戰';
        }
      }, 650);
    };

    coinEl.onclick = triggerThrow;
    btnEl.onclick = (e) => {
      e.stopPropagation();
      if (phase === 'ready') triggerThrow(e);
      else if (phase === 'done') finish();
    };
    div.addEventListener('pointerdown', e => e.stopPropagation());
    div.onclick = () => {
      if (phase === 'done') finish();
    };

    sLayer.appendChild(div);
  });
}

function resetBattleGoalState() {
  battleGoalState = {
    tileReached: false, allyDied: false, taijiCount: 0,
    firstKillChecked: false, firstKillSuccess: false,
    kongHpViolated: false, comboUses: 0, failedReason: null,
    clearedWaitTileNotified: false
  };
}

function updateGoalProgress() {
  const goal = activeStage && activeStage.primaryGoal;
  if (!goal) return;
  if (goal.type === 'reach_tile' && !battleGoalState.tileReached) {
    const reached = units.some(u => u.team === 'player' && u.hp > 0 && !u.isTower && u.r === goal.r && u.c === goal.c);
    if (reached) {
      battleGoalState.tileReached = true;
      AudioManager.play('taiji');
      spawnFloatText(goal.r, goal.c, `✓ 抵達${goal.tileName}！`, 'taiji');
      addLog(`✓ 【${goal.title}】達成：已抵達${goal.tileName}！`, 'taiji');
    }
  } else if (goal.type === 'kong_hp_min' && !battleGoalState.kongHpViolated) {
    const kong = units.find(u => u.id === 'p_kong');
    if (kong && (kong.hp <= 0 || (kong.hp / kong.maxHp) < (goal.minPct / 100))) {
      battleGoalState.kongHpViolated = true;
      if (!battleGoalState.failedReason) {
        battleGoalState.failedReason = `【${goal.title}】失敗：孔子血量跌破 ${goal.minPct}%（${Math.max(0, kong.hp)}/${kong.maxHp}）！`;
      }
    }
  }
}

function onUnitKilledForGoals(victim) {
  const goal = activeStage && activeStage.primaryGoal;
  if (!goal || !victim) return;
  if (victim.team === 'player' && !victim.isTower && saveData.roster[victim.id]) {
    battleGoalState.allyDied = true;
    if (goal.type === 'no_death' && !battleGoalState.failedReason) {
      battleGoalState.failedReason = `【${goal.title}】失敗：${victim.name} 陣亡！`;
    } else if (goal.type === 'kong_hp_min' && victim.id === 'p_kong' && !battleGoalState.failedReason) {
      battleGoalState.kongHpViolated = true;
      battleGoalState.failedReason = `【${goal.title}】失敗：孔子陣亡！`;
    }
  } else if (victim.team === 'enemy') {
    if (goal.type === 'first_kill' && !battleGoalState.firstKillChecked) {
      battleGoalState.firstKillChecked = true;
      if (victim.name === goal.targetName) {
        battleGoalState.firstKillSuccess = true;
        spawnFloatText(victim.r, victim.c, '✓ 首殺達標！', 'taiji');
        addLog(`✓ 【${goal.title}】達成：首殺斬首【${victim.name}】！`, 'taiji');
      } else if (!battleGoalState.failedReason) {
        battleGoalState.failedReason = `【${goal.title}】失敗：首殺擊破了【${victim.name}】，未先斬首【${goal.targetName}】！`;
      }
    }
  }
}

function getPrimaryGoalStatusView() {
  const goal = activeStage && activeStage.primaryGoal;
  if (!goal) return null;
  if (goal.type === 'reach_tile') {
    return battleGoalState.tileReached
      ? { cls: 'done', text: `☑ ${goal.title}：已抵${goal.tileName}` }
      : { cls: '', text: `☐ ${goal.title}：抵${goal.tileName}` };
  }
  if (goal.type === 'no_death') {
    return battleGoalState.allyDied
      ? { cls: 'warn', text: `✕ ${goal.title}：已有陣亡` }
      : { cls: 'done', text: `☑ ${goal.title}：無人陣亡` };
  }
  if (goal.type === 'turn_limit') {
    const effMax = getEffectiveTurnLimit();
    const left = Math.max(0, effMax - turnNumber + 1);
    return { cls: left <= 1 ? 'warn' : '', text: `☐ ${goal.title}：T${turnNumber}/${effMax}${battleTurnLimitBonus ? '(後攻+1)' : ''}` };
  }
  if (goal.type === 'taiji_count') {
    const ok = battleGoalState.taijiCount >= goal.targetCount;
    return { cls: ok ? 'done' : '', text: `${ok ? '☑' : '☐'} ${goal.title}：太極 ${battleGoalState.taijiCount}/${goal.targetCount}` };
  }
  if (goal.type === 'first_kill') {
    if (battleGoalState.firstKillSuccess) return { cls: 'done', text: `☑ ${goal.title}：已斬首${goal.targetName}` };
    if (battleGoalState.firstKillChecked) return { cls: 'warn', text: `✕ ${goal.title}：首殺失敗` };
    return { cls: '', text: `☐ ${goal.title}：首殺${goal.targetName}` };
  }
  if (goal.type === 'kong_hp_min') {
    const kong = units.find(u => u.id === 'p_kong');
    const pct = kong ? Math.max(0, Math.round((kong.hp / kong.maxHp) * 100)) : 0;
    const warn = pct < goal.minPct + 15;
    return { cls: warn ? 'warn' : 'done', text: `${pct >= goal.minPct ? '☑' : '✕'} ${goal.title}：孔子${pct}% (≥${goal.minPct}%)` };
  }
  if (goal.type === 'finish_hex') {
    const curOk = goal.hexIds.includes(getHex().id);
    return { cls: curOk ? 'done' : '', text: `${curOk ? '☑' : '☐'} ${goal.title}：${goal.hexNames}收尾` };
  }
  if (goal.type === 'max_combo') {
    const over = battleGoalState.comboUses > goal.maxUses;
    const atCap = battleGoalState.comboUses >= goal.maxUses;
    return { cls: (over || atCap) ? 'warn' : 'done', text: `${over ? '✕' : '☑'} ${goal.title}：合體 ${battleGoalState.comboUses}/${goal.maxUses}` };
  }
  return null;
}

function showBattleGoalDialog() {
  if (isPvpBattle()) {
    const p1A = units.filter(u => u.team === 'player' && u.hp > 0 && !u.isTower && !u.isSummon && PVP_ALTAR_SET.has(keyOf(u.r, u.c))).length;
    const p2A = units.filter(u => u.team === 'enemy' && u.hp > 0 && !u.isTower && !u.isSummon && PVP_ALTAR_SET.has(keyOf(u.r, u.c))).length;
    showInkDialog({
      seal: '武',
      sealTone: 'info',
      title: '⚔ 杏壇演武・5v5 公平對戰規則',
      bodyHtml: `
        <div style="background:#141311; border:1px solid #6e5938; border-radius:6px; padding:8px 10px; margin-bottom:6px;">
          <div style="color:#ecd29b; font-weight:900;">① 杏壇積分（T2 起計分・先滿 3 分勝）</div>
          <div><strong>第 1 大回合為佈陣期不計分</strong>；自第 2 大回合起，每大回合結束時中央【杏壇十字 5 格】內存活武將較多者 <strong>+1 分</strong>（召喚物與箭塔不計）。</div>
          <div style="margin-top:4px; color:#8ec9c2;">目前積分：<strong>甲方 ${pvpState.scores.player}/3 ： ${pvpState.scores.enemy}/3 乙方</strong>（壇內 甲${p1A}:乙${p2A}）</div>
        </div>
        <div style="background:#141311; border:1px solid #4b5563; border-radius:6px; padding:8px 10px; margin-bottom:6px;">
          <div style="color:#eae3d5; font-weight:900;">② 全滅對手 ｜ 純粹互補制</div>
          <div>每大回合由【${getPvpTeamLabel(pvpState.firstTeam)}】先動第 1 隻，雙方 1 隻 1 隻交替行動；各自軍資金：甲 ${pvpState.gold.player}兩 / 乙 ${pvpState.gold.enemy}兩。</div>
        </div>
        <div style="background:#181410; border:1px solid #8c6d3b; border-radius:6px; padding:8px 10px; font-size:0.74rem;">
          <div style="color:#ecd29b; font-weight:900; margin-bottom:3px;">③ 雙方主帥光環（v2.4 完全公平制）</div>
          <div>🔵 甲方主帥【${DATA_UNITS[pvpState.commanders.player]?.name}・${DATA_COMMANDER_AURAS[pvpState.commanders.player]?.name}】：${DATA_COMMANDER_AURAS[pvpState.commanders.player]?.desc}${pvpState.qibingLevel.player ? ` <strong style="color:#79c997;">[奇兵Lv.${pvpState.qibingLevel.player}]</strong>` : ''}</div>
          <div style="margin-top:3px;">🔴 乙方主帥【${DATA_UNITS[pvpState.commanders.enemy]?.name}・${DATA_COMMANDER_AURAS[pvpState.commanders.enemy]?.name}】：${DATA_COMMANDER_AURAS[pvpState.commanders.enemy]?.desc}${pvpState.qibingLevel.enemy ? ` <strong style="color:#79c997;">[奇兵Lv.${pvpState.qibingLevel.enemy}]</strong>` : ''}</div>
          <div style="margin-top:4px; color:#8ec9c2;">★ 演武防禦規則：克己防禦減傷 45%(仲弓帥55%)＋免控＋1戰意(每回合限1次)｜每10防降5%暴傷/真傷｜未動首擊-20%｜固窮底線：普攻/絕招最多扣55%血、大絕最多扣75%血。</div>
        </div>`,
      actions: [{ label: '繼續演武', cls: 'primary' }]
    });
    return;
  }
  const goal = activeStage && activeStage.primaryGoal;
  if (!goal) return;
  const eAlive = units.filter(u => u.team === 'enemy' && u.hp > 0).length;
  const stView = getPrimaryGoalStatusView();
  showInkDialog({
    seal: '令',
    sealTone: 'info',
    title: `${activeStage.cityLabel}・強制雙重勝利條件`,
    bodyHtml: `
      <div style="margin-bottom:6px; color:#bdb5a6;">以下兩項條件<strong>缺一不可</strong>，任一違規將立即判敗：</div>
      <div style="background:#141311; border:1px solid #6e5938; border-radius:6px; padding:8px 10px; margin-bottom:6px;">
        <div style="color:#ecd29b; font-weight:900;">① 【${goal.title}】</div>
        <div>${goal.desc}${goal.type === 'turn_limit' && battleTurnLimitBonus ? ` <strong style="color:#79c997;">（後攻補償：有效上限 ${getEffectiveTurnLimit()} 回合）</strong>` : ''}</div>
        <div style="margin-top:4px; font-size:0.74rem; color:#8ec9c2;">目前狀態：${stView ? stView.text : ''}</div>
      </div>
      <div style="background:#141311; border:1px solid #4b5563; border-radius:6px; padding:8px 10px;">
        <div style="color:#eae3d5; font-weight:900;">② 【敵軍全滅】</div>
        <div>擊破戰場上所有敵軍（目前剩餘 <strong>${eAlive}</strong> 名${hasPendingReinforcements() ? ` ＋ <strong style="color:#f0a45d;">未現身伏兵 ${getPendingReinforcementCount()} 名（剩 ${getPendingReinforcementWaveCount()} 波）</strong>` : ''}）。</div>
      </div>`,
    actions: [{ label: '明白了', cls: 'primary' }]
  });
}

const sleep = ms => new Promise(r => setTimeout(r, ms));
const keyOf = (r, c) => `${r},${c}`;
const manhattan = (r1, c1, r2, c2) => Math.abs(r1 - r2) + Math.abs(c1 - c2);
const getHex = () => DATA_HEXAGRAMS[hexIndex];
const getUnitAt = (r, c) => units.find(u => u.hp > 0 && u.r === r && u.c === c) || null;
const getUnitById = id => units.find(u => u.id === id && u.hp > 0) || null;

window.addEventListener('keydown', e => {
  if (e.key === 'Escape' && currentScene === 'battle' && gameState === STATE.PLAYER_TURN) {
    if (pendingAction) { cancelPendingAction(); }
    else if (actionMode !== 'move') { actionMode = 'move'; targetableTiles.clear(); showCmdPopover = false; renderAll(); }
    else if (pendingMove) undoPendingMove();
    else if (showCmdPopover) { showCmdPopover = false; renderAll(); }
  }
});
function onBoardRightClick(e) {
  e.preventDefault();
  if (currentScene !== 'battle' || gameState !== STATE.PLAYER_TURN) return;
  if (pendingAction) { cancelPendingAction(); return; }
  if (actionMode !== 'move') {
    actionMode = 'move'; targetableTiles.clear();
    const u = getUnitById(selectedUnitId);
    if (u && u.team==='player' && !u.acted && u.ap>0) {
      if (!u.moved) reachableTiles = computeReachable(u);
      else showCmdPopover = true;
    }
    renderAll();
  } else if (pendingMove) undoPendingMove();
  else if (showCmdPopover) { showCmdPopover = false; renderAll(); }
}
function undoPendingMove() {
  if (gameState !== STATE.PLAYER_TURN || !pendingMove) return;
  const u = getUnitById(pendingMove.unitId);
  if (!u) { pendingMove = null; showCmdPopover = false; pendingAction = null; renderAll(); return; }
  u.r = pendingMove.origR; u.c = pendingMove.origC; u.facingLeft = pendingMove.origFacingLeft;
  const origVp = toViewPos(u.r, u.c);
  u.visX = origVp.c * TILE_PX; u.visY = origVp.r * TILE_PX; unitCanvasDirty = true;
  if (pendingMove.pickedSeals && pendingMove.pickedSeals.length > 0) {
    pendingMove.pickedSeals.forEach(s => { if (!getHexSealAt(s.r, s.c)) hexSeals.push(s); });
    if (pendingMove.preSealUnitSnap) Object.assign(u, pendingMove.preSealUnitSnap);
    if (pendingMove.preSealAllyHps) {
      pendingMove.preSealAllyHps.forEach(rec => {
        const au = units.find(x => x.id === rec.id);
        if (au && au.hp > 0) au.hp = rec.hp;
      });
    }
    if (pendingMove.preSealGold !== undefined) {
      if (isPvpBattle()) pvpState.gold[u.team] = pendingMove.preSealGold;
      else { saveData.gold = pendingMove.preSealGold; persistSave(); }
    }
    renderHexSeals();
  }
  u.moved = false; u.moveDistThisTurn = 0; u.ap = pendingMove.prevAp; pendingMove = null;
  pendingAction = null; showCmdPopover = false;
  selectedUnitId = u.id; actionMode = 'move'; targetableTiles.clear(); reachableTiles = computeReachable(u);
  AudioManager.play('undo'); spawnFloatText(u.r, u.c, '↩ 悔步歸位', 'info');
  addLog(`${u.name} 取消移動，退回原位。`, 'player');
  focusCameraOn(u.r, u.c);
  renderAll();
}

let animLoopRunning = false, lastFrameTs = 0, hitstopUntil = 0;
function startAnimLoop() { if (!animLoopRunning) { animLoopRunning = true; requestAnimationFrame(tickAnimations); } }
function tickAnimations(ts) {
  if (!lastFrameTs) lastFrameTs = ts;
  const dt = Math.min(0.05, (ts - lastFrameTs) / 1000); lastFrameTs = ts;
  if (currentScene === 'battle') {
    const moveLerp = 1 - Math.exp(-22 * dt);
    const notFrozen = ts >= hitstopUntil;
    for (let i = 0; i < units.length; i++) {
      const u = units[i];
      // 平滑同步精靈圖在統一畫布上的位移
      const vpos = toViewPos(u.r, u.c);
      const tx = vpos.c * TILE_PX, ty = vpos.r * TILE_PX;
      if (u.visX === undefined) { u.visX = tx; u.visY = ty; }
      const dx = tx - u.visX, dy = ty - u.visY;
      if (Math.abs(dx) > 0.4 || Math.abs(dy) > 0.4) {
        u.visX += dx * moveLerp;
        u.visY += dy * moveLerp;
        unitCanvasDirty = true;
      } else if (u.visX !== tx || u.visY !== ty) {
        u.visX = tx; u.visY = ty;
        unitCanvasDirty = true;
      }
      if (u.hitFlashUntil > ts || u.shakeUntil > ts) {
        unitCanvasDirty = true;
      } else if ((u.hitFlashUntil > 0 && u.hitFlashUntil <= ts) || (u.shakeUntil > 0 && u.shakeUntil <= ts)) {
        u.hitFlashUntil = 0; u.shakeUntil = 0;
        unitCanvasDirty = true;
      }

      if (!notFrozen) continue;
      if (u.hp <= 0) {
        if (u.animState !== 'die') continue;
        const defDie = ANIM_DEFS.die;
        if ((u.animFrame || 0) >= defDie.count - 1) continue;
      }
      const def = ANIM_DEFS[u.animState] || ANIM_DEFS.idle;
      u.animTimer = (u.animTimer || 0) + dt;
      if (u.animTimer >= 1 / def.fps) {
        u.animTimer -= 1 / def.fps; u.animFrame = (u.animFrame || 0) + 1;
        if (u.animFrame >= def.count) {
          if (def.loop) u.animFrame = 0;
          else { u.animState = (u.hp <= 0) ? 'die' : 'idle'; u.animFrame = (u.hp <= 0) ? def.count - 1 : 0; }
        }
        updateUnitVisualFrame(u);
      }
    }
    if (unitCanvasDirty) renderUnitCanvas(ts);
    VfxEngine.updateAndRender(dt);
  }
  tickCameraMotion();
  requestAnimationFrame(tickAnimations);
}
function playAnimWithHitSync(unit, stateName, onHitCallback) {
  return new Promise(resolve => {
    const def = ANIM_DEFS[stateName] || ANIM_DEFS.attack;
    unit.animState = stateName; unit.animFrame = 0; unit.animTimer = 0; updateUnitVisualFrame(unit);
    const hitIdx = def.hitOffset !== undefined ? def.hitOffset : 2, frameMs = 1000 / def.fps;
    setTimeout(async () => {
      try {
        if (onHitCallback) await onHitCallback();
      } catch (err) {
        console.error('Anim callback error:', err);
        addLog(`⚠ 招式演出異常已自動恢復：${err?.message || err}`, 'enemy');
      } finally {
        setTimeout(() => {
          if (unit && unit.hp > 0) { unit.animState = 'idle'; unit.animFrame = 0; updateUnitVisualFrame(unit); }
          resolve();
        }, Math.max(80, (def.count - hitIdx) * frameMs));
      }
    }, hitIdx * frameMs);
  });
}
function triggerHitstop(ms = 60) { hitstopUntil = performance.now() + ms; }
function isEcoVfx() {
  return Boolean(saveData && saveData.vfxQuality === 'eco');
}
function syncVfxQualityBtn() {
  const b = document.getElementById('btnVfxQuality');
  if (b) b.textContent = isEcoVfx() ? '⚡ 特效：省電' : '⚡ 特效：標準';
}
function toggleVfxQuality() {
  saveData.vfxQuality = isEcoVfx() ? 'high' : 'eco';
  persistSave();
  syncVfxQualityBtn();
}
function triggerCameraShake(px = 4, ms = 200, dirX = 0, dirY = 0) {
  const wrap = document.getElementById('boardWrapper');
  if (!wrap) return;
  const start = performance.now();
  const hasDir = (dirX !== 0 || dirY !== 0);
  function step(now) {
    const el = now - start;
    if (el < ms) {
      const decay = 1 - el / ms;
      const ox = hasDir ? (dirX * px * decay * Math.cos(el * 0.06) + (Math.random() - 0.5) * px * 0.5 * decay) : ((Math.random() * 2 - 1) * px * decay);
      const oy = hasDir ? (dirY * px * decay * Math.cos(el * 0.06) + (Math.random() - 0.5) * px * 0.5 * decay) : ((Math.random() * 2 - 1) * px * decay);
      wrap.style.transform = `translate3d(${ox.toFixed(1)}px,${oy.toFixed(1)}px,0)`;
      requestAnimationFrame(step);
    } else {
      wrap.style.transform = '';
    }
  }
  requestAnimationFrame(step);
}
// ---- v1.3 60fps 獨立水墨粒子與筆觸特效引擎 ----
const VfxEngine = {
  effects: [],
  particles: [],
  remnants: [],
  hasDrawn: false,

  tileCenter(r, c) {
    const vp = toViewPos(r, c);
    return { x: vp.c * TILE_PX + TILE_PX / 2, y: vp.r * TILE_PX + TILE_PX / 2 };
  },

  clear() {
    for (let i = 0; i < this.effects.length; i++) {
      if (this.effects[i].onArrive) {
        try { this.effects[i].onArrive(); } catch (e) {}
      }
    }
    this.effects = [];
    this.particles = [];
    this.remnants = [];
    const cvs = document.getElementById('vfxCanvas');
    if (cvs) cvs.getContext('2d').clearRect(0, 0, cvs.width, cvs.height);
    this.hasDrawn = false;
  },

  spawnGroundScar(r, c, kind = 'crack', color = '#d4af6a', dur = 1.25) {
    if (isEcoVfx()) return;
    const p = this.tileCenter(r, c);
    if (this.remnants.length >= 12) this.remnants.shift();
    this.remnants.push({ x: p.x, y: p.y, kind, color, t: 0, dur, seed: Math.random() * 6.28 });
  },

  spawnInkGlyph(r, c, ch, color = '#ecd29b', dur = 0.72) {
    const p = this.tileCenter(r, c);
    this.effects.push({ type: 'inkGlyph', x: p.x, y: p.y, ch, color, t: 0, dur });
  },

  spawnBambooSlip(r, c, color = '#ecd29b') {
    const p = this.tileCenter(r, c);
    this.effects.push({ type: 'bambooSlip', x: p.x, y: p.y, color, t: 0, dur: 0.45 });
  },

  addParticles(x, y, count, opts = {}) {
    const eco = isEcoVfx();
    const maxCap = eco ? 24 : 50;
    const actualCount = eco ? Math.max(2, Math.ceil(count * 0.45)) : count;
    if (this.particles.length + actualCount > maxCap) {
      this.particles.splice(0, Math.min(this.particles.length, (this.particles.length + actualCount) - maxCap));
    }
    count = actualCount;
    const colors = opts.colors || ['#0e0f10', '#d4af6a', '#c83e37', '#eae3d5'];
    const baseAngle = opts.baseAngle !== undefined ? opts.baseAngle : null;
    const spread = opts.spread || Math.PI * 2;
    const speedMin = opts.speedMin || 70;
    const speedMax = opts.speedMax || 260;
    const sizeMin = opts.sizeMin || 3;
    const sizeMax = opts.sizeMax || 8;
    const life = opts.life || 0.38;
    const gravity = opts.gravity || 0;
    const shape = opts.shape || 'dot'; // 'dot' | 'petal' | 'shard'
    for (let i = 0; i < count; i++) {
      const ang = baseAngle !== null
        ? (baseAngle + (Math.random() - 0.5) * spread)
        : (Math.random() * Math.PI * 2);
      const spd = speedMin + Math.random() * (speedMax - speedMin);
      this.particles.push({
        x: x + (Math.random() - 0.5) * 16,
        y: y + (Math.random() - 0.5) * 16,
        vx: Math.cos(ang) * spd,
        vy: Math.sin(ang) * spd + (opts.vyBias || 0),
        size: sizeMin + Math.random() * (sizeMax - sizeMin),
        color: colors[Math.floor(Math.random() * colors.length)],
        t: 0,
        dur: life * (0.75 + Math.random() * 0.5),
        gravity,
        shape,
        rot: Math.random() * Math.PI * 2,
        vrot: (Math.random() - 0.5) * 8
      });
    }
  },

  spawnSlash(r, c, angle = 0, color = '#ecd29b', isUlt = false) {
    const p = this.tileCenter(r, c);
    this.effects.push({
      type: 'slash', x: p.x, y: p.y, angle, color,
      radius: isUlt ? 96 : 64, t: 0, dur: isUlt ? 0.34 : 0.26
    });
    this.addParticles(p.x, p.y, isUlt ? 18 : 11, {
      baseAngle: angle, spread: 1.5,
      colors: ['#0c0d0e', '#1f1d1a', color, '#eae3d5'],
      speedMin: 90, speedMax: isUlt ? 340 : 240, life: 0.36
    });
  },

  spawnPierce(r1, c1, r2, c2, color = '#f0a45d') {
    const p1 = this.tileCenter(r1, c1), p2 = this.tileCenter(r2, c2);
    const angle = Math.atan2(p2.y - p1.y, p2.x - p1.x);
    this.effects.push({
      type: 'pierce', x1: p1.x, y1: p1.y, x2: p2.x, y2: p2.y,
      angle, color, t: 0, dur: 0.28
    });
    this.addParticles(p2.x, p2.y, 14, {
      baseAngle: angle, spread: 0.9,
      colors: ['#0c0d0e', color, '#fff5dc', '#c83e37'],
      speedMin: 120, speedMax: 320, life: 0.34
    });
  },

  fireProjectile(r1, c1, r2, c2, style = 'arrow', color = '#ecd29b') {
    return new Promise(resolve => {
      const p1 = this.tileCenter(r1, c1), p2 = this.tileCenter(r2, c2);
      const dist = Math.hypot(p2.x - p1.x, p2.y - p1.y);
      const dur = Math.max(0.14, Math.min(0.26, dist / 1700));
      let settled = false;
      const done = () => {
        if (settled) return;
        settled = true;
        if (style === 'arrow') {
          this.spawnSlash(r2, c2, Math.atan2(p2.y - p1.y, p2.x - p1.x), color, false);
        } else {
          this.spawnRipple(r2, c2, color, 2, false);
        }
        resolve();
      };
      this.effects.push({
        type: 'projectile', style, color,
        x1: p1.x, y1: p1.y, x2: p2.x, y2: p2.y,
        angle: Math.atan2(p2.y - p1.y, p2.x - p1.x),
        t: 0, dur, onArrive: done
      });
      // 手機背景切換或掉幀雙重逾時保底，絕不卡死非同步管線
      setTimeout(done, Math.round(dur * 1000) + 180);
    });
  },

  spawnRipple(r, c, color = '#ecd29b', rings = 3, isPetals = false) {
    const p = this.tileCenter(r, c);
    this.effects.push({
      type: 'ripple', x: p.x, y: p.y, color, rings,
      maxR: 86, t: 0, dur: 0.44
    });
    this.addParticles(p.x, p.y, isPetals ? 16 : 10, {
      colors: isPetals ? ['#c83e37', '#e0827c', '#ecd29b', '#1a1212'] : ['#0c0d0e', color, '#eae3d5'],
      speedMin: 45, speedMax: 165, life: 0.48,
      shape: isPetals ? 'petal' : 'dot', vyBias: isPetals ? -25 : 0
    });
  },

  spawnClaw(r, c, color = '#c83e37') {
    const p = this.tileCenter(r, c);
    this.effects.push({ type: 'claw', x: p.x, y: p.y, color, t: 0, dur: 0.34 });
    this.addParticles(p.x, p.y, 14, {
      colors: ['#0c0d0e', color, '#7e22ce', '#ecd29b'],
      speedMin: 80, speedMax: 240, life: 0.4
    });
  },

  spawnDomain(r, c, color = '#79c997', radiusTiles = 1.6, rising = true) {
    const p = this.tileCenter(r, c);
    this.effects.push({
      type: 'domain', x: p.x, y: p.y, color,
      maxR: radiusTiles * TILE_PX, t: 0, dur: 0.62
    });
    this.addParticles(p.x, p.y, 18, {
      colors: [color, '#ecd29b', '#eae3d5'],
      speedMin: 30, speedMax: 130, life: 0.56,
      vyBias: rising ? -90 : 0, shape: color === '#8ec9c2' ? 'shard' : 'dot'
    });
  },

  spawnTaiji(r, c) {
    const p = this.tileCenter(r, c);
    this.effects.push({ type: 'taiji', x: p.x, y: p.y, t: 0, dur: 0.68 });
    this.addParticles(p.x, p.y, 24, {
      colors: ['#0b0c0d', '#f5efe2', '#ecd29b', '#d4af6a'],
      speedMin: 90, speedMax: 290, life: 0.55
    });
  },

  spawnHitSparks(r, c, isCrit = false) {
    const p = this.tileCenter(r, c);
    this.addParticles(p.x, p.y, isCrit ? 16 : 8, {
      colors: isCrit ? ['#0c0d0e', '#f0a45d', '#ecd29b', '#c83e37'] : ['#0c0d0e', '#c83e37', '#eae3d5'],
      speedMin: 70, speedMax: isCrit ? 310 : 190,
      sizeMin: isCrit ? 4 : 3, sizeMax: isCrit ? 9 : 6, life: 0.34
    });
  },

  spawnBeam(r1, c1, r2, c2, color = '#ecd29b', width = 46) {
    const p1 = this.tileCenter(r1, c1), p2 = this.tileCenter(r2, c2);
    const angle = Math.atan2(p2.y - p1.y, p2.x - p1.x);
    this.effects.push({
      type: 'beam', x1: p1.x, y1: p1.y, x2: p2.x, y2: p2.y,
      angle, color, width, t: 0, dur: 0.52
    });
    const steps = Math.max(2, Math.round(Math.hypot(r2 - r1, c2 - c1)));
    for (let s = 1; s <= steps; s++) {
      const mx = p1.x + (p2.x - p1.x) * (s / steps);
      const my = p1.y + (p2.y - p1.y) * (s / steps);
      this.addParticles(mx, my, 8, {
        colors: ['#0c0d0e', color, '#fff9ec', '#c83e37'],
        speedMin: 80, speedMax: 260, life: 0.42
      });
    }
  },

  spawnSkyPillar(r, c, color = '#ecd29b', isThunder = false) {
    const p = this.tileCenter(r, c);
    this.effects.push({
      type: 'skyPillar', x: p.x, y: p.y, color, isThunder, t: 0, dur: 0.48
    });
    this.effects.push({
      type: 'ripple', x: p.x, y: p.y, color, rings: 3, maxR: 112, t: 0, dur: 0.44
    });
    this.addParticles(p.x, p.y, 20, {
      colors: isThunder ? ['#0b0c0d', '#c83e37', '#ecd29b', '#fff9ec'] : ['#0b0c0d', color, '#fff9ec', '#d4af6a'],
      speedMin: 90, speedMax: 320, sizeMin: 3, sizeMax: 9, life: 0.44, vyBias: -40
    });
  },

  spawnCrossSlash(r, c, color = '#e0827c', isPetals = true) {
    const p = this.tileCenter(r, c);
    this.effects.push({
      type: 'crossSlash', x: p.x, y: p.y, color, t: 0, dur: 0.36
    });
    this.addParticles(p.x, p.y, 18, {
      colors: isPetals ? ['#c83e37', '#e0827c', '#ecd29b', '#120e0e'] : ['#0b0c0d', color, '#fff9ec'],
      speedMin: 70, speedMax: 250, life: 0.48,
      shape: isPetals ? 'petal' : 'dot', vyBias: -25
    });
  },

  spawnArrowRain(r, c, count = 32, color = '#8ec9c2') {
    const center = this.tileCenter(r, c);
    for (let i = 0; i < count; i++) {
      const tx = center.x + (Math.random() - 0.5) * TILE_PX * 4.2;
      const ty = center.y + (Math.random() - 0.5) * TILE_PX * 4.2;
      const delay = Math.random() * 0.28;
      this.effects.push({
        type: 'rainArrow',
        x1: tx - 210, y1: ty - 340,
        x2: tx, y2: ty,
        color: i % 3 === 0 ? '#ecd29b' : color,
        t: -delay, dur: 0.18
      });
    }
  },

  spawnDashTrail(r1, c1, r2, c2, color = '#8ec9c2') {
    const p1 = this.tileCenter(r1, c1), p2 = this.tileCenter(r2, c2);
    this.effects.push({
      type: 'dashTrail', x1: p1.x, y1: p1.y, x2: p2.x, y2: p2.y,
      color, t: 0, dur: 0.34
    });
    this.addParticles(p2.x, p2.y, 12, {
      colors: ['#0c0d0e', color, '#fff9ec'],
      speedMin: 70, speedMax: 220, life: 0.34
    });
  },

  spawnDebris(r, c) {
    const p = this.tileCenter(r, c);
    this.addParticles(p.x, p.y, 18, {
      colors: ['#2b2925', '#4a4439', '#0e0f10', '#d4af6a', '#c83e37'],
      speedMin: 90, speedMax: 300, sizeMin: 5, sizeMax: 11,
      life: 0.52, gravity: 420, vyBias: -130, shape: 'shard'
    });
  },

  spawnCurseChain(r1, c1, r2, c2, color = '#9370a8') {
    const p1 = this.tileCenter(r1, c1), p2 = this.tileCenter(r2, c2);
    this.effects.push({
      type: 'dashTrail', x1: p1.x, y1: p1.y, x2: p2.x, y2: p2.y,
      color, t: 0, dur: 0.42
    });
    this.spawnRipple(r2, c2, color, 3, false);
  },

  updateAndRender(dt) {
    const cvs = document.getElementById('vfxCanvas');
    if (!cvs) return;
    if (this.effects.length === 0 && this.particles.length === 0 && this.remnants.length === 0) {
      if (this.hasDrawn) {
        cvs.getContext('2d').clearRect(0, 0, cvs.width, cvs.height);
        this.hasDrawn = false;
      }
      return;
    }
    const ctx = cvs.getContext('2d');
    ctx.clearRect(0, 0, cvs.width, cvs.height);
    this.hasDrawn = true;
    ctx.save();
    ctx.scale(0.5, 0.5);

    // 0. 繪製地面餘韻（焦墨裂痕、八卦殘陣、血爪焦印，1.2 秒淡去）
    for (let i = this.remnants.length - 1; i >= 0; i--) {
      const rm = this.remnants[i];
      rm.t += dt;
      if (rm.t >= rm.dur) { this.remnants.splice(i, 1); continue; }
      const alpha = Math.max(0, 1 - Math.pow(rm.t / rm.dur, 1.6));
      ctx.save();
      ctx.translate(rm.x, rm.y);
      ctx.globalAlpha = alpha * 0.72;
      if (rm.kind === 'crack') {
        ctx.strokeStyle = '#070708'; ctx.lineWidth = 7; ctx.lineCap = 'round';
        for (let k = 0; k < 6; k++) {
          const a = rm.seed + k * 1.05;
          ctx.beginPath(); ctx.moveTo(0, 0);
          ctx.lineTo(Math.cos(a) * 26, Math.sin(a) * 26);
          ctx.lineTo(Math.cos(a + 0.18) * 56, Math.sin(a + 0.18) * 56);
          ctx.stroke();
        }
        ctx.strokeStyle = rm.color; ctx.lineWidth = 2.4;
        for (let k = 0; k < 6; k++) {
          const a = rm.seed + k * 1.05;
          ctx.beginPath(); ctx.moveTo(0, 0);
          ctx.lineTo(Math.cos(a) * 24, Math.sin(a) * 24);
          ctx.lineTo(Math.cos(a + 0.18) * 50, Math.sin(a + 0.18) * 50);
          ctx.stroke();
        }
      } else if (rm.kind === 'bagua') {
        ctx.rotate(rm.t * 0.45);
        ctx.strokeStyle = rm.color; ctx.lineWidth = 3;
        ctx.beginPath(); ctx.arc(0, 0, 54, 0, Math.PI * 2); ctx.stroke();
        ctx.setLineDash([10, 8]);
        ctx.beginPath(); ctx.arc(0, 0, 38, 0, Math.PI * 2); ctx.stroke();
        ctx.setLineDash([]);
      }
      ctx.restore();
    }

    // 1. 更新並繪製特效主體
    for (let i = this.effects.length - 1; i >= 0; i--) {
      const e = this.effects[i];
      e.t += dt;
      const prog = Math.min(1, e.t / e.dur);

      ctx.save();
      if (e.type === 'slash') {
        ctx.translate(e.x, e.y);
        ctx.rotate(e.angle);
        const alpha = 1 - prog * prog;
        const startA = -1.25 + prog * 0.45;
        const endA = 1.15 + prog * 0.35;
        const rad = e.radius * (0.78 + prog * 0.34);
        // 外層濃墨飛白
        ctx.globalAlpha = alpha * 0.85;
        ctx.strokeStyle = '#0a0b0c';
        ctx.lineWidth = (1 - prog * 0.5) * 20;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.arc(-10, 0, rad, startA, endA);
        ctx.stroke();
        // 中層金／硃砂刀氣
        ctx.globalAlpha = alpha;
        ctx.strokeStyle = e.color;
        ctx.lineWidth = (1 - prog * 0.55) * 11;
        ctx.beginPath();
        ctx.arc(-6, 0, rad - 2, startA + 0.08, endA - 0.06);
        ctx.stroke();
        // 內層鋒芒亮白
        ctx.strokeStyle = '#fdf8ee';
        ctx.lineWidth = (1 - prog * 0.7) * 4;
        ctx.beginPath();
        ctx.arc(-4, 0, rad - 3, startA + 0.16, endA - 0.14);
        ctx.stroke();
      } else if (e.type === 'pierce') {
        const alpha = 1 - prog;
        ctx.globalAlpha = alpha;
        // 濃墨外線
        ctx.strokeStyle = '#0b0c0d';
        ctx.lineWidth = (1 - prog * 0.5) * 18;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(e.x1, e.y1);
        ctx.lineTo(e.x2 + Math.cos(e.angle) * 28, e.y2 + Math.sin(e.angle) * 28);
        ctx.stroke();
        // 銳利槍芒
        ctx.strokeStyle = e.color;
        ctx.lineWidth = (1 - prog * 0.6) * 9;
        ctx.beginPath();
        ctx.moveTo(e.x1, e.y1);
        ctx.lineTo(e.x2 + Math.cos(e.angle) * 34, e.y2 + Math.sin(e.angle) * 34);
        ctx.stroke();
        ctx.strokeStyle = '#fff9ec';
        ctx.lineWidth = (1 - prog * 0.7) * 3.5;
        ctx.beginPath();
        ctx.moveTo(e.x1, e.y1);
        ctx.lineTo(e.x2 + Math.cos(e.angle) * 36, e.y2 + Math.sin(e.angle) * 36);
        ctx.stroke();
      } else if (e.type === 'projectile') {
        const cx = e.x1 + (e.x2 - e.x1) * prog;
        const cy = e.y1 + (e.y2 - e.y1) * prog;
        const tailP = Math.max(0, prog - 0.28);
        const tx = e.x1 + (e.x2 - e.x1) * tailP;
        const ty = e.y1 + (e.y2 - e.y1) * tailP;
        if (e.style === 'arrow') {
          // 墨羽拖尾
          ctx.strokeStyle = 'rgba(14, 15, 16, 0.75)';
          ctx.lineWidth = 8;
          ctx.lineCap = 'round';
          ctx.beginPath(); ctx.moveTo(tx, ty); ctx.lineTo(cx, cy); ctx.stroke();
          ctx.strokeStyle = e.color;
          ctx.lineWidth = 3.5;
          ctx.beginPath(); ctx.moveTo(tx, ty); ctx.lineTo(cx, cy); ctx.stroke();
          // 箭簇
          ctx.translate(cx, cy);
          ctx.rotate(e.angle);
          ctx.fillStyle = '#fdf8ee';
          ctx.beginPath();
          ctx.moveTo(14, 0); ctx.lineTo(-4, -6); ctx.lineTo(-4, 6); ctx.closePath();
          ctx.fill();
        } else {
          // 咒符／文氣光球彈道
          const grad = ctx.createLinearGradient(tx, ty, cx, cy);
          grad.addColorStop(0, 'rgba(12, 13, 14, 0)');
          grad.addColorStop(1, e.color);
          ctx.strokeStyle = grad;
          ctx.lineWidth = 10;
          ctx.lineCap = 'round';
          ctx.beginPath(); ctx.moveTo(tx, ty); ctx.lineTo(cx, cy); ctx.stroke();
          ctx.fillStyle = '#0c0d0e';
          ctx.beginPath(); ctx.arc(cx, cy, 13, 0, Math.PI * 2); ctx.fill();
          ctx.fillStyle = e.color;
          ctx.beginPath(); ctx.arc(cx, cy, 9, 0, Math.PI * 2); ctx.fill();
          ctx.fillStyle = '#fff9ec';
          ctx.beginPath(); ctx.arc(cx, cy, 4, 0, Math.PI * 2); ctx.fill();
        }
      } else if (e.type === 'ripple') {
        for (let k = 0; k < e.rings; k++) {
          const rp = Math.max(0, Math.min(1, prog * 1.35 - k * 0.22));
          if (rp <= 0 || rp >= 1) continue;
          ctx.globalAlpha = (1 - rp) * 0.9;
          ctx.strokeStyle = k % 2 === 0 ? e.color : '#141312';
          ctx.lineWidth = (1 - rp) * 7 + 1.5;
          ctx.beginPath();
          ctx.arc(e.x, e.y, 14 + rp * e.maxR, 0, Math.PI * 2);
          ctx.stroke();
        }
      } else if (e.type === 'claw') {
        const alpha = 1 - prog * prog;
        ctx.translate(e.x, e.y);
        ctx.rotate(-0.55);
        for (let k = -1; k <= 1; k++) {
          const offset = k * 22;
          const len = 84 * Math.min(1, prog * 2.2);
          ctx.globalAlpha = alpha * 0.9;
          ctx.strokeStyle = '#0b0c0d';
          ctx.lineWidth = 10 * (1 - prog * 0.4);
          ctx.lineCap = 'round';
          ctx.beginPath(); ctx.moveTo(-42, offset); ctx.lineTo(-42 + len, offset); ctx.stroke();
          ctx.strokeStyle = e.color;
          ctx.lineWidth = 4.5 * (1 - prog * 0.5);
          ctx.beginPath(); ctx.moveTo(-42, offset); ctx.lineTo(-42 + len, offset); ctx.stroke();
        }
      } else if (e.type === 'domain') {
        const alpha = prog < 0.2 ? prog / 0.2 : (1 - (prog - 0.2) / 0.8);
        const rad = e.maxR * (0.45 + prog * 0.55);
        ctx.translate(e.x, e.y);
        ctx.rotate(prog * 1.6);
        ctx.globalAlpha = alpha * 0.85;
        ctx.strokeStyle = e.color;
        ctx.lineWidth = 4;
        ctx.beginPath(); ctx.arc(0, 0, rad, 0, Math.PI * 2); ctx.stroke();
        ctx.setLineDash([14, 10]);
        ctx.strokeStyle = '#ecd29b';
        ctx.lineWidth = 2.5;
        ctx.beginPath(); ctx.arc(0, 0, rad * 0.76, 0, Math.PI * 2); ctx.stroke();
        ctx.setLineDash([]);
        // 八卦八方位墨線
        for (let k = 0; k < 8; k++) {
          const a = (Math.PI / 4) * k;
          ctx.beginPath();
          ctx.moveTo(Math.cos(a) * rad * 0.78, Math.sin(a) * rad * 0.78);
          ctx.lineTo(Math.cos(a) * rad * 0.98, Math.sin(a) * rad * 0.98);
          ctx.stroke();
        }
      } else if (e.type === 'taiji') {
        const alpha = prog < 0.15 ? prog / 0.15 : (1 - Math.pow((prog - 0.15) / 0.85, 1.4));
        const rad = 32 + prog * 68;
        ctx.translate(e.x, e.y);
        ctx.rotate(prog * Math.PI * 3.2);
        ctx.globalAlpha = alpha * 0.92;
        // 外圈泥金環
        ctx.strokeStyle = '#ecd29b';
        ctx.lineWidth = 5;
        ctx.beginPath(); ctx.arc(0, 0, rad, 0, Math.PI * 2); ctx.stroke();
        // 太極陰（墨黑）與陽（宣紙白）
        ctx.fillStyle = '#0e0f10';
        ctx.beginPath(); ctx.arc(0, 0, rad - 2, -Math.PI / 2, Math.PI / 2); ctx.fill();
        ctx.fillStyle = '#f2eadb';
        ctx.beginPath(); ctx.arc(0, 0, rad - 2, Math.PI / 2, Math.PI * 1.5); ctx.fill();
        ctx.fillStyle = '#0e0f10';
        ctx.beginPath(); ctx.arc(0, -rad / 2, rad / 2, 0, Math.PI * 2); ctx.fill();
        ctx.fillStyle = '#f2eadb';
        ctx.beginPath(); ctx.arc(0, rad / 2, rad / 2, 0, Math.PI * 2); ctx.fill();
        // 陰陽魚眼
        ctx.fillStyle = '#f2eadb';
        ctx.beginPath(); ctx.arc(0, -rad / 2, rad * 0.14, 0, Math.PI * 2); ctx.fill();
        ctx.fillStyle = '#0e0f10';
        ctx.beginPath(); ctx.arc(0, rad / 2, rad * 0.14, 0, Math.PI * 2); ctx.fill();
      } else if (e.type === 'beam') {
        const alpha = prog < 0.15 ? prog / 0.15 : (1 - Math.pow((prog - 0.15) / 0.85, 1.5));
        const curW = e.width * (prog < 0.2 ? (0.4 + prog * 3) : (1 - (prog - 0.2) * 0.85));
        ctx.globalAlpha = Math.max(0, alpha);
        ctx.lineCap = 'round';
        // 外層焦墨氣場
        ctx.strokeStyle = '#090a0b';
        ctx.lineWidth = curW + 18;
        ctx.beginPath(); ctx.moveTo(e.x1, e.y1); ctx.lineTo(e.x2, e.y2); ctx.stroke();
        // 中層主光柱（lighter 疊加輝光，無 shadowBlur 負擔）
        ctx.globalCompositeOperation = 'lighter';
        ctx.strokeStyle = e.color;
        ctx.lineWidth = curW;
        ctx.beginPath(); ctx.moveTo(e.x1, e.y1); ctx.lineTo(e.x2, e.y2); ctx.stroke();
        // 核心白熾光束
        ctx.strokeStyle = '#fffaf0';
        ctx.lineWidth = Math.max(4, curW * 0.36);
        ctx.beginPath(); ctx.moveTo(e.x1, e.y1); ctx.lineTo(e.x2, e.y2); ctx.stroke();
      } else if (e.type === 'skyPillar') {
        const alpha = prog < 0.12 ? prog / 0.12 : (1 - Math.pow((prog - 0.12) / 0.88, 1.4));
        const pillarW = (1 - prog * 0.65) * 62;
        const topY = Math.max(0, e.y - 580);
        ctx.globalAlpha = Math.max(0, alpha);
        if (e.isThunder) {
          // 鋸齒水墨天雷
          ctx.strokeStyle = '#0a0b0c';
          ctx.lineWidth = pillarW * 0.55;
          ctx.lineCap = 'round'; ctx.lineJoin = 'round';
          ctx.beginPath();
          ctx.moveTo(e.x, topY);
          for (let s = 1; s <= 6; s++) {
            const yy = topY + (e.y - topY) * (s / 6);
            const xx = s === 6 ? e.x : e.x + (s % 2 === 0 ? 1 : -1) * (24 - prog * 14);
            ctx.lineTo(xx, yy);
          }
          ctx.stroke();
          ctx.strokeStyle = e.color;
          ctx.lineWidth = pillarW * 0.28;
          ctx.stroke();
          ctx.strokeStyle = '#fffaf0';
          ctx.lineWidth = Math.max(3, pillarW * 0.12);
          ctx.stroke();
        } else {
          // 貫天聖光／沖天光柱（lighter 疊加輝光）
          ctx.globalCompositeOperation = 'lighter';
          const grad = ctx.createLinearGradient(e.x - pillarW, e.y, e.x + pillarW, e.y);
          grad.addColorStop(0, 'rgba(10,10,12,0)');
          grad.addColorStop(0.25, '#0b0c0d');
          grad.addColorStop(0.5, e.color);
          grad.addColorStop(0.75, '#0b0c0d');
          grad.addColorStop(1, 'rgba(10,10,12,0)');
          ctx.fillStyle = grad;
          ctx.fillRect(e.x - pillarW, topY, pillarW * 2, e.y - topY + 26);
          ctx.fillStyle = '#fffaf0';
          ctx.fillRect(e.x - pillarW * 0.22, topY, pillarW * 0.44, e.y - topY + 20);
        }
        // 落地爆點圓光
        ctx.fillStyle = e.color;
        ctx.beginPath(); ctx.ellipse(e.x, e.y + 18, 56 * (0.4 + prog * 0.8), 22 * (0.4 + prog * 0.8), 0, 0, Math.PI * 2); ctx.fill();
      } else if (e.type === 'crossSlash') {
        const alpha = 1 - prog * prog;
        const reach = 92 * Math.min(1, prog * 2.5);
        ctx.translate(e.x, e.y);
        ctx.globalAlpha = Math.max(0, alpha);
        [-0.72, 0.72].forEach(rot => {
          ctx.save(); ctx.rotate(rot);
          ctx.strokeStyle = '#090a0b'; ctx.lineWidth = (1 - prog * 0.5) * 16; ctx.lineCap = 'round';
          ctx.beginPath(); ctx.moveTo(-reach, 0); ctx.lineTo(reach, 0); ctx.stroke();
          ctx.strokeStyle = e.color; ctx.lineWidth = (1 - prog * 0.55) * 8;
          ctx.beginPath(); ctx.moveTo(-reach, 0); ctx.lineTo(reach, 0); ctx.stroke();
          ctx.strokeStyle = '#fffaf0'; ctx.lineWidth = (1 - prog * 0.7) * 3;
          ctx.beginPath(); ctx.moveTo(-reach * 0.85, 0); ctx.lineTo(reach * 0.85, 0); ctx.stroke();
          ctx.restore();
        });
      } else if (e.type === 'rainArrow') {
        if (e.t < 0) { ctx.restore(); continue; }
        const cx = e.x1 + (e.x2 - e.x1) * prog;
        const cy = e.y1 + (e.y2 - e.y1) * prog;
        const tp = Math.max(0, prog - 0.38);
        const tx = e.x1 + (e.x2 - e.x1) * tp;
        const ty = e.y1 + (e.y2 - e.y1) * tp;
        ctx.globalAlpha = 1 - prog * 0.4;
        ctx.strokeStyle = '#0a0b0c'; ctx.lineWidth = 6; ctx.lineCap = 'round';
        ctx.beginPath(); ctx.moveTo(tx, ty); ctx.lineTo(cx, cy); ctx.stroke();
        ctx.strokeStyle = e.color; ctx.lineWidth = 2.8;
        ctx.beginPath(); ctx.moveTo(tx, ty); ctx.lineTo(cx, cy); ctx.stroke();
        if (prog > 0.88) {
          ctx.fillStyle = '#fffaf0';
          ctx.beginPath(); ctx.arc(e.x2, e.y2, 8 * (1 - prog) * 8, 0, Math.PI * 2); ctx.fill();
        }
      } else if (e.type === 'dashTrail') {
        const alpha = 1 - prog;
        ctx.globalAlpha = Math.max(0, alpha);
        ctx.lineCap = 'round';
        ctx.strokeStyle = '#0b0c0d'; ctx.lineWidth = (1 - prog * 0.5) * 22;
        ctx.beginPath(); ctx.moveTo(e.x1, e.y1); ctx.lineTo(e.x2, e.y2); ctx.stroke();
        ctx.globalCompositeOperation = 'lighter';
        ctx.strokeStyle = e.color; ctx.lineWidth = (1 - prog * 0.55) * 12;
        ctx.beginPath(); ctx.moveTo(e.x1, e.y1); ctx.lineTo(e.x2, e.y2); ctx.stroke();
        ctx.strokeStyle = '#fffaf0'; ctx.lineWidth = (1 - prog * 0.7) * 4;
        ctx.beginPath(); ctx.moveTo(e.x1, e.y1); ctx.lineTo(e.x2, e.y2); ctx.stroke();
      } else if (e.type === 'inkGlyph') {
        const alpha = prog < 0.2 ? prog / 0.2 : (1 - Math.pow((prog - 0.2) / 0.8, 1.4));
        const sc = prog < 0.2 ? (1.6 - prog * 3.0) : (1.0 + prog * 0.12);
        ctx.translate(e.x, e.y);
        ctx.scale(sc, sc);
        ctx.globalAlpha = Math.max(0, alpha);
        ctx.font = '900 84px "Noto Serif TC", "KaiTi", serif';
        ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
        ctx.strokeStyle = '#09090b'; ctx.lineWidth = 10;
        ctx.strokeText(e.ch, 0, 0);
        ctx.globalCompositeOperation = 'lighter';
        ctx.fillStyle = e.color;
        ctx.fillText(e.ch, 0, 0);
      } else if (e.type === 'bambooSlip') {
        const alpha = prog < 0.25 ? prog / 0.25 : (1 - (prog - 0.25) / 0.75);
        ctx.translate(e.x, e.y);
        ctx.globalAlpha = Math.max(0, alpha);
        ctx.fillStyle = 'rgba(20, 16, 12, 0.85)';
        ctx.strokeStyle = e.color; ctx.lineWidth = 3;
        ctx.fillRect(-16, -34, 32, 68);
        ctx.strokeRect(-16, -34, 32, 68);
        ctx.globalCompositeOperation = 'lighter';
        ctx.fillStyle = '#fff5dc';
        ctx.fillRect(-4, -22, 8, 44);
      }
      ctx.restore();

      if (e.t >= e.dur) {
        this.effects.splice(i, 1);
        if (e.onArrive) e.onArrive();
      }
    }

    // 2. 更新並繪製水墨／火星／花瓣粒子
    for (let i = this.particles.length - 1; i >= 0; i--) {
      const p = this.particles[i];
      p.t += dt;
      if (p.t >= p.dur) { this.particles.splice(i, 1); continue; }
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.vy += p.gravity * dt;
      p.vx *= 0.94;
      p.vy *= 0.94;
      p.rot += p.vrot * dt;
      const alpha = 1 - p.t / p.dur;
      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.translate(p.x, p.y);
      ctx.rotate(p.rot);
      ctx.fillStyle = p.color;
      if (p.shape === 'petal') {
        ctx.beginPath();
        ctx.ellipse(0, 0, p.size * 1.3, p.size * 0.6, 0, 0, Math.PI * 2);
        ctx.fill();
      } else if (p.shape === 'shard') {
        ctx.beginPath();
        ctx.moveTo(0, -p.size); ctx.lineTo(p.size * 0.7, 0); ctx.lineTo(0, p.size); ctx.lineTo(-p.size * 0.7, 0);
        ctx.closePath(); ctx.fill();
      } else {
        ctx.beginPath();
        ctx.arc(0, 0, p.size * (0.5 + alpha * 0.5), 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }
    ctx.restore();
  }
};

function getAttackVfxSpec(attacker) {
  const id = attacker.id || '';
  const et = attacker.enemyType || '';
  if (id === 'p_zixia' || et === 'archer' || attacker.isTower) return { kind: 'arrow', color: id === 'p_zixia' ? '#8ec9c2' : '#ecd29b' };
  if (id === 'p_lu' || et === 'cavalry') return { kind: 'pierce', color: '#f0a45d' };
  if (id === 'p_ziyou') return { kind: 'ripple', color: '#8ec9c2', petals: false };
  if (id === 'p_nanzi') return { kind: 'ripple', color: '#e0827c', petals: true };
  if (id === 'p_wo') return { kind: 'ripple', color: '#6ea8a1', petals: false };
  if (id === 'p_taishan' || et === 'boss') return { kind: 'claw', color: et === 'boss' ? '#9370a8' : '#c83e37' };
  if (id === 'p_hui' || id === 'p_gong' || id === 'p_yanzhengzai' || et === 'strategist') {
    const col = id === 'p_gong' ? '#ecd29b' : (et === 'strategist' ? '#6ea8a1' : '#79c997');
    return { kind: 'orb', color: col };
  }
  return { kind: 'slash', color: attacker.team === 'enemy' ? '#e0645c' : '#ecd29b' };
}

async function playAttackVfx(attacker, target) {
  const spec = getAttackVfxSpec(attacker);
  const ang = Math.atan2(target.r - attacker.r, target.c - attacker.c);
  if (spec.kind === 'arrow' || spec.kind === 'orb') {
    await VfxEngine.fireProjectile(attacker.r, attacker.c, target.r, target.c, spec.kind, spec.color);
  } else if (spec.kind === 'pierce') {
    VfxEngine.spawnPierce(attacker.r, attacker.c, target.r, target.c, spec.color);
  } else if (spec.kind === 'ripple') {
    VfxEngine.spawnRipple(target.r, target.c, spec.color, 3, spec.petals);
  } else if (spec.kind === 'claw') {
    VfxEngine.spawnClaw(target.r, target.c, spec.color);
  } else {
    VfxEngine.spawnSlash(target.r, target.c, ang, spec.color, false);
  }
}

const ULT_GLYPH_MAP = {
  p_kong: '道', p_lu: '死', p_hui: '仁', p_gong: '義', p_wo: '舌',
  p_min: '孝', p_boniu: '命', p_zhonggong: '敬', p_ranyou: '伐',
  p_ziyou: '樂', p_zixia: '貫', p_nanzi: '魅', p_taishan: '怨',
  p_agu: '清', p_yanzhengzai: '慈'
};

function playCutin(unitList, titleText, subText = '絕學奧義', isCombo = false) {
  return new Promise(resolve => {
    const sLayer = document.getElementById('screenVfxLayer');
    if (!sLayer) { resolve(); return; }
    sLayer.querySelectorAll('.cutin-backdrop').forEach(el => el.remove());
    const wrap = document.createElement('div');
    wrap.className = 'cutin-backdrop';
    const dur = isCombo ? 840 : 760;

    if (isCombo && unitList.length >= 2) {
      const leftAv = buildAvatarHtml(unitList[0].tplKey || unitList[0].id, 'lg', false);
      const rightAv = buildAvatarHtml(unitList[1].tplKey || unitList[1].id, 'lg', false);
      wrap.innerHTML = `
        <div class="cutin-bg-glyph">合</div>
        <div class="cutin-split-wrap">
          <div class="cutin-split-half left">${leftAv}</div>
          <div class="cutin-split-half right">${rightAv}</div>
          <div class="cutin-split-center">
            <div class="cutin-sub">${subText}</div>
            <div class="cutin-combo-stamp">${titleText}</div>
          </div>
        </div>`;
    } else {
      const mainU = unitList[0];
      const glyph = (mainU && ULT_GLYPH_MAP[mainU.id]) || (mainU && mainU.char) || '絕';
      const avatars = unitList.slice(0, 2).map(u => buildAvatarHtml(u.tplKey || u.id, 'lg', false)).join('');
      wrap.innerHTML = `
        <div class="cutin-bg-glyph">${glyph}</div>
        <div class="cutin-band">
          <div class="cutin-portraits">${avatars}</div>
          <div class="cutin-text">
            <div class="cutin-sub">${subText}</div>
            <div class="cutin-title">${titleText}</div>
          </div>
          <span class="cutin-seal">${glyph}</span>
        </div>`;
    }
    sLayer.appendChild(wrap);
    refreshAllSpriteCanvases();
    setTimeout(() => {
      wrap.remove();
      resolve();
    }, dur);
  });
}

function setUltSpotlight(on) {
  const vp = document.getElementById('boardViewport');
  if (vp) vp.classList.toggle('ult-spotlight', Boolean(on));
}

function spawnScreenInkWash(glyph, color = '#ecd29b') {
  const sLayer = document.getElementById('screenVfxLayer');
  if (!sLayer) return;
  const el = document.createElement('div');
  el.className = 'screen-ink-wash';
  el.innerHTML = `<div class="screen-ink-wash-glyph" style="color:${color};">${glyph}</div>`;
  sLayer.appendChild(el);
  setTimeout(() => el.remove(), 700);
}

function triggerImpactFrame() {
  const sLayer = document.getElementById('screenVfxLayer');
  if (!sLayer) return;
  const f = document.createElement('div');
  f.className = 'impact-flash';
  sLayer.appendChild(f);
  setTimeout(() => f.remove(), 95);
}

function spawnVfx(r, c, isUlt = false, stampText = '', vfxHint = 'slash', color = null) {
  const col = color || (isUlt ? '#d4af6a' : '#ecd29b');
  if (vfxHint === 'taiji') {
    VfxEngine.spawnTaiji(r, c);
  } else if (vfxHint === 'domain') {
    VfxEngine.spawnDomain(r, c, col, isUlt ? 2.2 : 1.5, true);
  } else if (vfxHint === 'ripple') {
    VfxEngine.spawnRipple(r, c, col, isUlt ? 4 : 3, col === '#e0827c');
  } else if (vfxHint === 'claw') {
    VfxEngine.spawnClaw(r, c, col);
  } else {
    VfxEngine.spawnSlash(r, c, -0.35 + (Math.random() - 0.5) * 0.6, col, isUlt);
  }
  if (stampText) {
    const sLayer = document.getElementById('screenVfxLayer') || document.getElementById('vfxLayer');
    const st = document.createElement('div'); st.className = 'vfx-stamp'; st.textContent = stampText;
    sLayer.appendChild(st); setTimeout(() => st.remove(), 920);
  }
}


function showTurnBanner(side, turn) {
  return new Promise(resolve => {
    const sLayer = document.getElementById('screenVfxLayer');
    if (!sLayer) { resolve(); return; }
    sLayer.querySelectorAll('.turn-banner').forEach(el => el.remove());
    const hex = getHex();
    const div = document.createElement('div');
    div.className = `turn-banner ${side}`;
    const title = side === 'player' ? '我方回合' : '敵軍回合';
    const sub = side === 'player'
      ? `第 ${turn} 回合・天時【${hex.name}】`
      : `第 ${turn} 回合・敵陣進逼`;
    div.innerHTML = `<div class="turn-banner-title">${title}</div><div class="turn-banner-sub">${sub}</div>`;
    sLayer.appendChild(div);
    setTimeout(() => {
      div.remove();
      resolve();
    }, 1050);
  });
}

function toggleArtGuides() { showGuides = !showGuides; const vp = document.getElementById('boardViewport'); if (vp) vp.classList.toggle('show-guides', showGuides); const bg = document.getElementById('btnToggleGuides'); if (bg) bg.textContent = `格子基準框：${showGuides ? '開' : '關'}`; }
function openBattleToolsModal() { syncVfxQualityBtn(); document.getElementById('battleToolsModal').classList.add('show'); }
function openItemModal() { renderItemModal(); document.getElementById('itemModal').classList.add('show'); }

function hasActiveAffix(affixId) {
  return Boolean(activeStage && activeStage.affixes && activeStage.affixes.includes(affixId));
}

let activeCampaignDojoId = 'lu_kuang';
async function startSelectedStage() {
  const st = DATA_STAGES.find(s => s.id === saveData.selectedStageId) || DATA_STAGES[0];
  activeCampaignDojoId = st.id;
  await launchFixedCampaignDojo(st.id);
}
async function launchFixedCampaignDojo(stageId) {
  const baseSt = DATA_STAGES.find(s => s.id === stageId) || DATA_STAGES[0];
  const dojo = DATA_DOJO_CONFIG[baseSt.id] || {
    size: 5, aiTier: 'master', startHex: 'qian',
    playerStyle: '孔門精銳', playerPicks: ['p_kong','p_lu','p_hui','p_zixia','p_zhonggong'],
    style: '名將對決', enemyPicks: ['p_zhonggong','p_min','p_boniu','p_taishan','p_yanzhengzai']
  };
  cleanupOnlinePvpListeners(false);
  const stStory = typeof DATA_STORIES !== 'undefined' && DATA_STORIES[baseSt.id]?.preBattle;
  if (stStory && !(saveData.seenStories || []).includes(baseSt.id + '_pre')) {
    await StoryEngine.play(stStory, baseSt.id + '_pre', true);
  }
  pvpState.p1Picks = [...dojo.playerPicks];
  pvpState.p1Commander = pvpState.p1Picks[0] || 'p_kong';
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

function retryActiveBattle() {
  if (isPvpBattle()) launchPvpStage(activeStage);
  else if (activeStage) launchStage(activeStage);
  else startSelectedStage();
}

function launchStage(stageObj) {
  if (stageObj && stageObj.primaryGoal && stageObj.primaryGoal.type === 'kong_hp_min' && !saveData.deployedIds.includes('p_kong')) {
    showInkDialog({
      seal: '師',
      sealTone: 'warn',
      title: '需編入【孔子】出戰',
      bodyHtml: `本關強制勝利條件為<strong>【${stageObj.primaryGoal.title}】</strong>（${stageObj.primaryGoal.desc}），請先至孔門營地將<strong>孔子</strong>編入出戰陣容！`,
      actions: [
        { label: '前往孔門營地', cls: 'primary', onClick: () => switchScene('camp') },
        { label: '稍後再說', cls: '' }
      ]
    });
    return;
  }
  activeStage = stageObj;
  resetBattleGoalState();
  document.getElementById('endOverlay').classList.remove('show');
  switchScene('battle');
  turnNumber = 1; hexFlipRemaining = (saveData.roster.p_kong?.equip?.weapon === 'ex_kong') ? 3 : 2; hexFlipUsedThisTurn = false; forecastVisible = false; xinzhaiDomainTurns = 0;
  selectedUnitId = null; actionMode = 'move'; activeComboDef = null; pendingMove = null; activeSkillPen40 = false; activeUltOrCombo = false; ultAlertPendingIds.clear(); reinforcementWaveIdx = 0; bossTelegraphs = [];
  reachableTiles.clear(); targetableTiles.clear(); lastPlayerAction = null;

  if (activeStage.modifiers && activeStage.modifiers.lockHexagram) {
    hexIndex = DATA_HEXAGRAMS.findIndex(h => h.id === activeStage.modifiers.lockHexagram);
    hexLockedByStage = true; hexCountdown = 99;
  } else {
    const startIdx = activeStage.startHex ? DATA_HEXAGRAMS.findIndex(h => h.id === activeStage.startHex) : 0;
    hexIndex = startIdx >= 0 ? startIdx : 0;
    hexLockedByStage = false;
    hexCountdown = hasActiveAffix('time_flows') ? 1 : 2;
  }

  grid = Array.from({ length: GRID_SIZE }, () => Array(GRID_SIZE).fill(0));
  (activeStage.obstacles || []).forEach(([r, c]) => { grid[r][c] = 1; });
  applyHexagramTerrain();

  units = []; fallenAllies = [];
  saveData.deployedIds.forEach((id, idx) => {
    const slot = activeStage.playerSlots[idx] || [4, 4];
    const pu = instantiateUnit(DATA_UNITS[id], slot[0], slot[1], id, saveData.roster[id]);
    if (hasJade(pu, 'jade_houde')) pu.shield = (pu.shield || 0) + Math.round(pu.maxHp * 0.15);
    units.push(pu);
  });
  const stageScale = activeStage.enemyScale || 1.0;
  activeStage.enemySpawns.forEach((sp, idx) => {
    const u = instantiateUnit(DATA_UNITS[sp.tpl], sp.r, sp.c, `e_${sp.tpl}_${idx}`, null, stageScale, sp.eliteSkill || null, sp.mirrorTpl || null);
    if (sp.name) u.name = sp.name;
    if (hasActiveAffix('hollow_fierce')) u.shield = (u.shield || 0) + 30;
    units.push(u);
  });

  document.getElementById('logBox').innerHTML = ''; document.getElementById('unitLayer').innerHTML = '';
  document.getElementById('hudLayer').innerHTML = ''; document.getElementById('ghostLayer').innerHTML = '';
  unitAncMap.clear(); unitHudMap.clear(); unitCanvasDirty = true;
  clearThreatPool(); VfxEngine.clear();
  document.getElementById('forecastBar').style.display = 'none';
  addLog(`=== 出征：${activeStage.cityLabel}・${activeStage.name} ===`, 'hex');
  hexSeals = []; sealCounter = 0;
  spawnHexSealsForHex(getHex().id, Math.random);
  camZoomMode = 'closeup';
  pendingAction = null; showCmdPopover = false;
  const zBtn = document.getElementById('btnZoomToggle');
  if (zBtn) { zBtn.textContent = '🔍全盤'; zBtn.classList.remove('overview'); }
  initBoardPointerControls();
  setState(STATE.ANIMATION_BUSY);
  resizeBoard();
  const lead = units.find(u => u.team === 'player' && u.hp > 0);
  if (lead) focusCameraOn(lead.r, lead.c, true);
  renderAll(); startAnimLoop();
  battleEnemyFirst = false;
  battleTurnLimitBonus = 0;
  const stStory = DATA_STORIES[activeStage.id];
  (async () => {
    if (stStory && stStory.preBattle) {
      await StoryEngine.play(stStory.preBattle, `${activeStage.id}_pre`, false);
    }
    const divRes = await playYinYangDivination();
    if (divRes === 'yin') {
      battleEnemyFirst = true;
      battleTurnLimitBonus = 1;
      units.filter(u => u.team === 'player' && u.hp > 0 && !u.isTower).forEach(u => { u.firstTurnGuardTurns = 2; });
      const hasLim = Boolean(activeStage.primaryGoal && activeStage.primaryGoal.type === 'turn_limit');
      addLog(`☯ 開局卜陰陽：卜得【陰象】敵軍先攻！我方獲【後發制人】前 2 回合額外減傷 30%${hasLim ? `，且回合上限 +1（共 ${getEffectiveTurnLimit()} 回合）` : ''}！`, 'hex');
      renderAll();
      await runEnemyTurnPhase(1, true);
      if (gameState !== STATE.GAME_OVER && !checkVictoryOrDefeat()) {
        setState(STATE.PLAYER_TURN);
        renderAll();
        showTurnBanner('player', turnNumber);
      }
    } else {
      addLog(`☯ 開局卜陰陽：卜得【陽象】我方先攻！`, 'hex');
      setState(STATE.PLAYER_TURN);
      renderAll();
      showTurnBanner('player', turnNumber);
    }
  })();
}

function instantiateUnit(tpl, r, c, customId, prog, enemyScale = 1.0, eliteSkill = null, mirrorTplKey = null) {
  const inner = prog ? prog.inner : { li:0, yue:0, she:0, yu:0, shu:0, num:0 };
  const lvB = prog ? (prog.lv - 1) : 0;
  const isEnemy = tpl.team === 'enemy';
  let sc = isEnemy ? enemyScale : 1.0;
  let lateHpBoost = 1.0, lateDefBoost = 1.0;
  if (isEnemy && activeStage) {
    if (activeStage.isTowerFloor) {
      if (activeStage.floor >= 15) sc = Number((sc * 1.35).toFixed(2));
      else if (activeStage.floor >= 6) sc = Number((sc * 1.25).toFixed(2));
    } else if (sc >= 1.48) {
      // 主線第 4～10 關與隱藏支線敵軍血防補強（保留 1～3 關新手開局平滑度）
      lateHpBoost = 1.22;
      lateDefBoost = 1.10;
    }
  }
  // 分配敵將反制特質（主線第 4 關起與天道之塔全層）
  const enemyTraits = [];
  if (isEnemy && activeStage && (tpl.enemyType === 'elite' || tpl.enemyType === 'boss')) {
    const qualify = Boolean(activeStage.isTowerFloor || (activeStage.enemyScale || 1) >= 1.48);
    if (qualify) {
      const traitPool = Object.keys(DATA_ENEMY_TRAITS);
      const idStr = `${activeStage.id}_${customId || tpl.name}`;
      let h = 0;
      for (let i = 0; i < idStr.length; i++) h = (h * 31 + idStr.charCodeAt(i)) >>> 0;
      const cnt = (tpl.enemyType === 'boss' || (activeStage.isTowerFloor && activeStage.floor >= 15)) ? 2 : 1;
      for (let k = 0; k < cnt; k++) {
        const pick = traitPool[(h + k) % traitPool.length];
        if (!enemyTraits.includes(pick)) enemyTraits.push(pick);
      }
    }
  }
  const isDutyBlessed = !isEnemy && Boolean(activeStage && activeStage.dutyUnits && activeStage.dutyUnits.includes(customId || tpl.id));
  const dutyMult = isDutyBlessed ? 1.25 : 1.0;
  const eqB = (!isEnemy && prog) ? getEquipStatBonus(prog.equip) : { atk: 0, crit: 0, qi: 0 };
  const activeJades = [];
  if (!isEnemy && prog && Array.isArray(prog.jadeSlots)) {
    prog.jadeSlots.forEach((jid, idx) => {
      if (prog.lv >= JADE_SLOT_UNLOCK_LVS[idx] && jid && jid !== 'none' && DATA_JADE_SLIPS[jid]) activeJades.push(jid);
    });
  }
  const jadeSlotLvs = (!isEnemy && prog && Array.isArray(prog.jadeSlotLvs)) ? [...prog.jadeSlotLvs] : [0, 0, 0];
  const jb = getUnitJadeSlotBonuses({ jadeSlotLvs });
  const maxHp = isEnemy ? Math.round(tpl.maxHp * sc * lateHpBoost) : Math.round((tpl.maxHp + lvB * 10 + (inner.li || 0) * 18 + jb.hpBonus) * dutyMult);
  const scaledAtk = isEnemy ? Math.round(tpl.baseAtk * (1 + (sc - 1) * 0.72)) : Math.round((tpl.baseAtk + lvB * 3 + (inner.she || 0) * 5 + eqB.atk) * dutyMult);
  const scaledDef = isEnemy ? Math.round(tpl.baseDef * (1 + (sc - 1) * 0.58) * lateDefBoost) : Math.round((tpl.baseDef + lvB * 2 + (inner.shu || 0) * 3) * dutyMult);
  let initQi = 0;
  const isHeroTeam = (tpl.team === 'player' || isPvpBattle());
  if (isHeroTeam) {
    initQi = isDutyBlessed ? 2 : 0; // v3.0 浩然戰意開局統一 0 階
  } else {
    if (tpl.enemyType === 'boss') initQi = 40;
    else if (tpl.enemyType === 'elite') initQi = 30;
    else if (activeStage && activeStage.isTowerFloor && activeStage.floor >= 11) initQi = 25;
  }
  const mirrorTpl = mirrorTplKey ? DATA_UNITS[mirrorTplKey] : null;
  return {
    id: customId || tpl.id, tplKey: mirrorTplKey || tpl.id || tpl.enemyType || 'chariot',
    char: mirrorTpl ? mirrorTpl.char : tpl.char, name: tpl.name, team: tpl.team, enemyType: tpl.enemyType || null,
    eliteSkill: eliteSkill || null, skillCd: 0, ultCd: 0, retortCd: 0, liWarcryTurns: 0, minShareQiThisRound: false, kejiQiUsedThisRound: false, huiExShieldGranted: false, ultUsedThisRound: false, secondActionThisRound: false, boniuCmdCleanseUsed: false, pureAspectQiUsedThisRound: false,
    color: tpl.color, yinYang: tpl.yinYang, trigram: tpl.trigram || 'qian',
    r, c, facingLeft: false, maxHp, hp: maxHp,
    qi: initQi, maxQi: isHeroTeam ? MAX_MORALE : 100, dutyBlessed: isDutyBlessed, moveDistThisTurn: 0,
    baseAtk: scaledAtk,
    baseDef: scaledDef,
    baseMove: tpl.baseMove + (inner.yu || 0),
    bonusCrit: (inner.num || 0) * 0.08 + eqB.crit, jadeSlips: activeJades, jadeSlotLvs,
    range: tpl.range || (tpl.basicId ? DATA_SKILLS[tpl.basicId].range : 1),
    basicId: tpl.basicId || null, skillId: tpl.skillId || null, ultId: tpl.ultId || null,
    ap: tpl.isTower ? 0 : 1, maxAp: tpl.isTower ? 0 : 1, moved: false, acted: Boolean(tpl.isTower), hasActedThisTurn: false, chunqiuPendingExtra: false, postMoveOnly: false, overwatch: false,
    isTower: Boolean(tpl.isTower),
    stunned: false, delayedStun: false, sleepTurns: 0, defBreakTurns: 0, burnTurns: 0, burnStacks: 0,
    internalBleedTurns: 0, vulnerableTurns: 0, confusedTurns: 0, frozenTurns: 0,
    silenceTurns: 0, harshTaxTurns: 0, shakenTurns: 0, doubtTurns: 0, grievousTurns: 0, slowMoveTurns: 0, reflectTurns: 0, firstTurnGuardTurns: 0,
    atkDownTurns: 0, wuchengGuardTurns: 0, reviveGuardTurns: 0, motherShieldActive: false, haoranGuard: 0,
    unactedGuardUsed: false, guqiongUsedThisRound: false, guardCountThisRound: 0, boniuAbsorbUsedThisRound: false, minAuraUsed: false,
    sealAtkPct: 0, sealCritBonus: 0, sealPen30: false, sealBurnOnHit: false, sealPostMove: false, sealRangeBonus: 0, sealDmgRedTurns: 0,
    enemyTraits, cicadaReady: enemyTraits.includes('cicada'), vengefulStacks: 0,
    buffTurns: 0, hasteBuffTurns: 0, yaAtkBonus: 0,
    defStanceTurns: 0, fortressTurns: 0, armorBrokenTurns: 0,
    tauntTurns: 0, dodgeTurns: 0, dodgeCounterTurns: 0, stealthTurns: 0,
    linkGuardianId: null, linkTurns: 0,
    shield: 0, thornsShield: 0,
    ultAlert: false, ambushGuard: false, invincibleTurns: 0, lockHpTurns: 0, fatalShield: false, taiChuFatalReady: Boolean(prog && prog.equip && prog.equip.weapon === 'tai_chu_sword'), chunqiuExtraUsed: false, phase: 1,
    equip: prog ? { ...prog.equip } : { weapon: 'none', ritual: 'none', book: 'none' },
    spriteSheetKey: tpl.spriteSheetKey || 'assets/sprites/default.png',
    animState: 'idle', animFrame: 0, animTimer: 0,
    visX: c * TILE_PX, visY: r * TILE_PX,
    lungeX: 0, lungeY: 0, lungeScale: 1,
    hitFlashUntil: 0, shakeUntil: 0
  };
}
function retreatToMap() {
  aiPvpThinking = false;
  if (isOnlinePvp() && gameState !== STATE.GAME_OVER) {
    sendOnlinePvpEvent({ type: 'forfeit' });
  }
  cleanupOnlinePvpListeners(false);
  if (activeStage && activeStage.isTowerFloor) switchScene('tower');
  else switchScene('map');
}

function getEffectiveYinYang(u) { return ((u.equip && (u.equip.book === 'lianshan' || u.equip.weapon === 'tai_chu_sword')) || getUnitHexKey(u) === 'kan_li') ? '陽/陰' : u.yinYang; }
function getActiveSynergies(team = null) {
  const t = team || getActiveControlTeam();
  const kong = getTeamUnitByHero(t, 'p_kong'), lu = getTeamUnitByHero(t, 'p_lu'), hui = getTeamUnitByHero(t, 'p_hui'), gong = getTeamUnitByHero(t, 'p_gong');
  const waterFire = Boolean(lu && hui && manhattan(lu.r, lu.c, hui.r, hui.c) === 1);
  let earthSky = false;
  if (kong && gong && manhattan(kong.r, kong.c, gong.r, gong.c) === 1) {
    const foes = units.filter(e => e.team !== t && e.hp > 0);
    if (foes.length) { const minD = u => Math.min(...foes.map(e => manhattan(u.r, u.c, e.r, e.c))); if (minD(gong) <= minD(kong)) earthSky = true; }
    else if (gong.r <= kong.r) earthSky = true;
  }
  return { waterFire, earthSky };
}
function hasZhouJadeBonus(u) {
  if (!isHumanControlledTeam(u.team) || !u.equip || u.equip.ritual !== 'zhou_jade') return false;
  const kong = getTeamUnitByHero(u.team, 'p_kong');
  return Boolean(kong && kong.id !== u.id && manhattan(u.r, u.c, kong.r, kong.c) === 1);
}
function getSkillQiCost(u, baseCost) {
  return baseCost || 0;
}
function isSoloHeroOnTeam(u) {
  if (!u || !isHumanControlledTeam(u.team)) return false;
  return units.filter(a => a.team === u.team && a.hp > 0 && !a.isTower && !a.isSummon && !a.isNeutral).length <= 1;
}
function getEffectiveSkillGoldCost(u, sk) {
  if (!sk || !sk.goldCost) return 0;
  if (sk.type === 'summon_chariots' && isSoloHeroOnTeam(u)) return 0;
  return sk.goldCost;
}
function getEffectiveStats(u) {
  const hex = getHex();
  const buffM = u.buffTurns > 0 ? 1.2 : 1;
  const jadeM = hasZhouJadeBonus(u) ? 1.15 : 1;
  const bossM = (u.enemyType === 'boss' && u.phase === 2) ? 1.25 : 1;
  const lockM = u.lockHpTurns > 0 ? 1.6 : 1;
  const yaM = 1 + (u.yaAtkBonus || 0);
  const frozenAtkM = u.frozenTurns > 0 ? 0.7 : 1;
  const doubtM = u.doubtTurns > 0 ? 0.5 : 1;

  const defB = u.defBreakTurns > 0 ? ((u.team === 'enemy' && hasActiveAffix('stoic_wood')) ? 0.4 : 0.7) : 1;
  const shakenM = u.shakenTurns > 0 ? 0.6 : 1;
  const fortM = u.fortressTurns > 0 ? 1.8 : 1;
  const armorZeroM = u.armorBrokenTurns > 0 ? 0 : 1;

  const vigorAtkM = hasActiveAffix('blood_vigor') ? 1.2 : 1;
  const vigorDefM = hasActiveAffix('blood_vigor') ? 0.75 : 1;
  const vigorMoveB = hasActiveAffix('blood_vigor') ? 2 : 0;
  const hastePenM = (u.team === 'player' && hasActiveAffix('no_haste') && (u.moveDistThisTurn || 0) > 2) ? 0.85 : 1;

  const jb = getUnitJadeSlotBonuses(u);
  const slotStatM = 1 + jb.statPct;
  const fuqiuDefM = hasJade(u, 'jade_houde') ? 1.15 : 1.0;
  const shashenAtkM = hasJade(u, 'jade_shashen') ? (1 + Math.min(9, Math.floor(((u.maxHp - u.hp) / Math.max(1, u.maxHp)) * 10)) * 0.05) : 1.0;
  const minxingBonus = hasJade(u, 'jade_minxing') ? 1 : 0;
  let mMod = hex.moveMod; const uHexK = getUnitHexKey(u); if (mMod < 0 && ((u.equip && u.equip.book === 'qian_zaodu') || uHexK === 'kun_kun' || uHexK === 'kun_qian')) mMod = 0;

  const vengefulM = 1 + ((u.vengefulStacks || 0) * 0.15);
  const atkDownM = u.atkDownTurns > 0 ? 0.80 : 1.0;
  const cmdKey = getTeamCommander(u.team);
  const cmdDefM = (cmdKey === 'p_zhonggong') ? 1.20 : 1.0;
  const altarZhongDefM = (isPvpBattle() && getHeroKey(u) === 'p_zhonggong' && PVP_ALTAR_SET.has(keyOf(u.r, u.c))) ? 1.25 : 1.0;
  const cmdT1Move = (cmdKey === 'p_ziyou' && turnNumber === 1) ? 1 : 0;
  const sealAtkM = 1 + (u.sealAtkPct || 0);
  const atk = Math.round(u.baseAtk * hex.atkMult * slotStatM * shashenAtkM * vengefulM * buffM * jadeM * bossM * lockM * yaM * frozenAtkM * doubtM * vigorAtkM * hastePenM * atkDownM * sealAtkM);
  const def = Math.round(u.baseDef * hex.defMult * slotStatM * fuqiuDefM * buffM * jadeM * defB * shakenM * fortM * armorZeroM * doubtM * vigorDefM * cmdDefM * altarZhongDefM);
  let move = Math.max(1, u.baseMove + mMod + vigorMoveB + minxingBonus + cmdT1Move + (u.buffTurns > 0 ? 1 : 0) + (u.hasteBuffTurns > 0 ? 2 : 0) - (u.slowMoveTurns > 0 ? 1 : 0));
  if (u.isTower || u.frozenTurns > 0 || u.fortressTurns > 0) move = 0;
  const zixiaUnmovedBonus = hasExclusiveActive(u, 'ex_zixia') ? (!u.moved ? 1 : 0) : 0;
  const cmdRangeBonus = (cmdKey === 'p_zixia') ? 1 : 0;
  return {
    atk, def, move, range: u.range + hex.rangeMod + zixiaUnmovedBonus + minxingBonus + cmdRangeBonus + (u.sealRangeBonus || 0),
    atkBuffed: atk > u.baseAtk, defBuffed: def > u.baseDef, defDebuffed: def < u.baseDef,
    moveBuffed: move > u.baseMove, moveDebuffed: move < u.baseMove
  };
}

function getAvailableCombo(u) {
  if (!u || !isHumanControlledTeam(u.team) || u.acted || u.ap <= 0 || u.stunned || u.sleepTurns > 0 || u.silenceTurns > 0 || u.doubtTurns > 0 || (isPvpBattle() && u.confusedTurns > 0)) return null;
  const t = u.team, hk = getHeroKey(u);
  const kong = getTeamUnitByHero(t, 'p_kong'), lu = getTeamUnitByHero(t, 'p_lu'), hui = getTeamUnitByHero(t, 'p_hui');
  const gong = getTeamUnitByHero(t, 'p_gong'), wo = getTeamUnitByHero(t, 'p_wo');
  const ziyou = getTeamUnitByHero(t, 'p_ziyou'), zixia = getTeamUnitByHero(t, 'p_zixia');
  const nanzi = getTeamUnitByHero(t, 'p_nanzi'), taishan = getTeamUnitByHero(t, 'p_taishan');
  const min = getTeamUnitByHero(t, 'p_min'), boniu = getTeamUnitByHero(t, 'p_boniu');
  const zhonggong = getTeamUnitByHero(t, 'p_zhonggong'), ranyou = getTeamUnitByHero(t, 'p_ranyou');
  const agu = getTeamUnitByHero(t, 'p_agu'), yanzhengzai = getTeamUnitByHero(t, 'p_yanzhengzai');

  const aliveP = units.filter(p => p.team === t && p.hp > 0 && !p.isTower);
  const avgHp = aliveP.reduce((s, p) => s + p.hp / p.maxHp, 0) / Math.max(1, aliveP.length);

  if (u.ultUsedThisRound) return null;
  const used = pvpState.usedCombos?.[t] || {};
  const wf = getActiveSynergies(t).waterFire;
  const reqM = (idA, idB) => (wf && (['p_lu','p_hui'].includes(idA) || ['p_lu','p_hui'].includes(idB))) ? 3 : 4;
  if (!used.combo_trio && getTeamBondLv(t, 'trio') >= 2 && kong && lu && hui && avgHp < 0.25 && ['p_kong', 'p_lu', 'p_hui'].includes(hk))
    return { id: 'combo_trio', name: '君子固窮', partners: [kong, lu, hui], needTarget: false, desc: '全軍血量百分比反轉＋無敵2回合＋攻+60%（每場限1次）！' };
  if (!used.combo_kong_hui && getTeamBondLv(t, 'kong_hui') >= 2 && kong && hui && manhattan(kong.r, kong.c, hui.r, hui.c) === 1 && kong.qi >= reqM('p_kong','p_hui') && hui.qi >= reqM('p_kong','p_hui') && (hk === 'p_kong' || hk === 'p_hui'))
    return { id: 'combo_kong_hui', name: '吾與點也', partners: [kong, hui], needTarget: false, desc: '全軍滿血淨化、其餘友軍 +2 戰意＋全場聖光審判真傷（每場限1次）！' };
  if (!used.combo_kong_lu && getTeamBondLv(t, 'kong_lu') >= 2 && kong && lu && manhattan(kong.r, kong.c, lu.r, lu.c) === 1 && kong.qi >= reqM('p_kong','p_lu') && lu.qi >= reqM('p_kong','p_lu') && (hk === 'p_kong' || hk === 'p_lu'))
    return { id: 'combo_kong_lu', name: '死生有命', partners: [kong, lu], needTarget: true, desc: '雙人合攻 1.8× 穿防 50% 必暴斬首＋暈眩＋孔子瞬移（每場限1次）！' };
  if (!used.combo_gong_wo && getTeamBondLv(t, 'gong_wo') >= 2 && gong && wo && manhattan(gong.r, gong.c, wo.r, wo.c) <= 2 && gong.qi >= 4 && wo.qi >= 4 && (hk === 'p_gong' || hk === 'p_wo'))
    return { id: 'combo_gong_wo', name: '端木賜問', partners: [gong, wo], needTarget: true, desc: '扣除目標 45% 現血、戰意歸零＋懷疑人生 2 回合（每場限1次）！' };
  if (!used.combo_ziyou_zixia && getTeamBondLv(t, 'ziyou_zixia') >= 2 && ziyou && zixia && manhattan(ziyou.r, ziyou.c, zixia.r, zixia.c) <= 3 && ziyou.qi >= 4 && zixia.qi >= 4 && (hk === 'p_ziyou' || hk === 'p_zixia'))
    return { id: 'combo_ziyou_zixia', name: '文學雙璧', partners: [ziyou, zixia], needTarget: false, desc: '天籟聚攏全敵＋萬箭齊發全場打擊（每場限1次）！' };
  if (!used.combo_kong_nanzi && getTeamBondLv(t, 'kong_nanzi') >= 2 && kong && nanzi && manhattan(kong.r, kong.c, nanzi.r, nanzi.c) === 1 && kong.qi >= 4 && nanzi.qi >= 4 && (hk === 'p_kong' || hk === 'p_nanzi'))
    return { id: 'combo_kong_nanzi', name: '天厭之！', partners: [kong, nanzi], needTarget: false, desc: '全場敵軍混亂＋九天神雷轟擊（每場限1次）！' };
  if (!used.combo_lu_taishan && getTeamBondLv(t, 'lu_taishan') >= 2 && lu && taishan && manhattan(lu.r, lu.c, taishan.r, taishan.c) === 1 && lu.qi >= reqM('p_lu','p_taishan') && taishan.qi >= reqM('p_lu','p_taishan') && (hk === 'p_lu' || hk === 'p_taishan'))
    return { id: 'combo_lu_taishan', name: '以直報怨', partners: [lu, taishan], needTarget: true, desc: '白額猛虎衝陣造成範圍真傷＋大範圍暈眩（每場限1次）！' };
  if (!used.combo_min_boniu && getTeamBondLv(t, 'min_boniu') >= 2 && min && boniu && manhattan(min.r, min.c, boniu.r, boniu.c) === 1 && min.qi >= 4 && boniu.qi >= 4 && (hk === 'p_min' || hk === 'p_boniu'))
    return { id: 'combo_min_boniu', name: '冰心同命', partners: [min, boniu], needTarget: false, desc: '轉嫁全軍負面至 3 格敵軍並附極寒真傷，全隊獲厚盾（每場限1次）！' };
  if (!used.combo_zhonggong_ranyou && getTeamBondLv(t, 'zhonggong_ranyou') >= 2 && zhonggong && ranyou && manhattan(zhonggong.r, zhonggong.c, ranyou.r, ranyou.c) <= 2 && zhonggong.qi >= 4 && ranyou.qi >= 4 && (hk === 'p_zhonggong' || hk === 'p_ranyou'))
    return { id: 'combo_zhonggong_ranyou', name: '南面治賦', partners: [zhonggong, ranyou], needTarget: false, desc: '仲弓震地範圍嘲諷破防，冉有瞬召 2 座滿血箭塔齊射（每場限1次）！' };
  if (!used.combo_agu_yanzhengzai && getTeamBondLv(t, 'agu_yanzhengzai') >= 2 && agu && yanzhengzai && manhattan(agu.r, agu.c, yanzhengzai.r, yanzhengzai.c) <= 2 && agu.qi >= 4 && yanzhengzai.qi >= 4 && (hk === 'p_agu' || hk === 'p_yanzhengzai'))
    return { id: 'combo_agu_yanzhengzai', name: '清流聖庇', partners: [agu, yanzhengzai], needTarget: false, desc: '全軍大幅回血淨化，賦予全隊 80% 閃避反擊與反傷盾（每場限1次）！' };

  return null;
}


function getLockedComboHints(u, readyComboId = null) {
  if (!u || !isHumanControlledTeam(u.team) || u.isTower) return [];
  const uTeam = u.team, uHk = getHeroKey(u);
  const defs = [
    { bondId: 'kong_hui',    comboId: 'combo_kong_hui',    name: '吾與點也', ids: ['p_kong', 'p_hui'],   maxDist: 1, mode: 'qi' },
    { bondId: 'kong_lu',     comboId: 'combo_kong_lu',     name: '死生有命', ids: ['p_kong', 'p_lu'],    maxDist: 1, mode: 'qi' },
    { bondId: 'gong_wo',     comboId: 'combo_gong_wo',     name: '端木賜問', ids: ['p_gong', 'p_wo'],    maxDist: 2, mode: 'qi' },
    { bondId: 'ziyou_zixia', comboId: 'combo_ziyou_zixia', name: '文學雙璧', ids: ['p_ziyou', 'p_zixia'],maxDist: 3, mode: 'qi' },
    { bondId: 'trio',        comboId: 'combo_trio',        name: '君子固窮', ids: ['p_kong', 'p_lu', 'p_hui'], maxDist: 99, mode: 'lowhp' },
    { bondId: 'kong_nanzi',       comboId: 'combo_kong_nanzi',       name: '天厭之！', ids: ['p_kong', 'p_nanzi'],         maxDist: 1, mode: 'qi' },
    { bondId: 'lu_taishan',       comboId: 'combo_lu_taishan',       name: '以直報怨', ids: ['p_lu', 'p_taishan'],         maxDist: 1, mode: 'qi' },
    { bondId: 'min_boniu',        comboId: 'combo_min_boniu',        name: '冰心同命', ids: ['p_min', 'p_boniu'],          maxDist: 1, mode: 'qi' },
    { bondId: 'zhonggong_ranyou', comboId: 'combo_zhonggong_ranyou', name: '南面治賦', ids: ['p_zhonggong', 'p_ranyou'],   maxDist: 2, mode: 'qi' },
    { bondId: 'agu_yanzhengzai',  comboId: 'combo_agu_yanzhengzai',  name: '清流聖庇', ids: ['p_agu', 'p_yanzhengzai'],    maxDist: 2, mode: 'qi' }
  ];

  const hints = [];
  for (const d of defs) {
    if (!d.ids.includes(uHk)) continue;
    if (readyComboId && d.comboId === readyComboId) continue;

    const bondLv = getTeamBondLv(uTeam, d.bondId);
    const otherIds = d.ids.filter(id => id !== uHk);
    const otherUnits = otherIds.map(id => getTeamUnitByHero(uTeam, id));
    const allPartnersAlive = otherUnits.every(Boolean);

    let reason = '';
    let priority = 0;

    if (!allPartnersAlive) {
      const missingNames = otherIds.filter(id => !getTeamUnitByHero(uTeam, id)).map(id => DATA_UNITS[id]?.name || id).join('、');
      reason = `搭檔【${missingNames}】未在場`;
      priority = 1;
    } else if (bondLv < 2) {
      reason = `需營地束脩羈絆 Lv.2（目前 Lv.${bondLv}）`;
      priority = 2;
    } else if (u.silenceTurns > 0 || u.doubtTurns > 0) {
      reason = '沉默 / 懷疑中無法施放';
      priority = 4;
    } else if (d.mode === 'lowhp') {
      const aliveP = units.filter(p => p.team === uTeam && p.hp > 0 && !p.isTower);
      const avgPct = Math.round((aliveP.reduce((s, p) => s + p.hp / p.maxHp, 0) / Math.max(1, aliveP.length)) * 100);
      reason = `需全軍均血 < 25%（目前 ${avgPct}%）`;
      priority = 3;
    } else {
      const partner = otherUnits[0];
      const dist = manhattan(u.r, u.c, partner.r, partner.c);
      if (dist > d.maxDist) {
        reason = `需與【${partner.name}】距 ≤${d.maxDist} 格（目前 ${dist} 格）`;
        priority = 4;
      } else {
        const usedC = pvpState.usedCombos?.[uTeam]?.[d.comboId];
        reason = usedC ? '本場已施放過（每場限1次）' : `需雙人戰意≥4（${u.char}${u.qi} / ${partner.char}${partner.qi}）`;
        priority = 5;
      }
    }
    hints.push({ name: d.name, reason, priority });
  }
  hints.sort((a, b) => b.priority - a.priority);
  return hints.slice(0, 2);
}

function isEnemyShieldZocTile(r, c, movingUnit) {
  if (!movingUnit || movingUnit.team !== 'player') return false;
  if (hasJade(movingUnit, 'jade_minxing')) return false;
  return units.some(e =>
    e.team === 'enemy' && e.hp > 0 && e.enemyType === 'soldier' &&
    !e.stunned && e.sleepTurns <= 0 && e.frozenTurns <= 0 &&
    manhattan(r, c, e.r, e.c) === 1
  );
}

function getActiveOverwatchArchers() {
  return units.filter(e =>
    e.team === 'enemy' && e.hp > 0 && e.overwatch &&
    !e.stunned && e.sleepTurns <= 0 && e.frozenTurns <= 0
  );
}

function computeReachable(unit) {
  const maxMove = getEffectiveStats(unit).move, dist = new Map(), parent = new Map(), pq = [{ r: unit.r, c: unit.c, cost: 0 }];
  dist.set(keyOf(unit.r, unit.c), 0);
  const uHexW = getUnitHexKey(unit); const ignoreWater = (unit.equip && unit.equip.book === 'qian_zaodu') || hasJade(unit, 'jade_shizhe') || (isPvpBattle() && hasJade(unit, 'jade_minxing')) || getHeroKey(unit) === 'p_zhonggong' || uHexW === 'kan_kan' || uHexW === 'kan_li';
  while (pq.length) {
    pq.sort((a, b) => a.cost - b.cost); const cur = pq.shift();
    if (cur.cost > dist.get(keyOf(cur.r, cur.c))) continue;
    // v1.22 重盾【ZOC 阻滯】：踏入敵方盾兵周圍 1 格即停步，無法繞過切後排
    if (cur.cost > 0 && isEnemyShieldZocTile(cur.r, cur.c, unit)) continue;
    for (const [dr, dc] of [[-1,0],[1,0],[0,-1],[0,1]]) {
      const nr = cur.r+dr, nc = cur.c+dc;
      if (nr<0||nr>=GRID_SIZE||nc<0||nc>=GRID_SIZE||grid[nr][nc]===1||grid[nr][nc]===3) continue;
      const occ = getUnitAt(nr, nc); if (occ && occ.team !== unit.team) continue;
      const ncst = cur.cost + ((grid[nr][nc]===2 && !ignoreWater) ? 2 : 1);
      if (ncst <= maxMove) {
        const k = keyOf(nr, nc);
        if (!dist.has(k) || ncst < dist.get(k)) { dist.set(k, ncst); parent.set(k, keyOf(cur.r, cur.c)); pq.push({ r: nr, c: nc, cost: ncst }); }
      }
    }
  }
  const res = new Map();
  for (const [k, cost] of dist.entries()) {
    if (cost === 0) continue;
    const [r, c] = k.split(',').map(Number); if (getUnitAt(r, c)) continue;
    const path = []; let cur = k;
    while (cur && cur !== keyOf(unit.r, unit.c)) { const [pr, pc] = cur.split(',').map(Number); path.unshift({ r: pr, c: pc }); cur = parent.get(cur); }
    res.set(k, { cost, path });
  }
  return res;
}

function applyPvpTauntFilter(unit, targets) {
  if (!isPvpBattle() || targets.size === 0) return targets;
  const foeT = getFoeTeam(unit);
  const taunters = units.filter(e => e.team === foeT && e.hp > 0 && e.tauntTurns > 0 && e.stealthTurns <= 0 && manhattan(unit.r, unit.c, e.r, e.c) <= 3);
  if (!taunters.length) return targets;
  const locked = new Set();
  taunters.forEach(t => { const k = keyOf(t.r, t.c); if (targets.has(k)) locked.add(k); });
  return locked.size > 0 ? locked : targets;
}

function computeTargetable(unit, mode) {
  const targets = new Set(), s = getEffectiveStats(unit);
  if (mode === 'basic') {
    const minR = (isPvpBattle() && getHeroKey(unit) === 'p_zixia') ? 2 : 1;
    for (let r = 0; r < GRID_SIZE; r++) for (let c = 0; c < GRID_SIZE; c++) {
      const d = manhattan(unit.r, unit.c, r, c);
      if (d >= minR && d <= s.range) { const occ = getUnitAt(r, c); if (occ && occ.team !== unit.team) targets.add(keyOf(r, c)); }
    }
    return applyPvpTauntFilter(unit, targets);
  }
  const foeT = getFoeTeam(unit), allyT = getAllyTeam(unit);
  if (mode === 'combo') {
    const cb = getAvailableCombo(unit); if (!cb) return targets;
    if (!cb.needTarget) targets.add(keyOf(unit.r, unit.c));
    else units.filter(e => e.team !== allyT && e.hp > 0).forEach(e => targets.add(keyOf(e.r, e.c)));
    return cb.needTarget ? applyPvpTauntFilter(unit, targets) : targets;
  }
  const sk = DATA_SKILLS[mode === 'skill' ? unit.skillId : unit.ultId]; if (!sk) return targets;
  const rBonus = (getHex().rangeMod || 0) + (unit.sealRangeBonus || 0) + ((isPvpBattle() && getTeamCommander(unit.team) === 'p_zixia') ? 1 : 0);

  // 自身即時或全場技能
  if (['self_berserk','domain','fortress_stance','taunt_thorns','frost_domain','absorb_debuffs','detonate_debuffs','wucheng_buff','ya_music_all','nanzi_assassinate','counter_stance','revive_aura'].includes(sk.type)) {
    targets.add(keyOf(unit.r, unit.c));
    return targets;
  }
  if (sk.type === 'aoe_buff') {
    for (let r = 0; r < GRID_SIZE; r++) for (let c = 0; c < GRID_SIZE; c++) if (manhattan(unit.r, unit.c, r, c) <= sk.range) targets.add(keyOf(r, c));
  } else if (sk.type === 'charge_stun') {
    // 子路【暴虎馮河】無視地形阻礙直線衝鋒 4 格
    for (const [dr, dc] of [[-1, 0], [1, 0], [0, -1], [0, 1]]) for (let st = 1; st <= sk.range; st++) {
      const nr = unit.r + dr * st, nc = unit.c + dc * st;
      if (nr < 0 || nr >= GRID_SIZE || nc < 0 || nc >= GRID_SIZE) break;
      const occ = getUnitAt(nr, nc);
      if (occ && occ.team !== unit.team) targets.add(keyOf(nr, nc));
    }
  } else if (['heal_ap_aoe', 'link_guard', 'mother_shield'].includes(sk.type)) {
    const soloMin = (sk.type === 'link_guard' && isSoloHeroOnTeam(unit));
    units.filter(a => a.team === allyT && a.hp > 0 && !a.isTower && (sk.type !== 'link_guard' || soloMin || a.id !== unit.id) && manhattan(unit.r, unit.c, a.r, a.c) <= sk.range + rBonus)
      .forEach(a => targets.add(keyOf(a.r, a.c)));
  } else if (sk.type === 'bribe') {
    if (isPvpBattle()) {
      units.filter(e => e.team !== allyT && e.hp > 0 && manhattan(unit.r, unit.c, e.r, e.c) <= sk.range + rBonus)
        .forEach(e => targets.add(keyOf(e.r, e.c)));
    } else {
      const bribeCap = (unit.equip && unit.equip.weapon === 'ex_gong') ? 0.55 : 0.4;
      units.filter(e => e.team === foeT && e.hp > 0 && e.enemyType !== 'boss' && (e.hp / e.maxHp) <= bribeCap && manhattan(unit.r, unit.c, e.r, e.c) <= sk.range + rBonus)
        .forEach(e => targets.add(keyOf(e.r, e.c)));
    }
  } else if (['sleep', 'infight', 'mark_vuln', 'stealth_charm', 'three_tigers', 'agu_five_hits'].includes(sk.type)) {
    const minSkillR = (isPvpBattle() && sk.type === 'mark_vuln') ? 2 : 1;
    units.filter(e => e.team !== unit.team && e.hp > 0 && manhattan(unit.r, unit.c, e.r, e.c) >= minSkillR && manhattan(unit.r, unit.c, e.r, e.c) <= sk.range + rBonus)
      .forEach(e => targets.add(keyOf(e.r, e.c)));
  } else if (sk.type === 'harsh_tax_curse') {
    for (let r = 0; r < GRID_SIZE; r++) for (let c = 0; c < GRID_SIZE; c++)
      if (manhattan(unit.r, unit.c, r, c) >= 1 && manhattan(unit.r, unit.c, r, c) <= sk.range + rBonus)
        targets.add(keyOf(r, c));
  } else if (sk.type === 'line_true' || sk.type === 'full_line_arrow') {
    const maxLen = sk.type === 'full_line_arrow' ? 6 : sk.range;
    for (const [dr, dc] of [[-1, 0], [1, 0], [0, -1], [0, 1]]) for (let st = 1; st <= maxLen; st++) {
      const nr = unit.r + dr * st, nc = unit.c + dc * st;
      if (nr < 0 || nr >= GRID_SIZE || nc < 0 || nc >= GRID_SIZE) break;
      targets.add(keyOf(nr, nc));
    }
  } else if (sk.type === 'summon_chariots' || sk.type === 'build_tower') {
    for (let r = 0; r < GRID_SIZE; r++) for (let c = 0; c < GRID_SIZE; c++)
      if (manhattan(unit.r, unit.c, r, c) >= 1 && manhattan(unit.r, unit.c, r, c) <= sk.range && grid[r][c] !== 1 && grid[r][c] !== 3 && !getUnitAt(r, c))
        targets.add(keyOf(r, c));
  } else if (sk.type === 'siege_3x3') {
    for (let r = 0; r < GRID_SIZE; r++) for (let c = 0; c < GRID_SIZE; c++)
      if (manhattan(unit.r, unit.c, r, c) >= 1 && manhattan(unit.r, unit.c, r, c) <= sk.range + rBonus)
        targets.add(keyOf(r, c));
  }
  if (['charge_stun', 'bribe', 'sleep', 'infight', 'mark_vuln', 'stealth_charm', 'three_tigers', 'agu_five_hits'].includes(sk.type)) {
    return applyPvpTauntFilter(unit, targets);
  }
  return targets;
}

function setState(st) {
  gameState = st;
  const b = document.getElementById('stateBadge');
  if ((isOnlinePvp() || isAiPvpBattle()) && st === STATE.PLAYER_TURN) {
    const mine = isMyOnlineTurn();
    b.textContent = mine ? '輪到你' : (isAiPvpBattle() ? (activeStage?.isPracticeAi ? '電腦中' : '心魔中') : '對手中');
    b.className = 'pill ' + (mine ? 'player' : 'enemy');
  } else {
    b.textContent = st === STATE.PLAYER_TURN ? '我方' : (st === STATE.ENEMY_TURN ? '敵方' : '演出');
    b.className = 'pill ' + (st === STATE.PLAYER_TURN ? 'player' : st === STATE.ENEMY_TURN ? 'enemy' : 'busy');
  }
  const endBtn = document.getElementById('btnEndTurn');
  endBtn.disabled = (st !== STATE.PLAYER_TURN) || !isMyOnlineTurn();
  endBtn.textContent = isPvpBattle() ? (isMyOnlineTurn() ? '調息換手' : '對手回合') : '結束回合';
}

function canKongHexFlip(u) {
  if (!u || getHeroKey(u) !== 'p_kong' || u.team !== getActiveControlTeam()) return false;
  return Boolean(getTeamHexFlipRemaining(u.team) > 0 && !isTeamHexFlipUsed(u.team) && (u.qi || 0) >= 2 && !u.stunned && u.sleepTurns <= 0 && u.silenceTurns <= 0 && u.doubtTurns <= 0);
}
function canGongHexFlip(u) {
  if (!isPvpBattle() || !u || getHeroKey(u) !== 'p_gong' || u.team !== getActiveControlTeam()) return false;
  return Boolean((pvpState.gongHexFlipRemaining?.[u.team] || 0) > 0 && !isTeamHexFlipUsed(u.team) && getTeamGold(u.team) >= 300 && !u.stunned && u.sleepTurns <= 0 && u.silenceTurns <= 0 && u.doubtTurns <= 0);
}

function openInPlaceCmdMenu() {
  const u = getUnitById(selectedUnitId);
  if (!u || u.team !== getActiveControlTeam() || (u.ap <= 0 && !canKongHexFlip(u) && !canGongHexFlip(u))) return;
  actionMode = 'move';
  pendingAction = null;
  targetableTiles.clear();
  showCmdPopover = true;
  if (isTileNearEdge(u.r, u.c)) focusCameraOn(u.r, u.c);
  renderAll();
}

function cancelPendingAction() {
  pendingAction = null;
  const u = getUnitById(selectedUnitId);
  if (u && u.team === getActiveControlTeam() && !u.acted && u.ap > 0) {
    actionMode = 'move';
    targetableTiles.clear();
    if (u.moved) { showCmdPopover = true; }
    else { reachableTiles = computeReachable(u); showCmdPopover = false; }
  }
  renderAll();
}

let actionLockBusy = false;
function confirmPendingAction() {
  if (actionLockBusy || !pendingAction || gameState !== STATE.PLAYER_TURN) return;
  const u = getUnitById(pendingAction.unitId);
  if (!u) { pendingAction = null; renderAll(); return; }
  const { mode, r, c } = pendingAction;
  const movePathToSend = (pendingMove && pendingMove.unitId === u.id && pendingMove.path) ? pendingMove.path : [];
  pendingAction = null;
  showCmdPopover = false;
  if (isOnlinePvp() && !onlinePvp.isReplaying) {
    const rngSeed = Math.floor(Math.random() * 2147483647) + 1;
    const reqId = `c_${Date.now()}_${Math.floor(Math.random() * 9999)}`;
    onlineCombatRng = makeFloorRng(rngSeed);
    onlinePvp.activeRemoteEvent = { reqId, rngSeed };
    sendOnlinePvpEvent({ type: 'action', unitId: u.id, movePath: movePathToSend, mode, tr: r, tc: c, rngSeed, reqId });
  }
  executePlayerAction(u, mode, r, c);
}

function onTileClick(r, c) {
  if (gameState !== STATE.PLAYER_TURN) return;
  const clicked = getUnitAt(r, c), sel = getUnitById(selectedUnitId), k = keyOf(r, c);
  if (isOnlinePvp() && !isMyOnlineTurn()) {
    selectedUnitId = clicked ? clicked.id : null;
    reachableTiles.clear(); targetableTiles.clear(); showCmdPopover = false; pendingAction = null;
    renderAll();
    return;
  }

  // 階段 3：已選擇招式 -> 點擊目標（首次進入預覽確認態，再次點擊同一格正式出招）
  if (sel && ['basic','skill','ult','combo'].includes(actionMode) && targetableTiles.has(k)) {
    if (pendingAction && pendingAction.unitId === sel.id && pendingAction.mode === actionMode && pendingAction.r === r && pendingAction.c === c) {
      confirmPendingAction();
    } else {
      pendingAction = { unitId: sel.id, mode: actionMode, r, c };
      if (isTileNearEdge(r, c)) focusCameraOn(r, c);
      renderAll();
    }
    return;
  }

  // 若正在預覽確認態卻點了非目標格 -> 取消預覽
  if (pendingAction) {
    cancelPendingAction();
    return;
  }

  // 階段 2：點擊藍格移動 -> 自動跟隨鏡頭並彈出古風指令浮窗
  if (sel && actionMode === 'move' && reachableTiles.has(k)) {
    moveUnitSmooth(sel, reachableTiles.get(k).path, true);
    return;
  }

  // 階段 1：點選角色（若有未完成的悔步，切換角色前不強制清除，但關閉浮窗）
  if (clicked) {
    const alreadySel = (selectedUnitId === clicked.id);
    selectedUnitId = clicked.id;
    if (clicked.isNeutral && alreadySel) {
      openNeutralBeastDetail(clicked.id);
    }
    actionMode = 'move';
    pendingAction = null;
    targetableTiles.clear();
    if (clicked.team === getActiveControlTeam() && !clicked.stunned && clicked.sleepTurns <= 0 && (clicked.ap > 0 || clicked.postMoveOnly || canKongHexFlip(clicked) || canGongHexFlip(clicked))) {
      if ((clicked.ap > 0 || clicked.postMoveOnly) && !clicked.moved) {
        reachableTiles = computeReachable(clicked);
        showCmdPopover = false;
      } else {
        reachableTiles.clear();
        showCmdPopover = true;
      }
    } else {
      reachableTiles.clear();
      showCmdPopover = false;
    }
    if (isTileNearEdge(clicked.r, clicked.c)) focusCameraOn(clicked.r, clicked.c);
  } else {
    const clickedSeal = getHexSealAt(r, c);
    selectedUnitId = null;
    actionMode = 'move';
    pendingAction = null;
    showCmdPopover = false;
    reachableTiles.clear();
    targetableTiles.clear();
    if (clickedSeal) openHexSealDetail(clickedSeal);
  }
  renderAll();
}

function selectMode(mode) {
  if (gameState !== STATE.PLAYER_TURN) return;
  const u = getUnitById(selectedUnitId);
  if (!u || u.team !== getActiveControlTeam() || u.acted || u.ap <= 0) return;

  showCmdPopover = false;
  pendingAction = null;

  if (mode === 'combo') {
    const cb = getAvailableCombo(u); if (!cb) return;
    activeComboDef = cb;
    if (!cb.needTarget) {
      actionMode = 'combo';
      targetableTiles = new Set([keyOf(u.r, u.c)]);
      pendingAction = { unitId: u.id, mode: 'combo', r: u.r, c: u.c };
      renderAll();
      return;
    }
  } else if (mode === 'ult') {
    const sk = DATA_SKILLS[u.ultId];
    if (!sk || u.silenceTurns > 0 || u.doubtTurns > 0 || (isPvpBattle() && u.confusedTurns > 0) || (u.ultCd || 0) > 0 || u.ultUsedThisRound || u.qi < (sk.qiCost || 4) || (getTeamGold(u.team) < getEffectiveSkillGoldCost(u, sk))) return;
    if (['self_berserk','domain','taunt_thorns','frost_domain','detonate_debuffs','ya_music_all','nanzi_assassinate','revive_aura'].includes(sk.type)) {
      actionMode = 'ult';
      targetableTiles = new Set([keyOf(u.r, u.c)]);
      pendingAction = { unitId: u.id, mode: 'ult', r: u.r, c: u.c };
      renderAll();
      return;
    }
  } else if (mode === 'skill') {
    const sk = DATA_SKILLS[u.skillId];
    if (!sk || u.silenceTurns > 0 || u.doubtTurns > 0 || (isPvpBattle() && u.confusedTurns > 0) || (u.skillCd || 0) > 0 || u.qi < (sk.qiCost || 2) || (sk.goldCost && getTeamGold(u.team)<sk.goldCost)) return;
    if (['fortress_stance','absorb_debuffs','wucheng_buff','counter_stance'].includes(sk.type)) {
      actionMode = 'skill';
      targetableTiles = new Set([keyOf(u.r, u.c)]);
      pendingAction = { unitId: u.id, mode: 'skill', r: u.r, c: u.c };
      renderAll();
      return;
    }
  }

  actionMode = mode;
  reachableTiles.clear();
  targetableTiles = computeTargetable(u, mode);
  if (targetableTiles.size === 0) {
    spawnFloatText(u.r, u.c, '範圍內無目標', 'info');
    actionMode = 'move';
    showCmdPopover = true;
  }
  renderAll();
}

function doWait() {
  if (gameState !== STATE.PLAYER_TURN) return;
  const u = getUnitById(selectedUnitId);
  if (!u || u.team !== getActiveControlTeam() || u.ap <= 0 || u.acted) return;
  const movePathToSend = (pendingMove && pendingMove.unitId === u.id && pendingMove.path) ? pendingMove.path : [];
  if (isOnlinePvp() && !onlinePvp.isReplaying) {
    sendOnlinePvpEvent({ type: 'wait', unitId: u.id, movePath: movePathToSend });
  }
  pendingMove = null; pendingAction = null; showCmdPopover = false;
  clearUnitTempSealBuffs(u);
  u.ap = Math.max(0, u.ap - 1);
  u.postMoveOnly = false;
  u.hasActedThisTurn = true;
  const healAmt = applyHealAmount(u, Math.max(12, Math.round(u.maxHp * 0.10)));
  const debKeys = ['defBreakTurns','burnTurns','internalBleedTurns','vulnerableTurns','confusedTurns','frozenTurns','silenceTurns','shakenTurns','doubtTurns','grievousTurns','atkDownTurns'];
  let cleansed = false;
  for (const dk of debKeys) { if ((u[dk] || 0) > 0) { u[dk] = 0; if (dk === 'burnTurns') u.burnStacks = 0; cleansed = true; break; } }
  AudioManager.play('guqin');
  spawnFloatText(u.r, u.c, `調息+${healAmt}血${cleansed ? '/淨化' : ''}`, 'heal');
  addLog(`${u.name} 待機調息，回復 ${healAmt} HP${cleansed ? ' 並淨化 1 個負面狀態' : ''}。`, u.team);
  targetableTiles.clear(); actionMode = 'move';
  if (u.ap > 0) {
    u.moved = false; u.acted = false;
    reachableTiles = computeReachable(u);
  } else {
    u.moved = true; u.acted = true;
    reachableTiles.clear();
  }
  renderAll();
  if (isPvpBattle()) advancePvpTurnAfterAction(u);
}

async function moveUnitSmooth(unit, path, isPlayer) {
  setState(STATE.ANIMATION_BUSY);
  showCmdPopover = false; pendingAction = null;
  if (isPlayer && !unit.postMoveOnly) pendingMove = { unitId: unit.id, origR: unit.r, origC: unit.c, origFacingLeft: unit.facingLeft, prevAp: unit.ap, path: path.map(p => ({ r: p.r, c: p.c })) };
  unit.animState = 'walk'; unit.animFrame = 0; reachableTiles.clear(); targetableTiles.clear();
  renderGrid(); renderFloatingUi(); renderPreviewBanner();
  let stepsWalked = 0;
  for (const step of path) {
    if (step.c < unit.c) unit.facingLeft = true; else if (step.c > unit.c) unit.facingLeft = false;
    unit.r = step.r; unit.c = step.c;
    stepsWalked++;
    AudioManager.play('move');
    renderUnits();
    focusCameraOn(step.r, step.c);
    await sleep(145);

    // v1.22 敵軍弓手【張弓警戒】攔截射擊
    if (isPlayer && !unit.isTower && unit.stealthTurns <= 0 && unit.hp > 0 && !hasJade(unit, 'jade_minxing')) {
      const owArchers = getActiveOverwatchArchers().filter(a => manhattan(a.r, a.c, unit.r, unit.c) <= getEffectiveStats(a).range);
      for (const archer of owArchers) {
        if (unit.hp <= 0) break;
        archer.overwatch = false;
        pendingMove = null; // 觸發伏擊戰鬥後不可悔步
        focusCameraOn(archer.r, archer.c);
        spawnFloatText(archer.r, archer.c, '🏹 張弓攔截！', 'dmg');
        await playAnimWithHitSync(archer, 'attack', async () => {
          await playAttackVfx(archer, unit);
          const owDmg = calcDamage(getEffectiveStats(archer).atk * 0.85, getEffectiveStats(unit).def, false, unit);
          await applyDamage(unit, owDmg, false, false, archer);
          if (unit.hp > 0) {
            if (unit.shield > 0 && isJadeAwakened(unit, 'jade_houde')) {
              spawnFloatText(unit.r, unit.c, '厚德免破防！', 'taiji');
            } else {
              unit.defBreakTurns = Math.max(unit.defBreakTurns, 2);
              spawnFloatText(unit.r, unit.c, '警戒破防！', 'info');
            }
          }
          addLog(`⚠ ${archer.name} 觸發【張弓警戒】攔截移動中的 ${unit.name}，造成 ${owDmg} 傷並附加破防！`, 'enemy');
        });
        renderGrid(); renderUnits();
        await sleep(120);
      }
      if (unit.hp <= 0) {
        if (!checkVictoryOrDefeat()) {
          selectedUnitId = null;
          setState(STATE.PLAYER_TURN);
          renderAll();
        }
        return;
      }
    }
  }
  unit.animState = 'idle'; unit.animFrame = 0; updateUnitVisualFrame(unit);
  if (stepsWalked > 0 && unit.hp > 0) {
    if (tryPickupHexSealAt(unit, unit.r, unit.c, isPlayer && !unit.postMoveOnly)) {
      renderUnits();
    }
  }
  if (isPlayer) {
    unit.moved = true;
    unit.moveDistThisTurn = (unit.moveDistThisTurn || 0) + stepsWalked;
    if (stepsWalked > 0 && isEnemyShieldZocTile(unit.r, unit.c, unit)) {
      spawnFloatText(unit.r, unit.c, '🛡 盾陣阻滯！', 'info');
    }
    updateGoalProgress();
    if (checkVictoryOrDefeat()) {
      pendingMove = null;
      showCmdPopover = false;
      return;
    }
    if (unit.postMoveOnly) {
      // 打帶跑純撤退位移完成（含《雷厲風行》本命震覺醒）
      unit.postMoveOnly = false;
      pendingMove = null;
      showCmdPopover = false;
      if (isJadeAwakened(unit, 'jade_leili')) {
        unit.dodgeTurns = Math.max(unit.dodgeTurns, 1);
        unit.leiliDodgeBoost = true;
        gainMorale(unit, 1);
        spawnFloatText(unit.r, unit.c, '雷厲閃避+35%/+1戰意', 'taiji');
      }
      if (isOnlinePvp() && !onlinePvp.isReplaying) {
        sendOnlinePvpEvent({ type: 'post_move', unitId: unit.id, movePath: path.map(p => ({ r: p.r, c: p.c })) });
      }
      if (isPvpBattle()) { await advancePvpTurnAfterAction(unit); return; }
    } else {
      // v1.22 1 AP ＝ 1 次移動 ＋ 1 次行動：移動不消耗 AP，走完直接彈出指令窗
      showCmdPopover = true;
    }
    focusCameraOn(unit.r, unit.c);
    setState(STATE.PLAYER_TURN);
    renderAll();
  }
}

function countUnitDebuffs(u) {
  let n = 0;
  if (u.stunned) n++;
  if (u.delayedStun) n++;
  if (u.sleepTurns > 0) n++;
  if (u.defBreakTurns > 0) n++;
  if (u.burnTurns > 0) n++;
  if (u.internalBleedTurns > 0) n++;
  if (u.vulnerableTurns > 0) n++;
  if (u.confusedTurns > 0) n++;
  if (u.frozenTurns > 0) n++;
  if (u.silenceTurns > 0) n++;
  if (u.shakenTurns > 0) n++;
  if (u.doubtTurns > 0) n++;
  if (u.grievousTurns > 0) n++;
  return n;
}
function clearUnitDebuffs(u) {
  const beforeCnt = countUnitDebuffs(u) + (u.atkDownTurns > 0 ? 1 : 0);
  u.stunned = false; u.delayedStun = false; u.sleepTurns = 0; u.defBreakTurns = 0; u.burnTurns = 0; u.burnStacks = 0;
  u.internalBleedTurns = 0; u.vulnerableTurns = 0; u.confusedTurns = 0; u.frozenTurns = 0;
  u.silenceTurns = 0; u.shakenTurns = 0; u.doubtTurns = 0; u.grievousTurns = 0; u.atkDownTurns = 0;
  if (beforeCnt > 0 && isPvpBattle() && getTeamCommander(u.team) === 'p_boniu' && !u.boniuCmdCleanseUsed) {
    u.boniuCmdCleanseUsed = true;
    gainMorale(u, 1, '克疾');
  }
}


// v1.42 反擊系統重構：全體統一「普攻反擊 / 克己防禦」二選一，僅特定 5 角享有特權反擊機制
function getCounterSkillEligibility(defender, attacker) {
  if (!defender || getHeroKey(defender) !== 'p_wo') return { available: false, reason: '僅宰我擁有專屬反擊選單' };
  if (defender.silenceTurns > 0 || defender.doubtTurns > 0 || (isPvpBattle() && defender.confusedTurns > 0)) {
    return { available: false, reason: '沉默/混亂中無法反唇相譏' };
  }
  if ((defender.retortCd || 0) > 0) return { available: false, reason: `冷卻中（剩 ${defender.retortCd} 回合）` };
  const dist = manhattan(defender.r, defender.c, attacker.r, attacker.c);
  const rBonus = (getHex().rangeMod || 0) + ((isPvpBattle() && getTeamCommander(defender.team) === 'p_zixia') ? 1 : 0);
  if (dist > 3 + rBonus) return { available: false, reason: '敵軍超出 3 格射程' };
  return {
    available: true,
    sk: { name: '反唇相譏', type: 'wo_retort', qiCost: 0, range: 3, desc: '令進攻者沉默 1 回合並挫銳 -1 階（CD 2）！' },
    qiCost: 0
  };
}

let counterResolveFn = null;
function resolveCounterChoice(choice) {
  closeModal('counterModal');
  if (counterResolveFn) {
    const fn = counterResolveFn;
    counterResolveFn = null;
    fn(choice);
  }
}

function promptPlayerCounter(attacker, defender, isCrush = false) {
  return new Promise(resolve => {
    counterResolveFn = resolve;
    const hex = getHex();
    const syn = getActiveSynergies();
    const eStats = getEffectiveStats(attacker);
    const dStats = getEffectiveStats(defender);
    const dist = manhattan(attacker.r, attacker.c, defender.r, defender.c);
    const incomingMult = isCrush ? 1.35 : 1.0;
    const estIncoming = calcDamage(eStats.atk * incomingMult, dStats.def, false, defender, attacker);
    const kejiPct = getKejiDefendPct(defender);
    const kejiQi = defender.kejiQiUsedThisRound ? 0 : 1;
    const estDefend = Math.max(1, Math.round(estIncoming * getKejiDefendMult(defender)));

    // 普攻反擊資格
    const basicSk = defender.basicId ? DATA_SKILLS[defender.basicId] : null;
    const minDefR = (isPvpBattle() && getHeroKey(defender) === 'p_zixia') ? 2 : 1;
    const canBasic = Boolean(basicSk && dist >= minDefR && dist <= dStats.range);
    const hkDef = getHeroKey(defender);
    let estBasicDmg = 0;
    if (canBasic) {
      const effYY = getEffectiveYinYang(defender);
      const elemM = Math.max(effYY.includes('陰') ? hex.yinBoost : 1, effYY.includes('陽') ? hex.yangBoost : 1);
      let pen = (syn.earthSky && hkDef === 'p_kong') ? 0.30 : 0;
      if (basicSk.type === 'armor_pierce') pen = Math.max(pen, 0.45);
      if (hkDef === 'p_lu' && defender.hp < defender.maxHp * 0.5) pen = Math.max(pen, 0.30);
      let mult = basicSk.mult || 1.0;
      if (getTeamCommander(defender.team) === 'p_lu') mult *= 1.15;
      if (basicSk.type === 'yan_purify') mult *= getYanPurifyMult(attacker);
      estBasicDmg = calcDamage(dStats.atk * mult * elemM, eStats.def * (1 - pen), false, attacker, defender);
    }

    // 宰我專屬特權反擊【反唇相譏】
    const skCheck = getCounterSkillEligibility(defender, attacker);
    let skillBtnHtml = '';
    if (hkDef === 'p_wo') {
      const costStr = (defender.retortCd || 0) > 0 ? `CD ${defender.retortCd}` : '免費・CD 2';
      skillBtnHtml = `
        <button class="counter-choice-btn skill" ${skCheck.available ? '' : 'disabled'} onclick="resolveCounterChoice('skill')">
          <div class="counter-choice-top">
            <span>✦ 特權反擊・反唇相譏</span>
            <span style="font-size:0.72rem; color:#ecd29b;">${costStr}</span>
          </div>
          <div class="counter-choice-sub">${skCheck.available ? '令對手沉默 1 回合＋挫銳 -1 階（CD 2）！' : `無法施放：${skCheck.reason}`}</div>
        </button>`;
    }

    let passiveNoteHtml = '';
    if (defender.lockHpTurns > 0) {
      passiveNoteHtml = `<div class="counter-passive-note">★ 【結纓而死】生效中：受擊後將額外多觸發 1 次 150% 狂暴反擊！</div>`;
    } else if (defender.dodgeCounterTurns > 0) {
      passiveNoteHtml = `<div class="counter-passive-note">★ 【贈佩試心】生效中：閃避成功時將額外多觸發 1 次 160% 機鋒反擊，挫銳對手 -1 階且自身 +1 階戰意！</div>`;
    } else if (hkDef === 'p_lu' && defender.hp < defender.maxHp * 0.5) {
      passiveNoteHtml = `<div class="counter-passive-note">★ 【不屈反刺】血量低於 50%，普攻反擊附帶 30% 穿防！</div>`;
    } else if (hkDef === 'p_zhonggong' && (defender.fortressTurns > 0 || defender.thornsShield > 0)) {
      passiveNoteHtml = `<div class="counter-passive-note">★ 【南面震退】普攻反擊將近戰對手擊退 1 格並附加角力反傷！</div>`;
    }

    const body = document.getElementById('counterModalBody');
    body.innerHTML = `
      <div class="counter-matchup">
        <div class="counter-side">
          <div style="display:flex; align-items:center; gap:6px;">
            ${buildAvatarHtml(attacker.tplKey || attacker.id, 'sm', true)}
            <div>
              <div style="font-size:0.68rem; color:#e86b64; font-weight:800;">進攻敵軍</div>
              <div style="font-family:var(--font-serif); font-size:0.86rem; font-weight:900;">${attacker.name}</div>
            </div>
          </div>
          <div style="font-size:0.69rem; color:#cfc7b8; margin-top:2px;">HP ${attacker.hp}/${attacker.maxHp}｜攻 ${eStats.atk}</div>
        </div>
        <div class="counter-vs">VS</div>
        <div class="counter-side right">
          <div style="display:flex; align-items:center; gap:6px; flex-direction:row-reverse;">
            ${buildAvatarHtml(defender.tplKey || defender.id, 'sm', true)}
            <div>
              <div style="font-size:0.68rem; color:#8ec9c2; font-weight:800;">我方迎敵（距${dist}格）</div>
              <div style="font-family:var(--font-serif); font-size:0.86rem; font-weight:900;">${defender.name}</div>
            </div>
          </div>
          <div style="font-size:0.69rem; color:#cfc7b8; margin-top:2px;">HP ${defender.hp}/${defender.maxHp}｜戰意 ${defender.qi}/5</div>
        </div>
      </div>
      <div class="counter-warn-box">
        ${isCrush ? '⚠ 敵將施展<strong>【破陣重擊】</strong>（135%傷＋破防）！<br>' : ''}
        預計承受傷害：<strong style="color:#ff7b75;">${estIncoming}</strong>（防禦可降至 <strong style="color:#79c997;">${estDefend}</strong>）
        ${defender.hp <= estIncoming && defender.lockHpTurns <= 0 && !defender.fatalShield && defender.invincibleTurns <= 0 ? '｜<strong style="color:#ff4d4f;">⚠ 致命危險！</strong>' : ''}
      </div>
      ${passiveNoteHtml}
      <div class="counter-choice-list">
        <button class="counter-choice-btn basic" ${canBasic ? '' : 'disabled'} onclick="resolveCounterChoice('basic')">
          <div class="counter-choice-top">
            <span>⚔ 普攻反擊・${basicSk ? basicSk.name : '普攻'}</span>
            <span style="font-size:0.72rem; color:#8ec9c2;">${canBasic ? `預計 ${estBasicDmg} 傷` : `射程外（需≤${dStats.range}格）`}</span>
          </div>
          <div class="counter-choice-sub">${canBasic ? '100% 完整傷害反擊（受擊存活後立刻反打）' : '敵軍超出我方普攻射程，無法普攻反擊'}</div>
        </button>
        ${skillBtnHtml}
        <button class="counter-choice-btn defend" onclick="resolveCounterChoice('defend')">
          <div class="counter-choice-top">
            <span>🛡 克己防禦（不反擊）</span>
            <span style="font-size:0.72rem; color:#79c997;">本次減傷 ${kejiPct}%｜免控免破防｜${kejiQi > 0 ? '+1戰意' : '本回合已漲意'}</span>
          </div>
          <div class="counter-choice-sub">${kejiQi > 0 ? '穩固防線大幅減傷、免疫本次攻擊的控場與破防，並累積 +1 階戰意（每大回合限 1 次）！' : '穩固防線大幅減傷、免疫本次攻擊的控場與破防（本大回合克己漲意次數已用畢）！'}</div>
        </button>
      </div>`;
    document.getElementById('counterModal').classList.add('show');
    refreshAllSpriteCanvases();
  });
}

async function executePlayerCounter(defender, attacker, choice) {
  if (!defender || !attacker || defender.hp <= 0 || attacker.hp <= 0) return;
  if (defender.stunned || defender.sleepTurns > 0) return;
  const hex = getHex(), syn = getActiveSynergies(), stats = getEffectiveStats(defender);
  if (attacker.c < defender.c) defender.facingLeft = true; else if (attacker.c > defender.c) defender.facingLeft = false;

  if (choice === 'basic') {
    const sk = DATA_SKILLS[defender.basicId]; if (!sk) return;
    const hkDef = getHeroKey(defender);
    // v3.0 普攻反擊不額外漲戰意，需靠主動普攻或克己防禦
    spawnFloatText(defender.r, defender.c, '⚔ 迎擊反打！', 'taiji');
    await playAnimWithHitSync(defender, 'attack', async () => {
      await playLunge(defender, attacker.r, attacker.c);
      const effYY = getEffectiveYinYang(defender);
      const elemM = Math.max(effYY.includes('陰') ? hex.yinBoost : 1, effYY.includes('陽') ? hex.yangBoost : 1);
      let pen = (syn.earthSky && hkDef === 'p_kong') ? 0.30 : 0;
      if (sk.type === 'armor_pierce') pen = Math.max(pen, 0.45);
      if (hkDef === 'p_lu' && defender.hp < defender.maxHp * 0.5) { pen = Math.max(pen, 0.30); spawnFloatText(defender.r, defender.c, '不屈穿防30%', 'taiji'); }
      if (hasJade(defender, 'jade_buqi') && attacker.hp >= attacker.maxHp * 0.95) pen = Math.max(pen, 0.30);
      if (hasJade(defender, 'jade_shashen') && defender.hp < defender.maxHp * 0.40) pen = Math.max(pen, 0.30);
      if (getTeamCommander(defender.team) === 'p_lu' && (sk.range || 1) <= 1) pen = Math.max(pen, 0.15);
      let mult = sk.mult || 1.0;
      if (hasJade(defender, 'jade_budong')) mult *= 1.40;
      if (getUnitHexKey(defender) === 'gen_gen') mult *= 1.30;
      if (getTeamCommander(defender.team) === 'p_lu') mult *= 1.15;
      if (sk.type === 'yan_purify') mult *= getYanPurifyMult(attacker);
      if (sk.type === 'taishan_wail') {
        const stacks = (attacker.buffTurns > 0 ? 1 : 0) + (attacker.shield > 0 ? 1 : 0) + countUnitDebuffs(attacker);
        mult *= (1 + stacks * 0.25);
      }
      const minxingBonus = (hasJade(defender, 'jade_minxing') && (attacker.hp < attacker.maxHp || countUnitDebuffs(attacker) > 0)) ? 0.20 : 0;
      const critChance = hex.critRate + (defender.bonusCrit || 0) + (sk.extraCrit || 0) + (defender.hasteBuffTurns > 0 ? 0.2 : 0) + minxingBonus + getTeamCmdCritBonus(defender.team);
      const forceCrit = Boolean(hasJade(defender, 'jade_buqi') && attacker.hp >= attacker.maxHp * 0.95);
      const isCrit = forceCrit || (combatRandom() < critChance);
      let dmg = calcDamage(stats.atk * mult * elemM, getEffectiveStats(attacker).def * (1 - pen), isCrit, attacker);
      if (isPvpBattle() && defender.confusedTurns > 0) { dmg = Math.max(1, Math.round(dmg * 0.65)); }
      if (hasActiveAffix('no_impose')) dmg = Math.round(dmg * 1.3);
      if (isPvpBattle() && hasJade(attacker, 'jade_minxing')) {
        dmg = Math.max(1, Math.round(dmg * 0.65));
        spawnFloatText(attacker.r, attacker.c, '敏於行・反傷-35%', 'info');
      }
      await playAttackVfx(defender, attacker); if (isCrit) triggerHitstop(60);
      await applyDamage(attacker, dmg, isCrit, false, defender);
      if (hasJade(defender, 'jade_budong')) defender.defStanceTurns = Math.max(defender.defStanceTurns, 1);
      // 灼燒已統一由 applyDamage() 依來源疊加結算

      if (sk.type === 'kong_adaptive' && attacker.hp > 0) {
        if (attacker.enemyType === 'soldier') { attacker.defBreakTurns = 2; spawnFloatText(attacker.r, attacker.c, '數・破防', 'info'); }
        else { attacker.silenceTurns = 1; spawnFloatText(attacker.r, attacker.c, '禮・沉默', 'info'); }
        drainEnemyShaQi(attacker, 15);
      }
      if (sk.type === 'hui_echo' && attacker.hp > 0 && countUnitDebuffs(attacker) > 0) {
        spawnFloatText(attacker.r, attacker.c, '聞一知十！', 'taiji');
        await applyDamage(attacker, dmg, false, false, null);
      }
      if (sk.type === 'damage_gold' && combatRandom() < 0.5) { addTeamGold(defender.team, 120); spawnFloatText(defender.r, defender.c, '+120兩', 'taiji'); }
      if (sk.type === 'min_guard') { defender.defStanceTurns = 1; if (attacker.hp > 0) { attacker.atkDownTurns = Math.max(attacker.atkDownTurns || 0, 1); spawnFloatText(attacker.r, attacker.c, '降攻-20%', 'info'); } }
      if (sk.type === 'boniu_bleed' && attacker.hp > 0) { attacker.internalBleedTurns = 3; spawnFloatText(attacker.r, attacker.c, '內傷！', 'info'); }
      if (sk.type === 'wo_confuse' && attacker.hp > 0 && combatRandom() < 0.4) { attacker.confusedTurns = 1; spawnFloatText(attacker.r, attacker.c, '混亂！', 'info'); drainEnemyShaQi(attacker, 20); }
      if (sk.type === 'ziyou_song') {
        const needy = units.filter(a => a.team === defender.team && a.hp > 0 && !a.isTower && manhattan(a.r, a.c, attacker.r, attacker.c) <= 2).sort((a, b) => (a.hp / a.maxHp) - (b.hp / b.maxHp))[0];
        if (needy) { const h = applyHealAmount(needy, Math.round(Math.max(18, needy.maxHp * 0.12) * hex.healMult)); spawnFloatText(needy.r, needy.c, `弦歌+${h}`, 'heal'); }
      }
      if (sk.type === 'nanzi_chime' && attacker.hp > 0) { attacker.defBreakTurns = 2; spawnFloatText(attacker.r, attacker.c, '心神失守', 'info'); drainEnemyShaQi(attacker, 20); }
      if (sk.type === 'yan_purify' && attacker.hp > 0 && isYanPurifyBoost(attacker)) {
        if (isHumanControlledTeam(attacker.team)) loseMorale(attacker, 1, '禮容挫銳');
        else drainEnemyShaQi(attacker, 40, '禮容化煞');
      }
      if (sk.type === 'agu_dodge') { defender.dodgeTurns = 1; }
      if (isPvpBattle() && getTeamCommander(defender.team) === 'p_wo' && attacker.hp > 0 && combatRandom() < 0.35) {
        loseMorale(attacker, 1, '折衝挫銳');
      }
      if (hkDef === 'p_zhonggong' && (defender.fortressTurns > 0 || defender.thornsShield > 0) && attacker.hp > 0 && manhattan(defender.r, defender.c, attacker.r, attacker.c) <= 1) {
        if (!isImmuneToKnockback(attacker)) {
          const kr = attacker.r + Math.sign(attacker.r - defender.r), kc = attacker.c + Math.sign(attacker.c - defender.c);
          if (kr >= 0 && kr < GRID_SIZE && kc >= 0 && kc < GRID_SIZE && grid[kr][kc] === 0 && !getUnitAt(kr, kc)) {
            attacker.r = kr; attacker.c = kc; renderUnits();
            spawnFloatText(attacker.r, attacker.c, '南面震退！', 'taiji');
          }
        }
        const thBonus = Math.max(12, Math.round(stats.def * 0.45));
        spawnFloatText(attacker.r, attacker.c, `角力反傷-${thBonus}`, 'dmg');
        await applyDamage(attacker, thBonus, false, true, defender);
      }

      if (defender.equip && defender.equip.weapon === 'bamboo_slip') {
        units.filter(e => e.team !== defender.team && e.hp > 0 && manhattan(e.r, e.c, attacker.r, attacker.c) <= 1).forEach(v => { v.defBreakTurns = 2; });
      }
      if (getUnitHexKey(defender) === 'zhen_xun' && (defender.skillCd || 0) > 0) {
        defender.skillCd = Math.max(0, defender.skillCd - 1);
        spawnFloatText(defender.r, defender.c, '雷風恆CD-1', 'taiji');
      }
      triggerDuiGenSympathy(defender);
      addLog(`⚔ ${defender.name} 以【${sk.name}】反擊 ${attacker.name}，造成 ${dmg} 傷！`, 'player');
    });
  } else if (choice === 'skill' && getHeroKey(defender) === 'p_wo') {
    defender.retortCd = 2;
    await playAnimWithHitSync(defender, 'cast', async () => {
      AudioManager.play('bell');
      spawnVfx(attacker.r, attacker.c, true, '反唇相譏！');
      attacker.silenceTurns = Math.max(attacker.silenceTurns, 1);
      loseMorale(attacker, 1, '反唇挫銳');
      if (getUnitHexKey(defender) === 'zhen_xun' && (defender.skillCd || 0) > 0) {
        defender.skillCd = Math.max(0, defender.skillCd - 1);
        spawnFloatText(defender.r, defender.c, '雷風恆CD-1', 'taiji');
      }
      spawnFloatText(attacker.r, attacker.c, '沉默1回合！', 'taiji');
      addLog(`✦ ${defender.name} 施展特權反擊【反唇相譏】，令 ${attacker.name} 沉默 1 回合并挫銳 -1 階！`, 'player');
    });
  }
}


async function handleNeutralBeastKilled(beast, killer) {
  if (!beast || !beast.isNeutral || beast._rewardClaimed || !killer || killer.team === 'neutral') return;
  beast._rewardClaimed = true;
  const winT = killer.team;
  const allies = units.filter(u => u.team === winT && u.hp > 0 && !u.isTower);
  AudioManager.play('ult');
  triggerImpactFrame();
  triggerCameraShake(7, 240);
  if (beast.neutralKind === 'turtle') {
    allies.forEach(a => {
      const h = applyHealAmount(a, Math.round(a.maxHp * 0.25));
      a.shield = (a.shield || 0) + 50;
      gainMorale(a, 1);
      spawnFloatText(a.r, a.c, `靈龜+${h}血/+50盾/+1戰意`, 'heal');
    });
    killer.hasTurtleShell = true;
    spawnVfx(beast.r, beast.c, true, '擊殺洛水靈龜・龜甲加護！', 'domain', '#6ea8a1');
    addLog(`🐢 【${killer.name}】尾刀擊破【洛水靈龜】！全軍回血 25%＋50 盾＋1 階戰意，${killer.name} 永久獲【龜甲（每回合+35盾）】！`, 'taiji');
  } else if (beast.neutralKind === 'tiger') {
    allies.forEach(a => {
      a.buffTurns = Math.max(a.buffTurns || 0, 2);
      spawnFloatText(a.r, a.c, '白虎攻+20%！', 'taiji');
    });
    gainMorale(killer, 1, '白虎');
    killer.hasTigerPen = true;
    spawnVfx(beast.r, beast.c, true, '擊殺泰山白虎・虎威破甲！', 'domain', '#f0a45d');
    addLog(`🐯 【${killer.name}】尾刀擊破【泰山白虎】！全軍攻防+20%(2回合)，${killer.name} 戰意 +1 階並永久獲【虎威（穿防25%）】！`, 'taiji');
  } else if (beast.neutralKind === 'qilin') {
    pvpState.scores[winT] = (pvpState.scores[winT] || 0) + 1;
    allies.forEach(a => {
      clearUnitDebuffs(a);
      a.invincibleTurns = Math.max(a.invincibleTurns || 0, 1);
      spawnFloatText(a.r, a.c, '麒麟無敵+淨化！', 'taiji');
    });
    spawnVfx(beast.r, beast.c, true, '西狩獲麟・杏壇積分 +1！', 'domain', '#c792d4');
    addLog(`🦄 【${killer.name}】尾刀擊破【西狩麒麟】！直接獲得 +1 杏壇積分（${pvpState.scores[winT]}/3）且全軍淨化無敵 1 回合！`, 'ult');
  }
  renderBattleTop();
  renderUnits();
}

async function executeNeutralBeastCounter(beast, attacker) {
  if (!beast || !beast.isNeutral || beast.hp <= 0 || !attacker || attacker.hp <= 0) return;
  if (beast.stunned || beast.sleepTurns > 0) return;
  const dist = manhattan(beast.r, beast.c, attacker.r, attacker.c);
  if (dist > (beast.range || 1)) return;
  await sleep(120);
  spawnFloatText(beast.r, beast.c, `⚡ ${beast.name}反擊！`, 'dmg');
  await playLunge(beast, attacker.r, attacker.c);
  const cDmg = calcDamage(getEffectiveStats(beast).atk, getEffectiveStats(attacker).def, false, attacker, beast);
  await applyDamage(attacker, cDmg, false, false, beast);
}

async function executeEnemyCounter(enemy, playerUnit) {
  if (!enemy || !playerUnit || enemy.hp <= 0 || playerUnit.hp <= 0) return;
  if (enemy.team !== 'enemy' || enemy.stunned || enemy.sleepTurns > 0 || playerUnit.stealthTurns > 0) return;
  const eStats = getEffectiveStats(enemy);
  if (manhattan(enemy.r, enemy.c, playerUnit.r, playerUnit.c) > eStats.range) return;

  await sleep(140);
  const hex = getHex();
  const enemyCritChance = Math.min(0.22, hex.critRate * 0.55 + (enemy.enemyType === 'cavalry' || enemy.enemyType === 'elite' ? 0.06 : 0));
  const isCrit = Math.random() < enemyCritChance;
  spawnFloatText(enemy.r, enemy.c, '敵軍反擊！', 'dmg');
  await playAnimWithHitSync(enemy, 'attack', async () => {
    await playLunge(enemy, playerUnit.r, playerUnit.c);
    await playAttackVfx(enemy, playerUnit);
    const cmMult = hasEnemyTrait(enemy, 'counter_master') ? 1.45 : 1.0;
    let dmg = calcDamage(eStats.atk * cmMult, getEffectiveStats(playerUnit).def, isCrit, playerUnit);
    if (hasActiveAffix('no_impose')) dmg = Math.round(dmg * 1.3);
    if (cmMult > 1) spawnFloatText(enemy.r, enemy.c, '以逸待勞！', 'dmg');
    await applyDamage(playerUnit, dmg, isCrit, false, enemy);
    if (playerUnit.hp > 0 && (enemy.enemyType === 'strategist' || hasEnemyTrait(enemy, 'counter_master'))) {
      if (!(playerUnit.shield > 0 && isJadeAwakened(playerUnit, 'jade_houde'))) {
        playerUnit.defBreakTurns = Math.max(playerUnit.defBreakTurns, 2);
        spawnFloatText(playerUnit.r, playerUnit.c, '破防！', 'info');
      }
    }
    if (playerUnit.hp > 0 && enemy.enemyType === 'archer') {
      playerUnit.grievousTurns = Math.max(playerUnit.grievousTurns, 2);
      spawnFloatText(playerUnit.r, playerUnit.c, '毒矢重傷！', 'info');
    }
    if (playerUnit.hp > 0 && hasActiveAffix('inner_trouble') && Math.random() < 0.5) {
      if (Math.random() < 0.5) { playerUnit.internalBleedTurns = Math.max(playerUnit.internalBleedTurns, 2); spawnFloatText(playerUnit.r, playerUnit.c, '蕭牆・內傷', 'info'); }
      else { playerUnit.defBreakTurns = Math.max(playerUnit.defBreakTurns, 2); spawnFloatText(playerUnit.r, playerUnit.c, '蕭牆・破防', 'info'); }
    }
    gainEnemyShaQi(enemy, 5);
    addLog(`⚠ ${enemy.name} 反擊 ${playerUnit.name}，造成 ${dmg} 傷${isCrit ? '（暴擊！）' : ''}！`, 'enemy');
  });
}

async function executePlayerAction(unit, mode, tr, tc) {
  if (actionLockBusy) return;
  if (!unit || unit.hp <= 0) {
    pendingMove = null; pendingAction = null; showCmdPopover = false;
    setState(STATE.PLAYER_TURN); renderAll();
    return;
  }
  actionLockBusy = true;
  pendingMove = null; pendingAction = null; showCmdPopover = false;
  setState(STATE.ANIMATION_BUSY); renderFloatingUi(); renderPreviewBanner();
  reachableTiles.clear(); targetableTiles.clear(); renderGrid(); renderGhost();
  if (tc < unit.c) unit.facingLeft = true; else if (tc > unit.c) unit.facingLeft = false;

  focusCameraOn(unit.r, unit.c);
  const allyT = getAllyTeam(unit), foeT = getFoeTeam(unit);
  const hex = getHex(), syn = getActiveSynergies(allyT), stats = getEffectiveStats(unit);
  let primaryEnemy = null;
  let grantPostMove = false;
  let pvpCounterChoice = 'none';

  const _prePureYinAllies = new Map();
  const _prePureYinFoes = new Map();
  const _preAsp = getTeamPureAspect(allyT);
  if ((_preAsp === 'yin' || _preAsp === 'dual') && !unit.pureAspectQiUsedThisRound) {
    units.forEach(x => {
      if (x.hp <= 0) return;
      if (x.team === allyT && !x.isTower) {
        _prePureYinAllies.set(x.id, { hp: x.hp, shield: x.shield || 0, deb: countUnitDebuffs(x) + (x.atkDownTurns > 0 ? 1 : 0) });
      } else if (x.team !== allyT) {
        _prePureYinFoes.set(x.id, countUnitDebuffs(x) + (x.atkDownTurns > 0 ? 1 : 0) + (x.harshTaxTurns > 0 ? 1 : 0));
      }
    });
  }
  try {
  activeActionMode = mode;
  unit._leiliKillTrigger = false;
  activeSkillPen40 = Boolean((mode === 'skill' || mode === 'ult') && unit.equip && unit.equip.weapon === 'chunqiu_pen');
  activeUltOrCombo = (mode === 'ult' || mode === 'combo');
  ultAlertPendingIds.clear();
  if (hasActiveAffix('no_haste') && !unit.moved) {
    gainMorale(unit, 1);
    spawnFloatText(unit.r, unit.c, '欲速不達+1戰意', 'info');
  }
  if (mode === 'basic') {
    const enemy = getUnitAt(tr, tc);
    if (!enemy) return;
    primaryEnemy = enemy;
    if (isPvpBattle() && !enemy.isTower && !enemy.isNeutral && !enemy.stunned && enemy.sleepTurns <= 0) {
      focusCameraOn(enemy.r, enemy.c);
      if (isOnlinePvp()) {
        const reqId = onlinePvp.activeRemoteEvent ? onlinePvp.activeRemoteEvent.reqId : null;
        if (unit.team === onlinePvp.myTeam && reqId) {
          pvpCounterChoice = await waitForRemoteCounterChoice(reqId, enemy.name);
        } else {
          pvpCounterChoice = await promptPlayerCounter(unit, enemy, false);
          if (reqId && onlinePvp.roomRef) {
            onlinePvp.roomRef.child(`counterRes/${reqId}`).set({ choice: pvpCounterChoice }).catch(() => {});
          }
        }
      } else if (isAiPvpBattle() && enemy.team === 'enemy') {
        pvpCounterChoice = chooseAiPvpCounter(enemy, unit);
      } else {
        pvpCounterChoice = await promptPlayerCounter(unit, enemy, false);
      }
      if (pvpCounterChoice === 'defend') {
        applyKejiDefendQi(enemy);
      }
    }
    const sk = DATA_SKILLS[unit.basicId];
    gainMorale(unit, 1);
    await playAnimWithHitSync(unit, 'attack', async () => {
      await playLunge(unit, enemy.r, enemy.c);
      const effYY = getEffectiveYinYang(unit);
      const elemM = Math.max(effYY.includes('陰') ? hex.yinBoost : 1, effYY.includes('陽') ? hex.yangBoost : 1);
      let pen = (syn.earthSky && getHeroKey(unit) === 'p_kong') ? 0.30 : 0;
      if (isPvpBattle() && getTeamCommander(unit.team) === 'p_lu' && (sk.range || 1) <= 1) pen = Math.max(pen, 0.15);
      if (sk.type === 'armor_pierce') pen = Math.max(pen, 0.45);
      if (hasJade(unit, 'jade_buqi') && enemy.hp >= enemy.maxHp * 0.95) pen = Math.max(pen, 0.30);
      if (hasJade(unit, 'jade_shashen') && unit.hp < unit.maxHp * 0.40) pen = Math.max(pen, 0.30);
      if (unit.sealPen30) pen = Math.max(pen, 0.30);
      if (unit.liWarcryTurns > 0) pen = Math.max(pen, 0.20);
      let mult = sk.mult || 1.0;
      if (sk.type === 'zhong_still' && !unit.moved) mult *= (hasExclusiveActive(unit, 'ex_zhonggong') ? 1.50 : 1.45);
      if (unit.stealthTurns > 0) mult *= 1.35;
      if (sk.type === 'yan_purify') mult *= getYanPurifyMult(enemy);
      if (sk.type === 'taishan_wail') {
        const stacks = (enemy.buffTurns > 0 ? 1 : 0) + (enemy.shield > 0 ? 1 : 0) + countUnitDebuffs(enemy);
        mult *= (1 + stacks * 0.20);
      }
      const minxingCrit = (hasJade(unit, 'jade_minxing') && (enemy.hp < enemy.maxHp || countUnitDebuffs(enemy) > 0)) ? 0.20 : 0;
      const cmdCrit = getTeamCmdCritBonus(unit.team);
      const xunZhenCrit = (getUnitHexKey(unit) === 'xun_zhen') ? Math.min(0.30, Math.max(0, manhattan(unit.r, unit.c, enemy.r, enemy.c) - 1) * 0.10) : 0;
      const critChance = hex.critRate + (unit.bonusCrit || 0) + (sk.extraCrit || 0) + (unit.hasteBuffTurns > 0 ? 0.2 : 0) + minxingCrit + cmdCrit + (unit.sealCritBonus || 0) + xunZhenCrit;
      const forceCrit = Boolean((hasExclusiveActive(unit, 'ex_lu') && sk.type === 'pierce') || (hasExclusiveActive(unit, 'ex_zixia') && enemy.vulnerableTurns > 0) || (hasJade(unit, 'jade_buqi') && enemy.hp >= enemy.maxHp * 0.95));
      const isCrit = forceCrit || (combatRandom() < critChance);
      let dmg = calcDamage(stats.atk * mult * elemM, getEffectiveStats(enemy).def * (1 - pen), isCrit, enemy, unit);
      if (isPvpBattle() && unit.confusedTurns > 0) {
        dmg = Math.max(1, Math.round(dmg * 0.65));
        spawnFloatText(unit.r, unit.c, '混亂・傷-35%', 'info');
      }
      if (pvpCounterChoice === 'defend') {
        dmg = Math.max(1, Math.round(dmg * getKejiDefendMult(enemy)));
        enemy._kejiDefending = true;
      }
      await playAttackVfx(unit, enemy); if (isCrit) triggerHitstop(60);
      await applyDamage(enemy, dmg, isCrit, false, unit);
      // 灼燒已統一由 applyDamage() 依來源疊加結算

      // 各武將普攻專屬效果（若目標處於【克己防禦】，免疫破防與控場）
      const kejiImm = Boolean(enemy._kejiDefending);
      if (isPvpBattle() && getTeamCommander(unit.team) === 'p_wo' && enemy.hp > 0 && combatRandom() < 0.35) {
        loseMorale(enemy, 1, '折衝挫銳');
      }
      if (isPvpBattle() && sk.type === 'taishan_wail' && enemy.hp > 0 && (enemy.shield || 0) > 0) {
        const stolen = Math.min(25, enemy.shield);
        enemy.shield -= stolen;
        unit.shield = (unit.shield || 0) + stolen;
        spawnFloatText(unit.r, unit.c, `竊盾+${stolen}`, 'taiji');
      }
      if (sk.type === 'kong_adaptive' && enemy.hp > 0) {
        if (kejiImm) {
          spawnFloatText(enemy.r, enemy.c, '克己免破防！', 'info');
        } else if (hasExclusiveActive(unit, 'ex_kong')) {
          enemy.defBreakTurns = getBoniuAdjustedDebuffTurns(enemy, 2); enemy.silenceTurns = 1;
          spawnFloatText(enemy.r, enemy.c, '承影・破防+沉默', 'taiji');
        } else if (enemy.enemyType === 'soldier') { enemy.defBreakTurns = getBoniuAdjustedDebuffTurns(enemy, 2); spawnFloatText(enemy.r, enemy.c, '數・破防', 'info'); }
        else { enemy.silenceTurns = 1; spawnFloatText(enemy.r, enemy.c, '禮・沉默', 'info'); }
        drainEnemyShaQi(enemy, 15);
      }
      if (sk.type === 'hui_echo' && enemy.hp > 0 && countUnitDebuffs(enemy) > 0) {
        spawnFloatText(enemy.r, enemy.c, '聞一知十！', 'taiji');
        await applyDamage(enemy, Math.round(dmg * 0.8), false, false, unit);
      }
      if (sk.type === 'damage_gold') {
        const gAmt = hasExclusiveActive(unit, 'ex_gong') ? 150 : 120;
        addTeamGold(allyT, gAmt); spawnFloatText(unit.r, unit.c, `+${gAmt}兩`, 'taiji');
      }
      if (sk.type === 'min_guard') { unit.defStanceTurns = 1; if (enemy.hp > 0) { enemy.atkDownTurns = Math.max(enemy.atkDownTurns || 0, 1); spawnFloatText(enemy.r, enemy.c, '克己降攻-20%', 'info'); } spawnFloatText(unit.r, unit.c, '防禦姿態', 'info'); }
      if (sk.type === 'boniu_bleed' && enemy.hp > 0) { enemy.internalBleedTurns = 3; spawnFloatText(enemy.r, enemy.c, '內傷！', 'info'); }
      if (sk.type === 'zhong_still' && !unit.moved && enemy.hp > 0 && !isImmuneToKnockback(enemy)) {
        const kr = enemy.r + Math.sign(enemy.r - unit.r), kc = enemy.c + Math.sign(enemy.c - unit.c);
        if (kr >= 0 && kr < GRID_SIZE && kc >= 0 && kc < GRID_SIZE && grid[kr][kc] === 0 && !getUnitAt(kr, kc)) {
          enemy.r = kr; enemy.c = kc; renderUnits(); spawnFloatText(enemy.r, enemy.c, '擊退！', 'info');
        }
      }
      if (sk.type === 'hit_and_run') { grantPostMove = true; if (unit.equip && unit.equip.weapon === 'ex_ranyou') { unit.shield = (unit.shield || 0) + 25; spawnFloatText(unit.r, unit.c, '連弩盾+25', 'heal'); } }
      if (sk.type === 'wo_confuse' && enemy.hp > 0) { if (combatRandom() < (hasExclusiveActive(unit, 'ex_wo') ? 0.70 : 0.60)) { if (!kejiImm) { enemy.confusedTurns = 1; spawnFloatText(enemy.r, enemy.c, '混亂！', 'info'); } else { spawnFloatText(enemy.r, enemy.c, '克己免混亂！', 'info'); } } loseMorale(enemy, 1, '利口挫銳'); }
      if (sk.type === 'ziyou_song') {
        const nearAllies = units.filter(a => a.team === allyT && a.hp > 0 && !a.isTower && manhattan(a.r, a.c, enemy.r, enemy.c) <= 2).sort((a, b) => (a.hp / a.maxHp) - (b.hp / b.maxHp));
        const targetsToHeal = (unit.equip && unit.equip.weapon === 'ex_ziyou') ? nearAllies : nearAllies.slice(0, 1);
        targetsToHeal.forEach(a => { const h = applyHealAmount(a, Math.round(Math.max(18, a.maxHp * 0.12) * hex.healMult)); spawnFloatText(a.r, a.c, `弦歌+${h}`, 'heal'); });
      }
      if (sk.type === 'nanzi_chime' && enemy.hp > 0) { if (!kejiImm) { enemy.defBreakTurns = getBoniuAdjustedDebuffTurns(enemy, 2); spawnFloatText(enemy.r, enemy.c, '心神失守', 'info'); } else { spawnFloatText(enemy.r, enemy.c, '克己免破防！', 'info'); } drainEnemyShaQi(enemy, 20); }
      enemy._kejiDefending = false;
      if (sk.type === 'yan_purify' && enemy.hp > 0 && isYanPurifyBoost(enemy)) { loseMorale(enemy, 1, '禮容挫銳'); }
      if (sk.type === 'agu_dodge') { unit.dodgeTurns = 1; spawnFloatText(unit.r, unit.c, '閃避+30%', 'info'); }

      addLog(`${unit.name}【${sk.name}】攻擊 ${enemy.name} 造成 ${dmg} 傷。`, 'player');
    });

    if (unit.equip.weapon === 'bamboo_slip') {
      units.filter(e => e.team !== allyT && e.hp > 0 && manhattan(e.r, e.c, enemy.r, enemy.c) <= 1).forEach(v => { v.defBreakTurns = 2; spawnFloatText(v.r, v.c, '破防!', 'info'); });
    }
    if (sk.type === 'pierce') {
      const br = enemy.r + Math.sign(enemy.r - unit.r), bc = enemy.c + Math.sign(enemy.c - unit.c);
      if (br >= 0 && br < GRID_SIZE && bc >= 0 && bc < GRID_SIZE && grid[br][bc] !== 1 && grid[br][bc] !== 3 && !getUnitAt(br, bc)) {
        unit.r = br; unit.c = bc; AudioManager.play('move'); renderUnits(); spawnFloatText(unit.r, unit.c, '貫穿！', 'info'); await sleep(150);
        if (unit.equip.weapon === 'rooster_halberd') {
          for (const st of units.filter(e => e.team !== allyT && e.hp > 0 && manhattan(e.r, e.c, unit.r, unit.c) === 1))
            await applyDamage(st, calcDamage(stats.atk * 0.55, getEffectiveStats(st).def, false, st), false, false, unit);
        }
      }
    }
  } else if (mode === 'skill') {
    const sk = DATA_SKILLS[unit.skillId];
    const wfCdRed = (syn.waterFire && (getHeroKey(unit) === 'p_lu' || getHeroKey(unit) === 'p_hui')) ? 1 : 0;
    unit.skillCd = Math.max(1, (sk.cd || 2) - wfCdRed);
    if (sk.goldCost) { addTeamGold(allyT, -sk.goldCost); }
    await playAnimWithHitSync(unit, 'cast', async () => {
      const skVfxHint = ['aoe_buff','heal_ap_aoe','link_guard','absorb_debuffs','fortress_stance','wucheng_buff','mother_shield','counter_stance'].includes(sk.type) ? 'domain'
        : (['sleep','mark_vuln','stealth_charm'].includes(sk.type) ? 'ripple' : (sk.type === 'harsh_tax_curse' ? 'claw' : 'slash'));
      const skVfxCol = ['aoe_buff','heal_ap_aoe','wucheng_buff','mother_shield'].includes(sk.type) ? '#79c997'
        : (sk.type === 'stealth_charm' ? '#e0827c' : (sk.type === 'harsh_tax_curse' ? '#c83e37' : '#ecd29b'));
      spawnVfx(tr, tc, false, sk.name + '！', skVfxHint, skVfxCol);
      const qiaoSh = Math.round((hasJade(unit, 'jade_heer') ? 35 : 0) * getDuiPureBoostMult(unit));
      if (sk.type === 'aoe_buff') {
        AudioManager.play('guqin');
        units.filter(a => a.team === allyT && a.hp > 0 && !a.isTower && manhattan(unit.r, unit.c, a.r, a.c) <= sk.range).forEach(a => {
          clearUnitDebuffs(a); a.buffTurns = 2;
          if (qiaoSh > 0) a.shield = (a.shield || 0) + qiaoSh;
          const h = applyHealAmount(a, Math.round(Math.max(24, a.maxHp * 0.15) * hex.healMult));
          const isCenter = (a.r === tr && a.c === tc);
          if (isCenter) gainMorale(a, 1);
          spawnFloatText(a.r, a.c, `受教+${h}${isCenter ? '/+1戰意' : ''}${qiaoSh ? `/盾+${qiaoSh}` : ''}`, 'heal');
        });
      } else if (sk.type === 'heal_ap_aoe') {
        AudioManager.play('guqin');
        const multStarve = activeStage.modifiers.starvationPct > 0 ? 2 : 1;
        const huiEx = Boolean(unit.equip && unit.equip.weapon === 'ex_hui');
        units.filter(a => a.team === allyT && a.hp > 0 && !a.isTower && manhattan(tr, tc, a.r, a.c) <= 1).forEach(a => {
          if (huiEx) clearUnitDebuffs(a);
          if (qiaoSh > 0) a.shield = (a.shield || 0) + qiaoSh;
          const h = applyHealAmount(a, Math.round(45 * (huiEx ? 1.35 : 1) * multStarve * hex.yinBoost * hex.healMult));
          const isPrimary = (a.r === tr && a.c === tc);
          let apMsg = '';
          if (isPvpBattle()) {
            if (isPrimary && !a.extraActUsedThisRound) {
              a.ap = Math.max(1, a.ap); a.acted = false; a.moved = false; a.postMoveOnly = false;
              a.skillCd = Math.max(0, (a.skillCd || 0) - 1);
              a.extraActUsedThisRound = true;
              apMsg = '/再動+CD-1!';
            }
          } else {
            a.ap = Math.min(2, a.ap + 1); a.acted = false; a.moved = false; a.postMoveOnly = false;
            apMsg = `/+1AP(共${a.ap})`;
          }
          spawnFloatText(a.r, a.c, `${huiEx ? '淨化' : ''}+${h}HP${apMsg}`, 'heal');
        });
      } else if (sk.type === 'charge_stun') {
        const e = getUnitAt(tr, tc); if (!e) return; primaryEnemy = e;
        const dr = Math.sign(e.r - unit.r), dc = Math.sign(e.c - unit.c);
        const stopR = e.r - dr, stopC = e.c - dc;
        if (stopR >= 0 && stopR < GRID_SIZE && stopC >= 0 && stopC < GRID_SIZE && !getUnitAt(stopR, stopC)) { unit.r = stopR; unit.c = stopC; }
        renderUnits(); triggerCameraShake(5, 180);
        const csCrit = combatRandom() < (hex.critRate + 0.15 + getTeamCmdCritBonus(unit.team));
        await applyDamage(e, calcDamage(stats.atk * sk.mult * hex.yangBoost, getEffectiveStats(e).def * 0.7, csCrit, e, unit), csCrit, false, unit);
        if (e.hp > 0) { if (hasActiveAffix('stoic_wood') || e.ultAlert) spawnFloatText(e.r, e.c, e.ultAlert ? '警覺免暈！' : '剛毅免疫！', 'info'); else if (!tryBlockHardCC(e, '暈眩')) { e.stunned = true; loseMorale(e, 1, '受控挫銳'); spawnFloatText(e.r, e.c, '暈眩！', 'info'); } }
      } else if (sk.type === 'bribe') {
        const e = getUnitAt(tr, tc); if (!e) return; primaryEnemy = e; AudioManager.play('taiji');
        if (isPvpBattle()) {
          const isExec = (e.hp / e.maxHp) <= 0.50;
          const bDmg = Math.round(stats.atk * 1.20 * (isExec ? 1.60 : 1.0));
          spawnFloatText(e.r, e.c, isExec ? '重金斬殺！' : '重金買命！', 'taiji');
          loseMorale(e, 1, '重金挫銳');
          await applyDamage(e, bDmg, isExec, true, unit);
        } else {
          e.team = 'player'; e.color = '#0d9488'; e.ap = 1; e.maxAp = 1; e.moved = false; e.acted = false; e.postMoveOnly = false; e.overwatch = false; e.qi = 0; e.basicId = 'kong_basic'; e.name = '倒戈·' + e.name;
          spawnFloatText(e.r, e.c, '千金倒戈！', 'taiji'); renderUnits();
        }
      } else if (sk.type === 'sleep') {
        const e = getUnitAt(tr, tc); if (!e) return; primaryEnemy = e; AudioManager.play('bell');
        const sleepTargets = (unit.equip && unit.equip.weapon === 'ex_wo')
          ? units.filter(x => x.team !== allyT && x.hp > 0 && manhattan(e.r, e.c, x.r, x.c) <= 1)
          : [e];
        sleepTargets.forEach(t => {
          if (unit.equip && unit.equip.weapon === 'ex_wo') t.defBreakTurns = Math.max(t.defBreakTurns, 2);
          drainEnemyShaQi(t, 35);
          if (hasActiveAffix('stoic_wood')) spawnFloatText(t.r, t.c, '剛毅免疫！', 'info');
          else if (!tryBlockHardCC(t, '睡眠')) { t.sleepTurns = getBoniuAdjustedDebuffTurns(t, 2); spawnFloatText(t.r, t.c, `晝寢${t.sleepTurns}回合`, 'info'); }
        });
        renderUnits();
      } else if (sk.type === 'link_guard') {
        const a = getUnitAt(tr, tc); if (!a) return; AudioManager.play('guqin');
        if (a.id === unit.id) {
          unit.shield = (unit.shield || 0) + 75;
          unit.defStanceTurns = Math.max(unit.defStanceTurns, 2);
          const h = applyHealAmount(unit, Math.round(unit.maxHp * 0.15), unit);
          spawnFloatText(unit.r, unit.c, `孤軍自護+75盾/${h > 0 ? `+${h}血` : '防姿'}`, 'taiji');
        } else {
          a.linkGuardianId = unit.id; a.linkTurns = 2;
          spawnFloatText(a.r, a.c, '共患難連結！', 'taiji');
        }
      } else if (sk.type === 'absorb_debuffs') {
        AudioManager.play('guqin');
        let absorbed = 0;
        units.filter(a => a.team === allyT && a.hp > 0 && a.id !== unit.id && manhattan(unit.r, unit.c, a.r, a.c) <= 3).forEach(a => {
          const cnt = countUnitDebuffs(a);
          if (cnt > 0) {
            absorbed += cnt;
            if (a.burnTurns > 0) { unit.burnTurns = Math.max(unit.burnTurns, a.burnTurns); unit.burnStacks = Math.min(MAX_BURN_STACKS, (unit.burnStacks || 0) + Math.max(1, a.burnStacks || 1)); }
            if (a.defBreakTurns > 0) unit.defBreakTurns = Math.max(unit.defBreakTurns, a.defBreakTurns);
            if (a.internalBleedTurns > 0) unit.internalBleedTurns = Math.max(unit.internalBleedTurns, a.internalBleedTurns);
            clearUnitDebuffs(a);
            spawnFloatText(a.r, a.c, '淨化！', 'heal');
          }
        });
        if (absorbed > 0) {
          const heal = Math.min(unit.maxHp - unit.hp, Math.round(unit.maxHp * 0.15 * absorbed));
          unit.hp += heal;
          gainMorale(unit, 1);
          spawnFloatText(unit.r, unit.c, `吸${absorbed}疾 +${heal}/+1戰意`, 'heal');
        } else {
          unit.internalBleedTurns = 2;
          const heal = applyHealAmount(unit, Math.round(unit.maxHp * 0.20));
          unit.shield = (unit.shield || 0) + 45;
          spawnFloatText(unit.r, unit.c, `蓄疾+${heal}/盾+45`, 'heal');
        }
      } else if (sk.type === 'fortress_stance') {
        AudioManager.play('bell'); unit.fortressTurns = 2;
        spawnFloatText(unit.r, unit.c, '宗廟之器 防+80%', 'taiji');
      } else if (sk.type === 'build_tower') {
        AudioManager.play('bell');
        const tw = instantiateUnit(DATA_UNITS.arrow_tower, tr, tc, `${allyT}_tower_${summonCounter++}`, null); tw.team = allyT; tw.isSummon = true;
        tw.maxHp = Math.max(tw.maxHp, Math.round(unit.maxHp * 0.65)); tw.hp = tw.maxHp;
        tw.baseAtk = Math.max(tw.baseAtk, Math.round(stats.atk * 0.80));
        tw.baseDef = Math.max(tw.baseDef, Math.round(stats.def * 0.75));
        if (unit.equip && unit.equip.weapon === 'ex_ranyou') {
          tw.range = 4; tw.baseAtk = Math.round(tw.baseAtk * 1.3);
        }
        if (getUnitHexKey(unit) === 'zhen_zhen') {
          tw.baseAtk = Math.round(tw.baseAtk * 1.20);
        }
        const vpt = toViewPos(tr, tc); tw.visX = vpt.c * TILE_PX; tw.visY = vpt.r * TILE_PX;
        units.push(tw);
        const adj = findEmptyAdjacent(tr, tc);
        if (adj && grid[adj.r][adj.c] === 0) grid[adj.r][adj.c] = 3;
        renderGrid(); renderUnits(); spawnFloatText(tr, tc, '箭塔＋柵欄！', 'taiji');
      } else if (sk.type === 'wucheng_buff') {
        AudioManager.play('guqin');
        const ziyouEx = Boolean(unit.equip && unit.equip.weapon === 'ex_ziyou');
        units.filter(a => a.team === allyT && a.hp > 0 && !a.isTower && manhattan(unit.r, unit.c, a.r, a.c) <= 3).forEach(a => {
          a.hasteBuffTurns = 2; a.confusedTurns = 0; a.stunned = false; a.delayedStun = false;
          a.frozenTurns = 0; a.silenceTurns = 0; a.wuchengGuardTurns = 1;
          // v3.0 武城弦歌清控加速減傷
          if (qiaoSh > 0) a.shield = (a.shield || 0) + qiaoSh;
          spawnFloatText(a.r, a.c, `清控減傷20%${qiaoSh ? ` 盾+${qiaoSh}` : ''}`, 'heal');
        });
      } else if (sk.type === 'mark_vuln') {
        const e = getUnitAt(tr, tc); if (!e) return; primaryEnemy = e; AudioManager.play('bell');
        await VfxEngine.fireProjectile(unit.r, unit.c, e.r, e.c, 'arrow', '#8ec9c2');
        e.vulnerableTurns = 2;
        const mvCrit = Boolean((unit.equip && unit.equip.weapon === 'ex_zixia') || combatRandom() < (hex.critRate + (unit.bonusCrit || 0) + getTeamCmdCritBonus(unit.team)));
        const mvDmg = calcDamage(stats.atk * 1.35, getEffectiveStats(e).def * 0.55, mvCrit, e);
        await applyDamage(e, mvDmg, mvCrit, false, unit);
        if (e.hp > 0) spawnFloatText(e.r, e.c, '易傷+35%！', 'info');
      } else if (sk.type === 'stealth_charm') {
        const e = getUnitAt(tr, tc); if (!e) return; primaryEnemy = e; AudioManager.play('guqin');
        unit.stealthTurns = (unit.equip && unit.equip.weapon === 'ex_nanzi') ? 2 : 1;
        VfxEngine.spawnCrossSlash(e.r, e.c, '#e0827c', true);
        const scDmg = calcDamage(stats.atk * 1.25, getEffectiveStats(e).def * 0.85, false, e);
        await applyDamage(e, scDmg, false, false, unit);
        spawnFloatText(unit.r, unit.c, `隱身${unit.stealthTurns}回合！`, 'info');
        if (e.hp > 0) {
          e.confusedTurns = 1;
          if (loseMorale(e, 1, '帷幕奪意') > 0) { gainMorale(unit, 1); spawnFloatText(unit.r, unit.c, '奪取+1戰意', 'taiji'); }
          spawnFloatText(e.r, e.c, '魅惑混亂！', 'taiji');
        }
      } else if (sk.type === 'harsh_tax_curse') {
        AudioManager.play('bell');
        focusCameraOn(tr, tc);
        const crossTargets = units.filter(e => e.team !== allyT && e.hp > 0 && manhattan(tr, tc, e.r, e.c) <= 1);
        let killedAny = false;
        window._activeAoeHit = true;
        for (const e of crossTargets) {
          if (e.hp <= 0) continue;
          primaryEnemy = e;
          VfxEngine.spawnClaw(e.r, e.c, '#c83e37');
          AudioManager.play('slash');
          const bonusShieldDmg = (e.shield || 0) > 0 ? 20 : 0;
          loseMorale(e, 1, '苛政挫銳');
          e._isHarshTaxHit = true;
          await applyDamage(e, 45 + bonusShieldDmg, false, true, unit);
          e._isHarshTaxHit = false;
          if (e.hp <= 0) killedAny = true;
          await sleep(100);
        }
        window._activeAoeHit = false;
        if (killedAny) {
          unit.skillCd = 0;
          spawnFloatText(unit.r, unit.c, '苛政斬殺・CD歸零！', 'taiji');
        }
        focusCameraOn(unit.r, unit.c);
      } else if (sk.type === 'counter_stance') {
        AudioManager.play('guqin'); unit.dodgeCounterTurns = 1;
        spawnFloatText(unit.r, unit.c, '80%閃避反擊！', 'taiji');
      } else if (sk.type === 'mother_shield') {
        const a = getUnitAt(tr, tc); if (!a) return; AudioManager.play('guqin');
        const shAmt = Math.round(90 * getDuiPureBoostMult(unit)) + qiaoSh;
        const shTargets = units.filter(x => x.team === allyT && x.hp > 0 && !x.isTower && manhattan(a.r, a.c, x.r, x.c) <= 1);
        shTargets.forEach(t => {
          clearUnitDebuffs(t);
          t.shield = (t.shield || 0) + shAmt;
          t.motherShieldActive = true;
          spawnFloatText(t.r, t.c, `禮容護盾+${shAmt}`, 'heal');
        });
      }
      addLog(`${unit.name} 施展【${sk.name}】！`, 'player');
    });
  } else if (mode === 'ult') {
    const sk = DATA_SKILLS[unit.ultId];
    unit.qi = Math.max(0, (unit.qi || 0) - (sk.qiDrop || 2));
    unit.ultCd = sk.cd || 3;
    unit.ultUsedThisRound = true;
    const effUltGold = getEffectiveSkillGoldCost(unit, sk);
    if (effUltGold > 0) { addTeamGold(allyT, -effUltGold); }
    AudioManager.play('ult');
    setUltSpotlight(true);
    await playCutin([unit], sk.name, `${unit.name}・無雙大絕`, false);
    await playAnimWithHitSync(unit, 'cast', async () => {
      if (sk.type === 'line_true') {
        const burn = Math.floor(unit.hp * 0.5); unit.hp = Math.max(1, unit.hp - burn); updateGoalProgress();
        const dr = Math.sign(tr - unit.r), dc = Math.sign(tc - unit.c); let killed = false;
        const endR = Math.max(0, Math.min(GRID_SIZE - 1, unit.r + dr * 5));
        const endC = Math.max(0, Math.min(GRID_SIZE - 1, unit.c + dc * 5));
        // 蓄力竹簡沿直線亮起
        for (let st = 1; st <= 5; st++) {
          const nr = unit.r + dr * st, nc = unit.c + dc * st;
          if (nr < 0 || nr >= GRID_SIZE || nc < 0 || nc >= GRID_SIZE) break;
          VfxEngine.spawnBambooSlip(nr, nc, '#ecd29b');
        }
        await sleep(170);
        AudioManager.play('thunder');
        triggerImpactFrame(); triggerHitstop(70); triggerCameraShake(9, 280, dc, dr);
        VfxEngine.spawnBeam(unit.r, unit.c, endR, endC, '#ecd29b', 62);
        VfxEngine.spawnInkGlyph(Math.round((unit.r + endR) / 2), Math.round((unit.c + endC) / 2), '道', '#ecd29b', 0.8);
        const trueDmg = Math.round(stats.atk * 1.85 + burn * 1.0);
        for (let st = 1; st <= 5; st++) {
          const nr = unit.r + dr * st, nc = unit.c + dc * st; if (nr < 0 || nr >= GRID_SIZE || nc < 0 || nc >= GRID_SIZE) break;
          VfxEngine.spawnGroundScar(nr, nc, 'crack', '#ecd29b', 1.3);
          const occ = getUnitAt(nr, nc);
          if (occ && occ.team !== allyT) {
            primaryEnemy = occ;
            VfxEngine.spawnSkyPillar(nr, nc, '#ecd29b', false);
            await applyDamage(occ, trueDmg, false, true, unit);
            if (occ.hp <= 0) killed = true;
          }
        }
        focusCameraOn(unit.r, unit.c);
        if (killed) {
          unit.hp = unit.maxHp; unit.invincibleTurns = 1;
          VfxEngine.spawnSkyPillar(unit.r, unit.c, '#ecd29b', false);
          VfxEngine.spawnGroundScar(unit.r, unit.c, 'bagua', '#ecd29b', 1.4);
          spawnFloatText(unit.r, unit.c, '聖人無敵', 'taiji');
        }
      } else if (sk.type === 'self_berserk') {
        unit.lockHpTurns = 2;
        if (unit.hp < unit.maxHp * 0.5) {
          const rh = applyHealAmount(unit, Math.round(unit.maxHp * 0.30));
          spawnFloatText(unit.r, unit.c, `結纓回血+${rh}`, 'heal');
        }
        triggerImpactFrame(); triggerCameraShake(6, 220);
        VfxEngine.spawnSkyPillar(unit.r, unit.c, '#c83e37', false);
        VfxEngine.spawnDomain(unit.r, unit.c, '#c83e37', 1.8, true);
        spawnFloatText(unit.r, unit.c, '鎖血+攻60%', 'taiji');
      } else if (sk.type === 'domain') {
        if (isPvpBattle()) pvpState.xinzhaiTurns[allyT] = 2; else xinzhaiDomainTurns = 3;
        triggerCameraShake(4, 180);
        VfxEngine.spawnDomain(unit.r, unit.c, '#79c997', 3.4, true);
        const domAllies = units.filter(p => p.team === allyT && p.hp > 0 && !p.isTower);
        const lowestTwo = new Set([...domAllies].sort((a, b) => (a.hp / a.maxHp) - (b.hp / b.maxHp)).slice(0, 2).map(x => x.id));
        domAllies.forEach(p => {
          clearUnitDebuffs(p);
          if (!isPvpBattle() || lowestTwo.has(p.id)) {
            p.fatalShield = true;
            spawnFloatText(p.r, p.c, '心齋抵死！', 'taiji');
          } else {
            p.shield = (p.shield || 0) + 45;
            spawnFloatText(p.r, p.c, '心齋免控+45盾', 'heal');
          }
          VfxEngine.spawnRipple(p.r, p.c, '#79c997', 2, false);
        });
        if (isSoloHeroOnTeam(unit)) {
          const soloHeal = applyHealAmount(unit, Math.round(unit.maxHp * 0.25), unit);
          if (soloHeal > 0) spawnFloatText(unit.r, unit.c, `孤軍心齋+${soloHeal}血`, 'heal');
          const nearFoes = units.filter(e => e.team !== allyT && e.hp > 0 && manhattan(unit.r, unit.c, e.r, e.c) <= 3);
          const soloDmg = Math.round(stats.atk * 1.45);
          window._activeAoeHit = true;
          for (const e of nearFoes) {
            if (e.hp <= 0) continue;
            focusCameraOn(e.r, e.c); await sleep(120);
            primaryEnemy = e;
            VfxEngine.spawnSkyPillar(e.r, e.c, '#79c997', false);
            loseMorale(e, 1, '心齋挫銳');
            await applyDamage(e, soloDmg, false, true, unit);
          }
          window._activeAoeHit = false;
          focusCameraOn(unit.r, unit.c);
        }
      } else if (sk.type === 'summon_chariots') {
        const soloGong = isSoloHeroOnTeam(unit);
        focusCameraOn(tr, tc); await sleep(120);
        const spawnedChariots = [];
        const spawnScaledChariot = (sr, sc) => {
          const _ch = instantiateUnit(DATA_UNITS.chariot, sr, sc, `${allyT}_ch_${summonCounter++}`, null);
          _ch.team = allyT; _ch.isSummon = true;
          _ch.maxHp = Math.max(_ch.maxHp, Math.round(unit.maxHp * 0.75)); _ch.hp = _ch.maxHp;
          _ch.baseAtk = Math.max(_ch.baseAtk, Math.round(stats.atk * 0.95));
          _ch.baseDef = Math.max(_ch.baseDef, Math.round(stats.def * 0.85));
          const vpc = toViewPos(sr, sc); _ch.visX = vpc.c * TILE_PX; _ch.visY = vpc.r * TILE_PX;
          units.push(_ch);
          spawnedChariots.push(_ch);
        };
        VfxEngine.spawnSkyPillar(tr, tc, '#d4af6a', false);
        spawnScaledChariot(tr, tc);
        const adj = findEmptyAdjacent(tr, tc);
        if (adj) {
          VfxEngine.spawnSkyPillar(adj.r, adj.c, '#d4af6a', false);
          spawnScaledChariot(adj.r, adj.c);
        }
        units.filter(p => p.team === allyT && p.hp > 0).forEach(p => {
          const sh = (soloGong && p.id === unit.id) ? 90 : 55;
          p.shield = (p.shield || 0) + sh;
          p.skillCd = Math.max(0, (p.skillCd || 0) - 1);
        });
        if (soloGong) {
          gainMorale(unit, 1, '孤軍連騎');
          spawnFloatText(unit.r, unit.c, '孤軍免金+90盾/+1戰意', 'taiji');
          renderUnits();
          for (const ch of spawnedChariots) {
            const nearF = units.filter(e => e.team !== allyT && e.hp > 0 && manhattan(ch.r, ch.c, e.r, e.c) <= 2).sort((a, b) => a.hp - b.hp)[0];
            if (nearF) {
              focusCameraOn(nearF.r, nearF.c); await sleep(110);
              primaryEnemy = nearF;
              await playLunge(ch, nearF.r, nearF.c);
              await playAttackVfx(ch, nearF);
              const chDmg = calcDamage(getEffectiveStats(ch).atk * 1.15, getEffectiveStats(nearF).def, false, nearF, ch);
              await applyDamage(nearF, chDmg, false, false, ch);
            }
          }
          focusCameraOn(unit.r, unit.c);
        }
        renderUnits();
      } else if (sk.type === 'infight') {
        focusCameraOn(tr, tc); await sleep(120);
        VfxEngine.spawnRipple(tr, tc, '#6ea8a1', 4, false);
        for (const v of units.filter(e => e.team !== allyT && e.hp > 0 && manhattan(e.r, e.c, tr, tc) <= 1)) {
          loseMorale(v, 2, '舌戰挫銳');
          const others = units.filter(o => o.team !== allyT && o.hp > 0 && o.id !== v.id);
          if (!others.length) {
            focusCameraOn(v.r, v.c); await sleep(130);
            primaryEnemy = v;
            VfxEngine.spawnCrossSlash(v.r, v.c, '#6ea8a1', false);
            spawnFloatText(v.r, v.c, '自噬心魔！', 'taiji');
            const selfDmg = calcDamage(getEffectiveStats(v).atk * 1.50, getEffectiveStats(v).def * 0.75, false, v, unit);
            await applyDamage(v, selfDmg, false, false, unit);
            if (v.hp > 0) v.confusedTurns = Math.max(v.confusedTurns, 1);
            continue;
          }
          others.sort((a, b) => manhattan(v.r, v.c, a.r, a.c) - manhattan(v.r, v.c, b.r, b.c));
          focusCameraOn(v.r, v.c); await sleep(140);
          await playLunge(v, others[0].r, others[0].c);
          await playAttackVfx(v, others[0]);
          await applyDamage(others[0], calcDamage(getEffectiveStats(v).atk * 1.15, getEffectiveStats(others[0]).def, false, others[0]), false, false, null);
        }
      } else if (sk.type === 'frost_domain') {
        const soloMin = isSoloHeroOnTeam(unit);
        triggerImpactFrame(); triggerCameraShake(5, 220);
        VfxEngine.spawnDomain(unit.r, unit.c, '#8ec9c2', 3.2, false);
        units.filter(a => a.team === allyT && a.hp > 0 && !a.isTower).forEach(a => {
          const sh = (soloMin && a.id === unit.id) ? 80 : 40;
          a.shield = (a.shield || 0) + sh;
          spawnFloatText(a.r, a.c, soloMin ? '孤軍順母+80盾' : '順母+40盾', 'heal');
        });
        const soloFrostDmg = soloMin ? Math.max(30, Math.round(stats.def * 1.30)) : 0;
        window._activeAoeHit = true;
        for (const e of units.filter(e => e.team !== allyT && e.hp > 0 && manhattan(unit.r, unit.c, e.r, e.c) <= 3)) {
          focusCameraOn(e.r, e.c); await sleep(130);
          primaryEnemy = e;
          if (!tryBlockHardCC(e, '凍結')) {
            e.frozenTurns = getBoniuAdjustedDebuffTurns(e, 2);
            loseMorale(e, 1, '受控挫銳');
            VfxEngine.spawnRipple(e.r, e.c, '#8ec9c2', 3, false);
            spawnFloatText(e.r, e.c, '極寒凍結！', 'info');
          }
          if (soloFrostDmg > 0 && e.hp > 0) {
            VfxEngine.spawnSkyPillar(e.r, e.c, '#8ec9c2', false);
            await applyDamage(e, soloFrostDmg, false, true, unit);
          }
          renderUnits(); await sleep(100);
        }
        window._activeAoeHit = false;
        focusCameraOn(unit.r, unit.c);
      } else if (sk.type === 'detonate_debuffs') {
        const rawCnt = countUnitDebuffs(unit);
        const soloBo = isSoloHeroOnTeam(unit);
        const floorDmg = Math.round(stats.atk * (soloBo ? 1.80 : 1.45));
        const dmg = rawCnt > 0 ? Math.max(floorDmg, 45 + rawCnt * 45) : floorDmg;
        clearUnitDebuffs(unit);
        unit.hp = Math.min(unit.maxHp, unit.hp + Math.round(unit.maxHp * 0.25));
        if (rawCnt === 0 || soloBo) {
          unit.shield = (unit.shield || 0) + 55;
          spawnFloatText(unit.r, unit.c, soloBo ? '孤軍天喪+55盾' : '蓄厄保底+55盾', 'taiji');
        }
        triggerImpactFrame(); triggerCameraShake(6, 240);
        VfxEngine.spawnDomain(unit.r, unit.c, '#9370a8', 3.0, true);
        window._activeAoeHit = true;
        for (const e of units.filter(x => x.team !== allyT && x.hp > 0 && manhattan(unit.r, unit.c, x.r, x.c) <= 4)) {
          focusCameraOn(e.r, e.c); await sleep(140);
          primaryEnemy = e; e.internalBleedTurns = 2; e.defBreakTurns = 2;
          loseMorale(e, 1, '厄運挫銳');
          VfxEngine.spawnCurseChain(unit.r, unit.c, e.r, e.c, '#9370a8');
          await applyDamage(e, dmg, false, true, unit);
        }
        window._activeAoeHit = false;
        focusCameraOn(unit.r, unit.c);
      } else if (sk.type === 'taunt_thorns') {
        const soloZhong = isSoloHeroOnTeam(unit);
        unit.tauntTurns = 2; unit.thornsShield = Math.round(stats.def * 2);
        unit.shield = (unit.shield || 0) + unit.thornsShield;
        triggerImpactFrame(); triggerCameraShake(6, 220);
        VfxEngine.spawnDomain(unit.r, unit.c, '#d4af6a', 3.0, false);
        VfxEngine.spawnSkyPillar(unit.r, unit.c, '#d4af6a', false);
        spawnFloatText(unit.r, unit.c, `${soloZhong ? '孤軍震嶽' : '嘲諷'}+反傷盾${unit.thornsShield}`, 'taiji');
        if (soloZhong) {
          const slamPower = Math.round(stats.atk * 1.10 + stats.def * 1.20);
          window._activeAoeHit = true;
          for (const e of units.filter(x => x.team !== allyT && x.hp > 0 && manhattan(unit.r, unit.c, x.r, x.c) <= 3)) {
            if (e.hp <= 0) continue;
            focusCameraOn(e.r, e.c); await sleep(120);
            primaryEnemy = e;
            VfxEngine.spawnDebris(e.r, e.c);
            const zDmg = calcDamage(slamPower, getEffectiveStats(e).def, false, e, unit);
            await applyDamage(e, zDmg, false, false, unit);
            if (e.hp > 0) {
              e.defBreakTurns = Math.max(e.defBreakTurns, 2);
              spawnFloatText(e.r, e.c, '震嶽破防！', 'info');
            }
          }
          window._activeAoeHit = false;
          focusCameraOn(unit.r, unit.c);
        }
      } else if (sk.type === 'siege_3x3') {
        focusCameraOn(tr, tc); await sleep(150);
        VfxEngine.spawnArrowRain(tr, tc, 26, '#f0a45d');
        await sleep(220);
        triggerImpactFrame(); triggerCameraShake(8, 300);
        const hitEnemies = [];
        for (let rr = tr - 1; rr <= tr + 1; rr++) for (let cc = tc - 1; cc <= tc + 1; cc++) {
          if (rr < 0 || rr >= GRID_SIZE || cc < 0 || cc >= GRID_SIZE) continue;
          if (grid[rr][cc] === 1 || grid[rr][cc] === 3) {
            grid[rr][cc] = 0;
            VfxEngine.spawnDebris(rr, cc);
          }
          const occ = getUnitAt(rr, cc);
          if (occ && occ.team !== allyT) hitEnemies.push(occ);
        }
        renderGrid();
        for (const occ of hitEnemies) {
          if (occ.hp <= 0) continue;
          primaryEnemy = occ;
          VfxEngine.spawnSkyPillar(occ.r, occ.c, '#f0a45d', false);
          await applyDamage(occ, calcDamage(stats.atk * 1.45, getEffectiveStats(occ).def, false, occ, unit), false, false, unit);
          if (occ.hp > 0) { occ.defBreakTurns = Math.max(occ.defBreakTurns, 2); occ.slowMoveTurns = Math.max(occ.slowMoveTurns, 2); }
          await sleep(100);
        }
      } else if (sk.type === 'ya_music_all') {
        const soloYou = isSoloHeroOnTeam(unit);
        const enemies = units.filter(e => e.team !== allyT && e.hp > 0 && manhattan(unit.r, unit.c, e.r, e.c) <= 3);
        VfxEngine.spawnDomain(unit.r, unit.c, '#8ec9c2', 3.2, true);
        units.filter(p => p.team === allyT && p.hp > 0 && !p.isTower && manhattan(unit.r, unit.c, p.r, p.c) <= 3).forEach(p => {
          p.yaAtkBonus = 0.25; p.buffTurns = Math.max(p.buffTurns, 2);
          if (p.id !== unit.id || soloYou) gainMorale(p, 1, soloYou ? '孤軍雅樂' : '雅樂');
        });
        if (soloYou) {
          const yh = applyHealAmount(unit, Math.round(unit.maxHp * 0.20), unit);
          if (yh > 0) spawnFloatText(unit.r, unit.c, `孤軍強音+${yh}血`, 'heal');
        }
        window._activeAoeHit = true;
        for (const e of enemies) {
          if (e.hp <= 0) continue;
          focusCameraOn(e.r, e.c);
          await sleep(160);
          primaryEnemy = e;
          VfxEngine.spawnRipple(e.r, e.c, '#8ec9c2', 4, false);
          AudioManager.play('guqin');
          triggerCameraShake(4, 140);
          const yaMult = soloYou ? 1.75 : 1.25;
          const yaDefFactor = soloYou ? 0.65 : 0.80;
          await applyDamage(e, calcDamage(stats.atk * yaMult, getEffectiveStats(e).def * yaDefFactor, false, e, unit), false, false, unit);
          await sleep(110);
        }
        window._activeAoeHit = false;
        focusCameraOn(unit.r, unit.c);
      } else if (sk.type === 'full_line_arrow') {
        const dr = Math.sign(tr - unit.r), dc = Math.sign(tc - unit.c);
        let lastR = unit.r, lastC = unit.c;
        const lineTargets = [];
        for (let st = 1; st <= 6; st++) {
          const nr = unit.r + dr * st, nc = unit.c + dc * st;
          if (nr < 0 || nr >= GRID_SIZE || nc < 0 || nc >= GRID_SIZE) break;
          lastR = nr; lastC = nc;
          const occ = getUnitAt(nr, nc);
          if (occ && occ.team !== allyT) lineTargets.push(occ);
        }
        const singleBonus = (lineTargets.length === 1) ? 1.30 : 1.0;
        AudioManager.play('thunder');
        triggerImpactFrame(); triggerHitstop(68); triggerCameraShake(8, 260, dc, dr);
        VfxEngine.spawnBeam(unit.r, unit.c, lastR, lastC, '#8ec9c2', 52);
        for (const occ of lineTargets) {
          focusCameraOn(occ.r, occ.c);
          primaryEnemy = occ; occ.buffTurns = 0; occ.shield = 0;
          VfxEngine.spawnCrossSlash(occ.r, occ.c, '#8ec9c2', false);
          VfxEngine.spawnGroundScar(occ.r, occ.c, 'crack', '#8ec9c2', 1.2);
          if (singleBonus > 1) {
            VfxEngine.spawnInkGlyph(occ.r, occ.c, '貫', '#8ec9c2', 0.72);
            spawnFloatText(occ.r, occ.c, '貫心一箭！', 'taiji');
          }
          await applyDamage(occ, calcDamage(stats.atk * 2.00 * singleBonus, getEffectiveStats(occ).def * 0.4, true, occ, unit), true, false, unit);
          await sleep(100);
        }
        focusCameraOn(unit.r, unit.c);
      } else if (sk.type === 'nanzi_assassinate') {
        const enemies = units.filter(x => x.team !== allyT && x.hp > 0 && manhattan(unit.r, unit.c, x.r, x.c) <= 3);
        window._activeAoeHit = true;
        for (const e of enemies) {
          if (e.hp <= 0) continue;
          focusCameraOn(e.r, e.c);
          await sleep(150);
          primaryEnemy = e;
          if ((e.qi || 0) >= 3 && (e.shield || 0) > 0) { e.shield = 0; spawnFloatText(e.r, e.c, '碎盾！', 'dmg'); }
          triggerImpactFrame(); triggerCameraShake(5, 160);
          VfxEngine.spawnCrossSlash(e.r, e.c, '#e0827c', true);
          await applyDamage(e, calcDamage(stats.atk * 1.25, getEffectiveStats(e).def * 0.80, false, e, unit), false, false, unit);
          if (e.hp > 0) {
            e.shakenTurns = getBoniuAdjustedDebuffTurns(e, 2);
            spawnFloatText(e.r, e.c, '心神動搖・防-40%', 'info');
          }
          await sleep(110);
        }
        window._activeAoeHit = false;
        focusCameraOn(unit.r, unit.c);
      } else if (sk.type === 'three_tigers') {
        focusCameraOn(tr, tc); await sleep(140);
        let totalSteal = 0;
        const targets = units.filter(x => x.team !== allyT && x.hp > 0 && manhattan(tr, tc, x.r, x.c) <= 1);
        for (let w = 0; w < 3; w++) {
          VfxEngine.spawnClaw(tr, tc, w % 2 === 0 ? '#c83e37' : '#9370a8');
          triggerCameraShake(5, 120);
          await sleep(90);
        }
        triggerImpactFrame();
        for (const e of targets) {
          if (e.hp <= 0) continue;
          primaryEnemy = e;
          VfxEngine.spawnClaw(e.r, e.c, '#c83e37');
          if (e.shield > 0) { totalSteal += e.shield; e.shield = 0; }
          if (e.buffTurns > 0) { totalSteal += 20; e.buffTurns = 0; }
          if (e.r === tr && e.c === tc) loseMorale(e, 2, '三虎挫銳');
          await applyDamage(e, calcDamage(stats.atk * 1.40, getEffectiveStats(e).def * 0.7, false, e, unit), false, false, unit);
        }
        focusCameraOn(unit.r, unit.c);
        const heal = Math.min(unit.maxHp - unit.hp, 25 + totalSteal);
        unit.hp += heal; VfxEngine.spawnRipple(unit.r, unit.c, '#79c997', 2, false);
        spawnFloatText(unit.r, unit.c, `吞噬+${heal}HP`, 'heal');
      } else if (sk.type === 'agu_five_hits') {
        const targets = units.filter(x => x.team !== allyT && x.hp > 0 && manhattan(tr, tc, x.r, x.c) <= 2);
        let prevR = unit.r, prevC = unit.c;
        const critCh = hex.critRate + (unit.bonusCrit || 0) + (unit.hasteBuffTurns > 0 ? 0.2 : 0) + getTeamCmdCritBonus(unit.team);
        for (let i = 0; i < 5; i++) {
          const aliveT = targets.filter(t => t.hp > 0); if (!aliveT.length) break;
          const pick = aliveT[i % aliveT.length]; primaryEnemy = pick;
          focusCameraOn(pick.r, pick.c);
          VfxEngine.spawnDashTrail(prevR, prevC, pick.r, pick.c, '#8ec9c2');
          VfxEngine.spawnSlash(pick.r, pick.c, (i * 1.2) - 1.4, '#8ec9c2', i === 4);
          if (i === 4) {
            AudioManager.play('thunder');
            triggerImpactFrame(); triggerCameraShake(7, 220);
            VfxEngine.spawnCrossSlash(pick.r, pick.c, '#8ec9c2', false);
            VfxEngine.spawnInkGlyph(pick.r, pick.c, '清', '#8ec9c2', 0.7);
            VfxEngine.spawnGroundScar(pick.r, pick.c, 'crack', '#8ec9c2', 1.2);
          }
          const hadStrip = (pick.buffTurns > 0 || pick.shield > 0);
          pick.buffTurns = 0; pick.shield = 0;
          if (hadStrip) { const ah = applyHealAmount(unit, Math.round(unit.maxHp * 0.08)); if (ah > 0) spawnFloatText(unit.r, unit.c, `清流+${ah}`, 'heal'); }
          const hitCrit = combatRandom() < critCh;
          await applyDamage(pick, calcDamage(stats.atk * 0.65, getEffectiveStats(pick).def * 0.65, hitCrit, pick, unit), hitCrit, false, unit);
          prevR = pick.r; prevC = pick.c;
          await sleep(85);
        }
        VfxEngine.spawnDashTrail(prevR, prevC, unit.r, unit.c, '#8ec9c2');
        focusCameraOn(unit.r, unit.c);
      } else if (sk.type === 'revive_aura') {
        const teamFallenIdx = fallenAllies.findIndex(f => f && f.team === allyT && f.hp <= 0 && !f.isTower && !f.isSummon);
        const fallen = teamFallenIdx >= 0
          ? fallenAllies.splice(teamFallenIdx, 1)[0]
          : units.find(u => u.team === allyT && u.hp <= 0 && !u.isTower && !u.isSummon);
        if (fallen) {
          const corpseEmpty = !getUnitAt(fallen.r, fallen.c) && grid[fallen.r]?.[fallen.c] !== 1 && grid[fallen.r]?.[fallen.c] !== 3;
          const spot = corpseEmpty ? { r: fallen.r, c: fallen.c } : (findEmptyAdjacent(fallen.r, fallen.c) || findEmptyAdjacent(unit.r, unit.c) || { r: unit.r, c: unit.c });
          focusCameraOn(spot.r, spot.c); await sleep(150);
          triggerImpactFrame();
          VfxEngine.spawnSkyPillar(spot.r, spot.c, '#ecd29b', false);
          VfxEngine.spawnDomain(spot.r, spot.c, '#79c997', 1.8, true);
          const fullRev = Boolean(unit.equip && unit.equip.weapon === 'ex_yanzhengzai');
          fallen.hp = Math.round(fallen.maxHp * 0.65);
          fallen.qi = 2;
          fallen.r = spot.r; fallen.c = spot.c;
          const vpRev = toViewPos(spot.r, spot.c);
          fallen.visX = vpRev.c * TILE_PX; fallen.visY = vpRev.r * TILE_PX;
          unitCanvasDirty = true;
          fallen.ap = 1; fallen.moved = false; fallen.acted = false;
          fallen.animState = 'idle'; fallen.animFrame = 0; fallen.animTimer = 0;
          clearUnitDebuffs(fallen);
          fallen.reviveGuardTurns = 1;
          spawnFloatText(fallen.r, fallen.c, '英靈復活(減傷50%)！', 'taiji');
        } else {
          VfxEngine.spawnDomain(unit.r, unit.c, '#79c997', 3.4, true);
          units.filter(p => p.team === allyT && p.hp > 0 && !p.isTower).forEach(p => {
            const h = Math.min(p.maxHp - p.hp, Math.round(p.maxHp * 0.40)); p.hp += h;
            VfxEngine.spawnSkyPillar(p.r, p.c, '#79c997', false);
            spawnFloatText(p.r, p.c, `庇佑+${h}`, 'heal');
          });
        }
        units.filter(p => p.team === allyT && p.hp > 0).forEach(p => { p.buffTurns = Math.max(p.buffTurns, 2); });
        renderUnits();
      }
      addLog(`★ ${unit.name} 爆發大絕【${sk.name}】！`, 'ult');
    });
    setUltSpotlight(false);
  } else if (mode === 'combo' && activeComboDef) {
    battleGoalState.comboUses++;
    if (activeStage && activeStage.primaryGoal && activeStage.primaryGoal.type === 'max_combo' && battleGoalState.comboUses > activeStage.primaryGoal.maxUses && !battleGoalState.failedReason) {
      battleGoalState.failedReason = `【${activeStage.primaryGoal.title}】失敗：合體奧義使用次數（${battleGoalState.comboUses}次）超過上限 ${activeStage.primaryGoal.maxUses} 次！`;
    }
    const cdef = activeComboDef; cdef.partners.forEach(p => { p.qi = Math.min(p.qi || 0, 1); });
    if (!pvpState.usedCombos[allyT]) pvpState.usedCombos[allyT] = {};
    pvpState.usedCombos[allyT][cdef.id] = true;
    unit.ultUsedThisRound = true;
    AudioManager.play('ult');
    setUltSpotlight(true);
    await playCutin(cdef.partners, cdef.name, '《論語》合體奧義', true);
    await playAnimWithHitSync(unit, 'cast', async () => {
      if (cdef.id === 'combo_trio') {
        triggerImpactFrame(); triggerCameraShake(6, 260);
        for (const p of units.filter(p => p.team === allyT && p.hp > 0 && !p.isTower)) {
          p.hp = Math.max(1, Math.round(p.maxHp * Math.max(0.15, 1 - p.hp / p.maxHp)));
          p.invincibleTurns = 3; p.lockHpTurns = 2;
          VfxEngine.spawnSkyPillar(p.r, p.c, '#ecd29b', false);
          VfxEngine.spawnTaiji(p.r, p.c);
          spawnFloatText(p.r, p.c, '固窮逆轉！', 'taiji');
        }
        renderUnits();
      } else if (cdef.id === 'combo_kong_hui') {
        const aliveAllies = units.filter(p => p.team === allyT && p.hp > 0 && !p.isTower);
        const aliveCnt = aliveAllies.length;
        AudioManager.play('taiji');
        spawnScreenInkWash('道', '#ecd29b');
        VfxEngine.spawnTaiji(unit.r, unit.c);
        VfxEngine.spawnDomain(unit.r, unit.c, '#ecd29b', 3.4, true);
        aliveAllies.forEach(p => {
          const isCaster = cdef.partners.includes(p);
          p.hp = p.maxHp;
          if (!isCaster) gainMorale(p, 2);
          clearUnitDebuffs(p);
          VfxEngine.spawnRipple(p.r, p.c, '#79c997', 2, false);
          spawnFloatText(p.r, p.c, isCaster ? '滿血淨化！' : '滿血+2戰意！', 'heal');
        });
        renderUnits();
        await sleep(220);
        const targets = units.filter(x => x.team !== allyT && x.hp > 0);
        window._activeAoeHit = true;
        for (const e of targets) {
          if (e.hp <= 0) continue;
          focusCameraOn(e.r, e.c);
          await sleep(120);
          AudioManager.play('thunder');
          triggerImpactFrame(); triggerCameraShake(7, 160);
          VfxEngine.spawnSkyPillar(e.r, e.c, '#ecd29b', false);
          VfxEngine.spawnGroundScar(e.r, e.c, 'crack', '#ecd29b', 1.3);
          primaryEnemy = e;
          await applyDamage(e, 50 + aliveCnt * 12, false, true, unit);
        }
        window._activeAoeHit = false;
        focusCameraOn(unit.r, unit.c);
      } else if (cdef.id === 'combo_kong_lu') {
        const kong = getTeamUnitByHero(allyT, 'p_kong'), lu = getTeamUnitByHero(allyT, 'p_lu'), enemy = getUnitAt(tr, tc); if (!enemy) return; primaryEnemy = enemy;
        const oldLuR = lu ? lu.r : unit.r, oldLuC = lu ? lu.c : unit.c;
        focusCameraOn(enemy.r, enemy.c); await sleep(140);
        VfxEngine.spawnDashTrail(oldLuR, oldLuC, enemy.r, enemy.c, '#e85a54');
        const a1 = findEmptyAdjacent(enemy.r, enemy.c); if (a1 && lu) { lu.r = a1.r; lu.c = a1.c; }
        const a2 = findEmptyAdjacent(lu.r, lu.c); if (a2 && kong) { kong.r = a2.r; kong.c = a2.c; VfxEngine.spawnGroundScar(kong.r, kong.c, 'bagua', '#ecd29b', 1.4); }
        renderUnits();
        AudioManager.play('thunder');
        triggerImpactFrame(); triggerHitstop(75); triggerCameraShake(10, 300, Math.sign(enemy.c - oldLuC), Math.sign(enemy.r - oldLuR));
        VfxEngine.spawnSkyPillar(enemy.r, enemy.c, '#e85a54', true);
        VfxEngine.spawnCrossSlash(enemy.r, enemy.c, '#f0a45d', false);
        VfxEngine.spawnInkGlyph(enemy.r, enemy.c, '命', '#f0a45d', 0.85);
        VfxEngine.spawnGroundScar(enemy.r, enemy.c, 'crack', '#e85a54', 1.5);
        const comboAtk = (kong ? getEffectiveStats(kong).atk : 0) + (lu ? getEffectiveStats(lu).atk : stats.atk);
        const execDmg = calcDamage(comboAtk * 2.2, getEffectiveStats(enemy).def * 0.5, true, enemy);
        await applyDamage(enemy, execDmg, true, false, lu || unit);
        if (enemy.hp > 0) { if (hasActiveAffix('stoic_wood') || enemy.ultAlert) spawnFloatText(enemy.r, enemy.c, enemy.ultAlert ? '警覺免暈！' : '剛毅免疫！', 'info'); else enemy.stunned = true; }
      } else if (cdef.id === 'combo_gong_wo') {
        const enemy = getUnitAt(tr, tc); if (!enemy) return; primaryEnemy = enemy;
        focusCameraOn(enemy.r, enemy.c); await sleep(150);
        triggerImpactFrame(); triggerCameraShake(6, 220);
        VfxEngine.spawnDomain(enemy.r, enemy.c, '#6ea8a1', 1.8, false);
        VfxEngine.spawnCrossSlash(enemy.r, enemy.c, '#ecd29b', false);
        const cut = Math.max(30, Math.round(enemy.hp * 0.5));
        enemy.doubtTurns = 3;
        drainEnemyShaQi(enemy, 999);
        await applyDamage(enemy, cut, false, true, unit);
        if (enemy.hp > 0) spawnFloatText(enemy.r, enemy.c, '懷疑人生3回合！', 'taiji');
      } else if (cdef.id === 'combo_ziyou_zixia') {
        const enemies = units.filter(x => x.team !== allyT && x.hp > 0);
        AudioManager.play('taiji');
        spawnScreenInkWash('雅', '#8ec9c2');
        focusCameraOn(4, 4);
        VfxEngine.spawnDomain(4, 4, '#8ec9c2', 3.6, false);
        VfxEngine.spawnGroundScar(4, 4, 'bagua', '#8ec9c2', 1.4);
        for (const e of enemies) {
          if (isImmuneToKnockback(e)) continue;
          const pullR = e.r + Math.sign(4 - e.r), pullC = e.c + Math.sign(4 - e.c);
          if (grid[pullR]?.[pullC] === 0 && !getUnitAt(pullR, pullC)) {
            VfxEngine.spawnDashTrail(e.r, e.c, pullR, pullC, '#8ec9c2');
            e.r = pullR; e.c = pullC;
          }
        }
        renderUnits();
        await sleep(160);
        VfxEngine.spawnArrowRain(4, 4, isEcoVfx() ? 18 : 30, '#8ec9c2');
        const zzyU = getTeamUnitByHero(allyT, 'p_ziyou'), zzxU = getTeamUnitByHero(allyT, 'p_zixia');
        const avgLitAtk = Math.round(((zzyU ? getEffectiveStats(zzyU).atk : stats.atk) + (zzxU ? getEffectiveStats(zzxU).atk : stats.atk)) / 2);
        const litMult = isPvpBattle() ? 1.55 : 1.90;
        window._activeAoeHit = true;
        for (const e of enemies) {
          if (e.hp <= 0) continue;
          focusCameraOn(e.r, e.c);
          await sleep(120);
          AudioManager.play('thunder');
          triggerImpactFrame(); triggerCameraShake(7, 160);
          VfxEngine.spawnCrossSlash(e.r, e.c, '#8ec9c2', false);
          VfxEngine.spawnGroundScar(e.r, e.c, 'crack', '#8ec9c2', 1.2);
          primaryEnemy = e;
          await applyDamage(e, calcDamage(avgLitAtk * litMult, getEffectiveStats(e).def * 0.6, true, e, unit), true, false, unit);
        }
        window._activeAoeHit = false;
        focusCameraOn(unit.r, unit.c);
      } else if (cdef.id === 'combo_kong_nanzi') {
        const targets = units.filter(x => x.team !== allyT && x.hp > 0);
        const knK = getTeamUnitByHero(allyT, 'p_kong'), knN = getTeamUnitByHero(allyT, 'p_nanzi');
        const avgKnAtk = Math.round(((knK ? getEffectiveStats(knK).atk : stats.atk) + (knN ? getEffectiveStats(knN).atk : stats.atk)) / 2);
        const knMult = isPvpBattle() ? 1.60 : 1.95;
        spawnScreenInkWash('天', '#e0827c');
        window._activeAoeHit = true;
        for (const e of targets) {
          if (e.hp <= 0) continue;
          focusCameraOn(e.r, e.c);
          await sleep(120);
          AudioManager.play('thunder');
          triggerImpactFrame(); triggerCameraShake(7, 170);
          VfxEngine.spawnSkyPillar(e.r, e.c, '#e0827c', true);
          VfxEngine.spawnGroundScar(e.r, e.c, 'crack', '#e0827c', 1.3);
          primaryEnemy = e;
          await applyDamage(e, calcDamage(avgKnAtk * knMult, getEffectiveStats(e).def * 0.55, true, e, unit), true, false, unit);
          if (e.hp > 0) e.confusedTurns = 1;
        }
        window._activeAoeHit = false;
        focusCameraOn(unit.r, unit.c);
      } else if (cdef.id === 'combo_lu_taishan') {
        focusCameraOn(tr, tc); await sleep(150);
        for (let w = 0; w < 3; w++) {
          VfxEngine.spawnClaw(tr, tc, w % 2 === 0 ? '#f0a45d' : '#c83e37');
          triggerCameraShake(6, 130);
          await sleep(95);
        }
        triggerImpactFrame();
        for (const e of units.filter(x => x.team !== allyT && x.hp > 0 && manhattan(tr, tc, x.r, x.c) <= 2)) {
          if (e.hp <= 0) continue;
          focusCameraOn(e.r, e.c); await sleep(130);
          primaryEnemy = e;
          VfxEngine.spawnClaw(e.r, e.c, '#c83e37');
          await applyDamage(e, 95, false, true, unit);
          if (e.hp > 0) { if (hasActiveAffix('stoic_wood') || e.ultAlert) spawnFloatText(e.r, e.c, e.ultAlert ? '警覺免暈！' : '剛毅免疫！', 'info'); else { e.stunned = true; spawnFloatText(e.r, e.c, '恐懼暈眩！', 'info'); } }
          await sleep(100);
        }
        focusCameraOn(unit.r, unit.c);
      } else if (cdef.id === 'combo_min_boniu') {
        const minU = cdef.partners.find(p => getHeroKey(p) === 'p_min') || unit;
        const boniuU = cdef.partners.find(p => getHeroKey(p) === 'p_boniu') || unit;
        AudioManager.play('guqin');
        spawnScreenInkWash('命', '#8ec9c2');
        VfxEngine.spawnDomain(unit.r, unit.c, '#8ec9c2', 3.0, true);
        let totalDebuffs = 0;
        const aliveAllies = units.filter(p => p.team === allyT && p.hp > 0 && !p.isTower);
        aliveAllies.forEach(p => {
          const cnt = countUnitDebuffs(p) + (p.atkDownTurns > 0 ? 1 : 0);
          totalDebuffs += cnt;
          if (cnt > 0) VfxEngine.spawnCurseChain(p.r, p.c, unit.r, unit.c, '#b87ce6');
          clearUnitDebuffs(p);
          p.shield = (p.shield || 0) + 75;
          p.wuchengGuardTurns = Math.max(p.wuchengGuardTurns || 0, 1);
          VfxEngine.spawnRipple(p.r, p.c, '#8ec9c2', 2, false);
          spawnFloatText(p.r, p.c, cnt > 0 ? `轉厄+護盾75` : '冰心護盾+75', 'heal');
        });
        renderUnits();
        await sleep(isEcoVfx() ? 140 : 220);
        const foeTargets = units.filter(x => x.team !== allyT && x.hp > 0 && (manhattan(minU.r, minU.c, x.r, x.c) <= 3 || manhattan(boniuU.r, boniuU.c, x.r, x.c) <= 3));
        const trueDmg = 60 + Math.min(8, totalDebuffs) * 18;
        if (foeTargets.length > 0) {
          AudioManager.play('thunder');
          triggerImpactFrame(); triggerCameraShake(7, 170);
          window._activeAoeHit = true;
          for (const e of foeTargets) {
            if (e.hp <= 0) continue;
            primaryEnemy = e;
            VfxEngine.spawnCurseChain(unit.r, unit.c, e.r, e.c, '#b87ce6');
            VfxEngine.spawnGroundScar(e.r, e.c, 'crack', '#8ec9c2', 1.3);
            VfxEngine.spawnInkGlyph(e.r, e.c, totalDebuffs > 0 ? '厄' : '寒', '#b87ce6', 0.72);
            e.slowMoveTurns = Math.max(e.slowMoveTurns || 0, 2);
            e.defBreakTurns = Math.max(e.defBreakTurns || 0, 2);
            e.internalBleedTurns = Math.max(e.internalBleedTurns || 0, 2);
            await applyDamage(e, trueDmg, false, true, unit);
            if (e.hp > 0) spawnFloatText(e.r, e.c, '極寒破防・厄噬！', 'info');
            await sleep(isEcoVfx() ? 55 : 85);
          }
          window._activeAoeHit = false;
        }
        focusCameraOn(unit.r, unit.c);
      } else if (cdef.id === 'combo_zhonggong_ranyou') {
        const zhong = cdef.partners.find(p => getHeroKey(p) === 'p_zhonggong') || unit;
        const ranyou = cdef.partners.find(p => getHeroKey(p) === 'p_ranyou') || unit;
        const zStats = getEffectiveStats(zhong);
        const rStats = getEffectiveStats(ranyou);
        spawnScreenInkWash('鎮', '#ecd29b');
        focusCameraOn(zhong.r, zhong.c);
        VfxEngine.spawnSkyPillar(zhong.r, zhong.c, '#ecd29b', false);
        VfxEngine.spawnDebris(zhong.r, zhong.c);
        VfxEngine.spawnRipple(zhong.r, zhong.c, '#c83e37', 3, false);
        triggerCameraShake(7, 190);
        zhong.tauntTurns = Math.max(zhong.tauntTurns || 0, 2);
        const zShield = Math.round(zStats.def * 2.2);
        zhong.thornsShield = Math.max(zhong.thornsShield || 0, zShield);
        zhong.shield = (zhong.shield || 0) + zShield;
        spawnFloatText(zhong.r, zhong.c, `南面鎮嶽・反傷盾+${zShield}`, 'taiji');
        const nearFoes = units.filter(x => x.team !== allyT && x.hp > 0 && manhattan(zhong.r, zhong.c, x.r, x.c) <= 3);
        nearFoes.forEach(e => {
          e.defBreakTurns = Math.max(e.defBreakTurns || 0, 2);
          e.shakenTurns = Math.max(e.shakenTurns || 0, 2);
          spawnFloatText(e.r, e.c, '震地破防！', 'info');
        });
        await sleep(isEcoVfx() ? 140 : 210);
        const spawnedTowers = [];
        const pickTowerTile = (cr, cc) => {
          const adj = findEmptyAdjacent(cr, cc);
          if (adj) return adj;
          for (let dist = 2; dist <= 3; dist++) {
            for (let r = 0; r < GRID_SIZE; r++) for (let c = 0; c < GRID_SIZE; c++) {
              if (manhattan(cr, cc, r, c) === dist && grid[r][c] !== 1 && grid[r][c] !== 3 && !getUnitAt(r, c)) return { r, c };
            }
          }
          return null;
        };
        for (let k = 0; k < 2; k++) {
          const pos = pickTowerTile(ranyou.r, ranyou.c);
          if (!pos) break;
          const tw = instantiateUnit(DATA_UNITS.arrow_tower, pos.r, pos.c, `${allyT}_tower_${summonCounter++}`, null);
          tw.team = allyT; tw.isSummon = true;
          tw.maxHp = Math.max(tw.maxHp, Math.round(ranyou.maxHp * 0.72)); tw.hp = tw.maxHp;
          tw.baseAtk = Math.max(tw.baseAtk, Math.round(rStats.atk * 0.88));
          tw.baseDef = Math.max(tw.baseDef, Math.round(rStats.def * 0.78));
          tw.range = 4;
          const vpt = toViewPos(pos.r, pos.c); tw.visX = vpt.c * TILE_PX; tw.visY = vpt.r * TILE_PX;
          units.push(tw);
          spawnedTowers.push(tw);
          VfxEngine.spawnDebris(pos.r, pos.c);
          VfxEngine.spawnInkGlyph(pos.r, pos.c, '壘', '#ecd29b', 0.75);
          spawnFloatText(pos.r, pos.c, '治賦箭塔！', 'taiji');
        }
        renderUnits();
        await sleep(isEcoVfx() ? 110 : 165);
        const volleyTargets = units.filter(x => x.team !== allyT && x.hp > 0 && (
          spawnedTowers.some(tw => manhattan(tw.r, tw.c, x.r, x.c) <= 4) ||
          manhattan(ranyou.r, ranyou.c, x.r, x.c) <= 4
        ));
        if (volleyTargets.length > 0) {
          AudioManager.play('slash');
          VfxEngine.spawnArrowRain(ranyou.r, ranyou.c, isEcoVfx() ? 16 : 26, '#ecd29b');
          triggerImpactFrame(); triggerCameraShake(6, 150);
          window._activeAoeHit = true;
          for (const e of volleyTargets) {
            if (e.hp <= 0) continue;
            primaryEnemy = e;
            const shooter = spawnedTowers.length ? spawnedTowers[0] : ranyou;
            await VfxEngine.fireProjectile(shooter.r, shooter.c, e.r, e.c, 'arrow', '#f0a45d');
            AudioManager.play('slash');
            VfxEngine.spawnHitSparks(e.r, e.c, true);
            await applyDamage(e, calcDamage(stats.atk * 1.35, getEffectiveStats(e).def * 0.65, false, e, unit), false, false, unit);
            await sleep(isEcoVfx() ? 45 : 70);
          }
          window._activeAoeHit = false;
        }
        focusCameraOn(unit.r, unit.c);
      } else if (cdef.id === 'combo_agu_yanzhengzai') {
        AudioManager.play('taiji');
        spawnScreenInkWash('清', '#79c997');
        VfxEngine.spawnTaiji(unit.r, unit.c);
        VfxEngine.spawnDomain(unit.r, unit.c, '#79c997', 3.4, true);
        VfxEngine.spawnRipple(unit.r, unit.c, '#fff3d6', 2, false);
        VfxEngine.spawnBambooSlip(unit.r, unit.c, '#79c997');
        await sleep(isEcoVfx() ? 140 : 210);
        AudioManager.play('bell');
        const aliveAllies = units.filter(p => p.team === allyT && p.hp > 0 && !p.isTower);
        for (const p of aliveAllies) {
          clearUnitDebuffs(p);
          const healAmt = Math.round(p.maxHp * 0.45);
          const realH = applyHeal(p, healAmt);
          p.dodgeCounterTurns = Math.max(p.dodgeCounterTurns || 0, 1);
          p.thornsShield = Math.max(p.thornsShield || 0, 60);
          p.shield = (p.shield || 0) + 60;
          p.motherShieldActive = true;
          VfxEngine.spawnSkyPillar(p.r, p.c, '#fff3d6', false);
          VfxEngine.spawnDashTrail(p.r, Math.max(0, p.c - 1), p.r, p.c, '#79c997');
          spawnFloatText(p.r, p.c, realH > 0 ? `+${realH}・閃反盾！` : '淨化・閃反盾！', 'heal');
          await sleep(isEcoVfx() ? 40 : 65);
        }
        renderUnits();
        focusCameraOn(unit.r, unit.c);
      }
      addLog(`★★★ 合體奧義【${cdef.name}】發動！`, 'ult');
    });
    setUltSpotlight(false);
    activeComboDef = null;
  }

  if (activeUltOrCombo && ultAlertPendingIds.size > 0) {
    ultAlertPendingIds.forEach(eid => {
      const eu = getUnitById(eid);
      if (eu && eu.hp > 0 && !eu.ultAlert) {
        eu.ultAlert = true;
        spawnFloatText(eu.r, eu.c, '絕學警覺！', 'taiji');
        addLog(`⚠ ${eu.name} 進入【絕學警覺】：本回合後續大絕／合體技減傷 50% 且免疫暈眩！`, 'enemy');
      }
    });
    ultAlertPendingIds.clear();
    renderUnits();
  }
  activeUltOrCombo = false;
  await checkTaijiCombo(unit, primaryEnemy);
  if (isPvpBattle()) {
    if (primaryEnemy && primaryEnemy.isNeutral && primaryEnemy.hp > 0 && unit.hp > 0) {
      await executeNeutralBeastCounter(primaryEnemy, unit);
    } else if ((pvpCounterChoice === 'basic' || pvpCounterChoice === 'skill') && primaryEnemy && primaryEnemy.hp > 0 && unit.hp > 0) {
      await sleep(140);
      await executePlayerCounter(primaryEnemy, unit, pvpCounterChoice);
    }
  } else if ((mode === 'basic' || mode === 'skill') && primaryEnemy && primaryEnemy.hp > 0 && primaryEnemy.team === 'enemy' && unit.hp > 0) {
    await executeEnemyCounter(primaryEnemy, unit);
  }
  if (mode === 'ult' && unit.hp > 0 && hasJade(unit, 'jade_shashen')) {
    unit.skillCd = Math.max(0, (unit.skillCd || 0) - 1);
    unit.ultCd = Math.max(0, (unit.ultCd || 0) - 1);
    spawnFloatText(unit.r, unit.c, '殺身成仁・全CD-1', 'taiji');
  }
  if (unit._leiliKillTrigger || unit.sealPostMove) {
    grantPostMove = true;
    unit._leiliKillTrigger = false;
  }
  clearUnitTempSealBuffs(unit);
  unit.hasActedThisTurn = true;
  unit.ap = Math.max(0, unit.ap - 1);
  if (unit.ap > 0) unit.secondActionThisRound = true;
  if (unit.chunqiuPendingExtra && unit.hp > 0) {
    // 【春秋筆・真】擊殺再動：完整再動（可走可打）
    unit.chunqiuPendingExtra = false;
    unit.ap = Math.min(2, unit.ap + 1);
  }
  if (unit.hp > 0 && unit.ap > 0) {
    // 仍有剩餘 AP（疊加 2 AP 或觸發再動）：完整重置移動與行動，可再走再打！
    unit.acted = false;
    unit.moved = false;
    unit.postMoveOnly = false;
    reachableTiles = computeReachable(unit);
    spawnFloatText(unit.r, unit.c, `完整再動(剩${unit.ap}AP)`, 'taiji');
  } else if (grantPostMove && unit.hp > 0) {
    // 冉有【策馬奔襲】打帶跑：AP 耗盡後額外附贈 1 次純移動撤退（不佔 AP）
    unit.acted = true;
    unit.moved = false;
    unit.ap = 0;
    unit.postMoveOnly = true;
    reachableTiles = computeReachable(unit);
    spawnFloatText(unit.r, unit.c, '打帶跑！可再移動', 'taiji');
  } else {
    unit.acted = true;
    unit.moved = true;
    unit.ap = 0;
    unit.postMoveOnly = false;
  }
  const _postAsp = getTeamPureAspect(allyT);
  if (_prePureYinAllies.size > 0 && unit.hp > 0 && !unit.pureAspectQiUsedThisRound && (_postAsp === 'yin' || _postAsp === 'dual')) {
    let didSupport = false;
    let didDebuff = false;
    for (const [aid, prev] of _prePureYinAllies.entries()) {
      const a = units.find(x => x.id === aid && x.hp > 0);
      if (!a) continue;
      const curDeb = countUnitDebuffs(a) + (a.atkDownTurns > 0 ? 1 : 0);
      if (a.hp > prev.hp || (a.shield || 0) > prev.shield || curDeb < prev.deb) { didSupport = true; break; }
    }
    if (!didSupport) {
      for (const [fid, prevDeb] of _prePureYinFoes.entries()) {
        const f = units.find(x => x.id === fid && x.hp > 0);
        if (!f) continue;
        const curDeb = countUnitDebuffs(f) + (f.atkDownTurns > 0 ? 1 : 0) + (f.harshTaxTurns > 0 ? 1 : 0);
        if (curDeb > prevDeb) { didDebuff = true; break; }
      }
    }
    if (didSupport) tryTriggerPureAspectMorale(unit, 'yin', '施展治療／護盾／淨化');
    else if (didDebuff) tryTriggerPureAspectMorale(unit, 'yin', '對敵附加負面狀態');
  }
  applyPostActionCompoundHex(unit, primaryEnemy);
  actionMode = 'move';
  setTeamLastAction(allyT, { unitId: unit.id, name: unit.name, yinYang: getEffectiveYinYang(unit) });
  } catch (err) {
    console.error('executePlayerAction error:', err);
    addLog(`⚠ 行動執行異常已自動恢復：${err?.message || err}`, 'enemy');
  } finally {
    actionLockBusy = false;
    activeActionMode = 'basic';
    activeSkillPen40 = false;
    activeUltOrCombo = false;
    ultAlertPendingIds.clear();
    setUltSpotlight(false);
    activeComboDef = null;
    actionMode = 'move';
    if (isOnlinePvp() && !onlinePvp.isReplaying) {
      onlineCombatRng = null;
      onlinePvp.activeRemoteEvent = null;
    }
    if (gameState !== STATE.GAME_OVER && currentScene === 'battle') {
      if (isPvpBattle()) {
        await advancePvpTurnAfterAction(unit);
      } else {
        await checkAndSpawnReinforcements(false);
        if (!checkVictoryOrDefeat()) {
          setState(STATE.PLAYER_TURN);
          renderAll();
        }
      }
    }
  }
}

function findEmptyAdjacent(r, c) {
  for (const [dr, dc] of [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [-1, -1], [1, -1], [-1, 1]]) {
    const nr = r + dr, nc = c + dc;
    if (nr >= 0 && nr < GRID_SIZE && nc >= 0 && nc < GRID_SIZE && grid[nr][nc] !== 1 && grid[nr][nc] !== 3 && !getUnitAt(nr, nc)) return { r: nr, c: nc };
  }
  return null;
}

async function checkTaijiCombo(currUnit, targetEnemy) {
  const lastAct = getTeamLastAction(currUnit.team);
  if (!lastAct || lastAct.unitId === currUnit.id) return;
  const prev = getUnitById(lastAct.unitId); if (!prev || prev.team !== currUnit.team) return;
  if (manhattan(prev.r, prev.c, currUnit.r, currUnit.c) === 1 && canTriggerTaiji(lastAct.yinYang, getEffectiveYinYang(currUnit))) {
    if (!isPvpBattle()) battleGoalState.taijiCount++;
    AudioManager.play('taiji'); triggerHitstop(60);
    const foeT = getFoeTeam(currUnit), allyT = getAllyTeam(currUnit);
    const curAtk = getEffectiveStats(currUnit).atk;
    const dmg = Math.round(22 + curAtk * 0.45) + (getHex().taijiBonus || 0) + (hasActiveAffix('harmony_diff') ? 45 : 0);
    const victim = (targetEnemy && targetEnemy.hp > 0 && targetEnemy.team !== allyT) ? targetEnemy : units.filter(e => e.team === foeT && e.hp > 0)[0];
    const hasHeer = hasJade(prev, 'jade_heer') || hasJade(currUnit, 'jade_heer');
    if (victim) {
      spawnVfx(victim.r, victim.c, true, '太極合擊！', 'taiji', '#ecd29b'); triggerCameraShake(4, 180); spawnFloatText(victim.r, victim.c, `太極 +${dmg}`, 'taiji');
      await applyDamage(victim, dmg, false, true, currUnit);
      if (victim.hp > 0) {
        if (isPvpBattle()) { loseMorale(victim, 1, '太極挫銳'); }
        else drainEnemyShaQi(victim, 20, '太極化煞');
      }
      if (hasHeer) {
        const splashTargets = units.filter(e => e.team !== allyT && e.hp > 0 && e.id !== victim.id && manhattan(victim.r, victim.c, e.r, e.c) <= 1);
        for (const se of splashTargets) {
          spawnFloatText(se.r, se.c, `和而不同-${dmg}`, 'taiji');
          await applyDamage(se, dmg, false, true, currUnit);
        }
      }
    }
    const isKongCmd = isPvpBattle() && getTeamCommander(allyT) === 'p_kong';
    const hasDuiPure = (getUnitHexKey(prev) === 'dui_dui' || getUnitHexKey(currUnit) === 'dui_dui');
    [prev, currUnit].forEach(u => {
      const th = isKongCmd ? Math.round(u.maxHp * 0.15) : 12;
      applyHealAmount(u, th + (hasDuiPure ? Math.round(u.maxHp * 0.10) : 0), u);
      if (hasDuiPure) {
        u.shield = (u.shield || 0) + 15;
        spawnFloatText(u.r, u.c, '兌為澤+10%血/+15盾', 'heal');
      }
      gainMorale(u, 1);
    });
    if (hasHeer) {
      units.filter(a => a.team === allyT && a.hp > 0 && !a.isTower && a.id !== prev.id && a.id !== currUnit.id).forEach(a => {
        gainMorale(a, 1);
        spawnFloatText(a.r, a.c, '和而不同+1戰意', 'info');
      });
    }
    addLog(`★ 【太極合擊】(${prev.name}×${currUnit.name}) 追加 ${dmg} 真傷並雙方 +1 戰意${isKongCmd ? '、主帥加護回血15%' : ''}！`, 'taiji');
  }
}

let activeActionMode = 'basic';
let activeSkillPen40 = false;
let activeUltOrCombo = false;
let ultAlertPendingIds = new Set();
let reinforcementWaveIdx = 0;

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
function calcDamage(atk, def, isCrit, target, attacker = null) {
  let effDef = (activeSkillPen40 && target && target.team === 'enemy') ? def * 0.5 : def;
  if (attacker && attacker.hasTigerPen) effDef = effDef * 0.75;
  if (attacker && attacker.sealPen30) effDef = effDef * 0.70;
  if (attacker && target && getUnitHexKey(attacker) === 'li_li' && (countUnitDebuffs(target) > 0 || target.burnTurns > 0)) effDef = effDef * 0.75;
  let raw = Math.max(8, Math.round(atk - effDef * 0.55));
  const motherCritImm = Boolean(target && target.shield > 0 && target.motherShieldActive);
  if (isCrit && !motherCritImm) {
    let critExtra = 0.5;
    if (isPvpBattle() && target) {
      const antiCrit = Math.min(0.35, Math.floor(Math.max(0, effDef) / 10) * 0.05);
      critExtra *= (1 - antiCrit);
    }
    raw = Math.round(raw * (1 + critExtra));
  }
  if (getHex().stillDmgRed && target && !target.moved) raw = Math.round(raw * (1 - getHex().stillDmgRed));
  if (target && getHeroKey(target) === 'p_gong' && getActiveSynergies(target.team).earthSky) raw = Math.round(raw * 0.6);
  if (target && target.defStanceTurns > 0) raw = Math.round(raw * 0.75);
  if (target && target.vulnerableTurns > 0) {
    const vMult = (target.team === 'enemy' && hasActiveAffix('stoic_wood')) ? 1.70 : 1.35;
    raw = Math.round(raw * vMult);
  }
  return Math.max(1, raw);
}

async function playLunge(attacker, tr, tc) {
  const anc = unitAncMap.get(attacker.id);
  const box = anc ? anc._box : null;
  const vpA = toViewPos(attacker.r, attacker.c), vpT = toViewPos(tr, tc);
  const dx = Math.sign(vpT.c - vpA.c), dy = Math.sign(vpT.r - vpA.r);
  const dist = manhattan(attacker.r, attacker.c, tr, tc);
  const push = dist <= 1 ? 34 : 18;
  // 蓄力後拉 -> 瞬衝突刺 -> 彈回原位（單畫布精靈圖與白盒同步生效）
  attacker.lungeX = -dx * 9; attacker.lungeY = -dy * 9; attacker.lungeScale = 1;
  unitCanvasDirty = true;
  if (box && box.style.display !== 'none') box.style.transform = `translate3d(${-dx * 9}px, ${-dy * 9}px, 0)`;
  await sleep(48);
  attacker.lungeX = dx * push; attacker.lungeY = dy * push; attacker.lungeScale = 1.07;
  unitCanvasDirty = true;
  if (box && box.style.display !== 'none') box.style.transform = `translate3d(${dx * push}px, ${dy * push}px, 0) scale(1.07)`;
  await sleep(92);
  attacker.lungeX = 0; attacker.lungeY = 0; attacker.lungeScale = 1;
  unitCanvasDirty = true;
  if (box && box.style.display !== 'none') box.style.transform = '';
}

async function applyDamage(target, dmg, isCrit, isTrue = false, attacker = null) {
  if (target.invincibleTurns > 0) { spawnFloatText(target.r, target.c, '無敵！', 'taiji'); return; }

  // 仲弓【泰山石敢當】被動全額擋刀（周圍1格限2次/大回合；宗廟之器2格無限次）
  if (!isTrue && attacker && attacker.team !== target.team && isHumanControlledTeam(target.team) && !target._isGuardedHit && !target.isTower) {
    const zhong = units.find(z =>
      z.team === target.team && z.hp > 0 && !z.isTower && z.id !== target.id &&
      getHeroKey(z) === 'p_zhonggong' && !z.stunned && z.sleepTurns <= 0 && z.silenceTurns <= 0 &&
      (z.fortressTurns > 0 || (z.guardCountThisRound || 0) < 2) &&
      manhattan(z.r, z.c, target.r, target.c) <= (z.fortressTurns > 0 ? 2 : 1)
    );
    if (zhong) {
      zhong.guardCountThisRound = (zhong.guardCountThisRound || 0) + 1;
      spawnFloatText(zhong.r, zhong.c, '🛡 泰山擋刀！', 'taiji');
      addLog(`🛡 ${zhong.name} 發動【泰山石敢當】，替 ${target.name} 全額承接此次攻擊！`, 'taiji');
      const zDef = getEffectiveStats(zhong).def;
      const tDef = getEffectiveStats(target).def;
      const defDiffReduce = Math.max(0, Math.round((zDef - tDef) * 0.55));
      const redDmg = Math.max(1, dmg - defDiffReduce);
      zhong._isGuardedHit = true;
      await applyDamage(zhong, redDmg, isCrit, false, attacker);
      zhong._isGuardedHit = false;
      triggerDuiGenSympathy(zhong);
      return;
    }
  }

  // 阿谷處女／《雷厲風行》／阿谷主帥光環閃避與機鋒反擊判定（AOE／真傷／易傷完全無視閃避）
  if (!isTrue && !activeUltOrCombo && !window._activeAoeHit && attacker && target.vulnerableTurns <= 0) {
    const aguPassive = hasExclusiveActive(target, 'ex_agu') ? 0.20 : 0;
    const aguCmdDodge = (isPvpBattle() && getTeamCommander(target.team) === 'p_agu') ? 0.12 : 0;
    const leiliDodge = (target.dodgeTurns > 0 && target.leiliDodgeBoost) ? 0.35 : 0;
    const xunPureDodge = (getUnitHexKey(target) === 'xun_xun') ? 0.15 : 0;
    const dodgeChance = Math.min(0.95, (target.dodgeCounterTurns > 0 ? 0.80 : (target.dodgeTurns > 0 ? Math.max(0.30, leiliDodge) : 0)) + aguPassive + aguCmdDodge + xunPureDodge);
    if (dodgeChance > 0 && combatRandom() < dodgeChance) {
      spawnFloatText(target.r, target.c, '閃避！', 'taiji');
      if (getUnitHexKey(target) === 'zhen_xun' && (target.skillCd || 0) > 0) {
        target.skillCd = Math.max(0, target.skillCd - 1);
        spawnFloatText(target.r, target.c, '雷風恆CD-1', 'taiji');
      }
      if (isPvpBattle() && getTeamCommander(target.team) === 'p_agu') {
        const ah = applyHealAmount(target, Math.round(target.maxHp * 0.10));
        if (ah > 0) spawnFloatText(target.r, target.c, `清流+${ah}血`, 'heal');
      }
      if (target.dodgeCounterTurns > 0 && attacker.hp > 0 && attacker.team !== target.team) {
        const aguMult = (hasExclusiveActive(target, 'ex_agu') ? 1.6 : 1.2) * (hasJade(target, 'jade_budong') ? 1.35 : 1.0);
        const cd = calcDamage(getEffectiveStats(target).atk * aguMult, getEffectiveStats(attacker).def, false, attacker, target);
        spawnFloatText(target.r, target.c, '機鋒反擊！', 'taiji');
        await playLunge(target, attacker.r, attacker.c);
        await applyDamage(attacker, cd, false, false, target);
        if (attacker.hp > 0) loseMorale(attacker, 1, '機鋒挫銳');
        gainMorale(target, 1);
        if (hasJade(target, 'jade_budong')) target.defStanceTurns = Math.max(target.defStanceTurns, 1);
      }
      return;
    }
  }

  let finalDmg = dmg, woke = false;
  if (target.sleepTurns > 0) { target.sleepTurns = 0; finalDmg = Math.round(dmg * 1.5); woke = true; }
  const targetHadDebuffs = countUnitDebuffs(target) > 0;
  // v3.2 天人合一重卦與單一本命天賦：攻防倍率結算（甲乙雙方對稱生效）
  if (attacker && isHumanControlledTeam(attacker.team)) {
    let jadeDmgMult = 1.0;
    const ajb = getUnitJadeSlotBonuses(attacker);
    if (ajb.dmgPct > 0) jadeDmgMult += ajb.dmgPct;
    const atkHexK = getUnitHexKey(attacker);
    if (atkHexK === 'li_li' && (targetHadDebuffs || target.burnTurns > 0)) jadeDmgMult += 0.15;
    if (atkHexK === 'zhen_zhen' && (attacker.moveDistThisTurn || 0) > 0) {
      jadeDmgMult += Math.min(0.32, (attacker.moveDistThisTurn || 0) * 0.08);
    }
    if (hasJade(attacker, 'jade_buqi') && targetHadDebuffs) jadeDmgMult += 0.20;
    if (hasJade(attacker, 'jade_leili') && (attacker.moveDistThisTurn || 0) > 0) {
      jadeDmgMult += Math.min(0.40, (attacker.moveDistThisTurn || 0) * 0.08);
    }
    if (hasJade(attacker, 'jade_budong') && !attacker.moved) jadeDmgMult += 0.20;
    const lwAtk = getLoneWolfTier(attacker.team);
    if (lwAtk.dmgMult > 1.0) jadeDmgMult *= lwAtk.dmgMult;
    if (attacker.secondActionThisRound) jadeDmgMult *= 0.85;
    if (jadeDmgMult !== 1.0) finalDmg = Math.round(finalDmg * jadeDmgMult);
  }
  if (isHumanControlledTeam(target.team)) {
    if (hasJade(target, 'jade_budong') && !target.moved) finalDmg = Math.max(1, Math.round(finalDmg * 0.80));
    if (getUnitHexKey(target) === 'qian_kun' && target.hp < target.maxHp * 0.60) {
      finalDmg = Math.max(1, Math.round(finalDmg * 0.80));
      spawnFloatText(target.r, target.c, '天地否-20%', 'info');
    }
    const lwDef = getLoneWolfTier(target.team);
    if (lwDef.dmgTakenMult < 1.0) finalDmg = Math.max(1, Math.round(finalDmg * lwDef.dmgTakenMult));
  }
  if (target.team === 'player' && target.firstTurnGuardTurns > 0 && !isTrue) {
    finalDmg = Math.max(1, Math.round(finalDmg * 0.7));
  }
  // v1.42 方案A：演武防禦抗非大絕真傷（每10防降5%，上限35%；苛政真傷不受此限）
  if (isPvpBattle() && isTrue && !activeUltOrCombo && !target._isHarshTaxHit && !target._isBurnHit) {
    const tDef = getEffectiveStats(target).def;
    const antiTrue = Math.min(0.35, Math.floor(Math.max(0, tDef) / 10) * 0.05);
    if (antiTrue > 0) finalDmg = Math.max(1, Math.round(finalDmg * (1 - antiTrue)));
  }
  // v1.42 方案A：【未動堅守】演武尚未行動武將首次受擊減傷 20%
  if (isPvpBattle() && !target.hasActedThisTurn && !target.unactedGuardUsed && !target.isTower && attacker && attacker.team !== target.team) {
    target.unactedGuardUsed = true;
    finalDmg = Math.max(1, Math.round(finalDmg * 0.80));
    spawnFloatText(target.r, target.c, '未動堅守-20%', 'info');
  }
  // v1.42 方案E＆F：武城減傷 / 復活減傷 / 主帥光環增減傷
  if (target.wuchengGuardTurns > 0) finalDmg = Math.max(1, Math.round(finalDmg * 0.80));
  if (target.sealDmgRedTurns > 0) finalDmg = Math.max(1, Math.round(finalDmg * 0.70));
  if (target.reviveGuardTurns > 0) finalDmg = Math.max(1, Math.round(finalDmg * 0.50));
  if (isPvpBattle()) {
    const tCmd = getTeamCommander(target.team);
    const aCmd = attacker ? getTeamCommander(attacker.team) : null;
    if (tCmd === 'p_nanzi' && turnNumber === 1) finalDmg = Math.max(1, Math.round(finalDmg * 0.85));
    if (tCmd === 'p_ziyou' && (target.stunned || target.frozenTurns > 0 || target.sleepTurns > 0)) finalDmg = Math.max(1, Math.round(finalDmg * 0.65));
    if (aCmd === 'p_nanzi' && targetHadDebuffs) finalDmg = Math.round(finalDmg * 1.15);
    if (aCmd === 'p_taishan' && (target.shield || 0) > 0) finalDmg = Math.round(finalDmg * 1.25);
  }
  // 【太初・獲麟神劍】所有攻擊額外追加 35% 無視防禦真實傷害
  if (!isTrue && attacker && attacker.equip && attacker.equip.weapon === 'tai_chu_sword') {
    finalDmg += Math.max(12, Math.round(finalDmg * 0.35));
  }
  // v1.28 敵將特質【金蟬護體】：每回合免疫首次承受的單體傷害（強制降至 1 點）
  if (target.team === 'enemy' && target.cicadaReady && !isTrue && attacker && attacker.team === 'player' && !activeUltOrCombo) {
    target.cicadaReady = false;
    finalDmg = 1;
    spawnFloatText(target.r, target.c, '金蟬護體！', 'taiji');
    addLog(`⚠ ${target.name} 觸發【金蟬護體】，首次單體傷害降至 1 點！`, 'enemy');
  }
  // v1.26 伏兵【奇襲減傷】：進場當回合尚未行動前承受所有傷害減免 50%
  if (target.team === 'enemy' && target.ambushGuard) {
    finalDmg = Math.max(1, Math.round(finalDmg * 0.5));
    spawnFloatText(target.r, target.c, '奇襲減傷50%', 'info');
  }
  // v1.28 敵軍盾兵【鐵壁援護】：相鄰存活未受控盾兵自動替友軍分攤 35% 傷害
  if (target.team === 'enemy' && target.enemyType !== 'soldier' && !isTrue && !target._shieldShared && finalDmg > 5) {
    const guardSoldier = units.find(s =>
      s.team === 'enemy' && s.hp > 0 && s.enemyType === 'soldier' && s.id !== target.id &&
      !s.stunned && s.sleepTurns <= 0 && s.frozenTurns <= 0 &&
      manhattan(s.r, s.c, target.r, target.c) === 1
    );
    if (guardSoldier) {
      const share = Math.round(finalDmg * 0.35);
      finalDmg -= share;
      guardSoldier._shieldShared = true;
      spawnFloatText(guardSoldier.r, guardSoldier.c, `鐵壁分傷-${share}`, 'info');
      await applyDamage(guardSoldier, share, false, true, null);
      guardSoldier._shieldShared = false;
    }
  }
  // v1.19 菁英／首領【絕學警覺】：同回合後續大絕／合體技傷害減免 50%
  if (activeUltOrCombo && target.team === 'enemy' && (target.enemyType === 'elite' || target.enemyType === 'boss')) {
    if (target.ultAlert) {
      finalDmg = Math.max(1, Math.round(finalDmg * 0.5));
      spawnFloatText(target.r, target.c, '警覺減傷50%', 'info');
    } else {
      ultAlertPendingIds.add(target.id);
    }
  }

  // 閔子騫【孝感動天】(70%) 或 常駐【共患難被動】(50%，替周圍2格最低血友軍分傷) + 【順母援護盾擊】
  let minGuardTriggered = null;
  if (target.linkTurns > 0 && target.linkGuardianId) {
    const guardian = getUnitById(target.linkGuardianId);
    if (guardian && guardian.hp > 0 && guardian.id !== target.id) {
      const share = Math.round(finalDmg * 0.7);
      finalDmg -= share;
      if (!guardian.minShareQiThisRound) { guardian.minShareQiThisRound = true; gainMorale(guardian, 1, '共患難'); }
      spawnFloatText(guardian.r, guardian.c, `代傷-${share}`, 'info');
      await applyDamage(guardian, share, false, true, null);
      if (getHeroKey(guardian) === 'p_min') minGuardTriggered = guardian;
    }
  } else if (!isTrue && isHumanControlledTeam(target.team) && !target.isTower && attacker && attacker.team !== target.team && !target._minShared) {
    const minU = units.find(m =>
      m.team === target.team && m.hp > 0 && !m.isTower && m.id !== target.id &&
      getHeroKey(m) === 'p_min' && !m.stunned && m.sleepTurns <= 0 && m.silenceTurns <= 0 &&
      manhattan(m.r, m.c, target.r, target.c) <= 2
    );
    if (minU) {
      const nearAllies = units.filter(a => a.team === minU.team && a.hp > 0 && !a.isTower && a.id !== minU.id && manhattan(minU.r, minU.c, a.r, a.c) <= 2);
      const lowest = nearAllies.sort((a, b) => (a.hp / a.maxHp) - (b.hp / b.maxHp))[0];
      if (lowest && lowest.id === target.id) {
        const share = Math.round(finalDmg * 0.5);
        finalDmg -= share;
        if (!minU.minShareQiThisRound) { minU.minShareQiThisRound = true; gainMorale(minU, 1, '共患難'); }
        spawnFloatText(minU.r, minU.c, `共患難-${share}`, 'info');
        minU._minShared = true;
        await applyDamage(minU, share, false, true, null);
        minU._minShared = false;
        minGuardTriggered = minU;
      }
    }
  }
  if (minGuardTriggered && minGuardTriggered.hp > 0) {
    triggerDuiGenSympathy(minGuardTriggered);
  }
  // 閔子騫特權反擊【順母援護盾擊】
  if (minGuardTriggered && minGuardTriggered.hp > 0 && attacker && attacker.hp > 0 && attacker.team !== minGuardTriggered.team && manhattan(minGuardTriggered.r, minGuardTriggered.c, attacker.r, attacker.c) <= 2 && !minGuardTriggered._shieldBashBusy) {
    minGuardTriggered._shieldBashBusy = true;
    const sbMult = 0.85 * (getUnitHexKey(minGuardTriggered) === 'gen_gen' ? 1.30 : 1.0);
    const sbDmg = calcDamage(getEffectiveStats(minGuardTriggered).atk * sbMult, getEffectiveStats(attacker).def, false, attacker, minGuardTriggered);
    spawnFloatText(minGuardTriggered.r, minGuardTriggered.c, '🛡 援護盾擊！', 'taiji');
    await playLunge(minGuardTriggered, attacker.r, attacker.c);
    await applyDamage(attacker, sbDmg, false, false, minGuardTriggered);
    if (attacker.hp > 0) {
      attacker.atkDownTurns = Math.max(attacker.atkDownTurns || 0, 1);
      spawnFloatText(attacker.r, attacker.c, '攻-20%！', 'info');
    }
    minGuardTriggered._shieldBashBusy = false;
  }

  // 【山澤損】主動攻擊命中剝離目標最多 40 護盾轉給自身
  if (!isTrue && attacker && attacker.team !== target.team && getUnitHexKey(attacker) === 'gen_dui' && (target.shield || 0) > 0 && actionLockBusy) {
    const stolenS = Math.min(40, target.shield);
    target.shield -= stolenS;
    attacker.shield = (attacker.shield || 0) + stolenS;
    spawnFloatText(attacker.r, attacker.c, `山澤損竊盾+${stolenS}`, 'taiji');
  }
  // 《先難後獲》本命震覺醒：移動 ≥ 3 格後出招直接無視護盾
  const bypassShield = Boolean(attacker && isHumanControlledTeam(attacker.team) && hasJade(attacker, 'jade_leili') && (attacker.moveDistThisTurn || 0) >= 3);
  if (bypassShield && target.shield > 0) spawnFloatText(target.r, target.c, '雷厲破盾！', 'taiji');
  const hadShieldBefore = (target.shield || 0) > 0;
  const hadMotherShield = Boolean(hadShieldBefore && target.motherShieldActive);
  // v3.0 常駐【固窮底線】：單次普攻/絕招最多扣 55% 最大生命，單次大絕最多扣 75% 最大生命
  if (isHumanControlledTeam(target.team) && !target.isTower && attacker && attacker.team !== target.team) {
    const capRatio = activeUltOrCombo ? 0.75 : 0.55;
    const capDmg = Math.round(target.maxHp * capRatio);
    const totalNeededToCap = capDmg + (bypassShield ? 0 : (target.shield || 0));
    if (finalDmg > totalNeededToCap) {
      finalDmg = totalNeededToCap;
      spawnFloatText(target.r, target.c, '固窮底線！', 'taiji');
    }
  }
  // 護盾吸收（仲弓反傷盾／顏徵在護盾／子貢護盾；輕騎破盾突襲對盾 2 倍傷害）
  if (!bypassShield && target.shield > 0 && finalDmg > 0) {
    const shBreak2x = Boolean(attacker && attacker.team === 'enemy' && attacker._shieldBreak2x);
    let absorbedForThorns = 0;
    if (shBreak2x) {
      const shLost = Math.min(target.shield, finalDmg * 2);
      target.shield -= shLost;
      absorbedForThorns = Math.ceil(shLost / 2);
      finalDmg = Math.max(0, finalDmg - absorbedForThorns);
      spawnFloatText(target.r, target.c, `破盾-${shLost}！`, 'dmg');
    } else {
      const absorb = Math.min(target.shield, finalDmg);
      target.shield -= absorb; finalDmg -= absorb;
      absorbedForThorns = absorb;
      spawnFloatText(target.r, target.c, `盾抵${absorb}`, 'info');
    }
    if (target.thornsShield > 0 && attacker && attacker.hp > 0 && attacker.team !== target.team) {
      const refDmg = Math.max(10, Math.round(absorbedForThorns * 0.7));
      spawnFloatText(attacker.r, attacker.c, `反傷-${refDmg}`, 'dmg');
      attacker.hp = Math.max(0, attacker.hp - refDmg);
      if (attacker.hp <= 0) { attacker.animState = 'die'; attacker.animFrame = 0; attacker.animTimer = 0; spawnFloatText(attacker.r, attacker.c, '反傷擊破！', 'info'); onUnitKilledForGoals(attacker); }
    }
    if (finalDmg <= 0) { renderUnits(); return; }
  }

  AudioManager.play('slash'); target.animState = 'hurt'; target.animFrame = 0;
  if (target.hp > 0 && finalDmg > 0 && getUnitHexKey(target) === 'li_kan' && !target.hexLiKanHitUsed) {
    target.hexLiKanHitUsed = true;
    gainMorale(target, 1, '火水未濟');
  }
  if (attacker && target.hp > 0 && target.team !== attacker.team && getUnitHexKey(attacker) === 'xun_xun' && !attacker.hexXunDrainUsed && actionLockBusy) {
    attacker.hexXunDrainUsed = true;
    loseMorale(target, 1, '巽為風挫銳');
  }
  // v3.0 挨打不再免費回氣，需靠克己防禦或主動進攻累積浩然戰意
  if (!isPvpBattle() && target.team === 'enemy' && finalDmg > 0) gainEnemyShaQi(target, target.enemyType === 'boss' ? 6 : 5);
  // 《逝者如斯》20% 吸血（本命坎覺醒：溢出轉護盾上限 35% HP）
  if (attacker && isHumanControlledTeam(attacker.team) && attacker.hp > 0 && finalDmg > 0 && hasJade(attacker, 'jade_shizhe')) {
    const drain = Math.max(4, Math.round(finalDmg * 0.20 * (attacker.grievousTurns > 0 ? 0.5 : 1)));
    const missing = attacker.maxHp - attacker.hp;
    const realHeal = Math.min(missing, drain);
    attacker.hp += realHeal;
    const overflow = drain - realHeal;
    if (overflow > 0 && isJadeAwakened(attacker, 'jade_shizhe')) {
      const cap = Math.round(attacker.maxHp * 0.35);
      attacker.shield = Math.min(cap, (attacker.shield || 0) + overflow);
    }
    if (realHeal > 0) spawnFloatText(attacker.r, attacker.c, `吸血+${realHeal}`, 'heal');
  }

  const brokeShieldNow = hadShieldBefore && (target.shield || 0) <= 0;
  if (brokeShieldNow) target.motherShieldActive = false;
  const nextHp = target.hp - finalDmg;
  const bossHalfCap = (target.enemyType === 'boss' && target.phase === 1) ? Math.ceil(target.maxHp * 0.5) : null;
  if (bossHalfCap !== null && nextHp <= bossHalfCap) {
    target.hp = bossHalfCap;
    spawnFloatText(target.r, target.c, `-${finalDmg}(半血鎖血)`, 'taiji');
  } else if (nextHp <= 0 && hadMotherShield) {
    target.hp = 1;
    spawnFloatText(target.r, target.c, '禮容庇護！', 'taiji');
  } else if (nextHp <= 0 && target.lockHpTurns > 0) { target.hp = 1; spawnFloatText(target.r, target.c, `-${finalDmg}(鎖血)`, 'taiji'); }
  else if (nextHp <= 0 && target.taiChuFatalReady) { target.taiChuFatalReady = false; target.hp = Math.round(target.maxHp * 0.45); target.qi = MAX_MORALE; spawnFloatText(target.r, target.c, '獲麟免死・滿戰意！', 'taiji'); }
  else if (nextHp <= 0 && target.fatalShield) { target.fatalShield = false; target.hp = Math.round(target.maxHp * 0.35); spawnFloatText(target.r, target.c, '抵死護盾！', 'heal'); }
  else { target.hp = Math.max(0, nextHp); if (!isTrue || woke) spawnFloatText(target.r, target.c, woke ? `驚醒-${finalDmg}` : (isCrit ? `暴擊-${finalDmg}` : `-${finalDmg}`), (isCrit || woke) ? 'crit' : 'dmg'); }
  // 閔子騫主帥光環：全隊首次跌破 50% 血自動獲得 65 護盾
  if (isPvpBattle() && target.hp > 0 && target.hp < target.maxHp * 0.5 && !target.minAuraUsed && getTeamCommander(target.team) === 'p_min') {
    target.minAuraUsed = true;
    target.shield = (target.shield || 0) + 65;
    spawnFloatText(target.r, target.c, '蘆衣護心+65盾', 'heal');
  }
  // 冉有主帥光環：主動攻擊擊殺或破盾獲得 25 護盾
  if (isPvpBattle() && attacker && attacker.hp > 0 && attacker.team !== target.team && getTeamCommander(attacker.team) === 'p_ranyou' && (target.hp <= 0 || brokeShieldNow)) {
    attacker.shield = (attacker.shield || 0) + 25;
    spawnFloatText(attacker.r, attacker.c, '足兵+25盾', 'heal');
  }
  // v2.0 洛水靈龜受擊反傷 25% ＋ 中立靈獸擊殺尾刀獎勵
  if (target.isNeutral && target.neutralKind === 'turtle' && !isTrue && attacker && attacker.hp > 0 && attacker.team !== 'neutral' && finalDmg > 0) {
    const refT = Math.max(8, Math.round(finalDmg * 0.25));
    spawnFloatText(attacker.r, attacker.c, `龜甲反傷-${refT}`, 'dmg');
    attacker.hp = Math.max(0, attacker.hp - refT);
    if (attacker.hp <= 0) { attacker.animState = 'die'; attacker.animFrame = 0; }
  }
  if (target.isNeutral && target.hp <= 0) {
    await handleNeutralBeastKilled(target, attacker);
  }
  VfxEngine.spawnHitSparks(target.r, target.c, isCrit || woke);
  if (isCrit || woke) { triggerHitstop(60); triggerCameraShake(4, 150); }
  const nowTs = performance.now();
  target.hitFlashUntil = nowTs + 150;
  target.shakeUntil = nowTs + 150;
  unitCanvasDirty = true;
  const anc = unitAncMap.get(target.id);
  if (anc) { anc.classList.add('hit-flash', 'shake'); setTimeout(() => anc.classList.remove('hit-flash', 'shake'), 150); }
  renderUnits(); await sleep(180);

  if (target.enemyType === 'boss' && target.hp > 0 && target.phase === 1 && target.hp <= Math.ceil(target.maxHp * 0.5)) {
    target.phase = 2;
    target.color = '#7e22ce';
    target.ultAlert = true;
    gainEnemyShaQi(target, 25);
    AudioManager.play('ult');
    triggerImpactFrame();
    triggerCameraShake(7, 260);
    VfxEngine.spawnDomain(target.r, target.c, '#9370a8', 3.2, false);
    spawnVfx(target.r, target.c, true, '半血反撲・心魔震懾！', 'ripple', '#9370a8');
    // 心魔震懾波：清除 3 格內我方增益並擊退 1 格
    const nearPlayers = units.filter(p => p.team === 'player' && p.hp > 0 && !p.isTower && manhattan(target.r, target.c, p.r, p.c) <= 3);
    nearPlayers.forEach(p => {
      p.buffTurns = 0; p.hasteBuffTurns = 0; p.yaAtkBonus = 0;
      p.defStanceTurns = 0; p.dodgeTurns = 0; p.dodgeCounterTurns = 0; p.invincibleTurns = 0;
      if (!(p.shield > 0 && isJadeAwakened(p, 'jade_houde'))) {
        const dr = Math.sign(p.r - target.r), dc = Math.sign(p.c - target.c);
        const tryMoves = [];
        if (dr !== 0 || dc !== 0) tryMoves.push([p.r + dr, p.c + dc]);
        if (dr !== 0 && dc !== 0) { tryMoves.push([p.r + dr, p.c], [p.r, p.c + dc]); }
        for (const [nr, nc] of tryMoves) {
          if (nr >= 0 && nr < GRID_SIZE && nc >= 0 && nc < GRID_SIZE && grid[nr][nc] !== 1 && grid[nr][nc] !== 3 && !getUnitAt(nr, nc)) {
            p.r = nr; p.c = nc; break;
          }
        }
      }
      spawnFloatText(p.r, p.c, '震退＋消益！', 'dmg');
    });
    renderUnits();
    addLog(`⚠ ${target.name} 觸發【半血鎖血反撲】進入二階段並進入【絕學警覺】，釋放【心魔震懾波】清除 3 格內我軍增益並擊退！`, 'enemy');
    await sleep(240);
    const stMid = DATA_STORIES[activeStage?.id]?.midBattle?.bossPhase2;
    if (stMid) await StoryEngine.play(stMid, `${activeStage.id}_bossP2`, false);
    if (shouldBossHexSteal()) {
      await bossFlipHexagram(target);
    }
    await checkAndSpawnReinforcements(true);
  }
  // v3.4 【純陽無極】動態偵測：主動攻擊暴擊或單次傷害 ≥25% 目標最大生命時額外 +1 戰意
  if (attacker && isHumanControlledTeam(attacker.team) && target.team !== attacker.team && finalDmg > 0 && actionLockBusy) {
    if (isCrit || finalDmg >= Math.round(target.maxHp * 0.25)) {
      tryTriggerPureAspectMorale(attacker, 'yang', isCrit ? '暴擊破陣' : '重創目標≥25%血');
    }
  }
  // v1.27 玉簡命中附加狀態（《君子不器》《殺身成仁》《和而不同》，演武甲乙對稱）
  if (target.hp > 0 && attacker && isHumanControlledTeam(attacker.team) && target.team !== attacker.team) {
    if (!isTrue) {
      const canBurnHex = Boolean(getHex().burnOnHit && activeActionMode === 'basic');
      const canBurnJade = Boolean((activeActionMode === 'basic' || activeActionMode === 'skill') && hasJade(attacker, 'jade_shashen'));
      const canBurnSeal = Boolean(attacker.sealBurnOnHit);
      const canBurnWarcry = Boolean(attacker.liWarcryTurns > 0);
      if (canBurnHex || canBurnJade || canBurnSeal || canBurnWarcry) {
        applyBurnStack(target, 2, 1);
      }
    }
    if (hasJade(attacker, 'jade_buqi') && !targetHadDebuffs) {
      target.defBreakTurns = Math.max(target.defBreakTurns, 2);
      if (isJadeAwakened(attacker, 'jade_buqi')) {
        target.vulnerableTurns = Math.max(target.vulnerableTurns, 2);
        spawnFloatText(target.r, target.c, '不器・破防+易傷', 'taiji');
      } else {
        spawnFloatText(target.r, target.c, '不器・破防', 'info');
      }
    }
    if ((activeActionMode === 'skill' || activeActionMode === 'ult') && hasJade(attacker, 'jade_heer')) {
      const qChance = 0.5;
      if (combatRandom() < qChance) {
        target.vulnerableTurns = Math.max(target.vulnerableTurns, 2);
        spawnFloatText(target.r, target.c, '巧言・易傷！', 'info');
      }
    }
  }
  // 【春秋筆】絕招／大絕命中存活敵軍時追加 1 種隨機負面狀態
  if (target.hp > 0 && target.team === 'enemy' && activeSkillPen40 && attacker && attacker.equip && attacker.equip.weapon === 'chunqiu_pen') {
    const pool = [
      { k: 'defBreakTurns', label: '破防' },
      { k: 'vulnerableTurns', label: '易傷' },
      { k: 'internalBleedTurns', label: '內傷' },
      { k: 'silenceTurns', label: '沉默' }
    ];
    const pick = pool[Math.floor(Math.random() * pool.length)];
    target[pick.k] = Math.max(target[pick.k] || 0, 2);
    spawnFloatText(target.r, target.c, `春秋筆・${pick.label}！`, 'taiji');
  }
  updateGoalProgress();
  if (target.hp <= 0) {
    target.animState = 'die'; target.animFrame = 0; target.animTimer = 0;
    onUnitKilledForGoals(target);
    if (isHumanControlledTeam(target.team) && !target.isTower && !target.isSummon && (isPvpBattle() || saveData.roster[target.id]) && !fallenAllies.includes(target)) {
      fallenAllies.push(target);
    }
    spawnFloatText(target.r, target.c, '擊破！', 'info');
    // v3.0 擊殺獎勵（+2 戰意、乾卦本命額外 +1、震卦打帶跑）＋【遺志傳承】
    if (attacker && isHumanControlledTeam(attacker.team) && target.team !== attacker.team && !target.isNeutral && !target.isTower && !target.isSummon && attacker.hp > 0) {
      const killMorale = 2 + (hasJade(attacker, 'jade_buqi') ? 1 : 0);
      gainMorale(attacker, killMorale, '斬敵');
      if (hasJade(attacker, 'jade_leili')) {
        attacker._leiliKillTrigger = true;
      }
    }
    triggerLegacyInheritance(target);
    // 【春秋筆・真】每回合首次擊殺敵軍立刻 +35 氣並獲得 1 次再動
    if (target.team === 'enemy' && attacker && attacker.team === 'player' && attacker.hp > 0 && attacker.equip && attacker.equip.weapon === 'chunqiu_pen' && !attacker.chunqiuExtraUsed) {
      attacker.chunqiuExtraUsed = true;
      attacker.chunqiuPendingExtra = true;
      gainMorale(attacker, 1);
      spawnFloatText(attacker.r, attacker.c, '春秋筆+1戰意/再動！', 'taiji');
    }
    // 清理已陣亡首領的蓄力死域
    if (target.team === 'enemy' && bossTelegraphs.some(bt => bt.bossId === target.id)) {
      bossTelegraphs = bossTelegraphs.filter(bt => bt.bossId !== target.id);
      renderGrid();
    }
    // v1.28 敵將特質【同仇敵愾】：周圍 2 格敵軍陣亡時，攻擊永久 +15% 並獲 20% 護盾
    if (target.team === 'enemy') {
      units.filter(e => e.team === 'enemy' && e.hp > 0 && e.id !== target.id && hasEnemyTrait(e, 'vengeful') && manhattan(e.r, e.c, target.r, target.c) <= 2).forEach(ve => {
        ve.vengefulStacks = Math.min(5, (ve.vengefulStacks || 0) + 1);
        const vSh = Math.round(ve.maxHp * 0.20);
        ve.shield = (ve.shield || 0) + vSh;
        spawnFloatText(ve.r, ve.c, `同仇！攻+15%/+${vSh}盾`, 'dmg');
        addLog(`⚠ ${ve.name} 觸發【同仇敵愾】！攻擊疊加至 +${ve.vengefulStacks * 15}% 並獲得 ${vSh} 護盾！`, 'enemy');
      });
    }
    // 【德不孤，必有鄰】敵軍陣亡時，周圍 2 格存活敵軍回血 20% 並攻防 +20%(1回合)
    if (target.team === 'enemy' && hasActiveAffix('not_alone')) {
      units.filter(e => e.team === 'enemy' && e.hp > 0 && e.id !== target.id && manhattan(e.r, e.c, target.r, target.c) <= 2).forEach(nb => {
        const healAmt = Math.min(nb.maxHp - nb.hp, Math.round(nb.maxHp * 0.2));
        nb.hp += healAmt;
        nb.buffTurns = Math.max(nb.buffTurns, 1);
        spawnFloatText(nb.r, nb.c, `必有鄰+${healAmt}`, 'heal');
      });
    }
    renderUnits();
    await sleep(260); // 完整呈現 2 格倒地動作再進入後續結算
    return;
  }
  if (target.team === 'enemy' && target.reflectTurns > 0 && !isTrue && attacker && attacker.team === 'player' && attacker.hp > 0 && finalDmg > 0) {
    const refDmg = Math.max(6, Math.round(finalDmg * 0.3));
    spawnFloatText(attacker.r, attacker.c, `鐵壁反傷-${refDmg}`, 'dmg');
    attacker.hp = Math.max(0, attacker.hp - refDmg);
    if (attacker.hp <= 0) {
      attacker.animState = 'die'; attacker.animFrame = 0; attacker.animTimer = 0;
      onUnitKilledForGoals(attacker);
      if (isHumanControlledTeam(attacker.team) && !attacker.isTower && !attacker.isSummon && (isPvpBattle() || saveData.roster[attacker.id]) && !fallenAllies.includes(attacker)) fallenAllies.push(attacker);
    }
  }
  if (target.lockHpTurns > 0 && attacker && attacker.hp > 0 && attacker.team !== target.team) {
    const cd = calcDamage(getEffectiveStats(target).atk * 1.4, getEffectiveStats(attacker).def, false, attacker, target);
    spawnFloatText(target.r, target.c, '140%反擊！', 'taiji'); await playLunge(target, attacker.r, attacker.c); await applyDamage(attacker, cd, false, false, null);
  }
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
              if (atkT.hp > 0) { atkT.internalBleedTurns = Math.max(atkT.internalBleedTurns, 2); spawnFloatText(atkT.r, atkT.c, '鑿穿內傷！', 'info'); }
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
              if (Math.random() < 0.5) { atkT.internalBleedTurns = Math.max(atkT.internalBleedTurns, 2); spawnFloatText(atkT.r, atkT.c, '蕭牆・內傷', 'info'); }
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
  for (const u of units.filter(x => x.hp > 0 && (x.burnTurns > 0 || x.internalBleedTurns > 0))) {
    if (u.burnTurns > 0) {
      const bStacks = Math.max(1, u.burnStacks || 1);
      u.burnTurns--;
      if (u.burnTurns <= 0) u.burnStacks = 0;
      if (getUnitHexKey(u) === 'li_kan') spawnFloatText(u.r, u.c, '火水未濟免灼', 'info');
      else {
        const burnDmg = Math.max(12 * bStacks, Math.round(u.maxHp * 0.08 * bStacks));
        spawnFloatText(u.r, u.c, bStacks > 1 ? `🔥灼燒×${bStacks} -${burnDmg}` : `🔥灼燒-${burnDmg}`, 'dmg');
        u._isBurnHit = true;
        await applyDamage(u, burnDmg, false, true, null);
        u._isBurnHit = false;
      }
    }
    if (u.hp > 0 && u.internalBleedTurns > 0) { u.internalBleedTurns--; await applyDamage(u, Math.max(5, Math.round(u.maxHp * 0.05)), false, true, null); }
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
    p.pureAspectQiUsedThisRound = false;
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

function applyHexagramTerrain() {
  for (let r=0;r<GRID_SIZE;r++) for (let c=0;c<GRID_SIZE;c++) if (grid[r][c]===2) grid[r][c]=0;
  if (getHex().waterMap) [[2,3],[2,4],[2,5],[3,2],[3,6],[4,2],[4,6],[5,2],[5,6],[6,3],[6,4],[6,5]].forEach(([r,c])=>{ if (grid[r][c]===0) grid[r][c]=2; });
}

function renderItemModal() {
  const gridEl = document.getElementById('battleItemGrid');
  if (gridEl) {
    gridEl.innerHTML = '';
    const banAllHeal = hasActiveAffix('no_full_belly');
    ['yarrow', 'potion', 'bento'].forEach(key => {
      const it = DATA_SHOP_ITEMS[key];
      const cnt = saveData.items[key] || 0;
      const banNormal = (key === 'potion' && activeStage && activeStage.modifiers && activeStage.modifiers.banNormalHeal);
      const isDisabled = (cnt <= 0 || ((key === 'potion' || key === 'bento') && banAllHeal) || banNormal);
      const btn = document.createElement('button');
      btn.className = `ink-tile ${key === 'bento' ? 'tier-exclusive' : 'tier-base'}${isDisabled ? ' tile-locked' : ''}`;
      btn.onclick = () => showBattleItemDetailDialog(key);
      btn.innerHTML = `
        <span class="tile-badge-tr ${cnt > 0 ? 'green' : 'red'}">×${cnt}</span>
        <div class="ink-tile-svg">${getInkSvgIcon('item_' + key, '#ecd29b')}</div>
        <div class="ink-tile-name">${it.name}</div>
        <div class="ink-tile-sub">${(banNormal || (banAllHeal && key !== 'yarrow')) ? '本關禁用' : it.short}</div>`;
      gridEl.appendChild(btn);
    });
  }
  const bar = document.getElementById('forecastBar');
  if (bar) {
    if (forecastVisible) {
      if (hexLockedByStage) bar.textContent = `蓍草預告：本關鎖定【${getHex().name}】`;
      else {
        const seq = []; let idx = hexIndex, cd = hexCountdown;
        for (let t = 1; t <= 4; t++) { cd--; if (cd <= 0) { idx = (idx + 1) % DATA_HEXAGRAMS.length; cd = 2; } seq.push(`T+${t}:${DATA_HEXAGRAMS[idx].name}`); }
        bar.textContent = `未來4回合預告：${seq.join(' → ')}`;
      }
      bar.style.display = 'block';
    } else {
      bar.style.display = 'none';
    }
  }
}

function useItem(type) {
  if (gameState !== STATE.PLAYER_TURN) return;
  if (type === 'yarrow') {
    if (saveData.items.yarrow <= 0) return;
    if (!forecastVisible) { forecastVisible = true; renderItemModal(); return; }
    saveData.items.yarrow--;
    hexIndex = (hexIndex + 1 + Math.floor(Math.random()*(DATA_HEXAGRAMS.length-1))) % DATA_HEXAGRAMS.length;
    applyHexagramTerrain(); AudioManager.play('bell'); persistSave(); renderItemModal(); renderAll(); return;
  }
  const u = getUnitById(selectedUnitId); if (!u || u.team !== 'player') { showInkDialog({ seal: '令', sealTone: 'info', title: '尚未選取目標武將', bodyHtml: '請先點選棋盤上一名<strong>我方武將</strong>，再開啟補給欄使用回復道具。', actions: [{ label: '知道了', cls: 'primary' }] }); return; }
  if (hasActiveAffix('no_full_belly')) return;
  if (type === 'potion' && !(activeStage.modifiers && activeStage.modifiers.banNormalHeal) && saveData.items.potion > 0) {
    saveData.items.potion--; u.hp = Math.min(u.maxHp, u.hp + 40); AudioManager.play('guqin'); spawnFloatText(u.r,u.c,'+40 HP','heal');
  } else if (type === 'bento' && saveData.items.bento > 0) {
    saveData.items.bento--; u.hp = Math.min(u.maxHp, u.hp + 50); gainMorale(u, 1); AudioManager.play('guqin'); spawnFloatText(u.r,u.c,'+50HP/+1戰意','heal');
  }
  persistSave(); closeModal('itemModal'); renderAll();
}

function openHexModal(mode = 'kong') {
  const actTeam = getActiveControlTeam();
  const isGong = (mode === 'gong');
  const caster = getTeamUnitByHero(actTeam, isGong ? 'p_gong' : 'p_kong');
  if (gameState !== STATE.PLAYER_TURN || (isGong ? !canGongHexFlip(caster) : !canKongHexFlip(caster))) return;
  const cur = getHex(), g = document.getElementById('hexChoiceGrid'); g.innerHTML = '';
  const myAlive = units.filter(u => u.team === actTeam && u.hp > 0 && !u.isTower && !u.isSummon && u.trigram);
  DATA_HEXAGRAMS.forEach((h, idx) => {
    const isCur = (h.id === cur.id);
    const pureNames = myAlive.filter(u => getUnitHexTier(u, h.id) === 'pure').map(u => DATA_UNITS[getHeroKey(u)]?.name || u.name);
    const ctrNames = myAlive.filter(u => getUnitHexTier(u, h.id) === 'counter').map(u => DATA_UNITS[getHeroKey(u)]?.name || u.name);
    const synLine = (pureNames.length || ctrNames.length)
      ? `<div class="hex-choice-syn">${pureNames.length ? `<span class="syn-pure">★合一:${pureNames.join('、')}</span>` : ''}${ctrNames.length ? `<span class="syn-counter">☯相濟:${ctrNames.join('、')}</span>` : ''}</div>`
      : '';
    const btn = document.createElement('button');
    btn.className = 'hex-choice' + (isCur ? ' current-hex' : '');
    btn.innerHTML = isGong
      ? `<strong>${h.name}${isCur ? ' 【當前】' : ''}</strong><div style="color:#d6cebf; margin-top:2px;">${h.desc}</div>${synLine}<div style="color:#ecd29b; font-size:0.68rem; margin-top:3px;">💰 消耗 300 兩改寫天時（無戰吼）</div>`
      : `<strong>${h.name}${isCur ? ' 【當前】' : ''}</strong><div style="color:#d6cebf; margin-top:2px;">${h.desc}</div>${synLine}<div style="color:#8ec9c2; font-size:0.68rem; margin-top:3px;">★ ${h.warcryDesc}</div>`;
    btn.onclick = () => isGong ? executeGongHexFlip(idx) : executeWeibianSanzhuo(idx);
    g.appendChild(btn);
  });
  document.getElementById('hexModal').classList.add('show');
}

async function executeGongHexFlip(idx) {
  const actTeam = getActiveControlTeam();
  const gong = getTeamUnitByHero(actTeam, 'p_gong');
  if (actionLockBusy || gameState !== STATE.PLAYER_TURN || !canGongHexFlip(gong)) return;
  closeModal('hexModal');
  if (isOnlinePvp() && !onlinePvp.isReplaying) {
    const rngSeed = Math.floor(Math.random() * 2147483647) + 1;
    onlineCombatRng = makeFloorRng(rngSeed);
    sendOnlinePvpEvent({ type: 'gong_hex_flip', hexIdx: idx, rngSeed });
  }
  actionLockBusy = true;
  setState(STATE.ANIMATION_BUSY);
  try {
    addTeamGold(actTeam, -300);
    pvpState.gongHexFlipRemaining[actTeam] = Math.max(0, (pvpState.gongHexFlipRemaining[actTeam] || 1) - 1);
    pvpState.hexFlipUsedThisTurn[actTeam] = true;
    hexIndex = idx;
    hexCountdown = 2;
    hexLockedByStage = false;
    applyHexagramTerrain();
    AudioManager.play('taiji');
    const hex = getHex();
    focusCameraOn(gong.r, gong.c);
    VfxEngine.spawnDomain(gong.r, gong.c, '#ecd29b', 2.4, true);
    spawnVfx(gong.r, gong.c, true, `以財易卦・${hex.name}`);
    addLog(`💰 ${gong.name} 消耗 300 兩施展【以財易卦】，將天時改寫為【${hex.name}】！`, 'hex');
    applyKunPureHexEntryShields();
    spawnHexSealsForHex(hex.id, combatRandom);
    await sleep(360);
  } finally {
    actionLockBusy = false;
    setState(STATE.PLAYER_TURN);
    renderAll();
    pushOnlineSnapshot();
  }
}

function pickWeibianControlTargets(enemies, ccType, maxCount = 2) {
  const shuffleDet = arr => {
    const a = [...arr];
    for (let i = a.length - 1; i > 0; i--) {
      const j = Math.floor(combatRandom() * (i + 1));
      [a[i], a[j]] = [a[j], a[i]];
    }
    return a;
  };
  const valid = enemies.filter(e => e && e.hp > 0 && !e.isTower);
  const alreadyHas = e => ccType === 'freeze'
    ? (e.frozenTurns > 0)
    : (e.stunned || e.delayedStun || e.sleepTurns > 0);
  const isUnacted = e => !isPvpBattle() || (e.ap > 0 && !e.acted);

  // 第一段：優先從「尚未行動且未受控」的敵軍中隨機抽選
  const tier1 = shuffleDet(valid.filter(e => isUnacted(e) && !alreadyHas(e)));
  // 第二段（名額不足時）：從「已行動但未受控」的敵軍補抽並標記為延遲生效
  const tier2 = shuffleDet(valid.filter(e => !isUnacted(e) && !alreadyHas(e)));
  // 保底：若全場都已有控場，才從剩餘未動/已動中補滿
  const tier3 = shuffleDet(valid.filter(e => alreadyHas(e)));

  const res = [];
  const used = new Set();
  const takeFrom = (pool, delayedFlag) => {
    for (const u of pool) {
      if (res.length >= maxCount) break;
      if (used.has(u.id)) continue;
      used.add(u.id);
      res.push({ unit: u, delayed: delayedFlag === 'auto' ? !isUnacted(u) : delayedFlag });
    }
  };
  takeFrom(tier1, false);
  takeFrom(tier2, true);
  takeFrom(tier3, 'auto');
  return res;
}

async function executeWeibianSanzhuo(idx) {
  const actTeam = getActiveControlTeam();
  const kong = getTeamUnitByHero(actTeam, 'p_kong');
  if (actionLockBusy || gameState !== STATE.PLAYER_TURN || !canKongHexFlip(kong)) return;
  closeModal('hexModal');
  if (isOnlinePvp() && !onlinePvp.isReplaying) {
    const rngSeed = Math.floor(Math.random() * 2147483647) + 1;
    onlineCombatRng = makeFloorRng(rngSeed);
    sendOnlinePvpEvent({ type: 'hex_flip', hexIdx: idx, rngSeed });
  }
  actionLockBusy = true;
  setState(STATE.ANIMATION_BUSY);
  try {
    if (getTeamCommander(actTeam) !== 'p_kong') {
      kong.qi = Math.max(0, (kong.qi || 0) - 1);
    }
    if (isPvpBattle()) {
      pvpState.hexFlipRemaining[actTeam]--;
      pvpState.hexFlipUsedThisTurn[actTeam] = true;
    } else {
      hexFlipRemaining--;
      hexFlipUsedThisTurn = true;
    }
    hexIndex = idx;
    hexCountdown = 2;
    hexLockedByStage = false; // 強行改寫關卡鎖卦限制
    applyHexagramTerrain();
    AudioManager.play('bell');
    const hex = getHex();

    focusCameraOn(kong.r, kong.c);
    VfxEngine.spawnDomain(kong.r, kong.c, '#ecd29b', 3.2, true);
    VfxEngine.spawnSkyPillar(kong.r, kong.c, '#ecd29b', false);
    spawnVfx(kong.r, kong.c, true, `韋編三絕・${hex.name}`);
    triggerCameraShake(5, 180);

    const allies = units.filter(p => p.team === actTeam && p.hp > 0 && !p.isTower);
    const enemies = units.filter(e => e.team !== actTeam && e.hp > 0);

    if (hex.id === 'qian') {
      allies.forEach(p => {
        gainMorale(p, 1);
        p.buffTurns = Math.max(p.buffTurns, 1);
        spawnFloatText(p.r, p.c, '+1戰意 攻防↑', 'taiji');
      });
    } else if (hex.id === 'kun') {
      allies.forEach(p => {
        clearUnitDebuffs(p);
        p.shield = (p.shield || 0) + 45;
        spawnFloatText(p.r, p.c, '淨化+45盾', 'heal');
      });
    } else if (hex.id === 'kan') {
      const picked = pickWeibianControlTargets(enemies, 'freeze', isPvpBattle() ? 1 : 2);
      picked.forEach(({ unit: e, delayed }) => {
        if (tryBlockHardCC(e, '凍結')) return;
        VfxEngine.spawnRipple(e.r, e.c, '#8ec9c2', 2, false);
        if (delayed) {
          e.frozenTurns = Math.max(e.frozenTurns, 2);
          spawnFloatText(e.r, e.c, '澤水延凍！', 'info');
        } else {
          e.frozenTurns = Math.max(e.frozenTurns, 1);
          loseMorale(e, 1, '受控挫銳');
          spawnFloatText(e.r, e.c, '澤水凍結！', 'info');
        }
      });
    } else if (hex.id === 'li') {
      allies.forEach(p => {
        p.liWarcryTurns = Math.max(p.liWarcryTurns || 0, 2);
        VfxEngine.spawnRipple(p.r, p.c, '#f07167', 2, false);
        spawnFloatText(p.r, p.c, '天火附刃(穿防20%+灼燒)', 'taiji');
      });
    } else if (hex.id === 'zhen') {
      allies.forEach(p => {
        p.hasteBuffTurns = Math.max(p.hasteBuffTurns, 2);
        spawnFloatText(p.r, p.c, '移+2 暴+20%', 'taiji');
      });
      const picked = pickWeibianControlTargets(enemies, 'stun', isPvpBattle() ? 1 : 2);
      picked.forEach(({ unit: e, delayed }) => {
        if (hasActiveAffix('stoic_wood') || e.ultAlert) {
          spawnFloatText(e.r, e.c, e.ultAlert ? '警覺免暈！' : '剛毅免疫！', 'info');
        } else if (tryBlockHardCC(e, '暈眩')) {
          return;
        } else if (delayed) {
          e.delayedStun = true;
          spawnFloatText(e.r, e.c, '驚雷延暈！', 'info');
        } else {
          e.stunned = true;
          loseMorale(e, 1, '受控挫銳');
          spawnFloatText(e.r, e.c, '驚雷暈眩！', 'info');
        }
      });
    } else if (hex.id === 'xun') {
      allies.forEach(p => {
        gainMorale(p, 1);
        p.skillCd = Math.max(0, (p.skillCd || 0) - 1);
        spawnFloatText(p.r, p.c, '清風+1戰意 CD-1', 'taiji');
      });
    } else if (hex.id === 'gen') {
      allies.forEach(p => {
        p.defStanceTurns = Math.max(p.defStanceTurns, 1);
        p.shield = (p.shield || 0) + 35;
        spawnFloatText(p.r, p.c, '固守+35盾', 'heal');
      });
    } else if (hex.id === 'dui') {
      allies.forEach(p => {
        const h = Math.min(p.maxHp - p.hp, Math.round(p.maxHp * 0.25));
        p.hp += h;
        gainMorale(p, 1);
        spawnFloatText(p.r, p.c, `甘霖+${h}HP/+1戰意`, 'heal');
      });
    }

    addLog(`☯ 孔子施展【韋編三絕】改寫天時為【${hex.name}】（倒數2回合），觸發${hex.warcryDesc}！`, 'hex');
    applyKunPureHexEntryShields();
    spawnHexSealsForHex(hex.id, combatRandom);
    await sleep(260);
  } catch (err) {
    console.error('executeWeibianSanzhuo error:', err);
    addLog(`⚠ 韋編三絕異常已自動恢復：${err?.message || err}`, 'enemy');
  } finally {
    actionLockBusy = false;
    if (gameState !== STATE.GAME_OVER && currentScene === 'battle') {
      if (!checkVictoryOrDefeat()) {
        if (kong && kong.hp > 0 && kong.ap > 0 && !kong.moved) {
          reachableTiles = computeReachable(kong);
        }
        setState(STATE.PLAYER_TURN);
        renderAll();
      }
    }
  }
}



// 戰鬥畫面渲染 (v0.4 現代古風介面引擎)
function renderAll() {
  renderBattleTop();
  renderGrid();
  renderHexSeals();
  renderGhost();
  renderUnits();
  renderBottomCapsule();
  renderFloatingUi();
  renderPreviewBanner();
  renderThreatIndicators();
}

function renderBattleTop() {
  const hex = getHex();
  const vp = document.getElementById('boardViewport');
  if (vp) vp.setAttribute('data-hex', awaitingOpeningDivination ? 'qian' : hex.id);

  if (awaitingOpeningDivination) {
    document.getElementById('hexTitle').textContent = '【待卜天時・剩2回合】';
    document.getElementById('hexDesc').textContent = '請擲卦決定先手與開局八純卦…';
  } else {
    document.getElementById('hexTitle').textContent = `【天時・${hex.name}・${hexLockedByStage ? '鎖卦' : `剩${hexCountdown}回合`}】`;
    document.getElementById('hexDesc').textContent = hex.desc;
  }
  const maxT = (activeStage.primaryGoal && activeStage.primaryGoal.type === 'turn_limit') ? getEffectiveTurnLimit() : (activeStage.victoryType === 'survive' ? activeStage.surviveTurns : null);
  document.getElementById('turnBadge').textContent = maxT ? `T${turnNumber}/${maxT}` : `T${turnNumber}`;
  const gStrip = document.getElementById('battleGoalStrip');
  if (gStrip) {
    const wasShown = gStrip.classList.contains('show');
    const pEl = document.getElementById('goalPillPrimary');
    const sEl = document.getElementById('goalPillSecondary');
    const bStage = document.querySelector('.board-stage');
    if (isPvpBattle()) {
      gStrip.classList.add('show');
      const myT = isOnlinePvp() ? onlinePvp.myTeam : 'player';
      const foeT = (myT === 'player') ? 'enemy' : 'player';
      const myA = units.filter(u => u.team === myT && u.hp > 0 && !u.isTower && !u.isSummon && PVP_ALTAR_SET.has(keyOf(u.r, u.c))).length;
      const foeA = units.filter(u => u.team === foeT && u.hp > 0 && !u.isTower && !u.isSummon && PVP_ALTAR_SET.has(keyOf(u.r, u.c))).length;
      const mySc = pvpState.scores[myT] || 0, foeSc = pvpState.scores[foeT] || 0;
      const mine = isMyOnlineTurn();
      const myReadyCnt = getTeamActionableUnits(myT).length;
      gStrip.classList.toggle('pvp-my-turn', mine && gameState !== STATE.GAME_OVER);
      gStrip.classList.toggle('pvp-foe-turn', !mine && gameState !== STATE.GAME_OVER);
      if (bStage) {
        bStage.classList.toggle('pvp-turn-mine', mine && gameState !== STATE.GAME_OVER);
        bStage.classList.toggle('pvp-turn-foe', !mine && gameState !== STATE.GAME_OVER);
      }
      if (pEl) {
        pEl.className = 'goal-pill';
        pEl.textContent = mine
          ? `⚔ 輪到你！(剩${myReadyCnt}員)｜分 我${mySc}:敵${foeSc}`
          : (isAiPvpBattle() ? `🤖 ${activeStage?.isPracticeAi ? '電腦思考中' : '心魔行動中'}…｜分 我${mySc}:敵${foeSc}` : `⏳ 對手行動中…｜分 我${mySc}:敵${foeSc}`);
      }
      if (sEl) {
        const altarTxt = (turnNumber === 1) ? '🏛T1佈陣(T2計分)' : `壇${myA}:${foeA}`;
        if (isAiPvpBattle()) {
          sEl.className = 'goal-pill secondary';
          const modeLbl = activeStage.isPracticeAi ? `🤖${activeStage.aiModeName || '電腦演武'}` : (activeStage.isCampaignDojo ? `⚔${activeStage.cityLabel}` : '🗼15F鏡像');
          sEl.textContent = `${modeLbl}｜${altarTxt}`;
        } else {
          sEl.className = 'goal-pill secondary' + (!onlinePvp.opponentOnline ? ' warn' : '');
          sEl.textContent = onlinePvp.opponentOnline
            ? `🟢房${onlinePvp.roomCode || '----'}｜${altarTxt}`
            : `🟡對手暫離｜房${onlinePvp.roomCode || '----'}`;
        }
      }
    } else {
      gStrip.classList.remove('pvp-my-turn', 'pvp-foe-turn');
      if (bStage) bStage.classList.remove('pvp-turn-mine', 'pvp-turn-foe');
      const gView = getPrimaryGoalStatusView();
      if (gView) {
        gStrip.classList.add('show');
        const eAlive = units.filter(u => u.team === 'enemy' && u.hp > 0).length;
        if (pEl) { pEl.className = 'goal-pill ' + gView.cls; pEl.textContent = gView.text; }
        const pendReinf = getPendingReinforcementCount();
        const allCleared = (eAlive === 0 && pendReinf === 0);
        if (sEl) { sEl.className = 'goal-pill secondary ' + (allCleared ? 'done' : ''); sEl.textContent = `${allCleared ? '☑' : '☐'} 全滅(剩${eAlive}${pendReinf ? `+伏${pendReinf}` : ''})`; }
      } else {
        gStrip.classList.remove('show');
      }
    }
    if (wasShown !== gStrip.classList.contains('show')) {
      requestAnimationFrame(() => resizeBoard());
    }
  }

  const actT = getActiveControlTeam();
  const cmdBtn = document.getElementById('synCommanderBtn');
  if (cmdBtn) {
    if (isPvpBattle()) {
      const myT = isOnlinePvp() ? onlinePvp.myTeam : 'player';
      const myCmdId = getTeamCommander(myT);
      const myCmdName = DATA_UNITS[myCmdId]?.name || '主帥';
      cmdBtn.className = 'syn-tag on';
      cmdBtn.textContent = `👑帥:${myCmdName}`;
    } else {
      cmdBtn.className = 'syn-tag';
    }
  }
  const syn = getActiveSynergies(actT);
  const swf = document.getElementById('synWaterFire');
  swf.textContent = '水火既濟'; swf.className = 'syn-tag' + (syn.waterFire ? ' on' : '');
  const ses = document.getElementById('synEarthSky');
  ses.textContent = '地天泰'; ses.className = 'syn-tag' + (syn.earthSky ? ' on' : '');
  const sxz = document.getElementById('synXinzhai');
  const xzT = isPvpBattle() ? (pvpState.xinzhaiTurns[actT] || 0) : xinzhaiDomainTurns;
  sxz.textContent = `心齋(${xzT})`; sxz.className = 'syn-tag' + (xzT > 0 ? ' domain' : '');
  const cTag = document.getElementById('comboHintTag');
  const pureAspTop = getTeamPureAspect(actT);
  const lastAct = getTeamLastAction(actT);
  const taijiReady = Boolean(!pureAspTop && lastAct && (lastAct.yinYang.includes('陽') || lastAct.yinYang.includes('陰')));
  const yyTag = lastAct ? (lastAct.yinYang === '陽/陰' ? '陰陽' : lastAct.yinYang) : '';
  if (pureAspTop === 'dual') {
    cTag.textContent = '☯太極歸一';
    cTag.className = 'syn-tag on';
  } else if (pureAspTop === 'yang') {
    cTag.textContent = '🔥純陽無極';
    cTag.className = 'syn-tag on';
  } else if (pureAspTop === 'yin') {
    cTag.textContent = '🌊純陰歸元';
    cTag.className = 'syn-tag taiji-ready';
  } else {
    cTag.textContent = taijiReady ? `太極就緒(${lastAct.name}·${yyTag})` : '';
    cTag.className = 'syn-tag' + (taijiReady ? ' taiji-ready' : '');
  }
  const twTag = document.getElementById('synTowerAffix');
  if (twTag) {
    const isTw = Boolean(activeStage && activeStage.isTowerFloor);
    twTag.className = 'syn-tag tower-btn' + (isTw ? ' on' : '');
    if (isTw) twTag.textContent = `🗼${activeStage.floor}F天命`;
  }
}

let tileDomPool = null;
function ensureGridPool() {
  const gl = document.getElementById('gridLayer');
  if (!gl) return;
  if (tileDomPool && gl.childElementCount === GRID_SIZE * GRID_SIZE) return;
  gl.innerHTML = '';
  tileDomPool = Array.from({ length: GRID_SIZE }, () => Array(GRID_SIZE));
  const frag = document.createDocumentFragment();
  for (let r = 0; r < GRID_SIZE; r++) {
    for (let c = 0; c < GRID_SIZE; c++) {
      const t = document.createElement('div');
      t.className = 'tile plain';
      tileDomPool[r][c] = t;
      frag.appendChild(t);
    }
  }
  gl.appendChild(frag);
}

function renderGrid() {
  ensureGridPool();
  if (!tileDomPool) return;
  const sel = getUnitById(selectedUnitId);
  const activeShields = units.filter(e => e.team === 'enemy' && e.hp > 0 && e.enemyType === 'soldier' && !e.stunned && e.sleepTurns <= 0 && e.frozenTurns <= 0);
  const owArchers = getActiveOverwatchArchers().map(a => ({ r: a.r, c: a.c, rng: getEffectiveStats(a).range }));
  const dangerSet = new Set();
  bossTelegraphs.forEach(bt => bt.tiles.forEach(pt => dangerSet.add(keyOf(pt.r, pt.c))));
  for (let vr = 0; vr < GRID_SIZE; vr++) {
    for (let vc = 0; vc < GRID_SIZE; vc++) {
      const lp = fromViewPos(vr, vc), r = lp.r, c = lp.c;
      const t = tileDomPool[vr][vc], k = keyOf(r, c);
      let cls = 'tile ' + (grid[r][c] === 1 ? 'wall' : grid[r][c] === 3 ? 'fence' : grid[r][c] === 2 ? 'water' : ((r + c) % 2 === 0 ? 'plain' : 'plain alt'));
      if (grid[r][c] !== 1 && grid[r][c] !== 3) {
        if (activeShields.some(s => manhattan(r, c, s.r, s.c) === 1)) cls += ' zoc-tile';
        if (owArchers.some(a => manhattan(r, c, a.r, a.c) <= a.rng && !(a.r === r && a.c === c))) cls += ' overwatch-zone';
        if (dangerSet.has(k)) cls += ' boss-danger-zone';
      }
      if (sel && sel.r === r && sel.c === c) cls += ' selected-tile';
      if (actionMode === 'move' && reachableTiles.has(k)) cls += ' move-range';
      if (actionMode === 'basic' && targetableTiles.has(k)) cls += ' attack-range';
      if (['skill', 'ult', 'combo'].includes(actionMode) && targetableTiles.has(k)) {
        cls += (sel && ((actionMode === 'skill' && ['p_kong', 'p_hui', 'p_min', 'p_ranyou', 'p_yanzhengzai'].includes(sel.id)) || (actionMode === 'ult' && sel.id === 'p_gong'))) ? ' heal-range' : ' special-range';
      }
      if (isPvpBattle() && PVP_ALTAR_SET.has(k)) {
        cls += (r === 4 && c === 4) ? ' altar-tile altar-center' : ' altar-tile';
        if (turnNumber === 1) cls += ' altar-inactive';
      }
      if (activeStage && activeStage.primaryGoal && activeStage.primaryGoal.type === 'reach_tile' && activeStage.primaryGoal.r === r && activeStage.primaryGoal.c === c) {
        cls += battleGoalState.tileReached ? ' goal-tile reached' : ' goal-tile';
      }
      if (pendingAction && pendingAction.r === r && pendingAction.c === c) cls += ' preview-target';
      if (t.className !== cls) t.className = cls;
    }
  }
}

function renderGhost() {
  const layer = document.getElementById('ghostLayer'); layer.innerHTML = '';
  if (!pendingMove) return;
  const u = getUnitById(pendingMove.unitId); if (!u) return;
  const g = document.createElement('div'); g.className = 'move-ghost';
  const gvp = toViewPos(pendingMove.origR, pendingMove.origC);
  g.style.left = `${gvp.c * TILE_PX}px`; g.style.top = `${gvp.r * TILE_PX}px`;
  g.innerHTML = `${u.char}<span>原位</span>`; layer.appendChild(g);
}

const unitAncMap = new Map();
const unitHudMap = new Map();
let unitCanvasCtx = null;
let unitCanvasDirty = true;

function renderUnitCanvas(nowTs = performance.now()) {
  if (!unitCanvasCtx) {
    const cvs = document.getElementById('unitCanvas');
    if (!cvs) return;
    unitCanvasCtx = cvs.getContext('2d');
  }
  const ctx = unitCanvasCtx;
  ctx.clearRect(0, 0, WORLD_PX, WORLD_PX);
  ctx.imageSmoothingEnabled = false;
  unitCanvasDirty = false;

  // 排序：陣亡留屍在底層，存活單位依列數由上到下繪製，選中角色置頂
  const drawList = [];
  for (let i = 0; i < units.length; i++) {
    const u = units[i];
    const sheet = customSprites[u.tplKey] || customSprites[u.id] || autoLoadedSprites[u.tplKey] || autoLoadedSprites[u.id];
    if (sheet) drawList.push({ u, sheet });
  }
  drawList.sort((a, b) => {
    const da = a.u.hp <= 0 ? 0 : 1, db = b.u.hp <= 0 ? 0 : 1;
    if (da !== db) return da - db;
    const ra = toViewPos(a.u.r, a.u.c).r, rb = toViewPos(b.u.r, b.u.c).r;
    if (ra !== rb) return ra - rb;
    return (a.u.id === selectedUnitId ? 1 : 0) - (b.u.id === selectedUnitId ? 1 : 0);
  });

  for (let i = 0; i < drawList.length; i++) {
    const { u, sheet } = drawList[i];
    const isDead = u.hp <= 0;
    const def = ANIM_DEFS[u.animState] || ANIM_DEFS.idle;
    const frameIdx = def.start + (u.animFrame % def.count);
    const sx = (frameIdx % 6) * 128;
    const sy = Math.floor(frameIdx / 6) * 128;

    const shakeDx = (u.shakeUntil > nowTs) ? Math.sin(nowTs * 0.14) * 9 : 0;
    const uvp = toViewPos(u.r, u.c);
    const drawX = (u.visX !== undefined ? u.visX : uvp.c * TILE_PX) + (u.lungeX || 0) + shakeDx;
    const drawY = (u.visY !== undefined ? u.visY : uvp.r * TILE_PX) - 10 + (u.lungeY || 0);
    const scale = u.lungeScale || 1;
    const visFaceLeft = isBoardFlipped() ? !u.facingLeft : u.facingLeft;

    ctx.save();
    if (isDead) ctx.globalAlpha = 0.54;
    else if (u.stealthTurns > 0) ctx.globalAlpha = 0.45;
    else if (isHumanControlledTeam(u.team) && u.ap <= 0 && !u.postMoveOnly) ctx.globalAlpha = 0.65;

    ctx.translate(drawX + 64, drawY + 64);
    if (visFaceLeft) ctx.scale(-scale, scale);
    else if (scale !== 1) ctx.scale(scale, scale);

    ctx.drawImage(sheet, sx, sy, 128, 128, -64, -64, 128, 128);

    // 受擊白閃：使用純硬體加速 lighter 疊加，免除昂貴 CSS/Canvas filter
    if (u.hitFlashUntil > nowTs) {
      ctx.globalCompositeOperation = 'lighter';
      ctx.globalAlpha = 0.85;
      ctx.drawImage(sheet, sx, sy, 128, 128, -64, -64, 128, 128);
      ctx.drawImage(sheet, sx, sy, 128, 128, -64, -64, 128, 128);
    }
    ctx.restore();
  }
}

function renderUnits() {
  const uLayer = document.getElementById('unitLayer'), hLayer = document.getElementById('hudLayer');
  const allIds = new Set(units.map(u => u.id));
  const aliveIds = new Set(units.filter(u => u.hp > 0).map(u => u.id));
  for (const [id, el] of unitAncMap.entries()) {
    if (!allIds.has(id)) { el.remove(); unitAncMap.delete(id); }
  }
  for (const [id, el] of unitHudMap.entries()) {
    if (!aliveIds.has(id)) { el.remove(); unitHudMap.delete(id); }
  }

  units.forEach(u => {
    const isDead = u.hp <= 0;
    if (isDead && u.animState !== 'die') {
      u.animState = 'die';
      u.animFrame = ANIM_DEFS.die.count - 1;
    }
    let anc = unitAncMap.get(u.id);
    if (!anc) {
      anc = document.createElement('div'); anc.className = 'unit-anchor'; anc.dataset.uid = u.id;
      anc.innerHTML = `<div class="art-guide"></div><div class="unit-box"></div><span class="anim-pill"></span>`;
      anc._box = anc.querySelector('.unit-box');
      anc._pill = anc.querySelector('.anim-pill');
      uLayer.appendChild(anc);
      unitAncMap.set(u.id, anc);
    }
    const uvp = toViewPos(u.r, u.c);
    const isFriendly = isMyFriendlyUnit(u);
    const tr = `translate3d(${uvp.c * TILE_PX}px, ${uvp.r * TILE_PX}px, 0)`;
    if (anc._lastTr !== tr) { anc.style.transform = tr; anc._lastTr = tr; }
    const zi = isDead ? '3' : String(10 + uvp.r * 2 + (u.id === selectedUnitId ? 1 : 0));
    if (anc.style.zIndex !== zi) anc.style.zIndex = zi;
    const isPvpReady = Boolean(
      isOnlinePvp() && gameState === STATE.PLAYER_TURN && isMyOnlineTurn() &&
      isFriendly && !isDead && !u.isTower && !u.stunned && u.sleepTurns <= 0 && (u.ap > 0 || u.postMoveOnly)
    );
    anc.classList.toggle('dead', isDead);
    anc.classList.toggle('selected', !isDead && u.id === selectedUnitId);
    anc.classList.toggle('pvp-ready', isPvpReady);
    anc.classList.toggle('exhausted', !isDead && isHumanControlledTeam(u.team) && u.ap <= 0 && !u.postMoveOnly);
    anc.classList.toggle('invincible', !isDead && u.invincibleTurns > 0);
    anc.classList.toggle('lockhp', !isDead && u.lockHpTurns > 0);
    anc.classList.toggle('sleeping', !isDead && u.sleepTurns > 0);
    anc.classList.toggle('stealth', !isDead && u.stealthTurns > 0);
    anc.classList.toggle('frozen', !isDead && u.frozenTurns > 0);
    anc.classList.toggle('fortress', !isDead && u.fortressTurns > 0);
    anc.classList.toggle('flip-left', isBoardFlipped() ? !u.facingLeft : u.facingLeft);
    updateUnitVisualFrame(u, anc);

    if (isDead) return;
    let hud = unitHudMap.get(u.id);
    if (!hud) {
      hud = document.createElement('div');
      hud.className = 'unit-hud';
      hud.dataset.hudid = u.id;
      hud.innerHTML = `
        <span class="hud-hex-badge" style="display:none;"></span>
        <span class="hud-goal-mark" style="display:none;">首殺</span>
        <span class="hud-status" style="display:none;"></span>
        <div class="hud-foot-badges">
          <span class="hud-yy-circle"></span>
          <span class="hud-ap-circle" style="display:none;"></span>
        </div>
        <div class="hud-bars">
          <div class="shield-bar-bg" style="display:none;"><div class="shield-bar-fill"></div></div>
          <div class="hp-bar-bg"><div class="hp-bar-fill"></div></div>
          <div class="qi-bar-bg" style="display:none;"><div class="qi-bar-fill"></div><div class="morale-pips" style="display:none;"><i class="m-pip"></i><i class="m-pip"></i><i class="m-pip"></i><i class="m-pip"></i><i class="m-pip"></i></div></div>
        </div>`;
      hud._els = {
        hexBadge: hud.querySelector('.hud-hex-badge'),
        goalMark: hud.querySelector('.hud-goal-mark'),
        status: hud.querySelector('.hud-status'),
        yy: hud.querySelector('.hud-yy-circle'),
        ap: hud.querySelector('.hud-ap-circle'),
        shBg: hud.querySelector('.shield-bar-bg'),
        shFill: hud.querySelector('.shield-bar-fill'),
        hpFill: hud.querySelector('.hp-bar-fill'),
        qiBg: hud.querySelector('.qi-bar-bg'),
        qiFill: hud.querySelector('.qi-bar-fill'),
        mPips: hud.querySelector('.morale-pips'),
        mPipList: hud.querySelectorAll('.m-pip')
      };
      hLayer.appendChild(hud);
      unitHudMap.set(u.id, hud);
    }
    if (hud._lastTr !== tr) { hud.style.transform = tr; hud._lastTr = tr; }
    const hpPct = Math.max(0, Math.round((u.hp / u.maxHp) * 100));
    const qiPct = Math.max(0, Math.round((u.qi / u.maxQi) * 100));
    const flags = [];
    const isShaFull = Boolean(!isPvpBattle() && u.team === 'enemy' && u.qi >= 100 && u.silenceTurns <= 0 && u.doubtTurns <= 0);
    if (isShaFull) flags.push('煞滿');
    if (u.team === 'enemy' && bossTelegraphs.some(bt => bt.bossId === u.id)) flags.push('蓄');
    if (u.team === 'player' && u.firstTurnGuardTurns > 0) flags.push('護' + u.firstTurnGuardTurns);
    if (u.reflectTurns > 0) flags.push('壁');
    if (u.slowMoveTurns > 0) flags.push('釘');
    if (u.cicadaReady) flags.push('蟬');
    if (hasEnemyTrait(u, 'counter_master')) flags.push('反');
    if (hasEnemyTrait(u, 'vengeful')) flags.push('仇');
    if (u.overwatch && !u.stunned && u.sleepTurns <= 0 && u.frozenTurns <= 0) flags.push('戒');
    if (u.ambushGuard) flags.push('襲');
    if (u.ultAlert) flags.push('警');
    if (u.grievousTurns > 0) flags.push('傷');
    if (u.hasTigerPen) flags.push('🐯');
    if (u.hasTurtleShell) flags.push('🐢');
    if (u.invincibleTurns > 0) flags.push('無敵');
    if (u.lockHpTurns > 0) flags.push('鎖血');
    if (u.fatalShield) flags.push('齋');
    if (u.stunned) flags.push('暈');
    if (u.delayedStun) flags.push('延暈');
    if (u.sleepTurns > 0) flags.push('眠');
    if (u.defBreakTurns > 0 || u.shakenTurns > 0) flags.push('破');
    if (u.vulnerableTurns > 0) flags.push('易傷');
    if (u.confusedTurns > 0) flags.push('亂');
    if (u.frozenTurns > 0) flags.push('凍');
    if (u.burnTurns > 0) flags.push((u.burnStacks || 1) > 1 ? `🔥${u.burnStacks}` : '🔥');
    if (u.internalBleedTurns > 0) flags.push('傷');
    if (u.harshTaxTurns > 0) flags.push('苛');
    if (u.doubtTurns > 0) flags.push('疑');
    if (u.tauntTurns > 0) flags.push('嘲');
    if (u.dodgeCounterTurns > 0) flags.push('反');
    if (u.stealthTurns > 0) flags.push('隱');
    if (u.buffTurns > 0 || u.hasteBuffTurns > 0) flags.push('增↑');
    const effYY = getEffectiveYinYang(u);
    const yyShort = u.isNeutral ? '靈獸' : (effYY === '陽/陰' ? '陰陽' : effYY);

    const eH = hud._els;
    if (eH.hexBadge) {
      const ch = isHumanControlledTeam(u.team) ? getUnitCompoundHex(u) : null;
      if (ch && (ch.tier === 'pure' || ch.tier === 'counter')) {
        const shortName = ch.name.length <= 3 ? ch.name : ch.name.slice(2);
        const hTxt = `${ch.symbol}${shortName}`;
        eH.hexBadge.style.display = '';
        if (eH.hexBadge.textContent !== hTxt) eH.hexBadge.textContent = hTxt;
        eH.hexBadge.className = 'hud-hex-badge ' + ch.tier;
      } else {
        eH.hexBadge.style.display = 'none';
      }
    }
    if (eH.goalMark) {
      const showFirstKillMark = Boolean(
        activeStage && activeStage.primaryGoal && activeStage.primaryGoal.type === 'first_kill' &&
        !battleGoalState.firstKillChecked && u.team === 'enemy' && u.name === activeStage.primaryGoal.targetName
      );
      eH.goalMark.style.display = showFirstKillMark ? '' : 'none';
    }
    const flagTxt = flags.slice(0, 2).join('');
    if (flagTxt) {
      eH.status.style.display = '';
      if (eH.status.textContent !== flagTxt) eH.status.textContent = flagTxt;
      eH.status.className = 'hud-status' + (isShaFull ? ' sha-full' : '');
    } else {
      eH.status.style.display = 'none';
    }
    if (eH.yy.textContent !== yyShort) eH.yy.textContent = yyShort;
    if (isHumanControlledTeam(u.team) && !u.isTower) {
      eH.ap.style.display = '';
      eH.ap.className = 'hud-ap-circle' + (isFriendly ? '' : ' enemy-ap');
      const apTxt = u.postMoveOnly ? '退' : String(u.ap);
      if (eH.ap.textContent !== apTxt) eH.ap.textContent = apTxt;
    } else {
      eH.ap.style.display = 'none';
    }
    if (u.shield > 0) {
      eH.shBg.style.display = '';
      eH.shFill.style.width = `${Math.min(100, Math.round((u.shield / u.maxHp) * 100))}%`;
    } else {
      eH.shBg.style.display = 'none';
    }
    const hpCls = u.isNeutral ? 'hp-bar-fill neutral' : (isFriendly ? 'hp-bar-fill' : 'hp-bar-fill enemy');
    if (eH.hpFill.className !== hpCls) eH.hpFill.className = hpCls;
    eH.hpFill.style.width = `${hpPct}%`;
    if (!u.isTower && !u.isNeutral) {
      eH.qiBg.style.display = '';
      if (isHumanControlledTeam(u.team)) {
        eH.qiFill.style.display = 'none';
        eH.mPips.style.display = 'flex';
        const lv = Math.max(0, Math.min(MAX_MORALE, u.qi || 0));
        eH.mPipList.forEach((el, idx) => {
          el.className = 'm-pip' + (idx < lv ? (lv >= 4 ? ' on ult' : (lv >= 2 ? ' on awake' : ' on')) : '');
        });
      } else {
        eH.mPips.style.display = 'none';
        eH.qiFill.style.display = '';
        const qiCls = 'qi-bar-fill enemy' + (u.qi >= 100 ? ' full' : '');
        if (eH.qiFill.className !== qiCls) eH.qiFill.className = qiCls;
        eH.qiFill.style.width = `${qiPct}%`;
      }
    } else {
      eH.qiBg.style.display = 'none';
    }
  });
  unitCanvasDirty = true;
}

function updateUnitVisualFrame(u, ancEl = null) {
  const anc = ancEl || unitAncMap.get(u.id);
  if (anc && showGuides && anc._pill) {
    const def = ANIM_DEFS[u.animState] || ANIM_DEFS.idle;
    const isHit = (u.animState === 'attack' && u.animFrame === def.hitOffset);
    const pillTxt = `${u.animState}:${u.animFrame + 1}${isHit ? '*HIT' : ''}`;
    if (anc._pill.textContent !== pillTxt) anc._pill.textContent = pillTxt;
    anc._pill.classList.toggle('hit', isHit);
  }

  const sheet = customSprites[u.tplKey] || customSprites[u.id] || autoLoadedSprites[u.tplKey] || autoLoadedSprites[u.id];
  if (sheet) {
    if (anc && anc._box && anc._box.style.display !== 'none') anc._box.style.display = 'none';
    unitCanvasDirty = true;
  } else if (anc && anc._box) {
    if (anc._box.style.display !== 'flex') anc._box.style.display = 'flex';
    if (anc._box.style.backgroundColor !== u.color) anc._box.style.backgroundColor = u.color;
    if (anc._box.textContent !== u.char) anc._box.textContent = u.char;
  }
}

// 底部單行狀態膠囊
function renderBottomCapsule() {
  const infoEl = document.getElementById('capsuleUnitInfo');
  const undoBtn = document.getElementById('btnCapsuleUndo');
  const u = getUnitById(selectedUnitId);

  const canUndo = (gameState === STATE.PLAYER_TURN && Boolean(pendingMove));
  if (undoBtn) undoBtn.style.display = canUndo ? 'inline-flex' : 'none';

  if (!u) {
    const promptTxt = isOnlinePvp()
      ? (isMyOnlineTurn()
          ? `🌐 房${onlinePvp.roomCode}｜輪到 <strong style="color:#ecd29b;">你(${getPvpTeamLabel(onlinePvp.myTeam)})</strong> 行動（剩 ${getTeamActionableUnits(pvpState.activeTeam).length} 員）`
          : `⏳ 房${onlinePvp.roomCode}｜等待對手 <strong style="color:#ffb3c4;">${getPvpTeamLabel(pvpState.activeTeam)}</strong> 行動中…`)
      : (isPvpBattle()
          ? `輪到 <strong style="color:${pvpState.activeTeam === 'player' ? '#9dd4cc' : '#ffb3c4'};">${getPvpTeamLabel(pvpState.activeTeam)}</strong> 行動（尚餘 ${getTeamActionableUnits(pvpState.activeTeam).length} 員）｜點選武將出擊`
          : (canUndo ? '已暫定移動：點選武將出招，或按【↩ 悔步】退回。' : '點選我方武將移動｜單指拖曳巡視戰場'));
    infoEl.innerHTML = `<span style="font-size:0.74rem; color:#9a9284;">${promptTxt}</span>`;
    return;
  }

  const s = getEffectiveStats(u);
  const isCmdUnit = isPvpBattle() && !u.isNeutral && !u.isTower && !u.isSummon && getTeamCommander(u.team) === getHeroKey(u);
  const detailBtn = u.isNeutral
    ? `<button class="btn sm gold" style="min-height:26px; padding:2px 7px; font-size:0.68rem;" onclick="openNeutralBeastDetail('${u.id}')">靈獸情報</button>`
    : (isPvpBattle()
      ? (DATA_UNITS[getHeroKey(u)] && !u.isTower && !u.isSummon
          ? `<button class="btn sm ${u.team === 'enemy' ? 'danger' : ''}" style="min-height:26px; padding:2px 7px; font-size:0.68rem;" onclick="openPvpUnitDetail('${u.id}')">狀態詳情</button>`
          : '')
      : (saveData.roster[u.id]
          ? `<button class="btn sm" style="min-height:26px; padding:2px 7px; font-size:0.68rem;" onclick="openCharDetail('${u.id}')">詳情</button>`
          : (u.team === 'enemy'
              ? `<button class="btn sm danger" style="min-height:26px; padding:2px 7px; font-size:0.68rem;" onclick="openEnemyDetail('${u.id}')">敵情</button>`
              : '')));
  const beastIcons = `${u.hasTurtleShell ? '🐢' : ''}${u.hasTigerPen ? '🐯' : ''}`;
  const traitTagHtml = (u.team === 'enemy' && Array.isArray(u.enemyTraits) && u.enemyTraits.length)
    ? `<span style="font-size:0.65rem; color:#f0a45d; font-weight:800;">${u.enemyTraits.map(tid => `【${DATA_ENEMY_TRAITS[tid]?.name || tid}】`).join('')}</span>`
    : '';
  const qiMeterHtml = u.isNeutral
    ? `<span style="color:#f0c25d; font-weight:800;">中立靈獸</span>`
    : (isHumanControlledTeam(u.team)
        ? `<span style="color:${u.qi >= 4 ? '#ff9f43' : (u.qi >= 2 ? '#ecd29b' : '#b5ad9e')}; font-weight:800;">戰意 ${u.qi}/${MAX_MORALE}${u.qi >= 2 ? '⚔' : ''}</span>`
        : `<span style="color:${u.qi >= 100 ? '#ff85a1' : '#e07a96'}; font-weight:800;">煞 ${u.qi}</span>`);
  infoEl.innerHTML = `
    ${buildAvatarHtml(u.tplKey || u.id, 'sm', false)}
    <div class="capsule-bars">
      <div class="capsule-name-row">
        <span>${isCmdUnit ? '👑' : ''}${u.name}${beastIcons}</span>
        <span style="font-size:0.68rem; color:#ecd29b;">[${u.isNeutral ? '中立' : getEffectiveYinYang(u)}]</span>
        ${(() => {
          const ch = isHumanControlledTeam(u.team) ? getUnitCompoundHex(u) : null;
          return ch ? `<span class="capsule-hex-pill ${ch.tier}" title="${ch.desc || ch.name}">${ch.symbol}${ch.name}</span>` : '';
        })()}
        ${detailBtn}
      </div>
      <div class="capsule-meter-row">
        <span style="color:#79c997; font-weight:800;">HP ${u.hp}/${u.maxHp}${u.shield > 0 ? `+盾${u.shield}` : ''}</span>
        ${qiMeterHtml}
        <span>攻${s.atk} 防${s.def}</span>
        ${isPvpBattle() && getHeroKey(u) === 'p_gong' ? `<span style="color:#f0c25d; font-weight:800;">💰${getTeamGold(u.team)}兩</span>` : ''}
        ${traitTagHtml}
      </div>
    </div>`;
  refreshAllSpriteCanvases();
}

// 螢幕浮動指令層：階段 1 原地浮標 / 階段 2 古風指令浮窗
function renderFloatingUi() {
  const layer = document.getElementById('floatUiLayer');
  if (!layer) return;
  layer.innerHTML = '';
  cachedQuickPill = null;
  cachedCmdCard = null;

  if (gameState !== STATE.PLAYER_TURN || pendingAction || actionMode !== 'move') return;
  const u = getUnitById(selectedUnitId);
  if (!isMyOnlineTurn() || !u || u.team !== getActiveControlTeam() || u.isTower || u.stunned || u.sleepTurns > 0 || (u.ap <= 0 && !canKongHexFlip(u) && !canGongHexFlip(u))) return;

  // 階段 1：尚未移動、尚未出招、未展開指令窗 -> 腳邊顯示【原地出招 / 調息】快捷浮標
  if (!showCmdPopover && !u.moved && !u.acted && u.ap > 0) {
    const pill = document.createElement('button');
    pill.className = 'quick-action-pill';
    pill.id = 'quickActionPill';
    pill.textContent = u.hasActedThisTurn ? '⚔ 再動出招 / 調息(回血淨化)' : '⚔ 原地出招 / 調息(回血淨化)';
    pill.onclick = e => { e.stopPropagation(); openInPlaceCmdMenu(); };
    layer.appendChild(pill);
    cachedQuickPill = pill;
    updateFloatingUiPosition();
    return;
  }

  // 階段 2：展開古風竹簡／宣紙浮動指令卡
  if (showCmdPopover) {
    const card = document.createElement('div');
    card.className = 'cmd-popover';
    card.id = 'cmdPopoverCard';

    const canAct = (!u.acted && u.ap > 0);
    const basicSk = u.basicId ? DATA_SKILLS[u.basicId] : null;
    const sk = u.skillId ? DATA_SKILLS[u.skillId] : null;
    const ult = u.ultId ? DATA_SKILLS[u.ultId] : null;
    const skC = sk ? getSkillQiCost(u, sk.qiCost) : 999;
    const ulC = ult ? getSkillQiCost(u, ult.qiCost) : 999;
    const cb = getAvailableCombo(u);

    const lwTag = getLoneWolfTier(u.team).label;
    let htmlStr = `<div class="cmd-pop-header"><span>【${u.name}】指令${lwTag ? `・${lwTag.slice(0,5)}` : ''}</span><span>戰意 ${u.qi}/${MAX_MORALE}${u.qi >= 2 ? '⚔' : ''}</span></div>`;

    if (pendingMove && pendingMove.unitId === u.id) {
      htmlStr += `<button class="cmd-btn undo" onclick="undoPendingMove()">↩ 悔步（退回原位）</button>`;
    }

    if (canAct && basicSk) {
      htmlStr += `<button class="cmd-btn" onclick="selectMode('basic')">
        <div class="cmd-btn-top"><span>⚔ ${basicSk.name}</span><span style="color:#8ec9c2; font-size:0.68rem;">${basicSk.rangeText}</span></div>
        <div class="cmd-btn-sub">+1 戰意｜普攻出招</div>
      </button>`;
    }

    const pvpConfused = Boolean(isPvpBattle() && u.confusedTurns > 0);
    if (canAct && sk) {
      const cdLeft = u.skillCd || 0;
      const ok = !pvpConfused && u.silenceTurns <= 0 && u.doubtTurns <= 0 && cdLeft <= 0 && u.qi >= skC && (!sk.goldCost || getTeamGold(u.team) >= sk.goldCost);
      const costTxt = cdLeft > 0 ? `CD ${cdLeft}` : `戰意≥${skC}${sk.goldCost ? `+${sk.goldCost}兩` : ''}`;
      const subTxt = pvpConfused ? '混亂中無法施放' : (cdLeft > 0 ? `冷卻中（剩 ${cdLeft} 回合）` : (u.qi < skC ? `需戰意達 ${skC} 階` : sk.rangeText));
      htmlStr += `<button class="cmd-btn" ${ok ? '' : 'disabled'} onclick="selectMode('skill')">
        <div class="cmd-btn-top"><span>✦ ${sk.name}</span><span style="color:#d4af6a; font-size:0.68rem;">${costTxt}</span></div>
        <div class="cmd-btn-sub">${subTxt}</div>
      </button>`;
    }

    if (canAct && ult) {
      const cdLeft = u.ultCd || 0;
      const effUltG = getEffectiveSkillGoldCost(u, ult);
      const ok = !pvpConfused && u.silenceTurns <= 0 && u.doubtTurns <= 0 && cdLeft <= 0 && !u.ultUsedThisRound && u.qi >= ulC && (getTeamGold(u.team) >= effUltG);
      const costTxt = cdLeft > 0 ? `CD ${cdLeft}` : `戰意≥${ulC}${effUltG > 0 ? `+${effUltG}兩` : (ult.goldCost ? '(孤軍免金)' : '')}`;
      const subTxt = pvpConfused ? '混亂中無法施放' : (u.ultUsedThisRound ? '本大回合已施放大絕' : (cdLeft > 0 ? `冷卻中（剩 ${cdLeft} 回合）` : (u.qi < ulC ? `需戰意達 ${ulC} 階` : ult.rangeText)));
      htmlStr += `<button class="cmd-btn ult" ${ok ? '' : 'disabled'} onclick="selectMode('ult')">
        <div class="cmd-btn-top"><span>🔥 ${ult.name.slice(0, 6)}</span><span style="font-size:0.68rem;">${costTxt}</span></div>
        <div class="cmd-btn-sub">${subTxt}</div>
      </button>`;
    }

    if (canAct && cb) {
      const mcGoal = (activeStage && activeStage.primaryGoal && activeStage.primaryGoal.type === 'max_combo') ? activeStage.primaryGoal : null;
      const mcWarn = mcGoal && battleGoalState.comboUses >= mcGoal.maxUses;
      const mcSub = mcWarn
        ? `<span style="color:#ff8a84;">⚠ 已達本關上限 ${battleGoalState.comboUses}/${mcGoal.maxUses}，再放將判敗！</span>`
        : (mcGoal ? `本關限用 ${battleGoalState.comboUses}/${mcGoal.maxUses}｜${cb.desc.slice(0, 12)}…` : `${cb.desc.slice(0, 18)}…`);
      htmlStr += `<button class="cmd-btn combo" onclick="selectMode('combo')">
        <div class="cmd-btn-top"><span>★ 合體・${cb.name}</span><span style="font-size:0.68rem;">奧義</span></div>
        <div class="cmd-btn-sub">${mcSub}</div>
      </button>`;
    }
    if (canAct) {
      const lockedCombos = getLockedComboHints(u, cb ? cb.id : null);
      lockedCombos.forEach(lc => {
        htmlStr += `<button class="cmd-btn combo-locked" disabled>
          <div class="cmd-btn-top"><span>🔒 合體・${lc.name}</span><span style="font-size:0.64rem;">未達標</span></div>
          <div class="cmd-btn-sub">${lc.reason}</div>
        </button>`;
      });
    }

    if (canKongHexFlip(u)) {
      htmlStr += `<button class="cmd-btn hexflip" onclick="showCmdPopover=false; renderFloatingUi(); openHexModal('kong');">
        <div class="cmd-btn-top"><span>☯ 韋編三絕</span><span style="font-size:0.68rem;">0AP・戰意≥2・剩${getTeamHexFlipRemaining(u.team)}次</span></div>
        <div class="cmd-btn-sub">任選八純卦＋全軍戰吼</div>
      </button>`;
    }
    if (canGongHexFlip(u)) {
      htmlStr += `<button class="cmd-btn hexflip" onclick="showCmdPopover=false; renderFloatingUi(); openHexModal('gong');">
        <div class="cmd-btn-top"><span>💰 以財易卦</span><span style="font-size:0.68rem;">0AP・300兩</span></div>
        <div class="cmd-btn-sub">強行改寫天時卦象（不附戰吼，每場1次）</div>
      </button>`;
    }

    if (!u.acted && u.ap > 0) {
      htmlStr += `<button class="cmd-btn wait" onclick="doWait()">🧘 待機調息（回血 10% ＋ 淨化 1 負面）</button>`;
    }

    card.innerHTML = htmlStr;
    layer.appendChild(card);
    refreshViewportCache();
    card._cachedH = card.offsetHeight || 220;
    cachedCmdCard = card;
    updateFloatingUiPosition();
  }
}

function updateFloatingUiPosition() {
  if (!cachedQuickPill && !cachedCmdCard) return;
  const u = getUnitById(selectedUnitId);
  if (!u) return;
  const { w, h } = getViewportSize();
  const vp = toViewPos(u.r, u.c);
  const unitLeft = camX + vp.c * TILE_PX * camScale;
  const unitTop = camY + vp.r * TILE_PX * camScale;
  const unitSize = TILE_PX * camScale;

  if (cachedQuickPill) {
    let px = unitLeft + unitSize / 2;
    let py = unitTop + unitSize + 6;
    if (py + 36 > h - 8) py = Math.max(8, unitTop - 40);
    px = Math.max(76, Math.min(w - 76, px));
    cachedQuickPill.style.transform = `translate3d(${px.toFixed(0)}px, ${py.toFixed(0)}px, 0) translate(-50%, 0)`;
  }

  if (cachedCmdCard) {
    const cw = 202;
    const maxCh = Math.max(120, h - 16);
    const ch = Math.min(cachedCmdCard.offsetHeight || cachedCmdCard._cachedH || 220, maxCh);
    // 自動偵測右、左、下、上空間，並嚴格鎖定在可視高度內絕不裁切
    let cx = unitLeft + unitSize + 8;
    let cy = unitTop + (unitSize - ch) / 2;
    if (cx + cw > w - 8) {
      cx = unitLeft - cw - 8;
    }
    if (cx < 8) {
      cx = Math.max(8, Math.min(w - cw - 8, unitLeft + (unitSize - cw) / 2));
      cy = (unitTop + unitSize + ch + 10 < h) ? (unitTop + unitSize + 6) : Math.max(8, unitTop - ch - 6);
    }
    cy = Math.max(8, Math.min(h - ch - 8, cy));
    cachedCmdCard.style.transform = `translate3d(${cx.toFixed(0)}px, ${cy.toFixed(0)}px, 0)`;
  }
}

// 階段 3：戰前傷害與太極合擊預覽條
function computePreviewInfo(u, mode, tr, tc) {
  const hex = getHex(), syn = getActiveSynergies(), stats = getEffectiveStats(u);
  const target = getUnitAt(tr, tc);

  // 檢查是否觸發太極合擊（雙向陰陽互濟）
  let willTaiji = false;
  const lastAct = getTeamLastAction(u.team);
  if (lastAct && lastAct.unitId !== u.id) {
    const prev = getUnitById(lastAct.unitId);
    if (prev && prev.team === u.team && manhattan(prev.r, prev.c, u.r, u.c) === 1 && canTriggerTaiji(lastAct.yinYang, getEffectiveYinYang(u))) {
      willTaiji = true;
    }
  }

  if (mode === 'basic' && target) {
    const sk = DATA_SKILLS[u.basicId];
    const effYY = getEffectiveYinYang(u);
    const elemM = Math.max(effYY.includes('陰') ? hex.yinBoost : 1, effYY.includes('陽') ? hex.yangBoost : 1);
    let pen = (syn.earthSky && u.id === 'p_kong') ? 0.30 : 0;
    if (sk.type === 'armor_pierce') pen = Math.max(pen, 0.45);
    let bMult = sk.mult || 1.0;
    if (sk.type === 'zhong_still' && !u.moved) bMult *= (u.equip && u.equip.weapon === 'ex_zhonggong' ? 1.75 : 1.5);
    if (u.stealthTurns > 0 && u.equip && u.equip.weapon === 'ex_nanzi') bMult *= 1.4;
    if (sk.type === 'yan_purify') bMult *= getYanPurifyMult(target);
    const dmg = calcDamage(stats.atk * bMult * elemM, getEffectiveStats(target).def * (1 - pen), false, target);
    const critPct = Math.min(100, Math.round((hex.critRate + (u.bonusCrit || 0) + (u.sealCritBonus || 0) + getTeamCmdCritBonus(u.team)) * 100));
    const tStats = getEffectiveStats(target);
    const dist = manhattan(u.r, u.c, target.r, target.c);
    let counterTxt = '敵軍反擊：<strong style="color:#8ec9c2;">無（射程外/受控）</strong>';
    if (!target.stunned && target.sleepTurns <= 0 && dist <= tStats.range) {
      if (target.hp <= dmg) {
        counterTxt = '敵軍反擊：<strong style="color:#79c997;">可擊殺免反擊</strong>';
      } else {
        const cDmg = calcDamage(tStats.atk, stats.def, false, u);
        counterTxt = `⚠ 敵軍反擊：<strong style="color:#e86b64;">預計 -${cDmg} HP</strong>`;
      }
    }
    return {
      title: `⚔ ${sk.name} → ${target.name}`,
      metrics: `預計傷害 <strong style="color:#e86b64;">${dmg}</strong>｜暴擊率 <strong style="color:#e8a15d;">${critPct}%</strong>｜${counterTxt}｜太極：${willTaiji ? '<strong style="color:#ecd29b;">★ 觸發！</strong>' : '無'}`,
      confirmTxt: '⚔ 確認出招（或再點目標）'
    };
  }

  if (mode === 'skill') {
    const sk = DATA_SKILLS[u.skillId];
    if (sk.type === 'charge_stun' && target) {
      const dmg = calcDamage(stats.atk * sk.mult * hex.yangBoost, getEffectiveStats(target).def * 0.7, false, target);
      const critPct = Math.min(100, Math.round((hex.critRate + 0.15 + getTeamCmdCritBonus(u.team)) * 100));
      return {
        title: `✦ ${sk.name} → ${target.name}`,
        metrics: `預計傷害 <strong style="color:#e86b64;">${dmg}</strong>＋暈眩｜暴擊率 <strong style="color:#e8a15d;">${critPct}%</strong>｜太極：${willTaiji ? '<strong style="color:#ecd29b;">★ 觸發！</strong>' : '無'}`,
        confirmTxt: '✦ 確認施放'
      };
    }
    if (sk.type === 'bribe' && target && isPvpBattle()) {
      const isExec = (target.hp / target.maxHp) <= 0.50;
      const bDmg = Math.round(stats.atk * 1.20 * (isExec ? 1.60 : 1.0));
      return {
        title: `✦ 重金買命 → ${target.name}`,
        metrics: `預計真實傷害 <strong style="color:#e86b64;">${bDmg}</strong>${isExec ? ' <strong style="color:#ecd29b;">(★觸發≤50%斬殺×1.6!)</strong>' : ' (未達≤50%斬殺線)'}｜挫銳 -1 階｜耗 250 兩｜太極：${willTaiji ? '<strong style="color:#ecd29b;">★ 觸發！</strong>' : '無'}`,
        confirmTxt: '✦ 確認重金買命'
      };
    }
    const cleanSk = sk.desc.replace(/^【戰意[^】]+】\s*/, '').replace('★', '<br><strong style="color:#ffd98a;">★</strong>');
    return {
      title: `✦ ${sk.name}${target ? ` → ${target.name}` : ''}`,
      metrics: `${cleanSk}${willTaiji ? '<br><strong style="color:#ecd29b;">★ 觸發太極合擊！</strong>' : ''}`,
      confirmTxt: '✦ 確認施放'
    };
  }

  if (mode === 'ult') {
    const sk = DATA_SKILLS[u.ultId];
    const cleanUlt = sk.desc.replace(/^【戰意[^】]+】\s*/, '').replace('★', '<br><strong style="color:#ffd98a;">★</strong>');
    return {
      title: `🔥 大絕【${sk.name}】`,
      metrics: `${cleanUlt}${willTaiji ? '<br><strong style="color:#ecd29b;">★ 觸發太極合擊！</strong>' : ''}`,
      confirmTxt: '🔥 確認爆發大絕'
    };
  }

  if (mode === 'combo' && activeComboDef) {
    return {
      title: `★ 合體奧義【${activeComboDef.name}】`,
      metrics: activeComboDef.desc,
      confirmTxt: '★ 確認發動奧義'
    };
  }

  return { title: '確認行動', metrics: '', confirmTxt: '確認' };
}

function renderPreviewBanner() {
  const bar = document.getElementById('previewBanner');
  if (!bar) return;
  if (!pendingAction || gameState !== STATE.PLAYER_TURN) {
    bar.classList.remove('show');
    bar.innerHTML = '';
    return;
  }
  const u = getUnitById(pendingAction.unitId);
  if (!u) { bar.classList.remove('show'); return; }
  const info = computePreviewInfo(u, pendingAction.mode, pendingAction.r, pendingAction.c);
  bar.innerHTML = `
    <div class="preview-main-row"><span>${info.title}</span><span style="font-size:0.68rem; color:#8ec9c2;">再次點擊目標亦可出手</span></div>
    <div class="preview-metrics">${info.metrics}</div>
    <div class="preview-actions">
      <button class="btn sm" onclick="cancelPendingAction()">取消</button>
      <button class="btn sm primary" onclick="confirmPendingAction()">${info.confirmTxt}</button>
    </div>`;
  bar.classList.add('show');
}

// 視野外敵軍邊緣預警
const threatNodePool = new Map();
function clearThreatPool() {
  threatNodePool.forEach(el => el.remove());
  threatNodePool.clear();
}
function renderThreatIndicators() {
  const layer = cachedThreatLayer || (cachedThreatLayer = document.getElementById('threatLayer'));
  if (!layer) return;
  if (currentScene !== 'battle' || camZoomMode === 'overview') {
    threatNodePool.forEach(el => { if (el.style.display !== 'none') el.style.display = 'none'; });
    return;
  }

  const { w, h } = getViewportSize();
  const centerR = (h / 2 - camY) / (TILE_PX * camScale) - 0.5;
  const centerC = (w / 2 - camX) / (TILE_PX * camScale) - 0.5;
  const activeIds = new Set();

  for (let i = 0; i < units.length; i++) {
    const e = units[i];
    if (isMyFriendlyUnit(e) || e.hp <= 0) continue;
    activeIds.add(e.id);
    const evp = toViewPos(e.r, e.c);
    const sx = camX + (evp.c + 0.5) * TILE_PX * camScale;
    const sy = camY + (evp.r + 0.5) * TILE_PX * camScale;
    let el = threatNodePool.get(e.id);

    if (sx >= 14 && sx <= w - 14 && sy >= 14 && sy <= h - 14) {
      if (el && el.style.display !== 'none') el.style.display = 'none';
      continue;
    }

    if (!el) {
      el = document.createElement('button');
      el.className = 'threat-pill';
      el.onclick = ev => {
        ev.stopPropagation();
        const cur = getUnitById(e.id);
        if (cur) focusCameraOn(cur.r, cur.c);
      };
      layer.appendChild(el);
      threatNodePool.set(e.id, el);
    }

    const dx = sx - w / 2, dy = sy - h / 2;
    let arrow = '▲';
    if (Math.abs(dx) > Math.abs(dy)) arrow = dx < 0 ? '◀' : '▶';
    else arrow = dy < 0 ? '▲' : '▼';

    const dist = Math.max(1, Math.round(Math.hypot(evp.r - centerR, evp.c - centerC)));
    const px = Math.max(36, Math.min(w - 36, sx));
    const py = Math.max(20, Math.min(h - 20, sy));
    const txt = `${e.char} ${arrow}${dist}格`;

    if (el.textContent !== txt) el.textContent = txt;
    if (el.style.display === 'none') el.style.display = '';
    el.style.transform = `translate3d(${px.toFixed(0)}px, ${py.toFixed(0)}px, 0) translate(-50%, -50%)`;
  }

  for (const [id, el] of threatNodePool.entries()) {
    if (!activeIds.has(id)) { el.remove(); threatNodePool.delete(id); }
  }
}

function spawnFloatText(r, c, text, type = 'dmg') {
  const fx = document.getElementById('fxLayer'), el = document.createElement('div');
  const vp = toViewPos(r, c);
  el.className = `float-text ${type}`; el.textContent = text;
  el.style.left = `${vp.c * TILE_PX + TILE_PX / 2}px`; el.style.top = `${vp.r * TILE_PX + 16}px`;
  fx.appendChild(el); setTimeout(() => el.remove(), type === 'taiji' ? 1350 : 950);
}
function addLog(msg, cls = '') {
  const box = document.getElementById('logBox'), div = document.createElement('div');
  div.className = `log-entry ${cls}`; div.textContent = msg;
  box.appendChild(div); box.scrollTop = box.scrollHeight;
}


