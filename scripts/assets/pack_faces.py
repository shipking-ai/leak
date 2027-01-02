"""Packs the fighter portraits used on the pickers into one sheet, six across, in CharId order.

  python3 scripts/assets/pack_faces.py <folder> public/assets/faces.webp

The folder holds <id>.png (the fighter's head in the game, against black) and <id>b.png (the same frame with the
backdrop lit); only the backdrop changes between the two, which gives the cut-out.
"""
import sys
import numpy as np
from PIL import Image, ImageFilter
SRC, OUT = sys.argv[1:3]; N = 160
INK = ['#ff9a3d', '#4fb3ff', '#ff5a1f', '#a77bff', '#e0432a', '#f0b33c', '#ff6f93', '#a9e2ff', '#ffd27a', '#ff9a3d', '#ff5d46', '#5fdcf5', '#b98aff', '#e8c27e', '#9a93ff', '#ff5f78', '#ff7ab8', '#ff9c46', '#3fe0b8', '#d8d3cc', '#a67cff', '#b6ee3a', '#d65cff', '#ffdf4a', '#a04bff', '#ffc23a', '#ffe6a0', '#8fe6ff', '#ff4a34', '#5ab4ff', '#7ee88a', '#ffb45e', '#ff5a4a', '#dfe2f2', '#35f0a0', '#ff9a2a', '#2affc8', '#e6c4ff']
sheet = Image.new('RGB', (6 * N, (len(INK) + 5) // 6 * N)); yy, xx = np.mgrid[0:480, 0:480] / 480
for i, ink in enumerate(INK):
    a, b = (np.asarray(Image.open(f'{SRC}/{i}{k}.png').convert('RGB').resize((480, 480))).astype(float) for k in ('', 'b'))
    d = np.abs(a - b).mean(2); m = Image.fromarray((np.clip(1 - d / np.percentile(d, 97) * 1.25, 0, 1) * 255).astype('uint8')).filter(ImageFilter.MedianFilter(3)).filter(ImageFilter.GaussianBlur(.8))
    m = np.asarray(m)[..., None] / 255; c = np.array([int(ink[k:k + 2], 16) for k in (1, 3, 5)], float)
    glow = np.clip(1 - np.hypot(xx - .5, yy - .42) / .72, 0, 1)[..., None]; back = np.array([24, 21, 18.]) + c * (.06 + .3 * glow)
    sheet.paste(Image.fromarray(np.clip(a + back * (1 - m), 0, 255).astype('uint8')).resize((N, N), Image.LANCZOS), (i % 6 * N, i // 6 * N))
sheet.save(OUT, quality=82, method=6)
