const FREE_LEVELS = 9;
const KEY = "tiny_boulderer_v1";
const blank = () => ({ best: {}, tries: {}, unlocked: 0, sound: true });
function load(gen) {
  let s = blank();
  try {
    const raw = localStorage.getItem(KEY);
    if (raw) s = { ...blank(), ...JSON.parse(raw) };
  } catch {
  }
  if (s.gen !== gen) {
    s.best = {};
    s.tries = {};
    s.gen = gen;
  }
  return s;
}
function store(s) {
  try {
    localStorage.setItem(KEY, JSON.stringify(s));
  } catch {
  }
}
const better = (x, y) => x.a < y.a || x.a === y.a && x.t < y.t;
export {
  FREE_LEVELS,
  better,
  load,
  store
};
//# sourceMappingURL=storage.js.map
