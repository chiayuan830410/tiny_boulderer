// 求解器（SPEC 15.2、15.3）：找出爬得完的走法，模擬爬一遍，估難度
import { Limb, Wall } from '../core/types.js';
import { autoPelvis, autoTarget } from '../core/body.js';
import { State, attached, beginDrag, bestPelvis, contactPos, endDrag, newState, onLedge, step } from '../core/sim.js';

const L: Limb[] = ['lh', 'rh', 'lf', 'rf'];
export type Move = [Limb, number]; // [肢體, 岩點 id]
export interface Path { start: Move[]; moves: Move[]; popped: number }

/** 四肢各放在指定岩點時：找不找得到撐得住的身體位置、那個姿勢有多費力、身體在哪 */
export function poseEval(s: State, ids: number[]): { ok: boolean; cost: number; y: number } {
  L.forEach((l, i) => { s.contacts[l] = { kind: 'hold', id: ids[i] }; });
  s.phase = 'climb'; s.drag = null;
  const pts = attached(s), b = bestPelvis(s, pts, pts, autoTarget(pts), true);
  return { ok: b.st.ok, cost: b.cost, y: b.p.y };
}
export const poseOk = (s: State, ids: number[]): boolean => poseEval(s, ids).ok;

/**
 * 搜尋從起攀到 Top 的走法。每個四點姿勢都要搆得到、而且撐得住。
 * 不是找最少動作，而是找「省力」的走法：姿勢越費力、一次移動越遠、重心一次升越多，成本越高（接近人會選的爬法）。
 */
export function findPath(w: Wall, limit = 500): Path | null {
  const s = newState(w);
  const sh = w.holds.filter(h => h.start && h.type !== 'foot').map(h => h.id), sf = w.holds.filter(h => h.start && h.type === 'foot').map(h => h.id);
  const top = w.holds.find(h => h.top);
  if (sh.length < 2 || sf.length < 2 || !top) return null;
  const handHolds = w.holds.filter(h => h.type !== 'foot').map(h => h.id), all = w.holds.map(h => h.id);
  const pos = (l: Limb, id: number) => contactPos(s, l, { kind: 'hold', id })!;
  const reach = (st: number[]): boolean => autoPelvis({ lh: pos('lh', st[0]), rh: pos('rh', st[1]), lf: pos('lf', st[2]), rf: pos('rf', st[3]) }).err < 0.015;
  const key = (st: number[]): string => st.join(','), H = (id: number) => w.holds[id];
  const remain = (st: number[]): number => 2 * top.y - H(st[0]).y - H(st[1]).y + 0.25 * (2 * top.y - H(st[2]).y - H(st[3]).y);
  const first = [sh[0], sh[1], sf[0], sf[1]];
  type Node = { st: number[]; g: number; f: number; py: number };
  const from = new Map<string, { prev: number[]; move: Move } | null>([[key(first), null]]);
  const open: Node[] = [{ st: first, g: 0, f: 0, py: 0.9 }];
  let popped = 0;
  while (open.length && popped < limit) {
    let bi = 0;
    for (let i = 1; i < open.length; i++) if (open[i].f < open[bi].f) bi = i;
    const { st, g, py } = open.splice(bi, 1)[0];
    popped++;
    const ev = poseEval(s, st);
    if (!ev.ok) continue;
    if (st[0] === top.id && st[1] === top.id) {
      const moves: Move[] = [];
      for (let c = st; from.get(key(c)); c = from.get(key(c))!.prev) moves.unshift(from.get(key(c))!.move);
      return { start: [['lh', sh[0]], ['rh', sh[1]], ['lf', sf[0]], ['rf', sf[1]]], moves, popped };
    }
    // 到這個姿勢的成本：姿勢本身的費力程度 + 重心這一步升了多少
    const here = g + 4 * ev.cost + 1.5 * Math.max(0, ev.y - py) ** 2;
    for (let i = 0; i < 4; i++) for (const id of i < 2 ? handHolds : all) {
      if (id === st[i]) continue;
      const n = st.slice(); n[i] = id;
      if (from.has(key(n)) || !reach(n)) continue;
      const a = H(st[i]), b = H(id), d = Math.hypot(a.x - b.x, a.y - b.y);
      const down = b.y < a.y - 0.05 ? 0.4 : 0; // 往回移要多一點理由
      const gn = here + 0.25 + 1.2 * d * d + down;
      from.set(key(n), { prev: st, move: [L[i], id] });
      open.push({ st: n, g: gn, f: gn + 4 * remain(n), py: ev.y });
    }
  }
  return null;
}

export interface Trial { topped: boolean; peak: number; time: number; stamina: number; reason: string }

/** 照走法用固定步調實際爬一遍：每步停 pause 秒、出手花 0.3 秒 */
export function simulate(w: Wall, path: Path, pause = 2, restOnJugs = false): Trial {
  const s = newState(w), dt = 1 / 30;
  const run = (sec: number): void => { for (let i = 0; i < sec / dt && s.phase === 'climb'; i++) step(s, dt); };
  const mv = ([l, id]: Move): boolean => {
    const h = w.holds[id];
    if (!beginDrag(s, l, h)) return false;
    if (s.phase === 'climb') run(0.3);
    if (!s.drag) return false;
    s.drag.target = { x: h.x, y: h.y }; endDrag(s);
    return true;
  };
  let peak = 0, ok = path.start.every(mv);
  for (const m of path.moves) {
    if (!ok) break;
    run(pause);
        if (restOnJugs && onLedge(s)) for (let i = 0; i < 30 && (Math.max(s.pump.lh, s.pump.rh) > 3 || s.stamina < 95) && s.phase === 'climb'; i++) run(1); // 長路線：站上平台就休息到恢復
    if (s.phase !== 'climb' || !mv(m)) { ok = false; break; }
    peak = Math.max(peak, s.pump.lh, s.pump.rh);
  }
  if (ok) run(4);
  peak = Math.max(peak, s.pump.lh, s.pump.rh);
  return { topped: s.phase === 'top', peak, time: s.time, stamina: s.stamina, reason: s.fallReason };
}
