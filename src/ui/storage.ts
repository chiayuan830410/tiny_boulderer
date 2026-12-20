// 存在瀏覽器裡的進度（SPEC 16.2、16.4）。換裝置或清除瀏覽資料會不見
export interface Best { a: number; t: number } // 第幾次完攀、用時（秒）
export interface Save {
  best: Record<string, Best>;   // 每條線的最佳成績
  tries: Record<string, number>; // 每條線目前累計的嘗試次數（完攀後歸零）
  unlocked: number;              // 已解鎖到第幾關（0 起算）
  sound: boolean;
  gen?: number;                  // 成績是哪一版路線的（生成器版本）
}
/** V0～V2 的 9 關一開始就開放（SPEC 16.2） */
export const FREE_LEVELS = 9;
const KEY = 'tiny_boulderer_v1';
const blank = (): Save => ({ best: {}, tries: {}, unlocked: 0, sound: true });

export function load(gen: number): Save {
  let s = blank();
  try { const raw = localStorage.getItem(KEY); if (raw) s = { ...blank(), ...JSON.parse(raw) }; } catch { /* 讀不到就當新玩家 */ }
  if (s.gen !== gen) { s.best = {}; s.tries = {}; s.gen = gen; } // 路線換了一批：舊成績不算數，解鎖進度留著
  return s;
}
export function store(s: Save): void {
  try { localStorage.setItem(KEY, JSON.stringify(s)); } catch { /* 存不了就算了，還是可以玩 */ }
}
/** 嘗試次數少的優先，一樣的話比時間 */
export const better = (x: Best, y: Best): boolean => x.a < y.a || (x.a === y.a && x.t < y.t);
