import { isHand } from "../core/types.js?v=f974bbc9e6";
import { limbSide } from "../core/body.js?v=f974bbc9e6";
import { WALL_THICK, flatBounds, project, projectWorld } from "./persp.js?v=f974bbc9e6";
import { CROUCH_T, GRACE, SHAKE_R, TOPPLE_T, canReach, nearestHold, poseOf, reachableHolds, shakeZone } from "../core/sim.js?v=f974bbc9e6";
const PPM = 48;
const GROUND_M = 0.25;
const HOLD_Z = 0.05;
const C = {
  wall: "#cdb892",
  wallDark: "#bda67d",
  seam: "#a8916a",
  nut: "#b39c74",
  wallSide: "#6f5d42",
  mat: "#4a4d55",
  matLite: "#5a5d66",
  matSeam: "#3a3c43",
  gym: "#1d1b1f",
  back: "#3b3a40",
  backBand: "#b5563a",
  backTop: "#2c2b30",
  lamp: "#ffe9b0",
  side: "#8f7c5c",
  sideSeam: "#75654a",
  shirt: "#d9483b",
  shorts: "#2c3a55",
  skin: "#efc19a",
  hair: "#2b1d14",
  shoe: "#1c1c1c",
  chalk: "#ffffff"
};
const PALETTES = [
  { name: "\u9EC3", a: "#f2c230", b: "#c1901a", c: "#ffe27a", k: "#5b4310" },
  { name: "\u7D05", a: "#e0503f", b: "#a8302a", c: "#ff8f7a", k: "#4f1512" },
  { name: "\u85CD", a: "#3f8fe0", b: "#2a62a8", c: "#8fc6ff", k: "#12284f" },
  { name: "\u7DA0", a: "#4fbf5f", b: "#2f8a3f", c: "#9fe8a8", k: "#123f1a" },
  { name: "\u7D2B", a: "#9a5fd8", b: "#6a3aa0", c: "#cfa8ff", k: "#2a1248" },
  { name: "\u6A58", a: "#f08a30", b: "#b85e18", c: "#ffc080", k: "#4f2608" },
  { name: "\u7C89", a: "#f078b0", b: "#b84a80", c: "#ffb8d8", k: "#4f1232" }
];
const SPRITES = {
  jug: [".kkkkkkk.", "kbbbbbbbk", "kaaaaaaak", "kacccaaak", ".kaaaaak.", "..kkkkk.."],
  edge: ["kkkkkkk", "kcccaak", "kaaaabk", ".kkkkk."],
  crimp: ["kkkkkk", "kcaabk", ".kkkk."],
  sloper: ["..kkkkk..", ".kccaaak.", "kccaaaaak", "kcaaaaabk", "kaaaaabbk", ".kaabbbk.", "..kkkkk.."],
  pinch: [".kk.", "kcak", "kcak", "kcak", "kaak", "kaak", "kabk", "kabk", ".kk."],
  pocket: [".kkkkk.", "kccaaak", "kakkkak", "kakkkak", "kaaaabk", "kaabbbk", ".kkkkk."],
  foot: [".kk.", "kcak", "kabk", ".kk."]
};
const FONT = {
  T: ["###", ".#.", ".#.", ".#.", ".#."],
  O: ["###", "#.#", "#.#", "#.#", "###"],
  P: ["###", "#.#", "###", "#..", "#.."]
};
class Renderer {
  constructor(ctx) {
    this.ctx = ctx;
    this.bg = null;
    this.bgWall = null;
    this.bgYaw = 0;
    /** 最近一次畫的手腳末端和軀幹中間在畫面上的位置（公尺，畫面座標）——點選手腳時用 */
    this.ends = { lh: { x: 0, y: 0 }, rh: { x: 0, y: 0 }, lf: { x: 0, y: 0 }, rf: { x: 0, y: 0 } };
    this.torso = { x: 0, y: 0 };
  }
  rect(g, x, y, w, h, col) {
    g.fillStyle = col;
    g.fillRect(x, y, w, h);
  }
  line(g, x0, y0, x1, y1, w, col) {
    g.fillStyle = col;
    const o = Math.floor(w / 2);
    const dx = Math.abs(x1 - x0), dy = -Math.abs(y1 - y0), sx = x0 < x1 ? 1 : -1, sy = y0 < y1 ? 1 : -1;
    let err = dx + dy;
    for (let n = 0; n < 4e3; n++) {
      g.fillRect(x0 - o, y0 - o, w, w);
      if (x0 === x1 && y0 === y1) break;
      const e2 = 2 * err;
      if (e2 >= dy) {
        err += dy;
        x0 += sx;
      }
      if (e2 <= dx) {
        err += dx;
        y0 += sy;
      }
    }
  }
  disc(g, cx, cy, r, col) {
    g.fillStyle = col;
    for (let y = -r; y <= r; y++) {
      const half = Math.floor(Math.sqrt(r * r + r * 0.6 - y * y));
      g.fillRect(cx - half, cy + y, half * 2 + 1, 1);
    }
  }
  /** 填滿一個凸多邊形（一列一列填，邊緣保持像素清楚） */
  poly(g, pts, col) {
    g.fillStyle = col;
    let y0 = Infinity, y1 = -Infinity;
    for (const p of pts) {
      y0 = Math.min(y0, p[1]);
      y1 = Math.max(y1, p[1]);
    }
    y0 = Math.max(0, Math.floor(y0));
    y1 = Math.min(g.canvas.height, Math.ceil(y1));
    for (let y = y0; y <= y1; y++) {
      let xl = Infinity, xr = -Infinity;
      for (let i = 0; i < pts.length; i++) {
        const a = pts[i], b = pts[(i + 1) % pts.length];
        if (a[1] <= y && b[1] >= y || b[1] <= y && a[1] >= y) {
          const x = a[1] === b[1] ? a[0] : a[0] + (y - a[1]) / (b[1] - a[1]) * (b[0] - a[0]);
          xl = Math.min(xl, x, a[1] === b[1] ? b[0] : x);
          xr = Math.max(xr, x, a[1] === b[1] ? b[0] : x);
        }
      }
      if (xr >= xl) g.fillRect(Math.round(xl), y, Math.max(1, Math.round(xr) - Math.round(xl)), 1);
    }
  }
  sprite(g, rows, cx, cy, pal) {
    const w = rows[0].length, h = rows.length, x0 = cx - Math.floor(w / 2), y0 = cy - Math.floor(h / 2);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const ch = rows[y][x];
      if (ch === ".") continue;
      g.fillStyle = pal[ch];
      g.fillRect(x0 + x, y0 + y, 1, 1);
    }
  }
  text(g, str, x, y, col) {
    g.fillStyle = col;
    for (const ch of str) {
      const f = FONT[ch];
      if (f) {
        for (let r = 0; r < 5; r++) for (let c = 0; c < 3; c++) if (f[r][c] === "#") g.fillRect(x + c, y + r, 1, 1);
      }
      x += 4;
    }
  }
  /** 依岩點的受力方向把圖轉向：0 朝上、90 朝右、-90 朝左、180 朝下 */
  rows(h) {
    const src = SPRITES[h.type], d = (Math.round((h.dir ?? 0) / 90) % 4 + 4) % 4, H = src.length, W = src[0].length;
    if (d === 0) return src;
    if (d === 2) return src.slice().reverse().map((r) => r.split("").reverse().join(""));
    const out = [];
    for (let x = 0; x < W; x++) {
      let row = "";
      for (let y = 0; y < H; y++) row += d === 1 ? src[H - 1 - y][x] : src[y][W - 1 - x];
      out.push(row);
    }
    return out;
  }
  box(h) {
    const r = this.rows(h);
    return { w: r[0].length, h: r.length };
  }
  /**
   * 整面牆的底圖（牆面 + 岩點）。換牆或視角變了才重畫。
   * 回傳的圖左上角在畫面座標 (x0, top)。
   */
  wallImage(wall, yaw) {
    const fb = flatBounds(wall, yaw), pad = 0.3, x0 = fb.x0 - pad, top = fb.top + pad;
    if (this.bg && this.bgWall === wall && this.bgYaw === yaw) return { cv: this.bg, x0, top };
    const W = Math.ceil((fb.x1 - fb.x0 + pad * 2) * PPM), H = Math.ceil((fb.top - fb.y0 + pad * 2) * PPM);
    const cv = this.bg && this.bg.width === W && this.bg.height === H ? this.bg : document.createElement("canvas");
    cv.width = W;
    cv.height = H;
    const g = cv.getContext("2d");
    const P = (x, y, z = 0) => {
      const f = project(wall, { x, y }, z, yaw);
      return [Math.round((f.x - x0) * PPM), Math.round((top - f.y) * PPM)];
    };
    const a = wall.angle, Wd = wall.width, Ht = wall.height;
    const tone = a < 0 ? ["#d9c7a3", "#c9b48c", "#b39c74", "#bfa880"] : a === 0 ? [C.wall, C.wallDark, C.seam, C.nut] : a <= 20 ? ["#bda67f", "#ad966d", "#98825c", "#a38c64"] : ["#a8916b", "#98815b", "#836e4c", "#8e7854"];
    const edgeX = yaw > 0.02 ? Wd : yaw < -0.02 ? 0 : -1;
    if (edgeX >= 0) this.poly(g, [P(edgeX, 0), P(edgeX, Ht), P(edgeX, Ht, -WALL_THICK), P(edgeX, 0, -WALL_THICK)], C.wallSide);
    this.poly(g, [P(0, 0), P(Wd, 0), P(Wd, Ht), P(0, Ht)], tone[0]);
    const panel = 1.25;
    for (let x = 0; x <= Wd + 1e-6; x += panel) {
      const [ax, ay] = P(x, 0), [bx, by] = P(x, Ht);
      this.line(g, ax, ay, bx, by, 1, tone[2]);
    }
    for (let y = Ht - panel; y > 0; y -= panel) {
      const [ax, ay] = P(0, y), [bx, by] = P(Wd, y);
      this.line(g, ax, ay, bx, by, 1, tone[2]);
    }
    for (let y = 0.125; y < Ht; y += 0.25) for (let x = 0.125; x < Wd; x += 0.25) {
      const [px, py] = P(x, y);
      this.rect(g, px, py, 1, 1, tone[3]);
    }
    {
      const [ax, ay] = P(0, 0), [bx, by] = P(0, Ht), [cx, cy] = P(Wd, 0), [dx, dy] = P(Wd, Ht);
      this.line(g, ax, ay, bx, by, 1, "#1a1d27");
      this.line(g, cx, cy, dx, dy, 1, "#1a1d27");
      this.line(g, bx, by, dx, dy, 1, "#1a1d27");
    }
    const pal = PALETTES[(wall.color ?? 0) % PALETTES.length];
    const sideOn = Math.abs(yaw) > 1;
    for (const hd of wall.holds) {
      const [x, y] = P(hd.x, hd.y, sideOn ? HOLD_Z : 0), b = this.box(hd);
      if (sideOn) {
        const big = hd.type !== "foot";
        this.rect(g, x - 1, y - 1, big ? 4 : 3, big ? 3 : 2, pal.k);
        this.rect(g, x, y - 1, big ? 2 : 1, big ? 2 : 1, pal.a);
        if (hd.top) this.rect(g, x - 2, y - 5, 6, 2, "#d22b2b");
        if (hd.start) this.rect(g, x - 2, y + 3, 5, 1, "#fff");
        continue;
      }
      this.sprite(g, this.rows(hd), x, y, pal);
      if (hd.start) {
        const tx = x + Math.ceil(b.w / 2) + 1, ty = y + Math.floor(b.h / 2);
        for (let i = 0; i < 4; i++) {
          this.rect(g, tx + i, ty - i, 1, 1, "#fff");
          this.rect(g, tx + 3 + i, ty - i, 1, 1, "#fff");
        }
      }
      if (hd.top) {
        const ty = Math.max(1, y - Math.floor(b.h / 2) - 9);
        this.rect(g, x - 7, ty - 1, 15, 7, "#d22b2b");
        this.text(g, "TOP", x - 5, ty, "#fff");
      }
    }
    this.bg = cv;
    this.bgWall = wall;
    this.bgYaw = yaw;
    return { cv, x0, top };
  }
  pumpColor(p) {
    const t = Math.min(1, p / 100), mix = (a, b) => Math.round(a + (b - a) * t);
    return `rgb(${mix(239, 216)},${mix(193, 42)},${mix(154, 42)})`;
  }
  draw(s, v, t, o = {}) {
    const g = this.ctx, bw = g.canvas.width, bh = g.canvas.height, wall = s.wall;
    const yaw = Math.round((o.yaw ?? 0) * 200) / 200, overlay = o.overlay !== false;
    const px = (x) => Math.round((x - v.x0) * PPM), py = (y) => bh - Math.round((y - v.y0) * PPM);
    const F = (p) => project(wall, { x: p[0], y: p[1] }, p[2], yaw);
    const P3 = (p) => {
      const f = F(p);
      return [px(f.x), py(f.y)];
    };
    const P = (p, z = 0) => P3([p.x, p.y, z]);
    this.rect(g, 0, 0, bw, bh, C.gym);
    const Wd = (X, H, D) => {
      const f = projectWorld(wall, X, H, D, yaw);
      return [px(f.x), py(f.y)];
    };
    const quad = (a, b, c, d, col) => this.poly(g, [a, b, c, d], col);
    const seg = (a, b, col) => {
      if (Math.abs(a[0]) < 3e3 && Math.abs(b[0]) < 3e3 && Math.abs(a[1]) < 3e3 && Math.abs(b[1]) < 3e3) this.line(g, a[0], a[1], b[0], b[1], 1, col);
    };
    const BX = 7, BD = -2.5, FD = 6, half = wall.width / 2;
    quad(Wd(-BX, 0, BD), Wd(BX, 0, BD), Wd(BX, 7, BD), Wd(-BX, 7, BD), C.back);
    quad(Wd(-BX, 4.6, BD), Wd(BX, 4.6, BD), Wd(BX, 7, BD), Wd(-BX, 7, BD), C.backTop);
    quad(Wd(-BX, 4.3, BD), Wd(BX, 4.3, BD), Wd(BX, 4.6, BD), Wd(-BX, 4.6, BD), C.backBand);
    for (let X = -6; X <= 6; X += 3) {
      const [lx, ly] = Wd(X, 6, BD + 1);
      this.rect(g, lx - 3, ly, 7, 2, C.lamp);
      this.rect(g, lx, ly - 6, 1, 6, C.backTop);
    }
    quad(Wd(-BX, 0, BD), Wd(BX, 0, BD), Wd(BX, 0, FD), Wd(-BX, 0, FD), C.mat);
    quad(Wd(-BX, 0, 0), Wd(BX, 0, 0), Wd(BX, 0, 2), Wd(-BX, 0, 2), C.matLite);
    for (let X = -BX; X <= BX; X += 2) seg(Wd(X, 0, BD), Wd(X, 0, FD), C.matSeam);
    for (let D = -2; D <= FD; D += 2) seg(Wd(-BX, 0, D), Wd(BX, 0, D), C.matSeam);
    if (Math.abs(yaw) < 1.2) for (const sd of [-1, 1]) {
      const xa = sd * (half + 0.35), xb = sd * BX, top = 4.3;
      quad(Wd(xa, 0, 0), Wd(xb, 0, 0), Wd(xb, top, 0), Wd(xa, top, 0), C.side);
      for (let X = half + 0.35; X <= BX; X += 1.25) seg(Wd(sd * X, 0, 0), Wd(sd * X, top, 0), C.sideSeam);
      for (let H = 1.25; H < top; H += 1.25) seg(Wd(xa, H, 0), Wd(xb, H, 0), C.sideSeam);
      for (let i = 0; i < 34; i++) {
        const r1 = (i * 7919 + (sd > 0 ? 13 : 71)) % 97 / 97, r2 = (i * 4421 + 29) % 89 / 89, pal = PALETTES[(i * 3 + (sd > 0 ? 1 : 4)) % PALETTES.length];
        const [hx2, hy2] = Wd(sd * (half + 0.6 + r1 * (BX - half - 0.9)), 0.3 + r2 * (top - 0.6), 0.03);
        if (hx2 < -4 || hx2 > bw + 4) continue;
        this.rect(g, hx2 - 1, hy2 - 1, i % 3 ? 3 : 4, i % 3 ? 2 : 3, pal.b);
        this.rect(g, hx2 - 1, hy2 - 1, 2, 1, pal.a);
      }
    }
    const img = this.wallImage(wall, yaw);
    g.drawImage(img.cv, px(img.x0), py(img.top));
    const outline = (h, col, pad) => {
      const b = this.box(h), [hx0, hy0] = P(h), x = hx0 - Math.floor(b.w / 2) - pad, y = hy0 - Math.floor(b.h / 2) - pad, w = b.w + pad * 2, hh = b.h + pad * 2;
      g.fillStyle = col;
      g.fillRect(x, y, w, 1);
      g.fillRect(x, y + hh - 1, w, 1);
      g.fillRect(x, y, 1, hh);
      g.fillRect(x + w - 1, y, 1, hh);
    };
    if (s.drag && overlay) {
      const limb = s.drag.limb;
      for (const hd of reachableHolds(s, limb)) outline(hd, "#ffffff", 2);
      const near = nearestHold(s, limb, s.drag.target);
      if (near) outline(near, canReach(s, limb, { x: near.x + limbSide(limb) * 0.03, y: near.y }) ? "#37e0ff" : "#ff4040", 3);
      if (isHand(limb) && s.phase === "climb") {
        const z = shakeZone(s, limb), inside = Math.hypot(s.drag.target.x - z.x, s.drag.target.y - z.y) <= SHAKE_R;
        g.fillStyle = inside ? "#37e0ff" : "#ffffff";
        for (let a = 0; a < 24; a += inside ? 1 : 2) {
          const an = a / 24 * Math.PI * 2 + t * 1.5, [rx, ry] = P({ x: z.x + Math.cos(an) * SHAKE_R, y: z.y + Math.sin(an) * SHAKE_R }, 0.02);
          g.fillRect(rx, ry, 1, 1);
        }
      }
    }
    const sk = poseOf(s, t);
    const th = wall.angle * Math.PI / 180, ct = Math.cos(th), st = Math.sin(th);
    const jit = s.phase === "climb" && s.unstable > 0 ? Math.round(Math.sin(t * 70) * (1 + s.unstable / GRACE)) : 0;
    const B3 = (p) => {
      const q = P3(p);
      return [q[0] + jit, q[1]];
    };
    const gyAt = (p) => {
      const f = projectWorld(wall, p[0] - wall.width / 2, 0, p[1] * st + p[2] * ct, yaw);
      return py(f.y) - 1;
    };
    const onWall = (l) => s.contacts[l].kind === "wall" && !(s.drag && s.drag.limb === l);
    const side = (l) => l === "lh" || l === "lf" ? "l" : "r";
    for (const l of ["lf", "rf"]) {
      const hip = sk.hip[side(l)], knee = sk.knee[side(l)], end = sk.foot[side(l)];
      const [ax, ay] = B3(hip), [mx, my] = B3(knee), [ex, ey] = P3(end), gl = gyAt(end);
      this.line(g, ax, ay, mx, Math.min(my, gl), 3, C.shorts);
      this.line(g, mx, Math.min(my, gl), ex, Math.min(ey, gl), 2, C.skin);
      this.rect(g, ex - 1, Math.min(ey, gl) - 1, 3, 2, C.shoe);
      if (onWall(l) && overlay) this.rect(g, ex - 2, ey + 1, 5, 1, "#8a7650");
      this.ends[l] = F(end);
    }
    const [plx, ply] = B3(sk.hip.l), [prx, pry] = B3(sk.hip.r), [slx, sly] = B3(sk.shoulder.l), [srx, sry] = B3(sk.shoulder.r), [bx, by] = B3(sk.pelvis), [nx, ny] = B3(sk.neck);
    this.line(g, bx, by, nx, ny, 5, C.shirt);
    this.line(g, slx, sly, srx, sry, 3, C.shirt);
    this.line(g, plx, ply, prx, pry, 4, C.shorts);
    for (const l of ["lh", "rh"]) {
      const sh = sk.shoulder[side(l)], elbow = sk.elbow[side(l)], end = sk.hand[side(l)];
      const [ax, ay] = B3(sh), [mx, my] = B3(elbow), [ex, ey] = P3(end);
      this.line(g, ax, ay, mx, my, 2, C.skin);
      this.line(g, mx, my, ex, ey, 2, this.pumpColor(s.pump[l]));
      this.rect(g, ex - 1, ey - 1, 2, 2, C.chalk);
      if (onWall(l) && overlay) for (const [ox, oy] of [[-2, -2], [1, -2], [-2, 1], [1, 1]]) this.rect(g, ex + ox, ey + oy, 1, 1, C.chalk);
      this.ends[l] = F(end);
    }
    const [hx, hy] = B3(sk.head);
    this.rect(g, nx - 1, ny - 2, 2, 3, C.skin);
    this.disc(g, hx, hy, 4, C.hair);
    const mid = [(sk.pelvis[0] + sk.neck[0]) / 2, (sk.pelvis[1] + sk.neck[1]) / 2, (sk.pelvis[2] + sk.neck[2]) / 2];
    this.torso = F(mid);
    if (overlay && s.mode === "manual" && (s.phase === "pre" || s.phase === "climb")) {
      const cx = Math.round((bx + nx) / 2), cy = Math.round((by + ny) / 2), col = o.bodyGrab ? "#37e0ff" : "#ffffff";
      this.rect(g, cx - 3, cy, 7, 1, col);
      this.rect(g, cx, cy - 3, 1, 7, col);
    }
    const dust = (age, cx, spread, n) => {
      if (age < 0 || age >= 0.5) return;
      const k = age / 0.5;
      g.fillStyle = k < 0.6 ? "#ffffff" : "#c9d6e6";
      for (let i = 0; i < n; i++) {
        const sd = i % 2 ? 1 : -1, sp = 0.25 + i * 0.37 % 0.5, q = [cx + sd * (spread + sp * k), sk.pelvis[1], sk.pelvis[2]], [qx] = P3(q);
        g.fillRect(qx, gyAt(q) - Math.round(Math.sin(k * Math.PI) * (2 + i % 4 * 2)), k < 0.5 ? 2 : 1, k < 0.5 ? 2 : 1);
      }
    };
    if (s.landT >= 0) {
      dust(s.landT, s.landX, 0.2, 10);
      dust(s.landT - CROUCH_T - TOPPLE_T * 0.85, mid[0], 0.35, 16);
    }
    if (o.showForces && s.st && s.phase === "climb") {
      for (const l of ["lh", "rh", "lf", "rf"]) {
        const f = s.st.force[l], e = s.st.effort[l];
        if (!f || e === void 0 || s.drag && s.drag.limb === l) continue;
        const col = e > 0.75 ? "#ff4040" : e > 0.4 ? "#ffb020" : "#4fe08a", end = l === "lh" || l === "rh" ? sk.hand[side(l)] : sk.foot[side(l)], [ex, ey] = P3(end), [tx, ty] = P3([end[0] + f[0] * 0.6, end[1] + f[1] * 0.6, end[2] + f[2] * 0.6]);
        this.line(g, ex, ey, tx, ty, 1, col);
        this.rect(g, tx - 1, ty - 1, 3, 3, col);
      }
      const [cx, cy] = P3(s.sk ? s.sk.com : sk.com);
      this.rect(g, cx - 1, cy - 1, 3, 3, s.st.ok ? "#ffffff" : "#ff4040");
    }
    if (overlay && s.drag && !canReach(s, s.drag.limb, s.drag.target) && !nearestHold(s, s.drag.limb, s.drag.target)) {
      const [tx, ty] = P(s.drag.target);
      for (let i = -2; i <= 2; i++) {
        this.rect(g, tx + i, ty + i, 1, 1, "#ff4040");
        this.rect(g, tx + i, ty - i, 1, 1, "#ff4040");
      }
    }
    if (overlay) {
      const lean = Math.tan(wall.angle * Math.PI / 180);
      this.rect(g, 2, 2, 21, 23, "#1b1f2a");
      this.rect(g, 3, 21, 19, 2, C.mat);
      for (let i = 0; i < 17; i++) this.rect(g, Math.round(9 + lean * i), 20 - i, 2, 1, C.wall);
      this.rect(g, Math.round(13 + lean * 8), 11, 2, 2, C.hair);
      this.rect(g, Math.round(13 + lean * 6), 13, 2, 5, C.shirt);
      const m = s.mus, mx = Math.max, col = (v2) => this.pumpColor(v2);
      this.rect(g, 2, 27, 21, 31, "#1b1f2a");
      this.rect(g, 11, 29, 3, 3, C.hair);
      this.rect(g, 7, 33, 4, 2, col(mx(m.latL, m.deltL)));
      this.rect(g, 14, 33, 4, 2, col(mx(m.latR, m.deltR)));
      this.rect(g, 10, 33, 5, 10, col(m.core));
      this.rect(g, 5, 34, 2, 6, col(mx(m.biL, m.triL)));
      this.rect(g, 18, 34, 2, 6, col(mx(m.biR, m.triR)));
      this.rect(g, 4, 41, 2, 6, col(s.pump.lh));
      this.rect(g, 19, 41, 2, 6, col(s.pump.rh));
      this.rect(g, 9, 44, 3, 6, col(mx(m.quadL, m.hamL)));
      this.rect(g, 13, 44, 3, 6, col(mx(m.quadR, m.hamR)));
      this.rect(g, 9, 51, 2, 5, col(m.calfL));
      this.rect(g, 14, 51, 2, 5, col(m.calfR));
    }
  }
}
export {
  GROUND_M,
  HOLD_Z,
  PALETTES,
  PPM,
  Renderer
};
//# sourceMappingURL=draw.js.map
