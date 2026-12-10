# Cut a character render off its flat light background and save it as a game sprite.
#   python3 tools/cutout.py <image> <slug> [full|bust]
# full: full-body fighter, placed feet-down on a shared 560x760 canvas -> assets/art/<slug>.webp
# bust: head-and-shoulders render, bottom faded out                  -> assets/art/<slug>-bust.webp (for face crops)
# Needs Pillow and numpy. The background is found by flood-filling from the image edges, so light colours
# inside the character are kept.
import sys, os
from collections import deque
import numpy as np
from PIL import Image, ImageFilter

def cut(path, tol=30):
    im = Image.open(path).convert('RGB')
    a = np.asarray(im).astype(np.int16); H, W, _ = a.shape
    edge = np.concatenate([a[:6].reshape(-1, 3), a[:, :6].reshape(-1, 3), a[:, -6:].reshape(-1, 3)])
    bg = np.median(edge, axis=0)
    cand = np.abs(a - bg).sum(axis=2) < tol
    seen = np.zeros((H, W), bool); q = deque()
    for x in range(W):
        for y in (0, H - 1):
            if cand[y, x]: seen[y, x] = True; q.append((y, x))
    for y in range(H):
        for x in (0, W - 1):
            if cand[y, x] and not seen[y, x]: seen[y, x] = True; q.append((y, x))
    while q:
        y, x = q.popleft()
        for yy, xx in ((y + 1, x), (y - 1, x), (y, x + 1), (y, x - 1)):
            if 0 <= yy < H and 0 <= xx < W and cand[yy, xx] and not seen[yy, xx]:
                seen[yy, xx] = True; q.append((yy, xx))
    # Background trapped inside the silhouette (between an arm and a staff, say): any big patch of
    # background colour that the edge fill couldn't reach is background too.
    left = cand & ~seen
    lab = np.zeros((H, W), np.int32); n = 0
    for sy, sx in zip(*np.nonzero(left)):
        if lab[sy, sx]: continue
        n += 1; comp = [(sy, sx)]; lab[sy, sx] = n; q = deque(comp)
        while q:
            y, x = q.popleft()
            for yy, xx in ((y + 1, x), (y - 1, x), (y, x + 1), (y, x - 1)):
                if 0 <= yy < H and 0 <= xx < W and left[yy, xx] and not lab[yy, xx]:
                    lab[yy, xx] = n; q.append((yy, xx)); comp.append((yy, xx))
        if len(comp) >= 1500:
            ys_, xs_ = zip(*comp); seen[list(ys_), list(xs_)] = True
    m = Image.fromarray(np.where(seen, 0, 255).astype(np.uint8))
    m = m.filter(ImageFilter.MinFilter(3)).filter(ImageFilter.GaussianBlur(1.2))
    al = np.asarray(m).astype(np.float32) / 255
    return a.astype(np.uint8), al

def main():
    path, slug = sys.argv[1], sys.argv[2]
    mode = sys.argv[3] if len(sys.argv) > 3 else 'full'
    out = os.path.join(os.path.dirname(__file__), '..', 'assets', 'art')
    os.makedirs(out, exist_ok=True)
    rgb, al = cut(path)
    H = al.shape[0]
    ys, xs = np.where(al > 0.5)
    y0, y1, x0, x1 = ys.min(), ys.max(), xs.min(), xs.max()
    if mode == 'bust' and y1 >= H - 3:
        f = int((y1 - y0) * 0.16)
        ramp = np.ones(H, np.float32); ramp[H - f:] = np.linspace(1, 0, f) ** 1.4
        al = al * ramp[:, None]
    img = Image.fromarray(np.dstack([rgb, (al * 255).astype(np.uint8)]), 'RGBA').crop((x0, y0, x1 + 1, y1 + 1))
    if mode == 'bust':
        img = img.resize((420, round(img.height * 420 / img.width)), Image.LANCZOS)
        img.save(os.path.join(out, slug + '-bust.webp'), quality=84, method=6)
    else:
        CW, CH, PAD = 560, 760, 10
        s = min((CH - PAD) / img.height, (CW - 2 * PAD) / img.width)
        img = img.resize((round(img.width * s), round(img.height * s)), Image.LANCZOS)
        canvas = Image.new('RGBA', (CW, CH), (0, 0, 0, 0))
        canvas.alpha_composite(img, ((CW - img.width) // 2, CH - img.height))
        canvas.save(os.path.join(out, slug + '.webp'), quality=84, method=6)
    print(slug, mode, 'content', (int(x0), int(y0), int(x1), int(y1)))

if __name__ == '__main__':
    main()
