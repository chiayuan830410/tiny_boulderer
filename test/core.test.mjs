// 規則測試：npm test
import test from 'node:test';
import assert from 'node:assert/strict';
import { testWall } from '../js/core/wall.js';
import { newState, beginDrag, endDrag, step, canReach, contactPos, canPick, tiltOf, bodyJoints, limbEnd } from '../js/core/sim.js';
import { autoPelvis } from '../js/core/body.js';

const place = (s, limb, id) => { const h = s.wall.holds[id]; assert.ok(beginDrag(s, limb, h), `拿得起 ${limb}`); s.drag.target = { x: h.x, y: h.y }; endDrag(s); return s.contacts[limb].kind === 'hold' && s.contacts[limb].id === id; };
const run = (s, sec) => { for (let i = 0; i < sec * 60 && s.phase === 'climb'; i++) step(s, 1 / 60); };
const play = (s, sec) => { for (let i = 0; i < sec * 60; i++) step(s, 1 / 60); };
const starts = w => ({ hands: w.holds.filter(h => h.start && h.type !== 'foot').map(h => h.id), feet: w.holds.filter(h => h.start && h.type === 'foot').map(h => h.id) });

function startClimb(s) {
  const { hands, feet } = starts(s.wall);
  assert.ok(place(s, 'lh', hands[0])); assert.ok(place(s, 'rh', hands[1]));
  assert.ok(place(s, 'lf', feet[0])); assert.ok(place(s, 'rf', feet[1]));
}

test('起攀前只能放起攀點；四肢都在起攀點才開始', () => {
  const s = newState(testWall());
  assert.equal(s.phase, 'pre');
  assert.equal(place(s, 'lh', 2), false, '起攀前不能抓非起攀點');
  assert.equal(place(s, 'lf', starts(s.wall).feet[0]), false, '手還沒抓起攀點，腳不能離地踩點');
  assert.equal(s.contacts.lf.kind, 'ground');
  startClimb(s);
  assert.equal(s.phase, 'climb');
  assert.equal(s.attempts, 1);
});

test('手不能抓腳點；只剩一隻手時拿不起來', () => {
  const s = newState(testWall());
  startClimb(s);
  const footId = s.wall.holds.find(h => h.type === 'foot' && !h.start).id;
  assert.equal(place(s, 'rh', footId), false);
  s.contacts.rh = { kind: 'free' };
  assert.equal(canPick(s, 'lh'), false);
  assert.equal(canPick(s, 'rh'), true);
});

test('不動也會 pump；岩點越難漲越快；pump 爆了會脫手、雙手都脫就掉落', () => {
  const s = newState(testWall());
  startClimb(s);
  run(s, 5);
  assert.ok(s.pump.rh > s.pump.lh, '右手在 edge、左手在 jug，右手應該比較 pump');
  s.pump.lh = 99.99; s.pump.rh = 99.99; s.contacts.lf = { kind: 'free' }; s.contacts.rf = { kind: 'free' };
  run(s, 20);
  assert.equal(s.phase, 'falling');
});

test('掉落動畫：自由落體、雙腳著地、倒下躺平，之後才出現結束畫面；計時在脫手時停止', () => {
  const s = newState(testWall());
  startClimb(s);
  s.contacts.lh = { kind: 'hold', id: 6 }; s.contacts.rh = { kind: 'hold', id: 6 }; s.contacts.lf = { kind: 'hold', id: 4 }; s.contacts.rf = { kind: 'hold', id: 4 };
  play(s, 1);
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
  const j = bodyJoints(s);
  assert.ok(j.head.y < 0.2 && limbEnd(s, 'lf').y < 0.1 && limbEnd(s, 'rh').y < 0.25, '頭、腳、手都貼著地墊');
  assert.equal(s.time, t);
});

test('甩手會回復 pump，另一隻手負擔變重', () => {
  const s = newState(testWall());
  startClimb(s);
  run(s, 1);
  const before = s.load.lh;
  s.pump.rh = 60; s.contacts.rh = { kind: 'free' };
  run(s, 3);
  assert.ok(s.pump.rh < 45);
  assert.ok(s.load.lh > before * 1.5);
});

test('手腳可以貼在牆面上（踢牆、撐牆、flag）', () => {
  const s = newState(testWall());
  const drop = (limb, x, y) => { assert.ok(beginDrag(s, limb, { x, y })); s.drag.target = { x, y }; endDrag(s); return s.contacts[limb].kind; };
  assert.notEqual(drop('lh', 1.5, 1.6), 'wall', '起攀前不能貼牆');
  startClimb(s);
  play(s, 0.5); const two = s.load.lh + s.load.rh;
  assert.equal(drop('rf', 2.75, 0.7), 'wall', '腳放在沒岩點的牆面上 = 貼牆');
  play(s, 0.5); const flag = s.load.lh + s.load.rh;
  s.contacts.rf = { kind: 'free' }; play(s, 0.5); const one = s.load.lh + s.load.rh;
  assert.ok(two < flag && flag < one, `貼牆的腳承重介於踩點和懸空之間 (${two.toFixed(2)} < ${flag.toFixed(2)} < ${one.toFixed(2)})`);
  assert.equal(drop('lf', 0.3, 3.9), 'hold', '搆不到的牆面：彈回原來的點');
  assert.equal(drop('rh', 2.6, 1.7), 'wall', '手也可以撐牆');
  assert.equal(canPick(s, 'lh'), false, '撐牆的手不算抓著，剩下那隻手拿不起來');
  s.pump.rh = 50; play(s, 2);
  assert.ok(s.pump.rh < 50 && s.phase === 'climb', '撐牆的手不漲 pump');
  s.contacts.lh = { kind: 'wall', x: 1.6, y: 1.7 }; play(s, 0.1);
  assert.equal(s.phase, 'falling', '兩手都沒抓岩點就掉落');
});

test('雙手在 Top 點穩住 3 秒才算完攀', () => {
  const s = newState(testWall());
  startClimb(s);
  const top = s.wall.holds.find(h => h.top).id;
  s.contacts.lh = { kind: 'hold', id: top }; s.contacts.rh = { kind: 'hold', id: top };
  s.contacts.lf = { kind: 'hold', id: 5 }; s.contacts.rf = { kind: 'hold', id: 5 };
  run(s, 2.5); assert.equal(s.phase, 'climb');
  run(s, 1); assert.equal(s.phase, 'top');
});

test('測試牆爬得完（自動模式下搜尋得到從起攀到 Top 的走法）', () => {
  const w = testWall();
  const s = newState(w);
  const { hands, feet } = starts(w);
  const handHolds = w.holds.filter(h => h.type !== 'foot').map(h => h.id);
  const allHolds = w.holds.map(h => h.id);
  const top = w.holds.find(h => h.top).id;
  const pos = (l, id) => contactPos(s, l, { kind: 'hold', id });
  const feasible = st => autoPelvis({ lh: pos('lh', st[0]), rh: pos('rh', st[1]), lf: pos('lf', st[2]), rf: pos('rf', st[3]) }).err < 0.015;
  const key = st => st.join(',');
  const first = [hands[0], hands[1], feet[0], feet[1]];
  assert.ok(feasible(first), '起攀姿勢要搆得到');
  const seen = new Map([[key(first), null]]);
  let queue = [first], found = null;
  while (queue.length && !found) {
    const next = [];
    for (const st of queue) {
      if (st[0] === top && st[1] === top) { found = st; break; }
      for (let i = 0; i < 4; i++) for (const id of i < 2 ? handHolds : allHolds) {
        if (id === st[i]) continue;
        const n = st.slice(); n[i] = id;
        if (seen.has(key(n)) || !feasible(n)) continue;
        seen.set(key(n), st); next.push(n);
      }
    }
    queue = next;
  }
  assert.ok(found, '找不到完攀的走法');
  let moves = 0; for (let c = found; seen.get(key(c)); c = seen.get(key(c))) moves++;
  console.log(`  最少 ${moves} 個動作完攀，搜尋了 ${seen.size} 種姿勢`);
});
