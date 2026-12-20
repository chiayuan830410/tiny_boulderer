import { autoPelvis, autoTarget } from "../core/body.js?v=965f31b52e";
import { attached, beginDrag, bestPelvis, contactPos, endDrag, newState, onLedge, step } from "../core/sim.js?v=965f31b52e";
const L = ["lh", "rh", "lf", "rf"];
function poseEval(s, ids) {
  L.forEach((l, i) => {
    s.contacts[l] = { kind: "hold", id: ids[i] };
  });
  s.phase = "climb";
  s.drag = null;
  const pts = attached(s), b = bestPelvis(s, pts, pts, autoTarget(pts), true);
  return { ok: b.st.ok, cost: b.cost, y: b.p.y };
}
const poseOk = (s, ids) => poseEval(s, ids).ok;
function findPath(w, limit = 500) {
  const s = newState(w);
  const sh = w.holds.filter((h) => h.start && h.type !== "foot").map((h) => h.id), sf = w.holds.filter((h) => h.start && h.type === "foot").map((h) => h.id);
  const top = w.holds.find((h) => h.top);
  if (sh.length < 2 || sf.length < 2 || !top) return null;
  const handHolds = w.holds.filter((h) => h.type !== "foot").map((h) => h.id), all = w.holds.map((h) => h.id);
  const pos = (l, id) => contactPos(s, l, { kind: "hold", id });
  const reach = (st) => autoPelvis({ lh: pos("lh", st[0]), rh: pos("rh", st[1]), lf: pos("lf", st[2]), rf: pos("rf", st[3]) }).err < 0.015;
  const key = (st) => st.join(","), H = (id) => w.holds[id];
  const remain = (st) => 2 * top.y - H(st[0]).y - H(st[1]).y + 0.25 * (2 * top.y - H(st[2]).y - H(st[3]).y);
  const first = [sh[0], sh[1], sf[0], sf[1]];
  const from = /* @__PURE__ */ new Map([[key(first), null]]);
  const open = [{ st: first, g: 0, f: 0, py: 0.9 }];
  let popped = 0;
  while (open.length && popped < limit) {
    let bi = 0;
    for (let i = 1; i < open.length; i++) if (open[i].f < open[bi].f) bi = i;
    const { st, g, py } = open.splice(bi, 1)[0];
    popped++;
    const ev = poseEval(s, st);
    if (!ev.ok) continue;
    if (st[0] === top.id && st[1] === top.id) {
      const moves = [];
      for (let c = st; from.get(key(c)); c = from.get(key(c)).prev) moves.unshift(from.get(key(c)).move);
      return { start: [["lh", sh[0]], ["rh", sh[1]], ["lf", sf[0]], ["rf", sf[1]]], moves, popped };
    }
    const here = g + 4 * ev.cost + 1.5 * Math.max(0, ev.y - py) ** 2;
    for (let i = 0; i < 4; i++) for (const id of i < 2 ? handHolds : all) {
      if (id === st[i]) continue;
      const n = st.slice();
      n[i] = id;
      if (from.has(key(n)) || !reach(n)) continue;
      const a = H(st[i]), b = H(id), d = Math.hypot(a.x - b.x, a.y - b.y);
      const down = b.y < a.y - 0.05 ? 0.4 : 0;
      const gn = here + 0.25 + 1.2 * d * d + down;
      from.set(key(n), { prev: st, move: [L[i], id] });
      open.push({ st: n, g: gn, f: gn + 4 * remain(n), py: ev.y });
    }
  }
  return null;
}
function simulate(w, path, pause = 2, restOnJugs = false) {
  const s = newState(w), dt = 1 / 30;
  const run = (sec) => {
    for (let i = 0; i < sec / dt && s.phase === "climb"; i++) step(s, dt);
  };
  const mv = ([l, id]) => {
    const h = w.holds[id];
    if (!beginDrag(s, l, h)) return false;
    if (s.phase === "climb") run(0.3);
    if (!s.drag) return false;
    s.drag.target = { x: h.x, y: h.y };
    endDrag(s);
    return true;
  };
  let peak = 0, ok = path.start.every(mv);
  for (const m of path.moves) {
    if (!ok) break;
    run(pause);
    if (restOnJugs && onLedge(s)) for (let i = 0; i < 30 && (Math.max(s.pump.lh, s.pump.rh) > 3 || s.stamina < 95) && s.phase === "climb"; i++) run(1);
    if (s.phase !== "climb" || !mv(m)) {
      ok = false;
      break;
    }
    peak = Math.max(peak, s.pump.lh, s.pump.rh);
  }
  if (ok) run(4);
  peak = Math.max(peak, s.pump.lh, s.pump.rh);
  return { topped: s.phase === "top", peak, time: s.time, stamina: s.stamina, reason: s.fallReason };
}
export {
  findPath,
  poseEval,
  poseOk,
  simulate
};
//# sourceMappingURL=solver.js.map
