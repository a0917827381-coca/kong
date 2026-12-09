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
  { name: '陣三', picks: ['p_lu', 'p_ranyou', 'p_agu', 'p_wo', 'p_zhonggong'], commander: 'p_lu' }
];

function createDefaultSave() {
  return {
    version: '4.1.0',
    vfxQuality: 'high',
    towerCleared: [],
    pvpActivePreset: 0,
    pvpPresets: DEFAULT_PVP_PRESETS.map(p => ({ name: p.name, picks: [...p.picks], commander: p.commander || p.picks[0] }))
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
      if (p && typeof p === 'object') {
        const def = createDefaultSave();
        if (Array.isArray(p.towerCleared)) {
          def.towerCleared = p.towerCleared.filter(n => typeof n === 'number' && n >= 1 && n <= 10);
        }
        if (p.vfxQuality === 'eco' || p.vfxQuality === 'high') def.vfxQuality = p.vfxQuality;
        if (Array.isArray(p.pvpPresets) && p.pvpPresets.length === 3) {
          def.pvpPresets = p.pvpPresets.map((pr, idx) => {
            const pks = (pr && Array.isArray(pr.picks)) ? pr.picks.filter(id => ALL_PLAYER_IDS.includes(id)).slice(0, 5) : [...DEFAULT_PVP_PRESETS[idx].picks];
            const cmd = (pr && pr.commander && pks.includes(pr.commander)) ? pr.commander : (pks[0] || null);
            return { name: (pr && pr.name) ? pr.name : DEFAULT_PVP_PRESETS[idx].name, picks: pks, commander: cmd };
          });
        }
        if (typeof p.pvpActivePreset === 'number' && p.pvpActivePreset >= 0 && p.pvpActivePreset <= 2) {
          def.pvpActivePreset = p.pvpActivePreset;
        }
        return def;
      }
    }
  } catch (e) {}
  return createDefaultSave();
}
function persistSave() {
  try { localStorage.setItem(SAVE_KEY, JSON.stringify(saveData)); } catch (e) {}
  updateGlobalNav();
}
function closeModal(id) {
  const el = document.getElementById(id);
  if (el) el.classList.remove('show');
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
  ['map', 'camp', 'tower', 'battle'].forEach(s => {
    const el = document.getElementById('scene' + s.charAt(0).toUpperCase() + s.slice(1));
    if (el) el.classList.toggle('active', s === scene);
  });
  if (scene !== 'tower' && typeof closeTowerChamberModal === 'function') {
    closeTowerChamberModal();
  }
  const shell = document.querySelector('.mobile-shell');
  if (shell) {
    shell.classList.toggle('in-battle', scene === 'battle');
    shell.classList.toggle('in-map', scene === 'map');
    shell.classList.toggle('in-camp', scene === 'camp');
    shell.classList.toggle('in-tower', scene === 'tower');
  }
  const nav = document.getElementById('bottomNav');
  if (nav) nav.style.display = (scene === 'battle') ? 'none' : 'grid';
  const nMap = document.getElementById('navMap');
  const nCamp = document.getElementById('navCamp');
  if (nMap) nMap.classList.toggle('active', scene === 'map' || scene === 'tower');
  if (nCamp) nCamp.classList.toggle('active', scene === 'camp');
  if (scene === 'camp') renderCampScene();
  if (scene === 'tower') renderTowerScene();
  if (scene === 'battle') resizeBoard();
  updateGlobalNav();
}

function updateGlobalNav() {
  const clrCnt = Array.isArray(saveData.towerCleared) ? saveData.towerCleared.length : 0;
  const navProg = document.getElementById('navTowerProg');
  if (navProg) navProg.textContent = `試煉: ${clrCnt}/10`;
  const mapBadge = document.getElementById('mapTowerBadge');
  if (mapBadge) mapBadge.textContent = `十重卦陣練手・${clrCnt}/10 已破`;
}

const DATA_GUIDE_BOOK = {
  rules: [
    {
      seal: '交', tone: 'cyan', title: '交替單隻行動', sub: '卜先手・輪流1隻',
      bullets: [
        '開局卜陰陽定先手，雙方每次輪流操作 <span class="sk-num">1</span> 位武將。',
        '全場行動點耗盡後，進入大回合末結算（靈獸、箭塔、灼燒內傷、杏壇計分）。'
      ]
    },
    {
      seal: '分', tone: 'gold', title: '15分制雙重勝利', sub: '先滿15分或全滅勝',
      bullets: [
        '<strong>全滅勝利</strong>：擊破敵方所有正式武將。',
        '<strong>15分制積分</strong>：率先達 <span class="sk-num">15</span> 分即勝！每大回合得分上限採<strong>線性上升</strong>：第 <span class="sk-num">1</span> 回合 <span class="sk-num">3</span> 分、第 <span class="sk-num">2</span> 回合 <span class="sk-num">4</span> 分，每多 1 回合上限 <span class="sk-num">+1</span> 分（不含靈獸尾刀）。',
        '<strong>杏壇計分（T2起）</strong>：第 <span class="sk-num">1</span> 回合佈陣期不計分；第 <span class="sk-num">2</span> 回合起杏壇人多者 <span class="sk-num">+1</span> 分，<strong>平手雙方各 <span class="sk-num">+1</span> 分</strong>（召喚物與箭塔不計）。'
      ]
    },
    {
      seal: '計', tone: 'crimson', title: '機制與逆境加分', sub: '線性上限(3→4→5…)・各項每回1分',
      bullets: [
        '<strong>戰鬥與觸發</strong>：擊破敵將、打出暴擊、成功閃避、燃血／逆命易卦、太極合擊／合體奧義，各 <span class="sk-num">+1</span> 分（每項每回上限 +1）。',
        '<strong>狀態與坦隊</strong>：對敵上任何狀態、成功擋刀／分傷、護盾吸收／反傷、殘血(&lt;50%)扛線、帶狀態反打／遺志／孤軍，各 <span class="sk-num">+1</span> 分。',
        '<strong>尾刀中立靈獸</strong>：擊殺洛水靈龜 <span class="sk-num">+1</span> 分、泰山白虎 <span class="sk-num">+1</span> 分、西狩麒麟 <span class="sk-num">+2</span> 分。'
      ]
    },
    {
      seal: '塔', tone: 'cyan', title: '雙塔競技模式', sub: '天道練手・4碼連線',
      bullets: [
        '全 <span class="sk-num">15</span> 名將統一滿配專武＋單一本命天賦，零養成純拼走位與陣容。',
        '<strong>🗼 天道之塔（10 層全開放）</strong>：8 大單卦陣＋純陰＋純陽，自由點將練手。',
        '<strong>⚔️ 演武之塔（4 碼連線）</strong>：建立或輸入 4 碼房號，真人 5v5 公平對決。'
      ]
    },
    {
      seal: '陣', tone: 'gold', title: '陣前站位與設帥', sub: '中軍置中・獨立設帥',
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
      seal: '陣', tone: 'gold', title: '八大單卦常駐卦陣', sub: '雙核成陣・天時×1.5',
      bullets: [
        '<strong>☀️ 乾陣（孔子1人即啟）</strong>：乾將或主帥暴+15%、暴傷+25%，首暴穿防30%。',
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
      seal: '易', tone: 'purple', title: '改寫天時・燃血與鎖', sub: '燃血易卦・逆命鎖天',
      bullets: [
        '<strong>主動切卦</strong>：孔子【韋編三絕】（0 AP、戰意≥2、含戰吼）；子貢【以財易卦】（0 AP、300兩）。',
        '<strong>【🩸 燃血易卦】</strong>（每隊每場限 1 次）：存活主帥站於<strong>杏壇十字 5 格內</strong>，0 AP 消耗<strong>現有 20% HP</strong>，將天時強制改為主帥本命卦（無戰吼）。',
        '<strong>【逆命易卦】</strong>（每場 1 次，限主帥或與主帥同卦）：殘血(&lt;50%)改卦（<strong>子路→震、仲弓→艮+45盾、伯牛→坎</strong>）；滿戰意改卦（<strong>泰山→離、阿谷→巽、南子→兌</strong>）。',
        '<strong>【🔒 天命鎖定 1 回合】</strong>：發動【燃血易卦】或觸發【逆命易卦】皆會鎖定天時 1 回合（若對手本輪已無可動武將則順延涵蓋下輪），期間雙方無法改卦，且被動逆命額度不會浪費。'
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

let campRosterFilter = 'all'; // 'all' | 'yang' | 'yin'

function setCampRosterFilter(f) {
  campRosterFilter = f;
  ['all', 'yang', 'yin'].forEach(k => {
    const btn = document.getElementById('filterBtn_' + k);
    if (btn) btn.classList.toggle('active', k === f);
  });
  renderCampScene();
}

function getCampVisibleHeroIds() {
  if (campRosterFilter === 'yang') {
    return ALL_PLAYER_IDS.filter(id => (DATA_UNITS[id]?.yinYang || '').includes('陽'));
  }
  if (campRosterFilter === 'yin') {
    return ALL_PLAYER_IDS.filter(id => (DATA_UNITS[id]?.yinYang || '').includes('陰'));
  }
  return ALL_PLAYER_IDS;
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
      stepCampChar(dx < 0 ? 1 : -1);
    }
  };
  el.addEventListener('pointerup', finishSwipe, { passive: true });
  el.addEventListener('pointercancel', () => { tracking = false; pointerId = null; }, { passive: true });
  el.addEventListener('click', e => {
    if (Date.now() < campSwipeSuppressClickUntil) {
      e.stopPropagation();
      e.preventDefault();
    }
  }, true);
}

function renderCampScene(scrollSelectedIntoView = false) {
  initCampStageSwipe();
  const visibleIds = getCampVisibleHeroIds();
  if (!visibleIds.includes(campTalentCharId)) {
    campTalentCharId = visibleIds[0] || 'p_kong';
  }

  const sumEl = document.getElementById('campDeploySummary');
  if (sumEl) sumEl.textContent = `孔門名將（${visibleIds.length} / 15）`;

  const carousel = document.getElementById('campRosterCarousel');
  carousel.innerHTML = '';
  visibleIds.forEach(id => {
    const tpl = DATA_UNITS[id];
    const isSel = (id === campTalentCharId);
    const yy = tpl.yinYang || '';
    const yyShort = (yy.includes('陽') && yy.includes('陰')) ? '雙' : (yy.includes('陽') ? '陽' : '陰');
    const yyBg = (yyShort === '雙') ? '#5c3b1c' : (yyShort === '陽' ? '#632614' : '#103552');
    const yyBd = (yyShort === '雙') ? '#f5d27a' : (yyShort === '陽' ? '#f59e0b' : '#5bc0f8');
    const tile = document.createElement('button');
    tile.className = 'roster-tile' + (isSel ? ' selected' : '');
    tile.onclick = () => selectCampChar(id);
    tile.innerHTML = `
      <span class="roster-tile-order" style="background:${yyBg}; border-color:${yyBd};">${yyShort}</span>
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
              <span class="pill gold" style="font-size:0.6rem;">${trigramName}</span>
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
      const j0 = jList[0];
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
  }
  refreshAllSpriteCanvases();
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

// ============================================================================
// 七、 v4.1 天道之塔（10 層全開放：8 卦陣 ＋ 純陰 ＋ 純陽練手試煉）
// ============================================================================
function makeFloorRng(seed) {
  let s = (seed * 2654435761) >>> 0;
  return () => {
    s = (s + 0x6D2B79F5) >>> 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

let twinMapImgLoaded = false;
function loadTwinMapImage() {
  const img = document.getElementById('twinMapBgImg');
  if (!img || twinMapImgLoaded) return;
  const candidates = [
    'assets/sprites/map_twin_towers.png',
    'assets/sprites/map_twin_towers.jpg',
    'assets/map_twin_towers.png',
    'assets/map_twin_towers.jpg',
    'map_twin_towers.png',
    'map_twin_towers.jpg'
  ];
  let idx = 0;
  const tryNext = () => {
    if (idx >= candidates.length) {
      img.style.display = 'none';
      return;
    }
    const src = candidates[idx++];
    img.onload = () => {
      twinMapImgLoaded = true;
      img.style.display = 'block';
    };
    img.onerror = tryNext;
    img.src = src;
  };
  tryNext();
}

let towerEdificeLoaded = false;
let towerHasScrolledToBase = false;
let chamberActiveFloor = 1;
let chamberPatrolRaf = null;
let chamberPatrolState = null;

function loadTowerEdificeImage() {
  const img = document.getElementById('towerEdificeImg');
  const stage = document.getElementById('towerEdificeStage');
  if (!img || towerEdificeLoaded) return;
  const candidates = ['assets/sprites/tower_10f.png', 'assets/tower_10f.png', 'tower_10f.png'];
  let idx = 0;
  const tryNext = () => {
    if (idx >= candidates.length) {
      img.style.display = 'none';
      if (stage) stage.classList.add('img-missing');
      return;
    }
    const src = candidates[idx++];
    img.onload = () => {
      towerEdificeLoaded = true;
      img.style.display = 'block';
      if (stage) stage.classList.remove('img-missing');
    };
    img.onerror = tryNext;
    img.src = src;
  };
  tryNext();
}

function openTowerEntry() {
  AudioManager.play('guqin');
  towerHasScrolledToBase = false;
  switchScene('tower');
}

function renderTowerScene() {
  loadTowerEdificeImage();
  const clearedSet = new Set(Array.isArray(saveData.towerCleared) ? saveData.towerCleared : []);
  const progEl = document.getElementById('towerProgressText');
  if (progEl) progEl.textContent = `1F～10F 自由登塔｜已破 ${clearedSet.size} / 10 層`;

  const layer = document.getElementById('towerFloorHotspots');
  if (!layer) return;
  layer.innerHTML = '';

  // 1F 在最下方 (85.2%)，10F 在最上方 (17.5%)，共 10 層對應 tower_10f.png 建築樓層
  const top10Pct = 17.5;
  const bot1Pct = 85.2;
  const stepPct = (bot1Pct - top10Pct) / 9;

  // 由 10F 到 1F 建立熱區
  for (let f = 10; f >= 1; f--) {
    const fl = DATA_TOWER_10.find(x => x.floor === f);
    if (!fl) continue;
    const isCleared = clearedSet.has(fl.floor);
    const shortName = fl.title.replace(/^.+?・/, '');
    const topPos = top10Pct + (10 - fl.floor) * stepPct;

    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'tower-floor-hotspot' + (isCleared ? ' cleared' : '') + (fl.floor >= 9 ? ' boss-tier' : '');
    btn.style.top = `${topPos.toFixed(2)}%`;
    btn.onclick = () => openTowerChamberModal(fl.floor);
    btn.innerHTML = `
      <span class="tf-left-tag">
        <span class="tf-num">${fl.floor}F</span>
        <span class="tf-icon">${fl.icon}</span>
        <span class="tf-name">${shortName}</span>
      </span>
      <span class="tf-right-tag${isCleared ? ' cleared' : ''}">
        <span class="tf-lantern-dot"></span>
        <span>${isCleared ? '破' : '入殿'}</span>
      </span>`;
    layer.appendChild(btn);
  }

  // 首次進塔自動捲動至最底層 1F，營造由下往上攀登感
  if (!towerHasScrolledToBase) {
    towerHasScrolledToBase = true;
    requestAnimationFrame(() => {
      const vp = document.getElementById('towerSkyViewport');
      if (vp) vp.scrollTop = vp.scrollHeight;
    });
  }
}

function openTowerChamberModal(floorNum) {
  const fl = DATA_TOWER_10.find(x => x.floor === floorNum) || DATA_TOWER_10[0];
  if (!fl) return;
  chamberActiveFloor = fl.floor;
  activeTower10Floor = fl.floor;
  AudioManager.play('guqin');

  const clearedSet = new Set(Array.isArray(saveData.towerCleared) ? saveData.towerCleared : []);
  const isCleared = clearedSet.has(fl.floor);
  const hexObj = DATA_HEXAGRAMS.find(h => h.id === fl.startHex) || DATA_HEXAGRAMS[0];
  const cmdId = fl.enemyCommander || fl.enemyPicks[0];
  const cmdTpl = DATA_UNITS[cmdId] || DATA_UNITS.p_kong;
  const cmdAura = DATA_COMMANDER_AURAS[cmdId];

  const flTag = document.getElementById('chamberFloorTag');
  const titEl = document.getElementById('chamberTitle');
  const clrSeal = document.getElementById('chamberClearSeal');
  const hexLine = document.getElementById('chamberHexLine');
  const tipEl = document.getElementById('chamberTipText');
  const leftPil = document.getElementById('chamberLeftPillar');
  const rightPil = document.getElementById('chamberRightPillar');
  const wallGlow = document.getElementById('chamberWallGlow');
  const rosterRow = document.getElementById('chamberRosterRow');
  const auraStrip = document.getElementById('chamberAuraStrip');
  const namePlate = document.getElementById('chamberBossNameplate');
  const fightBtn = document.getElementById('chamberFightBtn');

  if (flTag) flTag.textContent = `${fl.floor}F`;
  if (titEl) titEl.textContent = `${fl.icon} ${fl.title}`;
  if (clrSeal) clrSeal.style.display = isCleared ? 'inline-flex' : 'none';
  if (hexLine) hexLine.textContent = `開局天時・${hexObj.name}（${hexObj.desc}）`;
  if (tipEl) tipEl.textContent = fl.tip;
  if (leftPil) leftPil.textContent = `主帥${cmdTpl.name}・${cmdAura ? cmdAura.name : '鎮守'}`;
  if (rightPil) rightPil.textContent = fl.sub.replace(/・/g, '｜');
  if (wallGlow) wallGlow.style.background = `radial-gradient(circle at 50% 40%, ${fl.color || '#ecd29b'} 0%, transparent 72%)`;
  if (auraStrip) auraStrip.innerHTML = cmdAura ? `👑 <strong>主帥光環【${cmdAura.name}】</strong>：${cmdAura.desc}` : '';
  if (namePlate) namePlate.textContent = `👑 守關主帥・${cmdTpl.name}`;
  if (fightBtn) fightBtn.textContent = isCleared ? '⚔ 再次點將練手' : '⚔ 點將挑戰此層';

  if (rosterRow) {
    rosterRow.innerHTML = fl.enemyPicks.map(hid => {
      const t = DATA_UNITS[hid];
      if (!t) return '';
      const isBoss = (hid === cmdId);
      return `
        <button type="button" class="chamber-hero-token${isBoss ? ' is-boss' : ''}" onclick="openPvpHeroPreview('${hid}')" title="查看 ${t.name} 履歷">
          ${isBoss ? '<span class="chamber-hero-crown">👑</span>' : ''}
          ${buildAvatarHtml(hid, 'sm', false)}
          <span class="chamber-hero-name">${t.name}</span>
        </button>`;
    }).join('');
  }

  const modal = document.getElementById('towerChamberModal');
  if (modal) modal.classList.add('show');
  refreshAllSpriteCanvases();
  startChamberBossPatrol(cmdId, fl);
}

function closeTowerChamberModal() {
  stopChamberBossPatrol();
  const modal = document.getElementById('towerChamberModal');
  if (modal) modal.classList.remove('show');
}

function enterTowerChamberChallenge() {
  const f = chamberActiveFloor || activeTower10Floor || 1;
  closeTowerChamberModal();
  openPvpSetupModal('tower10', f);
}

function stopChamberBossPatrol() {
  if (chamberPatrolRaf) {
    cancelAnimationFrame(chamberPatrolRaf);
    chamberPatrolRaf = null;
  }
  chamberPatrolState = null;
}

function drawChamberBossFrame(heroId, animName, frameIdx) {
  const cvs = document.getElementById('chamberBossCanvas');
  const fb = document.getElementById('chamberBossFallback');
  if (!cvs) return;
  const sheet = getSpriteSheetFor(heroId);
  const tpl = DATA_UNITS[heroId] || DATA_UNITS.p_kong;
  if (sheet) {
    cvs.style.display = 'block';
    if (fb) fb.style.display = 'none';
    const def = ANIM_DEFS[animName] || ANIM_DEFS.idle;
    const fIdx = def.start + (frameIdx % def.count);
    const sx = (fIdx % 6) * 128;
    const sy = Math.floor(fIdx / 6) * 128;
    const ctx = cvs.getContext('2d');
    ctx.imageSmoothingEnabled = false;
    ctx.clearRect(0, 0, 128, 128);
    ctx.drawImage(sheet, sx, sy, 128, 128, 0, 0, 128, 128);
  } else {
    cvs.style.display = 'none';
    if (fb) {
      fb.style.display = 'flex';
      fb.style.backgroundColor = tpl.color || '#4a3518';
      fb.textContent = tpl.char || '帥';
    }
  }
}

function showChamberBossBubble(text, durationMs = 1500) {
  const bub = document.getElementById('chamberBossBubble');
  if (!bub) return;
  bub.textContent = text;
  bub.classList.add('show');
  if (chamberPatrolState) {
    chamberPatrolState.bubbleUntil = performance.now() + durationMs;
  }
}

function triggerChamberBossEmote() {
  if (!chamberPatrolState) return;
  const st = chamberPatrolState;
  st.mode = 'emote';
  st.animName = Math.random() < 0.5 ? 'attack' : 'cast';
  st.animFrame = 0;
  st.animTimer = 0;
  st.emoteRemain = 0.72;
  AudioManager.play(st.animName === 'attack' ? 'slash' : 'guqin');
  const lines = [
    `${st.shortTitle}，誰敢來戰！`,
    `吾乃${st.bossName}，請賜教！`,
    `${st.auraName}・嚴陣以待！`
  ];
  showChamberBossBubble(lines[Math.floor(Math.random() * lines.length)], 1600);
}

function startChamberBossPatrol(heroId, floorObj) {
  stopChamberBossPatrol();
  const area = document.getElementById('chamberPatrolArea');
  const actor = document.getElementById('chamberBossActor');
  const bub = document.getElementById('chamberBossBubble');
  if (!area || !actor) return;
  if (bub) bub.classList.remove('show');

  const tpl = DATA_UNITS[heroId] || DATA_UNITS.p_kong;
  const aura = DATA_COMMANDER_AURAS[heroId];
  chamberPatrolState = {
    heroId,
    bossName: tpl.name,
    auraName: aura ? aura.name : '鎮守大殿',
    shortTitle: (floorObj.title || '').replace(/^.+?・/, ''),
    x: 0,
    dir: 1, // 1 = right, -1 = left
    speed: 68, // px/sec
    mode: 'walk', // 'walk' | 'idle' | 'emote'
    idleRemain: 0,
    emoteRemain: 0,
    animName: 'walk',
    animFrame: 0,
    animTimer: 0,
    bubbleUntil: 0,
    lastTs: 0
  };

  const step = (ts) => {
    const st = chamberPatrolState;
    if (!st) return;
    if (!st.lastTs) st.lastTs = ts;
    const dt = Math.min(0.05, (ts - st.lastTs) / 1000);
    st.lastTs = ts;

    const areaW = area.clientWidth || 340;
    const maxOffset = Math.max(48, Math.min(130, (areaW - 116) / 2));

    if (st.mode === 'walk') {
      st.animName = 'walk';
      st.x += st.dir * st.speed * dt;
      if (st.x >= maxOffset) {
        st.x = maxOffset;
        st.mode = 'idle';
        st.idleRemain = 1.15;
        st.animName = 'idle';
        st.animFrame = 0;
        st.animTimer = 0;
        showChamberBossBubble(`${st.shortTitle}・恭候大駕`, 1100);
      } else if (st.x <= -maxOffset) {
        st.x = -maxOffset;
        st.mode = 'idle';
        st.idleRemain = 1.15;
        st.animName = 'idle';
        st.animFrame = 0;
        st.animTimer = 0;
        showChamberBossBubble(`${st.auraName}・蓄勢待發`, 1100);
      }
    } else if (st.mode === 'idle') {
      st.animName = 'idle';
      st.idleRemain -= dt;
      if (st.idleRemain <= 0) {
        st.dir = -st.dir;
        st.mode = 'walk';
        st.animName = 'walk';
        st.animFrame = 0;
        st.animTimer = 0;
      }
    } else if (st.mode === 'emote') {
      st.emoteRemain -= dt;
      if (st.emoteRemain <= 0) {
        st.mode = 'walk';
        st.animName = 'walk';
        st.animFrame = 0;
        st.animTimer = 0;
      }
    }

    const def = ANIM_DEFS[st.animName] || ANIM_DEFS.idle;
    st.animTimer += dt;
    if (st.animTimer >= 1 / def.fps) {
      st.animTimer -= 1 / def.fps;
      st.animFrame = (st.animFrame + 1) % def.count;
    }

    const bobY = (st.mode === 'walk') ? Math.abs(Math.sin(ts * 0.012)) * -3 : 0;
    actor.style.transform = `translate3d(${st.x.toFixed(1)}px, ${bobY.toFixed(1)}px, 0)`;
    actor.classList.toggle('facing-left', st.dir < 0);
    drawChamberBossFrame(st.heroId, st.animName, st.animFrame);

    if (bub && st.bubbleUntil > 0 && ts >= st.bubbleUntil) {
      bub.classList.remove('show');
      st.bubbleUntil = 0;
    }

    chamberPatrolRaf = requestAnimationFrame(step);
  };

  chamberPatrolRaf = requestAnimationFrame(step);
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
    const bootEl = document.getElementById('bootLoader');
    if (bootEl) bootEl.style.display = 'none';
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

  const shellInit = document.querySelector('.mobile-shell');
  if (shellInit) shellInit.classList.add('in-map');
  updateGlobalNav();
  runStrictAssetPreloader();
}

// ---- v4.3.2 方案 A：全 22 張核心圖檔嚴格預載引擎（全部就緒才放行進首頁） ----
function loadImageWithCandidates(candidates) {
  return new Promise(resolve => {
    let idx = 0;
    const tryNext = () => {
      if (idx >= candidates.length) {
        resolve({ ok: false, img: null, src: null });
        return;
      }
      const src = candidates[idx++];
      const img = new Image();
      img.onload = () => {
        if (typeof img.decode === 'function') {
          img.decode().catch(() => {}).finally(() => resolve({ ok: true, img, src }));
        } else {
          resolve({ ok: true, img, src });
        }
      };
      img.onerror = tryNext;
      img.src = src;
    };
    tryNext();
  });
}

async function runStrictAssetPreloader() {
  const loaderEl = document.getElementById('bootLoader');
  const fillEl = document.getElementById('bootProgressFill');
  const pctEl = document.getElementById('bootProgressPct');
  const cntEl = document.getElementById('bootProgressCount');
  const lblEl = document.getElementById('bootProgressLabel');
  const slowEl = document.getElementById('bootSlowBox');

  const spriteKeys = [
    ...ALL_PLAYER_IDS,
    'neutral_turtle', 'neutral_tiger', 'neutral_qilin',
    'chariot', 'arrow_tower'
  ].filter(k => DATA_UNITS[k] && DATA_UNITS[k].spriteSheetKey);

  const tasks = [
    {
      label: '春秋雙塔輿圖',
      run: async () => {
        const res = await loadImageWithCandidates([
          'assets/sprites/map_twin_towers.png',
          'assets/sprites/map_twin_towers.jpg',
          'assets/map_twin_towers.png',
          'assets/map_twin_towers.jpg',
          'map_twin_towers.png',
          'map_twin_towers.jpg'
        ]);
        const el = document.getElementById('twinMapBgImg');
        if (res.ok && el) {
          twinMapImgLoaded = true;
          el.src = res.src;
          el.style.display = 'block';
        } else if (el) {
          el.style.display = 'none';
        }
      }
    },
    {
      label: '天道十重寶塔',
      run: async () => {
        const res = await loadImageWithCandidates([
          'assets/sprites/tower_10f.png',
          'assets/tower_10f.png',
          'tower_10f.png'
        ]);
        const el = document.getElementById('towerEdificeImg');
        const st = document.getElementById('towerEdificeStage');
        if (res.ok && el) {
          towerEdificeLoaded = true;
          el.src = res.src;
          el.style.display = 'block';
          if (st) st.classList.remove('img-missing');
        } else if (el) {
          el.style.display = 'none';
          if (st) st.classList.add('img-missing');
        }
      }
    },
    {
      label: '演武點將台石階',
      run: async () => {
        const res = await loadImageWithCandidates([
          'assets/sprites/pvp_stage_bg.png',
          'assets/sprites/pvp_stage_bg.jpg',
          'assets/pvp_stage_bg.png',
          'assets/pvp_stage_bg.jpg',
          'pvp_stage_bg.png',
          'pvp_stage_bg.jpg'
        ]);
        const el = document.getElementById('pvpStageBgImg');
        const wrap = document.getElementById('pvpFormationWrap');
        if (res.ok && el) {
          el.src = res.src;
          el.style.display = 'block';
          if (wrap) wrap.classList.add('has-stage-img');
        } else if (el) {
          el.style.display = 'none';
          if (wrap) wrap.classList.remove('has-stage-img');
        }
      }
    },
    ...spriteKeys.map(tplKey => ({
      label: `${DATA_UNITS[tplKey].name}精靈圖`,
      run: async () => {
        const tpl = DATA_UNITS[tplKey];
        const res = await loadImageWithCandidates([tpl.spriteSheetKey]);
        if (res.ok && res.img) {
          autoLoadedSprites[tplKey] = processChromaKeyToCanvas(res.img);
        } else {
          delete autoLoadedSprites[tplKey];
        }
      }
    }))
  ];

  const total = tasks.length;
  let done = 0;
  const updateUi = (latestLabel) => {
    const pct = total > 0 ? Math.round((done / total) * 100) : 100;
    if (fillEl) fillEl.style.width = `${pct}%`;
    if (pctEl) pctEl.textContent = `${pct}%`;
    if (cntEl) cntEl.textContent = `${done}/${total}`;
    if (lblEl && latestLabel) lblEl.textContent = done >= total ? '卷軸就緒・即刻開局！' : `已載入：${latestLabel}`;
  };
  updateUi('');

  // 超過 12 秒仍未完成時顯示「重新載入」提示，但不強行放行空白畫面
  const slowTimer = setTimeout(() => {
    if (done < total && slowEl) slowEl.style.display = 'flex';
  }, 12000);

  await Promise.all(tasks.map(t =>
    t.run()
      .catch(() => {})
      .finally(() => {
        done++;
        updateUi(t.label);
      })
  ));

  clearTimeout(slowTimer);
  if (slowEl) slowEl.style.display = 'none';
  updateUi('全部完成');
  refreshAllSpriteCanvases();

  setTimeout(() => {
    if (loaderEl) {
      loaderEl.classList.add('hide');
      setTimeout(() => { loaderEl.style.display = 'none'; }, 400);
    }
    setTimeout(() => checkPendingOnlineReconnect(), 300);
  }, 240);
}
