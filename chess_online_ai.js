// 《論語象棋・墨韻》v5.0.9 — 宗師級象棋 AI 大腦（全 15 將破防例外精通 × 2 層戰術預判 × 變卦預演）與 Firebase 4 碼跨機連線

// ============================================================================
// 一、 論語象棋 AI 引擎（精通全 15 名將破防例外／2 層戰術推演／主動切卦復活換位）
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

// 動態戰術估值：將 15 位名將的專屬絕技與當前卦象價值納入算帳（封技後自動扣除溢價）
function aiUnitValue(u) {
  if (!u || !u.alive) return 0;
  let v = PIECE_TYPES[u.pieceType].aiVal;
  if (u.heroId === 'p_kong') return 10000;
  if (u.skillSealed) return v;

  const hex = getHex().id;
  const crossed = hasCrossedRiver(u);
  switch (u.heroId) {
    case 'p_zixia':
      // 子夏無視顏徵在免炮、艮卦九宮、坤卦彈回、閔子騫替死、仲弓／太極反殺與冉伯牛同歸，全場最高戰略優先級！
      v += 170;
      if (hex === 'li' || hex === 'gen' || hex === 'kun' || hex === 'dui') v += 65;
      break;
    case 'p_taishan':
      // 泰山婦人過河走 2 格且無視替死、坤卦彈回、艮卦九宮免疫
      v += crossed ? 120 : 45;
      if (hex === 'gen' || hex === 'kun') v += 45;
      break;
    case 'p_ziyou':
      // 子游過河斜走且無視太極反殺
      v += crossed ? 95 : 30;
      if (hex === 'dui') v += 50;
      break;
    case 'p_zhonggong':
      v += (hex === 'qian') ? 35 : 115;
      break;
    case 'p_min':
      v += 95;
      break;
    case 'p_yanzhengzai': {
      // 顏徵在防「子貢炮」但不防「子夏」：若敵方子貢仍存活則護航價值高
      const foeTeam = u.team === 'player' ? 'enemy' : 'player';
      const foeGongAlive = units.some(x => x.alive && x.team === foeTeam && x.heroId === 'p_gong');
      v += foeGongAlive ? 85 : 35;
      break;
    }
    case 'p_lu':
      v += (hex === 'zhen') ? 145 : 85;
      break;
    case 'p_ranyou':
      v += 75;
      break;
    case 'p_agu':
      v += u.aguCounterUsed ? 15 : 80;
      break;
    case 'p_nanzi':
      v += 75;
      break;
    case 'p_boniu':
      v += (hex === 'qian') ? 20 : 75;
      break;
    case 'p_wo':
      v += 45;
      break;
    case 'p_hui':
      v += (u.activeUsesLeft > 0) ? 90 : 15;
      break;
    case 'p_gong':
      v += (u.activeUsesLeft > 0) ? 85 : 25;
      break;
  }
  return v;
}

// 精準列出能「真正威脅」某格上指定棋子的敵方攻擊（直接透過引擎 evaluateCaptureOutcome，100% 牢記所有破防例外）
function getRealThreatsOnUnit(targetUnit, attackerTeam) {
  const threats = [];
  if (!targetUnit || !targetUnit.alive) return threats;
  const foes = units.filter(f => f.alive && f.team === attackerTeam);
  for (const f of foes) {
    const mvs = getLegalMoves(f);
    for (const m of mvs) {
      if (m.r === targetUnit.r && m.c === targetUnit.c && m.outcome) {
        if (m.outcome.kind === 'kill' || m.outcome.kind === 'mutual' || m.outcome.kind === 'sub_kill') {
          threats.push({ attacker: f, outcome: m.outcome });
        }
      }
    }
  }
  return threats;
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

// 可逆模擬走一步棋（含吃子、反殺、同歸、替死凍結、宰我封技、南子魅影禁吃、下回合自動輪轉卦象）
function withSimulatedMove(u, mv, advanceHexIfDue, fn) {
  const savedHexIndex = hexIndex;
  const savedHexCountdown = hexCountdown;
  const origR = u.r, origC = u.c;
  const origAlive = u.alive;
  const origSealed = u.skillSealed;
  const origFrozen = u.frozenTurns;

  const def = mv.target;
  const defOrigAlive = def ? def.alive : null;
  const defOrigR = def ? def.r : null;
  const defOrigC = def ? def.c : null;
  const defOrigAgu = def ? def.aguCounterUsed : null;

  const out = mv.outcome;
  const subU = (out && out.kind === 'sub_kill') ? out.subUnit : null;
  const subOrigAlive = subU ? subU.alive : null;

  const charmedBackups = [];
  const clearedTeamBackups = [];

  try {
    // 1. 套用走法與結算
    if (!def) {
      u.r = mv.r; u.c = mv.c;
    } else if (out.kind === 'kill') {
      u.r = mv.r; u.c = mv.c;
      def.alive = false;
      if (def.heroId === 'p_wo' && !def.skillSealed) u.skillSealed = true;
    } else if (out.kind === 'mutual') {
      u.alive = false;
      def.alive = false;
    } else if (out.kind === 'counter') {
      u.alive = false;
      if (out.counterKind === 'agu' && out.jumpTo) {
        def.aguCounterUsed = true;
        def.r = out.jumpTo.r; def.c = out.jumpTo.c;
      }
    } else if (out.kind === 'sub_kill') {
      if (subU) subU.alive = false;
      u.frozenTurns = 1;
    } else if (out.kind === 'bounce') {
      // 彈回原位，棋盤不變
    }

    // 南子魅影：落點上下左右敵子下回合無法吃子
    if (u.alive && u.heroId === 'p_nanzi' && !u.skillSealed && (!def || out.kind === 'kill')) {
      for (const [dr, dc] of [[-1, 0], [1, 0], [0, -1], [0, 1]]) {
        const adj = getUnitAt(u.r + dr, u.c + dc);
        if (adj && adj.team !== u.team) {
          charmedBackups.push({ u: adj, prev: adj.noCaptureTurns });
          adj.noCaptureTurns = 1;
        }
      }
    }

    // 清除行動完畢這一方原本的 1 回合限制
    units.forEach(x => {
      if (x.alive && x.team === u.team && x !== u) {
        if (x.frozenTurns > 0 || x.noCaptureTurns > 0) {
          clearedTeamBackups.push({ u: x, fr: x.frozenTurns, nc: x.noCaptureTurns });
          if (x.frozenTurns > 0) x.frozenTurns--;
          if (x.noCaptureTurns > 0) x.noCaptureTurns--;
        }
      }
    });

    // 預演「下一手是否輪轉卦象」（讓電腦提早看穿第 4 手變卦！）
    if (advanceHexIfDue && !lockedHexId) {
      if (hexCountdown <= 1) {
        hexIndex = (hexIndex + 1) % DATA_HEXAGRAMS.length;
        hexCountdown = HEX_ROTATE_PLIES;
      } else {
        hexCountdown--;
      }
    }

    return fn();
  } finally {
    hexIndex = savedHexIndex;
    hexCountdown = savedHexCountdown;
    u.r = origR; u.c = origC; u.alive = origAlive; u.skillSealed = origSealed; u.frozenTurns = origFrozen;
    if (def) {
      def.alive = defOrigAlive; def.r = defOrigR; def.c = defOrigC; def.aguCounterUsed = defOrigAgu;
    }
    if (subU) subU.alive = subOrigAlive;
    charmedBackups.forEach(b => { b.u.noCaptureTurns = b.prev; });
    clearedTeamBackups.forEach(b => { b.u.frozenTurns = b.fr; b.u.noCaptureTurns = b.nc; });
  }
}

// 計算玩家（'player'）在當前模擬盤面下，下一手能對 AI（'enemy'）造成的最大戰術損失
function computeWorstPlayerReplyLoss() {
  const eKong = units.find(x => x.alive && x.team === 'enemy' && x.heroId === 'p_kong');
  if (!eKong) return 999999;

  const pUnits = units.filter(x => x.alive && x.team === 'player');
  let maxLoss = 0;

  for (const p of pUnits) {
    const mvs = getLegalMoves(p);
    for (const m of mvs) {
      if (!m.target || !m.outcome) continue;
      const k = m.outcome.kind;
      // 免疫、彈回、被我方反殺 -> 對玩家無效或玩家自爆，不構成威脅！
      if (k === 'immune' || k === 'bounce' || k === 'counter') continue;

      const vic = m.target;
      if (k === 'kill') {
        if (vic.heroId === 'p_kong') return 950000; // 下一手我方孔子會被斬首（包含子夏穿透顏徵在／艮卦／坤卦、泰山婦人穿透艮卦／坤卦、子游破太極！）
        let loss = aiUnitValue(vic);
        // 簡易檢查：若玩家吃下此格後，AI 能否反吃該玩家棋子（考慮反殺／免疫）
        const pOrigR = p.r, pOrigC = p.c;
        p.r = m.r; p.c = m.c; vic.alive = false;
        const aiRecap = getRealThreatsOnUnit(p, 'enemy');
        vic.alive = true; p.r = pOrigR; p.c = pOrigC;
        if (aiRecap.length > 0) {
          // 可反吃回來，淨損失為「被吃子價值 - 反吃對方子價值的 75%」
          const bestRecapKind = aiRecap.some(t => t.outcome.kind === 'kill') ? 'kill' : aiRecap[0].outcome.kind;
          const pVal = aiUnitValue(p);
          if (bestRecapKind === 'kill') {
            loss = Math.max(0, loss - pVal * 0.78);
          }
        } else {
          // 白吃（無法反吃）額外加重威脅係數
          loss *= 1.08;
        }
        if (loss > maxLoss) maxLoss = loss;
      } else if (k === 'mutual') {
        if (vic.heroId === 'p_kong') return 950000;
        const net = aiUnitValue(vic) - aiUnitValue(p) * 0.85;
        if (net > maxLoss) maxLoss = net;
      } else if (k === 'sub_kill') {
        // 閔子騫替死：損失閔子騫，但玩家該棋子被凍結 1 回合（小補償）
        const subLoss = Math.max(0, aiUnitValue(m.outcome.subUnit) - 65);
        if (subLoss > maxLoss) maxLoss = subLoss;
      }
    }
  }
  return maxLoss;
}

// 評估全盤靜態局勢（從 AI 'enemy' 視角，分數越高對 AI 越有利）
function evaluateBoardForAi() {
  const eKong = units.find(x => x.alive && x.team === 'enemy' && x.heroId === 'p_kong');
  const pKong = units.find(x => x.alive && x.team === 'player' && x.heroId === 'p_kong');
  if (!eKong) return -999999;
  if (!pKong) return 999999;

  const hex = getHex().id;
  const pZixiaAlive = units.some(x => x.alive && x.team === 'player' && x.heroId === 'p_zixia' && !x.skillSealed);
  const pGongAlive = units.some(x => x.alive && x.team === 'player' && x.heroId === 'p_gong');
  const pTaishanAlive = units.some(x => x.alive && x.team === 'player' && x.heroId === 'p_taishan' && !x.skillSealed);
  const pZiyouAlive = units.some(x => x.alive && x.team === 'player' && x.heroId === 'p_ziyou' && !x.skillSealed);

  let score = 0;

  for (const u of units) {
    if (!u.alive) continue;
    const sign = (u.team === 'enemy') ? 1 : -1;
    let val = aiUnitValue(u);

    // 陣位與過河進攻價值
    if (u.pieceType === 'pawn' && hasCrossedRiver(u)) val += 55;
    if (u.pieceType !== 'king' && u.pieceType !== 'advisor' && u.pieceType !== 'elephant') {
      const targetKing = (u.team === 'enemy') ? pKong : eKong;
      const dist = manhattan(u.r, u.c, targetKing.r, targetKing.c);
      val += Math.max(0, 12 - dist) * (u.pieceType === 'cannon' ? 4 : 9);
    }

    // 精細規則連動：太極護體（但明白乾卦陽棋／子夏／子游可破，不會盲目高估）
    if (hasTaijiGuard(u)) {
      let taijiBonus = (hex === 'dui') ? 52 : 40;
      if (hex === 'qian') taijiBonus *= 0.35;
      if (u.team === 'enemy' && (pZixiaAlive || pZiyouAlive)) taijiBonus *= 0.65;
      val += taijiBonus;
    }

    // 顏徵在護帥／護大子：對抗子貢炮價值極高，但對子夏無效！
    if (u.team === 'enemy' && u.heroId === 'p_yanzhengzai' && !u.skillSealed) {
      const adjAllies = getOrthogonalAllies(u);
      const guardsKing = adjAllies.some(a => a.heroId === 'p_kong');
      if (guardsKing) val += pGongAlive ? 58 : 15;
      if (pZixiaAlive && guardsKing) {
        // 牢記：顏徵在不防子夏！若玩家子夏跟孔子同線且中間隔 1 子，絕對不能掉以輕心
        val -= 10;
      }
    }

    // 閔子騫貼身護帥／護車（但明白子夏與泰山婦人無視替死）
    if (u.team === 'enemy' && u.heroId === 'p_min' && !u.skillSealed) {
      const adjAllies = getOrthogonalAllies(u);
      if (adjAllies.some(a => a.heroId === 'p_kong' || PIECE_TYPES[a.pieceType].isMajor)) {
        val += (pZixiaAlive || pTaishanAlive) ? 28 : 55;
      }
    }

    // 狀態懲罰（凍結／魅影禁吃）
    if (u.frozenTurns > 0) val -= 95;
    if (u.noCaptureTurns > 0) val -= 85;

    score += sign * val;
  }

  return score;
}

function chooseAiPostMove(u, options) {
  if (!options || !options.length) return null;
  const baseEval = evaluateBoardForAi() - computeWorstPlayerReplyLoss();
  let bestOpt = null;
  let bestScore = baseEval; // 預設：停留原位的分數

  for (const opt of options) {
    const origR = u.r, origC = u.c;
    u.r = opt.r; u.c = opt.c;
    const sc = evaluateBoardForAi() - computeWorstPlayerReplyLoss() + (checkKingUnderThreat('player') ? 160 : 0);
    u.r = origR; u.c = origC;
    if (sc > bestScore + 10) {
      bestScore = sc;
      bestOpt = opt;
    }
  }
  return bestOpt;
}

function scoreAiCandidateMoveFast(u, mv, tier) {
  const myVal = aiUnitValue(u);
  const isFullOpening = (activeMatch && activeMatch.mode !== 'puzzle' && plyCount <= 8);
  let sc = 0;

  if (mv.target && mv.outcome) {
    const tVal = aiUnitValue(mv.target);
    const k = mv.outcome.kind;
    if (k === 'immune') return -99999;
    if (k === 'bounce') return -240;
    if (k === 'counter') return -myVal * 1.6 - 400; // 嚴禁白白撞死在反殺上
    if (k === 'mutual') {
      sc += (tVal - myVal) * 1.1;
    } else if (k === 'sub_kill') {
      sc += aiUnitValue(mv.outcome.subUnit) - 180;
    } else if (k === 'kill') {
      if (mv.target.heroId === 'p_kong') return 999999; // 直接斬首孔子！
      sc += tVal;
      // 優先斬殺「無視防禦」的敵方破盾手（子夏／泰山婦人／子游）
      if (mv.target.heroId === 'p_zixia' && !mv.target.skillSealed) sc += 120;
      if (mv.target.heroId === 'p_taishan' && !mv.target.skillSealed) sc += 65;
      // 避免用我方高價值技能大將去吃宰我而被永久封技
      if (mv.target.heroId === 'p_wo' && !mv.target.skillSealed && myVal >= 450) sc -= 185;
    }
  }

  // 推進與控中加分
  const pKong = units.find(x => x.alive && x.team === 'player' && x.heroId === 'p_kong');
  if (pKong && u.pieceType !== 'king' && u.pieceType !== 'advisor' && u.pieceType !== 'elephant') {
    const dBefore = manhattan(u.r, u.c, pKong.r, pKong.c);
    const dAfter = manhattan(mv.r, mv.c, pKong.r, pKong.c);
    const advW = (u.pieceType === 'cannon') ? 4 : 10;
    sc += (dBefore - dAfter) * advW;
  }

  // 9F / 10F 完整對弈開局棋理：當頭炮、屏風馬、出直車、補仕飛相
  if (isFullOpening && !mv.target) {
    if (u.pieceType === 'cannon' && mv.c === 4 && mv.r <= 4) sc += 75;
    if (u.pieceType === 'horse' && u.r === 0 && mv.r === 2 && (mv.c === 2 || mv.c === 6)) sc += 82;
    if (u.pieceType === 'chariot' && u.r === 0 && (u.c === 0 || u.c === 8) && (mv.r >= 1 || mv.c === 1 || mv.c === 7)) sc += 58;
    if ((u.pieceType === 'advisor' || u.pieceType === 'elephant') && mv.r <= 2 && mv.c === 4) sc += 34;
  }

  // 嚴禁 9F / 10F 開局炮直接跳底換馬／送頭！
  if (isFullOpening && u.pieceType === 'cannon' && mv.target && mv.target.pieceType !== 'chariot' && mv.target.pieceType !== 'king') {
    const safeCheck = withSimulatedMove(u, mv, false, () => getRealThreatsOnUnit(u, 'player').length === 0);
    if (!safeCheck) return -3500;
  }

  // 南子【魅影傾澤】：落點貼近敵方大子（能封鎖其下回合吃子）加分！
  if (u.heroId === 'p_nanzi' && !u.skillSealed) {
    for (const [dr, dc] of [[-1, 0], [1, 0], [0, -1], [0, 1]]) {
      const adj = getUnitAt(mv.r + dr, mv.c + dc);
      if (adj && adj.team === 'player' && adj.id !== mv.target?.id) {
        sc += PIECE_TYPES[adj.pieceType].isMajor ? 115 : 35;
      }
    }
  }

  // 快速 1 步安全檢驗（使用精準 getRealThreatsOnUnit，徹底修正原本仲弓／太極／顏徵在對子夏的誤判！）
  const quickCheck = withSimulatedMove(u, mv, true, () => {
    const stillChecked = Boolean(checkKingUnderThreat('enemy'));
    const createsCheck = Boolean(checkKingUnderThreat('player'));
    const realThreats = u.alive ? getRealThreatsOnUnit(u, 'player') : [];
    return { stillChecked, createsCheck, realThreats };
  });

  if (quickCheck.stillChecked) sc -= 6000;
  if (quickCheck.createsCheck) sc += 200;

  if (quickCheck.realThreats.length > 0) {
    // 這裡的 realThreats 已經過引擎 evaluateCaptureOutcome 過濾（必為真能打穿防禦的殺招，例如子夏穿顏徵在／仲弓／太極！）
    const worstThreat = quickCheck.realThreats[0];
    if (worstThreat.outcome.kind === 'kill') {
      const riskMul = (tier === 'puzzle') ? 0.95 : 1.15;
      sc -= myVal * riskMul;
      if (mv.target && aiUnitValue(mv.target) < myVal) {
        sc -= (myVal - aiUnitValue(mv.target)) * 0.8 + 120;
      }
    } else if (worstThreat.outcome.kind === 'mutual') {
      const attVal = aiUnitValue(worstThreat.attacker);
      if (myVal > attVal) sc -= (myVal - attVal) * 1.1;
    } else if (worstThreat.outcome.kind === 'sub_kill') {
      sc -= 260;
    }
  } else if (mv.target && mv.outcome && mv.outcome.kind === 'kill') {
    sc += 95; // 無傷白吃額外獎勵
  }

  return sc + (Math.random() * 6);
}

// 評估三大主動絕技（孔子切卦 / 顏回復活 / 子貢換位救帥偷渡），與一般走法同台競分
function evaluateBestAiActiveSkill(tier, bestMoveTotalScore) {
  const myUnits = units.filter(u => u.alive && u.team === 'enemy');
  const candidates = [];
  const baseReplyLoss = computeWorstPlayerReplyLoss();

  // 1. 顏回【一簞食】復活最強陣亡大將
  if (tier !== 'puzzle') {
    const hui = myUnits.find(u => u.heroId === 'p_hui' && u.activeUsesLeft > 0 && !u.skillSealed);
    const spots = hui ? getEmptyPalaceSpots('enemy') : [];
    if (hui && spots.length > 0 && graveyard.enemy.length > 0) {
      const deadList = graveyard.enemy.filter(hid => hid !== 'p_kong');
      // 挑選最高戰略價值陣亡棋子（子夏 > 車 > 炮 > 馬／仲弓）
      let bestHid = null, bestDeadVal = 0;
      deadList.forEach(hid => {
        const fakeU = { heroId: hid, team: 'enemy', pieceType: DATA_UNITS[hid].pieceType, alive: true, r: spots[0].r, c: spots[0].c, skillSealed: false, aguCounterUsed: false, activeUsesLeft: 0 };
        const dv = aiUnitValue(fakeU);
        if (dv > bestDeadVal) { bestDeadVal = dv; bestHid = hid; }
      });
      if (bestHid && bestDeadVal >= 450) {
        const deadUnit = units.find(x => x.team === 'enemy' && x.heroId === bestHid);
        if (deadUnit) {
          const prevR = deadUnit.r, prevC = deadUnit.c;
          deadUnit.alive = true; deadUnit.r = spots[0].r; deadUnit.c = spots[0].c;
          const revScore = evaluateBoardForAi() - computeWorstPlayerReplyLoss() + 45;
          deadUnit.alive = false; deadUnit.r = prevR; deadUnit.c = prevC;
          candidates.push({ type: 'revive', huiId: hui.id, heroId: bestHid, score: revScore });
        }
      }
    }
  }

  // 2. 孔子【韋編三絕】精算八純卦（可救帥、可破反殺、可彈回敵攻！）
  if (tier === 'master' && !lockedHexId) {
    const kong = myUnits.find(u => u.heroId === 'p_kong' && u.activeUsesLeft > 0 && !u.skillSealed);
    if (kong) {
      const savedHex = hexIndex, savedCd = hexCountdown;
      for (let hIdx = 0; hIdx < DATA_HEXAGRAMS.length; hIdx++) {
        if (hIdx === savedHex) continue;
        hexIndex = hIdx;
        hexCountdown = HEX_ROTATE_PLIES;
        const replyLoss = computeWorstPlayerReplyLoss();
        // 切卦佔 1 手，僅當能救帥（原本會被將死）或大幅逆轉局勢時才發動
        const hScore = evaluateBoardForAi() - replyLoss - 120;
        if (baseReplyLoss >= 500000 && replyLoss < 100000) {
          // 神級切卦救帥（例如切艮卦擋非子夏/泰山將軍、切坤卦彈回陰棋將軍）！
          candidates.push({ type: 'hex_flip', unit: kong, hexIdx: hIdx, score: hScore + 800 });
        } else if (hScore > bestMoveTotalScore + 180) {
          candidates.push({ type: 'hex_flip', unit: kong, hexIdx: hIdx, score: hScore });
        }
      }
      hexIndex = savedHex; hexCountdown = savedCd;
    }
  }

  // 3. 子貢【以財易卦】換位（僅限合法非帥友軍，如坎卦漲水時把戰車／馬／泰山空投渡河！）
  if (tier !== 'puzzle') {
    const gong = myUnits.find(u => u.heroId === 'p_gong' && u.activeUsesLeft > 0 && !u.skillSealed);
    if (gong) {
      for (const ally of myUnits) {
        if (!canSwapWithGong(gong, ally)) continue;
        // 僅評估高價值換位對象：車／馬／炮／泰山婦人（嚴禁換孔子！）
        if (!PIECE_TYPES[ally.pieceType].isMajor && ally.heroId !== 'p_taishan') continue;
        const gr = gong.r, gc = gong.c, ar = ally.r, ac = ally.c;
        gong.r = ar; gong.c = ac; ally.r = gr; ally.c = gc;
        const swReply = computeWorstPlayerReplyLoss();
        const swScore = evaluateBoardForAi() - swReply - 90;
        gong.r = gr; gong.c = gc; ally.r = ar; ally.c = ac;
        if (baseReplyLoss >= 500000 && swReply < 100000) {
          candidates.push({ type: 'swap', gongId: gong.id, allyId: ally.id, score: swScore + 750 });
        } else if (swScore > bestMoveTotalScore + 220) {
          candidates.push({ type: 'swap', gongId: gong.id, allyId: ally.id, score: swScore });
        }
      }
    }
  }

  if (!candidates.length) return null;
  candidates.sort((a, b) => b.score - a.score);
  return candidates[0];
}


// ---- 暗棋專屬 AI 大腦（聰明翻牌、避開反殺地雷、善用子夏盲狙與阿谷透視） ----
async function runDarkAiSingleMove() {
  if (!isAiMode() || gameState !== STATE.TURN || activeTeam !== 'enemy' || aiBusy) return;
  aiBusy = true;
  try {
    const myRev = units.filter(u => u.alive && u.revealed && u.team === 'enemy');
    const unrev = units.filter(u => u.alive && !u.revealed);
    const actions = [];

    // 1. 評估所有明棋的合法走法與吃子
    for (const u of myRev) {
      const mvs = getDarkLegalMoves(u);
      const myRank = DARK_PIECE_RANK[u.pieceType] || 1;
      for (const mv of mvs) {
        if (mv.target && mv.outcome) {
          const k = mv.outcome.kind;
          if (k === 'immune') continue;
          let sc = 0;
          if (k === 'counter') {
            sc = -500 - myRank * 100; // 避開仲弓／太極反殺
          } else if (k === 'mutual') {
            const tRank = DARK_PIECE_RANK[mv.target.pieceType] || 1;
            sc = (tRank - myRank) * 110;
          } else if (k === 'sub_kill') {
            sc = 180;
          } else if (k === 'kill') {
            if (!mv.target.revealed) {
              sc = 320; // 子夏盲狙暗棋
            } else {
              const tRank = DARK_PIECE_RANK[mv.target.pieceType] || 1;
              sc = 260 + tRank * 85;
              if (mv.target.heroId === 'p_wo' && !mv.target.skillSealed && myRank >= 4) sc -= 120;
            }
          }
          actions.push({ type: 'move', unit: u, mv, score: sc + Math.random() * 15 });
        } else {
          // 純移動：逃離被大子貼臉威脅，或貼近可吃的目標
          let sc = 25 + Math.random() * 20;
          const origR = u.r, origC = u.c;
          const threatenedBefore = units.some(f => f.alive && f.revealed && f.team === 'player' && getDarkLegalMoves(f).some(m => m.r === origR && m.c === origC && m.outcome && m.outcome.kind === 'kill'));
          u.r = mv.r; u.c = mv.c;
          const threatenedAfter = units.some(f => f.alive && f.revealed && f.team === 'player' && getDarkLegalMoves(f).some(m => m.r === mv.r && m.c === mv.c && m.outcome && m.outcome.kind === 'kill'));
          u.r = origR; u.c = origC;
          if (threatenedBefore && !threatenedAfter) sc += 160 + myRank * 35;
          if (!threatenedBefore && threatenedAfter) sc -= 140 + myRank * 30;
          actions.push({ type: 'move', unit: u, mv, score: sc });
        }
      }
    }

    // 2. 評估翻牌（若坎卦允許翻牌）
    if (unrev.length > 0 && canDarkFlipNow('enemy')) {
      for (const u of unrev) {
        let sc = 155 + Math.random() * 35;
        // 若敵方已透視此格（阿谷透視），優先翻己方大子、避開敵方大子
        if (darkPeekedIds.enemy.has(u.id)) {
          const rVal = DARK_PIECE_RANK[u.pieceType] || 1;
          sc += (u.team === 'enemy') ? (120 + rVal * 25) : (-110 - rVal * 20);
        }
        actions.push({ type: 'flip', unit: u, score: sc });
      }
    }

    if (!actions.length) {
      addLog('🤖 敵軍無路可走，自動換手！', 'info');
      await finalizeTurnAfterAction('enemy');
      return;
    }

    actions.sort((a, b) => b.score - a.score);
    const pick = actions[0];
    await sleep(340);
    if (gameState !== STATE.TURN || activeTeam !== 'enemy') return;
    if (pick.type === 'flip') {
      await executeDarkFlip(pick.unit, true);
    } else {
      await executeMove(pick.unit, pick.mv.r, pick.mv.c, true);
    }
  } catch (err) {
    console.error('Dark AI err:', err);
  } finally {
    aiBusy = false;
  }
}

async function runAiSingleMove() {
  if (isDarkChessMode()) return runDarkAiSingleMove();
  if (!isAiMode() || gameState !== STATE.TURN || activeTeam !== 'enemy' || aiBusy) return;
  aiBusy = true;
  try {
    const tier = activeMatch?.aiTier || 'medium';
    const myUnits = units.filter(u => u.alive && u.team === 'enemy');

    // 第一階段：收集全部合法走法並快速評分
    const allCandidates = [];
    for (const u of myUnits) {
      const mvs = getLegalMoves(u);
      for (const mv of mvs) {
        if (mv.target && mv.outcome && mv.outcome.kind === 'immune') continue;
        // 若直接一步斬首玩家孔子，立刻出招！
        if (mv.target && mv.target.heroId === 'p_kong' && mv.outcome && mv.outcome.kind === 'kill') {
          focusCameraOn(u.r, u.c);
          spawnFloatText(u.r, u.c, `${u.name}斬首！`, 'dmg');
          await sleep(260);
          if (gameState !== STATE.TURN || activeTeam !== 'enemy') return;
          await executeMove(u, mv.r, mv.c, true);
          return;
        }
        const fastSc = scoreAiCandidateMoveFast(u, mv, tier);
        allCandidates.push({ unit: u, mv, fastSc });
      }
    }

    if (!allCandidates.length) {
      addLog('🤖 敵軍全數受制無法移動，自動換手！', 'info');
      await finalizeTurnAfterAction('enemy');
      return;
    }

    // 第二階段：取前 K 名候選步，執行「精準 2 層戰術預演（含下回合變卦＋所有名將破防例外）」
    allCandidates.sort((a, b) => b.fastSc - a.fastSc);
    const topK = (tier === 'master') ? 14 : ((tier === 'medium') ? 9 : 7);
    const shortlist = allCandidates.slice(0, topK);

    let best = null;
    for (const cand of shortlist) {
      const deepScore = withSimulatedMove(cand.unit, cand.mv, true, () => {
        const boardVal = evaluateBoardForAi();
        const worstReply = computeWorstPlayerReplyLoss();
        // 保留少許開局棋理與將軍獎勵作為平手決勝分
        const tieBreak = (cand.fastSc * 0.12) + (checkKingUnderThreat('player') ? 140 : 0);
        return boardVal - worstReply + tieBreak;
      });
      if (!best || deepScore > best.score) {
        best = { unit: cand.unit, mv: cand.mv, score: deepScore };
      }
    }

    // 第三階段：比較「主動絕技（孔子切卦／顏回復活／子貢換位）」是否優於最佳走棋
    const bestSkill = evaluateBestAiActiveSkill(tier, best ? best.score : -999999);
    if (bestSkill && (!best || bestSkill.score > best.score)) {
      if (bestSkill.type === 'revive') {
        const hui = getUnitById(bestSkill.huiId);
        if (hui) focusCameraOn(hui.r, hui.c);
        await sleep(240);
        if (gameState !== STATE.TURN || activeTeam !== 'enemy') return;
        await executeActiveRevive(bestSkill.huiId, bestSkill.heroId, true);
        return;
      } else if (bestSkill.type === 'hex_flip') {
        focusCameraOn(bestSkill.unit.r, bestSkill.unit.c);
        await sleep(240);
        if (gameState !== STATE.TURN || activeTeam !== 'enemy') return;
        await executeActiveHexFlip(bestSkill.unit, bestSkill.hexIdx, true);
        return;
      } else if (bestSkill.type === 'swap') {
        const g = getUnitById(bestSkill.gongId);
        if (g) focusCameraOn(g.r, g.c);
        await sleep(240);
        if (gameState !== STATE.TURN || activeTeam !== 'enemy') return;
        await executeActiveSwap(bestSkill.gongId, bestSkill.allyId, true);
        return;
      }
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

let arenaSelectedMode = 'classic'; // 'classic' | 'dark'
function setArenaMode(mode) {
  arenaSelectedMode = (mode === 'dark') ? 'dark' : 'classic';
  AudioManager.play('click');
  const bClassic = document.getElementById('arenaModeBtn_classic');
  const bDark = document.getElementById('arenaModeBtn_dark');
  const bAi = document.getElementById('btnArenaQuickAi');
  if (bClassic) bClassic.classList.toggle('active', arenaSelectedMode === 'classic');
  if (bDark) bDark.classList.toggle('active', arenaSelectedMode === 'dark');
  if (bAi) {
    bAi.textContent = arenaSelectedMode === 'dark'
      ? '🤖 單機快速對弈（11F 半盤暗棋）'
      : '🤖 單機快速對弈（15v15 陰陽演武）';
  }
}
function startArenaQuickAi() {
  closeOnlineArenaModal();
  startTowerFloor(arenaSelectedMode === 'dark' ? 11 : 9);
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
    const isDark = (arenaSelectedMode === 'dark');
    const startHexIdx = Math.floor(Math.random() * DATA_HEXAGRAMS.length);
    const rRef = db.ref(`rooms/${code}`);
    const payload = { status: 'waiting', gameType: isDark ? 'dark_v5' : 'xiangqi_v5', createdAt: Date.now(), startHexIdx };
    if (isDark) payload.darkDeck = generateDarkChessDeck();
    await rRef.set(payload);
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
        startOnlineMatch(v.startHexIdx || 0, false, false, v.gameType === 'dark_v5' ? 'dark' : 'classic', v.darkDeck || null);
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
    if (v.status === 'ended') { if (msg) msg.textContent = `✕ 房間 ${code} 對弈已結束`; return; }
    if (v.status === 'ready') {
      // 支援輸入原房號直接重連回斷線對局！
      const saved = loadOnlineSession();
      let rejoinTeam = (saved && saved.code === code) ? saved.team : null;
      if (!rejoinTeam && v.presence) {
        if (v.presence.enemy && v.presence.enemy.online === false) rejoinTeam = 'enemy';
        else if (v.presence.player && v.presence.player.online === false) rejoinTeam = 'player';
      }
      if (rejoinTeam) {
        AudioManager.play('taiji');
        stopArenaShowcase();
        closeModal('onlineArenaModal');
        await reconnectToOnlineRoom(code, rejoinTeam, v);
        return;
      }
      if (msg) msg.textContent = `✕ 房間 ${code} 正在對弈中（無離線空位）`;
      return;
    }
    if (v.status !== 'waiting') { if (msg) msg.textContent = `✕ 房間 ${code} 無法加入`; return; }
    await rRef.update({ status: 'ready' });
    onlineRoom.enabled = true; onlineRoom.roomCode = code; onlineRoom.myTeam = 'enemy'; onlineRoom.roomRef = rRef;
    AudioManager.play('taiji');
    stopArenaShowcase();
    closeModal('onlineArenaModal');
    startOnlineMatch(v.startHexIdx || 0, false, false, v.gameType === 'dark_v5' ? 'dark' : 'classic', v.darkDeck || null);
  } catch (err) {
    cleanupOnlineListeners(false);
    if (msg) msg.textContent = `加入失敗：${err.message || err}`;
  }
}

function setOnlineNetBanner(mode, text = '') {
  const el = document.getElementById('xqNetBanner');
  const txt = document.getElementById('xqNetBannerText');
  const btn = document.getElementById('xqNetRetryBtn');
  if (!el || !txt) return;
  if (mode === 'hide') {
    el.classList.remove('show', 'reconnected');
    return;
  }
  txt.textContent = text;
  el.classList.toggle('reconnected', mode === 'ok');
  if (btn) btn.style.display = (mode === 'offline') ? '' : 'none';
  el.classList.add('show');
}

function startOnlineMatch(startHexIdx, skipDiv = false, skipAttachEvents = false, variant = 'classic', darkDeck = null) {
  onlineRoom.seq = 0; onlineRoom.seenKeys.clear(); onlineRoom.queue = []; onlineRoom.queueBusy = false; onlineRoom.pendingSnapshot = null;
  onlineRoom.selfOnline = true;
  setOnlineNetBanner('hide');
  saveOnlineSession(onlineRoom.roomCode, onlineRoom.myTeam);
  if (!skipAttachEvents) {
    attachOnlineEventsListener(onlineRoom.roomRef);
  }
  attachOnlineSnapshotListener(onlineRoom.roomRef);
  setupOnlinePresence();
  bindOnlineRecoveryHooks();
  launchXiangqiMatch({
    mode: 'online',
    variant,
    darkDeck,
    title: `${variant === 'dark' ? '暗棋跨機對弈' : '跨機對弈'}（房號 ${onlineRoom.roomCode}）`,
    presetHexIdx: startHexIdx,
    skipDivination: skipDiv,
    tip: onlineRoom.myTeam === 'player' ? '房主請先親手擲卦定先後手與天時！' : '靜候房主擲卦定先後手與天時！'
  });
}

function attachOnlineEventsListener(rRef) {
  if (!rRef) return;
  if (onlineRoom.eventsRef && onlineRoom.eventsHandler) {
    onlineRoom.eventsRef.off('child_added', onlineRoom.eventsHandler);
  }
  const evRef = rRef.child('events');
  onlineRoom.eventsRef = evRef;
  onlineRoom.eventsHandler = evRef.on('child_added', snap => {
    const k = snap.key, ev = snap.val();
    if (!ev || onlineRoom.seenKeys.has(k)) return;
    onlineRoom.seenKeys.add(k);
    if (ev.sender === onlineRoom.myTeam) return;
    onlineRoom.queue.push(ev);
    processOnlineQueue();
  });
}

// 乾淨無重複事件重播的斷線重連入口
async function reconnectToOnlineRoom(code, myTeam, roomVal) {
  const db = getFirebaseDb();
  if (!db) return;
  cleanupOnlineListeners(false, true);
  const rRef = db.ref(`rooms/${code}`);
  onlineRoom.enabled = true;
  onlineRoom.roomCode = code;
  onlineRoom.myTeam = myTeam;
  onlineRoom.roomRef = rRef;

  const hasSnap = Boolean(roomVal && roomVal.snapshot && Array.isArray(roomVal.snapshot.units));
  const hasDiv = Boolean(roomVal && roomVal.divination && roomVal.divination.result);
  const skipDiv = hasSnap || hasDiv;

  // 1. 先載入場景但暫不掛載 child_added，避免歷史事件重複播放！
  startOnlineMatch(roomVal?.startHexIdx || 0, skipDiv, true, roomVal?.gameType === 'dark_v5' ? 'dark' : 'classic', roomVal?.darkDeck || null);

  // 2. 先讀取既有 events 全部塞進 seenKeys（防重播歷史舊棋步）
  try {
    const evSnap = await rRef.child('events').once('value');
    const evMap = evSnap.val() || {};
    let hasForfeitFromFoe = false;
    Object.keys(evMap).forEach(k => {
      onlineRoom.seenKeys.add(k);
      const ev = evMap[k];
      if (ev && ev.seq > onlineRoom.seq) onlineRoom.seq = ev.seq;
      if (ev && ev.type === 'forfeit' && ev.sender !== myTeam) hasForfeitFromFoe = true;
    });
    if (hasForfeitFromFoe) {
      clearOnlineSession();
      gameState = STATE.GAME_OVER;
      document.getElementById('endTitle').textContent = '🏆 對手已認輸・不戰而勝！';
      document.getElementById('endSubtitle').textContent = '對方在你離線期間已撤退離場。';
      document.getElementById('endOverlay').classList.add('show');
      return;
    }
  } catch (e) {}

  // 3. 還原最新快照（或已完成的卜卦結果）
  if (hasSnap) {
    applyOnlineSnapshot(roomVal.snapshot);
  } else if (hasDiv) {
    hexIndex = (typeof roomVal.divination.hexIdx === 'number') ? roomVal.divination.hexIdx : 0;
    activeTeam = (roomVal.divination.result === 'yang') ? 'player' : 'enemy';
    awaitingOpeningDivination = false;
    gameState = STATE.TURN;
    renderAll();
  }

  // 4. 歷史事件已去重，現在安全掛載即時事件監聽
  attachOnlineEventsListener(rRef);
  if (typeof showBriefToast === 'function') {
    showBriefToast(`⚡ 已重連房號 ${code}（第 ${plyCount} 手）`, 2200);
  }
  addLog(`⚡ 已成功重連至房號 ${code}（目前第 ${plyCount} 手）！`, 'taiji');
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
    revealed: u.revealed, justRevealedTurns: u.justRevealedTurns || 0,
    skillSealed: u.skillSealed, frozenTurns: u.frozenTurns, noCaptureTurns: u.noCaptureTurns
  }));
  onlineRoom.roomRef.child('snapshot').set({
    sender: onlineRoom.myTeam,
    seq: onlineRoom.seq, plyCount, activeTeam, hexIndex, hexCountdown, darkSidesAssigned, graveyard, units: cleanUnits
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
  if (typeof sn.darkSidesAssigned === 'boolean') darkSidesAssigned = sn.darkSidesAssigned;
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
  awaitingOpeningDivination = false;
  gameState = STATE.TURN;
  const chk = checkKingUnderThreat(activeTeam);
  checkedKingPos = chk ? { r: chk.king.r, c: chk.king.c } : null;
  renderAll();
}

let _recoveryInFlight = false;
async function recoverOnlineConnection(manual = false) {
  if (!isOnlineMode() || !onlineRoom.roomRef || gameState === STATE.GAME_OVER || _recoveryInFlight) return;
  _recoveryInFlight = true;
  try {
    const db = getFirebaseDb();
    if (db && typeof db.goOnline === 'function') db.goOnline();
    if (manual) setOnlineNetBanner('offline', '🔄 正在重新連線並同步棋盤…');

    const myPres = onlineRoom.roomRef.child(`presence/${onlineRoom.myTeam}`);
    myPres.onDisconnect().set({ online: false, ts: Date.now() }).catch(() => {});
    await myPres.set({ online: true, ts: Date.now() }).catch(() => {});

    // 同步雲端最新房間狀態與快照
    const roomSnap = await onlineRoom.roomRef.once('value');
    const v = roomSnap.val();
    if (!v) return;
    if (v.events) {
      let foeForfeit = false;
      Object.keys(v.events).forEach(k => {
        onlineRoom.seenKeys.add(k);
        const ev = v.events[k];
        if (ev && ev.type === 'forfeit' && ev.sender !== onlineRoom.myTeam) foeForfeit = true;
      });
      if (foeForfeit) {
        clearOnlineSession();
        gameState = STATE.GAME_OVER;
        setOnlineNetBanner('hide');
        document.getElementById('endTitle').textContent = '🏆 對手認輸・不戰而勝！';
        document.getElementById('endSubtitle').textContent = '對方已主動撤退離場。';
        document.getElementById('endOverlay').classList.add('show');
        return;
      }
    }
    if (v.snapshot && Array.isArray(v.snapshot.units)) {
      const sn = v.snapshot;
      if (manual || (sn.plyCount || 1) > plyCount || ((sn.plyCount || 1) === plyCount && (sn.activeTeam !== activeTeam || sn.hexIndex !== hexIndex))) {
        applyOnlineSnapshot(sn);
      }
    }
    setOnlineNetBanner('ok', `✅ 已重新連線（第 ${plyCount} 手）`);
    setTimeout(() => setOnlineNetBanner('hide'), 1800);
    if (manual && typeof showBriefToast === 'function') {
      showBriefToast(`✅ 棋盤已同步至第 ${plyCount} 手`, 1800);
    }
  } catch (e) {
    if (manual) setOnlineNetBanner('offline', '🔴 重連失敗，請確認網路後再點重連');
  } finally {
    _recoveryInFlight = false;
  }
}

async function manualSyncOnlineBoard() {
  if (!isOnlineMode() || !onlineRoom.roomRef) {
    if (typeof showBriefToast === 'function') showBriefToast('目前非連線對弈模式', 1600);
    return;
  }
  await recoverOnlineConnection(true);
}

let _onlineRecoveryHooksBound = false;
function bindOnlineRecoveryHooks() {
  if (_onlineRecoveryHooksBound) return;
  _onlineRecoveryHooksBound = true;
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible' && isOnlineMode() && currentScene === 'battle' && gameState !== STATE.GAME_OVER) {
      recoverOnlineConnection(false);
    }
  });
  window.addEventListener('online', () => {
    if (isOnlineMode() && currentScene === 'battle' && gameState !== STATE.GAME_OVER) {
      recoverOnlineConnection(false);
    }
  });
  window.addEventListener('offline', () => {
    if (isOnlineMode() && currentScene === 'battle' && gameState !== STATE.GAME_OVER) {
      setOnlineNetBanner('offline', '🔴 網路已中斷，等待恢復自動重連…');
    }
  });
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
        if (typeof ev.hexIndex === 'number' && ev.type === 'move') hexIndex = ev.hexIndex;
        if (typeof ev.hexCountdown === 'number' && ev.type === 'move') hexCountdown = ev.hexCountdown;
        if (ev.type === 'forfeit') {
          clearOnlineSession();
          if (onlineRoom.roomRef) onlineRoom.roomRef.update({ status: 'ended' }).catch(() => {});
          gameState = STATE.GAME_OVER;
          document.getElementById('endTitle').textContent = '🏆 對手認輸・不戰而勝！';
          document.getElementById('endSubtitle').textContent = '對方已主動撤退離場。';
          document.getElementById('endOverlay').classList.add('show');
          break;
        } else if (ev.type === 'flip') {
          const u = getUnitById(ev.unitId);
          if (u) await executeDarkFlip(u, true);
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
  let everConnected = false;
  onlineRoom.connHandler = onlineRoom.connRef.on('value', s => {
    const connected = Boolean(s.val());
    if (connected) {
      myPres.onDisconnect().set({ online: false, ts: Date.now() }).catch(() => {});
      myPres.set({ online: true, ts: Date.now() }).catch(() => {});
      if (everConnected && !onlineRoom.selfOnline && currentScene === 'battle' && gameState !== STATE.GAME_OVER) {
        recoverOnlineConnection(false);
      } else {
        setOnlineNetBanner('hide');
      }
      everConnected = true;
      onlineRoom.selfOnline = true;
    } else if (everConnected) {
      onlineRoom.selfOnline = false;
      if (currentScene === 'battle' && gameState !== STATE.GAME_OVER) {
        setOnlineNetBanner('offline', '🔴 網路已中斷，正在自動重連…');
      }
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
        if (onlineRoom.roomRef) onlineRoom.roomRef.update({ status: 'ended' }).catch(() => {});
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
    if (!v || v.status !== 'ready') { clearOnlineSession(); return; }
    showInkDialog({
      seal: '連', sealTone: 'info', title: `偵測到未結束的象棋對弈（房號 ${sess.code}）`,
      bodyHtml: `是否立即重連回到房號 <strong>${sess.code}</strong> 的戰局？`,
      actions: [
        { label: '放棄', cls: 'danger', onClick: () => clearOnlineSession() },
        { label: '⚡ 立即重連', cls: 'primary', onClick: () => reconnectToOnlineRoom(sess.code, sess.team, v) }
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
