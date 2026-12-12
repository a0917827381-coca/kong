function setBoardDimensions(cols, rows, isDark) {
  COLS = cols;
  ROWS = rows;
  WORLD_W = COLS * TILE_PX;
  WORLD_H = ROWS * TILE_PX;
  const vp = document.getElementById('boardViewport');
  if (vp) vp.classList.toggle('is-dark-chess', Boolean(isDark));
  ['cameraLayer', 'boardWrapper', 'gridLayer', 'unitCanvas', 'vfxCanvas'].forEach(id => {
    const el = document.getElementById(id);
    if (el) el.classList.toggle('dark-mode', Boolean(isDark));
  });
  const uCvs = document.getElementById('unitCanvas');
  if (uCvs) { uCvs.width = WORLD_W; uCvs.height = WORLD_H; unitCanvasCtx = null; }
  const vCvs = document.getElementById('vfxCanvas');
  if (vCvs) { vCvs.width = Math.round(WORLD_W / 2); vCvs.height = Math.round(WORLD_H / 2); }
  const svg = document.getElementById('xqBoardSvg');
  if (svg) svg.setAttribute('viewBox', `0 0 ${WORLD_W} ${WORLD_H}`);
  tileDomPool = null;
  const gl = document.getElementById('gridLayer');
  if (gl) gl.innerHTML = '';
}

// 《論語象棋・墨韻》v5.0 — 9×10 攝影機、60fps 幀機、擊飛出場、15 名將處刑大絕特效與棋盤渲染

let camZoomMode = 'closeup'; // 'closeup' | 'overview'
let camX = 0, camY = 0, camScale = 1;
let camTargetX = null, camTargetY = null;
let camVelX = 0, camVelY = 0;
let camDragActive = false, camDragMoved = false;
let camPointerId = null, camStartClientX = 0, camStartClientY = 0, camLastClientX = 0, camLastClientY = 0, camLastTs = 0;

let cachedVpW = 0, cachedVpH = 0;
let cachedCamLayer = null, cachedThreatLayer = null;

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
    return Math.min(w / WORLD_W, h / WORLD_H);
  }
  return w / (TILE_PX * 4.2);
}
function clampCamera(x, y) {
  const { w, h } = getViewportSize();
  const scaledW = WORLD_W * camScale;
  const scaledH = WORLD_H * camScale;
  let cx = x, cy = y;
  if (scaledW <= w) cx = (w - scaledW) / 2;
  else cx = Math.min(0, Math.max(w - scaledW, cx));
  if (scaledH <= h) cy = (h - scaledH) / 2;
  else cy = Math.min(10, Math.max(h - scaledH - 20, cy));
  return { x: cx, y: cy };
}
function applyCameraTransform() {
  const cl = cachedCamLayer || (cachedCamLayer = document.getElementById('cameraLayer'));
  if (!cl) return;
  cl.style.transform = `translate3d(${camX.toFixed(1)}px, ${camY.toFixed(1)}px, 0) scale(${camScale.toFixed(4)})`;
  renderThreatIndicators();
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
function focusCameraOnWorld(worldCX, worldCY, immediate = false) {
  if (camZoomMode === 'overview') return;
  camScale = computeCameraScale();
  const { w, h } = getViewportSize();
  const desired = clampCamera(w / 2 - worldCX * camScale, h / 2 - worldCY * camScale);
  camVelX = 0; camVelY = 0;
  if (immediate) {
    camX = desired.x; camY = desired.y;
    camTargetX = null; camTargetY = null;
    applyCameraTransform();
  } else {
    camTargetX = desired.x; camTargetY = desired.y;
  }
}
function toggleCameraZoom() {
  camZoomMode = (camZoomMode === 'closeup') ? 'overview' : 'closeup';
  const btn = document.getElementById('btnZoomToggle');
  if (btn) {
    btn.textContent = camZoomMode === 'overview' ? '🔎特寫' : '🔍全盤';
    btn.classList.toggle('overview', camZoomMode === 'overview');
  }
  camScale = computeCameraScale();
  const sel = getUnitById(selectedUnitId) || units.find(u => isMyFriendlyUnit(u) && u.alive && u.heroId === 'p_kong');
  if (camZoomMode === 'overview') {
    const c = clampCamera(0, 0);
    camX = c.x; camY = c.y; camTargetX = null; camTargetY = null;
    applyCameraTransform();
  } else if (sel) {
    focusCameraOn(sel.r, sel.c, true);
  } else {
    focusCameraOn(5, 4, true);
  }
}
function resizeBoard() {
  if (currentScene !== 'battle') return;
  refreshViewportCache();
  camScale = computeCameraScale();
  const cl = clampCamera(camX, camY);
  camX = cl.x; camY = cl.y;
  applyCameraTransform();
}
window.addEventListener('resize', resizeBoard);

function tickCameraMotion() {
  if (currentScene !== 'battle') return;
  let moved = false;
  if (camTargetX !== null && camTargetY !== null && !camDragActive) {
    const dx = camTargetX - camX, dy = camTargetY - camY;
    if (Math.hypot(dx, dy) < 0.8) {
      camX = camTargetX; camY = camTargetY; camTargetX = null; camTargetY = null;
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
    new ResizeObserver(() => { if (currentScene === 'battle') resizeBoard(); }).observe(vp);
  }
  vp.addEventListener('pointerdown', e => {
    if (e.button !== 0 && e.pointerType === 'mouse') return;
    if (e.target.closest('.preview-banner, .threat-pill, .overlay, .yinyang-div-overlay, .online-wait-toast')) return;
    camPointerId = e.pointerId;
    camDragActive = true; camDragMoved = false;
    camStartClientX = camLastClientX = e.clientX;
    camStartClientY = camLastClientY = e.clientY;
    camLastTs = performance.now();
    camVelX = 0; camVelY = 0; camTargetX = null; camTargetY = null;
    try { vp.setPointerCapture(e.pointerId); } catch (err) {}
  });
  vp.addEventListener('pointermove', e => {
    if (!camDragActive || e.pointerId !== camPointerId) return;
    if (Math.hypot(e.clientX - camStartClientX, e.clientY - camStartClientY) >= 8) camDragMoved = true;
    if (camDragMoved && camZoomMode === 'closeup') {
      const dx = e.clientX - camLastClientX, dy = e.clientY - camLastClientY;
      const cl = clampCamera(camX + dx, camY + dy);
      camX = cl.x; camY = cl.y;
      const now = performance.now(), dt = Math.max(8, now - camLastTs);
      camVelX = dx * (16 / dt); camVelY = dy * (16 / dt);
      camLastTs = now;
      applyCameraTransform();
    }
    camLastClientX = e.clientX; camLastClientY = e.clientY;
  });
  const finishPointer = e => {
    if (!camDragActive || e.pointerId !== camPointerId) return;
    camDragActive = false;
    try { vp.releasePointerCapture(e.pointerId); } catch (err) {}
    if (!camDragMoved) {
      const rect = vp.getBoundingClientRect();
      const wx = (e.clientX - rect.left - camX) / camScale;
      const wy = (e.clientY - rect.top - camY) / camScale;
      const vc = Math.floor(wx / TILE_PX), vr = Math.floor(wy / TILE_PX);
      if (vr >= 0 && vr < ROWS && vc >= 0 && vc < COLS) {
        const lp = fromViewPos(vr, vc);
        onTileClick(lp.r, lp.c);
      }
    }
  };
  vp.addEventListener('pointerup', finishPointer);
  vp.addEventListener('pointercancel', finishPointer);

  // 鎖定棋盤區域的瀏覽器預設觸控捲動與下拉重整（iOS Safari / Android Chrome）
  vp.addEventListener('touchmove', e => {
    if (e.target.closest('.overlay, .modal-sheet')) return;
    if (e.cancelable) e.preventDefault();
  }, { passive: false });

  initMobileSwipeBackGuard();
}

let _mobileSwipeGuardBound = false;
function initMobileSwipeBackGuard() {
  if (_mobileSwipeGuardBound) return;
  _mobileSwipeGuardBound = true;
  // 針對 iOS Safari 邊緣左／右滑觸發上一頁／下一頁：在左右 32px 邊緣攔截 touchstart
  document.addEventListener('touchstart', e => {
    if (currentScene !== 'battle') return;
    if (!e.touches || e.touches.length !== 1) return;
    if (e.target.closest('.modal-sheet, .ink-dialog-card, .log-box, input, textarea, button')) return;
    const x = e.touches[0].clientX;
    const w = window.innerWidth || document.documentElement.clientWidth || 400;
    if (x <= 32 || x >= w - 32) {
      if (e.cancelable) e.preventDefault();
    }
  }, { passive: false });
}

let _guardToastTimer = null;
function showBriefToast(msg, dur = 2000) {
  const el = document.getElementById('xqGuardToast');
  if (!el) return;
  el.textContent = msg;
  el.classList.add('show');
  if (_guardToastTimer) clearTimeout(_guardToastTimer);
  _guardToastTimer = setTimeout(() => {
    el.classList.remove('show');
    _guardToastTimer = null;
  }, dur);
}

// ---- 擊飛出場動畫系統（不留透明屍體，被吃直接翻滾轟飛出畫面） ----
let flyingCorpses = [];

function launchKnockbackCorpse(unit, fromR, fromC) {
  const vpU = toViewPos(unit.r, unit.c);
  const vpF = toViewPos(fromR, fromC);
  let dx = vpU.c - vpF.c, dy = vpU.r - vpF.r;
  if (dx === 0 && dy === 0) { dx = (Math.random() < 0.5 ? -1 : 1); dy = -1; }
  const len = Math.hypot(dx, dy) || 1;
  const nx = dx / len, ny = dy / len;
  flyingCorpses.push({
    heroId: unit.heroId,
    char: unit.char,
    color: unit.color,
    facingLeft: isBoardFlipped() ? !unit.facingLeft : unit.facingLeft,
    x: vpU.c * TILE_PX + 64,
    y: vpU.r * TILE_PX + 54,
    vx: nx * 920 + (Math.random() - 0.5) * 180,
    vy: ny * 760 - 420,
    gravity: 1550,
    rot: 0,
    vrot: (nx >= 0 ? 1 : -1) * 11.5,
    t: 0,
    dur: 0.72
  });
  unitCanvasDirty = true;
}

// ---- 60fps 主動畫循環 ----
let animLoopRunning = false, lastFrameTs = 0, hitstopUntil = 0;
let globalIdleTimer = 0, globalIdleFrame = 0;
let unitCanvasCtx = null, unitCanvasDirty = true;

function startAnimLoop() {
  if (!animLoopRunning) {
    animLoopRunning = true;
    requestAnimationFrame(tickAnimations);
  }
}

function tickAnimations(ts) {
  if (!lastFrameTs) lastFrameTs = ts;
  const dt = Math.min(0.05, (ts - lastFrameTs) / 1000);
  lastFrameTs = ts;

  if (currentScene === 'battle') {
    const notFrozen = ts >= hitstopUntil;
    let idleTicked = false;
    if (notFrozen) {
      globalIdleTimer += dt;
      if (globalIdleTimer >= 0.2) {
        globalIdleTimer -= 0.2;
        globalIdleFrame = (globalIdleFrame + 1) % ANIM_DEFS.idle.count;
        idleTicked = true;
      }
    }

    // 更新存活棋子位置與幀動畫
    for (let i = 0; i < units.length; i++) {
      const u = units[i];
      if (!u.alive) continue;
      if (u._glide) {
        const g = u._glide;
        g.elapsed += dt;
        const prog = g.dur > 0 ? Math.min(1, g.elapsed / g.dur) : 1;
        const ease = 1 - Math.pow(1 - prog, 2);
        u.visX = g.x0 + (g.x1 - g.x0) * ease;
        const arc = g.isArc ? (-Math.sin(prog * Math.PI) * 52) : 0;
        u.visY = g.y0 + (g.y1 - g.y0) * ease + arc;
        unitCanvasDirty = true;
        syncUnitHudPos(u, u.visX, u.visY, true);
        focusCameraOnWorld(u.visX + 64, u.visY + 64, false);
        if (prog >= 1) {
          u.visX = g.x1; u.visY = g.y1;
          syncUnitHudPos(u, u.visX, u.visY, false);
          const cb = g.onDone;
          u._glide = null;
          if (cb) cb();
        }
      } else {
        const vp = toViewPos(u.r, u.c);
        const tx = vp.c * TILE_PX, ty = vp.r * TILE_PX;
        if (u.visX === undefined) { u.visX = tx; u.visY = ty; }
        if (Math.abs(tx - u.visX) > 0.5 || Math.abs(ty - u.visY) > 0.5) {
          const lerp = 1 - Math.exp(-14 * dt);
          u.visX += (tx - u.visX) * lerp;
          u.visY += (ty - u.visY) * lerp;
          unitCanvasDirty = true;
          syncUnitHudPos(u, u.visX, u.visY, true);
        } else if (u.visX !== tx || u.visY !== ty) {
          u.visX = tx; u.visY = ty;
          unitCanvasDirty = true;
          syncUnitHudPos(u, u.visX, u.visY, false);
        }
      }
      if (u.hitFlashUntil > ts || u.shakeUntil > ts) unitCanvasDirty = true;
      else if (u.hitFlashUntil > 0 || u.shakeUntil > 0) { u.hitFlashUntil = 0; u.shakeUntil = 0; unitCanvasDirty = true; }

      if (!notFrozen) continue;
      const st = u.animState || 'idle';
      if (st === 'idle') {
        if (idleTicked) { u.animFrame = globalIdleFrame; unitCanvasDirty = true; }
      } else {
        const def = ANIM_DEFS[st] || ANIM_DEFS.idle;
        u.animTimer = (u.animTimer || 0) + dt;
        if (u.animTimer >= 1 / def.fps) {
          u.animTimer -= 1 / def.fps;
          u.animFrame = (u.animFrame || 0) + 1;
          if (u.animFrame >= def.count) {
            if (def.loop) u.animFrame = 0;
            else { u.animState = 'idle'; u.animFrame = globalIdleFrame; }
          }
          unitCanvasDirty = true;
        }
      }
    }

    // 更新擊飛出場的角色
    if (flyingCorpses.length > 0 && notFrozen) {
      for (let i = flyingCorpses.length - 1; i >= 0; i--) {
        const fc = flyingCorpses[i];
        fc.t += dt;
        fc.x += fc.vx * dt;
        fc.y += fc.vy * dt;
        fc.vy += fc.gravity * dt;
        fc.rot += fc.vrot * dt;
        if (Math.random() < 0.45) {
          VfxEngine.addParticles(fc.x, fc.y, 1, { colors: ['#0e0f10', '#c83e37', '#ecd29b'], speedMin: 30, speedMax: 110, life: 0.25 });
        }
        if (fc.t >= fc.dur) flyingCorpses.splice(i, 1);
      }
      unitCanvasDirty = true;
    }

    if (unitCanvasDirty) renderUnitCanvas(ts);
    VfxEngine.updateAndRender(dt);
  }
  tickCameraMotion();
  requestAnimationFrame(tickAnimations);
}

function triggerHitstop(ms = 60) { hitstopUntil = performance.now() + ms; }
function triggerCameraShake(px = 5, ms = 200, dirX = 0, dirY = 0) {
  const wrap = document.getElementById('boardWrapper');
  if (!wrap) return;
  const start = performance.now();
  const hasDir = (dirX !== 0 || dirY !== 0);
  function step(now) {
    const el = now - start;
    if (el < ms) {
      const decay = 1 - el / ms;
      const ox = hasDir ? (dirX * px * decay * Math.cos(el * 0.06)) : ((Math.random() * 2 - 1) * px * decay);
      const oy = hasDir ? (dirY * px * decay * Math.cos(el * 0.06)) : ((Math.random() * 2 - 1) * px * decay);
      wrap.style.transform = `translate3d(${ox.toFixed(1)}px,${oy.toFixed(1)}px,0)`;
      requestAnimationFrame(step);
    } else {
      wrap.style.transform = '';
    }
  }
  requestAnimationFrame(step);
}
function triggerImpactFrame() {
  const sLayer = document.getElementById('screenVfxLayer');
  if (!sLayer) return;
  const f = document.createElement('div');
  f.className = 'impact-flash';
  sLayer.appendChild(f);
  setTimeout(() => f.remove(), 95);
}
function setUltSpotlight(on) {
  const vp = document.getElementById('boardViewport');
  if (vp) vp.classList.toggle('ult-spotlight', Boolean(on));
}

function playCutin(unit, titleText, subText = '無雙處刑') {
  return new Promise(resolve => {
    const sLayer = document.getElementById('screenVfxLayer');
    if (!sLayer || !unit) { resolve(); return; }
    sLayer.querySelectorAll('.cutin-backdrop').forEach(el => el.remove());
    const tpl = DATA_UNITS[unit.heroId];
    const glyph = tpl?.ultGlyph || unit.char || '絕';
    const wrap = document.createElement('div');
    wrap.className = 'cutin-backdrop';
    wrap.innerHTML = `
      <div class="cutin-bg-glyph">${glyph}</div>
      <div class="cutin-band">
        <div class="cutin-portraits">${buildAvatarHtml(unit.heroId, 'lg', false)}</div>
        <div class="cutin-text">
          <div class="cutin-sub">${subText}</div>
          <div class="cutin-title">${titleText}</div>
        </div>
        <span class="cutin-seal">${glyph}</span>
      </div>`;
    sLayer.appendChild(wrap);
    refreshAllSpriteCanvases();
    setTimeout(() => { wrap.remove(); resolve(); }, 760);
  });
}

function showCenterBanner(title, sub, cls = 'player', dur = 820) {
  return new Promise(resolve => {
    const sLayer = document.getElementById('screenVfxLayer');
    if (!sLayer) { resolve(); return; }
    sLayer.querySelectorAll('.turn-banner').forEach(el => el.remove());
    const div = document.createElement('div');
    div.className = `turn-banner ${cls}`;
    div.innerHTML = `<div class="turn-banner-title">${title}</div><div class="turn-banner-sub">${sub}</div>`;
    sLayer.appendChild(div);
    setTimeout(() => { div.remove(); resolve(); }, dur);
  });
}

// ---- VfxEngine 60fps 水墨特效引擎 ----
const VfxEngine = {
  effects: [], particles: [], remnants: [], hasDrawn: false,
  tileCenter(r, c) {
    const vp = toViewPos(r, c);
    return { x: vp.c * TILE_PX + 64, y: vp.r * TILE_PX + 64 };
  },
  clear() {
    this.effects.forEach(e => { if (e.onArrive) try { e.onArrive(); } catch (err) {} });
    this.effects = []; this.particles = []; this.remnants = [];
    const cvs = document.getElementById('vfxCanvas');
    if (cvs) cvs.getContext('2d').clearRect(0, 0, cvs.width, cvs.height);
    this.hasDrawn = false;
  },
  spawnGroundScar(r, c, kind = 'crack', color = '#d4af6a', dur = 1.2) {
    if (isEcoVfx()) return;
    const p = this.tileCenter(r, c);
    if (this.remnants.length >= 10) this.remnants.shift();
    this.remnants.push({ x: p.x, y: p.y, kind, color, t: 0, dur, seed: Math.random() * 6.28 });
  },
  spawnInkGlyph(r, c, ch, color = '#ecd29b', dur = 0.72) {
    const p = this.tileCenter(r, c);
    this.effects.push({ type: 'inkGlyph', x: p.x, y: p.y, ch, color, t: 0, dur });
  },
  spawnBambooSlip(r, c, color = '#ecd29b') {
    const p = this.tileCenter(r, c);
    this.effects.push({ type: 'bambooSlip', x: p.x, y: p.y, color, t: 0, dur: 0.42 });
  },
  addParticles(x, y, count, opts = {}) {
    const eco = isEcoVfx();
    const maxCap = eco ? 24 : 56;
    const n = eco ? Math.max(2, Math.ceil(count * 0.45)) : count;
    if (this.particles.length + n > maxCap) this.particles.splice(0, Math.min(this.particles.length, this.particles.length + n - maxCap));
    const colors = opts.colors || ['#0e0f10', '#d4af6a', '#c83e37', '#eae3d5'];
    for (let i = 0; i < n; i++) {
      const ang = opts.baseAngle !== undefined ? (opts.baseAngle + (Math.random() - 0.5) * (opts.spread || 1.4)) : (Math.random() * Math.PI * 2);
      const spd = (opts.speedMin || 70) + Math.random() * ((opts.speedMax || 260) - (opts.speedMin || 70));
      this.particles.push({
        x: x + (Math.random() - 0.5) * 16, y: y + (Math.random() - 0.5) * 16,
        vx: Math.cos(ang) * spd, vy: Math.sin(ang) * spd + (opts.vyBias || 0),
        size: (opts.sizeMin || 3) + Math.random() * ((opts.sizeMax || 8) - (opts.sizeMin || 3)),
        color: colors[Math.floor(Math.random() * colors.length)],
        t: 0, dur: (opts.life || 0.38) * (0.75 + Math.random() * 0.5),
        gravity: opts.gravity || 0, shape: opts.shape || 'dot',
        rot: Math.random() * 6.28, vrot: (Math.random() - 0.5) * 8
      });
    }
  },
  spawnSlash(r, c, angle = 0, color = '#ecd29b', isUlt = false) {
    const p = this.tileCenter(r, c);
    this.effects.push({ type: 'slash', x: p.x, y: p.y, angle, color, radius: isUlt ? 96 : 66, t: 0, dur: isUlt ? 0.34 : 0.26 });
    this.addParticles(p.x, p.y, isUlt ? 16 : 10, { baseAngle: angle, colors: ['#0c0d0e', color, '#eae3d5'] });
  },
  spawnPierce(r1, c1, r2, c2, color = '#f0a45d') {
    const p1 = this.tileCenter(r1, c1), p2 = this.tileCenter(r2, c2);
    const angle = Math.atan2(p2.y - p1.y, p2.x - p1.x);
    this.effects.push({ type: 'pierce', x1: p1.x, y1: p1.y, x2: p2.x, y2: p2.y, angle, color, t: 0, dur: 0.3 });
    this.addParticles(p2.x, p2.y, 14, { baseAngle: angle, colors: ['#0c0d0e', color, '#fff5dc', '#c83e37'] });
  },
  spawnBeam(r1, c1, r2, c2, color = '#ecd29b', width = 56, dur = 0.56) {
    const p1 = this.tileCenter(r1, c1), p2 = this.tileCenter(r2, c2);
    this.effects.push({ type: 'beam', x1: p1.x, y1: p1.y, x2: p2.x, y2: p2.y, color, width, t: 0, dur });
    this.addParticles(p2.x, p2.y, 14, { colors: ['#0c0d0e', color, '#fff9ec', '#c83e37'] });
  },
  spawnSkyPillar(r, c, color = '#ecd29b', isThunder = false) {
    const p = this.tileCenter(r, c);
    this.effects.push({ type: 'skyPillar', x: p.x, y: p.y, color, isThunder, t: 0, dur: 0.48 });
    this.effects.push({ type: 'ripple', x: p.x, y: p.y, color, rings: 3, maxR: 108, t: 0, dur: 0.44 });
    this.addParticles(p.x, p.y, 18, { colors: ['#0b0c0d', color, '#fff9ec', '#d4af6a'], vyBias: -40 });
  },
  spawnCrossSlash(r, c, color = '#e0827c', isPetals = true) {
    const p = this.tileCenter(r, c);
    this.effects.push({ type: 'crossSlash', x: p.x, y: p.y, color, t: 0, dur: 0.36 });
    this.addParticles(p.x, p.y, 16, { colors: isPetals ? ['#c83e37', '#e0827c', '#ecd29b'] : ['#0b0c0d', color, '#fff9ec'], shape: isPetals ? 'petal' : 'dot' });
  },
  spawnClaw(r, c, color = '#c83e37') {
    const p = this.tileCenter(r, c);
    this.effects.push({ type: 'claw', x: p.x, y: p.y, color, t: 0, dur: 0.36 });
    this.addParticles(p.x, p.y, 14, { colors: ['#0c0d0e', color, '#ecd29b'] });
  },
  spawnRipple(r, c, color = '#ecd29b', rings = 3, isPetals = false) {
    const p = this.tileCenter(r, c);
    this.effects.push({ type: 'ripple', x: p.x, y: p.y, color, rings, maxR: 88, t: 0, dur: 0.44 });
    this.addParticles(p.x, p.y, 12, { colors: ['#0c0d0e', color, '#eae3d5'], shape: isPetals ? 'petal' : 'dot' });
  },
  spawnDomain(r, c, color = '#79c997', radiusTiles = 1.8) {
    const p = this.tileCenter(r, c);
    this.effects.push({ type: 'domain', x: p.x, y: p.y, color, maxR: radiusTiles * TILE_PX, t: 0, dur: 0.6 });
    this.addParticles(p.x, p.y, 16, { colors: [color, '#ecd29b', '#eae3d5'], vyBias: -70 });
  },
  spawnTaiji(r, c) {
    const p = this.tileCenter(r, c);
    this.effects.push({ type: 'taiji', x: p.x, y: p.y, t: 0, dur: 0.65 });
    this.addParticles(p.x, p.y, 20, { colors: ['#0b0c0d', '#f5efe2', '#ecd29b'] });
  },
  spawnDashTrail(r1, c1, r2, c2, color = '#8ec9c2') {
    const p1 = this.tileCenter(r1, c1), p2 = this.tileCenter(r2, c2);
    this.effects.push({ type: 'dashTrail', x1: p1.x, y1: p1.y, x2: p2.x, y2: p2.y, color, t: 0, dur: 0.34 });
  },
  spawnArrowRain(r, c, count = 20, color = '#f0a45d') {
    const center = this.tileCenter(r, c);
    for (let i = 0; i < count; i++) {
      const tx = center.x + (Math.random() - 0.5) * 260, ty = center.y + (Math.random() - 0.5) * 260;
      this.effects.push({ type: 'rainArrow', x1: tx - 180, y1: ty - 300, x2: tx, y2: ty, color: i % 3 === 0 ? '#ecd29b' : color, t: -(Math.random() * 0.2), dur: 0.18 });
    }
  },
  spawnDebris(r, c) {
    const p = this.tileCenter(r, c);
    this.addParticles(p.x, p.y, 16, { colors: ['#2b2925', '#4a4439', '#d4af6a', '#c83e37'], gravity: 420, vyBias: -130, shape: 'shard' });
  },
  updateAndRender(dt) {
    const cvs = document.getElementById('vfxCanvas');
    if (!cvs) return;
    if (!this.effects.length && !this.particles.length && !this.remnants.length) {
      if (this.hasDrawn) { cvs.getContext('2d').clearRect(0, 0, cvs.width, cvs.height); this.hasDrawn = false; }
      return;
    }
    const ctx = cvs.getContext('2d');
    ctx.clearRect(0, 0, cvs.width, cvs.height);
    this.hasDrawn = true;
    ctx.save(); ctx.scale(0.5, 0.5);

    for (let i = this.remnants.length - 1; i >= 0; i--) {
      const rm = this.remnants[i]; rm.t += dt;
      if (rm.t >= rm.dur) { this.remnants.splice(i, 1); continue; }
      ctx.save(); ctx.translate(rm.x, rm.y); ctx.globalAlpha = Math.max(0, 1 - rm.t / rm.dur) * 0.7;
      ctx.strokeStyle = '#070708'; ctx.lineWidth = 6; ctx.lineCap = 'round';
      for (let k = 0; k < 6; k++) {
        const a = rm.seed + k * 1.05;
        ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(Math.cos(a) * 52, Math.sin(a) * 52); ctx.stroke();
      }
      ctx.strokeStyle = rm.color; ctx.lineWidth = 2.2;
      for (let k = 0; k < 6; k++) {
        const a = rm.seed + k * 1.05;
        ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(Math.cos(a) * 46, Math.sin(a) * 46); ctx.stroke();
      }
      ctx.restore();
    }

    for (let i = this.effects.length - 1; i >= 0; i--) {
      const e = this.effects[i]; e.t += dt;
      if (e.t < 0) continue;
      const prog = Math.min(1, e.t / e.dur);
      ctx.save();
      if (e.type === 'beam') {
        const alpha = prog < 0.15 ? prog / 0.15 : (1 - Math.pow((prog - 0.15) / 0.85, 1.5));
        const w = e.width * (1 - prog * 0.65);
        ctx.globalAlpha = Math.max(0, alpha); ctx.lineCap = 'round';
        ctx.strokeStyle = '#090a0b'; ctx.lineWidth = w + 16;
        ctx.beginPath(); ctx.moveTo(e.x1, e.y1); ctx.lineTo(e.x2, e.y2); ctx.stroke();
        ctx.globalCompositeOperation = 'lighter';
        ctx.strokeStyle = e.color; ctx.lineWidth = w;
        ctx.beginPath(); ctx.moveTo(e.x1, e.y1); ctx.lineTo(e.x2, e.y2); ctx.stroke();
        ctx.strokeStyle = '#fffaf0'; ctx.lineWidth = Math.max(4, w * 0.35);
        ctx.beginPath(); ctx.moveTo(e.x1, e.y1); ctx.lineTo(e.x2, e.y2); ctx.stroke();
      } else if (e.type === 'skyPillar') {
        const alpha = prog < 0.15 ? prog / 0.15 : (1 - prog);
        const w = (1 - prog * 0.6) * 58;
        const topY = Math.max(0, e.y - 520);
        ctx.globalAlpha = Math.max(0, alpha); ctx.globalCompositeOperation = 'lighter';
        const grad = ctx.createLinearGradient(e.x - w, e.y, e.x + w, e.y);
        grad.addColorStop(0, 'rgba(0,0,0,0)'); grad.addColorStop(0.5, e.color); grad.addColorStop(1, 'rgba(0,0,0,0)');
        ctx.fillStyle = grad; ctx.fillRect(e.x - w, topY, w * 2, e.y - topY + 24);
        ctx.fillStyle = '#fffaf0'; ctx.fillRect(e.x - w * 0.22, topY, w * 0.44, e.y - topY + 18);
      } else if (e.type === 'crossSlash') {
        const alpha = 1 - prog * prog, reach = 92 * Math.min(1, prog * 2.5);
        ctx.translate(e.x, e.y); ctx.globalAlpha = Math.max(0, alpha);
        [-0.72, 0.72].forEach(rot => {
          ctx.save(); ctx.rotate(rot);
          ctx.strokeStyle = '#090a0b'; ctx.lineWidth = (1 - prog * 0.5) * 16; ctx.lineCap = 'round';
          ctx.beginPath(); ctx.moveTo(-reach, 0); ctx.lineTo(reach, 0); ctx.stroke();
          ctx.strokeStyle = e.color; ctx.lineWidth = (1 - prog * 0.55) * 8;
          ctx.beginPath(); ctx.moveTo(-reach, 0); ctx.lineTo(reach, 0); ctx.stroke();
          ctx.restore();
        });
      } else if (e.type === 'slash') {
        ctx.translate(e.x, e.y); ctx.rotate(e.angle); ctx.globalAlpha = 1 - prog * prog;
        ctx.strokeStyle = '#0a0b0c'; ctx.lineWidth = (1 - prog * 0.5) * 18; ctx.lineCap = 'round';
        ctx.beginPath(); ctx.arc(-8, 0, e.radius * (0.8 + prog * 0.3), -1.2, 1.2); ctx.stroke();
        ctx.strokeStyle = e.color; ctx.lineWidth = (1 - prog * 0.55) * 10;
        ctx.beginPath(); ctx.arc(-6, 0, e.radius * (0.8 + prog * 0.3), -1.1, 1.1); ctx.stroke();
      } else if (e.type === 'pierce' || e.type === 'dashTrail') {
        ctx.globalAlpha = 1 - prog; ctx.lineCap = 'round';
        ctx.strokeStyle = '#0b0c0d'; ctx.lineWidth = (1 - prog * 0.5) * 20;
        ctx.beginPath(); ctx.moveTo(e.x1, e.y1); ctx.lineTo(e.x2, e.y2); ctx.stroke();
        ctx.strokeStyle = e.color; ctx.lineWidth = (1 - prog * 0.55) * 10;
        ctx.beginPath(); ctx.moveTo(e.x1, e.y1); ctx.lineTo(e.x2, e.y2); ctx.stroke();
      } else if (e.type === 'claw') {
        ctx.translate(e.x, e.y); ctx.rotate(-0.55); ctx.globalAlpha = 1 - prog * prog;
        for (let k = -1; k <= 1; k++) {
          const len = 88 * Math.min(1, prog * 2.2);
          ctx.strokeStyle = '#0b0c0d'; ctx.lineWidth = 10; ctx.lineCap = 'round';
          ctx.beginPath(); ctx.moveTo(-42, k * 22); ctx.lineTo(-42 + len, k * 22); ctx.stroke();
          ctx.strokeStyle = e.color; ctx.lineWidth = 4.5;
          ctx.beginPath(); ctx.moveTo(-42, k * 22); ctx.lineTo(-42 + len, k * 22); ctx.stroke();
        }
      } else if (e.type === 'ripple') {
        for (let k = 0; k < e.rings; k++) {
          const rp = Math.max(0, Math.min(1, prog * 1.35 - k * 0.22));
          if (rp <= 0 || rp >= 1) continue;
          ctx.globalAlpha = (1 - rp) * 0.9;
          ctx.strokeStyle = k % 2 === 0 ? e.color : '#141312';
          ctx.lineWidth = (1 - rp) * 7 + 1.5;
          ctx.beginPath(); ctx.arc(e.x, e.y, 14 + rp * e.maxR, 0, Math.PI * 2); ctx.stroke();
        }
      } else if (e.type === 'domain') {
        const alpha = prog < 0.2 ? prog / 0.2 : (1 - (prog - 0.2) / 0.8);
        const rad = e.maxR * (0.45 + prog * 0.55);
        ctx.translate(e.x, e.y); ctx.rotate(prog * 1.5); ctx.globalAlpha = alpha * 0.85;
        ctx.strokeStyle = e.color; ctx.lineWidth = 4;
        ctx.beginPath(); ctx.arc(0, 0, rad, 0, Math.PI * 2); ctx.stroke();
        ctx.setLineDash([12, 10]); ctx.strokeStyle = '#ecd29b'; ctx.lineWidth = 2.5;
        ctx.beginPath(); ctx.arc(0, 0, rad * 0.76, 0, Math.PI * 2); ctx.stroke();
      } else if (e.type === 'taiji') {
        const alpha = prog < 0.15 ? prog / 0.15 : (1 - prog);
        const rad = 32 + prog * 68;
        ctx.translate(e.x, e.y); ctx.rotate(prog * Math.PI * 3.2); ctx.globalAlpha = alpha * 0.92;
        ctx.strokeStyle = '#ecd29b'; ctx.lineWidth = 5;
        ctx.beginPath(); ctx.arc(0, 0, rad, 0, Math.PI * 2); ctx.stroke();
        ctx.fillStyle = '#0e0f10'; ctx.beginPath(); ctx.arc(0, 0, rad - 2, -Math.PI / 2, Math.PI / 2); ctx.fill();
        ctx.fillStyle = '#f2eadb'; ctx.beginPath(); ctx.arc(0, 0, rad - 2, Math.PI / 2, Math.PI * 1.5); ctx.fill();
        ctx.fillStyle = '#0e0f10'; ctx.beginPath(); ctx.arc(0, -rad / 2, rad / 2, 0, Math.PI * 2); ctx.fill();
        ctx.fillStyle = '#f2eadb'; ctx.beginPath(); ctx.arc(0, rad / 2, rad / 2, 0, Math.PI * 2); ctx.fill();
      } else if (e.type === 'inkGlyph') {
        const alpha = prog < 0.2 ? prog / 0.2 : (1 - Math.pow((prog - 0.2) / 0.8, 1.4));
        const sc = prog < 0.2 ? (1.6 - prog * 3.0) : (1.0 + prog * 0.12);
        ctx.translate(e.x, e.y); ctx.scale(sc, sc); ctx.globalAlpha = Math.max(0, alpha);
        ctx.font = '900 84px "Noto Serif TC", "KaiTi", serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
        ctx.strokeStyle = '#09090b'; ctx.lineWidth = 10; ctx.strokeText(e.ch, 0, 0);
        ctx.globalCompositeOperation = 'lighter'; ctx.fillStyle = e.color; ctx.fillText(e.ch, 0, 0);
      } else if (e.type === 'bambooSlip') {
        const alpha = prog < 0.25 ? prog / 0.25 : (1 - (prog - 0.25) / 0.75);
        ctx.translate(e.x, e.y); ctx.globalAlpha = Math.max(0, alpha);
        ctx.fillStyle = 'rgba(20,16,12,0.85)'; ctx.strokeStyle = e.color; ctx.lineWidth = 3;
        ctx.fillRect(-16, -34, 32, 68); ctx.strokeRect(-16, -34, 32, 68);
        ctx.fillStyle = '#fff5dc'; ctx.fillRect(-4, -22, 8, 44);
      } else if (e.type === 'rainArrow') {
        const cx = e.x1 + (e.x2 - e.x1) * prog, cy = e.y1 + (e.y2 - e.y1) * prog;
        const tp = Math.max(0, prog - 0.35);
        ctx.strokeStyle = e.color; ctx.lineWidth = 3.5; ctx.lineCap = 'round';
        ctx.beginPath(); ctx.moveTo(e.x1 + (e.x2 - e.x1) * tp, e.y1 + (e.y2 - e.y1) * tp); ctx.lineTo(cx, cy); ctx.stroke();
      }
      ctx.restore();
      if (e.t >= e.dur) { this.effects.splice(i, 1); if (e.onArrive) e.onArrive(); }
    }

    for (let i = this.particles.length - 1; i >= 0; i--) {
      const p = this.particles[i]; p.t += dt;
      if (p.t >= p.dur) { this.particles.splice(i, 1); continue; }
      p.x += p.vx * dt; p.y += p.vy * dt; p.vy += p.gravity * dt;
      p.vx *= 0.94; p.vy *= 0.94; p.rot += p.vrot * dt;
      ctx.save(); ctx.globalAlpha = 1 - p.t / p.dur;
      ctx.translate(p.x, p.y); ctx.rotate(p.rot); ctx.fillStyle = p.color;
      if (p.shape === 'petal') { ctx.beginPath(); ctx.ellipse(0, 0, p.size * 1.3, p.size * 0.6, 0, 0, Math.PI * 2); ctx.fill(); }
      else if (p.shape === 'shard') { ctx.beginPath(); ctx.moveTo(0, -p.size); ctx.lineTo(p.size * 0.7, 0); ctx.lineTo(0, p.size); ctx.lineTo(-p.size * 0.7, 0); ctx.closePath(); ctx.fill(); }
      else { ctx.beginPath(); ctx.arc(0, 0, p.size, 0, Math.PI * 2); ctx.fill(); }
      ctx.restore();
    }
    ctx.restore();
  }
};

// ---- 15 名將專屬「大絕處刑吃子」演出分派 ----
async function playHeroExecutionVfx(actor, target, opts = {}) {
  const tpl = DATA_UNITS[actor.heroId];
  const style = tpl?.vfxStyle || 'lu_pierce';
  const color = tpl?.ultColor || '#ecd29b';
  const glyph = tpl?.ultGlyph || actor.char;
  const fullCutin = Boolean(opts.fullCutin);
  const subLabel = opts.subLabel || `${actor.name}・無雙處刑`;
  const titleLabel = opts.titleLabel || tpl?.ultTitle || tpl?.skillName || '處刑';

  focusCameraOn(target.r, target.c);
  if (fullCutin) {
    AudioManager.play('ult');
    setUltSpotlight(true);
    await playCutin(actor, titleLabel, subLabel);
  }

  actor.animState = (style === 'kong_beam' || style === 'zixia_beam' || style === 'domain_pillar' || style === 'frost_domain' || style === 'boniu_curse') ? 'cast' : 'attack';
  actor.animFrame = 0; actor.animTimer = 0; unitCanvasDirty = true;

  const dr = Math.sign(target.r - actor.r), dc = Math.sign(target.c - actor.c);
  if (style === 'kong_beam') {
    VfxEngine.spawnBambooSlip(target.r, target.c, color);
    await sleep(130);
    AudioManager.play('thunder');
    triggerImpactFrame(); triggerHitstop(70); triggerCameraShake(9, 260, dc, dr);
    VfxEngine.spawnBeam(actor.r, actor.c, target.r, target.c, '#ecd29b', 64, 0.65);
    VfxEngine.spawnSkyPillar(target.r, target.c, '#ecd29b', false);
    VfxEngine.spawnInkGlyph(target.r, target.c, '道', '#ecd29b', 0.8);
    VfxEngine.spawnGroundScar(target.r, target.c, 'crack', '#ecd29b', 1.3);
  } else if (style === 'zixia_beam') {
    AudioManager.play('thunder');
    triggerImpactFrame(); triggerHitstop(65); triggerCameraShake(8, 240, dc, dr);
    VfxEngine.spawnBeam(actor.r, actor.c, target.r, target.c, '#8ec9c2', 52, 0.58);
    VfxEngine.spawnCrossSlash(target.r, target.c, '#8ec9c2', false);
    VfxEngine.spawnInkGlyph(target.r, target.c, '貫', '#8ec9c2', 0.76);
    VfxEngine.spawnGroundScar(target.r, target.c, 'crack', '#8ec9c2', 1.2);
  } else if (style === 'lu_pierce') {
    AudioManager.play('thunder');
    triggerImpactFrame(); triggerHitstop(65); triggerCameraShake(8, 240, dc, dr);
    VfxEngine.spawnPierce(actor.r, actor.c, target.r, target.c, '#f0a45d');
    VfxEngine.spawnSkyPillar(target.r, target.c, '#c83e37', false);
    VfxEngine.spawnInkGlyph(target.r, target.c, glyph, '#f0a45d', 0.72);
    VfxEngine.spawnGroundScar(target.r, target.c, 'crack', '#f0a45d', 1.2);
  } else if (style === 'taishan_claw') {
    AudioManager.play('slash');
    triggerImpactFrame(); triggerHitstop(60); triggerCameraShake(7, 220);
    VfxEngine.spawnClaw(target.r, target.c, '#c83e37');
    VfxEngine.spawnInkGlyph(target.r, target.c, '怨', '#c83e37', 0.74);
  } else if (style === 'nanzi_petal') {
    AudioManager.play('guqin');
    triggerImpactFrame(); triggerHitstop(55); triggerCameraShake(5, 180);
    VfxEngine.spawnCrossSlash(target.r, target.c, '#e0827c', true);
    VfxEngine.spawnInkGlyph(target.r, target.c, '魅', '#e0827c', 0.72);
  } else if (style === 'agu_dash') {
    AudioManager.play('thunder');
    triggerImpactFrame(); triggerHitstop(65); triggerCameraShake(7, 210);
    VfxEngine.spawnDashTrail(actor.r, actor.c, target.r, target.c, '#8ec9c2');
    VfxEngine.spawnCrossSlash(target.r, target.c, '#8ec9c2', false);
    VfxEngine.spawnInkGlyph(target.r, target.c, '清', '#8ec9c2', 0.75);
  } else if (style === 'zhong_slam') {
    AudioManager.play('thunder');
    triggerImpactFrame(); triggerHitstop(70); triggerCameraShake(9, 250);
    VfxEngine.spawnSkyPillar(target.r, target.c, '#d4af6a', false);
    VfxEngine.spawnDebris(target.r, target.c);
    VfxEngine.spawnInkGlyph(target.r, target.c, '敬', '#d4af6a', 0.78);
    VfxEngine.spawnGroundScar(target.r, target.c, 'crack', '#d4af6a', 1.3);
  } else if (style === 'frost_domain') {
    AudioManager.play('bell');
    triggerImpactFrame(); triggerHitstop(60); triggerCameraShake(6, 200);
    VfxEngine.spawnDomain(target.r, target.c, '#8ec9c2', 2.0);
    VfxEngine.spawnSkyPillar(target.r, target.c, '#8ec9c2', false);
    VfxEngine.spawnInkGlyph(target.r, target.c, '孝', '#8ec9c2', 0.76);
  } else if (style === 'boniu_curse') {
    AudioManager.play('thunder');
    triggerImpactFrame(); triggerHitstop(70); triggerCameraShake(8, 250);
    VfxEngine.spawnDomain(target.r, target.c, '#b87ce6', 2.2);
    VfxEngine.spawnRipple(target.r, target.c, '#b87ce6', 4, false);
    VfxEngine.spawnInkGlyph(target.r, target.c, '命', '#b87ce6', 0.78);
  } else if (style === 'ranyou_rain') {
    AudioManager.play('slash');
    triggerImpactFrame(); triggerHitstop(60); triggerCameraShake(7, 220);
    VfxEngine.spawnArrowRain(target.r, target.c, 18, '#f0a45d');
    VfxEngine.spawnSkyPillar(target.r, target.c, '#f0a45d', false);
    VfxEngine.spawnInkGlyph(target.r, target.c, '伐', '#f0a45d', 0.74);
  } else {
    AudioManager.play('slash');
    triggerImpactFrame(); triggerHitstop(55); triggerCameraShake(6, 190);
    VfxEngine.spawnSkyPillar(target.r, target.c, color, false);
    VfxEngine.spawnInkGlyph(target.r, target.c, glyph, color, 0.72);
  }

  await sleep(fullCutin ? 240 : 180);
  if (fullCutin) setUltSpotlight(false);
}

// ---- 9×10 棋盤、九宮格斜線、棋座精靈畫布與極簡 HUD 渲染 ----
let tileDomPool = null;
const unitHudMap = new Map();

function ensureGridPool() {
  const gl = document.getElementById('gridLayer');
  if (!gl) return;
  if (tileDomPool && gl.childElementCount === ROWS * COLS) return;
  gl.innerHTML = '';
  tileDomPool = Array.from({ length: ROWS }, () => Array(COLS));
  const frag = document.createDocumentFragment();
  for (let r = 0; r < ROWS; r++) {
    for (let c = 0; c < COLS; c++) {
      const t = document.createElement('div');
      t.className = 'tile plain';
      tileDomPool[r][c] = t;
      frag.appendChild(t);
    }
  }
  gl.appendChild(frag);
  renderBoardSvg();
}

function renderBoardSvg() {
  const svg = document.getElementById('xqBoardSvg');
  if (!svg) return;
  if (typeof isDarkChessMode === 'function' && isDarkChessMode()) {
    svg.innerHTML = '';
    return;
  }
  // 九宮格斜線（北九宮 r=0..2, c=3..5；南九宮 r=7..9, c=3..5）
  const x1 = 3 * TILE_PX, x2 = 6 * TILE_PX;
  const ny1 = 0, ny2 = 3 * TILE_PX;
  const sy1 = 7 * TILE_PX, sy2 = 10 * TILE_PX;
  svg.innerHTML = `
    <g stroke="rgba(212,175,106,0.42)" stroke-width="3" stroke-dasharray="10 8" fill="none">
      <line x1="${x1}" y1="${ny1}" x2="${x2}" y2="${ny2}" />
      <line x1="${x2}" y1="${ny1}" x2="${x1}" y2="${ny2}" />
      <line x1="${x1}" y1="${sy1}" x2="${x2}" y2="${sy2}" />
      <line x1="${x2}" y1="${sy1}" x2="${x1}" y2="${sy2}" />
    </g>
    <g stroke="rgba(212,175,106,0.52)" stroke-width="2.5" fill="none">
      <rect x="${x1}" y="${ny1}" width="${x2 - x1}" height="${ny2 - ny1}" />
      <rect x="${x1}" y="${sy1}" width="${x2 - x1}" height="${sy2 - sy1}" />
    </g>`;
}

function renderGrid() {
  ensureGridPool();
  if (!tileDomPool) return;
  const sel = getUnitById(selectedUnitId);
  const moveMap = new Map();
  currentLegalMoves.forEach(m => moveMap.set(`${m.r},${m.c}`, m));
  const postSet = new Set(postMoveTargets.map(p => `${p.r},${p.c}`));
  const swapSet = new Set(swapTargetIds.map(id => { const u = getUnitById(id); return u ? `${u.r},${u.c}` : ''; }));

  for (let vr = 0; vr < ROWS; vr++) {
    for (let vc = 0; vc < COLS; vc++) {
      const lp = fromViewPos(vr, vc), r = lp.r, c = lp.c, k = `${r},${c}`;
      const t = tileDomPool[vr][vc];
      let cls = 'tile ' + ((r + c) % 2 === 0 ? 'plain' : 'plain alt');
      if (!isDarkChessMode() && (isInPalace(r, c, 'player') || isInPalace(r, c, 'enemy'))) cls += ' xq-palace';
      if (lastMoveHighlight) {
        if (lastMoveHighlight.r0 === r && lastMoveHighlight.c0 === c) cls += ' xq-last-from';
        if (lastMoveHighlight.r1 === r && lastMoveHighlight.c1 === c) cls += ' xq-last-to';
      }
      if (sel && sel.r === r && sel.c === c) cls += ' selected-tile';
      if (checkedKingPos && checkedKingPos.r === r && checkedKingPos.c === c) cls += ' xq-check-king';

      const mv = moveMap.get(k);
      if (mv) {
        if (mv.target) {
          cls += (mv.outcome.kind === 'immune' || mv.outcome.kind === 'bounce') ? ' special-range' : ' attack-range';
        } else {
          cls += ' move-range xq-move-dot';
        }
      }
      if (postSet.has(k)) cls += ' xq-post-move';
      if (swapSet.has(k)) cls += ' xq-swap-target';
      if (t.className !== cls) t.className = cls;
    }
  }
}

function syncUnitHudPos(u, x, y, gliding) {
  const hud = unitHudMap.get(u.id);
  if (!hud) return;
  hud.classList.toggle('gliding', Boolean(gliding));
  const tr = `translate3d(${x.toFixed(1)}px, ${y.toFixed(1)}px, 0)`;
  if (hud._lastTr !== tr) { hud.style.transform = tr; hud._lastTr = tr; }
}

function renderUnitCanvas(nowTs = performance.now()) {
  if (!unitCanvasCtx) {
    const cvs = document.getElementById('unitCanvas');
    if (!cvs) return;
    unitCanvasCtx = cvs.getContext('2d');
  }
  const ctx = unitCanvasCtx;
  ctx.clearRect(0, 0, WORLD_W, WORLD_H);
  ctx.imageSmoothingEnabled = false;
  unitCanvasDirty = false;

  const drawList = units.filter(u => u.alive).sort((a, b) => {
    const ra = toViewPos(a.r, a.c).r, rb = toViewPos(b.r, b.c).r;
    if (ra !== rb) return ra - rb;
    return (a.id === selectedUnitId ? 1 : 0) - (b.id === selectedUnitId ? 1 : 0);
  });

  for (let i = 0; i < drawList.length; i++) {
    const u = drawList[i];
    const vp = toViewPos(u.r, u.c);
    const shakeDx = (u.shakeUntil > nowTs) ? Math.sin(nowTs * 0.14) * 9 : 0;
    const drawX = (u.visX !== undefined ? u.visX : vp.c * TILE_PX) + shakeDx;
    const drawY = (u.visY !== undefined ? u.visY : vp.r * TILE_PX);
    const friendly = isMyFriendlyUnit(u);

    // 暗棋未翻開：繪製暗墨木質蓋棋＋金色太極陰陽印（若有阿谷透視則透出淡青眼框）
    if (typeof isDarkChessMode === 'function' && isDarkChessMode() && !u.revealed) {
      const myT = isOnlineMode() ? onlineRoom.myTeam : 'player';
      const peeked = Boolean(typeof darkPeekedIds !== 'undefined' && darkPeekedIds[myT] && darkPeekedIds[myT].has(u.id));
      ctx.save();
      ctx.beginPath();
      ctx.arc(drawX + 64, drawY + 64, 46, 0, Math.PI * 2);
      const discG = ctx.createRadialGradient(drawX + 54, drawY + 50, 8, drawX + 64, drawY + 64, 48);
      discG.addColorStop(0, peeked ? '#1f363a' : '#2d261d');
      discG.addColorStop(1, '#110f0d');
      ctx.fillStyle = discG;
      ctx.fill();
      ctx.lineWidth = peeked ? 4 : 3;
      ctx.strokeStyle = peeked ? (friendly ? '#67e8f9' : '#fda4af') : '#8c6d3b';
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(drawX + 64, drawY + 64, 35, 0, Math.PI * 2);
      ctx.lineWidth = 1.5;
      ctx.strokeStyle = 'rgba(236, 210, 155, 0.35)';
      ctx.stroke();
      ctx.fillStyle = peeked ? '#cffafe' : '#d4af6a';
      ctx.font = '900 38px "Noto Serif TC", serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(peeked ? PIECE_TYPES[u.pieceType].stamp : '☯', drawX + 64, drawY + 66);
      ctx.restore();
      continue;
    }

    // 1. 腳底古風象棋圓座（一眼區分敵我＋實體感）
    ctx.save();
    ctx.beginPath();
    ctx.ellipse(drawX + 64, drawY + 104, 42, 16, 0, 0, Math.PI * 2);
    ctx.fillStyle = friendly ? 'rgba(14, 52, 48, 0.88)' : 'rgba(68, 18, 18, 0.88)';
    ctx.fill();
    ctx.lineWidth = (u.id === selectedUnitId) ? 4 : 2.5;
    ctx.strokeStyle = (u.id === selectedUnitId) ? '#fde68a' : (friendly ? '#8ec9c2' : '#f07167');
    ctx.stroke();
    ctx.restore();

    // 2. 精靈圖或白盒
    const sheet = getSpriteSheetFor(u.heroId);
    const visFaceLeft = isBoardFlipped() ? !u.facingLeft : u.facingLeft;
    if (sheet) {
      const def = ANIM_DEFS[u.animState] || ANIM_DEFS.idle;
      const frameIdx = def.start + ((u.animFrame || 0) % def.count);
      const sx = (frameIdx % 6) * 128, sy = Math.floor(frameIdx / 6) * 128;
      ctx.save();
      ctx.translate(drawX + 64, drawY + 54);
      if (visFaceLeft) ctx.scale(-1, 1);
      ctx.drawImage(sheet, sx, sy, 128, 128, -64, -64, 128, 128);
      if (u.hitFlashUntil > nowTs) {
        ctx.globalCompositeOperation = 'lighter';
        ctx.globalAlpha = 0.85;
        ctx.drawImage(sheet, sx, sy, 128, 128, -64, -64, 128, 128);
      }
      ctx.restore();
    } else {
      ctx.save();
      ctx.fillStyle = u.color || '#333';
      ctx.strokeStyle = friendly ? '#8ec9c2' : '#f07167';
      ctx.lineWidth = 4;
      ctx.beginPath(); ctx.arc(drawX + 64, drawY + 60, 38, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
      ctx.fillStyle = '#fff5dc';
      ctx.font = '900 38px "Noto Serif TC", serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.fillText(u.char, drawX + 64, drawY + 62);
      ctx.restore();
    }
  }

  // 3. 繪製正在旋轉飛出畫面的被吃棋子（倒地幀擊飛！）
  for (let i = 0; i < flyingCorpses.length; i++) {
    const fc = flyingCorpses[i];
    const sheet = getSpriteSheetFor(fc.heroId);
    const dieDef = ANIM_DEFS.die;
    const fIdx = dieDef.start + 1;
    const sx = (fIdx % 6) * 128, sy = Math.floor(fIdx / 6) * 128;
    ctx.save();
    ctx.globalAlpha = Math.max(0.15, 1 - (fc.t / fc.dur) * 0.7);
    ctx.translate(fc.x, fc.y);
    ctx.rotate(fc.rot);
    if (fc.facingLeft) ctx.scale(-1, 1);
    if (sheet) {
      ctx.drawImage(sheet, sx, sy, 128, 128, -64, -64, 128, 128);
    } else {
      ctx.fillStyle = fc.color;
      ctx.beginPath(); ctx.arc(0, 0, 36, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#fff'; ctx.font = '900 34px "Noto Serif TC", serif';
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText(fc.char, 0, 0);
    }
    ctx.restore();
  }
}

function renderUnits() {
  const hLayer = document.getElementById('hudLayer');
  const aliveIds = new Set(units.filter(u => u.alive).map(u => u.id));
  for (const [id, el] of unitHudMap.entries()) {
    if (!aliveIds.has(id)) { el.remove(); unitHudMap.delete(id); }
  }

  // 預先映射目前選中棋子的攻擊目標預告
  const previewByTargetId = new Map();
  currentLegalMoves.forEach(m => {
    if (m.target && m.outcome) previewByTargetId.set(m.target.id, m.outcome);
  });

  units.forEach(u => {
    if (!u.alive) return;
    let hud = unitHudMap.get(u.id);
    if (!hud) {
      hud = document.createElement('div');
      hud.className = 'xq-hud';
      hud.innerHTML = `
        <div class="xq-taiji-ring" style="display:none;"></div>
        <span class="xq-preview-tag" style="display:none;"></span>
        <span class="xq-stamp-badge"><span class="xq-st-txt"></span><i class="xq-yy-dot"></i></span>
        <span class="xq-peek-badge" style="display:none;"></span>
        <span class="xq-status-pill" style="display:none;"></span>`;
      hud._els = {
        taijiRing: hud.querySelector('.xq-taiji-ring'),
        preview: hud.querySelector('.xq-preview-tag'),
        stampBox: hud.querySelector('.xq-stamp-badge'),
        stampTxt: hud.querySelector('.xq-st-txt'),
        yyDot: hud.querySelector('.xq-yy-dot'),
        peek: hud.querySelector('.xq-peek-badge'),
        status: hud.querySelector('.xq-status-pill')
      };
      hLayer.appendChild(hud);
      unitHudMap.set(u.id, hud);
    }
    const vp = toViewPos(u.r, u.c);
    const tr = `translate3d(${vp.c * TILE_PX}px, ${vp.r * TILE_PX}px, 0)`;
    if (hud._lastTr !== tr) { hud.style.transform = tr; hud._lastTr = tr; }

    const eH = hud._els;
    const friendly = isMyFriendlyUnit(u);
    const pt = PIECE_TYPES[u.pieceType];
    const isDarkUnrev = Boolean(typeof isDarkChessMode === 'function' && isDarkChessMode() && !u.revealed);

    if (isDarkUnrev) {
      eH.stampBox.style.display = 'none';
      eH.taijiRing.style.display = 'none';
      eH.status.style.display = 'none';
      const myT = isOnlineMode() ? onlineRoom.myTeam : 'player';
      const peeked = Boolean(typeof darkPeekedIds !== 'undefined' && darkPeekedIds[myT] && darkPeekedIds[myT].has(u.id));
      if (peeked) {
        eH.peek.style.display = '';
        eH.peek.className = 'xq-peek-badge' + (friendly ? '' : ' foe');
        eH.peek.textContent = `👁 ${u.name}`;
      } else {
        eH.peek.style.display = 'none';
      }
    } else {
      eH.stampBox.style.display = '';
      eH.peek.style.display = 'none';
      eH.stampBox.className = 'xq-stamp-badge ' + (friendly ? 'ally' : 'foe');
      eH.stampTxt.textContent = pt.stamp;
      eH.yyDot.className = 'xq-yy-dot ' + (u.yinYang === '陽/陰' ? 'dual' : (u.yinYang.includes('陽') ? 'yang' : 'yin'));

      // 太極護體光環（有湊成 1 陽 + 1 陰或兌卦單鄰時顯示）
      eH.taijiRing.style.display = hasTaijiGuard(u) ? '' : 'none';

      // 精簡狀態標記（最多顯示 1 個最重要狀態）
      if (u.frozenTurns > 0) {
        eH.status.style.display = ''; eH.status.className = 'xq-status-pill'; eH.status.textContent = '❄凍';
      } else if (u.noCaptureTurns > 0) {
        eH.status.style.display = ''; eH.status.className = 'xq-status-pill charm'; eH.status.textContent = '🚫禁吃';
      } else if (u.justRevealedTurns > 0 && isDarkChessMode() && getHex().id === 'gen') {
        eH.status.style.display = ''; eH.status.className = 'xq-status-pill shield'; eH.status.textContent = '🛡無敵';
      } else if (u.skillSealed) {
        eH.status.style.display = ''; eH.status.className = 'xq-status-pill sealed'; eH.status.textContent = '🔒封技';
      } else {
        eH.status.style.display = 'none';
      }
    }

    // 盤面誠實預告標籤
    const pv = previewByTargetId.get(u.id);
    if (pv) {
      eH.preview.style.display = '';
      eH.preview.className = `xq-preview-tag ${pv.kind}`;
      eH.preview.textContent = pv.badge;
    } else {
      eH.preview.style.display = 'none';
    }
  });
  unitCanvasDirty = true;
}

const threatNodePool = new Map();
function clearThreatPool() { threatNodePool.forEach(el => el.remove()); threatNodePool.clear(); }
function renderThreatIndicators() {
  const layer = cachedThreatLayer || (cachedThreatLayer = document.getElementById('threatLayer'));
  if (!layer) return;
  if (currentScene !== 'battle' || camZoomMode === 'overview') {
    threatNodePool.forEach(el => { if (el.style.display !== 'none') el.style.display = 'none'; });
    return;
  }
  const { w, h } = getViewportSize();
  const activeIds = new Set();
  // 只針對視野外「大子（帥/車/馬/炮）」顯示邊緣方向箭頭，畫面更乾淨
  for (let i = 0; i < units.length; i++) {
    const e = units[i];
    if (!e.alive || isMyFriendlyUnit(e) || !PIECE_TYPES[e.pieceType].isMajor) continue;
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
      el.onclick = ev => { ev.stopPropagation(); const cur = getUnitById(e.id); if (cur) focusCameraOn(cur.r, cur.c); };
      layer.appendChild(el);
      threatNodePool.set(e.id, el);
    }
    const dx = sx - w / 2, dy = sy - h / 2;
    const arrow = Math.abs(dx) > Math.abs(dy) ? (dx < 0 ? '◀' : '▶') : (dy < 0 ? '▲' : '▼');
    el.textContent = `${PIECE_TYPES[e.pieceType].stamp}·${e.char} ${arrow}`;
    el.style.display = '';
    el.style.transform = `translate3d(${Math.max(42, Math.min(w - 42, sx)).toFixed(0)}px, ${Math.max(20, Math.min(h - 20, sy)).toFixed(0)}px, 0) translate(-50%, -50%)`;
  }
  for (const [id, el] of threatNodePool.entries()) {
    if (!activeIds.has(id)) { el.remove(); threatNodePool.delete(id); }
  }
}

const floatTextScheduleMap = new Map();
function spawnFloatText(r, c, text, type = 'taiji') {
  const fx = document.getElementById('fxLayer');
  if (!fx) return;
  const now = performance.now(), k = `${r},${c}`;
  const rec = floatTextScheduleMap.get(k);
  let delay = 0, slot = 0;
  if (rec && rec.nextAt > now) {
    delay = Math.min(600, rec.nextAt - now); slot = (rec.slot + 1) % 3;
    rec.nextAt = now + delay + 200; rec.slot = slot;
  } else {
    floatTextScheduleMap.set(k, { nextAt: now + 200, slot: 0 });
  }
  const launch = () => {
    const el = document.createElement('div');
    const vp = toViewPos(r, c);
    el.className = `float-text ${type}`;
    el.textContent = text;
    el.style.left = `${vp.c * TILE_PX + 64}px`;
    el.style.top = `${vp.r * TILE_PX + 14 - slot * 24}px`;
    fx.appendChild(el);
    setTimeout(() => el.remove(), 1650);
  };
  if (delay > 0) setTimeout(launch, delay); else launch();
}

function addLog(msg, cls = '') {
  const box = document.getElementById('logBox');
  if (!box) return;
  const div = document.createElement('div');
  div.className = `log-entry ${cls}`; div.textContent = msg;
  box.appendChild(div); box.scrollTop = box.scrollHeight;
}
function setBattleTicker(tag, text, pts = '', kind = '') {
  const strip = document.getElementById('battleTickerStrip');
  const tEl = document.getElementById('tickerTag'), mEl = document.getElementById('tickerText'), pEl = document.getElementById('tickerPts');
  if (!tEl || !mEl || !pEl) return;
  tEl.textContent = tag;
  tEl.className = 'ticker-tag' + (kind ? ` ${kind}` : '');
  mEl.textContent = text;
  pEl.textContent = pts || '';
  if (strip) { strip.classList.remove('ticker-flash'); void strip.offsetWidth; strip.classList.add('ticker-flash'); }
}


// ---- 開局卜陰陽定先後手與八純卦天時 ----
function showOnlineWaitToast(title, sub) {
  const sLayer = document.getElementById('screenVfxLayer');
  if (!sLayer) return;
  sLayer.querySelectorAll('.online-wait-toast').forEach(el => el.remove());
  const div = document.createElement('div');
  div.className = 'online-wait-toast';
  div.innerHTML = `<div class="online-wait-toast-title">${title}</div><div class="online-wait-toast-sub">${sub}</div>`;
  sLayer.appendChild(div);
}
function hideOnlineWaitToast() {
  const sLayer = document.getElementById('screenVfxLayer');
  if (!sLayer) return;
  sLayer.querySelectorAll('.online-wait-toast').forEach(el => el.remove());
}

function playYinYangDivination(opts = {}) {
  const rollHex = opts.rollHex !== false;
  const isOnline = Boolean(opts.isOnline);
  return new Promise(resolve => {
    const sLayer = document.getElementById('screenVfxLayer');
    if (!sLayer) {
      resolve({ side: Math.random() < 0.5 ? 'yang' : 'yin', hexIdx: Math.floor(Math.random() * DATA_HEXAGRAMS.length) });
      return;
    }
    sLayer.querySelectorAll('.yinyang-div-overlay').forEach(el => el.remove());

    const div = document.createElement('div');
    div.className = 'yinyang-div-overlay';
    div.style.cursor = 'default';
    const firstLabel = isOnline ? '房主(南軍)' : '我方(南軍)';
    const secondLabel = isOnline ? '對手(北軍)' : '敵軍(北軍)';
    div.innerHTML = `
      <div style="font-family:var(--font-serif); font-size:0.86rem; color:#d4af6a; letter-spacing:3px;">論語象棋・開局卜陰陽定天時</div>
      <div class="yinyang-coin idle" id="yyCoinEl" title="點擊擲卦"><div class="yinyang-coin-glyph" id="yyGlyphEl">☯</div></div>
      <div class="yinyang-div-title" id="yyTitleEl">請親手擲卦・定先後手與卦象</div>
      <div class="yinyang-div-sub" id="yySubEl">
        <strong style="color:#9dd4cc;">【陽象】</strong>${firstLabel}先走第一步<br>
        <strong style="color:#ffb3c4;">【陰象】</strong>${secondLabel}先走第一步<br>
        <span style="color:#ecd29b;">☯ 同時隨機卜出本局【開局八純卦】天時！</span>
      </div>
      <button class="btn primary yinyang-div-btn" id="yyActionBtn">☯ 擲卦定先手與天時</button>`;

    let phase = 'ready'; // 'ready' | 'spinning' | 'done' | 'closed'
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
      resolve({ side: finalResult, hexIdx: finalHexIdx });
    };

    const triggerThrow = (e) => {
      if (e) e.stopPropagation();
      if (phase !== 'ready') return;
      phase = 'spinning';
      finalResult = Math.random() < 0.5 ? 'yang' : 'yin';
      finalHexIdx = rollHex ? Math.floor(Math.random() * DATA_HEXAGRAMS.length) : hexIndex;
      AudioManager.play('guqin');
      coinEl.className = 'yinyang-coin spinning';
      titleEl.textContent = '陰陽翻轉・八純卦將現…';
      btnEl.disabled = true;
      btnEl.textContent = '擲卦中…';

      let tick = 0;
      flipTimer = setInterval(() => {
        tick++;
        glyphEl.textContent = (tick % 2 === 0) ? '陽' : '陰';
        if (rollHex) {
          const previewH = DATA_HEXAGRAMS[tick % DATA_HEXAGRAMS.length];
          titleEl.textContent = `陰陽翻轉・天時【${previewH.shortName}】…`;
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
          renderTopBar();
          renderGrid();
        }
        const h = DATA_HEXAGRAMS[finalHexIdx] || DATA_HEXAGRAMS[0];
        titleEl.textContent = isYang ? `卜得【陽象】・${firstLabel}先走！` : `卜得【陰象】・${secondLabel}先走！`;
        const orderTxt = isYang
          ? `${firstLabel}搶先落子，執先手開局！`
          : `${secondLabel}搶先落子，${firstLabel}後發制人！`;
        const hexBox = `<div style="margin-top:8px; padding:6px 10px; border-radius:6px; background:rgba(28,22,14,0.94); border:1px solid ${h.color || '#d4af6a'};"><div style="color:${h.color || '#ffd98a'}; font-weight:900; font-size:0.86rem;">${h.symbol} 開局天時：【${h.name}】</div><div style="color:#f5efe2; font-size:0.75rem; margin-top:2px;">${h.desc}</div></div>`;
        subEl.innerHTML = orderTxt + hexBox;
        btnEl.disabled = false;
        btnEl.className = 'btn ' + (isYang ? 'gold' : 'primary') + ' yinyang-div-btn';
        btnEl.textContent = '⚔ 開始對弈';
      }, 650);
    };

    coinEl.onclick = triggerThrow;
    btnEl.onclick = (e) => {
      e.stopPropagation();
      if (phase === 'ready') triggerThrow(e);
      else if (phase === 'done') finish();
    };
    div.onclick = () => {
      if (phase === 'done') finish();
    };
    sLayer.appendChild(div);
  });
}
