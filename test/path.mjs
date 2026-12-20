// 用搜尋找出一條從起攀到 Top 的走法（測試共用）：每個四點姿勢都要搆得到、而且靜力平衡撐得住。回傳一串 [肢體, 岩點 id]
import { newState, contactPos, bestPelvis, attached } from '../js/core/sim.js';
import { autoPelvis, autoTarget } from '../js/core/body.js';

const L = ['lh', 'rh', 'lf', 'rf'];
export function poseOk(s, st) {
  L.forEach((l, i) => { s.contacts[l] = { kind: 'hold', id: st[i] }; });
  s.phase = 'climb'; s.drag = null;
  const pts = attached(s);
  return bestPelvis(s, pts, pts, autoTarget(pts)).st.ok;
}
export function findPath(w, limit = 6000) {
  const s = newState(w);
  const hands = w.holds.filter(h => h.start && h.type !== 'foot').map(h => h.id), feet = w.holds.filter(h => h.start && h.type === 'foot').map(h => h.id);
  const handHolds = w.holds.filter(h => h.type !== 'foot').map(h => h.id), all = w.holds.map(h => h.id), top = w.holds.find(h => h.top).id;
  const pos = (l, id) => contactPos(s, l, { kind: 'hold', id });
  const reach = st => autoPelvis({ lh: pos('lh', st[0]), rh: pos('rh', st[1]), lf: pos('lf', st[2]), rf: pos('rf', st[3]) }).err < 0.015;
  const key = st => st.join(','), first = [hands[0], hands[1], feet[0], feet[1]];
  const y = id => w.holds[id].y, score = (st, g) => -(y(st[0]) + y(st[1])) - 0.3 * (y(st[2]) + y(st[3])) + g * 0.08;
  const from = new Map([[key(first), null]]), ok = new Map();
  const open = [{ st: first, g: 0 }];
  let popped = 0;
  while (open.length && popped < limit) {
    let bi = 0; for (let i = 1; i < open.length; i++) if (score(open[i].st, open[i].g) < score(open[bi].st, open[bi].g)) bi = i;
    const { st, g } = open.splice(bi, 1)[0];
    popped++;
    if (!ok.has(key(st))) ok.set(key(st), poseOk(s, st));
    if (!ok.get(key(st))) continue;
    if (st[0] === top && st[1] === top) {
      const moves = [];
      for (let c = st; from.get(key(c)); c = from.get(key(c)).prev) moves.unshift(from.get(key(c)).move);
      return { start: [['lh', hands[0]], ['rh', hands[1]], ['lf', feet[0]], ['rf', feet[1]]], moves, popped };
    }
    for (let i = 0; i < 4; i++) for (const id of i < 2 ? handHolds : all) {
      if (id === st[i]) continue;
      const n = st.slice(); n[i] = id;
      if (from.has(key(n)) || !reach(n)) continue;
      from.set(key(n), { prev: st, move: [L[i], id] });
      open.push({ st: n, g: g + 1 });
    }
  }
  return null;
}
