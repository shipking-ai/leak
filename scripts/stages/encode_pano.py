"""Encode Poly Haven HDRIs (CC0) as compact WebP panoramas that keep their high dynamic range.

    python3 scripts/stages/encode_pano.py <dir with *_8k .hdr files> public/assets/stages

Each channel is stored as pow(x / (1 + x), 1 / 2.2); src/engine/stage3d.ts inverts it in the shader. Two sizes are
written: <stage>.webp for desktop and <stage>-s.webp for phones. Prints the brightest directions, which are
used to place each stage's key light.
"""
import sys, os
import cv2
import numpy as np

STAGES = {  # stage: (Poly Haven asset, exposure target for the median of the lower half)
    'alley': ('urban_alley_01', 0.16), 'rooftop': ('rooftop_night', 0.11), 'square': ('hansaplatz', 0.085),
    'depot': ('old_bus_depot', 0.15), 'market': ('leadenhall_market', 0.13), 'garage': ('parking_garage', 0.13),
    'skyline': ('sunset_jhbcentral', 0.15), 'clear': ('kloofendal_48d_partly_cloudy_puresky', 0.3), 'night': ('kloppenheim_02_puresky', 0.035),
}
src, out = sys.argv[1:3]
only = sys.argv[3:] or STAGES
os.makedirs(out, exist_ok=True)
for name in only:
    asset, target = STAGES[name]
    im = cv2.imread(f'{src}/{asset}.hdr', cv2.IMREAD_UNCHANGED).astype('f4')
    h = im.shape[0]
    small = cv2.resize(im, (512, 256), interpolation=cv2.INTER_AREA)
    k = target / float(np.median(small[140:].mean(2)))
    lum = small.mean(2) * k * np.sin((np.arange(256) + .5) / 256 * np.pi)[:, None]
    peaks, l2 = [], cv2.GaussianBlur(lum, (0, 0), 6)
    for _ in range(4):
        y, x = np.unravel_index(l2.argmax(), l2.shape)
        b, g, r = small[max(0, y - 4):y + 5, max(0, x - 4):x + 5].reshape(-1, 3).mean(0)
        m = max(r, g, b)
        peaks.append(f'yaw {round((x + .5) / 512 * 360 - 180)} elev {round(90 - (y + .5) / 256 * 180)} rgb {r / m:.2f},{g / m:.2f},{b / m:.2f} w {l2[y, x]:.1f}')
        yy, xx = np.ogrid[:256, :512]
        l2[(yy - y) ** 2 + np.minimum(abs(xx - x), 512 - abs(xx - x)) ** 2 < 40 ** 2] = 0
    for suffix, width, q in (('', min(8192, im.shape[1]), 80), ('-s', min(8192, im.shape[1]) // 2, 80)):
        x = im if width == im.shape[1] else cv2.resize(im, (width, width // 2), interpolation=cv2.INTER_AREA)
        x = np.maximum(x, 0) * k
        x = np.power(x / (1 + x), 1 / 2.2)
        cv2.imwrite(f'{out}/{name}{suffix}.webp', (x * 255 + .5).astype('u1'), [cv2.IMWRITE_WEBP_QUALITY, q])
    print(name, [round(os.path.getsize(f'{out}/{name}{s}.webp') / 1e6, 2) for s in ('', '-s')], 'MB', *peaks, sep='\n   ')
