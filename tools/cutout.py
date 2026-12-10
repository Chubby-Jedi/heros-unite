# Cut a character render off its flat light background and save it as a game sprite.
#   python3 tools/cutout.py <image> <slug> [full|bust]
# full: full-body fighter, placed feet-down on a shared 560x760 canvas -> assets/art/<slug>.webp
# pose: python3 tools/cutout.py <pose image> <slug> pose <name> <idle source image>
#       -> assets/art/<slug>-<name>.webp, sized with the idle picture's scale and feet lined up with it,
#          so the frames swap in place (works when the pose was drawn at the same zoom as the idle picture)
# bust: head-and-shoulders render, bottom faded out                  -> assets/art/<slug>-bust.webp (for face crops)
# Needs Pillow and numpy. The background is found by flood-filling from the image edges, so light colours
# inside the character are kept.
import sys, os
from collections import deque
import numpy as np
from PIL import Image, ImageFilter

def components(mask):
    # 4-connected labels, pure numpy+BFS (no scipy here)
    H, W = mask.shape; lab = np.zeros((H, W), np.int32); sizes = [0]
    for sy, sx in zip(*np.nonzero(mask)):
        if lab[sy, sx]: continue
        n = len(sizes); lab[sy, sx] = n; q = deque([(sy, sx)]); c = 1
        while q:
            y, x = q.popleft()
            for yy, xx in ((y + 1, x), (y - 1, x), (y, x + 1), (y, x - 1)):
                if 0 <= yy < H and 0 <= xx < W and mask[yy, xx] and not lab[yy, xx]:
                    lab[yy, xx] = n; q.append((yy, xx)); c += 1
        sizes.append(c)
    return lab, np.array(sizes)

def from_alpha(im):
    # The picture already has a transparent background: keep its alpha, drop the faint haze
    # (alpha of a few percent) and loose specks, and stretch the nearly-opaque body to fully opaque.
    a = np.asarray(im).astype(np.float32)
    al = np.clip((a[..., 3] - 12) / (240 - 12), 0, 1)
    lab, sizes = components(al > 0.3)
    keep = np.isin(lab, np.nonzero(sizes >= max(400, sizes.max() * 0.004))[0]) & (lab > 0)
    near = np.asarray(Image.fromarray((keep * 255).astype(np.uint8)).filter(ImageFilter.MaxFilter(7))) > 0
    return a[..., :3].astype(np.uint8), al * near

def cut(path, tol=30):
    src = Image.open(path)
    if src.mode in ('RGBA', 'LA') or 'transparency' in src.info:
        src = src.convert('RGBA')
        if (np.asarray(src)[..., 3] < 8).mean() > 0.2: return from_alpha(src)
    im = src.convert('RGB')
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

CW, CH, PAD = 560, 760, 10
PX, PT = 200, 140   # pose canvas padding

def fit(al):
    ys, xs = np.where(al > 0.5)
    y0, y1, x0, x1 = ys.min(), ys.max(), xs.min(), xs.max()
    return y0, y1, x0, x1, min((CH - PAD) / (y1 - y0 + 1), (CW - 2 * PAD) / (x1 - x0 + 1))

def feet_x(al, y1):
    band = al[max(0, y1 - int(al.shape[0] * 0.04)):y1 + 1] > 0.5   # the bottom few rows: boots
    xs = np.where(band.any(0))[0]
    return (xs.min() + xs.max()) / 2

def pose(path, slug, name, ref, out):
    _, ral = cut(ref)
    ry0, ry1, rx0, rx1, s = fit(ral)
    # where the idle picture's feet ended up on the canvas
    rw = round((rx1 - rx0 + 1) * s); cx = (CW - rw) // 2 + (feet_x(ral, ry1) - rx0) * s
    rgb, al = cut(path)
    ys, xs = np.where(al > 0.5)
    y0, y1, x0, x1 = ys.min(), ys.max(), xs.min(), xs.max()
    fx = feet_x(al, y1)
    img = Image.fromarray(np.dstack([rgb, (al * 255).astype(np.uint8)]), 'RGBA').crop((x0, y0, x1 + 1, y1 + 1))
    img = img.resize((max(1, round(img.width * s)), max(1, round(img.height * s))), Image.LANCZOS)
    # pose canvas is the idle canvas plus room around it (PX each side, PT on top) for reaching arms and spell fx;
    # style.css places .pose with the matching negative offsets so the shared area lines up
    W, H = CW + 2 * PX, CH + PT
    left = round(cx - (fx - x0) * s) + PX
    layer = Image.new('RGBA', (W + 2 * img.width, H + img.height), (0, 0, 0, 0))
    layer.alpha_composite(img, (left + img.width, H - img.height + img.height))
    canvas = layer.crop((img.width, img.height, img.width + W, img.height + H))
    canvas.save(os.path.join(out, f'{slug}-{name}.webp'), quality=84, method=6)
    print(slug, name, 'scale', round(s, 3), 'left', left, 'CLIPPED' if left < 0 or left + img.width > W or img.height > H else '')

def main():
    path, slug = sys.argv[1], sys.argv[2]
    mode = sys.argv[3] if len(sys.argv) > 3 else 'full'
    out = os.path.join(os.path.dirname(__file__), '..', 'assets', 'art')
    os.makedirs(out, exist_ok=True)
    if mode == 'pose':
        return pose(path, slug, sys.argv[4], sys.argv[5], out)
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
        s = min((CH - PAD) / img.height, (CW - 2 * PAD) / img.width)
        img = img.resize((round(img.width * s), round(img.height * s)), Image.LANCZOS)
        canvas = Image.new('RGBA', (CW, CH), (0, 0, 0, 0))
        canvas.alpha_composite(img, ((CW - img.width) // 2, CH - img.height))
        canvas.save(os.path.join(out, slug + '.webp'), quality=84, method=6)
    print(slug, mode, 'content', (int(x0), int(y0), int(x1), int(y1)))

if __name__ == '__main__':
    main()
