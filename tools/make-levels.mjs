// 事先挑好 21 關的路線，寫進 src/gen/levels.ts。執行：node build.mjs && node tools/make-levels.mjs [只跑哪個角度]
import { writeFileSync, readFileSync, existsSync } from 'node:fs';
import { searchRoute } from '../js/gen/grade.js';
const ANGLES = [-10, 0, 20], only = process.argv[2] !== undefined ? Number(process.argv[2]) : null;
const out = existsSync('/tmp/levels.json') ? JSON.parse(readFileSync('/tmp/levels.json', 'utf8')) : {};
for (let g = 0; g <= 6; g++) for (const angle of ANGLES) {
  if (only !== null && angle !== only) continue;
  const key = `${g}:${angle}`;
  let best = null;
  for (let round = 0; round < 3 && !(best && best.grade === g); round++) {
    const it = searchRoute(angle, g, 1000 + g * 100 + (angle + 10) * 3 + round * 50021, 10);
    let r = it.next(); while (!r.done) r = it.next();
    if (r.value && (!best || Math.abs(r.value.grade - g) < Math.abs(best.grade - g))) best = r.value;
  }
  console.log(key, best ? `→ V${best.grade} p=${best.spec.p} seed=${best.spec.seed} peak=${best.trial.peak.toFixed(0)} moves=${best.path.moves.length}` : '找不到');
  if (best) { out[key] = { angle, grade: best.grade, target: g, p: best.spec.p, seed: best.spec.seed, peak: Math.round(best.trial.peak), moves: best.path.moves.length }; writeFileSync(`/tmp/levels-${only ?? 'all'}.json`, JSON.stringify(out)); }
}
