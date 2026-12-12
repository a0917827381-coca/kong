// 《論語象棋・墨韻》v5.0 — UI、精靈圖去背預載、音效、雙塔輿圖、天道十重與名將棋譜

let autoLoadedSprites = {};
let customSprites = {};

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
            d[i + 1] = maxRB;
            const alphaFactor = Math.max(0, 1 - (greenExcess - 18) / 67);
            d[i + 3] = Math.round(d[i + 3] * alphaFactor);
          }
        } else if (isMagentaScreen) {
          const magentaExcess = Math.min(r, b) - g;
          if (magentaExcess > 85) {
            d[i + 3] = 0;
          } else if (magentaExcess > 18) {
            d[i] = g; d[i + 2] = g;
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
  if (currentScene === 'battle') return;
  uiIdleFrame = (uiIdleFrame + 1) % 4;
  document.querySelectorAll('canvas.ui-sprite-cvs[data-anim="1"]').forEach(cvs => {
    drawSpriteFrameToCanvas(cvs, cvs.dataset.tpl, uiIdleFrame);
  });
}, 170);

// ---- 存檔管理 ----
function createDefaultSave() {
  return { version: '5.0.0', vfxQuality: 'high', towerCleared: [] };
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
          def.towerCleared = p.towerCleared.filter(n => typeof n === 'number' && n >= 1 && n <= 11);
        }
        if (p.vfxQuality === 'eco' || p.vfxQuality === 'high') def.vfxQuality = p.vfxQuality;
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
function isEcoVfx() { return Boolean(saveData && saveData.vfxQuality === 'eco'); }
function syncVfxQualityBtn() {
  const b = document.getElementById('btnVfxQuality');
  if (b) b.textContent = isEcoVfx() ? '⚡ 特效：省電' : '⚡ 特效：標準';
}
function toggleVfxQuality() {
  saveData.vfxQuality = isEcoVfx() ? 'high' : 'eco';
  persistSave();
  syncVfxQualityBtn();
}

// ---- Web Audio 水墨合成音效 ----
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
        this.playTone(ctx, 'sine', 115, 36, 0.42, 0.24, 0);
        this.playTone(ctx, 'triangle', 293.66, 293.66, 0.65, 0.12, 0.03);
        this.playTone(ctx, 'sine', 587.33, 584, 0.55, 0.08, 0.03);
        this.playNoise(ctx, 1400, 1.4, 0.22, 0.11, 0.02);
      } else if (type === 'check') {
        // 將軍戰鼓雙擊
        this.playTone(ctx, 'sine', 120, 42, 0.28, 0.26, 0);
        this.playTone(ctx, 'sine', 145, 48, 0.36, 0.28, 0.16);
        this.playNoise(ctx, 700, 1.2, 0.14, 0.12, 0.16);
      } else if (type === 'thunder') {
        this.playTone(ctx, 'sine', 130, 32, 0.36, 0.24, 0);
        this.playNoise(ctx, 900, 0.9, 0.28, 0.16, 0);
      } else if (type === 'slash') {
        this.playTone(ctx, 'sawtooth', 220, 56, 0.13, 0.13, 0);
        this.playNoise(ctx, 2200, 1.8, 0.11, 0.11, 0);
      } else if (type === 'taiji') {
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
      } else if (type === 'move') {
        // 象棋木子落盤清脆聲
        this.playTone(ctx, 'triangle', 190, 95, 0.065, 0.16, 0);
        this.playNoise(ctx, 1600, 2.5, 0.04, 0.08, 0);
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

// ---- 場景切換 ----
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
  if (scene === 'battle') {
    if (typeof resizeBoard === 'function') resizeBoard();
    armBattleHistoryGuard();
  }
  updateGlobalNav();
}

let _battleHistoryGuardBound = false;
function armBattleHistoryGuard() {
  try {
    if (!history.state || !history.state.lunyuBattleGuard) {
      history.pushState({ lunyuBattleGuard: true }, '', window.location.href);
    }
  } catch (e) {}
  if (_battleHistoryGuardBound) return;
  _battleHistoryGuardBound = true;
  window.addEventListener('popstate', () => {
    if (currentScene === 'battle' && typeof gameState !== 'undefined' && gameState !== STATE.GAME_OVER) {
      try { history.pushState({ lunyuBattleGuard: true }, '', window.location.href); } catch (e) {}
      if (typeof showBriefToast === 'function') {
        showBriefToast('🔒 對戰中已鎖定返回手勢，若要離場請點右上角 ☰', 2200);
      }
    }
  });
  window.addEventListener('beforeunload', e => {
    if (currentScene === 'battle' && typeof isOnlineMode === 'function' && isOnlineMode() && typeof gameState !== 'undefined' && gameState !== STATE.GAME_OVER) {
      e.preventDefault();
      e.returnValue = '';
    }
  });
}

function updateGlobalNav() {
  const clrCnt = Array.isArray(saveData.towerCleared) ? saveData.towerCleared.length : 0;
  const navProg = document.getElementById('navTowerProg');
  if (navProg) navProg.textContent = `試煉: ${clrCnt}/11`;
  const mapBadge = document.getElementById('mapTowerBadge');
  if (mapBadge) mapBadge.textContent = `八重殘局＋滿局＋暗棋・${clrCnt}/11 已破`;
}

// ---- 兵法手冊 ----
let activeGuideTab = 'basics';
function openGuideModal(tab = 'basics') {
  const target = DATA_GUIDE_BOOK[tab] ? tab : 'basics';
  switchGuideTab(target);
  document.getElementById('guideModal').classList.add('show');
}
function switchGuideTab(tab) {
  if (!DATA_GUIDE_BOOK[tab]) tab = 'basics';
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

// ---- 名將棋譜圖鑑（象棋版極簡清晰） ----
let campRosterFilter = 'all';
function setCampRosterFilter(f) {
  campRosterFilter = f;
  ['all', 'yang', 'yin'].forEach(k => {
    const btn = document.getElementById('filterBtn_' + k);
    if (btn) btn.classList.toggle('active', k === f);
  });
  renderCampScene();
}
function getCampVisibleHeroIds() {
  if (campRosterFilter === 'yang') return ALL_PLAYER_IDS.filter(id => (DATA_UNITS[id]?.yinYang || '').includes('陽'));
  if (campRosterFilter === 'yin') return ALL_PLAYER_IDS.filter(id => (DATA_UNITS[id]?.yinYang || '').includes('陰'));
  return ALL_PLAYER_IDS;
}
function selectCampChar(uid) {
  campTalentCharId = uid;
  AudioManager.play('click');
  renderCampScene();
}
function openHeroQuickPreview(uid) {
  const tpl = DATA_UNITS[uid];
  if (!tpl) return;
  const pt = PIECE_TYPES[tpl.pieceType];
  const hexObj = DATA_HEXAGRAMS.find(h => h.id === tpl.trigram) || DATA_HEXAGRAMS[0];
  showInkDialog({
    seal: pt.stamp,
    sealTone: tpl.yinYang.includes('陽') ? 'warn' : 'info',
    title: `${tpl.name}（${pt.stamp}・${tpl.yinYang}）`,
    bodyHtml: `
      <div style="display:flex; align-items:center; gap:10px; margin-bottom:8px;">
        ${buildAvatarHtml(uid, 'md', false)}
        <div>
          <div style="font-weight:900; color:#ecd29b;">棋種：${pt.name}【${pt.stamp}】｜本命：${hexObj.shortName}</div>
          <div style="font-size:0.74rem; color:#8ec9c2; margin-top:2px;">走法：${pt.moveRule}</div>
        </div>
      </div>
      <div class="xq-hero-box">
        <div class="xq-hero-box-title">✦ 招牌絕技【${tpl.skillName}】</div>
        <div>${tpl.skillDesc}</div>
      </div>`,
    actions: [{ label: '明白了', cls: 'primary' }]
  });
}

function renderCampScene() {
  const visibleIds = getCampVisibleHeroIds();
  if (!visibleIds.includes(campTalentCharId)) campTalentCharId = visibleIds[0] || 'p_kong';
  const sumEl = document.getElementById('campDeploySummary');
  if (sumEl) sumEl.textContent = `孔門十五棋將（${visibleIds.length} / 15）`;

  const carousel = document.getElementById('campRosterCarousel');
  carousel.innerHTML = '';
  visibleIds.forEach(id => {
    const tpl = DATA_UNITS[id];
    const pt = PIECE_TYPES[tpl.pieceType];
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
      <span class="roster-tile-lv">${pt.stamp}</span>
      ${buildAvatarHtml(id, 'md', false)}
      <span class="roster-tile-name">${tpl.name}</span>`;
    carousel.appendChild(tile);
  });

  const tpl = DATA_UNITS[campTalentCharId];
  if (tpl) {
    const pt = PIECE_TYPES[tpl.pieceType];
    const hexObj = DATA_HEXAGRAMS.find(h => h.id === tpl.trigram) || DATA_HEXAGRAMS[0];
    document.getElementById('focusCharHeader').innerHTML = `
      <div class="xq-hero-sheet">
        <div class="xq-hero-top">
          ${buildAvatarHtml(tpl.id, 'lg', true)}
          <div style="flex:1; min-width:0;">
            <div style="display:flex; align-items:center; gap:6px; flex-wrap:wrap;">
              <span style="font-family:var(--font-serif); font-size:1.18rem; font-weight:900; color:#fff;">${tpl.name}</span>
              <span class="pill gold" style="font-size:0.68rem;">${tpl.yinYang}</span>
              <span class="pill" style="font-size:0.68rem;">本命・${hexObj.shortName}</span>
            </div>
            <div style="font-size:0.76rem; color:#8ec9c2; margin-top:4px;">棋種：<strong>${pt.name}（${pt.stamp}）</strong>${pt.isMajor ? '・吃子觸發全螢幕無雙 Cut-in' : ''}</div>
          </div>
          <div class="xq-hero-stamp-big">${pt.stamp}</div>
        </div>

        <div class="xq-hero-box">
          <div class="xq-hero-box-title">♟ 象棋走法</div>
          <div>${pt.moveRule}</div>
        </div>

        <div class="xq-hero-box" style="border-color:rgba(236,210,155,0.55);">
          <div class="xq-hero-box-title">✦ 招牌絕技【${tpl.skillName}】</div>
          <div>${tpl.skillDesc}</div>
        </div>

        <div class="xq-hero-box">
          <div class="xq-hero-box-title">🔥 專屬處刑演出【${tpl.ultTitle}】</div>
          <div style="color:#cfc7b8;">吃子或反殺時施展專屬水墨大絕特效，將敵方直接轟飛出場外！</div>
        </div>
      </div>`;
  }
  refreshAllSpriteCanvases();
}

// ---- 通用水墨彈窗 ----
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

// ---- 天道之塔 10 層（1F～8F 八卦殘局 ＋ 9F～10F 滿局） ----
let twinMapImgLoaded = false;
let towerEdificeLoaded = false;
let towerHasScrolledToBase = false;
let chamberActiveFloor = 1;
let chamberPatrolRaf = null;
let chamberPatrolState = null;

function openTowerEntry() {
  AudioManager.play('guqin');
  towerHasScrolledToBase = false;
  switchScene('tower');
}

function renderTowerScene() {
  const clearedSet = new Set(Array.isArray(saveData.towerCleared) ? saveData.towerCleared : []);
  const progEl = document.getElementById('towerProgressText');
  if (progEl) progEl.textContent = `1F～8F 殘局｜9F～10F 滿局｜11F 暗棋（已破 ${clearedSet.size}/11）`;

  const layer = document.getElementById('towerFloorHotspots');
  if (!layer) return;
  layer.innerHTML = '';

  const top11Pct = 14.5, bot1Pct = 86.5;
  const stepPct = (bot1Pct - top11Pct) / 10;

  for (let f = 11; f >= 1; f--) {
    const fl = DATA_TOWER_10.find(x => x.floor === f);
    if (!fl) continue;
    const isCleared = clearedSet.has(fl.floor);
    const shortName = fl.title.replace(/^.+?・/, '');
    const topPos = top11Pct + (11 - fl.floor) * stepPct;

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
        <span>${isCleared ? '破' : (fl.mode === 'dark' ? '暗棋' : (fl.mode === 'puzzle' ? '殘局' : '滿局'))}</span>
      </span>`;
    layer.appendChild(btn);
  }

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
  AudioManager.play('guqin');

  const clearedSet = new Set(Array.isArray(saveData.towerCleared) ? saveData.towerCleared : []);
  const isCleared = clearedSet.has(fl.floor);
  const hexObj = fl.startHex ? DATA_HEXAGRAMS.find(h => h.id === fl.startHex) : null;
  const bossId = fl.bossHero || 'p_kong';
  const bossTpl = DATA_UNITS[bossId] || DATA_UNITS.p_kong;
  const bossPt = PIECE_TYPES[bossTpl.pieceType];

  document.getElementById('chamberFloorTag').textContent = `${fl.floor}F`;
  document.getElementById('chamberTitle').textContent = `${fl.icon} ${fl.title}`;
  document.getElementById('chamberClearSeal').style.display = isCleared ? 'inline-flex' : 'none';
  document.getElementById('chamberHexLine').textContent = hexObj
    ? `鎖定天時・${hexObj.name}（${hexObj.ruleTitle}）`
    : (fl.mode === 'dark' ? '4×8 半盤暗棋・30名將＋2空格・暗棋八純卦' : '完整 15v15・開局隨機天時・每 4 手輪轉八純卦');
  document.getElementById('chamberTipText').textContent = fl.tip;
  document.getElementById('chamberLeftPillar').textContent = `守關${bossPt.stamp}・${bossTpl.name}`;
  document.getElementById('chamberRightPillar').textContent = fl.sub.replace(/・/g, '｜');
  document.getElementById('chamberWallGlow').style.background = `radial-gradient(circle at 50% 40%, ${fl.color || '#ecd29b'} 0%, transparent 72%)`;
  document.getElementById('chamberShrineLabel').textContent = fl.mode === 'puzzle' ? '本層敵陣守關棋將（點擊查絕技）' : '完整 15 位孔門棋將全軍出陣';
  document.getElementById('chamberAuraStrip').innerHTML = hexObj
    ? `☯ <strong>本層卦律【${hexObj.shortName}】</strong>：${hexObj.desc}`
    : `⚔ <strong>規則</strong>：吃掉對方【帥・孔子】即勝！善用反殺預告與切卦！`;
  document.getElementById('chamberBossNameplate').textContent = `👑 守關主將・${bossTpl.name}（${bossPt.stamp}）`;
  document.getElementById('chamberFightBtn').textContent = isCleared ? '⚔ 再次挑戰此層' : (fl.mode === 'dark' ? '🌑 進入半盤暗棋' : (fl.mode === 'puzzle' ? '⚔ 進入殘局破陣' : '⚔ 展開 15v15 對弈'));

  const previewList = fl.mode === 'puzzle'
    ? (fl.enemySetup || []).map(x => x.id).slice(0, 5)
    : ['p_kong', 'p_lu', 'p_zixia', 'p_zhonggong', 'p_agu'];
  document.getElementById('chamberRosterRow').innerHTML = previewList.map(hid => {
    const t = DATA_UNITS[hid];
    if (!t) return '';
    const isB = (hid === bossId);
    return `
      <button type="button" class="chamber-hero-token${isB ? ' is-boss' : ''}" onclick="openHeroQuickPreview('${hid}')">
        ${isB ? '<span class="chamber-hero-crown">👑</span>' : ''}
        ${buildAvatarHtml(hid, 'sm', false)}
        <span class="chamber-hero-name">${PIECE_TYPES[t.pieceType].stamp}·${t.name}</span>
      </button>`;
  }).join('');

  document.getElementById('towerChamberModal').classList.add('show');
  refreshAllSpriteCanvases();
  startChamberBossPatrol(bossId, fl);
}

function closeTowerChamberModal() {
  stopChamberBossPatrol();
  const modal = document.getElementById('towerChamberModal');
  if (modal) modal.classList.remove('show');
}
function enterTowerChamberChallenge() {
  const f = chamberActiveFloor || 1;
  closeTowerChamberModal();
  startTowerFloor(f);
}
function stopChamberBossPatrol() {
  if (chamberPatrolRaf) { cancelAnimationFrame(chamberPatrolRaf); chamberPatrolRaf = null; }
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
    const sx = (fIdx % 6) * 128, sy = Math.floor(fIdx / 6) * 128;
    const ctx = cvs.getContext('2d');
    ctx.imageSmoothingEnabled = false;
    ctx.clearRect(0, 0, 128, 128);
    ctx.drawImage(sheet, sx, sy, 128, 128, 0, 0, 128, 128);
  } else {
    cvs.style.display = 'none';
    if (fb) { fb.style.display = 'flex'; fb.style.backgroundColor = tpl.color; fb.textContent = tpl.char; }
  }
}
function showChamberBossBubble(text, durationMs = 1500) {
  const bub = document.getElementById('chamberBossBubble');
  if (!bub) return;
  bub.textContent = text; bub.classList.add('show');
  if (chamberPatrolState) chamberPatrolState.bubbleUntil = performance.now() + durationMs;
}
function triggerChamberBossEmote() {
  if (!chamberPatrolState) return;
  const st = chamberPatrolState;
  st.mode = 'emote'; st.animName = Math.random() < 0.5 ? 'attack' : 'cast';
  st.animFrame = 0; st.animTimer = 0; st.emoteRemain = 0.72;
  AudioManager.play(st.animName === 'attack' ? 'slash' : 'guqin');
  showChamberBossBubble(`${st.shortTitle}，請賜教！`, 1500);
}
function startChamberBossPatrol(heroId, floorObj) {
  stopChamberBossPatrol();
  const area = document.getElementById('chamberPatrolArea');
  const actor = document.getElementById('chamberBossActor');
  const bub = document.getElementById('chamberBossBubble');
  if (!area || !actor) return;
  if (bub) bub.classList.remove('show');
  const tpl = DATA_UNITS[heroId] || DATA_UNITS.p_kong;
  chamberPatrolState = {
    heroId, bossName: tpl.name, shortTitle: (floorObj.title || '').replace(/^.+?・/, ''),
    x: 0, dir: 1, speed: 68, mode: 'walk', idleRemain: 0, emoteRemain: 0,
    animName: 'walk', animFrame: 0, animTimer: 0, bubbleUntil: 0, lastTs: 0
  };
  const step = (ts) => {
    const st = chamberPatrolState; if (!st) return;
    if (!st.lastTs) st.lastTs = ts;
    const dt = Math.min(0.05, (ts - st.lastTs) / 1000); st.lastTs = ts;
    const maxOffset = Math.max(48, Math.min(130, ((area.clientWidth || 340) - 116) / 2));
    if (st.mode === 'walk') {
      st.animName = 'walk'; st.x += st.dir * st.speed * dt;
      if (st.x >= maxOffset) { st.x = maxOffset; st.mode = 'idle'; st.idleRemain = 1.1; st.animName = 'idle'; st.animFrame = 0; }
      else if (st.x <= -maxOffset) { st.x = -maxOffset; st.mode = 'idle'; st.idleRemain = 1.1; st.animName = 'idle'; st.animFrame = 0; }
    } else if (st.mode === 'idle') {
      st.idleRemain -= dt;
      if (st.idleRemain <= 0) { st.dir = -st.dir; st.mode = 'walk'; st.animName = 'walk'; st.animFrame = 0; }
    } else if (st.mode === 'emote') {
      st.emoteRemain -= dt;
      if (st.emoteRemain <= 0) { st.mode = 'walk'; st.animName = 'walk'; st.animFrame = 0; }
    }
    const def = ANIM_DEFS[st.animName] || ANIM_DEFS.idle;
    st.animTimer += dt;
    if (st.animTimer >= 1 / def.fps) { st.animTimer -= 1 / def.fps; st.animFrame = (st.animFrame + 1) % def.count; }
    const bobY = (st.mode === 'walk') ? Math.abs(Math.sin(ts * 0.012)) * -3 : 0;
    actor.style.transform = `translate3d(${st.x.toFixed(1)}px, ${bobY.toFixed(1)}px, 0)`;
    actor.classList.toggle('facing-left', st.dir < 0);
    drawChamberBossFrame(st.heroId, st.animName, st.animFrame);
    if (bub && st.bubbleUntil > 0 && ts >= st.bubbleUntil) { bub.classList.remove('show'); st.bubbleUntil = 0; }
    chamberPatrolRaf = requestAnimationFrame(step);
  };
  chamberPatrolRaf = requestAnimationFrame(step);
}

// ---- 社群內建瀏覽器阻擋與核心圖檔預載 ----
let detectedIabInfo = null;
function getCleanGameUrl() {
  try { const u = new URL(window.location.href); u.searchParams.delete('openExternalBrowser'); u.searchParams.delete('testBlock'); return u.toString(); }
  catch (e) { return window.location.href; }
}
function detectBlockedInAppBrowser() {
  const ua = navigator.userAgent || navigator.vendor || window.opera || '';
  const isAndroid = /Android/i.test(ua);
  const isIOS = /iPhone|iPad|iPod/i.test(ua);
  let testMode = '';
  try { testMode = (new URLSearchParams(window.location.search).get('testBlock') || '').toLowerCase(); } catch (e) {}
  if (testMode === 'line' || /Line\/|\bLIFF\b/i.test(ua)) return { key: 'line', name: 'LINE 內建瀏覽器', isAndroid, isIOS, guideHtml: '請點擊右下角「⋮」→「使用預設瀏覽器開啟」。' };
  if (testMode === 'threads' || /Barcelona|Threads/i.test(ua)) return { key: 'threads', name: 'Threads 內建瀏覽器', isAndroid, isIOS, guideHtml: '請點擊右上角「⋯」→「在瀏覽器中開啟」。' };
  if (testMode === 'ig' || /Instagram/i.test(ua)) return { key: 'ig', name: 'Instagram 內建瀏覽器', isAndroid, isIOS, guideHtml: '請點擊右上角「⋯」→「在外部瀏覽器中開啟」。' };
  if (testMode === 'fb' || /FBAN|FBAV|FB_IAB|FBIOS|FB4A|Messenger/i.test(ua)) return { key: 'fb', name: 'Facebook 內建瀏覽器', isAndroid, isIOS, guideHtml: '請點擊右上角「⋯」→「在外部瀏覽器中開啟」。' };
  return null;
}
function tryOpenExternalBrowser() {
  if (!detectedIabInfo) return;
  const cleanUrl = getCleanGameUrl();
  if (detectedIabInfo.key === 'line') {
    try { const u = new URL(cleanUrl); u.searchParams.set('openExternalBrowser', '1'); window.location.replace(u.toString()); return; } catch (e) {}
  }
  if (detectedIabInfo.isAndroid && /^https?:\/\//i.test(cleanUrl)) {
    const scheme = cleanUrl.startsWith('https://') ? 'https' : 'http';
    window.location.href = `intent://${cleanUrl.replace(/^https?:\/\//i, '')}#Intent;scheme=${scheme};action=android.intent.action.VIEW;end`;
    return;
  }
  copyGameUrlForExternal();
}
function copyGameUrlForExternal() {
  const url = getCleanGameUrl();
  const toast = document.getElementById('iabCopyToast');
  const ok = () => { if (toast) toast.textContent = '✅ 網址已複製！請貼至 Safari 或 Chrome 開啟。'; };
  if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(url).then(ok).catch(() => {});
}

function loadImageWithCandidates(candidates) {
  return new Promise(resolve => {
    let idx = 0;
    const tryNext = () => {
      if (idx >= candidates.length) { resolve({ ok: false, img: null, src: null }); return; }
      const src = candidates[idx++];
      const img = new Image();
      img.onload = () => {
        if (typeof img.decode === 'function') img.decode().catch(() => {}).finally(() => resolve({ ok: true, img, src }));
        else resolve({ ok: true, img, src });
      };
      img.onerror = tryNext;
      img.src = src;
    };
    tryNext();
  });
}

function initGameOrBlockInAppBrowser() {
  detectedIabInfo = detectBlockedInAppBrowser();
  if (detectedIabInfo) {
    const bootEl = document.getElementById('bootLoader'); if (bootEl) bootEl.style.display = 'none';
    const shell = document.querySelector('.mobile-shell'); if (shell) shell.style.display = 'none';
    const blocker = document.getElementById('iabBlocker');
    if (blocker) {
      document.getElementById('iabAppBadge').textContent = `偵測到：${detectedIabInfo.name}`;
      document.getElementById('iabGuideBox').innerHTML = detectedIabInfo.guideHtml;
      document.getElementById('iabUrlBox').textContent = getCleanGameUrl();
      blocker.classList.add('show');
    }
    return;
  }
  const shellInit = document.querySelector('.mobile-shell');
  if (shellInit) shellInit.classList.add('in-map');
  updateGlobalNav();
  runStrictAssetPreloader();
}

async function runStrictAssetPreloader() {
  const loaderEl = document.getElementById('bootLoader');
  const fillEl = document.getElementById('bootProgressFill');
  const pctEl = document.getElementById('bootProgressPct');
  const cntEl = document.getElementById('bootProgressCount');
  const lblEl = document.getElementById('bootProgressLabel');
  const slowEl = document.getElementById('bootSlowBox');

  const tasks = [
    {
      label: '春秋雙塔輿圖',
      run: async () => {
        const res = await loadImageWithCandidates(['assets/sprites/map_twin_towers.png', 'assets/sprites/map_twin_towers.jpg', 'assets/map_twin_towers.png']);
        const el = document.getElementById('twinMapBgImg');
        if (res.ok && el) { twinMapImgLoaded = true; el.src = res.src; el.style.display = 'block'; }
        else if (el) el.style.display = 'none';
      }
    },
    {
      label: '天道十重寶塔',
      run: async () => {
        const res = await loadImageWithCandidates(['assets/sprites/tower_10f.png', 'assets/tower_10f.png']);
        const el = document.getElementById('towerEdificeImg');
        const st = document.getElementById('towerEdificeStage');
        if (res.ok && el) { towerEdificeLoaded = true; el.src = res.src; el.style.display = 'block'; if (st) st.classList.remove('img-missing'); }
        else if (el) { el.style.display = 'none'; if (st) st.classList.add('img-missing'); }
      }
    },
    {
      label: '八純卦地磚圖集',
      run: async () => {
        const res = await loadImageWithCandidates(['assets/sprites/hex_tiles.jpg', 'assets/sprites/hex_tiles.png']);
        const vp = document.getElementById('boardViewport');
        if (res.ok) { document.documentElement.style.setProperty('--hex-tile-img', `url("${res.src}")`); if (vp) vp.classList.add('has-hex-tiles'); }
      }
    },
    ...ALL_PLAYER_IDS.map(tplKey => ({
      label: `${DATA_UNITS[tplKey].name}精靈圖`,
      run: async () => {
        const res = await loadImageWithCandidates([DATA_UNITS[tplKey].spriteSheetKey]);
        if (res.ok && res.img) autoLoadedSprites[tplKey] = processChromaKeyToCanvas(res.img);
      }
    }))
  ];

  const total = tasks.length;
  let done = 0;
  const updateUi = (latest) => {
    const pct = Math.round((done / total) * 100);
    if (fillEl) fillEl.style.width = `${pct}%`;
    if (pctEl) pctEl.textContent = `${pct}%`;
    if (cntEl) cntEl.textContent = `${done}/${total}`;
    if (lblEl && latest) lblEl.textContent = done >= total ? '卷軸就緒・即刻開弈！' : `已載入：${latest}`;
  };
  updateUi('');
  const slowTimer = setTimeout(() => { if (done < total && slowEl) slowEl.style.display = 'flex'; }, 10000);
  await Promise.all(tasks.map(t => t.run().catch(() => {}).finally(() => { done++; updateUi(t.label); })));
  clearTimeout(slowTimer);
  if (slowEl) slowEl.style.display = 'none';
  updateUi('全部完成');
  refreshAllSpriteCanvases();
  setTimeout(() => {
    if (loaderEl) { loaderEl.classList.add('hide'); setTimeout(() => { loaderEl.style.display = 'none'; }, 360); }
    if (typeof checkPendingOnlineReconnect === 'function') setTimeout(() => checkPendingOnlineReconnect(), 300);
  }, 220);
}
