// 遊戲規則：起攀、移動手腳、體力、完攀、掉落（SPEC 第 4、7、9、13 節）。純邏輯，不碰畫面
import { Contact, Hold, LIMBS, Limb, Points, Vec, Wall, isHand } from './types.js';
import { ARM, autoPelvis, dist, jointsOf, limbSide, project, reachFrom } from './body.js';
import { HOLD_DIFF } from './wall.js';

export const SNAP = 0.14;          // 放開時離岩點多近會吸附
export const TOP_HOLD_SECONDS = 3; // 完攀要穩住幾秒
export const SHAKE_R = 0.36;       // 「手放下休息」那個圈的半徑

// 體力數值（SPEC 13.6）
const SHARE_BY_FEET = [1, 0.55, 0.35]; // 0／1／2 隻腳踩著時，手承受的體重比例
const WALL_FOOT = 0.25;                // 貼牆的腳算幾隻腳（垂直牆）
const WALL_HAND_RECOVER = 2;
const PUMP_K = 16;
const PUMP_RECOVER = 0.9;
const SHAKE_RECOVER = 7;
const DRAG_RECOVER = 2;
const STAMINA_PER_SEC = 0.5;
const STAMINA_PER_MOVE = 1.2;

export type Phase = 'pre' | 'climb' | 'top' | 'falling' | 'fall'; // falling = 掉落動畫中，fall = 動畫播完、顯示結束畫面
export type Mode = 'auto' | 'manual';

export interface Drag { limb: Limb; from: Contact; target: Vec }

export interface State {
  wall: Wall;
  phase: Phase;
  mode: Mode;
  contacts: Record<Limb, Contact>;
  pelvis: Vec;
  drag: Drag | null;
  pump: { lh: number; rh: number };
  stamina: number;
  time: number;      // 這一趟爬了幾秒
  topTimer: number;  // 雙手在 Top 點上穩了幾秒
  attempts: number;
  moves: number;
  fallReason: string;
  load: { lh: number; rh: number }; // 每隻手目前承受的體重比例（給畫面顯示用）
  fallT: number;   // 掉落動畫播了幾秒
  fallVy: number;  // 掉落速度（公尺／秒）
  landT: number;   // 落地後過了幾秒；還沒落地是 -1
  landX: number;   // 落地時骨盆的水平位置
  fallDir: number; // 往哪邊倒：1 = 右、-1 = 左
}

export function newState(wall: Wall, mode: Mode = 'auto', attempts = 0): State {
  const cx = wall.holds.filter(h => h.start).reduce((s, h) => s + h.x, 0) / Math.max(1, wall.holds.filter(h => h.start).length) || wall.width / 2;
  const s: State = {
    wall, phase: 'pre', mode,
    contacts: { lh: { kind: 'free' }, rh: { kind: 'free' }, lf: { kind: 'ground', x: cx - 0.15 }, rf: { kind: 'ground', x: cx + 0.15 } },
    pelvis: { x: cx, y: 0.82 }, drag: null,
    pump: { lh: 0, rh: 0 }, stamina: 100, time: 0, topTimer: 0, attempts, moves: 0, fallReason: '',
    load: { lh: 0, rh: 0 }, fallT: 0, fallVy: 0, landT: -1, landX: 0, fallDir: 1,
  };
  s.pelvis = autoPelvis(attached(s)).p;
  return s;
}

const holdOf = (s: State, id: number): Hold => s.wall.holds[id];

/** 肢體放在某個接觸點時的實際位置（同一顆點上的左右手腳稍微錯開） */
export function contactPos(s: State, limb: Limb, c: Contact): Vec | null {
  if (c.kind === 'hold') { const h = holdOf(s, c.id); return { x: h.x + limbSide(limb) * 0.03, y: h.y }; }
  if (c.kind === 'ground') return { x: c.x, y: 0 };
  if (c.kind === 'wall') return { x: c.x, y: c.y };
  return null;
}

/** 目前真的撐著身體的手腳位置（拖在半空的那一肢不算） */
export function attached(s: State): Points {
  const pts: Points = {};
  for (const l of LIMBS) {
    if (s.drag && s.drag.limb === l) continue;
    const p = contactPos(s, l, s.contacts[l]);
    if (p) pts[l] = p;
  }
  return pts;
}

/** 有沒有手正抓著岩點（拖在半空的不算） */
export const handOnHold = (s: State): boolean => (['lh', 'rh'] as Limb[]).some(l => s.contacts[l].kind === 'hold' && !(s.drag && s.drag.limb === l));

function allowed(s: State, limb: Limb, h: Hold): boolean {
  if (isHand(limb) && h.type === 'foot') return false;
  if (s.phase === 'pre' && !h.start) return false;
  if (s.phase === 'pre' && !isHand(limb) && !handOnHold(s)) return false; // 起攀前：手沒抓著，腳不能離地踩點
  return true;
}

/** 這一肢放到某一點，身體搆不搆得到 */
export function canReach(s: State, limb: Limb, target: Vec): boolean {
  const pts = attached(s);
  delete pts[limb];
  if (s.mode === 'manual') return reachFrom(s.pelvis, pts, limb, target);
  return autoPelvis({ ...pts, [limb]: target }).err < 0.015;
}

/** 拖著這一肢時，哪些岩點可以放 */
export function reachableHolds(s: State, limb: Limb): Hold[] {
  return s.wall.holds.filter(h => allowed(s, limb, h) && canReach(s, limb, { x: h.x + limbSide(limb) * 0.03, y: h.y }));
}

export function nearestHold(s: State, limb: Limb, p: Vec): Hold | null {
  let best: Hold | null = null, bd = SNAP;
  for (const h of s.wall.holds) {
    if (!allowed(s, limb, h)) continue;
    const d = dist(h, p);
    if (d < bd) { bd = d; best = h; }
  }
  return best;
}

/** 這一肢現在能不能貼在牆面的這個位置 */
export function canPressWall(s: State, limb: Limb, p: Vec): boolean {
  if (s.phase !== 'climb') return false;
  if (p.x < 0.05 || p.x > s.wall.width - 0.05 || p.y < 0.1 || p.y > s.wall.height - 0.05) return false;
  return canReach(s, limb, p);
}

/** 甩手圈的位置：身體旁邊、骨盆外側 */
export function shakeZone(s: State, limb: Limb): Vec {
  return { x: s.pelvis.x + limbSide(limb) * 0.36, y: s.pelvis.y + 0.1 };
}

const handsOnHolds = (s: State): Limb[] => (['lh', 'rh'] as Limb[]).filter(l => s.contacts[l].kind === 'hold' && !(s.drag && s.drag.limb === l));

/** 這一肢現在能不能拿起來 */
export function canPick(s: State, limb: Limb): boolean {
  if (s.phase !== 'pre' && s.phase !== 'climb') return false;
  if (s.drag) return false;
  // 牆上只剩這一隻手抓著時拿不起來
  if (s.phase === 'climb' && isHand(limb) && s.contacts[limb].kind === 'hold' && handsOnHolds(s).length === 1) return false;
  return true;
}

export function beginDrag(s: State, limb: Limb, p: Vec): boolean {
  if (!canPick(s, limb)) return false;
  s.drag = { limb, from: s.contacts[limb], target: p };
  return true;
}

export function dragTo(s: State, p: Vec): void {
  if (s.drag) s.drag.target = p;
}

export function endDrag(s: State): void {
  const d = s.drag;
  if (!d) return;
  const { limb, from, target } = d;
  const h = nearestHold(s, limb, target);
  let next: Contact = from;
  if (h && canReach(s, limb, { x: h.x + limbSide(limb) * 0.03, y: h.y })) {
    next = { kind: 'hold', id: h.id };
  } else if (isHand(limb) && s.phase === 'climb' && dist(target, shakeZone(s, limb)) <= SHAKE_R) {
    next = { kind: 'free' }; // 放手甩手
  } else if (!isHand(limb) && s.phase === 'pre' && target.y < 0.25) {
    const x = Math.max(0.2, Math.min(s.wall.width - 0.2, target.x));
    if (canReach(s, limb, { x, y: 0 })) next = { kind: 'ground', x };
  } else if (canPressWall(s, limb, target)) {
    next = { kind: 'wall', x: target.x, y: target.y }; // 貼在牆面上：踢牆、撐牆、flag
  }
  s.drag = null;
  const moved = next.kind !== from.kind || next.kind === 'wall' || (next.kind === 'hold' && from.kind === 'hold' && next.id !== from.id);
  s.contacts[limb] = next;
  if (moved && (next.kind === 'hold' || next.kind === 'wall')) {
    s.moves++;
    if (s.phase === 'climb') s.stamina = Math.max(0, s.stamina - STAMINA_PER_MOVE);
  }
  // 雙手雙腳都在起攀點上 → 起攀
  if (s.phase === 'pre' && LIMBS.every(l => { const c = s.contacts[l]; return c.kind === 'hold' && holdOf(s, c.id).start; })) {
    s.phase = 'climb';
    s.attempts++;
    s.time = 0;
  }
}

/** 手動模式：把身體拖到某個位置（會被抓著的手腳拉住） */
export function moveBody(s: State, p: Vec): void {
  if (s.mode !== 'manual' || (s.phase !== 'pre' && s.phase !== 'climb')) return;
  s.pelvis = project(p, attached(s)).p;
}

export function setMode(s: State, m: Mode): void {
  s.mode = m;
}

/** 每隻手承受的體重比例 */
function handLoads(s: State, pts: Points): { lh: number; rh: number } {
  const out = { lh: 0, rh: 0 };
  const hs = (['lh', 'rh'] as const).filter(l => pts[l] && s.contacts[l].kind === 'hold');
  if (!hs.length) return out;
  const fs = (['lf', 'rf'] as const).filter(l => pts[l]);
  const n = fs.reduce((a, l) => a + (s.contacts[l].kind === 'wall' ? WALL_FOOT : 1), 0), lo0 = Math.floor(n), hi0 = Math.min(2, lo0 + 1);
  let share = SHARE_BY_FEET[lo0] + (SHARE_BY_FEET[hi0] - SHARE_BY_FEET[lo0]) * (n - lo0);
  if (fs.length) {
    const xs = fs.map(l => pts[l]!.x);
    const lo = Math.min(...xs) - 0.15, hi = Math.max(...xs) + 0.15;
    const off = Math.max(0, lo - s.pelvis.x, s.pelvis.x - hi);
    share = Math.min(1, share + off * 0.8);
  }
  const w = hs.map(l => 1 / (Math.abs(pts[l]!.x - s.pelvis.x) + 0.15));
  const sum = w.reduce((a, b) => a + b, 0);
  hs.forEach((l, i) => { out[l] = (share * w[i]) / sum; });
  return out;
}

const GRAVITY = 9.8;
const LAND_Y = 0.78;         // 骨盆降到這個高度時腳碰到地墊
const CROUCH_Y = 0.5;        // 屈膝緩衝時骨盆的高度
const LIE_Y = 0.08;          // 躺平時骨盆離地墊的高度
export const CROUCH_T = 0.15; // 著地後屈膝緩衝多久才開始倒
export const TOPPLE_T = 0.4;  // 倒下到躺平花多久
export const RESULT_DELAY = 0.8; // 躺平後多久出現結束畫面

function fall(s: State, reason: string): void {
  s.phase = 'falling';
  s.fallReason = reason;
  s.drag = null;
  for (const l of LIMBS) s.contacts[l] = { kind: 'free' };
  s.fallT = 0; s.fallVy = 0; s.landT = -1;
  s.fallDir = s.pelvis.x < s.wall.width / 2 ? 1 : -1; // 往牆面比較寬的那一側倒
}

/** 在牆上主動放手（按「重來」）：直接墜落 */
export function bail(s: State): void {
  if (s.phase === 'climb') fall(s, '放手跳下來');
}

/** 倒下的進度：0 = 還站著（或還在空中），1 = 躺平 */
export function lieK(s: State): number {
  if ((s.phase !== 'falling' && s.phase !== 'fall') || s.landT < CROUCH_T) return 0;
  const k = Math.min(1, (s.landT - CROUCH_T) / TOPPLE_T);
  return k * k * (3 - 2 * k);
}

/** 掉落動畫：自由落體 → 雙腳著地屈膝 → 倒下躺平（SPEC 13.5） */
function stepFall(s: State, dt: number): void {
  s.fallT += dt;
  if (s.landT < 0) {
    s.fallVy -= GRAVITY * dt;
    s.pelvis.y += s.fallVy * dt;
    if (s.pelvis.y <= LAND_Y) { s.pelvis.y = LAND_Y; s.landT = 0; s.landX = s.pelvis.x; }
    return;
  }
  s.landT += dt;
  const k = lieK(s), crouch = LAND_Y + (CROUCH_Y - LAND_Y) * Math.min(1, s.landT / CROUCH_T);
  s.pelvis = { x: s.landX + s.fallDir * 0.3 * k, y: crouch * (1 - k) + LIE_Y * k };
  if (s.landT >= CROUCH_T + TOPPLE_T + RESULT_DELAY) s.phase = 'fall';
}

/** 掉落時身體的傾斜：空中微微晃，落地後倒向一側直到躺平 */
export function tiltOf(s: State): number | undefined {
  if (s.phase !== 'falling' && s.phase !== 'fall') return undefined;
  return s.landT < 0 ? Math.sin(s.fallT * 9) * 0.18 : s.fallDir * lieK(s) * (Math.PI / 2);
}

/** 目前的關節位置（掉落時用掉落的姿勢） */
export function bodyJoints(s: State): ReturnType<typeof jointsOf> {
  const tilt = tiltOf(s);
  return jointsOf(s.pelvis, attached(s), tilt, tilt === undefined ? 1 : Math.abs(Math.cos(tilt)));
}

export function step(s: State, dt: number): void {
  if (s.phase === 'falling') return stepFall(s, dt);
  if (s.phase === 'fall') return;
  // 身體位置
  const pts = attached(s);
  if (s.mode === 'auto') {
    const withDrag: Points = { ...pts };
    if (s.drag && canReach(s, s.drag.limb, s.drag.target)) withDrag[s.drag.limb] = s.drag.target;
    const target = autoPelvis(withDrag).p;
    const k = Math.min(1, dt * 10);
    s.pelvis = project({ x: s.pelvis.x + (target.x - s.pelvis.x) * k, y: s.pelvis.y + (target.y - s.pelvis.y) * k }, pts).p;
  } else {
    s.pelvis = project(s.pelvis, pts).p;
  }
  if (s.phase !== 'climb') { s.load = { lh: 0, rh: 0 }; return; }

  s.time += dt;
  s.stamina = Math.max(0, s.stamina - STAMINA_PER_SEC * dt);
  const fatigue = 1 + (1 - s.stamina / 100) * 0.8;
  const recover = PUMP_RECOVER * (0.4 + 0.6 * (s.stamina / 100));
  const loads = handLoads(s, pts);
  s.load = loads;
  const joints = jointsOf(s.pelvis, pts);
  for (const l of ['lh', 'rh'] as const) {
    const c = s.contacts[l];
    let rate: number;
    if (s.drag && s.drag.limb === l) rate = -DRAG_RECOVER;
    else if (c.kind === 'wall') rate = -WALL_HAND_RECOVER;
    else if (c.kind !== 'hold') rate = -SHAKE_RECOVER;
    else {
      const ext = Math.min(1, dist(joints[l], pts[l]!) / ARM);
      const bend = 1 + 1.8 * Math.max(0, 0.92 - ext);
      rate = PUMP_K * loads[l] * HOLD_DIFF[holdOf(s, c.id).type] * bend * fatigue - recover;
    }
    s.pump[l] = Math.max(0, Math.min(100, s.pump[l] + rate * dt));
    if (s.pump[l] >= 100 && c.kind === 'hold' && !(s.drag && s.drag.limb === l)) s.contacts[l] = { kind: 'free' }; // pump 爆了，脫手
  }
  if (s.stamina <= 0) return fall(s, '體力耗盡');
  if ((['lh', 'rh'] as Limb[]).every(l => s.contacts[l].kind !== 'hold')) return fall(s, '前臂 pump 爆了，脫手');

  // 完攀：雙手都在 Top 點上穩住
  const onTop = (['lh', 'rh'] as Limb[]).every(l => { const c = s.contacts[l]; return c.kind === 'hold' && !!holdOf(s, c.id).top && !(s.drag && s.drag.limb === l); });
  s.topTimer = onTop ? s.topTimer + dt : 0;
  if (s.topTimer >= TOP_HOLD_SECONDS) s.phase = 'top';
}

/** 肢體末端現在畫在哪裡（空著的手垂在身體旁邊；甩手時會晃） */
export function limbEnd(s: State, limb: Limb, t = 0): Vec {
  if (s.drag && s.drag.limb === limb) return s.drag.target;
  const p = contactPos(s, limb, s.contacts[limb]);
  if (p) return p;
  const J = bodyJoints(s), j = J[limb];
  if (s.phase === 'falling' || s.phase === 'fall') {
    const sd = limbSide(limb), k = lieK(s), dir = s.fallDir;
    const mix = (a: Vec, b: Vec): Vec => ({ x: a.x + (b.x - a.x) * k, y: a.y + (b.y - a.y) * k });
    if (!isHand(limb)) {
      // 腳：空中垂著 → 著地踩在地墊上 → 躺平時一腳伸直、一腳屈膝
      const stand = s.landT < 0 ? { x: j.x + sd * 0.12, y: Math.max(0, j.y - 0.74) } : { x: s.landX + sd * 0.24, y: 0 };
      const bent = limb === (dir > 0 ? 'lf' : 'rf');
      return mix(stand, { x: s.pelvis.x - dir * (bent ? 0.5 : 0.84), y: 0.03 });
    }
    // 手：空中往上甩 → 著地放下 → 躺平時一手甩過頭、一手擱在肚子上
    const up = s.landT < 0 ? 1 : Math.max(0, 1 - s.landT * 5);
    const wob = s.landT < 0 ? Math.sin(t * 26 + sd) * 0.06 : 0;
    const stand = { x: j.x + sd * (0.22 + 0.1 * up) + wob, y: j.y + 0.45 * up - 0.5 * (1 - up) };
    const over = limb === (dir > 0 ? 'rh' : 'lh');
    return mix(stand, over ? { x: J.neck.x + dir * 0.55, y: 0.04 } : { x: J.neck.x - dir * 0.3, y: 0.2 });
  }
  const wob = s.phase === 'climb' && isHand(limb) ? Math.sin(t * 22) * 0.035 : 0;
  return { x: j.x + limbSide(limb) * 0.1 + wob, y: j.y - (isHand(limb) ? 0.6 : 0.8) };
}
