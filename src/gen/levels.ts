// 21 關的路線（SPEC 16.2）。由 tools/make-levels.mjs 事先挑好：每關都用求解器驗證爬得完，級數是算出來的
// 順序：V0 的 slab、垂直、外傾 20°，接著 V1 的三關……
export interface Level { angle: number; grade: number; p: number; seed: number }
export const LEVELS: Level[] = [
  { angle: -10, grade: 0, p: -4, seed: 32676 }, // 目標 V0，求解器模擬最累的肌群 12、21 個動作
  { angle: 0, grade: 0, p: -4, seed: 16868 }, // 目標 V0，求解器模擬最累的肌群 14、25 個動作
  { angle: 20, grade: 1, p: -4, seed: 124889 }, // 目標 V0，求解器模擬最累的肌群 22、18 個動作
  { angle: -10, grade: 1, p: -4, seed: 72371 }, // 目標 V1，求解器模擬最累的肌群 22、25 個動作
  { angle: 0, grade: 1, p: -2.5, seed: 9049 }, // 目標 V1，求解器模擬最累的肌群 15、26 個動作
  { angle: 20, grade: 2, p: -4, seed: 9109 }, // 目標 V1，求解器模擬最累的肌群 30、17 個動作
  { angle: -10, grade: 2, p: 5.5, seed: 9119 }, // 目標 V2，求解器模擬最累的肌群 24、18 個動作
  { angle: 0, grade: 2, p: -4, seed: 32906 }, // 目標 V2，求解器模擬最累的肌群 30、21 個動作
  { angle: 20, grade: 2, p: -4, seed: 48804 }, // 目標 V2，求解器模擬最累的肌群 30、19 個動作
  { angle: -10, grade: 3, p: 10, seed: 67159 }, // 目標 V3，求解器模擬最累的肌群 32、13 個動作
  { angle: 0, grade: 3, p: -2, seed: 67189 }, // 目標 V3，求解器模擬最累的肌群 41、24 個動作
  { angle: 20, grade: 3, p: -4, seed: 56823 }, // 目標 V3，求解器模擬最累的肌群 39、20 個動作
  { angle: -10, grade: 4, p: 8, seed: 106854 }, // 目標 V4，求解器模擬最累的肌群 48、13 個動作
  { angle: 0, grade: 4, p: 0.5, seed: 17268 }, // 目標 V4，求解器模擬最累的肌群 51、19 個動作
  { angle: 20, grade: 4, p: 3.5, seed: 9409 }, // 目標 V4，求解器模擬最累的肌群 45、15 個動作
  { angle: -10, grade: 5, p: 16, seed: 109461 }, // 目標 V5，求解器模擬最累的肌群 61、13 個動作
  { angle: 0, grade: 5, p: 3.5, seed: 33206 }, // 目標 V5，求解器模擬最累的肌群 54、18 個動作
  { angle: 20, grade: 5, p: 4, seed: 1590 }, // 目標 V5，求解器模擬最累的肌群 58、16 個動作
  { angle: -10, grade: 6, p: 16, seed: 25357 }, // 目標 V6，求解器模擬最累的肌群 70、15 個動作
  { angle: 0, grade: 6, p: 6, seed: 72901 }, // 目標 V6，求解器模擬最累的肌群 67、15 個動作
  { angle: 20, grade: 6, p: 3.5, seed: 33366 }, // 目標 V6，求解器模擬最累的肌群 76、18 個動作
];
