const TOWER_REAL_HEIGHT = 508;
const MODULES = 8;
const MODULE_H = 2.6;
function tower101() {
  const holds = [], ledges = [];
  const add = (x, y2, type, extra = {}) => {
    holds.push({ id: holds.length, x: Math.round(x * 100) / 100, y: Math.round(y2 * 100) / 100, type, ...extra });
  };
  const feet = (x, y2, side) => {
    add(x - side * 0.12, y2 - 1.15, "foot");
    add(x + side * 0.3, y2 - 1.45, "foot");
  };
  add(1.78, 1.85, "jug", { start: true });
  add(2.22, 1.9, "jug", { start: true });
  add(1.72, 0.4, "foot", { start: true });
  add(2.28, 0.45, "foot", { start: true });
  add(1.95, 0.85, "foot");
  add(2.1, 1.2, "foot");
  const kinds = [
    ["jug", "jug", "jug", "jug"],
    ["jug", "jug", "edge", "jug"],
    ["jug", "edge", "jug", "edge"],
    ["edge", "jug", "edge", "jug"],
    ["edge", "jug", "edge", "edge"],
    ["edge", "pocket", "jug", "edge"],
    ["edge", "edge", "pocket", "edge"],
    ["pocket", "edge", "pinch", "edge"]
  ];
  let y = 1.9;
  for (let m = 0; m < MODULES; m++) {
    const cx = 2 + (m % 2 ? 0.18 : -0.18);
    kinds[m].forEach((type, k) => {
      y += 0.46;
      const side = k % 2 ? 1 : -1, x = cx + side * 0.2;
      add(x, y, type);
      feet(x, y, side);
    });
    y += 0.5;
    add(cx - 0.24, y, "jug");
    add(cx + 0.24, y + 0.02, "jug");
    add(cx - 0.3, y - 1.1, "foot");
    add(cx + 0.3, y - 1.1, "foot");
    add(cx, y - 1.42, "foot");
    add(cx - 0.14, y + 0.04, "foot", { ledge: true });
    add(cx + 0.14, y + 0.04, "foot", { ledge: true });
    ledges.push(y);
    y += MODULE_H - 4 * 0.46 - 0.5 - 0.26;
  }
  for (let k = 0; k < 3; k++) {
    y += 0.42;
    const side = k % 2 ? 1 : -1;
    add(2 + side * 0.15, y, "jug");
    feet(2 + side * 0.15, y, side);
  }
  y += 0.4;
  add(2, y, "jug", { top: true });
  const height = Math.ceil((y + 0.45) * 2) / 2;
  return { width: 4, height, angle: 0, holds, color: 0, theme: "101", ledges, staminaScale: height / 4.5 };
}
export {
  TOWER_REAL_HEIGHT,
  tower101
};
//# sourceMappingURL=tower.js.map
