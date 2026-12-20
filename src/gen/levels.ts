// 21 關的路線（SPEC 16.2）。由 tools/make-levels.mjs 事先挑好：每關都用求解器驗證爬得完，級數是算出來的
// 順序：V0 的 slab、垂直、外傾 20°，接著 V1 的三關……
export interface Level { angle: number; grade: number; p: number; seed: number }
export const LEVELS: Level[] = [
  { angle: -10, grade: 0, p: 3, seed: 1000 }, // 目標 V0，求解器模擬 pump 最高 5、17 個動作
  { angle: 0, grade: 0, p: -1, seed: 1030 }, // 目標 V0，求解器模擬 pump 最高 6、22 個動作
  { angle: 20, grade: 1, p: -4, seed: 40685 }, // 目標 V0，求解器模擬 pump 最高 14、20 個動作
  { angle: -10, grade: 1, p: 4.5, seed: 1100 }, // 目標 V1，求解器模擬 pump 最高 13、14 個動作
  { angle: 0, grade: 1, p: 0.5, seed: 1130 }, // 目標 V1，求解器模擬 pump 最高 8、21 個動作
  { angle: 20, grade: 1, p: -4, seed: 64542 }, // 目標 V1，求解器模擬 pump 最高 14、17 個動作
  { angle: -10, grade: 2, p: 6.5, seed: 17038 }, // 目標 V2，求解器模擬 pump 最高 21、12 個動作
  { angle: 0, grade: 2, p: 1.5, seed: 40825 }, // 目標 V2，求解器模擬 pump 最高 21、18 個動作
  { angle: 20, grade: 2, p: -1, seed: 1290 }, // 目標 V2，求解器模擬 pump 最高 26、19 個動作
  { angle: -10, grade: 3, p: 10, seed: 17138 }, // 目標 V3，求解器模擬 pump 最高 28、11 個動作
  { angle: 0, grade: 3, p: 5, seed: 9249 }, // 目標 V3，求解器模擬 pump 最高 37、14 個動作
  { angle: 20, grade: 3, p: -3, seed: 64742 }, // 目標 V3，求解器模擬 pump 最高 26、22 個動作
  { angle: -10, grade: 4, p: 16, seed: 25157 }, // 目標 V4，求解器模擬 pump 最高 41、7 個動作
  { angle: 0, grade: 4, p: 5.5, seed: 25187 }, // 目標 V4，求解器模擬 pump 最高 40、13 個動作
  { angle: 20, grade: 4, p: 2.5, seed: 1490 }, // 目標 V4，求解器模擬 pump 最高 44、16 個動作
  { angle: -10, grade: 5, p: 16, seed: 99035 }, // 目標 V5，求解器模擬 pump 最高 63、8 個動作
  { angle: 0, grade: 5, p: 7.5, seed: 1530 }, // 目標 V5，求解器模擬 pump 最高 62、9 個動作
  { angle: 20, grade: 5, p: 2, seed: 17428 }, // 目標 V5，求解器模擬 pump 最高 64、12 個動作
  { angle: -10, grade: 6, p: 13, seed: 101642 }, // 目標 V6，求解器模擬 pump 最高 87、13 個動作
  { angle: 0, grade: 6, p: 8, seed: 9549 }, // 目標 V6，求解器模擬 pump 最高 74、8 個動作
  { angle: 20, grade: 6, p: 3.5, seed: 17528 }, // 目標 V6，求解器模擬 pump 最高 74、13 個動作
];
