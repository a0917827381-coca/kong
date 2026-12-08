// 《論語戰棋・墨韻》v3.5.2 — battle_render.js（攝影機、60fps 幀機、VfxEngine 特效與棋盤/HUD 渲染）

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

function syncUnitDomPos(u, x, y, gliding) {
  const tr = `translate3d(${x.toFixed(1)}px, ${y.toFixed(1)}px, 0)`;
  const anc = unitAncMap.get(u.id);
  if (anc) {
    anc.classList.toggle('gliding', Boolean(gliding));
    if (anc._lastTr !== tr) { anc.style.transform = tr; anc._lastTr = tr; }
    if (gliding && u.hp > 0) {
      const approxR = Math.max(0, Math.min(GRID_SIZE - 1, Math.round(y / TILE_PX)));
      const zi = String(10 + approxR * 2 + (u.id === selectedUnitId ? 1 : 0));
      if (anc.style.zIndex !== zi) anc.style.zIndex = zi;
      anc.classList.toggle('flip-left', isBoardFlipped() ? !u.facingLeft : u.facingLeft);
    }
  }
  const hud = unitHudMap.get(u.id);
  if (hud) {
    hud.classList.toggle('gliding', Boolean(gliding));
    if (hud._lastTr !== tr) { hud.style.transform = tr; hud._lastTr = tr; }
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


let animLoopRunning = false, lastFrameTs = 0, hitstopUntil = 0;
let globalIdleTimer = 0, globalIdleFrame = 0;
function startAnimLoop() { if (!animLoopRunning) { animLoopRunning = true; requestAnimationFrame(tickAnimations); } }
function tickAnimations(ts) {
  if (!lastFrameTs) lastFrameTs = ts;
  const dt = Math.min(0.05, (ts - lastFrameTs) / 1000); lastFrameTs = ts;
  if (currentScene === 'battle') {
    const moveLerp = 1 - Math.exp(-11 * dt);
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
    for (let i = 0; i < units.length; i++) {
      const u = units[i];
      if (u._glide) {
        const g = u._glide;
        g.elapsed += dt;
        const totalSegs = Math.max(1, g.points.length - 1);
        const totalDur = totalSegs * g.stepDur;
        const prog = totalDur > 0 ? Math.min(1, g.elapsed / totalDur) : 1;
        const f = prog * totalSegs;
        const segIdx = Math.min(totalSegs - 1, Math.floor(f));
        const segT = Math.min(1, f - segIdx);
        const p0 = g.points[segIdx], p1 = g.points[segIdx + 1];
        if (segIdx > g.lastSegIdx) {
          g.lastSegIdx = segIdx;
          if (p1.c < p0.c) u.facingLeft = true;
          else if (p1.c > p0.c) u.facingLeft = false;
          AudioManager.play('move');
        }
        u.visX = p0.x + (p1.x - p0.x) * segT;
        u.visY = p0.y + (p1.y - p0.y) * segT;
        unitCanvasDirty = true;
        syncUnitDomPos(u, u.visX, u.visY, true);
        focusCameraOnWorld(u.visX + TILE_PX * 0.5, u.visY + TILE_PX * 0.5, false);
        if (prog >= 1) {
          const lastPt = g.points[totalSegs];
          u.r = lastPt.r; u.c = lastPt.c;
          u.visX = lastPt.x; u.visY = lastPt.y;
          syncUnitDomPos(u, u.visX, u.visY, false);
          const doneCb = g.onDone;
          u._glide = null;
          if (doneCb) doneCb();
        }
      } else {
        const vpos = toViewPos(u.r, u.c);
        const tx = vpos.c * TILE_PX, ty = vpos.r * TILE_PX;
        if (u.visX === undefined) { u.visX = tx; u.visY = ty; }
        const dx = tx - u.visX, dy = ty - u.visY;
        if (Math.abs(dx) > 0.4 || Math.abs(dy) > 0.4) {
          u.visX += dx * moveLerp;
          u.visY += dy * moveLerp;
          unitCanvasDirty = true;
          syncUnitDomPos(u, u.visX, u.visY, true);
        } else if (u.visX !== tx || u.visY !== ty) {
          u.visX = tx; u.visY = ty;
          unitCanvasDirty = true;
          syncUnitDomPos(u, u.visX, u.visY, false);
        }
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
      const st = u.animState || 'idle';
      if (st === 'idle') {
        if (idleTicked) {
          u.animFrame = globalIdleFrame;
          updateUnitVisualFrame(u);
        }
        continue;
      }
      const def = ANIM_DEFS[st] || ANIM_DEFS.idle;
      u.animTimer = (u.animTimer || 0) + dt;
      if (u.animTimer >= 1 / def.fps) {
        u.animTimer -= 1 / def.fps; u.animFrame = (u.animFrame || 0) + 1;
        if (u.animFrame >= def.count) {
          if (def.loop) u.animFrame = 0;
          else { u.animState = (u.hp <= 0) ? 'die' : 'idle'; u.animFrame = (u.hp <= 0) ? def.count - 1 : globalIdleFrame; }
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

  clearMovePathPreview() {
    this.effects = this.effects.filter(e => e.type !== 'movePreview');
  },

  spawnMovePathPreview(unit, path, isFriendly = true, holdDur = 0.80, stepDur = 0.22) {
    if (!unit || !Array.isArray(path) || path.length === 0) return;
    this.clearMovePathPreview();
    let finalFacingLeft = Boolean(unit.facingLeft);
    let prevC = unit.c;
    for (let i = 0; i < path.length; i++) {
      if (path[i].c < prevC) finalFacingLeft = true;
      else if (path[i].c > prevC) finalFacingLeft = false;
      prevC = path[i].c;
    }
    this.effects.push({
      type: 'movePreview',
      unit,
      path: path.map(pt => ({ r: pt.r, c: pt.c })),
      isFriendly,
      finalFacingLeft,
      holdDur,
      stepDur,
      t: 0,
      dur: holdDur + path.length * stepDur + 0.16
    });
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
      } else if (e.type === 'movePreview' && e.path && e.path.length > 0) {
        const n = e.path.length;
        const stagger = e.holdDur <= 0.05 ? Math.min(0.04, 0.14 / Math.max(1, n)) : Math.min(0.085, 0.34 / Math.max(1, n));
        const borderCol = e.isFriendly ? '#ecd29b' : '#f09c97';
        const innerRgba = e.isFriendly ? 'rgba(110, 168, 161, 0.24)' : 'rgba(200, 62, 55, 0.24)';
        const destGlowRgba = e.isFriendly ? 'rgba(212, 175, 106, 0.26)' : 'rgba(232, 90, 84, 0.28)';
        const breath = 0.88 + 0.12 * Math.sin(e.t * 6.5);

        // 1. 踏步光磚骨牌（起跑同時展開，踏過後柔順淡出）
        for (let k = 0; k < n; k++) {
          const isDest = (k === n - 1);
          const tIn = e.t - k * stagger;
          if (tIn <= 0) continue;
          const easeIn = 1 - Math.pow(1 - Math.min(1, tIn / 0.11), 3);
          const stepLeaveT = e.holdDur + (k + 0.72) * e.stepDur;
          const fadeOut = e.t > stepLeaveT ? Math.max(0, 1 - (e.t - stepLeaveT) / 0.18) : 1;
          const tileAlpha = easeIn * fadeOut * breath;
          if (tileAlpha <= 0.01) continue;

          const p = this.tileCenter(e.path[k].r, e.path[k].c);
          const half = (TILE_PX / 2 - 8) * (0.92 + 0.08 * easeIn);
          const arm = isDest ? 18 : 13;

          ctx.save();
          ctx.translate(p.x, p.y);
          ctx.globalAlpha = tileAlpha;

          // 柔和漸層光磚底色
          const grad = ctx.createRadialGradient(0, 0, 4, 0, 0, half * 1.2);
          grad.addColorStop(0, isDest ? destGlowRgba : innerRgba);
          grad.addColorStop(1, 'rgba(12, 13, 14, 0.02)');
          ctx.fillStyle = grad;
          ctx.fillRect(-half, -half, half * 2, half * 2);

          // 終點格細金內框
          if (isDest) {
            ctx.strokeStyle = borderCol;
            ctx.globalAlpha = tileAlpha * 0.42;
            ctx.lineWidth = 1.6;
            ctx.strokeRect(-half + 4, -half + 4, (half - 4) * 2, (half - 4) * 2);
            ctx.globalAlpha = tileAlpha;
          }

          // 古風四角極細 L 型邊框
          ctx.strokeStyle = borderCol;
          ctx.lineWidth = isDest ? 2.6 : 2.0;
          ctx.lineCap = 'square';
          ctx.beginPath();
          // 左上
          ctx.moveTo(-half, -half + arm); ctx.lineTo(-half, -half); ctx.lineTo(-half + arm, -half);
          // 右上
          ctx.moveTo(half - arm, -half); ctx.lineTo(half, -half); ctx.lineTo(half, -half + arm);
          // 右下
          ctx.moveTo(half, half - arm); ctx.lineTo(half, half); ctx.lineTo(half - arm, half);
          // 左下
          ctx.moveTo(-half + arm, half); ctx.lineTo(-half, half); ctx.lineTo(-half, half - arm);
          ctx.stroke();

          // 中途踏步格：極簡小菱形步點
          if (!isDest) {
            ctx.fillStyle = borderCol;
            ctx.globalAlpha = tileAlpha * 0.62;
            ctx.beginPath();
            ctx.moveTo(0, -5); ctx.lineTo(5, 0); ctx.lineTo(0, 5); ctx.lineTo(-5, 0);
            ctx.closePath();
            ctx.fill();
          }
          ctx.restore();
        }

        // 2. 終點半透明武將殘影（起跑同時於終點浮現，本尊抵達時淡出）
        const destStart = (n - 1) * stagger;
        const destIn = e.t - destStart;
        const destArriveT = e.holdDur + Math.max(0.05, (n - 0.35) * e.stepDur);
        const destFadeOut = e.t > destArriveT ? Math.max(0, 1 - (e.t - destArriveT) / 0.16) : 1;
        if (destIn > 0 && destFadeOut > 0.01 && e.unit) {
          const dEase = 1 - Math.pow(1 - Math.min(1, destIn / 0.20), 3);
          const ghostAlpha = dEase * destFadeOut * (0.46 + 0.08 * Math.sin(e.t * 5.5));
          const dp = this.tileCenter(e.path[n - 1].r, e.path[n - 1].c);
          const hoverY = Math.sin(e.t * 5.2) * 2.5;
          const u = e.unit;
          const sheet = customSprites[u.tplKey] || customSprites[u.id] || autoLoadedSprites[u.tplKey] || autoLoadedSprites[u.id];
          const visFaceLeft = isBoardFlipped() ? !e.finalFacingLeft : e.finalFacingLeft;

          ctx.save();
          // 殘影腳底微光定點橢圓
          ctx.globalAlpha = ghostAlpha * 0.85;
          ctx.strokeStyle = borderCol;
          ctx.lineWidth = 2.0;
          ctx.beginPath();
          ctx.ellipse(dp.x, dp.y + 34, 34 * (0.94 + 0.06 * dEase), 13 * (0.94 + 0.06 * dEase), 0, 0, Math.PI * 2);
          ctx.stroke();

          if (sheet) {
            ctx.imageSmoothingEnabled = false;
            ctx.translate(dp.x, dp.y - 10 + hoverY);
            if (visFaceLeft) ctx.scale(-1, 1);
            ctx.globalAlpha = ghostAlpha;
            ctx.drawImage(sheet, 0, 0, 128, 128, -64, -64, 128, 128);
            // 輕微靈光輪廓提亮，一眼區分本尊與殘影
            ctx.globalCompositeOperation = 'lighter';
            ctx.globalAlpha = ghostAlpha * 0.24;
            ctx.drawImage(sheet, 0, 0, 128, 128, -64, -64, 128, 128);
          } else {
            ctx.translate(dp.x, dp.y - 4 + hoverY);
            ctx.globalAlpha = ghostAlpha;
            ctx.fillStyle = u.color || '#2e2a24';
            ctx.strokeStyle = borderCol;
            ctx.lineWidth = 2.5;
            ctx.beginPath();
            ctx.arc(0, 0, 36, 0, Math.PI * 2);
            ctx.fill();
            ctx.stroke();
            ctx.fillStyle = '#fff8ea';
            ctx.font = '900 36px "Noto Serif TC", "KaiTi", serif';
            ctx.textAlign = 'center';
            ctx.textBaseline = 'middle';
            ctx.fillText(u.char || '將', 0, 2);
          }
          ctx.restore();
        }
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
  const id = getHeroKey(attacker) || attacker.id || '';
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
      const glyph = (mainU && ULT_GLYPH_MAP[getHeroKey(mainU)]) || (mainU && mainU.char) || '絕';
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
  if (typeof lastBattleTicker !== 'undefined' && lastBattleTicker) {
    const tEl = document.getElementById('tickerTag');
    const mEl = document.getElementById('tickerText');
    const pEl = document.getElementById('tickerPts');
    if (tEl && tEl.textContent !== lastBattleTicker.tag) {
      tEl.textContent = lastBattleTicker.tag;
      tEl.className = 'ticker-tag' + (lastBattleTicker.kind ? ` ${lastBattleTicker.kind}` : '');
    }
    if (mEl && mEl.textContent !== lastBattleTicker.text) mEl.textContent = lastBattleTicker.text;
    if (pEl && pEl.textContent !== (lastBattleTicker.pts || '')) pEl.textContent = lastBattleTicker.pts || '';
  }
  const hex = getHex();
  const vp = document.getElementById('boardViewport');
  if (vp) vp.setAttribute('data-hex', awaitingOpeningDivination ? 'qian' : hex.id);

  if (awaitingOpeningDivination) {
    document.getElementById('hexTitle').textContent = '待卜天時';
    document.getElementById('hexDesc').textContent = '請擲卦決定先手與開局八純卦…';
  } else {
    const lockedNow = (typeof isHexDestinyLocked === 'function' && isHexDestinyLocked());
    document.getElementById('hexTitle').textContent = `${lockedNow ? '🔒' : ''}${hex.name}・${hexLockedByStage ? '鎖' : (lockedNow ? '天命鎖' : `剩${hexCountdown}`)}`;
    document.getElementById('hexDesc').textContent = lockedNow ? `【🔒天命鎖定中・禁止改卦】${hex.desc}` : hex.desc;
  }
  const maxT = (activeStage.primaryGoal && activeStage.primaryGoal.type === 'turn_limit') ? getEffectiveTurnLimit() : (activeStage.victoryType === 'survive' ? activeStage.surviveTurns : null);
  document.getElementById('turnBadge').textContent = maxT ? `T${turnNumber}/${maxT}` : `T${turnNumber}`;
  const stBadge = document.getElementById('stateBadge');
  if (stBadge) stBadge.style.display = isPvpBattle() ? 'none' : '';
  const gStrip = document.getElementById('battleGoalStrip');
  if (gStrip) {
    const wasShown = gStrip.classList.contains('show');
    const pEl = document.getElementById('goalPillPrimary');
    const scEl = document.getElementById('goalScorePill');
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
          ? `⚔ 我方回合・剩${myReadyCnt}員`
          : (isAiPvpBattle() ? `🗼 第${activeStage?.floor || 1}重敵陣行動中` : '⏳ 對手行動中');
      }
      if (scEl) {
        scEl.style.display = 'inline-flex';
        scEl.innerHTML = `<span class="sc-me">我 ${mySc}</span><span class="sc-sep">/</span><span class="sc-foe">${foeSc} 敵</span><span class="sc-sep">(${PVP_WIN_SCORE})</span>`;
      }
      if (sEl) {
        const altarTxt = (turnNumber === 1) ? '🏛 T1佈陣' : `🏛 壇 ${myA}:${foeA}`;
        if (isOnlinePvp()) {
          sEl.className = 'goal-pill secondary' + (!onlinePvp.opponentOnline ? ' warn' : '');
          sEl.textContent = onlinePvp.opponentOnline
            ? `🟢房${onlinePvp.roomCode || '----'}・${altarTxt}`
            : `🟡暫離・房${onlinePvp.roomCode || '----'}`;
        } else {
          sEl.className = 'goal-pill secondary';
          sEl.textContent = altarTxt;
        }
      }
    } else {
      gStrip.classList.remove('pvp-my-turn', 'pvp-foe-turn');
      if (bStage) bStage.classList.remove('pvp-turn-mine', 'pvp-turn-foe');
      if (scEl) scEl.style.display = 'none';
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
  const myT = isPvpBattle() ? (isOnlinePvp() ? onlinePvp.myTeam : 'player') : 'player';
  const foeT = (myT === 'player') ? 'enemy' : 'player';
  const cmdBtn = document.getElementById('synCommanderBtn');
  if (cmdBtn) {
    if (isPvpBattle()) {
      const myCmdId = getTeamCommander(myT);
      const myCmdName = DATA_UNITS[myCmdId]?.name || '主帥';
      const myAura = DATA_COMMANDER_AURAS[myCmdId];
      cmdBtn.className = 'syn-tag on';
      cmdBtn.textContent = `👑我帥:${myCmdName}`;
      cmdBtn.title = myAura ? `我方主帥【${myCmdName}・${myAura.name}】：${myAura.desc}` : `我方主帥：${myCmdName}`;
    } else {
      cmdBtn.className = 'syn-tag';
    }
  }
  const syn = getActiveSynergies(myT);
  const fTag = document.getElementById('synFormationsTag');
  if (fTag) {
    const fList = getTeamActiveFormations(myT);
    if (fList.length > 0) {
      fTag.textContent = `我陣:${fList.map(f => `${f.icon}${f.name.slice(0,2)}${f.boosted ? '★' : ''}`).join('·')}`;
      fTag.className = 'syn-tag on';
      fTag.title = fList.map(f => `我方${f.icon}${f.name}${f.boosted ? '(天時×1.5)' : ''}：${f.short}`).join(' / ');
    } else {
      fTag.textContent = '';
      fTag.className = 'syn-tag';
    }
  }
  const foeCmdTag = document.getElementById('synFoeCommanderTag');
  if (foeCmdTag) {
    if (isPvpBattle()) {
      const foeCmdId = getTeamCommander(foeT);
      const foeCmdName = DATA_UNITS[foeCmdId]?.name || '主帥';
      const foeAura = DATA_COMMANDER_AURAS[foeCmdId];
      foeCmdTag.textContent = `⚔敵帥:${foeCmdName}`;
      foeCmdTag.className = 'syn-tag foe-cmd';
      foeCmdTag.title = foeAura ? `敵方主帥【${foeCmdName}・${foeAura.name}】：${foeAura.desc}` : `敵方主帥：${foeCmdName}`;
    } else {
      foeCmdTag.textContent = '';
      foeCmdTag.className = 'syn-tag';
    }
  }
  const foeFormTag = document.getElementById('synFoeFormationsTag');
  if (foeFormTag) {
    if (isPvpBattle()) {
      const foeFList = getTeamActiveFormations(foeT);
      if (foeFList.length > 0) {
        foeFormTag.textContent = `敵陣:${foeFList.map(f => `${f.icon}${f.name.slice(0,2)}${f.boosted ? '★' : ''}`).join('·')}`;
        foeFormTag.className = 'syn-tag foe-form';
        foeFormTag.title = foeFList.map(f => `敵方${f.icon}${f.name}${f.boosted ? '(天時×1.5)' : ''}：${f.short}`).join(' / ');
      } else {
        foeFormTag.textContent = '';
        foeFormTag.className = 'syn-tag';
      }
    } else {
      foeFormTag.textContent = '';
      foeFormTag.className = 'syn-tag';
    }
  }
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
        const selHk = sel ? getHeroKey(sel) : '';
        cls += (sel && ((actionMode === 'skill' && ['p_kong', 'p_hui', 'p_min', 'p_ranyou', 'p_yanzhengzai'].includes(selHk)) || (actionMode === 'ult' && selHk === 'p_gong'))) ? ' heal-range' : ' special-range';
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
    if (u.invincibleTurns > 0) flags.push('金身');
    if (u.lockHpTurns > 0) flags.push('鎖血');
    if (u.fatalShield) flags.push('齋');
    if (u.burnTurns > 0) { const bs = Math.max(1, u.burnStacks || 1); flags.push(bs > 1 ? `灼燒${bs}層·${u.burnTurns}回` : `灼燒·${u.burnTurns}回`); }
    if (u.internalBleedTurns > 0) { const bl = Math.max(1, u.bleedStacks || 1); flags.push(bl > 1 ? `內傷${bl}層·${u.internalBleedTurns}回` : `內傷·${u.internalBleedTurns}回`); }
    if (u.defBreakTurns > 0) flags.push(`破防·${u.defBreakTurns}回`);
    if (u.shakenTurns > 0) flags.push(`動搖·${u.shakenTurns}回`);
    if (u.atkDownTurns > 0) flags.push(`降攻·${u.atkDownTurns}回`);
    if (u.vulnerableTurns > 0) flags.push(`易傷·${u.vulnerableTurns}回`);
    if (u.stunned) flags.push('暈眩·1回');
    if (u.delayedStun) flags.push('延暈·1回');
    if (u.sleepTurns > 0) flags.push(`睡眠·${u.sleepTurns}回`);
    if (u.frozenTurns > 0) flags.push(`凍結·${u.frozenTurns}回`);
    if (u.confusedTurns > 0) flags.push(`混亂·${u.confusedTurns}回`);
    if (u.silenceTurns > 0) flags.push(`沉默·${u.silenceTurns}回`);
    if (u.doubtTurns > 0) flags.push(`懷疑·${u.doubtTurns}回`);
    if (u.harshTaxTurns > 0) flags.push(`苛政·${u.harshTaxTurns}回`);
    if (u.thornsShield > 0) flags.push(`反傷盾${u.thornsShield}`);
    if (u.shield > 0) flags.push(`護盾${u.shield}`);
    if (u.tauntTurns > 0) flags.push(`嘲諷·${u.tauntTurns}回`);
    if (u.dodgeCounterTurns > 0) flags.push(`閃反·${u.dodgeCounterTurns}回`);
    if (u.stealthTurns > 0) flags.push(`隱身·${u.stealthTurns}回`);
    if (u.buffTurns > 0 || u.hasteBuffTurns > 0) flags.push(`增益·${Math.max(u.buffTurns || 0, u.hasteBuffTurns || 0)}回`);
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
    const flagTxt = flags.slice(0, 2).join('·');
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

  const canUndoMove = (gameState === STATE.PLAYER_TURN && isMyOnlineTurn() && Boolean(pendingMove));
  const canStepBack = (gameState === STATE.PLAYER_TURN && isMyOnlineTurn() && Boolean(pendingMove || pendingAction || actionMode !== 'move' || showCmdPopover));
  if (undoBtn) {
    undoBtn.style.display = canStepBack ? 'inline-flex' : 'none';
    undoBtn.textContent = (canUndoMove && !pendingAction && actionMode === 'move') ? '↩ 悔步' : '↩ 上一步';
  }
  const canUndo = canUndoMove;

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
    : (DATA_UNITS[getHeroKey(u)] && !u.isTower && !u.isSummon
        ? `<button class="btn sm ${u.team === 'enemy' ? 'danger' : ''}" style="min-height:26px; padding:2px 7px; font-size:0.68rem;" onclick="openPvpUnitDetail('${u.id}')">狀態詳情</button>`
        : '');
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
      ${(() => {
        const chips = [];
        if (u.burnTurns > 0) chips.push(`<span class="st-chip bad">🔥灼燒${Math.max(1, u.burnStacks || 1)}層·剩${u.burnTurns}回</span>`);
        if (u.internalBleedTurns > 0) chips.push(`<span class="st-chip bad">🩸內傷${Math.max(1, u.bleedStacks || 1)}層·剩${u.internalBleedTurns}回</span>`);
        if (u.defBreakTurns > 0) chips.push(`<span class="st-chip bad">💔破防·${u.defBreakTurns}回</span>`);
        if (u.shakenTurns > 0) chips.push(`<span class="st-chip bad">🌀動搖·${u.shakenTurns}回</span>`);
        if (u.atkDownTurns > 0) chips.push(`<span class="st-chip bad">⬇降攻·${u.atkDownTurns}回</span>`);
        if (u.vulnerableTurns > 0) chips.push(`<span class="st-chip bad">🎯易傷·${u.vulnerableTurns}回</span>`);
        if (u.stunned) chips.push(`<span class="st-chip bad">⚡暈眩·1回</span>`);
        if (u.delayedStun) chips.push(`<span class="st-chip bad">⏳延暈·1回</span>`);
        if (u.sleepTurns > 0) chips.push(`<span class="st-chip bad">💤睡眠·${u.sleepTurns}回</span>`);
        if (u.frozenTurns > 0) chips.push(`<span class="st-chip bad">❄凍結·${u.frozenTurns}回</span>`);
        if (u.confusedTurns > 0) chips.push(`<span class="st-chip bad">😵混亂·${u.confusedTurns}回</span>`);
        if (u.silenceTurns > 0) chips.push(`<span class="st-chip bad">🔇沉默·${u.silenceTurns}回</span>`);
        if (u.doubtTurns > 0) chips.push(`<span class="st-chip bad">❓懷疑·${u.doubtTurns}回</span>`);
        if (u.harshTaxTurns > 0) chips.push(`<span class="st-chip bad">🐅苛政·${u.harshTaxTurns}回</span>`);
        if (u.thornsShield > 0) chips.push(`<span class="st-chip ref">↩反傷·${u.thornsShield}</span>`);
        if (u.shield > 0) chips.push(`<span class="st-chip good">🛡護盾·${u.shield}</span>`);
        if (u.tauntTurns > 0) chips.push(`<span class="st-chip good">💢嘲諷·${u.tauntTurns}回</span>`);
        if (u.dodgeCounterTurns > 0) chips.push(`<span class="st-chip good">💫閃反·${u.dodgeCounterTurns}回</span>`);
        if (u.stealthTurns > 0) chips.push(`<span class="st-chip good">🌫隱身·${u.stealthTurns}回</span>`);
        if (u.buffTurns > 0 || u.hasteBuffTurns > 0) chips.push(`<span class="st-chip good">⬆增益·${Math.max(u.buffTurns || 0, u.hasteBuffTurns || 0)}回</span>`);
        return chips.length ? `<div class="capsule-status-chips">${chips.join('')}</div>` : '';
      })()}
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
  if (!isMyOnlineTurn() || !u || u.team !== getActiveControlTeam() || u.isTower || u.stunned || u.sleepTurns > 0 || (u.ap <= 0 && !canKongHexFlip(u) && !canGongHexFlip(u) && !canBloodHexFlip(u))) return;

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
    let htmlStr = `<div class="cmd-pop-header"><span>【${u.name}】指令${lwTag ? `・${lwTag.slice(0,5)}` : ''}</span><span class="cmd-pop-head-r"><span>戰意 ${u.qi}/${MAX_MORALE}${u.qi >= 2 ? '⚔' : ''}</span><button type="button" class="cmd-pop-close" onclick="stepBackBattleUi()" title="返回上一步">↩</button></span></div>`;

    if (pendingMove && pendingMove.unitId === u.id) {
      htmlStr += `<button class="cmd-btn undo" onclick="undoPendingMove()">↩ 悔步（退回原位）</button>`;
    } else {
      htmlStr += `<button class="cmd-btn back" onclick="closeCmdPopoverToMove()">↩ 返回上一步（重選走位）</button>`;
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
    if (canBloodHexFlip(u)) {
      const bCost = Math.max(1, Math.floor(u.hp * 0.20));
      const bHexName = (DATA_HEXAGRAMS.find(h => h.id === u.trigram) || {}).name || '本命卦';
      htmlStr += `<button class="cmd-btn bloodflip" onclick="showCmdPopover=false; renderFloatingUi(); executeBloodHexFlip();">
        <div class="cmd-btn-top"><span>🩸 燃血易卦</span><span style="font-size:0.68rem;">0AP・-${bCost}血(20%)</span></div>
        <div class="cmd-btn-sub">杏壇改為【${bHexName}】＋🔒天命鎖定1回合（每場1次）</div>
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
    let pen = (syn.earthSky && getHeroKey(u) === 'p_kong') ? 0.30 : 0;
    if (sk.type === 'armor_pierce') pen = Math.max(pen, 0.45);
    let bMult = sk.mult || 1.0;
    if (sk.type === 'zhong_still' && !u.moved) bMult *= (hasExclusiveActive(u, 'ex_zhonggong') ? 1.50 : 1.45);
    if (u.stealthTurns > 0) bMult *= 1.35;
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
      const dmg = calcDamage(stats.atk * sk.mult * hex.yangBoost, getEffectiveStats(target).def * 0.55, false, target);
      const critPct = Math.min(100, Math.round((hex.critRate + 0.15 + getTeamCmdCritBonus(u.team)) * 100));
      return {
        title: `✦ ${sk.name} → ${target.name}`,
        metrics: `預計 2 段總傷 <strong style="color:#e86b64;">${dmg}</strong>＋破防｜暴擊率 <strong style="color:#e8a15d;">${critPct}%</strong>｜太極：${willTaiji ? '<strong style="color:#ecd29b;">★ 觸發！</strong>' : '無'}`,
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

const floatTextScheduleMap = new Map();
function spawnFloatText(r, c, text, type = 'dmg') {
  const fx = document.getElementById('fxLayer');
  if (!fx) return;
  const now = performance.now();
  const k = `${r},${c}`;
  const rec = floatTextScheduleMap.get(k);
  let delay = 0, slot = 0;
  if (rec && rec.nextAt > now) {
    delay = Math.min(840, rec.nextAt - now);
    slot = (rec.slot + 1) % 4;
    rec.nextAt = now + delay + 210;
    rec.slot = slot;
  } else {
    floatTextScheduleMap.set(k, { nextAt: now + 210, slot: 0 });
  }
  const launch = () => {
    const el = document.createElement('div');
    const vp = toViewPos(r, c);
    el.className = `float-text ${type}`;
    el.textContent = text;
    el.style.left = `${vp.c * TILE_PX + TILE_PX / 2}px`;
    el.style.top = `${vp.r * TILE_PX + 18 - slot * 24}px`;
    fx.appendChild(el);
    setTimeout(() => el.remove(), type === 'taiji' ? 1900 : 1600);
  };
  if (delay > 0) setTimeout(launch, delay);
  else launch();
}
function addLog(msg, cls = '') {
  const box = document.getElementById('logBox'), div = document.createElement('div');
  div.className = `log-entry ${cls}`; div.textContent = msg;
  box.appendChild(div); box.scrollTop = box.scrollHeight;
}
