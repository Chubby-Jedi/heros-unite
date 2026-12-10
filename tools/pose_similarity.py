# Which consecutive pose frames are similar enough to cross-fade (the optional "blend" in battle).
#   python3 tools/pose_similarity.py <pic> <action> [threshold]
# Similar = the two silhouettes overlap by at least <threshold> (intersection / union of opaque pixels,
# default 0.72). The swap INTO the action pose is never listed: the hit frame always lands crisp.
import sys, os
import numpy as np
from PIL import Image
ART = os.path.join(os.path.dirname(__file__), '..', 'assets', 'art')

def load(pic, n):
    if n == 'idle':  # the idle picture sits at (200, 140) inside the larger pose canvas
        c = Image.new('RGBA', (960, 900), (0, 0, 0, 0))
        c.alpha_composite(Image.open(os.path.join(ART, pic + '.webp')).convert('RGBA'), (200, 140))
    else:
        c = Image.open(os.path.join(ART, f'{pic}-{n}.webp')).convert('RGBA')
    return np.asarray(c.resize((240, 225)))[..., 3] > 128

def main():
    pic, act = sys.argv[1], sys.argv[2]
    th = float(sys.argv[3]) if len(sys.argv) > 3 else 0.72
    seq = ['idle', 'anticipation', 'windup', 'release', act, 'followthrough', 'settle', 'idle']
    out = []
    for a, b in zip(seq, seq[1:]):
        A, B = load(pic, a), load(pic, b)
        iou = (A & B).sum() / (A | B).sum()
        ok = iou >= th and b != act
        print(f'{a:>13} > {b:<13} overlap {iou:.3f}{"  blend" if ok else ""}')
        if ok: out.append(f'{a}>{b}')
    print(pic, out)

if __name__ == '__main__':
    main()
