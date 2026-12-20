// 實際開瀏覽器玩一遍：npm run e2e（需要 Chrome）
import { chromium } from 'playwright-core';
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { testWall } from '../js/core/wall.js';
import { findPath } from './path.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.map': 'application/json' };
const web = http.createServer((q, r) => {
  let p = path.join(ROOT, decodeURIComponent(q.url.split('?')[0]));
  if (p.endsWith('/')) p += 'index.html';
  fs.readFile(p, (e, b) => { if (e) { r.writeHead(404); r.end(); } else { r.writeHead(200, { 'content-type': MIME[path.extname(p)] || 'text/plain' }); r.end(b); } });
}).listen(9201, '127.0.0.1');
const OUT = process.env.SHOTS || '/tmp';
let pass = 0, fail = 0;
const check = (name, ok, extra = '') => { ok ? pass++ : fail++; console.log((ok ? 'ok   ' : 'FAIL ') + name + (ok ? '' : '  ' + extra)); };
const browser = await chromium.launch({ executablePath: process.env.CHROME || '/usr/bin/google-chrome', args: ['--no-sandbox'] });
const errors = [];
const wall = testWall(), route = findPath(wall);

async function open(name, viewport, touch) {
  const ctx = await browser.newContext({ viewport, hasTouch: touch, deviceScaleFactor: 2 });
  const pg = await ctx.newPage();
  pg.on('pageerror', e => errors.push(name + ': ' + e));
  pg.on('response', r => { if (r.status() >= 400 && !r.url().includes('favicon')) errors.push(name + ': ' + r.status() + ' ' + r.url()); });
  await pg.goto('http://127.0.0.1:9201/');
  await pg.waitForFunction(() => window.__tb && document.querySelector('#cv').width > 0);
  return pg;
}
// 世界座標 → 螢幕座標
const screen = (pg, x, y) => pg.evaluate(([x, y]) => { const c = document.querySelector('#cv'), r = c.getBoundingClientRect(), v = __tb.view, s = __tb.s; return [r.left + ((x - v.x0) / v.w) * r.width, r.top + ((s.wall.height - y) / (c.height / 48)) * r.height]; }, [x, y]);
const limbPos = (pg, limb) => pg.evaluate(l => { const s = __tb.s, c = s.contacts[l]; if (c.kind === 'hold') { const h = s.wall.holds[c.id]; return [h.x + (l[0] === 'l' ? -0.03 : 0.03), h.y]; } if (c.kind === 'ground') return [c.x, 0]; if (c.kind === 'wall') return [c.x, c.y]; return null; }, limb);
async function grab(pg, limb) {
  let p = await limbPos(pg, limb);
  if (!p) p = await pg.evaluate(l => { const s = __tb.s; const sx = l === 'lh' ? -1 : 1; return [s.pelvis.x + sx * 0.28, s.pelvis.y - 0.1]; }, limb);
  const [x, y] = await screen(pg, p[0], p[1]);
  await pg.mouse.move(x, y); await pg.mouse.down();
}
async function drop(pg, x, y) { const [sx, sy] = await screen(pg, x, y); await pg.mouse.move(sx, sy, { steps: 6 }); await pg.waitForTimeout(120); await pg.mouse.up(); }
async function move(pg, [limb, id]) { await grab(pg, limb); const h = wall.holds[id]; await drop(pg, h.x, h.y); }

try {
  const pg = await open('desktop', { width: 1100, height: 800 }, false);
  check('桌機顯示整面牆（192×228 的畫布）', await pg.evaluate(() => { const c = document.querySelector('#cv'); return c.width === 192 && c.height === 228; }));
  check('一開始是起攀前', await pg.evaluate(() => __tb.s.phase === 'pre'));
  await pg.screenshot({ path: OUT + '/tb_1_pre.png' });
  await move(pg, route.start[2]); await pg.waitForTimeout(150);
  check('手還沒抓起攀點時，腳踩不上去，並提示順序', await pg.evaluate(() => __tb.s.contacts.lf.kind === 'ground' && document.querySelector('#hint').textContent.includes('先用手')));
  for (const m of route.start) await move(pg, m);
  check('雙手雙腳放上起攀點後開始計時', await pg.evaluate(() => __tb.s.phase === 'climb' && __tb.s.attempts === 1));
  await grab(pg, 'rh'); { const [x, y] = await screen(pg, 2.45, 2.2); await pg.mouse.move(x, y, { steps: 5 }); }
  await pg.waitForTimeout(250);
  await pg.screenshot({ path: OUT + '/tb_2_drag.png' });
  await pg.mouse.up();
  check('手放在沒岩點的牆面上 = 撐牆', await pg.evaluate(() => __tb.s.contacts.rh.kind === 'wall'));
  await grab(pg, 'rf'); await drop(pg, 2.8, 0.75);
  check('腳放在牆面上 = 踢牆／flag', await pg.evaluate(() => __tb.s.contacts.rf.kind === 'wall'));
  await pg.waitForTimeout(300); await pg.screenshot({ path: OUT + '/tb_2b_flag.png' });
  await grab(pg, 'rf'); await drop(pg, 3.9, 4.3);
  check('放開在搆不到的地方會彈回原位', await pg.evaluate(() => __tb.s.contacts.rf.kind === 'wall' && Math.abs(__tb.s.contacts.rf.x - 2.8) < 0.05));
  await move(pg, ['rf', route.start[3][1]]);
  // 甩手
  await grab(pg, 'rh'); { const z = await pg.evaluate(() => [__tb.s.pelvis.x + 0.36, __tb.s.pelvis.y + 0.1]); await drop(pg, z[0], z[1]); }
  check('把手放進虛線圈 = 手放下休息', await pg.evaluate(() => __tb.s.contacts.rh.kind === 'free'));
  await grab(pg, 'lh');
  check('只剩一隻手抓著時拿不起來', await pg.evaluate(() => __tb.s.drag === null)); await pg.mouse.up();
  await move(pg, ['rh', 1]);
  check('甩完手可以再抓回去', await pg.evaluate(() => __tb.s.contacts.rh.kind === 'hold'));
  // 在牆上按重來 = 直接墜落
  await pg.click('#btnRetry');
  check('在牆上按「重來」會直接墜落，不是瞬間重置', await pg.evaluate(() => __tb.s.phase === 'falling'));
  await pg.waitForFunction(() => __tb.s.phase === 'fall', null, { timeout: 6000 }).catch(() => {});
  check('墜落動畫播完出現結束畫面', await pg.evaluate(() => __tb.s.phase === 'fall' && !document.querySelector('#result').classList.contains('hidden')));
  await pg.click('#btnAgain');
  for (const m of route.start) await move(pg, m);
  check('再爬一次後嘗試次數 +1', await pg.evaluate(() => __tb.s.phase === 'climb' && __tb.s.attempts === 2));
  // 手動模式
  await pg.click('#btnMode');
  const before = await pg.evaluate(() => __tb.s.pelvis.y);
  { const m = await pg.evaluate(() => [__tb.s.pelvis.x, __tb.s.pelvis.y + 0.25]); const [x, y] = await screen(pg, m[0], m[1]); await pg.mouse.move(x, y); await pg.mouse.down(); const [x2, y2] = await screen(pg, m[0], m[1] + 0.25); await pg.mouse.move(x2, y2, { steps: 5 }); await pg.waitForTimeout(100); await pg.screenshot({ path: OUT + '/tb_3_manual.png' }); await pg.mouse.up(); }
  check('手動模式可以拖身體移動重心', await pg.evaluate(b => __tb.s.mode === 'manual' && __tb.s.pelvis.y > b + 0.1, before));
  await pg.click('#btnMode');
  for (const m of route.moves) await move(pg, m);
  await pg.waitForFunction(() => __tb.s.topTimer > 1, null, { timeout: 4000 }).catch(() => {});
  await pg.screenshot({ path: OUT + '/tb_4_top.png' });
  await pg.waitForFunction(() => __tb.s.phase === 'top', null, { timeout: 6000 }).catch(() => {});
  check('雙手在 Top 點穩住 3 秒後完攀', await pg.evaluate(() => __tb.s.phase === 'top'));
  check('結算畫面出現', await pg.evaluate(() => !document.querySelector('#result').classList.contains('hidden')));
  await pg.screenshot({ path: OUT + '/tb_5_result.png' });
  await pg.click('#btnAgain');
  check('再爬一次會回到起攀前', await pg.evaluate(() => __tb.s.phase === 'pre' && __tb.s.attempts === 2));
  // 牆面角度、受力顯示
  await pg.click('#btnAngle'); await pg.click('#btnAngle'); await pg.waitForTimeout(150);
  check('切換牆面角度：垂直 → 外傾 20° → 外傾 35°，嘗試次數歸零', await pg.evaluate(() => __tb.s.wall.angle === 35 && __tb.s.attempts === 0 && document.querySelector('#btnAngle').textContent.includes('35')));
  await pg.click('#btnForce');
  for (const m of route.start) await move(pg, m);
  await pg.waitForTimeout(600);
  check('外傾 35° 起攀後有算出每個支點的力', await pg.evaluate(() => __tb.s.phase === 'climb' && __tb.s.st && __tb.s.st.ok && __tb.s.st.effort.lh > 0.1));
  await pg.screenshot({ path: OUT + '/tb_8_forces35.png' });
  const e0 = await pg.evaluate(() => __tb.s.st.effort.lh + __tb.s.st.effort.rh);
  await grab(pg, 'lf'); await drop(pg, 1.2, 0.9); await grab(pg, 'rf'); await drop(pg, 2.9, 0.9);
  await pg.waitForTimeout(450); await pg.screenshot({ path: OUT + '/tb_9_smear35.png' });
  check('外傾 35° 雙腳改踩空牆：手的出力變大很多', await pg.evaluate(e => __tb.s.phase === 'climb' && __tb.s.st.effort.lh + __tb.s.st.effort.rh > e * 1.5, e0), await pg.evaluate(() => JSON.stringify(__tb.s.st.effort)));

  const ph = await open('phone', { width: 390, height: 780 }, true);
  check('手機直拿只顯示路線附近 2.4 公尺寬', await ph.evaluate(() => __tb.view.w === 2.4 && document.querySelector('#cv').width === 115));
  for (const m of route.start) await move(ph, m);
  check('手機上也能起攀', await ph.evaluate(() => __tb.s.phase === 'climb'));
  await ph.evaluate(() => { __tb.s.pump.lh = 99.9; __tb.s.pump.rh = 99.9; __tb.s.contacts.lf = { kind: 'free' }; __tb.s.contacts.rf = { kind: 'free' }; });
  await ph.screenshot({ path: OUT + '/tb_6_phone.png' });
  await ph.waitForFunction(() => __tb.s.phase === 'fall', null, { timeout: 8000 }).catch(() => {});
  check('pump 爆了雙手脫手 → 掉落、遊戲結束', await ph.evaluate(() => __tb.s.phase === 'fall'));
  await ph.screenshot({ path: OUT + '/tb_7_phone_fall.png' });
  check('沒有程式錯誤', errors.length === 0, errors.join(' | '));
} finally { await browser.close(); web.close(); }
console.log(`\n${pass} 通過，${fail} 失敗`);
process.exit(fail ? 1 : 0);
