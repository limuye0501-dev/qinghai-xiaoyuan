#!/usr/bin/env python3
"""r12: original background music, synthesized offline (no samples, no paid services). Re-runnable.
   day:   'Harbour Breeze' — fingerpicked nylon guitar (Karplus-Strong) + kalimba melody + soft bass + pad + brushed shaker, 80 bpm, 16 bars
   night: same tune as a slow music box over a pad, 62 bpm
Writes audio-src/*.wav masters and assets/audio/*.mp3 (seamless loops: the reverb tail is wrapped back onto the start)."""
import numpy as np, subprocess, os, sys
from scipy.signal import fftconvolve, butter, sosfilt
SR = 44100; ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
rng = np.random.default_rng(7)
hz = lambda m: 440.0 * 2 ** ((m - 69) / 12)
CH = [  # (bass, voicing)
 (41, [57, 60, 64, 65]), (40, [55, 59, 62, 64]), (38, [53, 57, 60, 62]), (36, [55, 60, 62, 64]),
 (34, [53, 57, 58, 62]), (33, [55, 57, 60, 64]), (31, [53, 55, 58, 62]), (36, [52, 55, 60, 64])]
MEL = [
 [(0, 77, 3), (3, 76, 1), (4, 72, 4)], [(0, 74, 2), (2, 76, 2), (4, 79, 4)], [(0, 77, 3), (3, 76, 1), (4, 74, 2), (6, 72, 2)], [(0, 76, 2), (2, 74, 6)],
 [(0, 74, 3), (3, 72, 1), (4, 69, 4)], [(0, 72, 2), (2, 76, 2), (4, 79, 3), (7, 77, 1)], [(0, 74, 4), (4, 72, 2), (6, 70, 2)], [(0, 67, 2), (2, 72, 6)],
 [(0, 81, 2), (2, 79, 2), (4, 77, 2), (6, 76, 2)], [(0, 74, 3), (3, 76, 1), (4, 79, 4)], [(0, 81, 2), (2, 77, 2), (4, 74, 4)], [(0, 76, 2), (2, 74, 2), (4, 72, 4)],
 [(0, 74, 2), (2, 77, 2), (4, 81, 4)], [(0, 79, 3), (3, 77, 1), (4, 76, 4)], [(0, 74, 2), (2, 72, 2), (4, 70, 2), (6, 69, 2)], [(0, 72, 6), (6, 74, 1), (7, 76, 1)]]

def ks(f, dur, bright=0.5, decay=0.996):     # Karplus-Strong plucked string
    n = int(SR * dur); p = max(2, int(SR / f)); buf = rng.uniform(-1, 1, p) * 0.5
    buf = sosfilt(butter(1, min(0.99, 0.15 + bright * 0.6), output='sos'), buf)
    out = np.zeros(n); b = buf.copy(); i = 0
    for k in range(n):
        out[k] = b[i]; j = (i + 1) % p; b[i] = decay * 0.5 * (b[i] + b[j]); i = j
    return out
_ks_cache = {}
def pluck(m, dur, bright=0.45):
    key = (m, round(dur, 2), bright)
    if key not in _ks_cache: _ks_cache[key] = ks(hz(m), dur, bright)
    return _ks_cache[key]
def env(n, a, d_tau):
    t = np.arange(n) / SR; e = np.exp(-t / d_tau); na = max(1, int(a * SR)); e[:na] *= np.linspace(0, 1, na); return e
def kalimba(m, dur):
    n = int(SR * dur); t = np.arange(n) / SR; f = hz(m)
    s = np.sin(2 * np.pi * f * t) * env(n, 0.003, 0.55) + 0.28 * np.sin(2 * np.pi * f * 2.0 * t) * env(n, 0.002, 0.12) + 0.12 * np.sin(2 * np.pi * f * 5.4 * t) * env(n, 0.001, 0.04)
    return s * (1 + 0.0 * t)
def musicbox(m, dur):
    n = int(SR * dur); t = np.arange(n) / SR; f = hz(m)
    return (np.sin(2 * np.pi * f * t) + 0.35 * np.sin(2 * np.pi * f * 3.0 * t) * env(n, 0.001, 0.3) + 0.15 * np.sin(2 * np.pi * f * 4.2 * t) * env(n, 0.001, 0.08)) * env(n, 0.002, 0.9)
def bass(m, dur):
    n = int(SR * dur); t = np.arange(n) / SR; f = hz(m)
    e = env(n, 0.02, 1.4) * np.clip((dur - t) / 0.08, 0, 1)
    return (np.sin(2 * np.pi * f * t) + 0.25 * np.sin(2 * np.pi * 2 * f * t)) * e
def pad(ms, dur):
    n = int(SR * dur); t = np.arange(n) / SR; s = np.zeros(n)
    for m in ms:
        for det in (-0.06, 0.0, 0.07):
            ph = 2 * np.pi * hz(m + det) * t; s += (np.sin(ph) + 0.3 * np.sin(2 * ph) + 0.12 * np.sin(3 * ph))
    a = np.clip(t / 0.9, 0, 1) * np.clip((dur - t) / 0.9, 0, 1)
    return sosfilt(butter(2, 1400 / (SR / 2), output='sos'), s * a) / (len(ms) * 3)
def shaker(dur):
    n = int(SR * dur); s = rng.uniform(-1, 1, n) * env(n, 0.006, 0.035)
    return sosfilt(butter(2, [5000 / (SR / 2), 11000 / (SR / 2)], btype='band', output='sos'), s)
def reverb_ir(sec=2.4, tau=0.55):
    n = int(SR * sec); t = np.arange(n) / SR
    ir = rng.standard_normal((n, 2)) * np.exp(-t / tau)[:, None]; ir[:, 0] = sosfilt(butter(1, 6000 / (SR / 2), output='sos'), ir[:, 0]); ir[:, 1] = sosfilt(butter(1, 5600 / (SR / 2), output='sos'), ir[:, 1])
    ir[: int(0.012 * SR)] *= np.linspace(0, 1, int(0.012 * SR))[:, None]; return ir / np.sqrt((ir ** 2).sum(0))

def render(kind):
    bpm = 80 if kind == 'day' else 62; e8 = 60 / bpm / 2; bar = e8 * 8; bars = 16; N = int(SR * bar * bars); tail = int(SR * 3)
    L = np.zeros((N + tail, 2)); dry_mel = np.zeros((N + tail, 2)); G = np.zeros((N + tail, 2))
    def add(dst, sig, t0, gain, pan=0.0):
        i = int(t0 * SR); j = min(len(dst), i + len(sig)); sig = sig[: j - i]
        dst[i:j, 0] += sig * gain * (1 - pan) ** 0.5 * 1.0; dst[i:j, 1] += sig * gain * (1 + pan) ** 0.5 * 1.0
    for b in range(bars):
        root, v = CH[b % 8]; t0 = b * bar
        if kind == 'day':
            add(L, bass(root + 12, bar * 0.95), t0, 0.32)
            pat = [root + 24, v[0], v[1], v[2], v[3], v[2], v[1], v[2]]
            for k, m in enumerate(pat):
                hum = rng.normal(0, 0.006)
                add(G, pluck(m, e8 * 3.2, 0.4 if k else 0.3), t0 + k * e8 + hum, (0.30 if k == 0 else 0.22) * (1.05 if k in (0, 4) else 0.9), pan=(-0.35 + 0.1 * (k % 3)))
            add(L, pad(v, bar * 1.02), t0, 0.06 if b >= 4 else 0.035)
            if b >= 4:
                for k in range(8): add(L, shaker(0.08), t0 + k * e8 + (0.02 if k % 2 else 0), 0.022 if k % 2 else 0.012, pan=0.4)
            if b >= 2 or True:
                for (s, m, d) in MEL[b]: add(dry_mel, kalimba(m, max(0.6, d * e8 + 0.5)), t0 + s * e8 + rng.normal(0, 0.004), 0.20, pan=0.15)
        else:
            add(L, pad([m - 12 for m in v[:3]] + [root + 12], bar * 1.04), t0, 0.07)
            add(L, bass(root + 12, bar * 0.95), t0, 0.16)
            for k, m in enumerate([v[0], v[2], v[3], v[2]]): add(L, musicbox(m + 12, e8 * 4), t0 + k * e8 * 2, 0.045, pan=-0.2)
            for (s, m, d) in MEL[b]: add(dry_mel, musicbox(m, max(0.9, d * e8 + 0.8)), t0 + s * e8, 0.12, pan=0.2)
    G = sosfilt(butter(2, 2600 / (SR / 2), output='sos'), G, axis=0)          # warm, nylon-ish: no pick noise
    mix = L + G + sosfilt(butter(1, 4200 / (SR / 2), output='sos'), dry_mel, axis=0)
    ir = reverb_ir(2.8 if kind == 'night' else 2.2)
    wet = np.stack([fftconvolve(mix[:, 0], ir[:, 0])[: len(mix)], fftconvolve(mix[:, 1], ir[:, 1])[: len(mix)]], 1)
    out = mix * 0.82 + wet * (0.34 if kind == 'day' else 0.5)
    out[: tail] += out[N: N + tail]; out = out[:N]           # wrap the tail onto the start -> seamless loop
    out = sosfilt(butter(1, 40 / (SR / 2), btype='high', output='sos'), out, axis=0)
    rms = np.sqrt((out ** 2).mean()); out *= (10 ** (-18 / 20)) / rms          # ~ -18 dBFS RMS (quiet bed under SFX)
    pk = np.abs(out).max();
    if pk > 0.89: out *= 0.89 / pk
    return out, bar * bars

def write(name, x):
    import wave
    p = os.path.join(ROOT, 'audio-src', name + '.wav'); d = (np.clip(x, -1, 1) * 32767).astype('<i2')
    with wave.open(p, 'wb') as w: w.setnchannels(2); w.setsampwidth(2); w.setframerate(SR); w.writeframes(d.tobytes())
    mp3 = os.path.join(ROOT, 'assets', 'audio', name + '.mp3')
    subprocess.run(['ffmpeg', '-y', '-loglevel', 'error', '-i', p, '-ac', '2', '-b:a', '96k', mp3], check=True)
    print(name, 'dur %.1fs peak %.2f rms %.1f dBFS seam %.4f' % (len(x) / SR, np.abs(x).max(), 20 * np.log10(np.sqrt((x ** 2).mean())), np.abs(x[0] - x[-1]).max()), os.path.getsize(mp3) // 1024, 'KB')

if __name__ == '__main__':
    for k in (sys.argv[1:] or ['day', 'night']):
        x, dur = render(k); write('music_' + k, x)
