// 用搜尋找出一條從起攀到 Top 的走法（測試共用）。回傳一串 [肢體, 岩點 id]
import { newState, contactPos } from '../js/core/sim.js';
import { autoPelvis } from '../js/core/body.js';
export function findPath(w) {
  const s = newState(w), L = ['lh', 'rh', 'lf', 'rf'];
  const hands = w.holds.filter(h => h.start && h.type !== 'foot').map(h => h.id), feet = w.holds.filter(h => h.start && h.type === 'foot').map(h => h.id);
  const handHolds = w.holds.filter(h => h.type !== 'foot').map(h => h.id), all = w.holds.map(h => h.id), top = w.holds.find(h => h.top).id;
  const pos = (l, id) => contactPos(s, l, { kind: 'hold', id });
  const ok = st => autoPelvis({ lh: pos('lh', st[0]), rh: pos('rh', st[1]), lf: pos('lf', st[2]), rf: pos('rf', st[3]) }).err < 0.015;
  const key = st => st.join(','), first = [hands[0], hands[1], feet[0], feet[1]];
  const seen = new Map([[key(first), null]]);
  let q = [first], found = null;
  while (q.length && !found) {
    const nx = [];
    for (const st of q) {
      if (st[0] === top && st[1] === top) { found = st; break; }
      for (let i = 0; i < 4; i++) for (const id of i < 2 ? handHolds : all) {
        if (id === st[i]) continue;
        const n = st.slice(); n[i] = id;
        if (seen.has(key(n)) || !ok(n)) continue;
        seen.set(key(n), { prev: st, move: [L[i], id] }); nx.push(n);
      }
    }
    q = nx;
  }
  if (!found) return null;
  const moves = [];
  for (let c = found; seen.get(key(c)); c = seen.get(key(c)).prev) moves.unshift(seen.get(key(c)).move);
  return { start: [['lh', hands[0]], ['rh', hands[1]], ['lf', feet[0]], ['rf', feet[1]]], moves };
}
