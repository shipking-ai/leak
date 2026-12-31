"""Produces the soundtrack: Surge XT presets for the synths, recorded drums from Sonic Pi's CC0 sample set, Pedalboard
for the mix. Hand percussion and the upright piano are recordings from the CC0 Versilian Community Sample Library. Everything played is written out below and performed with swing, late snares, strums and slides.
  pip install numpy scipy pedalboard mido
  SURGE_VST3=... SURGE_DATA=... DRUMS=<folder of Sonic Pi .flac samples> VCSL=<checkout of sgossner/VCSL> python3 scripts/music/make_beats.py <out dir> [track ...]
Files hold PAD seconds of wrapped audio, the loop, then PAD seconds more, so a player can loop on exact points."""
import sys, os, json, glob, subprocess, tempfile, wave
import numpy as np
from scipy.signal import butter, sosfilt, resample_poly
from pedalboard import Pedalboard, Compressor, Distortion, Reverb, Delay, HighpassFilter, LowpassFilter, LadderFilter, Limiter, PeakFilter, HighShelfFilter, LowShelfFilter, Chorus
from pedalboard.io import AudioFile
from surge import Surge, SR
PAD = 0.25; VCSL = {os.path.basename(f)[:-4]: f for f in glob.glob(os.environ['VCSL'] + '/**/*.wav', recursive=True)}; DRUMS = os.environ['DRUMS']; SY = Surge()
N = {'C': 0, 'D': 2, 'E': 4, 'F': 5, 'G': 7, 'A': 9, 'B': 11}
def note(s): return 12 * (int(s[-1]) + 1) + N[s[0]] + s.count('#') - s[1:].count('b')
def n_(t): return int(round(t * SR))
def filt(x, k, f, o=2): return sosfilt(butter(o, np.asarray(f) / (SR / 2), k, output='sos'), x, axis=-1)
def smp(name, pitch=0, fade=0.01, cut=None, start=0):
    with AudioFile(f'{DRUMS}/{name}.flac') as f: x = f.read(f.frames); r = f.samplerate
    x = np.vstack([x, x]) if x.shape[0] == 1 else x[:2]; k = 2 ** (-pitch / 12) * SR / r; m = int(x.shape[1] * k); t = np.arange(m) / k; x = np.vstack([np.interp(t, np.arange(x.shape[1]), c) for c in x]); x = x[:, n_(start):]
    if cut: x = x[:, :n_(cut)].copy(); fade = max(fade, cut * 0.35)
    q = min(n_(fade), x.shape[1]); x = x.copy(); x[:, -q:] *= np.linspace(1, 0, q) ** 2; return (x / np.abs(x).max()).astype(np.float32)
def hand(name, pitch=0, cut=0.4, g=None):
    with AudioFile(VCSL[name]) as f: x = f.read(f.frames); r = f.samplerate
    x = np.vstack([x[0], x[-1]]); on = max(0, int(np.argmax(np.abs(x).max(0) > .08 * np.abs(x).max())) - 40); k = 2 ** (-pitch / 12) * SR / r; x = x[:, on:]; m = min(int(x.shape[1] * k), n_(cut)); x = np.vstack([np.interp(np.arange(m) / k, np.arange(x.shape[1]), c) for c in x]); q = int(m * .4); x[:, -q:] *= np.linspace(1, 0, q) ** 2; return x / (g or np.abs(x).max())
def layer(*p):
    n = max(x.shape[1] + n_(d) for x, g, d in p); y = np.zeros((2, n))
    for x, g, d in p: y[:, n_(d):n_(d) + x.shape[1]] += x * g
    return y / np.abs(y).max()
def sub(m, dur, drive, slide=None, tail=0.55):
    n = n_(dur + 0.04); t = np.arange(n) / SR; f = np.full(n, 440 * 2 ** ((m - 69) / 12)); f *= 1 + 2.2 * np.exp(-t / 0.009)
    if slide: a = int(n * slide[1]); g = np.clip((np.arange(n) - a) / n_(0.06), 0, 1); f *= 2 ** (slide[0] * g * g * (3 - 2 * g) / 12)
    y = np.sin(2 * np.pi * np.cumsum(f) / SR) * np.exp(-t / tail); y = np.tanh(drive * (y + 0.22 * y * y)) / np.tanh(drive); e = np.ones(n); q = min(n_(0.035), n); e[-q:] = np.linspace(1, 0, q); e[:40] = np.linspace(0, 1, 40); y = filt(y * e, 'low', 1800 + 500 * drive); return np.vstack([y, y])

class Song:
    """One performance. swing pushes every second 16th late; lay is how far behind the beat the snare sits."""
    def __init__(s, bpm, bars, swing=0.54, lay=0.009, seed=1): s.step = 15 / bpm; s.bars = bars; s.n = n_(bars * 16 * s.step); s.swing = swing; s.lay = lay; s.r = np.random.default_rng(seed); s.bus = {}; s.kick = []; s.drift = 0.0
    def at(s, bar, st): k = int(np.floor(st)); return (bar * 16 + st + ((s.swing - 0.5) * 2 if k % 2 and st == k else 0)) * s.step
    def put(s, bus, x, t, g=1.0, pan=0.0):
        b = s.bus.setdefault(bus, np.zeros((2, s.n))); x = np.asarray(x) * g * np.array([[min(1, 1 - pan)], [min(1, 1 + pan)]]); i = n_(t) % s.n
        while x.shape[1]: k = min(x.shape[1], s.n - i); b[:, i:i + k] += x[:, :k]; x = x[:, k:]; i = 0
    def hit(s, bus, x, bar, st, g=1.0, pan=0.0, late=0.0): s.put(bus, x, s.at(bar, st) + late + s.r.normal(0, 0.0022), g * (1 + s.r.normal(0, 0.05)), pan); bus == 'kick' and s.kick.append(n_(s.at(bar, st)))
    def play(s, patch, part, level, tr=0, strum=0.0, vel=92, legato=0.94, bends=(), loose=0.006):
        """part: (bar, step, length, notes, accent). Timing drifts slowly like a hand does, and chords roll upward."""
        ev = []; end = s.n / SR
        for bar, st, ln, ns, ac in part:
            s.drift = 0.8 * s.drift + s.r.normal(0, loose * 0.6); t = max(0.0, s.at(bar, st) + s.drift + s.r.normal(0, loose * 0.35)); ns = ns.split() if isinstance(ns, str) else ns
            for i, m in enumerate(ns): ev.append((t + i * strum * (1 + s.r.normal(0, 0.25)), max(0.05, ln * s.step * (legato + s.r.normal(0, 0.035))), note(m) + tr, int(np.clip(vel * ac + s.r.normal(0, 5) - 3 * i, 20, 127))))
        SY.load(patch); x = SY.play(ev, end + 5.0, bends); y = x[:, :s.n].astype(float).copy(); k = min(x.shape[1] - s.n, s.n); y[:, :k] += x[:, s.n:s.n + k]
        e = np.sqrt(filt((y ** 2).mean(0), 'low', 4)[::441].clip(0)); act = e[e > e.max() * 0.15]; return y * 10 ** (level / 20) / np.sqrt((act ** 2).mean())
    def piano(s, part, g, vel=85):
        """The upright, two velocity layers, one recorded string for every whole tone."""
        s.bus.pop('piano', None); ks = [(note(k.split('_')[-1][:-1] + str(int(k[-1]) + 1)), k.split('_')[-1]) for k in VCSL if k.startswith('Player_vl2') and k[-2] != '-']
        for bar, st, ln, ns, ac in part:
            s.drift = 0.8 * s.drift + s.r.normal(0, 0.004); t = s.at(bar, st) + s.drift + s.r.normal(0, 0.003)
            for i, m in enumerate(note(x) for x in ns.split()):
                v = vel * ac + s.r.normal(0, 4); b, nm = min(ks, key=lambda q: abs(q[0] - m)); s.put('piano', hand(f"Player_vl{2 if v > 82 else 1}_rr1_{nm}", m - b, ln * s.step * 1.08 + 0.12), t + i * 0.008, g * (v / 100) ** 1.6, (m - 64) / 90)
        return s.bus.pop('piano')
    def pocket(s, bars, g, bell=False):
        """Go-go pocket: congas talking around the backbeat, shaker underneath, cowbell when it opens up."""
        T, C, Q, L = [[hand(f'{n}_rr{i}_Sum', p, c) for i in (1, 2)] for n, p, c in (('Tumba_HitN_v3', 0, .4), ('Conga_HitN_v3', 0, .32), ('Quinto_HitN_v3', 0, .26), ('Quinto_HitFM1_v2', 5, .12))]; sh = [hand(f'Mid_ShakerHighFaster_{d}_rr1', 0, .12) for d in ('Down', 'Up')]; cb = [hand(f'Cowbell1_{n}_v3_rr1_Mid', 0, .2) for n in ('Hit', 'Muted')]
        P = [[(0, L, .3), (2, L, .35), (3, C, .55), (4, Q, .85), (6, C, .9), (7, C, .7), (10, T, .9), (11, T, .75), (12, Q, .8), (14, C, .95), (15, C, .7)], [(0, L, .3), (3, C, .55), (4, Q, .85), (6, C, .85), (7, T, .8), (9, L, .4), (10, T, .9), (12, Q, .8), (13, Q, .5), (14, C, .95), (15, T, .8)]]
        for b in bars:
            for st, x, v in P[b % 2]: s.hit('hand', x[int(s.r.integers(2))], b, st, v * g * .75, {id(T): -.35, id(C): .3, id(Q): .45, id(L): .1}[id(x)], .003)
            for st in range(16): s.hit('hand', sh[st % 2], b, st, g * (.2 if st % 4 == 2 else .11), -.5, .002)
            if bell: [s.hit('hand', cb[k], b, st, g * v, -.3) for st, k, v in ((0, 0, .34), (3, 1, .24), (6, 0, .32), (8, 1, .22), (11, 0, .3), (14, 1, .24))]
    def fill(s, b):
        tm = [hand(f'tenor_{d}_rr1', p, .3) for d, p in (('ff', 4), ('f', 2), ('ff', -1), ('fff', -4))]
        for st, i, v in ((10, 0, .5), (11, 0, .4), (12, 1, .6), (13, 2, .5), (14, 2, .65), (14.5, 3, .5), (15, 3, .75)): s.hit('hand', tm[i], b, st, v * .8, -.3 + .2 * i)
    def fx(s, x, *chain): p = min(s.n, n_(6)); return Pedalboard(list(chain))(np.concatenate([x[:, -p:], x], 1).astype(np.float32), SR)[:, p:].astype(float)
    def duck(s, x, amt, t=0.1):
        g = np.ones(s.n); e = 1 - amt * np.exp(-np.arange(n_(0.4)) / (t * SR))
        for k in s.kick: i = np.arange(k, k + len(e)) % s.n; g[i] = np.minimum(g[i], e)
        return x * g
    def sweep(s, x, pts, res=0.15):
        """Low-pass that someone is riding: pts is (bar, Hz)."""
        f = LadderFilter(mode=LadderFilter.Mode.LPF12, cutoff_hz=pts[0][1], resonance=res); out = np.zeros_like(x); B = 1024; b = [p[0] for p in pts]; h = np.log([p[1] for p in pts])
        f.process(x[:, -SR:].astype(np.float32), SR, reset=True)
        for i in range(0, s.n, B): f.cutoff_hz = float(np.exp(np.interp(i / SR / (16 * s.step), b, h))); out[:, i:i + B] = f.process(x[:, i:i + B].astype(np.float32), SR, reset=False)
        return out
    def cut(s, x, *spans):
        g = np.ones(s.n)
        for a, b in spans: i, j = n_(a * 16 * s.step), n_(b * 16 * s.step); q = n_(0.006); g[i:j] = 0; g[max(0, i - q):i] = np.linspace(1, 0, min(q, i)); g[j:j + q] = np.linspace(0, 1, len(g[j:j + q]))
        return x * g
    def ride(s, x, base, *lows):
        """Fader moves: full level, eased down to base in each (from bar, to bar) stretch."""
        g = np.ones(s.n); q = n_(0.02)
        for a, b in lows: g[n_(a * 16 * s.step):n_(b * 16 * s.step)] = base
        k = np.ones(q) / q; return x * np.convolve(np.concatenate([g[-q:], g, g[:q]]), k, 'same')[q:-q]
    def stop(s, x, bar, dur=1.0):
        """Tape stop over the last dur beats before a bar."""
        j = n_(bar * 16 * s.step); m = n_(dur * 4 * s.step); u = np.linspace(0, 1, m); pos = (u - u ** 2 / 2) * m; src = x[:, j - m:j].copy(); x[:, j - m:j] = np.vstack([np.interp(pos, np.arange(m), c) for c in src]) * (1 - u ** 4); return x
    def bars_of(s, pat, bars, tr=0): return [(b, st, ln, nt, ac) for b in bars for st, ln, nt, ac in pat[b % len(pat)]]

def HB(x): return Pedalboard([HighShelfFilter(3500, 5.0)])(x.astype(np.float32), SR).astype(float)
def drums(s, bars, kicks, roots, kit, drive, snare=(8,), hats=None, rolls={}, tail=0.55, slides={}, oh={}, ghosts={}, skip808=()):
    for b in bars:
        q = b % 4; ks = kicks[b % len(kicks)]
        for j, st in enumerate(ks):
            nx = (list(ks) + [16])[j + 1]; s.hit('kick', kit['kick'], b, st, 0.9 if j == 0 else 0.8)
            if b not in skip808: s.put('808', sub(roots[q], min(nx - st, 7) * s.step * 0.97, drive, slides.get((q, j)), tail), s.at(b, st), 0.9)
        for st in snare: s.hit('snare', kit['snare'], b, st, 0.9, 0, s.lay); s.hit('snare', kit['clap'], b, st, 0.55, 0.08, s.lay + 0.007)
        for st, g in ghosts.get(q, ()): s.hit('snare', kit['ghost'], b, st, g, -0.25, 0.004)
        for st, v in (hats[b % len(hats)] if hats else []): s.hit('hats', kit['hat'] if v > 0.55 else kit['hat2'], b, st, v, 0.12, -0.002)
        if q in rolls:
            for st, ln, k, up in rolls[q]:
                for i in range(k): s.hit('hats', kit['roll'][min(2, int(3 * i / k))] if up else kit['hat2'], b, st + ln * i / k, 0.32 + 0.4 * i / k, 0.3 - 0.6 * i / k)
        for st in oh.get(q, ()): s.hit('hats', kit['open'], b, st, 0.42, -0.2)
def eights(acc=(1, .5, .8, .55, .95, .5, .82, .6)): return [(i * 2, a) for i, a in enumerate(acc)]

def kit(kickp=0, sn=('sn_dolf', 0), hat='hat_snap', hp=0):
    return dict(kick=layer((smp('bd_tek', kickp, cut=0.2), 1, 0), (smp('drum_heavy_kick', -2 + kickp, cut=0.2), 0.7, 0)), snare=layer((smp(*sn, cut=0.3), 1, 0), (smp('drum_snare_hard', 3, cut=0.18), 0.45, 0.001)), clap=layer((smp('perc_snap', -2, cut=0.24), 1, 0), (smp('sn_dub', 1, cut=0.2), 0.8, 0.009), (smp('perc_snap2', 0), 0.6, 0.017)),
        ghost=smp('elec_hi_snare', 2, cut=0.09), hat=smp(hat, hp, cut=0.075), hat2=smp(hat, hp + 1, cut=0.045), roll=[smp(hat, hp + k, cut=0.05) for k in (0, 2, 4)], open=smp('drum_cymbal_open', 2, cut=0.34), rim=smp('elec_wood', 9, cut=0.09), crash=smp('drum_splash_hard', -2, cut=2.2), rev=smp('drum_cymbal_soft', -3)[:, ::-1], drop=smp('bd_boom', -4))
def moves(s, k, drops, last):
    """The producer's hands: reverse cymbals into drops, a boom under them, a rewind at the turnaround."""
    for d in drops: r = k['rev']; s.put('fx', r, s.at(d, 0) - r.shape[1] / SR, 0.5); s.put('fx', k['crash'], s.at(d, 0), 0.5, 0.1); s.put('fx', k['drop'], s.at(d, 0), 0.5)
    v = smp('vinyl_rewind', 3, cut=1.1); s.put('fx', v, s.at(last, 0) - 1.1, 0.3)

def mixdown(s, parts, out, lufs, push):
    m = sum(parts); p = n_(3); m = np.concatenate([m[:, -p:], m], 1); mono = m.mean(0); low = filt(mono, 'low', 130); m = m - filt(m, 'low', 130) + low; m /= np.percentile(np.abs(m), 99.9)
    y = Pedalboard([HighpassFilter(27), Compressor(-15, 1.8, 18, 140), LowShelfFilter(70, -1.0), PeakFilter(3200, 1.5, 0.7), HighShelfFilter(7000, 3.5)])(m.astype(np.float32), SR); y = y / np.percentile(np.abs(y), 99.9) * push; y = np.tanh(y)[:, p:]; q = n_(PAD); wav = tempfile.mktemp('.wav')
    def save(z):
        z = np.concatenate([z[:, -q:], z, z[:, :q]], 1)
        with wave.open(wav, 'wb') as w: w.setnchannels(2); w.setsampwidth(2); w.setframerate(SR); w.writeframes((np.clip(z, -1, 1).T * 32767).astype('<i2').tobytes())
    save(y); r = subprocess.run(['ffmpeg', '-hide_banner', '-i', wav, '-af', 'ebur128', '-f', 'null', '-'], capture_output=True, text=True).stderr; now = float(r.rsplit('I:', 1)[1].split('LUFS')[0]); y *= min(10 ** ((lufs - now) / 20), 0.9 / np.abs(y).max()); save(y)
    subprocess.run(['ffmpeg', '-y', '-loglevel', 'error', '-i', wav, '-c:a', 'libmp3lame', '-b:a', '160k', out], check=True); os.remove(wav)

# ---------------------------------------------------------------- the beats
def roof14(out):
    """Rage. 156, F minor. One supersaw hook over four chords, half-time drums, an 808 that clips."""
    s = Song(156, 44, 0.53, 0.010, 14); K = kit(0, ('sn_dolf', 2)); drop = [*range(4, 12), *range(12, 20), *range(24, 40)]
    A = [[(0, 3, 'C5', 1), (3, 3, 'Ab4', .85), (6, 2, 'F4', .8), (8, 3, 'C5', 1), (11, 3, 'Bb4', .88), (14, 2, 'Ab4', .84)], [(0, 3, 'C5', 1), (3, 3, 'Ab4', .85), (6, 2, 'F4', .8), (8, 6, 'Eb5', 1.12), (14, 2, 'Db5', .9)],
         [(0, 3, 'C5', 1), (3, 3, 'Ab4', .85), (6, 2, 'Eb4', .8), (8, 3, 'C5', 1), (11, 3, 'Bb4', .88), (14, 2, 'Ab4', .84)], [(0, 3, 'Bb4', 1), (3, 3, 'G4', .85), (6, 2, 'Eb4', .8), (8, 7, 'G4', 1.08)]]
    B = [[(0, 6, 'Eb5', 1.1), (6, 2, 'C5', .85), (8, 6, 'Db5', 1.05), (14, 2, 'C5', .85)], [(0, 6, 'C5', 1.05), (6, 2, 'Ab4', .85), (8, 7, 'Bb4', 1)], [(0, 6, 'Ab4', 1), (6, 2, 'C5', .88), (8, 6, 'Eb5', 1.1), (14, 2, 'F5', .95)], [(0, 9, 'Eb5', 1.12), (10, 3, 'Db5', .92), (13, 3, 'C5', .9)]]
    C = [[(0, 15.5, 'F3 C4 Ab4', 1)], [(0, 15.5, 'Db3 Ab3 F4', 1)], [(0, 15.5, 'Ab3 C4 Eb4', 1)], [(0, 15.5, 'Eb3 Bb3 G4', 1)]]
    hook = s.bars_of(A, [*range(0, 24), *range(32, 44)]) + s.bars_of(B, range(24, 32)); sl = lambda b, st, v: [(s.at(b, st), v), (s.at(b, st) + .05, v * .55), (s.at(b, st) + .11, 0)]; bends = sum([sl(b, 8, -2400) for b in range(1, 24, 4)] + [sl(b, 0, -2000) for b in (24, 28)], [])
    lead = s.play('3rdparty/Luna/Leads/JP8K Supersaw', hook, -15, 0, 0, 98, .96, bends) + s.play('factory/Plucks/Saw Pluck', hook, -21, 12, 0, 100, .8) + s.play('factory/Polysynths/Sine Saw 7', hook, -23, -12, 0, 90)
    lead = s.fx(lead, Distortion(9), HighpassFilter(190), PeakFilter(2600, 2.5, 0.8)); lead *= 10 ** (-14 / 20) / np.sqrt((lead ** 2).mean()); lead = s.sweep(lead, [(0, 650), (3.2, 2200), (3.99, 9000), (4, 19000), (19.99, 19000), (20, 900), (22, 1100), (23.9, 8000), (24, 19000), (40, 19000), (41, 5000), (44, 650)]); lead = s.stop(lead, 24, 1)
    pad = s.play('3rdparty/Luna/Leads/Alias Supersaw', s.bars_of(C, range(4, 44)), -26, 0, 0.004, 80); bell = s.play('factory/Plucks/Belle', s.bars_of(A, range(12, 20)) + s.bars_of(A, range(32, 40)), -29, 24, 0, 88)
    drums(s, drop, [(0, 6, 10), (0, 6, 11, 14), (0, 3, 10), (0, 6, 10, 13)], [29, 25, 32, 27], K, 5.2, hats=[eights(), eights((1, .5, .8, .5, 1, .5, .8, 0))], rolls={1: [(14, 2, 6, True)], 3: [(12, 4, 8, True)]}, slides={(1, 3): (12, .3), (3, 3): (-5, .45)}, oh={0: (6,), 2: (6,)}, ghosts={3: [(15, .4)]}, skip808=(11,)); drums(s, range(40, 43), [(0, 6, 10)], [29, 25, 32, 27], K, 5.2, hats=[eights()])
    for b in (20, 21): [s.hit('snare', K['rim'], b, st, .5, .2) for st in (4, 12)]
    [s.hit('snare', K['snare'], 23, i, .25 + .045 * i) for i in (0, 4, 8, 10, 12, 13, 14)]; moves(s, K, (4, 24, 32), 44); B_ = s.bus
    dry = s.duck(lead, .45); wet = s.fx(dry, HighpassFilter(500), Delay(s.step * 3, .35, 1), Reverb(.72, .5, 1, 0, 1)); dr = s.cut(B_['kick'] * .62 + s.fx(B_['808'], LowpassFilter(5000)) * .46, (11.5, 12), (31.75, 32)); mixdown(s, [dry * 1.15, wet * .16, s.duck(pad, .65), s.fx(bell, Delay(s.step * 3, .4, .3)), dr, 1.25 * s.cut(HB(B_['snare']), (31.75, 32)) * .7, s.fx(B_['snare'], HighpassFilter(400), Reverb(.45, .4, 1, 0, 1)) * .1, s.cut(HB(B_['hats']), (31.75, 32)) * .5, B_['fx'] * .4], out, -11, 1.5); return s
def redcrown(out):
    """Dark rage. 148, C sharp minor with a flat second. Choir, a palm-muted riff and a music-box line on top."""
    s = Song(148, 44, 0.52, 0.012, 5); K = kit(-2, ('sn_generic', 1), 'hat_gem', -1); drop = [*range(4, 20), *range(24, 42)]
    R = [[(0, 2.4, 'C#3 G#3', 1.1), (3, 2.2, 'C#3 G#3', .9), (6, 3.4, 'D3 A3', 1.08), (10, 4, 'C#3 G#3', 1)], [(0, 2.4, 'A2 E3', 1.1), (3, 2.2, 'A2 E3', .9), (6, 3.4, 'B2 F#3', 1.05), (10, 5, 'A2 E3', 1)], [(0, 2.4, 'D3 A3', 1.1), (3, 2.2, 'D3 A3', .9), (6, 3.4, 'E3 B3', 1.05), (10, 4, 'D3 A3', 1)], [(0, 2.4, 'C#3 G#3', 1.1), (3, 2.2, 'C#3 G#3', .9), (6, 3.4, 'D3 A3', 1.08), (10, 1.7, 'C#3 G#3', .95), (13, 2.6, 'B2 F#3', 1)]]
    M = [[(0, 3, 'G#5', 1), (3, 3, 'E5', .84), (6, 4, 'G#5', .95), (10, 6, 'C#6', 1.1)], [(0, 3, 'A5', 1), (3, 3, 'E5', .84), (6, 4, 'A5', .95), (10, 6, 'B5', 1.08)], [(0, 3, 'A5', 1), (3, 3, 'F#5', .84), (6, 4, 'D5', .9), (10, 6, 'F#5', 1)], [(0, 3, 'G#5', 1), (3, 3, 'E5', .84), (6, 4, 'D5', .92), (10, 6, 'C#5', 1.05)]]
    H = [[(0, 15.6, 'C#4 E4 G#4', 1)], [(0, 15.6, 'C#4 E4 A4', 1)], [(0, 15.6, 'D4 F#4 A4', 1)], [(0, 15.6, 'C#4 E4 G#4', 1)]]
    L = [[(0, 9, 'C#5', 1), (10, 5, 'E5', 1)], [(0, 14, 'E5', 1)], [(0, 9, 'F#5', 1.05), (10, 5, 'A5', 1.05)], [(0, 15, 'G#5', 1.1)]]
    rf = s.play('factory/Leads/Synth Guitar 1', s.bars_of(R, [*range(4, 20), *range(23, 44)]), -16, 0, .003, 104, .82) + s.play('3rdparty/Damon Armani/Plucks/Disto', s.bars_of(R, [*range(4, 20), *range(23, 44)]), -21, 0, 0, 104, .8); rf = s.fx(rf, Distortion(14), HighpassFilter(150), LowpassFilter(7800), PeakFilter(700, -2.5, 1)); rf *= 10 ** (-15.5 / 20) / np.sqrt((rf ** 2).mean()); rf = s.sweep(rf, [(0, 400), (4, 18000), (19.99, 18000), (23, 500), (23.95, 5000), (24, 18000), (44, 18000)])
    ch = s.fx(s.play('factory/Pads/Synth Choir MW O-Ah', s.bars_of(H, range(0, 44)), -21, 0, .012, 90), HighpassFilter(220), Reverb(.85, .4, .35, .75, 1)); bl = s.play('factory/Plucks/Bell 1', s.bars_of(M, [*range(0, 12), *range(20, 36)]), -20, 0, 0, 96, .9) + s.play('factory/Plucks/Magic Music Box', s.bars_of(M, [*range(0, 12), *range(20, 36)]), -28, -12, 0, 90)
    sl = sum([[(s.at(b, 0), -3200), (s.at(b, 0) + .09, -1200), (s.at(b, 0) + .17, 0)] for b in (12, 16, 32, 36, 40)], []); ld = s.fx(s.play('3rdparty/Luna/Leads/Genesis-y Lead', s.bars_of(L, [*range(12, 20), *range(32, 42)]), -21, 0, 0, 96, .97, sl), Distortion(6), HighpassFilter(350)); ld *= .5
    drums(s, drop, [(0, 6, 10), (0, 6, 10, 13), (0, 3, 6, 10), (0, 6, 10, 14)], [25, 33, 26, 25], K, 6.0, hats=[eights((1, .6, .75, .6, 1, .6, .75, .6)), [(i * 4 / 3, 1 if i % 3 == 0 else .56) for i in range(12)]], rolls={1: [(13.34, 2.66, 6, True)], 3: [(8, 2, 4, False), (14, 2, 8, True)]}, slides={(1, 3): (7, .3), (3, 3): (12, .3)}, oh={0: (14,), 2: (14,)}, tail=.62, skip808=(19,))
    [s.hit('snare', K['rim'], b, st, .4, .25) for b in range(20, 23) for st in (6, 12)]; [s.hit('kick', K['kick'], 23, i, .7) for i in (8, 10, 12, 13, 14, 15)]; moves(s, K, (4, 24, 32), 44); B_ = s.bus; bell = s.duck(s.fx(bl, Delay(s.step * 3, .38, .28), Reverb(.7, .5, .22, .85, 1)), .25)
    mixdown(s, [s.duck(rf, .5) * 1.05, s.duck(ch, .4) * 1.0, bell * 1.25, s.duck(ld, .3), s.cut(B_['kick'] * .62 + s.fx(B_['808'], LowpassFilter(5500)) * .44, (19.5, 20), (31.75, 32)), HB(B_['snare']) * .92, s.fx(B_['snare'], HighpassFilter(350), Reverb(.6, .4, 1, 0, 1)) * .13, HB(B_['hats']) * 0.51, B_['fx'] * .45], out, -11, 1.6); return s
def beltway(out):
    """DMV street beat. 160, F sharp minor. A dark upright piano loop, short 808s, snares that keep stumbling forward."""
    s = Song(160, 44, 0.56, 0.007, 202); K = kit(1, ('sn_generic', 3), 'hat_cab', 2); drop = [*range(4, 20), *range(24, 44)]
    A = [[(0, 2, 'C#5', 1), (2, 2, 'A4', .8), (4, 2, 'F#4', .78), (6, 3, 'C#5', .98), (9, 1, 'D5', .8), (10, 3, 'C#5', .92), (13, 3, 'A4', .82)], [(0, 2, 'D5', 1), (2, 2, 'A4', .8), (4, 2, 'F#4', .78), (6, 3, 'D5', .98), (9, 1, 'E5', .82), (10, 3, 'D5', .92), (13, 3, 'A4', .82)],
         [(0, 2, 'D5', 1), (2, 2, 'B4', .8), (4, 2, 'F#4', .78), (6, 3, 'D5', .98), (9, 1, 'C#5', .8), (10, 3, 'B4', .9), (13, 3, 'D5', .92)], [(0, 2, 'C#5', 1), (2, 2, 'G#4', .8), (4, 2, 'F4', .82), (6, 3, 'C#5', 1), (9, 1, 'D5', .86), (10, 6, 'C#5', .95)]]
    Lh = [[(0, 6, 'F#2 F#3', 1), (6, 4, 'C#3', .7), (10, 6, 'F#2 A3', .85)], [(0, 6, 'D2 D3', 1), (6, 4, 'A2', .7), (10, 6, 'D2 F#3', .85)], [(0, 6, 'B1 B2', 1), (6, 4, 'F#2', .7), (10, 6, 'B1 D3', .85)], [(0, 6, 'C#2 C#3', 1), (6, 4, 'G#2', .7), (10, 6, 'C#2 F3', .9)]]
    H = [[(0, 15.5, 'F#3 C#4 A4', 1)], [(0, 15.5, 'F#3 D4 A4', 1)], [(0, 15.5, 'F#3 D4 B4', 1)], [(0, 15.5, 'F3 C#4 G#4', 1)]]; F = [[(2, 9, 'F#5', .95), (12, 4, 'A5', .95)], [(0, 13, 'A5', 1)], [(2, 9, 'B5', 1), (12, 4, 'A5', .9)], [(0, 14, 'G#5', 1.05)]]
    full = [*range(0, 20), *range(20, 44)]; pn = s.piano(s.bars_of(A, full), .95, 88) + s.piano(s.bars_of(Lh, [*range(0, 20), *range(24, 44)]), .8, 80); pn = s.fx(pn, HighpassFilter(150), Distortion(5), PeakFilter(420, -3, 1), HighShelfFilter(6000, 1.5)); pn *= 10 ** (-16 / 20) / np.sqrt((pn ** 2).mean()); pn = s.sweep(pn, [(0, 1100), (3.8, 5000), (4, 15000), (19.99, 15000), (20, 900), (23.8, 4500), (24, 15000), (44, 15000)])
    ch = s.fx(s.play('factory/Pads/Synth Choir MW O-Ah', s.bars_of(H, range(8, 44)), -25, 0, .01, 86), HighpassFilter(250), Reverb(.8, .4, .3, .8, 1)); fl = s.fx(s.play('factory/Winds/Dreamy Flute', s.bars_of(F, [*range(12, 20), *range(32, 40)]), -24, 0, 0, 88, .97, sum([[(s.at(b, 0), -1700), (s.at(b, 0) + .1, 0)] for b in (12, 16, 32, 36)], [])), Delay(s.step * 6, .3, .22), Reverb(.7, .5, .25, .8, 1))
    drums(s, drop, [(0, 3, 6, 10), (0, 3, 7, 10, 14), (0, 3, 6, 11), (0, 2, 6, 10, 13)], [30, 26, 35, 25], K, 4.2, snare=(4, 12), hats=[eights((1, .55, .8, .55, .95, .55, .8, .65)), [*eights((1, .55, .8, .55, .95, .55, .8, .65)), (5, .38), (13, .4)]], rolls={1: [(14, 2, 3, False)], 3: [(12, 2.66, 4, False), (14.66, 1.34, 4, True)]}, ghosts={0: [(7, .5), (10, .3), (15, .42)], 1: [(7, .5), (9, .32), (14, .55)], 2: [(7, .5), (10, .3), (15, .42)], 3: [(7, .5), (9, .32), (14, .6), (15, .7)]}, slides={(1, 4): (7, .3), (3, 4): (12, .4)}, oh={1: (10,), 3: (10,)}, tail=.24, skip808=(19,))
    s.pocket([*range(8, 20), *range(28, 44)], .55); s.pocket(range(20, 24), .8); [s.fill(b) for b in (7, 19, 23, 31, 43)]; moves(s, K, (4, 24), 44); B_ = s.bus
    mixdown(s, [s.ride(s.duck(s.fx(pn, Reverb(.4, .6, .12, .95, 1)), .4), .75, (0, 4), (20, 24)) * .8, s.duck(ch, .4), s.duck(fl, .2), s.cut(B_['kick'] * .64 + s.fx(B_['808'], LowpassFilter(4500)) * .44, (19.5, 20), (31.75, 32)), 1.25 * s.cut(HB(B_['snare']), (31.75, 32)) * .72, s.fx(B_['snare'], HighpassFilter(400), Reverb(.35, .5, 1, 0, 1)) * .1, HB(B_['hats']) * 0.44, HB(B_['hand']) * .46, s.fx(B_['hand'], Reverb(.4, .5, 1, 0, 1)) * .05, B_['fx'] * .32], out, -11, 1.45); return s
def greenline(out):
    """DMV underground. 150, D minor. Washed-out keys and a bell you can hum over drums that crank, with the go-go pocket up front."""
    s = Song(150, 40, 0.58, 0.008, 31); K = kit(0, ('sn_dub', 1), 'hat_hier', 0); drop = [*range(4, 20), *range(24, 40)]
    A = [[(0, 3, 'D5', 1), (3, 3, 'F5', .88), (6, 5, 'A5', 1.08), (11, 2, 'G5', .84), (13, 3, 'F5', .86)], [(0, 3, 'E5', .98), (3, 3, 'G5', .88), (6, 7, 'C6', 1.1), (13, 3, 'G5', .84)], [(0, 3, 'A5', 1), (3, 3, 'F5', .86), (6, 5, 'D5', .92), (11, 2, 'E5', .82), (13, 3, 'F5', .9)], [(0, 6, 'E5', 1), (6, 7, 'C5', .9), (13, 3, 'C5', .8)]]
    C = [[(0, 6, 'Bb3 D4 F4 A4', 1), (6, 4, 'Bb3 D4 F4 A4', .8), (11, 4.6, 'Bb3 D4 F4 A4', .88)], [(0, 6, 'C4 E4 G4 Bb4', 1), (6, 4, 'C4 E4 G4 Bb4', .8), (11, 4.6, 'C4 E4 G4', .88)], [(0, 6, 'A3 D4 F4 C5', 1), (6, 4, 'A3 D4 F4 C5', .8), (11, 4.6, 'A3 D4 F4', .88)], [(0, 6, 'A3 C4 E4 G4', 1), (6, 4, 'A3 C4 E4 G4', .8), (11, 4.6, 'A3 C4 E4 G4', .9)]]
    V = [[(0, 11, 'F5', 1), (12, 4, 'A5', .95)], [(0, 14, 'G5', 1)], [(0, 7, 'F5', .95), (8, 7, 'D5', .9)], [(0, 14, 'E5', 1)]]
    ks = s.play('factory/Keys/DX EP', s.bars_of(C, range(0, 40)), -16, 0, .011, 90, .92, (), .008); ks = s.fx(ks, HighpassFilter(170), Chorus(.7, .3), Distortion(4), LowpassFilter(7500)); ks *= 10 ** (-17 / 20) / np.sqrt((ks ** 2).mean()); ks = s.sweep(ks, [(0, 1200), (3.8, 4500), (4, 9000), (19.99, 9000), (20, 1000), (23.8, 5000), (24, 9000), (40, 9000)]); ks = s.stop(ks, 20, 1)
    mb = [*range(0, 20), *range(22, 40)]; bl = s.play('factory/Plucks/Belle', s.bars_of(A, mb), -16, 0, 0, 98, .95, (), .008) + s.play('factory/Plucks/Lo-Fi Pluck', s.bars_of(A, mb), -20, 0, 0, 96, .9, (), .008); vx = s.fx(s.play('factory/Leads/Vocal Lead', s.bars_of(V, [*range(12, 20), *range(32, 40)]), -26, -12, 0, 84, .97, sum([[(s.at(b, 0), -2700), (s.at(b, 0) + .11, 0)] for b in range(12, 40, 2)], [])), HighpassFilter(250), Delay(s.step * 6, .35, .25), Reverb(.8, .5, .35, .8, 1))
    drums(s, drop, [(0, 3, 6, 10), (0, 3, 8, 11, 14), (0, 3, 6, 10), (0, 6, 9, 11, 14)], [34, 36, 26, 33], K, 3.8, snare=(4, 12), hats=[eights((1, .6, .8, .6, .95, .6, .8, .65))], rolls={0: [(10, 2, 3, False)], 1: [(6, 2, 3, False)], 3: [(14, 2, 6, True)]}, ghosts={0: [(7, .45), (15, .5)], 1: [(7, .45), (10, .35), (15, .55)], 2: [(7, .45), (15, .5)], 3: [(7, .45), (10, .4), (14, .5), (15, .62)]}, slides={(1, 4): (5, .3), (3, 4): (5, .35)}, oh={0: (6,), 2: (6,)}, tail=.3, skip808=(19,))
    s.pocket([*range(4, 20), *range(24, 40)], .8); s.pocket(range(20, 24), 1.0, True); [s.fill(b) for b in (3, 11, 23, 31, 39)]; moves(s, K, (4, 24), 40); B_ = s.bus
    mixdown(s, [s.ride(s.duck(ks, .45), .8, (0, 4), (20, 24)) * .68, s.ride(s.duck(s.fx(HB(bl), Delay(s.step * 3, .35, .22), Reverb(.6, .5, .2, .9, 1)), .3), .8, (0, 4), (20, 24)) * .72, s.duck(vx, .25), s.cut(B_['kick'] * .6 + s.fx(B_['808'], LowpassFilter(4500)) * .42, (19.5, 20), (31.75, 32)), 1.25 * s.cut(HB(B_['snare']), (31.75, 32)) * .68, s.fx(B_['snare'], HighpassFilter(400), Reverb(.4, .5, 1, 0, 1)) * .1, HB(B_['hats']) * 0.41, HB(B_['hand']) * .52, s.fx(B_['hand'], Reverb(.45, .5, 1, 0, 1)) * .06, B_['fx'] * .3], out, -11, 1.4); return s
def georgia(out):
    """Go-go pocket for the menu. 98, A minor. Piano and electric keys, congas and bell doing the talking."""
    s = Song(98, 24, 0.61, 0.016, 77); K = kit(-1, ('sn_dolf', 0), 'hat_cab', 1); drop = [*range(2, 12), *range(14, 24)]
    E = [[(0, 6.6, 'F3 A3 C4 E4', 1), (7, 2.6, 'F3 A3 C4 E4', .78), (10, 5.6, 'F3 A3 C4 G4', .88)], [(0, 6.6, 'E3 G3 B3 D4', 1), (7, 2.6, 'E3 G3 B3 D4', .78), (10, 5.6, 'E3 G3 B3 D4', .86)], [(0, 6.6, 'A3 C4 E4 G4', 1), (7, 2.6, 'A3 C4 E4 G4', .78), (10, 5.6, 'A3 C4 E4 G4', .86)], [(0, 6.6, 'D3 A3 C4 E4', 1), (7, 2.6, 'D3 F3 A3 C4', .78), (10, 5.6, 'D3 F3 A3 C4', .9)]]
    M = [[(3, 1, 'E5', .8), (4, 2, 'G5', .92), (6, 5, 'A5', 1.05), (14, 2, 'E5', .78)], [(0, 3, 'D5', .92), (3, 3, 'E5', .84), (6, 8, 'G5', 1)], [(2, 2, 'B5', 1.05), (4, 2, 'A5', .84), (6, 4, 'G5', .92), (11, 5, 'E5', .88)], [(0, 3, 'F5', .92), (3, 3, 'E5', .82), (6, 4, 'C5', .85), (11, 2, 'D5', .8), (13, 3, 'E5', .9)]]; W = [[(0, 13, 'C6', .9)], [(0, 13, 'B5', .95)], [(0, 6, 'C6', .9), (6, 8, 'E6', 1)], [(0, 8, 'D6', 1), (8, 6, 'C6', .88)]]
    ep = s.fx(s.play('factory/Keys/DX EP', s.bars_of(E, range(0, 24)), -18, 0, .016, 80, .95, (), .009), HighpassFilter(150), Chorus(.6, .2), LowpassFilter(8000)); pn = s.piano(s.bars_of(M, [*range(0, 12), *range(12, 24)]), .8, 76); pn = s.fx(pn, HighpassFilter(220), Compressor(-22, 3, 8, 120), HighShelfFilter(5000, 1.5), Delay(s.step * 3, .25, .15), Reverb(.6, .5, .2, .9, 1)); pn *= 10 ** (-20 / 20) / np.sqrt((pn ** 2).mean()); fl = s.fx(s.play('factory/Winds/Dreamy Flute', s.bars_of(W, range(16, 24)), -27, 0, 0, 82, .97, sum([[(s.at(b, 0), -1800), (s.at(b, 0) + .12, 0)] for b in range(16, 24, 2)], [])), Reverb(.8, .5, .35, .8, 1))
    drums(s, drop, [(0, 7, 10), (0, 3, 10, 14), (0, 7, 10), (0, 6, 10, 11)], [29, 28, 33, 26], K, 2.4, snare=(4, 12), hats=[eights((1, .5, .8, .55, .92, .5, .8, .6))], ghosts={0: [(7, .3), (15, .28)], 1: [(9, .25), (15, .35)], 2: [(7, .3)], 3: [(9, .25), (14, .32), (15, .42)]}, oh={1: (14,)}, tail=.42)
    s.pocket(range(0, 24), 1.0, True); [s.fill(b) for b in (1, 11, 23)]; hiss = smp('vinyl_hiss', 0, fade=1.0); [s.put('hiss', hiss, i * 7.0, .5) for i in range(int(s.n / SR / 7))]; B_ = s.bus
    mixdown(s, [s.duck(ep, .3) * .72, s.duck(pn, .15) * 1.0, fl * .8, B_['kick'] * .5 + B_['808'] * .36, HB(B_['snare']) * .62, s.fx(B_['snare'], HighpassFilter(350), Reverb(.5, .4, 1, 0, 1)) * .09, HB(B_['hats']) * 0.34, HB(B_['hand']) * .62, s.fx(B_['hand'], Reverb(.5, .5, 1, 0, 1)) * .07, B_['hiss'] * .012], out, -12.5, 1.15); return s

TRACKS = {'beltway': beltway, 'greenline': greenline, 'redcrown': redcrown, 'roof14': roof14, 'georgia': georgia}
if __name__ == '__main__':
    os.makedirs(sys.argv[1], exist_ok=True)
    for k in sys.argv[2:] or TRACKS: s = TRACKS[k](f'{sys.argv[1]}/{k}.mp3'); print(json.dumps({'track': k, 'loop': round(s.n / SR, 6)}), flush=True)
