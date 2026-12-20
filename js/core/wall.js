const HOLD_NAME = { jug: "\u5927\u628A\u624B\u9EDE", edge: "\u5E73\u908A", crimp: "\u5C0F\u908A", sloper: "\u659C\u9762\u9EDE", pinch: "\u634F\u9EDE", pocket: "\u6D1E\u9EDE", foot: "\u8173\u9EDE" };
const ANGLES = [-10, 0, 20, 35];
function testWall(angle = 0) {
  const hand = [
    [1.7, 1.85, "jug", "start"],
    [2.2, 1.9, "edge", "start"],
    [2.5, 2.35, "edge", "side"],
    // 側拉點：可抓的面朝右
    [1.85, 2.7, "crimp"],
    [2.45, 3.05, "sloper"],
    [1.75, 3.3, "jug"],
    [2.25, 3.7, "pinch"],
    [1.75, 3.9, "crimp"],
    [2.05, 4.2, "jug", "top"]
  ];
  const foot = [
    [1.6, 0.4, "start"],
    [2.3, 0.45, "start"],
    [1.45, 0.95],
    [2.5, 1],
    [1.9, 1.45],
    [2.65, 1.6],
    [1.4, 1.95],
    [2.1, 2.2],
    [2.6, 2.6],
    [1.45, 2.75]
  ];
  const holds = [];
  for (const [x, y, type, tag] of hand) holds.push({ id: holds.length, x, y, type, start: tag === "start", top: tag === "top", dir: tag === "side" ? 90 : 0 });
  for (const [x, y, tag] of foot) holds.push({ id: holds.length, x, y, type: "foot", start: tag === "start" });
  return { width: 4, height: 4.5, angle, holds };
}
export {
  ANGLES,
  HOLD_NAME,
  testWall
};
//# sourceMappingURL=wall.js.map
