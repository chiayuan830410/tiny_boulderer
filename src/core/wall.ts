// 牆和岩點。目前只有一面手工擺的測試牆（SPEC 13.7）；之後由 gen/ 的生成器產生
import { Hold, HoldType, Wall } from './types.js';

export const HOLD_NAME: Record<HoldType, string> = { jug: '大把手點', edge: '平邊', crimp: '小邊', sloper: '斜面點', pinch: '捏點', pocket: '洞點', foot: '腳點' };

export const ANGLES = [-10, 0, 20, 35]; // 測試牆可以切換的角度

export function testWall(angle = 0): Wall {
  const hand: [number, number, HoldType, ('start' | 'top' | 'side')?][] = [
    [1.7, 1.85, 'jug', 'start'],
    [2.2, 1.9, 'edge', 'start'],
    [2.5, 2.35, 'edge', 'side'], // 側拉點：可抓的面朝右
    [1.85, 2.7, 'crimp'],
    [2.45, 3.05, 'sloper'],
    [1.75, 3.3, 'jug'],
    [2.25, 3.7, 'pinch'],
    [1.75, 3.9, 'crimp'],
    [2.05, 4.2, 'jug', 'top'],
  ];
  const foot: [number, number, ('start')?][] = [
    [1.6, 0.4, 'start'],
    [2.3, 0.45, 'start'],
    [1.45, 0.95],
    [2.5, 1.0],
    [1.9, 1.45],
    [2.65, 1.6],
    [1.4, 1.95],
    [2.1, 2.2],
    [2.6, 2.6],
    [1.45, 2.75],
  ];
  const holds: Hold[] = [];
  for (const [x, y, type, tag] of hand) holds.push({ id: holds.length, x, y, type, start: tag === 'start', top: tag === 'top', dir: tag === 'side' ? 90 : 0 });
  for (const [x, y, tag] of foot) holds.push({ id: holds.length, x, y, type: 'foot', start: tag === 'start' });
  return { width: 4, height: 4.5, angle, holds };
}
