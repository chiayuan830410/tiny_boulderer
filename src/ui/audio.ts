// 音效：全部用程式合成，不用音檔（SPEC 第 17 節）。瀏覽器規定要有使用者操作之後才能出聲
let ctx: AudioContext | null = null;
let enabled = true;

export function setSound(on: boolean): void { enabled = on; }
export function soundOn(): boolean { return enabled; }
/** 在使用者第一次點畫面時呼叫，讓瀏覽器允許出聲 */
export function unlockAudio(): void {
  if (!enabled) return;
  try {
    const AC = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!ctx && AC) ctx = new AC();
    if (ctx && ctx.state === 'suspended') void ctx.resume();
  } catch { /* 沒有聲音也能玩 */ }
}

function tone(freq: number, dur: number, type: OscillatorType = 'square', vol = 0.06, slide = 0, delay = 0): void {
  if (!enabled || !ctx) return;
  const t = ctx.currentTime + delay, o = ctx.createOscillator(), g = ctx.createGain();
  o.type = type; o.frequency.setValueAtTime(freq, t);
  if (slide) o.frequency.linearRampToValueAtTime(Math.max(30, freq + slide), t + dur);
  g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.0005, t + dur);
  o.connect(g).connect(ctx.destination); o.start(t); o.stop(t + dur + 0.02);
}
function noise(dur: number, vol: number, cutoff: number, delay = 0): void {
  if (!enabled || !ctx) return;
  const t = ctx.currentTime + delay, n = Math.floor(ctx.sampleRate * dur), buf = ctx.createBuffer(1, n, ctx.sampleRate), d = buf.getChannelData(0);
  for (let i = 0; i < n; i++) d[i] = Math.random() * 2 - 1;
  const src = ctx.createBufferSource(), f = ctx.createBiquadFilter(), g = ctx.createGain();
  src.buffer = buf; f.type = 'lowpass'; f.frequency.value = cutoff;
  g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.0005, t + dur);
  src.connect(f).connect(g).connect(ctx.destination); src.start(t);
}

export const sfx = {
  grab: (): void => { tone(520, 0.05, 'square', 0.05); noise(0.04, 0.05, 3000); },        // 手抓到點
  foot: (): void => { tone(150, 0.07, 'triangle', 0.1); },                                 // 腳踩到點或牆
  release: (): void => { tone(300, 0.05, 'triangle', 0.04, -120); },                       // 放手休息
  slip: (): void => { noise(0.2, 0.14, 2200); tone(240, 0.15, 'sawtooth', 0.03, -140); },  // 手腳從牆面滑掉
  warn: (): void => { tone(880, 0.06, 'square', 0.045); },                                 // 撐不住的警示
  fall: (): void => { tone(620, 0.7, 'sawtooth', 0.035, -480); noise(0.7, 0.03, 900); },   // 掉落的風聲
  thud: (v = 1): void => { noise(0.22, 0.32 * v, 280); tone(72, 0.22, 'sine', 0.28 * v, -30); }, // 落地
  top: (): void => { [523, 659, 784, 1047].forEach((f, i) => tone(f, 0.16, 'square', 0.055, 0, i * 0.11)); }, // 完攀
  click: (): void => { tone(700, 0.03, 'square', 0.035); },
};
