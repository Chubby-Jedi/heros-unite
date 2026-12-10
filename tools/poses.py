# Turn an eight-pose pack (see assets/art/frames.json) into game sprites.
#   python3 tools/poses.py <pic> <idle.png> <pose>=<file.png> ...
# Every frame of a hero gets the SAME transform: one scale, and the pack's foot origin (originX, originY)
# pinned to the same canvas point. Nothing is trimmed or centred per frame, so the frames swap in place.
#   idle  -> assets/art/<pic>.webp          (560x760, origin at x=280: mirroring the picture mirrors about the feet)
#   other -> assets/art/<pic>-<pose>.webp   (960x900: the same canvas plus 200 px each side and 140 on top)
import sys, os, json
import numpy as np
from PIL import Image
sys.path.insert(0, os.path.dirname(__file__))
from cutout import from_alpha, CW, CH, PX, PT, PAD

ART = os.path.join(os.path.dirname(__file__), '..', 'assets', 'art')
meta = json.load(open(os.path.join(ART, 'frames.json')))
OX, OY = meta['originX'], meta['originY']
FOOT = CH - 2  # canvas y of the foot origin

def load(path):
    rgb, al = from_alpha(Image.open(path).convert('RGBA'))
    return Image.fromarray(np.dstack([rgb, (al * 255).astype(np.uint8)]), 'RGBA'), al

def place(img, s, W, H, ox, oy):
    big = img.resize((round(img.width * s), round(img.height * s)), Image.LANCZOS)
    c = Image.new('RGBA', (W, H), (0, 0, 0, 0))
    left, top = round(ox - OX * s), round(oy - OY * s)
    c.alpha_composite(big, (max(0, left), max(0, top)), (max(0, -left), max(0, -top)))
    a = np.asarray(big)[..., 3] > 20; ys, xs = np.nonzero(a)
    clipped = xs.min() + left < 0 or xs.max() + left >= W or ys.min() + top < 0
    return c, clipped

def main():
    pic, idle = sys.argv[1], sys.argv[2]
    img, al = load(idle)
    ys, xs = np.nonzero(al > 0.3)
    s = (FOOT - PAD) / (OY - ys.min())                       # idle head-to-foot fills the canvas height
    s = min(s, (CW / 2 - 4) / max(OX - xs.min(), xs.max() - OX))  # ...unless it's too wide either side of the feet
    c, clip = place(img, s, CW, CH, CW / 2, FOOT)
    c.save(os.path.join(ART, pic + '.webp'), quality=84, method=6)
    print(pic, 'idle scale', round(s, 3), 'CLIPPED' if clip else '')
    for arg in sys.argv[3:]:
        name, path = arg.split('=', 1)
        c, clip = place(load(path)[0], s, CW + 2 * PX, CH + PT, CW / 2 + PX, FOOT + PT)
        c.save(os.path.join(ART, f'{pic}-{name}.webp'), quality=84, method=6)
        print(' ', name, 'CLIPPED' if clip else 'ok')

if __name__ == '__main__':
    main()
