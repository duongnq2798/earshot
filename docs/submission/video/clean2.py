"""Remove the browser extension's cursor, action labels and click rings from a take, and draw an ordinary mouse pointer.

Usage: python clean2.py TAKE [--nocursor]
  reads takes/TAKE.ts, writes clean/TAKE.mkv (same size, 24 fps, starts at 0) and clean/TAKE.track.json

Pass 1 finds the extension's orange arrow and the label pill attached to it in every frame.
The mask per frame covers the arrow (and where it was 2 frames either side), the pill (5 frames either side, for its fade),
and a disc for the click ring (30 frames after a label appears). Pass 2 caches the masked area of every frame.
Pass 3 fills each masked blob from the nearest frame where that blob is clean and the ring of pixels around it matches;
if no frame matches, it inpaints. Then it draws a standard arrow pointer that moves like a hand on a mouse.
"""
import json, math, os, subprocess, sys
import numpy as np
import cv2
from scipy import ndimage

S = os.path.dirname(os.path.abspath(__file__))
W, H, FPS = 1920, 918, 24
take = sys.argv[1]
DRAW = '--nocursor' not in sys.argv
src = os.path.join(S, 'takes', take + '.ts')
os.makedirs(os.path.join(S, 'clean'), exist_ok=True)
dst = os.path.join(S, 'clean', take + ('.nocursor' if not DRAW else '') + '.mkv')


def frames():
    p = subprocess.Popen(['ffmpeg', '-v', 'quiet', '-i', src, '-vf', f'fps={FPS}', '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-'],
                         stdout=subprocess.PIPE, bufsize=W * H * 3 * 2)
    while True:
        b = p.stdout.read(W * H * 3)
        if len(b) < W * H * 3: break
        yield np.frombuffer(b, np.uint8).reshape(H, W, 3)
    p.wait()


def orange(f):
    r, g, b = (f[..., i].astype(np.int16) for i in range(3))
    m = (r >= 172) & (r <= 215) & (g >= 78) & (g <= 118) & (b >= 30) & (b <= 92)
    m[:, :6] = 0; m[:, -6:] = 0; m[:60, :] = 0; m[-6:, :] = 0; m[:108, 836:1084] = 0
    return m


# ---------- pass 1: detect ----------
track = []          # per frame: {'tip': [x, y] or None, 'pill': [x, y, w, h] or None}
prev_tip = None
for f in frames():
    m = orange(f)
    lab, _ = ndimage.label(m, structure=np.ones((3, 3), bool))
    arrows, pills = [], []
    for i, sl in enumerate(ndimage.find_objects(lab)):
        if sl is None: continue
        h, w = sl[0].stop - sl[0].start, sl[1].stop - sl[1].start
        n = int((lab[sl] == i + 1).sum())
        if 6 <= w <= 14 and 8 <= h <= 15 and 22 <= n <= 80: arrows.append((sl[1].start, sl[0].start, w, h))
        elif 36 <= w <= 160 and 15 <= h <= 27 and n >= 0.45 * w * h: pills.append((sl[1].start, sl[0].start, w, h))
    def attached(a, p): return 0 <= p[0] - a[0] <= 26 and 0 <= p[1] - a[1] <= 28
    pick, pill = None, None
    with_pill = [(a, p) for a in arrows for p in pills if attached(a, p)]
    if with_pill:
        pick, pill = with_pill[0]
    elif arrows:
        if prev_tip is None: pick = arrows[0]
        else: pick = min(arrows, key=lambda a: (a[0] - prev_tip[0]) ** 2 + (a[1] - prev_tip[1]) ** 2)
    # the same cursor sometimes shows as a plain black arrow (13 x 20 px, near-black fill, white edge)
    dark = f.max(-1) < 45
    dark[:60, :] = 0
    labd, _ = ndimage.label(dark)
    blacks = []
    for i, sl in enumerate(ndimage.find_objects(labd)):
        if sl is None: continue
        h, w = sl[0].stop - sl[0].start, sl[1].stop - sl[1].start
        if not (10 <= w <= 16 and 16 <= h <= 24): continue
        n = int((labd[sl] == i + 1).sum())
        if 80 <= n <= 170 and n < 0.65 * w * h and labd[sl][0, 0] == i + 1:
            blacks.append([int(sl[1].start), int(sl[0].start), int(w), int(h)])
    if pick is None and blacks:
        b0 = blacks[0] if prev_tip is None else min(blacks, key=lambda a: (a[0] - prev_tip[0]) ** 2 + (a[1] - prev_tip[1]) ** 2)
        pick = (b0[0] + 1, b0[1] + 1, b0[2], b0[3])
    tip = [int(pick[0]) - 1, int(pick[1]) - 1] if pick else None
    if tip: prev_tip = tip
    track.append({'tip': tip, 'pill': [int(v) for v in pill] if pill else None, 'black': blacks})
N = len(track)

# A static page element can look like an arrow; an arrow that never moves in the whole take is not the cursor.
pos = [tuple(t['tip']) for t in track if t['tip']]
if pos and len(set(pos)) == 1 and not any(t['pill'] for t in track):
    for t in track: t['tip'] = None

# hold the last known tip through gaps
last = None
tips = []
for t in track:
    if t['tip']: last = t['tip']
    tips.append(last)
first = next((t for t in tips if t), None)
tips = [t or first for t in tips]

# ---------- masks ----------
starts = [i for i in range(N) if track[i]['pill'] and (i == 0 or not track[i - 1]['pill'])]
arects = [[] for _ in range(N)]  # the arrow itself: filled roughly, then covered by the drawn pointer
rects = [[] for _ in range(N)]   # labels (with their fade), filled from frames in the same page state
discs = [[] for _ in range(N)]   # click rings
for i in range(N):
    for d in range(-1, 2):
        j = i + d
        if 0 <= j < N and track[j]['tip']:
            x, y = track[j]['tip']
            arects[i].append((x - 5, y - 5, x + 17, y + 20))
        if 0 <= j < N:
            for bx, by, bw, bh in track[j]['black']:
                arects[i].append((bx - 4, by - 4, bx + bw + 5, by + bh + 5))
    for d in range(-6, 7):
        j = i + d
        if 0 <= j < N and track[j]['pill']:
            x, y, w, h = track[j]['pill']
            rects[i].append((x - 8, y - 7, x + w + 9, y + h + 10))
for s in starts:
    pw, ph = track[s]['pill'][2], track[s]['pill'][3]
    for i in range(max(0, s - 8), min(N, s + 8)):
        for j in (i - 1, i, i + 1):
            if 0 <= j < N and track[j]['tip']:
                x, y = track[j]['tip']
                rects[i].append((x + 4, y + 4, x + 26 + pw + 9, y + 28 + ph + 10))
    x, y = tips[s]
    for i in range(max(0, s - 2), min(N, s + 46)):
        discs[i].append((x - 1, y - 3, 22))


def mask_of(i, ox=0, oy=0, gw=W, gh=H, arrow=False):
    m = np.zeros((gh, gw), np.uint8)
    for x0, y0, x1, y1 in (arects[i] if arrow else rects[i]):
        cv2.rectangle(m, (x0 - ox, y0 - oy), (x1 - ox, y1 - oy), 1, -1)
    if not arrow:
        for cx, cy, r in discs[i]:
            cv2.circle(m, (cx - ox, cy - oy), r, 1, -1)
    return m.astype(bool)


allr = [r for i in range(N) for r in rects[i] + arects[i]] + [(c[0] - c[2], c[1] - c[2], c[0] + c[2], c[1] + c[2]) for i in range(N) for c in discs[i]]
if allr:
    GX0, GY0 = max(0, min(r[0] for r in allr) - 60), max(0, min(r[1] for r in allr) - 60)
    GX1, GY1 = min(W, max(r[2] for r in allr) + 61), min(H, max(r[3] for r in allr) + 61)
else:
    GX0 = GY0 = 0; GX1, GY1 = 16, 16
GW, GH = GX1 - GX0, GY1 - GY0

# ---------- pass 2: cache the masked area of every frame ----------
cache_path = os.path.join(os.environ.get('CLEAN_CACHE', os.path.join(S, 'clean')), take + '.cache')
cache = np.lib.format.open_memmap(cache_path + '.npy', mode='w+', dtype=np.uint8, shape=(N, GH, GW, 3))
masks = np.lib.format.open_memmap(cache_path + '.m.npy', mode='w+', dtype=bool, shape=(N, GH, GW))
amask = np.lib.format.open_memmap(cache_path + '.a.npy', mode='w+', dtype=bool, shape=(N, GH, GW))
for i, f in enumerate(frames()):
    if i >= N: break
    cache[i] = f[GY0:GY1, GX0:GX1]
    masks[i] = mask_of(i, GX0, GY0, GW, GH)
    amask[i] = mask_of(i, GX0, GY0, GW, GH, arrow=True)
    # faint overlay pixels (fades, shadows): orange or pink tint near the cursor
    g = cache[i].astype(np.int16)
    # the overlay orange (198, 95, 62) over white at some opacity a; text fringes do not fit this line
    al = (255 - g[..., 1]) / 160.0
    tint = (al > 0.02) & (al < 0.98) & (np.abs(g[..., 0] - (255 - 57 * al)) < 11) & (np.abs(g[..., 2] - (255 - 193 * al)) < 13)
    lab_t, nt = ndimage.label(tint)
    if nt:
        sizes = ndimage.sum(tint, lab_t, range(1, nt + 1))
        tint = np.isin(lab_t, np.nonzero(sizes >= 6)[0] + 1)
        # colour fringes of blue or dark text sit next to that text; the overlay's fade does not
        textish = ((g[..., 2] - g[..., 0] > 40) | (g.max(-1) < 120)).astype(np.uint8)
        near_text = cv2.dilate(textish, np.ones((5, 5), np.uint8)).astype(bool)
        lab_t, nt = ndimage.label(tint)
        if nt:
            frac = ndimage.mean(near_text, lab_t, range(1, nt + 1))
            tint = np.isin(lab_t, np.nonzero(np.asarray(frac) < 0.5)[0] + 1)
    near = np.zeros((GH, GW), np.uint8)
    for j in range(max(0, i - 2), min(N, i + 3)):
        if track[j]['tip']:
            x, y = track[j]['tip']
            cv2.rectangle(near, (x - 34 - GX0, y - 34 - GY0), (x + 135 - GX0, y + 58 - GY0), 1, -1)
    tint &= near.astype(bool)
    if tint.any():
        masks[i] |= cv2.dilate(tint.astype(np.uint8), np.ones((5, 5), np.uint8)).astype(bool)
    masks[i] |= amask[i]
cache.flush()
DBGT = set(int(v) for v in os.environ.get('DBG_T', '').split(',') if v)
DBG = [int(v) for v in os.environ.get('DBG_FRAMES', '').split(',') if v]
for i in DBG:
    img = cache[i].copy(); img[masks[i] & ~amask[i]] = (img[masks[i] & ~amask[i]] * 0.4 + np.array([0, 255, 0]) * 0.6).astype(np.uint8)
    img[amask[i]] = (img[amask[i]] * 0.4 + np.array([255, 0, 255]) * 0.6).astype(np.uint8)
    print('G origin', GX0, GY0); cv2.imwrite(os.path.join(S, 'clean', f'mask_{take}_{i}.png'), cv2.cvtColor(img, cv2.COLOR_RGB2BGR))
if DBG and os.environ.get('DBG_ONLY'): sys.exit(0)

# ---------- pointer path: a hand moves the mouse over 0.3 to 0.7 s and arrives when the extension's cursor did ----------
path = [None] * N
segs = []   # (start, end, pos) stationary runs
i = 0
while i < N:
    j = i
    while j + 1 < N and abs(tips[j + 1][0] - tips[i][0]) <= 3 and abs(tips[j + 1][1] - tips[i][1]) <= 3: j += 1
    segs.append((i, j, tuple(tips[i])))
    i = j + 1
# merge the extension's 3-4 frame glides into the run they lead to
runs = []
for s in segs:
    if runs and s[1] - s[0] < 3 and runs[-1][1] - runs[-1][0] >= 3:
        runs.append(s); continue
    runs.append(s)
stat = [r for r in runs if r[1] - r[0] >= 3] or runs
for k, (a, b, p) in enumerate(stat):
    for t in range(a, b + 1): path[t] = p
for k in range(1, len(stat)):
    pa, pb = stat[k - 1], stat[k]
    p0, p1 = np.array(pa[2], float), np.array(pb[2], float)
    dist = float(np.hypot(*(p1 - p0)))
    dur = int(round(FPS * min(0.7, max(0.3, 0.22 + dist / 1700))))
    arrive = pb[0]
    begin = max(pa[0] + 4, arrive - dur)
    n = max(1, arrive - begin)
    nrm = np.array([-(p1 - p0)[1], (p1 - p0)[0]]) / (dist or 1)
    for t in range(begin, arrive):
        u = (t - begin) / n
        e = u * u * (3 - 2 * u)
        q = p0 + (p1 - p0) * e + nrm * (0.07 * dist) * math.sin(math.pi * u)
        path[t] = (int(round(q[0])), int(round(q[1])))
for t in range(N):
    if path[t] is None: path[t] = path[t - 1] if t else tuple(tips[0])


def pointer_sprite():
    k = 4
    pts = [(x * 1.22, y * 1.22) for x, y in [(0, 0), (0, 16.5), (4.1, 12.6), (6.9, 19.0), (9.4, 17.9), (6.7, 11.7), (12.0, 11.7)]]
    big = np.zeros((30 * k, 21 * k, 4), np.uint8)
    poly = np.array([[(x + 1.5) * k, (y + 1.5) * k] for x, y in pts], np.int32)
    shadow = np.zeros(big.shape[:2], np.uint8)
    cv2.fillPoly(shadow, [poly + int(1.2 * k)], 255)
    shadow = cv2.GaussianBlur(shadow, (0, 0), 1.3 * k)
    big[..., 3] = (shadow * 0.28).astype(np.uint8)
    body = np.zeros(big.shape[:2], np.uint8); cv2.fillPoly(body, [poly], 255)
    edge = np.zeros(big.shape[:2], np.uint8); cv2.polylines(edge, [poly], True, 255, int(1.15 * k), cv2.LINE_AA)
    fill = np.zeros(big.shape[:2], np.uint8); cv2.fillPoly(fill, [poly], 255); fill = cv2.erode(fill, np.ones((k, k), np.uint8))
    a = np.maximum(big[..., 3], body)
    rgb = np.zeros(big.shape[:2] + (3,), np.float32)
    white = (fill > 0) & (edge == 0)
    rgb[white] = 255
    big[..., :3] = rgb.astype(np.uint8)
    big[..., 3] = a
    small = cv2.resize(big, (21, 30), interpolation=cv2.INTER_AREA)
    return small, (1, 1)


SPR, OFF = pointer_sprite()


def draw_pointer(img, x, y):
    x0, y0 = x - OFF[0], y - OFF[1]
    h, w = SPR.shape[:2]
    xa, ya, xb, yb = max(0, x0), max(0, y0), min(W, x0 + w), min(H, y0 + h)
    if xa >= xb or ya >= yb: return
    s = SPR[ya - y0:yb - y0, xa - x0:xb - x0].astype(np.float32)
    al = s[..., 3:4] / 255.0
    roi = img[ya:yb, xa:xb].astype(np.float32)
    img[ya:yb, xa:xb] = (roi * (1 - al) + s[..., :3] * al).astype(np.uint8)


# ---------- pass 3: fill and write ----------
enc = subprocess.Popen(['ffmpeg', '-v', 'error', '-y', '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-s', f'{W}x{H}', '-r', str(FPS), '-i', '-',
                        '-c:v', 'libx264', '-preset', 'medium', '-crf', '12', '-pix_fmt', 'yuv420p', dst], stdin=subprocess.PIPE)
K5 = np.ones((11, 11), np.uint8)
SEARCH = 1500
prev_choice = {}
stats = {'exact': 0, 'blended': 0, 'inpainted': 0}


def score(src, mc, ring, here):
    """Mismatch of the ring around a blob: share of clearly different pixels (x100) plus a little of the mean difference."""
    rr = ring & ~mc
    if rr.sum() < 0.4 * ring.sum(): return None
    d = np.abs(src.astype(np.int16)[rr] - here[rr]).max(-1)
    return 100.0 * float((d > 36).mean()) + 0.15 * float(d.mean())


def feather_copy(reg, src, part):
    """Copy src over part fully, and fade it out over a 2 px band just outside part, which is already clean."""
    out_d = cv2.distanceTransform((~part).astype(np.uint8), cv2.DIST_L2, 3)
    al = np.where(part, 1.0, np.clip(1 - out_d / 3.0, 0, 1) * 0.6)[..., None]
    reg[:] = (reg * (1 - al) + src * al).astype(np.uint8)


def ctxdiff(t, c, y0, y1, x0, x1, sh):
    """Mean difference over a wide context around the blob (both frames' masks left out): same layout scores low."""
    P = 40
    dx, dy = sh
    ty0, ty1, tx0, tx1 = max(0, y0 - P, -dy), min(GH, y1 + P, GH - dy), max(0, x0 - P, -dx), min(GW, x1 + P, GW - dx)
    keep = ~masks[t, ty0:ty1, tx0:tx1] & ~masks[c, ty0 + dy:ty1 + dy, tx0 + dx:tx1 + dx]
    if keep.sum() < 100: return 1e9
    a = cache[t, ty0:ty1, tx0:tx1].astype(np.int16); b = cache[c, ty0 + dy:ty1 + dy, tx0 + dx:tx1 + dx].astype(np.int16)
    return float(np.abs(a - b).max(-1)[keep].mean())


def ctxdiff_pair(a, box, c, sh):
    y0, y1, x0, x1 = box
    if y0 < 0 or x0 < 0 or y1 > GH or x1 > GW: return 1e9
    return ctxdiff(a, c, y0, y1, x0, x1, sh)


def tshift(t, c, y0, y1, x0, x1):
    """Where the area around the blob in frame t sits in frame c (dx, dy), by masked template matching on a wide context."""
    P, R = 56, 80
    ty0, ty1, tx0, tx1 = max(0, y0 - P), min(GH, y1 + P), max(0, x0 - P), min(GW, x1 + P)
    sy0, sy1, sx0, sx1 = max(0, ty0 - R), min(GH, ty1 + R), max(0, tx0 - R), min(GW, tx1 + R)
    tm = (~masks[t, ty0:ty1, tx0:tx1]).astype(np.float32)
    if tm.sum() < 0.5 * tm.size: return None
    img = cache[c, sy0:sy1, sx0:sx1].astype(np.float32)
    res = cv2.matchTemplate(img, cache[t, ty0:ty1, tx0:tx1].astype(np.float32), cv2.TM_SQDIFF, mask=np.repeat(tm[..., None], 3, 2))
    _, _, loc, _ = cv2.minMaxLoc(res)
    return (sx0 + loc[0] - tx0, sy0 + loc[1] - ty0)


for t, f in enumerate(frames()):
    if t >= N: break
    out = f.copy()
    M = masks[t]
    if M.any():
        crop = cache[t].copy()
        rest = M
        lab, n = ndimage.label(rest)
        choice = {}
        for ci, sl in enumerate(ndimage.find_objects(lab)):
            y0, y1 = max(0, sl[0].start - 8), min(GH, sl[0].stop + 8)
            x0, x1 = max(0, sl[1].start - 8), min(GW, sl[1].stop + 8)
            comp = lab[y0:y1, x0:x1] == ci + 1
            ring = cv2.dilate(comp.astype(np.uint8), K5).astype(bool) & ~M[y0:y1, x0:x1]
            here = cache[t, y0:y1, x0:x1].astype(np.int16)
            key = (round((x0 + x1) / 80), round((y0 + y1) / 80))
            reg = crop[y0:y1, x0:x1]
            remaining = comp.copy()
            used = []
            prev = prev_choice.get(key, [])
            order = list(prev) + [c for d in range(1, SEARCH) for c in (t - d, t + d) if 0 <= c < N and c not in prev]
            best_b = None
            dbg = []
            for c in order:
                if not remaining.any() or len(used) >= 6: break
                mc = masks[c, y0:y1, x0:x1]
                cover = remaining & ~mc
                if cover.sum() < max(4, 0.12 * remaining.sum()): continue
                sc = score(cache[c, y0:y1, x0:x1], mc, ring, here)
                if t in DBGT and c in range(t - 70, t + 70) and len(dbg) < 60: dbg.append((c, None if sc is None else round(sc, 1), int(cover.sum()), int(remaining.sum())))
                if sc is None: continue
                if sc <= 2.5 and ctxdiff(t, c, y0, y1, x0, x1, (0, 0)) < 3.0:
                    reg[cover] = cache[c, y0:y1, x0:x1][cover]
                    if t in DBGT: print('   A-src', t, c, round(sc, 1), int(cover.sum()), 'bbox', [int(v) for v in (np.nonzero(cover)[1].min() + x0 + GX0, np.nonzero(cover)[0].min() + y0 + GY0, np.nonzero(cover)[1].max() + x0 + GX0, np.nonzero(cover)[0].max() + y0 + GY0)])
                    remaining &= ~cover
                    used.append(c)
                elif not (mc & remaining).any() and (best_b is None or sc < best_b[0]):
                    best_b = (sc, c)
            if used: stats['exact'] += 1
            if remaining.any():
                # tier B: frames where parts of it are uncovered, at its own place or where the page moved it to; best match first
                cands = []
                tried = {-1: 0, 1: 0}
                need = remaining.sum()
                for d in range(1, SEARCH):
                    for c in (t - d, t + d):
                        if not (0 <= c < N): continue
                        side = -1 if c < t else 1
                        if tried[side] >= 14: continue
                        sh = tshift(t, c, y0, y1, x0, x1)
                        if sh is None: continue
                        dx, dy = sh
                        if y0 + dy < 0 or x0 + dx < 0 or y1 + dy > GH or x1 + dx > GW: continue
                        if (remaining & ~masks[c, y0 + dy:y1 + dy, x0 + dx:x1 + dx]).sum() < 0.15 * need: continue
                        tried[side] += 1
                        cands.append((c, sh))
                    if tried[-1] >= 14 and tried[1] >= 14: break
                clean_n = {-1: 0, 1: 0}
                for d in range(1, SEARCH):
                    for c in (t - d, t + d):
                        if not (0 <= c < N): continue
                        side = -1 if c < t else 1
                        if clean_n[side] >= 3 or masks[c, y0:y1, x0:x1][remaining].any(): continue
                        sh = tshift(t, c, y0, y1, x0, x1)
                        if sh is None: continue
                        clean_n[side] += 1
                        cands.append((c, sh))
                    if clean_n[-1] >= 3 and clean_n[1] >= 3: break
                if t in DBGT: print("  cands", t, cands[-8:])
                if best_b: cands.append((best_b[1], (0, 0)))
                scored = []
                for c, (dx, dy) in cands:
                    sy0, sy1, sx0, sx1 = y0 + dy, y1 + dy, x0 + dx, x1 + dx
                    if sy0 < 0 or sx0 < 0 or sy1 > GH or sx1 > GW: continue
                    mc = masks[c, sy0:sy1, sx0:sx1]
                    sc = score(cache[c, sy0:sy1, sx0:sx1], mc, ring, here)
                    if t in DBGT and c > 160: print("   sc", c, (dx, dy), sc, int(ring.sum()), int((ring & ~mc).sum()))
                    if sc is not None and sc < 40 and ctxdiff(t, c, y0, y1, x0, x1, (dx, dy)) < 6.0: scored.append((sc, abs(c - t), c, (dx, dy)))
                scored.sort()
                if t in DBGT: print("  tierB", t, [(round(a,1),c,sh) for a,_,c,sh in scored[:30]])
                fill = reg.copy(); got = np.zeros_like(remaining)
                cut = max(7.0, 3.0 * scored[0][0]) if scored else 0
                for rnd in (0, 1):
                    if rnd == 0 or not scored:
                        seq = scored
                    else:
                        # the rest should look like the best source, which has this page's layout
                        s0, (bx, by) = scored[0][2], scored[0][3]
                        def like_best(e):
                            c, (dx, dy) = e[2], e[3]
                            return ctxdiff_pair(s0, (y0 + by, y1 + by, x0 + bx, x1 + bx), c, (dx - bx, dy - by))
                        seq = [e for e in sorted(scored, key=like_best) if like_best(e) < 4]
                        if t in DBGT: print("   like", [(e[2], round(like_best(e), 1)) for e in seq[:40]])
                    for sc, _, c, (dx, dy) in seq:
                        if rnd == 0 and sc > cut: break
                        mc = masks[c, y0 + dy:y1 + dy, x0 + dx:x1 + dx]
                        cover = remaining & ~got & ~mc
                        if not cover.any(): continue
                        fill[cover] = cache[c, y0 + dy:y1 + dy, x0 + dx:x1 + dx][cover]
                        if t in DBGT: print('   B-src', t, 'rnd', rnd, c, (dx, dy), round(sc, 1), int(cover.sum()), 'bbox', [int(v) for v in (np.nonzero(cover)[1].min() + x0 + GX0, np.nonzero(cover)[0].min() + y0 + GY0, np.nonzero(cover)[1].max() + x0 + GX0, np.nonzero(cover)[0].max() + y0 + GY0)])
                        got |= cover; used.append(c)
                        if (remaining & ~got).sum() == 0: break
                    if (remaining & ~got).sum() == 0: break
                if got.any():
                    feather_copy(reg, fill, got)
                    remaining &= ~got; stats['blended'] += 1
            if remaining.any():
                reg[:] = cv2.inpaint(np.ascontiguousarray(reg), remaining.astype(np.uint8) * 255, 5, cv2.INPAINT_TELEA)
                stats['inpainted'] += 1
            if t in DBGT: print('t', t, 'comp', (x0 + GX0, y0 + GY0, x1 + GX0, y1 + GY0), 'used', used, 'best_b', best_b, 'left', int(remaining.sum()), dbg[:40])
            choice[key] = used
        prev_choice = choice
        out[GY0:GY1, GX0:GX1] = crop
    if DRAW: draw_pointer(out, *path[t])
    enc.stdin.write(out.tobytes())
enc.stdin.close(); enc.wait()
json.dump({'fps': FPS, 'tips': tips, 'path': path, 'pill': [t['pill'] for t in track]}, open(os.path.join(S, 'clean', take + '.track.json'), 'w'))
import gc
del cache, masks, amask; gc.collect()
for ext in ('.npy', '.m.npy', '.a.npy'):
    try: os.remove(cache_path + ext)
    except OSError: pass
print(take, 'G', (GX0, GY0, GW, GH), 'frames', N, 'cursor frames', sum(1 for t in track if t['tip']), 'label starts', len(starts), stats)
