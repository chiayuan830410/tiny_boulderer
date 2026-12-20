import { isHand } from "./types.js?v=c539c78af2";
const TORSO = 0.5;
const SHOULDER_HALF = 0.18;
const HIP_HALF = 0.1;
const ARM = 0.67;
const LEG = 0.85;
const LEG_MIN = 0.2;
const HEAD_R = 0.1;
const limbLen = (l) => isHand(l) ? ARM : LEG;
const side = (l) => l === "lh" || l === "lf" ? -1 : 1;
const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
function mean(ps) {
  if (!ps.length) return null;
  let x = 0, y = 0;
  for (const p of ps) {
    x += p.x;
    y += p.y;
  }
  return { x: x / ps.length, y: y / ps.length };
}
const hands = (pts) => [pts.lh, pts.rh].filter((p) => !!p);
const feet = (pts) => [pts.lf, pts.rf].filter((p) => !!p);
function leanOf(pelvis, pts) {
  const m = mean(hands(pts));
  if (!m || m.y < pelvis.y + 0.2) return 0;
  return clamp(Math.atan2(m.x - pelvis.x, m.y - pelvis.y) * 0.5, -0.45, 0.45);
}
function jointsOf(pelvis, pts, tilt, width = 1) {
  const lean = tilt ?? leanOf(pelvis, pts);
  const ux = Math.sin(lean), uy = Math.cos(lean);
  const px = uy, py = -ux;
  const neck = { x: pelvis.x + ux * TORSO, y: pelvis.y + uy * TORSO };
  const j = (base, half, s) => ({ x: base.x + px * half * s * width, y: base.y + py * half * s * width });
  return {
    lh: j(neck, SHOULDER_HALF, -1),
    rh: j(neck, SHOULDER_HALF, 1),
    lf: j(pelvis, HIP_HALF, -1),
    rf: j(pelvis, HIP_HALF, 1),
    neck,
    head: { x: neck.x + ux * (HEAD_R + 0.06), y: neck.y + uy * (HEAD_R + 0.06) },
    lean
  };
}
function project(pelvis, pts) {
  const p = { x: pelvis.x, y: pelvis.y };
  const limbs = Object.keys(pts);
  const pass = (apply) => {
    let worst = 0;
    for (const l of limbs) {
      const t = pts[l];
      const j = jointsOf(p, pts)[l];
      const d = dist(j, t) || 1e-6;
      const L = limbLen(l);
      let e = 0;
      if (d > L) e = d - L;
      else if (!isHand(l) && d < LEG_MIN) e = d - LEG_MIN;
      if (e !== 0) {
        worst = Math.max(worst, Math.abs(e));
        if (apply) {
          p.x += (t.x - j.x) / d * e * 0.6;
          p.y += (t.y - j.y) / d * e * 0.6;
        }
      }
    }
    return worst;
  };
  for (let i = 0; i < 60; i++) if (pass(true) < 1e-4) break;
  return { p, err: pass(false) };
}
function autoTarget(pts) {
  const h = mean(hands(pts)), f = mean(feet(pts));
  if (h && f) return { x: f.x * 0.6 + h.x * 0.4, y: Math.max(h.y - 1.1, f.y + 0.45) };
  if (f) return { x: f.x, y: f.y + LEG * 0.97 };
  if (h) return { x: h.x, y: h.y - 1.1 };
  return { x: 0, y: LEG };
}
function autoPelvis(pts) {
  return project(autoTarget(pts), pts);
}
function reachFrom(pelvis, pts, limb, target) {
  const j = jointsOf(pelvis, { ...pts, [limb]: target })[limb];
  const d = dist(j, target);
  return d <= limbLen(limb) + 0.01 && (isHand(limb) || d >= LEG_MIN - 0.01);
}
function twoBone(joint, end, a, b, bend) {
  let dx = end.x - joint.x, dy = end.y - joint.y;
  let d = Math.hypot(dx, dy) || 1e-6;
  const max = a + b - 1e-4;
  if (d > max) {
    dx *= max / d;
    dy *= max / d;
    d = max;
  }
  const e = { x: joint.x + dx, y: joint.y + dy };
  const along = (a * a - b * b + d * d) / (2 * d);
  const h = Math.sqrt(Math.max(0, a * a - along * along));
  const nx = -dy / d, ny = dx / d;
  return { mid: { x: joint.x + dx / d * along + nx * h * bend, y: joint.y + dy / d * along + ny * h * bend }, end: e };
}
export {
  ARM,
  HEAD_R,
  HIP_HALF,
  LEG,
  LEG_MIN,
  SHOULDER_HALF,
  TORSO,
  autoPelvis,
  autoTarget,
  dist,
  jointsOf,
  leanOf,
  limbLen,
  side as limbSide,
  project,
  reachFrom,
  twoBone
};
//# sourceMappingURL=body.js.map
