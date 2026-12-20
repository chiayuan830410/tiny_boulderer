const EYE_DIST = 11.2;
const EYE_H = 1.5;
const WALL_THICK = 0.25;
const MAX_YAW = 55 * Math.PI / 180;
function zoomAt(wall, y) {
  return EYE_DIST / (EYE_DIST - y * Math.sin(wall.angle * Math.PI / 180));
}
function projectWorld(wall, X, H, D, yaw) {
  const c = Math.cos(yaw), s = Math.sin(yaw), Xr = X * c - D * s, Dr = X * s + D * c, k = EYE_DIST / (EYE_DIST - Dr);
  return { x: wall.width / 2 + Xr * k, y: EYE_H + (H - EYE_H) * k };
}
function project(wall, p, z = 0, yaw = 0) {
  if (wall.angle === 0 && yaw === 0 && z === 0) return p;
  const a = wall.angle * Math.PI / 180, c = Math.cos(a), s = Math.sin(a);
  return projectWorld(wall, p.x - wall.width / 2, p.y * c - z * s, p.y * s + z * c, yaw);
}
function unproject(wall, q, yaw = 0) {
  if (wall.angle === 0 && yaw === 0) return q;
  const a = wall.angle * Math.PI / 180, ca = Math.cos(a), sa = Math.sin(a), cy = Math.cos(yaw), sy = Math.sin(yaw), cx = wall.width / 2;
  let k = 1, X = 0, y = 0;
  for (let i = 0; i < 24; i++) {
    y = (EYE_H + (q.y - EYE_H) / k) / ca;
    const D = y * sa;
    X = ((q.x - cx) / k + D * sy) / cy;
    k = EYE_DIST / (EYE_DIST - (X * sy + D * cy));
  }
  return { x: cx + X, y };
}
function flatBounds(wall, yaw = 0) {
  let x0 = Infinity, x1 = -Infinity, y0 = Infinity, top = -Infinity;
  for (const x of [0, wall.width]) for (const y of [0, wall.height]) for (const z of [0, -WALL_THICK]) {
    const f = project(wall, { x, y }, z, yaw);
    x0 = Math.min(x0, f.x);
    x1 = Math.max(x1, f.x);
    y0 = Math.min(y0, f.y);
    top = Math.max(top, f.y);
  }
  return { x0, x1, y0, top };
}
export {
  EYE_DIST,
  EYE_H,
  MAX_YAW,
  WALL_THICK,
  flatBounds,
  project,
  projectWorld,
  unproject,
  zoomAt
};
//# sourceMappingURL=persp.js.map
