"""Produces the soundtrack the way its genres are made: flip a recorded sample, put hard drums and 808s on it, clip it.
Samples are CC0 recordings from freesound.org (ids below and in CREDITS.md), saved as <id>.mp3 in one folder.
  pip install numpy scipy pedalboard mido vita        (Vital makes the rage lead, Surge XT the bells and organ)
  SURGE_VST3=... SURGE_DATA=... DIG=<freesound folder> DRUMS=<Sonic Pi CC0 samples> python3 scripts/music/make_beats.py <out dir> [track ...]
Files hold PAD seconds of wrapped audio, the loop, then PAD seconds more, so a player can loop on exact points."""
import sys, os, json, subprocess, tempfile, wave
import numpy as np, vita
from scipy.signal import butter, sosfilt
from pedalboard import Pedalboard, Compressor, Distortion, Reverb, Delay, HighpassFilter, LowpassFilter, LadderFilter, PeakFilter, HighShelfFilter, LowShelfFilter, Chorus, Bitcrush, Phaser
from pedalboard.io import AudioFile
from surge import Surge, SR
PAD = 0.25; DIG = os.environ['DIG']; DRUMS = os.environ['DRUMS']; SY = Surge()
LOOP1, LOOP2 = 859526, 705498  # drum loops programmed by other producers, layered over ours for their feel
PIANO, GUITAR, EMO, BELLS, CHOIR, SINGER, HUM = 574346, 845263, 826335, 859529, 577828, 816250, 685680
KICK, KICK808, SNARE, SNARE2, CLAP, CLAP2, TRI, RIDE, OPEN, GUN, SIREN, GLASS, CHURCH = 501553, 437273, 517297, 582403, 338905, 239906, 349503, 46446, 731551, 442847, 361491, 221528, 29671
def n_(t): return int(round(t * SR))
HATS = .62
def filt(x, k, f, o=2): return sosfilt(butter(o, np.asarray(f) / (SR / 2), k, output='sos'), x, axis=-1)
def rms(x): return np.sqrt((x ** 2).mean())
def clip(x, g=1.0): return np.tanh(x * g) / np.tanh(g)
def fxb(x, *c): return Pedalboard(list(c))(np.asarray(x, np.float32), SR).astype(float)
def load(s): 
    with AudioFile(f'{DRUMS}/{s}.flac' if isinstance(s, str) else f'{DIG}/{s}.mp3') as f: x = f.read(f.frames); r = f.samplerate
    x = np.vstack([x[0], x[-1]]).astype(float); return speed(x, r / SR) if r != SR else x
def speed(x, k): t = np.arange(int(x.shape[1] / k)) * k; i = np.arange(x.shape[1]); return np.vstack([np.interp(t, i, c) for c in x])
def shot(s, pitch=0, cut=None, at=0.06):
    x = load(s); on = max(0, int(np.argmax(np.abs(x).max(0) > at * np.abs(x).max())) - 30); x = speed(x[:, on:], 2 ** (pitch / 12))
    if cut: x = x[:, :n_(cut)].copy()
    q = min(n_(0.005) if not cut else int(x.shape[1] * .35), x.shape[1]); x[:, -q:] *= np.linspace(1, 0, q) ** 1.5; return x / np.abs(x).max()
def layer(*p):
    y = np.zeros((2, max(x.shape[1] + n_(d) for x, g, d in p)))
    for x, g, d in p: y[:, n_(d):n_(d) + x.shape[1]] += x * g
    return y / np.abs(y).max()
def bass(m, dur, slide=None, long=.7, grit=5.0):
    """Three 808s at once: a clean sub, a long clipped one and a short hard one for the knock."""
    n = n_(dur + .03); t = np.arange(n) / SR; f = np.full(n, 440 * 2 ** ((m - 69) / 12))
    if slide: a = int(n * slide[1]); g = np.clip((np.arange(n) - a) / n_(.09), 0, 1); f *= 2 ** (slide[0] * g * g * (3 - 2 * g) / 12)
    p = 2 * np.pi * np.cumsum(f * (1 + 2.6 * np.exp(-t / .008))) / SR; s = np.sin(p); a = s * np.exp(-t / (long * 1.3)); b = clip(s * np.exp(-t / long) + .25 * s * s, grit); c = clip(np.sin(p) + .5 * np.sin(2 * p), 9) * np.exp(-t / .07)
    y = .62 * a + .46 * filt(filt(b, 'low', 2600), 'high', 55) + .22 * filt(c, 'low', 4200); q = min(n_(.03), n); y[-q:] *= np.linspace(1, 0, q); y[:30] *= np.linspace(0, 1, 30); return np.vstack([y, y])

class Song:
    def __init__(s, bpm, bars, seed, swing=.52): s.bpm = bpm; s.step = 15 / bpm; s.bar = 16 * s.step; s.bars = bars; s.n = n_(bars * s.bar); s.r = np.random.default_rng(seed); s.sw = swing; s.bus = {}; s.kick = []
    def at(s, b, st): k = int(np.floor(st)); return (b * 16 + st + ((s.sw - .5) * 2 if k % 2 and st == k else 0)) * s.step
    def put(s, bus, x, t, g=1.0, pan=0.0):
        b = s.bus.setdefault(bus, np.zeros((2, s.n))); x = np.asarray(x) * g * np.array([[min(1, 1 - pan)], [min(1, 1 + pan)]]); i = n_(t) % s.n
        while x.shape[1]: k = min(x.shape[1], s.n - i); b[:, i:i + k] += x[:, :k]; x = x[:, k:]; i = 0
    def hit(s, bus, x, b, st, g=1.0, pan=0.0, late=0.0): s.put(bus, x, s.at(b, st) + late + s.r.normal(0, .0025), g * (1 + s.r.normal(0, .07)), pan)
    def flip(s, src, bpm, bars, level, start=0, off=.027, lock=None):
        """A recorded loop at this song's tempo. Varispeed like a turntable; lock keeps it at a set pitch in semitones instead. Returns audio for `bars` bars, and the pitch shift."""
        k = s.bpm / bpm; x = load(src); a = n_(off + start * 240 / bpm); n = int(round(bars * 240 / bpm * SR)); x = x[:, max(0, a):a + n + n_(.4)]; semis = 12 * np.log2(k)
        if lock is None: x = speed(x, k)
        else: from pedalboard import time_stretch; x = np.asarray(time_stretch(x.astype(np.float32), SR, k, lock), float); semis = lock
        m = n_(bars * s.bar); y = np.zeros((2, m)); c = x[:, :m]; y[:, :c.shape[1]] = c; t = x[:, m:m + n_(.25)]; t = t * np.linspace(1, 0, t.shape[1]) if t.shape[1] else t; y[:, :t.shape[1]] += t; q = n_(.004); y[:, :q] *= np.linspace(0, 1, q); return y * 10 ** (level / 20) / rms(y), semis
    def lay(s, loop, spans, bars, chops=None):
        """Place a loop over bar spans. chops maps a bar to slices (from step, to step, source step, reverse) the way a sampler is played."""
        y = np.zeros((2, s.n)); L = loop.shape[1] // bars
        for a, b in spans:
            for k in range(a, b): i = n_(k * s.bar); j = ((k - a) % bars) * L; w = min(L, s.n - i); y[:, i:i + w] += loop[:, j:j + w]
        for bar, sl in (chops or {}).items():
            src = ((bar) % bars) * L
            for a, b, f, rev in sl:
                i, w = n_(s.at(bar, 0) + a * s.step), n_((b - a) * s.step); j = src + n_(f * s.step); w = min(w, s.n - i); g = np.take(loop, np.arange(j, j + w) % loop.shape[1], 1).copy(); g = g[:, ::-1].copy() if rev else g; q = min(n_(.004), w // 2); g[:, :q] *= np.linspace(0, 1, q); g[:, -q:] *= np.linspace(1, 0, q); y[:, i:i + w] = g
        return y
    def synth(s, patch, notes, level, bends=()):
        end = s.n / SR; SY.load(patch); x = SY.play([(max(0, s.at(b, st) + s.r.normal(0, .004)), ln * s.step, m, int(np.clip(v + s.r.normal(0, 6), 20, 127))) for b, st, ln, m, v in notes], end + 4, bends); y = x[:, :s.n].astype(float).copy(); t = x[:, s.n:]; y[:, :t.shape[1]] += t; return y * 10 ** (level / 20) / (rms(y[:, np.abs(y).max(0) > .02 * np.abs(y).max()]) + 1e-9)
    def fx(s, x, *c): p = min(s.n, n_(5)); return fxb(np.concatenate([x[:, -p:], x], 1), *c)[:, p:]
    def env(s, x, pts, res=None):
        """Volume rides, or a filter sweep when res is given. pts: (bar, value)."""
        b, v = [p[0] for p in pts], [p[1] for p in pts]
        if res is None: g = np.interp(np.arange(0, s.n, 64) / SR / s.bar, b, v); return x * np.interp(np.arange(s.n), np.arange(0, s.n, 64), g)
        f = LadderFilter(mode=LadderFilter.Mode.LPF24, cutoff_hz=v[0], resonance=res); out = np.zeros_like(x); f.process(x[:, -SR:].astype(np.float32), SR, reset=True)
        for i in range(0, s.n, 512): f.cutoff_hz = float(np.exp(np.interp(i / SR / s.bar, b, np.log(v)))); out[:, i:i + 512] = f.process(x[:, i:i + 512].astype(np.float32), SR, reset=False)
        return out
    def feel(s, src, bpm, bars, spans, hp=2600):
        """The top end of somebody else's drum loop under our own kit, the way producers layer loops."""
        x = load(src); k = s.bpm / bpm; from pedalboard import time_stretch; a = n_(.03); x = np.asarray(time_stretch(x[:, a:a + n_(bars * 240 / bpm)].astype(np.float32), SR, k, 0), float); m = n_(bars * s.bar); y = np.zeros((2, m)); w = min(m, x.shape[1]); y[:, :w] = x[:, :w]; y = filt(y, 'high', hp, 4)
        return s.lay(y / np.percentile(np.abs(y), 99.9), spans, bars)
    def sing(s, notes, at=(1.55, 5.4), sub=0):
        """A held note from the singer, spread across the keys and played as chords and stabs."""
        v = load(SINGER)[:, n_(at[0]):n_(at[1])]; v = fxb(v, HighpassFilter(180), Compressor(-26, 4, 3, 80)); v /= np.abs(v).max(); y = np.zeros((2, s.n))
        for b, st, ln, m, g in notes:
            x = speed(v[:, n_(s.r.uniform(0, .5)):], 2 ** ((m - 60 + s.r.normal(0, .05)) / 12)); w = min(n_(ln * s.step), x.shape[1]); x = x[:, :w].copy(); q = min(n_(.03), w // 3); x[:, -q:] *= np.linspace(1, 0, q); x[:, :n_(.006)] *= np.linspace(0, 1, n_(.006)); i = n_(max(0, s.at(b, st) + s.r.normal(0, .004))); w = min(w, s.n - i); p = s.r.uniform(-.35, .35); y[:, i:i + w] += x[:, :w] * g * np.array([[1 - max(0, p)], [1 + min(0, p)]])
        return y
    def lift(s, x, g, *spans):
        """Filtered sections come up on the fader so the drop is a hit, not a jump in volume."""
        k = np.ones(s.n)
        for a, b in spans: k[n_(a * s.bar):n_(b * s.bar)] = g
        w = n_(.01); return x * np.convolve(np.pad(k, w, mode='wrap'), np.ones(w) / w, 'same')[w:-w]
    def mute(s, x, *spans):
        g = np.ones(s.n); q = n_(.005)
        for a, b in spans: i, j = n_(a * s.bar), n_(b * s.bar); g[i:j] = 0; h = g[max(0, i - q):i]; h[:] = np.linspace(1, 0, len(h)); h = g[j:j + q]; h[:] = np.linspace(0, 1, len(h))
        return x * g
    def duck(s, x, a, t=.09):
        g = np.ones(s.n); e = 1 - a * np.exp(-np.arange(n_(.35)) / (t * SR))
        for k in s.kick: i = np.arange(k, k + len(e)) % s.n; g[i] = np.minimum(g[i], e)
        return x * g
    def stop(s, x, bar, beats=2):
        j = n_(bar * s.bar); m = n_(beats * 4 * s.step); u = np.linspace(0, 1, m); p = (u - u * u / 2) * m; c = x[:, j - m:j].copy(); x[:, j - m:j] = np.vstack([np.interp(p, np.arange(m), k) for k in c]) * (1 - u ** 5); return x
    def wobble(s, x, steps=3, fb=.55, depth=.0022, rate=.55):
        """Tape echo whose pitch drifts, each repeat darker than the last."""
        d = n_(steps * s.step); out = np.zeros_like(x); e = x; i = np.arange(s.n); lfo = depth * SR * np.sin(2 * np.pi * np.round(rate * s.n / SR) * i / s.n)
        for k in range(1, 6): e = filt(filt(e, 'low', 3200), 'high', 300) * fb; q = i - d + lfo * (1 if k % 2 else -1); e = np.vstack([np.interp(q % s.n, i, c, period=s.n) for c in (e if k % 2 else e[::-1])]); out += e
        return out
    def drums(s, bars, K, kicks, notes, clap=(8,), snare=(), hats=None, roll=None, tri=(), opens=(), slide={}, long=.7, sub=True, tg=.8):
        """kicks: step lists by bar. notes(bar, step) gives the 808's pitch, or None to rest."""
        for q, b in enumerate(bars):
            ks = kicks[b % len(kicks)]
            for i, st in enumerate(ks):
                s.hit('kick', K['kick'], b, st, .95 if st % 4 == 0 else .82); s.kick.append(n_(s.at(b, st))); m = notes(b, st) if sub else None; nx = (list(ks) + [16])[i + 1]
                if m is not None: s.put('808', bass(m, min(nx - st, 9) * s.step * .98, slide.get((b % 4, i)), long), s.at(b, st), .95)
            for st in clap: s.hit('clap', K['clap'], b, st, 1, 0, .006)
            for st, g in (snare[b % len(snare)] if snare else ()): s.hit('clap', K['snare'], b, st, g, 0, .002)
            for st in (hats if hats is not None else range(0, 16, 2)): s.hit('hats', K['hat'], b, st, (.8 if st % 4 == 0 else .55) * s.r.uniform(.8, 1.1), s.r.uniform(-.25, .25), s.r.uniform(-.002, .006))
            for a, n, k in (roll or {}).get(b % 4, ()): [s.hit('hats', speed(K['hat'], 1 - .3 * i / k), b, a + n * i / k, .3 + .4 * i / k, .3 - .6 * i / k) for i in range(k)]
            for st in tri: s.hit('tri', K['tri'], b, st, tg, .12)
            for st in opens: s.hit('hats', K['open'], b, st, .6, -.15)
    def full(s, bars, K, notes, tri=(0, 4, 8, 12)):
        """The full-time section: kick on every beat, claps on two and four."""
        s.drums(bars, K, [(0, 4, 8, 12), (0, 4, 8, 11, 14)], notes, (4, 12), [[(7, .5), (15, .55)], [(7, .5), (14, .5), (15, .7)]], range(0, 16, 2), {3: [(12, 4, 8)]}, tri, long=.22)
    def rollin(s, K, bar): [s.hit('clap', K['snare'], bar, st, .25 + .05 * i) for i, st in enumerate((0, 4, 6, 8, 10, 11, 12, 13, 14, 14.5, 15, 15.5))]

def kit(**o):
    k = dict(kick=layer((shot(KICK, 0), 1, 0), (shot(KICK808, 3, .22), .8, 0)), clap=layer((shot(CLAP, 0, .32), 1, 0), (shot(CLAP2, 1, .25), .7, .004), (shot(SNARE2, 2, .2), .5, 0)), snare=shot(SNARE, 0), hat=filt(layer((shot('hat_snap', 1, .07), 1, 0), (shot('hat_zild', 3, .05), .6, 0)), 'high', 3000), open=shot(OPEN, 2, .32), tri=layer((shot(TRI, 0, 1.3), 1, 0), (shot(RIDE, 5, .7), .45, 0), (shot('elec_ping', 12, .12), .25, 0)), crash=shot('drum_splash_hard', -1, 2.2), gun=shot(GUN, 0, 1.1), siren=shot(SIREN, -2, 4.0), glass=shot(GLASS, 1, 1.4)); k.update(o); k['snare'] = clip(k['snare'], 2); k['clap'] = clip(k['clap'], 2.2); k['kick'] = filt(clip(k['kick'], 2), 'high', 85); return k  # the 808 owns the bottom

def master(s, parts, out, push, lufs=-9.5):
    m = sum(parts); p = n_(3); m = np.concatenate([m[:, -p:], m], 1); lo = filt(m.mean(0), 'low', 140); m = m - filt(m, 'low', 140) + lo; m = fxb(m / np.percentile(np.abs(m), 99.8), HighpassFilter(28), PeakFilter(300, -1.5, .8), HighShelfFilter(6500, 2.5)); m = clip(m / np.percentile(np.abs(m), 99.8) * .9, push)[:, p:]
    q = n_(PAD); wav = tempfile.mktemp('.wav')
    def save(z):
        z = np.concatenate([z[:, -q:], z, z[:, :q]], 1)
        with wave.open(wav, 'wb') as w: w.setnchannels(2); w.setsampwidth(2); w.setframerate(SR); w.writeframes((np.clip(z, -1, 1).T * 32767).astype('<i2').tobytes())
    save(m * .9); r = subprocess.run(['ffmpeg', '-hide_banner', '-i', wav, '-af', 'ebur128', '-f', 'null', '-'], capture_output=True, text=True).stderr; now = float(r.rsplit('I:', 1)[1].split('LUFS')[0]); m = m * .9 * min(10 ** ((lufs - now) / 20), .93 / .9 / np.abs(m).max()); save(m); subprocess.run(['ffmpeg', '-y', '-loglevel', 'error', '-i', wav, *([] if out.endswith('.wav') else ['-c:a', 'libmp3lame', '-b:a', '160k']), out], check=True); os.remove(wav); return now

# ---------------------------------------------------------------- DMV
def construction(out):
    """DMV crank, 148, C minor. Somebody's dark piano and the triangle ride. Half the drop is drums alone, and the back half jumps up three semitones."""
    s = Song(148, 48, 1); K = kit(); pn, _ = s.flip(PIANO, 148, 16, -17); hi, _ = s.flip(PIANO, 148, 16, -17, 0, .027, 3); up = lambda b: 3 if b >= 28 else 0; L = lambda b, st: ((36, 29)[b % 2] if st < 14 else (34, 31)[b % 2]) + up(b)
    y = s.lay(pn, [(0, 28)], 16, {11: [(8, 12, 0, 0), (12, 14, 0, 0), (14, 15, 0, 0), (15, 16, 0, 0)], 23: [(0, 4, 0, 0), (4, 8, 0, 0), (8, 10, 0, 0), (10, 12, 0, 0), (12, 13, 0, 0), (13, 14, 0, 0), (14, 15, 0, 0)]}); z = s.lay(hi, [(28, 48)], 16, {b: [(0, 3, 0, 0), (3, 6, 0, 0), (6, 8, 0, 0), (8, 11, 8, 0), (11, 14, 8, 0), (14, 16, 8, 0)] for b in range(32, 48, 2)}); y = y + z
    y = s.fx(y, HighpassFilter(170), Distortion(7), PeakFilter(1800, 2.5, .8), LowpassFilter(9500)); y *= 10 ** (-16 / 20) / rms(y); y = s.stop(s.env(y, [(0, 900), (3.5, 1800), (4, 15000), (15.99, 15000), (16, 420), (19.5, 1500), (20, 15000), (27.9, 15000), (28, 700), (31.5, 5000), (32, 15000), (47.99, 15000)], .1), 28); y = s.lift(y, 2.0, (0, 4), (28, 32))
    vx = s.sing([(b, st, ln, m + up(b), g) for b in (*range(8, 16, 4), *range(20, 28, 4), *range(32, 48, 4)) for st, ln, m, g in ((0, 5, 67, .5), (6, 2, 67, .4), (8, 7, 72, .5), (26, 2, 74, .35), (28, 4, 75, .45))])
    kk = [(0, 6, 14), (3, 6, 10), (0, 6, 14), (2, 6, 10, 13)]; sn = [[], [(4, .35), (14, .5)], [], [(4, .35), (13, .45), (14, .55), (15, .7)]]; sl = {(1, 2): (12, .45), (3, 3): (-5, .3)}
    for a, b in ((4, 12), (16, 24), (32, 40), (44, 48)): s.drums(range(a, b), K, kk, L, (8,), sn, None, {1: [(10, 2, 3)], 3: [(14, 2, 4)]}, (0, 8), slide=sl, long=.5)
    s.full(range(12, 16), K, L); s.full(range(24, 28), K, L); s.full(range(40, 44), K, L); [s.hit('tri', K['tri'], b, st, .7, .12) for b in (*range(0, 4), *range(28, 32)) for st in (0, 8)]; s.rollin(K, 31); hp = s.feel(LOOP1, 150, 16, [(8, 16), (20, 28), (36, 48)])
    [s.put('fx', K['gun'], s.at(b, 8), .55, -.2) for b in (3, 15, 27, 39)]; [s.put('fx', K['siren'], s.at(b, 0), .13, .4) for b in (12, 40)]; [s.put('fx', K['crash'], s.at(b, 0), .35) for b in (4, 16, 32, 44)]; B = s.bus; cut = ((11.75, 12), (15.75, 16), (39.75, 40)); d = clip(s.mute(B['kick'], *cut) * .9 + s.mute(B['clap'], *cut) * .85, 1.3)
    return s, master(s, [s.duck(y, .4) * 1.1, s.fx(y, HighpassFilter(500), Reverb(.6, .5, 1, 0, 1)) * .1, s.fx(s.duck(vx, .3), HighpassFilter(350), Reverb(.6, .45, .35, .8, 1)) * .34, s.mute(B['808'], *cut) * .68, d * .84, s.fx(B['clap'], HighpassFilter(500), Reverb(.25, .6, 1, 0, 1)) * .07, s.mute(B['hats'], *cut) * HATS, hp * .1, B['tri'] * .38, B['fx'] * .5], out, 2.5)
def sundown(out):
    """DMV crank, 148. A Jazzmaster loop sped up until it sounds like a memory, hard drums underneath."""
    s = Song(148, 48, 2, .53); K = kit(clap=layer((shot(CLAP2, 0, .3), 1, 0), (shot(SNARE2, 0, .25), .8, 0))); g, up = s.flip(GUITAR, 140, 16, -17); R = (28 + up, 35 + up, 32 + up, 25 + up); L = lambda b, st: R[(b % 2) * 2 + (st >= 8)]
    y = s.lay(g, [(0, 32), (32, 48)], 16, {7: [(12, 14, 0, 0), (14, 16, 0, 0)], 15: [(0, 8, 0, 1), (8, 12, 0, 0), (12, 16, 0, 0)], 27: [(8, 10, 0, 0), (10, 12, 0, 0), (12, 13, 0, 0), (13, 14, 0, 0), (14, 15, 0, 0), (15, 16, 0, 0)], 39: [(8, 16, 0, 1)]}); y = s.fx(y, HighpassFilter(180), Compressor(-24, 4, 4, 90), Distortion(5), Chorus(.7, .25), HighShelfFilter(4500, 3)); y *= 10 ** (-16 / 20) / rms(y); y = s.stop(s.env(y, [(0, 1100), (3.6, 2600), (4, 16000), (27.9, 16000), (28, 900), (31.6, 6000), (32, 16000), (47.99, 16000)], .08), 32, 1); y = s.lift(y, 2.0, (0, 4), (28, 32))
    vo = np.zeros((2, s.n)); v = load(SINGER); v = speed(v[:, n_(.1):n_(7.5)], 2 ** ((-4 + up + 12) / 12) / 1.0); v = fxb(v / np.abs(v).max(), HighpassFilter(300), Bitcrush(12), LowpassFilter(6000)); s.put('vox', v[:, :n_(s.bar * 1.5)], s.at(3, 8), .5, -.2)
    for b in (15, 31, 39): s.put('vox', v[:, :n_(s.bar)], s.at(b, 0), .5, .25)
    kk = [(0, 6, 12), (4, 10, 14), (0, 6, 12), (3, 6, 12, 14)]; sn = [[(12, .4)], [(7, .35), (15, .5)], [(12, .4)], [(13, .4), (14, .5), (15, .65)]]; hp = s.feel(LOOP1, 150, 16, [(8, 16), (20, 28), (32, 48)])
    vx = s.sing([(b, st, ln, m + up, g) for b in (*range(8, 16, 4), *range(32, 48, 4)) for st, ln, m, g in ((0, 6, 63, .45), (8, 3, 66, .4), (12, 4, 68, .45), (32, 6, 63, .45), (40, 7, 61, .4))]); y = s.env(y, [(0, 1), (15.99, 1), (16, .32), (17.9, .32), (18, 1), (48, 1)])
    for a, b in ((4, 16), (20, 28), (32, 40), (44, 48)): s.drums(range(a, b), K, kk, L, (4, 12) if a in (20,) else (8,), sn, None, {1: [(6, 2, 3)], 3: [(14, 2, 6)]}, (0,) if a == 4 else (0, 8), (10,) if a > 4 else (), long=.45, slide={(3, 5): (7, .4)})
    s.full(range(16, 20), K, L, (0, 8)); s.full(range(40, 44), K, L, (0, 8)); [s.hit('tri', K['tri'], b, 0, .6, .12) for b in (*range(0, 4), *range(28, 32))]; s.rollin(K, 31); [s.put('fx', K['crash'], s.at(b, 0), .35) for b in (4, 16, 32)]; [s.put('fx', K['gun'], s.at(b, 12), .4) for b in (3, 19)]; B = s.bus; cut = ((15.75, 16), (27.5, 28), (39.75, 40)); d = clip(s.mute(B['kick'], *cut) * .85 + s.mute(B['clap'], *cut) * .8, 1.3)
    return s, master(s, [s.duck(y, .4) * 1.15, s.wobble(y) * .16, s.fx(s.duck(vx, .3), HighpassFilter(350), Reverb(.7, .45, .4, .8, 1)) * .3, hp * .1, s.fx(B['vox'], Reverb(.8, .4, .5, .7, 1)) * .4, s.mute(B['808'], *cut) * .68, d * .84, s.fx(B['clap'], HighpassFilter(500), Reverb(.3, .6, 1, 0, 1)) * .07, s.mute(B['hats'], *cut) * HATS, B['tri'] * .36, B['fx'] * .5], out, 2.4)
def halo(out):
    """DMV ambient crank for the menu, 144, C minor. A singer turned into a cloud, her own line floating over it, the ride keeping time."""
    s = Song(144, 32, 3, .54); K = kit(); c, _ = s.flip(CHOIR, 144, 8, -17, 0, .28); R = (39, 32, 36, 36); L = lambda b, st: R[b % 4]
    y = s.lay(c, [(0, 32)], 8, {15: [(8, 16, 0, 1)], 23: [(12, 14, 0, 0), (14, 16, 0, 0)]}); y = s.fx(y, HighpassFilter(200), Phaser(.25, .4, 900, .2, .3), HighShelfFilter(5000, 3)); y *= 10 ** (-16.5 / 20) / rms(y); y = s.env(y, [(0, 2500), (4, 14000), (19.9, 14000), (20, 1500), (23.8, 9000), (24, 14000), (31, 14000), (31.99, 2500)], .05); y = s.lift(y, 1.5, (0, 4), (20, 24))
    v = load(SINGER)[:, n_(.1):n_(8.2)]; v = fxb(v / np.abs(v).max(), HighpassFilter(220), Compressor(-20, 3, 5, 100)); hi = speed(v, 2.0 ** (12 / 12))
    [s.put('vox', v, s.at(b, 0), .5) for b in (2, 18)]; [s.put('vox', hi, s.at(b, 0), .34, p) for b, p in ((10, -.3), (14, .3), (26, -.3), (30, .3))]
    kk = [(0, 10), (0, 6, 14), (0, 10), (0, 3, 11)]; s.drums(range(4, 20), K, kk, L, (8,), [[(15, .3)], [(14, .3)]], None, {1: [(14, 2, 3)]}, (0, 8), long=.6); s.drums(range(24, 32), K, kk, L, (8,), [[(15, .3)], [(14, .3)]], None, {1: [(14, 2, 3)], 3: [(12, 2, 4)]}, (0, 8), (6,), long=.6); [s.hit('tri', K['tri'], b, 0, .5, .12) for b in (*range(0, 4), *range(20, 24))]; B = s.bus; h = np.resize(load('vinyl_hiss')[0], s.n)
    return s, master(s, [s.duck(y, .3) * 1.2, s.fx(y, Reverb(.85, .4, 1, 0, 1)) * .16, s.duck(s.fx(B['vox'], Reverb(.75, .5, .4, .7, 1)), .15) * .62, s.wobble(B['vox']) * .2, B['808'] * .46, clip(B['kick'] * .7 + B['clap'] * .55, 1.1) * .7, s.fx(B['clap'], HighpassFilter(400), Reverb(.5, .5, 1, 0, 1)) * .07, B['hats'] * .42, B['tri'] * .27, np.vstack([h, h]) * .02], out, 1.2, -12)

def frontstreet(out):
    """DMV crank, 146, C minor. One held note from a singer, sped up and played as chords, chopped like an old soul record. Ride on top, kick underneath."""
    s = Song(146, 48, 6, .53); K = kit(clap=layer((shot(CLAP, 1, .3), 1, 0), (shot(CLAP2, 0, .25), .8, .003), (shot(SNARE, 0, .2), .4, 0))); R = (36, 32, 29, 31); L = lambda b, st: R[b % 4] + (12 if st == 14 and b % 4 == 1 else 0); C = ((67, 72, 75), (68, 72, 75), (68, 72, 77), (67, 71, 74)); T = ((79, 77, 75, 74), (75, 77, 79, 80), (80, 79, 77, 75), (74, 77, 74, 71)); ns = []
    for b in range(48):
        c, t, half = C[b % 4], T[b % 4], 20 <= b < 24 or 40 <= b < 44; ch = ((0, 5.6), (6, 3.6), (10, 1.7), (12, 3.6)) if not half else ((0, 1.6), (2, 1.6), (4, 1.6), (8, 1.6), (10, 1.6), (12, .8), (13, .8), (14, 1.6))
        ns += [(b, st, ln, m, .5) for st, ln in ch for m in c]
        if b >= 8 and b % 8 < 4 or b >= 32: ns += [(b, st, ln, m, .5) for (st, ln), m in zip(((0, 3), (3, 3), (6, 4), (12, 4)), t)]
    y = s.sing(ns); y = s.fx(y, HighpassFilter(220), Distortion(9), Chorus(.6, .2), PeakFilter(2600, 2, .8), LowpassFilter(10500)); y *= 10 ** (-16 / 20) / rms(y); low = s.sing([(b, 0, 15.5, m - 12, .5) for b in range(48) for m in C[b % 4][:2]]); low = s.fx(low, LowpassFilter(1200), Chorus(.4, .4))
    y = s.env(y, [(0, 700), (3.6, 2600), (4, 16000), (27.9, 16000), (28, 600), (31.6, 6000), (32, 16000), (47.99, 16000)], .12); y = s.lift(s.stop(y, 28), 1.9, (0, 4), (28, 32))
    kk = [(0, 6, 10), (0, 3, 14), (0, 6, 10), (4, 7, 12, 14)]; sn = [[], [(15, .45)], [(4, .3)], [(13, .4), (14, .5), (15, .7)]]
    for a, b in ((4, 16), (20, 24), (32, 44)): s.drums(range(a, b), K, kk, L, (8,), sn, None, {1: [(12, 2, 3)], 3: [(6, 2, 4), (14, 2, 6)]}, (0, 8), (6,) if a > 4 else (), long=.5, slide={(3, 2): (12, .4)})
    s.full(range(16, 20), K, L); s.full(range(24, 28), K, L); s.full(range(44, 48), K, L); hp = s.feel(LOOP1, 150, 16, [(8, 28), (32, 48)]); [s.hit('tri', K['tri'], b, 0, .7, .12) for b in (*range(0, 4), *range(28, 32))]; s.rollin(K, 31)
    [s.put('fx', K['crash'], s.at(b, 0), .35) for b in (4, 16, 32, 44)]; [s.put('fx', K['gun'], s.at(b, 12), .5, .2) for b in (3, 31)]; [s.put('fx', K['siren'], s.at(b, 0), .12, -.4) for b in (16, 44)]; h = np.resize(load('vinyl_hiss')[0], s.n); B = s.bus; cut = ((15.75, 16), (23.5, 24), (43.75, 44)); d = clip(s.mute(B['kick'], *cut) * .9 + s.mute(B['clap'], *cut) * .85, 1.3)
    return s, master(s, [s.duck(y, .4) * 1.1, s.fx(y, HighpassFilter(500), Reverb(.7, .5, 1, 0, 1)) * .13, s.duck(low, .5) * 10 ** (-23 / 20) / rms(low), s.mute(B['808'], *cut) * .68, d * .84, s.fx(B['clap'], HighpassFilter(500), Reverb(.3, .6, 1, 0, 1)) * .07, s.mute(B['hats'], *cut) * HATS, hp * .1, B['tri'] * .38, B['fx'] * .5, np.vstack([h, h]) * .02], out, 2.5)

# ---------------------------------------------------------------- rage
def vital(m, dur, det=3.4, voices=9, drive=9.0, cutoff=100.0, wave=0.0):
    v = vita.Synth(); v.set_sample_rate(SR); v.set_bpm(145); c = v.get_controls()
    for k, x in dict(osc_1_on=1, osc_1_level=.7, osc_1_unison_voices=voices, osc_1_unison_detune=det, osc_1_stereo_spread=1, osc_1_wave_frame=wave, osc_2_on=1, osc_2_level=.45, osc_2_transpose=12, osc_2_unison_voices=5, osc_2_unison_detune=det * .8, osc_2_stereo_spread=1, env_1_attack=.05, env_1_decay=1.0, env_1_sustain=1, env_1_release=.3, filter_1_on=1, filter_1_cutoff=cutoff, filter_1_resonance=.25, distortion_on=1, distortion_drive=drive, distortion_mix=.6, chorus_on=1, chorus_dry_wet=.25).items():
        if k in c: c[k].set(x)
    return np.asarray(v.render(m, .8, dur, dur + .3), float)
def glide(s, notes, src, root, t=.07):
    """One held note played as a mono lead whose pitch slides from note to note."""
    y = np.zeros((2, s.n)); pos = 0.0; last = notes[0][3]; N_ = src.shape[1]; i0 = np.arange(N_)
    for b, st, ln, m in notes:
        a = n_(s.at(b, st)); w = min(n_(ln * s.step), s.n - a); u = np.clip(np.arange(w) / n_(t), 0, 1); p = last + (m - last) * (u * u * (3 - 2 * u)); p = p + .12 * np.sin(2 * np.pi * 5.2 * np.arange(w) / SR) * np.clip(np.arange(w) / SR / .35 - .6, 0, 1); q = n_(.12) + np.cumsum(2 ** ((p - root) / 12)); g = np.vstack([np.interp(q % (N_ - 1), i0, c) for c in src]); e = np.ones(w); k = min(n_(.012), w); e[-k:] = np.linspace(1, 0, k); e[:60] = np.linspace(0, 1, 60); y[:, a:a + w] += g * e; last = m
    return y
def moshpit(out):
    """Rage, 145, E flat minor. One gliding lead, bare fifths, a bell on every second hat, three 808s, all of it into the clipper."""
    s = Song(145, 48, 4, .5); K = kit(); P = [[(0, 3, 70), (3, 3, 66), (6, 2, 65), (8, 4, 63), (12, 4, 65)], [(0, 3, 70), (3, 3, 66), (6, 2, 65), (8, 8, 58)], [(0, 3, 71), (3, 3, 66), (6, 2, 65), (8, 4, 63), (12, 4, 65)], [(0, 3, 71), (3, 3, 70), (6, 2, 66), (8, 8, 65)]]; R = (27, 27, 35, 34); L = lambda b, st: R[b % 4]
    ns = [(b, a, n, m + (12 if 20 <= b < 24 or 36 <= b < 40 else -12 if 40 <= b < 44 else 0)) for b in range(48) for a, n, m in P[b % 4]]; src = vital(63, 14); y = s.fx(glide(s, ns, src / np.abs(src).max(), 63), HighpassFilter(200), Phaser(.18, .5, 1100, .1, .35), Distortion(8), PeakFilter(3000, -2, 1), LowpassFilter(11000)); y *= 10 ** (-16 / 20) / rms(y)
    y = s.stop(s.env(y, [(0, 500), (3.7, 2600), (4, 17000), (23.99, 17000), (24, 600), (27.8, 5000), (28, 17000), (47.99, 17000)], .25), 28, 1); y = s.lift(y, 2.1, (0, 4), (24, 28)); gate = np.ones(s.n)
    for b in (11, 19, 35, 43):
        for k in range(8): i = n_(s.at(b, 8 + k)); gate[i + n_(s.step * .5):i + n_(s.step)] = 0
    y = y * filt(gate, 'low', 400)
    f = s.synth('3rdparty/Luna/Leads/JP8K Supersaw', [(b, 0, 15.6, m, 90) for b in range(4, 48) for m in (R[b % 4] + 24, R[b % 4] + 31, R[b % 4] + 36)], -22); f = s.fx(f, HighpassFilter(160), Distortion(12), LowpassFilter(6000)); be = s.synth('factory/Plucks/Bell 1', [(b, st, 2, 87 if b % 4 < 2 else 83, 96) for b in (*range(4, 24), *range(28, 48)) for st in range(0, 16, 4)], -22); tb = shot(CHURCH, -2, 5.0); [s.put('fx', tb, s.at(b, 0), .5) for b in (0, 4, 12, 20, 28, 36, 44)]
    kk = [(0, 6, 12), (4, 7, 14), (0, 6, 12), (4, 10, 14)]; sl = {(1, 2): (12, .3), (3, 1): (12, .4), (3, 2): (-5, .4)}; hp = s.feel(LOOP2, 150, 8, [(8, 24), (28, 40), (44, 48)])
    vx = s.sing([(b, st, ln, m, .5) for b in (*range(20, 24, 2), *range(28, 40, 2), *range(44, 48, 2)) for st, ln, m in ((0, 2, 75), (3, 2, 75), (6, 2, 75), (16, 1, 70), (18, 1, 70), (20, 1, 70), (22, 5, 75))])
    for a, b in ((4, 24), (28, 48)): s.drums(range(a, b), K, kk, L, (8,), [[], [(15, .5)], [], [(13, .4), (14, .55), (15, .7)]], [0, 1.334, 2.667, 4, 5.334, 6.667, 8, 9.334, 10.667, 12, 13.334, 14.667], {1: [(14, 2, 6)], 3: [(12, 4, 12)]}, (), (6,), slide=sl, long=.9)
    s.rollin(K, 27); [s.put('fx', K['glass'], s.at(b, 0), .4) for b in (4, 28)]; [s.put('fx', K['crash'], s.at(b, 0), .3) for b in (4, 12, 28, 36)]; B = s.bus; cut = ((11.75, 12), (19.5, 20), (35.75, 36), (43.5, 44)); d = clip(s.mute(B['kick'], *cut) * .7 + s.mute(B['clap'], *cut) * 1.35, 1.4)
    return s, master(s, [s.duck(y, .5) * .88, s.fx(y, HighpassFilter(600), Delay(s.step * 3, .4, 1), Reverb(.7, .5, .5, .5, 1)) * .14, s.duck(f, .6), s.fx(be, Reverb(.55, .5, .3, .8, 1)) * .8, s.mute(B['808'], *cut) * .64, d * .86, s.mute(B['hats'], *cut) * HATS, hp * .13, s.fx(vx, HighpassFilter(500), Distortion(9), Delay(s.step * 3, .35, .3), Reverb(.5, .5, .3, .8, 1)) * .16, s.fx(B['fx'], HighpassFilter(200), Reverb(.6, .5, .3, .8, 1)) * .4], out, 2.6)
def twoam(out):
    """Travis lane, 140. Bells and synths dragged down until they smear, a hum for a drone, two 808 notes. Halfway through it turns into another song: a chopped guitar in D."""
    s = Song(140, 48, 5, .54); K = kit(clap=layer((shot(CLAP, -2, .4), 1, 0), (shot(SNARE2, -3, .3), .6, 0))); b1, dn = s.flip(BELLS, 150, 16, -17); g2, _ = s.flip(EMO, 140, 8, -17, 0, .04); U = 29 + dn; W = (26, 26, 36, 31)
    a = s.lay(b1, [(0, 24)], 16, {15: [(8, 16, 0, 1)]}); a = s.fx(a, HighpassFilter(130), Distortion(6), LowpassFilter(5200)); a = s.env(a, [(0, 700), (7.5, 2200), (8, 9000), (22, 9000), (24, 400), (48, 400)], .1); a = s.lift(s.stop(a, 24, 4), 1.4, (0, 8))
    c = s.lay(g2, [(24, 48)], 8, {b: [(0, 6.4, 0, 0), (8, 14.4, 8, 0)] for b in range(28, 44)}); hole = np.ones(s.n)
    for b in range(28, 44):
        for st in (6.4, 14.4): hole[n_(s.at(b, 0) + st * s.step):n_(s.at(b, 0) + (st + 1.6) * s.step)] = 0
    c = s.fx(c * filt(hole, 'low', 300), HighpassFilter(220), Distortion(8), Phaser(.3, .5, 1000, .2, .4), LowpassFilter(8000)); c *= 10 ** (-17 / 20) / (rms(c) * 2 ** .5); c = s.lift(c, 1.6, (24, 28)); a *= 10 ** (-16 / 20) / (rms(a) * 2 ** .5)
    hum = load(HUM)[:, n_(1):n_(14)]; h1 = speed(hum, 2 ** ((-1 + dn) / 12)); q = n_(.8); per = h1.shape[1] - q; dr = np.zeros((2, s.n)); [dr.__setitem__((slice(None), slice(i, min(i + h1.shape[1], n_(24 * s.bar)))), dr[:, i:min(i + h1.shape[1], n_(24 * s.bar))] + (h1 * np.minimum(1, np.minimum(np.arange(h1.shape[1]) / q, (h1.shape[1] - np.arange(h1.shape[1])) / q)))[:, :max(0, n_(24 * s.bar) - i)]) for i in range(0, n_(24 * s.bar), per)]
    org = s.synth('factory/Keys/Organ 2', [(b, 0, 31.5, m, 80) for b in range(24, 48, 2) for m in ((50, 57, 62) if b % 4 == 0 else (48, 55, 64))], -25); org = s.wobble(org, 2, .4, .003) + s.fx(org, LowpassFilter(1800), Chorus(.5, .4))
    s.drums(range(8, 23), K, [(0, 10), (0, 7, 10), (0, 10), (0, 3, 10)], lambda b, st: (U if b % 8 < 4 else U - 4) if st < 13 else None, (8,), [[], [(15, .35)]], None, {1: [(14, 2, 4)], 3: [(6, 2, 3), (12, 4, 9)]}, (), (14,), long=1.2, slide={(3, 2): (12, .55)})
    hp = s.feel(LOOP2, 150, 8, [(32, 48)]); vx = s.sing([(b, st, ln, m, g) for b in range(32, 48, 4) for st, ln, m, g in ((0, 6, 69, .4), (6, 2, 72, .3), (8, 7, 74, .4), (32, 6, 67, .4), (40, 6, 64, .35), (48, 3, 67, .35), (52, 10, 71, .35))])
    kk = [(0, 1.5, 7, 14), (3, 10), (0, 1.5, 7, 14), (3, 6, 10, 13)]; s.drums(range(28, 48), K, kk, lambda b, st: W[b % 4], (8,), [[(4, .3)], [(14, .5)], [(4, .3)], [(13, .4), (14, .5), (15, .6)]], None, {0: [(10, 2, 3)], 3: [(12, 4, 8)]}, (), (2, 10), long=.6, slide={(1, 2): (12, .4)})
    rv = K['crash'][:, ::-1]; [s.put('fx', rv, s.at(b, 0) - rv.shape[1] / SR, .5) for b in (8, 24, 28)]; [s.put('fx', K['crash'], s.at(b, 0), .4) for b in (8, 28)]; s.put('fx', K['siren'], s.at(24, 0), .16, .3); p = shot('elec_wood', 5, .1); [s.hit('perc', p, b, st, .5, .4) for b in (*range(8, 23), *range(28, 48)) for st in (3, 6, 13)]; s.rollin(K, 27); B = s.bus; no = np.resize(load('vinyl_hiss')[0], s.n); d = clip(B['kick'] * .8 + B['clap'] * .8, 1.3); w = a + c
    return s, master(s, [s.duck(w, .3) * 1.1, s.wobble(w, 3, .6, .003) * .3, s.fx(w, HighpassFilter(300), Reverb(.92, .3, 1, 0, 1)) * .16, dr * 10 ** (-24 / 20) / rms(dr), s.duck(org, .3) * .8, B['808'] * .62, d * .8, s.fx(B['clap'], HighpassFilter(350), Reverb(.6, .4, 1, 0, 1)) * .12, B['hats'] * HATS * .9, hp * .1, s.wobble(vx) * .3, s.fx(vx, HighpassFilter(300), Reverb(.85, .4, .5, .7, 1)) * .3, B['perc'] * .16, B['fx'] * .4, np.vstack([no, no]) * .025], out, 1.8)

# ---------------------------------------------------------------- album beats
def trap(out, seed, bpm, src, sbpm, sbars, roots, kicks, hats, rolls, swing=.5, tone=(), dark=900, mel=1.0, low=1.0, long=.8, slide={}, snare=(), tri=(), opens=(), chops=None, vox=None, wob=0.0, bars=48, off=.027, perc=(), k=None, tune=0.0):
    """One recorded melody, a snare that never moves, few kicks and an 808 that carries the record. roots: one MIDI note per half bar of the source."""
    s = Song(bpm, bars, seed, swing); K = kit(**(k or {})); g, up = s.flip(src, sbpm, sbars, -17, 0, off); L = lambda b, st: roots[(b % sbars) * 2 + (st >= 8)] + up + tune  # tune: how far the recording sits from concert pitch, in semitones
    A, B1, B2, C = 4, bars // 2 - 4, bars // 2, bars - 8  # drop, break, second drop, stripped part
    y = s.fx(s.lay(g, [(0, bars)], sbars, chops), HighpassFilter(190), *tone); y *= 10 ** (-16 / 20) / rms(y)
    y = s.env(y, [(0, dark), (3.5, dark * 2.2), (4, 13000), (B1 - .01, 13000), (B1, dark * .7), (B2 - .3, dark * 3), (B2, 14000), (bars - .01, 14000)], .1); y = s.lift(s.stop(y, B1), 2.5, (0, A), (B1, B2))
    for b in range(A, bars):
        if B1 <= b < B2: continue
        thin = C <= b < C + 4  # drums and 808 alone with scraps of the melody
        s.drums([b], K, kicks, L, (8,), snare, hats[b % len(hats)], {} if thin else rolls, tri if not thin else (), opens if b >= A + 4 else (), slide=slide, long=long)
        for st in perc if b >= B2 else (): s.hit('perc', K['perc'], b, st, .5, .35)
    s.rollin(K, B2 - 1); y = s.mute(y, *[(b + a, b + e) for b in range(C, C + 4) for a, e in (((.25, .5), (.625, 1)) if b % 2 else ((.375, 1),))])
    for b in (A, B2): s.put('fx', K['crash'], s.at(b, 0), .4)
    rv = K['crash'][:, ::-1]; [s.put('fx', rv, s.at(b, 0) - rv.shape[1] / SR, .35) for b in (A, B2)]
    if vox: vx = s.sing([(b + q, st, ln, m + up, v) for b in range(B2, bars, 4) if not C <= b < C + 4 for q, st, ln, m, v in vox]); vx = s.fx(s.duck(vx, .3), HighpassFilter(350), Reverb(.7, .45, .4, .8, 1))
    else: vx = np.zeros((2, s.n))
    B = s.bus; Z = np.zeros((2, s.n)); cut = ((A + 7.75, A + 8), (B2 + 7.75, B2 + 8), (bars - .25, bars)); d = clip(s.mute(B['kick'], *cut) * .95 + s.mute(B['clap'], *cut) * .8, 1.35)
    return s, master(s, [s.duck(y, .45) * .62 * mel, s.wobble(y) * wob, s.fx(y, HighpassFilter(500), Reverb(.6, .5, 1, 0, 1)) * .06, vx * .2, s.mute(B['808'], *cut) * .92 * low, d * .84, s.fx(B['clap'], HighpassFilter(500), Reverb(.25, .6, 1, 0, 1)) * .05, s.mute(B['hats'], *cut) * HATS * .62, B.get('tri', Z) * .26, B.get('perc', Z) * .3, B['fx'] * .4], out, 2.2)
E8 = list(range(0, 16, 2)); H = lambda *x: [sorted(set(E8) | set(a)) for a in x]
def redeye(out):
    """152, B minor. An amp and a room mic: a sad electric guitar over the biggest 808 on the record."""
    r = [x for x in (35, 33, 30, 31, 35, 33, 38, 31) * 2 for _ in (0, 1)]
    return trap(out, 11, 152, 792880, 152, 16, r, [(0, 10), (3, 10, 14), (0, 7), (2, 10)], H((3,), (), (11,), (5, 7)), {1: [(14, 2, 4)], 3: [(12, 4, 9)]}, tone=(Distortion(6), LowpassFilter(7500)), dark=700, slide={(1, 2): (12, .4), (3, 1): (-5, .5)}, snare=[[], [(15, .4)], [], [(13, .4), (15, .6)]], opens=(6,), chops={11: [(8, 10, 0, 0), (10, 12, 0, 0), (12, 13, 0, 0), (13, 14, 0, 0), (14, 15, 0, 0), (15, 16, 0, 0)], 35: [(8, 16, 0, 1)]}, tune=0.06)
def coldhands(out):
    """144, E minor. Dream guitar through a dying tape echo, with a singer behind it."""
    r = [x for x in (28, 28, 36, 28, 28, 28, 36, 33, 28, 28, 36, 36, 28, 28, 36, 33) for _ in (0, 1)]
    return trap(out, 12, 144, 705257, 144, 16, r, [(0,), (6, 10), (0, 11), (3, 6)], H((), (13,), (), (3, 11)), {0: [(6, 2, 3)], 3: [(14, 2, 6)]}, swing=.53, tone=(Chorus(.5, .25), HighShelfFilter(4500, 3)), dark=1100, long=1.1, low=.95, wob=.14, slide={(2, 1): (7, .5)}, snare=[[], [], [], [(14, .5)]], k=dict(clap=layer((shot(CLAP, -1, .4), 1, 0), (shot(SNARE2, -2, .3), .5, 0))), vox=((0, 0, 6, 71, .45), (0, 8, 7, 67, .4), (2, 0, 6, 72, .45), (3, 4, 9, 71, .4)), chops={15: [(8, 16, 0, 1)], 31: [(0, 8, 0, 0), (8, 12, 0, 0), (12, 16, 0, 0)]})
def bloodtax(out):
    """165, E flat minor. The fast one, for the king: evil keys, stuttering kicks, 808 slides."""
    r = [27, 27, 27, 27, 30, 27, 27, 34, 27, 27, 27, 25, 29, 34, 32, 29] * 2
    return trap(out, 13, 165, 852268, 165, 16, r, [(0, 3, 12), (4, 10), (0, 3, 12), (4, 6, 14)], [list(range(16)), E8, [0, 2, 4, 5, 6, 8, 10, 12, 13, 14], E8], {1: [(12, 4, 6)], 3: [(8, 2, 3), (14, 2, 8)]}, tone=(Distortion(9), PeakFilter(1500, 2, .8), LowpassFilter(8000)), dark=600, long=.6, slide={(0, 2): (12, .35), (2, 2): (-12, .5), (3, 2): (12, .3)}, snare=[[], [(15, .5)], [(4, .25)], [(12, .4), (14, .55), (15, .7)]], opens=(10,), bars=56, k=dict(clap=layer((shot(SNARE2, 0, .25), 1, 0), (shot(CLAP2, 0, .25), .7, .003))), chops={19: [(8, 9, 0, 0), (9, 10, 0, 0), (10, 11, 0, 0), (11, 12, 0, 0), (12, 16, 0, 1)]})
def verdict(out):
    """140, D minor. Courtroom strings and brass, long sliding 808s, room for the snare to land."""
    r = [38, 38, 38, 33, 31, 31, 38, 38]
    return trap(out, 14, 140, 549330, 140, 4, r, [(0, 6), (3, 11), (0, 6, 13), (3, 10)], H((3, 7), (11,), (3, 7), (13, 15)), {1: [(14, 2, 3)], 3: [(4, 4, 6), (12, 4, 12)]}, tone=(Distortion(10), LowShelfFilter(300, -2)), dark=800, long=1.2, slide={(0, 1): (-5, .6), (1, 1): (12, .4), (2, 2): (12, .5), (3, 1): (-7, .6)}, snare=[[], [(4, .3)], [], [(6, .3), (14, .5)]], perc=(5, 13), k=dict(perc=shot('elec_wood', 3, .12)), chops={11: [(12, 14, 0, 0), (14, 16, 0, 0)], 31: [(8, 16, 0, 1)], 39: [(0, 4, 0, 0), (4, 8, 0, 0)]})
def raindelay(out):
    """148, F minor. A plucked lyre in the rain, hats out of time on purpose."""
    r = [29, 29, 25, 25, 34, 29, 36, 36, 29, 29, 25, 34, 34, 34, 36, 36]
    return trap(out, 15, 148, 474961, 148, 8, r, [(0, 7), (10,), (0, 7, 14), (4, 10)], H((), (7, 9), (), (1, 3)), {0: [(12, 2, 3)], 2: [(10, 2, 4), (14, 2, 3)]}, swing=.56, tone=(Compressor(-28, 3, 5, 120), LowpassFilter(6500), Chorus(.3, .2)), dark=1000, long=.9, wob=.1, slide={(2, 2): (7, .5)}, snare=[[(15, .3)], [], [(7, .3)], [(14, .45), (15, .6)]], tri=(0,), vox=((0, 0, 3, 68, .4), (0, 3, 3, 68, .4), (0, 6, 6, 72, .45), (2, 0, 6, 70, .4), (3, 0, 10, 67, .4)), chops={23: [(8, 16, 0, 1)], 35: [(12, 13, 0, 0), (13, 14, 0, 0), (14, 15, 0, 0), (15, 16, 0, 0)]})
def lastbus(out):
    """140, A minor. Worn-out tape piano, two kicks a bar, the ride home."""
    r = [x for x in (29, 33, 26, 31, 29, 33, 31, 28) * 2 for _ in (0, 1)]
    return trap(out, 16, 140, 647805, 140, 16, r, [(0, 10), (0, 7), (0, 10), (3, 11, 14)], H((), (3,), (), (11, 13)), {1: [(12, 2, 3)], 3: [(6, 2, 4)]}, swing=.55, tone=(Bitcrush(12), LowpassFilter(7000)), dark=900, long=1.0, low=.95, mel=1.1, slide={(3, 2): (12, .5)}, snare=[[], [(15, .35)], [], [(7, .25), (14, .45)]], opens=(14,), k=dict(clap=layer((shot(CLAP2, -1, .35), 1, 0), (shot(SNARE, -2, .2), .5, 0))), vox=((1, 0, 6, 72, .4), (1, 8, 6, 76, .4), (3, 0, 12, 71, .4)))
def snakeoil(out):
    """DMV crank, 146, D minor. A desert flute sped up two semitones, the ride on one and three, full-time claps at the end."""
    r = [24 + 12] * 12 + [32, 32, 31, 31]
    return trap(out, 17, 146, 713120, 130, 8, r, [(0, 6, 14), (3, 10), (0, 6, 14), (3, 6, 12)], H((), (5,), (), (7, 15)), {1: [(10, 2, 3)], 3: [(14, 2, 6)]}, swing=.53, tone=(Distortion(5), Delay(.3082, .3, .22), LowpassFilter(9000)), dark=1200, long=.55, slide={(0, 2): (12, .45), (3, 2): (-5, .4)}, snare=[[(4, .3)], [(14, .5)], [(4, .3)], [(13, .45), (14, .55), (15, .7)]], tri=(0, 8), perc=(3, 11), k=dict(perc=shot('elec_wood', 0, .1)), chops={15: [(12, 14, 0, 0), (14, 16, 0, 0)], 31: [(8, 16, 0, 1)]})
def fireescape(out):
    """160, F sharp minor and a bit. Guitar pushed up until it bounces, jerk drums underneath."""
    r = [29, 29, 29, 27, 27, 27, 36, 36] * 4
    return trap(out, 18, 160, 557218, 145, 16, r, [(0, 5, 11), (2, 6, 13), (0, 5, 11), (2, 6, 10, 14)], H((), (15,), (7,), ()), {0: [(14, 2, 3)], 2: [(12, 2, 3)], 3: [(4, 2, 4), (12, 4, 8)]}, tone=(Compressor(-26, 4, 4, 90), HighShelfFilter(4000, 4), Distortion(5)), dark=900, long=.45, slide={(1, 2): (12, .4)}, snare=[[(3, .25), (14, .4)], [(12, .35)], [(3, .25), (14, .4)], [(11, .35), (14, .5), (15, .6)]], opens=(4, 12), bars=56, vox=((0, 4, 2, 72, .45), (0, 6, 2, 72, .45), (0, 12, 4, 75, .45), (2, 4, 2, 70, .45), (2, 6, 2, 70, .45), (3, 0, 10, 67, .4)), tune=0.09)

TRACKS = {'construction': construction, 'frontstreet': frontstreet, 'sundown': sundown, 'moshpit': moshpit, 'twoam': twoam, 'halo': halo, 'redeye': redeye, 'coldhands': coldhands, 'bloodtax': bloodtax, 'verdict': verdict, 'raindelay': raindelay, 'lastbus': lastbus, 'snakeoil': snakeoil, 'fireescape': fireescape}
if __name__ == '__main__':
    os.makedirs(sys.argv[1], exist_ok=True)
    for k in sys.argv[2:] or TRACKS:
        s, l = TRACKS[k](f"{sys.argv[1]}/{k}.{os.environ.get('EXT', 'mp3')}")  # EXT=wav for album masters
        print(json.dumps({'track': k, 'loop': round(s.n / SR, 6), 'lufs_in': l}), flush=True)
