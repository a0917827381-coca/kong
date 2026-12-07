// 《論語戰棋・墨韻》v3.2 — 天人合一六十四重卦・浩然戰意 UI 模組
// ============================================================================
// 二、 資料夾自動載入精靈圖引擎（找不到圖自動維持白盒，絕不當機）
// ============================================================================
let autoLoadedSprites = {}; // 從 assets/sprites/*.png 自動載入的圖集
let customSprites = {};     // 透過右上角 🎨 手動選檔覆蓋的圖集
let spriteLoadStatus = {};  // 'loading' | 'loaded' | 'missing'

function processChromaKeyToCanvas(img) {
  const cvs = document.createElement('canvas');
  cvs.width = 768;
  cvs.height = 640;
  const ctx = cvs.getContext('2d');
  ctx.imageSmoothingEnabled = false;
  ctx.drawImage(img, 0, 0, 768, 640);
  try {
    const imgData = ctx.getImageData(0, 0, 768, 640);
    const d = imgData.data;
    const kr = d[0], kg = d[1], kb = d[2], ka = d[3];
    const isGreenScreen = (ka > 200 && kg > 160 && kg > kr + 60 && kg > kb + 60);
    const isMagentaScreen = (ka > 200 && kr > 160 && kb > 160 && kg < 90);
    if (isGreenScreen || isMagentaScreen) {
      for (let i = 0; i < d.length; i += 4) {
        const r = d[i], g = d[i + 1], b = d[i + 2];
        if (isGreenScreen) {
          const maxRB = Math.max(r, b);
          const greenExcess = g - maxRB;
          if (greenExcess > 85) {
            d[i + 3] = 0;
          } else if (greenExcess > 18) {
            // 邊緣抗鋸齒半透明像素：抑制綠色溢色 (Despill) 並按比例降低不透明度
            d[i + 1] = maxRB;
            const alphaFactor = Math.max(0, 1 - (greenExcess - 18) / 67);
            d[i + 3] = Math.round(d[i + 3] * alphaFactor);
          }
        } else if (isMagentaScreen) {
          const magentaExcess = Math.min(r, b) - g;
          if (magentaExcess > 85) {
            d[i + 3] = 0;
          } else if (magentaExcess > 18) {
            d[i] = g;
            d[i + 2] = g;
            const alphaFactor = Math.max(0, 1 - (magentaExcess - 18) / 67);
            d[i + 3] = Math.round(d[i + 3] * alphaFactor);
          }
        }
      }
      ctx.putImageData(imgData, 0, 0);
    }
    return cvs;
  } catch (corsErr) {
    return img;
  }
}

function preloadFolderSprites() {
  Object.entries(DATA_UNITS).forEach(([tplKey, tpl]) => {
    if (!tpl.spriteSheetKey) return;
    const img = new Image();
    img.onload = () => {
      autoLoadedSprites[tplKey] = processChromaKeyToCanvas(img);
      if (currentScene === 'battle') { unitCanvasDirty = true; renderUnits(); renderBottomCapsule(); }
      if (currentScene === 'camp') renderCampScene();
      refreshAllSpriteCanvases();
    };
    img.onerror = () => {
      // 找不到檔案時安靜退回白盒模式，絕不報錯當機
      delete autoLoadedSprites[tplKey];
    };
    img.src = tpl.spriteSheetKey;
  });
}


// ---- 全站精靈圖頭像提取器 & 營地 4 幀待機呼吸動畫引擎 ----
function getSpriteSheetFor(tplKey) {
  return customSprites[tplKey] || autoLoadedSprites[tplKey] || null;
}

function drawSpriteFrameToCanvas(cvs, tplKey, frameIdx = 0) {
  const sheet = getSpriteSheetFor(tplKey);
  if (!sheet || !cvs) return false;
  const ctx = cvs.getContext('2d');
  ctx.imageSmoothingEnabled = false;
  ctx.clearRect(0, 0, cvs.width, cvs.height);
  const sx = (frameIdx % 6) * 128;
  const sy = Math.floor(frameIdx / 6) * 128;
  // 適度居中裁切四周留白 (每格 128x128，取中間 104x104 放大呈現，頭身更飽滿清晰)
  const cropPad = 12;
  ctx.drawImage(sheet, sx + cropPad, sy + cropPad - 2, 128 - cropPad * 2, 128 - cropPad * 2, 0, 0, cvs.width, cvs.height);
  return true;
}

function buildAvatarHtml(tplKey, sizeCls = 'sm', animated = false) {
  const tpl = DATA_UNITS[tplKey];
  if (!tpl) return '';
  const sheet = getSpriteSheetFor(tplKey);
  if (sheet) {
    const px = sizeCls === 'lg' ? 68 : (sizeCls === 'md' ? 52 : 40);
    return `<span class="sprite-avatar-frame ${sizeCls}"><canvas class="ui-sprite-cvs" data-tpl="${tplKey}" data-anim="${animated ? '1' : '0'}" width="${px}" height="${px}"></canvas></span>`;
  }
  const szStyle = sizeCls === 'lg'
    ? 'width:58px; height:58px; font-size:1.55rem;'
    : (sizeCls === 'md' ? 'width:44px; height:44px; font-size:1.2rem; margin-top:6px;' : 'width:38px; height:38px; font-size:1.05rem;');
  return `<span class="char-chip" style="background:${tpl.color}; ${szStyle}">${tpl.char}</span>`;
}

let uiIdleFrame = 0;
function refreshAllSpriteCanvases() {
  document.querySelectorAll('canvas.ui-sprite-cvs').forEach(cvs => {
    const tplKey = cvs.dataset.tpl;
    const isAnim = cvs.dataset.anim === '1';
    drawSpriteFrameToCanvas(cvs, tplKey, isAnim ? (uiIdleFrame % 4) : 0);
  });
}

setInterval(() => {
  if (currentScene === 'battle' && !(typeof StoryEngine !== 'undefined' && StoryEngine.active)) return;
  uiIdleFrame = (uiIdleFrame + 1) % 4;
  const scope = (currentScene === 'battle') ? document.getElementById('storyOverlay') : document;
  if (!scope) return;
  scope.querySelectorAll('canvas.ui-sprite-cvs[data-anim="1"]').forEach(cvs => {
    drawSpriteFrameToCanvas(cvs, cvs.dataset.tpl, uiIdleFrame);
  });
}, 170); // ~6fps，戰鬥中自動休眠，僅於營地或劇情演出時更新

// ============================================================================
// 三、 存檔與裝備庫存管理
// ============================================================================
function makeRosterEntry(lv = 1) {
  return {
    lv, exp: 0, liuyiPts: Math.max(2, lv + 1), wudaoPts: Math.max(1, lv),
    equip: { weapon: 'none', ritual: 'none', book: 'none' },
    inner: { li: 0, yue: 0, she: 0, yu: 0, shu: 0, num: 0 },
    jadeSlots: ['none', 'none', 'none'],
    jadeSlotLvs: [0, 0, 0]
  };
}

function getAverageRosterLv() {
  const vals = Object.values(saveData.roster || {});
  if (!vals.length) return 1;
  return Math.max(1, Math.round(vals.reduce((s, r) => s + (r.lv || 1), 0) / vals.length));
}

function recruitUnitToRoster(uid) {
  if (!DATA_UNITS[uid] || saveData.roster[uid]) return false;
  const avgLv = getAverageRosterLv();
  saveData.roster[uid] = makeRosterEntry(avgLv);
  if (saveData.deployedIds.length < 6 && !saveData.deployedIds.includes(uid)) {
    saveData.deployedIds.push(uid);
  }
  return true;
}

const DEFAULT_PVP_PRESETS = [
  { name: '陣一', picks: ['p_kong', 'p_lu', 'p_hui', 'p_zhonggong', 'p_zixia'], commander: 'p_kong' },
  { name: '陣二', picks: ['p_zhonggong', 'p_min', 'p_boniu', 'p_yanzhengzai', 'p_hui'], commander: 'p_zhonggong' },
  { name: '陣三', picks: ['p_nanzi', 'p_agu', 'p_taishan', 'p_yanzhengzai', 'p_ziyou'], commander: 'p_nanzi' }
];

function createDefaultSave() {
  const roster = {};
  // 開局 3 人核心鐵三角：孔子、子路、顏回
  ['p_kong', 'p_lu', 'p_hui'].forEach(id => {
    roster[id] = makeRosterEntry(1);
  });
  return {
    version: '0.5.0-full-15-roster',
    gold: 1000,
    items: { yarrow: 3, potion: 3, bento: 2, suxiu: 2 },
    equipInventory: Object.fromEntries(Object.keys(DATA_EQUIPS).map(k => [k, 0])),
    jadeSlips: {},
    materials: {},
    tower: { maxCleared: 0, claimedMilestones: [], titleUnlocked: false },
    clearedStages: [],
    seenStories: [],
    selectedStageId: 'lu_kuang',
    deployedIds: ['p_kong', 'p_lu', 'p_hui'],
    roster,
    pvpActivePreset: 0,
    pvpPresets: DEFAULT_PVP_PRESETS.map(p => ({ name: p.name, picks: [...p.picks], commander: p.commander || p.picks[0] })),
    bonds: { kong_hui: 1, kong_lu: 1, gong_wo: 1, ziyou_zixia: 1, trio: 1, kong_nanzi: 1, lu_taishan: 1, min_boniu: 1, zhonggong_ranyou: 1, agu_yanzhengzai: 1 }
  };
}

let saveData = loadSaveData();
let campTalentCharId = 'p_kong';
let soundEnabled = true;
let audioCtx = null;

function loadSaveData() {
  try {
    const raw = localStorage.getItem(SAVE_KEY);
    if (raw) {
      const p = JSON.parse(raw);
      if (p && p.roster && p.items) {
        if (!p.equipInventory) p.equipInventory = { rooster_halberd: 0, bamboo_slip: 0, zhou_jade: 0, qian_zaodu: 0, lianshan: 0 };
        if (!p.bonds) p.bonds = {};
        if (!Array.isArray(p.seenStories)) p.seenStories = [];
        Object.keys(DATA_EQUIPS).forEach(k => { if (p.equipInventory[k] === undefined) p.equipInventory[k] = 0; });
        if (!p.materials) p.materials = {};
        // 舊存檔已通關城池若尚未取得該關素材且尚未鍛出對應專武，自動補發 1 份素材
        (p.clearedStages || []).forEach(sid => {
          const stObj = DATA_STAGES.find(s => s.id === sid);
          if (stObj && stObj.dropMaterial) {
            const matId = stObj.dropMaterial;
            const exEq = Object.values(DATA_EQUIPS).find(e => e.forgeRecipe && e.forgeRecipe.matId === matId);
            const alreadyHas = (p.materials[matId] || 0) > 0 || (exEq && (p.equipInventory[exEq.id] || 0) > 0);
            if (!alreadyHas) p.materials[matId] = 1;
          }
        });
        if (!p.tower) p.tower = { maxCleared: 0, claimedMilestones: [], titleUnlocked: false };
        if (p.tower.maxCleared >= 20 && (p.equipInventory.tai_chu_sword || 0) <= 0) p.equipInventory.tai_chu_sword = 1;
        if (!Array.isArray(p.tower.claimedMilestones)) p.tower.claimedMilestones = [];
        BOND_PAIRS.forEach(b => { if (!p.bonds[b.id]) p.bonds[b.id] = 1; });
        // v1.27 八卦玉簡星盤無痛遷移：退還舊外圈悟道點、初始化三才卦槽、依已通關進度自動補發玉簡
        if (!p.jadeSlips) p.jadeSlips = {};
        Object.values(p.roster).forEach(r => {
          if (!Array.isArray(r.jadeSlots)) r.jadeSlots = ['none', 'none', 'none'];
          if (!Array.isArray(r.jadeSlotLvs)) r.jadeSlotLvs = [0, 0, 0];
          if (r.outer) {
            const refund = (r.outer.taiji_amp || 0) + (r.outer.hex_adapt || 0) + (r.outer.qi_flow || 0);
            if (refund > 0) r.wudaoPts = (r.wudaoPts || 0) + refund;
            delete r.outer;
          }
        });
        Object.values(DATA_JADE_SLIPS).forEach(js => {
          if (js.stageId && (p.clearedStages || []).includes(js.stageId)) p.jadeSlips[js.id] = 1;
          if (js.towerFloor && (p.tower?.maxCleared || 0) >= js.towerFloor) p.jadeSlips[js.id] = 1;
        });
        if (!Array.isArray(p.pvpPresets) || p.pvpPresets.length !== 3) {
          p.pvpPresets = DEFAULT_PVP_PRESETS.map(pr => ({ name: pr.name, picks: [...pr.picks], commander: pr.commander || pr.picks[0] }));
        } else {
          p.pvpPresets = p.pvpPresets.map((pr, idx) => {
            const pks = (pr && Array.isArray(pr.picks)) ? pr.picks.filter(id => ALL_PLAYER_IDS.includes(id)).slice(0, 5) : [...DEFAULT_PVP_PRESETS[idx].picks];
            const cmd = (pr && pr.commander && pks.includes(pr.commander)) ? pr.commander : (pks[0] || null);
            return { name: (pr && pr.name) ? pr.name : DEFAULT_PVP_PRESETS[idx].name, picks: pks, commander: cmd };
          });
        }
        if (typeof p.pvpActivePreset !== 'number' || p.pvpActivePreset < 0 || p.pvpActivePreset > 2) {
          p.pvpActivePreset = 0;
        }
        return p;
      }
    }
  } catch (e) {}
  return createDefaultSave();
}
function persistSave() {
  try { localStorage.setItem(SAVE_KEY, JSON.stringify(saveData)); } catch (e) {}
  updateGlobalNav();
}
function closeModal(id) { document.getElementById(id).classList.remove('show'); }

function getEquipWearers(eqId) {
  const wearers = [];
  Object.keys(saveData.roster).forEach(uid => {
    const eq = saveData.roster[uid].equip;
    if (eq.weapon === eqId || eq.ritual === eqId || eq.book === eqId) wearers.push(uid);
  });
  return wearers;
}
function getJadeWearer(jadeId) {
  for (const uid of Object.keys(saveData.roster)) {
    const sl = saveData.roster[uid].jadeSlots || [];
    if (sl.includes(jadeId)) return uid;
  }
  return null;
}
function getUnitJadeSlotBonuses(progOrUnit) {
  const lvs = (progOrUnit && progOrUnit.jadeSlotLvs) ? progOrUnit.jadeSlotLvs : [0, 0, 0];
  let statPct = 0, dmgPct = 0, hpBonus = 0;
  for (let i = 0; i < 3; i++) {
    const lv = lvs[i] || 0;
    const baseLv = Math.min(3, lv);
    const transcendLv = Math.max(0, lv - 3);
    statPct += baseLv * 0.03;
    dmgPct += transcendLv * 0.04;
    hpBonus += transcendLv * 15;
  }
  return { statPct, dmgPct, hpBonus };
}
function hasJade(u, jadeId) {
  return Boolean(u && isHumanControlledTeam(u.team) && Array.isArray(u.jadeSlips) && u.jadeSlips.includes(jadeId));
}
function isJadeAwakened(u, jadeId) {
  if (!hasJade(u, jadeId)) return false;
  const js = DATA_JADE_SLIPS[jadeId];
  return Boolean(js && js.trigram === u.trigram);
}
function getJadeForStage(stageId) {
  return Object.values(DATA_JADE_SLIPS).find(j => j.stageId === stageId) || null;
}

const AudioManager = {
  noiseBuf: null,
  ensureCtx() {
    if (!audioCtx) audioCtx = new (window.AudioContext || window.webkitAudioContext)();
    if (audioCtx.state === 'suspended') audioCtx.resume().catch(() => {});
    if (!this.noiseBuf) {
      const len = Math.floor(audioCtx.sampleRate * 0.35);
      const buf = audioCtx.createBuffer(1, len, audioCtx.sampleRate);
      const ch = buf.getChannelData(0);
      for (let i = 0; i < len; i++) ch[i] = Math.random() * 2 - 1;
      this.noiseBuf = buf;
    }
    return audioCtx;
  },
  playTone(ctx, type, f1, f2, dur, peak, delay = 0) {
    const t0 = ctx.currentTime + delay;
    const osc = ctx.createOscillator(), g = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(f1, t0);
    if (f2 !== f1) osc.frequency.exponentialRampToValueAtTime(Math.max(24, f2), t0 + dur * 0.85);
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.linearRampToValueAtTime(peak, t0 + 0.012);
    g.gain.exponentialRampToValueAtTime(0.0008, t0 + dur);
    osc.connect(g); g.connect(ctx.destination);
    osc.start(t0); osc.stop(t0 + dur + 0.02);
  },
  playNoise(ctx, freq, q, dur, peak, delay = 0) {
    const t0 = ctx.currentTime + delay;
    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuf;
    const flt = ctx.createBiquadFilter();
    flt.type = 'bandpass'; flt.frequency.setValueAtTime(freq, t0); flt.Q.setValueAtTime(q, t0);
    const g = ctx.createGain();
    g.gain.setValueAtTime(peak, t0);
    g.gain.exponentialRampToValueAtTime(0.0008, t0 + dur);
    src.connect(flt); flt.connect(g); g.connect(ctx.destination);
    src.start(t0); src.stop(t0 + dur + 0.02);
  },
  play(type) {
    if (!soundEnabled) return;
    try {
      const ctx = this.ensureCtx();
      if (type === 'ult') {
        // 戰鼓重擊 + 古鐘長鳴 + 劍氣破空
        this.playTone(ctx, 'sine', 115, 36, 0.42, 0.24, 0);
        this.playTone(ctx, 'triangle', 293.66, 293.66, 0.65, 0.12, 0.03);
        this.playTone(ctx, 'sine', 587.33, 584, 0.55, 0.08, 0.03);
        this.playNoise(ctx, 1400, 1.4, 0.22, 0.11, 0.02);
      } else if (type === 'thunder') {
        this.playTone(ctx, 'sine', 130, 32, 0.36, 0.24, 0);
        this.playNoise(ctx, 900, 0.9, 0.28, 0.16, 0);
      } else if (type === 'slash') {
        this.playTone(ctx, 'sawtooth', 220, 56, 0.13, 0.13, 0);
        this.playNoise(ctx, 2200, 1.8, 0.11, 0.11, 0);
      } else if (type === 'taiji') {
        // 五聲音階（宮商角徵羽）快撥古琴琶音
        [261.63, 293.66, 329.63, 392.0, 523.25].forEach((hz, i) => {
          this.playTone(ctx, 'triangle', hz, hz * 1.004, 0.34, 0.09, i * 0.045);
        });
      } else if (type === 'guqin') {
        [329.63, 392.0, 440.0].forEach((hz, i) => {
          this.playTone(ctx, 'triangle', hz, hz, 0.26, 0.09, i * 0.04);
        });
      } else if (type === 'bell') {
        this.playTone(ctx, 'sine', 261.63, 260, 0.45, 0.12, 0);
        this.playTone(ctx, 'sine', 523.25, 520, 0.36, 0.06, 0);
      } else if (type === 'undo') {
        this.playTone(ctx, 'sine', 420, 260, 0.09, 0.07, 0);
      } else {
        this.playTone(ctx, 'sine', 310, 450, 0.07, 0.06, 0);
      }
    } catch (e) {}
  }
};
function toggleSound() {
  soundEnabled = !soundEnabled;
  document.getElementById('btnSound').textContent = soundEnabled ? '🔊' : '🔇';
}

// ============================================================================
// 四、 場景切換、春秋 SVG 輿圖、武將履歷抽屜、裝備庫抽屜
// ============================================================================
let currentScene = 'map';
function switchScene(scene) {
  currentScene = scene;
  closeModal('stageBriefingModal');
  ['map', 'camp', 'shop', 'tower', 'battle'].forEach(s => {
    const el = document.getElementById('scene' + s.charAt(0).toUpperCase() + s.slice(1));
    if (el) el.classList.toggle('active', s === scene);
  });
  const shell = document.querySelector('.mobile-shell');
  if (shell) {
    shell.classList.toggle('in-battle', scene === 'battle');
    shell.classList.toggle('in-map', scene === 'map');
    shell.classList.toggle('in-camp', scene === 'camp');
  }
  document.getElementById('bottomNav').style.display = (scene === 'battle') ? 'none' : 'grid';
  document.getElementById('navMap').classList.toggle('active', scene === 'map');
  document.getElementById('navCamp').classList.toggle('active', scene === 'camp');
  document.getElementById('navShop').classList.toggle('active', scene === 'shop');
  if (scene === 'map') {
    renderMapScene();
    requestAnimationFrame(() => {
      resizeWorldMap();
      centerMapOnSelected(true);
    });
  }
  if (scene === 'camp') renderCampScene();
  if (scene === 'shop') renderShopScene();
  if (scene === 'tower') renderTowerScene();
  if (scene === 'battle') resizeBoard();
  updateGlobalNav();
}
function updateGlobalNav() {
  const recCnt = Object.keys(saveData.roster || {}).length;
  const clrCnt = (saveData.clearedStages || []).length;
  document.getElementById('navGold').textContent = `收徒:${recCnt}/15`;
  document.getElementById('navSuxiu').textContent = `通關:${clrCnt}/15`;
  const seal = document.getElementById('grandTitleSeal');
  if (seal) seal.classList.toggle('show', Boolean(saveData.tower && saveData.tower.titleUnlocked));
  const tBtn = document.getElementById('btnOpenTower');
  if (tBtn) {
    const unlocked = isTowerUnlocked();
    const maxC = saveData.tower?.maxCleared || 0;
    tBtn.className = 'btn sm ' + (unlocked ? 'primary' : '');
    tBtn.textContent = !unlocked
      ? '🔒 天道之塔'
      : (maxC >= 20 ? `🗼 無盡深淵(${maxC}F)` : `🗼 天道之塔(${maxC}/20)`);
  }
}
function isStageUnlocked(st) { return !st.req || saveData.clearedStages.includes(st.req); }

// ---- v1.17 春秋大輿圖攝影機系統（等比真實中國版圖、單指拖曳慣性、一鍵全覽切換） ----
const MAP_W = 1000;
const MAP_H = 1480;
const MAP_CENTER_X = 548;
const MAP_CENTER_Y = 740;
let mapZoomMode = 'explore'; // 'explore' | 'overview'
let mapCamX = 0, mapCamY = 0, mapCamScale = 1;
let mapTargetX = null, mapTargetY = null;
let mapVelX = 0, mapVelY = 0;
let mapDragActive = false, mapDragMoved = false;
let mapPointerId = null, mapStartX = 0, mapStartY = 0, mapLastX = 0, mapLastY = 0, mapLastTs = 0;
let mapAnimRaf = null;

function getMapViewportSize() {
  const vp = document.getElementById('mapViewport');
  return { w: (vp && vp.clientWidth) || 380, h: (vp && vp.clientHeight) || 540 };
}

function computeMapScale() {
  const { w, h } = getMapViewportSize();
  if (mapZoomMode === 'overview') {
    // 全覽滿屏：維持真實地理 1:1 比例，並以較大邊撐滿整個直向螢幕（零上下黑邊），中原 15 城完整入鏡
    return Math.max(w / MAP_W, h / MAP_H);
  }
  // 探索放大模式：比例不變，清楚放大列國城池，支援上下左右流暢拖曳
  return Math.max((w / MAP_W) * 1.65, (h / MAP_H) * 1.48);
}

function clampMapCamera(x, y) {
  const { w, h } = getMapViewportSize();
  const sw = MAP_W * mapCamScale;
  const sh = MAP_H * mapCamScale;
  let cx = x, cy = y;
  if (sw <= w) cx = (w - sw) / 2;
  else cx = Math.min(0, Math.max(w - sw, cx));
  if (sh <= h) cy = (h - sh) / 2;
  else cy = Math.min(0, Math.max(h - sh, cy));
  return { x: cx, y: cy };
}

function applyMapTransform() {
  const layer = document.getElementById('mapCameraLayer');
  if (!layer) return;
  layer.style.transform = `translate3d(${mapCamX.toFixed(1)}px, ${mapCamY.toFixed(1)}px, 0) scale(${mapCamScale.toFixed(4)})`;
}

function startMapCameraLoop() {
  if (mapAnimRaf) return;
  const step = () => {
    mapAnimRaf = null;
    if (currentScene !== 'map') return;
    let moved = false;
    if (mapTargetX !== null && mapTargetY !== null && !mapDragActive) {
      const dx = mapTargetX - mapCamX, dy = mapTargetY - mapCamY;
      if (Math.hypot(dx, dy) < 0.8) {
        mapCamX = mapTargetX; mapCamY = mapTargetY;
        mapTargetX = null; mapTargetY = null;
      } else {
        mapCamX += dx * 0.2; mapCamY += dy * 0.2;
      }
      moved = true;
    } else if (!mapDragActive && (Math.abs(mapVelX) > 0.25 || Math.abs(mapVelY) > 0.25)) {
      mapCamX += mapVelX; mapCamY += mapVelY;
      mapVelX *= 0.88; mapVelY *= 0.88;
      const cl = clampMapCamera(mapCamX, mapCamY);
      if (cl.x !== mapCamX) { mapCamX = cl.x; mapVelX = 0; }
      if (cl.y !== mapCamY) { mapCamY = cl.y; mapVelY = 0; }
      moved = true;
    }
    if (moved) {
      applyMapTransform();
      mapAnimRaf = requestAnimationFrame(step);
    }
  };
  mapAnimRaf = requestAnimationFrame(step);
}

function focusMapOn(mx, my, immediate = false) {
  mapCamScale = computeMapScale();
  const { w, h } = getMapViewportSize();
  const desired = clampMapCamera(w / 2 - mx * mapCamScale, h / 2 - my * mapCamScale);
  mapVelX = 0; mapVelY = 0;
  if (immediate || mapZoomMode === 'overview') {
    mapCamX = desired.x; mapCamY = desired.y;
    mapTargetX = null; mapTargetY = null;
    applyMapTransform();
  } else {
    mapTargetX = desired.x; mapTargetY = desired.y;
    startMapCameraLoop();
  }
}

function centerMapOnSelected(immediate = false) {
  const sel = DATA_STAGES.find(s => s.id === saveData.selectedStageId) || DATA_STAGES[0];
  if (mapZoomMode === 'overview') {
    mapZoomMode = 'explore';
    updateMapZoomBtnUi();
  }
  focusMapOn(sel.x, sel.y, immediate);
}

function updateMapZoomBtnUi() {
  const btn = document.getElementById('btnMapZoomToggle');
  if (!btn) return;
  btn.textContent = mapZoomMode === 'overview' ? '🔎 放大' : '🔍 全覽';
  btn.classList.toggle('overview', mapZoomMode === 'overview');
}

function toggleMapZoom() {
  mapZoomMode = (mapZoomMode === 'explore') ? 'overview' : 'explore';
  updateMapZoomBtnUi();
  mapCamScale = computeMapScale();
  if (mapZoomMode === 'overview') {
    const { w, h } = getMapViewportSize();
    const cl = clampMapCamera(w / 2 - MAP_CENTER_X * mapCamScale, h / 2 - MAP_CENTER_Y * mapCamScale);
    mapCamX = cl.x; mapCamY = cl.y;
    mapTargetX = null; mapTargetY = null;
    mapVelX = 0; mapVelY = 0;
    applyMapTransform();
  } else {
    const sel = DATA_STAGES.find(s => s.id === saveData.selectedStageId) || DATA_STAGES[0];
    focusMapOn(sel.x, sel.y, true);
  }
}

function resizeWorldMap() {
  if (currentScene !== 'map') return;
  mapCamScale = computeMapScale();
  const cl = clampMapCamera(mapCamX, mapCamY);
  mapCamX = cl.x; mapCamY = cl.y;
  applyMapTransform();
}
window.addEventListener('resize', resizeWorldMap);

function initMapPointerControls() {
  const vp = document.getElementById('mapViewport');
  if (!vp || vp.dataset.mapPtrBound) return;
  vp.dataset.mapPtrBound = '1';

  vp.addEventListener('pointerdown', e => {
    if (e.button !== 0 && e.pointerType === 'mouse') return;
    mapPointerId = e.pointerId;
    mapDragActive = true;
    mapDragMoved = false;
    mapStartX = mapLastX = e.clientX;
    mapStartY = mapLastY = e.clientY;
    mapLastTs = performance.now();
    mapVelX = 0; mapVelY = 0;
    mapTargetX = null; mapTargetY = null;
    try { vp.setPointerCapture(e.pointerId); } catch (err) {}
  });

  vp.addEventListener('pointermove', e => {
    if (!mapDragActive || e.pointerId !== mapPointerId) return;
    const totalDist = Math.hypot(e.clientX - mapStartX, e.clientY - mapStartY);
    if (totalDist >= 8) mapDragMoved = true;
    if (mapDragMoved) {
      const dx = e.clientX - mapLastX;
      const dy = e.clientY - mapLastY;
      const cl = clampMapCamera(mapCamX + dx, mapCamY + dy);
      mapCamX = cl.x; mapCamY = cl.y;
      const now = performance.now();
      const dt = Math.max(8, now - mapLastTs);
      mapVelX = dx * (16 / dt);
      mapVelY = dy * (16 / dt);
      mapLastTs = now;
      applyMapTransform();
    }
    mapLastX = e.clientX;
    mapLastY = e.clientY;
  });

  const finishMapPointer = e => {
    if (!mapDragActive || e.pointerId !== mapPointerId) return;
    mapDragActive = false;
    try { vp.releasePointerCapture(e.pointerId); } catch (err) {}
    if (mapDragMoved) {
      startMapCameraLoop();
      return;
    }
    if (!mapDragMoved) {
      // 透過座標命中判定點擊的城池節點（不受 setPointerCapture 干擾）
      const rect = vp.getBoundingClientRect();
      const mx = (e.clientX - rect.left - mapCamX) / mapCamScale;
      const my = (e.clientY - rect.top - mapCamY) / mapCamScale;
      let hitStage = null, bestD = 42;
      DATA_STAGES.forEach(st => {
        if (!isStageUnlocked(st)) return;
        const d = Math.hypot(mx - st.x, my - st.y);
        if (d < bestD) { bestD = d; hitStage = st; }
      });
      if (hitStage) {
        saveData.selectedStageId = hitStage.id;
        persistSave();
        renderMapScene();
        if (mapZoomMode === 'explore') focusMapOn(hitStage.x, hitStage.y, false);
        openStageBriefingModal(hitStage.id);
      }
    }
  };
  vp.addEventListener('pointerup', finishMapPointer);
  vp.addEventListener('pointercancel', finishMapPointer);
}

function populateStageBriefing(stageId) {
  const sel = DATA_STAGES.find(s => s.id === (stageId || saveData.selectedStageId)) || DATA_STAGES[0];
  const isCleared = saveData.clearedStages.includes(sel.id);
  document.getElementById('briefRegion').textContent = `${sel.region}・${sel.cityLabel}${sel.isSecret ? ' ★隱藏外傳' : ''}`;
  document.getElementById('briefName').textContent = sel.name;
  const stEl = document.getElementById('briefStatus');
  stEl.textContent = isCleared ? '🚩 已插旗通關' : '⚔ 尚未攻克';
  stEl.className = 'pill ' + (isCleared ? 'gold' : 'player');

  let dropLine = '';
  if (sel.firstClearRecruit && DATA_UNITS[sel.firstClearRecruit]) {
    const rec = DATA_UNITS[sel.firstClearRecruit];
    const joined = Boolean(saveData.roster[sel.firstClearRecruit]);
    dropLine += `<br><span style="color:#8ec9a4;">👤 首通收徒入隊：<strong>${rec.name}</strong>（${rec.role}）${joined ? '【已入隊】' : '【未招募】'}</span>`;
  }
  if (sel.firstClearEquip) {
    const eq = DATA_EQUIPS[sel.firstClearEquip];
    const owned = (saveData.equipInventory[sel.firstClearEquip] || 0) > 0;
    dropLine += `<br><span style="color:#ecd29b;">🎁 首通掉落典籍：${eq.name}${owned ? '（已取得）' : '（未取得）'}</span>`;
  }
  if (sel.dropMaterial && DATA_MATERIALS[sel.dropMaterial]) {
    const mat = DATA_MATERIALS[sel.dropMaterial];
    const matCnt = (saveData.materials && saveData.materials[mat.id]) || 0;
    const exEq = Object.values(DATA_EQUIPS).find(e => e.forgeRecipe && e.forgeRecipe.matId === mat.id);
    const crafted = exEq && (saveData.equipInventory[exEq.id] || 0) > 0;
    dropLine += `<br><span style="color:#b5ded8;">🔨 通關素材：<strong>${mat.name}</strong>（合成${exEq ? `【${exEq.name}】` : '專武'}｜${crafted ? '已鍛造' : `持有:${matCnt}`}）</span>`;
  }
  const stJade = getJadeForStage(sel.id);
  if (stJade) {
    const hasJ = Boolean(saveData.jadeSlips && saveData.jadeSlips[stJade.id]);
    dropLine += `<br><span style="color:#dfc7ed;">☯ 首通掉落玉簡：<strong>【${TRIGRAM_LABELS[stJade.trigram]}・${stJade.name}】</strong>（${stJade.shortBase}）${hasJ ? '【已收藏】' : '【未取得】'}</span>`;
  }
  const dojo = DATA_DOJO_CONFIG[sel.id] || { size: 5, aiTier: 'master', startHex: 'qian', playerStyle: '孔門精銳', playerPicks: ['p_kong','p_lu','p_hui','p_zixia','p_zhonggong'], enemyPicks: ['p_kong','p_lu','p_hui','p_zixia','p_zhonggong'], style: '名將對決', tip: '' };
  const startHexObj = DATA_HEXAGRAMS.find(h => h.id === (dojo.startHex || 'qian')) || DATA_HEXAGRAMS[0];
  const pCmdId = dojo.playerPicks[0];
  const pCmdName = DATA_UNITS[pCmdId]?.name || '';
  const pAura = DATA_COMMANDER_AURAS[pCmdId];
  const pQb = getQibingLevelForPicks(dojo.playerPicks);
  const pRosterStr = dojo.playerPicks.map((id, i) => i === 0 ? `👑${DATA_UNITS[id]?.name}` : DATA_UNITS[id]?.name).join('、');
  const eCmdId = dojo.enemyPicks[0];
  const eCmdName = DATA_UNITS[eCmdId]?.name || '';
  const eAura = DATA_COMMANDER_AURAS[eCmdId];
  const eQb = 0;
  const eRosterStr = dojo.enemyPicks.map((id, i) => i === 0 ? `👑${DATA_UNITS[id]?.name}` : DATA_UNITS[id]?.name).join('、');
  let recLine = '';
  if (sel.firstClearRecruit && DATA_UNITS[sel.firstClearRecruit]) {
    const rec = DATA_UNITS[sel.firstClearRecruit];
    const joined = Boolean(saveData.roster[sel.firstClearRecruit]);
    recLine = `<div style="margin-top:5px; color:#8ec9a4;">👤 首通解鎖圖鑑：<strong>${rec.name}</strong>（${rec.role}）${joined ? '【已收錄】' : '【未收錄】'}</div>`;
  }
  document.getElementById('briefMeta').innerHTML =
    `<div style="margin-bottom:6px;">殘局規模：<strong style="color:#ecd29b;">${dojo.size}v${dojo.size} 固定陣容</strong>（${AI_TIER_LABELS[dojo.aiTier]}）｜開局：<strong style="color:#8ec9c2;">${startHexObj.name}</strong></div>` +
    `<div style="background:#10211f; border:1px solid #3f756e; border-radius:6px; padding:6px 8px; margin-bottom:5px;">` +
      `<div style="color:#9dd4cc; font-weight:900;">🔵 我方固定【${dojo.playerStyle}】${pQb ? ` <span style="color:#79c997;">[奇兵Lv.${pQb}]</span>` : ''}</div>` +
      `<div>${pRosterStr}</div>` +
      `<div style="font-size:0.72rem; color:#ecd29b; margin-top:2px;">主帥【${pCmdName}・${pAura?.name || ''}】：${pAura?.desc || ''}</div>` +
    `</div>` +
    `<div style="background:#261213; border:1px solid #8f2b26; border-radius:6px; padding:6px 8px; margin-bottom:5px;">` +
      `<div style="color:#ffb3c4; font-weight:900;">🔴 敵方軟克制【${dojo.style}】${eQb ? ` <span style="color:#f0a45d;">[奇兵Lv.${eQb}]</span>` : ''}</div>` +
      `<div>${eRosterStr}</div>` +
      `<div style="font-size:0.72rem; color:#f0c29b; margin-top:2px;">敵帥【${eCmdName}・${eAura?.name || ''}】：${eAura?.desc || ''}</div>` +
    `</div>` +
    `<div style="color:#b5ded8; font-size:0.75rem;">💡 逆克制破局：${dojo.tip}</div>${recLine}`;
}

function openStageBriefingModal(stageId) {
  populateStageBriefing(stageId);
  document.getElementById('stageBriefingModal').classList.add('show');
}

function renderMapScene() {
  initMapPointerControls();
  updateMapZoomBtnUi();
  const routesG = document.getElementById('mapRoutesLayer');
  const citiesG = document.getElementById('mapCitiesLayer');
  routesG.innerHTML = ''; citiesG.innerHTML = '';
  const ns = 'http://www.w3.org/2000/svg';

  DATA_STAGES.forEach(st => {
    if (!st.req) return;
    const prev = DATA_STAGES.find(s => s.id === st.req); if (!prev) return;
    const unlocked = isStageUnlocked(st);
    const line = document.createElementNS(ns, 'line');
    line.setAttribute('x1', prev.x); line.setAttribute('y1', prev.y);
    line.setAttribute('x2', st.x);   line.setAttribute('y2', st.y);
    line.setAttribute('stroke', unlocked ? '#d4af6a' : '#4a453c');
    line.setAttribute('stroke-width', unlocked ? '4' : '2.5');
    line.setAttribute('stroke-dasharray', unlocked ? (st.isSecret ? '8,6' : 'none') : '7,7');
    line.setAttribute('opacity', unlocked ? '0.88' : '0.45');
    routesG.appendChild(line);
  });

  DATA_STAGES.forEach(st => {
    const unlocked = isStageUnlocked(st), cleared = saveData.clearedStages.includes(st.id), selected = saveData.selectedStageId === st.id;
    const g = document.createElementNS(ns, 'g');
    g.setAttribute('class', 'city-node' + (unlocked ? '' : ' locked'));
    g.setAttribute('transform', `translate(${st.x}, ${st.y})`);

    if (selected) {
      const ring = document.createElementNS(ns, 'circle');
      ring.setAttribute('r', '32'); ring.setAttribute('fill', 'none'); ring.setAttribute('stroke', '#d4af6a');
      ring.setAttribute('stroke-width', '3.5'); ring.setAttribute('class', 'city-ring-pulse');
      g.appendChild(ring);
    }
    const base = document.createElementNS(ns, 'circle');
    base.setAttribute('r', '24');
    base.setAttribute('fill', cleared ? '#173022' : (unlocked ? '#1c1b18' : '#0f1011'));
    base.setAttribute('stroke', selected ? '#ecd29b' : (cleared ? '#6eb589' : (unlocked ? '#6ea8a1' : '#3f3a32')));
    base.setAttribute('stroke-width', selected ? '3.5' : '2.5');
    g.appendChild(base);

    const castle = document.createElementNS(ns, 'path');
    castle.setAttribute('d', 'M -15,11 L -15,-3 L -19,-3 L -11,-13 L 11,-13 L 19,-3 L 15,-3 L 15,11 Z');
    castle.setAttribute('fill', cleared ? '#9ed4b2' : (st.isSecret ? '#c792d4' : '#eae3d5'));
    g.appendChild(castle);
    const gate = document.createElementNS(ns, 'path');
    gate.setAttribute('d', 'M -5,11 L -5,2 A 5,5 0 0,1 5,2 L 5,11 Z'); gate.setAttribute('fill', '#0b0c0d');
    g.appendChild(gate);

    if (cleared) {
      const pole = document.createElementNS(ns, 'line');
      pole.setAttribute('x1', '12'); pole.setAttribute('y1', '-8'); pole.setAttribute('x2', '12'); pole.setAttribute('y2', '-30');
      pole.setAttribute('stroke', '#ecd29b'); pole.setAttribute('stroke-width', '2.5'); g.appendChild(pole);
      const flag = document.createElementNS(ns, 'polygon');
      flag.setAttribute('points', '12,-30 31,-24 12,-17'); flag.setAttribute('fill', '#b82e28'); flag.setAttribute('stroke', '#ecd29b'); flag.setAttribute('stroke-width', '1.2'); g.appendChild(flag);
    }

    const lblBg = document.createElementNS(ns, 'rect');
    lblBg.setAttribute('x', '-44'); lblBg.setAttribute('y', '27'); lblBg.setAttribute('width', '88'); lblBg.setAttribute('height', '22'); lblBg.setAttribute('rx', '5');
    lblBg.setAttribute('fill', selected ? '#473216' : 'rgba(16, 15, 13, 0.94)'); lblBg.setAttribute('stroke', selected ? '#d4af6a' : '#4a4337'); lblBg.setAttribute('stroke-width', '1.4');
    g.appendChild(lblBg);
    const lbl = document.createElementNS(ns, 'text');
    lbl.setAttribute('x', '0'); lbl.setAttribute('y', '42'); lbl.setAttribute('text-anchor', 'middle');
    lbl.setAttribute('fill', selected ? '#fff3d6' : '#eae3d5'); lbl.setAttribute('font-family', 'Noto Serif TC, KaiTi, serif'); lbl.setAttribute('font-size', '13.5'); lbl.setAttribute('font-weight', '900');
    lbl.textContent = st.cityLabel; g.appendChild(lbl);

    citiesG.appendChild(g);
  });

  populateStageBriefing(saveData.selectedStageId);
}

const DATA_GUIDE_BOOK = {
  rules: [
    {
      seal: '交', tone: 'cyan', title: '交替單隻行動', sub: '開局卜先手・輪流 1 隻',
      bullets: [
        '開局卜陰陽定先手，雙方每次輪流操作 <span class="sk-num">1</span> 位武將。',
        '全場行動點耗盡後，進入大回合末結算（靈獸、箭塔、灼燒內傷、杏壇計分）。'
      ]
    },
    {
      seal: '壇', tone: 'gold', title: '雙重勝利條件', sub: '全滅對手 或 杏壇 3 分',
      bullets: [
        '<strong>全滅勝利</strong>：擊破敵方所有正式武將。',
        '<strong>杏壇積分</strong>：中央【杏壇十字 5 格】人多者 <span class="sk-num">+1</span> 分，<strong>平手雙方皆不加分</strong>，先滿 <span class="sk-num">3</span> 分即勝（召喚物與箭塔不計）。',
        '<strong>佈陣期</strong>：第 <span class="sk-num">1</span> 大回合不計分，第 <span class="sk-num">2</span> 大回合起正式計分。'
      ]
    },
    {
      seal: '局', tone: 'cyan', title: '殘局與公平演武', sub: '滿配專武・零刷裝純戰棋',
      bullets: [
        '全 <span class="sk-num">15</span> 名將統一滿配專武＋單一本命天賦，純拼走位與決策。',
        '<strong>春秋 15 關</strong>：固定主題陣容對抗軟克制敵軍。',
        '<strong>跨機演武／電腦測陣／天道 15F</strong>：開放自由 <span class="sk-num">15 選 5</span>。'
      ]
    },
    {
      seal: '陣', tone: 'gold', title: '陣前站位與設帥', sub: '中軍置中・獨立指定主帥',
      bullets: [
        '點將台站位依序為：<strong>#1 中軍、#2 中左、#3 中右、#4 最左、#5 最右</strong>。',
        '點擊兩位已選名將可互換站位；點擊 <strong>☆設帥</strong> 獨立指定主帥光環，不影響站位。'
      ]
    }
  ],
  morale: [
    {
      seal: '意', tone: 'gold', title: '浩然戰意 0～5 階', sub: '0 階開局・挨打不漲意',
      bullets: [
        '全員統一 <span class="sk-num">0</span> 階開局，杜絕首回合秒殺。',
        '<strong>+1 階</strong>：主動普攻、克己防禦（每回合限 1 次）、太極合擊、純陽／純陰歸元。',
        '<strong>+2 階</strong>：擊殺敵方正式武將。單純挨打不會獲得戰意。'
      ]
    },
    {
      seal: '鋒', tone: 'crimson', title: '二階開鋒與大絕', sub: '2 階開專武・4 階開大絕',
      bullets: [
        '<strong>戰意 ≥ 2 階</strong>：解鎖絕招（不耗戰意、CD 2）並<strong>喚醒專武開鋒</strong>。若被挫銳打回 1 階，專武特效暫時熄火。',
        '<strong>戰意 ≥ 4 階</strong>：解鎖大絕（CD 3、施放落 2 階）與合體奧義（每組每場限 1 次）。'
      ]
    },
    {
      seal: '遺', tone: 'gold', title: '遺志傳承', sub: '隊友陣亡・全隊爆發反擊',
      bullets: [
        '每名正式友軍陣亡時，存活全隊立即獲得：',
        '戰意 <span class="sk-num">+1</span> 階、護盾 <span class="sk-num">+15%</span> 最大生命、全技能 CD <span class="sk-num">-1</span>。'
      ]
    },
    {
      seal: '孤', tone: 'crimson', title: '孤軍覺醒雙動', sub: '剩 1～2 人且落後 ≥2 人',
      bullets: [
        '我方僅剩 <span class="sk-num">1～2</span> 人且人數落後敵方 <span class="sk-num">≥2</span> 人時自動啟動。',
        '獲得 <strong>2 AP 雙動</strong>、<strong>杏壇權重 ×2</strong>、<strong>免疫挫銳</strong>、每回合首次硬控免疫，並享攻防加成（2 人 ±25%、1 人 ±35%）。'
      ]
    },
    {
      seal: '底', tone: 'cyan', title: '固窮傷害底線', sub: '單次承傷上限防秒殺',
      bullets: [
        '單次普攻／絕招最多扣除目標 <span class="sk-num">55%</span> 最大生命。',
        '單次大絕／合體最多扣除目標 <span class="sk-num">75%</span> 最大生命。'
      ]
    }
  ],
  hex: [
    {
      seal: '重', tone: 'gold', title: '天人合一六十四卦', sub: '場地(上卦) × 本命(下卦)',
      bullets: [
        '<strong>天人合一（同卦 8 純卦）</strong>：覺醒本命超能力。',
        '<strong>陰陽相濟（對沖 8 名卦）</strong>：開啟跨界奇變（如水火既濟、火水未濟）。',
        '其餘 48 常卦依當前天時常規生效。'
      ]
    },
    {
      seal: '陣', tone: 'gold', title: '八大單卦常駐卦陣', sub: '7×2+1 雙核成陣・天時×1.5',
      bullets: [
        '<strong>☀️ 乾陣（孔子1人即啟）</strong>：全隊暴+15%、暴傷+25%，首暴穿防30%。',
        '<strong>🔥 離陣（子夏/泰山）</strong>：離將攻必疊灼燒，目標每層灼燒增傷+8%。',
        '<strong>⚡ 震陣（子路/冉有）</strong>：震將移+1、每移1格+10%傷，擊殺或暴擊可撤退。',
        '<strong>⛰️ 艮陣（仲弓/閔子騫）</strong>：艮將未移減傷25%，受擊反彈防禦40%真傷。',
        '<strong>🌬️ 巽陣（阿谷/宰我）</strong>：巽將閃避+20%，閃避或睡眠/沉默額外挫銳-1。',
        '<strong>💧 坎陣（顏回/冉伯牛）</strong>：坎將受療+20%，首淨/轉厄反彈3格2層內傷。',
        '<strong>🌍 坤陣（子貢/顏徵在）</strong>：坤將與召喚物每回+35盾、有盾免暴、召傷+25%。',
        '<strong>🌊 兌陣（子游/南子）</strong>：全隊太極+35%傷附易傷，兌將打負面+20%傷。'
      ]
    },
    {
      seal: '天', tone: 'cyan', title: '八純卦天時速查', sub: '每 2 大回合輪轉・同卦陣×1.5',
      customHtml: `<div class="guide-hex-grid">
        <div class="guide-hex-item"><strong>乾</strong>：攻+25%、暴+30%</div>
        <div class="guide-hex-item"><strong>坤</strong>：防+50%、移-1</div>
        <div class="guide-hex-item"><strong>坎</strong>：積水耗2、陰+25%</div>
        <div class="guide-hex-item"><strong>離</strong>：陽+25%、普攻灼燒</div>
        <div class="guide-hex-item"><strong>震</strong>：移+1、攻+15%</div>
        <div class="guide-hex-item"><strong>巽</strong>：射程+1、暴+10%</div>
        <div class="guide-hex-item"><strong>艮</strong>：未移減傷30%、防+20%</div>
        <div class="guide-hex-item"><strong>兌</strong>：治療+30%、太極+20傷</div>
      </div><div style="margin-top:8px; font-size:0.73rem; color:#ecd29b;">★ 當場地天時與己方常駐【單卦卦陣】同卦時，該卦陣所有效果自動增幅至 <strong>1.5×</strong>！</div>`
    },
    {
      seal: '易', tone: 'purple', title: '改寫天時與逆命易卦', sub: '主動切卦・主帥同卦逆命',
      bullets: [
        '<strong>主動切卦</strong>：孔子【韋編三絕】（0 AP、戰意≥2、含戰吼）；子貢【以財易卦】（0 AP、300兩）。',
        '<strong>【逆命易卦】</strong>（每場1次，<strong>僅當主帥或與主帥同卦時觸發</strong>）：',
        '殘血(&lt;50%)改卦：<strong>子路→震</strong>（開大絕亦可）、<strong>仲弓→艮(+45盾)</strong>、<strong>冉伯牛→坎</strong>。',
        '滿戰意(5階)改卦：<strong>泰山婦人→離</strong>、<strong>阿谷處女→巽</strong>、<strong>南子→兌</strong>。'
      ]
    },
    {
      seal: '印', tone: 'gold', title: '戰場八純卦印', sub: '變卦生成 2 枚・踩格生效',
      bullets: [
        '開局、輪轉或主動切卦時對稱生成 <span class="sk-num">2</span> 枚（場上限 6 枚），悔步可還原：',
        '<strong>乾</strong>：攻+25%暴+35%｜<strong>坤</strong>：+60盾並淨化 1 負面',
        '<strong>坎</strong>：戰意+1、全CD-1（子貢+150兩）｜<strong>離</strong>：穿防30%+灼燒',
        '<strong>震</strong>：攻+15%+打帶跑｜<strong>巽</strong>：射程+1、戰意+1',
        '<strong>艮</strong>：免控護體+減傷30%｜<strong>兌</strong>：自回25%血、2格友回12%血'
      ]
    }
  ],
  taiji: [
    {
      seal: '太', tone: 'gold', title: '太極合擊', sub: '相鄰陰陽互異前後出手',
      bullets: [
        '相鄰 <span class="sk-num">1</span> 格且陰陽互異（陽↔陰）的友軍前後出手自動觸發。',
        '追加<strong>無視高防減免的純真傷</strong>、挫銳目標 <span class="sk-num">-1</span> 階，雙人回血並各 <span class="sk-num">+1</span> 戰意。',
        '孔子天生【陽/陰雙全】，與任一相鄰友軍皆可觸發。'
      ]
    },
    {
      seal: '陽', tone: 'crimson', title: '純陽無極', sub: '存活全陽啟用・斬將回春',
      bullets: [
        '場上存活正式武將全為<strong>純陽</strong>時自動啟用。',
        '主動暴擊或單次造成 <span class="sk-num">≥25%</span> 目標最大生命傷害，額外 <span class="sk-num">+1</span> 戰意（每人每回合限 1 次）。',
        '擊殺敵方正式武將時，擊殺者與最低血友軍各回 <span class="sk-num">20%</span> 血。'
      ]
    },
    {
      seal: '陰', tone: 'cyan', title: '純陰歸元', sub: '存活全陰啟用・輔控漲意',
      bullets: [
        '場上存活正式武將全為<strong>純陰</strong>時自動啟用。',
        '主動施放治療／護盾／淨化，或對敵附加負面狀態，額外 <span class="sk-num">+1</span> 戰意（每人每回合限 1 次）。'
      ]
    },
    {
      seal: '歸', tone: 'purple', title: '太極歸一', sub: '單人陰陽雙全殘局啟用',
      bullets: [
        '場上僅剩 <span class="sk-num">1</span> 名正式武將且為<strong>陽/陰雙全</strong>時啟用。',
        '同時具備【純陽無極】與【純陰歸元】的額外 <span class="sk-num">+1</span> 戰意條件（每回合限 1 次），擊殺正式武將回血 <span class="sk-num">20%</span>。'
      ]
    },
    {
      seal: '合', tone: 'purple', title: '陣型連攜與合體', sub: '水火既濟・地天泰・合體技',
      bullets: [
        '<strong>水火既濟</strong>：子路×顏回相鄰，絕招 CD <span class="sk-num">-1</span>、合體門檻降為 3 階。',
        '<strong>地天泰</strong>：子貢站孔子前方，孔子穿防 <span class="sk-num">30%</span>、子貢減傷 <span class="sk-num">40%</span>。',
        '<strong>合體奧義</strong>：搭檔相鄰（或指定距離）且雙人戰意 ≥4 階可發動，每組每場限 1 次。'
      ]
    }
  ],
  leader: [
    {
      seal: '帥', tone: 'gold', title: '15 主帥光環速查', sub: '鐵壁・控場・爆發・天時',
      bullets: [
        '<strong>乾・離</strong>：孔子(暴擊回10%血/切卦不降意)｜子夏(程+1/打灼燒穿防20%)｜泰山(打盾+20%/灼燒爆燃+25%)',
        '<strong>震・艮</strong>：子路(T1或移≥3穿防20%傷+10%)｜冉有(殺/暴+30盾首+1意)｜仲弓(防+20%/克己55%)｜閔子騫(破半血+65盾淨+1意)',
        '<strong>巽・坎</strong>：阿谷(閃+15%/閃回10%血挫銳)｜宰我(普攻35%挫銳)｜顏回(血+10%/首療淨CD-1)｜冉伯牛(負面-1回/首淨+1意)',
        '<strong>坤・兌</strong>：子貢(+400兩/暴+10%/持金加攻)｜顏徵在(開局+40盾/受療+20%)｜子游(首太極回15%血CD-1/受控-35%傷)｜南子(T1-15%傷/打負面+15%)'
      ]
    },
    {
      seal: '龜', tone: 'cyan', title: '洛水靈龜（西翼）', sub: '高防反傷・全軍回血盾意',
      bullets: [
        '位置 <span class="sk-num">(4,1)</span>｜HP 260 / 防 48，受非真傷攻擊反傷 <span class="sk-num">25%</span>。',
        '<strong>全軍獎勵</strong>：回血 <span class="sk-num">25%</span> ＋ <span class="sk-num">50</span> 護盾 ＋ <span class="sk-num">+1</span> 戰意。',
        '<strong>尾刀永久【龜甲】</strong>：每大回合開始自動 <span class="sk-num">+35</span> 護盾。'
      ]
    },
    {
      seal: '虎', tone: 'crimson', title: '泰山白虎（東翼）', sub: '高攻反擊・全軍增攻穿防',
      bullets: [
        '位置 <span class="sk-num">(4,7)</span>｜HP 220 / 攻 74，近戰反擊極痛。',
        '<strong>全軍獎勵</strong>：攻防 <span class="sk-num">+20%</span>、移動 <span class="sk-num">+1</span>（2 回合）。',
        '<strong>尾刀永久【虎威】</strong>：<span class="sk-num">+1</span> 戰意，所有攻擊永久無視 <span class="sk-num">25%</span> 防禦。'
      ]
    },
    {
      seal: '麟', tone: 'purple', title: '西狩麒麟（T4 聖獸）', sub: '尾刀 +1 杏壇分＋金身',
      bullets: [
        '第 <span class="sk-num">4</span> 大回合且兩翼靈獸清空時降臨（HP 320 / 射程 2）。',
        '<strong>尾刀獎勵</strong>：直接 <span class="sk-num">+1</span> 杏壇積分，全軍淨化並獲 <span class="sk-num">1</span> 回合金身減傷 <span class="sk-num">50%</span>。'
      ]
    }
  ],
  terms: [
    {
      seal: '炎', tone: 'crimson', title: '灼燒與滿層爆燃', sub: '穿盾真傷・5 層溢出即爆',
      bullets: [
        '可疊至 <span class="sk-num">5</span> 層，無視護盾與高防減免直接扣血。',
        '<strong>結算</strong>：每層 <span class="sk-num">8%</span> 最大生命真傷。',
        '<strong>溢出爆燃</strong>：滿 5 層再疊立刻引爆 <span class="sk-num">10%</span> 真傷（每目標每回合上限 3 次）。',
        '<strong>淨化餘燼</strong>：強行淨化每層反噬 <span class="sk-num">4%</span> 真傷（遇【火水未濟】灼燒全傷害減半）。'
      ]
    },
    {
      seal: '傷', tone: 'crimson', title: '內傷與滿層內爆', sub: '穿盾真傷・5 層溢出內爆',
      bullets: [
        '可疊至 <span class="sk-num">5</span> 層，無視護盾與高防減免直接扣血。',
        '<strong>結算</strong>：每層 <span class="sk-num">5%</span> 最大生命真傷。',
        '<strong>溢出內爆</strong>：滿 5 層再疊立刻引爆 <span class="sk-num">8%</span> 真傷（每目標每回合上限 3 次）。',
        '<strong>淨化餘痛</strong>：強行淨化每層反噬 <span class="sk-num">3%</span>（冉伯牛吸收轉移不觸發反噬）。'
      ]
    },
    {
      seal: '破', tone: 'gold', title: '破防 vs 穿防', sub: '狀態減防 vs 當次無視',
      bullets: [
        '<strong>破防</strong>：負面狀態，令目標防禦 <span class="sk-num">-30%</span>。',
        '<strong>穿防 X%</strong>：僅當次攻擊無視目標 <span class="sk-num">X%</span> 防禦。'
      ]
    },
    {
      seal: '暴', tone: 'cyan', title: '暴擊與閃避規則', sub: '防禦抗暴・必中判定',
      bullets: [
        '<strong>暴擊</strong>：基礎 <span class="sk-num">1.5×</span>；每 10 防削弱 5% 暴傷加成（上限 35%）；【禮容護盾】免暴。',
        '<strong>閃避</strong>：上限 <span class="sk-num">95%</span>，僅可閃普攻、反擊與單體非真傷絕招。',
        '<strong>必中</strong>：大絕／合體、真傷、AOE、目標帶【易傷】皆無視閃避。'
      ]
    },
    {
      seal: '守', tone: 'cyan', title: '克己防禦與金身', sub: '減傷免控・無絕對免疫',
      bullets: [
        '<strong>克己防禦</strong>：減傷 <span class="sk-num">45%</span>（仲弓帥 55%）、免疫本次控場與破防、首防 <span class="sk-num">+1</span> 戰意。',
        '<strong>金身減傷</strong>：孔子擊殺、西狩麒麟、君子固窮提供承受所有傷害 <span class="sk-num">-50%</span>。',
        '<strong>禮容護盾</strong>：護盾期間承受非真傷 <span class="sk-num">-20%</span>，並免疫控場與暴擊。'
      ]
    }
  ]
};

let activeGuideTab = 'rules';
function openGuideModal(tab = 'rules') {
  const mapOld = { basic: 'rules', leader: 'leader', beast: 'leader', hex: 'hex' };
  const target = DATA_GUIDE_BOOK[tab] ? tab : (mapOld[tab] || 'rules');
  switchGuideTab(target);
  document.getElementById('guideModal').classList.add('show');
}
function switchGuideTab(tab) {
  if (!DATA_GUIDE_BOOK[tab]) tab = 'rules';
  activeGuideTab = tab;
  Object.keys(DATA_GUIDE_BOOK).forEach(t => {
    const btn = document.getElementById('guideTab_' + t);
    if (btn) btn.classList.toggle('active', t === tab);
  });
  const gridEl = document.getElementById('guideCardGrid');
  if (!gridEl) return;
  const items = DATA_GUIDE_BOOK[tab] || [];
  gridEl.innerHTML = items.map((it, idx) => `
    <button type="button" class="guide-topic-card tone-${it.tone || 'gold'}" onclick="openGuideTopicDialog('${tab}', ${idx})">
      <span class="guide-topic-seal">${it.seal}</span>
      <div class="guide-topic-body">
        <div class="guide-topic-title">${it.title}</div>
        <div class="guide-topic-sub">${it.sub}</div>
      </div>
      <span class="guide-topic-arrow">›</span>
    </button>`).join('');
}
function openGuideTopicDialog(catId, idx) {
  const item = (DATA_GUIDE_BOOK[catId] || [])[idx];
  if (!item) return;
  let bodyHtml = '';
  if (item.customHtml) {
    bodyHtml = item.customHtml;
  } else {
    bodyHtml = `<div class="skill-section-box" style="margin-bottom:0;"><div class="skill-bullet-list">` +
      (item.bullets || []).map(b => `<div class="skill-bullet-item"><span class="skill-bullet-dot">◆</span><span class="skill-bullet-text">${b}</span></div>`).join('') +
      `</div></div>`;
  }
  showInkDialog({
    seal: item.seal,
    sealTone: (item.tone === 'cyan' || item.tone === 'purple') ? 'info' : 'warn',
    title: item.title,
    bodyHtml,
    actions: [{ label: '明白了', cls: 'primary' }]
  });
}

function getEquipStatBonus(equipObj) {
  let atk = 0, crit = 0, qi = 0;
  if (!equipObj) return { atk, crit, qi };
  ['weapon', 'ritual', 'book'].forEach(sl => {
    const eq = DATA_EQUIPS[equipObj[sl]];
    if (eq) {
      if (eq.atkBonus) atk += eq.atkBonus;
      if (eq.critBonus) crit += eq.critBonus;
      if (eq.startQiBonus) qi += eq.startQiBonus;
    }
  });
  return { atk, crit, qi };
}
function getTierBadgeHtml(eq) {
  if (!eq) return '';
  if (eq.tier === 'transcend') return '<span class="tier-badge transcend">天道超越</span>';
  if (eq.tier === 'exclusive') return '<span class="tier-badge exclusive">專屬神兵</span>';
  return '<span class="tier-badge base">基礎/通用</span>';
}

// ---- v1.18 全站水墨風 SVG 圖示庫與中央彈窗詳解引擎 ----
const DATA_SHOP_ITEMS = {
  yarrow: { key: 'yarrow', name: '蓍草',     short: '卜卦重骰', price: 150, seal: '卜', desc: '首次使用可預告未來 4 回合天時卦象；再次使用則消耗 1 束立即重骰當前天時！' },
  potion: { key: 'potion', name: '一般傷藥', short: '+40 HP',   price: 100, seal: '藥', desc: '為選定的我方武將回復 40 點生命值。（陳蔡絕糧等禁補環境下無法使用）' },
  bento:  { key: 'bento',  name: '簞食瓢飲', short: '+50血/+1戰意', price: 220, seal: '簞', desc: '為選定的我方武將回復 50 點生命值與 +1 階浩然戰意，且完全豁免【陳蔡絕糧】禁補規則！' },
  suxiu:  { key: 'suxiu',  name: '束脩',     short: '羈絆送禮', price: 250, seal: '脩', desc: '古代拜師敬禮。可於【孔門營地 → 束脩羈絆】贈送提升羈絆等級，達 Lv.2 即解鎖《論語》合體奧義！' }
};

function getEquipIconKind(eqId) {
  const map = {
    base_sword: 'sword', ex_kong: 'sword', ex_agu: 'sword', tai_chu_sword: 'greatsword',
    base_halberd: 'halberd', rooster_halberd: 'halberd', ex_lu: 'halberd', ex_ranyou: 'halberd',
    base_bow: 'bow', ex_zixia: 'bow',
    base_slip: 'slip', bamboo_slip: 'slip',
    ex_hui: 'staff', ex_taishan: 'staff',
    ex_gong: 'abacus', ex_wo: 'fan', ex_min: 'shield', ex_boniu: 'needle',
    ex_zhonggong: 'greatsword', ex_ziyou: 'guqin', xingtan_guqin: 'guqin',
    ex_nanzi: 'dagger', ex_yanzhengzai: 'lantern', chunqiu_pen: 'pen',
    zhou_jade: 'jade', qian_zaodu: 'book', lianshan: 'book'
  };
  return map[eqId] || 'sword';
}

function getInkSvgIcon(kind, tone = '#ecd29b') {
  const s = (inner) => `<svg viewBox="0 0 48 48" fill="none" xmlns="http://www.w3.org/2000/svg">${inner}</svg>`;
  switch (kind) {
    case 'sk_basic':
      return s(`<path d="M11 37 L35 13 M30 11 L37 11 L37 18" stroke="${tone}" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/><path d="M16 26 L22 32 M9 39 L15 33" stroke="#8ec9c2" stroke-width="2.8" stroke-linecap="round"/><circle cx="24" cy="24" r="19" stroke="${tone}" stroke-opacity="0.32" stroke-width="1.5" stroke-dasharray="4 3"/>`);
    case 'sk_skill':
      return s(`<circle cx="24" cy="24" r="17" stroke="${tone}" stroke-width="2" stroke-opacity="0.55"/><path d="M13 27 C14 19 22 18 24 24 C26 30 34 29 35 21" stroke="${tone}" stroke-width="3" stroke-linecap="round"/><path d="M17 17 Q24 11 31 17 M17 31 Q24 37 31 31" stroke="#8ec9c2" stroke-width="2.2" stroke-linecap="round"/>`);
    case 'sk_ult':
      return s(`<path d="M24 7 C29 14 35 19 35 27 C35 34 30 40 24 40 C18 40 13 34 13 27 C13 19 19 14 24 7 Z" fill="rgba(200,62,55,0.28)" stroke="#f0a45d" stroke-width="2.6"/><path d="M24 16 C27 21 29 24 29 29 C29 33 27 36 24 36 C21 36 19 33 19 29 C19 24 21 21 24 16 Z" fill="#ecd29b" fill-opacity="0.75"/>`);
    case 'sk_hex':
      return s(`<circle cx="24" cy="24" r="16" stroke="#dfc7ed" stroke-width="2.4"/><path d="M24 8 A8 8 0 0 1 24 24 A8 8 0 0 0 24 40 A16 16 0 0 1 24 8 Z" fill="#dfc7ed" fill-opacity="0.72"/><circle cx="24" cy="16" r="2.6" fill="#18121f"/><circle cx="24" cy="32" r="2.6" fill="#dfc7ed"/>`);
    case 'sk_combo':
      return s(`<circle cx="19" cy="24" r="11" stroke="${tone}" stroke-width="2.2" fill="${tone}" fill-opacity="0.14"/><circle cx="29" cy="24" r="11" stroke="#ecd29b" stroke-width="2.2" fill="#ecd29b" fill-opacity="0.14"/><circle cx="24" cy="24" r="3.2" fill="#fff5dc"/>`);
    case 'cmd_seal':
      return s(`<path d="M11 32 L14 16 L24 23 L34 16 L37 32 Z" fill="${tone}" fill-opacity="0.22" stroke="${tone}" stroke-width="2.5" stroke-linejoin="round"/><path d="M12 37 H36" stroke="${tone}" stroke-width="2.8" stroke-linecap="round"/><circle cx="24" cy="12" r="2.6" fill="${tone}"/>`);
    case 'hero_trait':
      return s(`<path d="M24 7 L28.2 19.8 L41 24 L28.2 28.2 L24 41 L19.8 28.2 L7 24 L19.8 19.8 Z" fill="${tone}" fill-opacity="0.22" stroke="${tone}" stroke-width="2.4" stroke-linejoin="round"/><circle cx="24" cy="24" r="3.4" fill="#fff5dc"/>`);
    case 'sword':
      return s(`<path d="M12 36 L34 14 L38 10 L34 10 L30 14 L12 36 Z" fill="${tone}" fill-opacity="0.22" stroke="${tone}" stroke-width="2.6" stroke-linejoin="round"/><path d="M14 28 L20 34 M9 39 L14 34" stroke="#eae3d5" stroke-width="3" stroke-linecap="round"/>`);
    case 'greatsword':
      return s(`<path d="M13 35 L31 9 L39 9 L39 17 L17 35 Z" fill="${tone}" fill-opacity="0.28" stroke="${tone}" stroke-width="2.6" stroke-linejoin="round"/><path d="M22 26 L34 14" stroke="#fff4dc" stroke-width="1.8"/><path d="M11 28 L20 37 M8 40 L14 34" stroke="#d4af6a" stroke-width="3.2" stroke-linecap="round"/>`);
    case 'halberd':
      return s(`<path d="M11 38 L35 12" stroke="#cfc7b8" stroke-width="2.8" stroke-linecap="round"/><path d="M35 12 L38 8 L33 10" stroke="${tone}" stroke-width="2.8" stroke-linecap="round"/><path d="M25 14 C31 12 36 16 34 24 C30 21 28 19 25 14 Z" fill="${tone}" fill-opacity="0.32" stroke="${tone}" stroke-width="2.2"/><path d="M24 22 L19 19" stroke="#c83e37" stroke-width="2.6" stroke-linecap="round"/>`);
    case 'bow':
      return s(`<path d="M16 10 C31 14 31 34 16 38" stroke="${tone}" stroke-width="3" stroke-linecap="round"/><path d="M16 10 L16 38" stroke="#cfc7b8" stroke-width="1.6" stroke-dasharray="2 2"/><path d="M11 24 L37 24 M32 19 L37 24 L32 29" stroke="#8ec9c2" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"/>`);
    case 'slip':
      return s(`<rect x="11" y="10" width="6" height="28" rx="1.5" fill="${tone}" fill-opacity="0.22" stroke="${tone}" stroke-width="2"/><rect x="21" y="10" width="6" height="28" rx="1.5" fill="${tone}" fill-opacity="0.22" stroke="${tone}" stroke-width="2"/><rect x="31" y="10" width="6" height="28" rx="1.5" fill="${tone}" fill-opacity="0.22" stroke="${tone}" stroke-width="2"/><path d="M9 17 L39 17 M9 31 L39 31" stroke="#c83e37" stroke-width="2"/>`);
    case 'staff':
      return s(`<path d="M14 38 L32 14" stroke="#cfc7b8" stroke-width="3" stroke-linecap="round"/><circle cx="33" cy="13" r="6" fill="${tone}" fill-opacity="0.25" stroke="${tone}" stroke-width="2.4"/><circle cx="33" cy="13" r="2.2" fill="#fff4dc"/>`);
    case 'abacus':
      return s(`<rect x="9" y="12" width="30" height="24" rx="3" stroke="${tone}" stroke-width="2.5" fill="${tone}" fill-opacity="0.14"/><path d="M9 20 L39 20 M16 12 L16 36 M24 12 L24 36 M32 12 L32 36" stroke="${tone}" stroke-width="1.8"/><circle cx="16" cy="16" r="2.3" fill="#ecd29b"/><circle cx="24" cy="26" r="2.3" fill="#ecd29b"/><circle cx="32" cy="30" r="2.3" fill="#ecd29b"/>`);
    case 'fan':
      return s(`<path d="M24 36 L9 18 C14 10 34 10 39 18 Z" fill="${tone}" fill-opacity="0.25" stroke="${tone}" stroke-width="2.4" stroke-linejoin="round"/><path d="M24 36 L17 14 M24 36 L24 12 M24 36 L31 14" stroke="#eae3d5" stroke-width="1.5" stroke-opacity="0.7"/>`);
    case 'shield':
      return s(`<path d="M24 8 L37 13 V24 C37 32 31 37 24 40 C17 37 11 32 11 24 V13 Z" fill="${tone}" fill-opacity="0.22" stroke="${tone}" stroke-width="2.6" stroke-linejoin="round"/><path d="M24 14 V34 M16 22 H32" stroke="#8ec9c2" stroke-width="2.2" stroke-linecap="round"/>`);
    case 'needle':
      return s(`<path d="M12 36 L36 12 M18 38 L38 18 M10 30 L30 10" stroke="${tone}" stroke-width="2.4" stroke-linecap="round"/><circle cx="35" cy="13" r="2.5" fill="#8ec9c2"/>`);
    case 'guqin':
      return s(`<path d="M10 31 C16 26 24 20 35 12 C38 14 39 16 37 19 C28 28 21 34 14 37 Z" fill="${tone}" fill-opacity="0.24" stroke="${tone}" stroke-width="2.3"/><path d="M13 33 L35 15 M15 35 L36 17" stroke="#eae3d5" stroke-width="1.4"/>`);
    case 'dagger':
      return s(`<path d="M14 34 L34 14 L36 12 L28 14 L14 34 Z" fill="${tone}" fill-opacity="0.3" stroke="${tone}" stroke-width="2.4"/><circle cx="13" cy="35" r="4" stroke="#e0827c" stroke-width="2.2"/>`);
    case 'lantern':
      return s(`<path d="M24 7 V12 M18 12 H30 M18 36 H30 M24 36 V40" stroke="${tone}" stroke-width="2.4" stroke-linecap="round"/><rect x="15" y="13" width="18" height="22" rx="7" fill="${tone}" fill-opacity="0.24" stroke="${tone}" stroke-width="2.4"/><circle cx="24" cy="24" r="3.5" fill="#fff4dc"/>`);
    case 'pen':
      return s(`<path d="M15 37 L35 11" stroke="${tone}" stroke-width="3.2" stroke-linecap="round"/><path d="M15 37 C11 39 9 37 11 33 C12 31 15 32 15 37 Z" fill="#f0a45d" stroke="#fff4dc" stroke-width="1.4"/>`);
    case 'jade':
      return s(`<path d="M24 7 L33 16 V39 H15 V16 Z" fill="#6ea8a1" fill-opacity="0.28" stroke="#8ec9c2" stroke-width="2.5" stroke-linejoin="round"/><circle cx="24" cy="24" r="4.5" stroke="${tone}" stroke-width="2"/>`);
    case 'book':
      return s(`<rect x="12" y="9" width="24" height="30" rx="2.5" fill="${tone}" fill-opacity="0.2" stroke="${tone}" stroke-width="2.4"/><path d="M18 9 V39 M23 16 H31 M23 22 H31 M23 28 H29" stroke="#eae3d5" stroke-width="2" stroke-linecap="round"/>`);
    case 'item_yarrow':
      return s(`<path d="M16 38 L22 10 M24 39 L24 9 M32 38 L26 10" stroke="#8ec9c2" stroke-width="2.6" stroke-linecap="round"/><path d="M15 26 H33" stroke="#d4af6a" stroke-width="3" stroke-linecap="round"/>`);
    case 'item_potion':
      return s(`<path d="M21 10 H27 M22 10 V15 C16 17 14 23 16 28 C14 33 17 39 24 39 C31 39 34 33 32 28 C34 23 32 17 26 15 V10" fill="rgba(94,156,118,0.3)" stroke="#79c997" stroke-width="2.4" stroke-linejoin="round"/><path d="M18 26 H30" stroke="#ecd29b" stroke-width="2"/>`);
    case 'item_bento':
      return s(`<path d="M12 22 H36 L33 36 H15 Z" fill="rgba(212,175,106,0.25)" stroke="#ecd29b" stroke-width="2.4" stroke-linejoin="round"/><path d="M15 22 C15 13 33 13 33 22" stroke="#d4af6a" stroke-width="2.4"/><path d="M20 28 H28" stroke="#79c997" stroke-width="2.4" stroke-linecap="round"/>`);
    case 'item_suxiu':
      return s(`<rect x="10" y="16" width="28" height="16" rx="5" fill="rgba(200,62,55,0.28)" stroke="#e0827c" stroke-width="2.4"/><path d="M18 15 V33 M30 15 V33 M18 24 H30" stroke="#ecd29b" stroke-width="2.4"/>`);
    default:
      return s(`<circle cx="24" cy="24" r="14" stroke="${tone}" stroke-width="2.5"/>`);
  }
}

function getMiniStatSvg(kind, color) {
  const w = (d) => `<svg viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg">${d}</svg>`;
  if (kind === 'hp')   return w(`<path d="M12 20.5C12 20.5 4 15.2 4 9.3C4 6.5 6.2 4.5 8.7 4.5C10.3 4.5 11.4 5.3 12 6.4C12.6 5.3 13.7 4.5 15.3 4.5C17.8 4.5 20 6.5 20 9.3C20 15.2 12 20.5 12 20.5Z" fill="${color}" fill-opacity="0.22" stroke="${color}" stroke-width="1.9" stroke-linejoin="round"/>`);
  if (kind === 'atk')  return w(`<path d="M5 19L17 7M14 5L19 5L19 10M8 13L11 16" stroke="${color}" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>`);
  if (kind === 'def')  return w(`<path d="M12 3.5L19 6.5V12C19 16.4 16 19.3 12 20.8C8 19.3 5 16.4 5 12V6.5L12 3.5Z" fill="${color}" fill-opacity="0.2" stroke="${color}" stroke-width="1.9" stroke-linejoin="round"/>`);
  if (kind === 'move') return w(`<path d="M4 15H14C16.5 15 18.5 13 18.5 10.5C18.5 8 16.5 6 14 6H10M4 11H12M4 19H11" stroke="${color}" stroke-width="2" stroke-linecap="round"/>`);
  if (kind === 'rng')  return w(`<circle cx="12" cy="12" r="7.5" stroke="${color}" stroke-width="1.8"/><circle cx="12" cy="12" r="2.2" fill="${color}"/><path d="M12 2.5V6M12 18V21.5M2.5 12H6M18 12H21.5" stroke="${color}" stroke-width="1.8" stroke-linecap="round"/>`);
  return w(`<path d="M12 3.5L14.3 9.7L20.5 12L14.3 14.3L12 20.5L9.7 14.3L3.5 12L9.7 9.7L12 3.5Z" fill="${color}" fill-opacity="0.24" stroke="${color}" stroke-width="1.8" stroke-linejoin="round"/>`);
}

function buildCompactStatsHtml(tpl, prog) {
  const lvB = prog.lv - 1;
  const inner = prog.inner || {};
  const eqB = getEquipStatBonus(prog.equip);
  const jb = getUnitJadeSlotBonuses(prog);
  const slotStatM = 1 + jb.statPct;
  const jades = (prog.jadeSlots || []).filter(jid => jid && jid !== 'none');
  const houdeDefM = jades.includes('jade_houde') ? 1.15 : 1.0;
  const minxingBonus = jades.includes('jade_minxing') ? 1 : 0;
  const hpVal = tpl.maxHp + lvB * 10 + (inner.li || 0) * 18 + jb.hpBonus;
  const atkVal = Math.round((tpl.baseAtk + lvB * 3 + (inner.she || 0) * 5 + eqB.atk) * slotStatM);
  const defVal = Math.round((tpl.baseDef + lvB * 2 + (inner.shu || 0) * 3) * slotStatM * houdeDefM);
  const moveVal = tpl.baseMove + (inner.yu || 0) + minxingBonus;
  const critVal = Math.round(((inner.num || 0) * 0.08 + eqB.crit) * 100);
  const basicSk = DATA_SKILLS[tpl.basicId];
  const baseRng = (basicSk && basicSk.range) ? basicSk.range : (tpl.range || 1);
  const rngVal = baseRng + minxingBonus;

  const norm = (v, lo, hi) => Math.max(0.22, Math.min(1, 0.22 + ((v - lo) / Math.max(1, hi - lo)) * 0.78));
  const axes = [
    { key: 'hp',   label: '生命', valText: `${hpVal}`,     ratio: norm(hpVal, 290, 415),  color: '#79c997' },
    { key: 'atk',  label: '攻擊', valText: `${atkVal}`,    ratio: norm(atkVal, 118, 152), color: '#f08c7a' },
    { key: 'def',  label: '防禦', valText: `${defVal}`,    ratio: norm(defVal, 56, 88),   color: '#8ec9c2' },
    { key: 'move', label: '機動', valText: `${moveVal}格`, ratio: norm(moveVal, 3.5, 6.5),color: '#ecd29b' },
    { key: 'rng',  label: '射程', valText: `${rngVal}格`,  ratio: Math.min(1, 0.22 + (rngVal - 1) * 0.195), color: '#c792ea' },
    { key: 'crit', label: '暴擊', valText: `${critVal}%`,  ratio: norm(critVal, 12, 27),  color: '#f5b864' }
  ];

  // 繪製六維墨韻雷達星圖 (SVG 148x136)
  const cx = 74, cy = 68, maxR = 44;
  const ptAt = (idx, r) => {
    const ang = -Math.PI / 2 + idx * (Math.PI / 3);
    return [cx + Math.cos(ang) * r, cy + Math.sin(ang) * r];
  };
  const ringPolys = [1, 0.66, 0.33].map((s, ri) => {
    const pts = axes.map((_, i) => ptAt(i, maxR * s).map(n => n.toFixed(1)).join(',')).join(' ');
    return `<polygon points="${pts}" fill="${ri === 0 ? 'rgba(212,175,106,0.05)' : 'none'}" stroke="rgba(212,175,106,${ri === 0 ? '0.32' : '0.16'})" stroke-width="1"/>`;
  }).join('');
  const axisLines = axes.map((_, i) => {
    const [x, y] = ptAt(i, maxR);
    return `<line x1="${cx}" y1="${cy}" x2="${x.toFixed(1)}" y2="${y.toFixed(1)}" stroke="rgba(212,175,106,0.18)" stroke-width="1"/>`;
  }).join('');
  const dataPts = axes.map((a, i) => ptAt(i, maxR * a.ratio));
  const dataPoly = dataPts.map(p => p.map(n => n.toFixed(1)).join(',')).join(' ');
  const dotsHtml = dataPts.map((p, i) => `<circle cx="${p[0].toFixed(1)}" cy="${p[1].toFixed(1)}" r="2.6" fill="${axes[i].color}" stroke="#121213" stroke-width="1"/>`).join('');
  const labelsHtml = axes.map((a, i) => {
    const [lx, ly] = ptAt(i, maxR + 14);
    return `<text x="${lx.toFixed(1)}" y="${(ly + 3).toFixed(1)}" text-anchor="middle" fill="#cfc7b8" font-size="9.5" font-weight="800" font-family="Noto Serif TC, serif">${a.label}</text>`;
  }).join('');

  const barsHtml = axes.map(a => `
    <div class="stat-vbar-row">
      <span class="stat-vbar-icon">${getMiniStatSvg(a.key, a.color)}</span>
      <div class="stat-vbar-main">
        <div class="stat-vbar-top">
          <span class="stat-vbar-lbl">${a.label}</span>
          <span class="stat-vbar-val" style="color:${a.color};">${a.valText}</span>
        </div>
        <div class="stat-vbar-track">
          <div class="stat-vbar-fill" style="width:${Math.round(a.ratio * 100)}%; background:linear-gradient(90deg, ${a.color}66, ${a.color});"></div>
        </div>
      </div>
    </div>`).join('');

  return `
    <div class="stat-visual-panel">
      <div class="stat-radar-wrap">
        <svg class="stat-radar-svg" viewBox="0 0 148 136" xmlns="http://www.w3.org/2000/svg">
          ${ringPolys}
          ${axisLines}
          <polygon points="${dataPoly}" fill="rgba(212,175,106,0.26)" stroke="#ecd29b" stroke-width="1.8" stroke-linejoin="round"/>
          ${dotsHtml}
          ${labelsHtml}
        </svg>
      </div>
      <div class="stat-vbar-list">${barsHtml}</div>
    </div>`;
}

function buildSkillIconGridHtml(uid) {
  const tpl = DATA_UNITS[uid];
  if (!tpl) return '';
  const orbs = [];
  const basicSk = tpl.basicId ? DATA_SKILLS[tpl.basicId] : null;
  const skillSk = tpl.skillId ? DATA_SKILLS[tpl.skillId] : null;
  const ultSk = tpl.ultId ? DATA_SKILLS[tpl.ultId] : null;

  if (basicSk) {
    orbs.push(`
      <button type="button" class="skill-orb-node tone-basic" onclick="showSkillDetailDialog('${uid}','basic')">
        <span class="skill-orb-seal">攻</span>
        <div class="skill-orb-circle">${getInkSvgIcon('sk_basic', '#8ec9c2')}</div>
        <div class="skill-orb-name">${basicSk.name}</div>
      </button>`);
  }
  if (skillSk) {
    orbs.push(`
      <button type="button" class="skill-orb-node tone-skill" onclick="showSkillDetailDialog('${uid}','skill')">
        <span class="skill-orb-seal">技</span>
        <div class="skill-orb-circle">${getInkSvgIcon('sk_skill', '#ecd29b')}</div>
        <div class="skill-orb-name">${skillSk.name}</div>
      </button>`);
  }
  if (ultSk) {
    orbs.push(`
      <button type="button" class="skill-orb-node tone-ult" onclick="showSkillDetailDialog('${uid}','ult')">
        <span class="skill-orb-seal">絕</span>
        <div class="skill-orb-circle">${getInkSvgIcon('sk_ult', '#f0a45d')}</div>
        <div class="skill-orb-name">${ultSk.name}</div>
      </button>`);
  }
  if (uid === 'p_kong') {
    orbs.push(`
      <button type="button" class="skill-orb-node tone-hex" onclick="showSkillDetailDialog('${uid}','hex')">
        <span class="skill-orb-seal">卦</span>
        <div class="skill-orb-circle">${getInkSvgIcon('sk_hex', '#dfc7ed')}</div>
        <div class="skill-orb-name">韋編三絕</div>
      </button>`);
  } else if (uid === 'p_gong') {
    orbs.push(`
      <button type="button" class="skill-orb-node tone-hex" onclick="showSkillDetailDialog('${uid}','gong_hex')">
        <span class="skill-orb-seal">財</span>
        <div class="skill-orb-circle">${getInkSvgIcon('sk_hex', '#ecd29b')}</div>
        <div class="skill-orb-name">以財易卦</div>
      </button>`);
  }
  const heroCombos = getHeroComboPairs(uid);
  if (heroCombos.length > 0) {
    orbs.push(`
      <button type="button" class="skill-orb-node tone-combo" onclick="showSkillDetailDialog('${uid}','combo')">
        <span class="skill-orb-seal">合</span>
        <div class="skill-orb-circle">${getInkSvgIcon('sk_combo', '#e0a8ff')}</div>
        <div class="skill-orb-name">${heroCombos.length === 1 ? heroCombos[0].comboName : '合體奧義'}</div>
      </button>`);
  }
  return orbs.join('');
}


function highlightSkillInline(text) {
  if (!text) return '';
  let out = String(text);
  // 高亮【狀態／招式專有名詞】
  out = out.replace(/【([^】]+)】/g, '<span class="sk-term">【$1】</span>');
  // 高亮關鍵數值（倍率、百分比、加減數值、回合、格數、CD、軍資金）
  out = out.replace(/(CD\s*[-+]?\d+|[≥≤<>]?\s*[+-]?\d+(?:\.\d+)?(?:\s*(?:×|%|兩|格|回合|階|點|名|輛|次|段))?)/g, (m) => {
    // 避免誤傷單純純數字但保留所有帶符號或單位的關鍵數值
    if (/^\d+$/.test(m.trim())) return m;
    return `<span class="sk-num">${m}</span>`;
  });
  return out;
}

function splitSkillClauses(text, splitPipe = false) {
  if (!text) return [];
  let s = String(text).trim();
  const parts = [];
  let buf = '';
  let depth = 0;
  for (let i = 0; i < s.length; i++) {
    const ch = s[i];
    if (ch === '（' || ch === '(') depth++;
    else if (ch === '）' || ch === ')') depth = Math.max(0, depth - 1);
    const isBreak = depth === 0 && (
      ch === '；' ||
      (splitPipe && ch === '｜') ||
      (ch === '。' && i < s.length - 1)
    );
    if (isBreak) {
      const cleaned = buf.trim().replace(/^[，、。；]+|[，、。；]+$/g, '');
      if (cleaned) parts.push(cleaned);
      buf = '';
    } else {
      buf += ch;
    }
  }
  const tail = buf.trim().replace(/^[，、。；]+|[，、。；]+$/g, '');
  if (tail) parts.push(tail);
  return parts;
}

function renderSkillBulletsHtml(clauses, dotChar = '◆') {
  if (!clauses || !clauses.length) return '';
  return `<div class="skill-bullet-list">${clauses.map(cl => `
    <div class="skill-bullet-item">
      <span class="skill-bullet-dot">${dotChar}</span>
      <span class="skill-bullet-text">${highlightSkillInline(cl)}</span>
    </div>`).join('')}</div>`;
}

function formatSkillBodyHtml(rawDesc, extraNotes = []) {
  let clean = String(rawDesc || '').trim();
  // 移除開頭重複的【戰意≥...】前綴（上方標籤膠囊已完整呈現）
  clean = clean.replace(/^【戰意[^】]+】\s*/, '');
  let mainText = clean;
  let soloTitle = '';
  let soloText = '';
  const starIdx = clean.indexOf('★');
  if (starIdx >= 0) {
    mainText = clean.slice(0, starIdx).trim();
    const afterStar = clean.slice(starIdx + 1).trim();
    const m = afterStar.match(/^【([^】]+)】\s*(.*)$/);
    if (m) {
      soloTitle = m[1];
      soloText = m[2];
    } else {
      soloTitle = '特殊變體';
      soloText = afterStar;
    }
  }
  const mainClauses = splitSkillClauses(mainText, false);
  let html = `
    <div class="skill-section-box">
      <div class="skill-section-label">招式效果</div>
      ${renderSkillBulletsHtml(mainClauses, '◆')}
    </div>`;
  if (soloText) {
    const soloClauses = splitSkillClauses(soloText, false);
    html += `
      <div class="skill-callout solo">
        <div class="skill-callout-head">★ ${soloTitle}</div>
        ${renderSkillBulletsHtml(soloClauses, '▸')}
      </div>`;
  }
  extraNotes.forEach(n => {
    html += `
      <div class="skill-callout note">
        <div class="skill-callout-head">✦ ${n.title}</div>
        <div>${highlightSkillInline(n.body)}</div>
      </div>`;
  });
  return html;
}

function formatComboCardHtml(bp) {
  const raw = String(bp.desc || '');
  const colonIdx = raw.indexOf('：');
  const cond = colonIdx > 0 ? raw.slice(0, colonIdx).trim() : '';
  const eff = colonIdx > 0 ? raw.slice(colonIdx + 1).trim() : raw;
  const clauses = splitSkillClauses(eff.replace(/＋/g, '；'), false);
  return `
    <div class="combo-card">
      <div class="combo-card-head">
        <span class="combo-card-title">☯【${bp.comboName}】</span>
        <span class="combo-card-partners">${bp.name}</span>
      </div>
      ${cond ? `<div class="combo-cond-pill">觸發條件：${cond}</div>` : ''}
      ${renderSkillBulletsHtml(clauses, '▸')}
    </div>`;
}

function showSkillDetailDialog(uid, slotType) {
  const tpl = DATA_UNITS[uid];
  if (!tpl) return;
  if (slotType === 'hex' || slotType === 'gong_hex') {
    const isGong = (slotType === 'gong_hex');
    const btnsHtml = DATA_HEXAGRAMS.map((h, i) => `
      <button type="button" class="hex-ref-btn${i === 0 ? ' active' : ''}" data-hid="${h.id}" onclick="selectHexRefPreview('${h.id}', ${isGong ? 'true' : 'false'})">
        <span class="hex-ref-char">${TRIGRAM_LABELS[h.id]}</span>
        <span class="hex-ref-name">${h.name}</span>
      </button>`).join('');
    const hexPills = isGong
      ? '<span class="skill-pill cyan">0 AP</span><span class="skill-pill gold">耗 300 兩</span><span class="skill-pill">每場限 1 次</span><span class="skill-pill">無戰吼</span>'
      : '<span class="skill-pill cyan">0 AP</span><span class="skill-pill gold">戰意 ≥2（非主帥落 1 階）</span><span class="skill-pill purple">每場限 2 次</span>';
    const hexBullets = isGong
      ? ['從八純卦中任選一卦改寫天時，倒數重置為 2 回合', '於戰場對稱刷新 2 顆對應卦印（不觸發全軍戰吼）']
      : ['從八純卦中任選一卦改寫天時，倒數重置為 2 回合', '立即觸發該卦【全軍戰吼】，並於場上對稱刷新 2 顆對應卦印'];
    showInkDialog({
      seal: isGong ? '財' : '卦',
      sealTone: 'info',
      title: isGong ? '【專屬天時技】以財易卦' : '【專屬天時技】韋編三絕',
      bodyHtml: `
        <div class="detail-hero-row">
          <div class="detail-hero-icon" style="border-color:${isGong ? '#d4af6a' : '#9370a8'};">${getInkSvgIcon('sk_hex', isGong ? '#ecd29b' : '#dfc7ed')}</div>
          <div style="flex:1; min-width:0;">
            <div style="font-weight:900; color:${isGong ? '#ecd29b' : '#dfc7ed'};">${isGong ? '子貢專屬・不耗行動點' : '孔子專屬・不耗行動點'}</div>
            <div class="skill-meta-pills">${hexPills}</div>
          </div>
        </div>
        <div class="skill-section-box">
          <div class="skill-section-label">天時改寫規則</div>
          ${renderSkillBulletsHtml(hexBullets, '◆')}
        </div>
        <div style="font-size:0.68rem; color:#9a9284; margin-bottom:5px;">✦ 點選下方卦象查看對應效果：</div>
        <div class="hex-ref-grid" id="hexRefGrid">${btnsHtml}</div>
        <div class="hex-ref-detail" id="hexRefDetail"></div>`,
      actions: [{ label: '明白了', cls: 'primary' }]
    });
    selectHexRefPreview('qian', isGong);
    return;
  }
  if (slotType === 'combo') {
    const combos = getHeroComboPairs(uid);
    const listHtml = combos.map(bp => formatComboCardHtml(bp)).join('');
    showInkDialog({
      seal: '合',
      sealTone: 'info',
      title: `${tpl.name}・《論語》合體奧義`,
      bodyHtml: `<div style="font-size:0.72rem; color:#9a9284; margin-bottom:8px;">演武與名將道館中所有合體奧義<strong>皆已自動解鎖</strong>，滿足站位與戰意條件即可發動：</div>${listHtml}`,
      actions: [{ label: '查看全部 10 組', cls: '', onClick: () => openAllCombosDialog() }, { label: '知道了', cls: 'primary' }]
    });
    return;
  }
  const skId = slotType === 'basic' ? tpl.basicId : (slotType === 'skill' ? tpl.skillId : tpl.ultId);
  const sk = DATA_SKILLS[skId];
  if (!sk) return;
  const labelMap = { basic: '普攻', skill: '絕招', ult: '無雙大絕' };
  const iconKind = slotType === 'basic' ? 'sk_basic' : (slotType === 'skill' ? 'sk_skill' : 'sk_ult');
  const tone = slotType === 'basic' ? '#8ec9c2' : (slotType === 'skill' ? '#ecd29b' : '#f0a45d');
  const inPvpCtx = Boolean(isPvpBattle() || currentScene === 'camp' || document.getElementById('pvpSetupModal')?.classList.contains('show'));
  const extraNotes = [];
  if (inPvpCtx) {
    if (sk.type === 'wo_confuse' || sk.type === 'stealth_charm') {
      extraNotes.push({ title: '【混亂】狀態說明', body: '封鎖絕招／大絕／合體，且普攻傷害 -35%（持續 1 回合）。' });
    } else if (sk.type === 'taunt_thorns') {
      extraNotes.push({ title: '【嘲諷】狀態說明', body: '3 格內對手所有攻擊型招式強制鎖定仲弓，且嘲諷期間免疫挫銳！' });
    }
  }
  const pills = [];
  if (slotType === 'basic') {
    pills.push('<span class="skill-pill cyan">戰意 0 階</span>');
    pills.push('<span class="skill-pill gold">命中 +1 階戰意</span>');
  } else if (slotType === 'skill') {
    pills.push(`<span class="skill-pill gold">戰意 ≥${sk.qiCost || 2} 階（不消耗）</span>`);
    pills.push(`<span class="skill-pill">CD ${sk.cd || 2} 回合</span>`);
    if (sk.goldCost) pills.push(`<span class="skill-pill crimson">耗 ${sk.goldCost} 兩</span>`);
  } else {
    pills.push(`<span class="skill-pill crimson">戰意 ≥${sk.qiCost || 4} 階（施放落 ${sk.qiDrop || 2} 階）</span>`);
    pills.push(`<span class="skill-pill">CD ${sk.cd || 3} 回合</span>`);
    if (sk.goldCost) pills.push(`<span class="skill-pill gold">耗 ${sk.goldCost} 兩</span>`);
  }
  showInkDialog({
    seal: slotType === 'ult' ? '絕' : (slotType === 'skill' ? '技' : '攻'),
    sealTone: slotType === 'basic' ? 'info' : 'warn',
    title: `【${labelMap[slotType]}】${sk.name}`,
    bodyHtml: `
      <div class="detail-hero-row">
        <div class="detail-hero-icon" style="border-color:${tone};">${getInkSvgIcon(iconKind, tone)}</div>
        <div style="flex:1; min-width:0;">
          <div style="font-weight:900; color:${tone};">${tpl.name}・${sk.rangeText}</div>
          <div class="skill-meta-pills">${pills.join('')}</div>
        </div>
      </div>
      ${formatSkillBodyHtml(sk.desc, extraNotes)}`,
    actions: [{ label: '知道了', cls: 'primary' }]
  });
}


function selectHexRefPreview(hexId, isGong = false) {
  const h = DATA_HEXAGRAMS.find(x => x.id === hexId) || DATA_HEXAGRAMS[0];
  const s = (typeof DATA_HEX_SEALS !== 'undefined' && DATA_HEX_SEALS[hexId]) ? DATA_HEX_SEALS[hexId] : null;
  document.querySelectorAll('#hexRefGrid .hex-ref-btn').forEach(b => {
    b.classList.toggle('active', b.dataset.hid === hexId);
  });
  const box = document.getElementById('hexRefDetail');
  if (!box) return;
  box.innerHTML = `
    <div class="hex-ref-row"><span class="hex-ref-tag sky">天時</span><span><strong>${h.name}</strong>：${h.desc}</span></div>
    ${!isGong ? `<div class="hex-ref-row"><span class="hex-ref-tag cry">戰吼</span><span>${h.warcryDesc.replace(/^戰吼：/, '')}</span></div>` : ''}
    ${s ? `<div class="hex-ref-row"><span class="hex-ref-tag seal" style="border-color:${s.color}; color:${s.color};">卦印</span><span><strong>${s.name}</strong>：${s.short}（停格拾取）</span></div>` : ''}`;
}

function buildEquipSlotsGridHtml(uid, interactive = true) {
  const prog = saveData.roster[uid];
  if (!prog) return '';
  const eq = prog.equip || {};
  return ['weapon', 'ritual', 'book'].map(slot => {
    const eid = eq[slot];
    const item = (eid && eid !== 'none') ? DATA_EQUIPS[eid] : null;
    const tierCls = item ? `tier-${item.tier || 'base'}` : 'empty';
    const iconKind = item ? getEquipIconKind(item.id) : (slot === 'weapon' ? 'sword' : slot === 'ritual' ? 'jade' : 'book');
    const tone = !item ? '#595248' : (item.tier === 'transcend' ? '#f0a45d' : (item.tier === 'exclusive' ? '#ecd29b' : '#cfc7b8'));
    const clickFn = interactive
      ? `openEquipDrawer('${uid}','${slot}')`
      : (item ? `showEquipReadonlyDialog('${item.id}')` : '');
    const badgeTr = item
      ? (item.tier === 'transcend' ? '<span class="tile-badge-tr red">超越</span>' : (item.tier === 'exclusive' ? '<span class="tile-badge-tr">專屬</span>' : '<span class="tile-badge-tr cyan">已裝</span>'))
      : '<span class="tile-badge-tr">空槽</span>';
    return `
      <button class="ink-tile ${tierCls}" ${clickFn ? `onclick="${clickFn}"` : 'disabled'}>
        <span class="tile-badge-tl">${SLOT_LABELS[slot]}</span>
        ${badgeTr}
        <div class="ink-tile-svg">${getInkSvgIcon(iconKind, tone)}</div>
        <div class="ink-tile-name">${item ? item.name : '未裝備'}</div>
        <div class="ink-tile-sub">${item ? (interactive ? '點擊更換' : '點擊看詞條') : (interactive ? '點擊配戴' : '無')}</div>
      </button>`;
  }).join('');
}

function showEquipReadonlyDialog(eqId) {
  const eq = DATA_EQUIPS[eqId];
  if (!eq) return;
  const tone = eq.tier === 'transcend' ? '#f0a45d' : (eq.tier === 'exclusive' ? '#ecd29b' : '#cfc7b8');
  showInkDialog({
    seal: SLOT_LABELS[eq.slot]?.[0] || '器',
    sealTone: eq.tier === 'transcend' ? 'warn' : 'info',
    title: `${eq.name}`,
    bodyHtml: `
      <div class="detail-hero-row">
        <div class="detail-hero-icon" style="border-color:${tone};">${getInkSvgIcon(getEquipIconKind(eq.id), tone)}</div>
        <div>
          <div style="display:flex; align-items:center; gap:5px; flex-wrap:wrap;"><strong>${SLOT_LABELS[eq.slot]}</strong>${getTierBadgeHtml(eq)}</div>
          <div style="font-size:0.72rem; color:#8ec9c2; margin-top:3px;">${eq.sourceLabel}</div>
        </div>
      </div>
      <div>${eq.fullDesc}</div>`,
    actions: [{ label: '關閉', cls: 'primary' }]
  });
}

function showEquipVaultDetailDialog(uid, slot, eqId) {
  const eq = DATA_EQUIPS[eqId];
  const prog = saveData.roster[uid];
  if (!eq || !prog) return;
  const currentEqId = prog.equip[slot];
  const ownedCount = saveData.equipInventory[eq.id] || 0;
  const wearers = getEquipWearers(eq.id);
  const isWearing = (currentEqId === eq.id);
  const freeCount = ownedCount - wearers.length;
  const otherWearerId = wearers.find(w => w !== uid);
  const tone = eq.tier === 'transcend' ? '#f0a45d' : (eq.tier === 'exclusive' ? '#ecd29b' : '#cfc7b8');
  const wearerTxt = wearers.length ? `穿戴者：${wearers.map(w => DATA_UNITS[w].name).join('、')}` : '無人穿戴';

  const actions = [{ label: '返回', cls: '' }];
  if (isWearing) {
    actions.push({ label: '卸下此裝備', cls: 'danger', onClick: () => { prog.equip[slot] = 'none'; persistSave(); closeModal('equipDrawerModal'); renderCampScene(); } });
  } else if (freeCount > 0) {
    actions.push({ label: '穿戴此裝備', cls: 'primary', onClick: () => equipItemTo(uid, slot, eq.id, null) });
  } else if (ownedCount > 0 && otherWearerId) {
    const otherName = DATA_UNITS[otherWearerId].name;
    actions.push({ label: `從【${otherName}】轉移`, cls: 'gold', onClick: () => equipItemTo(uid, slot, eq.id, otherWearerId) });
  } else if (eq.sourceType === 'shop') {
    if (saveData.gold >= eq.price) {
      actions.push({ label: `購買並穿戴 (${eq.price}兩)`, cls: 'gold', onClick: () => buyEquipAndWear(uid, slot, eq.id) });
    } else {
      actions.push({ label: `軍資金不足 (${eq.price}兩)`, cls: '' });
    }
  } else if (eq.sourceType === 'forge') {
    actions.push({ label: '前往【器作鍛造】', cls: 'gold', onClick: () => { closeModal('equipDrawerModal'); switchCampMode('forge'); } });
  }

  showInkDialog({
    seal: SLOT_LABELS[eq.slot]?.[0] || '器',
    sealTone: eq.tier === 'transcend' ? 'warn' : 'info',
    title: eq.name,
    bodyHtml: `
      <div class="detail-hero-row">
        <div class="detail-hero-icon" style="border-color:${tone};">${getInkSvgIcon(getEquipIconKind(eq.id), tone)}</div>
        <div>
          <div style="display:flex; align-items:center; gap:5px; flex-wrap:wrap;"><strong>${SLOT_LABELS[eq.slot]}</strong>${getTierBadgeHtml(eq)}</div>
          <div style="font-size:0.72rem; color:#8ec9a4; margin-top:3px;">${ownedCount > 0 ? `持有 ${ownedCount} 件（閒置 ${Math.max(0, freeCount)}）｜${wearerTxt}` : '尚未持有'}</div>
        </div>
      </div>
      <div>${eq.fullDesc}</div>
      <div style="margin-top:6px; font-size:0.73rem; color:#9a9284;">取得方式：<strong style="color:#ecd29b;">${eq.sourceLabel}</strong></div>`,
    actions
  });
}

function showForgeDetailDialog(eqId) {
  const eq = DATA_EQUIPS[eqId];
  if (!eq || !eq.forgeRecipe) return;
  const rec = eq.forgeRecipe;
  const baseEq = DATA_EQUIPS[rec.baseId];
  const mat = DATA_MATERIALS[rec.matId];
  const ownerTpl = DATA_UNITS[eq.exclusiveFor];
  const recruited = Boolean(saveData.roster[eq.exclusiveFor]);
  const crafted = (saveData.equipInventory[eq.id] || 0) > 0;
  const matCnt = (saveData.materials && saveData.materials[rec.matId]) || 0;
  const baseOwned = saveData.equipInventory[rec.baseId] || 0;
  const baseFree = Math.max(0, baseOwned - getEquipWearers(rec.baseId).length);
  const needBuyBase = baseFree <= 0;
  const totalGoldNeed = rec.gold + (needBuyBase ? baseEq.price : 0);
  const canForge = !crafted && matCnt > 0 && saveData.gold >= totalGoldNeed;

  const actions = [{ label: '關閉', cls: '' }];
  if (crafted) {
    const isWearing = recruited && saveData.roster[eq.exclusiveFor].equip.weapon === eq.id;
    if (recruited && !isWearing) {
      actions.push({ label: `為【${ownerTpl.name}】穿戴`, cls: 'primary', onClick: () => equipItemTo(eq.exclusiveFor, 'weapon', eq.id, null) });
    }
  } else if (canForge) {
    actions.push({
      label: needBuyBase ? `🔨 連買帶鍛 (${totalGoldNeed}兩)` : `🔨 鍛造神兵 (${rec.gold}兩)`,
      cls: needBuyBase ? 'gold' : 'primary',
      onClick: () => forgeExclusiveWeapon(eq.id, needBuyBase)
    });
  }

  showInkDialog({
    seal: '鍛',
    sealTone: crafted ? 'info' : 'warn',
    title: `${eq.name}（${ownerTpl.name}專屬）`,
    bodyHtml: `
      <div class="detail-hero-row">
        <div class="detail-hero-icon" style="border-color:#d4af6a;">${getInkSvgIcon(getEquipIconKind(eq.id), '#ecd29b')}</div>
        <div style="flex:1; min-width:0;">
          <div style="display:flex; align-items:center; gap:6px;">
            ${buildAvatarHtml(eq.exclusiveFor, 'sm', false)}
            <div>
              <div style="font-weight:900; color:#ecd29b;">${ownerTpl.name}專屬神兵</div>
              <div style="font-size:0.7rem; color:#9a9284;">${recruited ? '已在孔門麾下' : '尚未招募（仍可先鍛造）'}</div>
            </div>
          </div>
        </div>
      </div>
      <div style="margin-bottom:8px;">${eq.fullDesc}</div>
      <div class="forge-recipe-row">
        <span class="forge-ing ${baseFree > 0 ? 'ok' : ''}">胚體：${baseEq.name} (閒置:${baseFree})</span>
        <span class="forge-ing ${matCnt > 0 ? 'ok' : 'miss'}">素材：${mat.name} (${matCnt > 0 ? '已取得' : `掉落:${mat.stageName}`})</span>
        <span class="forge-ing ${saveData.gold >= totalGoldNeed ? 'ok' : 'miss'}">費用：${totalGoldNeed}兩</span>
      </div>`,
    actions
  });
}

function showShopEquipDetailDialog(eqId) {
  const eq = DATA_EQUIPS[eqId];
  if (!eq) return;
  const owned = saveData.equipInventory[eq.id] || 0;
  const wearers = getEquipWearers(eq.id);
  const wearerTxt = wearers.length ? `｜穿戴中：${wearers.map(w => DATA_UNITS[w].name).join('、')}` : '';
  const actions = [{ label: '關閉', cls: '' }];
  if (saveData.gold >= eq.price) {
    actions.push({ label: `購買 (${eq.price}兩)`, cls: 'gold', onClick: () => buyEquipToBag(eq.id) });
  } else {
    actions.push({ label: `軍資金不足 (${eq.price}兩)`, cls: '' });
  }
  showInkDialog({
    seal: '市',
    sealTone: 'info',
    title: `[${SLOT_LABELS[eq.slot]}] ${eq.name}`,
    bodyHtml: `
      <div class="detail-hero-row">
        <div class="detail-hero-icon">${getInkSvgIcon(getEquipIconKind(eq.id), '#ecd29b')}</div>
        <div>
          <div style="font-weight:900; color:#ecd29b;">售價：${eq.price} 兩</div>
          <div style="font-size:0.72rem; color:#8ec9a4; margin-top:2px;">目前持有：${owned} 件${wearerTxt}</div>
        </div>
      </div>
      <div>${eq.fullDesc}</div>`,
    actions
  });
}

function showShopItemDetailDialog(itemKey) {
  const it = DATA_SHOP_ITEMS[itemKey];
  if (!it) return;
  const owned = saveData.items[itemKey] || 0;
  const actions = [{ label: '關閉', cls: '' }];
  if (saveData.gold >= it.price) {
    actions.push({ label: `購買 1 份 (${it.price}兩)`, cls: 'gold', onClick: () => buyShopItem(itemKey, it.price) });
  } else {
    actions.push({ label: `軍資金不足 (${it.price}兩)`, cls: '' });
  }
  showInkDialog({
    seal: it.seal,
    sealTone: 'info',
    title: it.name,
    bodyHtml: `
      <div class="detail-hero-row">
        <div class="detail-hero-icon">${getInkSvgIcon('item_' + itemKey, '#ecd29b')}</div>
        <div>
          <div style="font-weight:900; color:#ecd29b;">售價：${it.price} 兩</div>
          <div style="font-size:0.72rem; color:#8ec9a4; margin-top:2px;">目前持有：${owned} 份</div>
        </div>
      </div>
      <div>${it.desc}</div>`,
    actions
  });
}

function showBattleItemDetailDialog(itemKey) {
  const it = DATA_SHOP_ITEMS[itemKey];
  if (!it) return;
  const cnt = saveData.items[itemKey] || 0;
  const banAllHeal = hasActiveAffix('no_full_belly');
  const banNormal = (itemKey === 'potion' && activeStage && activeStage.modifiers && activeStage.modifiers.banNormalHeal);
  const disabled = (gameState !== STATE.PLAYER_TURN || cnt <= 0 || ((itemKey === 'potion' || itemKey === 'bento') && banAllHeal) || banNormal);
  let reason = '';
  if (cnt <= 0) reason = '庫存已耗盡（可於列國市集補充）';
  else if (banAllHeal && itemKey !== 'yarrow') reason = '本層天命詞條【食無求飽】禁止使用回復道具';
  else if (banNormal) reason = '【陳蔡絕糧】環境禁止使用一般傷藥（請改用簞食瓢飲）';
  else if (gameState !== STATE.PLAYER_TURN) reason = '僅限我方回合使用';

  const actions = [{ label: '取消', cls: '' }];
  if (!disabled) {
    const label = (itemKey === 'yarrow' && !forecastVisible) ? '卜卦預告 4 回合（不消耗）' : `確認使用【${it.name}】`;
    actions.push({ label, cls: 'primary', onClick: () => useItem(itemKey) });
  }
  showInkDialog({
    seal: it.seal,
    sealTone: disabled ? 'warn' : 'info',
    title: it.name,
    bodyHtml: `
      <div class="detail-hero-row">
        <div class="detail-hero-icon">${getInkSvgIcon('item_' + itemKey, '#ecd29b')}</div>
        <div>
          <div style="font-weight:900; color:#ecd29b;">剩餘數量：${cnt} 份</div>
          <div style="font-size:0.72rem; color:#8ec9c2; margin-top:2px;">${it.short}</div>
        </div>
      </div>
      <div>${it.desc}</div>
      ${reason ? `<div style="margin-top:6px; font-size:0.74rem; color:#ff8a84;">⚠ ${reason}</div>` : ''}`,
    actions
  });
}

function openCharDetail(uid) {
  const tpl = DATA_UNITS[uid];
  const prog = saveData.roster[uid];
  if (!tpl || !prog) return;

  const inner = prog.inner || {};
  const eqB = getEquipStatBonus(prog.equip);
  const startQi = Math.round(Math.min(100, 50 + (inner.yue || 0) * 15 + eqB.qi) * 0.85);
  const trigramName = DATA_HEXAGRAMS.find(h => h.id === tpl.trigram)?.name || '乾卦';
  const effYY = (prog.equip.book === 'lianshan' || prog.equip.weapon === 'tai_chu_sword') ? '陽/陰（神兵雙全）' : tpl.yinYang;

  const avWrap = document.getElementById('cdAvatarWrap');
  if (avWrap) avWrap.innerHTML = buildAvatarHtml(uid, 'md', true);
  document.getElementById('cdName').textContent = `${tpl.name} Lv.${prog.lv}（${tpl.role}）`;
  document.getElementById('cdTags').textContent = `陰陽：${effYY}｜本命卦：${trigramName}｜開局氣：${startQi}`;

  document.getElementById('cdStatsGrid').innerHTML = buildCompactStatsHtml(tpl, prog);
  document.getElementById('cdEquipSummary').innerHTML = buildEquipSlotsGridHtml(uid, false);
  const cdJadeEl = document.getElementById('cdJadeSummary');
  if (cdJadeEl) cdJadeEl.innerHTML = buildJadeSlotsHtml(uid, false);
  const cdSkillsEl = document.getElementById('cdSkillsList');
  cdSkillsEl.innerHTML = buildSkillIconGridHtml(uid);
  cdSkillsEl.classList.toggle('count-5', cdSkillsEl.children.length >= 5);
  document.getElementById('charDetailModal').classList.add('show');
  refreshAllSpriteCanvases();
}

function openSelectedBattleUnitDetail() {
  const u = getUnitById(selectedUnitId);
  if (u && saveData.roster[u.id]) openCharDetail(u.id);
}

function openEquipDrawer(uid, slot) {
  const tpl = DATA_UNITS[uid];
  const prog = saveData.roster[uid];
  const currentEqId = prog.equip[slot];

  document.getElementById('eqDrawerTitle').textContent = `[${tpl.char}] ${tpl.name} — ${SLOT_LABELS[slot]}寶庫`;
  document.getElementById('eqDrawerSub').textContent = '點擊神兵圖示檢視完整詞條、穿戴、轉移或購買。';

  const unWrap = document.getElementById('eqDrawerUnequipWrap');
  if (unWrap) {
    unWrap.innerHTML = '';
    if (currentEqId && currentEqId !== 'none') {
      const unBtn = document.createElement('button');
      unBtn.className = 'btn danger sm';
      unBtn.style.width = '100%';
      unBtn.textContent = `卸下目前裝備（${DATA_EQUIPS[currentEqId].name}）`;
      unBtn.onclick = () => { prog.equip[slot] = 'none'; persistSave(); closeModal('equipDrawerModal'); renderCampScene(); };
      unWrap.appendChild(unBtn);
    }
  }

  const list = document.getElementById('eqDrawerList');
  list.innerHTML = '';

  const tierOrd = { transcend: 0, exclusive: 1, base: 2 };
  Object.values(DATA_EQUIPS)
    .filter(eq => eq.slot === slot && (!eq.exclusiveFor || eq.exclusiveFor === uid))
    .sort((a, b) => (tierOrd[a.tier] ?? 2) - (tierOrd[b.tier] ?? 2))
    .forEach(eq => {
      const ownedCount = saveData.equipInventory[eq.id] || 0;
      const wearers = getEquipWearers(eq.id);
      const isWearing = (currentEqId === eq.id);
      const freeCount = ownedCount - wearers.length;
      const tone = eq.tier === 'transcend' ? '#f0a45d' : (eq.tier === 'exclusive' ? '#ecd29b' : '#cfc7b8');

      let badgeTr = '';
      let subTxt = '';
      if (isWearing) {
        badgeTr = '<span class="tile-badge-tr">穿戴中</span>';
        subTxt = '已配戴';
      } else if (freeCount > 0) {
        badgeTr = `<span class="tile-badge-tr green">×${ownedCount}</span>`;
        subTxt = '可穿戴';
      } else if (ownedCount > 0) {
        badgeTr = '<span class="tile-badge-tr cyan">可轉移</span>';
        subTxt = wearers.length ? `${DATA_UNITS[wearers[0]].name}用` : '持有中';
      } else if (eq.sourceType === 'shop') {
        badgeTr = `<span class="tile-badge-tr">${eq.price}兩</span>`;
        subTxt = '市集購買';
      } else if (eq.sourceType === 'forge') {
        badgeTr = '<span class="tile-badge-tr">鍛造</span>';
        subTxt = '器作鍛造';
      } else {
        badgeTr = '<span class="tile-badge-tr red">未得</span>';
        subTxt = eq.sourceType === 'tower' ? '天道之塔' : '首通掉落';
      }

      const btn = document.createElement('button');
      btn.className = `ink-tile tier-${eq.tier || 'base'}${isWearing ? ' tile-equipped' : (ownedCount <= 0 ? ' tile-locked' : '')}`;
      btn.onclick = () => showEquipVaultDetailDialog(uid, slot, eq.id);
      btn.innerHTML = `
        <span class="tile-badge-tl">${eq.tier === 'transcend' ? '超越' : (eq.tier === 'exclusive' ? '專屬' : '基礎')}</span>
        ${badgeTr}
        <div class="ink-tile-svg">${getInkSvgIcon(getEquipIconKind(eq.id), tone)}</div>
        <div class="ink-tile-name">${eq.name}</div>
        <div class="ink-tile-sub">${subTxt}</div>`;
      list.appendChild(btn);
    });

  document.getElementById('equipDrawerModal').classList.add('show');
}

function equipItemTo(uid, slot, eqId, transferFromUid) {
  if (transferFromUid && saveData.roster[transferFromUid]) saveData.roster[transferFromUid].equip[slot] = 'none';
  saveData.roster[uid].equip[slot] = eqId;
  AudioManager.play('guqin'); persistSave(); closeModal('equipDrawerModal'); renderCampScene();
}
function buyEquipAndWear(uid, slot, eqId) {
  const eq = DATA_EQUIPS[eqId]; if (!eq || saveData.gold < eq.price) return;
  saveData.gold -= eq.price; saveData.equipInventory[eqId] = (saveData.equipInventory[eqId] || 0) + 1;
  saveData.roster[uid].equip[slot] = eqId;
  AudioManager.play('guqin'); persistSave(); closeModal('equipDrawerModal'); renderCampScene();
}
function buyEquipToBag(eqId) {
  const eq = DATA_EQUIPS[eqId]; if (!eq || saveData.gold < eq.price) return;
  saveData.gold -= eq.price; saveData.equipInventory[eqId] = (saveData.equipInventory[eqId] || 0) + 1;
  AudioManager.play('guqin'); persistSave();
  if (currentScene === 'shop') renderShopScene(); else renderCampScene();
}

let campMode = 'char'; // 'char' | 'bond'
let campFocusSubTab = 'profile'; // 'profile' | 'equip' | 'talent'
let campRosterFilter = 'all'; // 'all' | 'deployed'

function switchCampMode(mode) {
  campMode = mode;
  ['char', 'forge', 'bond'].forEach(m => {
    document.getElementById('campModeBtn_' + m).classList.toggle('active', m === mode);
    document.getElementById('campMode_' + m).classList.toggle('active', m === mode);
  });
  renderCampScene();
}

function switchFocusSubTab(tab) {
  campFocusSubTab = tab;
  ['profile', 'equip', 'talent'].forEach(t => {
    document.getElementById('focusTab_' + t).classList.toggle('active', t === tab);
    document.getElementById('focusPane_' + t).classList.toggle('active', t === tab);
  });
  renderCampScene();
}

function setCampRosterFilter(f) {
  campRosterFilter = f;
  document.getElementById('filterBtn_all').classList.toggle('active', f === 'all');
  document.getElementById('filterBtn_deployed').classList.toggle('active', f === 'deployed');
  renderCampScene();
}

const TRIGRAM_YAO_LINES = {
  qian: [1, 1, 1],
  kun:  [0, 0, 0],
  kan:  [0, 1, 0],
  li:   [1, 0, 1],
  zhen: [0, 0, 1],
  xun:  [1, 1, 0],
  gen:  [1, 0, 0],
  dui:  [0, 1, 1]
};
const TRIGRAM_NATURE_TITLE = {
  qian: '乾為天', kun: '坤為地', kan: '坎為水', li: '離為火',
  zhen: '震為雷', xun: '巽為風', gen: '艮為山', dui: '兌為澤'
};
const HERO_COMBO_MAP = {
  p_kong: ['kong_hui', 'kong_lu', 'trio', 'kong_nanzi'],
  p_hui: ['kong_hui', 'trio'],
  p_lu: ['kong_lu', 'trio', 'lu_taishan'],
  p_gong: ['gong_wo'],
  p_wo: ['gong_wo'],
  p_min: ['min_boniu'],
  p_boniu: ['min_boniu'],
  p_zhonggong: ['zhonggong_ranyou'],
  p_ranyou: ['zhonggong_ranyou'],
  p_ziyou: ['ziyou_zixia'],
  p_zixia: ['ziyou_zixia'],
  p_nanzi: ['kong_nanzi'],
  p_taishan: ['lu_taishan'],
  p_agu: ['agu_yanzhengzai'],
  p_yanzhengzai: ['agu_yanzhengzai']
};
let campHeroViewLayer = 1;
let campHeroSwipeDir = '';
let campSwipeSuppressClickUntil = 0;

function getHeroComboPairs(uid) {
  const ids = HERO_COMBO_MAP[uid] || [];
  return ids.map(cid => BOND_PAIRS.find(b => b.id === cid)).filter(Boolean);
}

function openAllCombosDialog() {
  const html = BOND_PAIRS.map(bp => formatComboCardHtml(bp)).join('');
  showInkDialog({
    seal: '合',
    sealTone: 'info',
    title: '《論語》十大合體奧義錄',
    bodyHtml: `<div style="font-size:0.72rem; color:#9a9284; margin-bottom:8px;">演武與名將道館中<strong>全部合體奧義皆預設解鎖</strong>，滿足站位與戰意條件即可發動：</div>${html}`,
    actions: [{ label: '明白了', cls: 'primary' }]
  });
}

function buildTrigramYaoHtml(trigramId, isWatermark = false) {
  const lines = TRIGRAM_YAO_LINES[trigramId] || [1, 1, 1];
  return `<div class="trigram-yao-stack${isWatermark ? ' watermark' : ''}">` +
    lines.map(v => v === 1
      ? `<div class="yao-row yang"><span class="yao-bar"></span></div>`
      : `<div class="yao-row yin"><span class="yao-bar"></span><span class="yao-bar"></span></div>`
    ).join('') + `</div>`;
}

function toggleCampHeroLayer(layerNum) {
  campHeroViewLayer = layerNum;
  AudioManager.play(layerNum === 2 ? 'guqin' : 'undo');
  renderCampScene();
}

function openHeroAltarNodeDialog(uid, nodeType, idx = 0) {
  const tpl = DATA_UNITS[uid];
  if (!tpl) return;
  const st = getPvpHeroStatSummary(uid);
  const prog = st.prog;
  if (nodeType === 'commander') {
    const aura = DATA_COMMANDER_AURAS[uid];
    if (!aura) return;
    showInkDialog({
      seal: '帥',
      sealTone: 'warn',
      title: `#1 主帥光環・${aura.name}`,
      bodyHtml: `
        <div class="detail-hero-row">
          <div class="detail-hero-icon" style="border-color:#d4af6a;">${getInkSvgIcon('cmd_seal', '#ffe7b3')}</div>
          <div style="flex:1; min-width:0;">
            <div style="font-weight:900; color:#ffe7b3;">${tpl.name} 擔任 #1 主帥時全隊生效</div>
            <div class="skill-meta-pills"><span class="skill-pill gold">全隊常駐</span><span class="skill-pill">首位即主帥</span></div>
          </div>
        </div>
        <div class="skill-section-box">
          <div class="skill-section-label">光環效果</div>
          ${renderSkillBulletsHtml(splitSkillClauses(aura.desc, false), '◆')}
        </div>`,
      actions: [{ label: '知道了', cls: 'primary' }]
    });
  } else if (nodeType === 'passive') {
    const raw = DATA_HERO_PASSIVES[uid] || '';
    showInkDialog({
      seal: '命',
      sealTone: 'info',
      title: `${tpl.name}・專屬特性`,
      bodyHtml: `
        <div class="detail-hero-row">
          <div class="detail-hero-icon" style="border-color:#5ba89e;">${getInkSvgIcon('hero_trait', '#8ec9c2')}</div>
          <div style="flex:1; min-width:0;">
            <div style="font-weight:900; color:#8ec9c2;">名將固有被動機制</div>
            <div class="skill-meta-pills"><span class="skill-pill cyan">開局自帶</span><span class="skill-pill">不耗行動點</span></div>
          </div>
        </div>
        <div class="skill-section-box">
          <div class="skill-section-label">特性詳解</div>
          ${renderSkillBulletsHtml(splitSkillClauses(raw, false), '◆')}
        </div>`,
      actions: [{ label: '知道了', cls: 'primary' }]
    });
  } else if (nodeType === 'weapon') {
    const wEq = DATA_EQUIPS[prog.equip.weapon];
    if (!wEq) return;
    const cleanWep = (wEq.fullDesc || wEq.shortDesc || '').replace(/^【[^】]+】\s*/, '');
    showInkDialog({
      seal: '兵',
      sealTone: 'warn',
      title: `內建神兵・${wEq.name}`,
      bodyHtml: `
        <div class="detail-hero-row">
          <div class="detail-hero-icon" style="border-color:#d4af6a;">${getInkSvgIcon(getEquipIconKind(wEq.id), '#ecd29b')}</div>
          <div style="flex:1; min-width:0;">
            <div style="font-weight:900; color:#ecd29b;">${tpl.name}・專屬神兵</div>
            <div class="skill-meta-pills"><span class="skill-pill gold">戰意 ≥2 階開鋒</span><span class="skill-pill crimson">跌回 1 階熄火</span></div>
          </div>
        </div>
        <div class="skill-section-box">
          <div class="skill-section-label">神兵詞條</div>
          ${renderSkillBulletsHtml(splitSkillClauses(cleanWep, true), '◆')}
        </div>`,
      actions: [{ label: '知道了', cls: 'primary' }]
    });
  } else if (nodeType === 'jade') {
    const jList = st.jades.map(jid => DATA_JADE_SLIPS[jid]).filter(Boolean);
    const j = jList[idx];
    if (!j) return;
    const c = getJadePvpCopy(j);
    const hexMeta = DATA_HEXAGRAMS.find(h => h.id === j.trigram) || DATA_HEXAGRAMS[0];
    const triName = hexMeta.name || '本命卦';
    const oppId = hexMeta.opposite;
    const pureDef = getCompoundHexDef(j.trigram, j.trigram);
    const ctrDef = oppId ? getCompoundHexDef(oppId, j.trigram) : null;
    showInkDialog({
      seal: TRIGRAM_LABELS[j.trigram] || '簡',
      sealTone: 'info',
      title: `固有天賦・${j.name}`,
      bodyHtml: `
        <div class="detail-hero-row">
          <div class="detail-hero-icon" style="border-color:#d4af6a;">${getInkSvgIcon('jade', '#ecd29b')}</div>
          <div style="flex:1; min-width:0;">
            <div style="font-weight:900; color:#ecd29b;">本命【${triName}】・天人合一重卦</div>
            <div class="skill-meta-pills"><span class="skill-pill gold">上卦(天時) × 下卦(本命)</span></div>
          </div>
        </div>
        <div class="skill-section-box">
          <div class="skill-section-label">常駐本命天賦</div>
          ${renderSkillBulletsHtml(splitSkillClauses(c.baseDesc, false), '◆')}
        </div>
        ${pureDef ? `
          <div class="skill-callout solo">
            <div class="skill-callout-head">${pureDef.symbol} 【${pureDef.name}・天人合一】（遇${TRIGRAM_LABELS[j.trigram]}卦）</div>
            ${renderSkillBulletsHtml(splitSkillClauses(pureDef.desc, false), '▸')}
          </div>` : ''}
        ${ctrDef ? `
          <div class="skill-callout note">
            <div class="skill-callout-head">${ctrDef.symbol} 【${ctrDef.name}・陰陽相濟】（遇${TRIGRAM_LABELS[oppId]}卦）</div>
            ${renderSkillBulletsHtml(splitSkillClauses(ctrDef.desc, false), '▸')}
          </div>` : ''}`,
      actions: [{ label: '知道了', cls: 'primary' }]
    });
  }
}

function getCampVisibleHeroIds() {
  const recSet = new Set(Object.keys(saveData.roster || {}));
  return (campRosterFilter === 'deployed')
    ? ALL_PLAYER_IDS.filter(id => recSet.has(id))
    : ALL_PLAYER_IDS;
}

function selectCampChar(uid, keepLayer = true) {
  campTalentCharId = uid;
  if (!keepLayer) campHeroViewLayer = 1;
  campHeroSwipeDir = '';
  renderCampScene();
}

function stepCampChar(delta) {
  const visibleIds = getCampVisibleHeroIds();
  if (visibleIds.length <= 1) return;
  const curIdx = visibleIds.indexOf(campTalentCharId);
  const nextIdx = (curIdx < 0)
    ? 0
    : (curIdx + delta + visibleIds.length) % visibleIds.length;
  campTalentCharId = visibleIds[nextIdx];
  campHeroSwipeDir = delta > 0 ? 'next' : 'prev';
  AudioManager.play('click');
  renderCampScene(true);
}

function initCampStageSwipe() {
  const el = document.getElementById('focusCharHeader');
  if (!el || el.dataset.swipeBound) return;
  el.dataset.swipeBound = '1';

  let startX = 0, startY = 0, tracking = false, pointerId = null;

  el.addEventListener('pointerdown', e => {
    if (e.button !== 0 && e.pointerType === 'mouse') return;
    tracking = true;
    pointerId = e.pointerId;
    startX = e.clientX;
    startY = e.clientY;
  }, { passive: true });

  const finishSwipe = e => {
    if (!tracking || e.pointerId !== pointerId) return;
    tracking = false;
    pointerId = null;
    const dx = e.clientX - startX;
    const dy = e.clientY - startY;
    if (Math.abs(dx) >= 42 && Math.abs(dx) > Math.abs(dy) * 1.2) {
      campSwipeSuppressClickUntil = Date.now() + 320;
      // 往左滑 (dx < 0) -> 下一個角色；往右滑 (dx > 0) -> 上一個角色
      stepCampChar(dx < 0 ? 1 : -1);
    }
  };

  el.addEventListener('pointerup', finishSwipe, { passive: true });
  el.addEventListener('pointercancel', () => { tracking = false; pointerId = null; }, { passive: true });

  // 滑動切換時攔截殘留點擊，避免誤觸玉符彈窗
  el.addEventListener('click', e => {
    if (Date.now() < campSwipeSuppressClickUntil) {
      e.stopPropagation();
      e.preventDefault();
    }
  }, true);
}

function renderCampScene(scrollSelectedIntoView = false) {
  initCampStageSwipe();
  const recSet = new Set(Object.keys(saveData.roster || {}));
  const visibleIds = getCampVisibleHeroIds();

  if (!visibleIds.includes(campTalentCharId)) {
    campTalentCharId = visibleIds[0] || 'p_kong';
  }

  document.getElementById('campDeploySummary').textContent = `孔門名將 ${recSet.size} / 15`;
  const fbAll = document.getElementById('filterBtn_all');
  const fbDep = document.getElementById('filterBtn_deployed');
  if (fbAll) fbAll.textContent = '全15';
  if (fbDep) fbDep.textContent = '已收';

  const carousel = document.getElementById('campRosterCarousel');
  carousel.innerHTML = '';
  visibleIds.forEach(id => {
    const tpl = DATA_UNITS[id];
    const owned = recSet.has(id);
    const isSel = (id === campTalentCharId);
    const tile = document.createElement('button');
    tile.className = 'roster-tile' + (owned ? ' deployed' : '') + (isSel ? ' selected' : '');
    if (!owned) tile.style.opacity = '0.58';
    tile.onclick = () => selectCampChar(id);
    tile.innerHTML = `
      <span class="roster-tile-order" style="background:${owned ? '#246b45' : '#4a453c'}; border-color:${owned ? '#79c997' : '#6b6458'};">${owned ? '已收' : '未收'}</span>
      <span class="roster-tile-lv">${TRIGRAM_LABELS[tpl.trigram]}</span>
      ${buildAvatarHtml(id, 'md', false)}
      <span class="roster-tile-name">${tpl.name}</span>`;
    carousel.appendChild(tile);
  });
  if (scrollSelectedIntoView) {
    const selTile = carousel.querySelector('.roster-tile.selected');
    if (selTile) {
      const targetLeft = Math.max(0, selTile.offsetLeft - (carousel.clientWidth - selTile.offsetWidth) / 2);
      carousel.scrollTo({ left: targetLeft, behavior: 'smooth' });
    }
  }

  const uid = campTalentCharId;
  const tpl = DATA_UNITS[uid];
  if (tpl) {
    const owned = recSet.has(uid);
    const st = getPvpHeroStatSummary(uid);
    const prog = st.prog;
    const wEq = DATA_EQUIPS[prog.equip.weapon];
    const aura = DATA_COMMANDER_AURAS[uid];
    const trigramName = DATA_HEXAGRAMS.find(h => h.id === tpl.trigram)?.name || '乾卦';
    const jList = st.jades.map(jid => DATA_JADE_SLIPS[jid]).filter(Boolean);
    const hexObj = DATA_HEXAGRAMS.find(h => h.id === tpl.trigram) || DATA_HEXAGRAMS[0];
    const natureTitle = TRIGRAM_NATURE_TITLE[tpl.trigram] || trigramName;
    const rawPassive = DATA_HERO_PASSIVES[uid] || '';
    const passiveTitleMatch = rawPassive.match(/【([^】]+)】/);
    const passiveShortTitle = passiveTitleMatch ? passiveTitleMatch[1].slice(0, 6) : '專屬特性';

    const swipeAnimCls = campHeroSwipeDir === 'next' ? ' swipe-in-next' : (campHeroSwipeDir === 'prev' ? ' swipe-in-prev' : '');
    campHeroSwipeDir = '';

    if (campHeroViewLayer === 1) {
      document.getElementById('focusCharHeader').innerHTML = `
        <div class="hero-altar-stage layer-1${swipeAnimCls}">
          <button type="button" class="hero-stage-seal-btn" onclick="toggleCampHeroLayer(3)" title="檢視六維星圖">
            <span class="seal-glyph">六維</span>
          </button>
          <div class="hero-altar-portrait-wrap">
            <div class="hero-altar-halo"></div>
            <div class="hero-altar-avatar">${buildAvatarHtml(uid, 'lg', true)}</div>
            <span class="hero-altar-yy-badge">${tpl.yinYang === '陽/陰' ? '陰陽' : tpl.yinYang}</span>
          </div>
          <div class="hero-altar-identity">
            <div class="hero-altar-name-row">
              <span class="hero-altar-name">${tpl.name}</span>
              <span class="pill ${owned ? 'green' : ''}" style="font-size:0.6rem;">${owned ? '✓ 已收服' : '🔒 通關收服'}</span>
            </div>
            <div class="hero-altar-role">${tpl.role}｜浩然戰意 0/5</div>
          </div>
          <button type="button" class="hero-trigram-portal" onclick="toggleCampHeroLayer(2)">
            ${buildTrigramYaoHtml(tpl.trigram, false)}
            <div class="hero-trigram-title">本命・${trigramName}（${natureTitle}）</div>
            <div class="hero-trigram-desc">${hexObj.desc}</div>
            <div class="hero-trigram-cta">✦ 點擊啟卦・觀五德命盤 ✦</div>
          </button>
        </div>`;
    } else if (campHeroViewLayer === 2) {
      const j0 = jList[0], j1 = jList[1];
      document.getElementById('focusCharHeader').innerHTML = `
        <div class="hero-altar-stage layer-2${swipeAnimCls}">
          <div class="hero-altar-bg-watermark">${buildTrigramYaoHtml(tpl.trigram, true)}</div>
          <div class="hero-altar-l2-head">
            <div class="hero-altar-l2-who">
              ${buildAvatarHtml(uid, 'sm', false)}
              <div>
                <div style="font-family:var(--font-serif); font-size:0.88rem; font-weight:900; color:#fff;">${tpl.name}・${trigramName}命盤</div>
                <div style="font-size:0.64rem; color:#8ec9c2;">點擊玉符檢視五德詳解</div>
              </div>
            </div>
            <div class="hero-altar-l2-actions">
              <button type="button" class="hero-altar-back-btn alt" onclick="toggleCampHeroLayer(3)">六維</button>
              <button type="button" class="hero-altar-back-btn" onclick="toggleCampHeroLayer(1)">↩ 收卦</button>
            </div>
          </div>
          <div class="hero-arch-grid">
            <div class="hero-arch-row top-row">
              <button type="button" class="hero-orb-node tone-gold" onclick="openHeroAltarNodeDialog('${uid}','commander')">
                <span class="orb-tag">主帥</span>
                <div class="orb-medallion">${getInkSvgIcon('cmd_seal', '#ffe7b3')}</div>
                <div class="orb-label">${aura ? aura.name : '主帥光環'}</div>
              </button>
              <button type="button" class="hero-orb-node tone-cyan" onclick="openHeroAltarNodeDialog('${uid}','passive')">
                <span class="orb-tag">特性</span>
                <div class="orb-medallion">${getInkSvgIcon('hero_trait', '#8ec9c2')}</div>
                <div class="orb-label">${passiveShortTitle}</div>
              </button>
            </div>
            <div class="hero-arch-row bottom-row">
              <button type="button" class="hero-orb-node tone-amber" onclick="openHeroAltarNodeDialog('${uid}','weapon')">
                <span class="orb-tag">神兵</span>
                <div class="orb-medallion">${getInkSvgIcon(wEq ? getEquipIconKind(wEq.id) : 'sword', '#f0a45d')}</div>
                <div class="orb-label">${wEq ? wEq.name : '內建神兵'}</div>
              </button>
              ${j0 ? `<button type="button" class="hero-orb-node tone-jade" onclick="openHeroAltarNodeDialog('${uid}','jade',0)">
                <span class="orb-tag">本命天賦</span>
                <div class="orb-medallion">${getInkSvgIcon('jade', '#ecd29b')}</div>
                <div class="orb-label">${j0.name}</div>
              </button>` : ''}
            </div>
          </div>
          <div class="hero-swipe-hint">‹ 左右滑動切換名將 ›</div>
        </div>`;
    } else {
      document.getElementById('focusCharHeader').innerHTML = `
        <div class="hero-altar-stage layer-3${swipeAnimCls}">
          <div class="hero-altar-l2-head">
            <div class="hero-altar-l2-who">
              ${buildAvatarHtml(uid, 'sm', false)}
              <div>
                <div style="font-family:var(--font-serif); font-size:0.88rem; font-weight:900; color:#fff;">${tpl.name}・六維星圖</div>
                <div style="font-size:0.64rem; color:#8ec9c2;">全角滿配實戰基準・浩然戰意 0/5</div>
              </div>
            </div>
            <div class="hero-altar-l2-actions">
              <button type="button" class="hero-altar-back-btn alt" onclick="toggleCampHeroLayer(2)">五德</button>
              <button type="button" class="hero-altar-back-btn" onclick="toggleCampHeroLayer(1)">↩ 返回</button>
            </div>
          </div>
          <div class="hero-stats-stage-body">
            ${buildCompactStatsHtml(tpl, prog)}
          </div>
          <div class="hero-swipe-hint">‹ 左右滑動切換名將 ›</div>
        </div>`;
    }

    const focusSkillsEl = document.getElementById('focusSkillsList');
    focusSkillsEl.innerHTML = buildSkillIconGridHtml(uid);
    focusSkillsEl.classList.toggle('count-5', focusSkillsEl.children.length >= 5);

    // 子頁 2：裝備配戴（三格並排神兵圖示框）
    document.getElementById('focusEquipSlots').innerHTML = buildEquipSlotsGridHtml(uid, true);

    // 子頁 3：天賦盤
    document.getElementById('talentLiuyiPts').textContent = `六藝點：${prog.liuyiPts}`;
    document.getElementById('talentWudaoPts').textContent = `悟道點：${prog.wudaoPts}`;

    const inG = document.getElementById('innerTalentGrid'); inG.innerHTML = '';
    TALENTS_INNER.forEach(t => {
      const lv = prog.inner[t.id] || 0;
      const div = document.createElement('div'); div.className = 'mobile-card';
      div.innerHTML = `<div class="row-between"><strong>${t.name}</strong><span style="font-size:0.74rem; color:#6ea8a1;">${lv}/${t.maxLv}</span></div><div style="font-size:0.72rem; color:#cfc7b8;">${t.desc}</div><button class="btn sm primary" ${prog.liuyiPts<=0||lv>=t.maxLv?'disabled':''} onclick="upgradeTalent('inner','${t.id}')">點亮</button>`;
      inG.appendChild(div);
    });
    const outG = document.getElementById('outerTalentGrid');
    outG.innerHTML = buildJadeSlotsHtml(uid, true);
    const jbTot = getUnitJadeSlotBonuses(prog);
    const hintEl = document.getElementById('jadeResonanceHint');
    if (hintEl) {
      const parts = [];
      if (jbTot.statPct > 0) parts.push(`攻防+${Math.round(jbTot.statPct * 100)}%`);
      if (jbTot.dmgPct > 0) parts.push(`全傷+${Math.round(jbTot.dmgPct * 100)}%`);
      if (jbTot.hpBonus > 0) parts.push(`血+${jbTot.hpBonus}`);
      hintEl.textContent = parts.length ? `開光：${parts.join(' ')}` : `本命卦：${trigramName}`;
    }
  }


  // 2.5 器作鍛造清單
  renderForgePane();

  // 3. 束脩羈絆
  const bList = document.getElementById('campBondList'); bList.innerHTML = '';
  BOND_PAIRS.forEach(bp => {
    const lv = saveData.bonds[bp.id] || 1, unlocked = lv >= bp.unlockLv;
    const div = document.createElement('div'); div.className = 'mobile-card';
    div.innerHTML = `
      <div class="row-between"><strong>${bp.name}</strong><span class="pill ${unlocked?'gold':''}">Lv.${lv} ${unlocked?'★已解鎖':'需Lv.2'}</span></div>
      <div style="font-size:0.74rem; color:#cfc7b8;">【${bp.comboName}】${bp.desc}</div>
      <button class="btn sm gold" ${saveData.items.suxiu<=0||lv>=3?'disabled':''} onclick="giftSuxiu('${bp.id}')">贈送束脩 (+1級)</button>`;
    bList.appendChild(div);
  });
  refreshAllSpriteCanvases();
}


function renderForgePane() {
  const fList = document.getElementById('campForgeList');
  if (!fList) return;
  fList.innerHTML = '';
  const exclusives = Object.values(DATA_EQUIPS).filter(e => e.sourceType === 'forge');
  exclusives.sort((a, b) => {
    const score = eq => {
      if ((saveData.equipInventory[eq.id] || 0) > 0) return 3;
      const matOk = ((saveData.materials && saveData.materials[eq.forgeRecipe.matId]) || 0) > 0;
      const recruited = Boolean(saveData.roster[eq.exclusiveFor]);
      if (matOk && recruited) return 0;
      if (matOk) return 1;
      return 2;
    };
    return score(a) - score(b);
  });

  exclusives.forEach(eq => {
    const rec = eq.forgeRecipe;
    const baseEq = DATA_EQUIPS[rec.baseId];
    const ownerTpl = DATA_UNITS[eq.exclusiveFor];
    const crafted = (saveData.equipInventory[eq.id] || 0) > 0;
    const matCnt = (saveData.materials && saveData.materials[rec.matId]) || 0;
    const baseOwned = saveData.equipInventory[rec.baseId] || 0;
    const baseFree = Math.max(0, baseOwned - getEquipWearers(rec.baseId).length);
    const totalGoldNeed = rec.gold + (baseFree <= 0 ? baseEq.price : 0);
    const canForge = !crafted && matCnt > 0 && saveData.gold >= totalGoldNeed;

    let badgeTr = '';
    let tileCls = 'ink-tile tier-exclusive';
    if (crafted) {
      badgeTr = '<span class="tile-badge-tr green">已鍛</span>';
      tileCls = 'ink-tile tile-crafted';
    } else if (canForge) {
      badgeTr = '<span class="tile-badge-tr">可鍛</span>';
      tileCls = 'ink-tile tier-exclusive tile-ready';
    } else if (matCnt > 0) {
      badgeTr = '<span class="tile-badge-tr red">缺銀</span>';
    } else {
      badgeTr = '<span class="tile-badge-tr">缺材</span>';
      tileCls = 'ink-tile tier-base tile-locked';
    }

    const btn = document.createElement('button');
    btn.className = tileCls;
    btn.onclick = () => showForgeDetailDialog(eq.id);
    btn.innerHTML = `
      <span class="tile-badge-tl">${ownerTpl.name}</span>
      ${badgeTr}
      <div class="ink-tile-svg">${getInkSvgIcon(getEquipIconKind(eq.id), crafted ? '#9ed4b2' : (canForge ? '#ecd29b' : '#b5ad9e'))}</div>
      <div class="ink-tile-name">${eq.name}</div>
      <div class="ink-tile-sub">${crafted ? '點擊檢視' : (matCnt > 0 ? `${totalGoldNeed}兩` : '未得素材')}</div>`;
    fList.appendChild(btn);
  });
}

function forgeExclusiveWeapon(eqId, autoBuyBase) {
  const eq = DATA_EQUIPS[eqId];
  if (!eq || !eq.forgeRecipe) return;
  if ((saveData.equipInventory[eqId] || 0) > 0) return;
  const rec = eq.forgeRecipe;
  const baseEq = DATA_EQUIPS[rec.baseId];
  const matCnt = (saveData.materials && saveData.materials[rec.matId]) || 0;
  if (matCnt <= 0) return;

  const baseOwned = saveData.equipInventory[rec.baseId] || 0;
  const baseFree = Math.max(0, baseOwned - getEquipWearers(rec.baseId).length);
  const needBuy = autoBuyBase || baseFree <= 0;
  const totalGold = rec.gold + (needBuy ? baseEq.price : 0);
  if (saveData.gold < totalGold) return;

  saveData.gold -= totalGold;
  if (!needBuy) saveData.equipInventory[rec.baseId] = Math.max(0, saveData.equipInventory[rec.baseId] - 1);
  saveData.materials[rec.matId] = Math.max(0, matCnt - 1);
  saveData.equipInventory[eqId] = (saveData.equipInventory[eqId] || 0) + 1;

  // 若對應武將已在隊且目前沒穿天道超越兵器，自動幫他換上剛鍛好的專武
  const owner = saveData.roster[eq.exclusiveFor];
  let autoWorn = false;
  if (owner) {
    const curW = DATA_EQUIPS[owner.equip.weapon];
    if (!curW || curW.tier !== 'transcend') {
      owner.equip.weapon = eqId;
      autoWorn = true;
    }
  }
  AudioManager.play('ult');
  persistSave();
  renderCampScene();
  showInkDialog({
    seal: '鍛',
    sealTone: 'info',
    title: `神兵鍛成・【${eq.name}】！`,
    bodyHtml: `<div>${eq.fullDesc}</div>${autoWorn ? `<div style="margin-top:6px; color:#8ec9a4;">✓ 已自動為<strong>【${DATA_UNITS[eq.exclusiveFor].name}】</strong>裝備此專屬神兵！</div>` : ''}`,
    actions: [{ label: '太棒了', cls: 'primary' }]
  });
}

function renderShopScene() {
  const eqShop = document.getElementById('shopEquipList'); eqShop.innerHTML = '';
  Object.values(DATA_EQUIPS).filter(e => e.sourceType === 'shop').forEach(eq => {
    const owned = saveData.equipInventory[eq.id] || 0;
    const isBaseMold = eq.id.startsWith('base_');
    const btn = document.createElement('button');
    btn.className = `ink-tile ${isBaseMold ? 'tier-base' : 'tier-exclusive'}`;
    btn.onclick = () => showShopEquipDetailDialog(eq.id);
    btn.innerHTML = `
      <span class="tile-badge-tl">${SLOT_LABELS[eq.slot]}</span>
      <span class="tile-badge-tr ${owned > 0 ? 'green' : ''}">${owned > 0 ? `持${owned}` : `${eq.price}兩`}</span>
      <div class="ink-tile-svg">${getInkSvgIcon(getEquipIconKind(eq.id), isBaseMold ? '#cfc7b8' : '#ecd29b')}</div>
      <div class="ink-tile-name">${eq.name}</div>
      <div class="ink-tile-sub">${eq.price} 兩</div>`;
    eqShop.appendChild(btn);
  });

  const itShop = document.getElementById('shopItemList'); itShop.innerHTML = '';
  Object.values(DATA_SHOP_ITEMS).forEach(it => {
    const owned = saveData.items[it.key] || 0;
    const btn = document.createElement('button');
    btn.className = 'ink-tile tier-base';
    btn.onclick = () => showShopItemDetailDialog(it.key);
    btn.innerHTML = `
      <span class="tile-badge-tr ${owned > 0 ? 'green' : ''}">×${owned}</span>
      <div class="ink-tile-svg">${getInkSvgIcon('item_' + it.key, '#ecd29b')}</div>
      <div class="ink-tile-name">${it.name}</div>
      <div class="ink-tile-sub">${it.price} 兩</div>`;
    itShop.appendChild(btn);
  });
}

function closeInkDialog() {
  const el = document.getElementById('inkDialogModal');
  if (el) el.classList.remove('show');
}

function showInkDialog({ seal = '令', sealTone = 'warn', title = '軍令提示', bodyHtml = '', actions = null }) {
  const sealEl = document.getElementById('inkDialogSeal');
  sealEl.textContent = seal;
  sealEl.className = 'ink-dialog-seal' + (sealTone === 'info' ? ' info' : '');
  document.getElementById('inkDialogTitle').textContent = title;
  document.getElementById('inkDialogBody').innerHTML = bodyHtml;
  const actEl = document.getElementById('inkDialogActions');
  actEl.innerHTML = '';
  const list = actions && actions.length ? actions : [{ label: '知道了', cls: 'primary', onClick: closeInkDialog }];
  list.forEach(a => {
    const btn = document.createElement('button');
    btn.className = 'btn ' + (a.cls || '');
    btn.textContent = a.label;
    btn.onclick = () => {
      if (a.keepOpen !== true) closeInkDialog();
      if (a.onClick) a.onClick();
    };
    actEl.appendChild(btn);
  });
  document.getElementById('inkDialogModal').classList.add('show');
  refreshAllSpriteCanvases();
}

function swapDeployedUnit(outId, inId) {
  const idx = saveData.deployedIds.indexOf(outId);
  if (idx < 0 || saveData.deployedIds.includes(inId)) return;
  saveData.deployedIds[idx] = inId;
  AudioManager.play('guqin');
  persistSave();
  closeInkDialog();
  renderCampScene();
}

function openDeployFullDialog(newId) {
  const newTpl = DATA_UNITS[newId];
  const newName = newTpl ? newTpl.name : '該弟子';
  const swapCards = saveData.deployedIds.map((curId, i) => {
    const tpl = DATA_UNITS[curId];
    const prog = saveData.roster[curId];
    if (!tpl) return '';
    return `
      <button class="ink-swap-btn" onclick="swapDeployedUnit('${curId}','${newId}')">
        ${buildAvatarHtml(curId, 'sm', false)}
        <div class="ink-swap-meta">
          <span class="ink-swap-name">#${i + 1} ${tpl.name} <span style="color:#ecd29b; font-size:0.66rem;">Lv.${prog ? prog.lv : 1}</span></span>
          <span class="ink-swap-sub">點擊撤下並替換 ⇄</span>
        </div>
      </button>`;
  }).join('');

  showInkDialog({
    seal: '滿',
    sealTone: 'warn',
    title: '出戰編制已滿（上限 6 人）',
    bodyHtml: `
      <div>目前出戰陣容已達 <strong>6 / 6 人</strong>上限，無法直接加入<strong>【${newName}】</strong>。</div>
      <div style="font-size:0.73rem; color:#9a9284; margin-top:4px;">請先撤下一位弟子，或直接點選下方出戰名單一鍵替換：</div>
      <div class="ink-swap-grid">${swapCards}</div>`,
    actions: [{ label: '暫不調整', cls: '', onClick: null }]
  });
}

function toggleDeploy(id) {
  const idx = saveData.deployedIds.indexOf(id);
  if (idx >= 0) {
    if (saveData.deployedIds.length <= 1) {
      showInkDialog({
        seal: '警',
        sealTone: 'warn',
        title: '無法撤下最後一位弟子',
        bodyHtml: '出戰編制至少需保留 <strong>1 位弟子</strong>方可帶隊出征。',
        actions: [{ label: '明白了', cls: 'primary' }]
      });
      return;
    }
    saveData.deployedIds.splice(idx, 1);
    AudioManager.play('undo');
  } else {
    if (saveData.deployedIds.length >= 6) {
      AudioManager.play('bell');
      openDeployFullDialog(id);
      return;
    }
    saveData.deployedIds.push(id);
    AudioManager.play('guqin');
  }
  persistSave(); renderCampScene();
}
function moveDeployOrder(id, d) {
  const i = saveData.deployedIds.indexOf(id), ni = i + d;
  if (i < 0 || ni < 0 || ni >= saveData.deployedIds.length) return;
  [saveData.deployedIds[i], saveData.deployedIds[ni]] = [saveData.deployedIds[ni], saveData.deployedIds[i]];
  persistSave(); renderCampScene();
}
function buyShopItem(key, price) {
  if (saveData.gold < price) return;
  saveData.gold -= price; saveData.items[key]++;
  AudioManager.play('guqin'); persistSave();
  if (currentScene === 'shop') renderShopScene(); else renderCampScene();
}
function buildJadeSlotsHtml(uid, interactive = true) {
  const tpl = DATA_UNITS[uid], prog = saveData.roster[uid];
  if (!tpl || !prog) return '';
  const slots = prog.jadeSlots || ['none', 'none', 'none'];
  const lvs = prog.jadeSlotLvs || [0, 0, 0];
  const slotNames = ['天槽', '地槽', '人槽'];
  return [0, 1, 2].map(i => {
    const reqLv = JADE_SLOT_UNLOCK_LVS[i];
    const unlocked = prog.lv >= reqLv;
    const jid = slots[i] || 'none';
    const js = (jid !== 'none') ? DATA_JADE_SLIPS[jid] : null;
    const slv = lvs[i] || 0;
    const awakened = Boolean(js && js.trigram === tpl.trigram);
    const cardCls = `jade-slot-card${!unlocked ? ' locked' : ''}${awakened ? ' awakened' : (slv > 0 ? ' glow-lv' : '')}`;
    const orbTxt = !unlocked ? '🔒' : (js ? TRIGRAM_LABELS[js.trigram] : '＋');
    const titleTxt = !unlocked ? `Lv.${reqLv}開槽` : (js ? js.name : '空玉簡槽');
    const subTxt = !unlocked ? slotNames[i] : (js ? (awakened ? '★本命覺醒' : js.shortBase) : `${slotNames[i]}・點擊鑲嵌`);
    const clickAttr = !unlocked ? 'disabled' : (interactive ? `onclick="openJadeDrawer('${uid}',${i})"` : (js ? `onclick="showJadeReadonlyDialog('${uid}','${js.id}')"` : 'disabled'));
    const lvBadge = unlocked && slv > 0 ? `<span class="tile-badge-tr ${slv >= 4 ? 'red' : 'cyan'}">Lv.${slv}</span>` : `<span class="tile-badge-tl">${slotNames[i]}</span>`;
    const upBtn = (interactive && unlocked)
      ? `<button class="jade-slot-upbtn" ${prog.wudaoPts <= 0 ? 'disabled' : ''} onclick="upgradeJadeSlot('${uid}',${i})">${slv >= 3 ? `化境Lv.${slv+1}` : `開光Lv.${slv+1}`}</button>`
      : '';
    return `
      <div class="${cardCls}">
        ${lvBadge}
        <button class="jade-slot-tap" ${clickAttr}>
          <span class="jade-trigram-orb">${orbTxt}</span>
          <span class="jade-slot-name">${titleTxt}</span>
          <span class="jade-slot-sub">${subTxt}</span>
        </button>
        ${upBtn}
      </div>`;
  }).join('');
}

function showJadeReadonlyDialog(uid, jadeId) {
  const js = DATA_JADE_SLIPS[jadeId], tpl = DATA_UNITS[uid];
  if (!js || !tpl) return;
  const awakened = (js.trigram === tpl.trigram);
  showInkDialog({
    seal: TRIGRAM_LABELS[js.trigram],
    sealTone: awakened ? 'warn' : 'info',
    title: `【${TRIGRAM_LABELS[js.trigram]}卦玉簡】${js.name}`,
    bodyHtml: `
      <div style="margin-bottom:6px;"><strong>基礎效果：</strong>${js.baseDesc}</div>
      <div style="padding:7px 9px; border-radius:5px; background:${awakened ? '#2b1e10' : '#121314'}; border:1px solid ${awakened ? '#d4af6a' : '#3a352c'}; color:${awakened ? '#ffe7b3' : '#9a9284'};">
        ${js.awakenDesc}${awakened ? ' <strong style="color:#79c997;">（已生效！）</strong>' : `（需本命【${TRIGRAM_LABELS[js.trigram]}卦】武將裝備）`}
      </div>
      <div style="margin-top:6px; font-size:0.72rem; color:#8ec9c2;">天人合一重卦：當場地天時（上卦）與武將本命（下卦）相合或對沖時，觸發專屬六十四卦奇變！</div>`,
    actions: [{ label: '關閉', cls: 'primary' }]
  });
}

function openJadeDrawer(uid, slotIdx) {
  const tpl = DATA_UNITS[uid], prog = saveData.roster[uid];
  if (!tpl || !prog) return;
  const curJadeId = (prog.jadeSlots && prog.jadeSlots[slotIdx]) || 'none';
  document.getElementById('eqDrawerTitle').textContent = `[${tpl.char}] ${tpl.name} — 八卦玉簡寶庫（本命：${TRIGRAM_LABELS[tpl.trigram]}卦）`;
  document.getElementById('eqDrawerSub').textContent = '點擊玉簡檢視詳解、鑲嵌或一鍵轉移；符合本命卦將觸發★覺醒！';

  const unWrap = document.getElementById('eqDrawerUnequipWrap');
  if (unWrap) {
    unWrap.innerHTML = '';
    if (curJadeId && curJadeId !== 'none' && DATA_JADE_SLIPS[curJadeId]) {
      const unBtn = document.createElement('button');
      unBtn.className = 'btn danger sm';
      unBtn.style.width = '100%';
      unBtn.textContent = `卸下目前玉簡（${DATA_JADE_SLIPS[curJadeId].name}）`;
      unBtn.onclick = () => { prog.jadeSlots[slotIdx] = 'none'; persistSave(); closeModal('equipDrawerModal'); renderCampScene(); };
      unWrap.appendChild(unBtn);
    }
  }

  const list = document.getElementById('eqDrawerList');
  list.innerHTML = '';
  const allSlips = Object.values(DATA_JADE_SLIPS).sort((a, b) => {
    const score = j => {
      const owned = Boolean(saveData.jadeSlips && saveData.jadeSlips[j.id]);
      const match = j.trigram === tpl.trigram;
      if (curJadeId === j.id) return 0;
      if (owned && match) return 1;
      if (owned) return 2;
      if (match) return 3;
      return 4;
    };
    return score(a) - score(b);
  });

  allSlips.forEach(js => {
    const owned = Boolean(saveData.jadeSlips && saveData.jadeSlips[js.id]);
    const wearerId = getJadeWearer(js.id);
    const isWearingHere = (curJadeId === js.id);
    const isWearingOtherSlot = (wearerId === uid && !isWearingHere);
    const matchNatal = (js.trigram === tpl.trigram);
    const tone = matchNatal ? '#ecd29b' : '#8ec9c2';

    let badgeTr = '';
    let subTxt = '';
    if (isWearingHere) { badgeTr = '<span class="tile-badge-tr">鑲嵌中</span>'; subTxt = matchNatal ? '★本命覺醒' : '已裝備'; }
    else if (isWearingOtherSlot) { badgeTr = '<span class="tile-badge-tr cyan">已裝他槽</span>'; subTxt = '點擊檢視'; }
    else if (owned && wearerId) { badgeTr = '<span class="tile-badge-tr cyan">可轉移</span>'; subTxt = `${DATA_UNITS[wearerId].name}用`; }
    else if (owned) { badgeTr = matchNatal ? '<span class="tile-badge-tr">★本命</span>' : '<span class="tile-badge-tr green">已持有</span>'; subTxt = js.shortBase; }
    else { badgeTr = '<span class="tile-badge-tr red">未得</span>'; subTxt = js.sourceLabel.replace('首通', '').replace('掉落', '').replace('獲得', ''); }

    const btn = document.createElement('button');
    btn.className = `ink-tile ${matchNatal ? 'tier-exclusive' : 'tier-base'}${isWearingHere ? ' tile-equipped' : (!owned ? ' tile-locked' : '')}`;
    btn.onclick = () => showJadeVaultDetailDialog(uid, slotIdx, js.id);
    btn.innerHTML = `
      <span class="tile-badge-tl">${TRIGRAM_LABELS[js.trigram]}卦</span>
      ${badgeTr}
      <div class="ink-tile-svg">${getInkSvgIcon('slip', tone)}</div>
      <div class="ink-tile-name">${js.name}</div>
      <div class="ink-tile-sub">${subTxt}</div>`;
    list.appendChild(btn);
  });

  document.getElementById('equipDrawerModal').classList.add('show');
}

function showJadeVaultDetailDialog(uid, slotIdx, jadeId) {
  const js = DATA_JADE_SLIPS[jadeId], tpl = DATA_UNITS[uid], prog = saveData.roster[uid];
  if (!js || !tpl || !prog) return;
  const owned = Boolean(saveData.jadeSlips && saveData.jadeSlips[jadeId]);
  const wearerId = getJadeWearer(jadeId);
  const curJadeId = (prog.jadeSlots && prog.jadeSlots[slotIdx]) || 'none';
  const isWearingHere = (curJadeId === jadeId);
  const matchNatal = (js.trigram === tpl.trigram);

  const actions = [{ label: '返回', cls: '' }];
  if (isWearingHere) {
    actions.push({ label: '卸下玉簡', cls: 'danger', onClick: () => { prog.jadeSlots[slotIdx] = 'none'; persistSave(); closeModal('equipDrawerModal'); renderCampScene(); } });
  } else if (owned && wearerId === uid) {
    actions.push({ label: '移至此槽位', cls: 'primary', onClick: () => equipJadeTo(uid, slotIdx, jadeId, uid) });
  } else if (owned && wearerId) {
    actions.push({ label: `從【${DATA_UNITS[wearerId].name}】轉移`, cls: 'gold', onClick: () => equipJadeTo(uid, slotIdx, jadeId, wearerId) });
  } else if (owned) {
    actions.push({ label: '鑲嵌此玉簡', cls: 'primary', onClick: () => equipJadeTo(uid, slotIdx, jadeId, null) });
  }

  showInkDialog({
    seal: TRIGRAM_LABELS[js.trigram],
    sealTone: matchNatal ? 'warn' : 'info',
    title: `【${TRIGRAM_LABELS[js.trigram]}卦玉簡】${js.name}`,
    bodyHtml: `
      <div class="detail-hero-row">
        <div class="detail-hero-icon" style="border-color:${matchNatal ? '#ecd29b' : '#6ea8a1'};">${getInkSvgIcon('slip', matchNatal ? '#ecd29b' : '#8ec9c2')}</div>
        <div>
          <div style="font-weight:900; color:#ecd29b;">${TRIGRAM_LABELS[js.trigram]}卦玉簡${matchNatal ? '・★本命契合' : ''}</div>
          <div style="font-size:0.72rem; color:#8ec9a4; margin-top:2px;">${owned ? (wearerId ? `目前配戴者：${DATA_UNITS[wearerId].name}` : '倉庫閒置中') : `尚未取得（${js.sourceLabel}）`}</div>
        </div>
      </div>
      <div style="margin-bottom:6px;"><strong>基礎詞條：</strong>${js.baseDesc}</div>
      <div style="padding:7px 9px; border-radius:5px; background:${matchNatal ? '#2b1e10' : '#121314'}; border:1px solid ${matchNatal ? '#d4af6a' : '#3a352c'}; color:${matchNatal ? '#ffe7b3' : '#9a9284'};">
        ${js.awakenDesc}
      </div>
      <div style="margin-top:6px; font-size:0.72rem; color:#8ec9c2;">天人合一重卦：當場地天時（上卦）與武將本命（下卦）相合或對沖時，觸發專屬六十四卦奇變。</div>`,
    actions
  });
}

function equipJadeTo(uid, slotIdx, jadeId, fromUid) {
  if (fromUid && saveData.roster[fromUid] && Array.isArray(saveData.roster[fromUid].jadeSlots)) {
    saveData.roster[fromUid].jadeSlots = saveData.roster[fromUid].jadeSlots.map(id => id === jadeId ? 'none' : id);
  }
  if (!Array.isArray(saveData.roster[uid].jadeSlots)) saveData.roster[uid].jadeSlots = ['none', 'none', 'none'];
  saveData.roster[uid].jadeSlots[slotIdx] = jadeId;
  AudioManager.play('guqin');
  persistSave();
  closeModal('equipDrawerModal');
  renderCampScene();
}

function upgradeJadeSlot(uid, slotIdx) {
  const p = saveData.roster[uid];
  if (!p || (p.wudaoPts || 0) <= 0) return;
  if (!Array.isArray(p.jadeSlotLvs)) p.jadeSlotLvs = [0, 0, 0];
  p.wudaoPts--;
  p.jadeSlotLvs[slotIdx] = (p.jadeSlotLvs[slotIdx] || 0) + 1;
  AudioManager.play('taiji');
  persistSave();
  renderCampScene();
}

function upgradeTalent(ring, tid) {
  const p = saveData.roster[campTalentCharId];
  if (ring === 'inner' && p.liuyiPts > 0) { p.liuyiPts--; p.inner[tid] = (p.inner[tid]||0) + 1; }
  AudioManager.play('guqin'); persistSave(); renderCampScene();
}
function giftSuxiu(bid) { if (saveData.items.suxiu <= 0) return; saveData.items.suxiu--; saveData.bonds[bid] = (saveData.bonds[bid]||1) + 1; AudioManager.play('guqin'); persistSave(); renderCampScene(); }

function openSaveModal() { document.getElementById('saveCodeArea').value = JSON.stringify(saveData); document.getElementById('saveModal').classList.add('show'); }
function copySaveCode() { const el = document.getElementById('saveCodeArea'); el.select(); document.execCommand('copy'); showInkDialog({ seal: '存', sealTone: 'info', title: '存檔碼已複製', bodyHtml: '已將目前進度存檔碼複製到剪貼簿，可妥善保存備份。', actions: [{ label: '好的', cls: 'primary' }] }); }
function importSaveCode() {
  try {
    const p = JSON.parse(document.getElementById('saveCodeArea').value.trim());
    if (!p.roster || !p.items) throw new Error();
    if (!p.equipInventory) p.equipInventory = { rooster_halberd: 0, bamboo_slip: 0, zhou_jade: 0, qian_zaodu: 0, lianshan: 0 };
    saveData = p; persistSave(); closeModal('saveModal'); switchScene('map'); showInkDialog({ seal: '載', sealTone: 'info', title: '存檔還原成功', bodyHtml: '已成功載入您的列國征程進度。', actions: [{ label: '繼續征程', cls: 'primary' }] });
  } catch (e) { showInkDialog({ seal: '誤', sealTone: 'warn', title: '存檔碼格式錯誤', bodyHtml: '無法解析您貼上的內容，請確認是否完整複製 JSON 存檔碼。', actions: [{ label: '重新檢查', cls: 'primary' }] }); }
}
function resetSaveData() {
  showInkDialog({
    seal: '慎',
    sealTone: 'warn',
    title: '確定重置新遊戲？',
    bodyHtml: '重置後將清除所有通關紀錄、已招募弟子、神兵裝備與軍資金，無法復原。',
    actions: [
      { label: '取消', cls: '' },
      { label: '確定重置', cls: 'danger', onClick: () => { saveData = createDefaultSave(); persistSave(); closeModal('saveModal'); switchScene('map'); } }
    ]
  });
}


// ============================================================================
// 七、 v1.8 天道之塔（20 層・四重境界・10 大零重複《論語》天命詞條）
// ============================================================================
const DATA_TOWER_AFFIXES = {
  blood_vigor:   { id: 'blood_vigor',   name: '血氣方剛', short: '全場移+2、攻+20%、防-25%', desc: '〈季氏〉戒之在鬥：全場所有單位移動力 +2、攻擊 +20%，但防禦 -25%，進入高速互秒局！' },
  no_impose:     { id: 'no_impose',     name: '己所不欲', short: '全場雙向反擊傷提升至130%', desc: '〈衛靈公〉勿施於人：全場敵我雙向反擊傷害提升至 130%，貼臉普攻前務必先看反擊預覽！' },
  no_haste:      { id: 'no_haste',      name: '欲速不達', short: '未移出招+1戰意；移>2格攻-15%', desc: '〈子路〉無欲速：我方本回合未移動直接出招額外 +1 階戰意；若移動超過 2 格則本回合攻擊 -15%。' },
  not_alone:     { id: 'not_alone',     name: '德不孤，必有鄰', short: '敵陣亡時周圍2格敵回血20%＋攻防↑', desc: '〈里仁〉敵軍陣亡時，周圍 2 格存活敵軍立即回復 20% 生命並獲得攻防 +20%（1回合），適合控血一波清場！' },
  hollow_fierce: { id: 'hollow_fierce', name: '色厲內荏', short: '每回合開始敵軍全體+30護盾', desc: '〈陽貨〉每回合開始時所有敵軍獲得 30 點護盾，考驗真實傷害、太極合擊與泰山婦人吞盾！' },
  stoic_wood:    { id: 'stoic_wood',    name: '剛毅木訥', short: '敵免暈眠，但破防/易傷效果翻倍', desc: '〈子路〉敵軍免疫暈眩與睡眠，但承受的「破防」（-60%防）與「易傷」（+70%傷）效果翻倍！' },
  no_full_belly: { id: 'no_full_belly', name: '食無求飽', short: '禁回復道具，每回合我方損8%血', desc: '〈學而〉禁用所有回復道具，且每回合開始我方全體損失 8% 最大生命，考驗顏回、顏徵在與切兌卦續航！' },
  harmony_diff:  { id: 'harmony_diff',  name: '和而不同', short: '太極合擊額外+45真傷', desc: '〈子路〉觸發「陽↔陰」太極合擊時，額外追加 +45 點無視防禦真實傷害！' },
  inner_trouble: { id: 'inner_trouble', name: '禍起蕭牆', short: '敵攻擊命中50%附內傷或破防', desc: '〈季氏〉敵軍每次攻擊命中時，50% 機率附加內傷或破防（2回合），正是冉伯牛與孔子淨化的主場！' },
  time_flows:    { id: 'time_flows',    name: '逝者如斯', short: '八純卦改為每1回合強制輪轉', desc: '〈子罕〉天時流速翻倍，八純卦每 1 回合就強制輪轉一次，考驗臨場應變與【韋編三絕】！' }
};

const TOWER_REALMS = [
  { idx: 0, name: '而立境', range: [1, 5],   msFloor: 5,  msLabel: '5F 全軍+2六藝點' },
  { idx: 1, name: '不惑境', range: [6, 10],  msFloor: 10, msLabel: '10F 春秋筆・真' },
  { idx: 2, name: '知命境', range: [11, 15], msFloor: 15, msLabel: '15F 杏壇古琴・真' },
  { idx: 3, name: '從心境', range: [16, 20], msFloor: 20, msLabel: '20F 太初獲麟神劍' }
];

const DATA_TOWER_FLOORS = [
  // ---- 第一重：而立境 1-5F (單詞條，奇數層快節奏殘局 / 偶數與5F大軍) ----
  { floor: 1, realm: '而立境', name: '初試啼聲・疾風殘局', scale: 2.85, hex: 'zhen', affixes: ['blood_vigor'], dutyUnits: ['p_lu', 'p_zhonggong', 'p_min'],
    obstacles: [[3,3],[3,5],[5,3],[5,5]], playerSlots: [[7,4],[7,3],[7,5],[8,4],[8,3],[8,5]],
    enemies: [{ tpl:'elite', name:'天道先鋒', r:1, c:4, eliteSkill:'crush' }, { tpl:'cavalry', name:'疾風玄騎甲', r:2, c:1 }, { tpl:'cavalry', name:'疾風玄騎乙', r:2, c:7 }, { tpl:'archer', name:'天道箭衛', r:0, c:4 }] },
  { floor: 2, realm: '而立境', name: '厚甲偽勢・破盾之戰', scale: 2.92, hex: 'gen', affixes: ['hollow_fierce'], dutyUnits: ['p_taishan', 'p_zixia', 'p_gong'],
    obstacles: [[2,2],[2,6],[6,2],[6,6]], playerSlots: [[7,4],[7,3],[7,5],[8,4],[8,3],[8,5]],
    enemies: [{ tpl:'elite', name:'金甲守門將', r:1, c:4, eliteSkill:'rally' }, { tpl:'soldier', name:'玄盾衛甲', r:2, c:3 }, { tpl:'soldier', name:'玄盾衛乙', r:2, c:5 }, { tpl:'strategist', name:'天道策士', r:0, c:4 }, { tpl:'archer', name:'塔樓弩手甲', r:1, c:1 }, { tpl:'archer', name:'塔樓弩手乙', r:1, c:7 }] },
  { floor: 3, realm: '而立境', name: '靜如山嶽・陣地殘局', scale: 2.98, hex: 'kun', affixes: ['no_haste'], dutyUnits: ['p_zhonggong', 'p_ranyou', 'p_zixia'],
    obstacles: [[2,4],[4,2],[4,6],[6,4]], playerSlots: [[6,4],[6,3],[6,5],[7,4],[7,3],[7,5]],
    enemies: [{ tpl:'elite', name:'鎮嶽都尉', r:1, c:4, eliteSkill:'crush' }, { tpl:'soldier', name:'重盾鐵衛', r:2, c:3 }, { tpl:'strategist', name:'軍陣策士', r:0, c:5 }, { tpl:'archer', name:'高台長弓', r:1, c:7 }] },
  { floor: 4, realm: '而立境', name: '群策互援・圍殲試煉', scale: 3.04, hex: 'dui', affixes: ['not_alone'], dutyUnits: ['p_ziyou', 'p_wo', 'p_nanzi'],
    obstacles: [[3,2],[3,6],[5,2],[5,6]], playerSlots: [[7,4],[7,3],[7,5],[8,4],[8,3],[8,5]],
    enemies: [{ tpl:'elite', name:'同袍校尉', r:1, c:4, eliteSkill:'rally' }, { tpl:'soldier', name:'互援甲士甲', r:2, c:2 }, { tpl:'soldier', name:'互援甲士乙', r:2, c:6 }, { tpl:'cavalry', name:'援軍輕騎', r:1, c:1 }, { tpl:'strategist', name:'隨軍醫官', r:0, c:3 }, { tpl:'archer', name:'聯防弓手甲', r:0, c:5 }, { tpl:'archer', name:'聯防弓手乙', r:1, c:7 }] },
  { floor: 5, realm: '而立境', name: '而立守關・鏡鋒反制', scale: 3.10, hex: 'qian', affixes: ['no_impose'], dutyUnits: ['p_agu', 'p_lu', 'p_hui'], milestone: true,
    obstacles: [[2,3],[2,5],[5,2],[5,6]], playerSlots: [[7,4],[7,3],[7,5],[8,4],[8,3],[8,5]],
    enemies: [{ tpl:'boss', name:'而立守關・劍魂', r:0, c:4 }, { tpl:'elite', name:'反擊護法', r:2, c:4, eliteSkill:'crush' }, { tpl:'soldier', name:'重甲禁衛甲', r:1, c:2 }, { tpl:'soldier', name:'重甲禁衛乙', r:1, c:6 }, { tpl:'strategist', name:'劍魂祝史', r:0, c:2 }, { tpl:'archer', name:'天道神射甲', r:1, c:0 }, { tpl:'archer', name:'天道神射乙', r:1, c:8 }] },

  // ---- 第二重：不惑境 6-10F (雙詞條＋雙策士) ----
  { floor: 6, realm: '不惑境', name: '蕭牆毒陣・淨化考驗', scale: 3.20, hex: 'kan', affixes: ['inner_trouble', 'hollow_fierce'], dutyUnits: ['p_boniu', 'p_kong', 'p_taishan'],
    obstacles: [[2,2],[2,6],[6,2],[6,6]], playerSlots: [[7,4],[7,3],[7,5],[8,4],[8,3],[8,5]],
    enemies: [{ tpl:'elite', name:'毒策統領', r:1, c:4, eliteSkill:'rally' }, { tpl:'soldier', name:'劇毒盾兵甲', r:2, c:3 }, { tpl:'soldier', name:'劇毒盾兵乙', r:2, c:5 }, { tpl:'strategist', name:'蠱毒策士甲', r:0, c:3 }, { tpl:'strategist', name:'蠱毒策士乙', r:0, c:5 }, { tpl:'archer', name:'毒矢弓手', r:1, c:7 }] },
  { floor: 7, realm: '不惑境', name: '剛毅鐵壁・破防殘局', scale: 3.28, hex: 'gen', affixes: ['no_haste', 'stoic_wood'], dutyUnits: ['p_zixia', 'p_nanzi', 'p_zhonggong'],
    obstacles: [[3,1],[3,4],[3,7],[5,4]], playerSlots: [[7,4],[7,3],[7,5],[8,4],[8,3],[8,5]],
    enemies: [{ tpl:'elite', name:'鐵壁將軍甲', r:1, c:3, eliteSkill:'crush' }, { tpl:'elite', name:'鐵壁將軍乙', r:1, c:5, eliteSkill:'rally' }, { tpl:'strategist', name:'鐵壁軍師', r:0, c:4 }, { tpl:'cavalry', name:'破陣玄騎', r:2, c:1 }] },
  { floor: 8, realm: '不惑境', name: '陰陽相濟・連攜試煉', scale: 3.36, hex: 'dui', affixes: ['harmony_diff', 'not_alone'], dutyUnits: ['p_kong', 'p_hui', 'p_gong'],
    obstacles: [[2,3],[2,5],[5,3],[5,5]], playerSlots: [[7,4],[7,3],[7,5],[8,4],[8,3],[8,5]],
    enemies: [{ tpl:'elite', name:'太極考官', r:1, c:4, eliteSkill:'rally' }, { tpl:'cavalry', name:'連攜輕騎甲', r:2, c:1 }, { tpl:'cavalry', name:'連攜輕騎乙', r:2, c:7 }, { tpl:'soldier', name:'護法盾兵甲', r:2, c:3 }, { tpl:'soldier', name:'護法盾兵乙', r:2, c:5 }, { tpl:'strategist', name:'陰陽策士甲', r:0, c:2 }, { tpl:'strategist', name:'陰陽策士乙', r:0, c:6 }] },
  { floor: 9, realm: '不惑境', name: '絕食狂瀾・高壓殘局', scale: 3.45, hex: 'li', affixes: ['no_full_belly', 'blood_vigor'], dutyUnits: ['p_yanzhengzai', 'p_hui', 'p_min'],
    obstacles: [[2,2],[2,6],[6,2],[6,6]], playerSlots: [[4,4],[4,3],[4,5],[5,4],[5,3],[5,5]],
    enemies: [{ tpl:'elite', name:'狂瀾猛將', r:0, c:4, eliteSkill:'crush' }, { tpl:'cavalry', name:'奪命輕騎甲', r:1, c:0 }, { tpl:'cavalry', name:'奪命輕騎乙', r:1, c:8 }, { tpl:'strategist', name:'燃血策士', r:8, c:4 }] },
  { floor: 10, realm: '不惑境', name: '不惑守關・春秋筆試', scale: 3.55, hex: 'qian', affixes: ['inner_trouble', 'no_impose'], dutyUnits: ['p_boniu', 'p_agu', 'p_zixia'], milestone: true,
    obstacles: [[2,2],[2,6],[5,2],[5,6]], playerSlots: [[7,4],[7,3],[7,5],[8,4],[8,3],[8,5]],
    enemies: [{ tpl:'boss', name:'不惑守關・史官魂', r:0, c:4 }, { tpl:'elite', name:'執法校尉', r:2, c:4, eliteSkill:'rally' }, { tpl:'cavalry', name:'史筆輕騎甲', r:1, c:1 }, { tpl:'cavalry', name:'史筆輕騎乙', r:1, c:7 }, { tpl:'strategist', name:'褒貶策士甲', r:0, c:2 }, { tpl:'strategist', name:'褒貶策士乙', r:0, c:6 }, { tpl:'archer', name:'春秋弩手', r:2, c:0 }] },

  // ---- 第三重：知命境 11-15F (引入【逝者如斯】＋ 15F 孔門鏡像戰) ----
  { floor: 11, realm: '知命境', name: '川流不息・瞬息殘局', scale: 3.70, hex: 'zhen', affixes: ['time_flows', 'blood_vigor'], dutyUnits: ['p_ranyou', 'p_ziyou', 'p_lu'],
    obstacles: [[3,3],[3,5],[5,3],[5,5]], playerSlots: [[7,4],[7,3],[7,5],[8,4],[8,3],[8,5]],
    enemies: [{ tpl:'elite', name:'逐日都尉', r:1, c:4, eliteSkill:'crush' }, { tpl:'cavalry', name:'流光玄騎甲', r:2, c:0 }, { tpl:'cavalry', name:'流光玄騎乙', r:2, c:8 }, { tpl:'archer', name:'追風神射', r:0, c:4 }] },
  { floor: 12, realm: '知命境', name: '饑寒堅盾・續航大戰', scale: 3.80, hex: 'kan', affixes: ['no_full_belly', 'hollow_fierce'], dutyUnits: ['p_yanzhengzai', 'p_taishan', 'p_hui'],
    obstacles: [[2,2],[2,6],[4,4],[6,2],[6,6]], playerSlots: [[7,4],[7,3],[7,5],[8,4],[8,3],[8,5]],
    enemies: [{ tpl:'elite', name:'玄冰統帥', r:1, c:4, eliteSkill:'rally' }, { tpl:'soldier', name:'堅壁重甲甲', r:2, c:3 }, { tpl:'soldier', name:'堅壁重甲乙', r:2, c:5 }, { tpl:'strategist', name:'寒水策士甲', r:0, c:3 }, { tpl:'strategist', name:'寒水策士乙', r:0, c:5 }, { tpl:'archer', name:'冰矢弓手甲', r:1, c:1 }, { tpl:'archer', name:'冰矢弓手乙', r:1, c:7 }] },
  { floor: 13, realm: '知命境', name: '木訥太極・破甲殘局', scale: 3.90, hex: 'dui', affixes: ['harmony_diff', 'stoic_wood'], dutyUnits: ['p_kong', 'p_nanzi', 'p_zixia'],
    obstacles: [[2,4],[4,2],[4,6],[6,4]], playerSlots: [[7,4],[7,3],[7,5],[8,4],[8,3],[8,5]],
    enemies: [{ tpl:'elite', name:'金剛羅漢甲', r:1, c:3, eliteSkill:'crush' }, { tpl:'elite', name:'金剛羅漢乙', r:1, c:5, eliteSkill:'rally' }, { tpl:'soldier', name:'不動鐵衛', r:2, c:4 }, { tpl:'strategist', name:'破妄軍師', r:0, c:4 }] },
  { floor: 14, realm: '知命境', name: '易變連營・天象迷陣', scale: 4.00, hex: 'xun', affixes: ['time_flows', 'not_alone'], dutyUnits: ['p_wo', 'p_gong', 'p_min'],
    obstacles: [[2,2],[2,6],[5,2],[5,6]], playerSlots: [[7,4],[7,3],[7,5],[8,4],[8,3],[8,5]],
    enemies: [{ tpl:'elite', name:'八卦都督', r:1, c:4, eliteSkill:'rally' }, { tpl:'cavalry', name:'巽風輕騎甲', r:2, c:1 }, { tpl:'cavalry', name:'巽風輕騎乙', r:2, c:7 }, { tpl:'soldier', name:'乾坤盾兵甲', r:2, c:3 }, { tpl:'soldier', name:'乾坤盾兵乙', r:2, c:5 }, { tpl:'strategist', name:'奇門策士', r:0, c:4 }, { tpl:'archer', name:'流矢弩手', r:0, c:2 }] },
  { floor: 15, realm: '知命境', name: '孔門心魔鏡像戰', scale: 4.10, hex: 'qian', affixes: ['time_flows', 'inner_trouble'], dutyUnits: ['p_kong', 'p_lu', 'p_hui'], milestone: true,
    obstacles: [[2,2],[2,6],[5,2],[5,6]], playerSlots: [[7,4],[7,3],[7,5],[8,4],[8,3],[8,5]],
    enemies: [
      { tpl:'boss',       name:'幻影·孔子', r:0, c:4, mirrorTpl:'p_kong' },
      { tpl:'elite',      name:'幻影·子路', r:2, c:3, eliteSkill:'crush', mirrorTpl:'p_lu' },
      { tpl:'elite',      name:'幻影·仲弓', r:2, c:5, eliteSkill:'rally', mirrorTpl:'p_zhonggong' },
      { tpl:'strategist', name:'幻影·顏回', r:1, c:4, mirrorTpl:'p_hui' },
      { tpl:'archer',     name:'幻影·子夏', r:0, c:1, mirrorTpl:'p_zixia' },
      { tpl:'cavalry',    name:'幻影·南子', r:1, c:7, mirrorTpl:'p_nanzi' }
    ] },

  // ---- 第四重：從心境 16-20F (終極高壓試煉) ----
  { floor: 16, realm: '從心境', name: '合擊破壁・太極神陣', scale: 4.30, hex: 'dui', affixes: ['harmony_diff', 'hollow_fierce'], dutyUnits: ['p_taishan', 'p_kong', 'p_ziyou'],
    obstacles: [[2,3],[2,5],[5,3],[5,5]], playerSlots: [[7,4],[7,3],[7,5],[8,4],[8,3],[8,5]],
    enemies: [{ tpl:'elite', name:'從心將軍甲', r:1, c:3, eliteSkill:'rally' }, { tpl:'elite', name:'從心將軍乙', r:1, c:5, eliteSkill:'crush' }, { tpl:'soldier', name:'天道盾兵甲', r:2, c:2 }, { tpl:'soldier', name:'天道盾兵乙', r:2, c:6 }, { tpl:'strategist', name:'天道策士甲', r:0, c:3 }, { tpl:'strategist', name:'天道策士乙', r:0, c:5 }, { tpl:'archer', name:'天道弓手', r:1, c:0 }] },
  { floor: 17, realm: '從心境', name: '浴血還擊・絕境殘局', scale: 4.45, hex: 'li', affixes: ['no_full_belly', 'no_impose'], dutyUnits: ['p_yanzhengzai', 'p_agu', 'p_lu'],
    obstacles: [[3,2],[3,6],[5,2],[5,6]], playerSlots: [[7,4],[7,3],[7,5],[8,4],[8,3],[8,5]],
    enemies: [{ tpl:'boss', name:'絕境劍魔', r:0, c:4 }, { tpl:'elite', name:'反傷血將', r:2, c:4, eliteSkill:'crush' }, { tpl:'cavalry', name:'嗜血玄騎甲', r:1, c:1 }, { tpl:'cavalry', name:'嗜血玄騎乙', r:1, c:7 }] },
  { floor: 18, realm: '從心境', name: '萬化不動・剛毅天時', scale: 4.60, hex: 'gen', affixes: ['time_flows', 'stoic_wood'], dutyUnits: ['p_zixia', 'p_nanzi', 'p_boniu'],
    obstacles: [[2,2],[2,6],[4,4],[6,2],[6,6]], playerSlots: [[7,4],[7,3],[7,5],[8,4],[8,3],[8,5]],
    enemies: [{ tpl:'elite', name:'不動明王甲', r:1, c:2, eliteSkill:'crush' }, { tpl:'elite', name:'不動明王乙', r:1, c:6, eliteSkill:'rally' }, { tpl:'soldier', name:'玄鐵重衛甲', r:2, c:3 }, { tpl:'soldier', name:'玄鐵重衛乙', r:2, c:5 }, { tpl:'strategist', name:'天時策士甲', r:0, c:3 }, { tpl:'strategist', name:'天時策士乙', r:0, c:5 }, { tpl:'archer', name:'破空神射', r:0, c:7 }] },
  { floor: 19, realm: '從心境', name: '天門前哨・血戰連營', scale: 4.80, hex: 'zhen', affixes: ['blood_vigor', 'not_alone'], dutyUnits: ['p_zhonggong', 'p_min', 'p_ranyou'],
    obstacles: [[2,3],[2,5],[6,3],[6,5]], playerSlots: [[7,4],[7,3],[7,5],[8,4],[8,3],[8,5]],
    enemies: [{ tpl:'elite', name:'天門左將', r:1, c:2, eliteSkill:'rally' }, { tpl:'elite', name:'天門右將', r:1, c:6, eliteSkill:'crush' }, { tpl:'cavalry', name:'雷霆玄騎甲', r:2, c:0 }, { tpl:'cavalry', name:'雷霆玄騎乙', r:2, c:8 }, { tpl:'strategist', name:'天門軍師甲', r:0, c:3 }, { tpl:'strategist', name:'天門軍師乙', r:0, c:5 }, { tpl:'archer', name:'天門神射甲', r:1, c:4 }, { tpl:'soldier', name:'天門鐵衛', r:2, c:4 }] },
  { floor: 20, realm: '從心境', name: '天道終極試煉・萬世師表', scale: 5.00, hex: 'qian', affixes: ['time_flows', 'hollow_fierce'], dutyUnits: ['p_kong', 'p_yanzhengzai', 'p_hui'], milestone: true,
    obstacles: [[2,2],[2,6],[5,2],[5,6]], playerSlots: [[7,4],[7,3],[7,5],[8,4],[8,3],[8,5]],
    enemies: [
      { tpl:'boss',       name:'天道化身',   r:0, c:3 },
      { tpl:'boss',       name:'萬世心魔',   r:0, c:5 },
      { tpl:'elite',      name:'天道執法將', r:2, c:4, eliteSkill:'rally' },
      { tpl:'cavalry',    name:'劫火玄騎甲', r:1, c:1 },
      { tpl:'cavalry',    name:'劫火玄騎乙', r:1, c:7 },
      { tpl:'strategist', name:'天機策士甲', r:1, c:3 },
      { tpl:'strategist', name:'天機策士乙', r:1, c:5 },
      { tpl:'archer',     name:'天罰神射',   r:3, c:0 }
    ] }
];

let selectedTowerRealm = 0;

function isTowerUnlocked() {
  return Boolean(saveData.clearedStages && saveData.clearedStages.includes('taishan_huolin'));
}

function makeFloorRng(seed) {
  let s = (seed * 2654435761) >>> 0;
  return () => {
    s = (s + 0x6D2B79F5) >>> 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function pickUniqueFrom(arr, count, rng) {
  const pool = [...arr];
  const res = [];
  while (res.length < count && pool.length > 0) {
    const idx = Math.floor(rng() * pool.length);
    res.push(pool.splice(idx, 1)[0]);
  }
  return res;
}

const ENDLESS_OBSTACLE_PRESETS = [
  [[2,2],[2,6],[5,2],[5,6]],
  [[2,3],[2,5],[5,3],[5,5]],
  [[3,2],[3,6],[6,2],[6,6]],
  [[2,4],[4,2],[4,6],[6,4]],
  [[2,2],[2,6],[4,4],[6,2],[6,6]]
];
const ENDLESS_TITLES = [
  '無盡劫火・破陣試煉',
  '太初問道・心魔連營',
  '深淵鏡像・群雄圍殺',
  '天道無涯・絕學對轟',
  '萬世歸一・深淵王座'
];
const ENDLESS_MIRROR_POOL = [
  { tpl: 'elite',      mirrorTpl: 'p_lu',        name: '深淵幻影・子路',   eliteSkill: 'crush' },
  { tpl: 'elite',      mirrorTpl: 'p_zhonggong', name: '深淵幻影・仲弓',   eliteSkill: 'rally' },
  { tpl: 'cavalry',    mirrorTpl: 'p_nanzi',     name: '深淵幻影・南子' },
  { tpl: 'archer',     mirrorTpl: 'p_zixia',     name: '深淵幻影・子夏' },
  { tpl: 'strategist', mirrorTpl: 'p_hui',       name: '深淵幻影・顏回' },
  { tpl: 'cavalry',    mirrorTpl: 'p_agu',       name: '深淵幻影・阿谷' }
];

function generateEndlessFloor(floorNum) {
  const rng = makeFloorRng(floorNum * 997 + 131);
  const over = floorNum - 20;
  const isBossTier = (floorNum % 5 === 0);
  const scale = Number((5.0 + over * 0.24 + (isBossTier ? 0.16 : 0)).toFixed(2));
  const affixCount = (floorNum >= 25 || isBossTier) ? 3 : 2;
  const affixes = pickUniqueFrom(Object.keys(DATA_TOWER_AFFIXES), affixCount, rng);
  const hexObj = DATA_HEXAGRAMS[Math.floor(rng() * DATA_HEXAGRAMS.length)];
  const dutyUnits = pickUniqueFrom(ALL_PLAYER_IDS, 3, rng);
  const obstacles = ENDLESS_OBSTACLE_PRESETS[Math.floor(rng() * ENDLESS_OBSTACLE_PRESETS.length)];
  const playerSlots = [[7,4],[7,3],[7,5],[8,4],[8,3],[8,5]];

  const enemies = [];
  if (isBossTier) {
    enemies.push({ tpl: 'boss', name: `${floorNum}F・太初天魔`, r: 0, c: 3 });
    enemies.push({ tpl: 'boss', name: `${floorNum}F・幻影孔子`, r: 0, c: 5, mirrorTpl: 'p_kong' });
    enemies.push({ tpl: 'elite', name: `${floorNum}F・深淵左將`, r: 2, c: 2, eliteSkill: 'crush' });
    enemies.push({ tpl: 'elite', name: `${floorNum}F・深淵右將`, r: 2, c: 6, eliteSkill: 'rally' });
    enemies.push({ tpl: 'strategist', name: `${floorNum}F・天機秘策甲`, r: 1, c: 3 });
    enemies.push({ tpl: 'strategist', name: `${floorNum}F・天機秘策乙`, r: 1, c: 5 });
    enemies.push({ tpl: 'cavalry', name: `${floorNum}F・劫火玄騎甲`, r: 1, c: 0 });
    enemies.push({ tpl: 'cavalry', name: `${floorNum}F・劫火玄騎乙`, r: 1, c: 8 });
  } else {
    const useMirror = rng() < 0.55;
    enemies.push({ tpl: 'boss', name: `${floorNum}F・深淵魔尊`, r: 0, c: 4 });
    if (useMirror) {
      const m1 = ENDLESS_MIRROR_POOL[Math.floor(rng() * 2)];
      const m2 = ENDLESS_MIRROR_POOL[2 + Math.floor(rng() * 4)];
      enemies.push({ ...m1, r: 2, c: 3 });
      enemies.push({ tpl: 'elite', name: `${floorNum}F・無盡校尉`, r: 2, c: 5, eliteSkill: rng() < 0.5 ? 'rally' : 'crush' });
      enemies.push({ ...m2, r: 1, c: 1 });
    } else {
      enemies.push({ tpl: 'elite', name: `${floorNum}F・無盡破陣將`, r: 2, c: 3, eliteSkill: 'crush' });
      enemies.push({ tpl: 'elite', name: `${floorNum}F・無盡督戰將`, r: 2, c: 5, eliteSkill: 'rally' });
      enemies.push({ tpl: 'cavalry', name: `${floorNum}F・深淵突騎甲`, r: 1, c: 1 });
    }
    enemies.push({ tpl: 'cavalry', name: `${floorNum}F・深淵突騎乙`, r: 1, c: 7 });
    enemies.push({ tpl: 'strategist', name: `${floorNum}F・深淵策士甲`, r: 0, c: 2 });
    enemies.push({ tpl: 'strategist', name: `${floorNum}F・深淵策士乙`, r: 0, c: 6 });
    enemies.push({ tpl: 'archer', name: `${floorNum}F・深淵神射`, r: 1, c: 4 });
  }

  const title = isBossTier
    ? ENDLESS_TITLES[4]
    : ENDLESS_TITLES[(floorNum - 21) % 4];

  return {
    floor: floorNum,
    realm: '無盡深淵',
    isEndless: true,
    isBossTier,
    name: title,
    scale,
    hex: hexObj.id,
    affixes,
    dutyUnits,
    obstacles,
    playerSlots,
    enemies
  };
}

function getTowerFloorDef(floorNum) {
  if (floorNum <= 20) return DATA_TOWER_FLOORS.find(f => f.floor === floorNum) || null;
  return generateEndlessFloor(floorNum);
}

function openTowerEntry() {
  if (!isTowerUnlocked()) {
    showInkDialog({
      seal: '封',
      sealTone: 'warn',
      title: '天道之塔尚未解鎖',
      bodyHtml: '需先通關主線第 10 關<strong>【泰山・獲麟絕筆】</strong>，方能踏入二十重天道試煉！',
      actions: [{ label: '繼續征程', cls: 'primary' }]
    });
    return;
  }
  const maxC = saveData.tower?.maxCleared || 0;
  selectedTowerRealm = maxC >= 20 ? 4 : Math.min(3, Math.floor(maxC / 5));
  switchScene('tower');
}

function switchTowerRealm(idx) {
  selectedTowerRealm = idx;
  renderTowerScene();
}

function getTowerReinforcementWaves(floorNum) {
  if (floorNum >= 21) {
    const w1 = [
      { tpl: 'soldier',    name: `${floorNum}F・深淵重盾`, r: 3, c: 2 },
      { tpl: 'archer',     name: `${floorNum}F・深淵戒弓`, r: 1, c: 8, instantOverwatch: true },
      { tpl: 'strategist', name: `${floorNum}F・深淵秘策`, r: 2, c: 0 }
    ];
    const w2 = [
      { tpl: 'elite',      name: `${floorNum}F・深淵伏將`, r: 0, c: 4, eliteSkill: 'crush' },
      { tpl: 'cavalry',    name: `${floorNum}F・深淵伏騎甲`, r: 4, c: 0 },
      { tpl: 'cavalry',    name: `${floorNum}F・深淵伏騎乙`, r: 4, c: 8 },
      { tpl: 'archer',     name: `${floorNum}F・深淵神射`, r: 0, c: 1, instantOverwatch: true }
    ];
    if (floorNum % 5 === 0) {
      const w3 = [
        { tpl: 'elite',      name: `${floorNum}F・深淵督將`, r: 0, c: 3, eliteSkill: 'rally' },
        { tpl: 'soldier',    name: `${floorNum}F・王座鐵盾`, r: 2, c: 5 },
        { tpl: 'strategist', name: `${floorNum}F・王座暗策`, r: 1, c: 7 },
        { tpl: 'cavalry',    name: `${floorNum}F・王座玄騎`, r: 5, c: 0 }
      ];
      return [w1, w2, w3];
    }
    return [w1, w2];
  }
  if (floorNum >= 16) {
    const w1 = [
      { tpl: 'soldier',    name: `${floorNum}F・天道重盾`, r: 3, c: 2 },
      { tpl: 'archer',     name: `${floorNum}F・天道戒弓`, r: 1, c: 8, instantOverwatch: true },
      { tpl: 'strategist', name: `${floorNum}F・天道秘策`, r: 2, c: 0 }
    ];
    const w2 = [
      { tpl: 'elite',      name: `${floorNum}F・天道伏將`, r: 0, c: 4, eliteSkill: 'crush' },
      { tpl: 'cavalry',    name: `${floorNum}F・天道伏騎`, r: 4, c: 0 },
      { tpl: 'archer',     name: `${floorNum}F・天道伏弩`, r: 4, c: 8, instantOverwatch: true }
    ];
    if (floorNum === 20) {
      const w3 = [
        { tpl: 'elite',      name: '20F・天門督將', r: 0, c: 4, eliteSkill: 'rally' },
        { tpl: 'soldier',    name: '20F・天門重盾', r: 2, c: 3 },
        { tpl: 'strategist', name: '20F・天門秘策', r: 1, c: 6 }
      ];
      return [w1, w2, w3];
    }
    return [w1, w2];
  }
  if (floorNum >= 11) {
    return [
      [
        { tpl: 'soldier',    name: `${floorNum}F・天道重盾`, r: 3, c: 1 },
        { tpl: 'archer',     name: `${floorNum}F・天道戒弓`, r: 1, c: 8, instantOverwatch: true },
        { tpl: 'strategist', name: `${floorNum}F・天道秘策`, r: 3, c: 8 }
      ],
      [
        { tpl: 'elite',      name: `${floorNum}F・天道伏將`, r: 0, c: 4, eliteSkill: 'crush' },
        { tpl: 'cavalry',    name: `${floorNum}F・天道伏騎`, r: 4, c: 0 },
        { tpl: 'strategist', name: `${floorNum}F・天道暗策`, r: 4, c: 8 }
      ]
    ];
  }
  if (floorNum >= 6) {
    return [[
      { tpl: 'soldier',    name: `${floorNum}F・天道盾伏`, r: 3, c: 2 },
      { tpl: 'cavalry',    name: `${floorNum}F・天道伏騎`, r: 3, c: 0 },
      { tpl: 'strategist', name: `${floorNum}F・天道秘策`, r: 3, c: 8 }
    ]];
  }
  return [[
    { tpl: 'cavalry', name: `${floorNum}F・天道伏騎`, r: 3, c: 0 },
    { tpl: 'archer',  name: `${floorNum}F・天道伏弓`, r: 2, c: 8, instantOverwatch: true }
  ]];
}

function buildTowerStageObj(fl) {
  const reinforcementWaves = getTowerReinforcementWaves(fl.floor);
  return {
    id: `tower_${fl.floor}`,
    isTowerFloor: true,
    isEndless: Boolean(fl.isEndless),
    floor: fl.floor,
    milestone: Boolean(fl.milestone),
    cityLabel: fl.isEndless ? `無盡深淵・${fl.floor}F` : `天道塔・${fl.floor}F`,
    region: `天道之塔・${fl.realm}`,
    name: `第 ${fl.floor} 層・${fl.name}`,
    enemyScale: fl.scale,
    startHex: fl.hex,
    victoryType: 'annihilate',
    rewardGold: 600 + fl.floor * 90,
    rewardExp: 180 + fl.floor * 25,
    obstacles: fl.obstacles,
    modifiers: { lockHexagram: null, starvationPct: 0, banNormalHeal: false },
    affixes: fl.affixes,
    dutyUnits: fl.dutyUnits,
    playerSlots: fl.playerSlots,
    enemySpawns: fl.enemies,
    reinforcementWaves
  };
}

function startTowerFloor(floorNum) {
  const fl = getTowerFloorDef(floorNum);
  if (!fl) return;
  const maxC = saveData.tower?.maxCleared || 0;
  if (floorNum > maxC + 1) {
    showInkDialog({ seal: '鎖', sealTone: 'warn', title: '尚未解鎖此層', bodyHtml: `請先突破<strong>第 ${maxC + 1} 層</strong>後再往上挑戰。`, actions: [{ label: '知道了', cls: 'primary' }] });
    return;
  }
  if (floorNum === 15) {
    openPvpSetupModal('tower15');
    return;
  }
  launchStage(buildTowerStageObj(fl));
}

function startNextTowerFloor() {
  if (!activeStage || !activeStage.isTowerFloor) return;
  startTowerFloor(activeStage.floor + 1);
}

function showTowerAffixDialog() {
  if (!activeStage || !activeStage.isTowerFloor) return;
  const affHtml = (activeStage.affixes || []).map(aid => {
    const a = DATA_TOWER_AFFIXES[aid];
    return a ? `<div class="affix-chip" style="margin-bottom:5px;"><strong>【${a.name}】</strong>${a.desc}</div>` : '';
  }).join('');
  const dutyNames = (activeStage.dutyUnits || []).map(id => DATA_UNITS[id]?.name || id).join('、');
  showInkDialog({
    seal: '命',
    sealTone: 'info',
    title: `天道之塔・第 ${activeStage.floor} 層天命`,
    bodyHtml: `
      ${affHtml}
      <div style="margin-top:8px; padding:7px 9px; background:#121d1c; border:1px solid #3f756e; border-radius:5px; font-size:0.75rem; color:#cdeae6;">
        <strong>✨ 本層值日生加護：</strong>${dutyNames}<br>
        <span style="color:#9a9284;">上述弟子本層出戰享全屬性 +25%、開局 2 階戰意（專武直接開鋒）！</span>
      </div>`,
    actions: [{ label: '明白了', cls: 'primary' }]
  });
}

function renderTowerScene() {
  const maxC = saveData.tower?.maxCleared || 0;
  const claimed = saveData.tower?.claimedMilestones || [];
  document.getElementById('towerProgressText').textContent = maxC > 20
    ? `歷史最高紀錄：無盡第 ${maxC} 層｜👑【萬世師表】`
    : `目前最高突破：${maxC} / 20 層${saveData.tower?.titleUnlocked ? '｜👑【萬世師表】無盡深淵已開啟' : ''}`;

  const msRow = document.getElementById('towerMilestoneRow');
  msRow.innerHTML = TOWER_REALMS.map(r => {
    const done = claimed.includes(r.msFloor) || maxC >= r.msFloor;
    return `<div class="tower-ms-pill ${done ? 'done' : ''}">${done ? '✅ ' : '🎁 '}${r.msLabel}</div>`;
  }).join('');

  for (let idx = 0; idx <= 4; idx++) {
    const b = document.getElementById('towerRealm_' + idx);
    if (b) b.classList.toggle('active', idx === selectedTowerRealm);
  }

  const list = document.getElementById('towerFloorList');
  list.innerHTML = '';

  let floors = [];
  if (selectedTowerRealm === 4) {
    if (maxC < 20) {
      list.innerHTML = `
        <div class="tower-endless-hero">
          <div style="font-family:var(--font-serif); font-size:0.98rem; font-weight:900; color:#e2b8ff;">🔒 無盡天道・21F+ 深淵尚未解鎖</div>
          <div style="font-size:0.76rem; color:#d6cebf; line-height:1.6;">
            需先突破第 20 層<strong>【天道終極試煉・萬世師表】</strong>並取得終極神兵<strong>【太初・獲麟神劍】</strong>，方能踏入無上限的無盡深淵！<br>
            深淵內每層自動遞增敵軍強度、隨機抽出 <strong>2～3 個天命詞條 ＋ 兩翼分波伏兵</strong>，並記錄您的歷史最高突破層數。
          </div>
          <button class="btn sm gold" onclick="switchTowerRealm(3)">↩ 前往從心境（16-20F）</button>
        </div>`;
      return;
    }
    const nextEndless = Math.max(21, maxC + 1);
    const hero = document.createElement('div');
    hero.className = 'tower-endless-hero';
    hero.innerHTML = `
      <div class="row-between">
        <div>
          <div style="font-family:var(--font-serif); font-size:0.96rem; font-weight:900; color:#f0d4ff; letter-spacing:1px;">🔥 無盡天道・21F+ 無上限深淵</div>
          <div style="font-size:0.73rem; color:#d6cebf; margin-top:2px;">
            歷史最高紀錄：<strong style="color:#ecd29b;">${maxC > 20 ? `第 ${maxC} 層` : '尚未突破（已登頂 20F）'}</strong>｜每 5 層首破全軍 +1 悟道點
          </div>
        </div>
        <button class="btn sm primary" onclick="startTowerFloor(${nextEndless})">⚔ 挑戰 ${nextEndless}F</button>
      </div>
      <div style="font-size:0.71rem; color:#bdb5a6; line-height:1.45;">
        每層固定生成 2～3 天命詞條、強度遞增 +24%/層，並配置 <strong>2～3 波奇襲伏兵</strong>（百分比護盾＋重盾阻滯＋進場警戒弓＋敵回合奇襲立即行動），專為【太初・獲麟神劍】與神仙陣容打造的極限試刀場！
      </div>`;
    list.appendChild(hero);

    const startF = Math.max(21, maxC - 1);
    const endF = nextEndless + 2;
    for (let fn = startF; fn <= endF; fn++) {
      floors.push(generateEndlessFloor(fn));
    }
  } else {
    const realm = TOWER_REALMS[selectedTowerRealm] || TOWER_REALMS[0];
    floors = DATA_TOWER_FLOORS.filter(f => f.floor >= realm.range[0] && f.floor <= realm.range[1]);
  }

  floors.forEach(fl => {
    const cleared = fl.floor <= maxC;
    const unlocked = fl.floor <= maxC + 1;
    const isFrontier = (fl.isEndless && fl.floor === maxC + 1);
    const hexObj = DATA_HEXAGRAMS.find(h => h.id === fl.hex) || DATA_HEXAGRAMS[0];
    const affixHtml = fl.affixes.map(aid => {
      const a = DATA_TOWER_AFFIXES[aid];
      return a ? `<div class="affix-chip"><strong>【${a.name}】</strong>${a.short}</div>` : '';
    }).join('');
    const dutyHtml = fl.dutyUnits.map(uid => {
      const t = DATA_UNITS[uid];
      const inTeam = saveData.deployedIds.includes(uid);
      return t ? `<span class="duty-unit-tag" style="${inTeam ? 'border-color:#ecd29b; color:#fff3d6;' : ''}">${t.name}${inTeam ? '✓' : ''}</span>` : '';
    }).join('');

    let msNote = '';
    if (fl.floor === 5)  msNote = '🎁 首通突破：全軍 +2 六藝點 ＋ 束脩×3';
    if (fl.floor === 10) msNote = '🎁 首通突破：超越兵器【春秋筆・真】（攻+24・擊殺再動）';
    if (fl.floor === 15) msNote = '🎁 首通突破：超越禮器【杏壇古琴・真】（2格+1戰意並回血）';
    if (fl.floor === 20) msNote = '👑 首通登頂：終極神兵【太初・獲麟神劍】＋【萬世師表】＋ 解鎖無盡 21F+';
    if (fl.isEndless && fl.isBossTier) msNote = '🏆 每五層深淵王座首破：全軍永久 +1 悟道點 ＋ 束脩×2 ＋ 簞食瓢飲×2';

    const twWaves = getTowerReinforcementWaves(fl.floor);
    const reinfWaveCnt = twWaves.length;
    const reinfCnt = twWaves.reduce((s, w) => s + w.length, 0);
    const card = document.createElement('div');
    card.className = 'tower-floor-card'
      + (fl.isEndless ? ' endless-floor' : '')
      + (cleared ? ' cleared' : '')
      + ((fl.milestone || fl.isBossTier) ? ' boss-floor' : '')
      + (!unlocked ? ' locked' : '');
    const isMirror15 = (fl.floor === 15);
    card.innerHTML = `
      <div class="row-between">
        <div>
          <span class="pill ${(fl.milestone || fl.isBossTier || isFrontier) ? 'gold' : 'player'}" style="font-size:0.66rem;">
            ${fl.isEndless ? '無盡 ' : ''}第 ${fl.floor} 層${isMirror15 ? '・宗師演武' : ((fl.milestone || fl.isBossTier) ? '・王座' : (isFrontier ? '・極限' : ''))}
          </span>
          <strong style="font-family:var(--font-serif); font-size:0.92rem; color:#fff; margin-left:4px;">${fl.name}</strong>
        </div>
        <span style="font-size:0.7rem; color:${isMirror15 ? '#8ec9c2' : '#e86b64'}; font-weight:800;">${isMirror15 ? '公平滿配 5v5' : `${Math.round(fl.scale * 100)}%｜${hexObj.name}`}</span>
      </div>
      ${isMirror15
        ? `<div class="affix-chip-list">
             <div class="affix-chip"><strong>【演武鏡像規則】</strong>套用完整【杏壇演武】真人對打規則（交替單隻行動＋中央杏壇搶 3 分 / 全滅勝）。</div>
             <div class="affix-chip"><strong>【完全複製・公平滿配】</strong>雙方皆以你營地出戰前 5 人組成 Lv.15＋專武＋本命雙玉簡，迎戰宗師級心魔大腦！</div>
           </div>`
        : `<div class="affix-chip-list">${affixHtml}</div>
           <div class="duty-row"><span>✨ 值日生(+25%全屬/2階戰意)：</span>${dutyHtml}</div>`
      }
      ${msNote ? `<div style="font-size:0.72rem; color:#ecd29b; font-weight:800;">${msNote}${cleared ? '（已領取）' : ''}</div>` : ''}
      <div class="row-between" style="margin-top:2px;">
        <span style="font-size:0.7rem; color:#9a9284;">${isMirror15 ? '5v5 鏡像對決（無伏兵）' : `敵軍 ${fl.enemies.length} 員${reinfCnt ? `＋伏兵${reinfCnt}(${reinfWaveCnt}波)` : ''}`}｜獎勵 ${600 + fl.floor * 90}兩 / ${180 + fl.floor * 25} EXP</span>
        <button class="btn sm ${unlocked ? 'primary' : ''}" ${unlocked ? '' : 'disabled'} onclick="startTowerFloor(${fl.floor})">
          ${cleared ? '⚔ 再次挑戰' : (unlocked ? '⚔ 立即登塔' : '🔒 未解鎖')}
        </button>
      </div>`;
    list.appendChild(card);
  });
}



// ============================================================================
// 八、 v1.11 嚴禁社群內建瀏覽器（LINE / Facebook / Instagram / Threads 脆）
// ============================================================================
let detectedIabInfo = null;

function getCleanGameUrl() {
  try {
    const u = new URL(window.location.href);
    u.searchParams.delete('openExternalBrowser');
    u.searchParams.delete('testBlock');
    return u.toString();
  } catch (e) {
    return window.location.href;
  }
}

function detectBlockedInAppBrowser() {
  const ua = navigator.userAgent || navigator.vendor || window.opera || '';
  const isAndroid = /Android/i.test(ua);
  const isIOS = /iPhone|iPad|iPod/i.test(ua);
  let testMode = '';
  try {
    testMode = (new URLSearchParams(window.location.search).get('testBlock') || '').toLowerCase();
  } catch (e) {}

  if (testMode === 'line' || /Line\/|\bLIFF\b/i.test(ua)) {
    return {
      key: 'line',
      name: 'LINE 內建瀏覽器',
      isAndroid, isIOS,
      guideHtml:
        '<strong>【LINE 跳轉教學】</strong><br>' +
        '1. 點擊畫面右下角（或右上角）<strong>「⋮」</strong>或<strong>「分享」</strong>圖示。<br>' +
        '2. 選擇<strong>「使用預設瀏覽器開啟」</strong>（Safari / Chrome）。<br>' +
        '3. 或點擊下方複製網址，手動貼至系統瀏覽器遊玩。'
    };
  }
  if (testMode === 'threads' || /Barcelona|Threads/i.test(ua)) {
    return {
      key: 'threads',
      name: 'Threads（脆）內建瀏覽器',
      isAndroid, isIOS,
      guideHtml:
        '<strong>【Threads（脆）跳轉教學】</strong><br>' +
        '1. 點擊畫面右上角<strong>「⋯」</strong>或右下角<strong>「分享」</strong>圖示。<br>' +
        '2. 選擇<strong>「在瀏覽器中開啟」</strong>（Safari / Chrome）。<br>' +
        '3. 或點擊下方複製網址，改由手機系統瀏覽器開啟。'
    };
  }
  if (testMode === 'ig' || /Instagram/i.test(ua)) {
    return {
      key: 'ig',
      name: 'Instagram 內建瀏覽器',
      isAndroid, isIOS,
      guideHtml:
        '<strong>【Instagram 跳轉教學】</strong><br>' +
        '1. 點擊畫面右上角<strong>「⋯」</strong>選單。<br>' +
        '2. 選擇<strong>「在外部瀏覽器中開啟」</strong>（Safari / Chrome）。<br>' +
        '3. 或點擊下方複製網址，改由手機系統瀏覽器開啟。'
    };
  }
  if (testMode === 'fb' || /FBAN|FBAV|FB_IAB|FBIOS|FB4A|Messenger/i.test(ua)) {
    return {
      key: 'fb',
      name: 'Facebook / Messenger 內建瀏覽器',
      isAndroid, isIOS,
      guideHtml:
        '<strong>【Facebook 跳轉教學】</strong><br>' +
        '1. 點擊畫面右上角<strong>「⋯」</strong>（或右下角選單）。<br>' +
        '2. 選擇<strong>「在外部瀏覽器開啟」</strong>（Safari / Chrome）。<br>' +
        '3. 或點擊下方複製網址，改由手機系統瀏覽器開啟。'
    };
  }
  return null;
}

function tryOpenExternalBrowser() {
  if (!detectedIabInfo) return;
  const cleanUrl = getCleanGameUrl();
  if (detectedIabInfo.key === 'line') {
    try {
      const u = new URL(cleanUrl);
      u.searchParams.set('openExternalBrowser', '1');
      window.location.replace(u.toString());
      return;
    } catch (e) {}
  }
  if (detectedIabInfo.isAndroid && /^https?:\/\//i.test(cleanUrl)) {
    const scheme = cleanUrl.startsWith('https://') ? 'https' : 'http';
    const stripped = cleanUrl.replace(/^https?:\/\//i, '');
    window.location.href = `intent://${stripped}#Intent;scheme=${scheme};action=android.intent.action.VIEW;end`;
    return;
  }
  copyGameUrlForExternal();
}

function copyGameUrlForExternal() {
  const url = getCleanGameUrl();
  const toast = document.getElementById('iabCopyToast');
  const onCopied = () => {
    if (toast) toast.textContent = '✅ 網址已複製！請打開 Safari 或 Chrome 貼上開啟。';
  };
  if (navigator.clipboard && navigator.clipboard.writeText) {
    navigator.clipboard.writeText(url).then(onCopied).catch(() => fallbackCopyText(url, onCopied));
  } else {
    fallbackCopyText(url, onCopied);
  }
}

function fallbackCopyText(text, cb) {
  try {
    const ta = document.createElement('textarea');
    ta.value = text;
    ta.style.position = 'fixed';
    ta.style.opacity = '0';
    document.body.appendChild(ta);
    ta.focus();
    ta.select();
    document.execCommand('copy');
    ta.remove();
    if (cb) cb();
  } catch (e) {
    const toast = document.getElementById('iabCopyToast');
    if (toast) toast.textContent = '請長按下方網址列手動複製，並貼至 Safari / Chrome 開啟。';
  }
}

function initGameOrBlockInAppBrowser() {
  detectedIabInfo = detectBlockedInAppBrowser();
  if (detectedIabInfo) {
    // LINE 若尚未帶 openExternalBrowser=1，先嘗試自動強制跳出至系統瀏覽器
    if (detectedIabInfo.key === 'line') {
      try {
        const cur = new URL(window.location.href);
        if (cur.searchParams.get('openExternalBrowser') !== '1' && !cur.searchParams.get('testBlock') && /^https?:/i.test(cur.protocol)) {
          cur.searchParams.set('openExternalBrowser', '1');
          window.location.replace(cur.toString());
        }
      } catch (e) {}
    }

    const shell = document.querySelector('.mobile-shell');
    if (shell) shell.style.display = 'none';
    const blocker = document.getElementById('iabBlocker');
    if (blocker) {
      document.getElementById('iabAppBadge').textContent = `偵測到：${detectedIabInfo.name}`;
      document.getElementById('iabGuideBox').innerHTML = detectedIabInfo.guideHtml;
      document.getElementById('iabUrlBox').textContent = getCleanGameUrl();
      const extBtn = document.getElementById('btnIabExternal');
      if (extBtn) {
        if (detectedIabInfo.key === 'line') {
          extBtn.style.display = 'inline-flex';
          extBtn.textContent = '🚀 嘗試透過 LINE 跳轉至外部瀏覽器';
        } else if (detectedIabInfo.isAndroid) {
          extBtn.style.display = 'inline-flex';
          extBtn.textContent = '🚀 嘗試直接喚醒系統瀏覽器（Chrome）';
        } else {
          extBtn.style.display = 'none';
        }
      }
      blocker.classList.add('show');
    }
    return;
  }

  // 正常瀏覽器環境：啟動遊戲
  const shellInit = document.querySelector('.mobile-shell');
  if (shellInit) shellInit.classList.add('in-map');
  preloadFolderSprites();
  updateGlobalNav();
  renderMapScene();
  requestAnimationFrame(() => {
    resizeWorldMap();
    centerMapOnSelected(true);
  });
  setTimeout(() => checkPendingOnlineReconnect(), 350);
}

