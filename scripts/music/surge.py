"""Plays Surge XT presets from Python through its VST3. Surge XT is free: https://surge-synthesizer.github.io
Set SURGE_VST3 to the plugin and SURGE_DATA to its data folder (the one with patches_factory in it)."""
import struct, os, numpy as np, pedalboard
from mido import Message
SR = 44100; ROOT = os.path.join(os.environ.get('SURGE_DATA', '/usr/share/surge-xt'), ''); VST = os.environ.get('SURGE_VST3', '/usr/lib/vst3/Surge XT.vst3')
T = b'.ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+'
def b64d(s):
    n, d = s.split(b'.', 1); n = int(n); v = np.array([T.index(c) for c in d], np.uint8); bits = ((v[:, None] >> np.arange(6)) & 1).reshape(-1)[:n * 8]; return np.packbits(bits, bitorder='little').tobytes()
def b64e(b):
    bits = np.unpackbits(np.frombuffer(b, np.uint8), bitorder='little'); bits = np.pad(bits, (0, -len(bits) % 6)).reshape(-1, 6); v = (bits << np.arange(6)).sum(1); return str(len(b)).encode() + b'.' + bytes(T[i] for i in v)
class Surge:
    def __init__(s): s.p = pedalboard.load_plugin(VST, plugin_name='Surge XT'); s.base = bytes(s.p.raw_state)
    def load(s, patch):
        f = open(ROOT + 'patches_' + patch + '.fxp', 'rb').read(); chunk = f[60:]; assert chunk[:4] == b'sub3', chunk[:8]
        i = s.base.index(b'<IComponent>') + 12; j = s.base.index(b'</IComponent>'); old = b64d(s.base[i:j]); k = old.index(b'sub3'); assert k == 0, k
        xml = s.base[8:i] + b64e(chunk) + s.base[j:]; xml = xml.rstrip(b'\0'); s.p.raw_state = s.base[:4] + struct.pack('<I', len(xml)) + xml + b'\0'; s.p.reset()
    def play(s, notes, length, bends=(), cc=()):
        """notes: (start s, length s, midi, velocity)."""
        m = []
        for a, l, n, v in notes: m += [Message('note_on', note=int(n), velocity=int(v), time=a), Message('note_off', note=int(n), time=a + l)]
        m += [Message('pitchwheel', pitch=int(p), time=t) for t, p in bends] + [Message('control_change', control=c, value=int(v), time=t) for t, c, v in cc]
        m.sort(key=lambda x: (x.time, x.type != 'note_off')); return s.p(m, duration=length, sample_rate=SR, num_channels=2, buffer_size=256, reset=True)
