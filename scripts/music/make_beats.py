"""Builds the soundtrack from nothing: every drum, 808, synth and melody is synthesised here, no samples or loops.
Usage: python3 scripts/music/make_beats.py <out dir> [track ...]   (needs numpy, scipy and ffmpeg)
Each file holds PAD seconds of wrapped audio, the loop, then PAD seconds more, so a player can loop on exact points."""
import sys, os, json, subprocess, tempfile, wave
import numpy as np
from scipy.signal import butter, sosfilt, fftconvolve
SR, PAD = 44100, 0.25
R = np.random.default_rng(14)

# ---------------------------------------------------------------- building blocks
def filt(x, kind, f, order=2): return sosfilt(butter(order, np.asarray(f) / (SR / 2), kind, output='sos'), x, axis=-1)
def lp(x, f, o=2): return filt(x, 'low', f, o)
def hp(x, f, o=2): return filt(x, 'high', f, o)
def bp(x, a, b, o=2): return filt(x, 'band', [a, b], o)
def hz(m): return 440 * 2 ** ((m - 69) / 12)
def n_(s): return int(round(s * SR))
def decay(n, t): return np.exp(-np.arange(n) / (t * SR))
def ar(n, a, r): e = np.ones(n); a, r = max(1, min(n_(a), n)), max(1, min(n_(r), n)); e[:a] = np.linspace(0, 1, a); e[-r:] *= np.linspace(1, 0, r) ** 1.5; return e
def saw(f, n, ph=0.0):
    dt = np.broadcast_to(np.asarray(f, float) / SR, (n,)); p = (ph + np.cumsum(dt)) % 1.0; y = 2 * p - 1
    a = p < dt; t = p[a] / dt[a]; y[a] -= t + t - t * t - 1; b = p > 1 - dt; t = (p[b] - 1) / dt[b]; y[b] -= t * t + t + t + 1; return y
def square(f, n, ph=0.0, w=0.5): return saw(f, n, ph) - saw(f, n, ph + w)
def supersaw(f, n, cents=16, voices=7, width=0.8):
    out = np.zeros((2, n))
    for i in range(voices): u = i / (voices - 1) * 2 - 1; s = saw(f * 2 ** (u * cents / 1200), n, R.random()); out += np.vstack([s * np.sqrt((1 - u * width) / 2), s * np.sqrt((1 + u * width) / 2)])
    return out / voices ** 0.5
def sweep(x, f0, f1, t):
    """Falling low-pass: crossfades three fixed filters, which is smooth enough for plucks and stabs."""
    n = x.shape[-1]; k = np.exp(-np.arange(n) / (t * SR)); fs = np.geomspace(f1, f0, 4); y = [lp(x, min(f, 19000)) for f in fs]; p = k * 3; out = 0
    for i in range(4): out = out + y[i] * np.clip(1 - np.abs(p - i), 0, 1)
    return out
def crush(x, bits, hold): q = 2 ** bits; i = (np.arange(x.shape[-1]) // hold) * hold; return np.round(x[..., i] * q) / q
def st(x, pan=0.0): return x if x.ndim == 2 else np.vstack([x * np.cos((pan + 1) * np.pi / 4), x * np.sin((pan + 1) * np.pi / 4)]) * 1.0
def reverb(x, t, bright=6000, pre=0.012):
    n = n_(t * 1.4); ir = R.standard_normal((2, n)) * decay(n, t / 6.9 * 2.2); ir = lp(hp(ir, 260), bright); ir[:, :n_(0.004)] = 0; ir /= np.sqrt((ir ** 2).sum()); d = np.pad(x, ((0, 0), (n_(pre), 0)))[:, :x.shape[1]]; return fftconvolve(d, ir, axes=1)[:, :x.shape[1]]

# ---------------------------------------------------------------- kit
def kick(hard=1.0): n = n_(0.26); t = np.arange(n) / SR; f = 48 + 150 * np.exp(-t / 0.018) + 380 * np.exp(-t / 0.0035); y = np.sin(2 * np.pi * np.cumsum(f) / SR) * decay(n, 0.085); y += hp(R.standard_normal(n), 2500) * decay(n, 0.0025) * 0.35; return np.tanh(y * 2.6 * hard) * ar(n, 0.0004, 0.05)
def snare(tone=195, snap=1.0): n = n_(0.24); t = np.arange(n) / SR; b = np.sin(2 * np.pi * np.cumsum(tone * (1 + 0.8 * np.exp(-t / 0.008))) / SR) * decay(n, 0.05); z = bp(R.standard_normal(n), 1300, 9500) * decay(n, 0.062) * 1.5 * snap; return np.tanh((b * 0.8 + z) * 1.7) * ar(n, 0.0003, 0.06)
def clap():
    n = n_(0.3); z = bp(R.standard_normal(n), 900, 5200); e = decay(n, 0.075) * 0.7
    for d in (0, 0.011, 0.021): i = n_(d); e[i:] = np.maximum(e[i:], decay(n - i, 0.0055))
    return np.tanh(z * e * 3.2)
def rim(): n = n_(0.07); t = np.arange(n) / SR; return np.tanh((np.sin(2 * np.pi * 1680 * t) + np.sin(2 * np.pi * 2230 * t) * 0.7) * decay(n, 0.011) * 1.6 + hp(R.standard_normal(n), 3000) * decay(n, 0.004) * 0.6)
def hat(open_=False, tone=1.0): n = n_(0.24 if open_ else 0.055); m = sum(square(f * tone, n, R.random()) for f in (2990, 4130, 5370, 6210, 7940)) / 5; return hp(m * 0.75 + R.standard_normal(n) * 0.55, 7200, 4) * decay(n, 0.075 if open_ else 0.013) * ar(n, 0.0004, 0.01) * 1.5
def crash(): n = n_(2.4); return hp(R.standard_normal((2, n)), 4200) * decay(n, 0.55) * 0.55
def sub808(m, dur, drive=2.2, slide=None, tail=0.5):
    """Tuned 808. slide=(semitones, start fraction). Driving it grows the harmonics that small speakers play."""
    n = n_(dur + 0.03); t = np.arange(n) / SR; f = np.full(n, hz(m)); f *= 1 + 1.6 * np.exp(-t / 0.012)
    if slide: a = int(n * slide[1]); g = np.clip((np.arange(n) - a) / n_(0.07), 0, 1); f *= 2 ** (slide[0] * g * g * (3 - 2 * g) / 12)
    y = np.sin(2 * np.pi * np.cumsum(f) / SR) * decay(n, tail); y = np.tanh(y * drive + 0.16 * drive * y ** 2) / np.tanh(drive); return lp(y, 2600 if drive > 3 else 1100) * ar(n, 0.001, 0.03)
def bell(m, dur, bright=1.0): n = n_(dur); t = np.arange(n) / SR; f = hz(m); i = 2.6 * bright * decay(n, 0.1) + 0.25; y = np.sin(2 * np.pi * f * t + i * np.sin(2 * np.pi * f * 3.5 * t)) * decay(n, dur * 0.34) + 0.35 * np.sin(2 * np.pi * f * 2 * t) * decay(n, dur * 0.12); return y * ar(n, 0.001, 0.04)
def riser(dur): n = n_(dur); u = np.linspace(0, 1, n); z = R.standard_normal((2, n)); return (lp(z, 1500) * (1 - u) + hp(z, 3000) * u) * u ** 2.4 * 0.5

# ---------------------------------------------------------------- arranger
class Song:
    def __init__(s, bpm, bars): s.step = 60 / bpm / 4; s.bars = bars; s.n = n_(bars * 16 * s.step); s.bus = {}; s.kicks = []
    def add(s, bus, x, bar, step, g=1.0, pan=0.0, late=0.0):
        """Mix a sound in; anything past the end wraps to the start, so the loop has no seam."""
        b = s.bus.setdefault(bus, np.zeros((2, s.n))); x = st(np.asarray(x), pan) * g; i = n_((bar * 16 + step) * s.step + late) % s.n
        while x.shape[1]: k = min(x.shape[1], s.n - i); b[:, i:i + k] += x[:, :k]; x = x[:, k:]; i = 0
        if bus == 'kick': s.kicks.append(n_((bar * 16 + step) * s.step))
    def L(s, steps): return steps * s.step
    def wrap(s, x, fn): return fn(np.concatenate([x[:, -s.n // 2:], x], 1))[:, -s.n:] if s.n > 2 else x
    def duck(s, x, amt, t=0.11):
        g = np.ones(s.n); e = 1 - amt * decay(n_(0.35), t)
        for k in s.kicks: i = np.arange(k, k + len(e)) % s.n; g[i] = np.minimum(g[i], e)
        return x * g
    def echo(s, x, steps, fb, g, bright=4200):
        """Ping-pong delay: each repeat swaps sides and loses some top."""
        d = n_(s.L(steps)); y = x.copy(); w = x
        for _ in range(5): w = s.wrap(np.roll(w, d, 1)[::-1], lambda q: lp(q, bright)); y = y + w * g; g *= fb
        return y
    def hats(s, bar, vel, rolls={}, g=0.3, pan=0.12, tone=1.0):
        for i, v in enumerate(vel):
            if i in rolls: k = rolls[i]; [s.add('hats', hat(tone=tone * (1 + 0.02 * j)), bar, i + j * 2 / k, g * (0.5 + 0.5 * (j + 1) / k), pan * (-1) ** j) for j in range(k)]
            elif v: s.add('hats', hat(tone=tone), bar, i, g * v * (0.9 + R.random() * 0.2), pan)

def master(mix, drive, lufs, out):
    """Mono the lows, push into a clipper like the genre does, then set loudness."""
    size = mix.shape[1]; mix = np.concatenate([mix[:, -SR:], mix], 1) # run the filters in over the end of the loop
    m = mix.mean(0); low = lp(m, 120); side = (mix[0] - mix[1]) / 2 * 1.5; mix = np.vstack([m + side, m - side]); mix = mix - lp(mix, 120) + low; mix = hp(mix, 28)[:, -size:]; mix /= np.percentile(np.abs(mix), 99.7); y = np.tanh(mix * drive) / np.tanh(drive); y = np.clip(y * 1.06, -0.98, 0.98); wav = tempfile.mktemp('.wav'); p = n_(PAD)
    def save(z):
        z = np.concatenate([z[:, -p:], z, z[:, :p]], 1)
        with wave.open(wav, 'wb') as w: w.setnchannels(2); w.setsampwidth(2); w.setframerate(SR); w.writeframes((np.clip(z, -1, 1).T * 32767).astype('<i2').tobytes())
    save(y); r = subprocess.run(['ffmpeg', '-hide_banner', '-i', wav, '-af', 'ebur128', '-f', 'null', '-'], capture_output=True, text=True).stderr; now = float(r.rsplit('I:', 1)[1].split('LUFS')[0]); y = y * min(10 ** ((lufs - now) / 20), 0.93 / np.abs(y).max()); save(y)
    subprocess.run(['ffmpeg', '-y', '-loglevel', 'error', '-i', wav, '-c:a', 'libmp3lame', '-b:a', '128k', out], check=True); os.remove(wav); return now, y

# ---------------------------------------------------------------- tracks
def roof14():
    """Rage. 156 bpm, F minor. A bright detuned arp over an 808 that is meant to clip."""
    s = Song(156, 40); F = 53
    riff = [[0, None, 7, 12, None, 10, 7, None, 8, None, 7, 3, None, 5, 7, None], [0, None, 7, 12, None, 14, 15, None, 12, None, 10, 7, None, 8, 7, None], [8, None, 12, 15, None, 14, 12, None, 10, None, 8, 7, None, 8, 12, None], [10, None, 7, 14, None, 12, 10, None, 7, None, 5, 3, None, 2, 3, None]]
    root = [29, 29, 25, 27]; ks = [[0, 6, 10], [0, 3, 10, 14], [0, 6, 11], [0, 6, 10, 13]]
    def pluck(m, l, dark): n = n_(l); x = supersaw(hz(m), n, 17) + 0.45 * supersaw(hz(m + 12), n, 24, 5); x = np.tanh(sweep(x, 2600 if dark else 11500, 700 if dark else 2400, 0.085) * 1.5); return x * ar(n, 0.002, 0.03) * (0.35 + 0.65 * decay(n, 0.16))
    memo = {}
    for b in range(s.bars):
        intro, brk = b < 4, 20 <= b < 24; q = b % 4; full = not intro and not brk
        for i, d in enumerate(riff[q]):
            if d is None: continue
            key = (d, intro or (brk and b < 22)); memo.setdefault(key, pluck(F + 12 + d, s.L(2.4), key[1])); s.add('lead', memo[key], b, i, 0.3)
            if b >= 32 and i % 4 != 1: s.add('high', bell(F + 36 + d, 0.35, 0.6), b, i, 0.1, 0.4 * (-1) ** i)
        if brk or b >= 24: # wide chord bed
            for k in (0, 7, 12, 15 if q < 2 else 16 if q == 2 else 14): n = n_(s.L(16)); s.add('pad', lp(supersaw(hz([53, 53, 49, 51][q] + k), n, 12, 5, 1.0), 1500) * ar(n, 0.05, 0.12), b, 0, 0.075)
        if full:
            for j, i in enumerate(ks[q]): nx = (ks[q] + [16])[j + 1]; s.add('kick', kick(), b, i, 0.8); s.add('808', sub808(root[q], s.L(nx - i), 4.6, (12, 0.55) if (q == 3 and j == 3) else (-2, 0.6) if (q == 1 and j == 3) else None), b, i, 0.62)
            s.add('snare', snare(205), b, 8, 0.62); s.add('snare', clap(), b, 8, 0.5); q == 3 and s.add('snare', snare(230, 0.8), b, 15, 0.3)
            s.hats(b, [1, 0, .8, 0, 1, 0, .8, .5, 1, 0, .8, 0, 1, .4, .8, 0], {14: 6} if q == 1 else {6: 4, 14: 8} if q == 3 else {}, 0.3); q % 2 and s.add('hats', hat(True), b, 10, 0.2, -0.2)
        elif brk:
            if b >= 22: [s.add('snare', snare(200 + i * 4), b, i, 0.12 + 0.3 * ((b - 22) * 16 + i) / 32) for i in range(0, 16, 4 if b == 22 else 2)]
            s.add('808', sub808(root[q], s.L(15), 1.6, tail=0.9), b, 0, 0.45)
        elif b >= 2: s.hats(b, [.7, 0, .6, 0] * 4, {}, 0.2)
    for b in (4, 12, 24, 32): s.add('fx', crash(), b, 0, 0.3)
    for b in (2, 22): s.add('fx', riser(s.L(32)), b, 0, 0.32)
    B = s.bus; lead = s.duck(s.echo(B['lead'], 3, 0.45, 0.3), 0.45); lead += 0.16 * s.wrap(lead, lambda q: reverb(q, 1.6))
    return s, hp(lead, 170) * 1.25 + 1.5 * s.duck(hp(B['pad'], 180), 0.6) + 2.2 * s.echo(B['high'], 3, 0.5, 0.4) + B['808'] * 0.4 + B['kick'] * 0.5 + B['snare'] * 1.25 + 0.15 * s.wrap(B['snare'], lambda q: reverb(q, 0.8)) + B['hats'] * 1.7 + B['fx'] * 1.3, 1.9, -10.5

def redcrown():
    """Dark rage. 148 bpm, C sharp phrygian. Distorted stabs, a siren lead and triplet hats."""
    s = Song(148, 40); C = 49; root = [25, 25, 26, 25, 25, 25, 28, 26]; ks = [[0, 7, 10], [0, 6, 13], [0, 7, 10], [0, 4, 10, 14]]
    def stab(m, l, k=1.0): n = n_(l); x = sum(supersaw(hz(m + d), n, 26, 7, 0.9) * g for d, g in ((0, 1), (7, .8), (12, .7), (13, .22))); x = np.tanh(sweep(x, 7800 * k, 900, 0.11) * 2.8); return crush(x, 7, 2) * ar(n, 0.001, 0.05) * (0.25 + 0.75 * decay(n, 0.17))
    def siren(m, l, to=0): n = n_(l); t = np.arange(n) / SR; f = hz(m) * 2 ** ((0.18 * np.sin(2 * np.pi * 5.6 * t) * np.clip(t * 5, 0, 1) + to * np.clip(t / l * 3 - 1.6, 0, 1)) / 12); return lp(np.tanh((square(f, n, 0, 0.3) + saw(f * 1.006, n, 0.3)) * 1.3), 5200) * ar(n, 0.006, 0.06)
    mel = [[(0, 24, 5), (6, 25, 3), (10, 24, 5)], [(0, 20, 5), (6, 19, 3), (10, 17, 6)], [(0, 25, 5), (6, 27, 3), (10, 25, 3), (13, 24, 3)], [(0, 24, 10), (12, 19, 4)]]
    for b in range(s.bars):
        intro, brk = b < 4, 20 <= b < 24; q, e = b % 4, b % 8; rt = root[e]
        for i in ([0, 3, 6, 11] if q % 2 == 0 else [0, 3, 8, 14]): s.add('stab', stab(rt + 24, s.L(3), 0.3 if intro else 0.55 if brk else 1), b, i, 0.27)
        if b % 16 >= 8 or brk or b >= 32: [s.add('lead', siren(C + 12 + m, s.L(l), -1 if k == 2 else 0), b, i, 0.115) for k, (i, m, l) in enumerate(mel[q])]
        if not intro and not brk:
            for j, i in enumerate(ks[q]): nx = (ks[q] + [16])[j + 1]; s.add('kick', kick(1.2), b, i, 0.8); s.add('808', sub808(rt, s.L(nx - i), 6.5, (12, 0.5) if (q == 3 and j == 3) else (7, 0.62) if (q == 1 and j == 2) else None, 0.6), b, i, 0.62)
            s.add('snare', snare(178), b, 8, 0.66); s.add('snare', clap(), b, 8, 0.55)
            trip = [i * 4 / 3 for i in range(12)]; [s.add('hats', hat(), b, i, 0.3 * (1 if k % 3 == 0 else .6), 0.15) for k, i in enumerate(trip) if not (q == 1 and k in (10, 11))]
            if q == 1: [s.add('hats', hat(tone=1 + .03 * j), b, 13.33 + j * 2.67 / 8, 0.16 + 0.02 * j, .3 * (-1) ** j) for j in range(8)]
            if q == 3: s.add('hats', hat(True), b, 14, 0.24, -0.3)
        else:
            s.add('808', sub808(rt, s.L(15.5), 2.4, tail=1.0), b, 0, 0.4); b % 2 and s.add('snare', rim(), b, 12, 0.3, 0.3)
            if b in (3, 23): [s.add('kick', kick(), b, i, 0.6) for i in (8, 10, 12, 13, 14, 15)]
    for b in (4, 12, 24, 32): s.add('fx', crash(), b, 0, 0.32)
    for b in (2, 22): s.add('fx', riser(s.L(32)), b, 0, 0.36)
    B = s.bus; stabs = s.duck(B['stab'], 0.5); lead = s.duck(s.echo(B['lead'], 6, 0.4, 0.34, 3000), 0.35); lead += 0.3 * s.wrap(lead, lambda q: reverb(q, 2.4, 4200))
    return s, hp(stabs, 150) * 1.5 + 0.25 * s.wrap(stabs, lambda q: reverb(q, 1.2)) + 2.3 * hp(lead, 300) + B['808'] * 0.38 + B['kick'] * 0.5 + B['snare'] * 1.25 + 0.18 * s.wrap(B['snare'], lambda q: reverb(q, 0.9)) + B['hats'] * 1.7 + B['fx'] * 1.2, 2.2, -10

def static():
    """Jerk. 152 bpm, G minor. Bouncing drums, crushed toy keys, short clipped 808s."""
    s = Song(152, 40); G = 67; root = [31, 27, 29, 26]; ks = [[0, 3, 6, 10], [0, 3, 7, 10, 14], [0, 3, 6, 10], [0, 2, 6, 10, 13]]
    mel = [[(0, 7), (2, 10), (3, 12), (6, 10), (8, 7), (11, 3), (14, 5)], [(0, 7), (2, 10), (3, 15), (6, 14), (8, 10), (11, 7), (14, 8)], [(0, 5), (2, 8), (3, 12), (6, 14), (8, 12), (11, 8), (14, 7)], [(0, 6), (2, 9), (3, 12), (6, 14), (8, 9), (11, 6), (13, 9), (14, 12)]]
    ch = [(0, 3, 7), (-4, 0, 3), (-2, 2, 5), (-5, -1, 2)]
    def key(m, l): n = n_(l); f = hz(m); t = np.arange(n) / SR; x = square(f, n, 0, 0.5) * 0.5 + square(f * 1.008, n, 0.4, 0.25) * 0.4 + np.sin(2 * np.pi * f * 2 * t) * 0.4; return crush(lp(x, 6200) * decay(n, 0.13) * ar(n, 0.001, 0.02), 5, 3)
    def chop(ns, l): n = n_(l); return np.tanh(lp(sum(supersaw(hz(G - 12 + d), n, 20, 5, 1) for d in ns), 3200) * 0.9) * ar(n, 0.003, 0.03)
    for b in range(s.bars):
        intro, brk = b < 4, 20 <= b < 24; q = b % 4; up = 12 if b >= 32 and q < 2 else 0
        for k, (i, m) in enumerate(mel[q]): s.add('key', key(G + m, s.L(3)), b, i, 0.27, 0.35 * (-1) ** k); up and s.add('key', key(G + m + up, s.L(2)), b, i, 0.11, -0.35 * (-1) ** k)
        if not intro: [s.add('chop', chop(ch[q], s.L(l)), b, i, 0.13) for i, l in ((2, 1.5), (5, 1), (10, 1.5), (13, 2.2))]
        if not intro and not brk:
            for j, i in enumerate(ks[q]): nx = (ks[q] + [16])[j + 1]; s.add('kick', kick(1.1), b, i, 0.78); s.add('808', sub808(root[q], s.L(min(nx - i, 3)) * 0.92, 5.2, (5, 0.5) if (q == 3 and j == 4) else None, 0.4), b, i, 0.6)
            for i, g in ((4, .62), (12, .66), (7, .2), (15, .3 if q % 2 else 0)): g and s.add('snare', snare(240, 0.9), b, i, g); i in (4, 12) and s.add('snare', clap(), b, i, 0.42)
            s.add('snare', rim(), b, 9, 0.26, 0.4); q % 2 and s.add('snare', rim(), b, 1, 0.2, -0.4)
            s.hats(b, [1, 0, .7, 0, 1, 0, .7, .5, 1, 0, .7, 0, 1, 0, .7, .5], {10: 3} if q == 0 else {14: 6} if q == 3 else {}, 0.27, 0.15, 1.08); s.add('hats', hat(True, 1.05), b, 6, 0.17, -0.3)
        else:
            [s.add('snare', rim(), b, i, 0.28, 0.3) for i in (4, 12)]; brk and s.add('808', sub808(root[q], s.L(12), 2, tail=0.7), b, 0, 0.42)
            if b == 23: [s.add('snare', snare(240), b, i, 0.2 + i * 0.022) for i in range(0, 16, 2)]
    for b in (4, 12, 24, 32): s.add('fx', crash(), b, 0, 0.24)
    B = s.bus; k = s.echo(B['key'], 3, 0.4, 0.26, 3600); k += 0.12 * s.wrap(k, lambda q: reverb(q, 1.1))
    return s, hp(k, 220) * 1.9 + 2 * s.duck(hp(B['chop'], 220), 0.4) + B['808'] * 0.42 + B['kick'] * 0.5 + B['snare'] * 1.1 + 0.1 * s.wrap(B['snare'], lambda q: reverb(q, 0.6)) + B['hats'] * 1.5 + B['fx'], 2.0, -10.5

def staydown():
    """Plugg. 140 bpm, A minor. Bells, soft chords, long 808 notes and room to breathe."""
    s = Song(140, 36); ch = [(53, 57, 60, 64), (52, 55, 59, 62), (57, 60, 64, 67, 71), (50, 57, 60, 64)]; root = [29, 28, 33, 26]; ks = [[0, 7, 10], [0, 6, 14], [0, 7, 10], [0, 6, 11]]
    mel = [[(0, 76), (3, 72), (6, 79), (10, 76), (13, 74)], [(0, 74), (3, 71), (6, 79), (10, 74), (12, 71), (14, 72)], [(0, 76), (3, 72), (6, 83), (10, 81), (13, 79)], [(0, 77), (3, 76), (6, 72), (10, 69), (13, 74)]]
    for b in range(s.bars):
        intro, brk = b < 4, 20 <= b < 24; q = b % 4; n = n_(s.L(16.5)); w = 0.7 + 0.3 * np.sin(2 * np.pi * np.arange(n) / SR / s.L(8))
        for m in ch[q]: s.add('pad', lp(supersaw(hz(m), n, 9, 5, 1), 1250) * w * ar(n, 0.09, 0.2), b, 0, 0.1)
        for k, (i, m) in enumerate(mel[q]): s.add('bell', bell(m, 0.9), b, i, 0.25, 0.35 * (-1) ** k, late=0.004 * (k % 3)); b >= 24 and k % 2 == 0 and s.add('bell', bell(m + 12, 0.6, 0.5), b, i + 1.5, 0.08, -0.5 * (-1) ** k)
        if not intro and not brk:
            for j, i in enumerate(ks[q]): nx = (ks[q] + [16])[j + 1]; s.add('kick', kick(0.8), b, i, 0.62); s.add('808', sub808(root[q], s.L(nx - i), 2.6, (12, 0.6) if (q == 2 and j == 2) else None, 0.8), b, i, 0.62)
            s.add('snare', snare(188, 0.85), b, 8, 0.5); s.add('snare', clap(), b, 8, 0.42); q == 3 and s.add('snare', rim(), b, 14, 0.3, 0.4); q == 1 and s.add('snare', rim(), b, 5, 0.24, -0.4)
            s.hats(b, [1, 0, .6, 0, .9, 0, .6, 0, 1, 0, .6, 0, .9, 0, .6, 0], {12: 3} if q == 1 else {4: 3, 14: 4} if q == 3 else {}, 0.25, 0.18); s.add('hats', hat(True), b, 6 if q % 2 else 14, 0.13, -0.3)
        elif brk: s.add('808', sub808(root[q], s.L(15), 1.8, tail=1.2), b, 0, 0.5); s.add('snare', rim(), b, 8, 0.3)
    for b in (4, 12, 24): s.add('fx', crash(), b, 0, 0.18)
    B = s.bus; bl = s.echo(B['bell'], 3, 0.5, 0.34, 5200); bl += 0.35 * s.wrap(bl, lambda q: reverb(q, 2.6)); pad = s.duck(hp(B['pad'], 170), 0.5)
    return s, hp(bl, 300) * 1.2 + pad * 1.6 + 0.35 * s.wrap(pad, lambda q: reverb(q, 2.2)) + B['808'] * 0.42 + B['kick'] * 0.55 + B['snare'] * 1.3 + 0.22 * s.wrap(B['snare'], lambda q: reverb(q, 1.2)) + B['hats'] * 1.9 + B['fx'] * 1.3, 1.4, -12

TRACKS = {'roof14': roof14, 'redcrown': redcrown, 'static': static, 'staydown': staydown}
if __name__ == '__main__':
    out = sys.argv[1]; os.makedirs(out, exist_ok=True)
    for k in sys.argv[2:] or TRACKS:
        s, mix, drive, lufs = TRACKS[k](); raw, y = master(mix, drive, lufs, f'{out}/{k}.mp3'); bus = {b: round(float(20 * np.log10(np.sqrt((v ** 2).mean()) + 1e-9)), 1) for b, v in s.bus.items()}
        print(json.dumps({'track': k, 'loop': round(s.n / SR, 6), 'preClipLufs': raw, 'peak': round(float(np.abs(y).max()), 3), 'bus': bus}), flush=True)
