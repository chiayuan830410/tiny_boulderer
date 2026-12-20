// 牆面透視（SPEC 第 20 節）：傾斜的牆上半部離眼睛比較近或比較遠，所以方格是梯形。只影響畫法，不影響物理
import { Vec, Wall } from '../core/types.js';

export const EYE_DIST = 11.2; // 眼睛在牆前多遠（公尺）。越小透視越強
export const EYE_H = 1.5;     // 眼睛的高度

/** 牆上高度 y 的地方看起來放大幾倍 */
export function zoomAt(wall: Wall, y: number): number {
  const s = Math.sin((wall.angle * Math.PI) / 180);
  return EYE_DIST / (EYE_DIST - y * s);
}
/** 牆面上的位置 → 畫面上的位置（都用公尺，畫面的原點在牆底左邊） */
export function project(wall: Wall, p: Vec): Vec {
  if (wall.angle === 0) return p;
  const k = zoomAt(wall, p.y), c = Math.cos((wall.angle * Math.PI) / 180), cx = wall.width / 2;
  return { x: cx + (p.x - cx) * k, y: EYE_H + (p.y * c - EYE_H) * k };
}
/** 畫面上的位置 → 牆面上的位置（手指點的地方要反算回來） */
export function unproject(wall: Wall, q: Vec): Vec {
  if (wall.angle === 0) return q;
  const a = (wall.angle * Math.PI) / 180, s = Math.sin(a), c = Math.cos(a), cx = wall.width / 2;
  const y = (q.y * EYE_DIST) / (c * EYE_DIST + (q.y - EYE_H) * s);
  return { x: cx + (q.x - cx) / zoomAt(wall, y), y };
}
/** 整面牆在畫面上佔的範圍 */
export function flatBounds(wall: Wall): { x0: number; x1: number; top: number } {
  const k = Math.max(1, zoomAt(wall, wall.height)), cx = wall.width / 2;
  return { x0: cx - (wall.width / 2) * k, x1: cx + (wall.width / 2) * k, top: project(wall, { x: cx, y: wall.height }).y };
}
