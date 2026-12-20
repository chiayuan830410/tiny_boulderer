import { LIMBS, isHand } from "./types.js?v=c2deaa3065";
import { BODY_Z_MIN, LEG, autoPelvis, autoTarget, dist, leanOf, limbSide, planarReach, project, reachFrom, shoulderZ } from "./body.js?v=c2deaa3065";
import { HOLD_Z, solveStatics } from "./statics.js?v=c2deaa3065";
import { buildSkeleton, dist3, restEnd } from "./skeleton.js?v=c2deaa3065";
import { FATIGUE_K, MUSCLES, MUSCLE_NAME, muscleLoads, worstMuscle } from "./muscles.js?v=c2deaa3065";
const SNAP = 0.14;
const TOP_HOLD_SECONDS = 3;
const SHAKE_R = 0.36;
const PUMP_K = 28;
const strainOf = (e) => Math.pow(Math.max(0, e - 0.08), 1.4);
const PUMP_RECOVER = 1;
const MUS_K = 9, MUS_RECOVER = 0.4;
const muscleStrain = (e) => Math.pow(Math.max(0, Math.min(1.5, e) - 0.1), 1.6);
const SHAKE_RECOVER = 7;
const DRAG_RECOVER = 2;
const STAMINA_PER_SEC = 0.4;
const STAMINA_PER_MOVE = 1.2;
const STAMINA_LEGS = 1;
const RISE_STAMINA = 5;
const RISE_PUMP = 25;
const GRACE = 0.5;
function newState(wall, mode = "auto", attempts = 0) {
  const cx = wall.holds.filter((h) => h.start).reduce((s2, h) => s2 + h.x, 0) / Math.max(1, wall.holds.filter((h) => h.start).length) || wall.width / 2;
  const s = {
    wall,
    phase: "pre",
    mode,
    contacts: { lh: { kind: "free" }, rh: { kind: "free" }, lf: { kind: "ground", x: cx - 0.15 }, rf: { kind: "ground", x: cx + 0.15 } },
    pelvis: { x: cx, y: 0.85 },
    bodyZ: 0.35,
    goalZ: 0.35,
    drag: null,
    pump: { lh: 0, rh: 0 },
    mus: Object.fromEntries(MUSCLES.map((m) => [m, 0])),
    weak: {},
    stamina: 100,
    time: 0,
    topTimer: 0,
    attempts,
    moves: 0,
    fallReason: "",
    st: null,
    sk: null,
    unstable: 0,
    goal: { x: cx, y: 0.82 },
    goalOk: true,
    goalKey: "",
    stKey: "",
    slipT: 9,
    fallD: 0,
    fallT: 0,
    fallVy: 0,
    landT: -1,
    landX: 0,
    fallDir: 1
  };
  s.pelvis = autoPelvis(attached(s)).p;
  return s;
}
const holdOf = (s, id) => s.wall.holds[id];
function contactPos(s, limb, c) {
  if (c.kind === "hold") {
    const h = holdOf(s, c.id);
    return { x: h.x + limbSide(limb) * 0.03, y: h.y };
  }
  if (c.kind === "ground") return { x: c.x, y: 0 };
  if (c.kind === "wall") return { x: c.x, y: c.y };
  return null;
}
function attached(s) {
  const pts = {};
  for (const l of LIMBS) {
    if (s.drag && s.drag.limb === l) continue;
    const p = contactPos(s, l, s.contacts[l]);
    if (p) pts[l] = p;
  }
  return pts;
}
const handOnHold = (s) => ["lh", "rh"].some((l) => s.contacts[l].kind === "hold" && !(s.drag && s.drag.limb === l));
function allowed(s, limb, h) {
  if (isHand(limb) && h.type === "foot") return false;
  if (s.phase === "pre" && !h.start) return false;
  if (s.phase === "pre" && !isHand(limb) && !handOnHold(s)) return false;
  return true;
}
function endZ(s, limb, extra) {
  if (limb === extra || s.drag && s.drag.limb === limb) return HOLD_Z;
  const k = s.contacts[limb].kind;
  return k === "hold" ? HOLD_Z : k === "wall" ? 0 : null;
}
function reachAt(s, bodyZ, extra) {
  const r = {};
  for (const l of LIMBS) {
    const ez = l === extra ? HOLD_Z : endZ(s, l);
    if (ez !== null) r[l] = planarReach(l, isHand(l) ? shoulderZ(bodyZ) : bodyZ, ez);
  }
  return r;
}
const ROM_TOL = 0.08;
const REACH_Z = BODY_Z_MIN + 0.03;
const REACH_TRY = [[0, 0], [0.12, 0], [-0.12, 0], [0, 0.12], [0, -0.12], [0, -0.24]];
const HOLD_REACH = Object.fromEntries(LIMBS.map((l) => [l, planarReach(l, isHand(l) ? shoulderZ(REACH_Z) : REACH_Z, HOLD_Z)]));
function canReach(s, limb, target) {
  const pts = attached(s), r = reachAt(s, REACH_Z, limb);
  delete pts[limb];
  const kin = { ...pts, [limb]: target };
  if (s.mode === "manual") return reachFrom(s.pelvis, pts, limb, target, r) && [s.bodyZ, 0.2, 0.32, 0.45, 0.6].some((z) => skeletonAt(s, s.pelvis, z, kin, 0, limb).bad[limb] < ROM_TOL);
  const ap = autoPelvis(kin, r);
  if (ap.err >= 0.015) return false;
  for (const z of [0.2, 0.45]) for (const [dx, dy] of REACH_TRY) {
    const pr = project({ x: ap.p.x + dx, y: ap.p.y + dy }, kin, reachAt(s, z, limb));
    if (pr.err < 0.015 && skeletonAt(s, pr.p, z, kin, 0, limb).bad[limb] < ROM_TOL * 2) return true;
  }
  return false;
}
function reachableHolds(s, limb) {
  return s.wall.holds.filter((h) => allowed(s, limb, h) && canReach(s, limb, { x: h.x + limbSide(limb) * 0.03, y: h.y }));
}
function nearestHold(s, limb, p) {
  let best = null, bd = SNAP;
  for (const h of s.wall.holds) {
    if (!allowed(s, limb, h)) continue;
    const d = dist(h, p);
    if (d < bd) {
      bd = d;
      best = h;
    }
  }
  return best;
}
function canPressWall(s, limb, p) {
  if (s.phase !== "climb") return false;
  if (p.x < 0.05 || p.x > s.wall.width - 0.05 || p.y < 0.1 || p.y > s.wall.height - 0.05) return false;
  return canReach(s, limb, p);
}
function shakeZone(s, limb) {
  return { x: s.pelvis.x + limbSide(limb) * 0.36, y: s.pelvis.y + 0.1 };
}
const handsOnHolds = (s) => ["lh", "rh"].filter((l) => s.contacts[l].kind === "hold" && !(s.drag && s.drag.limb === l));
function canPick(s, limb) {
  if (s.phase !== "pre" && s.phase !== "climb") return false;
  if (s.drag) return false;
  if (s.phase === "climb" && isHand(limb) && s.contacts[limb].kind === "hold" && handsOnHolds(s).length === 1) {
    const pts = attached(s);
    delete pts[limb];
    if (!bestPelvis(s, pts, pts, s.pelvis).st.ok) return false;
  }
  return true;
}
function beginDrag(s, limb, p) {
  if (!canPick(s, limb)) return false;
  s.drag = { limb, from: s.contacts[limb], target: p };
  return true;
}
function dragTo(s, p) {
  if (s.drag) s.drag.target = p;
}
function endDrag(s) {
  const d = s.drag;
  if (!d) return;
  const { limb, from, target } = d;
  const h = nearestHold(s, limb, target);
  let next = from;
  if (h && canReach(s, limb, { x: h.x + limbSide(limb) * 0.03, y: h.y })) {
    next = { kind: "hold", id: h.id };
  } else if (isHand(limb) && s.phase === "climb" && dist(target, shakeZone(s, limb)) <= SHAKE_R) {
    next = { kind: "free" };
  } else if (!isHand(limb) && s.phase === "pre" && target.y < 0.25) {
    const x = Math.max(0.2, Math.min(s.wall.width - 0.2, target.x));
    if (canReach(s, limb, { x, y: 0 })) next = { kind: "ground", x };
  } else if (canPressWall(s, limb, target)) {
    next = { kind: "wall", x: target.x, y: target.y };
  }
  s.drag = null;
  const moved = next.kind !== from.kind || next.kind === "wall" || next.kind === "hold" && from.kind === "hold" && next.id !== from.id;
  s.contacts[limb] = next;
  if (moved && (next.kind === "hold" || next.kind === "wall")) {
    s.moves++;
    if (s.phase === "climb") s.stamina = Math.max(0, s.stamina - STAMINA_PER_MOVE);
  }
  if (s.phase === "pre" && LIMBS.every((l) => {
    const c = s.contacts[l];
    return c.kind === "hold" && holdOf(s, c.id).start;
  })) {
    s.phase = "climb";
    s.attempts++;
    s.time = 0;
  }
}
function moveBody(s, p) {
  if (s.mode !== "manual" || s.phase !== "pre" && s.phase !== "climb") return;
  const pts = attached(s), q = project(p, pts, reachAt(s, s.bodyZ)).p;
  const worst = (at) => {
    const sk = skeletonAt(s, at, s.bodyZ, pts);
    return Math.max(...LIMBS.map((l) => pts[l] ? sk.bad[l] : 0));
  };
  const b1 = worst(q);
  if (b1 > ROM_TOL && b1 >= worst(s.pelvis)) return;
  s.pelvis = q;
}
function setMode(s, m) {
  s.mode = m;
}
function endsOf(s, pelvis, bodyZ, lean, kin, t = 0, extra) {
  const out = {};
  for (const l of LIMBS) {
    const p = kin[l];
    if (!p) {
      out[l] = restEnd(l, pelvis, bodyZ, lean, s.phase === "climb" && isHand(l) ? Math.sin(t * 22) * 0.035 : 0);
      continue;
    }
    const ez = endZ(s, l, extra);
    out[l] = ez === null ? groundEnd(s, p.x, bodyZ) : [p.x, p.y, ez];
  }
  return out;
}
function groundEnd(s, x, d) {
  const a = s.wall.angle * Math.PI / 180;
  return [x, d * Math.sin(a), d * Math.cos(a)];
}
function skeletonAt(s, pelvis, bodyZ, kin, t = 0, extra) {
  const lean = leanOf(pelvis, kin);
  return buildSkeleton(pelvis, bodyZ, lean, endsOf(s, pelvis, bodyZ, lean, kin, t, extra));
}
function supportsOf(s, sk, pts) {
  const out = [];
  for (const l of LIMBS) {
    const p = pts[l], c = s.contacts[l];
    if (!p) continue;
    let legExt = l === "lf" ? dist3(sk.hip.l, sk.foot.l) / LEG : l === "rf" ? dist3(sk.hip.r, sk.foot.r) / LEG : 1;
    if (l === "lf" && s.weak.quadL || l === "rf" && s.weak.quadR) legExt = Math.min(legExt, 0.3);
    if (c.kind === "hold") {
      const h = holdOf(s, c.id);
      out.push(isHand(l) ? { limb: l, x: p.x, y: p.y, kind: "hand", type: h.type, dir: h.dir } : { limb: l, x: p.x, y: p.y, kind: "foot", legExt });
    } else if (c.kind === "wall") out.push({ limb: l, x: p.x, y: p.y, kind: isHand(l) ? "handWall" : "footWall", legExt });
  }
  return out;
}
function staticsAt(s, pelvis, bodyZ, pts, kin = pts, lenient = false) {
  const sk = skeletonAt(s, pelvis, bodyZ, kin);
  const sup = supportsOf(s, sk, pts), hands = sup.some((q) => q.kind === "hand"), feet = sup.some((q) => q.kind === "foot" || q.kind === "footWall");
  const judge = (hang) => {
    const st2 = solveStatics(sup, sk.com[0], sk.com[1], s.wall.angle, sk.com[2], bodyZ <= 0.22, hang);
    const mus = muscleLoads(sk, st2.force, s.wall.angle), w = worstMuscle(mus, s.weak);
    st2.mus = mus;
    const rom = Math.max(...LIMBS.map((l) => pts[l] ? sk.bad[l] : 0));
    if (rom > (lenient ? ROM_TOL * 2 : ROM_TOL)) {
      st2.ok = false;
      st2.overload = Math.max(st2.overload, rom);
      st2.weakest = "joint";
    }
    if (st2.ok && w.over > (lenient ? 0.12 : 0.02)) {
      st2.ok = false;
      st2.overload = Math.max(st2.overload, w.over);
      st2.weakest = w.muscle ?? void 0;
    }
    return st2;
  };
  let st = judge(false);
  if (hands && feet) {
    const alt = judge(true);
    if (costAt(alt) < costAt(st)) st = alt;
  }
  return { st, sk };
}
function costAt(st) {
  if (!st.ok) return 50 + st.residual * 100 + st.overload * 100;
  let c = 0;
  for (const l of LIMBS) {
    const e = st.effort[l];
    if (e === void 0) continue;
    c += isHand(l) ? strainOf(e) + 0.05 * e : 0.3 * e * e;
  }
  const mus = st.mus;
  if (mus) for (const m of MUSCLES) c += MUS_K / PUMP_K * FATIGUE_K[m] * muscleStrain(mus[m]);
  return c;
}
const Z_FINE = [0.2, 0.32, 0.45, 0.6], Z_COARSE = [0.2, 0.45];
const XY_FINE = [[0, 0], [0.12, 0], [-0.12, 0], [0, 0.12], [0, -0.12], [0.12, 0.12], [-0.12, 0.12], [0.12, -0.12], [-0.12, -0.12], [0.24, 0], [-0.24, 0], [0, 0.24], [0, -0.24], [0.18, 0], [-0.18, 0], [0, 0.18], [0, -0.18]];
const XY_COARSE = [[0, 0], [0.18, 0], [-0.18, 0], [0, 0.18], [0, -0.18]];
function bestPelvis(s, pts, kin, prev, coarse = false, onlyAt = false) {
  const base = autoTarget(kin);
  let best = null, bestCost = Infinity;
  const tryAt = (q, z2) => {
    const pr = project(q, kin, reachAt(s, z2));
    if (pr.err > 0.015) return;
    const { st: st2 } = staticsAt(s, pr.p, z2, pts, kin);
    const raw = costAt(st2), c = raw + 0.15 * dist(pr.p, prev) + 0.05 * Math.abs(z2 - s.bodyZ);
    if (c < bestCost) {
      bestCost = c;
      best = { p: pr.p, z: z2, st: st2, cost: raw };
    }
  };
  for (const z2 of coarse ? Z_COARSE : Z_FINE) {
    tryAt(prev, z2);
    if (!onlyAt) for (const [dx, dy] of coarse ? XY_COARSE : XY_FINE) tryAt({ x: base.x + dx, y: base.y + dy }, z2);
  }
  if (best && !coarse && !onlyAt) for (const d of [0.05, 0.025]) {
    const c = best;
    for (const [dx, dy] of [[d, 0], [-d, 0], [0, d], [0, -d]]) tryAt({ x: c.p.x + dx, y: c.p.y + dy }, c.z);
  }
  if (best) return best;
  const z = REACH_Z, p = project(onlyAt ? prev : base, kin, reachAt(s, z)).p, { st } = staticsAt(s, p, z, pts, kin);
  return { p, z, st, cost: costAt(st) };
}
const GRAVITY = 9.8;
const LAND_Y = 0.81;
const CROUCH_Y = 0.5;
const LIE_Y = 0.08;
const CROUCH_T = 0.15;
const TOPPLE_T = 0.4;
const RESULT_DELAY = 0.8;
function fall(s, reason) {
  s.phase = "falling";
  s.fallReason = reason;
  s.drag = null;
  for (const l of LIMBS) s.contacts[l] = { kind: "free" };
  s.fallT = 0;
  s.fallVy = 0;
  s.landT = -1;
  const a = s.wall.angle * Math.PI / 180;
  s.fallD = s.pelvis.y * Math.sin(a) + s.bodyZ * Math.cos(a);
  s.pelvis = { x: s.pelvis.x, y: Math.max(LAND_Y, s.pelvis.y * Math.cos(a) - s.bodyZ * Math.sin(a)) };
}
function bail(s) {
  if (s.phase === "climb") fall(s, "\u653E\u624B\u8DF3\u4E0B\u4F86");
}
function lieK(s) {
  if (s.phase !== "falling" && s.phase !== "fall" || s.landT < CROUCH_T) return 0;
  const k = Math.min(1, (s.landT - CROUCH_T) / TOPPLE_T);
  return k * k * (3 - 2 * k);
}
function stepFall(s, dt) {
  s.fallT += dt;
  if (s.landT < 0) {
    s.fallVy -= GRAVITY * dt;
    s.pelvis.y += s.fallVy * dt;
    if (s.pelvis.y <= LAND_Y) {
      s.pelvis.y = LAND_Y;
      s.landT = 0;
      s.landX = s.pelvis.x;
    }
    return;
  }
  s.landT += dt;
  const k = lieK(s), crouch = LAND_Y + (CROUCH_Y - LAND_Y) * Math.min(1, s.landT / CROUCH_T);
  s.pelvis = { x: s.landX, y: crouch * (1 - k) + LIE_Y * k };
  if (s.landT >= CROUCH_T + TOPPLE_T + RESULT_DELAY) s.phase = "fall";
}
function tiltOf(s) {
  if (s.phase !== "falling" && s.phase !== "fall") return void 0;
  return s.landT < 0 ? 0 : lieK(s) * (Math.PI / 2);
}
function worldToWall(angle, p) {
  const a = angle * Math.PI / 180, c = Math.cos(a), sn = Math.sin(a);
  return [p[0], p[1] * c + p[2] * sn, p[2] * c - p[1] * sn];
}
function fallPose(s, t) {
  const phi = tiltOf(s) ?? 0, k = lieK(s), air = s.landT < 0;
  const far = Math.max(s.fallD + 0.3, 0.6), D0 = far + (s.fallD - far) * Math.max(0, 1 - s.fallT / 0.4);
  const D = D0 + 0.4 * k;
  const px = s.pelvis.x, py = s.pelvis.y, up = [air ? Math.sin(s.fallT * 9) * 0.1 : 0, Math.cos(phi), Math.sin(phi)];
  const neck = [px + up[0] * 0.5, py + up[1] * 0.5, D + up[2] * 0.5];
  const mix = (a, b) => [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k, a[2] + (b[2] - a[2]) * k];
  const ends = {};
  for (const l of LIMBS) {
    const sd = limbSide(l);
    if (!isHand(l)) {
      const stand = air ? [px + sd * 0.14, Math.max(0, py - 0.74), D - 0.08] : [s.landX + sd * 0.16, 0, D0 - 0.05];
      ends[l] = mix(stand, [s.landX + sd * 0.18, 0.03, D0 - 0.05]);
    } else {
      const upK = air ? 1 : Math.max(0, 1 - s.landT * 5), wob = air ? Math.sin(t * 26 + sd) * 0.06 : 0;
      const stand = [neck[0] + sd * (0.4 + 0.1 * upK) + wob, neck[1] + 0.45 * upK - 0.5 * (1 - upK), D - 0.12];
      ends[l] = mix(stand, [px + sd * 0.55, 0.04, D + 0.3]);
    }
  }
  const w = buildSkeleton({ x: px, y: py }, D, 0, ends, { up, right: [1, 0, 0], lying: k > 0.5 });
  const conv = (p) => worldToWall(s.wall.angle, [p[0], air ? p[1] : Math.max(0.02, p[1]), p[2]]);
  const pair = (q) => ({ l: conv(q.l), r: conv(q.r) });
  return { pelvis: conv(w.pelvis), neck: conv(w.neck), head: conv(w.head), shoulder: pair(w.shoulder), hip: pair(w.hip), elbow: pair(w.elbow), knee: pair(w.knee), hand: pair(w.hand), foot: pair(w.foot), com: conv(w.com), bad: w.bad };
}
function poseOf(s, t = 0) {
  if (s.phase === "falling" || s.phase === "fall") return fallPose(s, t);
  const kin = attached(s);
  if (s.drag) kin[s.drag.limb] = s.drag.target;
  return skeletonAt(s, s.pelvis, s.bodyZ, kin, t);
}
function step(s, dt) {
  if (s.phase === "falling") return stepFall(s, dt);
  if (s.phase === "fall") return;
  const pts = attached(s), y0 = s.pelvis.y;
  if (s.phase !== "climb") {
    if (s.mode === "auto") {
      const withDrag = { ...pts };
      if (s.drag && canReach(s, s.drag.limb, s.drag.target)) withDrag[s.drag.limb] = s.drag.target;
      const r = reachAt(s, s.bodyZ), target = autoPelvis(withDrag, r).p, k = Math.min(1, dt * 10);
      s.pelvis = project({ x: s.pelvis.x + (target.x - s.pelvis.x) * k, y: s.pelvis.y + (target.y - s.pelvis.y) * k }, pts, r).p;
    } else s.pelvis = project(s.pelvis, pts, reachAt(s, s.bodyZ)).p;
    s.goalZ = 0.3;
    s.bodyZ += (s.goalZ - s.bodyZ) * Math.min(1, dt * 8);
    s.st = null;
    s.unstable = 0;
    return;
  }
  let approaching = false;
  const sig = LIMBS.map((l) => {
    const c = s.contacts[l];
    return c.kind === "hold" ? "h" + c.id : c.kind === "wall" ? `w${c.x.toFixed(2)},${c.y.toFixed(2)}` : c.kind[0];
  }).join("|") + "|" + (s.drag ? s.drag.limb : "") + "|" + s.wall.angle;
  if (s.mode === "auto") {
    const kin = { ...pts };
    let key = sig;
    if (s.drag && canReach(s, s.drag.limb, s.drag.target)) {
      kin[s.drag.limb] = s.drag.target;
      key += `|${s.drag.target.x / 0.08 | 0},${s.drag.target.y / 0.08 | 0}`;
    }
    if (key !== s.goalKey) {
      const g = bestPelvis(s, pts, kin, s.pelvis);
      s.goal = g.p;
      s.goalZ = g.z;
      s.goalOk = g.st.ok;
      s.goalKey = key;
    }
    const k = Math.min(1, dt * 10), d0 = dist(s.pelvis, s.goal) + Math.abs(s.bodyZ - s.goalZ);
    s.bodyZ += (s.goalZ - s.bodyZ) * k;
    const lin = { x: s.pelvis.x + (s.goal.x - s.pelvis.x) * k, y: s.pelvis.y + (s.goal.y - s.pelvis.y) * k }, pj = project(lin, pts, reachAt(s, s.bodyZ)).p;
    s.pelvis = dist(pj, s.goal) < dist(s.pelvis, s.goal) - 1e-4 ? pj : lin;
    let d1 = dist(s.pelvis, s.goal) + Math.abs(s.bodyZ - s.goalZ);
    if (d1 <= 0.03) {
      s.bodyZ = s.goalZ;
      s.pelvis = project(s.goal, pts, reachAt(s, s.bodyZ)).p;
      d1 = 0;
    }
    approaching = s.goalOk && d1 > 0.03 && d1 < d0 - 1e-4;
  } else {
    const key = sig + `|${Math.round(s.pelvis.x * 50)},${Math.round(s.pelvis.y * 50)}`;
    if (key !== s.goalKey) {
      s.goalZ = bestPelvis(s, pts, pts, s.pelvis, false, true).z;
      s.goalKey = key;
    }
    s.bodyZ += (s.goalZ - s.bodyZ) * Math.min(1, dt * 10);
    s.pelvis = project(s.pelvis, pts, reachAt(s, s.bodyZ)).p;
    s.goal = s.pelvis;
  }
  const stKey = sig + `|${Math.round(s.pelvis.x * 200)},${Math.round(s.pelvis.y * 200)},${Math.round(s.bodyZ * 200)}`;
  if (stKey !== s.stKey || !s.st || !s.sk) {
    const r = staticsAt(s, s.pelvis, s.bodyZ, pts, pts, true);
    s.st = r.st;
    s.sk = r.sk;
    s.stKey = stKey;
  }
  const st = s.st, sk = s.sk;
  s.time += dt;
  s.slipT += dt;
  const rise = Math.max(0, s.pelvis.y - y0);
  const feetE = ["lf", "rf"].map((l) => st.effort[l] ?? 0);
  s.stamina = Math.max(0, s.stamina - (STAMINA_PER_SEC + STAMINA_LEGS * (feetE[0] + feetE[1]) / 2) * dt - RISE_STAMINA * rise);
  const fatigue = 1 + (1 - s.stamina / 100) * 0.8;
  const recover = PUMP_RECOVER * (0.4 + 0.6 * (s.stamina / 100));
  for (const l of ["lh", "rh"]) {
    const c = s.contacts[l];
    let rate;
    if (s.drag && s.drag.limb === l) rate = -DRAG_RECOVER;
    else if (c.kind === "free") rate = -SHAKE_RECOVER;
    else {
      const e = Math.min(1.5, st.effort[l] ?? 0);
      rate = PUMP_K * strainOf(e) * fatigue - recover;
      s.pump[l] += RISE_PUMP * rise * e;
    }
    s.pump[l] = Math.max(0, Math.min(100, s.pump[l] + rate * dt));
    if (s.pump[l] >= 100 && c.kind === "hold" && !(s.drag && s.drag.limb === l)) s.contacts[l] = { kind: "free" };
  }
  const mus = st.mus;
  if (mus) for (const m of MUSCLES) {
    const side = m.endsWith("L") ? "lh" : "rh", arm = /^(bi|tri|lat|delt)/.test(m), c = s.contacts[side];
    let rate = MUS_K * FATIGUE_K[m] * muscleStrain(mus[m]) * fatigue - MUS_RECOVER * (0.4 + 0.6 * (s.stamina / 100));
    if (arm && s.drag && s.drag.limb === side) rate = -DRAG_RECOVER;
    else if (arm && c.kind === "free") rate = -SHAKE_RECOVER;
    s.mus[m] = Math.max(0, Math.min(100, s.mus[m] + rate * dt));
    if (s.mus[m] >= 100) s.weak[m] = true;
    else if (s.mus[m] < 80) s.weak[m] = false;
  }
  if (s.stamina <= 0) return fall(s, "\u9AD4\u529B\u8017\u76E1");
  s.unstable = st.ok || approaching ? 0 : s.unstable + dt;
  if (s.unstable >= GRACE) {
    const onWall = LIMBS.filter((l) => s.contacts[l].kind === "wall" && !(s.drag && s.drag.limb === l));
    if (onWall.length) {
      for (const l of onWall) s.contacts[l] = { kind: "free" };
      s.unstable = 0;
      s.slipT = 0;
    } else {
      const noHands = ["lh", "rh"].every((l) => st.effort[l] === void 0 || s.contacts[l].kind !== "hold");
      return fall(s, noHands ? "\u96D9\u624B\u90FD\u6C92\u6293\u8457" : s.pump.lh >= 100 || s.pump.rh >= 100 ? "\u524D\u81C2 pump \u7206\u4E86\uFF0C\u812B\u624B" : st.weakest === "joint" ? "\u59FF\u52E2\u8D85\u51FA\u95DC\u7BC0\u6D3B\u52D5\u5EA6" : st.weakest ? `${MUSCLE_NAME[st.weakest]}${s.weak[st.weakest] ? "\u6C92\u529B\u4E86" : "\u6490\u4E0D\u4F4F"}` : st.overload > 0.02 && st.residual < 0.05 ? "\u6490\u4E0D\u4F4F\u9AD4\u91CD" : "\u5931\u53BB\u5E73\u8861\uFF0C\u88AB\u7529\u4E0B\u4F86");
    }
  }
  const onTop = ["lh", "rh"].every((l) => {
    const c = s.contacts[l];
    return c.kind === "hold" && !!holdOf(s, c.id).top && !(s.drag && s.drag.limb === l);
  });
  s.topTimer = onTop ? s.topTimer + dt : 0;
  if (s.topTimer >= TOP_HOLD_SECONDS) s.phase = "top";
}
function armFatigue(s, side) {
  const S = side === "l" ? "L" : "R";
  return Math.max(s.pump[side === "l" ? "lh" : "rh"], s.mus[`bi${S}`], s.mus[`tri${S}`], s.mus[`lat${S}`], s.mus[`delt${S}`]);
}
const peakFatigue = (s) => Math.max(s.pump.lh, s.pump.rh, ...MUSCLES.map((m) => s.mus[m]));
export {
  CROUCH_T,
  GRACE,
  HOLD_REACH,
  RESULT_DELAY,
  ROM_TOL,
  SHAKE_R,
  SNAP,
  TOPPLE_T,
  TOP_HOLD_SECONDS,
  armFatigue,
  attached,
  bail,
  beginDrag,
  bestPelvis,
  canPick,
  canPressWall,
  canReach,
  contactPos,
  dragTo,
  endDrag,
  handOnHold,
  lieK,
  moveBody,
  muscleStrain,
  nearestHold,
  newState,
  peakFatigue,
  poseOf,
  reachAt,
  reachableHolds,
  setMode,
  shakeZone,
  skeletonAt,
  staticsAt,
  step,
  strainOf,
  supportsOf,
  tiltOf,
  worldToWall
};
//# sourceMappingURL=sim.js.map
