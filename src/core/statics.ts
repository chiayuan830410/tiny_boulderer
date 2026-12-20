// 靜力平衡（SPEC 第 14 節）：給一組支點和重心，解出每個支點要出多少力；解不出來就是撐不住
import { HoldType, Limb } from './types.js';

export type SupportKind = 'hand' | 'foot' | 'footWall' | 'handWall';
export interface Support {
  limb: Limb;
  x: number; y: number;
  kind: SupportKind;
  type?: HoldType;  // 手抓的岩點類型
  dir?: number;     // 岩點受力方向（度）：0 朝上、90 朝右、-90 朝左、180 朝下
  legExt?: number;  // 腿的伸展比例 0～1（腿彎越深越沒力）
}
export type Vec3 = [number, number, number];
export interface Statics {
  ok: boolean;
  residual: number;                      // 力和力矩還差多少（體重倍數）；撐得住時接近 0
  overload: number;                      // 最吃力的支點超出上限多少（0 = 沒超過）
  zc: number;                            // 重心離牆面多遠（由骨架算出來，傳進來的）
  force: Partial<Record<Limb, Vec3>>;    // 每個支點對身體的力（x 右、y 沿牆面上、z 離開牆面）
  effort: Partial<Record<Limb, number>>; // 出力比例 = 力 ÷ 力量上限
  mus?: Record<string, number>;          // 每組肌群的出力比例（SPEC 第 24 節；由 sim 補上）
  weakest?: string;                      // 撐不住時，是哪組肌群超出上限
}

// 手抓岩點：橫向摩擦、往牆裡拉的能力（內凹程度）、力量上限（體重倍數）
export const HAND: Record<Exclude<HoldType, 'foot'>, { mu: number; pullIn: number; max: number }> = {
  jug: { mu: 1.0, pullIn: 2.0, max: 1.7 },
  edge: { mu: 0.5, pullIn: 1.0, max: 0.9 },
  pocket: { mu: 0.6, pullIn: 1.2, max: 0.8 },
  pinch: { mu: 0.6, pullIn: 1.2, max: 0.7 },
  crimp: { mu: 0.4, pullIn: 0.9, max: 0.7 },
  sloper: { mu: 0.5, pullIn: 0.25, max: 0.6 },
};
const HAND_W = 4;
const FOOT_MU = 0.8, FOOT_HOOK = 0.3, FOOT_MAX = 2.0;
const WALL_FOOT_MU = 0.7, WALL_HAND_MU = 0.5, WALL_HAND_MAX = 0.6;
export const HOLD_Z = 0.05;            // 岩點受力位置離牆面多遠
const TOL = 0.03;

export function maxForce(s: Support): number {
  if (s.kind === 'hand') return HAND[(s.type ?? 'edge') as Exclude<HoldType, 'foot'>].max;
  if (s.kind === 'handWall') return WALL_HAND_MAX;
  return FOOT_MAX * Math.max(0.15, Math.min(1, ((s.legExt ?? 1) - 0.28) / 0.4)); // 腿彎越深越沒力
}

/** 這個支點能出的力：拆成幾個基本方向，實際的力是它們的非負組合 */
function rays(s: Support): Vec3[] {
  if (s.kind === 'footWall' || s.kind === 'handWall') {
    const m = (s.kind === 'footWall' ? WALL_FOOT_MU : WALL_HAND_MU) / Math.SQRT2;
    return [[m, m, 1], [-m, m, 1], [m, -m, 1], [-m, -m, 1]];
  }
  if (s.kind === 'foot') return [[FOOT_MU, 1, -FOOT_HOOK], [-FOOT_MU, 1, -FOOT_HOOK], [FOOT_MU, 1, 1], [-FOOT_MU, 1, 1], [0, 0, 1]];
  const type = (s.type ?? 'edge') as Exclude<HoldType, 'foot'>, h = HAND[type];
  const a = ((s.dir ?? 0) * Math.PI) / 180, d = [Math.sin(a), Math.cos(a)], t = [Math.cos(a), -Math.sin(a)];
  const mk = (da: number, ta: number, z: number): Vec3 => [d[0] * da + t[0] * ta, d[1] * da + t[1] * ta, z];
  if (type === 'pinch') return [mk(0.6, 1, -h.pullIn), mk(0.6, -1, -h.pullIn), mk(0.6, 1, 0.3), mk(0.6, -1, 0.3)]; // 捏點：左右兩面一起夾
  return [mk(1, h.mu, -h.pullIn), mk(1, -h.mu, -h.pullIn), mk(1, h.mu, 0.5), mk(1, -h.mu, 0.5)];
}

/**
 * 解平衡。cx, cy, zc 是重心的立體位置（牆面上的左右、沿牆面的高度、離牆面多遠），由骨架算出來；angle 是牆面角度（度，外傾為正）。
 * hip：臀部能不能貼著牆面頂住（身體離牆很近時才行）。
 * 未知數：每個基本方向用多少（≥0）。條件：合力 = 0、合力矩 = 0。
 * 在可行解裡挑「各支點出力比例平方和」最小的；用座標下降法解，結果固定可重現。
 */
export function solveStatics(sup: Support[], cx: number, cy: number, angle: number, zc: number, hip = true, hang = false): Statics {
  const th = (angle * Math.PI) / 180, cg = Math.cos(th), sg = Math.sin(th);
  const cols: number[][] = [], owner: number[] = [], dirs: Vec3[] = [];
  sup.forEach((s, i) => {
    const rx = s.x - cx, ry = s.y - cy, rz = s.kind === 'footWall' || s.kind === 'handWall' ? 0 : HOLD_Z;
    for (const g of rays(s)) {
      cols.push([g[0], g[1], g[2], ry * g[2] - rz * g[1], rz * g[0] - rx * g[2], rx * g[1] - ry * g[0]]);
      owner.push(i); dirs.push(g);
    }
  });
  // 臀部／大腿可以貼著牆面頂住（只有垂直牆面的推力、沒有摩擦），作用在重心的位置，所以不產生力矩
  const nR = cols.length, iHip = nR, n = nR + (hip ? 1 : 0);
  if (hip) cols.push([0, 0, 1, 0, 0, 0]);
  const b = [0, cg, -sg, -zc * cg, 0, 0]; // 力矩是對「重心在牆面上的投影點」算的，重心離牆的距離讓重力多出一個力矩
  const hi = new Float64Array(n).fill(10);
  // 分配力的原則：整體出力最小，而且手的出力算得比腳貴（HAND_W 倍）——腿比手有力又耐久，能用腳撐的就不用手拉（SPEC 24.4）
  const fmax = sup.map(maxForce), w = fmax.map((f, i) => ((sup[i].kind === 'hand' || sup[i].kind === 'handWall') !== hang ? HAND_W : 1) / (f * f)); // hang：反過來，腳算貴——體重掛在手上、腿放鬆（SPEC 24.4b）
  const RHO = 30, A = new Float64Array(n * 6);
  for (let j = 0; j < n; j++) for (let k = 0; k < 6; k++) A[j * 6 + k] = cols[j][k];
  const AtA = new Float64Array(n * n);
  for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) { let v = 0; for (let k = 0; k < 6; k++) v += A[i * 6 + k] * A[j * 6 + k]; AtA[i * n + j] = v * RHO; }
  const Q = new Float64Array(n * n), x = new Float64Array(n), c = new Float64Array(n), u = new Float64Array(6), r = new Float64Array(6);
  let force: Vec3[] = [], effort: number[] = [], res = 1;

  for (let round = 0; round < 4; round++) {
    Q.set(AtA);
    for (let i = 0; i < nR; i++) for (let j = 0; j < nR; j++) if (owner[i] === owner[j]) Q[i * n + j] += w[owner[i]] * (dirs[i][0] * dirs[j][0] + dirs[i][1] * dirs[j][1] + dirs[i][2] * dirs[j][2]);
    if (hip) Q[iHip * n + iHip] += 0.05; // 臀部頂牆幾乎不費力
    for (let i = 0; i < n; i++) Q[i * n + i] += 1e-6;
    x.fill(0); u.fill(0);
    for (let outer = 0; outer < 40; outer++) {
      for (let j = 0; j < n; j++) { let v = 0; for (let k = 0; k < 6; k++) v += A[j * 6 + k] * (b[k] - u[k]); c[j] = v * RHO; }
      for (let sweep = 0; sweep < 25; sweep++) {
        let moved = 0;
        for (let j = 0; j < n; j++) {
          let g = -c[j];
          const row = j * n;
          for (let k = 0; k < n; k++) g += Q[row + k] * x[k];
          const nx = Math.max(0, Math.min(hi[j], x[j] - g / Q[row + j]));
          moved = Math.max(moved, Math.abs(nx - x[j]));
          x[j] = nx;
        }
        if (moved < 1e-7) break;
      }
      let rr = 0, du = 0;
      for (let k = 0; k < 6; k++) { let v = -b[k]; for (let j = 0; j < n; j++) v += A[j * 6 + k] * x[j]; r[k] = v; u[k] += v; rr += v * v; du = Math.max(du, Math.abs(v)); }
      res = Math.sqrt(rr);
      if (du < 1e-5) break;
    }
    force = sup.map(() => [0, 0, 0] as Vec3);
    for (let j = 0; j < nR; j++) { const f = force[owner[j]]; f[0] += dirs[j][0] * x[j]; f[1] += dirs[j][1] * x[j]; f[2] += dirs[j][2] * x[j]; }
    effort = force.map((f, i) => Math.hypot(f[0], f[1], f[2]) / fmax[i]);
    // 有支點超過上限：加重它的權重再解一次，看能不能把力分給別的支點
    let over = false;
    effort.forEach((e, i) => { if (e > 1.001) { w[i] *= (e * 1.4) ** 2; over = true; } });
    if (!over || res > TOL) break;
  }
  const overload = Math.max(0, ...effort.map(e => e - 1));
  const out: Statics = { ok: res <= TOL && overload <= 0.02, residual: res, overload, zc, force: {}, effort: {} };
  sup.forEach((s, i) => { out.force[s.limb] = force[i]; out.effort[s.limb] = effort[i]; });
  return out;
}
