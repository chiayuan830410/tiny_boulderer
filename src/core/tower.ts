// 特別關：台北 101（SPEC 第 18 節）。致敬 Alex Honnold 2026 年 1 月 25 日徒手攀登台北 101
import { Hold, HoldType, Wall } from './types.js';

export const TOWER_REAL_HEIGHT = 508; // 真實高度（公尺），畫面上的高度用這個換算
const MODULES = 8;                    // 101 的塔身有八節斗形
const MODULE_H = 2.6;

export function tower101(): Wall {
  const holds: Hold[] = [], ledges: number[] = [];
  const add = (x: number, y: number, type: HoldType, extra: Partial<Hold> = {}): void => { holds.push({ id: holds.length, x: Math.round(x * 100) / 100, y: Math.round(y * 100) / 100, type, ...extra }); };
  const feet = (x: number, y: number, side: number): void => { add(x - side * 0.12, y - 1.15, 'foot'); add(x + side * 0.3, y - 1.45, 'foot'); };
  add(1.78, 1.85, 'jug', { start: true }); add(2.22, 1.9, 'jug', { start: true });
  add(1.72, 0.4, 'foot', { start: true }); add(2.28, 0.45, 'foot', { start: true });
  add(1.95, 0.85, 'foot'); add(2.1, 1.2, 'foot');
  // 八節塔身：越高岩點越差；每節頂端的平台是兩顆大把手點，可以休息
  const kinds: HoldType[][] = [
    ['jug', 'jug', 'jug', 'jug'], ['jug', 'jug', 'edge', 'jug'], ['jug', 'edge', 'jug', 'edge'], ['edge', 'jug', 'edge', 'jug'],
    ['edge', 'jug', 'edge', 'edge'], ['edge', 'pocket', 'jug', 'edge'], ['edge', 'edge', 'pocket', 'edge'], ['pocket', 'edge', 'pinch', 'edge'],
  ];
  let y = 1.9;
  for (let m = 0; m < MODULES; m++) {
    const cx = 2 + (m % 2 ? 0.18 : -0.18);
    kinds[m].forEach((type, k) => {
      y += 0.46;
      const side = k % 2 ? 1 : -1, x = cx + side * 0.2;
      add(x, y, type);
      feet(x, y, side);
    });
    y += 0.5;
    add(cx - 0.24, y, 'jug'); add(cx + 0.24, y + 0.02, 'jug');
    add(cx - 0.3, y - 1.1, 'foot'); add(cx + 0.3, y - 1.1, 'foot'); add(cx, y - 1.42, 'foot');
    add(cx - 0.14, y + 0.04, 'foot', { ledge: true }); add(cx + 0.14, y + 0.04, 'foot', { ledge: true }); // 平台：兩腳站上來可以放手休息
    ledges.push(y);
    y += MODULE_H - 4 * 0.46 - 0.5 - 0.26;
  }
  // 塔尖
  for (let k = 0; k < 3; k++) { y += 0.42; const side = k % 2 ? 1 : -1; add(2 + side * 0.15, y, 'jug'); feet(2 + side * 0.15, y, side); }
  y += 0.4;
  add(2, y, 'jug', { top: true });
  const height = Math.ceil((y + 0.45) * 2) / 2;
  return { width: 4, height, angle: 0, holds, color: 0, theme: '101', ledges, staminaScale: height / 4.5 };
}
