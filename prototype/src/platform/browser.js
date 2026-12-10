// Browser platform layer (dev + Playwright). Mirrors what the iOS app's native layer provides
// (safe area, storage, touch, lifecycle, audio, IAP) so game logic never touches the DOM.
export function createBrowserPlatform() {
  const qs = new URLSearchParams(location.search);
  const canvas = document.getElementById('game');
  const notch = qs.get('safe') !== '0';        // iPhone sim: Dynamic Island top inset 59pt, home indicator 34pt
  const memStore = {};
  const storage = {
    get(k) { try { return localStorage.getItem(k); } catch (e) { return memStore[k] || null; } },
    set(k, v) { try { localStorage.setItem(k, v); } catch (e) { memStore[k] = v; } },
    remove(k) { try { localStorage.removeItem(k); } catch (e) { delete memStore[k]; } },
  };
  const listeners = { resize: [] };
  window.addEventListener('resize', () => listeners.resize.forEach(f => f()));
  return {
    name: 'browser', canvas, params: { debug: qs.get('debug') === '1', fresh: qs.get('fresh') === '1', hero: qs.get('hero'), manual: qs.get('manual') === '1', closeUp: qs.get('closeup') !== '0', hour: qs.has('hour') ? Number(qs.get('hour')) : null, weather: qs.get('weather'), reduceMotion: qs.get('rm') === '1' || !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches) },
    getViewport() {
      const width = window.innerWidth, height = window.innerHeight;
      const safe = notch ? { top: 59, bottom: 34 } : { top: 0, bottom: 0 };
      return { width, height, dpr: Math.min(window.devicePixelRatio || 1, 3), safe };
    },
    onResize(f) { listeners.resize.push(f); },
    now: () => performance.now(), wall: () => Date.now(),
    raf: f => requestAnimationFrame(f),
    makeCanvas(w, h) { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; },   // offscreen layers (foreground cache)
    loadImage(src) { return new Promise((res, rej) => { const im = new Image(); im.onload = () => res(im); im.onerror = () => rej(new Error('img ' + src)); im.src = src; }); },
    storage,
    onTouch(h) {   // h.start/move/end({id,x,y}) in CSS px
      const pos = e => ({ x: e.clientX, y: e.clientY, id: e.pointerId });
      canvas.addEventListener('pointerdown', e => { canvas.setPointerCapture && canvas.setPointerCapture(e.pointerId); h.start(pos(e)); e.preventDefault(); });
      canvas.addEventListener('pointermove', e => h.move(pos(e)));
      canvas.addEventListener('pointerup', e => h.end(pos(e)));
      canvas.addEventListener('pointercancel', e => h.cancel && h.cancel(pos(e)));
    },
    onHide(f) { document.addEventListener('visibilitychange', () => { if (document.hidden) f(); }); window.addEventListener('pagehide', f); },
    onShow(f) { document.addEventListener('visibilitychange', () => { if (!document.hidden) f(); }); },
    loadArrayBuffer(src) { return fetch(src).then(r => { if (!r.ok) throw new Error('fetch ' + src); return r.arrayBuffer(); }); },   // music files (WeChat: wx.getFileSystemManager().readFile)
    createAudioContext() { const C = window.AudioContext || window.webkitAudioContext; return C ? new C() : null; },
    haptic(tier, pattern) { try { navigator.vibrate && navigator.vibrate(pattern || [8]); } catch (e) {} },
    // IAP STUB (StoreKit 2 in the native app). Entitlement is kept apart from progress.
    iap: {
      isFullUnlocked() { return storage.get('seaside.ent.full') === '1'; },
      purchaseFull(ms) { return new Promise(res => setTimeout(() => { storage.set('seaside.ent.full', '1'); res(true); }, ms)); },
      restore(ms) { return new Promise(res => setTimeout(() => res(storage.get('seaside.ent.full') === '1'), ms)); },
      reset() { storage.remove('seaside.ent.full'); },
    },
  };
}
