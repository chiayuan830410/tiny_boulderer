// 21 關的路線（SPEC 16.2）。由 tools/make-levels.mjs 事先挑好：每關都用求解器驗證爬得完，級數是算出來的
// 順序：V0 的 slab、垂直、外傾 20°，接著 V1 的三關……
export interface Level { angle: number; grade: number; p: number; seed: number }
export const LEVELS: Level[] = [
  { angle: -10, grade: 0, p: 3, seed: 1000 }, // 目標 V0，求解器模擬最累的肌群 12、19 個動作
  { angle: 0, grade: 0, p: -4, seed: 32706 }, // 目標 V0，求解器模擬最累的肌群 12、22 個動作
  { angle: 20, grade: 3, p: -4, seed: 48604 }, // 目標 V0，求解器模擬最累的肌群 41、23 個動作
  { angle: -10, grade: 1, p: 7.5, seed: 24857 }, // 目標 V1，求解器模擬最累的肌群 17、13 個動作
  { angle: 0, grade: 1, p: 0.5, seed: 1130 }, // 目標 V1，求解器模擬最累的肌群 20、21 個動作
  { angle: 20, grade: 3, p: -4, seed: 59130 }, // 目標 V1，求解器模擬最累的肌群 40、18 個動作
  { angle: -10, grade: 2, p: 4.5, seed: 117080 }, // 目標 V2，求解器模擬最累的肌群 27、18 個動作
  { angle: 0, grade: 2, p: 2.5, seed: 1230 }, // 目標 V2，求解器模擬最累的肌群 25、18 個動作
  { angle: 20, grade: 3, p: -4, seed: 17128 }, // 目標 V2，求解器模擬最累的肌群 36、21 個動作
  { angle: -10, grade: 3, p: 11, seed: 156775 }, // 目標 V3，求解器模擬最累的肌群 39、14 個動作
  { angle: 0, grade: 3, p: 1, seed: 114703 }, // 目標 V3，求解器模擬最累的肌群 34、18 個動作
  { angle: 20, grade: 3, p: -4, seed: 83087 }, // 目標 V3，求解器模擬最累的肌群 37、18 個動作
  { angle: -10, grade: 4, p: 14, seed: 148956 }, // 目標 V4，求解器模擬最累的肌群 45、13 個動作
  { angle: 0, grade: 4, p: 6, seed: 51451 }, // 目標 V4，求解器模擬最累的肌群 42、17 個動作
  { angle: 20, grade: 4, p: -4, seed: 33166 }, // 目標 V4，求解器模擬最累的肌群 51、22 個動作
  { angle: -10, grade: 4, p: 10.5, seed: 9419 }, // 目標 V5，求解器模擬最累的肌群 44、15 個動作
  { angle: 0, grade: 5, p: 12, seed: 125329 }, // 目標 V5，求解器模擬最累的肌群 58、12 個動作
  { angle: 20, grade: 5, p: 0, seed: 83287 }, // 目標 V5，求解器模擬最累的肌群 65、19 個動作
  { angle: -10, grade: 6, p: 14, seed: 149156 }, // 目標 V6，求解器模擬最累的肌群 69、14 個動作
  { angle: 0, grade: 6, p: 9, seed: 7009 }, // 目標 V6，求解器模擬最累的肌群 83、15 個動作
  { angle: 20, grade: 6, p: 2, seed: 7001 }, // 目標 V6，求解器模擬最累的肌群 70、15 個動作
];
