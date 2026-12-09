// 《論語戰棋・墨韻》v3.5.2 — battle_core.js（核心戰鬥狀態、尋路射程、招式執行、傷害結算與切卦）

const STATE = { PLAYER_TURN: 'PLAYER_TURN', ANIMATION_BUSY: 'ANIMATION_BUSY', ENEMY_TURN: 'ENEMY_TURN', TURN_END_CHECK: 'TURN_END_CHECK', GAME_OVER: 'GAME_OVER' };
const PVP_WIN_SCORE = 15;
const PVP_BASE_ROUND_CAP = 3;
function getPvpRoundCap(roundNum = turnNumber) {
  return PVP_BASE_ROUND_CAP + Math.max(0, (roundNum || 1) - 1);
}
function getPvpRoundEarned(team, roundNum = turnNumber) {
  ensurePvpScoreLedger();
  if (!pvpState.scoreRoundTotal) pvpState.scoreRoundTotal = { player: {}, enemy: {} };
  return (pvpState.scoreRoundTotal[team] && pvpState.scoreRoundTotal[team][roundNum]) || 0;
}
function addPvpRoundEarned(team, pts, roundNum = turnNumber) {
  ensurePvpScoreLedger();
  if (!pvpState.scoreRoundTotal) pvpState.scoreRoundTotal = { player: {}, enemy: {} };
  if (!pvpState.scoreRoundTotal[team]) pvpState.scoreRoundTotal[team] = {};
  pvpState.scoreRoundTotal[team][roundNum] = (pvpState.scoreRoundTotal[team][roundNum] || 0) + pts;
}
let lastBattleTicker = { tag: '戰報', text: '開局就緒・狀態與反傷即時播報', pts: '', kind: '' };
function setBattleTicker(tag, text, pts = '', kind = '') {
  lastBattleTicker = { tag, text, pts, kind };
  const strip = document.getElementById('battleTickerStrip');
  const tEl = document.getElementById('tickerTag');
  const mEl = document.getElementById('tickerText');
  const pEl = document.getElementById('tickerPts');
  if (!tEl || !mEl || !pEl) return;
  tEl.textContent = tag;
  tEl.className = 'ticker-tag' + (kind ? ` ${kind}` : '');
  mEl.textContent = text;
  pEl.textContent = pts || '';
  if (strip) {
    strip.classList.remove('ticker-flash');
    void strip.offsetWidth;
    strip.classList.add('ticker-flash');
  }
}
function ensurePvpScoreLedger() {
  if (!pvpState.scoreRoundCap) pvpState.scoreRoundCap = { player: {}, enemy: {} };
  if (!pvpState.scoreBreakdown) {
    pvpState.scoreBreakdown = {
      player: { altar: 0, kill: 0, crit: 0, dodge: 0, hexShift: 0, taijiCombo: 0, status: 0, guard: 0, shieldReflect: 0, lowHpTank: 0, adversity: 0, beast: 0 },
      enemy:  { altar: 0, kill: 0, crit: 0, dodge: 0, hexShift: 0, taijiCombo: 0, status: 0, guard: 0, shieldReflect: 0, lowHpTank: 0, adversity: 0, beast: 0 }
    };
  }
}
function resetPvpScoreLedger() {
  pvpState.scoreRoundCap = { player: {}, enemy: {} };
  pvpState.scoreBreakdown = {
    player: { altar: 0, kill: 0, crit: 0, dodge: 0, hexShift: 0, taijiCombo: 0, status: 0, guard: 0, shieldReflect: 0, lowHpTank: 0, adversity: 0, beast: 0 },
    enemy:  { altar: 0, kill: 0, crit: 0, dodge: 0, hexShift: 0, taijiCombo: 0, status: 0, guard: 0, shieldReflect: 0, lowHpTank: 0, adversity: 0, beast: 0 }
  };
}
function awardPvpCappedScore(team, catKey, label, pts = 1, r = null, c = null) {
  if (!isPvpBattle() || gameState === STATE.GAME_OVER) return 0;
  if (team !== 'player' && team !== 'enemy') return 0;
  ensurePvpScoreLedger();
  const capKey = `${turnNumber}_${catKey}`;
  if (pvpState.scoreRoundCap[team][capKey]) return 0;
  const rCap = getPvpRoundCap(turnNumber);
  if (getPvpRoundEarned(team, turnNumber) + pts > rCap) return 0;
  pvpState.scoreRoundCap[team][capKey] = true;
  addPvpRoundEarned(team, pts, turnNumber);
  pvpState.scores[team] = (pvpState.scores[team] || 0) + pts;
  pvpState.scoreBreakdown[team][catKey] = (pvpState.scoreBreakdown[team][catKey] || 0) + pts;
  if (typeof r === 'number' && typeof c === 'number') {
    spawnFloatText(r, c, `+${pts}分(${label})`, 'taiji');
  }
  addLog(`🏅 【${getPvpTeamLabel(team)}】${label} +${pts} 分（目前 ${pvpState.scores[team]}/${PVP_WIN_SCORE} 分）`, 'taiji');
  const rEarned = getPvpRoundEarned(team, turnNumber);
  if (catKey !== 'shieldReflect') {
    setBattleTicker(
      '得分',
      `${getPvpTeamLabel(team)}觸發【${label}】（本大回合 ${rEarned}/${rCap}，單項限1分）`,
      `+${pts}分`,
      'score'
    );
  }
  if (typeof renderBattleTop === 'function') renderBattleTop();
  return pts;
}
function awardPvpBeastScore(team, beastKind, label, pts, r = null, c = null) {
  if (!isPvpBattle() || gameState === STATE.GAME_OVER) return 0;
  if (team !== 'player' && team !== 'enemy') return 0;
  ensurePvpScoreLedger();
  const rCapBeast = getPvpRoundCap(turnNumber);
  if (getPvpRoundEarned(team, turnNumber) + pts > rCapBeast) {
    setBattleTicker('靈獸', `${getPvpTeamLabel(team)}${label}尾刀，但本大回合已達 ${rCapBeast} 分上限未額外加分`, '已封頂', 'score');
    return 0;
  }
  addPvpRoundEarned(team, pts, turnNumber);
  pvpState.scores[team] = (pvpState.scores[team] || 0) + pts;
  pvpState.scoreBreakdown[team].beast = (pvpState.scoreBreakdown[team].beast || 0) + pts;
  if (typeof r === 'number' && typeof c === 'number') {
    spawnFloatText(r, c, `+${pts}分(${label})`, 'taiji');
  }
  addLog(`🦄 【${getPvpTeamLabel(team)}】${label} +${pts} 分（目前 ${pvpState.scores[team]}/${PVP_WIN_SCORE} 分）`, 'taiji');
  setBattleTicker(
    '靈獸',
    `${getPvpTeamLabel(team)}尾刀【${label}】（本大回合 ${getPvpRoundEarned(team, turnNumber)}/${rCapBeast}）`,
    `+${pts}分`,
    'score'
  );
  if (typeof renderBattleTop === 'function') renderBattleTop();
  return pts;
}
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

function getTeamCommander(team) {
  return isPvpBattle() ? (pvpState.commanders?.[team] || null) : null;
}
function getTeamCmdCritBonus(team) {
  if (!isPvpBattle()) return 0;
  const cmd = getTeamCommander(team);
  if (cmd === 'p_gong') return 0.10;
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
  awardPvpCappedScore(fallen.team, 'adversity', '遺志傳承', 1, survivors[0].r, survivors[0].c);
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
function applyDefBreak(target, rawTurns = 2) {
  if (!target || target.hp <= 0 || rawTurns <= 0) return false;
  if (target.shield > 0 && hasJade(target, 'jade_houde')) {
    spawnFloatText(target.r, target.c, '厚德免破防！', 'taiji');
    return false;
  }
  const adj = getBoniuAdjustedDebuffTurns(target, rawTurns);
  target.defBreakTurns = Math.max(target.defBreakTurns || 0, adj);
  return true;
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

function isHexDestinyLocked() {
  return Boolean(isPvpBattle() && (pvpState.hexLockRounds || 0) > 0);
}

function applyHexDestinyLock(team) {
  if (!isPvpBattle()) return;
  const oppT = (team === 'player') ? 'enemy' : 'player';
  const oppHasReady = (typeof getTeamActionableUnits === 'function') ? getTeamActionableUnits(oppT).length > 0 : true;
  // 若對手本大回合已無可動單位，鎖定順延涵蓋整個下一大回合，確保對手完整受鎖 1 輪
  pvpState.hexLockRounds = oppHasReady ? 1 : 2;
  pvpState.hexLockByTeam = team;
}

function triggerHeroNatalHexShift(u, reasonLabel = '逆命易卦') {
  if (!u || u.hp <= 0 || u.natalHexShiftUsed || !u.trigram || awaitingOpeningDivination) return false;
  if (isHexDestinyLocked()) return false;
  if (isPvpBattle()) {
    const cmdId = getTeamCommander(u.team);
    const cmdTri = cmdId ? DATA_UNITS[cmdId]?.trigram : null;
    if (getHeroKey(u) !== cmdId && u.trigram !== cmdTri) return false;
  }
  const targetIdx = DATA_HEXAGRAMS.findIndex(h => h.id === u.trigram);
  if (targetIdx < 0 || hexIndex === targetIdx) return false;
  u.natalHexShiftUsed = true;
  hexIndex = targetIdx;
  hexCountdown = 2;
  hexLockedByStage = false;
  applyHexDestinyLock(u.team);
  applyHexagramTerrain();
  AudioManager.play('ult');
  const hex = getHex();
  VfxEngine.spawnDomain(u.r, u.c, '#ecd29b', 2.8, true);
  spawnVfx(u.r, u.c, true, `${reasonLabel}・${hex.name}`);
  triggerCameraShake(5, 180);
  if (getHeroKey(u) === 'p_zhonggong') {
    u.shield = (u.shield || 0) + 45;
    spawnFloatText(u.r, u.c, '鎮嶽+45盾', 'heal');
  }
  applyKunPureHexEntryShields();
  spawnHexSealsForHex(hex.id, combatRandom);
  addLog(`⚡ 【逆命易卦】${u.name} 觸發【${reasonLabel}】，強行將天時改寫為本命【${hex.name}】並啟動【🔒天命鎖定 1 回合】！`, 'hex');
  awardPvpCappedScore(u.team, 'hexShift', '逆命易卦', 1, u.r, u.c);
  renderBattleTop();
  renderGrid();
  return true;
}

function triggerKanFormationBacklash(caster) {
  if (!caster || caster.hp <= 0 || caster.trigram !== 'kan' || caster.kanCleanseBurstUsed) return;
  const stacks = getFormationVal(caster.team, 'kan', 2, 3);
  if (stacks <= 0) return;
  caster.kanCleanseBurstUsed = true;
  const foes = units.filter(e => e.team !== caster.team && e.hp > 0 && manhattan(caster.r, caster.c, e.r, e.c) <= 3);
  if (!foes.length) return;
  spawnFloatText(caster.r, caster.c, `💧坎陣反噬×${stacks}`, 'taiji');
  foes.forEach(e => {
    VfxEngine.spawnCurseChain(caster.r, caster.c, e.r, e.c, '#38bdf8');
    applyBleedStack(e, 3, stacks, caster, true);
  });
  addLog(`💧 【坎陣・玄水轉厄】${caster.name} 淨化／轉厄反彈，對 3 格內 ${foes.length} 名敵軍施加 ${stacks} 層內傷！`, 'taiji');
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
    for (const dk of debKeys) { if ((u[dk] || 0) > 0) { clearSingleDebuffKey(u, dk, true); cleansed = true; break; } }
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
const MAX_BLEED_STACKS = 5;
const MAX_DOT_BURST_PER_ROUND = 3;

function triggerDotCleanseBacklash(u, kind, stacks) {
  if (!u || u.hp <= 0 || stacks <= 0) return 0;
  const pct = (kind === 'burn') ? 0.04 : 0.03;
  const minPerStack = (kind === 'burn') ? 6 : 5;
  let mult = 1.0;
  if (kind === 'burn' && getUnitHexKey(u) === 'li_kan') mult *= 0.5;
  if (u.invincibleTurns > 0) mult *= 0.5;
  const rawDmg = Math.max(1, Math.round(Math.max(minPerStack * stacks, Math.round(u.maxHp * pct * stacks)) * mult));
  const real = Math.max(0, Math.min(u.hp - 1, rawDmg));
  if (real > 0) {
    u.hp -= real;
    const lbl = (kind === 'burn') ? `🔥餘燼-${real}` : `🩸餘痛-${real}`;
    spawnFloatText(u.r, u.c, lbl, 'dmg');
    VfxEngine.spawnHitSparks(u.r, u.c, false);
    addLog(`${kind === 'burn' ? '🔥' : '🩸'} ${u.name} 強行淨化 ${stacks} 層${kind === 'burn' ? '灼燒' : '內傷'}，承受 ${real} 點穿盾${kind === 'burn' ? '餘燼' : '餘痛'}反噬！`, 'enemy');
  }
  return real;
}

function clearSingleDebuffKey(u, dk, triggerBacklash = true) {
  if (!u || !dk || (u[dk] || 0) <= 0) return false;
  if (dk === 'burnTurns') {
    const st = Math.max(1, u.burnStacks || 1);
    u.burnTurns = 0; u.burnStacks = 0;
    if (triggerBacklash) triggerDotCleanseBacklash(u, 'burn', st);
  } else if (dk === 'internalBleedTurns') {
    const st = Math.max(1, u.bleedStacks || 1);
    u.internalBleedTurns = 0; u.bleedStacks = 0;
    if (triggerBacklash) triggerDotCleanseBacklash(u, 'bleed', st);
  } else {
    u[dk] = 0;
  }
  return true;
}

async function applyBurnStack(target, turns = 2, stacks = 1, sourceAttacker = null, allowBurst = true) {
  if (!target || target.hp <= 0 || stacks <= 0) return;
  const cur = (target.burnTurns > 0) ? Math.max(1, target.burnStacks || 1) : 0;
  const rawNext = cur + stacks;
  const overflow = Math.max(0, rawNext - MAX_BURN_STACKS);
  target.burnStacks = Math.min(MAX_BURN_STACKS, rawNext);
  target.burnTurns = Math.max(target.burnTurns || 0, turns);
  if (overflow > 0 && allowBurst) {
    const isLiKan = (getUnitHexKey(target) === 'li_kan');
    let triggered = 0;
    for (let k = 0; k < overflow; k++) {
      if (target.hp <= 0 || (target.dotBurstCountThisRound || 0) >= MAX_DOT_BURST_PER_ROUND) break;
      target.dotBurstCountThisRound = (target.dotBurstCountThisRound || 0) + 1;
      triggered++;
      const oppBurnTeam = (sourceAttacker && sourceAttacker.team) ? sourceAttacker.team : (target.team === 'player' ? 'enemy' : 'player');
      const tsBurstMult = (isPvpBattle() && getTeamCommander(oppBurnTeam) === 'p_taishan') ? 1.25 : 1.0;
      const baseBurst = Math.max(18, Math.round(target.maxHp * 0.10 * tsBurstMult));
      const burstDmg = isLiKan ? Math.max(1, Math.round(baseBurst * 0.5)) : baseBurst;
      spawnFloatText(target.r, target.c, isLiKan ? `🔥未濟減半爆燃-${burstDmg}` : `🔥滿層爆燃-${burstDmg}`, 'crit');
      VfxEngine.spawnRipple(target.r, target.c, '#f07167', 2, false);
      target._isBurnHit = true;
      await applyDamage(target, burstDmg, false, true, sourceAttacker);
      target._isBurnHit = false;
    }
    if (triggered > 0) addLog(`🔥 【滿層爆燃】${target.name} 灼燒溢出引爆 ${triggered} 次穿盾純真傷！`, 'taiji');
    else spawnFloatText(target.r, target.c, `🔥灼燒×${target.burnStacks}`, 'info');
  } else {
    spawnFloatText(target.r, target.c, target.burnStacks > 1 ? `🔥灼燒×${target.burnStacks}` : '🔥灼燒', 'info');
  }
}

async function applyBleedStack(target, turns = 3, stacks = 1, sourceAttacker = null, allowBurst = true) {
  if (!target || target.hp <= 0 || stacks <= 0) return;
  const cur = (target.internalBleedTurns > 0) ? Math.max(1, target.bleedStacks || 1) : 0;
  const rawNext = cur + stacks;
  const overflow = Math.max(0, rawNext - MAX_BLEED_STACKS);
  target.bleedStacks = Math.min(MAX_BLEED_STACKS, rawNext);
  target.internalBleedTurns = Math.max(target.internalBleedTurns || 0, turns);
  if (overflow > 0 && allowBurst) {
    let triggered = 0;
    for (let k = 0; k < overflow; k++) {
      if (target.hp <= 0 || (target.dotBurstCountThisRound || 0) >= MAX_DOT_BURST_PER_ROUND) break;
      target.dotBurstCountThisRound = (target.dotBurstCountThisRound || 0) + 1;
      triggered++;
      const burstDmg = Math.max(14, Math.round(target.maxHp * 0.08));
      spawnFloatText(target.r, target.c, `🩸滿層內爆-${burstDmg}`, 'crit');
      VfxEngine.spawnRipple(target.r, target.c, '#c83e37', 2, false);
      target._isBleedHit = true;
      await applyDamage(target, burstDmg, false, true, sourceAttacker);
      target._isBleedHit = false;
    }
    if (triggered > 0) addLog(`🩸 【滿層內爆】${target.name} 內傷溢出引爆 ${triggered} 次穿盾純真傷！`, 'taiji');
    else spawnFloatText(target.r, target.c, `🩸內傷×${target.bleedStacks}`, 'info');
  } else {
    spawnFloatText(target.r, target.c, target.bleedStacks > 1 ? `🩸內傷×${target.bleedStacks}` : '🩸內傷', 'info');
  }
}


function getEffectiveTurnLimit(st = activeStage) {
  if (!st || !st.primaryGoal || st.primaryGoal.type !== 'turn_limit') return null;
  return st.primaryGoal.maxTurns + battleTurnLimitBonus;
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
    ensurePvpScoreLedger();
    const p1A = units.filter(u => u.team === 'player' && u.hp > 0 && !u.isTower && !u.isSummon && PVP_ALTAR_SET.has(keyOf(u.r, u.c))).length;
    const p2A = units.filter(u => u.team === 'enemy' && u.hp > 0 && !u.isTower && !u.isSummon && PVP_ALTAR_SET.has(keyOf(u.r, u.c))).length;
    const b1 = pvpState.scoreBreakdown.player;
    const b2 = pvpState.scoreBreakdown.enemy;
    const fmtBd = (b) => `壇${b.altar||0}·擊${b.kill||0}·暴${b.crit||0}·閃${b.dodge||0}·卦${b.hexShift||0}·合${b.taijiCombo||0}·狀${b.status||0}·擋${b.guard||0}·盾反${b.shieldReflect||0}·扛${b.lowHpTank||0}·逆${b.adversity||0}·獸${b.beast||0}`;
    showInkDialog({
      seal: '武',
      sealTone: 'info',
      title: '⚔ 杏壇演武・15分制戰術積分',
      bodyHtml: `
        <div style="background:#141311; border:1px solid #6e5938; border-radius:6px; padding:8px 10px; margin-bottom:6px;">
          <div style="color:#ecd29b; font-weight:900;">① 15 分制積分與杏壇（T2 起計分・先滿 ${PVP_WIN_SCORE} 分或全滅勝）</div>
          <div><strong>第 1 大回合為佈陣期不計杏壇分</strong>；自第 2 大回合起，杏壇人多者 <strong>+1 分</strong>，<strong>平手雙方各 +1 分</strong>。</div>
          <div style="margin-top:4px; color:#8ec9c2;">目前比數：<strong>甲方 ${pvpState.scores.player}/${PVP_WIN_SCORE} ： ${pvpState.scores.enemy}/${PVP_WIN_SCORE} 乙方</strong>（壇內 甲${p1A}:乙${p2A}）</div>
          <div style="margin-top:3px; font-size:0.68rem; color:#cfc7b8;">甲明細：${fmtBd(b1)}<br>乙明細：${fmtBd(b2)}</div>
        </div>
        <div style="background:#141311; border:1px solid #4b5563; border-radius:6px; padding:8px 10px; margin-bottom:6px; font-size:0.73rem; line-height:1.5;">
          <div style="color:#eae3d5; font-weight:900;">② 各項加分清單（除靈獸外，全隊每項每大回合上限 +1 分）</div>
          <div>• <strong>杏壇佔領(T2起)</strong>：人多 +1 分、<strong>平手各 +1 分</strong>｜<strong>擊破敵將</strong> +1 分｜<strong>打出暴擊</strong> +1 分｜<strong>成功閃避</strong> +1 分</div>
          <div>• <strong>燃血/逆命易卦</strong> +1 分｜<strong>太極/合體</strong> +1 分｜<strong>對敵上任何狀態</strong> +1 分｜<strong>擋刀/分傷</strong> +1 分</div>
          <div>• <strong>護盾吸收/反傷</strong> +1 分｜<strong>殘血(&lt;50%)扛線</strong> +1 分｜<strong>帶狀態反打/遺志/孤軍</strong> +1 分</div>
          <div>• <strong>尾刀靈獸</strong>：靈龜 +1 分、白虎 +1 分、麒麟 +2 分</div>
        </div>
        <div style="background:#181410; border:1px solid #8c6d3b; border-radius:6px; padding:8px 10px; font-size:0.72rem;">
          <div style="color:#ecd29b; font-weight:900; margin-bottom:3px;">③ 雙方主帥光環</div>
          <div>🔵 甲方主帥【${DATA_UNITS[pvpState.commanders.player]?.name}・${DATA_COMMANDER_AURAS[pvpState.commanders.player]?.name}】：${DATA_COMMANDER_AURAS[pvpState.commanders.player]?.desc}</div>
          <div style="margin-top:3px;">🔴 乙方主帥【${DATA_UNITS[pvpState.commanders.enemy]?.name}・${DATA_COMMANDER_AURAS[pvpState.commanders.enemy]?.name}】：${DATA_COMMANDER_AURAS[pvpState.commanders.enemy]?.desc}</div>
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
    if (u && u.team === getActiveControlTeam() && !u.acted && u.ap > 0) {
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
  u.moved = false; u.moveDistThisTurn = 0; u.pendingMoveDist = pendingMove.prevPendingMoveDist || 0; u.pendingMoveTiles = pendingMove.prevPendingMoveTiles || 0; u.ap = pendingMove.prevAp; pendingMove = null;
  pendingAction = null; showCmdPopover = false;
  selectedUnitId = u.id; actionMode = 'move'; targetableTiles.clear(); reachableTiles = computeReachable(u);
  AudioManager.play('undo'); spawnFloatText(u.r, u.c, '↩ 悔步歸位', 'info');
  addLog(`${u.name} 取消移動，退回原位。`, 'player');
  focusCameraOn(u.r, u.c);
  renderAll();
}


function hasActiveAffix() { return false; }

function retryActiveBattle() {
  if (activeStage) launchPvpStage(activeStage);
  else switchScene('map');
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
    internalBleedTurns: 0, bleedStacks: 0, dotBurstCountThisRound: 0, vulnerableTurns: 0, confusedTurns: 0, frozenTurns: 0,
    silenceTurns: 0, harshTaxTurns: 0, shakenTurns: 0, doubtTurns: 0, grievousTurns: 0, slowMoveTurns: 0, reflectTurns: 0, firstTurnGuardTurns: 0,
    atkDownTurns: 0, wuchengGuardTurns: 0, reviveGuardTurns: 0, motherShieldActive: false, haoranGuard: 0,
    unactedGuardUsed: false, guqiongUsedThisRound: false, guardCountThisRound: 0, boniuAbsorbUsedThisRound: false, minAuraUsed: false, natalHexShiftUsed: false, qianCritPenUsed: false, kanCleanseBurstUsed: false, huiCmdCdUsed: false, ranyouCmdQiUsed: false,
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
  const cmdT1Move = 0;
  const sealAtkM = 1 + (u.sealAtkPct || 0);
  const gongGoldAtkM = (cmdKey === 'p_gong') ? (1 + Math.min(3, Math.floor(getTeamGold(u.team) / 500)) * 0.06) : 1.0;
  const atk = Math.round(u.baseAtk * hex.atkMult * slotStatM * shashenAtkM * vengefulM * buffM * jadeM * bossM * lockM * yaM * frozenAtkM * doubtM * vigorAtkM * hastePenM * atkDownM * sealAtkM * gongGoldAtkM);
  const def = Math.round(u.baseDef * hex.defMult * slotStatM * fuqiuDefM * buffM * jadeM * defB * shakenM * fortM * armorZeroM * doubtM * vigorDefM * cmdDefM * altarZhongDefM);
  const zhenFormMove = (u.trigram === 'zhen') ? getFormationVal(u.team, 'zhen', 1, 2) : 0;
  let move = Math.max(1, u.baseMove + mMod + vigorMoveB + minxingBonus + cmdT1Move + zhenFormMove + (u.buffTurns > 0 ? 1 : 0) + (u.hasteBuffTurns > 0 ? 2 : 0) - (u.slowMoveTurns > 0 ? 1 : 0));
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
    return { id: 'combo_trio', name: '君子固窮', partners: [kong, lu, hui], needTarget: false, desc: '全軍血量百分比反轉＋金身減傷50%(2回合)＋鎖血2回合＋攻+60%（每場限1次）！' };
  if (!used.combo_kong_hui && getTeamBondLv(t, 'kong_hui') >= 2 && kong && hui && manhattan(kong.r, kong.c, hui.r, hui.c) === 1 && kong.qi >= reqM('p_kong','p_hui') && hui.qi >= reqM('p_kong','p_hui') && (hk === 'p_kong' || hk === 'p_hui'))
    return { id: 'combo_kong_hui', name: '吾與點也', partners: [kong, hui], needTarget: false, desc: '全軍滿血淨化、其餘友軍 +2 戰意＋全場聖光審判真傷（每場限1次）！' };
  if (!used.combo_kong_lu && getTeamBondLv(t, 'kong_lu') >= 2 && kong && lu && manhattan(kong.r, kong.c, lu.r, lu.c) === 1 && kong.qi >= reqM('p_kong','p_lu') && lu.qi >= reqM('p_kong','p_lu') && (hk === 'p_kong' || hk === 'p_lu'))
    return { id: 'combo_kong_lu', name: '死生有命', partners: [kong, lu], needTarget: true, desc: '雙人合攻 2.2× 穿防 50% 必暴斬首＋暈眩＋孔子瞬移（每場限1次）！' };
  if (!used.combo_gong_wo && getTeamBondLv(t, 'gong_wo') >= 2 && gong && wo && manhattan(gong.r, gong.c, wo.r, wo.c) <= 2 && gong.qi >= 4 && wo.qi >= 4 && (hk === 'p_gong' || hk === 'p_wo'))
    return { id: 'combo_gong_wo', name: '端木賜問', partners: [gong, wo], needTarget: true, desc: '扣除目標 50% 現血、戰意歸零＋懷疑人生 3 回合（每場限1次）！' };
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
      if (d >= minR && d <= s.range) { const occ = getUnitAt(r, c); if (occ && occ.team !== unit.team && (occ.stealthTurns || 0) <= 0) targets.add(keyOf(r, c)); }
    }
    return applyPvpTauntFilter(unit, targets);
  }
  const foeT = getFoeTeam(unit), allyT = getAllyTeam(unit);
  if (mode === 'combo') {
    const cb = getAvailableCombo(unit); if (!cb) return targets;
    if (!cb.needTarget) targets.add(keyOf(unit.r, unit.c));
    else units.filter(e => e.team !== allyT && e.hp > 0 && (e.stealthTurns || 0) <= 0).forEach(e => targets.add(keyOf(e.r, e.c)));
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
      if (occ && occ.team !== unit.team && (occ.stealthTurns || 0) <= 0) targets.add(keyOf(nr, nc));
    }
  } else if (['heal_ap_aoe', 'link_guard', 'mother_shield'].includes(sk.type)) {
    const soloMin = (sk.type === 'link_guard' && isSoloHeroOnTeam(unit));
    units.filter(a => a.team === allyT && a.hp > 0 && !a.isTower && (sk.type !== 'link_guard' || soloMin || a.id !== unit.id) && manhattan(unit.r, unit.c, a.r, a.c) <= sk.range + rBonus)
      .forEach(a => targets.add(keyOf(a.r, a.c)));
  } else if (sk.type === 'bribe') {
    if (isPvpBattle()) {
      units.filter(e => e.team !== allyT && e.hp > 0 && (e.stealthTurns || 0) <= 0 && manhattan(unit.r, unit.c, e.r, e.c) <= sk.range + rBonus)
        .forEach(e => targets.add(keyOf(e.r, e.c)));
    } else {
      const bribeCap = (unit.equip && unit.equip.weapon === 'ex_gong') ? 0.55 : 0.4;
      units.filter(e => e.team === foeT && e.hp > 0 && e.enemyType !== 'boss' && (e.hp / e.maxHp) <= bribeCap && manhattan(unit.r, unit.c, e.r, e.c) <= sk.range + rBonus)
        .forEach(e => targets.add(keyOf(e.r, e.c)));
    }
  } else if (['sleep', 'infight', 'mark_vuln', 'stealth_charm', 'three_tigers', 'agu_five_hits'].includes(sk.type)) {
    const minSkillR = (isPvpBattle() && sk.type === 'mark_vuln') ? 2 : 1;
    units.filter(e => e.team !== unit.team && e.hp > 0 && (e.stealthTurns || 0) <= 0 && manhattan(unit.r, unit.c, e.r, e.c) >= minSkillR && manhattan(unit.r, unit.c, e.r, e.c) <= sk.range + rBonus)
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
  if (!u || getHeroKey(u) !== 'p_kong' || u.team !== getActiveControlTeam() || isHexDestinyLocked()) return false;
  return Boolean(getTeamHexFlipRemaining(u.team) > 0 && !isTeamHexFlipUsed(u.team) && (u.qi || 0) >= 2 && !u.stunned && u.sleepTurns <= 0 && u.silenceTurns <= 0 && u.doubtTurns <= 0);
}
function canGongHexFlip(u) {
  if (!isPvpBattle() || !u || getHeroKey(u) !== 'p_gong' || u.team !== getActiveControlTeam() || isHexDestinyLocked()) return false;
  return Boolean((pvpState.gongHexFlipRemaining?.[u.team] || 0) > 0 && !isTeamHexFlipUsed(u.team) && getTeamGold(u.team) >= 300 && !u.stunned && u.sleepTurns <= 0 && u.silenceTurns <= 0 && u.doubtTurns <= 0);
}
function canBloodHexFlip(u) {
  if (!isPvpBattle() || !u || u.hp <= 1 || u.isTower || u.isSummon || u.isNeutral || u.team !== getActiveControlTeam() || awaitingOpeningDivination || isHexDestinyLocked()) return false;
  if (getTeamCommander(u.team) !== getHeroKey(u)) return false;
  if ((pvpState.bloodHexFlipRemaining?.[u.team] || 0) <= 0 || isTeamHexFlipUsed(u.team)) return false;
  if (!PVP_ALTAR_SET.has(keyOf(u.r, u.c))) return false;
  if (!u.trigram || getHex().id === u.trigram) return false;
  return Boolean(!u.stunned && u.sleepTurns <= 0 && u.silenceTurns <= 0 && u.doubtTurns <= 0);
}

function openInPlaceCmdMenu() {
  const u = getUnitById(selectedUnitId);
  if (!u || u.team !== getActiveControlTeam() || (u.ap <= 0 && !canKongHexFlip(u) && !canGongHexFlip(u) && !canBloodHexFlip(u))) return;
  actionMode = 'move';
  pendingAction = null;
  targetableTiles.clear();
  showCmdPopover = true;
  if (isTileNearEdge(u.r, u.c)) focusCameraOn(u.r, u.c);
  renderAll();
}

function closeCmdPopoverToMove() {
  if (gameState !== STATE.PLAYER_TURN) return;
  showCmdPopover = false;
  pendingAction = null;
  actionMode = 'move';
  targetableTiles.clear();
  const u = getUnitById(selectedUnitId);
  if (u && u.team === getActiveControlTeam() && !u.acted && u.ap > 0 && !u.moved) {
    reachableTiles = computeReachable(u);
  }
  AudioManager.play('undo');
  renderAll();
}

function stepBackBattleUi() {
  if (gameState !== STATE.PLAYER_TURN || !isMyOnlineTurn()) return;
  if (pendingAction) {
    cancelPendingAction();
    return;
  }
  if (actionMode !== 'move') {
    actionMode = 'move';
    targetableTiles.clear();
    const u = getUnitById(selectedUnitId);
    if (u && u.team === getActiveControlTeam() && !u.acted && u.ap > 0) {
      if (u.moved) { showCmdPopover = true; }
      else { reachableTiles = computeReachable(u); showCmdPopover = true; }
    }
    AudioManager.play('undo');
    renderAll();
    return;
  }
  if (pendingMove) {
    undoPendingMove();
    return;
  }
  if (showCmdPopover) {
    closeCmdPopoverToMove();
  }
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
    if (clicked.team === getActiveControlTeam() && !clicked.stunned && clicked.sleepTurns <= 0 && (clicked.ap > 0 || clicked.postMoveOnly || canKongHexFlip(clicked) || canGongHexFlip(clicked) || canBloodHexFlip(clicked))) {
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

function doWait(forceAi = false) {
  if (!forceAi && gameState !== STATE.PLAYER_TURN) return;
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
  for (const dk of debKeys) { if ((u[dk] || 0) > 0) { clearSingleDebuffKey(u, dk, true); cleansed = true; break; } }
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
  if (isPvpBattle()) return advancePvpTurnAfterAction(u);
}

async function moveUnitSmooth(unit, path, isPlayer) {
  setState(STATE.ANIMATION_BUSY);
  showCmdPopover = false; pendingAction = null;
  if (isPlayer && !onlinePvp.isReplaying && !unit.postMoveOnly) pendingMove = { unitId: unit.id, origR: unit.r, origC: unit.c, origFacingLeft: unit.facingLeft, prevAp: unit.ap, prevPendingMoveDist: unit.pendingMoveDist || 0, prevPendingMoveTiles: unit.pendingMoveTiles || 0, path: path.map(p => ({ r: p.r, c: p.c })) };
  reachableTiles.clear(); targetableTiles.clear();
  renderGrid(); renderFloatingUi(); renderPreviewBanner();
  const STEP_DUR = 0.165;
  let stepsWalked = 0;
  if (path && path.length > 0) {
    if (path[0].c < unit.c) unit.facingLeft = true; else if (path[0].c > unit.c) unit.facingLeft = false;
    VfxEngine.spawnMovePathPreview(unit, path, isMyFriendlyUnit(unit), 0, STEP_DUR);
    const startVp = toViewPos(unit.r, unit.c);
    const pts = [{ r: unit.r, c: unit.c, x: startVp.c * TILE_PX, y: startVp.r * TILE_PX }];
    for (let i = 0; i < path.length; i++) {
      const vp = toViewPos(path[i].r, path[i].c);
      pts.push({ r: path[i].r, c: path[i].c, x: vp.c * TILE_PX, y: vp.r * TILE_PX });
    }
    unit.visX = pts[0].x;
    unit.visY = pts[0].y;
    unit.animState = 'walk';
    unit.animFrame = 0;
    unit.animTimer = 0;
    AudioManager.play('move');
    await new Promise(resolve => {
      let settled = false;
      const finishGlide = () => {
        if (settled) return;
        settled = true;
        const lastPt = pts[pts.length - 1];
        unit.r = lastPt.r; unit.c = lastPt.c;
        unit.visX = lastPt.x; unit.visY = lastPt.y;
        unit._glide = null;
        syncUnitDomPos(unit, unit.visX, unit.visY, false);
        resolve();
      };
      unit._glide = { points: pts, stepDur: STEP_DUR, elapsed: 0, lastSegIdx: 0, onDone: finishGlide };
      setTimeout(finishGlide, Math.round(path.length * STEP_DUR * 1000) + 450);
    });
    stepsWalked = path.length;
  }
  VfxEngine.clearMovePathPreview();
  unit.animState = 'idle'; unit.animFrame = 0; updateUnitVisualFrame(unit);
  renderUnits();
  if (stepsWalked > 0) {
    addPendingMoveSteps(unit, stepsWalked);
  }
  if (stepsWalked > 0 && unit.hp > 0) {
    if (tryPickupHexSealAt(unit, unit.r, unit.c, isPlayer && !unit.postMoveOnly)) {
      renderUnits();
    }
  }
  if (!isPlayer) {
    unit.moved = true;
    unit.moveDistThisTurn = (unit.moveDistThisTurn || 0) + stepsWalked;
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
    if (onlinePvp.isReplaying) {
      if (unit.postMoveOnly) {
        unit.postMoveOnly = false;
        if (isPvpBattle()) { await advancePvpTurnAfterAction(unit); return; }
      }
      return;
    }
    if (unit.postMoveOnly) {
      // 打帶跑純撤退位移完成
      unit.postMoveOnly = false;
      pendingMove = null;
      showCmdPopover = false;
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
function clearUnitDebuffs(u, skipDotBacklash = false) {
  const beforeCnt = countUnitDebuffs(u) + (u.atkDownTurns > 0 ? 1 : 0);
  const prevBurn = (u.burnTurns > 0) ? Math.max(1, u.burnStacks || 1) : 0;
  const prevBleed = (u.internalBleedTurns > 0) ? Math.max(1, u.bleedStacks || 1) : 0;
  u.stunned = false; u.delayedStun = false; u.sleepTurns = 0; u.defBreakTurns = 0; u.burnTurns = 0; u.burnStacks = 0;
  u.internalBleedTurns = 0; u.bleedStacks = 0; u.vulnerableTurns = 0; u.confusedTurns = 0; u.frozenTurns = 0;
  u.silenceTurns = 0; u.shakenTurns = 0; u.doubtTurns = 0; u.grievousTurns = 0; u.atkDownTurns = 0;
  if (!skipDotBacklash && u.hp > 0) {
    if (prevBurn > 0) triggerDotCleanseBacklash(u, 'burn', prevBurn);
    if (prevBleed > 0) triggerDotCleanseBacklash(u, 'bleed', prevBleed);
  }
  if (beforeCnt > 0 && isPvpBattle() && getTeamCommander(u.team) === 'p_boniu' && !u.boniuCmdCleanseUsed) {
    u.boniuCmdCleanseUsed = true;
    gainMorale(u, 1, '克疾');
  }
  if (beforeCnt > 0 && isPvpBattle() && getTeamCommander(u.team) === 'p_hui' && !u.huiCmdCdUsed && (u.skillCd || 0) > 0) {
    u.huiCmdCdUsed = true;
    u.skillCd = Math.max(0, u.skillCd - 1);
    spawnFloatText(u.r, u.c, '簞瓢絕招CD-1', 'taiji');
  }
  if (beforeCnt > 0 && u.trigram === 'kan') triggerKanFormationBacklash(u);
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
    const syn = getActiveSynergies(defender.team);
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
      passiveNoteHtml = `<div class="counter-passive-note">★ 【結纓而死】生效中：受擊後將額外多觸發 1 次 140% 狂暴反擊！</div>`;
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
        ${defender.hp <= Math.round(estIncoming * (defender.invincibleTurns > 0 ? 0.5 : 1)) && defender.lockHpTurns <= 0 && !defender.fatalShield ? '｜<strong style="color:#ff4d4f;">⚠ 致命危險！</strong>' : ''}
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
  const hex = getHex(), syn = getActiveSynergies(defender.team), stats = getEffectiveStats(defender);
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
      let mult = sk.mult || 1.0;
      if (hasJade(defender, 'jade_budong')) mult *= 1.40;
      if (getUnitHexKey(defender) === 'gen_gen') mult *= 1.30;
      if (sk.type === 'yan_purify') mult *= getYanPurifyMult(attacker);
      if (sk.type === 'taishan_wail') {
        const stacks = (attacker.buffTurns > 0 ? 1 : 0) + (attacker.shield > 0 ? 1 : 0) + countUnitDebuffs(attacker);
        mult *= (1 + stacks * 0.20);
      }
      const minxingBonus = (hasJade(defender, 'jade_minxing') && (attacker.hp < attacker.maxHp || countUnitDebuffs(attacker) > 0)) ? 0.20 : 0;
      const qianFormCrit = getFormationVal(defender.team, 'qian', 0.15, 0.22);
      const critChance = hex.critRate + (defender.bonusCrit || 0) + (sk.extraCrit || 0) + (defender.hasteBuffTurns > 0 ? 0.2 : 0) + minxingBonus + getTeamCmdCritBonus(defender.team) + qianFormCrit;
      const forceCrit = Boolean((hasExclusiveActive(defender, 'ex_lu') && sk.type === 'pierce') || (hasExclusiveActive(defender, 'ex_zixia') && attacker.vulnerableTurns > 0) || (hasJade(defender, 'jade_buqi') && attacker.hp >= attacker.maxHp * 0.95));
      const isCrit = forceCrit || (combatRandom() < critChance);
      let dmg = calcDamage(stats.atk * mult * elemM, getEffectiveStats(attacker).def * (1 - pen), isCrit, attacker, defender);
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

      if (isPvpBattle() && sk.type === 'taishan_wail' && attacker.hp > 0 && (attacker.shield || 0) > 0) {
        const stolen = Math.min(25, attacker.shield);
        attacker.shield -= stolen;
        defender.shield = (defender.shield || 0) + stolen;
        spawnFloatText(defender.r, defender.c, `竊盾+${stolen}`, 'taiji');
      }
      if (sk.type === 'kong_adaptive' && attacker.hp > 0) {
        if (hasExclusiveActive(defender, 'ex_kong')) {
          applyDefBreak(attacker, 2); attacker.silenceTurns = 1;
          spawnFloatText(attacker.r, attacker.c, '承影・破防+沉默', 'taiji');
        } else if (attacker.enemyType === 'soldier') {
          if (applyDefBreak(attacker, 2)) spawnFloatText(attacker.r, attacker.c, '數・破防', 'info');
        } else {
          attacker.silenceTurns = 1; spawnFloatText(attacker.r, attacker.c, '禮・沉默', 'info');
        }
        drainEnemyShaQi(attacker, 15);
      }
      if (sk.type === 'hui_echo' && attacker.hp > 0 && countUnitDebuffs(attacker) > 0) {
        spawnFloatText(attacker.r, attacker.c, '聞一知十！', 'taiji');
        await applyDamage(attacker, Math.round(dmg * 0.8), false, false, defender);
      }
      if (sk.type === 'damage_gold') {
        const gAmt = hasExclusiveActive(defender, 'ex_gong') ? 150 : 120;
        addTeamGold(defender.team, gAmt); spawnFloatText(defender.r, defender.c, `+${gAmt}兩`, 'taiji');
      }
      if (sk.type === 'min_guard') { defender.defStanceTurns = 1; if (attacker.hp > 0) { attacker.atkDownTurns = Math.max(attacker.atkDownTurns || 0, 1); spawnFloatText(attacker.r, attacker.c, '降攻-20%', 'info'); } }
      if (sk.type === 'boniu_bleed' && attacker.hp > 0) { await applyBleedStack(attacker, 3, 1, defender); }
      if (sk.type === 'wo_confuse' && attacker.hp > 0) {
        if (combatRandom() < (hasExclusiveActive(defender, 'ex_wo') ? 0.70 : 0.60)) { attacker.confusedTurns = 1; spawnFloatText(attacker.r, attacker.c, '混亂！', 'info'); }
        loseMorale(attacker, 1, '利口挫銳');
      }
      if (sk.type === 'ziyou_song') {
        const nearAllies = units.filter(a => a.team === defender.team && a.hp > 0 && !a.isTower && manhattan(a.r, a.c, attacker.r, attacker.c) <= 2).sort((a, b) => (a.hp / a.maxHp) - (b.hp / b.maxHp));
        const targetsToHeal = hasExclusiveActive(defender, 'ex_ziyou') ? nearAllies : nearAllies.slice(0, 1);
        targetsToHeal.forEach(a => { const h = applyHealAmount(a, Math.round(Math.max(18, a.maxHp * 0.12) * hex.healMult)); spawnFloatText(a.r, a.c, `弦歌+${h}`, 'heal'); });
      }
      if (sk.type === 'nanzi_chime' && attacker.hp > 0) { if (applyDefBreak(attacker, 2)) spawnFloatText(attacker.r, attacker.c, '心神失守', 'info'); drainEnemyShaQi(attacker, 20); }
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
        units.filter(e => e.team !== defender.team && e.hp > 0 && manhattan(e.r, e.c, attacker.r, attacker.c) <= 1).forEach(v => { applyDefBreak(v, 2); });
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
      const xunRetortExtra = (defender.trigram === 'xun' && getFormationVal(defender.team, 'xun', 1, 1) > 0) ? 1 : 0;
      loseMorale(attacker, 1 + xunRetortExtra, xunRetortExtra ? '巽風反唇挫銳' : '反唇挫銳');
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
  const beastPts = (beast.neutralKind === 'qilin') ? 2 : 1;
  const beastLbl = (beast.neutralKind === 'qilin') ? '斬麒麟' : ((beast.neutralKind === 'tiger') ? '斬白虎' : '斬靈龜');
  awardPvpBeastScore(winT, beast.neutralKind, beastLbl, beastPts, beast.r, beast.c);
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
      spawnFloatText(a.r, a.c, '麒麟金身減傷50%+淨化！', 'taiji');
    });
    spawnVfx(beast.r, beast.c, true, '西狩獲麟・杏壇積分 +1！', 'domain', '#c792d4');
    addLog(`🦄 【${killer.name}】尾刀擊破【西狩麒麟】！直接獲得 +1 杏壇積分（${pvpState.scores[winT]}/3）且全軍淨化並獲 1 回合金身減傷 50%！`, 'ult');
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
      if (Math.random() < 0.5) { await applyBleedStack(playerUnit, 2, 1, enemy); }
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
  const wasStealthedBefore = (unit.stealthTurns || 0) > 0;
  const wasDebuffedBeforeAct = countUnitDebuffs(unit) > 0;
  const isLoneWolfNow = getLoneWolfTier(allyT).extraAp > 0 || getLoneWolfTier(allyT).behind >= 2;
  const _preFoeStatusMap = new Map();
  units.forEach(x => {
    if (x.hp > 0 && x.team !== allyT && !x.isNeutral) {
      _preFoeStatusMap.set(x.id, countUnitDebuffs(x) + (x.atkDownTurns > 0 ? 1 : 0) + (x.harshTaxTurns > 0 ? 1 : 0));
    }
  });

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
  if (mode === 'ult' || mode === 'combo') activeUltOrCombo = true;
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
      const qianFormCrit = getFormationVal(unit.team, 'qian', 0.15, 0.22);
      const critChance = hex.critRate + (unit.bonusCrit || 0) + (sk.extraCrit || 0) + (unit.hasteBuffTurns > 0 ? 0.2 : 0) + minxingCrit + cmdCrit + (unit.sealCritBonus || 0) + xunZhenCrit + qianFormCrit;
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
      if (isCrit && unit.trigram === 'zhen' && getFormationVal(unit.team, 'zhen', 1, 1) > 0) grantPostMove = true;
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
        } else if (unit.tplKey === 'chariot') {
          if (applyDefBreak(enemy, 1)) spawnFloatText(enemy.r, enemy.c, '戰車破防', 'info');
        } else if (hasExclusiveActive(unit, 'ex_kong')) {
          applyDefBreak(enemy, 2); enemy.silenceTurns = 1;
          spawnFloatText(enemy.r, enemy.c, '承影・破防+沉默', 'taiji');
        } else if (enemy.enemyType === 'soldier') { if (applyDefBreak(enemy, 2)) spawnFloatText(enemy.r, enemy.c, '數・破防', 'info'); }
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
      if (sk.type === 'boniu_bleed' && enemy.hp > 0) { await applyBleedStack(enemy, 3, 1, unit); }
      if (sk.type === 'zhong_still' && !unit.moved && enemy.hp > 0 && !isImmuneToKnockback(enemy)) {
        const kr = enemy.r + Math.sign(enemy.r - unit.r), kc = enemy.c + Math.sign(enemy.c - unit.c);
        if (kr >= 0 && kr < GRID_SIZE && kc >= 0 && kc < GRID_SIZE && grid[kr][kc] === 0 && !getUnitAt(kr, kc)) {
          enemy.r = kr; enemy.c = kc; renderUnits(); spawnFloatText(enemy.r, enemy.c, '擊退！', 'info');
        }
      }
      if (sk.type === 'hit_and_run') { grantPostMove = true; if (hasExclusiveActive(unit, 'ex_ranyou')) { unit.shield = (unit.shield || 0) + 25; spawnFloatText(unit.r, unit.c, '連弩盾+25', 'heal'); } }
      if (sk.type === 'wo_confuse' && enemy.hp > 0) { if (combatRandom() < (hasExclusiveActive(unit, 'ex_wo') ? 0.70 : 0.60)) { if (!kejiImm) { enemy.confusedTurns = 1; spawnFloatText(enemy.r, enemy.c, '混亂！', 'info'); } else { spawnFloatText(enemy.r, enemy.c, '克己免混亂！', 'info'); } } loseMorale(enemy, 1, '利口挫銳'); }
      if (sk.type === 'ziyou_song') {
        const nearAllies = units.filter(a => a.team === allyT && a.hp > 0 && !a.isTower && manhattan(a.r, a.c, enemy.r, enemy.c) <= 2).sort((a, b) => (a.hp / a.maxHp) - (b.hp / b.maxHp));
        const targetsToHeal = hasExclusiveActive(unit, 'ex_ziyou') ? nearAllies : nearAllies.slice(0, 1);
        targetsToHeal.forEach(a => { const h = applyHealAmount(a, Math.round(Math.max(18, a.maxHp * 0.12) * hex.healMult)); spawnFloatText(a.r, a.c, `弦歌+${h}`, 'heal'); });
      }
      if (sk.type === 'nanzi_chime' && enemy.hp > 0) { if (!kejiImm) { if (applyDefBreak(enemy, 2)) spawnFloatText(enemy.r, enemy.c, '心神失守', 'info'); } else { spawnFloatText(enemy.r, enemy.c, '克己免破防！', 'info'); } drainEnemyShaQi(enemy, 20); }
      enemy._kejiDefending = false;
      if (sk.type === 'yan_purify' && enemy.hp > 0 && isYanPurifyBoost(enemy)) { loseMorale(enemy, 1, '禮容挫銳'); }
      if (sk.type === 'agu_dodge') { unit.dodgeTurns = 1; spawnFloatText(unit.r, unit.c, '閃避+30%', 'info'); }

      addLog(`${unit.name}【${sk.name}】攻擊 ${enemy.name} 造成 ${dmg} 傷。`, 'player');
    });

    if (unit.equip.weapon === 'bamboo_slip') {
      units.filter(e => e.team !== allyT && e.hp > 0 && manhattan(e.r, e.c, enemy.r, enemy.c) <= 1).forEach(v => { if (applyDefBreak(v, 2)) spawnFloatText(v.r, v.c, '破防!', 'info'); });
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
        const csCrit = combatRandom() < (hex.critRate + 0.15 + getTeamCmdCritBonus(unit.team) + getFormationVal(unit.team, 'qian', 0.15, 0.22));
        const csTotal = calcDamage(stats.atk * sk.mult * hex.yangBoost, getEffectiveStats(e).def * 0.55, csCrit, e, unit);
        const csHit1 = Math.max(1, Math.floor(csTotal / 2));
        const csHit2 = Math.max(1, csTotal - csHit1);
        await applyDamage(e, csHit1, csCrit, false, unit);
        if (e.hp > 0 && unit.hp > 0) {
          await sleep(95);
          VfxEngine.spawnPierce(unit.r, unit.c, e.r, e.c, '#f0a45d');
          await applyDamage(e, csHit2, csCrit, false, unit);
        }
        if (e.hp > 0) {
          if (applyDefBreak(e, 2)) spawnFloatText(e.r, e.c, '暴虎破甲！', 'info');
        } else {
          grantPostMove = true;
        }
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
          if (hasExclusiveActive(unit, 'ex_wo')) applyDefBreak(t, 2);
          drainEnemyShaQi(t, 35);
          if (hasActiveAffix('stoic_wood')) spawnFloatText(t.r, t.c, '剛毅免疫！', 'info');
          else if (!tryBlockHardCC(t, '睡眠')) { t.sleepTurns = getBoniuAdjustedDebuffTurns(t, 2); spawnFloatText(t.r, t.c, `晝寢${t.sleepTurns}回合`, 'info'); if (unit.trigram === 'xun' && getFormationVal(unit.team, 'xun', 1, 1) > 0) loseMorale(t, 1, '巽風挫銳'); }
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
            if (a.internalBleedTurns > 0) { unit.internalBleedTurns = Math.max(unit.internalBleedTurns, a.internalBleedTurns); unit.bleedStacks = Math.min(MAX_BLEED_STACKS, (unit.bleedStacks || 0) + Math.max(1, a.bleedStacks || 1)); }
            clearUnitDebuffs(a, true);
            spawnFloatText(a.r, a.c, '淨化！', 'heal');
          }
        });
        if (absorbed > 0) {
          const heal = Math.min(unit.maxHp - unit.hp, Math.round(unit.maxHp * 0.15 * absorbed));
          unit.hp += heal;
          gainMorale(unit, 1);
          spawnFloatText(unit.r, unit.c, `吸${absorbed}疾 +${heal}/+1戰意`, 'heal');
          triggerKanFormationBacklash(unit);
        } else {
          unit.internalBleedTurns = Math.max(unit.internalBleedTurns || 0, 2); unit.bleedStacks = Math.min(MAX_BLEED_STACKS, (unit.bleedStacks || 0) + 1);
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
        const mvTotal = calcDamage(stats.atk * 1.35, getEffectiveStats(e).def * 0.55, mvCrit, e, unit);
        const mvHit1 = Math.max(1, Math.floor(mvTotal / 2));
        const mvHit2 = Math.max(1, mvTotal - mvHit1);
        await applyDamage(e, mvHit1, mvCrit, false, unit);
        if (e.hp > 0 && unit.hp > 0) {
          await VfxEngine.fireProjectile(unit.r, unit.c, e.r, e.c, 'arrow', '#8ec9c2');
          await applyDamage(e, mvHit2, mvCrit, false, unit);
        }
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
          focusCameraOn(e.r, e.c);
          await sleep(180);
          primaryEnemy = e;
          VfxEngine.spawnClaw(e.r, e.c, '#c83e37');
          AudioManager.play('slash');
          const bonusShieldDmg = (e.shield || 0) > 0 ? 20 : 0;
          loseMorale(e, 1, '苛政挫銳');
          e._isHarshTaxHit = true;
          await applyDamage(e, 45 + bonusShieldDmg, false, true, unit);
          e._isHarshTaxHit = false;
          if (e.hp <= 0) killedAny = true;
          await sleep(240);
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
            focusCameraOn(nr, nc);
            await sleep(180);
            primaryEnemy = occ;
            VfxEngine.spawnSkyPillar(nr, nc, '#ecd29b', false);
            await applyDamage(occ, trueDmg, false, true, unit);
            if (occ.hp <= 0) killed = true;
            await sleep(240);
          }
        }
        focusCameraOn(unit.r, unit.c);
        if (killed) {
          unit.hp = unit.maxHp; unit.invincibleTurns = 1;
          VfxEngine.spawnSkyPillar(unit.r, unit.c, '#ecd29b', false);
          VfxEngine.spawnGroundScar(unit.r, unit.c, 'bagua', '#ecd29b', 1.4);
          spawnFloatText(unit.r, unit.c, '聖人金身(減傷50%)', 'taiji');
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
        triggerHeroNatalHexShift(unit, '結纓驚雷');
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
            focusCameraOn(e.r, e.c); await sleep(240);
            primaryEnemy = e;
            VfxEngine.spawnSkyPillar(e.r, e.c, '#79c997', false);
            loseMorale(e, 1, '心齋挫銳');
            await applyDamage(e, soloDmg, false, true, unit);
            await sleep(220);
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
          _ch.shield = 40;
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
              focusCameraOn(nearF.r, nearF.c); await sleep(220);
              primaryEnemy = nearF;
              await playLunge(ch, nearF.r, nearF.c);
              await playAttackVfx(ch, nearF);
              const chDmg = calcDamage(getEffectiveStats(ch).atk * 1.15, getEffectiveStats(nearF).def, false, nearF, ch);
              await applyDamage(nearF, chDmg, false, false, ch);
              if (nearF.hp > 0) { if (applyDefBreak(nearF, 1)) spawnFloatText(nearF.r, nearF.c, '戰車破防', 'info'); }
              await sleep(200);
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
            focusCameraOn(v.r, v.c); await sleep(260);
            primaryEnemy = v;
            VfxEngine.spawnCrossSlash(v.r, v.c, '#6ea8a1', false);
            spawnFloatText(v.r, v.c, '自噬心魔！', 'taiji');
            const selfDmg = calcDamage(getEffectiveStats(v).atk * 1.50, getEffectiveStats(v).def * 0.75, false, v, unit);
            await applyDamage(v, selfDmg, false, false, unit);
            if (v.hp > 0) v.confusedTurns = Math.max(v.confusedTurns, 1);
            await sleep(220);
            continue;
          }
          others.sort((a, b) => manhattan(v.r, v.c, a.r, a.c) - manhattan(v.r, v.c, b.r, b.c));
          focusCameraOn(v.r, v.c); await sleep(280);
          await playLunge(v, others[0].r, others[0].c);
          await playAttackVfx(v, others[0]);
          await applyDamage(others[0], calcDamage(getEffectiveStats(v).atk * 1.15, getEffectiveStats(others[0]).def, false, others[0]), false, false, null);
          await sleep(220);
        }
      } else if (sk.type === 'frost_domain') {
        const soloMin = isSoloHeroOnTeam(unit);
        triggerImpactFrame(); triggerCameraShake(5, 220);
        VfxEngine.spawnDomain(unit.r, unit.c, '#8ec9c2', 3.2, false);
        units.filter(a => a.team === allyT && a.hp > 0 && !a.isTower).forEach(a => {
          const sh = (soloMin && a.id === unit.id) ? 110 : 55;
          a.shield = (a.shield || 0) + sh;
          if (a.id === unit.id) a.thornsShield = Math.max(a.thornsShield || 0, sh);
          spawnFloatText(a.r, a.c, soloMin ? '孤軍順母+110反傷盾' : (a.id === unit.id ? '順母+55反傷盾' : '順母+55盾'), 'heal');
        });
        const soloFrostDmg = soloMin ? Math.max(30, Math.round(stats.def * 1.30)) : 0;
        window._activeAoeHit = true;
        for (const e of units.filter(e => e.team !== allyT && e.hp > 0 && manhattan(unit.r, unit.c, e.r, e.c) <= 3)) {
          focusCameraOn(e.r, e.c); await sleep(220);
          primaryEnemy = e;
          e.atkDownTurns = Math.max(e.atkDownTurns || 0, 2);
          e.slowMoveTurns = Math.max(e.slowMoveTurns || 0, 2);
          VfxEngine.spawnRipple(e.r, e.c, '#8ec9c2', 3, false);
          spawnFloatText(e.r, e.c, '寒威降攻・釘足！', 'info');
          if (soloFrostDmg > 0 && e.hp > 0) {
            VfxEngine.spawnSkyPillar(e.r, e.c, '#8ec9c2', false);
            await applyDamage(e, soloFrostDmg, false, true, unit);
          }
          renderUnits(); await sleep(200);
        }
        window._activeAoeHit = false;
        focusCameraOn(unit.r, unit.c);
      } else if (sk.type === 'detonate_debuffs') {
        const rawCnt = countUnitDebuffs(unit);
        const soloBo = isSoloHeroOnTeam(unit);
        const floorDmg = Math.round(stats.atk * (soloBo ? 1.80 : 1.45));
        const dmg = rawCnt > 0 ? Math.max(floorDmg, 45 + rawCnt * 45) : floorDmg;
        clearUnitDebuffs(unit, true);
        unit.hp = Math.min(unit.maxHp, unit.hp + Math.round(unit.maxHp * 0.25));
        if (rawCnt === 0 || soloBo) {
          unit.shield = (unit.shield || 0) + 55;
          spawnFloatText(unit.r, unit.c, soloBo ? '孤軍天喪+55盾' : '蓄厄保底+55盾', 'taiji');
        }
        triggerImpactFrame(); triggerCameraShake(6, 240);
        VfxEngine.spawnDomain(unit.r, unit.c, '#9370a8', 3.0, true);
        window._activeAoeHit = true;
        for (const e of units.filter(x => x.team !== allyT && x.hp > 0 && manhattan(unit.r, unit.c, x.r, x.c) <= 4)) {
          focusCameraOn(e.r, e.c); await sleep(280);
          primaryEnemy = e; applyDefBreak(e, 2);
          loseMorale(e, 1, '厄運挫銳');
          VfxEngine.spawnCurseChain(unit.r, unit.c, e.r, e.c, '#9370a8');
          await applyDamage(e, dmg, false, true, unit);
          if (e.hp > 0) await applyBleedStack(e, 3, 2, unit);
          await sleep(240);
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
            focusCameraOn(e.r, e.c); await sleep(240);
            primaryEnemy = e;
            VfxEngine.spawnDebris(e.r, e.c);
            const zDmg = calcDamage(slamPower, getEffectiveStats(e).def, false, e, unit);
            await applyDamage(e, zDmg, false, false, unit);
            if (e.hp > 0) {
              if (applyDefBreak(e, 2)) spawnFloatText(e.r, e.c, '震嶽破防！', 'info');
            }
            await sleep(220);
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
          focusCameraOn(occ.r, occ.c);
          await sleep(160);
          primaryEnemy = occ;
          VfxEngine.spawnSkyPillar(occ.r, occ.c, '#f0a45d', false);
          await applyDamage(occ, calcDamage(stats.atk * 1.45, getEffectiveStats(occ).def, false, occ, unit), false, false, unit);
          if (occ.hp > 0) { applyDefBreak(occ, 2); occ.slowMoveTurns = Math.max(occ.slowMoveTurns, 2); }
          await sleep(240);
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
          await sleep(320);
          primaryEnemy = e;
          VfxEngine.spawnRipple(e.r, e.c, '#8ec9c2', 4, false);
          AudioManager.play('guqin');
          triggerCameraShake(4, 140);
          const yaMult = soloYou ? 1.75 : 1.25;
          const yaDefFactor = soloYou ? 0.65 : 0.80;
          await applyDamage(e, calcDamage(stats.atk * yaMult, getEffectiveStats(e).def * yaDefFactor, false, e, unit), false, false, unit);
          await sleep(240);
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
          await sleep(180);
          primaryEnemy = occ; occ.buffTurns = 0; occ.shield = 0;
          VfxEngine.spawnCrossSlash(occ.r, occ.c, '#8ec9c2', false);
          VfxEngine.spawnGroundScar(occ.r, occ.c, 'crack', '#8ec9c2', 1.2);
          if (singleBonus > 1) {
            VfxEngine.spawnInkGlyph(occ.r, occ.c, '貫', '#8ec9c2', 0.72);
            spawnFloatText(occ.r, occ.c, '貫心一箭！', 'taiji');
          }
          await applyDamage(occ, calcDamage(stats.atk * 2.00 * singleBonus, getEffectiveStats(occ).def * 0.4, true, occ, unit), true, false, unit);
          await sleep(240);
        }
        focusCameraOn(unit.r, unit.c);
      } else if (sk.type === 'nanzi_assassinate') {
        const enemies = units.filter(x => x.team !== allyT && x.hp > 0 && manhattan(unit.r, unit.c, x.r, x.c) <= 3);
        window._activeAoeHit = true;
        for (const e of enemies) {
          if (e.hp <= 0) continue;
          focusCameraOn(e.r, e.c);
          await sleep(300);
          primaryEnemy = e;
          if ((e.qi || 0) >= 3 && (e.shield || 0) > 0) { e.shield = 0; spawnFloatText(e.r, e.c, '碎盾！', 'dmg'); }
          triggerImpactFrame(); triggerCameraShake(5, 160);
          VfxEngine.spawnCrossSlash(e.r, e.c, '#e0827c', true);
          await applyDamage(e, calcDamage(stats.atk * 1.25, getEffectiveStats(e).def * 0.80, false, e, unit), false, false, unit);
          if (e.hp > 0) {
            e.shakenTurns = getBoniuAdjustedDebuffTurns(e, 2);
            spawnFloatText(e.r, e.c, '心神動搖・防-40%', 'info');
          }
          await sleep(240);
        }
        window._activeAoeHit = false;
        focusCameraOn(unit.r, unit.c);
      } else if (sk.type === 'three_tigers') {
        focusCameraOn(tr, tc); await sleep(140);
        let totalSteal = 0;
        const targets = units.filter(x => x.team !== allyT && x.hp > 0 && manhattan(tr, tc, x.r, x.c) <= 1);
        const dmgPlan = new Map();
        for (const e of targets) {
          if (e.shield > 0) { totalSteal += e.shield; e.shield = 0; }
          if (e.buffTurns > 0) { totalSteal += 20; e.buffTurns = 0; }
          if (e.r === tr && e.c === tc) loseMorale(e, 2, '三虎挫銳');
          const tot = calcDamage(stats.atk * 1.40, getEffectiveStats(e).def * 0.7, false, e, unit);
          const h1 = Math.max(1, Math.floor(tot / 3));
          const h2 = Math.max(1, Math.floor((tot - h1) / 2));
          const h3 = Math.max(1, tot - h1 - h2);
          dmgPlan.set(e.id, [h1, h2, h3]);
        }
        window._activeAoeHit = true;
        for (let w = 0; w < 3; w++) {
          const aliveInCross = targets.filter(e => e.hp > 0);
          if (!aliveInCross.length) break;
          triggerCameraShake(5, 120);
          if (w === 2) triggerImpactFrame();
          for (const e of aliveInCross) {
            focusCameraOn(e.r, e.c);
            await sleep(140);
            primaryEnemy = e;
            VfxEngine.spawnClaw(e.r, e.c, w % 2 === 0 ? '#c83e37' : '#9370a8');
            await applyDamage(e, dmgPlan.get(e.id)[w], false, false, unit);
            await sleep(120);
          }
          await sleep(200);
        }
        window._activeAoeHit = false;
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
          await sleep(220);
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
          fallen.reviveAtkBoost = true;
          spawnFloatText(fallen.r, fallen.c, '英靈復活(減傷50%/首擊+20%)！', 'taiji');
        } else {
          VfxEngine.spawnDomain(unit.r, unit.c, '#79c997', 3.4, true);
          units.filter(p => p.team === allyT && p.hp > 0 && !p.isTower).forEach(p => {
            clearUnitDebuffs(p);
            const h = applyHealAmount(p, Math.round(p.maxHp * 0.40), unit);
            p.shield = (p.shield || 0) + 45;
            p.motherShieldActive = true;
            VfxEngine.spawnSkyPillar(p.r, p.c, '#79c997', false);
            spawnFloatText(p.r, p.c, h > 0 ? `淨化+${h}血/+45盾` : '淨化+45免控盾', 'heal');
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
          p.invincibleTurns = 2; p.lockHpTurns = 2;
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
          await sleep(240);
          AudioManager.play('thunder');
          triggerImpactFrame(); triggerCameraShake(7, 160);
          VfxEngine.spawnSkyPillar(e.r, e.c, '#ecd29b', false);
          VfxEngine.spawnGroundScar(e.r, e.c, 'crack', '#ecd29b', 1.3);
          primaryEnemy = e;
          await applyDamage(e, 50 + aliveCnt * 12, false, true, unit);
          await sleep(240);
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
          await sleep(240);
          AudioManager.play('thunder');
          triggerImpactFrame(); triggerCameraShake(7, 160);
          VfxEngine.spawnCrossSlash(e.r, e.c, '#8ec9c2', false);
          VfxEngine.spawnGroundScar(e.r, e.c, 'crack', '#8ec9c2', 1.2);
          primaryEnemy = e;
          await applyDamage(e, calcDamage(avgLitAtk * litMult, getEffectiveStats(e).def * 0.6, true, e, unit), true, false, unit);
          await sleep(240);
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
          await sleep(240);
          AudioManager.play('thunder');
          triggerImpactFrame(); triggerCameraShake(7, 170);
          VfxEngine.spawnSkyPillar(e.r, e.c, '#e0827c', true);
          VfxEngine.spawnGroundScar(e.r, e.c, 'crack', '#e0827c', 1.3);
          primaryEnemy = e;
          await applyDamage(e, calcDamage(avgKnAtk * knMult, getEffectiveStats(e).def * 0.55, true, e, unit), true, false, unit);
          if (e.hp > 0) e.confusedTurns = 1;
          await sleep(240);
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
          focusCameraOn(e.r, e.c); await sleep(260);
          primaryEnemy = e;
          VfxEngine.spawnClaw(e.r, e.c, '#c83e37');
          await applyDamage(e, 95, false, true, unit);
          if (e.hp > 0) { if (hasActiveAffix('stoic_wood') || e.ultAlert) spawnFloatText(e.r, e.c, e.ultAlert ? '警覺免暈！' : '剛毅免疫！', 'info'); else { e.stunned = true; spawnFloatText(e.r, e.c, '恐懼暈眩！', 'info'); } }
          await sleep(240);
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
          clearUnitDebuffs(p, true);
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
            focusCameraOn(e.r, e.c);
            await sleep(180);
            primaryEnemy = e;
            VfxEngine.spawnCurseChain(unit.r, unit.c, e.r, e.c, '#b87ce6');
            VfxEngine.spawnGroundScar(e.r, e.c, 'crack', '#8ec9c2', 1.3);
            VfxEngine.spawnInkGlyph(e.r, e.c, totalDebuffs > 0 ? '厄' : '寒', '#b87ce6', 0.72);
            e.slowMoveTurns = Math.max(e.slowMoveTurns || 0, 2);
            applyDefBreak(e, 2);
            await applyDamage(e, trueDmg, false, true, unit);
            if (e.hp > 0) await applyBleedStack(e, 3, 2, unit);
            if (e.hp > 0) spawnFloatText(e.r, e.c, '極寒破防・厄噬！', 'info');
            await sleep(isEcoVfx() ? 160 : 240);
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
          applyDefBreak(e, 2);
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
            focusCameraOn(e.r, e.c);
            await sleep(160);
            primaryEnemy = e;
            const shooter = spawnedTowers.length ? spawnedTowers[0] : ranyou;
            await VfxEngine.fireProjectile(shooter.r, shooter.c, e.r, e.c, 'arrow', '#f0a45d');
            AudioManager.play('slash');
            VfxEngine.spawnHitSparks(e.r, e.c, true);
            await applyDamage(e, calcDamage(stats.atk * 1.35, getEffectiveStats(e).def * 0.65, false, e, unit), false, false, unit);
            await sleep(isEcoVfx() ? 140 : 220);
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
          const realH = applyHealAmount(p, healAmt, unit);
          p.dodgeCounterTurns = Math.max(p.dodgeCounterTurns || 0, 1);
          p.thornsShield = Math.max(p.thornsShield || 0, 60);
          p.shield = (p.shield || 0) + 60;
          p.motherShieldActive = true;
          VfxEngine.spawnSkyPillar(p.r, p.c, '#fff3d6', false);
          VfxEngine.spawnDashTrail(p.r, Math.max(0, p.c - 1), p.r, p.c, '#79c997');
          spawnFloatText(p.r, p.c, realH > 0 ? `+${realH}・閃反盾！` : '淨化・閃反盾！', 'heal');
          await sleep(isEcoVfx() ? 120 : 180);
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
  const isStealthGrantSkill = (mode === 'skill' && DATA_SKILLS[unit.skillId]?.type === 'stealth_charm');
  if (wasStealthedBefore && !isStealthGrantSkill && unit.hp > 0 && unit.stealthTurns > 0) {
    unit.stealthTurns = 0;
    spawnFloatText(unit.r, unit.c, '破隱現身！', 'info');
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
  if (actionLockBusy && getPendingMoveSteps(unit) > 0 && primaryEnemy && primaryEnemy.hp !== undefined && primaryEnemy.team !== allyT) {
    consumePendingMoveBonus(unit);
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
  if (isPvpBattle() && unit.hp > 0 && actionLockBusy) {
    let appliedAnyStatus = false;
    for (const [fid, prevS] of _preFoeStatusMap.entries()) {
      const f = units.find(x => x.id === fid && x.hp > 0);
      if (!f) continue;
      const curS = countUnitDebuffs(f) + (f.atkDownTurns > 0 ? 1 : 0) + (f.harshTaxTurns > 0 ? 1 : 0);
      if (curS > prevS) { appliedAnyStatus = true; break; }
    }
    if (appliedAnyStatus) {
      const inflictedNames = [];
      for (const [fid, prevS] of _preFoeStatusMap.entries()) {
        const f = units.find(x => x.id === fid && x.hp > 0);
        if (!f) continue;
        const curS = countUnitDebuffs(f) + (f.atkDownTurns > 0 ? 1 : 0) + (f.harshTaxTurns > 0 ? 1 : 0);
        if (curS > prevS) {
          const tags = [];
          if (f.burnTurns > 0) tags.push(`灼燒×${Math.max(1, f.burnStacks || 1)}`);
          if (f.internalBleedTurns > 0) tags.push(`內傷×${Math.max(1, f.bleedStacks || 1)}`);
          if (f.defBreakTurns > 0) tags.push('破防');
          if (f.shakenTurns > 0) tags.push('動搖');
          if (f.vulnerableTurns > 0) tags.push('易傷');
          if (f.atkDownTurns > 0) tags.push('降攻');
          if (f.stunned || f.delayedStun) tags.push('暈眩');
          if (f.sleepTurns > 0) tags.push('睡眠');
          if (f.frozenTurns > 0) tags.push('凍結');
          if (f.confusedTurns > 0) tags.push('混亂');
          if (f.silenceTurns > 0) tags.push('沉默');
          if (f.doubtTurns > 0) tags.push('懷疑');
          if (f.harshTaxTurns > 0) tags.push('苛政');
          inflictedNames.push(`${f.name}(${tags.join('、') || '負面'})`);
        }
      }
      const rCap = getPvpRoundCap(turnNumber);
      const alreadyGotStatus = Boolean(pvpState.scoreRoundCap?.[allyT]?.[`${turnNumber}_status`]);
      const roundFull = getPvpRoundEarned(allyT, turnNumber) >= rCap;
      const statusNote = !isPvpBattle()
        ? '（非演武不計分）'
        : (turnNumber < 2 ? '（T1佈陣期不計分）' : (alreadyGotStatus ? '（本回合上狀態已+1分）' : (roundFull ? `（本回合得分已滿${rCap}分）` : '（首次上狀態+1分）')));
      setBattleTicker(
        '狀態',
        `${unit.name} 對 ${inflictedNames.join('、') || '敵方'} 施加負面狀態${statusNote}`,
        (isPvpBattle() && turnNumber >= 2 && !alreadyGotStatus && !roundFull) ? '+1分' : '',
        'status'
      );
      awardPvpCappedScore(allyT, 'status', '上狀態', 1, unit.r, unit.c);
    }
    if (wasDebuffedBeforeAct || isLoneWolfNow) {
      awardPvpCappedScore(allyT, 'adversity', wasDebuffedBeforeAct ? '帶傷反打' : '孤軍戰意', 1, unit.r, unit.c);
    }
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
        if (isOnlinePvp() && !onlinePvp.isReplaying && gameState !== STATE.GAME_OVER) {
          pushOnlineSnapshot();
        }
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
    let dmg = Math.round(22 + curAtk * 0.45) + (getHex().taijiBonus || 0) + (hasActiveAffix('harmony_diff') ? 45 : 0);
    const isZiyouCmdBoost = isPvpBattle() && getTeamCommander(allyT) === 'p_ziyou' && !(pvpState.huiTaijiBoostUsed && pvpState.huiTaijiBoostUsed[allyT]);
    if (isZiyouCmdBoost) {
      if (!pvpState.huiTaijiBoostUsed) pvpState.huiTaijiBoostUsed = { player: false, enemy: false };
      pvpState.huiTaijiBoostUsed[allyT] = true;
    }
    const duiTaijiB = getFormationVal(allyT, 'dui', 0.35, 0.55);
    if (duiTaijiB > 0) dmg = Math.round(dmg * (1 + duiTaijiB));
    const victim = (targetEnemy && targetEnemy.hp > 0 && targetEnemy.team !== allyT) ? targetEnemy : units.filter(e => e.team === foeT && e.hp > 0)[0];
    const hasHeer = hasJade(prev, 'jade_heer') || hasJade(currUnit, 'jade_heer');
    if (victim) {
      spawnVfx(victim.r, victim.c, true, isZiyouCmdBoost ? '弦歌太極！' : '太極合擊！', 'taiji', '#ecd29b'); triggerCameraShake(4, 180); spawnFloatText(victim.r, victim.c, `太極 +${dmg}`, 'taiji');
      victim._isTaijiHit = true;
      await applyDamage(victim, dmg, false, true, currUnit);
      victim._isTaijiHit = false;
      if (victim.hp > 0) {
        if (duiTaijiB > 0) {
          victim.vulnerableTurns = Math.max(victim.vulnerableTurns || 0, 1);
          spawnFloatText(victim.r, victim.c, '兌陣易傷！', 'info');
        }
        if (isPvpBattle()) { loseMorale(victim, 1, '太極挫銳'); }
        else drainEnemyShaQi(victim, 20, '太極化煞');
      }
      if (hasHeer) {
        const splashTargets = units.filter(e => e.team !== allyT && e.hp > 0 && e.id !== victim.id && manhattan(victim.r, victim.c, e.r, e.c) <= 1);
        for (const se of splashTargets) {
          spawnFloatText(se.r, se.c, `和而不同-${dmg}`, 'taiji');
          se._isTaijiHit = true;
          await applyDamage(se, dmg, false, true, currUnit);
          se._isTaijiHit = false;
        }
      }
    }
    const hasDuiPure = (getUnitHexKey(prev) === 'dui_dui' || getUnitHexKey(currUnit) === 'dui_dui');
    [prev, currUnit].forEach(u => {
      const th = isZiyouCmdBoost ? Math.round(u.maxHp * 0.15) : 12;
      applyHealAmount(u, th + (hasDuiPure ? Math.round(u.maxHp * 0.10) : 0), u);
      if (hasDuiPure) {
        u.shield = (u.shield || 0) + 15;
        spawnFloatText(u.r, u.c, '兌為澤+10%血/+15盾', 'heal');
      }
      if (isZiyouCmdBoost) {
        u.skillCd = Math.max(0, (u.skillCd || 0) - 1);
        spawnFloatText(u.r, u.c, '弦歌回血15%/CD-1', 'taiji');
      }
      gainMorale(u, 1);
    });
    if (hasHeer) {
      units.filter(a => a.team === allyT && a.hp > 0 && !a.isTower && a.id !== prev.id && a.id !== currUnit.id).forEach(a => {
        gainMorale(a, 1);
        spawnFloatText(a.r, a.c, '和而不同+1戰意', 'info');
      });
    }
    addLog(`★ 【太極合擊】(${prev.name}×${currUnit.name}) 追加 ${dmg} 真傷並雙方 +1 戰意${isZiyouCmdBoost ? '、子游主帥加護回血15%且CD-1' : ''}！`, 'taiji');
    awardPvpCappedScore(allyT, 'taijiCombo', '太極合擊', 1, victim ? victim.r : currUnit.r, victim ? victim.c : currUnit.c);
  }
}

let activeActionMode = 'basic';
let activeSkillPen40 = false;
let activeUltOrCombo = false;
let ultAlertPendingIds = new Set();
let reinforcementWaveIdx = 0;

function addPendingMoveSteps(u, steps) {
  if (!u || !steps || steps <= 0 || u.isTower || u.isSummon || u.isNeutral) return;
  u.pendingMoveDist = Math.min(12, (u.pendingMoveDist || 0) + steps);
  u.pendingMoveTiles = (u.pendingMoveTiles || 0) + steps;
}
function getPendingMoveSteps(u) {
  if (!u) return 0;
  return Math.max(u.pendingMoveDist || 0, 0);
}
function consumePendingMoveBonus(u) {
  if (!u) return;
  u.pendingMoveDist = 0;
  u.pendingMoveTiles = 0;
  u.moveDistThisTurn = 0;
}


function calcDamage(atk, def, isCrit, target, attacker = null) {
  let effDef = (activeSkillPen40 && target && target.team === 'enemy') ? def * 0.5 : def;
  if (attacker && attacker.hasTigerPen) effDef = effDef * 0.75;
  if (attacker && attacker.sealPen30) effDef = effDef * 0.70;
  if (attacker && target && getUnitHexKey(attacker) === 'li_li' && (countUnitDebuffs(target) > 0 || target.burnTurns > 0)) effDef = effDef * 0.75;
  if (attacker && target && isPvpBattle() && getTeamCommander(attacker.team) === 'p_zixia' && target.burnTurns > 0) effDef = effDef * 0.80;
  if (attacker && actionLockBusy && isPvpBattle() && getTeamCommander(attacker.team) === 'p_lu' && (turnNumber === 1 || (attacker.moveDistThisTurn || 0) >= 3)) effDef = effDef * 0.80;
  if (isCrit && attacker && actionLockBusy && !attacker.qianCritPenUsed) {
    const qPen = getFormationVal(attacker.team, 'qian', 0.30, 0.45);
    if (qPen > 0) {
      attacker.qianCritPenUsed = true;
      effDef = effDef * (1 - qPen);
    }
  }
  let raw = Math.max(8, Math.round(atk - effDef * 0.55));
  const kunShieldCritImm = Boolean(target && target.shield > 0 && target.trigram === 'kun' && getFormationVal(target.team, 'kun', 1, 1) > 0);
  const motherCritImm = Boolean((target && target.shield > 0 && target.motherShieldActive) || kunShieldCritImm);
  if (isCrit && !motherCritImm) {
    const isQianScope = attacker && (attacker.trigram === 'qian' || getTeamCommander(attacker.team) === getHeroKey(attacker));
    const qianCritDmg = isQianScope ? getFormationVal(attacker.team, 'qian', 0.25, 0.35) : 0;
    let critExtra = 0.5 + qianCritDmg;
    if (isPvpBattle() && target) {
      const antiCrit = Math.min(0.35, Math.floor(Math.max(0, effDef) / 10) * 0.05);
      critExtra *= (1 - antiCrit);
    }
    raw = Math.round(raw * (1 + critExtra));
  }
  if (attacker && attacker.isSummon) {
    const kunSumB = getFormationVal(attacker.team, 'kun', 0.25, 0.40);
    if (kunSumB > 0) raw = Math.round(raw * (1 + kunSumB));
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


async function applyDamage(target, dmg, isCrit, isTrue = false, attacker = null) {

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
      awardPvpCappedScore(target.team, 'guard', '泰山擋刀', 1, zhong.r, zhong.c);
      zhong._isGuardedHit = true;
      await applyDamage(zhong, redDmg, isCrit, false, attacker);
      zhong._isGuardedHit = false;
      triggerDuiGenSympathy(zhong);
      return;
    }
  }

  // 阿谷處女／《雷厲風行》／阿谷主帥光環閃避與機鋒反擊判定（真傷、大絕、合體技、AOE、易傷完全無視閃避）
  if (!isTrue && !activeUltOrCombo && !window._activeAoeHit && attacker && target.vulnerableTurns <= 0 && (!attacker.ultId || activeActionMode !== 'ult')) {
    const aguPassive = hasExclusiveActive(target, 'ex_agu') ? 0.20 : 0;
    const aguCmdDodge = (isPvpBattle() && getTeamCommander(target.team) === 'p_agu') ? 0.15 : 0;
    const leiliDodge = (target.dodgeTurns > 0 && target.leiliDodgeBoost) ? 0.35 : 0;
    const xunPureDodge = (getUnitHexKey(target) === 'xun_xun') ? 0.15 : 0;
    const xunFormDodge = (target.trigram === 'xun') ? getFormationVal(target.team, 'xun', 0.20, 0.30) : 0;
    const dodgeChance = Math.min(0.95, (target.dodgeCounterTurns > 0 ? 0.80 : (target.dodgeTurns > 0 ? Math.max(0.30, leiliDodge) : 0)) + aguPassive + aguCmdDodge + xunPureDodge + xunFormDodge);
    if (dodgeChance > 0 && combatRandom() < dodgeChance) {
      spawnFloatText(target.r, target.c, '閃避！', 'taiji');
      awardPvpCappedScore(target.team, 'dodge', '成功閃避', 1, target.r, target.c);
      if (xunFormDodge > 0 && attacker && attacker.hp > 0 && attacker.team !== target.team) {
        loseMorale(attacker, 1, '巽陣挫銳');
      }
      if (getUnitHexKey(target) === 'zhen_xun' && (target.skillCd || 0) > 0) {
        target.skillCd = Math.max(0, target.skillCd - 1);
        spawnFloatText(target.r, target.c, '雷風恆CD-1', 'taiji');
      }
      if (isPvpBattle() && getTeamCommander(target.team) === 'p_agu') {
        const ah = applyHealAmount(target, Math.round(target.maxHp * 0.10));
        if (ah > 0) spawnFloatText(target.r, target.c, `清流+${ah}血`, 'heal');
        if (attacker && attacker.hp > 0 && attacker.team !== target.team) loseMorale(attacker, 1, '清流挫銳');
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
  // v3.2 天人合一重卦與單一本命天賦：攻防倍率結算（甲乙雙方對稱生效；移動增傷綁定「下次主動攻擊」並跨大回合／再動保留）
  const pendingMoveSteps = attacker ? getPendingMoveSteps(attacker) : 0;
  if (attacker && isHumanControlledTeam(attacker.team)) {
    let jadeDmgMult = 1.0;
    const ajb = getUnitJadeSlotBonuses(attacker);
    if (ajb.dmgPct > 0) jadeDmgMult += ajb.dmgPct;
    const atkHexK = getUnitHexKey(attacker);
    if (atkHexK === 'li_li' && (targetHadDebuffs || target.burnTurns > 0)) jadeDmgMult += 0.15;
    if (atkHexK === 'zhen_zhen' && pendingMoveSteps > 0) {
      jadeDmgMult += Math.min(0.32, pendingMoveSteps * 0.08);
    }
    if (hasJade(attacker, 'jade_buqi') && targetHadDebuffs) jadeDmgMult += 0.20;
    if (hasJade(attacker, 'jade_leili') && pendingMoveSteps > 0) {
      jadeDmgMult += Math.min(0.40, pendingMoveSteps * 0.08);
    }
    if (hasJade(attacker, 'jade_budong') && !attacker.moved) jadeDmgMult += 0.20;
    if (attacker.trigram === 'li' && target.burnTurns > 0) {
      const liPerStack = getFormationVal(attacker.team, 'li', 0.08, 0.12);
      if (liPerStack > 0) jadeDmgMult += Math.min(5, Math.max(1, target.burnStacks || 1)) * liPerStack;
    }
    if (attacker.trigram === 'zhen' && pendingMoveSteps > 0) {
      const zhenPerTile = getFormationVal(attacker.team, 'zhen', 0.10, 0.15);
      if (zhenPerTile > 0) jadeDmgMult += Math.min(4, pendingMoveSteps) * zhenPerTile;
    }
    if (attacker.trigram === 'dui' && targetHadDebuffs) {
      const duiDebB = getFormationVal(attacker.team, 'dui', 0.20, 0.30);
      if (duiDebB > 0) jadeDmgMult += duiDebB;
    }
    const lwAtk = getLoneWolfTier(attacker.team);
    if (lwAtk.dmgMult > 1.0) jadeDmgMult *= lwAtk.dmgMult;
    if (attacker.secondActionThisRound) jadeDmgMult *= 0.85;
    if (jadeDmgMult !== 1.0) finalDmg = Math.round(finalDmg * jadeDmgMult);
  }
  if (isHumanControlledTeam(target.team)) {
    if (hasJade(target, 'jade_budong') && !target.moved) finalDmg = Math.max(1, Math.round(finalDmg * 0.80));
    if (target.trigram === 'gen' && !target.moved) {
      const genRed = getFormationVal(target.team, 'gen', 0.25, 0.35);
      if (genRed > 0) finalDmg = Math.max(1, Math.round(finalDmg * (1 - genRed)));
    }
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
  if (isPvpBattle() && isTrue && !activeUltOrCombo && !target._isHarshTaxHit && !target._isBurnHit && !target._isBleedHit && !target._isTaijiHit) {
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
  if (target.invincibleTurns > 0) {
    finalDmg = Math.max(1, Math.round(finalDmg * 0.50));
    spawnFloatText(target.r, target.c, '金身減傷50%', 'taiji');
  }
  if (!isTrue && target.shield > 0 && target.motherShieldActive) {
    finalDmg = Math.max(1, Math.round(finalDmg * 0.80));
  }
  if (target.dodgeCounterTurns > 0 && (window._activeAoeHit || (isTrue && !activeUltOrCombo))) {
    finalDmg = Math.max(1, Math.round(finalDmg * 0.75));
    spawnFloatText(target.r, target.c, '機鋒卸勁-25%', 'info');
  }
  if (attacker && attacker.reviveAtkBoost && finalDmg > 0 && attacker.team !== target.team && actionLockBusy) {
    attacker.reviveAtkBoost = false;
    finalDmg = Math.round(finalDmg * 1.20);
    spawnFloatText(attacker.r, attacker.c, '英靈首擊+20%', 'taiji');
  }
  if (isPvpBattle()) {
    const tCmd = getTeamCommander(target.team);
    const aCmd = attacker ? getTeamCommander(attacker.team) : null;
    if (tCmd === 'p_nanzi' && turnNumber === 1) finalDmg = Math.max(1, Math.round(finalDmg * 0.85));
    if (tCmd === 'p_ziyou' && (target.stunned || target.frozenTurns > 0 || target.sleepTurns > 0)) finalDmg = Math.max(1, Math.round(finalDmg * 0.65));
    if (aCmd === 'p_nanzi' && targetHadDebuffs) finalDmg = Math.round(finalDmg * 1.15);
    if (aCmd === 'p_taishan' && (target.shield || 0) > 0) finalDmg = Math.round(finalDmg * 1.20);
    if (aCmd === 'p_lu' && actionLockBusy && (turnNumber === 1 || (attacker.moveDistThisTurn || 0) >= 3)) finalDmg = Math.round(finalDmg * 1.10);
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
      awardPvpCappedScore(guardian.team, 'guard', '共患難分傷', 1, guardian.r, guardian.c);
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
        awardPvpCappedScore(minU.team, 'guard', '共患難分傷', 1, minU.r, minU.c);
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
  const isLeiliBypass = Boolean(attacker && isHumanControlledTeam(attacker.team) && hasJade(attacker, 'jade_leili') && pendingMoveSteps >= 3);
  const bypassShield = Boolean(isLeiliBypass || target._isBurnHit || target._isBleedHit);
  if (isLeiliBypass && target.shield > 0) spawnFloatText(target.r, target.c, '雷厲破盾！', 'taiji');
  const hadShieldBefore = (target.shield || 0) > 0;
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
    awardPvpCappedScore(target.team, 'shieldReflect', '護盾抵傷', 1, target.r, target.c);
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
      spawnFloatText(attacker.r, attacker.c, `反傷-${refDmg}`, 'crit');
      const alreadyRef = Boolean(pvpState.scoreRoundCap?.[target.team]?.[`${turnNumber}_shieldReflect`]);
      const rCapRef = getPvpRoundCap(turnNumber);
      const refNote = (isPvpBattle() && turnNumber >= 2 && !alreadyRef && getPvpRoundEarned(target.team, turnNumber) < rCapRef) ? '・護盾反傷+1分' : '';
      setBattleTicker('反傷', `${target.name} 反彈 ${attacker.name} ${refDmg} 點傷害${refNote}`, refNote ? '+1分' : `-${refDmg}血`, 'reflect');
      awardPvpCappedScore(target.team, 'shieldReflect', `反傷${refDmg}`, 1, target.r, target.c);
      attacker.hp = Math.max(0, attacker.hp - refDmg);
      if (attacker.hp <= 0) { attacker.animState = 'die'; attacker.animFrame = 0; attacker.animTimer = 0; spawnFloatText(attacker.r, attacker.c, '反傷擊破！', 'info'); onUnitKilledForGoals(attacker); if (isHumanControlledTeam(attacker.team) && !attacker.isTower && !attacker.isSummon && !fallenAllies.includes(attacker)) fallenAllies.push(attacker); triggerLegacyInheritance(attacker); }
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
  } else if (nextHp <= 0 && target.lockHpTurns > 0) { target.hp = 1; spawnFloatText(target.r, target.c, `-${finalDmg}(鎖血)`, 'taiji'); }
  else if (nextHp <= 0 && target.taiChuFatalReady) { target.taiChuFatalReady = false; target.hp = Math.round(target.maxHp * 0.45); target.qi = MAX_MORALE; spawnFloatText(target.r, target.c, '獲麟免死・滿戰意！', 'taiji'); }
  else if (nextHp <= 0 && target.fatalShield) { target.fatalShield = false; target.hp = Math.round(target.maxHp * 0.35); spawnFloatText(target.r, target.c, '抵死護盾！', 'heal'); }
  else {
    target.hp = Math.max(0, nextHp);
    if (!isTrue || woke) spawnFloatText(target.r, target.c, woke ? `驚醒-${finalDmg}` : (isCrit ? `暴擊-${finalDmg}` : `-${finalDmg}`), (isCrit || woke) ? 'crit' : 'dmg');
    if (attacker && finalDmg > 0 && attacker.team !== target.team && !target.isNeutral) {
      attacker._statDmg = (attacker._statDmg || 0) + finalDmg;
      if (isCrit) attacker._statCrits = (attacker._statCrits || 0) + 1;
    }
    if (isPvpBattle() && isCrit && finalDmg > 0 && attacker && attacker.team !== target.team && !target.isNeutral) {
      awardPvpCappedScore(attacker.team, 'crit', '打出暴擊', 1, attacker.r, attacker.c);
    }
    if (isPvpBattle() && target.hp > 0 && target.hp < target.maxHp * 0.5 && !target.isTower && !target.isSummon && !target.isNeutral && finalDmg > 0) {
      awardPvpCappedScore(target.team, 'lowHpTank', '殘血扛線', 1, target.r, target.c);
    }
  }
  // 閔子騫主帥光環：全隊首次跌破 50% 血自動獲得 65 護盾
  if (isPvpBattle() && target.hp > 0 && target.hp < target.maxHp * 0.5 && !target.minAuraUsed && getTeamCommander(target.team) === 'p_min') {
    target.minAuraUsed = true;
    target.shield = (target.shield || 0) + 65;
    const minDebKeys = ['defBreakTurns','burnTurns','internalBleedTurns','vulnerableTurns','confusedTurns','frozenTurns','silenceTurns','shakenTurns','doubtTurns','grievousTurns','atkDownTurns'];
    let minCleansed = false;
    for (const dk of minDebKeys) { if ((target[dk] || 0) > 0) { clearSingleDebuffKey(target, dk, true); minCleansed = true; break; } }
    gainMorale(target, 1);
    spawnFloatText(target.r, target.c, minCleansed ? '蘆衣+65盾/淨/+1戰意' : '蘆衣+65盾/+1戰意', 'heal');
  }
  // 孔子主帥光環：全隊暴擊命中額外回血 10%
  if (isPvpBattle() && isCrit && finalDmg > 0 && attacker && attacker.hp > 0 && attacker.team !== target.team && getTeamCommander(attacker.team) === 'p_kong') {
    const kh = applyHealAmount(attacker, Math.round(attacker.maxHp * 0.10), attacker);
    if (kh > 0) spawnFloatText(attacker.r, attacker.c, `浩然暴癒+${kh}`, 'heal');
  }
  // 冉有主帥光環：主動攻擊擊殺或暴擊獲得 30 護盾並 +1 戰意（每回合限 1 次）
  if (isPvpBattle() && actionLockBusy && attacker && attacker.hp > 0 && attacker.team !== target.team && getTeamCommander(attacker.team) === 'p_ranyou' && (target.hp <= 0 || isCrit)) {
    attacker.shield = (attacker.shield || 0) + 30;
    if (!attacker.ranyouCmdQiUsed) {
      attacker.ranyouCmdQiUsed = true;
      gainMorale(attacker, 1, '足兵');
    }
    spawnFloatText(attacker.r, attacker.c, '足兵+30盾', 'heal');
  }
  // v2.0 洛水靈龜受擊反傷 25% ＋ 中立靈獸擊殺尾刀獎勵
  if (target.isNeutral && target.neutralKind === 'turtle' && !isTrue && attacker && attacker.hp > 0 && attacker.team !== 'neutral' && finalDmg > 0) {
    const refT = Math.max(8, Math.round(finalDmg * 0.25));
    spawnFloatText(attacker.r, attacker.c, `龜甲反傷-${refT}`, 'crit');
    setBattleTicker('反傷', `${target.name}(靈龜25%反傷) 反彈 ${attacker.name} ${refT} 點傷害`, `-${refT}血`, 'reflect');
    attacker.hp = Math.max(0, attacker.hp - refT);
    if (attacker.hp <= 0) { attacker.animState = 'die'; attacker.animFrame = 0; attacker.animTimer = 0; spawnFloatText(attacker.r, attacker.c, '反傷擊破！', 'info'); onUnitKilledForGoals(attacker); if (isHumanControlledTeam(attacker.team) && !attacker.isTower && !attacker.isSummon && !fallenAllies.includes(attacker)) fallenAllies.push(attacker); triggerLegacyInheritance(attacker); }
  }
  if (target.isNeutral && target.hp <= 0) {
    await handleNeutralBeastKilled(target, attacker);
  }
  VfxEngine.spawnHitSparks(target.r, target.c, isCrit || woke);
  if (isCrit || woke) { triggerHitstop(60); triggerCameraShake(4, 150); }
  const nowTs = performance.now();
  target.hitFlashUntil = nowTs + 200;
  target.shakeUntil = nowTs + 200;
  unitCanvasDirty = true;
  const anc = unitAncMap.get(target.id);
  if (anc) { anc.classList.add('hit-flash', 'shake'); setTimeout(() => anc.classList.remove('hit-flash', 'shake'), 200); }
  renderUnits(); await sleep(220);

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
      const canBurnHex = Boolean(getHex().burnOnHit && actionLockBusy && ['basic', 'skill', 'ult', 'combo'].includes(activeActionMode));
      const canBurnJade = Boolean((activeActionMode === 'basic' || activeActionMode === 'skill') && hasJade(attacker, 'jade_shashen'));
      const canBurnSeal = Boolean(attacker.sealBurnOnHit);
      const canBurnWarcry = Boolean(attacker.liWarcryTurns > 0);
      const liFormStacks = (attacker.trigram === 'li' && actionLockBusy) ? getFormationVal(attacker.team, 'li', 1, 2) : 0;
      if (liFormStacks > 0) {
        await applyBurnStack(target, 2, liFormStacks, attacker);
      } else if (canBurnHex || canBurnJade || canBurnSeal || canBurnWarcry) {
        await applyBurnStack(target, 2, 1, attacker);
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
    if (pick.k === 'internalBleedTurns') { await applyBleedStack(target, 2, 1, attacker); }
    else { target[pick.k] = Math.max(target[pick.k] || 0, 2); spawnFloatText(target.r, target.c, `春秋筆・${pick.label}！`, 'taiji'); }
  }
  updateGoalProgress();
  if (target.hp <= 0) {
    target.animState = 'die'; target.animFrame = 0; target.animTimer = 0;
    onUnitKilledForGoals(target);
    if (isHumanControlledTeam(target.team) && !target.isTower && !target.isSummon && (isPvpBattle() || saveData.roster[target.id]) && !fallenAllies.includes(target)) {
      fallenAllies.push(target);
    }
    spawnFloatText(target.r, target.c, '擊破！', 'info');
    // v3.0 擊殺獎勵（+2 戰意、乾卦本命額外 +1、震卦打帶跑）＋ v3.5.3 純陽擊殺回血 ＋【遺志傳承】
    if (attacker && isHumanControlledTeam(attacker.team) && target.team !== attacker.team && !target.isNeutral && !target.isTower && !target.isSummon && attacker.hp > 0) {
      attacker._statKills = (attacker._statKills || 0) + 1;
      awardPvpCappedScore(attacker.team, 'kill', '擊破敵將', 1, attacker.r, attacker.c);
      const killMorale = 2 + (hasJade(attacker, 'jade_buqi') ? 1 : 0);
      gainMorale(attacker, killMorale, '斬敵');
      if (attacker.trigram === 'zhen' && getFormationVal(attacker.team, 'zhen', 1, 1) > 0) {
        attacker._leiliKillTrigger = true;
      }
      const pureAspKill = getTeamPureAspect(attacker.team);
      if (pureAspKill === 'yang' || pureAspKill === 'dual') {
        const killTag = (pureAspKill === 'dual') ? '太極歸一' : '純陽無極';
        const killIcon = (pureAspKill === 'dual') ? '☯' : '🔥';
        const selfHeal = applyHealAmount(attacker, Math.round(attacker.maxHp * 0.20), attacker);
        if (selfHeal > 0) spawnFloatText(attacker.r, attacker.c, `${killTag}+${selfHeal}血`, 'heal');
        const lowestAlly = units
          .filter(a => a.team === attacker.team && a.hp > 0 && !a.isTower && !a.isSummon && !a.isNeutral && a.id !== attacker.id && a.hp < a.maxHp)
          .sort((a, b) => (a.hp / a.maxHp) - (b.hp / b.maxHp))[0];
        let allyHeal = 0;
        if (lowestAlly) {
          allyHeal = applyHealAmount(lowestAlly, Math.round(lowestAlly.maxHp * 0.20), attacker);
          if (allyHeal > 0) spawnFloatText(lowestAlly.r, lowestAlly.c, `${killTag}+${allyHeal}血`, 'heal');
        }
        if (selfHeal > 0 || allyHeal > 0) {
          const healParts = [];
          if (selfHeal > 0) healParts.push(`${attacker.name} +${selfHeal}血`);
          if (allyHeal > 0 && lowestAlly) healParts.push(`${lowestAlly.name} +${allyHeal}血`);
          addLog(`${killIcon} 【${killTag}・斬將回春】${healParts.join('、')}！`, 'taiji');
        }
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
    spawnFloatText(attacker.r, attacker.c, `鐵壁反傷-${refDmg}`, 'crit');
    setBattleTicker('反傷', `${target.name}(鐵壁30%反傷) 反彈 ${attacker.name} ${refDmg} 點傷害`, `-${refDmg}血`, 'reflect');
    attacker.hp = Math.max(0, attacker.hp - refDmg);
    if (attacker.hp <= 0) {
      attacker.animState = 'die'; attacker.animFrame = 0; attacker.animTimer = 0;
      onUnitKilledForGoals(attacker);
      if (isHumanControlledTeam(attacker.team) && !attacker.isTower && !attacker.isSummon && (isPvpBattle() || saveData.roster[attacker.id]) && !fallenAllies.includes(attacker)) fallenAllies.push(attacker);
    }
  }
  // v4.0 艮陣【鐵壁反傷】：艮將受非真傷攻擊時反彈自身防禦 40%（天時艮 60%）真傷給 2 格內進攻者
  if (!isTrue && target.hp > 0 && target.trigram === 'gen' && attacker && attacker.hp > 0 && attacker.team !== target.team && manhattan(target.r, target.c, attacker.r, attacker.c) <= 2) {
    const genRefRatio = getFormationVal(target.team, 'gen', 0.40, 0.60);
    if (genRefRatio > 0) {
      const gRef = Math.max(8, Math.round(getEffectiveStats(target).def * genRefRatio));
      spawnFloatText(attacker.r, attacker.c, `⛰艮陣反傷-${gRef}`, 'crit');
      setBattleTicker('反傷', `${target.name}(艮陣防禦反傷) 反彈 ${attacker.name} ${gRef} 點真傷`, `-${gRef}血`, 'reflect');
      attacker.hp = Math.max(0, attacker.hp - gRef);
      if (attacker.hp <= 0) {
        attacker.animState = 'die'; attacker.animFrame = 0; attacker.animTimer = 0;
        spawnFloatText(attacker.r, attacker.c, '反傷擊破！', 'info');
        onUnitKilledForGoals(attacker);
        if (isHumanControlledTeam(attacker.team) && !attacker.isTower && !attacker.isSummon && !fallenAllies.includes(attacker)) fallenAllies.push(attacker);
        triggerLegacyInheritance(attacker);
      }
      renderUnits();
    }
  }
  // v4.0 殘血 (<50%) 觸發【逆命易卦】被動（子路→震 / 仲弓→艮 / 冉伯牛→坎）
  if (target.hp > 0 && target.hp < target.maxHp * 0.5 && !target.natalHexShiftUsed && isHumanControlledTeam(target.team)) {
    const shiftDef = DATA_NATAL_HEX_SHIFTS[getHeroKey(target)];
    if (shiftDef && shiftDef.trigger === 'low_hp') {
      triggerHeroNatalHexShift(target, `殘血・${shiftDef.title}`);
    }
  }
  if (target.lockHpTurns > 0 && attacker && attacker.hp > 0 && attacker.team !== target.team) {
    const cd = calcDamage(getEffectiveStats(target).atk * 1.4, getEffectiveStats(attacker).def, false, attacker, target);
    spawnFloatText(target.r, target.c, '140%反擊！', 'taiji'); await playLunge(target, attacker.r, attacker.c); await applyDamage(attacker, cd, false, false, null);
  }
}


function applyHexagramTerrain() {
  for (let r=0;r<GRID_SIZE;r++) for (let c=0;c<GRID_SIZE;c++) if (grid[r][c]===2) grid[r][c]=0;
  if (getHex().waterMap) [[2,3],[2,4],[2,5],[3,2],[3,6],[4,2],[4,6],[5,2],[5,6],[6,3],[6,4],[6,5]].forEach(([r,c])=>{ if (grid[r][c]===0) grid[r][c]=2; });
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
    if (isOnlinePvp() && !onlinePvp.isReplaying) onlineCombatRng = null;
    setState(STATE.PLAYER_TURN);
    renderAll();
    pushOnlineSnapshot();
  }
}

async function executeBloodHexFlip() {
  const actTeam = getActiveControlTeam();
  const cmdHeroId = getTeamCommander(actTeam);
  const cmdUnit = cmdHeroId ? getTeamUnitByHero(actTeam, cmdHeroId) : null;
  if (actionLockBusy || gameState !== STATE.PLAYER_TURN || !canBloodHexFlip(cmdUnit)) return;
  const targetIdx = DATA_HEXAGRAMS.findIndex(h => h.id === cmdUnit.trigram);
  if (targetIdx < 0) return;
  if (isOnlinePvp() && !onlinePvp.isReplaying) {
    const rngSeed = Math.floor(Math.random() * 2147483647) + 1;
    onlineCombatRng = makeFloorRng(rngSeed);
    sendOnlinePvpEvent({ type: 'blood_hex_flip', rngSeed });
  }
  actionLockBusy = true;
  showCmdPopover = false;
  pendingAction = null;
  setState(STATE.ANIMATION_BUSY);
  try {
    const burn = Math.max(1, Math.floor(cmdUnit.hp * 0.20));
    cmdUnit.hp = Math.max(1, cmdUnit.hp - burn);
    pvpState.bloodHexFlipRemaining[actTeam] = Math.max(0, (pvpState.bloodHexFlipRemaining[actTeam] || 1) - 1);
    pvpState.hexFlipUsedThisTurn[actTeam] = true;
    hexIndex = targetIdx;
    hexCountdown = 2;
    hexLockedByStage = false;
    applyHexDestinyLock(actTeam);
    applyHexagramTerrain();
    AudioManager.play('ult');
    const hex = getHex();
    focusCameraOn(cmdUnit.r, cmdUnit.c);
    VfxEngine.spawnSkyPillar(cmdUnit.r, cmdUnit.c, '#c83e37', false);
    VfxEngine.spawnDomain(cmdUnit.r, cmdUnit.c, '#ecd29b', 2.6, true);
    spawnVfx(cmdUnit.r, cmdUnit.c, true, `燃血易卦・${hex.name}`);
    triggerCameraShake(5, 180);
    spawnFloatText(cmdUnit.r, cmdUnit.c, `燃血-${burn}HP・🔒鎖天`, 'dmg');
    addLog(`🩸 主帥【${cmdUnit.name}】於杏壇燃燒 ${burn} HP 施展【燃血易卦】，強行將天時改寫為本命【${hex.name}】並啟動【🔒天命鎖定 1 回合】！`, 'hex');
    awardPvpCappedScore(actTeam, 'hexShift', '燃血易卦', 1, cmdUnit.r, cmdUnit.c);
    applyKunPureHexEntryShields();
    spawnHexSealsForHex(hex.id, combatRandom);
    await sleep(360);
  } finally {
    actionLockBusy = false;
    if (isOnlinePvp() && !onlinePvp.isReplaying) onlineCombatRng = null;
    if (gameState !== STATE.GAME_OVER && currentScene === 'battle') {
      if (cmdUnit && cmdUnit.hp > 0 && cmdUnit.ap > 0 && !cmdUnit.moved) {
        reachableTiles = computeReachable(cmdUnit);
      }
      setState(STATE.PLAYER_TURN);
      renderAll();
      pushOnlineSnapshot();
    }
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
    if (isOnlinePvp() && !onlinePvp.isReplaying) onlineCombatRng = null;
    if (gameState !== STATE.GAME_OVER && currentScene === 'battle') {
      if (!checkVictoryOrDefeat()) {
        if (kong && kong.hp > 0 && kong.ap > 0 && !kong.moved) {
          reachableTiles = computeReachable(kong);
        }
        setState(STATE.PLAYER_TURN);
        renderAll();
        pushOnlineSnapshot();
      }
    }
  }
}
