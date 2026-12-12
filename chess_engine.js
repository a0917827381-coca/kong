// 《論語象棋・墨韻》v5.0 — 象棋走法引擎、反殺預判、處刑演出、限次主動技與勝負判定

const STATE = { TURN: 'TURN', BUSY: 'BUSY', GAME_OVER: 'GAME_OVER' };
const sleep = ms => new Promise(r => setTimeout(r, ms));
const manhattan = (r1, c1, r2, c2) => Math.abs(r1 - r2) + Math.abs(c1 - c2);

let activeMatch = null; // { mode: 'tower'|'online', floor?, aiTier?, lockHex?, title }
let gameState = STATE.TURN;
let activeTeam = 'player'; // 'player' (南軍/紅先) | 'enemy' (北軍/黑後)
let plyCount = 1;
let hexIndex = 0;
let hexCountdown = HEX_ROTATE_PLIES;
let lockedHexId = null;
let awaitingOpeningDivination = false;

let units = [];
let graveyard = { player: [], enemy: [] };
let selectedUnitId = null;
let currentLegalMoves = [];
let postMoveUnitId = null;
let postMoveTargets = [];
let remotePostMovePending = false;
let swapModeUnitId = null;
let swapTargetIds = [];
let lastMoveHighlight = null;
let checkedKingPos = null;
let actionLockBusy = false;

let darkSidesAssigned = false;
let darkPeekedIds = { player: new Set(), enemy: new Set() };

function isDarkChessMode() { return Boolean(activeMatch && activeMatch.variant === 'dark'); }
function getHexList() { return isDarkChessMode() ? DATA_DARK_HEXAGRAMS : DATA_HEXAGRAMS; }
function getHex() { const list = getHexList(); return list[hexIndex] || list[0]; }
function inBounds(r, c) { return r >= 0 && r < ROWS && c >= 0 && c < COLS; }
function isOwnHalf(r, team) { return team === 'player' ? (r >= 5) : (r <= 4); }
function isInPalace(r, c, team) {
  if (c < 3 || c > 5) return false;
  return team === 'player' ? (r >= 7 && r <= 9) : (r >= 0 && r <= 2);
}
function hasCrossedRiver(u) { return !isOwnHalf(u.r, u.team); }
function getUnitAt(r, c) { return units.find(u => u.alive && u.r === r && u.c === c) || null; }
function getUnitById(id) { return units.find(u => u.id === id && u.alive) || null; }

function isOnlineMode() { return Boolean(activeMatch && activeMatch.mode === 'online' && onlineRoom.enabled); }
function isAiMode() { return Boolean(activeMatch && activeMatch.mode === 'tower'); }
function isBoardFlipped() { return Boolean(isOnlineMode() && onlineRoom.myTeam === 'enemy'); }
function toViewPos(r, c) { return isBoardFlipped() ? { r: ROWS - 1 - r, c: COLS - 1 - c } : { r, c }; }
function fromViewPos(vr, vc) { return isBoardFlipped() ? { r: ROWS - 1 - vr, c: COLS - 1 - vc } : { r: vr, c: vc }; }
function isMyFriendlyUnit(u) {
  if (!u) return false;
  return isOnlineMode() ? (u.team === onlineRoom.myTeam) : (u.team === 'player');
}
function isMyControlTurn() {
  if (awaitingOpeningDivination) return false;
  if (isOnlineMode()) return !onlineRoom.isReplaying && !remotePostMovePending && activeTeam === onlineRoom.myTeam;
  return activeTeam === 'player';
}

function getOrthogonalAllies(u) {
  const res = [];
  for (const [dr, dc] of [[-1, 0], [1, 0], [0, -1], [0, 1]]) {
    const o = getUnitAt(u.r + dr, u.c + dc);
    if (o && o.team === u.team && o.id !== u.id && (!isDarkChessMode() || o.revealed)) res.push(o);
  }
  return res;
}

// 陰陽太極護體判定：上下左右貼身 1陽+1陰（孔子雙全算兩者）；兌卦下只需 1 名異性陰陽友軍
function hasTaijiGuard(u) {
  if (!u || !u.alive) return false;
  const allies = getOrthogonalAllies(u);
  if (!allies.length) return false;
  const isDui = (getHex().id === 'dui');
  if (isDui) {
    return allies.some(a => {
      if (a.yinYang === '陽/陰' || u.yinYang === '陽/陰') return true;
      return (u.yinYang.includes('陽') && a.yinYang.includes('陰')) || (u.yinYang.includes('陰') && a.yinYang.includes('陽'));
    });
  }
  if (allies.length < 2) return false;
  let yangOnly = 0, yinOnly = 0, dual = 0;
  allies.forEach(a => {
    if (a.yinYang === '陽/陰') dual++;
    else if (a.yinYang.includes('陽')) yangOnly++;
    else if (a.yinYang.includes('陰')) yinOnly++;
  });
  return (yangOnly >= 1 && yinOnly >= 1) || (dual >= 1 && (yangOnly + yinOnly + dual) >= 2);
}


// ---- 暗棋專屬吃子結算（單一真相來源） ----
function canDarkRankCapture(attacker, defender) {
  if (attacker.pieceType === 'cannon') return true;
  const hex = getHex().id;
  const aOk = !attacker.skillSealed;
  // 兵吃帥（且帥不能吃兵）
  if (attacker.pieceType === 'pawn' && defender.pieceType === 'king') return true;
  if (attacker.pieceType === 'king' && defender.pieceType === 'pawn') return false;
  // 子游：可越階吃仕
  if (attacker.heroId === 'p_ziyou' && aOk && defender.pieceType === 'advisor') return true;
  // 子路：可越階吃相
  if (attacker.heroId === 'p_lu' && aOk && defender.pieceType === 'elephant') return true;

  let aRank = DARK_PIECE_RANK[attacker.pieceType] || 1;
  const dRank = DARK_PIECE_RANK[defender.pieceType] || 1;
  if (hex === 'qian' && attacker.yinYang.includes('陽')) aRank += 1;
  return aRank >= dRank;
}

function evaluateDarkCaptureOutcome(attacker, defender) {
  const hex = getHex().id;
  const aOk = !attacker.skillSealed;
  const dOk = !defender.skillSealed;
  const isZixiaBreak = (attacker.heroId === 'p_zixia' && aOk);
  const isTaishanBreak = (attacker.heroId === 'p_taishan' && aOk);
  const isQianYangBreak = (hex === 'qian' && attacker.yinYang.includes('陽'));
  const isZiyouBreakTaiji = (attacker.heroId === 'p_ziyou' && aOk);
  const isCannon = (attacker.pieceType === 'cannon');

  // 盲狙暗棋（僅子夏可隔山盲狙未翻開暗棋）
  if (!defender.revealed) {
    if (isZixiaBreak) {
      return { kind: 'kill', badge: '🎯 盲狙', reason: '子夏【穿楊雅射】隔山盲狙暗棋！' };
    }
    return { kind: 'immune', badge: '🔒 未翻', reason: '無法直接吃未翻開的暗棋！' };
  }

  // 1. 免疫檢查：艮卦新翻無敵 / 顏徵在免炮 / 坤卦陰棋免高2階秒殺
  if (hex === 'gen' && defender.justRevealedTurns > 0 && !isZixiaBreak && !isTaishanBreak) {
    return { kind: 'immune', badge: '🛡 新翻無敵', reason: '艮卦・剛翻出的棋子免疫被吃 1 回合！' };
  }
  if (isCannon && !isZixiaBreak) {
    const hasMother = getOrthogonalAllies(defender).some(a => a.heroId === 'p_yanzhengzai' && !a.skillSealed);
    if (hasMother) {
      return { kind: 'immune', badge: '🛡 免炮', reason: '顏徵在【聖母慈光】令相鄰友軍免疫炮擊！' };
    }
  }
  if (!isCannon && hex === 'kun' && defender.yinYang.includes('陰') && !isZixiaBreak && !isTaishanBreak) {
    const aR = DARK_PIECE_RANK[attacker.pieceType] || 1;
    const dR = DARK_PIECE_RANK[defender.pieceType] || 1;
    if (aR - dR >= 2) {
      return { kind: 'immune', badge: '🛡 厚德免秒', reason: '坤卦・陰棋免疫被高 2 階以上敵子近戰秒殺！' };
    }
  }

  // 2. 近戰反殺（仲弓反殺大階 / 太極護體）
  if (!isCannon && !isZixiaBreak && !isQianYangBreak) {
    if (defender.heroId === 'p_zhonggong' && dOk) {
      const aR = DARK_PIECE_RANK[attacker.pieceType] || 1;
      if (aR > DARK_PIECE_RANK.elephant) {
        return { kind: 'counter', badge: '⚠ 反殺', reason: '仲弓【泰山石敢當】反殺高階近戰敵子！', counterKind: 'zhonggong' };
      }
    }
    if (hasTaijiGuard(defender) && !isZiyouBreakTaiji) {
      return { kind: 'counter', badge: '⚠ 太極反殺', reason: '陰陽太極護體・驚天反殺！', counterKind: 'taiji' };
    }
  }

  // 3. 同歸於盡（冉伯牛）
  if (defender.heroId === 'p_boniu' && dOk && !isZixiaBreak && !isQianYangBreak) {
    return { kind: 'mutual', badge: '💥 同歸', reason: '冉伯牛【斯疾我承】同歸於盡！' };
  }

  // 4. 替死凍結（閔子騫）
  if (!isZixiaBreak && !isTaishanBreak) {
    const minAlly = getOrthogonalAllies(defender).find(a => a.heroId === 'p_min' && !a.skillSealed);
    if (minAlly) {
      return { kind: 'sub_kill', badge: '❄ 替死', reason: '閔子騫【共患難】替死並凍結兇手 1 回合！', subUnit: minAlly };
    }
  }

  return { kind: 'kill', badge: '⚔ 吃', reason: '一擊必吃！' };
}

function getDarkLegalMoves(u) {
  if (!u || !u.alive || !u.revealed || u.frozenTurns > 0) return [];
  const moves = [];
  const hex = getHex().id;
  const aOk = !u.skillSealed;
  const ortho = [[-1, 0], [1, 0], [0, -1], [0, 1]];
  const diag = [[-1, -1], [-1, 1], [1, -1], [1, 1]];

  // 1. 十字 1 格移動或近戰吃子（巽卦純移動可走 2 格；離卦炮可直接吃相鄰）
  for (const [dr, dc] of ortho) {
    const nr = u.r + dr, nc = u.c + dc;
    if (!inBounds(nr, nc)) continue;
    const occ = getUnitAt(nr, nc);
    if (!occ) {
      moves.push({ r: nr, c: nc, target: null, outcome: null });
      if (hex === 'xun') {
        const nr2 = u.r + dr * 2, nc2 = u.c + dc * 2;
        if (inBounds(nr2, nc2) && !getUnitAt(nr2, nc2)) {
          moves.push({ r: nr2, c: nc2, target: null, outcome: null });
        }
      }
    } else if (occ.revealed && occ.team !== u.team && u.noCaptureTurns <= 0) {
      if (u.pieceType === 'cannon') {
        if (hex === 'li') {
          moves.push({ r: nr, c: nc, target: occ, outcome: evaluateDarkCaptureOutcome(u, occ) });
        }
      } else if (canDarkRankCapture(u, occ)) {
        moves.push({ r: nr, c: nc, target: occ, outcome: evaluateDarkCaptureOutcome(u, occ) });
      }
    }
  }

  // 2. 斜角 1 格：震卦（車/馬可斜走或斜吃）｜泰山婦人（可斜吃）
  const canDiagMove = (hex === 'zhen' && (u.pieceType === 'chariot' || u.pieceType === 'horse'));
  const canDiagCap = canDiagMove || (u.heroId === 'p_taishan' && aOk);
  if (canDiagMove || canDiagCap) {
    for (const [dr, dc] of diag) {
      const nr = u.r + dr, nc = u.c + dc;
      if (!inBounds(nr, nc)) continue;
      const occ = getUnitAt(nr, nc);
      if (!occ) {
        if (canDiagMove) moves.push({ r: nr, c: nc, target: null, outcome: null });
      } else if (canDiagCap && occ.revealed && occ.team !== u.team && u.noCaptureTurns <= 0) {
        if (canDarkRankCapture(u, occ)) {
          moves.push({ r: nr, c: nc, target: occ, outcome: evaluateDarkCaptureOutcome(u, occ) });
        }
      }
    }
  }

  // 3. 炮隔山打牛（隔任意 1 顆明/暗棋，遠程狙殺敵明棋；子夏還可盲狙未翻暗棋！）
  if (u.pieceType === 'cannon' && u.noCaptureTurns <= 0) {
    const isZixia = (u.heroId === 'p_zixia' && aOk);
    for (const [dr, dc] of ortho) {
      let jumped = false;
      for (let st = 1; st < Math.max(ROWS, COLS); st++) {
        const nr = u.r + dr * st, nc = u.c + dc * st;
        if (!inBounds(nr, nc)) break;
        const occ = getUnitAt(nr, nc);
        if (!jumped) {
          if (occ) jumped = true;
        } else {
          if (occ) {
            if (occ.revealed) {
              if (occ.team !== u.team) {
                moves.push({ r: nr, c: nc, target: occ, outcome: evaluateDarkCaptureOutcome(u, occ) });
              }
            } else if (isZixia) {
              moves.push({ r: nr, c: nc, target: occ, outcome: evaluateDarkCaptureOutcome(u, occ) });
            }
            break;
          }
        }
      }
    }
  }
  return moves;
}

function canDarkFlipNow(team) {
  if (!isDarkChessMode()) return false;
  if (getHex().id !== 'kan') return true;
  // 坎卦迷霧禁翻：若己方有任一明棋能走/吃，則禁止翻牌；否則自動解禁防死鎖
  const myRev = units.filter(u => u.alive && u.revealed && u.team === team);
  for (const u of myRev) {
    if (getDarkLegalMoves(u).some(m => !m.outcome || m.outcome.kind !== 'immune')) return false;
  }
  return true;
}

function generateDarkChessDeck() {
  const pool = [];
  ALL_PLAYER_IDS.forEach(hid => {
    pool.push({ heroId: hid, team: 'player' });
    pool.push({ heroId: hid, team: 'enemy' });
  });
  // 32 格座標洗牌，取前 30 格放棋，留 2 個空格
  const coords = [];
  for (let r = 0; r < 8; r++) for (let c = 0; c < 4; c++) coords.push([r, c]);
  for (let i = coords.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [coords[i], coords[j]] = [coords[j], coords[i]];
  }
  for (let i = pool.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [pool[i], pool[j]] = [pool[j], pool[i]];
  }
  return pool.map((p, idx) => ({ heroId: p.heroId, team: p.team, r: coords[idx][0], c: coords[idx][1] }));
}

function buildDarkChessUnits(seedDeck) {
  const deck = Array.isArray(seedDeck) && seedDeck.length === 30 ? seedDeck : generateDarkChessDeck();
  return deck.map(item => {
    const p = createPiece(item.heroId, item.team, item.r, item.c);
    p.revealed = false;
    p.justRevealedTurns = 0;
    if (p.heroId === 'p_kong') p.activeUsesLeft = 1; // 暗棋孔子切卦 1 次
    return p;
  });
}

async function executeDarkFlip(unit, isRemoteOrAi = false) {
  if (actionLockBusy || gameState === STATE.GAME_OVER || !unit || !unit.alive || unit.revealed) return;
  if (!isRemoteOrAi && !canDarkFlipNow(activeTeam)) {
    AudioManager.play('bell');
    spawnFloatText(unit.r, unit.c, '🌫 坎卦禁翻！請移動明棋', 'info');
    return;
  }
  if (isOnlineMode() && !onlineRoom.isReplaying && !isRemoteOrAi) {
    sendOnlineEvent({ type: 'flip', unitId: unit.id, hexIndex, hexCountdown, plyCount });
  }

  actionLockBusy = true;
  gameState = STATE.BUSY;
  selectedUnitId = null; currentLegalMoves = []; swapModeUnitId = null; swapTargetIds = [];
  lastMoveHighlight = { r0: unit.r, c0: unit.c, r1: unit.r, c1: unit.c };

  try {
    // 第一手翻牌決定陣營：若翻到對方色，將全場 30 顆棋子陣營對調，確保翻牌者取得該陣營！
    if (!darkSidesAssigned) {
      if (unit.team !== activeTeam) {
        units.forEach(u => {
          u.team = (u.team === 'player') ? 'enemy' : 'player';
          u.facingLeft = (u.team === 'enemy');
        });
      }
      darkSidesAssigned = true;
      addLog(`☯ 首翻定陣營！${activeTeam === 'player' ? '我方' : '敵方'}翻出【${unit.name}】，雙方陣營確立！`, 'taiji');
    }

    unit.revealed = true;
    if (getHex().id === 'gen') {
      unit.justRevealedTurns = 2; // 艮卦：剛翻開免疫 1 回合
    }

    AudioManager.play('move');
    VfxEngine.spawnRipple(unit.r, unit.c, '#ecd29b', 2, false);
    spawnFloatText(unit.r, unit.c, `${PIECE_TYPES[unit.pieceType].stamp}・${unit.name}`, 'taiji');

    // 阿谷處女暗棋專屬神技：翻開瞬間自動透視上下左右相鄰暗棋！
    if (unit.heroId === 'p_agu' && !unit.skillSealed) {
      let peekCnt = 0;
      for (const [dr, dc] of [[-1, 0], [1, 0], [0, -1], [0, 1]]) {
        const adj = getUnitAt(unit.r + dr, unit.c + dc);
        if (adj && !adj.revealed) {
          darkPeekedIds[activeTeam].add(adj.id);
          peekCnt++;
        }
      }
      if (peekCnt > 0) {
        AudioManager.play('guqin');
        spawnFloatText(unit.r, unit.c, `👁 贈佩透視 ${peekCnt} 枚暗棋！`, 'info');
        addLog(`👁 阿谷處女翻出瞬間發動【贈佩試心】，透視周圍 ${peekCnt} 枚暗棋！`, 'taiji');
      }
    }

    addLog(`${activeTeam === 'player' ? '🔵' : '🔴'} 翻開了【${PIECE_TYPES[unit.pieceType].stamp}・${unit.name}】(${unit.r},${unit.c})。`, activeTeam);
    renderAll();
    await sleep(220);
    await finalizeTurnAfterAction(activeTeam);
  } finally {
    actionLockBusy = false;
  }
}

// 單一真相來源：盤面預告與實際結算 100% 共用此函式
function evaluateCaptureOutcome(attacker, defender) {
  if (isDarkChessMode()) return evaluateDarkCaptureOutcome(attacker, defender);
  const hex = getHex().id;
  const aOk = !attacker.skillSealed;
  const dOk = !defender.skillSealed;
  const isZixiaBreak = (attacker.heroId === 'p_zixia' && aOk);
  const isTaishanBreak = (attacker.heroId === 'p_taishan' && aOk);
  const isQianYangBreak = (hex === 'qian' && attacker.yinYang.includes('陽'));
  const isZiyouBreakTaiji = (attacker.heroId === 'p_ziyou' && aOk);
  const isCannon = (attacker.pieceType === 'cannon');

  // 1. 免疫檢查（艮卦九宮堅壁 / 顏徵在免炮）
  if (hex === 'gen' && isInPalace(defender.r, defender.c, defender.team) && !isZixiaBreak && !isTaishanBreak) {
    return { kind: 'immune', badge: '🛡 免疫', reason: '艮卦・九宮堅壁免疫被吃（僅子夏／泰山婦人可破）！' };
  }
  if (isCannon && !isZixiaBreak) {
    const hasMother = getOrthogonalAllies(defender).some(a => a.heroId === 'p_yanzhengzai' && !a.skillSealed);
    if (hasMother) {
      return { kind: 'immune', badge: '🛡 免炮', reason: '顏徵在【聖母慈光】令相鄰友軍免疫炮擊！' };
    }
  }

  // 2. 格擋彈回（坤卦・己方半場陰棋）
  if (hex === 'kun' && defender.yinYang.includes('陰') && isOwnHalf(defender.r, defender.team) && !isZixiaBreak && !isTaishanBreak) {
    return { kind: 'bounce', badge: '🛡 彈回', reason: '坤卦・己方半場陰棋格擋彈回！' };
  }

  // 3. 近戰反殺（仲弓 / 震卦子路 / 阿谷後跳 / 太極護體）
  if (!isCannon && !isZixiaBreak && !isQianYangBreak) {
    if (defender.heroId === 'p_zhonggong' && dOk) {
      return { kind: 'counter', badge: '⚠ 反殺', reason: '仲弓【泰山石敢當】近戰反殺！', counterKind: 'zhonggong' };
    }
    if (defender.heroId === 'p_lu' && dOk && hex === 'zhen') {
      return { kind: 'counter', badge: '⚠ 反殺', reason: '震卦・子路【暴虎馮河】反殺！', counterKind: 'lu_zhen' };
    }
    if (defender.heroId === 'p_agu' && dOk && !defender.aguCounterUsed) {
      const backR = defender.r + (defender.team === 'player' ? 1 : -1);
      const backC = defender.c;
      if (inBounds(backR, backC) && !getUnitAt(backR, backC)) {
        return { kind: 'counter', badge: '⚠ 反殺', reason: '阿谷處女【贈佩試心】後跳閃避反殺！', counterKind: 'agu', jumpTo: { r: backR, c: backC } };
      }
    }
    if (hasTaijiGuard(defender) && !isZiyouBreakTaiji) {
      return { kind: 'counter', badge: '⚠ 太極反殺', reason: '陰陽太極護體・驚天反殺！', counterKind: 'taiji' };
    }
  }

  // 4. 同歸於盡（冉伯牛）
  if (defender.heroId === 'p_boniu' && dOk && !isZixiaBreak && !isQianYangBreak) {
    return { kind: 'mutual', badge: '💥 同歸', reason: '冉伯牛【斯疾我承】同歸於盡！' };
  }

  // 5. 替死凍結（閔子騫）
  if (!isZixiaBreak && !isTaishanBreak) {
    const minAlly = getOrthogonalAllies(defender).find(a => a.heroId === 'p_min' && !a.skillSealed);
    if (minAlly) {
      return { kind: 'sub_kill', badge: '❄ 替死', reason: '閔子騫【共患難】替死並凍結兇手 1 回合！', subUnit: minAlly };
    }
  }

  // 6. 正常一擊必吃
  return { kind: 'kill', badge: '⚔ 吃', reason: '一擊必吃！' };
}

// 象棋走法產生器（整合八純卦鐵律＋名將特性）
function getLegalMoves(u) {
  if (isDarkChessMode()) return getDarkLegalMoves(u);
  if (!u || !u.alive || u.frozenTurns > 0) return [];
  const moves = [];
  const hex = getHex().id;
  const kanFlood = (hex === 'kan' && u.pieceType !== 'cannon');
  const fwd = (u.team === 'player') ? -1 : 1;

  const tryAdd = (nr, nc, mustCapture = false, mustEmpty = false) => {
    if (!inBounds(nr, nc)) return false;
    if (kanFlood && isOwnHalf(nr, u.team) !== isOwnHalf(u.r, u.team)) return false;
    const occ = getUnitAt(nr, nc);
    if (occ) {
      if (mustEmpty || occ.team === u.team) return false;
      if (u.noCaptureTurns > 0) return false;
      const outcome = evaluateCaptureOutcome(u, occ);
      moves.push({ r: nr, c: nc, target: occ, outcome });
      return true;
    } else {
      if (mustCapture) return false;
      moves.push({ r: nr, c: nc, target: null, outcome: null });
      return true;
    }
  };

  if (u.pieceType === 'king') {
    for (const [dr, dc] of [[-1, 0], [1, 0], [0, -1], [0, 1]]) {
      const nr = u.r + dr, nc = u.c + dc;
      if (!isInPalace(nr, nc, u.team)) continue;
      tryAdd(nr, nc);
    }
  } else if (u.pieceType === 'advisor') {
    for (const [dr, dc] of [[-1, -1], [-1, 1], [1, -1], [1, 1]]) {
      const nr = u.r + dr, nc = u.c + dc;
      if (!isInPalace(nr, nc, u.team)) continue;
      tryAdd(nr, nc);
    }
  } else if (u.pieceType === 'elephant') {
    for (const [dr, dc] of [[-2, -2], [-2, 2], [2, -2], [2, 2]]) {
      const nr = u.r + dr, nc = u.c + dc;
      if (!inBounds(nr, nc) || !isOwnHalf(nr, u.team)) continue;
      if (getUnitAt(u.r + dr / 2, u.c + dc / 2)) continue; // 塞象眼
      tryAdd(nr, nc);
    }
  } else if (u.pieceType === 'chariot') {
    for (const [dr, dc] of [[-1, 0], [1, 0], [0, -1], [0, 1]]) {
      for (let st = 1; st < ROWS; st++) {
        const nr = u.r + dr * st, nc = u.c + dc * st;
        if (!inBounds(nr, nc)) break;
        if (kanFlood && isOwnHalf(nr, u.team) !== isOwnHalf(u.r, u.team)) break;
        const occ = getUnitAt(nr, nc);
        if (occ) {
          if (occ.team !== u.team && u.noCaptureTurns <= 0) {
            moves.push({ r: nr, c: nc, target: occ, outcome: evaluateCaptureOutcome(u, occ) });
          }
          break;
        }
        moves.push({ r: nr, c: nc, target: null, outcome: null });
      }
    }
  } else if (u.pieceType === 'horse') {
    const noBlock = (hex === 'zhen');
    const dirs = [
      [-2, -1, -1, 0], [-2, 1, -1, 0], [2, -1, 1, 0], [2, 1, 1, 0],
      [-1, -2, 0, -1], [1, -2, 0, -1], [-1, 2, 0, 1], [1, 2, 0, 1]
    ];
    for (const [dr, dc, lr, lc] of dirs) {
      if (!noBlock && getUnitAt(u.r + lr, u.c + lc)) continue; // 蹩馬腿
      tryAdd(u.r + dr, u.c + dc);
    }
  } else if (u.pieceType === 'cannon') {
    const liDirect = (hex === 'li');
    for (const [dr, dc] of [[-1, 0], [1, 0], [0, -1], [0, 1]]) {
      let jumped = false;
      for (let st = 1; st < ROWS; st++) {
        const nr = u.r + dr * st, nc = u.c + dc * st;
        if (!inBounds(nr, nc)) break;
        const occ = getUnitAt(nr, nc);
        if (!jumped) {
          if (occ) {
            // 離卦：3 格內無遮擋直接免炮架轟擊！
            if (liDirect && st <= 3 && occ.team !== u.team && u.noCaptureTurns <= 0) {
              moves.push({ r: nr, c: nc, target: occ, outcome: evaluateCaptureOutcome(u, occ) });
            }
            jumped = true;
          } else {
            moves.push({ r: nr, c: nc, target: null, outcome: null });
          }
        } else {
          if (occ) {
            if (occ.team !== u.team && u.noCaptureTurns <= 0) {
              moves.push({ r: nr, c: nc, target: occ, outcome: evaluateCaptureOutcome(u, occ) });
            }
            break;
          }
        }
      }
    }
  } else if (u.pieceType === 'pawn') {
    const crossed = hasCrossedRiver(u);
    tryAdd(u.r + fwd, u.c);
    if (crossed || hex === 'xun') {
      tryAdd(u.r, u.c - 1);
      tryAdd(u.r, u.c + 1);
    }
    // 子游：過河後可斜走 1 格
    if (u.heroId === 'p_ziyou' && !u.skillSealed && crossed) {
      for (const [dr, dc] of [[-1, -1], [-1, 1], [1, -1], [1, 1]]) tryAdd(u.r + dr, u.c + dc);
    }
    // 泰山婦人：過河後向前直線可走 2 格
    if (u.heroId === 'p_taishan' && !u.skillSealed && crossed) {
      if (inBounds(u.r + fwd, u.c) && !getUnitAt(u.r + fwd, u.c)) {
        tryAdd(u.r + fwd * 2, u.c);
      }
    }
  }
  return moves;
}

// ---- 建立棋局 ----
function createPiece(heroId, team, r, c) {
  const tpl = DATA_UNITS[heroId];
  const vp = toViewPos(r, c);
  return {
    id: `${team}_${heroId}`,
    heroId,
    team,
    char: tpl.char,
    name: tpl.name,
    pieceType: tpl.pieceType,
    yinYang: tpl.yinYang,
    trigram: tpl.trigram,
    color: tpl.color,
    r, c,
    visX: vp.c * TILE_PX, visY: vp.r * TILE_PX,
    facingLeft: team === 'enemy',
    alive: true,
    animState: 'idle', animFrame: 0, animTimer: 0,
    hitFlashUntil: 0, shakeUntil: 0,
    activeUsesLeft: tpl.activeSkill ? tpl.activeSkill.maxUses : 0,
    aguCounterUsed: false,
    skillSealed: false,
    revealed: true,
    justRevealedTurns: 0,
    frozenTurns: 0,
    noCaptureTurns: 0
  };
}

function buildStandard15v15Units() {
  const arr = [];
  ALL_PLAYER_IDS.forEach(hid => {
    const [r, c] = DATA_UNITS[hid].startPos;
    arr.push(createPiece(hid, 'player', r, c));
    // 北軍 180° 旋轉對稱
    arr.push(createPiece(hid, 'enemy', ROWS - 1 - r, COLS - 1 - c));
  });
  return arr;
}

function startTowerFloor(floorNum) {
  const fl = DATA_TOWER_10.find(x => x.floor === floorNum) || DATA_TOWER_10[0];
  if (typeof cleanupOnlineListeners === 'function') cleanupOnlineListeners(false);
  launchXiangqiMatch({
    mode: 'tower',
    variant: fl.mode === 'dark' ? 'dark' : 'classic',
    floor: fl.floor,
    aiTier: fl.aiTier,
    lockHex: fl.lockHex || null,
    startHex: fl.startHex || null,
    title: `${fl.floor}F・${fl.title}`,
    tip: fl.tip,
    playerSetup: fl.playerSetup || null,
    enemySetup: fl.enemySetup || null,
    playerGraveyard: fl.playerGraveyard || null,
    enemyGraveyard: fl.enemyGraveyard || null
  });
}

function launchXiangqiMatch(cfg) {
  activeMatch = cfg;
  const isDark = (cfg.variant === 'dark');
  setBoardDimensions(isDark ? 4 : 9, isDark ? 8 : 10, isDark);
  darkSidesAssigned = false;
  darkPeekedIds = { player: new Set(), enemy: new Set() };
  document.getElementById('endOverlay').classList.remove('show');
  switchScene('battle');
  const needDivination = Boolean(!cfg.lockHex && !cfg.skipDivination);
  gameState = needDivination ? STATE.BUSY : STATE.TURN;
  activeTeam = 'player';
  plyCount = 1;
  lockedHexId = cfg.lockHex || null;
  awaitingOpeningDivination = needDivination;
  if (cfg.startHex) {
    const idx = DATA_HEXAGRAMS.findIndex(h => h.id === cfg.startHex);
    hexIndex = idx >= 0 ? idx : 0;
  } else {
    hexIndex = (typeof cfg.presetHexIdx === 'number') ? cfg.presetHexIdx : 0;
  }
  hexCountdown = HEX_ROTATE_PLIES;

  graveyard = { player: [], enemy: [] };
  flyingCorpses = [];
  selectedUnitId = null;
  currentLegalMoves = [];
  postMoveUnitId = null; postMoveTargets = []; remotePostMovePending = false;
  swapModeUnitId = null; swapTargetIds = [];
  lastMoveHighlight = null; checkedKingPos = null;
  actionLockBusy = false;

  if (cfg.playerSetup && cfg.enemySetup) {
    units = [
      ...cfg.playerSetup.map(p => createPiece(p.id, 'player', p.r, p.c)),
      ...cfg.enemySetup.map(p => createPiece(p.id, 'enemy', p.r, p.c))
    ];
    (cfg.playerGraveyard || []).forEach(hid => {
      const deadP = createPiece(hid, 'player', 9, 4);
      deadP.alive = false;
      units.push(deadP);
      graveyard.player.push(hid);
    });
    (cfg.enemyGraveyard || []).forEach(hid => {
      const deadE = createPiece(hid, 'enemy', 0, 4);
      deadE.alive = false;
      units.push(deadE);
      graveyard.enemy.push(hid);
    });
  } else if (isDark) {
    units = buildDarkChessUnits(cfg.darkDeck || null);
  } else {
    units = buildStandard15v15Units();
  }

  document.getElementById('logBox').innerHTML = '';
  document.getElementById('hudLayer').innerHTML = '';
  unitHudMap.clear();
  clearThreatPool();
  VfxEngine.clear();

  camZoomMode = isDark ? 'overview' : 'closeup';
  const zBtn = document.getElementById('btnZoomToggle');
  if (zBtn) {
    zBtn.textContent = isDark ? '🔎特寫' : '🔍全盤';
    zBtn.classList.toggle('overview', isDark);
  }
  initBoardPointerControls();
  resizeBoard();
  startAnimLoop();

  const myTeam = isOnlineMode() ? onlineRoom.myTeam : 'player';
  const focusFocus = units.find(u => u.team === myTeam && u.alive && u.pieceType === 'chariot') || units.find(u => u.team === myTeam && u.alive);
  if (focusFocus) focusCameraOn(focusFocus.r, focusFocus.c, true);

  addLog(`=== ⚔ 《論語象棋》${cfg.title} 開弈 ===`, 'hex');
  if (cfg.tip) addLog(`💡 ${cfg.tip}`, 'taiji');
  renderAll();

  if (needDivination) {
    runOpeningDivinationFlow(cfg);
  } else {
    showCenterBanner(cfg.title, `${getHex().name}・${getHex().ruleTitle}`, 'player', 950);
  }
}


async function runOpeningDivinationFlow(cfg) {
  let divSide = 'yang';
  let rolledHexIdx = 0;

  if (isOnlineMode()) {
    if (onlineRoom.myTeam === 'player') {
      const out = await playYinYangDivination({ rollHex: true, isOnline: true });
      divSide = out.side || 'yang';
      rolledHexIdx = (typeof out.hexIdx === 'number') ? out.hexIdx : 0;
      if (onlineRoom.roomRef) {
        onlineRoom.roomRef.child('divination').set({ result: divSide, hexIdx: rolledHexIdx }).catch(() => {});
      }
    } else {
      showOnlineWaitToast('☯ 等待房主卜陰陽定天時', `房號 ${onlineRoom.roomCode}｜靜候房主(南軍)親手擲卦決定先後手與開局卦象…`);
      const dVal = await new Promise(resolve => {
        const dRef = onlineRoom.roomRef.child('divination');
        onlineRoom.divRef = dRef;
        onlineRoom.divHandler = dRef.on('value', snap => {
          const v = snap.val();
          if (v && v.result) {
            dRef.off('value', onlineRoom.divHandler);
            onlineRoom.divRef = null; onlineRoom.divHandler = null;
            hideOnlineWaitToast();
            resolve(v);
          }
        });
      });
      if (!isOnlineMode() || currentScene !== 'battle') return;
      divSide = dVal.result;
      rolledHexIdx = (typeof dVal.hexIdx === 'number') ? dVal.hexIdx : 0;
      AudioManager.play(divSide === 'yang' ? 'taiji' : 'bell');
    }
  } else {
    const out = await playYinYangDivination({ rollHex: true, isOnline: false });
    divSide = out.side || 'yang';
    rolledHexIdx = (typeof out.hexIdx === 'number') ? out.hexIdx : 0;
  }

  if (currentScene !== 'battle' || activeMatch !== cfg) return;
  hexIndex = (rolledHexIdx >= 0 && rolledHexIdx < DATA_HEXAGRAMS.length) ? rolledHexIdx : 0;
  awaitingOpeningDivination = false;
  activeTeam = (divSide === 'yang') ? 'player' : 'enemy';
  gameState = STATE.TURN;

  const h = getHex();
  const firstTxt = (activeTeam === 'player')
    ? (isOnlineMode() ? '房主(南軍)' : '我方(南軍)')
    : (isOnlineMode() ? '對手(北軍)' : '敵軍(北軍)');
  addLog(`☯ 開局卜卦：卜得【${divSide === 'yang' ? '陽象' : '陰象'}】由 ${firstTxt} 先走第一步！開局天時為【${h.name}】（${h.ruleTitle}）。`, 'hex');
  renderAll();

  if (isOnlineMode() && onlineRoom.myTeam === 'player') {
    pushOnlineSnapshot();
  }
  await showCenterBanner(
    `${h.symbol} ${h.shortName}・${firstTxt}先走`,
    h.ruleTitle,
    isMyControlTurn() ? 'player' : 'enemy',
    950
  );
  if (isAiMode() && activeTeam === 'enemy' && gameState === STATE.TURN) {
    scheduleAiTurn(380);
  }
}

// ---- 走子與吃子核心演出 ----
function glideUnitTo(unit, tr, tc, isArc = false, dur = 0.24) {
  return new Promise(resolve => {
    const vp0 = toViewPos(unit.r, unit.c), vp1 = toViewPos(tr, tc);
    if (tc < unit.c) unit.facingLeft = true; else if (tc > unit.c) unit.facingLeft = false;
    unit.animState = 'walk'; unit.animFrame = 0; unit.animTimer = 0;
    AudioManager.play('move');
    let done = false;
    const finish = () => {
      if (done) return; done = true;
      unit.r = tr; unit.c = tc;
      unit.visX = vp1.c * TILE_PX; unit.visY = vp1.r * TILE_PX;
      unit.animState = 'idle'; unit.animFrame = 0;
      unit._glide = null;
      syncUnitHudPos(unit, unit.visX, unit.visY, false);
      unitCanvasDirty = true;
      resolve();
    };
    unit._glide = { x0: vp0.c * TILE_PX, y0: vp0.r * TILE_PX, x1: vp1.c * TILE_PX, y1: vp1.r * TILE_PX, isArc, dur, elapsed: 0, onDone: finish };
    setTimeout(finish, Math.round(dur * 1000) + 220);
  });
}

function killPieceAndFly(victim, killerR, killerC) {
  victim.alive = false;
  graveyard[victim.team].push(victim.heroId);
  launchKnockbackCorpse(victim, killerR, killerC);
  renderUnits();
}

async function executeMove(unit, tr, tc, isRemoteOrAi = false) {
  if (actionLockBusy || gameState === STATE.GAME_OVER) return;
  const moves = getLegalMoves(unit);
  let mv = moves.find(m => m.r === tr && m.c === tc);
  if (!mv) {
    if (isRemoteOrAi && inBounds(tr, tc)) {
      // 遠端重播保護：絕不靜默丟棄對手合法走法，避免雙方死鎖
      const occ = getUnitAt(tr, tc);
      const tgt = (occ && occ.team !== unit.team) ? occ : null;
      mv = { r: tr, c: tc, target: tgt, outcome: tgt ? evaluateCaptureOutcome(unit, tgt) : null };
    } else {
      return;
    }
  }

  if (mv.target && mv.outcome && mv.outcome.kind === 'immune' && !isRemoteOrAi) {
    AudioManager.play('bell');
    spawnFloatText(tr, tc, mv.outcome.badge, 'info');
    setBattleTicker('免疫', mv.outcome.reason, '無法吃', 'status');
    return;
  }

  if (isOnlineMode() && !onlineRoom.isReplaying && !isRemoteOrAi) {
    sendOnlineEvent({ type: 'move', unitId: unit.id, tr, tc, hexIndex, hexCountdown, plyCount });
  }

  actionLockBusy = true;
  gameState = STATE.BUSY;
  const origR = unit.r, origC = unit.c;
  const dr = Math.sign(tr - origR), dc = Math.sign(tc - origC);
  selectedUnitId = null; currentLegalMoves = []; swapModeUnitId = null; swapTargetIds = [];
  lastMoveHighlight = { r0: origR, c0: origC, r1: tr, c1: tc };
  renderAll();

  try {
    focusCameraOn(unit.r, unit.c);
    const isHorse = (unit.pieceType === 'horse');
    const isCannon = (unit.pieceType === 'cannon');

    if (!mv.target) {
      // 純移動
      await glideUnitTo(unit, tr, tc, isHorse, 0.24);
      applyNanziCharmIfAny(unit);
      addLog(`${unit.team === 'player' ? '🔵' : '🔴'} ${unit.name}（${PIECE_TYPES[unit.pieceType].stamp}）移動至 (${tr},${tc})。`, unit.team);
      await finalizeTurnAfterAction(unit.team);
      return;
    }

    const def = mv.target;
    const out = mv.outcome;
    const isMajorOrKing = PIECE_TYPES[def.pieceType].isMajor || unit.heroId === 'p_kong';

    if (out.kind === 'bounce') {
      // 坤卦：陰棋己方半場格擋彈回
      await glideUnitTo(unit, tr, tc, isHorse, 0.20);
      AudioManager.play('bell');
      triggerCameraShake(5, 180);
      VfxEngine.spawnDomain(def.r, def.c, '#c9a66b', 1.6);
      VfxEngine.spawnInkGlyph(def.r, def.c, '坤', '#c9a66b', 0.72);
      spawnFloatText(def.r, def.c, '🛡 坤卦彈回！', 'taiji');
      await sleep(220);
      await glideUnitTo(unit, origR, origC, isHorse, 0.20);
      setBattleTicker('彈回', `${def.name} 觸發【坤卦】格擋，將 ${unit.name} 彈回原位！`, '彈回', 'reflect');
      addLog(`🛡 ${def.name} 觸發坤卦陰棋格擋，將 ${unit.name} 彈回原位！`, 'hex');
      await finalizeTurnAfterAction(unit.team);
      return;
    }

    if (out.kind === 'counter') {
      // 驚天反殺！（必播全螢幕無雙 Cut-in！）
      await glideUnitTo(unit, tr, tc, isHorse, 0.22);
      AudioManager.play('bell');
      triggerHitstop(110);
      if (out.counterKind === 'taiji') {
        VfxEngine.spawnTaiji(def.r, def.c);
        spawnFloatText(def.r, def.c, '☯ 太極反殺！', 'taiji');
      } else if (out.counterKind === 'agu' && out.jumpTo) {
        def.aguCounterUsed = true;
        const oldDefR = def.r, oldDefC = def.c;
        await glideUnitTo(def, out.jumpTo.r, out.jumpTo.c, true, 0.18);
        VfxEngine.spawnDashTrail(oldDefR, oldDefC, def.r, def.c, '#8ec9c2');
      }
      await playHeroExecutionVfx(def, unit, {
        fullCutin: true,
        subLabel: `${def.name}・驚天反殺！`,
        titleLabel: out.counterKind === 'taiji' ? '陰陽太極・逆天反殺' : DATA_UNITS[def.heroId].ultTitle
      });
      killPieceAndFly(unit, def.r, def.c);
      setBattleTicker('反殺', `${def.name} 觸發【${out.reason}】將 ${unit.name} 轟飛出場！`, '驚天反殺', 'reflect');
      addLog(`⚡ 驚天反殺！${def.name} 反殺了 ${unit.name}（${out.reason}）！`, 'ult');
      await sleep(420);
      if (checkWinAfterCapture()) return;
      await finalizeTurnAfterAction(unit.team);
      return;
    }

    if (out.kind === 'mutual') {
      // 冉伯牛同歸於盡（必播全螢幕無雙 Cut-in！）
      await glideUnitTo(unit, tr, tc, isHorse, 0.22);
      await playHeroExecutionVfx(def, unit, {
        fullCutin: true,
        subLabel: '冉伯牛・斯疾我承',
        titleLabel: '天喪予・同歸於盡'
      });
      killPieceAndFly(def, origR, origC);
      killPieceAndFly(unit, tr, tc);
      setBattleTicker('同歸', `${def.name} 發動【斯疾我承】，與 ${unit.name} 同歸於盡！`, '一換一', 'reflect');
      addLog(`💥 同歸於盡！${def.name} 帶走了 ${unit.name}！`, 'ult');
      await sleep(450);
      if (checkWinAfterCapture()) return;
      await finalizeTurnAfterAction(unit.team);
      return;
    }

    if (out.kind === 'sub_kill') {
      // 閔子騫共患難替死＋凍結兇手 1 回合
      const minU = out.subUnit;
      await glideUnitTo(unit, origR, origC, false, 0.01);
      await playHeroExecutionVfx(minU, unit, {
        fullCutin: true,
        subLabel: '閔子騫・共患難替死',
        titleLabel: '蘆衣順母・極寒封凍'
      });
      unit.frozenTurns = 2; // 本回合結束 -1，保留到對手下一動後仍凍 1 次！Wait: let's set 1 and decrement at START of enemy turn or END of own turn cleanly.
      // Let's handle frozenTurns cleanly: set frozenTurns = 1, and decrement at the END of the frozen unit's own team's turn!
      unit.frozenTurns = 1;
      killPieceAndFly(minU, unit.r, unit.c);
      spawnFloatText(unit.r, unit.c, '❄ 凍結 1 回合！', 'info');
      setBattleTicker('替死', `閔子騫替 ${def.name} 扛下致命一擊，並凍結 ${unit.name} 1 回合！`, '替死凍結', 'status');
      addLog(`❄ 閔子騫發動【共患難】替 ${def.name} 犧牲，並凍結 ${unit.name} 1 回合！`, 'taiji');
      await sleep(420);
      await finalizeTurnAfterAction(unit.team);
      return;
    }

    // 正常一擊必吃！（大子車/馬/炮/帥 或 孔子親自出手 -> 播全螢幕無雙 Cut-in！）
    if (!isCannon) {
      await glideUnitTo(unit, tr, tc, isHorse, 0.24);
    }
    await playHeroExecutionVfx(unit, def, {
      fullCutin: isMajorOrKing,
      subLabel: def.heroId === 'p_kong' ? '斬首絕殺！' : `${unit.name}・無雙處刑`
    });
    if (isCannon) {
      // 炮吃子後移至目標格
      await glideUnitTo(unit, tr, tc, false, 0.16);
    }
    killPieceAndFly(def, origR, origC);

    // 宰我【反唇相譏】：被吃時永久封印兇手絕技
    if (def.heroId === 'p_wo' && !def.skillSealed) {
      unit.skillSealed = true;
      VfxEngine.spawnRipple(unit.r, unit.c, '#6ea8a1', 3, false);
      spawnFloatText(unit.r, unit.c, '🔒 反唇封技！', 'info');
      addLog(`🔇 宰我臨終發動【反唇相譏】，永久封印 ${unit.name} 的招牌絕技！`, 'taiji');
    }

    applyNanziCharmIfAny(unit);
    setBattleTicker('處刑', `${unit.name} 以【${DATA_UNITS[unit.heroId].ultTitle}】擊破 ${def.name}！`, PIECE_TYPES[def.pieceType].stamp + '破', 'score');
    addLog(`⚔ ${unit.name} 吃掉了 ${def.name}（${PIECE_TYPES[def.pieceType].stamp}）！`, unit.team);
    await sleep(340);

    if (checkWinAfterCapture()) return;

    // 子路貫穿 / 冉有打帶跑（僅在未封技且有合法空位時觸發）
    if (!unit.skillSealed && (unit.heroId === 'p_lu' || unit.heroId === 'p_ranyou')) {
      const pmList = computePostMoveOptions(unit, dr, dc);
      if (pmList.length > 0) {
        if (isOnlineMode() && onlineRoom.isReplaying) {
          // 遠端重播：暫緩換手，靜候對手的 post_move 或 post_stay 事件再統一結算！
          remotePostMovePending = true;
          gameState = STATE.BUSY;
          renderAll();
          return;
        }
        if (isAiMode() && unit.team === 'enemy') {
          const pick = chooseAiPostMove(unit, pmList);
          if (pick) {
            VfxEngine.spawnDashTrail(unit.r, unit.c, pick.r, pick.c, '#f0a45d');
            await glideUnitTo(unit, pick.r, pick.c, false, 0.20);
            spawnFloatText(unit.r, unit.c, unit.heroId === 'p_lu' ? '貫穿！' : '打帶跑！', 'taiji');
          }
          await finalizeTurnAfterAction(unit.team);
          return;
        }
        // 我方玩家自選貫穿／後退或停留原位
        postMoveUnitId = unit.id;
        postMoveTargets = pmList;
        gameState = STATE.TURN;
        actionLockBusy = false;
        setBattleTicker(unit.heroId === 'p_lu' ? '貫穿' : '打帶跑', `點擊橘色「移」格${unit.heroId === 'p_lu' ? '再往前貫穿 1 格' : '沿原路後退'}，或按下方【停留原位】`, '可選', 'score');
        renderAll();
        return;
      }
    }

    await finalizeTurnAfterAction(unit.team);
  } finally {
    if (!postMoveUnitId || isRemoteOrAi) actionLockBusy = false;
  }
}

function computePostMoveOptions(u, dr, dc) {
  const res = [];
  const hex = getHex().id;
  const kanFlood = (!isDarkChessMode() && hex === 'kan');
  if (u.heroId === 'p_lu') {
    const nr = u.r + dr, nc = u.c + dc;
    if (inBounds(nr, nc) && !getUnitAt(nr, nc) && (!kanFlood || isOwnHalf(nr, u.team) === isOwnHalf(u.r, u.team))) {
      res.push({ r: nr, c: nc });
    }
  } else if (u.heroId === 'p_ranyou') {
    const maxSt = isDarkChessMode() ? 1 : 2;
    for (let st = 1; st <= maxSt; st++) {
      const nr = u.r - dr * st, nc = u.c - dc * st;
      if (!inBounds(nr, nc) || getUnitAt(nr, nc)) break;
      if (kanFlood && isOwnHalf(nr, u.team) !== isOwnHalf(u.r, u.team)) break;
      res.push({ r: nr, c: nc });
    }
  }
  return res;
}

async function finishPostMove(targetPos) {
  if (!postMoveUnitId || actionLockBusy) return;
  const u = getUnitById(postMoveUnitId);
  postMoveUnitId = null; postMoveTargets = [];
  if (!u) return;
  actionLockBusy = true; gameState = STATE.BUSY;
  try {
    if (targetPos) {
      if (isOnlineMode() && !onlineRoom.isReplaying) {
        sendOnlineEvent({ type: 'post_move', unitId: u.id, tr: targetPos.r, tc: targetPos.c });
      }
      VfxEngine.spawnDashTrail(u.r, u.c, targetPos.r, targetPos.c, '#f0a45d');
      await glideUnitTo(u, targetPos.r, targetPos.c, false, 0.20);
      spawnFloatText(u.r, u.c, u.heroId === 'p_lu' ? '貫穿！' : '打帶跑！', 'taiji');
    } else if (isOnlineMode() && !onlineRoom.isReplaying) {
      sendOnlineEvent({ type: 'post_stay', unitId: u.id });
    }
    await finalizeTurnAfterAction(u.team);
  } finally {
    actionLockBusy = false;
  }
}

function applyNanziCharmIfAny(u) {
  if (!u || !u.alive || u.heroId !== 'p_nanzi' || u.skillSealed) return;
  for (const [dr, dc] of [[-1, 0], [1, 0], [0, -1], [0, 1]]) {
    const o = getUnitAt(u.r + dr, u.c + dc);
    if (o && o.team !== u.team) {
      o.noCaptureTurns = 1;
      VfxEngine.spawnRipple(o.r, o.c, '#e0827c', 2, true);
      spawnFloatText(o.r, o.c, '魅影・下回禁吃！', 'info');
    }
  }
}

// ---- 三大限次主動絕技（孔子切卦 / 顏回復活 / 子貢換位） ----

function showLockedHexHint() {
  AudioManager.play('bell');
  if (typeof showBriefToast === 'function') {
    showBriefToast('🔒 1F～8F 八卦殘局鎖定天時不可切卦（9F／10F 與演武對戰可正常發動）', 2600);
  }
}

function openKongHexModal() {
  const u = getUnitById(selectedUnitId);
  if (!u || u.heroId !== 'p_kong' || u.activeUsesLeft <= 0 || u.skillSealed || lockedHexId) return;
  const g = document.getElementById('hexChoiceGrid');
  g.innerHTML = '';
  const curId = getHex().id;
  getHexList().forEach((h, idx) => {
    const isCur = (h.id === curId);
    const btn = document.createElement('button');
    btn.className = 'hex-choice' + (isCur ? ' current-hex' : '');
    btn.innerHTML = `<strong>${h.symbol} ${h.name}${isCur ? ' 【當前】' : ''}</strong><div style="color:#d6cebf; margin-top:2px;">${h.desc}</div>`;
    btn.onclick = () => executeActiveHexFlip(u, idx);
    g.appendChild(btn);
  });
  document.getElementById('hexModal').classList.add('show');
}

async function executeActiveHexFlip(u, newIdx, isRemoteOrAi = false) {
  closeModal('hexModal');
  if (actionLockBusy || !u || !u.alive || u.activeUsesLeft <= 0) return;
  if (isOnlineMode() && !onlineRoom.isReplaying && !isRemoteOrAi) {
    sendOnlineEvent({ type: 'hex_flip', unitId: u.id, hexIdx: newIdx });
  }
  actionLockBusy = true; gameState = STATE.BUSY;
  selectedUnitId = null; currentLegalMoves = [];
  try {
    u.activeUsesLeft--;
    hexIndex = newIdx;
    hexCountdown = HEX_ROTATE_PLIES;
    const h = getHex();
    focusCameraOn(u.r, u.c);
    AudioManager.play('ult');
    setUltSpotlight(true);
    await playCutin(u, `韋編三絕・${h.shortName}`, '孔子改寫天時');
    VfxEngine.spawnDomain(u.r, u.c, h.color, 2.8);
    VfxEngine.spawnInkGlyph(u.r, u.c, TRIGRAM_LABELS[h.id], h.color, 0.85);
    setUltSpotlight(false);
    setBattleTicker('易卦', `孔子發動【韋編三絕】改天時為【${h.name}】：${h.ruleTitle}`, h.shortName, 'score');
    addLog(`☯ ${u.name} 發動【韋編三絕】，天時改寫為【${h.name}】！`, 'hex');
    await sleep(320);
    await finalizeTurnAfterAction(u.team);
  } finally {
    actionLockBusy = false;
  }
}

function getEmptyPalaceSpots(team) {
  const res = [];
  if (isDarkChessMode()) {
    for (let r = 0; r < ROWS; r++) for (let c = 0; c < COLS; c++) {
      if (!getUnitAt(r, c)) res.push({ r, c });
    }
    return res;
  }
  const rows = team === 'player' ? [7, 8, 9] : [0, 1, 2];
  for (const r of rows) for (const c of [3, 4, 5]) {
    if (!getUnitAt(r, c)) res.push({ r, c });
  }
  return res;
}

function openHuiReviveModal() {
  const u = getUnitById(selectedUnitId);
  if (!u || u.heroId !== 'p_hui' || u.activeUsesLeft <= 0 || u.skillSealed) return;
  const fallen = graveyard[u.team].filter(hid => hid !== 'p_kong');
  const spots = getEmptyPalaceSpots(u.team);
  if (!fallen.length || !spots.length) {
    spawnFloatText(u.r, u.c, !fallen.length ? '尚無陣亡友軍' : '九宮已滿無法復活', 'info');
    return;
  }
  const gridEl = document.getElementById('reviveChoiceGrid');
  gridEl.innerHTML = fallen.map(hid => {
    const t = DATA_UNITS[hid];
    return `
      <button type="button" class="xq-revive-card" onclick="executeActiveRevive('${u.id}','${hid}')">
        ${buildAvatarHtml(hid, 'sm', false)}
        <div style="font-weight:900; font-size:0.78rem;">${PIECE_TYPES[t.pieceType].stamp}·${t.name}</div>
      </button>`;
  }).join('');
  document.getElementById('reviveModal').classList.add('show');
  refreshAllSpriteCanvases();
}

async function executeActiveRevive(huiId, heroId, isRemoteOrAi = false) {
  closeModal('reviveModal');
  const hui = getUnitById(huiId);
  if (actionLockBusy || !hui || hui.activeUsesLeft <= 0) return;
  const spots = getEmptyPalaceSpots(hui.team);
  if (!spots.length) return;
  const spot = spots[0];
  if (isOnlineMode() && !onlineRoom.isReplaying && !isRemoteOrAi) {
    sendOnlineEvent({ type: 'revive', unitId: hui.id, heroId, r: spot.r, c: spot.c });
  }
  actionLockBusy = true; gameState = STATE.BUSY;
  selectedUnitId = null; currentLegalMoves = [];
  try {
    hui.activeUsesLeft--;
    const gIdx = graveyard[hui.team].indexOf(heroId);
    if (gIdx >= 0) graveyard[hui.team].splice(gIdx, 1);
    const deadUnit = units.find(x => x.team === hui.team && x.heroId === heroId);
    if (deadUnit) {
      deadUnit.alive = true; deadUnit.r = spot.r; deadUnit.c = spot.c;
      const vp = toViewPos(spot.r, spot.c); deadUnit.visX = vp.c * TILE_PX; deadUnit.visY = vp.r * TILE_PX;
      deadUnit.frozenTurns = 0; deadUnit.noCaptureTurns = 0; deadUnit.skillSealed = false;
      deadUnit.animState = 'idle'; deadUnit.animFrame = 0;
    }
    focusCameraOn(spot.r, spot.c);
    AudioManager.play('ult');
    setUltSpotlight(true);
    await playCutin(hui, `一簞食・${DATA_UNITS[heroId].name}復甦`, '顏回九宮復活');
    VfxEngine.spawnSkyPillar(spot.r, spot.c, '#79c997', false);
    VfxEngine.spawnDomain(spot.r, spot.c, '#79c997', 1.8);
    setUltSpotlight(false);
    setBattleTicker('復活', `顏回發動【一簞食】，將 ${DATA_UNITS[heroId].name} 復活回九宮！`, '復活', 'score');
    addLog(`✨ 顏回發動【一簞食】，復活了 ${DATA_UNITS[heroId].name}！`, 'taiji');
    renderUnits();
    await sleep(320);
    await finalizeTurnAfterAction(hui.team);
  } finally {
    actionLockBusy = false;
  }
}

function canSwapWithGong(gong, ally) {
  if (!gong || !ally || !gong.alive || !ally.alive) return false;
  if (gong.id === ally.id) return false;
  if (isDarkChessMode()) {
    return (!ally.revealed || ally.team === gong.team);
  }
  if (gong.team !== ally.team) return false;
  // 嚴禁與主帥（孔子）換位，避免主帥出九宮！
  if (ally.pieceType === 'king' || ally.heroId === 'p_kong') return false;
  // 仕（顏回／顏徵在）不可被換出九宮
  if (ally.pieceType === 'advisor' && !isInPalace(gong.r, gong.c, ally.team)) return false;
  // 相（仲弓／閔子騫）不可被換過楚河
  if (ally.pieceType === 'elephant' && !isOwnHalf(gong.r, ally.team)) return false;
  return true;
}

function enterGongSwapMode() {
  const u = getUnitById(selectedUnitId);
  if (!u || u.heroId !== 'p_gong' || u.activeUsesLeft <= 0 || u.skillSealed) return;
  const targets = units.filter(a => canSwapWithGong(u, a)).map(a => a.id);
  if (!targets.length) {
    spawnFloatText(u.r, u.c, '無可換位的合法友軍', 'info');
    return;
  }
  swapModeUnitId = u.id;
  swapTargetIds = targets;
  currentLegalMoves = [];
  setBattleTicker('換位', '請點擊金色框的非帥友軍（仕不離宮、相不過河）與子貢互換！', '以財易卦', 'score');
  renderAll();
}

async function executeActiveSwap(gongId, allyId, isRemoteOrAi = false) {
  const gong = getUnitById(gongId), ally = getUnitById(allyId);
  if (actionLockBusy || !gong || !ally || gong.activeUsesLeft <= 0) return;
  if (!isRemoteOrAi && !canSwapWithGong(gong, ally)) return;
  if (isOnlineMode() && !onlineRoom.isReplaying && !isRemoteOrAi) {
    sendOnlineEvent({ type: 'swap', unitId: gong.id, allyId: ally.id });
  }
  actionLockBusy = true; gameState = STATE.BUSY;
  swapModeUnitId = null; swapTargetIds = []; selectedUnitId = null; currentLegalMoves = [];
  try {
    gong.activeUsesLeft--;
    AudioManager.play('ult');
    setUltSpotlight(true);
    await playCutin(gong, `以財易卦・與${ally.name}換位`, '子貢神級換位');
    const gr = gong.r, gc = gong.c, ar = ally.r, ac = ally.c;
    VfxEngine.spawnDashTrail(gr, gc, ar, ac, '#ecd29b');
    VfxEngine.spawnSkyPillar(ar, ac, '#ecd29b', false);
    VfxEngine.spawnSkyPillar(gr, gc, '#ecd29b', false);
    gong.r = ar; gong.c = ac; ally.r = gr; ally.c = gc;
    const vpg = toViewPos(ar, ac), vpa = toViewPos(gr, gc);
    gong.visX = vpg.c * TILE_PX; gong.visY = vpg.r * TILE_PX;
    ally.visX = vpa.c * TILE_PX; ally.visY = vpa.r * TILE_PX;
    setUltSpotlight(false);
    setBattleTicker('換位', `子貢發動【以財易卦】，與 ${ally.name} 互換位置！`, '換位', 'score');
    addLog(`💰 子貢與 ${ally.name} 互換位置！`, 'taiji');
    renderUnits();
    await sleep(320);
    await finalizeTurnAfterAction(gong.team);
  } finally {
    actionLockBusy = false;
  }
}

// ---- 回合結算、將軍警報、卦象輪轉與勝負 ----
function checkKingUnderThreat(victimTeam) {
  const king = units.find(u => u.alive && u.team === victimTeam && u.heroId === 'p_kong');
  if (!king) return null;
  const attackerTeam = (victimTeam === 'player') ? 'enemy' : 'player';
  const attackers = units.filter(u => u.alive && u.team === attackerTeam);
  for (const a of attackers) {
    const mvs = getLegalMoves(a);
    const hit = mvs.find(m => m.r === king.r && m.c === king.c && m.outcome && ['kill', 'mutual', 'sub_kill'].includes(m.outcome.kind));
    if (hit) return { king, attacker: a };
  }
  return null;
}

async function finalizeTurnAfterAction(justMovedTeam) {
  // 清除剛行動完這一方的 1 回合限制狀態（凍／禁吃）
  units.forEach(u => {
    if (u.alive) {
      if (u.justRevealedTurns > 0) u.justRevealedTurns--;
      if (u.team === justMovedTeam) {
        if (u.frozenTurns > 0) u.frozenTurns--;
        if (u.noCaptureTurns > 0) u.noCaptureTurns--;
      }
    }
  });

  plyCount++;
  let rotatedHex = null;
  // 每 4 手輪轉八純卦（殘局鎖卦層不輪轉）
  if (!lockedHexId) {
    hexCountdown--;
    if (hexCountdown <= 0) {
      hexIndex = (hexIndex + 1) % getHexList().length;
      hexCountdown = HEX_ROTATE_PLIES;
      rotatedHex = getHex();
      AudioManager.play('bell');
      addLog(`⚡ 天時輪轉為【${rotatedHex.name}】：${rotatedHex.ruleTitle}！`, 'hex');
    }
  }

  activeTeam = (justMovedTeam === 'player') ? 'enemy' : 'player';

  // 檢查是否「將軍！」
  const chk = isDarkChessMode() ? null : checkKingUnderThreat(activeTeam);
  if (chk) {
    checkedKingPos = { r: chk.king.r, c: chk.king.c };
    focusCameraOn(chk.king.r, chk.king.c);
    AudioManager.play('check');
    triggerCameraShake(6, 220);
    VfxEngine.spawnRipple(chk.king.r, chk.king.c, '#ff4d4f', 3, false);
    addLog(`🚨 將軍！${chk.attacker.name} 正瞄準 ${chk.king.name}！`, 'enemy');
    showCenterBanner('⚔ 將 軍 ！', `${chk.attacker.name} 直指 ${chk.king.name}`, 'enemy', 780);
  } else {
    checkedKingPos = null;
  }

  gameState = STATE.TURN;
  renderAll();
  if (rotatedHex && !chk) {
    showCenterBanner(`${rotatedHex.symbol} ${rotatedHex.name}`, rotatedHex.ruleTitle, 'round-end', 900);
  }
  if (isOnlineMode() && !onlineRoom.isReplaying) pushOnlineSnapshot();
  if (isOnlineMode() && typeof flushPendingOnlineSnapshot === 'function') {
    setTimeout(() => flushPendingOnlineSnapshot(), 50);
  }

  if (isAiMode() && activeTeam === 'enemy' && gameState !== STATE.GAME_OVER) {
    scheduleAiTurn(320);
  }
}

function checkWinAfterCapture() {
  let winner = null;
  if (isDarkChessMode()) {
    if (!darkSidesAssigned) return false;
    const pAlive = units.some(u => u.team === 'player' && u.alive);
    const eAlive = units.some(u => u.team === 'enemy' && u.alive);
    if (pAlive && eAlive) return false;
    winner = eAlive ? 'enemy' : 'player';
  } else {
    const pKong = units.find(u => u.team === 'player' && u.heroId === 'p_kong' && u.alive);
    const eKong = units.find(u => u.team === 'enemy' && u.heroId === 'p_kong' && u.alive);
    if (pKong && eKong) return false;
    winner = eKong ? 'enemy' : 'player';
  }
  gameState = STATE.GAME_OVER;
  const myTeam = isOnlineMode() ? onlineRoom.myTeam : 'player';
  const iWon = (winner === myTeam);
  AudioManager.play('taiji');

  if (isAiMode() && iWon && activeMatch.floor) {
    if (!saveData.towerCleared.includes(activeMatch.floor)) {
      saveData.towerCleared.push(activeMatch.floor);
      saveData.towerCleared.sort((a, b) => a - b);
      persistSave();
    }
  }
  if (isOnlineMode()) {
    if (onlineRoom.roomRef) onlineRoom.roomRef.update({ status: 'ended' }).catch(() => {});
    clearOnlineSession();
  }

  document.getElementById('endResultStamp').textContent = iWon ? '勝' : '敗';
  document.getElementById('endResultStamp').className = 'summary-result-stamp' + (iWon ? '' : ' defeat');
  document.getElementById('endTitle').textContent = iWon ? '🏆 斬首告捷・凱旋而歸！' : '💀 主帥蒙塵・敗北收官';
  document.getElementById('endSubtitle').innerHTML = iWon
    ? `成功擊破敵軍【帥・孔子】，共歷經 <strong>${plyCount}</strong> 手！`
    : `我方【帥・孔子】不幸遭斬，共歷經 <strong>${plyCount}</strong> 手。`;
  document.getElementById('endScoreSummary').innerHTML =
    `<div>我方陣亡：<strong>${graveyard[myTeam].length}</strong> 名｜敵方陣亡：<strong>${graveyard[myTeam === 'player' ? 'enemy' : 'player'].length}</strong> 名</div>`;

  const btnNxt = document.getElementById('btnEndNextTower');
  const btnRetry = document.getElementById('btnEndRetry');
  const btnRet = document.getElementById('btnEndReturn');
  if (isAiMode()) {
    btnRet.textContent = '返回天道之塔';
    btnRetry.style.display = '';
    if (iWon && activeMatch.floor < 11) {
      btnNxt.style.display = 'inline-flex';
      btnNxt.textContent = `⚔ 挑戰第 ${activeMatch.floor + 1} 重`;
    } else btnNxt.style.display = 'none';
  } else {
    btnRet.textContent = '返回雙塔輿圖';
    btnNxt.style.display = 'none';
    btnRetry.style.display = 'none';
  }
  document.getElementById('endOverlay').classList.add('show');
  return true;
}

// ---- 棋盤點擊與介面渲染 ----
function onTileClick(r, c) {
  if (gameState !== STATE.TURN || actionLockBusy) return;
  if (!isMyControlTurn()) return;

  // 1. 若處於子路貫穿／冉有打帶跑模式
  if (postMoveUnitId) {
    const hit = postMoveTargets.find(p => p.r === r && p.c === c);
    if (hit) finishPostMove(hit);
    return;
  }

  // 2. 若處於子貢【以財易卦】換位模式
  if (swapModeUnitId) {
    const clicked = getUnitAt(r, c);
    if (clicked && swapTargetIds.includes(clicked.id)) {
      executeActiveSwap(swapModeUnitId, clicked.id);
    } else {
      swapModeUnitId = null; swapTargetIds = [];
      renderAll();
    }
    return;
  }

  // 3. 若已選子且點中合法走法／攻擊目標
  const sel = getUnitById(selectedUnitId);
  if (sel) {
    const mv = currentLegalMoves.find(m => m.r === r && m.c === c);
    if (mv) {
      executeMove(sel, r, c);
      return;
    }
  }

  // 4. 點選棋子（暗棋未翻開直接翻牌；明棋友軍可走子，敵軍查看絕技）
  const clicked = getUnitAt(r, c);
  if (clicked) {
    if (isDarkChessMode() && !clicked.revealed) {
      executeDarkFlip(clicked);
      return;
    }
    selectedUnitId = clicked.id;
    if (clicked.team === activeTeam) {
      currentLegalMoves = getLegalMoves(clicked);
      if (clicked.frozenTurns > 0) spawnFloatText(r, c, '❄ 凍結中本回合無法移動', 'info');
      else if (clicked.noCaptureTurns > 0) spawnFloatText(r, c, '🚫 魅影中本回合不可吃子', 'info');
    } else {
      currentLegalMoves = [];
    }
    renderAll();
  } else {
    selectedUnitId = null; currentLegalMoves = [];
    renderAll();
  }
}

function onBoardRightClick(e) {
  e.preventDefault();
  if (swapModeUnitId) { swapModeUnitId = null; swapTargetIds = []; renderAll(); return; }
  selectedUnitId = null; currentLegalMoves = []; renderAll();
}

function renderAll() {
  renderTopBar();
  renderGrid();
  renderUnits();
  renderBottomCapsule();
  renderThreatIndicators();
}

let _lastBannerHexId = null;
function renderTopBar() {
  const h = getHex();
  const vp = document.getElementById('boardViewport');
  if (vp) vp.setAttribute('data-hex', h.id);

  const banner = document.getElementById('xqHexBanner');
  if (banner) {
    banner.setAttribute('data-hex', h.id);
    banner.style.setProperty('--hex-col', h.color || '#ecd29b');
    if (_lastBannerHexId && _lastBannerHexId !== h.id) {
      banner.classList.remove('hex-flash');
      void banner.offsetWidth;
      banner.classList.add('hex-flash');
    }
    _lastBannerHexId = h.id;
  }
  const symEl = document.getElementById('hexSym');
  const titEl = document.getElementById('hexTitle');
  const cdEl = document.getElementById('hexCountdownBadge');
  const rtEl = document.getElementById('hexRuleTitle');
  const descEl = document.getElementById('hexDesc');
  if (awaitingOpeningDivination) {
    if (symEl) symEl.textContent = '☯';
    if (titEl) titEl.textContent = '待卜';
    if (cdEl) cdEl.textContent = '開局';
    if (rtEl) rtEl.textContent = '【開局卜陰陽定天時】';
    if (descEl) descEl.textContent = '請親手擲卦決定先後手與開局八純卦！';
  } else {
    if (symEl) symEl.textContent = h.symbol;
    if (titEl) titEl.textContent = h.shortName;
    if (cdEl) cdEl.textContent = lockedHexId ? '鎖定' : `剩${hexCountdown}手`;
    if (rtEl) rtEl.textContent = `【${h.ruleTitle}】`;
    if (descEl) descEl.textContent = h.desc;
  }
  document.getElementById('turnBadge').textContent = `第${plyCount}手`;

  const strip = document.getElementById('battleGoalStrip');
  const pEl = document.getElementById('goalPillPrimary');
  const gBtn = document.getElementById('btnGraveyard');
  const sEl = document.getElementById('goalPillSecondary');
  const myT = isOnlineMode() ? onlineRoom.myTeam : 'player';
  const foeT = (myT === 'player') ? 'enemy' : 'player';
  const mine = isMyControlTurn();

  if (strip) {
    strip.classList.toggle('pvp-my-turn', mine && gameState !== STATE.GAME_OVER);
    strip.classList.toggle('pvp-foe-turn', !mine && gameState !== STATE.GAME_OVER);
  }
  if (pEl) {
    pEl.textContent = mine
      ? '⚔ 我方走棋'
      : (isAiMode() ? '🤖 敵軍思考' : '⏳ 對手走棋');
  }
  if (gBtn) gBtn.textContent = `🪦 我${graveyard[myT].length} 敵${graveyard[foeT].length}`;
  if (sEl) {
    sEl.textContent = isOnlineMode()
      ? (onlineRoom.opponentOnline ? `🟢${onlineRoom.roomCode}` : `🟡${onlineRoom.roomCode}`)
      : (activeMatch?.floor ? `🗼${activeMatch.floor}F` : '演武');
  }
}

function renderBottomCapsule() {
  const infoEl = document.getElementById('capsuleUnitInfo');
  const actEl = document.getElementById('capsuleActions');
  actEl.innerHTML = '';

  if (postMoveUnitId) {
    const u = getUnitById(postMoveUnitId);
    infoEl.innerHTML = `<span style="font-size:0.78rem; color:#ecd29b; font-weight:800;">⚡ ${u?.name}：點棋盤橘色「移」格或停留原位</span>`;
    actEl.innerHTML = `<button class="xq-skill-action-btn stay" onclick="finishPostMove(null)">停留原位</button>`;
    return;
  }
  if (swapModeUnitId) {
    infoEl.innerHTML = `<span style="font-size:0.78rem; color:#ecd29b; font-weight:800;">💰 請點擊棋盤上任一位友軍與子貢互換位置</span>`;
    actEl.innerHTML = `<button class="xq-skill-action-btn stay" onclick="swapModeUnitId=null; swapTargetIds=[]; renderAll();">取消換位</button>`;
    return;
  }

  const u = getUnitById(selectedUnitId);
  if (!u) {
    infoEl.innerHTML = `<span style="font-size:0.75rem; color:#9a9284;">${isMyControlTurn() ? '點選我方棋子查看走法與反殺預告｜拖曳可滑動棋盤' : '等待對手行動中…'}</span>`;
    return;
  }
  const tpl = DATA_UNITS[u.heroId];
  const pt = PIECE_TYPES[u.pieceType];
  infoEl.innerHTML = `
    ${buildAvatarHtml(u.heroId, 'sm', false)}
    <div style="min-width:0; flex:1;">
      <div style="display:flex; align-items:center; gap:5px; font-size:0.8rem; font-weight:900; color:#fff;">
        <span>${u.name}</span>
        <span style="color:#ecd29b; font-size:0.7rem;">[${pt.stamp}・${u.yinYang}]</span>
        ${u.skillSealed ? '<span style="color:#f87171; font-size:0.68rem;">🔒絕技已封</span>' : ''}
      </div>
      <div style="font-size:0.69rem; color:#cfc7b8; white-space:nowrap; overflow:hidden; text-overflow:ellipsis;">${isDarkChessMode() && DATA_DARK_HERO_SKILLS[u.heroId] ? (DATA_DARK_HERO_SKILLS[u.heroId].name + '：' + DATA_DARK_HERO_SKILLS[u.heroId].desc) : (tpl.skillName + '：' + tpl.skillDesc)}</div>
    </div>`;

  // 若選中我方具限次主動技的棋子，右側直接亮出專屬按鍵！
  if (isMyControlTurn() && u.team === activeTeam && !u.skillSealed && u.activeUsesLeft > 0 && tpl.activeSkill) {
    const sk = tpl.activeSkill;
    if (sk.type === 'hex_flip') {
      if (!lockedHexId) {
        actEl.innerHTML = `<button class="xq-skill-action-btn" onclick="openKongHexModal()">☯ 切卦(${u.activeUsesLeft})</button>`;
      } else {
        actEl.innerHTML = `<button class="xq-skill-action-btn locked" onclick="showLockedHexHint()">🔒 本層鎖卦</button>`;
      }
    } else if (sk.type === 'revive') {
      actEl.innerHTML = `<button class="xq-skill-action-btn" onclick="openHuiReviveModal()">✨ 復活(${u.activeUsesLeft})</button>`;
    } else if (sk.type === 'swap_ally') {
      actEl.innerHTML = `<button class="xq-skill-action-btn" onclick="enterGongSwapMode()">💰 換位(${u.activeUsesLeft})</button>`;
    }
  } else {
    actEl.innerHTML = `<button class="btn sm" onclick="openHeroQuickPreview('${u.heroId}')">詳解</button>`;
  }
  refreshAllSpriteCanvases();
}

function openHexRuleInfoDialog() {
  const h = getHex();
  showInkDialog({
    seal: TRIGRAM_LABELS[h.id],
    sealTone: 'warn',
    title: `${h.symbol} 當前天時：${h.name}`,
    bodyHtml: `
      <div class="xq-hero-box" style="margin-bottom:8px;">
        <div class="xq-hero-box-title">本卦改寫鐵律（${lockedHexId ? '本層殘局鎖定' : `剩餘 ${hexCountdown} 手輪轉`}）</div>
        <div>${h.desc}</div>
      </div>
      <div style="font-size:0.74rem; color:#9a9284;">每 4 手自動輪轉八純卦，孔子可使用【韋編三絕】隨時改卦！</div>`,
    actions: [{ label: '看全部八純卦', cls: '', onClick: () => openGuideModal('hex') }, { label: '知道了', cls: 'primary' }]
  });
}

function openGraveyardDialog() {
  const myT = isOnlineMode() ? onlineRoom.myTeam : 'player';
  const foeT = (myT === 'player') ? 'enemy' : 'player';
  const fmt = list => list.length
    ? list.map(hid => `<span class="pill" style="margin:2px;">${PIECE_TYPES[DATA_UNITS[hid].pieceType].stamp}·${DATA_UNITS[hid].name}</span>`).join('')
    : '<span style="color:#9a9284;">尚無陣亡</span>';
  showInkDialog({
    seal: '墓',
    sealTone: 'info',
    title: '🪦 本局陣亡名將列',
    bodyHtml: `
      <div class="xq-hero-box" style="margin-bottom:8px;">
        <div class="xq-hero-box-title">🔵 我方陣亡（${graveyard[myT].length} 名｜顏回可復活非帥）</div>
        <div>${fmt(graveyard[myT])}</div>
      </div>
      <div class="xq-hero-box">
        <div class="xq-hero-box-title">🔴 敵方陣亡（${graveyard[foeT].length} 名）</div>
        <div>${fmt(graveyard[foeT])}</div>
      </div>`,
    actions: [{ label: '關閉', cls: 'primary' }]
  });
}

function openBattleToolsModal() { syncVfxQualityBtn(); document.getElementById('battleToolsModal').classList.add('show'); }
function retryActiveBattle() { if (activeMatch) launchXiangqiMatch(activeMatch); else switchScene('map'); }
function startNextTowerFloor() {
  const nextF = Math.min(11, (activeMatch?.floor || 1) + 1);
  document.getElementById('endOverlay').classList.remove('show');
  startTowerFloor(nextF);
}
function finishBattleAndReturn() {
  if (isOnlineMode()) cleanupOnlineListeners(true);
  if (isAiMode()) switchScene('tower'); else switchScene('map');
}
function retreatToMap() {
  if (isOnlineMode() && gameState !== STATE.GAME_OVER) sendOnlineEvent({ type: 'forfeit' });
  if (typeof cleanupOnlineListeners === 'function') cleanupOnlineListeners(false);
  if (isAiMode()) switchScene('tower'); else switchScene('map');
}
