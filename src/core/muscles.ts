// 肌群模型（SPEC 第 24 節）：由骨架每個關節的立體位置和每個支點的力，算出每個關節的力矩，再換成每組肌群的出力比例
import { Limb } from './types.js';
import { MASS, Skeleton, V3 } from './skeleton.js';

export type Muscle = 'biL' | 'biR' | 'triL' | 'triR' | 'latL' | 'latR' | 'deltL' | 'deltR' | 'core' | 'quadL' | 'quadR' | 'hamL' | 'hamR' | 'calfL' | 'calfR';
export const MUSCLES: Muscle[] = ['biL', 'biR', 'triL', 'triR', 'latL', 'latR', 'deltL', 'deltR', 'core', 'quadL', 'quadR', 'hamL', 'hamR', 'calfL', 'calfR'];
export const MUSCLE_NAME: Record<Muscle, string> = {
  biL: '左二頭肌', biR: '右二頭肌', triL: '左三頭肌', triR: '右三頭肌', latL: '左背闊肌', latR: '右背闊肌', deltL: '左肩', deltR: '右肩',
  core: '核心', quadL: '左腿', quadR: '右腿', hamL: '左腿後', hamR: '右腿後', calfL: '左小腿', calfR: '右小腿',
};
// 最大力量（體重 × 公尺）
const CAP = { bi: 0.11, tri: 0.08, lat: 0.24, delt: 0.11, core: 0.45, knee: 0.5, hip: 0.5, ham: 0.17, calf: 1.6 };
// 每個角度能出多少力（SPEC 24.2b）：中間角度最有力，接近伸直或彎到底比較弱
const angleAt = (a: V3, j: V3, b: V3): number => { const u = sub(a, j), v = sub(b, j); return Math.acos(Math.max(-1, Math.min(1, dot(u, v) / ((len(u) * len(v)) || 1)))); };
const elbowK = (t: number): number => 0.6 + 0.4 * Math.sin(t);
const kneeK = (t: number): number => 0.5 + 0.5 * Math.sin(Math.max(0, t - Math.PI / 6));
const shoulderK = (t: number): number => 0.7 + 0.3 * Math.sin(t);
/** 疲勞倍率：順序照 Frey Law & Avin (2010)——腳踝最耐、軀幹、手握（1.0）、手肘、膝、肩最不耐 */
export const FATIGUE_K: Record<Muscle, number> = { biL: 1.1, biR: 1.1, triL: 1.1, triR: 1.1, latL: 1.4, latR: 1.4, deltL: 1.4, deltR: 1.4, core: 0.8, quadL: 1.2, quadR: 1.2, hamL: 1.2, hamR: 1.2, calfL: 0.6, calfR: 0.6 };
export const BENT_ARM = 0.9; // 手肘彎到底時，光是維持彎曲二頭肌要出多少
export const BURST = 1.3;  // 短時間可以出到最大力量的幾倍
export const WEAK = 0.15;  // 沒力的肌群只剩多少
export type Loads = Record<Muscle, number>;

const sub = (a: V3, b: V3): V3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const dot = (a: V3, b: V3): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const len = (a: V3): number => Math.hypot(a[0], a[1], a[2]);
const mid = (a: V3, b: V3): V3 => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2];
const add = (a: V3, b: V3): V3 => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
const mul = (a: V3, k: number): V3 => [a[0] * k, a[1] * k, a[2] * k];

/** 外力對關節 J 的力矩：作用在 at 的力 f */
const moment = (J: V3, at: V3, f: V3): V3 => cross(sub(at, J), f);

/**
 * 每組肌群的出力比例（力矩 ÷ 最大力量）。
 * force：每個支點對身體的力（體重倍數，牆面座標）；angle：牆面角度（度）。
 */
export function muscleLoads(sk: Skeleton, force: Partial<Record<Limb, V3>>, angle: number): Loads {
  const a = (angle * Math.PI) / 180, g: V3 = [0, -Math.cos(a), Math.sin(a)]; // 重力方向（牆面座標）
  const out = {} as Loads;
  for (const m of MUSCLES) out[m] = 0;
  const upDir = sub(sk.neck, sk.pelvis), upN = mul(upDir, 1 / (len(upDir) || 1));
  let core: V3 = add(moment(sk.pelvis, sk.head, mul(g, MASS.head)), moment(sk.pelvis, mid(sk.pelvis, sk.neck), mul(g, MASS.torso * 0.6))); // 上半身對骨盆的力矩
  let hipFlex = 0;
  for (const sd of ['l', 'r'] as const) {
    const S = sd === 'l' ? 'L' : 'R';
    // ---- 手臂 ----
    const sh = sk.shoulder[sd], el = sk.elbow[sd], hd = sk.hand[sd], F: V3 = (force[sd === 'l' ? 'lh' : 'rh'] as V3 | undefined) ?? [0, 0, 0];
    const wFore = mul(g, MASS.fore), wUp = mul(g, MASS.upper), cFore = mid(el, hd), cUp = mid(sh, el);
    // 手肘：只看繞著手肘轉軸的力矩。正的 = 外力要把手肘壓彎（三頭撐），負的 = 外力要把手肘拉直（二頭撐）
    const Te = add(moment(el, hd, F), moment(el, cFore, wFore)), ax = cross(sub(el, sh), sub(hd, el)), axl = len(ax);
    if (axl > 1e-5) { const c = dot(Te, ax) / axl; const ek = elbowK(angleAt(sh, el, hd)); if (c > 0) out[`tri${S}` as Muscle] = c / (CAP.tri * ek); else out[`bi${S}` as Muscle] = -c / (CAP.bi * ek); }
    // 彎著手臂抓點本身就要二頭肌出力維持角度；打直時是骨頭在掛（SPEC 24.4b）
    if (len(F) > 0.02) { const u1 = sub(sh, el), u2 = sub(hd, el), ang = Math.acos(Math.max(-1, Math.min(1, dot(u1, u2) / ((len(u1) * len(u2)) || 1)))); out[`bi${S}` as Muscle] += BENT_ARM * Math.min(1, len(F) / 0.25) * Math.max(0, Math.min(1, (Math.PI - ang) / (145 * Math.PI / 180))); } // 手上的力越小，彎著越不費力（只是搭著的手不算）
    // 肩：看肩關節的力矩大小。手臂被拉著（岩點把手往遠離肩膀的方向拉，也就是人在「拉」）算背闊、後肩；
    // 手臂被壓著（人在「推、撐」）或只是舉著手，算三角肌、胸
    const Ts = add(add(moment(sh, hd, F), moment(sh, cFore, wFore)), moment(sh, cUp, wUp));
    const sk2 = shoulderK(Math.acos(Math.max(-1, Math.min(1, -dot(sub(el, sh), upN) / (len(sub(el, sh)) || 1))))); // 上臂離「垂著」多少度
    if (dot(F, sub(hd, sh)) > 1e-6) out[`lat${S}` as Muscle] = len(Ts) / (CAP.lat * sk2); else out[`delt${S}` as Muscle] = len(Ts) / (CAP.delt * sk2);
    core = add(core, add(add(moment(sk.pelvis, hd, F), moment(sk.pelvis, cFore, wFore)), moment(sk.pelvis, cUp, wUp)));
    // ---- 腿 ----
    const hp = sk.hip[sd], kn = sk.knee[sd], ft = sk.foot[sd], G: V3 = (force[sd === 'l' ? 'lf' : 'rf'] as V3 | undefined) ?? [0, 0, 0];
    const wShin = mul(g, MASS.shin), wThigh = mul(g, MASS.thigh), cShin = mid(kn, ft), cThigh = mid(hp, kn);
    const Tk = add(moment(kn, ft, G), moment(kn, cShin, wShin)), kx = cross(sub(kn, hp), sub(ft, kn)), kxl = len(kx);
    let quad = 0;
    if (kxl > 1e-5) { const c = dot(Tk, kx) / kxl; const ka = angleAt(hp, kn, ft); if (c > 0) quad = c / (CAP.knee * kneeK(ka)); else out[`ham${S}` as Muscle] = -c / (CAP.ham * elbowK(ka)); }
    // 髖：把腿往上提（朝軀幹）算核心；其他（往下蹬、往外撐）算臀腿
    const Th = add(add(moment(hp, ft, G), moment(hp, cShin, wShin)), moment(hp, cThigh, wThigh)), hv = cross(mul(Th, -1), sub(ft, hp));
    if (dot(hv, upN) > 0) hipFlex = Math.max(hipFlex, len(Th) / CAP.hip); else quad = Math.max(quad, len(Th) / CAP.hip);
    out[`quad${S}` as Muscle] = quad;
    out[`calf${S}` as Muscle] = len(G) / CAP.calf;
  }
  out.core = Math.max(len(core) / CAP.core, hipFlex);
  return out;
}

/** 最吃力（超出上限最多）的肌群。weak：已經沒力的肌群 */
export function worstMuscle(e: Loads, weak: Partial<Record<Muscle, boolean>>): { over: number; muscle: Muscle | null } {
  let over = 0, muscle: Muscle | null = null;
  for (const m of MUSCLES) { const o = e[m] - (weak[m] ? WEAK : BURST); if (o > over) { over = o; muscle = m; } }
  return { over, muscle };
}
