// 規則測試：npm test
import test from 'node:test';
import assert from 'node:assert/strict';
import { testWall, ANGLES } from '../js/core/wall.js';
import { newState, beginDrag, endDrag, step, canPick, canReach, tiltOf, poseOf, GRACE } from '../js/core/sim.js';
import { solveStatics as solveAt } from '../js/core/statics.js';
import { jointAngles, dist3, UPPER_ARM, FOREARM, THIGH, SHIN } from '../js/core/skeleton.js';
// 靜力平衡的基本檢查：重心離牆的距離試幾個（身體可以貼近或坐出去），取最省力的
function solveStatics(sup, cx, cy, angle) {
  let best = null;
  for (const z of [0.15, 0.3, 0.45, 0.65]) {
    const r = solveAt(sup, cx, cy, angle, z, z <= 0.22);
    const cost = (r.ok ? 0 : 100) + r.residual + r.overload + Object.values(r.effort).reduce((a, b) => a + b * b, 0);
    if (!best || cost < best.cost) best = { r, cost };
  }
  return best.r;
}
import { findPath, simulate } from '../js/gen/solver.js';
import { generate } from '../js/gen/generator.js';
import { gradeOf, searchRoute } from '../js/gen/grade.js';

const place = (s, limb, id) => { const h = s.wall.holds[id]; assert.ok(beginDrag(s, limb, h), `拿得起 ${limb}`); s.drag.target = { x: h.x, y: h.y }; endDrag(s); return s.contacts[limb].kind === 'hold' && s.contacts[limb].id === id; };
const drop = (s, limb, x, y) => { assert.ok(beginDrag(s, limb, { x, y })); s.drag.target = { x, y }; endDrag(s); return s.contacts[limb].kind; };
const run = (s, sec) => { for (let i = 0; i < sec * 60 && s.phase === 'climb'; i++) step(s, 1 / 60); };
const play = (s, sec) => { for (let i = 0; i < sec * 60; i++) step(s, 1 / 60); };
const starts = w => ({ hands: w.holds.filter(h => h.start && h.type !== 'foot').map(h => h.id), feet: w.holds.filter(h => h.start && h.type === 'foot').map(h => h.id) });
function startClimb(s) {
  const { hands, feet } = starts(s.wall);
  assert.ok(place(s, 'lh', hands[0])); assert.ok(place(s, 'rh', hands[1]));
  assert.ok(place(s, 'lf', feet[0])); assert.ok(place(s, 'rf', feet[1]));
}

// ---------- 靜力平衡：物理常識（SPEC 14.7） ----------
const H = (limb, x, y, type, dir) => ({ limb, x, y, kind: 'hand', type, dir });
const F = (limb, x, y, legExt = 0.8) => ({ limb, x, y, kind: 'foot', legExt });
const FW = (limb, x, y) => ({ limb, x, y, kind: 'footWall', legExt: 0.8 });
const HW = (limb, x, y) => ({ limb, x, y, kind: 'handWall' });
const four = type => [H('lh', 1.75, 2.0, type), H('rh', 2.25, 2.0, type), F('lf', 1.8, 0.5), F('rf', 2.2, 0.5)];
const hands = r => (r.effort.lh ?? 0) + (r.effort.rh ?? 0);

test('平衡 1、2：雙手 jug 雙腳踩點，垂直牆撐得住而且手很輕；外傾 35° 手明顯變重', () => {
  const v = solveStatics(four('jug'), 2, 1.2, 0), o = solveStatics(four('jug'), 2, 1.2, 35);
  assert.ok(v.ok && o.ok);
  assert.ok(v.effort.lh < 0.15 && Math.abs(v.effort.lh - v.effort.rh) < 0.01, '左右對稱、出力小');
  assert.ok(hands(o) > hands(v) * 1.15);
  const ve = solveStatics(four('edge'), 2, 1.2, 0), oe = solveStatics(four('edge'), 2, 1.2, 35);
  assert.ok(oe.ok && hands(oe) > hands(ve) * 2, '平邊在外傾 35° 比垂直吃力兩倍以上');
});
test('平衡 3：雙手 sloper 在垂直牆撐得住，外傾 20° 和 35° 撐不住；crimp 外傾 35° 撐得住但很吃力', () => {
  assert.ok(solveStatics(four('sloper'), 2, 1.2, 0).ok);
  assert.ok(!solveStatics(four('sloper'), 2, 1.2, 20).ok);
  assert.ok(!solveStatics(four('sloper'), 2, 1.2, 35).ok);
  const c = solveStatics(four('crimp'), 2, 1.2, 35);
  assert.ok(c.ok && c.effort.lh > 0.4);
});
test('平衡 4：slab 上雙腳踩點可以放開雙手；垂直牆不行', () => {
  const feet = [F('lf', 1.8, 0.5), F('rf', 2.2, 0.5)];
  assert.ok(solveStatics(feet, 2, 1.3, -10).ok);
  assert.ok(!solveStatics(feet, 2, 1.3, 0).ok);
});
test('平衡 5：垂直牆上手撐空牆不分擔體重', () => {
  const r = solveStatics([H('lh', 1.75, 2.0, 'jug'), HW('rh', 2.3, 1.9), F('lf', 1.8, 0.5), F('rf', 2.2, 0.5)], 2, 1.2, 0);
  assert.ok(r.ok && r.effort.rh < 0.03);
  assert.ok(!solveStatics([HW('lh', 1.7, 1.9), HW('rh', 2.3, 1.9), F('lf', 1.8, 0.5), F('rf', 2.2, 0.5)], 2, 1.2, 0).ok, '只靠兩手撐牆撐不住');
});
test('平衡 6：垂直牆上雙腳踩空牆，手抓 jug 還行，抓 sloper 手要出將近兩倍的力', () => {
  const smear = type => solveStatics([H('lh', 1.75, 2.0, type), H('rh', 2.25, 2.0, type), FW('lf', 1.8, 0.6), FW('rf', 2.2, 0.6)], 2, 1.2, 0);
  const j = smear('jug'), sl = smear('sloper');
  assert.ok(j.ok && j.effort.lh > solveStatics(four('jug'), 2, 1.2, 0).effort.lh * 2, '腳沒有點可踩，手要出更多力');
  assert.ok(sl.effort.lh > j.effort.lh * 1.7);
});
test('平衡 7：外傾牆同側手腳會開門；另一腳踩到軸線另一側的牆面、或把重心移到軸線上，就撐得住', () => {
  const same = [H('rh', 2.4, 2.0, 'edge'), F('rf', 2.4, 0.5)];
  assert.ok(!solveStatics(same, 2.1, 1.2, 20).ok, '重心在軸線左邊：開門');
  assert.ok(solveStatics([...same, FW('lf', 2.8, 0.8)], 2.1, 1.2, 20).ok, '左腳踩到軸線右邊的牆面：頂住了');
  assert.ok(!solveStatics([...same, FW('lf', 1.6, 0.8)], 2.1, 1.2, 20).ok, '踩在重心同一側沒有用');
  assert.ok(solveStatics(same, 2.4, 1.2, 20).ok, '重心移到軸線上：不開門');
});
test('平衡 8：腿彎很深時腿沒力，要靠手', () => {
  const deep = solveStatics([H('lh', 1.8, 1.5, 'crimp'), H('rh', 2.2, 1.5, 'crimp'), F('lf', 2.0, 1.0, 0.3)], 2, 1.15, 0);
  const straight = solveStatics([H('lh', 1.8, 1.5, 'crimp'), H('rh', 2.2, 1.5, 'crimp'), F('lf', 2.0, 0.4, 0.9)], 2, 1.15, 0);
  assert.ok(deep.effort.lh > straight.effort.lh * 1.5);
});
test('平衡：單手、雙手懸掛 jug 撐得住；側拉點要往側邊拉才有用', () => {
  assert.ok(solveStatics([H('lh', 1.75, 2.0, 'jug'), H('rh', 2.25, 2.0, 'jug')], 2, 1.2, 0).ok);
  assert.ok(solveStatics([H('lh', 2.0, 2.0, 'jug')], 2, 1.2, 0).ok);
  const feet = [F('lf', 1.9, 0.5), F('rf', 2.3, 0.5)];
  assert.ok(solveStatics([H('rh', 2.4, 1.6, 'edge', 90), ...feet], 1.9, 1.2, 0).ok, '側拉點在右、身體往左靠：拉得住');
  assert.ok(!solveStatics([H('rh', 1.6, 1.6, 'edge', 90), ...feet], 2.3, 1.2, 0).ok, '身體跑到側拉點可抓面的那一側：拉不住');
});

// ---------- 遊戲規則 ----------
test('起攀前只能放起攀點；要先有手抓住，腳才能離地；四肢都在起攀點才開始', () => {
  const s = newState(testWall());
  assert.equal(s.phase, 'pre');
  assert.equal(place(s, 'lh', 2), false, '起攀前不能抓非起攀點');
  assert.equal(place(s, 'lf', starts(s.wall).feet[0]), false, '手還沒抓起攀點，腳不能離地踩點');
  assert.equal(drop(s, 'rh', 1.5, 1.6), 'free', '起攀前不能貼牆');
  startClimb(s);
  assert.equal(s.phase, 'climb');
  assert.equal(s.attempts, 1);
  play(s, 1);
  assert.ok(s.st.ok && s.unstable === 0, '起攀姿勢撐得住');
});

test('手不能抓腳點；垂直牆上只剩一隻手抓著時拿不起來', () => {
  const s = newState(testWall());
  startClimb(s);
  const footId = s.wall.holds.find(h => h.type === 'foot' && !h.start).id;
  assert.equal(place(s, 'rh', footId), false);
  s.contacts.rh = { kind: 'free' };
  assert.equal(canPick(s, 'lh'), false);
  assert.equal(canPick(s, 'rh'), true);
});

test('外傾越大手越吃力；手放下休息會回復 pump，另一隻手出力變大', () => {
  const effortAt = angle => { const s = newState(testWall(angle)); startClimb(s); play(s, 1.5); return s; };
  const v = effortAt(0), o = effortAt(35);
  assert.ok(o.st.effort.lh + o.st.effort.rh > (v.st.effort.lh + v.st.effort.rh) * 1.1);
  const before = v.st.effort.lh;
  v.pump.rh = 60; v.contacts.rh = { kind: 'free' };
  run(v, 2);
  assert.ok(v.pump.rh < 50);
  assert.ok(v.st.effort.lh > before * 1.05, '垂直牆腳踩得好，放一隻手只重一點');
  const b35 = o.st.effort.lh; o.contacts.rh = { kind: 'free' }; run(o, 1);
  assert.ok(o.st.effort.lh > b35 * 1.08, '外傾牆放一隻手，另一隻變重');
});

test('pump 爆了會脫手；撐不住有 0.5 秒緩衝，之後掉落', () => {
  const s = newState(testWall());
  startClimb(s);
  play(s, 0.5);
  s.contacts.lf = { kind: 'free' }; s.contacts.rf = { kind: 'free' }; // 雙腳懸空，手馬上很吃力
  s.pump.lh = 99.99; s.pump.rh = 99.99;
  for (let i = 0; i < 20 && s.contacts.rh.kind !== 'free'; i++) step(s, 1 / 60);
  s.contacts.lh = { kind: 'free' };
  assert.ok(s.contacts.lh.kind === 'free' && s.contacts.rh.kind === 'free', '雙手脫手');
  s.unstable = 0;
  play(s, GRACE - 0.1);
  assert.equal(s.phase, 'climb', '緩衝時間內還沒掉');
  play(s, 0.3);
  assert.equal(s.phase, 'falling');
});

test('貼牆：手撐空牆幾乎不出力；撐不住時貼牆的手腳先滑掉，再撐不住才掉落', () => {
  const s = newState(testWall());
  startClimb(s);
  assert.equal(drop(s, 'rf', 2.75, 0.7), 'wall', '腳放在沒岩點的牆面上 = 貼牆');
  assert.equal(drop(s, 'lf', 0.3, 3.9), 'hold', '搆不到的牆面：彈回原來的點');
  play(s, 1);
  assert.ok(s.st.ok && s.contacts.rf.kind === 'wall', '雙手抓點、一腳踩點、一腳貼牆：撐得住，腳不會滑');
  assert.equal(drop(s, 'rh', 2.6, 1.7), 'wall', '手也可以撐牆');
  play(s, 0.4);
  assert.ok((s.st.effort.rh ?? 0) < 0.05, '撐牆的手幾乎不出力');
  // 兩手都改成撐牆：撐不住 → 先滑掉 → 再掉落
  s.contacts.lh = { kind: 'wall', x: 1.6, y: 1.7 };
  play(s, GRACE + 0.1);
  assert.ok(s.phase === 'climb' && s.contacts.lh.kind === 'free' && s.contacts.rh.kind === 'free' && s.contacts.rf.kind === 'free', '貼牆的手腳滑掉了');
  play(s, GRACE + 0.1);
  assert.equal(s.phase, 'falling');
  assert.equal(s.fallReason, '雙手都沒抓著');
});

test('slab 上雙腳踩穩可以放開雙手站著', () => {
  const s = newState(testWall(-10));
  startClimb(s);
  play(s, 1);
  s.contacts.rh = { kind: 'free' };
  play(s, 0.3);
  assert.equal(canPick(s, 'lh'), true, 'slab 上最後一隻手拿得起來');
  s.contacts.lh = { kind: 'free' };
  play(s, 2);
  assert.equal(s.phase, 'climb');
  assert.ok(s.st.ok);
});

test('掉落動畫：自由落體、雙腳著地、倒下躺平，之後才出現結束畫面；計時在脫手時停止', () => {
  const s = newState(testWall());
  startClimb(s);
  s.contacts.lh = { kind: 'hold', id: 6 }; s.contacts.rh = { kind: 'hold', id: 6 }; s.contacts.lf = { kind: 'hold', id: 4 }; s.contacts.rf = { kind: 'hold', id: 4 };
  for (let i = 0; i < 30; i++) { step(s, 1 / 60); s.unstable = 0; }
  const high = s.pelvis.y;
  assert.ok(high > 2, '先爬到高處');
  s.stamina = 0.001; run(s, 1);
  assert.equal(s.phase, 'falling');
  assert.ok(Object.values(s.contacts).every(c => c.kind === 'free'), '手腳全部離開岩點');
  const t = s.time;
  play(s, 0.3);
  assert.ok(s.pelvis.y < high - 0.3 && s.landT < 0, '0.3 秒後還在空中往下掉');
  play(s, 0.6);
  assert.ok(s.landT >= 0 && s.phase === 'falling', '落地了，結束畫面還沒出現');
  play(s, 0.5);
  assert.equal(s.phase, 'falling', '躺平後還要等一下才出現結束畫面');
  play(s, 1);
  assert.equal(s.phase, 'fall');
  assert.ok(s.pelvis.y < 0.15, '躺在地墊上');
  assert.ok(Math.abs(Math.abs(tiltOf(s)) - Math.PI / 2) < 1e-6, '身體橫躺');
  const sk = poseOf(s);
  assert.ok(sk.head[1] < 0.2 && sk.foot.l[1] < 0.1 && sk.hand.r[1] < 0.25, '頭、腳、手都貼著地墊');
  assert.equal(s.time, t);
});

for (const angle of ANGLES) test(`練習牆 ${angle}° 爬得完：求解器找得到走法，照著實際爬一遍也能完攀`, () => {
  const w = testWall(angle), path = findPath(w);
  assert.ok(path, '找不到完攀的走法');
  const tr = simulate(w, path, angle >= 35 ? 0.6 : 2);
  console.log(`  ${angle}°：${path.moves.length} 個動作，搜尋 ${path.popped} 個姿勢，pump 最高 ${tr.peak.toFixed(0)}，剩餘體力 ${tr.stamina.toFixed(0)} → ${tr.topped ? '完攀' : '掉落（' + tr.reason + '）'}`);
  assert.ok(tr.topped);
});

// ---------- 路線生成（SPEC 第 15 節） ----------
test('生成器：同樣的輸入一定生成同一條線；有起攀手點兩顆、起攀腳點兩顆、Top 點一顆', () => {
  const a = generate({ angle: 0, p: 3, seed: 42 }), b = generate({ angle: 0, p: 3, seed: 42 }), c = generate({ angle: 0, p: 3, seed: 43 });
  assert.deepEqual(a, b);
  assert.notDeepEqual(a.holds, c.holds);
  assert.equal(a.holds.filter(h => h.start && h.type !== 'foot').length, 2);
  assert.equal(a.holds.filter(h => h.start && h.type === 'foot').length, 2);
  assert.equal(a.holds.filter(h => h.top).length, 1);
  assert.ok(a.holds.every(h => h.x > 0.2 && h.x < 3.8 && h.y > 0.2 && h.y < 4.4));
});
test('生成器：難度參數越高，求解器模擬出來的疲勞越高', { todo: 'v1.8 加了肌群和彎臂代價之後不成立了：級數主要由姿勢和肌群決定，岩點好壞的影響變小。待 Ken 決定怎麼重新校準' }, () => {
  const peak = p => { let sum = 0, n = 0; for (let seed = 1; seed <= 4; seed++) { const w = generate({ angle: 0, p, seed }), path = findPath(w); if (!path) continue; const t = simulate(w, path); sum += t.topped ? t.peak : 100; n++; } return sum / n; };
  const easy = peak(-1), hard = peak(8);
  console.log(`  難度參數 -1 平均 pump ${easy.toFixed(0)}，難度參數 8 平均 ${hard.toFixed(0)}`);
  assert.ok(hard > easy + 20);
});
test('湊目標難度：垂直牆 V1 和 V4 湊得到，而且結果固定可重現', () => {
  const run = (target, seed) => { const it = searchRoute(0, target, seed); let r = it.next(); while (!r.done) r = it.next(); return r.value; };
  const v1 = run(1, 7), v4 = run(4, 7), again = run(4, 7);
  console.log(`  V1：試 ${v1.tries} 次得到 V${v1.grade}；V4：試 ${v4.tries} 次得到 V${v4.grade}`);
  assert.ok(Math.abs(v1.grade - 1) <= 1 && Math.abs(v4.grade - 4) <= 1);
  assert.deepEqual(v4.spec, again.spec);
  assert.equal(gradeOf(simulate(generate(v4.spec), findPath(generate(v4.spec)))), v4.grade, '用同一份規格重新生成，難度一樣');
});

// ---------- 關卡 ----------
import { LEVELS } from '../js/gen/levels.js';
test('21 關：三種角度各 7 關，每一關求解器都爬得完，算出來的級數跟表上一樣', () => {
  assert.equal(LEVELS.length, 21);
  LEVELS.forEach((l, i) => {
    assert.equal(l.angle, [-10, 0, 20][i % 3]);
    const w = generate({ angle: l.angle, p: l.p, seed: l.seed }), path = findPath(w);
    assert.ok(path, `第 ${i + 1} 關找不到走法`);
    assert.equal(gradeOf(simulate(w, path)), l.grade, `第 ${i + 1} 關的級數`);
  });
});

// ---------- 透視（SPEC 第 20 節） ----------
import { project, unproject, zoomAt } from '../js/render/persp.js';
test('透視：垂直牆不變；外傾上寬下窄、slab 上窄下寬；畫面位置反算回牆面位置是同一點', () => {
  const wall = a => ({ width: 4, height: 4.5, angle: a, holds: [] });
  assert.deepEqual(project(wall(0), { x: 1, y: 3 }), { x: 1, y: 3 });
  assert.ok(Math.abs(zoomAt(wall(35), 4.5) - 1.30) < 0.01 && Math.abs(zoomAt(wall(20), 4.5) - 1.16) < 0.01 && zoomAt(wall(-10), 4.5) < 0.95);
  assert.equal(zoomAt(wall(35), 0), 1);
  for (const a of [-10, 20, 35]) for (const p of [{ x: 0.3, y: 0.2 }, { x: 2, y: 2.4 }, { x: 3.7, y: 4.4 }]) {
    const q = unproject(wall(a), project(wall(a), p));
    assert.ok(Math.abs(q.x - p.x) < 1e-9 && Math.abs(q.y - p.y) < 1e-9);
  }
  assert.ok(project(wall(35), { x: 0, y: 4.5 }).x < 0 && project(wall(-10), { x: 0, y: 4.5 }).x > 0);
  // 轉了視角也要反算得回來（陀螺儀視角下還要能點）
  for (const a of [-10, 0, 35]) for (const yaw of [-0.9, 0.4, 0.95]) for (const p of [{ x: 0.3, y: 0.2 }, { x: 2, y: 2.4 }, { x: 3.7, y: 4.4 }]) {
    const q = unproject(wall(a), project(wall(a), p, 0, yaw), yaw);
    assert.ok(Math.abs(q.x - p.x) < 1e-4 && Math.abs(q.y - p.y) < 1e-4, `角度 ${a} 視角 ${yaw}`);
  }
  // 從側面看（視角 -90°）：離牆越遠的東西在畫面上越右邊
  assert.ok(project(wall(0), { x: 2, y: 1 }, 0.5, -Math.PI / 2).x > project(wall(0), { x: 2, y: 1 }, 0, -Math.PI / 2).x + 0.4);
});

// ---------- 立體骨架與關節活動度（SPEC 第 22 節） ----------
/** 檢查一副骨架：骨頭長度、手肘膝蓋夾角、膝蓋不反折、不穿牆 */
function checkSkeleton(sk, where) {
  const near = (a, b, L, name) => assert.ok(Math.abs(dist3(a, b) - L) < 0.01, `${where}：${name}長度 ${dist3(a, b).toFixed(3)} 應該是 ${L}`);
  for (const sd of ['l', 'r']) {
    near(sk.shoulder[sd], sk.elbow[sd], UPPER_ARM, '上臂'); near(sk.elbow[sd], sk.hand[sd], FOREARM, '前臂');
    near(sk.hip[sd], sk.knee[sd], THIGH, '大腿'); near(sk.knee[sd], sk.foot[sd], SHIN, '小腿');
    assert.ok(sk.knee[sd][2] >= 0.049 && sk.elbow[sd][2] >= 0.049, `${where}：關節穿進牆裡`);
  }
  const a = jointAngles(sk);
  for (const [k, v] of Object.entries(a)) assert.ok(v >= 33 && v <= 180.01, `${where}：${k} 夾角 ${v.toFixed(0)}° 超出活動度`);
}
for (const angle of [-10, 0, 20, 35]) test(`練習牆 ${angle}°：照走法爬的每一刻，骨架都符合人體（骨頭長度、關節夾角、肩肘髖膝的活動度、不穿牆）`, () => {
  const w = testWall(angle), path = findPath(w);
  let n = 0;
  simulate(w, path, 0.6, s => { if (s.phase === 'climb' && !s.drag) { const sk = poseOf(s); checkSkeleton(sk, `t=${s.time.toFixed(1)}`); if (s.st && s.st.ok) assert.ok(['lh', 'rh', 'lf', 'rf'].every(l => s.contacts[l].kind === 'free' || sk.bad[l] <= 0.17), `t=${s.time.toFixed(1)}：撐得住的姿勢關節都在活動度內 ${JSON.stringify(sk.bad)}`); n++; } });
  assert.ok(n > 50, '有檢查到足夠多的時間點');
});
test('受力用的重心來自骨架：把一隻腳伸出去，重心跟著往那邊移', () => {
  const ends = { lh: [1.82, 2.1, 0.05], rh: [2.18, 2.1, 0.05], lf: [1.9, 0.4, 0.05], rf: [2.1, 0.4, 0.05] };
  const a = buildSkeleton({ x: 2, y: 1.15 }, 0.3, 0, ends), b = buildSkeleton({ x: 2, y: 1.15 }, 0.3, 0, { ...ends, rf: [2.75, 0.75, 0] });
  assert.ok(b.com[0] > a.com[0] + 0.03, `重心往右移（${a.com[0].toFixed(3)} → ${b.com[0].toFixed(3)}）`);
  const s = newState(testWall(0)); startClimb(s); play(s, 1);
  assert.ok(s.sk && Math.abs(s.sk.com[2] - s.st.zc) < 1e-9, '靜力平衡用的重心離牆距離就是骨架算的');
});

// ---------- 肌群（SPEC 第 24 節）與往後躺（SPEC 13.5） ----------
import { muscleLoads } from '../js/core/muscles.js';
import { buildSkeleton } from '../js/core/skeleton.js';
test('肌群：手臂打直掛著幾乎不用二頭肌；彎著手臂掛，二頭肌出力很高', () => {
  const hang = (pelvisY) => { // 垂直牆，雙手抓 y=2.0 的點，腳懸空，身體在手的正下方
    const ends = { lh: [1.82, 2.0, 0.05], rh: [2.18, 2.0, 0.05], lf: [1.9, pelvisY - 0.8, 0.2], rf: [2.1, pelvisY - 0.8, 0.2] };
    const sk = buildSkeleton({ x: 2, y: pelvisY }, 0.2, 0, ends);
    return muscleLoads(sk, { lh: [0, 0.5, 0], rh: [0, 0.5, 0] }, 0);
  };
  const straight = hang(0.845), bent = hang(1.25);
  assert.ok(straight.biL < 0.32 && straight.biR < 0.32, `直臂二頭 ${straight.biL.toFixed(2)}`);
  assert.ok(bent.biL > 0.5 && bent.biL > straight.biL * 2.5, `彎臂二頭 ${bent.biL.toFixed(2)}`);
});
test('肌群：自動重心挑的位置二頭肌很輕鬆；手動把身體拉高、彎著手臂撐，手臂的肌群會越來越累', () => {
  const s = newState(testWall(0)); startClimb(s); play(s, 1.5);
  assert.ok(Math.max(s.st.mus.biL, s.st.mus.biR) < 0.5, `自動模式挑的位置二頭肌很輕鬆（${s.st.mus.biL.toFixed(2)}、${s.st.mus.biR.toFixed(2)}）`);
  s.contacts.lf = { kind: 'free' }; s.contacts.rf = { kind: 'free' }; // 雙腳放掉，只靠雙手掛著
  play(s, 0.4);
  const arms = o => Math.max(o.biL, o.biR, o.latL, o.latR);
  assert.ok(s.phase === 'climb' && arms(s.st.mus) > 0.3, `掛著時手臂的肌群在出力（${arms(s.st.mus).toFixed(2)}）`);
  const f0 = arms(s.mus);
  play(s, 3);
  assert.ok(arms(s.mus) > f0 + 2, '掛著會越來越累');
});
test('安全墜落：雙腳著地後往後躺（頭朝離開牆的方向），不是往旁邊倒', () => {
  const s = newState(testWall(0)); startClimb(s); play(s, 0.5);
  const x0 = s.pelvis.x;
  s.contacts.lh = { kind: 'free' }; s.contacts.rh = { kind: 'free' };
  play(s, 4);
  assert.equal(s.phase, 'fall');
  const sk = poseOf(s);
  assert.ok(Math.abs(sk.pelvis[0] - x0) < 0.3 && Math.abs(sk.head[0] - sk.pelvis[0]) < 0.05 && Math.abs(sk.pelvis[0] - s.landX) < 0.01, '沒有往左右倒');
  assert.ok(sk.head[2] > sk.pelvis[2] + 0.5, '頭在骨盆後面（離牆更遠）');
  assert.ok(sk.foot.l[2] < sk.pelvis[2] && sk.knee.l[1] > sk.pelvis[1] + 0.1, '腳留在前面、膝蓋屈起朝上');
  assert.ok(sk.head[1] < 0.2 && sk.pelvis[1] < 0.15, '背貼著地墊');
});

test('關節活動度：手腳放得到的姿勢，肩、肘、髖、膝都在人做得到的範圍內；做不到的姿勢放不上去', () => {
  const s = newState(testWall(0)); startClimb(s); play(s, 1);
  assert.ok(Object.values(s.sk.bad).every(v => v < 0.16), JSON.stringify(s.sk.bad));
  // 右手伸到身體左邊很遠的牆面上（手臂要穿過胸口）：長度搆得到，但肩膀轉不過去
  const far = { x: s.pelvis.x - 0.55, y: s.pelvis.y + 0.35 };
  s.mode = 'manual'; // 手動模式：身體不會自己移過去遷就
  beginDrag(s, 'rh'); s.drag.target = far; step(s, 1 / 60);
  assert.ok(!canReach(s, 'rh', far), '右手不能橫過胸口伸到左邊那麼遠');
  endDrag(s);
});

test('手伸直、用腿：外傾牆的起攀姿勢手肘接近打直；slab 和垂直牆體重在腳上，二頭肌很輕鬆', () => {
  for (const angle of [-10, 0, 20, 35]) {
    const s = newState(testWall(angle)); startClimb(s); play(s, 2);
    const a = jointAngles(s.sk);
    if (angle >= 20) assert.ok(Math.max(a.elbowL, a.elbowR) > 150 && Math.min(a.elbowL, a.elbowR) > 120, `${angle}°：手肘 ${a.elbowL.toFixed(0)}°、${a.elbowR.toFixed(0)}°`);
    assert.ok(Math.max(s.st.mus.biL, s.st.mus.biR) < 0.5, `${angle}°：二頭 ${s.st.mus.biL.toFixed(2)}、${s.st.mus.biR.toFixed(2)}`);
  }
});
test('膝蓋：大腿垂著時，小腿不能往側邊或往前折（只能往後收）', () => {
  // 骨盆在 (2, 1.2)、離牆 0.4；右腳踩在右邊跟膝蓋差不多高的地方——大腿朝下的話小腿就得往側邊折，這是做不到的
  const ends = { lh: [1.82, 2.2, 0.05], rh: [2.18, 2.2, 0.05], lf: [1.9, 0.4, 0.05], rf: [2.55, 0.82, 0.05] };
  const sk = buildSkeleton({ x: 2, y: 1.2 }, 0.4, 0, ends);
  const t = [sk.knee.r[0] - sk.hip.r[0], sk.knee.r[1] - sk.hip.r[1], sk.knee.r[2] - sk.hip.r[2]], w = [sk.foot.r[0] - sk.knee.r[0], sk.foot.r[1] - sk.knee.r[1], sk.foot.r[2] - sk.knee.r[2]];
  // 大腿如果幾乎垂直朝下（側向分量很小），小腿就不能主要朝側邊
  const thighDown = -t[1] / Math.hypot(...t) > 0.9, shinSide = Math.abs(w[0]) / Math.hypot(...w) > 0.8;
  assert.ok(!(thighDown && shinSide) || sk.bad.rf > 0.08, `大腿朝下、小腿橫著：bad=${sk.bad.rf.toFixed(2)}`);
  // 青蛙腿（大腿往外抬起、小腿朝下）是做得到的
  const frog = buildSkeleton({ x: 2, y: 1.1 }, 0.45, 0, { ...ends, lh: [1.82, 2.1, 0.05], rh: [2.18, 2.1, 0.05], lf: [1.6, 0.7, 0.05], rf: [2.4, 0.7, 0.05] });
  assert.ok(frog.knee.r[2] < frog.hip.r[2] && frog.knee.l[2] < frog.hip.l[2], '人面向牆：膝蓋在髖的前面（比較靠牆），不是往身後');
  assert.ok(frog.bad.lf < 0.08 && frog.bad.rf < 0.08, `青蛙腿 bad=${frog.bad.lf.toFixed(2)}、${frog.bad.rf.toFixed(2)}`);
});
