/* main.js — boots the game: the canvas and its crisp scaling, the fixed 60 Hz loop, the current screen,
   settings, auto-pause, mute and full screen. */
'use strict';

const Game = (() => {
  const view = document.getElementById('game'), vctx = view.getContext('2d');
  const cv = U.canvas(W, H), ctx = cv.getContext('2d');
  ctx.imageSmoothingEnabled = false;
  let up = null, upx = null, k = 0;
  const settings = Object.assign({ shake: true, crt: false }, Store.get('settings', {}));
  let toastT = 0, toastMsg = '', crash = null;

  /* sharp scaling: blow the 480x270 frame up by a whole number with hard pixels, then let the browser smooth only
     the last fraction. Pixels stay square and even at any window size. */
  function resize() {
    const s = Math.min(innerWidth / W, innerHeight / H);
    const cw = Math.max(W / 2, Math.floor(W * s)), ch = Math.max(H / 2, Math.floor(H * s));
    view.style.width = cw + 'px'; view.style.height = ch + 'px';
    const dpr = window.devicePixelRatio || 1;
    view.width = Math.round(cw * dpr); view.height = Math.round(ch * dpr);
    const nk = Math.max(1, Math.ceil(view.width / W - 0.01));
    if (nk !== k) { k = nk; up = U.canvas(W * k, H * k); upx = up.getContext('2d'); }
    document.documentElement.style.setProperty('--px', (ch / H) + 'px');
  }
  function present() {
    if (view.width === W * k && view.height === H * k) { vctx.imageSmoothingEnabled = false; vctx.drawImage(cv, 0, 0, view.width, view.height); return; }
    upx.imageSmoothingEnabled = false; upx.drawImage(cv, 0, 0, W * k, H * k);
    vctx.imageSmoothingEnabled = true; vctx.imageSmoothingQuality = 'high'; vctx.drawImage(up, 0, 0, view.width, view.height);
  }

  const G = {
    settings, scene: null, ctx, view,
    save() { Store.set('settings', settings); document.body.classList.toggle('crt', !!settings.crt); },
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
  function draw() {
    if (crash) {
      ctx.fillStyle = '#120c1c'; ctx.fillRect(0, 0, W, H);
      FONT.draw(ctx, 'DOOM HAS SABOTAGED THE GAME!', W / 2, 90, { c: '#3aff7a', a: 'center', s: 2 });
      FONT.wrap(crash.toUpperCase(), 420, 1, true).slice(0, 4).forEach((l, i) => FONT.draw(ctx, l, W / 2, 124 + i * 8, { c: '#ff9bb0', a: 'center', small: true }));
      FONT.draw(ctx, 'PRESS ENTER OR TAP FOR THE MAIN MENU', W / 2, 170, { c: '#ffffff', a: 'center' });
      return;
    }
    G.scene.draw(ctx);
    if (toastT > 0) {
      const w = FONT.width(toastMsg) + 12;
      ctx.fillStyle = 'rgba(18,12,28,0.9)'; ctx.fillRect(W / 2 - w / 2, 2, w, 13);
      FONT.draw(ctx, toastMsg, W / 2, 5, { c: '#ffd23a', a: 'center' });
    }
  }

  let last = performance.now(), acc = 0;
  function loop(now) {
    requestAnimationFrame(loop);
    acc += Math.min(0.1, Math.max(0, now - last) / 1000); last = now;
    let n = 0;
    try {
      while (acc >= DT && n < 4) { acc -= DT; n++; step(); INP.endStep(); }
      if (n) { draw(); present(); }
    } catch (e) {
      console.error(e); crash = String(e && e.message || e); INP.endStep();
      try { draw(); present(); } catch (e2) { /* nothing more to do */ }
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
  return G;
})();

/* inside the Claude viewer, keep the menu choices across page updates; elsewhere just start */
{
  const hot = window.claude && window.claude.hot;
  const start = data => { if (data && data.c) Object.assign(Flow.c, data.c); Game.boot(); };
  if (hot && hot.snapshot) hot.snapshot(() => ({ c: Flow.c }));
  if (hot && hot.ready) hot.ready(start); else start((hot && hot.data) || {});
}
