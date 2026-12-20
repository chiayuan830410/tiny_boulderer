// 視角與透視（SPEC 第 20、21 節）：把牆面上的立體位置換成畫面上的位置。只影響畫法，不影響物理
import { Vec, Wall } from '../core/types.js';

export const EYE_DIST = 11.2; // 眼睛離牆的中線多遠（公尺）。越小透視越強
export const EYE_H = 1.5;     // 眼睛的高度
export const WALL_THICK = 0.25;
export const MAX_YAW = (55 * Math.PI) / 180; // 還能操作的最大視角

/** 牆上高度 y 的地方，從正後面看放大幾倍 */
export function zoomAt(wall: Wall, y: number): number {
  return EYE_DIST / (EYE_DIST - y * Math.sin((wall.angle * Math.PI) / 180));
}
/** 世界座標（右、上、朝外）→ 畫面位置。yaw 是視角繞牆中線轉的角度（弧度）：0 從正後面，正的往右邊繞 */
export function projectWorld(wall: Wall, X: number, H: number, D: number, yaw: number): Vec {
  const c = Math.cos(yaw), s = Math.sin(yaw), Xr = X * c - D * s, Dr = X * s + D * c, k = EYE_DIST / (EYE_DIST - Dr);
  return { x: wall.width / 2 + Xr * k, y: EYE_H + (H - EYE_H) * k };
}
/** 牆面座標（x 左右、y 沿牆面往上、z 離牆面多遠）→ 畫面位置（公尺；視角 0、垂直牆時跟牆面座標一樣） */
export function project(wall: Wall, p: Vec, z = 0, yaw = 0): Vec {
  if (wall.angle === 0 && yaw === 0 && z === 0) return p;
  const a = (wall.angle * Math.PI) / 180, c = Math.cos(a), s = Math.sin(a);
  return projectWorld(wall, p.x - wall.width / 2, p.y * c - z * s, p.y * s + z * c, yaw);
}
/** 畫面位置 → 牆面上的位置（z = 0）。手指點的地方要反算回來；有視角時用逐步逼近 */
export function unproject(wall: Wall, q: Vec, yaw = 0): Vec {
  if (wall.angle === 0 && yaw === 0) return q;
  const a = (wall.angle * Math.PI) / 180, ca = Math.cos(a), sa = Math.sin(a), cy = Math.cos(yaw), sy = Math.sin(yaw), cx = wall.width / 2;
  let k = 1, X = 0, y = 0;
  for (let i = 0; i < 24; i++) {
    y = (EYE_H + (q.y - EYE_H) / k) / ca;
    const D = y * sa;
    X = ((q.x - cx) / k + D * sy) / cy;
    k = EYE_DIST / (EYE_DIST - (X * sy + D * cy));
  }
  return { x: cx + X, y };
}
/** 整面牆在畫面上佔的範圍 */
export function flatBounds(wall: Wall, yaw = 0): { x0: number; x1: number; y0: number; top: number } {
  let x0 = Infinity, x1 = -Infinity, y0 = Infinity, top = -Infinity;
  for (const x of [0, wall.width]) for (const y of [0, wall.height]) for (const z of [0, -WALL_THICK]) {
    const f = project(wall, { x, y }, z, yaw);
    x0 = Math.min(x0, f.x); x1 = Math.max(x1, f.x); y0 = Math.min(y0, f.y); top = Math.max(top, f.y);
  }
  return { x0, x1, y0, top };
}
