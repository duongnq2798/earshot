// Scene 7 retake: Rovo chat with the Earshot agent, driven by Playwright, drawn pointer, screen recorded.
import { chromium } from 'playwright';
import { spawn, execFileSync } from 'node:child_process';
import { readFileSync, writeFileSync } from 'node:fs';
import { SITE } from './site.mjs';
const HERE = new URL('.', import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1');
const ptr = 'data:image/png;base64,' + readFileSync(HERE + 'pointer.png').toString('base64');
const b = await chromium.connectOverCDP('http://127.0.0.1:9333');
const page = b.contexts()[0].pages()[0];
const sleep = (ms) => page.waitForTimeout(ms);
const log = []; let T0 = Date.now();
const mark = (w) => { const t = (Date.now() - T0) / 1000; log.push([t, w]); console.log(t.toFixed(2), w); };

await page.goto(SITE + '/jira/servicedesk/projects/FERN2/queues/custom/383');
await page.getByRole('button', { name: /Ask Rovo/ }).first().waitFor();
await sleep(4000);
const panel = page.getByRole('region', { name: 'Panel' });
if (!(await panel.isVisible().catch(() => false))) { await page.getByRole('button', { name: /Ask Rovo/ }).first().click(); }
await panel.getByRole('heading').first().waitFor({ timeout: 20000 });
await sleep(2500);

let cur = { x: 1700, y: 560 };
await page.evaluate(({ src, x, y }) => {
  document.getElementById('__ptr')?.remove();
  const i = document.createElement('img'); i.id = '__ptr'; i.src = src;
  Object.assign(i.style, { position: 'fixed', left: '0', top: '0', width: '21px', height: '30px', zIndex: '2147483647', pointerEvents: 'none', transform: `translate(${x - 1}px,${y - 1}px)` });
  document.documentElement.appendChild(i);
}, { src: ptr, x: cur.x, y: cur.y });
await page.mouse.move(cur.x, cur.y);
const put = (x, y) => Promise.all([page.mouse.move(x, y), page.evaluate(([x, y]) => { const p = document.getElementById('__ptr'); if (p) p.style.transform = `translate(${x - 1}px,${y - 1}px)`; }, [x, y])]);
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
async function clickOn(loc, slow = 1.2, fx = 0.5, fy = 0.5) { const [x, y] = await centre(loc, fx, fy); await moveTo(x, y, slow); await sleep(250); await click(); }
async function settle(minMs = 6000) {
  // the answer is done when no Stop button shows and the panel text has not changed for 4 s
  const t0 = Date.now(); let last = '', same = Date.now();
  for (;;) {
    const txt = await panel.innerText().catch(() => '');
    const busy = await panel.getByRole('button', { name: /^Stop/ }).count().catch(() => 0);
    if (txt !== last) { last = txt; same = Date.now(); }
    if (!busy && Date.now() - same > 4000 && Date.now() - t0 > minMs) return;
    if (Date.now() - t0 > 180000) return;
    await sleep(400);
  }
}
async function readDown(steps) {
  const [ax, ay] = [1700, 520];
  await moveTo(ax, ay, 1.4);
  for (const n of steps) { await sleep(1600); for (let i = 0; i < n; i++) { await page.mouse.wheel(0, 100); await sleep(150); } mark('scroll'); }
}

execFileSync('powershell', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', HERE + 'front2.ps1']);
execFileSync('powershell', ['-NoProfile', '-Command', 'Add-Type -AssemblyName System.Windows.Forms; [System.Windows.Forms.Cursor]::Position = New-Object System.Drawing.Point(1919,1079)']);
await page.mouse.click(1000, 140); // take keyboard focus off the browser menu button (no tooltip)
await sleep(800);
const ff = spawn('ffmpeg', ['-hide_banner', '-loglevel', 'error', '-y', '-f', 'gdigrab', '-framerate', '24', '-draw_mouse', '0', '-offset_x', '0', '-offset_y', '31', '-video_size', '1920x918', '-i', 'desktop',
  '-c:v', 'libx264', '-preset', 'ultrafast', '-tune', 'zerolatency', '-crf', '16', '-pix_fmt', 'yuv420p', '-f', 'mpegts', HERE + '../video/takes/s07-pw.ts'], { stdio: ['pipe', 'inherit', 'inherit'] });
await sleep(1500);
T0 = Date.now(); mark('start');

await sleep(1200);
await clickOn(panel.getByRole('button', { name: /^Change agent/ }), 1.3); mark('agent menu');
await sleep(900);
const search = page.getByPlaceholder('Search agents');
await clickOn(search, 1.1, 0.4);
await sleep(300);
await page.keyboard.type('Earshot', { delay: 110 }); mark('typed agent');
await sleep(1500);
const opt = page.getByRole('menuitem', { name: /Earshot/ }).or(page.getByRole('option', { name: /Earshot/ })).or(page.getByRole('button', { name: /^Earshot/ })).first();
await clickOn(opt, 1.1, 0.3); mark('picked earshot');
await sleep(3500);

const box = panel.getByRole('textbox').first();
await clickOn(box, 1.3, 0.3); await sleep(500);
await page.keyboard.type('What has Kestrel Logistics been told this week?', { delay: 55 }); mark('typed q1');
await sleep(900); await page.keyboard.press('Enter'); mark('sent q1');
await settle(); mark('answer 1 done');
await readDown([2, 2, 2, 2, 2, 2]);
await sleep(1500);

await clickOn(box, 1.3, 0.3); await sleep(500);
await page.keyboard.type('Which replies did customers never see in FERN2?', { delay: 55 }); mark('typed q2');
await sleep(900); await page.keyboard.press('Enter'); mark('sent q2');
await settle(); mark('answer 2 done');
await readDown([2, 2, 2, 2, 2, 2, 2, 2]);
await sleep(2500); mark('end');
ff.stdin.write('q'); await new Promise((r) => ff.on('close', r));
writeFileSync(HERE + 'take7-log.json', JSON.stringify(log));
await page.evaluate(() => document.getElementById('__ptr')?.remove());
const answer = await panel.innerText();
writeFileSync(HERE + 'take7-panel.txt', answer);
await b.close();
