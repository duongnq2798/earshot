"""Cut the live takes into silent 1920x1080 scene clips for the Remotion edit."""
import json, os, subprocess, sys
S = os.path.dirname(os.path.abspath(__file__))
T = os.path.join(S, 'takes')
OUT = os.path.join(S, 'remotion', 'public', 'clips'); os.makedirs(OUT, exist_ok=True)
TMP = os.path.join(S, 'build'); os.makedirs(TMP, exist_ok=True)
FPS = 30
LEAD, TAIL = 0.5, 0.9
# The extension draws a "Claude is working here" badge over the Jira search box (take x 852-1068, y 59-103).
PATCH = "[0:v]split[m][c];[c]crop=240:52:606:59[p];[m][p]overlay=840:59[v0]"
STD = (None, 61, 1483, 834)
def box(x, y=61, w=1483, h=834): return (x, y, w, h)
URL_BLUR = (1585, 282, 335, 34)  # Rovo "Referencing <site address>" line
LIVE = {
    's03-blindspots': [('s03-blindspots', 3, 29.5, 1, box(3))],
    's04-panel': [('s04-panel', 0.5, 8.5, 1, box(322)), ('s04-panel', 8.5, 18.5, 1, box(322)), ('s04-panel', 19.5, 28, 1, box(322))],
    's05-view': [('s04-panel', 36.5, 53, 1, box(322))],
    's06-live': [('s06-live2', 1.5, 9.75, 1, box(322)), ('s06-live2', 9.75, 34, 6.0625, box(322)), ('s06-live2', 34, 45, 1, box(322))],
    's07-rovo': [('s07-rovo', 5, 13, 2, box(1476, 61, 444, 834)), ('s07-rovo', 22, 30, 2, box(1476, 61, 444, 834), URL_BLUR), ('s07-rovo', 30, 46, 5, box(1476, 61, 444, 834), URL_BLUR),
                 ('s07-rovo', 60, 72, 2, box(1476, 61, 444, 834)), ('s07-rovo', 84, 92, 2.5, box(1476, 61, 444, 834)), ('s07-rovo', 92, 104, 5, box(1476, 61, 444, 834)),
                 ('s07-rovo', 104, 120, 2.5, box(1476, 61, 444, 834)), ('s07-rovo', 126, 136, 2, box(1476, 61, 444, 834))],
    's08-admin': [('s08-admin', 3.5, 8, 1, box(336, 58, 1120, 630)), ('s08-admin', 9, 14.5, 1, box(336, 58, 1120, 630)), ('s08-admin', 15.5, 20.5, 1, box(328, 58, 1529, 860))],
}
def dur(p): return float(subprocess.check_output(['ffprobe', '-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', p]).decode().strip())
def run(cmd):
    r = subprocess.run(cmd, capture_output=True, text=True)
    if r.returncode: sys.exit(r.stderr[-2000:])
SIZE = {'s07-rovo': (552, 1036)}
meta = {}
only = sys.argv[1:]
for sid, segs in LIVE.items():
    if only and sid not in only: continue
    parts = []
    for i, seg in enumerate(segs):
        take, a, b, sp, (x, y, w, h) = seg[:5]
        pre = PATCH
        if len(seg) > 5:
            bx, by, bw, bh = seg[5]
            pre += f";[v0]split[q][r];[r]crop={bw}:{bh}:{bx}:{by},boxblur=luma_radius=14:luma_power=2:chroma_radius=7:chroma_power=2[bl];[q][bl]overlay={bx}:{by}[v0]"
        ow, oh = SIZE.get(sid, (1920, 1080))
        vf = f"{pre};[v0]trim={a}:{b},setpts=(PTS-STARTPTS)/{sp},crop={w}:{h}:{x}:{y},scale={ow}:{oh}:flags=lanczos,setsar=1,fps={FPS}[v]"
        out = os.path.join(TMP, f'{sid}-{i}.mp4')
        run(['ffmpeg', '-y', '-hide_banner', '-loglevel', 'error', '-i', os.path.join(T, take + '.ts'), '-filter_complex', vf,
             '-map', '[v]', '-an', '-c:v', 'libx264', '-preset', 'medium', '-crf', '16', '-pix_fmt', 'yuv420p', out])
        parts.append(out)
    lst = os.path.join(TMP, f'{sid}-list.txt')
    open(lst, 'w').write(''.join(f"file '{p}'\n" for p in parts))
    raw = os.path.join(TMP, f'{sid}-raw.mp4')
    run(['ffmpeg', '-y', '-hide_banner', '-loglevel', 'error', '-f', 'concat', '-safe', '0', '-i', lst, '-c', 'copy', raw])
    need = LEAD + dur(os.path.join(S, 'vo', sid + '.mp3')) + TAIL
    have = dur(raw); length = max(need, have); pad = max(0.0, need - have)
    final = os.path.join(OUT, f'{sid}.mp4')
    run(['ffmpeg', '-y', '-hide_banner', '-loglevel', 'error', '-i', raw, '-vf', f"tpad=stop_mode=clone:stop_duration={pad:.3f},trim=0:{length:.3f},setpts=PTS-STARTPTS",
         '-an', '-c:v', 'libx264', '-preset', 'medium', '-crf', '16', '-pix_fmt', 'yuv420p', '-r', str(FPS), final])
    meta[sid] = {'length': round(dur(final), 3), 'footage': round(have, 3), 'segments': [list(s[1:4]) for s in segs]}
    print(sid, meta[sid]['length'], 'footage', round(have, 2), 'need', round(need, 2))
mp = os.path.join(S, 'remotion', 'public', 'clips.json')
old = json.load(open(mp)) if os.path.exists(mp) else {}
old.update(meta); json.dump(old, open(mp, 'w'), indent=1)
