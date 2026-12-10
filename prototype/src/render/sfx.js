// Soft procedural SFX (no audio files). Works with browser AudioContext and wx.createWebAudioContext.
// Buses: master(volume) <- sfx | ambience (sea, leaf wind, birds / crickets) | music (only the close-up sting).
// r12 music: two original looping tracks (tools/make_music.py) cross-faded by time of day; ducked under the harvest sting, in rain, and at the pier wait.
export const MUSIC = { files: { day: 'assets/audio/music_day.mp3', night: 'assets/audio/music_night.mp3' }, gain: 0.28, rainMul: 0.75 };
export const AMBIENT = { waves: 0.13, wavePeriod: 7.5, wind: 0.05, windGust: 0.09, birdEvery: [2.8, 8], cricketEvery: [0.9, 2.6], gullChance: 0.06, rain: 0.11, snow: 0.045 };
export class Sfx {
  constructor(platform, settings) { this.p = platform; this.s = settings; this.ctx = null; this.noiseBuf = null; this.master = null; this.amb = null; this.ambT = 0; this.nextBird = 3; this.nextCricket = 1; this.log = []; }
  get volume() { const v = this.s.v.volume; return v == null ? 0.8 : v; }
  unlock() {
    try {
      if (!this.ctx) {
        this.ctx = this.p.createAudioContext(); if (!this.ctx) return; const c = this.ctx;
        this.master = c.createGain(); this.master.gain.value = 1.0; this.master.connect(c.destination);
        this.sfxBus = c.createGain(); this.sfxBus.gain.value = 1.0; this.sfxBus.connect(this.master);
        this.ambBus = c.createGain(); this.ambBus.gain.value = 0; this.ambBus.connect(this.master);
        this.musicBus = c.createGain(); this.musicBus.gain.value = 0.9; this.musicBus.connect(this.master);
        // a small feedback delay gives the sting some room (no reverb impulse needed)
        const d = c.createDelay(1), fb = c.createGain(), lp = c.createBiquadFilter(), wet = c.createGain();
        d.delayTime.value = 0.27; fb.gain.value = 0.32; lp.type = 'lowpass'; lp.frequency.value = 2600; wet.gain.value = 0.45;
        this.musicBus.connect(d); d.connect(lp); lp.connect(fb); fb.connect(d); lp.connect(wet); wet.connect(this.master);
      }
      if (this.ctx.state === 'suspended' && this.ctx.resume && !this.paused) this.ctx.resume();
    } catch (e) { this.ctx = null; }
  }
  setVolume(v) { this.s.v.volume = Math.max(0, Math.min(1, v)); this._applyMix(); }
  _applyMix() { if (!this.ctx) return; const now = this.ctx.currentTime, v = this.volume; if (this.musicBus) this.musicBus.gain.setTargetAtTime(0.9 * v, now, 0.08); }
  pause() { this.paused = true; try { if (this.ctx && this.ctx.suspend) this.ctx.suspend(); } catch (e) {} }
  resume() { this.paused = false; try { if (this.ctx && this.ctx.resume) this.ctx.resume(); } catch (e) {} }
  // ---- ambience: two looped filtered-noise beds (sea swell, leaf wind) + sparse one-shots (birds by day, crickets at night)
  _loopNoise(seconds, brown) {
    const c = this.ctx, n = Math.floor(c.sampleRate * seconds), b = c.createBuffer(1, n, c.sampleRate), d = b.getChannelData(0); let last = 0;
    for (let i = 0; i < n; i++) { const w = Math.random() * 2 - 1; if (brown) { last = (last + 0.02 * w) / 1.02; d[i] = last * 3.2; } else d[i] = w; }
    const fade = Math.floor(c.sampleRate * 0.05); for (let i = 0; i < fade; i++) { const k = i / fade; d[n - fade + i] = d[n - fade + i] * (1 - k) + d[i] * k; } // seamless-ish loop
    return b;
  }
  _startAmbient() {
    const c = this.ctx; if (!c || this.amb) return;
    const bed = (buf, type, freq, q) => { const src = c.createBufferSource(), f = c.createBiquadFilter(), g = c.createGain(); src.buffer = buf; src.loop = true; f.type = type; f.frequency.value = freq; f.Q.value = q; g.gain.value = 0; src.connect(f); f.connect(g); g.connect(this.ambBus); src.start(); return { src, f, g }; };
    this.amb = {
      waves: bed(this._loopNoise(6, true), 'lowpass', 520, 0.4),
      wind: bed(this._loopNoise(5, false), 'bandpass', 650, 0.6),
      rain: bed(this._loopNoise(3.5, false), 'highpass', 2800, 0.55),   // soft hiss
      snow: bed(this._loopNoise(8, true), 'lowpass', 220, 0.35),        // hush / distant hush
    };
  }
  // called every frame by the game. mood: {night, dawn, golden, gust (0..1), quiet (0..1 ducks under the sting)}
  ambient(dt, mood) {
    const on = this.volume > 0.01;          // music / ambience follow the volume slider (SFX is a separate toggle)
    this.ambT += dt;
    if (!this.ctx || this.paused) return;
    if (on && !this.amb) { try { this._startAmbient(); } catch (e) { return; } }
    if (!this.amb) return;
    this._music(mood, on);
    const A = AMBIENT, now = this.ctx.currentTime, k = 1 - 0.45 * (mood.quiet || 0);
    this.ambBus.gain.setTargetAtTime(on ? this.volume : 0, now, 0.8); this._applyMix();
    if (!on) return;
    const wx = mood.weather || 'clear', raining = wx === 'rain', snowing = wx === 'snow';
    const swell = 0.55 + 0.45 * Math.sin(this.ambT * 2 * Math.PI / A.wavePeriod) * Math.sin(this.ambT * 2 * Math.PI / (A.wavePeriod * 2.7) + 1);
    // rain softens the sea; snow hushes it further
    const waveMul = raining ? 0.55 : snowing ? 0.35 : 1;
    this.amb.waves.g.gain.setTargetAtTime(A.waves * swell * k * (1 - 0.25 * mood.night) * waveMul, now, 0.5);
    this.amb.waves.f.frequency.setTargetAtTime((raining ? 300 : 380) + 260 * swell, now, 0.5);
    this.amb.wind.g.gain.setTargetAtTime((A.wind + A.windGust * (mood.gust || 0)) * k * (1 - 0.5 * mood.night) * (snowing ? 0.4 : raining ? 0.7 : 1), now, 0.35);
    if (this.amb.rain) this.amb.rain.g.gain.setTargetAtTime(raining ? A.rain * k : 0, now, 0.6);
    if (this.amb.snow) this.amb.snow.g.gain.setTargetAtTime(snowing ? A.snow * k : 0, now, 0.8);
    const dayish = Math.max(0, 1 - mood.night) * (raining || snowing ? 0.15 : 1);   // birds mostly quiet in weather
    this.nextBird -= dt;
    if (this.nextBird <= 0) {
      this.nextBird = A.birdEvery[0] + Math.random() * (A.birdEvery[1] - A.birdEvery[0]) * (mood.dawn > 0.4 ? 0.6 : 1);
      if (Math.random() < dayish) this._bird(Math.random() < A.gullChance * (1 - mood.dawn), k * (0.6 + 0.6 * mood.dawn));
    }
    this.nextCricket -= dt;
    if (this.nextCricket <= 0) { this.nextCricket = A.cricketEvery[0] + Math.random() * (A.cricketEvery[1] - A.cricketEvery[0]); if (Math.random() < mood.night * (snowing ? 0.35 : 1)) this._cricket(k); }
  }
  _music(mood, on) {
    const c = this.ctx; if (!this.p.loadArrayBuffer) return;
    if (!this.mus) {
      this.mus = { ready: false };
      const dec = ab => new Promise((res, rej) => { const r = c.decodeAudioData(ab, res, rej); if (r && r.then) r.then(res, rej); });
      Promise.all(['day', 'night'].map(k => this.p.loadArrayBuffer(MUSIC.files[k]).then(dec))).then(([d, n]) => {
        const bed = c.createGain(); bed.gain.value = 0; bed.connect(this.master); const mk = buf => { const src = c.createBufferSource(), g = c.createGain(); src.buffer = buf; src.loop = true; g.gain.value = 0; src.connect(g); g.connect(bed); src.start(); return { src, g }; };
        Object.assign(this.mus, { ready: true, bed, day: mk(d), night: mk(n) }); this.log.push('music');
      }).catch(() => { this.mus.failed = true; });
      return;
    }
    if (!this.mus.ready) return;
    const now = c.currentTime, n = Math.max(0, Math.min(1, mood.night || 0)), wx = mood.weather || 'clear';
    const lvl = on ? this.volume * MUSIC.gain * (1 - 0.8 * (mood.quiet || 0)) * (wx === 'rain' ? MUSIC.rainMul : 1) * (mood.duck != null ? mood.duck : 1) : 0;
    this.mus.bed.gain.setTargetAtTime(lvl, now, lvl < this.mus.lastLvl ? 0.25 : 1.2); this.mus.lastLvl = lvl;
    this.mus.day.g.gain.setTargetAtTime(1 - n, now, 2.5); this.mus.night.g.gain.setTargetAtTime(n, now, 2.5);
  }
  _bird(gull, v) {
    const amb = { bus: this.ambBus };
    if (gull) { this._tone(900, 0.35, { type: 'triangle', vol: 0.010 * v, slide: 0.7, bus: amb.bus }); this._tone(860, 0.3, { type: 'triangle', vol: 0.008 * v, slide: 0.7, delay: 0.38, bus: amb.bus }); return; }
    const base = 2600 + Math.random() * 1300, notes = 2 + Math.floor(Math.random() * 3);
    for (let i = 0; i < notes; i++) this._tone(base * (1 + (i % 2) * 0.12), 0.07, { type: 'sine', vol: 0.011 * v, slide: 1.25, delay: i * 0.1, bus: amb.bus, attack: 0.006 });
  }
  _cricket(v) { const f = 4300 + Math.random() * 300; for (let i = 0; i < 3; i++) this._tone(f, 0.035, { type: 'sine', vol: 0.006 * v, delay: i * 0.06, bus: this.ambBus, attack: 0.004 }); }
  // ---- a short gentle sting under the full harvest close-up (plucked pentatonic arpeggio over a soft pad), then gone
  sting() {
    if (this.volume < 0.01) return; this.unlock(); if (!this.ctx) return; this.log.push('sting');  // the sting is music, not a sound effect
    try {
      const notes = [523.25, 659.25, 783.99, 987.77, 1174.66], bus = this.musicBus;
      notes.forEach((f, i) => { const d = 0.05 + i * 0.2; this._tone(f, 1.5, { type: 'sine', vol: 0.05 - i * 0.004, delay: d, bus, attack: 0.006 }); this._tone(f * 2, 0.6, { type: 'sine', vol: 0.012, delay: d, bus, attack: 0.004 }); this._tone(f * 3, 0.25, { type: 'sine', vol: 0.004, delay: d, bus }); });
      [130.81, 196.0, 329.63].forEach(f => this._tone(f, 2.6, { type: 'sine', vol: 0.022, bus, attack: 0.5 }));
    } catch (e) {}
  }
  _tone(freq, dur, o = {}) {
    const c = this.ctx; if (!c) return; const t = c.currentTime + (o.delay || 0);
    const osc = c.createOscillator(), g = c.createGain(); osc.type = o.type || 'sine'; osc.frequency.setValueAtTime(freq, t);
    if (o.slide) osc.frequency.exponentialRampToValueAtTime(Math.max(30, freq * o.slide), t + dur);
    g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(o.vol || 0.1, t + (o.attack || 0.008)); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    osc.connect(g); g.connect(o.bus || this.sfxBus); osc.start(t); osc.stop(t + dur + 0.05);
  }
  _noise(dur, o = {}) {
    const c = this.ctx; if (!c) return; const t = c.currentTime + (o.delay || 0);
    if (!this.noiseBuf) { const n = c.sampleRate; this.noiseBuf = c.createBuffer(1, n, c.sampleRate); const d = this.noiseBuf.getChannelData(0); for (let i = 0; i < n; i++) d[i] = Math.random() * 2 - 1; }
    const src = c.createBufferSource(), f = c.createBiquadFilter(), g = c.createGain(); src.buffer = this.noiseBuf; f.type = o.type || 'bandpass'; f.frequency.value = o.freq || 2500; f.Q.value = o.q || 1;
    g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(o.vol || 0.05, t + 0.01); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    src.connect(f); f.connect(g); g.connect(o.bus || this.sfxBus); src.start(t); src.stop(t + dur + 0.05);
  }
  play(name, n = 0) {
    if (!this.s.v.sound) return; this.unlock(); if (!this.ctx) return; if (this.log.length < 400) this.log.push(name);
    try {
      switch (name) {
        case 'tap': this._tone(540, 0.06, { type: 'triangle', vol: 0.05 }); break;
        case 'open': this._tone(420, 0.12, { type: 'triangle', vol: 0.06, slide: 1.5 }); break;
        case 'close': this._tone(520, 0.09, { type: 'triangle', vol: 0.05, slide: 0.7 }); break;
        case 'plant': this._tone(190, 0.18, { vol: 0.16, slide: 2.0 }); this._noise(0.1, { type: 'lowpass', freq: 500, vol: 0.12 }); this._tone(760, 0.1, { vol: 0.04, delay: 0.06, type: 'triangle' }); break;
        case 'water': for (let i = 0; i < 6; i++) this._noise(0.09, { freq: 2400 + Math.random() * 1500, q: 2, vol: 0.05, delay: i * 0.07 }); break;
        case 'stage': this._tone(660, 0.14, { vol: 0.06, type: 'triangle' }); this._tone(880, 0.18, { vol: 0.06, delay: 0.09, type: 'triangle' }); break;
        case 'ripe': [784, 988, 1175].forEach((f, i) => this._tone(f, 0.28, { vol: 0.07, delay: i * 0.08, type: 'triangle' })); break;
        case 'chime': [1047, 1319, 1568, 2093].forEach((f, i) => { this._tone(f, 0.55, { vol: 0.045 - i * 0.004, type: 'sine', delay: i * 0.11 }); this._tone(f * 2, 0.3, { vol: 0.012, type: 'sine', delay: i * 0.11 }); }); break;     // soft rising glass chime
        case 'harvest': this._tone(300, 0.14, { vol: 0.12, slide: 2.2 }); this._noise(0.08, { freq: 1800, vol: 0.05 }); break;
        case 'dig': this._noise(0.16, { type: 'lowpass', freq: 520, vol: 0.10 }); this._tone(150, 0.14, { vol: 0.06, slide: 0.6 }); break;
        case 'seed': this._tone(1500 + (n % 3) * 180, 0.04, { vol: 0.022, type: 'triangle', slide: 0.8 }); this._noise(0.03, { type: 'highpass', freq: 3000, vol: 0.02 }); break;
        case 'pat': this._tone(115, 0.13, { vol: 0.12, slide: 0.65 }); this._noise(0.09, { type: 'lowpass', freq: 320, vol: 0.07 }); break;
        case 'sprout': this._tone(500, 0.2, { vol: 0.045, type: 'triangle', slide: 1.9 }); this._tone(790, 0.16, { vol: 0.035, type: 'triangle', delay: 0.1, slide: 1.2 }); break;
        case 'pull': this._tone(250, 0.22, { vol: 0.045, type: 'triangle', slide: 1.9 }); this._noise(0.2, { freq: 900, q: 2, vol: 0.03 }); break;
        case 'rustle': this._noise(0.28, { type: 'highpass', freq: 3600, vol: 0.035 }); this._noise(0.16, { type: 'bandpass', freq: 2200, q: 1.5, vol: 0.02, delay: 0.08 }); break;
        case 'pickup': this._tone(520 + Math.min(n, 6) * 55, 0.11, { vol: 0.06, type: 'sine', slide: 1.5 }); break;
        case 'sell': this._tone(880, 0.07, { vol: 0.05, type: 'triangle' }); this._tone(1320, 0.12, { vol: 0.05, type: 'triangle', delay: 0.06 }); break;
        case 'coin': this._tone(1250 + Math.min(n, 8) * 70, 0.12, { vol: 0.045, type: 'triangle', slide: 1.35 }); break;
        case 'unlock': [523, 659, 784, 1047].forEach((f, i) => this._tone(f, 0.3, { vol: 0.07, delay: i * 0.07, type: 'triangle' })); break;
        case 'error': this._tone(210, 0.09, { type: 'square', vol: 0.03 }); this._tone(170, 0.12, { type: 'square', vol: 0.03, delay: 0.1 }); break;
        case 'meow': this._tone(720, 0.28, { vol: 0.05, type: 'triangle', slide: 0.72 }); break;
        case 'basket': this._noise(0.12, { type: 'lowpass', freq: 700, vol: 0.07 }); this._tone(330, 0.12, { vol: 0.05, type: 'triangle', slide: 0.8 }); break;   // produce drops into the wicker basket
        case 'tick': this._tone(1900 + (n % 4) * 90, 0.035, { vol: 0.016, type: 'sine' }); break;   // the coin counter rolling
        case 'fishSoon': this._tone(620, 0.12, { vol: 0.04, type: 'sine', slide: 1.2 }); this._tone(740, 0.16, { vol: 0.03, type: 'sine', delay: 0.09 }); break;
        case 'cast': this._noise(0.12, { type: 'highpass', freq: 1800, vol: 0.04 }); this._tone(480, 0.1, { vol: 0.04, type: 'triangle', slide: 1.4 }); break;
        case 'splash': this._noise(0.14, { type: 'lowpass', freq: 900, vol: 0.07 }); this._noise(0.08, { freq: 2200, vol: 0.03, delay: 0.05 }); break;
        case 'bite': this._tone(880, 0.06, { vol: 0.05, type: 'triangle' }); this._tone(660, 0.08, { vol: 0.04, type: 'triangle', delay: 0.05, slide: 0.8 }); this._noise(0.05, { freq: 1400, vol: 0.03 }); break;
        case 'nibble': this._tone(300, 0.07, { vol: 0.035, type: 'sine', slide: 0.7 }); this._noise(0.06, { type: 'lowpass', freq: 700, vol: 0.03 }); break;
        case 'reel': this._tone(320, 0.16, { vol: 0.06, type: 'triangle', slide: 1.8 }); this._noise(0.12, { type: 'bandpass', freq: 700, q: 1.2, vol: 0.04 }); break;
        case 'chop': this._noise(0.06, { type: 'highpass', freq: 2200, vol: 0.045 }); this._tone(180, 0.05, { vol: 0.04, type: 'triangle' }); break;
        case 'stir': this._noise(0.14, { type: 'bandpass', freq: 500, q: 0.8, vol: 0.05 }); this._tone(240, 0.1, { vol: 0.03, type: 'triangle', slide: 1.3 }); break;
        case 'plate': this._tone(520, 0.12, { vol: 0.05, type: 'sine' }); this._tone(780, 0.16, { vol: 0.04, type: 'sine', delay: 0.08 }); this._noise(0.08, { type: 'lowpass', freq: 800, vol: 0.03 }); break;
        case 'cookDone': [523, 659, 784].forEach((f, i) => this._tone(f, 0.28, { vol: 0.05, delay: i * 0.09, type: 'triangle' })); break;
        case 'decorPlace': this._tone(360, 0.12, { vol: 0.06, type: 'triangle', slide: 1.6 }); this._tone(540, 0.16, { vol: 0.045, type: 'sine', delay: 0.07 }); this._noise(0.08, { type: 'lowpass', freq: 600, vol: 0.04 }); break;
        case 'chirp': this._bird(false, 2.4); break;
        case 'flutter': for (let i = 0; i < 5; i++) this._noise(0.04, { type: 'bandpass', freq: 1400, q: 1, vol: 0.02, delay: i * 0.045 }); break;
        case 'ad': this._tone(880, 0.1, { vol: 0.05 }); break;
        default: break;
      }
    } catch (e) { /* audio must never break the game */ }
  }
}
