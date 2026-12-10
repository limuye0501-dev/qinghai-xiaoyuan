// Particles & flying things. Each effect: { update(dt)->alive, draw(ctx) }.
import { ease, clamp, lerp } from './tween.js';
import { coin, star4, text, textWidth, drop, rr } from './draw.js';

export class FX {
  constructor() { this.list = []; this.top = []; }
  add(e, top = true) { if (this._hudMode) e.hud = true; (top ? this.top : this.list).push(e); return e; }
  update(dt) { for (const l of [this.list, this.top]) for (let i = l.length - 1; i >= 0; i--) if (!l[i].update(dt)) l.splice(i, 1); }
  // cam(ctx): when given (close-up camera active), world-ish effects are drawn through the camera transform; effects flagged `hud` stay in screen space
  drawUnder(ctx) { for (const e of this.list) if (e.under) e.draw(ctx); }      // effects that belong BEHIND the hero (the plant that hops free at the pop)
  draw(ctx, top = true, cam = null, only = null) { for (const e of (top ? this.top : this.list)) { if (e.under || (only && !only(e))) continue; if (cam && !e.hud) { ctx.save(); cam(ctx); e.draw(ctx); ctx.restore(); } else e.draw(ctx); } }
  get busy() { return this.top.length > 0; }

  // ---- recipes -------------------------------------------------------------------------
  droplet(x0, y0, x1, y1, delay, onLand) {      // water arcing from the can to a bed
    let t = -delay; const dur = 0.36 + Math.random() * 0.1; const peak = 6 + Math.random() * 6; const jx = (Math.random() - 0.5) * 22, jy = (Math.random() - 0.5) * 10;   // IGS-3d: water leaves the spout and FALLS (it used to arc 70-110px up past the hero's hat)
    return this.add({
      update: dt => { t += dt; if (t >= dur) { onLand && onLand(x1 + jx, y1 + jy); return false; } return true; },
      draw: ctx => { if (t < 0) return; const k = t / dur; const x = lerp(x0, x1 + jx, k), y = y0 + (y1 + jy - y0) * (k * k * 0.85 + k * 0.15) - Math.sin(k * Math.PI) * peak;
        ctx.save(); ctx.globalAlpha = 0.95; drop(ctx, x, y, 0.55 - 0.1 * k); ctx.restore(); },
    });
  }
  splash(x, y, n = 5) {
    for (let i = 0; i < n; i++) {
      const a = -Math.PI * (0.15 + 0.7 * Math.random()); const sp = 80 + Math.random() * 90; let vx = Math.cos(a) * sp, vy = Math.sin(a) * sp, px = x, py = y, t = 0, life = 0.4 + Math.random() * 0.2; const r = 3 + Math.random() * 3;
      this.add({ update: dt => { t += dt; vy += 520 * dt; px += vx * dt; py += vy * dt; return t < life; },
        draw: ctx => { ctx.globalAlpha = 1 - t / life; ctx.beginPath(); ctx.arc(px, py, r * (1 - 0.4 * t / life), 0, 7); ctx.fillStyle = i % 2 ? '#bfe8fb' : '#63c3f0'; ctx.fill(); ctx.globalAlpha = 1; } });
    }
    this.ring(x, y, 26, '#ffffff', 0.4);
  }
  ring(x, y, rad, color = '#fff', dur = 0.45) {
    let t = 0; return this.add({ update: dt => (t += dt) < dur, draw: ctx => { const k = ease.strong(t / dur); ctx.save(); ctx.globalAlpha = 0.8 * (1 - k); ctx.lineWidth = 4 * (1 - k) + 1;
      ctx.strokeStyle = color; ctx.beginPath(); ctx.ellipse(x, y, rad * (0.3 + k), rad * (0.3 + k) * 0.5, 0, 0, 7); ctx.stroke(); ctx.restore(); } });
  }
  sparkle(x, y, size = 14, delay = 0, color = '#fff', life = 0.7) {
    let t = -delay; const rot = Math.random() * 1; return this.add({ update: dt => (t += dt) < life,
      draw: ctx => { if (t < 0) return; const k = t / life; const s = Math.sin(k * Math.PI); ctx.save(); ctx.globalAlpha = clamp(s * 1.4); star4(ctx, x, y - k * 12, size * (0.4 + 0.8 * s), rot + k, color); ctx.restore(); } });
  }
  burst(x, y, colors, n = 8, speed = 160, gravity = 420) {
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2 + Math.random() * 0.5, sp = speed * (0.5 + Math.random() * 0.7); let vx = Math.cos(a) * sp, vy = Math.sin(a) * sp - 90, px = x, py = y, t = 0, life = 0.55 + Math.random() * 0.25; const r = 4 + Math.random() * 4, col = colors[i % colors.length];
      this.add({ update: dt => { t += dt; vy += gravity * dt; px += vx * dt; py += vy * dt; vx *= 0.985; return t < life; },
        draw: ctx => { ctx.globalAlpha = clamp(1.6 * (1 - t / life)); ctx.beginPath(); ctx.ellipse(px, py, r, r * 0.7, a, 0, 7); ctx.fillStyle = col; ctx.fill(); ctx.globalAlpha = 1; } });
    }
  }
  floatText(str, x, y, o = {}) { const e = this._floatText(str, x, y, o); e.hud = o.hud !== false; return e; }
  _floatText(str, x, y, o = {}) {
    let t = 0; const dur = o.dur || 1.0; return this.add({ update: dt => (t += dt) < dur,
      draw: ctx => { const k = t / dur; const pop = ease.backOut(clamp(k * 5)); ctx.save(); ctx.globalAlpha = clamp(2.4 * (1 - k)); ctx.translate(x, y - ease.strong(k) * (o.rise || 70)); ctx.scale(0.7 + 0.3 * pop, 0.7 + 0.3 * pop);
        const size = o.size || 40, ic = o.icon;
        if (ic) {   // produce icon + label: [icon] 番茄 +3
          const isz = size * 1.5, tw = textWidth(ctx, str, size), tot = isz + 8 + tw, s = Math.min(isz / ic.fr.w, isz / ic.fr.h);
          if (o.pill) { const pw = tot + size * 0.9, ph = isz + size * 0.3; rr(ctx, -pw / 2, -ph / 2 + 4, pw, ph, ph / 2); ctx.fillStyle = 'rgba(60,34,14,.22)'; ctx.fill(); rr(ctx, -pw / 2, -ph / 2, pw, ph, ph / 2); ctx.fillStyle = '#fff8e8'; ctx.fill(); ctx.lineWidth = 4; ctx.strokeStyle = '#8a5a2b'; ctx.stroke(); }
          ctx.drawImage(ic.img, ic.fr.x, ic.fr.y, ic.fr.w, ic.fr.h, -tot / 2 + (isz - ic.fr.w * s) / 2, -ic.fr.h * s / 2, ic.fr.w * s, ic.fr.h * s);
          text(ctx, str, -tot / 2 + isz + 8 + tw / 2, 0, o.pill ? { size, fill: '#5a3412', align: 'center' } : { size, fill: o.fill || '#fff7d6', stroke: o.stroke || '#6b3a17', align: 'center' });
        } else text(ctx, str, 0, 0, { size, fill: o.fill || '#fff7d6', stroke: o.stroke || '#6b3a17', align: 'center' });
        ctx.restore(); } });
  }
  // coin that flies on a curve to the HUD counter, then calls onLand
  coin(x0, y0, x1, y1, delay, onLand, r = 17) {
    let t = -delay; const dur = 0.62 + Math.random() * 0.1; const cxp = (x0 + x1) / 2 + (Math.random() - 0.3) * 160, cyp = Math.min(y0, y1) - 120 - Math.random() * 60;
    const pos = k => { const a = 1 - k; return [a * a * x0 + 2 * a * k * cxp + k * k * x1, a * a * y0 + 2 * a * k * cyp + k * k * y1]; };
    return this.add({ update: dt => { t += dt; if (t >= dur) { onLand && onLand(); return false; } return true; },
      draw: ctx => { if (t < 0) { return; } const k = ease.inOut(t / dur); const [x, y] = pos(k); coin(ctx, x, y, r * (1 - 0.25 * k), Math.abs(Math.cos(t * 14)) * 0.7 + 0.3); } });
  }
  // image that lifts then flies to a target (crop icon -> pantry)
  // produce (or any icon) arcing along a curve to a target; o: { dur, peak, endScale, spin, trail }
  flyImage(...a) { const e = this._flyImage(...a); e.hud = true; const u = e.update; e.update = dt => { this._hudMode = true; const r = u(dt); this._hudMode = false; return r; }; return e; }   // trail sparkles / landing rings it spawns stay in screen space too
  _flyImage(img, fr, scale, x0, y0, x1, y1, delay, onLand, o = {}) {
    let t = -delay; const dur = o.dur || 0.95, peak = o.peak || 150, endS = o.endScale ?? 0.55, spin = o.spin ?? 0.35, ph = Math.random() * 6; let trailT = 0;
    return this.add({ update: dt => {
        t += dt; if (t >= dur) { onLand && onLand(); return false; }
        if (o.trail && t > 0) { trailT -= dt; if (trailT <= 0) { trailT = 0.07; const k = t / dur, m = ease.inOut(clamp((k - 0.2) / 0.8)); this.sparkle(lerp(x0, x1, m), lerp(y0, y1, m) - Math.sin(clamp(k * 1.5) * Math.PI / 2) * peak * (1 - m * 0.2), 9, 0, '#fff4b8', 0.35); } }
        return true; },
      draw: ctx => { if (t < 0) return; const k = t / dur; const lift = Math.sin(clamp(k * 1.7) * Math.PI / 2) * peak * (1 - 0.35 * ease.inOut(k)); const m = ease.inOut(clamp((k - 0.22) / 0.78));
        const x = lerp(x0, x1, m), y = lerp(y0 - lift, y1, m);
        const s = scale * (k < 0.22 ? 0.55 + 0.6 * ease.backOut(k / 0.22, 2.4) : lerp(1.15, endS, m)), rot = Math.sin(k * 6 + ph) * spin * (1 - k);
        ctx.save(); ctx.translate(x, y); ctx.rotate(rot); ctx.scale(s, s); ctx.drawImage(img, fr.x, fr.y, fr.w, fr.h, -fr.w / 2, -fr.h / 2, fr.w, fr.h); ctx.restore(); } });
  }
  // a seed tossed in a small arc
  seed(x0, y0, x1, y1, delay, onLand, dur = 0.42) {
    let t = -delay; const spin = Math.random() * 6;
    return this.add({ update: dt => { t += dt; if (t >= dur) { onLand && onLand(); return false; } return true; },
      draw: ctx => { if (t < 0) return; const k = t / dur, x = lerp(x0, x1, k), y = lerp(y0, y1, k) - Math.sin(k * Math.PI) * 110;
        ctx.save(); ctx.translate(x, y); ctx.rotate(spin + k * 9); ctx.fillStyle = '#5a3a1c'; ctx.beginPath(); ctx.ellipse(0, 0, 10, 6, 0, 0, 7); ctx.fill();
        ctx.fillStyle = '#e8d3a0'; ctx.beginPath(); ctx.ellipse(-2, -1.4, 5.4, 2.6, 0, 0, 7); ctx.fill(); ctx.restore(); } });
  }
  // a little heart that floats up from the hero (happy beat)
  heart(x, y, size = 22, delay = 0, life = 1.1) {
    let t = -delay; return this.add({ update: dt => (t += dt) < life,
      draw: ctx => { if (t < 0) return; const k = t / life, s = size * (0.5 + 0.5 * ease.backOut(clamp(k * 4), 2.2)), yy = y - ease.strong(k) * 70, xx = x + Math.sin(k * 5) * 6;
        ctx.save(); ctx.globalAlpha = clamp(2.2 * (1 - k)); ctx.translate(xx, yy); ctx.scale(s / 20, s / 20); ctx.beginPath(); ctx.moveTo(0, 8); ctx.bezierCurveTo(-24, -8, -12, -24, 0, -10); ctx.bezierCurveTo(12, -24, 24, -8, 0, 8);
        ctx.fillStyle = '#ff8fa8'; ctx.fill(); ctx.lineWidth = 2.5; ctx.strokeStyle = '#fff4f6'; ctx.stroke(); ctx.restore(); } }, false);   // r12: world layer — a heart never floats over an open sheet
  }
  // soil crumbs: flat earthy bits that hop out and settle (dug hole, pat, pulled root)
  crumbs(x, y, n = 8, spread = 130, up = 220, w = 40) {
    const cols = ['#5e3a1e', '#7d5230', '#9c6c3e', '#b88a56', '#462913', '#caa06a'];
    for (let i = 0; i < n; i++) {
      const dir = (Math.random() - 0.5) * 2; let vx = dir * spread * (0.4 + Math.random() * 0.6), vy = -up * (0.5 + Math.random() * 0.6), px = x + (Math.random() - 0.5) * w, py = y, t = 0; const life = 0.6 + Math.random() * 0.25, r = 4.6 + Math.random() * 5.6, col = cols[(Math.random() * cols.length) | 0], rot = Math.random() * 3;
      this.add({ update: dt => { t += dt; vy += 760 * dt; px += vx * dt; py += vy * dt; vx *= 0.98; if (py > y + 6) { py = y + 6; vy *= -0.2; vx *= 0.5; } return t < life; },
        draw: ctx => { ctx.globalAlpha = clamp(2.2 * (1 - t / life)); ctx.fillStyle = col; ctx.beginPath(); ctx.ellipse(px, py, r * 1.25, r * 0.85, rot, 0, 7); ctx.fill(); ctx.globalAlpha = 1; } }, false);
    }
  }
  // leaves fluttering off a rustled plant
  leaves(x, y, n = 5, spread = 70) {
    for (let i = 0; i < n; i++) {
      let px = x + (Math.random() - 0.5) * spread * 0.6, py = y - Math.random() * 40, t = 0, vx = (Math.random() - 0.5) * spread * 1.4, vy = -60 - Math.random() * 90; const life = 0.8 + Math.random() * 0.5, ph = Math.random() * 6, sz = 9 + Math.random() * 7, col = ['#6cc24a', '#8fdc5a', '#4fa83a'][i % 3];
      this.add({ update: dt => { t += dt; vy += 260 * dt; vy = Math.min(vy, 90); px += (vx + Math.sin(t * 7 + ph) * 40) * dt; py += vy * dt; vx *= 0.97; return t < life; },
        draw: ctx => { ctx.save(); ctx.globalAlpha = clamp(2.2 * (1 - t / life)); ctx.translate(px, py); ctx.rotate(Math.sin(t * 7 + ph) * 0.9 + ph); ctx.fillStyle = col;
          ctx.beginPath(); ctx.moveTo(-sz, 0); ctx.quadraticCurveTo(0, -sz * 0.7, sz, 0); ctx.quadraticCurveTo(0, sz * 0.7, -sz, 0); ctx.fill(); ctx.strokeStyle = 'rgba(30,80,30,.55)'; ctx.lineWidth = 1.8; ctx.beginPath(); ctx.moveTo(-sz, 0); ctx.lineTo(sz * 0.8, 0); ctx.stroke(); ctx.restore(); } });
    }
  }
  // the harvested plant hops up, squashes and vanishes
  ghost(img, fr, scale, x, y) {
    let t = 0; const dur = 0.5; return this.add({ update: dt => (t += dt) < dur,
      draw: ctx => { const k = t / dur; const up = Math.sin(k * Math.PI * 0.8) * 46; const s = scale * (1 + 0.1 * Math.sin(k * Math.PI)); ctx.save(); ctx.globalAlpha = clamp(1.8 * (1 - k)); ctx.translate(x, y - up);
        ctx.scale(s * (1 - 0.1 * k), s * (1 + 0.08 * Math.sin(k * 6))); ctx.drawImage(img, fr.x, fr.y, fr.w, fr.h, -fr.ax, -fr.ay, fr.w, fr.h); ctx.restore(); } }, false);
  }
}
