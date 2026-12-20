// 畫面：低解析度畫布 + 整數倍放大 = 像素風。牆和岩點先畫成一張底圖，角色每一格用程式畫（SPEC 第 12、13.3、17 節）
import { Hold, HoldType, Limb, Vec, Wall, isHand } from '../core/types.js';
import { limbSide, twoBone } from '../core/body.js';
import { flatBounds, project, zoomAt } from './persp.js';
import { CROUCH_T, GRACE, SHAKE_R, State, TOPPLE_T, bodyJoints, canReach, limbEnd, nearestHold, reachableHolds, shakeZone } from '../core/sim.js';

export const PPM = 48;        // 1 公尺 = 48 像素
export const GROUND_M = 0.25; // 地墊的厚度（公尺）

/** 畫面顯示世界的哪一塊（公尺）：x0、y0 是畫面左下角 */
export interface View { x0: number; y0: number; w: number; h: number }

const C = {
  wall: '#cdb892', wallDark: '#bda67d', seam: '#a8916a', nut: '#b39c74',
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

export class Renderer {
  private bg: HTMLCanvasElement | null = null;
  private bgWall: Wall | null = null;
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
   * 整面牆的底圖（牆面 + 岩點），只在換牆時重畫。牆有傾斜時照透視畫成梯形（SPEC 第 20 節）。
   * 回傳的圖涵蓋畫面座標 x0～x1、0～top（公尺）。
   */
  private wallImage(wall: Wall): { cv: HTMLCanvasElement; x0: number; top: number } {
    const fb = flatBounds(wall);
    if (this.bg && this.bgWall === wall) return { cv: this.bg, x0: fb.x0, top: fb.top };
    const W = Math.ceil((fb.x1 - fb.x0) * PPM) + 2, H = Math.ceil(fb.top * PPM) + 1;
    const cv = document.createElement('canvas'); cv.width = W; cv.height = H;
    const g = cv.getContext('2d')!;
    const X = (x: number): number => Math.round((x - fb.x0) * PPM), Y = (y: number): number => H - Math.round(y * PPM);
    const P = (x: number, y: number): [number, number] => { const f = project(wall, { x, y }); return [X(f.x), Y(f.y)]; };
    const a = wall.angle;
    // 木板牆：顏色隨角度變（slab 較亮、外傾較暗）
    const tone = a < 0 ? ['#d9c7a3', '#c9b48c', '#b39c74', '#bfa880'] : a === 0 ? [C.wall, C.wallDark, C.seam, C.nut] : a <= 20 ? ['#bda67f', '#ad966d', '#98825c', '#a38c64'] : ['#a8916b', '#98815b', '#836e4c', '#8e7854'];
    // 牆面：一小段一小段往上畫，每一段的寬度照那個高度的放大倍率
    const stepY = 1 / PPM / 2;
    for (let y = 0; y <= wall.height; y += stepY) { const [xl, yy] = P(0, y), [xr] = P(wall.width, y); this.rect(g, xl, yy, xr - xl, 1, tone[0]); }
    const panel = 1.25;
    for (let x = 0; x <= wall.width + 1e-6; x += panel) { const [x0, y0] = P(x, 0), [x1, y1] = P(x, wall.height); this.line(g, x0, y0 - 1, x1, y1, 1, tone[2]); this.line(g, x0 + 1, y0 - 1, x1 + 1, y1, 1, tone[1]); }
    for (let y = wall.height - panel; y > 0; y -= panel) { const [xl, yy] = P(0, y), [xr] = P(wall.width, y); this.rect(g, xl, yy, xr - xl, 1, tone[2]); }
    for (let y = 0.125; y < wall.height; y += 0.25) for (let x = 0.125; x < wall.width; x += 0.25) { const [px, py] = P(x, y); this.rect(g, px, py, 1, 1, tone[3]); }
    { const [x0, y0] = P(0, 0), [x1, y1] = P(0, wall.height), [x2, y2] = P(wall.width, 0), [x3, y3] = P(wall.width, wall.height); this.line(g, x0 - 1, y0 - 1, x1 - 1, y1, 2, '#1a1d27'); this.line(g, x2, y2 - 1, x3, y3, 2, '#1a1d27'); } // 牆的左右邊
    const pal = PALETTES[(wall.color ?? 0) % PALETTES.length] as unknown as Record<string, string>;
    for (const hd of wall.holds) {
      const [x, y] = P(hd.x, hd.y), b = this.box(hd);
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
    this.bg = cv; this.bgWall = wall;
    return { cv, x0: fb.x0, top: fb.top };
  }

  private pumpColor(p: number): string {
    const t = Math.min(1, p / 100), mix = (a: number, b: number) => Math.round(a + (b - a) * t);
    return `rgb(${mix(0xef, 0xd8)},${mix(0xc1, 0x2a)},${mix(0x9a, 0x2a)})`;
  }

  draw(s: State, v: View, t: number, bodyGrab: boolean, showForces = false): void {
    const g = this.ctx, bw = g.canvas.width, bh = g.canvas.height, wall = s.wall;
    const px = (x: number): number => Math.round((x - v.x0) * PPM), py = (y: number): number => bh - Math.round((y - v.y0) * PPM);
    const P = (p: Vec): [number, number] => { const f = project(wall, p); return [px(f.x), py(f.y)]; }; // 牆面上的位置 → 畫面像素（含透視）

    // 背景：牆以外的地方
    {
      this.rect(g, 0, 0, bw, bh, C.gym);
      for (let x = (((-Math.round(v.x0 * PPM)) % 24) + 24) % 24; x < bw; x += 24) this.rect(g, x, 0, 1, bh, C.gymLine);
    }
    // 牆
    const img = this.wallImage(wall);
    g.drawImage(img.cv, px(img.x0), py(img.top) - 1);
    // 地面
    const gy = py(0);
    if (gy < bh) { this.rect(g, 0, gy, bw, bh - gy, C.mat); this.rect(g, 0, gy, bw, 2, C.matTop); }

    // 拖曳中的提示：搆得到的點、會吸附的點、放下休息的圈
    const outline = (h: Hold, col: string, pad: number): void => {
      const b = this.box(h), [hx0, hy0] = P(h), x = hx0 - Math.floor(b.w / 2) - pad, y = hy0 - Math.floor(b.h / 2) - pad, w = b.w + pad * 2, hh = b.h + pad * 2;
      g.fillStyle = col;
      g.fillRect(x, y, w, 1); g.fillRect(x, y + hh - 1, w, 1); g.fillRect(x, y, 1, hh); g.fillRect(x + w - 1, y, 1, hh);
    };
    if (s.drag) {
      const limb = s.drag.limb;
      for (const hd of reachableHolds(s, limb)) outline(hd, '#ffffff', 2);
      const near = nearestHold(s, limb, s.drag.target);
      if (near) outline(near, canReach(s, limb, { x: near.x + limbSide(limb) * 0.03, y: near.y }) ? '#37e0ff' : '#ff4040', 3);
      if (isHand(limb) && s.phase === 'climb') {
        const z = shakeZone(s, limb), [zx, zy] = P(z), r = Math.round(SHAKE_R * PPM * zoomAt(wall, z.y));
        const inside = Math.hypot(s.drag.target.x - z.x, s.drag.target.y - z.y) <= SHAKE_R;
        g.fillStyle = inside ? '#37e0ff' : '#ffffff';
        for (let a = 0; a < 24; a += inside ? 1 : 2) { const an = (a / 24) * Math.PI * 2 + t * 1.5; g.fillRect(Math.round(zx + Math.cos(an) * r), Math.round(zy + Math.sin(an) * r), 1, 1); }
      }
    }

    // 角色。撐不住的時候身體會抖，越接近掉落抖越大
    const jit = s.phase === 'climb' && s.unstable > 0 ? Math.round(Math.sin(t * 70) * (1 + s.unstable / GRACE)) : 0;
    const j0 = bodyJoints(s), sh = (p: Vec): Vec => ({ x: p.x + jit / PPM, y: p.y });
    const j = { ...j0, lh: sh(j0.lh), rh: sh(j0.rh), lf: sh(j0.lf), rf: sh(j0.rf), neck: sh(j0.neck), head: sh(j0.head) }, gy0 = gy - 1;
    const pelvis = sh(s.pelvis);
    const ends: Record<Limb, Vec> = { lh: limbEnd(s, 'lh', t), rh: limbEnd(s, 'rh', t), lf: limbEnd(s, 'lf', t), rf: limbEnd(s, 'rf', t) };
    const onWall = (l: Limb): boolean => s.contacts[l].kind === 'wall' && !(s.drag && s.drag.limb === l);
    for (const l of ['lf', 'rf'] as const) {
      const k = twoBone(j[l], ends[l], 0.43, 0.42, limbSide(l));
      const [ax, ay] = P(j[l]), [mx, my] = P(k.mid), [ex, ey] = P(k.end);
      this.line(g, ax, ay, mx, Math.min(my, gy0), 3, C.shorts); this.line(g, mx, Math.min(my, gy0), ex, Math.min(ey, gy0), 2, C.skin);
      this.rect(g, ex - 1, Math.min(ey, gy0) - 1, 3, 2, C.shoe);
      if (onWall(l)) this.rect(g, ex - 2, ey + 1, 5, 1, '#8a7650'); // 貼牆的腳：鞋底的擦痕
    }
    const [plx, ply] = P(j.lf), [prx, pry] = P(j.rf), [slx, sly] = P(j.lh), [srx, sry] = P(j.rh), [bx, by] = P(pelvis), [nx, ny] = P(j.neck);
    this.line(g, bx, by, nx, ny, 5, C.shirt);
    this.line(g, slx, sly, srx, sry, 3, C.shirt);
    this.line(g, plx, ply, prx, pry, 4, C.shorts);
    for (const l of ['lh', 'rh'] as const) {
      const k = twoBone(j[l], ends[l], 0.32, 0.35, -limbSide(l));
      const [ax, ay] = P(j[l]), [mx, my] = P(k.mid), [ex, ey] = P(k.end);
      this.line(g, ax, ay, mx, my, 2, C.skin); this.line(g, mx, my, ex, ey, 2, this.pumpColor(s.pump[l]));
      this.rect(g, ex - 1, ey - 1, 2, 2, C.chalk);
      if (onWall(l)) for (const [ox, oy] of [[-2, -2], [1, -2], [-2, 1], [1, 1]]) this.rect(g, ex + ox, ey + oy, 1, 1, C.chalk); // 貼牆的手：粉印
    }
    const [hx, hy] = P(j.head);
    this.rect(g, nx - 1, ny - 2, 2, 3, C.skin);
    this.disc(g, hx, hy, 4, C.hair);
    if (s.mode === 'manual' && (s.phase === 'pre' || s.phase === 'climb')) { // 手動模式：身體上的把手
      const cx = Math.round((bx + nx) / 2), cy = Math.round((by + ny) / 2), col = bodyGrab ? '#37e0ff' : '#ffffff';
      this.rect(g, cx - 3, cy, 7, 1, col); this.rect(g, cx, cy - 3, 1, 7, col);
    }
    // 粉塵：腳著地一次、背著地再一次
    const dust = (age: number, cx: number, spread: number, n: number): void => {
      if (age < 0 || age >= 0.5) return;
      const k = age / 0.5;
      g.fillStyle = k < 0.6 ? '#ffffff' : '#c9d6e6';
      for (let i = 0; i < n; i++) { const sd = i % 2 ? 1 : -1, sp = 0.25 + (i * 0.37) % 0.5; g.fillRect(px(cx + sd * (spread + sp * k)), gy - 1 - Math.round(Math.sin(k * Math.PI) * (2 + (i % 4) * 2)), k < 0.5 ? 2 : 1, k < 0.5 ? 2 : 1); }
    };
    if (s.landT >= 0) { dust(s.landT, s.landX, 0.2, 10); dust(s.landT - CROUCH_T - TOPPLE_T * 0.85, (s.pelvis.x + j.neck.x) / 2, 0.35, 16); }
    // 受力顯示：每個支點畫出牆面上的力（方向和大小），顏色是出力比例；圓點是往牆裡拉（實心）或往牆外推（空心）
    if (showForces && s.st && s.phase === 'climb') {
      for (const l of ['lh', 'rh', 'lf', 'rf'] as const) {
        const f = s.st.force[l], e = s.st.effort[l];
        if (!f || e === undefined || (s.drag && s.drag.limb === l)) continue;
        const col = e > 0.75 ? '#ff4040' : e > 0.4 ? '#ffb020' : '#4fe08a', [ex, ey] = P(ends[l]);
        this.line(g, ex, ey, Math.round(ex + f[0] * 30), Math.round(ey - f[1] * 30), 1, col);
        const r = Math.min(4, Math.round(Math.abs(f[2]) * 8));
        if (r > 0) { this.disc(g, ex, ey, r, col); if (f[2] >= 0) this.disc(g, ex, ey, Math.max(0, r - 1), '#1b1f2a'); }
      }
      const [cx, cy] = P({ x: pelvis.x, y: pelvis.y + 0.15 });
      this.rect(g, cx - 1, cy - 1, 3, 3, s.st.ok ? '#ffffff' : '#ff4040'); // 重心
    }
    if (s.drag && !canReach(s, s.drag.limb, s.drag.target) && !nearestHold(s, s.drag.limb, s.drag.target)) { // 拖到搆不到的地方：紅叉
      const [tx, ty] = P(s.drag.target);
      for (let i = -2; i <= 2; i++) { this.rect(g, tx + i, ty + i, 1, 1, '#ff4040'); this.rect(g, tx + i, ty - i, 1, 1, '#ff4040'); }
    }
    // 左上角：牆面的側面剖面（人在右邊）
    {
      const lean = Math.tan((wall.angle * Math.PI) / 180);
      this.rect(g, 2, 2, 21, 23, '#1b1f2a'); this.rect(g, 3, 21, 19, 2, C.mat);
      for (let i = 0; i < 17; i++) this.rect(g, Math.round(9 + lean * i), 20 - i, 2, 1, C.wall);
      this.rect(g, Math.round(13 + lean * 8), 11, 2, 2, C.hair); this.rect(g, Math.round(13 + lean * 6), 13, 2, 5, C.shirt);
    }
  }
}
