// 21 關的路線（SPEC 16.2）。由 tools/make-levels.mjs 事先挑好：每關都用求解器驗證爬得完，級數是算出來的
// 順序：V0 的 slab、垂直、外傾 20°，接著 V1 的三關……
export interface Level { angle: number; grade: number; p: number; seed: number }
export const LEVELS: Level[] = [
  { angle: -10, grade: 0, p: 2, seed: 8919 }, // 目標 V0，求解器模擬 pump 最高 6、17 個動作
  { angle: 0, grade: 0, p: -1, seed: 1030 }, // 目標 V0，求解器模擬 pump 最高 3、20 個動作
  { angle: 20, grade: 1, p: -4, seed: 1090 }, // 目標 V0，求解器模擬 pump 最高 16、24 個動作
  { angle: -10, grade: 1, p: 4.5, seed: 1100 }, // 目標 V1，求解器模擬 pump 最高 10、14 個動作
  { angle: 0, grade: 1, p: 0.5, seed: 16968 }, // 目標 V1，求解器模擬 pump 最高 13、16 個動作
  { angle: 20, grade: 1, p: -3, seed: 1190 }, // 目標 V1，求解器模擬 pump 最高 11、15 個動作
  { angle: -10, grade: 2, p: 6.5, seed: 1200 }, // 目標 V2，求解器模擬 pump 最高 20、13 個動作
  { angle: 0, grade: 2, p: -0.5, seed: 24987 }, // 目標 V2，求解器模擬 pump 最高 21、23 個動作
  { angle: 20, grade: 2, p: -1, seed: 1290 }, // 目標 V2，求解器模擬 pump 最高 19、23 個動作
  { angle: -10, grade: 3, p: 13.5, seed: 17138 }, // 目標 V3，求解器模擬 pump 最高 32、12 個動作
  { angle: 0, grade: 3, p: 5.5, seed: 17168 }, // 目標 V3，求解器模擬 pump 最高 36、13 個動作
  { angle: 20, grade: 3, p: -4, seed: 40985 }, // 目標 V3，求解器模擬 pump 最高 29、17 個動作
  { angle: -10, grade: 4, p: 13, seed: 7003 }, // 目標 V4，求解器模擬 pump 最高 40、12 個動作
  { angle: 0, grade: 4, p: 16, seed: 48944 }, // 目標 V4，求解器模擬 pump 最高 52、14 個動作
  { angle: 20, grade: 4, p: 2.5, seed: 1490 }, // 目標 V4，求解器模擬 pump 最高 38、14 個動作
  { angle: -10, grade: 5, p: 16, seed: 7008 }, // 目標 V5，求解器模擬 pump 最高 66、12 個動作
  { angle: 0, grade: 5, p: 10.5, seed: 9449 }, // 目標 V5，求解器模擬 pump 最高 61、12 個動作
  { angle: 20, grade: 5, p: 4, seed: 1590 }, // 目標 V5，求解器模擬 pump 最高 61、12 個動作
  { angle: -10, grade: 6, p: 13, seed: 7078 }, // 目標 V6，求解器模擬 pump 最高 69、12 個動作
  { angle: 0, grade: 6, p: 9, seed: 51651 }, // 目標 V6，求解器模擬 pump 最高 83、10 個動作
  { angle: 20, grade: 6, p: 6.5, seed: 57123 }, // 目標 V6，求解器模擬 pump 最高 72、16 個動作
];
