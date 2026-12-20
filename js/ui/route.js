import { testWall } from "../core/wall.js?v=965f31b52e";
import { tower101 } from "../core/tower.js?v=965f31b52e";
import { GEN_VERSION, generate } from "../gen/generator.js?v=965f31b52e";
import { LEVELS } from "../gen/levels.js?v=965f31b52e";
const angleName = (a) => a < 0 ? `slab ${a}\xB0` : a === 0 ? "\u5782\u76F4" : `\u5916\u50BE ${a}\xB0`;
function wallOf(r) {
  if (r.kind === "level") {
    const l = LEVELS[r.idx];
    return generate({ angle: l.angle, p: l.p, seed: l.seed });
  }
  if (r.kind === "free") return generate(r.spec);
  if (r.kind === "tower") return tower101();
  return testWall(r.angle);
}
function labelOf(r) {
  if (r.kind === "level") {
    const l = LEVELS[r.idx];
    return `\u7B2C ${r.idx + 1} \u95DC\u3000V${l.grade} ${angleName(l.angle)}`;
  }
  if (r.kind === "free") return `\u81EA\u7531\u3000V${r.grade} ${angleName(r.spec.angle)}\u3000\u7A2E\u5B50 ${r.spec.seed}`;
  if (r.kind === "tower") return "\u7279\u5225\u95DC\u3000\u53F0\u5317 101";
  return `\u7DF4\u7FD2\u7246\u3000${angleName(r.angle)}`;
}
function keyOf(r) {
  if (r.kind === "level") return `L${r.idx}`;
  if (r.kind === "free") return `F${GEN_VERSION}_${r.spec.angle}_${Math.round(r.spec.p * 2)}_${r.spec.seed}_${r.grade}`;
  if (r.kind === "tower") return "T101";
  return `P${r.angle}`;
}
function parseKey(k) {
  let m;
  if ((m = k.match(/^L(\d+)$/)) && +m[1] < LEVELS.length) return { kind: "level", idx: +m[1] };
  if (k === "T101") return { kind: "tower" };
  if ((m = k.match(/^F(\d+)_(-?\d+)_(-?\d+)_(\d+)_(\d+)$/)) && +m[1] === GEN_VERSION) return { kind: "free", spec: { angle: +m[2], p: +m[3] / 2, seed: +m[4] }, grade: +m[5] };
  return null;
}
const shareable = (r) => r.kind !== "practice";
function shareUrl(r, result) {
  const u = new URL(location.href);
  u.search = "";
  u.hash = "";
  u.searchParams.set("r", keyOf(r));
  if (result) u.searchParams.set("s", `${result.a}x${Math.round(result.t * 10)}`);
  return u.toString();
}
function readUrl() {
  const q = new URLSearchParams(location.search), r = q.get("r");
  const route = r ? parseKey(r) : null;
  if (!route) return null;
  const m = (q.get("s") ?? "").match(/^(\d+)x(\d+)$/);
  return { route, challenge: m ? { a: +m[1], t: +m[2] / 10 } : null };
}
export {
  angleName,
  keyOf,
  labelOf,
  parseKey,
  readUrl,
  shareUrl,
  shareable,
  wallOf
};
//# sourceMappingURL=route.js.map
