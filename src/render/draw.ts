// 畫面：低解析度畫布 + 整數倍放大 = 像素風。牆和岩點先畫成一張底圖，角色每一格用程式畫（SPEC 第 12、13.3 節）
import { Hold, HoldType, Limb, Vec, isHand } from '../core/types.js';
import { limbSide, twoBone } from '../core/body.js';
import { CROUCH_T, GRACE, SHAKE_R, State, TOPPLE_T, bodyJoints, canReach, limbEnd, nearestHold, reachableHolds, shakeZone } from '../core/sim.js';

export const PPM = 48;      // 1 公尺 = 48 像素
export const GROUND_PX = 12;

export interface View { x0: number; w: number } // 畫面顯示牆面的哪一段（公尺）

const C = {
  wall: '#cdb892', wallDark: '#bda67d', seam: '#a8916a', nut: '#b39c74',
  mat: '#2f4a6b', matTop: '#3d5f88',
  shirt: '#d9483b', shorts: '#2c3a55', skin: '#efc19a', hair: '#2b1d14', shoe: '#1c1c1c', chalk: '#ffffff',
  a: '#f2c230', b: '#c1901a', c: '#ffe27a', k: '#5b4310',
};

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

export class Renderer {
  private bg: HTMLCanvasElement | null = null;
  private bgKey = '';
  constructor(private ctx: CanvasRenderingContext2D) {}

  bufferSize(s: State, v: View): { w: number; h: number } {
    return { w: Math.round(v.w * PPM), h: Math.round(s.wall.height * PPM) + GROUND_PX };
  }
  private px(v: View, x: number): number { return Math.round((x - v.x0) * PPM); }
  private py(s: State, y: number): number { return Math.round((s.wall.height - y) * PPM); }

  private rect(g: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, col: string): void { g.fillStyle = col; g.fillRect(x, y, w, h); }

  private line(g: CanvasRenderingContext2D, x0: number, y0: number, x1: number, y1: number, w: number, col: string): void {
    g.fillStyle = col;
    const o = Math.floor(w / 2);
    let dx = Math.abs(x1 - x0), dy = -Math.abs(y1 - y0), sx = x0 < x1 ? 1 : -1, sy = y0 < y1 ? 1 : -1, err = dx + dy;
    for (let n = 0; n < 2000; n++) {
      g.fillRect(x0 - o, y0 - o, w, w);
      if (x0 === x1 && y0 === y1) break;
      const e2 = 2 * err;
      if (e2 >= dy) { err += dy; x0 += sx; }
      if (e2 <= dx) { err += dx; y0 += sy; }
    }
  }

  private disc(g: CanvasRenderingContext2D, cx: number, cy: number, r: number, col: string): void {
    g.fillStyle = col;
    for (let y = -r; y <= r; y++) { const half = Math.floor(Math.sqrt(r * r + r * 0.6 - y * y)); g.fillRect(cx - half, cy + y, half * 2 + 1, 1); }
  }

  private sprite(g: CanvasRenderingContext2D, rows: string[], cx: number, cy: number): void {
    const w = rows[0].length, h = rows.length, x0 = cx - Math.floor(w / 2), y0 = cy - Math.floor(h / 2);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const ch = rows[y][x];
      if (ch === '.') continue;
      g.fillStyle = C[ch as 'a' | 'b' | 'c' | 'k'];
      g.fillRect(x0 + x, y0 + y, 1, 1);
    }
  }

  private text(g: CanvasRenderingContext2D, str: string, x: number, y: number, col: string): void {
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

  private outline(g: CanvasRenderingContext2D, s: State, v: View, h: Hold, col: string, pad: number): void {
    const b = this.box(h), x = this.px(v, h.x) - Math.floor(b.w / 2) - pad, y = this.py(s, h.y) - Math.floor(b.h / 2) - pad, w = b.w + pad * 2, hh = b.h + pad * 2;
    g.fillStyle = col;
    g.fillRect(x, y, w, 1); g.fillRect(x, y + hh - 1, w, 1); g.fillRect(x, y, 1, hh); g.fillRect(x + w - 1, y, 1, hh);
  }

  private background(s: State, v: View, w: number, h: number): HTMLCanvasElement {
    const key = `${w}x${h}@${v.x0}@${s.wall.angle}`;
    if (this.bg && this.bgKey === key) return this.bg;
    const cv = document.createElement('canvas'); cv.width = w; cv.height = h;
    const g = cv.getContext('2d')!;
    const wallH = h - GROUND_PX;
    // 牆面顏色隨角度變：slab 較亮、外傾較暗
    const a = s.wall.angle, tone = a < 0 ? ['#d9c7a3', '#c9b48c', '#b39c74', '#bfa880'] : a === 0 ? [C.wall, C.wallDark, C.seam, C.nut] : a <= 20 ? ['#bda67f', '#ad966d', '#98825c', '#a38c64'] : ['#a8916b', '#98815b', '#836e4c', '#8e7854'];
    this.rect(g, 0, 0, w, wallH, tone[0]);
    // 木板的接縫和螺絲孔
    const panel = Math.round(1.25 * PPM);
    for (let X = 0; X <= s.wall.width * PPM; X += panel) { const x = X - Math.round(v.x0 * PPM); this.rect(g, x, 0, 1, wallH, tone[2]); this.rect(g, x + 1, 0, 1, wallH, tone[1]); }
    for (let y = wallH - panel; y > 0; y -= panel) this.rect(g, 0, y, w, 1, tone[2]);
    for (let Y = 6; Y < wallH; Y += 12) for (let X = 6; X < s.wall.width * PPM; X += 12) this.rect(g, X - Math.round(v.x0 * PPM), Y, 1, 1, tone[3]);
    this.rect(g, 0, wallH, w, GROUND_PX, C.mat); this.rect(g, 0, wallH, w, 2, C.matTop);
    for (const hd of s.wall.holds) {
      const x = this.px(v, hd.x), y = this.py(s, hd.y), b = this.box(hd);
      this.sprite(g, this.rows(hd), x, y);
      if (hd.start) { // 起攀點：兩條白色膠帶
        const tx = x + Math.ceil(b.w / 2) + 1, ty = y + Math.floor(b.h / 2);
        for (let i = 0; i < 4; i++) { this.rect(g, tx + i, ty - i, 1, 1, '#fff'); this.rect(g, tx + 3 + i, ty - i, 1, 1, '#fff'); }
      }
      if (hd.top) { // Top 點：紅色膠帶 + TOP
        const ty = y - Math.floor(b.h / 2) - 9;
        this.rect(g, x - 7, ty - 1, 15, 7, '#d22b2b'); this.text(g, 'TOP', x - 5, ty, '#fff');
      }
    }
    // 左上角：牆面的側面剖面（人在右邊）
    this.rect(g, 2, 2, 21, 23, '#1b1f2a'); this.rect(g, 3, 21, 19, 2, C.mat);
    const lean = Math.tan((a * Math.PI) / 180);
    for (let i = 0; i < 17; i++) this.rect(g, Math.round(9 + lean * i), 20 - i, 2, 1, tone[0]);
    this.rect(g, Math.round(13 + lean * 8), 11, 2, 2, C.hair); this.rect(g, Math.round(13 + lean * 6), 13, 2, 5, C.shirt);
    this.bg = cv; this.bgKey = key;
    return cv;
  }

  private pumpColor(p: number): string {
    const t = Math.min(1, p / 100), mix = (a: number, b: number) => Math.round(a + (b - a) * t);
    return `rgb(${mix(0xef, 0xd8)},${mix(0xc1, 0x2a)},${mix(0x9a, 0x2a)})`;
  }

  draw(s: State, v: View, t: number, bodyGrab: boolean, showForces = false): void {
    const g = this.ctx, { w, h } = this.bufferSize(s, v);
    g.drawImage(this.background(s, v, w, h), 0, 0);
    const P = (p: Vec): [number, number] => [this.px(v, p.x), this.py(s, p.y)];

    // 拖曳中的提示：搆得到的點、會吸附的點、甩手圈
    if (s.drag) {
      const limb = s.drag.limb;
      for (const hd of reachableHolds(s, limb)) this.outline(g, s, v, hd, '#ffffff', 2);
      const near = nearestHold(s, limb, s.drag.target);
      if (near) this.outline(g, s, v, near, canReach(s, limb, { x: near.x + limbSide(limb) * 0.03, y: near.y }) ? '#37e0ff' : '#ff4040', 3);
      if (isHand(limb) && s.phase === 'climb') {
        const z = shakeZone(s, limb), [zx, zy] = P(z), r = Math.round(SHAKE_R * PPM);
        const inside = Math.hypot(s.drag.target.x - z.x, s.drag.target.y - z.y) <= SHAKE_R;
        g.fillStyle = inside ? '#37e0ff' : '#ffffff';
        for (let a = 0; a < 24; a += inside ? 1 : 2) { const an = (a / 24) * Math.PI * 2 + t * 1.5; g.fillRect(Math.round(zx + Math.cos(an) * r), Math.round(zy + Math.sin(an) * r), 1, 1); }
      }
    }

    // 角色
    // 撐不住的時候身體會抖，越接近掉落抖越大
    const jit = s.phase === 'climb' && s.unstable > 0 ? Math.round(Math.sin(t * 70) * (1 + s.unstable / GRACE)) : 0;
    const j0 = bodyJoints(s), sh = (p: Vec): Vec => ({ x: p.x + jit / PPM, y: p.y });
    const j = { ...j0, lh: sh(j0.lh), rh: sh(j0.rh), lf: sh(j0.lf), rf: sh(j0.rf), neck: sh(j0.neck), head: sh(j0.head) }, gy0 = this.py(s, 0) - 1;
    const pelvis = sh(s.pelvis);
    const ends: Record<Limb, Vec> = { lh: limbEnd(s, 'lh', t), rh: limbEnd(s, 'rh', t), lf: limbEnd(s, 'lf', t), rf: limbEnd(s, 'rf', t) };
    for (const l of ['lf', 'rf'] as const) {
      const k = twoBone(j[l], ends[l], 0.43, 0.42, limbSide(l));
      const [ax, ay] = P(j[l]), [mx, my] = P(k.mid), [ex, ey] = P(k.end);
      this.line(g, ax, ay, Math.min(mx, 9999), Math.min(my, gy0), 3, C.shorts); this.line(g, mx, Math.min(my, gy0), ex, Math.min(ey, gy0), 2, C.skin);
      this.rect(g, ex - 1, Math.min(ey, gy0) - 1, 3, 2, C.shoe);
      if (s.contacts[l].kind === 'wall' && !(s.drag && s.drag.limb === l)) { this.rect(g, ex - 2, ey + 1, 5, 1, '#8a7650'); } // 貼牆的腳：鞋底的擦痕
    }
    const [plx, ply] = P(j.lf), [prx, pry] = P(j.rf), [slx, sly] = P(j.lh), [srx, sry] = P(j.rh), [px, py] = P(pelvis), [nx, ny] = P(j.neck);
    this.line(g, px, py, nx, ny, 5, C.shirt);
    this.line(g, slx, sly, srx, sry, 3, C.shirt);
    this.line(g, plx, ply, prx, pry, 4, C.shorts);
    for (const l of ['lh', 'rh'] as const) {
      const k = twoBone(j[l], ends[l], 0.32, 0.35, -limbSide(l));
      const [ax, ay] = P(j[l]), [mx, my] = P(k.mid), [ex, ey] = P(k.end);
      this.line(g, ax, ay, mx, my, 2, C.skin); this.line(g, mx, my, ex, ey, 2, this.pumpColor(s.pump[l]));
      this.rect(g, ex - 1, ey - 1, 2, 2, C.chalk);
      if (s.contacts[l].kind === 'wall' && !(s.drag && s.drag.limb === l)) { this.rect(g, ex - 2, ey - 2, 1, 1, C.chalk); this.rect(g, ex + 1, ey - 2, 1, 1, C.chalk); this.rect(g, ex - 2, ey + 1, 1, 1, C.chalk); this.rect(g, ex + 1, ey + 1, 1, 1, C.chalk); } // 貼牆的手：粉印
    }
    const [hx, hy] = P(j.head);
    this.rect(g, nx - 1, ny - 2, 2, 3, C.skin);
    this.disc(g, hx, hy, 4, C.hair);
    if (s.mode === 'manual' && (s.phase === 'pre' || s.phase === 'climb')) { // 手動模式：身體上的把手
      const cx = Math.round((px + nx) / 2), cy = Math.round((py + ny) / 2), col = bodyGrab ? '#37e0ff' : '#ffffff';
      this.rect(g, cx - 3, cy, 7, 1, col); this.rect(g, cx, cy - 3, 1, 7, col);
    }
    // 粉塵：腳著地一次、背著地再一次
    const dust = (age: number, cx: number, spread: number, n: number): void => {
      if (age < 0 || age >= 0.5) return;
      const k = age / 0.5, gy = this.py(s, 0);
      g.fillStyle = k < 0.6 ? '#ffffff' : '#c9d6e6';
      for (let i = 0; i < n; i++) { const sd = i % 2 ? 1 : -1, sp = 0.25 + (i * 0.37) % 0.5; g.fillRect(this.px(v, cx + sd * (spread + sp * k)), gy - 1 - Math.round(Math.sin(k * Math.PI) * (2 + (i % 4) * 2)), k < 0.5 ? 2 : 1, k < 0.5 ? 2 : 1); }
    };
    if (s.landT >= 0) { dust(s.landT, s.landX, 0.2, 10); dust(s.landT - CROUCH_T - TOPPLE_T * 0.85, (s.pelvis.x + j.neck.x) / 2, 0.35, 16); }
    // 受力顯示：每個支點畫出牆面上的力（方向和大小），顏色是出力比例；圓點大小是往牆裡拉（實心）或往牆外推（空心）
    if (showForces && s.st && s.phase === 'climb') {
      for (const l of ['lh', 'rh', 'lf', 'rf'] as const) {
        const f = s.st.force[l], e = s.st.effort[l];
        if (!f || e === undefined || (s.drag && s.drag.limb === l)) continue;
        const col = e > 0.75 ? '#ff4040' : e > 0.4 ? '#ffb020' : '#4fe08a', [ex, ey] = P(ends[l]);
        this.line(g, ex, ey, Math.round(ex + f[0] * 30), Math.round(ey - f[1] * 30), 1, col);
        const r = Math.min(4, Math.round(Math.abs(f[2]) * 8));
        if (r > 0) { if (f[2] < 0) this.disc(g, ex, ey, r, col); else { this.disc(g, ex, ey, r, col); this.disc(g, ex, ey, Math.max(0, r - 1), '#1b1f2a'); } }
      }
      const [cx, cy] = P({ x: pelvis.x, y: pelvis.y + 0.15 });
      this.rect(g, cx - 1, cy - 1, 3, 3, s.st.ok ? '#ffffff' : '#ff4040'); // 重心
    }
    if (s.drag && !canReach(s, s.drag.limb, s.drag.target) && !nearestHold(s, s.drag.limb, s.drag.target)) { // 拖到搆不到的地方：紅叉
      const [tx, ty] = P(s.drag.target);
      for (let i = -2; i <= 2; i++) { this.rect(g, tx + i, ty + i, 1, 1, '#ff4040'); this.rect(g, tx + i, ty - i, 1, 1, '#ff4040'); }
    }
  }
}
