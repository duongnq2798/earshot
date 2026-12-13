"""Remove the Chrome tooltip sliver from the top edge of the s04-pw take (take x 1692-1809, y 59-74; ffmpeg crops start on even rows, first 24.5 s).
The patch is the same area from a frame without the tooltip, matched per frame to the neighbouring header (handles the dialog's dimming)."""
import subprocess, numpy as np, sys, os
S = os.path.dirname(os.path.abspath(__file__))
src, dst = os.path.join(S, 'takes', 's04-pw.ts'), os.path.join(S, 'clean', 's04-pw.mkv')
W, H, FPS = 1920, 918, 24
X0, X1, Y0, Y1 = 1692, 1810, 59, 75
RX0, RX1 = 1560, 1690          # reference strip to the left, same rows
def frames():
    p = subprocess.Popen(['ffmpeg', '-v', 'error', '-i', src, '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-'], stdout=subprocess.PIPE)
    while True:
        b = p.stdout.read(W * H * 3)
        if len(b) < W * H * 3: break
        yield np.frombuffer(b, np.uint8).reshape(H, W, 3).copy()
ref = None
for i, f in enumerate(frames()):
    if i == int(30 * FPS): ref = f; break
clean_patch = ref[Y0:Y1, X0:X1].astype(np.float32); clean_ring = ref[Y0:Y1, RX0:RX1].astype(np.float32)
enc = subprocess.Popen(['ffmpeg', '-v', 'error', '-y', '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-s', f'{W}x{H}', '-r', str(FPS), '-i', '-',
                       '-c:v', 'libx264', '-preset', 'medium', '-crf', '12', '-pix_fmt', 'yuv420p', dst], stdin=subprocess.PIPE)
n = 0
for i, f in enumerate(frames()):
    if i < int(24.6 * FPS):
        ring = f[Y0:Y1, RX0:RX1].astype(np.float32)
        out = np.empty_like(clean_patch)
        for c in range(3):
            A = np.stack([clean_ring[..., c].ravel(), np.ones(clean_ring[..., c].size)], 1)
            s, o = np.linalg.lstsq(A, ring[..., c].ravel(), rcond=None)[0]
            out[..., c] = clean_patch[..., c] * s + o
        f[Y0:Y1, X0:X1] = np.clip(out, 0, 255).astype(np.uint8); n += 1
    enc.stdin.write(f.tobytes())
enc.stdin.close(); enc.wait()
print('patched frames', n, '->', dst)
