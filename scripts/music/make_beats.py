"""The studio (samples, 808, song grid, master) and Sundown. The other 13 beats are in flips.py.
Built the way the genres are made: flip a recorded sample, put hard drums and 808s on it, clip it.
Samples are CC0 recordings from freesound.org (ids below and in CREDITS.md), saved as <id>.mp3 in one folder.
  pip install numpy scipy pedalboard mido        (Surge XT plays the bells and organ)
  SURGE_VST3=... SURGE_DATA=... DIG=<freesound folder> DRUMS=<Sonic Pi CC0 samples> python3 scripts/music/make_beats.py <out dir> [track ...]
Files hold PAD seconds of wrapped audio, the loop, then PAD seconds more, so a player can loop on exact points."""
import sys, os, json, subprocess, tempfile, wave
import numpy as np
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
TRACKS = {'sundown': sundown}
if __name__ == '__main__':
    os.makedirs(sys.argv[1], exist_ok=True)
    for k in sys.argv[2:] or TRACKS:
        s, l = TRACKS[k](f"{sys.argv[1]}/{k}.{os.environ.get('EXT', 'mp3')}")  # EXT=wav for album masters
        print(json.dumps({'track': k, 'loop': round(s.n / SR, 6), 'lufs_in': l}), flush=True)
