import { ARM, HIP_HALF, LEG, SHOULDER_HALF, TORSO, HEAD_R, shoulderZ } from "./body.js?v=4cf96030f7";
const UPPER_ARM = 0.32, FOREARM = ARM - UPPER_ARM, THIGH = 0.43, SHIN = LEG - THIGH;
const MIN_Z = 0.05;
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const dist3 = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
const mid = (a, b, t = 0.5) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
function twoBone3(J, E, a, b, pref, zMax = Infinity, rom) {
  const v = sub(E, J), d0 = Math.hypot(v[0], v[1], v[2]) || 1e-6;
  const dMin = Math.sqrt(a * a + b * b - 2 * a * b * Math.cos(35 * Math.PI / 180));
  const d = Math.max(dMin, Math.min(a + b - 1e-4, d0)), u = [v[0] / d0, v[1] / d0, v[2] / d0];
  const end = [J[0] + u[0] * d, J[1] + u[1] * d, J[2] + u[2] * d];
  const along = (a * a - b * b + d * d) / (2 * d), h = Math.sqrt(Math.max(0, a * a - along * along));
  const c = [J[0] + u[0] * along, J[1] + u[1] * along, J[2] + u[2] * along];
  const t = Math.abs(u[2]) < 0.9 ? [0, 0, 1] : [1, 0, 0], k = t[0] * u[0] + t[1] * u[1] + t[2] * u[2];
  let e1 = [t[0] - k * u[0], t[1] - k * u[1], t[2] - k * u[2]];
  const l1 = Math.hypot(e1[0], e1[1], e1[2]);
  e1 = [e1[0] / l1, e1[1] / l1, e1[2] / l1];
  const e2 = [u[1] * e1[2] - u[2] * e1[1], u[2] * e1[0] - u[0] * e1[2], u[0] * e1[1] - u[1] * e1[0]];
  let best = c, bs = -Infinity, bad = 0;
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
    const m = [c[0] + n[0] * h, c[1] + n[1] * h, z], viol = rom ? rom(m, end) : 0;
    const score = n[0] * pref[0] + n[1] * pref[1] + n[2] * pref[2] - 600 * Math.max(0, MIN_Z - z) - 60 * Math.max(0, z - zMax) - 40 * viol;
    if (score > bs) {
      bs = score;
      best = m;
      bad = viol;
    }
  }
  return { mid: best, end, bad };
}
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const unit = (a) => {
  const l = Math.hypot(a[0], a[1], a[2]) || 1;
  return [a[0] / l, a[1] / l, a[2] / l];
};
const crs = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const RAD = Math.PI / 180;
function frontOf(fr, dir) {
  const p = [-fr.up[0], -fr.up[1], -fr.up[2]], c = dot(p, dir), w = crs(p, dir), wf = crs(w, fr.front), wwf = crs(w, wf), k = 1 / (1 + Math.max(-0.999, c));
  return [fr.front[0] + wf[0] + wwf[0] * k, fr.front[1] + wf[1] + wwf[1] * k, fr.front[2] + wf[2] + wwf[2] * k];
}
function armRom(fr, side, sh, el, hand) {
  const a = unit(sub(el, sh)), w = unit(sub(hand, el)), au = dot(a, fr.up), out = dot(a, fr.right) * side, af = dot(a, fr.front);
  let v = 0;
  v += Math.max(0, -af - Math.sin((au > 0 ? 25 - 10 * au : 25 - 25 * au) * RAD));
  v += Math.max(0, -out - (0.25 + 0.6 * Math.max(0, af)));
  if (au < 0.5) {
    const wp = sub(w, [a[0] * dot(w, a), a[1] * dot(w, a), a[2] * dot(w, a)]), l = Math.hypot(wp[0], wp[1], wp[2]);
    if (l > 0.2) v += Math.max(0, -dot(wp, unit(frontOf(fr, a))) / l - Math.sin(10 * RAD)) * l;
  }
  return v;
}
function legRom(fr, side, hip, kn, foot) {
  const t = unit(sub(kn, hip)), w = unit(sub(foot, kn)), tu = dot(t, fr.up), out = dot(t, fr.right) * side, tf = dot(t, fr.front);
  let v = 0;
  v += Math.max(0, -tf - Math.sin(20 * RAD));
  const ff = Math.max(0, tf) / Math.hypot(tf, out, 1e-6), lim = (65 + 55 * ff * ff) * RAD;
  v += Math.max(0, Math.acos(Math.max(-1, Math.min(1, -tu))) - lim);
  v += Math.max(0, -out - (0.35 + 0.3 * Math.max(0, tf)));
  {
    const k = dot(w, t), wp = [w[0] - t[0] * k, w[1] - t[1] * k, w[2] - t[2] * k], l = Math.hypot(wp[0], wp[1], wp[2]);
    if (l > 0.2) {
      const n0 = unit(frontOf(fr, t)), back = [-n0[0], -n0[1], -n0[2]];
      const dk = -dot(fr.up, t), dn = [-fr.up[0] - t[0] * dk, -fr.up[1] - t[1] * dk, -fr.up[2] - t[2] * dk], dl = Math.hypot(dn[0], dn[1], dn[2]);
      let best = dot(wp, back) / l;
      if (dl > 0.35) {
        const d = [dn[0] / dl, dn[1] / dl, dn[2] / dl], m = unit([back[0] + d[0], back[1] + d[1], back[2] + d[2]]);
        best = Math.max(best, dot(wp, d) / l, dot(wp, m) / l);
      }
      v += Math.max(0, Math.cos(45 * RAD) - best) * l;
    }
  }
  return v;
}
function knee(fr, hip, foot, side, lying) {
  if (!fr) return twoBone3(hip, foot, THIGH, SHIN, lying ? [side * 0.3, 1, 0] : [side, 0.25, -0.6]);
  return twoBone3(hip, foot, THIGH, SHIN, [side, 0.25, -0.6], Math.max(hip[2], foot[2]), (m, e) => legRom(fr, side, hip, m, e));
}
function elbow(fr, sh, hand, side, lying = false) {
  if (!fr) return twoBone3(sh, hand, UPPER_ARM, FOREARM, lying ? [side, 0.2, 0] : [side * 0.8, -0.7, 0.5]);
  return twoBone3(sh, hand, UPPER_ARM, FOREARM, [side * 0.8, -0.7, 0.5], Infinity, (m, e) => armRom(fr, side, sh, m, e));
}
function restEnd(limb, pelvis, bodyZ, lean, wobble = 0) {
  const side = limb === "lh" || limb === "lf" ? -1 : 1, ux = Math.sin(lean), uy = Math.cos(lean);
  if (limb === "lh" || limb === "rh") return [pelvis.x + ux * TORSO + uy * SHOULDER_HALF * side + side * 0.1 + wobble, pelvis.y + uy * TORSO - ux * SHOULDER_HALF * side - 0.6, shoulderZ(bodyZ) + 0.04];
  return [pelvis.x + uy * HIP_HALF * side + side * 0.04, pelvis.y - ux * HIP_HALF * side - 0.8, bodyZ + 0.02];
}
const MASS = { head: 0.08, torso: 0.46, upper: 0.027, fore: 0.023, thigh: 0.1, shin: 0.06 };
function buildSkeleton(pelvis, bodyZ, lean, ends, fall) {
  const lying = !!fall && fall.lying;
  const up = fall ? fall.up : [Math.sin(lean), Math.cos(lean), 0], rt = fall ? fall.right : [Math.cos(lean), -Math.sin(lean), 0];
  const P = [pelvis.x, pelvis.y, bodyZ];
  const neck = fall ? [P[0] + up[0] * TORSO, P[1] + up[1] * TORSO, P[2] + up[2] * TORSO] : [P[0] + up[0] * TORSO, P[1] + up[1] * TORSO, shoulderZ(bodyZ)];
  const head = [neck[0] + up[0] * (HEAD_R + 0.06), neck[1] + up[1] * (HEAD_R + 0.06), neck[2] + up[2] * (HEAD_R + 0.06)];
  const sh = (s) => [neck[0] + rt[0] * SHOULDER_HALF * s, neck[1] + rt[1] * SHOULDER_HALF * s, neck[2] + rt[2] * SHOULDER_HALF * s];
  const hp = (s) => [P[0] + rt[0] * HIP_HALF * s, P[1] + rt[1] * HIP_HALF * s, P[2] + rt[2] * HIP_HALF * s];
  const shoulder = { l: sh(-1), r: sh(1) }, hip = { l: hp(-1), r: hp(1) };
  const fr = fall ? null : { up: unit(sub(neck, P)), right: rt, front: unit(crs(unit(sub(neck, P)), rt)) };
  const el = elbow(fr, shoulder.l, ends.lh, -1, lying), er = elbow(fr, shoulder.r, ends.rh, 1, lying);
  const kl = knee(fr, hip.l, ends.lf, -1, lying), kr = knee(fr, hip.r, ends.rf, 1, lying);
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
    com: [0, 0, 0],
    bad: { lh: el.bad, rh: er.bad, lf: kl.bad, rf: kr.bad }
  };
  const parts = [
    [head, MASS.head],
    [mid(P, neck, 0.45), MASS.torso],
    [mid(shoulder.l, sk.elbow.l), MASS.upper],
    [mid(shoulder.r, sk.elbow.r), MASS.upper],
    [mid(sk.elbow.l, sk.hand.l), MASS.fore],
    [mid(sk.elbow.r, sk.hand.r), MASS.fore],
    [mid(hip.l, sk.knee.l), MASS.thigh],
    [mid(hip.r, sk.knee.r), MASS.thigh],
    [mid(sk.knee.l, sk.foot.l), MASS.shin],
    [mid(sk.knee.r, sk.foot.r), MASS.shin]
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
  MASS,
  SHIN,
  THIGH,
  UPPER_ARM,
  buildSkeleton,
  dist3,
  jointAngles,
  restEnd
};
//# sourceMappingURL=skeleton.js.map
