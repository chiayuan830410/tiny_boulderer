import { isHand } from "../core/types.js?v=965f31b52e";
import { limbSide, twoBone } from "../core/body.js?v=965f31b52e";
import { CROUCH_T, GRACE, SHAKE_R, TOPPLE_T, bodyJoints, canReach, limbEnd, nearestHold, reachableHolds, shakeZone } from "../core/sim.js?v=965f31b52e";
const PPM = 48;
const GROUND_M = 0.25;
const C = {
  wall: "#cdb892",
  wallDark: "#bda67d",
  seam: "#a8916a",
  nut: "#b39c74",
  mat: "#2f4a6b",
  matTop: "#3d5f88",
  gym: "#232836",
  gymLine: "#2b3142",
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
    return h.ledge ? { w: 9, h: 3 } : { w: r[0].length, h: r.length };
  }
  /** 整面牆的底圖（牆面 + 岩點），只在換牆時重畫。圖的左上角 = 牆面的左上角 */
  wallImage(wall) {
    if (this.bg && this.bgWall === wall) return this.bg;
    const W = Math.round(wall.width * PPM), H = Math.round(wall.height * PPM);
    const cv = document.createElement("canvas");
    cv.width = W;
    cv.height = H;
    const g = cv.getContext("2d");
    const a = wall.angle;
    if (wall.theme === "101") this.facade101(g, wall, W, H);
    else {
      const tone = a < 0 ? ["#d9c7a3", "#c9b48c", "#b39c74", "#bfa880"] : a === 0 ? [C.wall, C.wallDark, C.seam, C.nut] : a <= 20 ? ["#bda67f", "#ad966d", "#98825c", "#a38c64"] : ["#a8916b", "#98815b", "#836e4c", "#8e7854"];
      this.rect(g, 0, 0, W, H, tone[0]);
      const panel = Math.round(1.25 * PPM);
      for (let x = 0; x <= W; x += panel) {
        this.rect(g, x, 0, 1, H, tone[2]);
        this.rect(g, x + 1, 0, 1, H, tone[1]);
      }
      for (let y = H - panel; y > 0; y -= panel) this.rect(g, 0, y, W, 1, tone[2]);
      for (let y = 6; y < H; y += 12) for (let x = 6; x < W; x += 12) this.rect(g, x, y, 1, 1, tone[3]);
    }
    const pal = PALETTES[(wall.color ?? 0) % PALETTES.length];
    for (const hd of wall.holds) {
      if (hd.ledge) continue;
      const x = Math.round(hd.x * PPM), y = H - Math.round(hd.y * PPM), b = this.box(hd);
      this.sprite(g, this.rows(hd), x, y, pal);
      if (hd.start) {
        const tx = x + Math.ceil(b.w / 2) + 1, ty = y + Math.floor(b.h / 2);
        for (let i = 0; i < 4; i++) {
          this.rect(g, tx + i, ty - i, 1, 1, "#fff");
          this.rect(g, tx + 3 + i, ty - i, 1, 1, "#fff");
        }
      }
      if (hd.top) {
        const ty = y - Math.floor(b.h / 2) - 9;
        this.rect(g, x - 7, ty - 1, 15, 7, "#d22b2b");
        this.text(g, "TOP", x - 5, ty, "#fff");
      }
    }
    this.bg = cv;
    this.bgWall = wall;
    return cv;
  }
  /** 台北 101 的外牆：綠色玻璃帷幕、每一節頂端的平台和古錢裝飾 */
  facade101(g, wall, W, H) {
    this.rect(g, 0, 0, W, H, "#4f8f8c");
    for (let y = 0; y < H; y += 8) this.rect(g, 0, y, W, 1, "#3f7b79");
    for (let x = 0; x <= W; x += 16) this.rect(g, x, 0, 1, H, "#3f7b79");
    for (let y = 3; y < H; y += 16) for (let x = 5; x < W; x += 32) this.rect(g, x, y, 6, 3, "#6fb0aa");
    for (const ly of wall.ledges ?? []) {
      const y = H - Math.round(ly * PPM);
      this.rect(g, 0, y - 1, W, 7, "#2c5957");
      this.rect(g, 0, y - 1, W, 1, "#b8e0da");
      this.rect(g, 0, y + 6, W, 2, "#1f403f");
      for (const cx of [Math.round(W * 0.14), Math.round(W * 0.86)]) {
        this.disc(g, cx, y + 15, 5, "#c9a23a");
        this.disc(g, cx, y + 15, 3, "#2c5957");
        this.rect(g, cx - 1, y + 14, 3, 3, "#c9a23a");
      }
    }
  }
  pumpColor(p) {
    const t = Math.min(1, p / 100), mix = (a, b) => Math.round(a + (b - a) * t);
    return `rgb(${mix(239, 216)},${mix(193, 42)},${mix(154, 42)})`;
  }
  draw(s, v, t, bodyGrab, showForces = false) {
    const g = this.ctx, bw = g.canvas.width, bh = g.canvas.height, wall = s.wall;
    const px = (x) => Math.round((x - v.x0) * PPM), py = (y) => bh - Math.round((y - v.y0) * PPM);
    const P = (p) => [px(p.x), py(p.y)];
    const is101 = wall.theme === "101";
    if (is101) {
      for (let y = 0; y < bh; y += 4) {
        const alt = v.y0 + (bh - y) / PPM, k = Math.max(0, Math.min(1, alt / wall.height));
        this.rect(g, 0, y, bw, 4, `rgb(${Math.round(168 - 100 * k)},${Math.round(214 - 96 * k)},${Math.round(238 - 50 * k)})`);
      }
      for (let i = 0; i < 14; i++) {
        const cy = 2.5 + i * 1.9, cx = v.x0 + i * 37 % 11 / 11 * (v.w + 3) - 1.5 + Math.sin(t * 0.05 + i) * 0.3, X = px(cx), Y = py(cy);
        if (Y > -10 && Y < bh + 10) {
          this.rect(g, X, Y, 22, 4, "#ffffff");
          this.rect(g, X + 4, Y - 3, 12, 3, "#ffffff");
        }
      }
    } else {
      this.rect(g, 0, 0, bw, bh, C.gym);
      for (let x = (-Math.round(v.x0 * PPM) % 24 + 24) % 24; x < bw; x += 24) this.rect(g, x, 0, 1, bh, C.gymLine);
    }
    const img = this.wallImage(wall), edge = is101 ? "#2c5957" : "#1a1d27";
    g.drawImage(img, px(0), py(wall.height));
    this.rect(g, px(0) - 2, py(wall.height), 2, img.height, edge);
    this.rect(g, px(wall.width), py(wall.height), 2, img.height, edge);
    const gy = py(0);
    if (gy < bh) {
      this.rect(g, 0, gy, bw, bh - gy, is101 ? "#6b6f78" : C.mat);
      this.rect(g, 0, gy, bw, 2, is101 ? "#8a8f99" : C.matTop);
    }
    const outline = (h, col, pad) => {
      const b = this.box(h), x = px(h.x) - Math.floor(b.w / 2) - pad, y = py(h.y) - Math.floor(b.h / 2) - pad, w = b.w + pad * 2, hh = b.h + pad * 2;
      g.fillStyle = col;
      g.fillRect(x, y, w, 1);
      g.fillRect(x, y + hh - 1, w, 1);
      g.fillRect(x, y, 1, hh);
      g.fillRect(x + w - 1, y, 1, hh);
    };
    if (s.drag) {
      const limb = s.drag.limb;
      for (const hd of reachableHolds(s, limb)) outline(hd, "#ffffff", 2);
      const near = nearestHold(s, limb, s.drag.target);
      if (near) outline(near, canReach(s, limb, { x: near.x + limbSide(limb) * 0.03, y: near.y }) ? "#37e0ff" : "#ff4040", 3);
      if (isHand(limb) && s.phase === "climb") {
        const z = shakeZone(s, limb), [zx, zy] = P(z), r = Math.round(SHAKE_R * PPM);
        const inside = Math.hypot(s.drag.target.x - z.x, s.drag.target.y - z.y) <= SHAKE_R;
        g.fillStyle = inside ? "#37e0ff" : "#ffffff";
        for (let a = 0; a < 24; a += inside ? 1 : 2) {
          const an = a / 24 * Math.PI * 2 + t * 1.5;
          g.fillRect(Math.round(zx + Math.cos(an) * r), Math.round(zy + Math.sin(an) * r), 1, 1);
        }
      }
    }
    const jit = s.phase === "climb" && s.unstable > 0 ? Math.round(Math.sin(t * 70) * (1 + s.unstable / GRACE)) : 0;
    const j0 = bodyJoints(s), sh = (p) => ({ x: p.x + jit / PPM, y: p.y });
    const j = { ...j0, lh: sh(j0.lh), rh: sh(j0.rh), lf: sh(j0.lf), rf: sh(j0.rf), neck: sh(j0.neck), head: sh(j0.head) }, gy0 = gy - 1;
    const pelvis = sh(s.pelvis);
    const ends = { lh: limbEnd(s, "lh", t), rh: limbEnd(s, "rh", t), lf: limbEnd(s, "lf", t), rf: limbEnd(s, "rf", t) };
    const onWall = (l) => s.contacts[l].kind === "wall" && !(s.drag && s.drag.limb === l);
    for (const l of ["lf", "rf"]) {
      const k = twoBone(j[l], ends[l], 0.43, 0.42, limbSide(l));
      const [ax, ay] = P(j[l]), [mx, my] = P(k.mid), [ex, ey] = P(k.end);
      this.line(g, ax, ay, mx, Math.min(my, gy0), 3, C.shorts);
      this.line(g, mx, Math.min(my, gy0), ex, Math.min(ey, gy0), 2, C.skin);
      this.rect(g, ex - 1, Math.min(ey, gy0) - 1, 3, 2, C.shoe);
      if (onWall(l)) this.rect(g, ex - 2, ey + 1, 5, 1, "#8a7650");
    }
    const [plx, ply] = P(j.lf), [prx, pry] = P(j.rf), [slx, sly] = P(j.lh), [srx, sry] = P(j.rh), [bx, by] = P(pelvis), [nx, ny] = P(j.neck);
    this.line(g, bx, by, nx, ny, 5, C.shirt);
    this.line(g, slx, sly, srx, sry, 3, C.shirt);
    this.line(g, plx, ply, prx, pry, 4, C.shorts);
    for (const l of ["lh", "rh"]) {
      const k = twoBone(j[l], ends[l], 0.32, 0.35, -limbSide(l));
      const [ax, ay] = P(j[l]), [mx, my] = P(k.mid), [ex, ey] = P(k.end);
      this.line(g, ax, ay, mx, my, 2, C.skin);
      this.line(g, mx, my, ex, ey, 2, this.pumpColor(s.pump[l]));
      this.rect(g, ex - 1, ey - 1, 2, 2, C.chalk);
      if (onWall(l)) for (const [ox, oy] of [[-2, -2], [1, -2], [-2, 1], [1, 1]]) this.rect(g, ex + ox, ey + oy, 1, 1, C.chalk);
    }
    const [hx, hy] = P(j.head);
    this.rect(g, nx - 1, ny - 2, 2, 3, C.skin);
    this.disc(g, hx, hy, 4, C.hair);
    if (s.mode === "manual" && (s.phase === "pre" || s.phase === "climb")) {
      const cx = Math.round((bx + nx) / 2), cy = Math.round((by + ny) / 2), col = bodyGrab ? "#37e0ff" : "#ffffff";
      this.rect(g, cx - 3, cy, 7, 1, col);
      this.rect(g, cx, cy - 3, 1, 7, col);
    }
    const dust = (age, cx, spread, n) => {
      if (age < 0 || age >= 0.5) return;
      const k = age / 0.5;
      g.fillStyle = k < 0.6 ? "#ffffff" : "#c9d6e6";
      for (let i = 0; i < n; i++) {
        const sd = i % 2 ? 1 : -1, sp = 0.25 + i * 0.37 % 0.5;
        g.fillRect(px(cx + sd * (spread + sp * k)), gy - 1 - Math.round(Math.sin(k * Math.PI) * (2 + i % 4 * 2)), k < 0.5 ? 2 : 1, k < 0.5 ? 2 : 1);
      }
    };
    if (s.landT >= 0) {
      dust(s.landT, s.landX, 0.2, 10);
      dust(s.landT - CROUCH_T - TOPPLE_T * 0.85, (s.pelvis.x + j.neck.x) / 2, 0.35, 16);
    }
    if (showForces && s.st && s.phase === "climb") {
      for (const l of ["lh", "rh", "lf", "rf"]) {
        const f = s.st.force[l], e = s.st.effort[l];
        if (!f || e === void 0 || s.drag && s.drag.limb === l) continue;
        const col = e > 0.75 ? "#ff4040" : e > 0.4 ? "#ffb020" : "#4fe08a", [ex, ey] = P(ends[l]);
        this.line(g, ex, ey, Math.round(ex + f[0] * 30), Math.round(ey - f[1] * 30), 1, col);
        const r = Math.min(4, Math.round(Math.abs(f[2]) * 8));
        if (r > 0) {
          this.disc(g, ex, ey, r, col);
          if (f[2] >= 0) this.disc(g, ex, ey, Math.max(0, r - 1), "#1b1f2a");
        }
      }
      const [cx, cy] = P({ x: pelvis.x, y: pelvis.y + 0.15 });
      this.rect(g, cx - 1, cy - 1, 3, 3, s.st.ok ? "#ffffff" : "#ff4040");
    }
    if (s.drag && !canReach(s, s.drag.limb, s.drag.target) && !nearestHold(s, s.drag.limb, s.drag.target)) {
      const [tx, ty] = P(s.drag.target);
      for (let i = -2; i <= 2; i++) {
        this.rect(g, tx + i, ty + i, 1, 1, "#ff4040");
        this.rect(g, tx + i, ty - i, 1, 1, "#ff4040");
      }
    }
    if (!is101) {
      const lean = Math.tan(wall.angle * Math.PI / 180);
      this.rect(g, 2, 2, 21, 23, "#1b1f2a");
      this.rect(g, 3, 21, 19, 2, C.mat);
      for (let i = 0; i < 17; i++) this.rect(g, Math.round(9 + lean * i), 20 - i, 2, 1, C.wall);
      this.rect(g, Math.round(13 + lean * 8), 11, 2, 2, C.hair);
      this.rect(g, Math.round(13 + lean * 6), 13, 2, 5, C.shirt);
    }
  }
}
export {
  GROUND_M,
  PALETTES,
  PPM,
  Renderer
};
//# sourceMappingURL=draw.js.map
