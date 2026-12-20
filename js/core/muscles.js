import { MASS } from "./skeleton.js?v=c2deaa3065";
const MUSCLES = ["biL", "biR", "triL", "triR", "latL", "latR", "deltL", "deltR", "core", "quadL", "quadR", "hamL", "hamR", "calfL", "calfR"];
const MUSCLE_NAME = {
  biL: "\u5DE6\u4E8C\u982D\u808C",
  biR: "\u53F3\u4E8C\u982D\u808C",
  triL: "\u5DE6\u4E09\u982D\u808C",
  triR: "\u53F3\u4E09\u982D\u808C",
  latL: "\u5DE6\u80CC\u95CA\u808C",
  latR: "\u53F3\u80CC\u95CA\u808C",
  deltL: "\u5DE6\u80A9",
  deltR: "\u53F3\u80A9",
  core: "\u6838\u5FC3",
  quadL: "\u5DE6\u817F",
  quadR: "\u53F3\u817F",
  hamL: "\u5DE6\u817F\u5F8C",
  hamR: "\u53F3\u817F\u5F8C",
  calfL: "\u5DE6\u5C0F\u817F",
  calfR: "\u53F3\u5C0F\u817F"
};
const CAP = { bi: 0.11, tri: 0.08, lat: 0.24, delt: 0.11, core: 0.45, knee: 0.5, hip: 0.5, ham: 0.17, calf: 1.6 };
const angleAt = (a, j, b) => {
  const u = sub(a, j), v = sub(b, j);
  return Math.acos(Math.max(-1, Math.min(1, dot(u, v) / (len(u) * len(v) || 1))));
};
const elbowK = (t) => 0.6 + 0.4 * Math.sin(t);
const kneeK = (t) => 0.5 + 0.5 * Math.sin(Math.max(0, t - Math.PI / 6));
const shoulderK = (t) => 0.7 + 0.3 * Math.sin(t);
const FATIGUE_K = { biL: 1.1, biR: 1.1, triL: 1.1, triR: 1.1, latL: 1.4, latR: 1.4, deltL: 1.4, deltR: 1.4, core: 0.8, quadL: 1.2, quadR: 1.2, hamL: 1.2, hamR: 1.2, calfL: 0.6, calfR: 0.6 };
const BENT_ARM = 0.9;
const BURST = 1.3;
const WEAK = 0.15;
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const len = (a) => Math.hypot(a[0], a[1], a[2]);
const mid = (a, b) => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2];
const add = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
const mul = (a, k) => [a[0] * k, a[1] * k, a[2] * k];
const moment = (J, at, f) => cross(sub(at, J), f);
function muscleLoads(sk, force, angle) {
  const a = angle * Math.PI / 180, g = [0, -Math.cos(a), Math.sin(a)];
  const out = {};
  for (const m of MUSCLES) out[m] = 0;
  const upDir = sub(sk.neck, sk.pelvis), upN = mul(upDir, 1 / (len(upDir) || 1));
  let core = add(moment(sk.pelvis, sk.head, mul(g, MASS.head)), moment(sk.pelvis, mid(sk.pelvis, sk.neck), mul(g, MASS.torso * 0.6)));
  let hipFlex = 0;
  for (const sd of ["l", "r"]) {
    const S = sd === "l" ? "L" : "R";
    const sh = sk.shoulder[sd], el = sk.elbow[sd], hd = sk.hand[sd], F = force[sd === "l" ? "lh" : "rh"] ?? [0, 0, 0];
    const wFore = mul(g, MASS.fore), wUp = mul(g, MASS.upper), cFore = mid(el, hd), cUp = mid(sh, el);
    const Te = add(moment(el, hd, F), moment(el, cFore, wFore)), ax = cross(sub(el, sh), sub(hd, el)), axl = len(ax);
    if (axl > 1e-5) {
      const c = dot(Te, ax) / axl;
      const ek = elbowK(angleAt(sh, el, hd));
      if (c > 0) out[`tri${S}`] = c / (CAP.tri * ek);
      else out[`bi${S}`] = -c / (CAP.bi * ek);
    }
    if (len(F) > 0.02) {
      const u1 = sub(sh, el), u2 = sub(hd, el), ang = Math.acos(Math.max(-1, Math.min(1, dot(u1, u2) / (len(u1) * len(u2) || 1))));
      out[`bi${S}`] += BENT_ARM * Math.min(1, len(F) / 0.25) * Math.max(0, Math.min(1, (Math.PI - ang) / (145 * Math.PI / 180)));
    }
    const Ts = add(add(moment(sh, hd, F), moment(sh, cFore, wFore)), moment(sh, cUp, wUp));
    const sk2 = shoulderK(Math.acos(Math.max(-1, Math.min(1, -dot(sub(el, sh), upN) / (len(sub(el, sh)) || 1)))));
    if (dot(F, sub(hd, sh)) > 1e-6) out[`lat${S}`] = len(Ts) / (CAP.lat * sk2);
    else out[`delt${S}`] = len(Ts) / (CAP.delt * sk2);
    core = add(core, add(add(moment(sk.pelvis, hd, F), moment(sk.pelvis, cFore, wFore)), moment(sk.pelvis, cUp, wUp)));
    const hp = sk.hip[sd], kn = sk.knee[sd], ft = sk.foot[sd], G = force[sd === "l" ? "lf" : "rf"] ?? [0, 0, 0];
    const wShin = mul(g, MASS.shin), wThigh = mul(g, MASS.thigh), cShin = mid(kn, ft), cThigh = mid(hp, kn);
    const Tk = add(moment(kn, ft, G), moment(kn, cShin, wShin)), kx = cross(sub(kn, hp), sub(ft, kn)), kxl = len(kx);
    let quad = 0;
    if (kxl > 1e-5) {
      const c = dot(Tk, kx) / kxl;
      const ka = angleAt(hp, kn, ft);
      if (c > 0) quad = c / (CAP.knee * kneeK(ka));
      else out[`ham${S}`] = -c / (CAP.ham * elbowK(ka));
    }
    const Th = add(add(moment(hp, ft, G), moment(hp, cShin, wShin)), moment(hp, cThigh, wThigh)), hv = cross(mul(Th, -1), sub(ft, hp));
    if (dot(hv, upN) > 0) hipFlex = Math.max(hipFlex, len(Th) / CAP.hip);
    else quad = Math.max(quad, len(Th) / CAP.hip);
    out[`quad${S}`] = quad;
    out[`calf${S}`] = len(G) / CAP.calf;
  }
  out.core = Math.max(len(core) / CAP.core, hipFlex);
  return out;
}
function worstMuscle(e, weak) {
  let over = 0, muscle = null;
  for (const m of MUSCLES) {
    const o = e[m] - (weak[m] ? WEAK : BURST);
    if (o > over) {
      over = o;
      muscle = m;
    }
  }
  return { over, muscle };
}
export {
  BENT_ARM,
  BURST,
  FATIGUE_K,
  MUSCLES,
  MUSCLE_NAME,
  WEAK,
  muscleLoads,
  worstMuscle
};
//# sourceMappingURL=muscles.js.map
