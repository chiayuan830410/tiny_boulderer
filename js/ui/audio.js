let ctx = null;
let enabled = true;
function setSound(on) {
  enabled = on;
}
function soundOn() {
  return enabled;
}
function unlockAudio() {
  if (!enabled) return;
  try {
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!ctx && AC) ctx = new AC();
    if (ctx && ctx.state === "suspended") void ctx.resume();
  } catch {
  }
}
function tone(freq, dur, type = "square", vol = 0.06, slide = 0, delay = 0) {
  if (!enabled || !ctx) return;
  const t = ctx.currentTime + delay, o = ctx.createOscillator(), g = ctx.createGain();
  o.type = type;
  o.frequency.setValueAtTime(freq, t);
  if (slide) o.frequency.linearRampToValueAtTime(Math.max(30, freq + slide), t + dur);
  g.gain.setValueAtTime(vol, t);
  g.gain.exponentialRampToValueAtTime(5e-4, t + dur);
  o.connect(g).connect(ctx.destination);
  o.start(t);
  o.stop(t + dur + 0.02);
}
function noise(dur, vol, cutoff, delay = 0) {
  if (!enabled || !ctx) return;
  const t = ctx.currentTime + delay, n = Math.floor(ctx.sampleRate * dur), buf = ctx.createBuffer(1, n, ctx.sampleRate), d = buf.getChannelData(0);
  for (let i = 0; i < n; i++) d[i] = Math.random() * 2 - 1;
  const src = ctx.createBufferSource(), f = ctx.createBiquadFilter(), g = ctx.createGain();
  src.buffer = buf;
  f.type = "lowpass";
  f.frequency.value = cutoff;
  g.gain.setValueAtTime(vol, t);
  g.gain.exponentialRampToValueAtTime(5e-4, t + dur);
  src.connect(f).connect(g).connect(ctx.destination);
  src.start(t);
}
const sfx = {
  grab: () => {
    tone(520, 0.05, "square", 0.05);
    noise(0.04, 0.05, 3e3);
  },
  // 手抓到點
  foot: () => {
    tone(150, 0.07, "triangle", 0.1);
  },
  // 腳踩到點或牆
  release: () => {
    tone(300, 0.05, "triangle", 0.04, -120);
  },
  // 放手休息
  slip: () => {
    noise(0.2, 0.14, 2200);
    tone(240, 0.15, "sawtooth", 0.03, -140);
  },
  // 手腳從牆面滑掉
  warn: () => {
    tone(880, 0.06, "square", 0.045);
  },
  // 撐不住的警示
  fall: () => {
    tone(620, 0.7, "sawtooth", 0.035, -480);
    noise(0.7, 0.03, 900);
  },
  // 掉落的風聲
  thud: (v = 1) => {
    noise(0.22, 0.32 * v, 280);
    tone(72, 0.22, "sine", 0.28 * v, -30);
  },
  // 落地
  top: () => {
    [523, 659, 784, 1047].forEach((f, i) => tone(f, 0.16, "square", 0.055, 0, i * 0.11));
  },
  // 完攀
  click: () => {
    tone(700, 0.03, "square", 0.035);
  }
};
export {
  setSound,
  sfx,
  soundOn,
  unlockAudio
};
//# sourceMappingURL=audio.js.map
