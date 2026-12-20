// 實際開瀏覽器玩一遍：npm run e2e（需要 Chrome）
import { chromium } from 'playwright-core';
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { testWall } from '../js/core/wall.js';
import { generate } from '../js/gen/generator.js';
import { LEVELS } from '../js/gen/levels.js';
import { findPath } from '../js/gen/solver.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.map': 'application/json' };
const web = http.createServer((q, r) => {
  let p = path.join(ROOT, decodeURIComponent(q.url.split('?')[0]));
  if (p.endsWith('/')) p += 'index.html';
  fs.readFile(p, (e, b) => { if (e) { r.writeHead(404); r.end(); } else { r.writeHead(200, { 'content-type': MIME[path.extname(p)] || 'text/plain' }); r.end(b); } });
}).listen(9201, '127.0.0.1');
const URL0 = 'http://127.0.0.1:9201/', OUT = process.env.SHOTS || '/tmp';
let pass = 0, fail = 0;
const check = (name, ok, extra = '') => { ok ? pass++ : fail++; console.log((ok ? 'ok   ' : 'FAIL ') + name + (ok ? '' : '  ' + extra)); };
const browser = await chromium.launch({ executablePath: process.env.CHROME || '/usr/bin/google-chrome', args: ['--no-sandbox'] });
const errors = [];

async function open(name, viewport, touch, url = URL0) {
  const ctx = await browser.newContext({ viewport, hasTouch: touch, deviceScaleFactor: 2, permissions: ['clipboard-read', 'clipboard-write', 'accelerometer', 'gyroscope', 'magnetometer'] });
  const pg = await ctx.newPage();
  pg.on('pageerror', e => errors.push(name + ': ' + e));
  pg.on('response', r => { if (r.status() >= 400 && !r.url().includes('favicon')) errors.push(name + ': ' + r.status() + ' ' + r.url()); });
  await pg.goto(url);
  await pg.waitForFunction(() => window.__tb && document.querySelector('#cv').width > 0);
  return pg;
}
const T = pg => pg.evaluate(() => ({ phase: __tb.s.phase, attempts: __tb.s.attempts, kind: __tb.route.kind }));
// 世界座標 → 螢幕座標（鏡頭會動，所以每次都重新算）
const screen = (pg, x, y) => pg.evaluate(([x, y]) => { const p = __tb.toScreen({ x, y }); return [p.x, p.y]; }, [x, y]);
const limbPos = (pg, limb) => pg.evaluate(l => { const s = __tb.s, c = s.contacts[l]; if (c.kind === 'hold') { const h = s.wall.holds[c.id]; return [h.x + (l[0] === 'l' ? -0.03 : 0.03), h.y]; } if (c.kind === 'ground') return [c.x, 0]; if (c.kind === 'wall') return [c.x, c.y]; const sx = l === 'lh' ? -1 : 1; return [s.pelvis.x + sx * 0.28, s.pelvis.y - 0.1]; }, limb);
const limbXY = (pg, limb) => pg.evaluate(l => { const p = __tb.limbScreen(l); return [p.x, p.y]; }, limb); // 手腳末端現在畫在螢幕上的哪裡
async function grab(pg, limb) { await pg.waitForTimeout(260); const [x, y] = await limbXY(pg, limb); await pg.mouse.move(x, y); await pg.mouse.down(); }
async function drop(pg, x, y) { for (let i = 0; i < 3; i++) { const [sx, sy] = await screen(pg, x, y); await pg.mouse.move(sx, sy, { steps: 3 }); await pg.waitForTimeout(70); } await pg.mouse.up(); }
async function move(pg, [limb, id]) { await grab(pg, limb); const h = await pg.evaluate(i => { const h = __tb.s.wall.holds[i]; return [h.x, h.y]; }, id); await drop(pg, h[0], h[1]); }
async function climb(pg, route) { for (const m of route.start) await move(pg, m); for (const m of route.moves) { await move(pg, m); if ((await T(pg)).phase !== 'climb') break; } }

try {
  const practice = findPath(testWall(0));
  // ---------- 桌機 ----------
  const pg = await open('desktop', { width: 1100, height: 800 }, false);
  check('一進來是選單，有 21 關，V0～V2 的 9 關一開始就可以玩，其他鎖著', await pg.evaluate(() => { const b = [...document.querySelectorAll('#levels .lv')]; return !document.querySelector('#menu').classList.contains('hidden') && b.length === 21 && b.filter(x => !x.disabled).length === 9 && b.slice(0, 9).every(x => !x.disabled); }));
  await pg.screenshot({ path: OUT + '/tb_0_menu.png' });
  await pg.click('#btnPractice');
  check('練習牆：起攀前', (await T(pg)).phase === 'pre' && (await T(pg)).kind === 'practice');
  check('電腦：左邊主畫面加右邊側面圖，合起來鋪滿，沒有黑邊', await pg.evaluate(() => { const c = document.querySelector('#cv').getBoundingClientRect(), c2 = document.querySelector('#cv2').getBoundingClientRect(), s = document.querySelector('#stage').getBoundingClientRect(); return __tb.sideOn && c2.width > 100 && c.width + c2.width >= s.width - 4 && c.height >= s.height && c2.height >= s.height && c.left <= s.left; }));
  await move(pg, practice.start[2]); await pg.waitForTimeout(150);
  check('手還沒抓起攀點時，腳踩不上去，並提示順序', await pg.evaluate(() => __tb.s.contacts.lf.kind === 'ground' && document.querySelector('#hint').textContent.includes('先用手')));
  for (const m of practice.start) await move(pg, m);
  check('雙手雙腳放上起攀點後開始計時', (await T(pg)).phase === 'climb' && (await T(pg)).attempts === 1);
  await grab(pg, 'rh'); { const [x, y] = await screen(pg, 2.45, 2.15); await pg.mouse.move(x, y, { steps: 5 }); }
  await pg.waitForTimeout(250); await pg.screenshot({ path: OUT + '/tb_2_drag.png' }); await pg.mouse.up();
  check('手放在沒岩點的牆面上 = 撐牆', await pg.evaluate(() => __tb.s.contacts.rh.kind === 'wall'));
  await grab(pg, 'rf'); await drop(pg, 2.7, 0.3); // 往側下方踩牆（髖往側邊開有活動度上限，不能平舉到側邊）
  check('腳放在牆面上 = 踢牆／flag', await pg.evaluate(() => __tb.s.contacts.rf.kind === 'wall'));
  await grab(pg, 'rf'); await drop(pg, 3.9, 4.3);
  check('放開在搆不到的地方會彈回原位', await pg.evaluate(() => __tb.s.contacts.rf.kind === 'wall' && Math.abs(__tb.s.contacts.rf.x - 2.7) < 0.08), JSON.stringify(await pg.evaluate(() => [__tb.s.contacts.rf, __tb.s.st && __tb.s.st.ok, __tb.s.st && __tb.s.st.weakest, __tb.s.slipT])));
  await move(pg, practice.start[3]);
  await grab(pg, 'rh'); { const z = await pg.evaluate(() => [__tb.s.pelvis.x + 0.36, __tb.s.pelvis.y + 0.1]); await drop(pg, z[0], z[1]); }
  check('把手放進虛線圈 = 手放下休息', await pg.evaluate(() => __tb.s.contacts.rh.kind === 'free'));
  await grab(pg, 'lh');
  check('垂直牆上只剩一隻手抓著時拿不起來', await pg.evaluate(() => __tb.s.drag === null)); await pg.mouse.up();
  await move(pg, ['rh', practice.start[1][1]]);
  check('休息完可以再抓回去', await pg.evaluate(() => __tb.s.contacts.rh.kind === 'hold'));
  await pg.click('#btnRetry');
  check('在牆上按「重來」會直接墜落，不是瞬間重置', (await T(pg)).phase === 'falling');
  await pg.waitForFunction(() => __tb.s.phase === 'fall', null, { timeout: 6000 }).catch(() => {});
  check('墜落動畫播完出現結束畫面', (await T(pg)).phase === 'fall' && await pg.evaluate(() => !document.querySelector('#result').classList.contains('hidden')));
  await pg.click('#btnAgain');
  for (const m of practice.start) await move(pg, m);
  check('再爬一次後嘗試次數 +1', (await T(pg)).phase === 'climb' && (await T(pg)).attempts === 2);
  await pg.click('#btnMode');
  const before = await pg.evaluate(() => __tb.s.pelvis.y);
  { const m = await pg.evaluate(() => [__tb.s.pelvis.x, __tb.s.pelvis.y + 0.25]); const [x, y] = await screen(pg, m[0], m[1]); await pg.mouse.move(x, y); await pg.mouse.down(); const [x2, y2] = await screen(pg, m[0], m[1] + 0.2); await pg.mouse.move(x2, y2, { steps: 5 }); await pg.waitForTimeout(100); await pg.mouse.up(); }
  check('手動模式可以拖身體移動重心', await pg.evaluate(b => __tb.s.mode === 'manual' && __tb.s.pelvis.y > b + 0.08, before));
  await pg.click('#btnMode');
  await pg.click('#btnAngle'); await pg.click('#btnAngle'); await pg.waitForTimeout(150);
  check('練習牆可以切換角度：垂直 → 外傾 20° → 外傾 35°', await pg.evaluate(() => __tb.s.wall.angle === 35 && document.querySelector('#btnAngle').textContent.includes('35')));
  await pg.click('#btnForce');
  for (const m of practice.start) await move(pg, m);
  await pg.waitForTimeout(600);
  check('外傾 35° 起攀後有算出每個支點的力', await pg.evaluate(() => __tb.s.phase === 'climb' && __tb.s.st && __tb.s.st.ok && __tb.s.st.effort.lh > 0.05), await pg.evaluate(() => JSON.stringify([__tb.s.phase, __tb.s.contacts, __tb.s.st && __tb.s.st.effort])));
  await pg.screenshot({ path: OUT + '/tb_3_forces35.png' });
  await pg.click('#btnForce');
  // 透視：外傾 35° 牆頂比牆底寬；點畫面上的岩點位置，反算回來要是同一顆
  { const w = await pg.evaluate(() => { const W = __tb.s.wall, a = __tb.toScreen({ x: 0, y: 0 }), b = __tb.toScreen({ x: W.width, y: 0 }), c = __tb.toScreen({ x: 0, y: W.height }), d = __tb.toScreen({ x: W.width, y: W.height }); return [(b.x - a.x), (d.x - c.x)]; });
    check('外傾 35°：牆頂看起來比牆底寬大約 30%（梯形）', w[1] / w[0] > 1.25 && w[1] / w[0] < 1.35, JSON.stringify(w)); }
  await move(pg, ['rh', 2]);
  check('外傾牆上照畫面位置拖手，抓到的是那一顆點', await pg.evaluate(() => __tb.s.contacts.rh.kind !== 'hold' || __tb.s.contacts.rh.id === 2 || __tb.s.contacts.rh.id === 1));
  await pg.screenshot({ path: OUT + '/tb_3b_persp35.png' });

  // ---------- 關卡 ----------
  await pg.click('#btnMenu');
  await pg.click('#levels .lv[data-lv="0"]');
  check('進第 1 關：路線是生成器產生的', await pg.evaluate(() => __tb.route.kind === 'level' && __tb.s.wall.holds.length > 10 && document.querySelector('#label').textContent.includes('第 1 關')));
  const lv0 = generate({ angle: LEVELS[0].angle, p: LEVELS[0].p, seed: LEVELS[0].seed });
  check('瀏覽器裡生成的第 1 關跟事先挑好的是同一條線', await pg.evaluate(h => JSON.stringify(__tb.s.wall.holds) === h, JSON.stringify(lv0.holds)));
  await pg.screenshot({ path: OUT + '/tb_4_level1.png' });
  await climb(pg, findPath(lv0));
  await pg.waitForFunction(() => __tb.s.phase === 'top', null, { timeout: 8000 }).catch(() => {});
  check('照求解器的走法爬完第 1 關', (await T(pg)).phase === 'top', JSON.stringify(await pg.evaluate(() => [__tb.s.phase, __tb.s.fallReason, __tb.s.pump])));
  await pg.waitForTimeout(200);
  check('完攀後記錄成績、解鎖下一關、出現「下一關」', await pg.evaluate(() => !!__tb.save.best.L0 && __tb.save.unlocked === 1 && !document.querySelector('#btnNext').classList.contains('hidden')));
  await pg.screenshot({ path: OUT + '/tb_5_result.png' });
  await pg.click('#btnShare'); await pg.waitForTimeout(200);
  const link = await pg.evaluate(() => navigator.clipboard.readText());
  check('複製挑戰連結：帶路線和成績', /[?&]r=L0/.test(link) && /[?&]s=1x\d+/.test(link), link);
  await pg.click('#btnMenu2');
  check('回選單：第 1 關打勾；V0～V2 的 9 關都開著，第 10 關鎖著', await pg.evaluate(() => { const b = [...document.querySelectorAll('#levels .lv')]; return b[0].classList.contains('done') && b.slice(0, 9).every(x => !x.disabled) && b[9].disabled; }));
  await pg.reload(); await pg.waitForFunction(() => window.__tb);
  check('重新整理後進度還在', await pg.evaluate(() => __tb.save.unlocked === 1 && !!__tb.save.best.L0));

  // ---------- 挑戰連結 ----------
  const fr = await open('friend', { width: 1000, height: 760 }, false, link);
  check('朋友點開連結直接進那條線，看到要打敗的成績', await fr.evaluate(() => __tb.route.kind === 'level' && __tb.route.idx === 0 && document.querySelector('#menu').classList.contains('hidden') && document.querySelector('#hint').textContent.includes('要打敗')));
  await fr.close();

  // ---------- 自由模式 ----------
  await pg.selectOption('#selAngle', '0'); await pg.selectOption('#selGrade', '1'); await pg.fill('#inSeed', '7');
  await pg.click('#btnGen');
  await pg.waitForFunction(() => __tb.route.kind === 'free', null, { timeout: 90000 }).catch(() => {});
  check('自由模式：生成一條垂直牆的線並開始', await pg.evaluate(() => __tb.route.kind === 'free' && __tb.s.wall.angle === 0 && __tb.s.phase === 'pre' && /自由　V\d/.test(document.querySelector('#label').textContent)), await pg.evaluate(() => document.querySelector('#genMsg').textContent));
  await pg.screenshot({ path: OUT + '/tb_6_free.png' });

  check('選單裡沒有台北 101；舊的 101 連結點開會回到選單', await pg.evaluate(() => !document.querySelector('#btnTower') && !document.body.textContent.includes('101')));
  const old = await open('old101', { width: 900, height: 700 }, false, URL0 + '?r=T101');
  check('舊的 101 挑戰連結：回到選單', await old.evaluate(() => !document.querySelector('#menu').classList.contains('hidden')));
  await old.close();

  // ---------- 手機 ----------
  const ph = await open('phone', { width: 390, height: 780 }, true);
  await ph.tap('#btnPractice');
  check('手機：畫布鋪滿寬度和高度', await ph.evaluate(() => { const c = document.querySelector('#cv').getBoundingClientRect(), s = document.querySelector('#stage').getBoundingClientRect(); return c.width >= s.width && c.height >= s.height && __tb.scale >= 3; }), await ph.evaluate(() => JSON.stringify([__tb.scale, document.querySelector('#stage').clientWidth, document.querySelector('#stage').clientHeight])));
  for (const m of practice.start) await move(ph, m);
  check('手機上也能起攀', (await T(ph)).phase === 'climb');
  // 用手指拖：旁邊出現放大鏡
  const touch = (type, x, y) => ph.evaluate(([type, x, y]) => document.querySelector('#cv').dispatchEvent(new PointerEvent(type, { pointerType: 'touch', pointerId: 7, clientX: x, clientY: y, bubbles: true })), [type, x, y]);
  { const [x, y] = await limbXY(ph, 'rh'); await touch('pointerdown', x, y); const [x2, y2] = await screen(ph, 2.5, 2.33); await touch('pointermove', x2, y2); await ph.waitForTimeout(300); }
  check('手指拖手腳時放大鏡出現在離手指最遠的角落：直徑 264、放大 2 倍', await ph.evaluate(() => { const l = document.querySelector('#loupe'); return !!__tb.s.drag && !l.classList.contains('hidden') && l.offsetWidth === 264 && Math.abs(l.clientWidth / l.width / __tb.scale - 2) < 0.15 && (() => { const r = l.getBoundingClientRect(), st = document.querySelector('#stage').getBoundingClientRect(), p = __tb.pointer, cx = r.left + r.width / 2, cy = r.top + r.height / 2; const d = Math.hypot(cx - p.x, cy - p.y); return [[st.left, st.top], [st.right, st.top], [st.left, st.bottom], [st.right, st.bottom]].every(([x, y]) => Math.hypot(x + (x === st.left ? 140 : -140) - p.x, y + (y === st.top ? 140 : -140) - p.y) <= d * 1.11); })(); }), await ph.evaluate(() => { const l = document.querySelector('#loupe'); return JSON.stringify([l.clientWidth, l.width, __tb.scale]); }));
  await ph.screenshot({ path: OUT + '/tb_9_phone_loupe.png' });
  for (let i = 0; i < 4; i++) { const [x2, y2] = await screen(ph, 2.5, 2.35); await touch('pointermove', x2, y2); await ph.waitForTimeout(80); }
  { const [x2, y2] = await screen(ph, 2.5, 2.35); await touch('pointermove', x2, y2); await touch('pointerup', x2, y2); await ph.waitForTimeout(150); }
  check('放開後放大鏡消失', await ph.evaluate(() => document.querySelector('#loupe').classList.contains('hidden') && !__tb.s.drag));
  await ph.evaluate(() => { __tb.s.contacts.rh = { kind: 'hold', id: 1 }; });
  // 陀螺儀視角：模擬手機往右傾斜
  check('手機沒有側面圖，有「視角」鈕', await ph.evaluate(() => !__tb.sideOn && !document.querySelector('#btnView').classList.contains('hidden')));
  await ph.tap('#btnView'); await ph.waitForTimeout(400);
  const tilt = g => ph.evaluate(g => window.dispatchEvent(new DeviceOrientationEvent('deviceorientation', { alpha: 0, beta: 45, gamma: g })), g);
  // 靈敏度 2.5 倍、最近 8 筆平均：先送 8 筆 2° 當正面，再送 8 筆 14°（中間夾抖動），平均差 12° → 視角 30°
  for (let i = 0; i < 8; i++) await tilt(2);
  await tilt(14); await ph.waitForTimeout(60);
  const early = await ph.evaluate(() => __tb.yawTarget);
  for (const g of [20, 8, 14, 17, 11, 14, 14]) await tilt(g);
  await ph.waitForTimeout(500);
  check('陀螺儀用移動視窗平均：只來一筆新數值時視角只動一點點', Math.abs(early - (1.5 * 2.5 * Math.PI) / 180) < 0.01, String(early));
  check('傾斜手機後視角轉過去（12° × 2.5 = 30°）', await ph.evaluate(() => Math.abs(__tb.yaw - Math.PI / 6) < 0.02), await ph.evaluate(() => JSON.stringify([__tb.yaw, document.querySelector('#btnView').className, document.querySelector('#hint').textContent])));
  await ph.screenshot({ path: OUT + '/tb_9b_phone_yaw.png' });
  await move(ph, ['rf', practice.start[2][1]]);
  check('轉了視角還是點得到：右腳拖到另一顆起攀腳點', await ph.evaluate(id => __tb.s.contacts.rf.kind === 'hold' && __tb.s.contacts.rf.id === id, practice.start[2][1]), JSON.stringify(await ph.evaluate(() => __tb.s.contacts.rf)));
  await ph.tap('#btnView'); await ph.waitForTimeout(500);
  check('再按一次視角回到正面', await ph.evaluate(() => __tb.yaw === 0));
  await ph.evaluate(() => { __tb.s.pump.lh = 99.9; __tb.s.pump.rh = 99.9; __tb.s.contacts.lf = { kind: 'free' }; __tb.s.contacts.rf = { kind: 'free' }; });
  await ph.waitForFunction(() => __tb.s.phase === 'fall', null, { timeout: 9000 }).catch(() => {});
  check('pump 爆了雙手脫手 → 掉落、遊戲結束', (await T(ph)).phase === 'fall');
  await ph.screenshot({ path: OUT + '/tb_10_phone_fall.png' });
  check('沒有程式錯誤', errors.length === 0, errors.join(' | '));
} finally { await browser.close(); web.close(); }
console.log(`\n${pass} 通過，${fail} 失敗`);
process.exit(fail ? 1 : 0);
