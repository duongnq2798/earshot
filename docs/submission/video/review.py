import json, subprocess, sys, io
from PIL import Image, ImageDraw
take = sys.argv[1]
tr = json.load(open(f'clean/{take}.track.json'))
pill, tips = tr['pill'], tr['tips']
N = len(tips)
starts = [i for i in range(N) if pill[i] and (i == 0 or not pill[i - 1])]
W, H = 260, 110
def grab_many(path, frames):
    sel = '+'.join(f'eq(n\\,{n})' for n in frames)
    p = subprocess.run(['ffmpeg', '-v', 'quiet', '-i', path, '-vf', f"fps=24,select='{sel}'", '-vsync', '0', '-f', 'image2pipe', '-vcodec', 'png', '-'], capture_output=True).stdout
    ims, i = [], 0
    while True:
        j = p.find(b'\x89PNG', i + 1)
        ims.append(Image.open(io.BytesIO(p[i:j if j > 0 else None])).convert('RGB'))
        if j < 0: break
        i = j
    return ims
rows = []
for s in starts:
    fr = sorted(set(min(N - 1, max(0, s + d)) for d in (-4, 2, 12, 30, 50)))
    a, b = grab_many(f'takes/{take}.ts', fr), grab_many(f'clean/{take}.mkv', fr)
    row = Image.new('RGB', (len(fr) * (W + 4), 2 * H + 18), 'red')
    for k, n in enumerate(fr):
        x, y = tips[n]
        box = (x - 90, y - 40, x - 90 + W, y - 40 + H)
        row.paste(a[k].crop(box), (k * (W + 4), 18)); row.paste(b[k].crop(box), (k * (W + 4), 18 + H))
    ImageDraw.Draw(row).text((4, 2), f'{take} label start {s} ({s/24:.1f}s)', fill='white')
    rows.append(row)
out = Image.new('RGB', (max(r.width for r in rows), sum(r.height + 4 for r in rows)), 'black')
y = 0
for r in rows: out.paste(r, (0, y)); y += r.height + 4
out.save(f'clean/review_{take}.png'); print(take, starts, out.size)
