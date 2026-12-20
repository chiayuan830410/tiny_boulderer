// 立體骨架（SPEC 第 22 節）：每個關節都有一個立體座標。受力計算（重心）和畫面顯示用的是同一份，跟從哪個角度看無關
// 座標是牆面座標：x 左右、y 沿牆面往上、z 離牆面多遠。人面向牆，所以「前面」是 -z
import { Limb, Vec } from './types.js';
import { ARM, HIP_HALF, LEG, SHOULDER_HALF, TORSO, HEAD_R, shoulderZ } from './body.js';

export type V3 = [number, number, number];
export const UPPER_ARM = 0.32, FOREARM = ARM - UPPER_ARM, THIGH = 0.43, SHIN = LEG - THIGH;
const MIN_Z = 0.05; // 關節不能穿進牆裡

export interface Skeleton {
  pelvis: V3; neck: V3; head: V3;
  shoulder: { l: V3; r: V3 }; hip: { l: V3; r: V3 };
  elbow: { l: V3; r: V3 }; knee: { l: V3; r: V3 };
  hand: { l: V3; r: V3 }; foot: { l: V3; r: V3 };
  com: V3; // 重心：各段身體照重量加權
}

const sub = (a: V3, b: V3): V3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
export const dist3 = (a: V3, b: V3): number => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
const mid = (a: V3, b: V3, t = 0.5): V3 => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];

/**
 * 兩節骨頭：給近端關節 J、末端 E 和兩節的長度，算出中間關節（手肘或膝蓋）。
 * 中間關節只能落在一個圓上。沿著圓試一圈，挑「最接近 pref 這個方向」而且符合活動度的那一個：
 * 不能穿進牆（z ≥ MIN_Z）、不能超過 zMax（膝蓋用：不能跑到身後）。都不符合時挑違反最少的。
 * 回傳中間關節和實際的末端（搆不到時末端會被拉回來）。
 */
function twoBone3(J: V3, E: V3, a: number, b: number, pref: V3, zMax = Infinity): { mid: V3; end: V3 } {
  const v = sub(E, J), d0 = Math.hypot(v[0], v[1], v[2]) || 1e-6;
  const d = Math.max(Math.abs(a - b) + 0.02, Math.min(a + b - 1e-4, d0)), u: V3 = [v[0] / d0, v[1] / d0, v[2] / d0];
  const end: V3 = [J[0] + u[0] * d, J[1] + u[1] * d, J[2] + u[2] * d];
  const along = (a * a - b * b + d * d) / (2 * d), h = Math.sqrt(Math.max(0, a * a - along * along));
  const c: V3 = [J[0] + u[0] * along, J[1] + u[1] * along, J[2] + u[2] * along];
  // 圓所在平面的兩個互相垂直的方向
  const t: V3 = Math.abs(u[2]) < 0.9 ? [0, 0, 1] : [1, 0, 0], k = t[0] * u[0] + t[1] * u[1] + t[2] * u[2];
  let e1: V3 = [t[0] - k * u[0], t[1] - k * u[1], t[2] - k * u[2]];
  const l1 = Math.hypot(e1[0], e1[1], e1[2]); e1 = [e1[0] / l1, e1[1] / l1, e1[2] / l1];
  const e2: V3 = [u[1] * e1[2] - u[2] * e1[1], u[2] * e1[0] - u[0] * e1[2], u[0] * e1[1] - u[1] * e1[0]];
  let best: V3 = c, bs = -Infinity;
  // 16 個等分的位置，再加上剛好碰到界線的位置（剛好不穿牆、剛好不超過 zMax），可行的範圍很窄時才不會漏掉
  const angs: number[] = [];
  for (let i = 0; i < 16; i++) angs.push((i / 16) * Math.PI * 2);
  const amp = Math.hypot(e1[2], e2[2]) * h, ph = Math.atan2(e2[2], e1[2]);
  for (const zt of [MIN_Z + 0.002, zMax - 0.002]) { const q = (zt - c[2]) / (amp || 1e-9); if (Math.abs(q) <= 1) { const w = Math.acos(q); angs.push(ph + w, ph - w); } }
  for (const an of angs) {
    const ca = Math.cos(an), sa = Math.sin(an);
    const n: V3 = [e1[0] * ca + e2[0] * sa, e1[1] * ca + e2[1] * sa, e1[2] * ca + e2[2] * sa], z = c[2] + n[2] * h;
    const score = n[0] * pref[0] + n[1] * pref[1] + n[2] * pref[2] - 60 * Math.max(0, MIN_Z - z) - 60 * Math.max(0, z - zMax);
    if (score > bs) { bs = score; best = [c[0] + n[0] * h, c[1] + n[1] * h, z]; }
  }
  return { mid: best, end };
}

/**
 * 膝蓋：照人體的活動度挑位置。人面向牆，膝蓋只能往身體前面（朝牆）和外側彎，不能跑到髖和腳的連線後面（那是反折），也不能穿牆。
 * 倒地仰躺時改成往上屈。
 */
function knee(hip: V3, foot: V3, side: number, lying: boolean): { mid: V3; end: V3 } {
  return lying ? twoBone3(hip, foot, THIGH, SHIN, [side * 0.3, 1, 0]) : twoBone3(hip, foot, THIGH, SHIN, [side, 0.25, -0.6], Math.max(hip[2], foot[2]));
}
/** 手肘：往外側、往下、稍微往身後（拉的時候手肘本來就是這樣走），不能穿牆 */
function elbow(sh: V3, hand: V3, side: number): { mid: V3; end: V3 } {
  return twoBone3(sh, hand, UPPER_ARM, FOREARM, [side * 0.8, -0.7, 0.5]);
}

/** 手腳空著時自然垂放的位置 */
export function restEnd(limb: Limb, pelvis: Vec, bodyZ: number, lean: number, wobble = 0): V3 {
  const side = limb === 'lh' || limb === 'lf' ? -1 : 1, ux = Math.sin(lean), uy = Math.cos(lean);
  if (limb === 'lh' || limb === 'rh') return [pelvis.x + ux * TORSO + uy * SHOULDER_HALF * side + side * 0.1 + wobble, pelvis.y + uy * TORSO - ux * SHOULDER_HALF * side - 0.6, shoulderZ(bodyZ) + 0.04];
  return [pelvis.x + uy * HIP_HALF * side + side * 0.04, pelvis.y - ux * HIP_HALF * side - 0.8, bodyZ + 0.02];
}

/**
 * 由骨盆位置（牆面上的 x、y 加上離牆距離 bodyZ）、軀幹左右傾斜角、四肢末端的位置，算出整副骨架。
 * fall：掉落和倒地時用。lie 是倒下的進度（0 站著 → 1 仰躺），dir 是往哪邊倒；這時軀幹是直的，躺下後肩膀和髖轉成平貼地面，膝蓋往上屈。
 */
export function buildSkeleton(pelvis: Vec, bodyZ: number, lean: number, ends: Record<Limb, V3>, fall?: { lie: number; dir: number }): Skeleton {
  const ux = Math.sin(lean), uy = Math.cos(lean), lying = !!fall && fall.lie > 0.5;
  let rx = uy, ry = -ux, rz = 0; // 往右的方向
  if (fall && fall.lie > 0) { rx *= 1 - fall.lie; ry *= 1 - fall.lie; rz = -fall.dir * fall.lie; const n = Math.hypot(rx, ry, rz) || 1; rx /= n; ry /= n; rz /= n; }
  const sz = fall ? bodyZ : shoulderZ(bodyZ);
  const P: V3 = [pelvis.x, pelvis.y, bodyZ], neck: V3 = [pelvis.x + ux * TORSO, pelvis.y + uy * TORSO, sz];
  const head: V3 = [neck[0] + ux * (HEAD_R + 0.06), neck[1] + uy * (HEAD_R + 0.06), sz];
  const sh = (s: number): V3 => [neck[0] + rx * SHOULDER_HALF * s, neck[1] + ry * SHOULDER_HALF * s, sz + rz * SHOULDER_HALF * s];
  const hp = (s: number): V3 => [P[0] + rx * HIP_HALF * s, P[1] + ry * HIP_HALF * s, bodyZ + rz * HIP_HALF * s];
  const shoulder = { l: sh(-1), r: sh(1) }, hip = { l: hp(-1), r: hp(1) };
  const el = elbow(shoulder.l, ends.lh, -1), er = elbow(shoulder.r, ends.rh, 1);
  const kl = knee(hip.l, ends.lf, -1, lying), kr = knee(hip.r, ends.rf, 1, lying);
  const sk: Skeleton = {
    pelvis: P, neck, head, shoulder, hip,
    elbow: { l: el.mid, r: er.mid }, knee: { l: kl.mid, r: kr.mid },
    hand: { l: el.end, r: er.end }, foot: { l: kl.end, r: kr.end },
    com: [0, 0, 0],
  };
  // 重心：各段的重量比例（頭 8%、軀幹 46%、上臂 2.7%×2、前臂和手 2.3%×2、大腿 10%×2、小腿和腳 6%×2）
  const parts: [V3, number][] = [
    [head, 0.08], [mid(P, neck, 0.45), 0.46],
    [mid(shoulder.l, sk.elbow.l), 0.027], [mid(shoulder.r, sk.elbow.r), 0.027], [mid(sk.elbow.l, sk.hand.l), 0.023], [mid(sk.elbow.r, sk.hand.r), 0.023],
    [mid(hip.l, sk.knee.l), 0.1], [mid(hip.r, sk.knee.r), 0.1], [mid(sk.knee.l, sk.foot.l), 0.06], [mid(sk.knee.r, sk.foot.r), 0.06],
  ];
  let w = 0;
  for (const [p, m] of parts) { sk.com[0] += p[0] * m; sk.com[1] += p[1] * m; sk.com[2] += p[2] * m; w += m; }
  sk.com = [sk.com[0] / w, sk.com[1] / w, sk.com[2] / w];
  return sk;
}

/** 關節角度（度）：手肘和膝蓋的夾角。180 = 伸直。測試用來檢查沒有凹出人做不到的角度 */
export function jointAngles(sk: Skeleton): { elbowL: number; elbowR: number; kneeL: number; kneeR: number } {
  const ang = (a: V3, b: V3, c: V3): number => {
    const u = sub(a, b), v = sub(c, b);
    return (Math.acos(Math.max(-1, Math.min(1, (u[0] * v[0] + u[1] * v[1] + u[2] * v[2]) / ((Math.hypot(...u) || 1) * (Math.hypot(...v) || 1))))) * 180) / Math.PI;
  };
  return { elbowL: ang(sk.shoulder.l, sk.elbow.l, sk.hand.l), elbowR: ang(sk.shoulder.r, sk.elbow.r, sk.hand.r), kneeL: ang(sk.hip.l, sk.knee.l, sk.foot.l), kneeR: ang(sk.hip.r, sk.knee.r, sk.foot.r) };
}
