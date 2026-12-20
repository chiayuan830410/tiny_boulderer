// 路線生成器（SPEC 第 10、15 節，做法 A）：虛擬攀岩者左右手輪流往上出手，落點變成岩點，再補腳點
import { Hold, HoldType, Wall } from '../core/types.js';
import { Rng } from './rng.js';

export const GEN_VERSION = 2;
export const WALL_W = 4, WALL_H = 4.5;

/** 一條生成路線的身分：同樣的內容一定生成同一條線 */
export interface RouteSpec { angle: number; p: number; seed: number } // p = 難度參數（-4～16，越大越難）

const lerp = (a: number, b: number, t: number): number => a + (b - a) * t;
const clamp = (v: number, lo: number, hi: number): number => Math.max(lo, Math.min(hi, v));
const TYPES: HoldType[] = ['jug', 'edge', 'pocket', 'pinch', 'crimp', 'sloper'];
// 難度參數 0、3、6、9 時各岩點類型的比重，中間用內插
const WEIGHTS: [number, number[]][] = [
  [-2, [10, 1, 0, 0, 0, 0]],
  [0, [8, 3, 0, 0, 0, 0]],
  [3, [2, 4, 2, 2, 2, 2]],
  [6, [0.3, 2, 2, 2, 5, 2]],
  [10, [0, 0.5, 2, 2.5, 6, 3]],
];
function typeWeights(p: number, angle: number): number[] {
  let i = 0;
  while (i < WEIGHTS.length - 2 && p > WEIGHTS[i + 1][0]) i++;
  const [p0, w0] = WEIGHTS[i], [p1, w1] = WEIGHTS[i + 1], t = clamp((p - p0) / (p1 - p0), 0, 1);
  const w = w0.map((v, k) => lerp(v, w1[k], t));
  w[5] *= angle >= 30 ? 0 : angle >= 15 ? 0.3 : 1; // sloper：外傾少放
  return w;
}

export function generate(spec: RouteSpec): Wall {
  const { angle, p, seed } = spec, rng = new Rng(seed * 2654435761 + Math.round(p * 10) * 97 + (angle + 90) * 7919);
  const holds: Hold[] = [];
  const far = (x: number, y: number, d: number): boolean => holds.every(h => Math.hypot(h.x - x, h.y - y) >= d);
  const add = (x: number, y: number, type: HoldType, extra: Partial<Hold> = {}): Hold => {
    const h: Hold = { id: holds.length, x: Math.round(x * 100) / 100, y: Math.round(y * 100) / 100, type, ...extra };
    holds.push(h); return h;
  };
  const weights = typeWeights(p, angle);
  const stepLo = clamp(0.28 + 0.03 * p, 0.22, 0.55), stepHi = clamp(0.42 + 0.05 * p, 0.34, 0.8);
  const sideMax = clamp(0.25 + 0.05 * p, 0.2, 0.6);
  const footPerHold = clamp(2 - 0.12 * p, 1, 2.6); // 每顆手點下方至少一顆腳點：膝蓋和髖有活動度限制後，沒有腳點就真的踩不上去
  const sidepull = clamp(0.05 * (p - 1), 0, 0.35);

  // 1. 起攀點：兩手、兩腳
  let cx = rng.range(1.5, 2.5);
  const startType = (): HoldType => (p < 3 ? 'jug' : rng.pick<HoldType>(['jug', 'edge'], [1, p - 2]));
  const gap = rng.range(0.4, 0.55), sy = rng.range(1.8, 1.92);
  const hands: Hold[] = [add(cx - gap / 2, sy, startType(), { start: true }), add(cx + gap / 2, sy + rng.range(-0.05, 0.08), startType(), { start: true })];

  // 2. 左右手輪流往上出手
  const topY = rng.range(4.1, 4.2);
  let side = rng.chance(0.5) ? -1 : 1, y = Math.max(hands[0].y, hands[1].y);
  const steps: { x: number; y: number }[] = [];
  for (let guard = 0; guard < 20; guard++) {
    const dy = rng.range(stepLo, stepHi);
    if (y + dy > topY - stepLo * 0.6) break;
    y += dy;
    cx = clamp(cx + rng.range(-sideMax, sideMax), 0.8, WALL_W - 0.8);
    steps.push({ x: clamp(cx + side * rng.range(0.12, 0.3), 0.45, WALL_W - 0.45), y });
    side = -side;
  }
  // 4. 難點：中段挑一步，距離加大、岩點變差
  const crux = steps.length >= 3 ? 1 + Math.floor(rng.next() * (steps.length - 2)) : -1;
  steps.forEach((s, i) => {
    let type = rng.pick(TYPES, weights);
    if (i === crux) {
      for (let k = i; k < steps.length; k++) steps[k].y += 0.1;
      type = p < 2 ? 'edge' : rng.pick<HoldType>(['crimp', 'pinch', 'pocket', 'sloper'], [3, 2, 2, angle >= 15 ? 0 : 2]);
    }
    const yy = Math.min(s.y, topY - 0.28);
    if (!far(s.x, yy, 0.24)) return;
    // 5. 側拉點：可抓的面背向路線中心
    const canSide = type === 'edge' || type === 'crimp' || type === 'pocket';
    const dir = canSide && rng.chance(sidepull) ? (s.x >= cx ? 90 : -90) : 0;
    hands.push(add(s.x, yy, type, dir ? { dir } : {}));
  });
  const last = hands[hands.length - 1];
  hands.push(add(clamp(last.x + rng.range(-0.3, 0.3), 0.5, WALL_W - 0.5), topY, p < 4 ? 'jug' : 'edge', { top: true }));

  // 6. 腳點：兩顆起攀腳點，再在每顆手點下方補
  add(hands[0].x - rng.range(0, 0.12), rng.range(0.35, 0.5), 'foot', { start: true });
  add(hands[1].x + rng.range(0, 0.12), rng.range(0.35, 0.5), 'foot', { start: true });
  for (const h of hands) {
    let n = Math.floor(footPerHold) + (rng.chance(footPerHold % 1) ? 1 : 0);
    for (let tries = 0; n > 0 && tries < 12; tries++) {
      const fx = clamp(h.x + rng.range(-0.4, 0.4), 0.3, WALL_W - 0.3), fy = h.y - rng.range(0.95, 1.5);
      if (fy < 0.3 || !far(fx, fy, 0.2)) continue;
      add(fx, fy, 'foot'); n--;
    }
  }
  return { width: WALL_W, height: WALL_H, angle, holds, color: Math.abs(seed) % 7 };
}
