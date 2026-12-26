/* main.js — boots the game: the HD canvas (sized to the window at device resolution, drawn through gfx.js), the
   fixed 60 Hz loop, the current screen, settings, auto-pause, mute and full screen. */
'use strict';

const Game = (() => {
  const view = document.getElementById('game');
  const ctx = GFX.init(view);
  const DEFAULTS = { gfx: 'high', autoGfx: true, glow: 1, fx: 'high', shake: 1, flash: true, zoom: true, fps: false,
    nums: true, tags: true, impact: true, cutin: 'full', speed: 1 };
  const settings = Object.assign({}, DEFAULTS, Store.get('settings', {}));
  if (!GFX.Q[settings.gfx]) settings.gfx = 'high';
  if (settings.shake === true) settings.shake = 1; else if (settings.shake === false) settings.shake = 0;
  delete settings.crt;
  let toastT = 0, toastMsg = '', crash = null, cssW = 0, cssH = 0;

  /* fit 16:9 in the window; the backing store follows at device resolution, capped by the graphics setting */
  function resize() {
    const s = Math.min(innerWidth / W, innerHeight / H);
    const cw = Math.max(W / 2, Math.floor(W * s)), ch = Math.max(H / 2, Math.round(cw * H / W));
    view.style.width = cw + 'px'; view.style.height = ch + 'px';
    cssW = cw; cssH = ch;
    GFX.setQuality(auto || settings.gfx);
    GFX.resize(cw, ch);
  }

  /* if drawing is too slow for this device, step the quality down for the session (the saved setting stays) */
  let auto = null, slowT = 0, ema = 8, gapE = 16.7;
  function watch(ms, gap) {
    ema += (ms - ema) * 0.05;
    if (gap > 0 && gap < 250) gapE += (gap - gapE) * 0.03;
    if (window.__noAutoGfx || settings.autoGfx === false || GFX.quality === 'low') return;
    /* slow when drawing itself takes long, or when the graphics card holds frames back (well under 40 fps) */
    slowT = ema > 15 || gapE > 28 ? slowT + 1 : Math.max(0, slowT - 2);
    if (slowT > 180) { auto = GFX.quality === 'high' ? 'medium' : 'low'; slowT = 0; ema = 8; gapE = 16.7; resize(); }
  }

  const G = {
    settings, scene: null, ctx, view,
    save() { Store.set('settings', settings); },
    setGfx(q) { settings.gfx = q; auto = null; G.save(); resize(); },
    resetSettings() { for (const k in settings) delete settings[k]; Object.assign(settings, DEFAULTS); auto = null; G.save(); resize(); },
    get autoQuality() { return auto; },
    go(s) { if (G.scene && G.scene.exit) G.scene.exit(); G.scene = s; if (s.enter) s.enter(); },
    toast(msg) { toastMsg = msg; toastT = 1.6; },
    pause() { if (G.scene && G.scene.pause) G.scene.pause(); },
    fullscreen() {
      const el = document.documentElement;
      try {
        if (document.fullscreenElement) { document.exitFullscreen(); return; }
        const p = el.requestFullscreen ? el.requestFullscreen() : el.webkitRequestFullscreen ? el.webkitRequestFullscreen() : null;
        if (p && p.catch) p.catch(() => G.toast('FULL SCREEN IS NOT ALLOWED HERE')); else if (!p && !el.webkitRequestFullscreen) G.toast('FULL SCREEN IS NOT ALLOWED HERE');
      } catch (e) { G.toast('FULL SCREEN IS NOT ALLOWED HERE'); }
    },
  };

  function step() {
    if (crash) {
      const ev = INP.menu();
      if (ev.ok || ev.back || INP.ptr.click) { crash = null; try { G.go(new MainMenu()); } catch (e) { crash = String(e && e.message || e); } }
      return;
    }
    if (INP.keyPressed('KeyM')) G.toast(SND.toggleMute() ? 'SOUND OFF  (M)' : 'SOUND ON  (M)');
    G.scene.update();
    if (toastT > 0) toastT -= DT;
  }
  function reset() {
    ctx.globalAlpha = 1; ctx.globalCompositeOperation = 'source-over'; ctx.filter = 'none';
    ctx.imageSmoothingEnabled = true; ctx.lineJoin = 'round'; ctx.lineCap = 'round';
    GFX.screen(ctx);
  }
  function draw() {
    reset();
    if (crash) {
      const g = ctx.createLinearGradient(0, 0, 0, H); g.addColorStop(0, '#120a20'); g.addColorStop(1, '#04140a');
      ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
      FONT.draw(ctx, 'DOOM HAS SABOTAGED THE GAME!', W / 2, 84, { c: '#3aff7a', a: 'center', s: 3, ol: '#02100a' });
      FONT.wrap(crash.toUpperCase(), 420, 1, true).slice(0, 4).forEach((l, i) => FONT.draw(ctx, l, W / 2, 124 + i * 9, { c: '#ff9bb0', a: 'center', small: true }));
      FONT.draw(ctx, 'PRESS ENTER OR TAP FOR THE MAIN MENU', W / 2, 170, { c: '#ffffff', a: 'center' });
      return;
    }
    G.scene.draw(ctx);
    reset();
    if (toastT > 0) {
      const w = FONT.width(toastMsg) + 16, a = Math.min(1, toastT * 4);
      ctx.globalAlpha = a;
      GFX.rr(ctx, W / 2 - w / 2, 3, w, 14, 4); ctx.fillStyle = 'rgba(14,10,24,0.92)'; ctx.fill();
      ctx.lineWidth = 0.6; ctx.strokeStyle = 'rgba(255,210,58,0.7)'; ctx.stroke();
      FONT.draw(ctx, toastMsg, W / 2, 6.5, { c: '#ffd23a', a: 'center' });
      ctx.globalAlpha = 1;
    }
    if (settings.fps) {
      const s = Math.round(fps) + ' FPS  ' + GFX.w + 'P ' + GFX.quality.toUpperCase();
      GFX.rr(ctx, W - FONT.width(s, 1, true) - 8, H - 11, FONT.width(s, 1, true) + 6, 8, 2); ctx.fillStyle = 'rgba(0,0,0,0.55)'; ctx.fill();
      FONT.draw(ctx, s, W - 5, H - 9.5, { c: fps >= 50 ? '#5be38a' : fps >= 30 ? '#ffd23a' : '#ff5a5a', a: 'right', small: true });
    }
  }
  let fps = 60;

  let last = performance.now(), acc = 0;
  function loop(now) {
    requestAnimationFrame(loop);
    const gap = now - last;
    if (gap > 0 && gap < 500) fps += (1000 / gap - fps) * 0.05;
    acc += Math.min(0.1, Math.max(0, gap) / 1000); last = now;
    let n = 0;
    try {
      while (acc >= DT && n < 4) { acc -= DT; n++; step(); INP.endStep(); }
      if (n) { const t0 = performance.now(); draw(); watch(performance.now() - t0, gap); }
    } catch (e) {
      console.error(e); crash = String(e && e.message || e); INP.endStep();
      try { draw(); } catch (e2) { /* nothing more to do */ }
    }
  }

  G.boot = () => {
    resize(); addEventListener('resize', resize);
    if (window.visualViewport) visualViewport.addEventListener('resize', resize);
    INP.bindCanvas(view);
    view.addEventListener('pointerdown', () => view.focus({ preventScroll: true }));
    try { view.focus({ preventScroll: true }); } catch (e) { /* not focusable yet */ }
    INP.bindTouch(document.querySelector('.touch-ui'));
    document.querySelector('.pausebtn').addEventListener('pointerdown', e => { e.preventDefault(); e.stopPropagation(); G.pause(); });
    document.addEventListener('visibilitychange', () => { if (document.hidden) G.pause(); });
    addEventListener('blur', () => G.pause());
    G.save();
    G.go(new TitleScene());
    requestAnimationFrame(t => { last = t; loop(t); });
  };
  G.size = () => [cssW, cssH];
  return G;
})();

/* inside the Claude viewer, keep the menu choices across page updates; elsewhere just start */
{
  const hot = window.claude && window.claude.hot;
  const start = data => { if (data && data.c) Object.assign(Flow.c, data.c); Game.boot(); };
  if (hot && hot.snapshot) hot.snapshot(() => ({ c: Flow.c }));
  if (hot && hot.ready) hot.ready(start); else start((hot && hot.data) || {});
}
