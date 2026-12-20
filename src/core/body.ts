// 攀岩者模型：身體尺寸、關節位置、搆不搆得到。玩家操作、路線生成、難度估算都用這一份（SPEC 第 5、13.2 節）
import { Limb, Points, Vec, isHand } from './types.js';

// 人體平均比例，身高 170 cm（SPEC 13.2，Drillis & Contini 的各段比例）
export const TORSO = 0.49;       // 髖關節到肩線（身高的 28.8%）
export const SHOULDER_HALF = 0.22; // 肩寬 0.44（25.9%）
export const HIP_HALF = 0.16;    // 髖寬 0.32（19.1%）
export const ARM = 0.66;         // 肩到握點：上臂 0.32 + 前臂和手掌 0.34
export const LEG = 0.88;         // 髖到前腳掌：大腿 0.42 + 小腿和腳 0.46
export const LEG_MIN = 0.27;     // 膝蓋彎到底（夾角約 35°）時，腳離髖關節最近多少
export const HEAD_R = 0.11;
export const ARM_MIN = 0.2;      // 手肘彎到底（夾角約 35°）時，手離肩膀最近多少
export const FOOT_HIGH = 0.3;    // 腳最多能踩到比髖關節高多少（髖關節彎曲的極限）
export const BODY_Z_MIN = 0.15, BODY_Z_MAX = 0.65; // 骨盆離牆面的距離範圍（身體有厚度，貼不到牆）
/** 肩膀離牆面多遠：身體坐出去時，上半身會往牆面傾 */
export const shoulderZ = (bodyZ: number): number => 0.14 + 0.75 * (bodyZ - 0.14);
/** 每一肢在牆面方向最遠、最近能伸多少（公尺）。沒給就用肢體全長和彎到底的長度 */
export type Reach = Partial<Record<Limb, { max: number; min: number }>>;
/** 關節離牆 jz、末端離牆 ez 時，肢體在牆面方向的伸展範圍（畢氏定理：立體長度固定，離牆的落差會吃掉一部分） */
export function planarReach(limb: Limb, jz: number, ez: number): { max: number; min: number } {
  const dz2 = (jz - ez) ** 2, near = isHand(limb) ? ARM_MIN : LEG_MIN;
  return { max: Math.sqrt(Math.max(0.0025, limbLen(limb) ** 2 - dz2)), min: Math.sqrt(Math.max(0, near * near - dz2)) };
}

export const limbLen = (l: Limb): number => (isHand(l) ? ARM : LEG);
const side = (l: Limb): number => (l === 'lh' || l === 'lf' ? -1 : 1);

export const dist = (a: Vec, b: Vec): number => Math.hypot(a.x - b.x, a.y - b.y);
const clamp = (v: number, lo: number, hi: number): number => Math.max(lo, Math.min(hi, v));

function mean(ps: Vec[]): Vec | null {
  if (!ps.length) return null;
  let x = 0, y = 0;
  for (const p of ps) { x += p.x; y += p.y; }
  return { x: x / ps.length, y: y / ps.length };
}
const hands = (pts: Points): Vec[] => [pts.lh, pts.rh].filter((p): p is Vec => !!p);
const feet = (pts: Points): Vec[] => [pts.lf, pts.rf].filter((p): p is Vec => !!p);

/** 軀幹傾斜角（弧度，正的是往右倒）：朝雙手的方向微微傾斜 */
export function leanOf(pelvis: Vec, pts: Points): number {
  const m = mean(hands(pts));
  if (!m || m.y < pelvis.y + 0.2) return 0;
  return clamp(Math.atan2(m.x - pelvis.x, m.y - pelvis.y) * 0.5, -0.45, 0.45);
}

export interface Joints { lh: Vec; rh: Vec; lf: Vec; rf: Vec; neck: Vec; head: Vec; lean: number }

/** 由骨盆位置算出四個關節（兩肩、兩髖）和頭的位置 */
export function jointsOf(pelvis: Vec, pts: Points, tilt?: number, width = 1): Joints {
  const lean = tilt ?? leanOf(pelvis, pts);
  const ux = Math.sin(lean), uy = Math.cos(lean); // 軀幹方向
  const px = uy, py = -ux;                         // 往右的方向
  const neck = { x: pelvis.x + ux * TORSO, y: pelvis.y + uy * TORSO };
  const j = (base: Vec, half: number, s: number): Vec => ({ x: base.x + px * half * s * width, y: base.y + py * half * s * width }); // width：躺下時從側面看，肩和髖疊在一起
  return {
    lh: j(neck, SHOULDER_HALF, -1), rh: j(neck, SHOULDER_HALF, 1),
    lf: j(pelvis, HIP_HALF, -1), rf: j(pelvis, HIP_HALF, 1),
    neck, head: { x: neck.x + ux * (HEAD_R + 0.06), y: neck.y + uy * (HEAD_R + 0.06) }, lean,
  };
}

/** 把骨盆移到「所有抓著的手腳都搆得到」的位置；err 是還差多少公尺（0 = 完全搆得到） */
export function project(pelvis: Vec, pts: Points, reach: Reach = {}): { p: Vec; err: number } {
  const p = { x: pelvis.x, y: pelvis.y };
  const limbs = Object.keys(pts) as Limb[];
  const pass = (apply: boolean): number => {
    let worst = 0;
    for (const l of limbs) {
      const t = pts[l]!;
      const j = jointsOf(p, pts)[l];
      const d = dist(j, t) || 1e-6;
      const L = reach[l]?.max ?? limbLen(l), near = reach[l]?.min ?? (isHand(l) ? ARM_MIN : LEG_MIN);
      let e = 0;
      if (d > L) e = d - L;
      else if (d < near) e = d - near; // 負的：太近（關節彎不下去了），往外推
      if (e !== 0) {
        worst = Math.max(worst, Math.abs(e));
        if (apply) { p.x += ((t.x - j.x) / d) * e * 0.6; p.y += ((t.y - j.y) / d) * e * 0.6; }
      }
      // 腳不能踩得比髖關節高太多：身體往上讓
      if (!isHand(l) && t.y > 0.05) {
        const hi = t.y - j.y - FOOT_HIGH;
        if (hi > 0) { worst = Math.max(worst, hi); if (apply) p.y += hi * 0.6; }
      }
    }
    return worst;
  };
  for (let i = 0; i < 60; i++) if (pass(true) < 1e-4) break;
  return { p, err: pass(false) };
}

/** 自動模式下身體想待的位置：直臂、屈腿、重心偏向腳 */
export function autoTarget(pts: Points): Vec {
  const h = mean(hands(pts)), f = mean(feet(pts));
  if (h && f) return { x: f.x * 0.6 + h.x * 0.4, y: Math.max(h.y - 1.1, f.y + 0.45) };
  if (f) return { x: f.x, y: f.y + LEG * 0.97 };
  if (h) return { x: h.x, y: h.y - 1.1 };
  return { x: 0, y: LEG };
}

export function autoPelvis(pts: Points, reach: Reach = {}): { p: Vec; err: number } {
  return project(autoTarget(pts), pts, reach);
}

/** 肢體在骨盆固定時搆不搆得到某一點（手動模式用） */
export function reachFrom(pelvis: Vec, pts: Points, limb: Limb, target: Vec, reach: Reach = {}): boolean {
  const j = jointsOf(pelvis, { ...pts, [limb]: target })[limb];
  const d = dist(j, target);
  if (!isHand(limb) && target.y - j.y > FOOT_HIGH + 0.01) return false;
  return d <= (reach[limb]?.max ?? limbLen(limb)) + 0.01 && d >= (reach[limb]?.min ?? (isHand(limb) ? ARM_MIN : LEG_MIN)) - 0.01;
}

/** 兩節骨頭的反向運動學：給關節和末端，回傳手肘／膝蓋的位置和實際末端（超出長度時會被拉回） */
export function twoBone(joint: Vec, end: Vec, a: number, b: number, bend: number): { mid: Vec; end: Vec } {
  let dx = end.x - joint.x, dy = end.y - joint.y;
  let d = Math.hypot(dx, dy) || 1e-6;
  const max = a + b - 1e-4;
  if (d > max) { dx *= max / d; dy *= max / d; d = max; }
  const e = { x: joint.x + dx, y: joint.y + dy };
  const along = (a * a - b * b + d * d) / (2 * d);
  const h = Math.sqrt(Math.max(0, a * a - along * along));
  const nx = -dy / d, ny = dx / d;
  return { mid: { x: joint.x + (dx / d) * along + nx * h * bend, y: joint.y + (dy / d) * along + ny * h * bend }, end: e };
}

export { side as limbSide };
