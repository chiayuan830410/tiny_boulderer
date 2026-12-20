// 難度換算與「湊到目標難度」的生成迴圈（SPEC 15.3）
import { Wall } from '../core/types.js';
import { RouteSpec, generate } from './generator.js';
import { Path, Trial, findPath, simulate } from './solver.js';

/** 「所有肌群裡最累的那個」最高值的門檻（SPEC 24.4）：低於第 k 個就是 Vk；超過最後一個或模擬會掉，就是超過 V6 */
export const GRADE_PEAKS = [14, 22, 31, 41, 53, 67, 85];
export const MAX_GRADE = 6;

export function gradeOf(t: Trial): number {
  if (!t.topped) return MAX_GRADE + 1;
  const g = GRADE_PEAKS.findIndex(v => t.peak < v);
  return g < 0 ? MAX_GRADE + 1 : g;
}

export interface Found { spec: RouteSpec; grade: number; wall: Wall; path: Path; trial: Trial; tries: number }

/** 第一次嘗試用的難度參數 */
export function guessP(angle: number, target: number): number {
  return 1.7 * target - 1 + (angle < 0 ? 4 : angle >= 30 ? -6 : angle >= 15 ? -3.5 : 0);
}

/**
 * 湊目標難度：生成 → 求解 → 模擬 → 換算級數；不對就調難度參數再來。
 * 寫成一步一步的產生器，瀏覽器可以每一步之間更新畫面。每一步回傳目前最接近的結果（還沒有就是 null）。
 */
export function* searchRoute(angle: number, target: number, baseSeed: number, maxTries = 8): Generator<Found | null, Found | null> {
  let p = guessP(angle, target), best: Found | null = null;
  for (let k = 0; k < maxTries; k++) {
    p = Math.max(-4, Math.min(16, Math.round(p * 2) / 2));
    const spec: RouteSpec = { angle, p, seed: (baseSeed + k * 7919) >>> 0 };
    const wall = generate(spec), path = findPath(wall);
    if (!path) { p -= 1; yield best; continue; }
    const trial = simulate(wall, path), grade = gradeOf(trial);
    const f: Found = { spec, grade, wall, path, trial, tries: k + 1 };
    if (!best || Math.abs(grade - target) < Math.abs(best.grade - target)) best = f;
    if (grade === target) return f;
    p += (target - grade) * (Math.abs(target - grade) > 1 ? 1.5 : 1);
    yield best;
  }
  return best;
}
