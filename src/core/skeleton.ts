// 立體骨架（SPEC 第 22 節）：每個關節都有一個立體座標。受力計算（重心）和畫面顯示用的是同一份，跟從哪個角度看無關
// 座標是牆面座標：x 左右、y 沿牆面往上、z 離牆面多遠。人面向牆，所以「前面」是 -z
import { Limb, Vec } from './types.js';
import { ARM, HIP_HALF, LEG, SHOULDER_HALF, TORSO, HEAD_R, shoulderZ } from './body.js';

export type V3 = [number, number, number];
export const UPPER_ARM = 0.32, FOREARM = ARM - UPPER_ARM, THIGH = 0.42, SHIN = LEG - THIGH;
const MIN_Z = 0.05; // 關節不能穿進牆裡

export interface Skeleton {
  pelvis: V3; neck: V3; head: V3;
  shoulder: { l: V3; r: V3 }; hip: { l: V3; r: V3 };
  elbow: { l: V3; r: V3 }; knee: { l: V3; r: V3 };
  hand: { l: V3; r: V3 }; foot: { l: V3; r: V3 };
  com: V3; // 重心：各段身體照重量加權
  bad: Record<Limb, number>; // 每一肢超出關節活動度多少（0 = 都在範圍內；SPEC 22.3）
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
function twoBone3(J: V3, E: V3, a: number, b: number, pref: V3, zMax = Infinity, rom?: (mid: V3, end: V3) => number): { mid: V3; end: V3; bad: number } {
  const v = sub(E, J), d0 = Math.hypot(v[0], v[1], v[2]) || 1e-6;
  const dMin = Math.sqrt(a * a + b * b - 2 * a * b * Math.cos(35 * Math.PI / 180)); // 關節最多彎到夾角 35°：再近的話末端會被推開，不會折得更小
  const d = Math.max(dMin, Math.min(a + b - 1e-4, d0)), u: V3 = [v[0] / d0, v[1] / d0, v[2] / d0];
  const end: V3 = [J[0] + u[0] * d, J[1] + u[1] * d, J[2] + u[2] * d];
  const along = (a * a - b * b + d * d) / (2 * d), h = Math.sqrt(Math.max(0, a * a - along * along));
  const c: V3 = [J[0] + u[0] * along, J[1] + u[1] * along, J[2] + u[2] * along];
  // 圓所在平面的兩個互相垂直的方向
  const t: V3 = Math.abs(u[2]) < 0.9 ? [0, 0, 1] : [1, 0, 0], k = t[0] * u[0] + t[1] * u[1] + t[2] * u[2];
  let e1: V3 = [t[0] - k * u[0], t[1] - k * u[1], t[2] - k * u[2]];
  const l1 = Math.hypot(e1[0], e1[1], e1[2]); e1 = [e1[0] / l1, e1[1] / l1, e1[2] / l1];
  const e2: V3 = [u[1] * e1[2] - u[2] * e1[1], u[2] * e1[0] - u[0] * e1[2], u[0] * e1[1] - u[1] * e1[0]];
  let best: V3 = c, bs = -Infinity, bad = 0;
  // 16 個等分的位置，再加上剛好碰到界線的位置（剛好不穿牆、剛好不超過 zMax），可行的範圍很窄時才不會漏掉
  const angs: number[] = [];
  for (let i = 0; i < 16; i++) angs.push((i / 16) * Math.PI * 2);
  const amp = Math.hypot(e1[2], e2[2]) * h, ph = Math.atan2(e2[2], e1[2]);
  for (const zt of [MIN_Z + 0.002, zMax - 0.002]) { const q = (zt - c[2]) / (amp || 1e-9); if (Math.abs(q) <= 1) { const w = Math.acos(q); angs.push(ph + w, ph - w); } }
  for (const an of angs) {
    const ca = Math.cos(an), sa = Math.sin(an);
    const n: V3 = [e1[0] * ca + e2[0] * sa, e1[1] * ca + e2[1] * sa, e1[2] * ca + e2[2] * sa], z = c[2] + n[2] * h;
    const m: V3 = [c[0] + n[0] * h, c[1] + n[1] * h, z], viol = rom ? rom(m, end) : 0;
    const score = n[0] * pref[0] + n[1] * pref[1] + n[2] * pref[2] - 600 * Math.max(0, MIN_Z - z) - 60 * Math.max(0, z - zMax) - 40 * viol; // 不穿牆最優先
    if (score > bs) { bs = score; best = m; bad = viol; }
  }
  return { mid: best, end, bad };
}

// ---------- 關節活動度（SPEC 22.3）：全部在身體自己的立體座標裡算——上（骨盆指向頸）、右、前（胸口朝的方向） ----------
export interface Frame { up: V3; right: V3; front: V3 }
const dot = (a: V3, b: V3): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const unit = (a: V3): V3 => { const l = Math.hypot(a[0], a[1], a[2]) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
const crs = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const RAD = Math.PI / 180;
/**
 * 上臂或大腿指向 dir 時，這根骨頭「正面」朝哪。自然垂下時正面朝身體前方；轉到別的方向時，正面跟著用最短的轉法帶過去。
 * 手肘、膝蓋是只能單向彎的關節，彎的方向要看這個正面：手肘讓前臂往正面收，膝蓋讓小腿往背面收。
 */
function frontOf(fr: Frame, dir: V3): V3 {
  const p: V3 = [-fr.up[0], -fr.up[1], -fr.up[2]], c = dot(p, dir), w = crs(p, dir), wf = crs(w, fr.front), wwf = crs(w, wf), k = 1 / (1 + Math.max(-0.999, c));
  return [fr.front[0] + wf[0] + wwf[0] * k, fr.front[1] + wf[1] + wwf[1] * k, fr.front[2] + wf[2] + wwf[2] * k];
}
/** 手臂超出活動度多少（弧度左右的量）。side：左 −1、右 1 */
function armRom(fr: Frame, side: number, sh: V3, el: V3, hand: V3): number {
  const a = unit(sub(el, sh)), w = unit(sub(hand, el)), au = dot(a, fr.up), out = dot(a, fr.right) * side, af = dot(a, fr.front);
  let v = 0;
  // 肩：上臂往身後伸的極限——手臂垂著時約 55°，平舉時（水平外展）約 35°，舉過頭時約 15°
  v += Math.max(0, -af - Math.sin((35 - 20 * au) * RAD)); // 垂著 55°、平舉 35°、舉過頭 15°
  // 肩：上臂往身體另一側收（內收）——要在身體前面才收得過去，不能穿過胸口
  v += Math.max(0, -out - (0.25 + 0.6 * Math.max(0, af)));
  // 肘：只能往上臂的正面彎，加上肩關節內外旋各約 90°，所以前臂可以朝正面左右各 100° 以內，不能往上臂的背面折。上臂舉過頭附近時旋轉的餘裕很大，不限
  if (au < 0.5) { const wp = sub(w, [a[0] * dot(w, a), a[1] * dot(w, a), a[2] * dot(w, a)]), l = Math.hypot(wp[0], wp[1], wp[2]); if (l > 0.2) v += Math.max(0, -dot(wp, unit(frontOf(fr, a))) / l - Math.sin(10 * RAD)) * l; }
  return v;
}
/** 腿超出活動度多少 */
function legRom(fr: Frame, side: number, hip: V3, kn: V3, foot: V3): number {
  const t = unit(sub(kn, hip)), w = unit(sub(foot, kn)), tu = dot(t, fr.up), out = dot(t, fr.right) * side, tf = dot(t, fr.front);
  let v = 0;
  // 髖：大腿往後伸最多約 20°
  v += Math.max(0, -tf - Math.sin(20 * RAD));
  // 髖：大腿抬多高。往前抬（屈曲）最多 120°；純往側邊開（外展加外旋）最多 60°；斜前方連續變化：上限 = 120 − 60 ×（偏離正前方的角度 ÷ 90°）²
  const az = Math.atan2(Math.abs(out), Math.max(0, tf)) / (Math.PI / 2), lim = (120 - 60 * az * az) * RAD;
  v += Math.max(0, Math.acos(Math.max(-1, Math.min(1, -tu))) - lim);
  // 髖：大腿往另一側收（內收）約 20°，往前抬時可以多一點
  v += Math.max(0, -out - (0.5 + 0.2 * Math.max(0, tf))); // 內收約 30°
  // 膝：單向鉸鏈，小腿只能往大腿的「背面」收。髖關節能轉的量有限：大腿垂著時，小腿只能在正後方左右各約 45° 以內（不能往側邊或往前折）；
  // 大腿往外、往前抬起來時，髖可以外旋，小腿可以從「背面」一路轉到「朝下」（青蛙腿、高抬腳踩點）。所以允許的方向 = 背面到朝下這一段，左右各 45°
  {
    const k = dot(w, t), wp: V3 = [w[0] - t[0] * k, w[1] - t[1] * k, w[2] - t[2] * k], l = Math.hypot(wp[0], wp[1], wp[2]);
    if (l > 0.2) {
      const n0 = unit(frontOf(fr, t)), back: V3 = [-n0[0], -n0[1], -n0[2]];
      const dk = -dot(fr.up, t), dn: V3 = [-fr.up[0] - t[0] * dk, -fr.up[1] - t[1] * dk, -fr.up[2] - t[2] * dk], dl = Math.hypot(dn[0], dn[1], dn[2]); // 「朝下」在垂直大腿的平面上的方向
      let best = dot(wp, back) / l;
      if (dl > 0.35) { // 大腿抬起來超過約 20° 才有「朝下」這個選項
        const d: V3 = [dn[0] / dl, dn[1] / dl, dn[2] / dl], m = unit([back[0] + d[0], back[1] + d[1], back[2] + d[2]]);
        best = Math.max(best, dot(wp, d) / l, dot(wp, m) / l);
      }
      v += Math.max(0, Math.cos(45 * RAD) - best) * l;
    }
  }
  return v;
}

/**
 * 膝蓋：在符合活動度的範圍裡，挑最接近「往外側、稍微往前」的位置；不能跑到髖和腳的連線後面，也不能穿牆。
 * 倒地仰躺時改成往上屈。
 */
function knee(fr: Frame | null, hip: V3, foot: V3, side: number, lying: boolean): { mid: V3; end: V3; bad: number } {
  if (!fr) return twoBone3(hip, foot, THIGH, SHIN, lying ? [side * 0.3, 1, 0] : [side, 0.25, -0.6]);
  return twoBone3(hip, foot, THIGH, SHIN, [side, 0.25, -0.6], Math.max(hip[2], foot[2]), (m, e) => legRom(fr, side, hip, m, e));
}
/** 手肘：在符合活動度的範圍裡，挑最接近「往外側、往下、稍微往身後」的位置（拉的時候手肘本來就是這樣走），不能穿牆 */
function elbow(fr: Frame | null, sh: V3, hand: V3, side: number, lying = false): { mid: V3; end: V3; bad: number } {
  if (!fr) return twoBone3(sh, hand, UPPER_ARM, FOREARM, lying ? [side, 0.2, 0] : [side * 0.8, -0.7, 0.5]);
  return twoBone3(sh, hand, UPPER_ARM, FOREARM, [side * 0.8, -0.7, 0.5], Infinity, (m, e) => armRom(fr, side, sh, m, e));
}

/** 手腳空著時自然垂放的位置 */
export function restEnd(limb: Limb, pelvis: Vec, bodyZ: number, lean: number, wobble = 0): V3 {
  const side = limb === 'lh' || limb === 'lf' ? -1 : 1, ux = Math.sin(lean), uy = Math.cos(lean);
  if (limb === 'lh' || limb === 'rh') return [pelvis.x + ux * TORSO + uy * SHOULDER_HALF * side + side * 0.1 + wobble, pelvis.y + uy * TORSO - ux * SHOULDER_HALF * side - 0.6, shoulderZ(bodyZ) + 0.04];
  return [pelvis.x + uy * HIP_HALF * side + side * 0.04, pelvis.y - ux * HIP_HALF * side - 0.8, bodyZ + 0.02];
}

/** 各段身體佔體重的比例 */
export const MASS = { head: 0.08, torso: 0.46, upper: 0.027, fore: 0.023, thigh: 0.1, shin: 0.06 };

/**
 * 由骨盆位置（牆面上的 x、y 加上離牆距離 bodyZ）、軀幹左右傾斜角、四肢末端的位置，算出整副骨架。
 * fall：掉落和倒地時用，直接給軀幹朝哪（up，骨盆指向頸）和身體的右邊朝哪（right）；lying 是已經躺下（膝蓋往上屈、手肘貼地）。
 */
export function buildSkeleton(pelvis: Vec, bodyZ: number, lean: number, ends: Record<Limb, V3>, fall?: { up: V3; right: V3; lying: boolean }): Skeleton {
  const lying = !!fall && fall.lying;
  const up: V3 = fall ? fall.up : [Math.sin(lean), Math.cos(lean), 0], rt: V3 = fall ? fall.right : [Math.cos(lean), -Math.sin(lean), 0];
  const P: V3 = [pelvis.x, pelvis.y, bodyZ];
  const neck: V3 = fall ? [P[0] + up[0] * TORSO, P[1] + up[1] * TORSO, P[2] + up[2] * TORSO] : [P[0] + up[0] * TORSO, P[1] + up[1] * TORSO, shoulderZ(bodyZ)];
  const head: V3 = [neck[0] + up[0] * (HEAD_R + 0.09), neck[1] + up[1] * (HEAD_R + 0.09), neck[2] + up[2] * (HEAD_R + 0.09)];
  const sh = (s: number): V3 => [neck[0] + rt[0] * SHOULDER_HALF * s, neck[1] + rt[1] * SHOULDER_HALF * s, neck[2] + rt[2] * SHOULDER_HALF * s];
  const hp = (s: number): V3 => [P[0] + rt[0] * HIP_HALF * s, P[1] + rt[1] * HIP_HALF * s, P[2] + rt[2] * HIP_HALF * s];
  const shoulder = { l: sh(-1), r: sh(1) }, hip = { l: hp(-1), r: hp(1) };
  const fr: Frame | null = fall ? null : { up: unit(sub(neck, P)), right: rt, front: unit(crs(unit(sub(neck, P)), rt)) }; // 掉落、倒地的姿勢是擺好的，不套活動度
  const el = elbow(fr, shoulder.l, ends.lh, -1, lying), er = elbow(fr, shoulder.r, ends.rh, 1, lying);
  const kl = knee(fr, hip.l, ends.lf, -1, lying), kr = knee(fr, hip.r, ends.rf, 1, lying);
  const sk: Skeleton = {
    pelvis: P, neck, head, shoulder, hip,
    elbow: { l: el.mid, r: er.mid }, knee: { l: kl.mid, r: kr.mid },
    hand: { l: el.end, r: er.end }, foot: { l: kl.end, r: kr.end },
    com: [0, 0, 0], bad: { lh: el.bad, rh: er.bad, lf: kl.bad, rf: kr.bad },
  };
  // 重心：各段的重量比例（頭 8%、軀幹 46%、上臂 2.7%×2、前臂和手 2.3%×2、大腿 10%×2、小腿和腳 6%×2）
  const parts: [V3, number][] = [
    [head, MASS.head], [mid(P, neck, 0.45), MASS.torso],
    [mid(shoulder.l, sk.elbow.l), MASS.upper], [mid(shoulder.r, sk.elbow.r), MASS.upper], [mid(sk.elbow.l, sk.hand.l), MASS.fore], [mid(sk.elbow.r, sk.hand.r), MASS.fore],
    [mid(hip.l, sk.knee.l), MASS.thigh], [mid(hip.r, sk.knee.r), MASS.thigh], [mid(sk.knee.l, sk.foot.l), MASS.shin], [mid(sk.knee.r, sk.foot.r), MASS.shin],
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
