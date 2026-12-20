// 「現在爬的是哪一條線」：關卡、自由模式、練習牆、特別關；以及分享連結的編碼（SPEC 16.5）
import { Wall } from '../core/types.js';
import { testWall } from '../core/wall.js';
import { tower101 } from '../core/tower.js';
import { GEN_VERSION, RouteSpec, generate } from '../gen/generator.js';
import { LEVELS } from '../gen/levels.js';
import { Best } from './storage.js';

export type Route =
  | { kind: 'level'; idx: number }
  | { kind: 'free'; spec: RouteSpec; grade: number }
  | { kind: 'practice'; angle: number }
  | { kind: 'tower' };

export const angleName = (a: number): string => (a < 0 ? `slab ${a}°` : a === 0 ? '垂直' : `外傾 ${a}°`);

export function wallOf(r: Route): Wall {
  if (r.kind === 'level') { const l = LEVELS[r.idx]; return generate({ angle: l.angle, p: l.p, seed: l.seed }); }
  if (r.kind === 'free') return generate(r.spec);
  if (r.kind === 'tower') return tower101();
  return testWall(r.angle);
}
export function labelOf(r: Route): string {
  if (r.kind === 'level') { const l = LEVELS[r.idx]; return `第 ${r.idx + 1} 關　V${l.grade} ${angleName(l.angle)}`; }
  if (r.kind === 'free') return `自由　V${r.grade} ${angleName(r.spec.angle)}　種子 ${r.spec.seed}`;
  if (r.kind === 'tower') return '特別關　台北 101';
  return `練習牆　${angleName(r.angle)}`;
}
/** 每條線的代號：存檔和分享連結都用它 */
export function keyOf(r: Route): string {
  if (r.kind === 'level') return `L${r.idx}`;
  if (r.kind === 'free') return `F${GEN_VERSION}_${r.spec.angle}_${Math.round(r.spec.p * 2)}_${r.spec.seed}_${r.grade}`;
  if (r.kind === 'tower') return 'T101';
  return `P${r.angle}`;
}
export function parseKey(k: string): Route | null {
  let m: RegExpMatchArray | null;
  if ((m = k.match(/^L(\d+)$/)) && +m[1] < LEVELS.length) return { kind: 'level', idx: +m[1] };
  if (k === 'T101') return { kind: 'tower' };
  if ((m = k.match(/^F(\d+)_(-?\d+)_(-?\d+)_(\d+)_(\d+)$/)) && +m[1] === GEN_VERSION) return { kind: 'free', spec: { angle: +m[2], p: +m[3] / 2, seed: +m[4] }, grade: +m[5] };
  return null;
}
export const shareable = (r: Route): boolean => r.kind !== 'practice';

/** 挑戰連結：帶上這條線，完攀的話再帶成績 */
export function shareUrl(r: Route, result: Best | null): string {
  const u = new URL(location.href);
  u.search = ''; u.hash = '';
  u.searchParams.set('r', keyOf(r));
  if (result) u.searchParams.set('s', `${result.a}x${Math.round(result.t * 10)}`);
  return u.toString();
}
export function readUrl(): { route: Route; challenge: Best | null } | null {
  const q = new URLSearchParams(location.search), r = q.get('r');
  const route = r ? parseKey(r) : null;
  if (!route) return null;
  const m = (q.get('s') ?? '').match(/^(\d+)x(\d+)$/);
  return { route, challenge: m ? { a: +m[1], t: +m[2] / 10 } : null };
}
