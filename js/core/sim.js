import { LIMBS, isHand } from "./types.js?v=ad814065e3";
import { ARM, autoPelvis, dist, jointsOf, limbSide, project, reachFrom } from "./body.js?v=ad814065e3";
import { HOLD_DIFF } from "./wall.js?v=ad814065e3";
const SNAP = 0.14;
const TOP_HOLD_SECONDS = 3;
const SHAKE_R = 0.36;
const SHARE_BY_FEET = [1, 0.55, 0.35];
const WALL_FOOT = 0.25;
const WALL_HAND_RECOVER = 2;
const PUMP_K = 16;
const PUMP_RECOVER = 0.9;
const SHAKE_RECOVER = 7;
const DRAG_RECOVER = 2;
const STAMINA_PER_SEC = 0.5;
const STAMINA_PER_MOVE = 1.2;
function newState(wall, mode = "auto", attempts = 0) {
  const cx = wall.holds.filter((h) => h.start).reduce((s2, h) => s2 + h.x, 0) / Math.max(1, wall.holds.filter((h) => h.start).length) || wall.width / 2;
  const s = {
    wall,
    phase: "pre",
    mode,
    contacts: { lh: { kind: "free" }, rh: { kind: "free" }, lf: { kind: "ground", x: cx - 0.15 }, rf: { kind: "ground", x: cx + 0.15 } },
    pelvis: { x: cx, y: 0.82 },
    drag: null,
    pump: { lh: 0, rh: 0 },
    stamina: 100,
    time: 0,
    topTimer: 0,
    attempts,
    moves: 0,
    fallReason: "",
    load: { lh: 0, rh: 0 },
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
function canReach(s, limb, target) {
  const pts = attached(s);
  delete pts[limb];
  if (s.mode === "manual") return reachFrom(s.pelvis, pts, limb, target);
  return autoPelvis({ ...pts, [limb]: target }).err < 0.015;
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
  if (s.phase === "climb" && isHand(limb) && s.contacts[limb].kind === "hold" && handsOnHolds(s).length === 1) return false;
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
  s.pelvis = project(p, attached(s)).p;
}
function setMode(s, m) {
  s.mode = m;
}
function handLoads(s, pts) {
  const out = { lh: 0, rh: 0 };
  const hs = ["lh", "rh"].filter((l) => pts[l] && s.contacts[l].kind === "hold");
  if (!hs.length) return out;
  const fs = ["lf", "rf"].filter((l) => pts[l]);
  const n = fs.reduce((a, l) => a + (s.contacts[l].kind === "wall" ? WALL_FOOT : 1), 0), lo0 = Math.floor(n), hi0 = Math.min(2, lo0 + 1);
  let share = SHARE_BY_FEET[lo0] + (SHARE_BY_FEET[hi0] - SHARE_BY_FEET[lo0]) * (n - lo0);
  if (fs.length) {
    const xs = fs.map((l) => pts[l].x);
    const lo = Math.min(...xs) - 0.15, hi = Math.max(...xs) + 0.15;
    const off = Math.max(0, lo - s.pelvis.x, s.pelvis.x - hi);
    share = Math.min(1, share + off * 0.8);
  }
  const w = hs.map((l) => 1 / (Math.abs(pts[l].x - s.pelvis.x) + 0.15));
  const sum = w.reduce((a, b) => a + b, 0);
  hs.forEach((l, i) => {
    out[l] = share * w[i] / sum;
  });
  return out;
}
const GRAVITY = 9.8;
const LAND_Y = 0.78;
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
  s.fallDir = s.pelvis.x < s.wall.width / 2 ? 1 : -1;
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
  s.pelvis = { x: s.landX + s.fallDir * 0.3 * k, y: crouch * (1 - k) + LIE_Y * k };
  if (s.landT >= CROUCH_T + TOPPLE_T + RESULT_DELAY) s.phase = "fall";
}
function tiltOf(s) {
  if (s.phase !== "falling" && s.phase !== "fall") return void 0;
  return s.landT < 0 ? Math.sin(s.fallT * 9) * 0.18 : s.fallDir * lieK(s) * (Math.PI / 2);
}
function bodyJoints(s) {
  const tilt = tiltOf(s);
  return jointsOf(s.pelvis, attached(s), tilt, tilt === void 0 ? 1 : Math.abs(Math.cos(tilt)));
}
function step(s, dt) {
  if (s.phase === "falling") return stepFall(s, dt);
  if (s.phase === "fall") return;
  const pts = attached(s);
  if (s.mode === "auto") {
    const withDrag = { ...pts };
    if (s.drag && canReach(s, s.drag.limb, s.drag.target)) withDrag[s.drag.limb] = s.drag.target;
    const target = autoPelvis(withDrag).p;
    const k = Math.min(1, dt * 10);
    s.pelvis = project({ x: s.pelvis.x + (target.x - s.pelvis.x) * k, y: s.pelvis.y + (target.y - s.pelvis.y) * k }, pts).p;
  } else {
    s.pelvis = project(s.pelvis, pts).p;
  }
  if (s.phase !== "climb") {
    s.load = { lh: 0, rh: 0 };
    return;
  }
  s.time += dt;
  s.stamina = Math.max(0, s.stamina - STAMINA_PER_SEC * dt);
  const fatigue = 1 + (1 - s.stamina / 100) * 0.8;
  const recover = PUMP_RECOVER * (0.4 + 0.6 * (s.stamina / 100));
  const loads = handLoads(s, pts);
  s.load = loads;
  const joints = jointsOf(s.pelvis, pts);
  for (const l of ["lh", "rh"]) {
    const c = s.contacts[l];
    let rate;
    if (s.drag && s.drag.limb === l) rate = -DRAG_RECOVER;
    else if (c.kind === "wall") rate = -WALL_HAND_RECOVER;
    else if (c.kind !== "hold") rate = -SHAKE_RECOVER;
    else {
      const ext = Math.min(1, dist(joints[l], pts[l]) / ARM);
      const bend = 1 + 1.8 * Math.max(0, 0.92 - ext);
      rate = PUMP_K * loads[l] * HOLD_DIFF[holdOf(s, c.id).type] * bend * fatigue - recover;
    }
    s.pump[l] = Math.max(0, Math.min(100, s.pump[l] + rate * dt));
    if (s.pump[l] >= 100 && c.kind === "hold" && !(s.drag && s.drag.limb === l)) s.contacts[l] = { kind: "free" };
  }
  if (s.stamina <= 0) return fall(s, "\u9AD4\u529B\u8017\u76E1");
  if (["lh", "rh"].every((l) => s.contacts[l].kind !== "hold")) return fall(s, "\u524D\u81C2 pump \u7206\u4E86\uFF0C\u812B\u624B");
  const onTop = ["lh", "rh"].every((l) => {
    const c = s.contacts[l];
    return c.kind === "hold" && !!holdOf(s, c.id).top && !(s.drag && s.drag.limb === l);
  });
  s.topTimer = onTop ? s.topTimer + dt : 0;
  if (s.topTimer >= TOP_HOLD_SECONDS) s.phase = "top";
}
function limbEnd(s, limb, t = 0) {
  if (s.drag && s.drag.limb === limb) return s.drag.target;
  const p = contactPos(s, limb, s.contacts[limb]);
  if (p) return p;
  const J = bodyJoints(s), j = J[limb];
  if (s.phase === "falling" || s.phase === "fall") {
    const sd = limbSide(limb), k = lieK(s), dir = s.fallDir;
    const mix = (a, b) => ({ x: a.x + (b.x - a.x) * k, y: a.y + (b.y - a.y) * k });
    if (!isHand(limb)) {
      const stand2 = s.landT < 0 ? { x: j.x + sd * 0.12, y: Math.max(0, j.y - 0.74) } : { x: s.landX + sd * 0.24, y: 0 };
      const bent = limb === (dir > 0 ? "lf" : "rf");
      return mix(stand2, { x: s.pelvis.x - dir * (bent ? 0.5 : 0.84), y: 0.03 });
    }
    const up = s.landT < 0 ? 1 : Math.max(0, 1 - s.landT * 5);
    const wob2 = s.landT < 0 ? Math.sin(t * 26 + sd) * 0.06 : 0;
    const stand = { x: j.x + sd * (0.22 + 0.1 * up) + wob2, y: j.y + 0.45 * up - 0.5 * (1 - up) };
    const over = limb === (dir > 0 ? "rh" : "lh");
    return mix(stand, over ? { x: J.neck.x + dir * 0.55, y: 0.04 } : { x: J.neck.x - dir * 0.3, y: 0.2 });
  }
  const wob = s.phase === "climb" && isHand(limb) ? Math.sin(t * 22) * 0.035 : 0;
  return { x: j.x + limbSide(limb) * 0.1 + wob, y: j.y - (isHand(limb) ? 0.6 : 0.8) };
}
export {
  CROUCH_T,
  RESULT_DELAY,
  SHAKE_R,
  SNAP,
  TOPPLE_T,
  TOP_HOLD_SECONDS,
  attached,
  bail,
  beginDrag,
  bodyJoints,
  canPick,
  canPressWall,
  canReach,
  contactPos,
  dragTo,
  endDrag,
  handOnHold,
  lieK,
  limbEnd,
  moveBody,
  nearestHold,
  newState,
  reachableHolds,
  setMode,
  shakeZone,
  step,
  tiltOf
};
//# sourceMappingURL=sim.js.map
