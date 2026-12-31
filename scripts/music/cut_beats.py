"""Cuts the fight beats into loops: start on the drop, end on a bar line, keep a quarter second of wrapped audio at both ends.
The beats are CC0 tracks by other producers from freesound.org, credited in CREDITS.md. Save each one as <id>.mp3 in one folder.
  python3 scripts/music/cut_beats.py <folder of originals> <out dir>        (needs numpy, pedalboard and ffmpeg)"""
import sys, os, subprocess, tempfile, wave
import numpy as np
from pedalboard.io import AudioFile
SR, PAD, REV = 44100, 0.25, 5
#        name: (freesound id, bpm, seconds before bar 0, first bar, last bar)
CUTS = dict(workplease=(706475, 189.474, .034, 0, 12), punk=(791237, 155, .036, 16, 32), santuario=(859524, 150, .012, 0, 16), tokyo=(790927, 140, .032, 8, 32),
            live4me=(790948, 150, .032, 8, 32), overloaded=(790942, 162, .032, 8, 32), whiskey=(790949, 165, .032, 16, 40), samurai=(788641, 130, .034, 8, 24))
def save(x, path):
    w = tempfile.mktemp('.wav')
    with wave.open(w, 'wb') as f: f.setnchannels(2); f.setsampwidth(2); f.setframerate(SR); f.writeframes((np.clip(x, -1, 1).T * 32767).astype('<i2').tobytes())
    subprocess.run(['ffmpeg', '-y', '-loglevel', 'error', '-i', w, '-c:a', 'libmp3lame', '-b:a', '192k', path], check=True); return w
def loud(w): return float(subprocess.run(['ffmpeg', '-hide_banner', '-i', w, '-af', 'ebur128', '-f', 'null', '-'], capture_output=True, text=True).stderr.rsplit('I:', 1)[1].split('LUFS')[0])
for name, (i, bpm, off, a, b) in CUTS.items():
    with AudioFile(f'{sys.argv[1]}/{i}.mp3').resampled_to(SR) as f: x = f.read(int(f.frames)); x = np.vstack([x[0], x[-1]]).astype(float)
    n = int(round((b - a) * 240 / bpm * SR)); s = int((off - .004 + a * 240 / bpm) * SR); y = np.zeros((2, n)); part = x[:, s:s + n]; y[:, :part.shape[1]] = part
    q = int(.012 * SR); fade = np.linspace(0, 1, q); lead = x[:, max(0, s - q):s]; lead = np.pad(lead, ((0, 0), (q - lead.shape[1], 0))); y[:, -q:] = y[:, -q:] * (1 - fade) + lead * fade  # the last moment slides into what came before the drop
    if a == 0: t = x[:, s + n:s + n + SR // 2]; y[:, :t.shape[1]] += t  # short loops: let the tail ring over the top
    p = int(PAD * SR); wrap = lambda z: np.concatenate([z[:, -p:], z, z[:, :p]], 1); out = f'{sys.argv[2]}/{name}-{REV}.mp3'; w = save(wrap(y) * .5, out); g = min(10 ** ((-12 - loud(w)) / 20) * .5, .93 / np.abs(y).max()); w = save(wrap(y) * g, out)
    print(name, 'loop', round(n / SR, 6), 'gain %.2f' % g, 'LUFS %.1f' % loud(w)); os.remove(w)
