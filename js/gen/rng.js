class Rng {
  constructor(seed) {
    this.a = seed >>> 0;
  }
  next() {
    this.a = this.a + 1831565813 >>> 0;
    let t = this.a;
    t = Math.imul(t ^ t >>> 15, t | 1);
    t ^= t + Math.imul(t ^ t >>> 7, t | 61);
    return ((t ^ t >>> 14) >>> 0) / 4294967296;
  }
  range(lo, hi) {
    return lo + (hi - lo) * this.next();
  }
  chance(p) {
    return this.next() < p;
  }
  /** 依權重抽一個 */
  pick(items, weights) {
    let sum = 0;
    for (const w of weights) sum += w;
    let r = this.next() * sum;
    for (let i = 0; i < items.length; i++) {
      r -= weights[i];
      if (r < 0) return items[i];
    }
    return items[items.length - 1];
  }
}
export {
  Rng
};
//# sourceMappingURL=rng.js.map
