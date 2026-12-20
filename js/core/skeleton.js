import { ARM, HIP_HALF, LEG, SHOULDER_HALF, TORSO, HEAD_R, shoulderZ } from "./body.js?v=42da64d9be";
const UPPER_ARM = 0.32, FOREARM = ARM - UPPER_ARM, THIGH = 0.43, SHIN = LEG - THIGH;
const MIN_Z = 0.05;
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const dist3 = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
const mid = (a, b, t = 0.5) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
function twoBone3(J, E, a, b, pref, zMax = Infinity) {
  const v = sub(E, J), d0 = Math.hypot(v[0], v[1], v[2]) || 1e-6;
  const d = Math.max(Math.abs(a - b) + 0.02, Math.min(a + b - 1e-4, d0)), u = [v[0] / d0, v[1] / d0, v[2] / d0];
  const end = [J[0] + u[0] * d, J[1] + u[1] * d, J[2] + u[2] * d];
  const along = (a * a - b * b + d * d) / (2 * d), h = Math.sqrt(Math.max(0, a * a - along * along));
  const c = [J[0] + u[0] * along, J[1] + u[1] * along, J[2] + u[2] * along];
  const t = Math.abs(u[2]) < 0.9 ? [0, 0, 1] : [1, 0, 0], k = t[0] * u[0] + t[1] * u[1] + t[2] * u[2];
  let e1 = [t[0] - k * u[0], t[1] - k * u[1], t[2] - k * u[2]];
  const l1 = Math.hypot(e1[0], e1[1], e1[2]);
  e1 = [e1[0] / l1, e1[1] / l1, e1[2] / l1];
  const e2 = [u[1] * e1[2] - u[2] * e1[1], u[2] * e1[0] - u[0] * e1[2], u[0] * e1[1] - u[1] * e1[0]];
  let best = c, bs = -Infinity;
  const angs = [];
  for (let i = 0; i < 16; i++) angs.push(i / 16 * Math.PI * 2);
  const amp = Math.hypot(e1[2], e2[2]) * h, ph = Math.atan2(e2[2], e1[2]);
  for (const zt of [MIN_Z + 2e-3, zMax - 2e-3]) {
    const q = (zt - c[2]) / (amp || 1e-9);
    if (Math.abs(q) <= 1) {
      const w = Math.acos(q);
      angs.push(ph + w, ph - w);
    }
  }
  for (const an of angs) {
    const ca = Math.cos(an), sa = Math.sin(an);
    const n = [e1[0] * ca + e2[0] * sa, e1[1] * ca + e2[1] * sa, e1[2] * ca + e2[2] * sa], z = c[2] + n[2] * h;
    const score = n[0] * pref[0] + n[1] * pref[1] + n[2] * pref[2] - 60 * Math.max(0, MIN_Z - z) - 60 * Math.max(0, z - zMax);
    if (score > bs) {
      bs = score;
      best = [c[0] + n[0] * h, c[1] + n[1] * h, z];
    }
  }
  return { mid: best, end };
}
function knee(hip, foot, side, lying) {
  return lying ? twoBone3(hip, foot, THIGH, SHIN, [side * 0.3, 1, 0]) : twoBone3(hip, foot, THIGH, SHIN, [side, 0.25, -0.6], Math.max(hip[2], foot[2]));
}
function elbow(sh, hand, side) {
  return twoBone3(sh, hand, UPPER_ARM, FOREARM, [side * 0.8, -0.7, 0.5]);
}
function restEnd(limb, pelvis, bodyZ, lean, wobble = 0) {
  const side = limb === "lh" || limb === "lf" ? -1 : 1, ux = Math.sin(lean), uy = Math.cos(lean);
  if (limb === "lh" || limb === "rh") return [pelvis.x + ux * TORSO + uy * SHOULDER_HALF * side + side * 0.1 + wobble, pelvis.y + uy * TORSO - ux * SHOULDER_HALF * side - 0.6, shoulderZ(bodyZ) + 0.04];
  return [pelvis.x + uy * HIP_HALF * side + side * 0.04, pelvis.y - ux * HIP_HALF * side - 0.8, bodyZ + 0.02];
}
function buildSkeleton(pelvis, bodyZ, lean, ends, fall) {
  const ux = Math.sin(lean), uy = Math.cos(lean), lying = !!fall && fall.lie > 0.5;
  let rx = uy, ry = -ux, rz = 0;
  if (fall && fall.lie > 0) {
    rx *= 1 - fall.lie;
    ry *= 1 - fall.lie;
    rz = -fall.dir * fall.lie;
    const n = Math.hypot(rx, ry, rz) || 1;
    rx /= n;
    ry /= n;
    rz /= n;
  }
  const sz = fall ? bodyZ : shoulderZ(bodyZ);
  const P = [pelvis.x, pelvis.y, bodyZ], neck = [pelvis.x + ux * TORSO, pelvis.y + uy * TORSO, sz];
  const head = [neck[0] + ux * (HEAD_R + 0.06), neck[1] + uy * (HEAD_R + 0.06), sz];
  const sh = (s) => [neck[0] + rx * SHOULDER_HALF * s, neck[1] + ry * SHOULDER_HALF * s, sz + rz * SHOULDER_HALF * s];
  const hp = (s) => [P[0] + rx * HIP_HALF * s, P[1] + ry * HIP_HALF * s, bodyZ + rz * HIP_HALF * s];
  const shoulder = { l: sh(-1), r: sh(1) }, hip = { l: hp(-1), r: hp(1) };
  const el = elbow(shoulder.l, ends.lh, -1), er = elbow(shoulder.r, ends.rh, 1);
  const kl = knee(hip.l, ends.lf, -1, lying), kr = knee(hip.r, ends.rf, 1, lying);
  const sk = {
    pelvis: P,
    neck,
    head,
    shoulder,
    hip,
    elbow: { l: el.mid, r: er.mid },
    knee: { l: kl.mid, r: kr.mid },
    hand: { l: el.end, r: er.end },
    foot: { l: kl.end, r: kr.end },
    com: [0, 0, 0]
  };
  const parts = [
    [head, 0.08],
    [mid(P, neck, 0.45), 0.46],
    [mid(shoulder.l, sk.elbow.l), 0.027],
    [mid(shoulder.r, sk.elbow.r), 0.027],
    [mid(sk.elbow.l, sk.hand.l), 0.023],
    [mid(sk.elbow.r, sk.hand.r), 0.023],
    [mid(hip.l, sk.knee.l), 0.1],
    [mid(hip.r, sk.knee.r), 0.1],
    [mid(sk.knee.l, sk.foot.l), 0.06],
    [mid(sk.knee.r, sk.foot.r), 0.06]
  ];
  let w = 0;
  for (const [p, m] of parts) {
    sk.com[0] += p[0] * m;
    sk.com[1] += p[1] * m;
    sk.com[2] += p[2] * m;
    w += m;
  }
  sk.com = [sk.com[0] / w, sk.com[1] / w, sk.com[2] / w];
  return sk;
}
function jointAngles(sk) {
  const ang = (a, b, c) => {
    const u = sub(a, b), v = sub(c, b);
    return Math.acos(Math.max(-1, Math.min(1, (u[0] * v[0] + u[1] * v[1] + u[2] * v[2]) / ((Math.hypot(...u) || 1) * (Math.hypot(...v) || 1))))) * 180 / Math.PI;
  };
  return { elbowL: ang(sk.shoulder.l, sk.elbow.l, sk.hand.l), elbowR: ang(sk.shoulder.r, sk.elbow.r, sk.hand.r), kneeL: ang(sk.hip.l, sk.knee.l, sk.foot.l), kneeR: ang(sk.hip.r, sk.knee.r, sk.foot.r) };
}
export {
  FOREARM,
  SHIN,
  THIGH,
  UPPER_ARM,
  buildSkeleton,
  dist3,
  jointAngles,
  restEnd
};
//# sourceMappingURL=skeleton.js.map
