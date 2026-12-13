// Scene 4/5 retake: Playwright drives the page, a drawn Windows pointer follows the mouse, ffmpeg records the screen.
// node rec.mjs dry   -> opens the draft, screenshots, presses Cancel (posts nothing)
// node rec.mjs take  -> full take, posts the reply
import { chromium } from 'playwright';
import { spawn, execFileSync } from 'node:child_process';
import { readFileSync, writeFileSync } from 'node:fs';
import { SITE } from './site.mjs';
const MODE = process.argv[2] || 'dry';
const HERE = new URL('.', import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1');
const ptr = 'data:image/png;base64,' + readFileSync(HERE + 'pointer.png').toString('base64');
const b = await chromium.connectOverCDP('http://127.0.0.1:9333');
const page = b.contexts()[0].pages()[0];
const sleep = (ms) => page.waitForTimeout(ms);
const log = [];
let T0 = Date.now();
const mark = (what) => { const t = (Date.now() - T0) / 1000; log.push([t, what]); console.log(t.toFixed(2), what); };

await page.goto(SITE + '/browse/FERN2-9');
const panel = page.getByTestId('issue-view-ecosystem.forge.collapsed-section-wrapper').filter({ hasText: /Warnings \(/ });
await panel.getByText(/^Warnings \(1\)$/).waitFor({ timeout: 60000 });
await sleep(3000);
// Scroll the request so the Earshot tabs sit where they were in the first take (page y 297).
for (let k = 0; k < 6; k++) {
  const bb = await panel.getByText(/^Warnings \(1\)$/).boundingBox();
  const d = Math.round(bb.y + bb.height / 2 - 297);
  if (Math.abs(d) < 2) break;
  await panel.evaluate((node, dy) => {
    let a = node.parentElement;
    while (a && !(a.scrollHeight > a.clientHeight + 4 && /auto|scroll/.test(getComputedStyle(a).overflowY))) a = a.parentElement;
    (a || document.scrollingElement).scrollTop += dy;
  }, d);
  await sleep(700);
}
await sleep(1500);

// Drawn pointer, same sprite as the cleaned scenes (tip at 1,1).
let cur = { x: 960, y: 470 };
await page.evaluate(({ src, x, y }) => {
  document.getElementById('__ptr')?.remove();
  const i = document.createElement('img'); i.id = '__ptr'; i.src = src;
  Object.assign(i.style, { position: 'fixed', left: '0', top: '0', width: '21px', height: '30px', zIndex: '2147483647', pointerEvents: 'none', transform: `translate(${x - 1}px,${y - 1}px)` });
  document.documentElement.appendChild(i);
}, { src: ptr, x: cur.x, y: cur.y });
await page.mouse.move(cur.x, cur.y);
const put = (x, y) => Promise.all([page.mouse.move(x, y), page.evaluate(([x, y]) => { document.getElementById('__ptr').style.transform = `translate(${x - 1}px,${y - 1}px)`; }, [x, y])]);
async function moveTo(x, y, slow = 1) {
  const dx = x - cur.x, dy = y - cur.y, dist = Math.hypot(dx, dy);
  const dur = Math.min(0.9, Math.max(0.35, 0.25 + dist / 1500)) * slow * 1000;
  const nx = dist ? -dy / dist : 0, ny = dist ? dx / dist : 0, bend = 0.06 * dist;
  const t0 = Date.now();
  for (;;) {
    const s = Math.min(1, (Date.now() - t0) / dur), e = s * s * (3 - 2 * s), a = bend * Math.sin(Math.PI * s);
    await put(Math.round(cur.x + dx * e + nx * a), Math.round(cur.y + dy * e + ny * a));
    if (s >= 1) break;
    await sleep(14);
  }
  cur = { x, y };
}
async function click() { await page.mouse.down(); await sleep(90); await page.mouse.up(); }
const centre = async (loc, fx = 0.5, fy = 0.5) => { const bb = await loc.boundingBox(); return [Math.round(bb.x + bb.width * fx), Math.round(bb.y + bb.height * fy)]; };
const until = async (t) => { const w = T0 + t * 1000 - Date.now(); if (w > 0) await sleep(w); };

let ff = null;
if (MODE === 'take') {
  execFileSync('powershell', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', HERE + 'front2.ps1']);
  execFileSync('powershell', ['-NoProfile', '-Command', 'Add-Type -AssemblyName System.Windows.Forms; [System.Windows.Forms.Cursor]::Position = New-Object System.Drawing.Point(1919,1079)']);
  await sleep(800);
  ff = spawn('ffmpeg', ['-hide_banner', '-loglevel', 'error', '-y', '-f', 'gdigrab', '-framerate', '24', '-draw_mouse', '0', '-offset_x', '0', '-offset_y', '31', '-video_size', '1920x918', '-i', 'desktop',
    '-c:v', 'libx264', '-preset', 'ultrafast', '-tune', 'zerolatency', '-crf', '16', '-pix_fmt', 'yuv420p', '-f', 'mpegts', HERE + '../video/takes/s04-pw.ts'], { stdio: ['pipe', 'inherit', 'inherit'] });
  await sleep(1500);
}
T0 = Date.now(); mark('start');

// 0-8.5 s: read the warning, then rest on the button.
const [tx, ty] = await centre(panel.getByText(/won't see this/), 0.35, 0.5);
await until(0.6); await moveTo(tx, ty, 1.4); mark('on title');
const reasons = panel.getByText(/^· /);
const n = await reasons.count();
await until(2.6); if (n) { const [rx, ry] = await centre(reasons.nth(0), 0.55, 0.5); await moveTo(rx, ry, 1.3); }
await until(4.4); if (n > 2) { const [rx, ry] = await centre(reasons.nth(n - 1), 0.5, 0.5); await moveTo(rx, ry, 1.3); }
const postBtn = panel.getByRole('button', { name: 'Post as reply to customer' });
const [bx, by] = await centre(postBtn, 0.45, 0.55);
await until(6.8); await moveTo(bx, by, 1.2); mark('on button');
await until(8.5); await click(); mark('click post as reply');

// 8.5-19.5 s: the draft.
const df = page.getByRole('dialog');
await df.getByText(/^Left out for the customer/).waitFor();
await sleep(400);
const ta = df.locator('textarea');
const [ax, ay] = await centre(ta, 0.62, 0.22);
await until(10.3); await moveTo(ax, ay, 1.4); mark('on draft');
const [lx, ly] = await centre(df.getByText(/^Left out for the customer/), 0.5, 0.5);
await until(13.3); await moveTo(lx, ly, 1.3); mark('on left out');
const dPost = df.getByRole('button', { name: 'Post as reply to customer' });
const [px, py] = await centre(dPost, 0.5, 0.55);
await until(16.4); await moveTo(px, py, 1.2); mark('on dialog post');
if (MODE !== 'take') {
  await page.screenshot({ path: HERE + 'dry-dialog.png' });
  const [cx, cy] = await centre(df.getByRole('button', { name: 'Cancel' }));
  await moveTo(cx, cy); await click(); mark('cancel (dry run)');
  await sleep(1500); await page.screenshot({ path: HERE + 'dry-after.png' });
  writeFileSync(HERE + 'dry-log.json', JSON.stringify(log));
  await page.evaluate(() => document.getElementById('__ptr')?.remove());
  await b.close(); process.exit(0);
}
await until(19.5); await click(); mark('click post');

// 19.5-31 s: posted, warning cleared; drift to the Customer's view tab.
await panel.getByText(/^Warnings \(0\)$/).waitFor({ timeout: 30000 }); mark('warnings 0');
const tab = panel.getByText(/^Customer's view$/);
const [vx, vy] = await centre(tab, 0.5, 0.55);
await until(26.5); await moveTo(vx - 40, vy + 70, 1.5);
await until(29.0); await moveTo(vx, vy, 1.2); mark('on tab');
await until(31.0); await click(); mark('click customers view');

// 31-50 s: the customer's view, then scroll down to the last line.
await until(35.0); await moveTo(vx + 330, vy + 260, 1.6);
for (const [t, notches] of [[38.0, 2], [40.2, 2], [42.4, 2], [44.6, 2], [46.8, 2]]) {
  await until(t);
  for (let i = 0; i < notches; i++) { await page.mouse.wheel(0, 100); await sleep(140); }
  mark('scroll');
}
await until(52.0); mark('end');
ff.stdin.write('q'); await new Promise((r) => ff.on('close', r));
writeFileSync(HERE + 'take-log.json', JSON.stringify(log));
await page.evaluate(() => document.getElementById('__ptr')?.remove());
await b.close();
