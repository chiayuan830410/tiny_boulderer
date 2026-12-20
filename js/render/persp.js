const EYE_DIST = 11.2;
const EYE_H = 1.5;
function zoomAt(wall, y) {
  const s = Math.sin(wall.angle * Math.PI / 180);
  return EYE_DIST / (EYE_DIST - y * s);
}
function project(wall, p) {
  if (wall.angle === 0) return p;
  const k = zoomAt(wall, p.y), c = Math.cos(wall.angle * Math.PI / 180), cx = wall.width / 2;
  return { x: cx + (p.x - cx) * k, y: EYE_H + (p.y * c - EYE_H) * k };
}
function unproject(wall, q) {
  if (wall.angle === 0) return q;
  const a = wall.angle * Math.PI / 180, s = Math.sin(a), c = Math.cos(a), cx = wall.width / 2;
  const y = q.y * EYE_DIST / (c * EYE_DIST + (q.y - EYE_H) * s);
  return { x: cx + (q.x - cx) / zoomAt(wall, y), y };
}
function flatBounds(wall) {
  const k = Math.max(1, zoomAt(wall, wall.height)), cx = wall.width / 2;
  return { x0: cx - wall.width / 2 * k, x1: cx + wall.width / 2 * k, top: project(wall, { x: cx, y: wall.height }).y };
}
export {
  EYE_DIST,
  EYE_H,
  flatBounds,
  project,
  unproject,
  zoomAt
};
//# sourceMappingURL=persp.js.map
