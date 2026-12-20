const KEY = "tiny_boulderer_v1";
const blank = () => ({ best: {}, tries: {}, unlocked: 0, sound: true });
function load() {
  try {
    const raw = localStorage.getItem(KEY);
    if (raw) return { ...blank(), ...JSON.parse(raw) };
  } catch {
  }
  return blank();
}
function store(s) {
  try {
    localStorage.setItem(KEY, JSON.stringify(s));
  } catch {
  }
}
const better = (x, y) => x.a < y.a || x.a === y.a && x.t < y.t;
export {
  better,
  load,
  store
};
//# sourceMappingURL=storage.js.map
