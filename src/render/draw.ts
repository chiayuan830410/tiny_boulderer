// 畫面：低解析度畫布 + 整數倍放大 = 像素風。全部用立體座標畫，可以從後面、側面或中間的角度看（SPEC 第 12、13.3、17、20、21 節）
import { Hold, HoldType, Limb, Vec, Wall, isHand } from '../core/types.js';
import { limbSide } from '../core/body.js';
import { WALL_THICK, flatBounds, project, projectWorld } from './persp.js';
import { CROUCH_T, GRACE, SHAKE_R, State, TOPPLE_T, bodyJoints, canReach, lieK, limbEnd, nearestHold, reachableHolds, shakeZone } from '../core/sim.js';

export const PPM = 48;        // 1 公尺 = 48 像素
export const GROUND_M = 0.25; // 畫面底下留多少給地墊（公尺）
export const HOLD_Z = 0.05;   // 岩點凸出牆面多少

/** 畫面顯示哪一塊（公尺，畫面座標）：x0、y0 是畫面左下角 */
export interface View { x0: number; y0: number; w: number; h: number }
export interface DrawOpts { bodyGrab?: boolean; showForces?: boolean; yaw?: number; overlay?: boolean }
type V3 = [number, number, number]; // 牆面座標：x 左右、y 沿牆面往上、z 離牆面多遠

const C = {
  wall: '#cdb892', wallDark: '#bda67d', seam: '#a8916a', nut: '#b39c74', wallSide: '#6f5d42',
  mat: '#2f4a6b', matTop: '#3d5f88', gym: '#232836', gymLine: '#2b3142',
  shirt: '#d9483b', shorts: '#2c3a55', skin: '#efc19a', hair: '#2b1d14', shoe: '#1c1c1c', chalk: '#ffffff',
};
// 岩點顏色：每條線一種（SPEC 第 17 節）。a 主色、b 暗面、c 亮面、k 外框
export const PALETTES: { name: string; a: string; b: string; c: string; k: string }[] = [
  { name: '黃', a: '#f2c230', b: '#c1901a', c: '#ffe27a', k: '#5b4310' },
  { name: '紅', a: '#e0503f', b: '#a8302a', c: '#ff8f7a', k: '#4f1512' },
  { name: '藍', a: '#3f8fe0', b: '#2a62a8', c: '#8fc6ff', k: '#12284f' },
  { name: '綠', a: '#4fbf5f', b: '#2f8a3f', c: '#9fe8a8', k: '#123f1a' },
  { name: '紫', a: '#9a5fd8', b: '#6a3aa0', c: '#cfa8ff', k: '#2a1248' },
  { name: '橘', a: '#f08a30', b: '#b85e18', c: '#ffc080', k: '#4f2608' },
  { name: '粉', a: '#f078b0', b: '#b84a80', c: '#ffb8d8', k: '#4f1232' },
];

const SPRITES: Record<HoldType, string[]> = {
  jug: ['.kkkkkkk.', 'kbbbbbbbk', 'kaaaaaaak', 'kacccaaak', '.kaaaaak.', '..kkkkk..'],
  edge: ['kkkkkkk', 'kcccaak', 'kaaaabk', '.kkkkk.'],
  crimp: ['kkkkkk', 'kcaabk', '.kkkk.'],
  sloper: ['..kkkkk..', '.kccaaak.', 'kccaaaaak', 'kcaaaaabk', 'kaaaaabbk', '.kaabbbk.', '..kkkkk..'],
  pinch: ['.kk.', 'kcak', 'kcak', 'kcak', 'kaak', 'kaak', 'kabk', 'kabk', '.kk.'],
  pocket: ['.kkkkk.', 'kccaaak', 'kakkkak', 'kakkkak', 'kaaaabk', 'kaabbbk', '.kkkkk.'],
  foot: ['.kk.', 'kcak', 'kabk', '.kk.'],
};

const FONT: Record<string, string[]> = {
  T: ['###', '.#.', '.#.', '.#.', '.#.'],
  O: ['###', '#.#', '#.#', '#.#', '###'],
  P: ['###', '#.#', '###', '#..', '#..'],
};

type G = CanvasRenderingContext2D;
const sub = (a: V3, b: V3): V3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const len = (a: V3): number => Math.hypot(a[0], a[1], a[2]);

/** 兩節骨頭的立體版：給關節和末端，算出手肘或膝蓋的位置。bend 是它想頂出去的方向 */
function ik3(J: V3, E: V3, a: number, b: number, bend: V3): V3 {
  const v = sub(E, J), d = len(v) || 1e-6, u: V3 = [v[0] / d, v[1] / d, v[2] / d];
  if (d >= a + b - 1e-4) { const k = (a / (a + b)) * d; return [J[0] + u[0] * k, J[1] + u[1] * k, J[2] + u[2] * k]; } // 伸到底了：畫成直的
  const along = (a * a - b * b + d * d) / (2 * d), h = Math.sqrt(Math.max(0, a * a - along * along));
  const dot = bend[0] * u[0] + bend[1] * u[1] + bend[2] * u[2];
  let n: V3 = [bend[0] - dot * u[0], bend[1] - dot * u[1], bend[2] - dot * u[2]];
  const nl = len(n);
  n = nl < 1e-6 ? [0, 0, 1] : [n[0] / nl, n[1] / nl, n[2] / nl];
  return [J[0] + u[0] * along + n[0] * h, J[1] + u[1] * along + n[1] * h, J[2] + u[2] * along + n[2] * h];
}

export class Renderer {
  private bg: HTMLCanvasElement | null = null;
  private bgWall: Wall | null = null;
  private bgYaw = 0;
  private zBody = 0.35;
  /** 最近一次畫的手腳末端和軀幹中間在畫面上的位置（公尺，畫面座標）——點選手腳時用 */
  ends: Record<Limb, Vec> = { lh: { x: 0, y: 0 }, rh: { x: 0, y: 0 }, lf: { x: 0, y: 0 }, rf: { x: 0, y: 0 } };
  torso: Vec = { x: 0, y: 0 };
  constructor(private ctx: CanvasRenderingContext2D) {}

  private rect(g: G, x: number, y: number, w: number, h: number, col: string): void { g.fillStyle = col; g.fillRect(x, y, w, h); }

  private line(g: G, x0: number, y0: number, x1: number, y1: number, w: number, col: string): void {
    g.fillStyle = col;
    const o = Math.floor(w / 2);
    const dx = Math.abs(x1 - x0), dy = -Math.abs(y1 - y0), sx = x0 < x1 ? 1 : -1, sy = y0 < y1 ? 1 : -1;
    let err = dx + dy;
    for (let n = 0; n < 4000; n++) {
      g.fillRect(x0 - o, y0 - o, w, w);
      if (x0 === x1 && y0 === y1) break;
      const e2 = 2 * err;
      if (e2 >= dy) { err += dy; x0 += sx; }
      if (e2 <= dx) { err += dx; y0 += sy; }
    }
  }

  private disc(g: G, cx: number, cy: number, r: number, col: string): void {
    g.fillStyle = col;
    for (let y = -r; y <= r; y++) { const half = Math.floor(Math.sqrt(r * r + r * 0.6 - y * y)); g.fillRect(cx - half, cy + y, half * 2 + 1, 1); }
  }

  /** 填滿一個凸多邊形（一列一列填，邊緣保持像素清楚） */
  private poly(g: G, pts: [number, number][], col: string): void {
    g.fillStyle = col;
    let y0 = Infinity, y1 = -Infinity;
    for (const p of pts) { y0 = Math.min(y0, p[1]); y1 = Math.max(y1, p[1]); }
    y0 = Math.max(-2000, Math.floor(y0)); y1 = Math.min(4000, Math.ceil(y1));
    for (let y = y0; y <= y1; y++) {
      let xl = Infinity, xr = -Infinity;
      for (let i = 0; i < pts.length; i++) {
        const a = pts[i], b = pts[(i + 1) % pts.length];
        if ((a[1] <= y && b[1] >= y) || (b[1] <= y && a[1] >= y)) {
          const x = a[1] === b[1] ? a[0] : a[0] + ((y - a[1]) / (b[1] - a[1])) * (b[0] - a[0]);
          xl = Math.min(xl, x, a[1] === b[1] ? b[0] : x); xr = Math.max(xr, x, a[1] === b[1] ? b[0] : x);
        }
      }
      if (xr >= xl) g.fillRect(Math.round(xl), y, Math.max(1, Math.round(xr) - Math.round(xl)), 1);
    }
  }

  private sprite(g: G, rows: string[], cx: number, cy: number, pal: Record<string, string>): void {
    const w = rows[0].length, h = rows.length, x0 = cx - Math.floor(w / 2), y0 = cy - Math.floor(h / 2);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const ch = rows[y][x];
      if (ch === '.') continue;
      g.fillStyle = pal[ch];
      g.fillRect(x0 + x, y0 + y, 1, 1);
    }
  }

  private text(g: G, str: string, x: number, y: number, col: string): void {
    g.fillStyle = col;
    for (const ch of str) { const f = FONT[ch]; if (f) for (let r = 0; r < 5; r++) for (let c = 0; c < 3; c++) if (f[r][c] === '#') g.fillRect(x + c, y + r, 1, 1); x += 4; }
  }

  /** 依岩點的受力方向把圖轉向：0 朝上、90 朝右、-90 朝左、180 朝下 */
  private rows(h: Hold): string[] {
    const src = SPRITES[h.type], d = (((Math.round((h.dir ?? 0) / 90) % 4) + 4) % 4), H = src.length, W = src[0].length;
    if (d === 0) return src;
    if (d === 2) return src.slice().reverse().map(r => r.split('').reverse().join(''));
    const out: string[] = [];
    for (let x = 0; x < W; x++) { let row = ''; for (let y = 0; y < H; y++) row += d === 1 ? src[H - 1 - y][x] : src[y][W - 1 - x]; out.push(row); }
    return out;
  }
  private box(h: Hold): { w: number; h: number } { const r = this.rows(h); return { w: r[0].length, h: r.length }; }

  /**
   * 整面牆的底圖（牆面 + 岩點）。換牆或視角變了才重畫。
   * 回傳的圖左上角在畫面座標 (x0, top)。
   */
  private wallImage(wall: Wall, yaw: number): { cv: HTMLCanvasElement; x0: number; top: number } {
    const fb = flatBounds(wall, yaw), pad = 0.3, x0 = fb.x0 - pad, top = fb.top + pad;
    if (this.bg && this.bgWall === wall && this.bgYaw === yaw) return { cv: this.bg, x0, top };
    const W = Math.ceil((fb.x1 - fb.x0 + pad * 2) * PPM), H = Math.ceil((fb.top - fb.y0 + pad * 2) * PPM);
    const cv = this.bg && this.bg.width === W && this.bg.height === H ? this.bg : document.createElement('canvas');
    cv.width = W; cv.height = H;
    const g = cv.getContext('2d')!;
    const P = (x: number, y: number, z = 0): [number, number] => { const f = project(wall, { x, y }, z, yaw); return [Math.round((f.x - x0) * PPM), Math.round((top - f.y) * PPM)]; };
    const a = wall.angle, Wd = wall.width, Ht = wall.height;
    // 木板牆：顏色隨角度變（slab 較亮、外傾較暗）
    const tone = a < 0 ? ['#d9c7a3', '#c9b48c', '#b39c74', '#bfa880'] : a === 0 ? [C.wall, C.wallDark, C.seam, C.nut] : a <= 20 ? ['#bda67f', '#ad966d', '#98825c', '#a38c64'] : ['#a8916b', '#98815b', '#836e4c', '#8e7854'];
    // 牆的厚度：轉到側面時看得到側邊
    const edgeX = yaw > 0.02 ? Wd : yaw < -0.02 ? 0 : -1;
    if (edgeX >= 0) this.poly(g, [P(edgeX, 0), P(edgeX, Ht), P(edgeX, Ht, -WALL_THICK), P(edgeX, 0, -WALL_THICK)], C.wallSide);
    this.poly(g, [P(0, 0), P(Wd, 0), P(Wd, Ht), P(0, Ht)], tone[0]);
    const panel = 1.25;
    for (let x = 0; x <= Wd + 1e-6; x += panel) { const [ax, ay] = P(x, 0), [bx, by] = P(x, Ht); this.line(g, ax, ay, bx, by, 1, tone[2]); }
    for (let y = Ht - panel; y > 0; y -= panel) { const [ax, ay] = P(0, y), [bx, by] = P(Wd, y); this.line(g, ax, ay, bx, by, 1, tone[2]); }
    for (let y = 0.125; y < Ht; y += 0.25) for (let x = 0.125; x < Wd; x += 0.25) { const [px, py] = P(x, y); this.rect(g, px, py, 1, 1, tone[3]); }
    { const [ax, ay] = P(0, 0), [bx, by] = P(0, Ht), [cx, cy] = P(Wd, 0), [dx, dy] = P(Wd, Ht); this.line(g, ax, ay, bx, by, 1, '#1a1d27'); this.line(g, cx, cy, dx, dy, 1, '#1a1d27'); this.line(g, bx, by, dx, dy, 1, '#1a1d27'); }
    const pal = PALETTES[(wall.color ?? 0) % PALETTES.length] as unknown as Record<string, string>;
    const sideOn = Math.abs(yaw) > 1; // 接近側面：岩點改畫成凸出牆面的小方塊
    for (const hd of wall.holds) {
      const [x, y] = P(hd.x, hd.y, sideOn ? HOLD_Z : 0), b = this.box(hd);
      if (sideOn) {
        const big = hd.type !== 'foot';
        this.rect(g, x - 1, y - 1, big ? 4 : 3, big ? 3 : 2, pal.k); this.rect(g, x, y - 1, big ? 2 : 1, big ? 2 : 1, pal.a);
        if (hd.top) this.rect(g, x - 2, y - 5, 6, 2, '#d22b2b');
        if (hd.start) this.rect(g, x - 2, y + 3, 5, 1, '#fff');
        continue;
      }
      this.sprite(g, this.rows(hd), x, y, pal);
      if (hd.start) { // 起攀點：兩條白色膠帶
        const tx = x + Math.ceil(b.w / 2) + 1, ty = y + Math.floor(b.h / 2);
        for (let i = 0; i < 4; i++) { this.rect(g, tx + i, ty - i, 1, 1, '#fff'); this.rect(g, tx + 3 + i, ty - i, 1, 1, '#fff'); }
      }
      if (hd.top) { // Top 點：紅色膠帶 + TOP
        const ty = Math.max(1, y - Math.floor(b.h / 2) - 9);
        this.rect(g, x - 7, ty - 1, 15, 7, '#d22b2b'); this.text(g, 'TOP', x - 5, ty, '#fff');
      }
    }
    this.bg = cv; this.bgWall = wall; this.bgYaw = yaw;
    return { cv, x0, top };
  }

  private pumpColor(p: number): string {
    const t = Math.min(1, p / 100), mix = (a: number, b: number) => Math.round(a + (b - a) * t);
    return `rgb(${mix(0xef, 0xd8)},${mix(0xc1, 0x2a)},${mix(0x9a, 0x2a)})`;
  }

  draw(s: State, v: View, t: number, o: DrawOpts = {}): void {
    const g = this.ctx, bw = g.canvas.width, bh = g.canvas.height, wall = s.wall;
    const yaw = Math.round((o.yaw ?? 0) * 200) / 200, overlay = o.overlay !== false;
    const px = (x: number): number => Math.round((x - v.x0) * PPM), py = (y: number): number => bh - Math.round((y - v.y0) * PPM);
    const F = (p: V3): Vec => project(wall, { x: p[0], y: p[1] }, p[2], yaw);
    const P3 = (p: V3): [number, number] => { const f = F(p); return [px(f.x), py(f.y)]; };
    const P = (p: Vec, z = 0): [number, number] => P3([p.x, p.y, z]); // 牆面上的位置 → 畫面像素（含透視和視角）

    // 背景和地板
    this.rect(g, 0, 0, bw, bh, C.gym);
    for (let x = (((-Math.round(v.x0 * PPM)) % 24) + 24) % 24; x < bw; x += 24) this.rect(g, x, 0, 1, bh, C.gymLine);
    const floor = ([-9, 9] as number[]).flatMap(X => ([-3, 9] as number[]).map(D => { const f = projectWorld(wall, X, 0, D, yaw); return [px(f.x), py(f.y)] as [number, number]; }));
    this.poly(g, [floor[0], floor[1], floor[3], floor[2]], C.mat);
    // 牆
    const img = this.wallImage(wall, yaw);
    g.drawImage(img.cv, px(img.x0), py(img.top));

    // 拖曳中的提示：搆得到的點、會吸附的點、放下休息的圈（只有可以操作的畫面才畫）
    const outline = (h: Hold, col: string, pad: number): void => {
      const b = this.box(h), [hx0, hy0] = P(h), x = hx0 - Math.floor(b.w / 2) - pad, y = hy0 - Math.floor(b.h / 2) - pad, w = b.w + pad * 2, hh = b.h + pad * 2;
      g.fillStyle = col;
      g.fillRect(x, y, w, 1); g.fillRect(x, y + hh - 1, w, 1); g.fillRect(x, y, 1, hh); g.fillRect(x + w - 1, y, 1, hh);
    };
    if (s.drag && overlay) {
      const limb = s.drag.limb;
      for (const hd of reachableHolds(s, limb)) outline(hd, '#ffffff', 2);
      const near = nearestHold(s, limb, s.drag.target);
      if (near) outline(near, canReach(s, limb, { x: near.x + limbSide(limb) * 0.03, y: near.y }) ? '#37e0ff' : '#ff4040', 3);
      if (isHand(limb) && s.phase === 'climb') {
        const z = shakeZone(s, limb), inside = Math.hypot(s.drag.target.x - z.x, s.drag.target.y - z.y) <= SHAKE_R;
        g.fillStyle = inside ? '#37e0ff' : '#ffffff';
        for (let a = 0; a < 24; a += inside ? 1 : 2) { const an = (a / 24) * Math.PI * 2 + t * 1.5, [rx, ry] = P({ x: z.x + Math.cos(an) * SHAKE_R, y: z.y + Math.sin(an) * SHAKE_R }, 0.02); g.fillRect(rx, ry, 1, 1); }
      }
    }

    // ---- 角色（立體）----
    const falling = s.phase === 'falling' || s.phase === 'fall';
    // 身體離牆多遠：用靜力平衡算出來的重心距離；起攀前固定；掉落時越來越遠
    const zTarget = falling ? Math.min(1.1, 0.5 + s.fallT * 0.7) : s.phase === 'climb' && s.st ? s.st.zc : 0.35;
    this.zBody += (zTarget - this.zBody) * 0.12;
    const zB = this.zBody, lying = falling ? lieK(s) : 0;
    const j = bodyJoints(s);
    // 規則裡的位置是「沿牆面」的座標。站在地上、掉落時其實是照真正的上下在動，牆有傾斜時要換算：
    // 高度 H、離牆腳 D → 牆面座標 (H·cos + D·sin, D·cos − H·sin)。掉落的前 0.25 秒從牆面座標漸漸換過去
    const th = (wall.angle * Math.PI) / 180, ct = Math.cos(th), st = Math.sin(th);
    const toWallCoords = (x: number, H: number, D: number): V3 => [x, H * ct + D * st, D * ct - H * st];
    const blend = falling ? Math.min(1, s.fallT / 0.25) : 0, fallD = s.fallFromY * st + zB;
    const W = (p: Vec, z: number): V3 => {
      if (!blend) return [p.x, p.y, z];
      const w = toWallCoords(p.x, p.y, fallD + (z - zB));
      return [p.x, p.y + (w[1] - p.y) * blend, z + (w[2] - z) * blend];
    };
    const J = (p: Vec, dz = 0): V3 => W(p, zB + dz);
    const endZ = (l: Limb): number => {
      if (falling) return zB;
      if (s.drag && s.drag.limb === l) return HOLD_Z;
      const k = s.contacts[l].kind;
      return k === 'hold' ? HOLD_Z : k === 'wall' ? 0 : zB;
    };
    const E = (l: Limb): V3 => {
      const e = limbEnd(s, l, t);
      if (!falling && s.contacts[l].kind === 'ground' && !(s.drag && s.drag.limb === l)) return toWallCoords(e.x, 0, zB); // 踩在地上：在牆腳外面的地板上
      return W(e, endZ(l));
    };
    // 撐不住的時候身體會抖，越接近掉落抖越大
    const jit = s.phase === 'climb' && s.unstable > 0 ? Math.round(Math.sin(t * 70) * (1 + s.unstable / GRACE)) : 0;
    const B3 = (p: V3): [number, number] => { const q = P3(p); return [q[0] + jit, q[1]]; };
    const gyAt = (p: V3): number => { const f = projectWorld(wall, p[0] - wall.width / 2, 0, p[1] * st + p[2] * ct, yaw); return py(f.y) - 1; }; // 那個位置正下方的地面在畫面上多高
    const onWall = (l: Limb): boolean => s.contacts[l].kind === 'wall' && !(s.drag && s.drag.limb === l);

    for (const l of ['lf', 'rf'] as const) {
      const hip = J(j[l]), end = E(l), sd = limbSide(l);
      const dx = end[0] - hip[0], dy = end[1] - hip[1], d2 = Math.hypot(dx, dy) || 1e-6;
      const knee = ik3(hip, end, 0.43, 0.42, [(-dy / d2) * sd, (dx / d2) * sd, lying ? 0.2 : 1.1]); // 膝蓋往外側、往牆外頂
      const [ax, ay] = B3(hip), [mx, my] = B3(knee), [ex, ey] = P3(end), gl = gyAt(end);
      this.line(g, ax, ay, mx, Math.min(my, gl), 3, C.shorts); this.line(g, mx, Math.min(my, gl), ex, Math.min(ey, gl), 2, C.skin);
      this.rect(g, ex - 1, Math.min(ey, gl) - 1, 3, 2, C.shoe);
      if (onWall(l) && overlay) this.rect(g, ex - 2, ey + 1, 5, 1, '#8a7650'); // 貼牆的腳：鞋底的擦痕
      this.ends[l] = F(end);
    }
    const pel = J(s.pelvis), neck = J(j.neck, -0.04);
    const [plx, ply] = B3(J(j.lf)), [prx, pry] = B3(J(j.rf)), [slx, sly] = B3(J(j.lh, -0.04)), [srx, sry] = B3(J(j.rh, -0.04)), [bx, by] = B3(pel), [nx, ny] = B3(neck);
    this.line(g, bx, by, nx, ny, 5, C.shirt);
    this.line(g, slx, sly, srx, sry, 3, C.shirt);
    this.line(g, plx, ply, prx, pry, 4, C.shorts);
    for (const l of ['lh', 'rh'] as const) {
      const sh = J(j[l], -0.04), end = E(l), sd = limbSide(l);
      const dx = end[0] - sh[0], dy = end[1] - sh[1], d2 = Math.hypot(dx, dy) || 1e-6;
      const elbow = ik3(sh, end, 0.32, 0.35, [(-dy / d2) * -sd, (dx / d2) * -sd, 0.8]); // 手肘往外側、往牆外頂
      const [ax, ay] = B3(sh), [mx, my] = B3(elbow), [ex, ey] = P3(end);
      this.line(g, ax, ay, mx, my, 2, C.skin); this.line(g, mx, my, ex, ey, 2, this.pumpColor(s.pump[l]));
      this.rect(g, ex - 1, ey - 1, 2, 2, C.chalk);
      if (onWall(l) && overlay) for (const [ox, oy] of [[-2, -2], [1, -2], [-2, 1], [1, 1]]) this.rect(g, ex + ox, ey + oy, 1, 1, C.chalk); // 貼牆的手：粉印
      this.ends[l] = F(end);
    }
    const [hx, hy] = B3(J(j.head, -0.04));
    this.rect(g, nx - 1, ny - 2, 2, 3, C.skin);
    this.disc(g, hx, hy, 4, C.hair);
    this.torso = F([(s.pelvis.x + j.neck.x) / 2, (s.pelvis.y + j.neck.y) / 2, zB]);
    if (overlay && s.mode === 'manual' && (s.phase === 'pre' || s.phase === 'climb')) { // 手動模式：身體上的把手
      const cx = Math.round((bx + nx) / 2), cy = Math.round((by + ny) / 2), col = o.bodyGrab ? '#37e0ff' : '#ffffff';
      this.rect(g, cx - 3, cy, 7, 1, col); this.rect(g, cx, cy - 3, 1, 7, col);
    }
    // 粉塵：腳著地一次、背著地再一次
    const dust = (age: number, cx: number, spread: number, n: number): void => {
      if (age < 0 || age >= 0.5) return;
      const k = age / 0.5;
      g.fillStyle = k < 0.6 ? '#ffffff' : '#c9d6e6';
      for (let i = 0; i < n; i++) { const sd = i % 2 ? 1 : -1, sp = 0.25 + (i * 0.37) % 0.5, q: V3 = W({ x: cx + sd * (spread + sp * k), y: 0 }, zB), [qx] = P3(q); g.fillRect(qx, gyAt(q) - Math.round(Math.sin(k * Math.PI) * (2 + (i % 4) * 2)), k < 0.5 ? 2 : 1, k < 0.5 ? 2 : 1); }
    };
    if (s.landT >= 0) { dust(s.landT, s.landX, 0.2, 10); dust(s.landT - CROUCH_T - TOPPLE_T * 0.85, (s.pelvis.x + j.neck.x) / 2, 0.35, 16); }
    // 受力顯示：從每個支點畫出力的方向和大小（立體的，側面看得到往牆裡拉、往牆外推），顏色是出力比例
    if (o.showForces && s.st && s.phase === 'climb') {
      for (const l of ['lh', 'rh', 'lf', 'rf'] as const) {
        const f = s.st.force[l], e = s.st.effort[l];
        if (!f || e === undefined || (s.drag && s.drag.limb === l)) continue;
        const col = e > 0.75 ? '#ff4040' : e > 0.4 ? '#ffb020' : '#4fe08a', end = E(l), [ex, ey] = P3(end), [tx, ty] = P3([end[0] + f[0] * 0.6, end[1] + f[1] * 0.6, end[2] + f[2] * 0.6]);
        this.line(g, ex, ey, tx, ty, 1, col); this.rect(g, tx - 1, ty - 1, 3, 3, col);
      }
      const [cx, cy] = P3([s.pelvis.x, s.pelvis.y + 0.15, s.st.zc]);
      this.rect(g, cx - 1, cy - 1, 3, 3, s.st.ok ? '#ffffff' : '#ff4040'); // 重心
    }
    if (overlay && s.drag && !canReach(s, s.drag.limb, s.drag.target) && !nearestHold(s, s.drag.limb, s.drag.target)) { // 拖到搆不到的地方：紅叉
      const [tx, ty] = P(s.drag.target);
      for (let i = -2; i <= 2; i++) { this.rect(g, tx + i, ty + i, 1, 1, '#ff4040'); this.rect(g, tx + i, ty - i, 1, 1, '#ff4040'); }
    }
    // 左上角：牆面的側面剖面（人在右邊）
    if (overlay) {
      const lean = Math.tan((wall.angle * Math.PI) / 180);
      this.rect(g, 2, 2, 21, 23, '#1b1f2a'); this.rect(g, 3, 21, 19, 2, C.mat);
      for (let i = 0; i < 17; i++) this.rect(g, Math.round(9 + lean * i), 20 - i, 2, 1, C.wall);
      this.rect(g, Math.round(13 + lean * 8), 11, 2, 2, C.hair); this.rect(g, Math.round(13 + lean * 6), 13, 2, 5, C.shirt);
    }
  }
}
