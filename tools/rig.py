# Cut moving parts (weapon arms, shields, spell hands) out of the full-body pictures so the battle can swing them.
#   python3 tools/rig.py            (all pictures listed in assets/art/rig.json)
#   python3 tools/rig.py goblin     (just one)
# For each part: assets/art/<pic>-<part>.webp holds only that part, on the same 560x760 canvas, and
# assets/art/<pic>-base.webp is the picture with the part removed and the hole painted over from its edges.
import sys, os, json
import numpy as np
from PIL import Image, ImageDraw, ImageFilter

ART = os.path.join(os.path.dirname(__file__), '..', 'assets', 'art')

def poly_mask(size, poly, ss=4):
    m = Image.new('L', (size[0] * ss, size[1] * ss), 0)
    ImageDraw.Draw(m).polygon([(x * ss, y * ss) for x, y in poly], fill=255)
    return np.asarray(m.resize(size, Image.LANCZOS)).astype(np.float32) / 255

def fill_hole(rgba, hole):
    # Onion-peel fill: each pass, unknown pixels next to known ones take the average of their known
    # neighbours (premultiplied, so transparent edges stay transparent). Then a light blur hides the seams.
    a = rgba.astype(np.float32) / 255
    pm = np.dstack([a[..., :3] * a[..., 3:], a[..., 3:]])
    known = ~hole
    pm[hole] = 0
    for _ in range(400):
        if known.all(): break
        acc = np.zeros_like(pm); cnt = np.zeros(known.shape, np.float32)
        for dy, dx in ((1, 0), (-1, 0), (0, 1), (0, -1), (1, 1), (-1, -1), (1, -1), (-1, 1)):
            k = np.roll(np.roll(known, dy, 0), dx, 1); v = np.roll(np.roll(pm, dy, 0), dx, 1)
            acc += v * k[..., None]; cnt += k
        grow = (~known) & (cnt > 0)
        pm[grow] = acc[grow] / cnt[grow][:, None]
        known = known | grow
    img = Image.fromarray((np.clip(pm, 0, 1) * 255).astype(np.uint8), 'RGBA').filter(ImageFilter.GaussianBlur(3))
    pm2 = np.asarray(img).astype(np.float32) / 255
    al = np.clip((pm2[..., 3:] - 0.35) / 0.3, 0, 1)  # mostly-transparent smear becomes background
    pm2 = np.dstack([pm2[..., :3], pm2[..., 3:]])
    a0 = pm2[..., 3:]
    rgb = np.where(a0 > 1e-3, pm2[..., :3] / np.maximum(a0, 1e-3), 0)
    return np.dstack([rgb, al])

def rig(pic, parts):
    src = Image.open(os.path.join(ART, pic + '.webp')).convert('RGBA')
    orig = np.asarray(src)
    base = orig.astype(np.float32) / 255
    for p in parts:
        m = poly_mask(src.size, p['poly'])
        part = orig.astype(np.float32) / 255
        part = np.dstack([part[..., :3], part[..., 3] * m])
        Image.fromarray((part * 255).astype(np.uint8), 'RGBA').save(os.path.join(ART, f"{pic}-{p['part']}.webp"), quality=86, method=6)
        hole = m > 0.02
        filled = fill_hole((base * 255).astype(np.uint8), hole)
        # Only repaint where there's body on both sides of the hole (left and right in the same row);
        # the rest of the hole was open air around the weapon and becomes transparent.
        body = (base[..., 3] > 0.5) & ~hole
        W = body.shape[1]; idx = np.arange(W)[None, :]
        left = np.maximum.accumulate(np.where(body, idx, -1), axis=1)
        right = np.flip(np.minimum.accumulate(np.flip(np.where(body, idx, W), 1), axis=1), 1)
        inside = (left >= 0) & (right < W)
        if p.get('fill') == 'all': inside = np.ones_like(inside)  # shields: the body behind them is never seen, paint it all
        filled[..., 3] = np.where(inside, filled[..., 3], 0)
        base = base * (1 - m[..., None]) + filled * m[..., None]
    Image.fromarray((np.clip(base, 0, 1) * 255).astype(np.uint8), 'RGBA').save(os.path.join(ART, pic + '-base.webp'), quality=84, method=6)
    print(pic, [p['part'] for p in parts])

if __name__ == '__main__':
    spec = json.load(open(os.path.join(ART, 'rig.json')))
    for pic in (sys.argv[1:] or [k for k in spec if not k.startswith('_')]):
        rig(pic, spec[pic])
