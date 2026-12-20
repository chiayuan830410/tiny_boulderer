import { generate } from "./generator.js?v=4cf96030f7";
import { findPath, simulate } from "./solver.js?v=4cf96030f7";
const GRADE_PEAKS = [14, 22, 31, 41, 53, 67, 85];
const MAX_GRADE = 6;
function gradeOf(t) {
  if (!t.topped) return MAX_GRADE + 1;
  const g = GRADE_PEAKS.findIndex((v) => t.peak < v);
  return g < 0 ? MAX_GRADE + 1 : g;
}
function guessP(angle, target) {
  return 1.7 * target - 1 + (angle < 0 ? 4 : angle >= 30 ? -6 : angle >= 15 ? -3.5 : 0);
}
function* searchRoute(angle, target, baseSeed, maxTries = 8) {
  let p = guessP(angle, target), best = null;
  for (let k = 0; k < maxTries; k++) {
    p = Math.max(-4, Math.min(16, Math.round(p * 2) / 2));
    const spec = { angle, p, seed: baseSeed + k * 7919 >>> 0 };
    const wall = generate(spec), path = findPath(wall);
    if (!path) {
      p -= 1;
      yield best;
      continue;
    }
    const trial = simulate(wall, path), grade = gradeOf(trial);
    const f = { spec, grade, wall, path, trial, tries: k + 1 };
    if (!best || Math.abs(grade - target) < Math.abs(best.grade - target)) best = f;
    if (grade === target) return f;
    p += (target - grade) * (Math.abs(target - grade) > 1 ? 1.5 : 1);
    yield best;
  }
  return best;
}
export {
  GRADE_PEAKS,
  MAX_GRADE,
  gradeOf,
  guessP,
  searchRoute
};
//# sourceMappingURL=grade.js.map
