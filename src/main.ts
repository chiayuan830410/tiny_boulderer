// 進入點：遊戲迴圈、輸入、上方資訊列（SPEC 第 4、13 節）
import { LIMBS, Limb, Vec } from './core/types.js';
import { dist } from './core/body.js';
import { ANGLES, testWall } from './core/wall.js';
import { CROUCH_T, State, TOPPLE_T, SNAP, TOP_HOLD_SECONDS, bail, handOnHold, bodyJoints, beginDrag, canPick, dragTo, endDrag, limbEnd, moveBody, newState, setMode, step } from './core/sim.js';
import { GROUND_PX, PPM, Renderer, View } from './render/draw.js';

const $ = <T extends HTMLElement>(id: string): T => document.getElementById(id) as T;
const cv = $<HTMLCanvasElement>('cv'), stage = $('stage');
const ctx = cv.getContext('2d')!;
const renderer = new Renderer(ctx);

let s: State = newState(testWall());
let view: View = { x0: 0, w: s.wall.width };
let bodyGrab: { dx: number; dy: number } | null = null;
let flash = '', flashUntil = 0;
let showForces = false;
let now = 0;

// ---- 版面：手機直拿時只顯示路線附近 2.4 公尺寬，其餘情況顯示整面牆 ----
function layout(): void {
  const hud = $('hud').offsetHeight, hint = $('hint').offsetHeight;
  const availW = window.innerWidth, availH = window.innerHeight - hud - hint;
  const phone = availW < 560 && availH > availW;
  document.body.classList.toggle('phone', phone);
  if (phone) {
    const xs = s.wall.holds.map(h => h.x), mid = (Math.min(...xs) + Math.max(...xs)) / 2, w = 2.4;
    view = { x0: Math.max(0, Math.min(s.wall.width - w, mid - w / 2)), w };
  } else view = { x0: 0, w: s.wall.width };
  const size = renderer.bufferSize(s, view);
  cv.width = size.w; cv.height = size.h;
  ctx.imageSmoothingEnabled = false;
  let scale = Math.min(availW / size.w, availH / size.h);
  if (scale >= 1) scale = Math.floor(scale);
  cv.style.width = Math.floor(size.w * scale) + 'px';
  cv.style.height = Math.floor(size.h * scale) + 'px';
  stage.style.width = cv.style.width;
}
window.addEventListener('resize', layout);

// ---- 輸入 ----
function toWorld(e: PointerEvent): Vec {
  const r = cv.getBoundingClientRect();
  return { x: view.x0 + ((e.clientX - r.left) / r.width) * view.w, y: s.wall.height - ((e.clientY - r.top) / r.height) * (cv.height / PPM) };
}
const pickRadius = (): number => (document.body.classList.contains('phone') ? 0.22 : 0.17);

function say(msg: string): void { flash = msg; flashUntil = now + 1.6; }

cv.addEventListener('pointerdown', e => {
  if (s.phase !== 'pre' && s.phase !== 'climb') return;
  const p = toWorld(e);
  let best: Limb | null = null, bd = pickRadius();
  for (const l of LIMBS) { const d = dist(limbEnd(s, l, now), p); if (d < bd) { bd = d; best = l; } }
  if (best) {
    if (beginDrag(s, best, p)) cv.setPointerCapture(e.pointerId);
    else if (!canPick(s, best)) say('牆上只剩這隻手抓著，不能放');
    return;
  }
  if (s.mode === 'manual') {
    const j = bodyJoints(s), mid = { x: (s.pelvis.x + j.neck.x) / 2, y: (s.pelvis.y + j.neck.y) / 2 };
    if (dist(mid, p) < 0.35) { bodyGrab = { dx: s.pelvis.x - p.x, dy: s.pelvis.y - p.y }; cv.setPointerCapture(e.pointerId); }
  }
});
cv.addEventListener('pointermove', e => {
  const p = toWorld(e);
  if (s.drag) dragTo(s, p);
  else if (bodyGrab) moveBody(s, { x: p.x + bodyGrab.dx, y: p.y + bodyGrab.dy });
});
const release = (): void => {
  const d = s.drag;
  if (d) {
    // 起攀前手還沒抓點就想把腳踩上去：提示順序
    if (s.phase === 'pre' && (d.limb === 'lf' || d.limb === 'rf') && !handOnHold(s) && s.wall.holds.some(h => h.start && dist(h, d.target) < SNAP)) say('先用手抓住起攀點，腳才能離地');
    endDrag(s);
  }
  bodyGrab = null;
};
cv.addEventListener('pointerup', release);
cv.addEventListener('pointercancel', release);

$('btnMode').addEventListener('click', () => { setMode(s, s.mode === 'auto' ? 'manual' : 'auto'); say(s.mode === 'auto' ? '自動模式：身體自己找位置' : '手動模式：拖身體上的十字移動重心'); });
const restart = (): void => { s = newState(s.wall, s.mode, s.attempts); bodyGrab = null; layout(); };
$('btnRetry').addEventListener('click', () => { if (s.phase === 'climb') { bail(s); bodyGrab = null; } else if (s.phase !== 'falling') restart(); }); // 在牆上按重來 = 直接墜落
$('btnAgain').addEventListener('click', restart);
// 切換牆面角度：換一面牆重新開始，嘗試次數歸零
const angleName = (a: number): string => (a < 0 ? `slab ${a}°` : a === 0 ? '垂直 0°' : `外傾 ${a}°`);
$('btnAngle').addEventListener('click', () => {
  const next = ANGLES[(ANGLES.indexOf(s.wall.angle) + 1) % ANGLES.length];
  s = newState(testWall(next), s.mode, 0); bodyGrab = null; layout();
  say(`牆面換成 ${angleName(next)}`);
});
$('btnForce').addEventListener('click', () => { showForces = !showForces; $('btnForce').classList.toggle('on', showForces); });

// ---- 上方資訊列 ----
const fmt = (t: number): string => `${Math.floor(t / 60)}:${(t % 60).toFixed(1).padStart(4, '0')}`;
function bar(id: string, v: number, danger: boolean): void {
  const el = $(id);
  el.style.width = Math.max(0, Math.min(100, v)).toFixed(1) + '%';
  const bad = danger ? v : 100 - v;
  el.style.background = bad > 80 ? '#ff4b4b' : bad > 55 ? '#ffb020' : '#4fe08a';
}
function hud(): void {
  bar('pumpL', s.pump.lh, true); bar('pumpR', s.pump.rh, true); bar('stam', s.stamina, false);
  $('time').textContent = fmt(s.time);
  $('tries').textContent = `第 ${Math.max(1, s.attempts + (s.phase === 'pre' ? 1 : 0))} 次`;
  $('btnMode').textContent = s.mode === 'auto' ? '重心：自動' : '重心：手動';
  $('btnAngle').textContent = angleName(s.wall.angle);
  let hint: string;
  if (now < flashUntil) hint = flash;
  else if (s.phase === 'pre') hint = handOnHold(s) ? '再把雙腳踩上貼白色膠帶的起攀點，就會開始計時' : '先把手拖到貼白色膠帶的起攀點（拖手掌的白點）';
  else if (s.phase === 'falling' || s.phase === 'fall') hint = s.fallReason;
  else if (s.phase === 'climb' && s.unstable > 0.08) hint = '撐不住了！快調整手腳或重心';
  else if (s.phase === 'climb' && s.slipT < 1.2) hint = '貼在牆上的手腳滑掉了';
  else if (s.topTimer > 0) hint = `穩住！${s.topTimer.toFixed(1)} / ${TOP_HOLD_SECONDS} 秒`;
  else if (s.drag && (s.drag.limb === 'lh' || s.drag.limb === 'rh')) hint = '亮白框的點搆得到；放進身體旁的虛線圈 = 手放下休息；放在牆面上 = 撐牆';
  else if (s.drag) hint = s.phase === 'climb' ? '亮白框的點搆得到；放在牆面上 = 踢牆／flag' : '亮白框的點搆得到';
  else hint = s.mode === 'manual' ? '手動模式：拖身體上的十字移動重心，再伸手腳' : '雙手抓住 TOP 點穩住 3 秒就完攀';
  $('hint').textContent = hint;
  $('hint').classList.toggle('warn', s.phase === 'climb' && s.unstable > 0.08);
  const over = s.phase === 'top' || s.phase === 'fall';
  $('result').classList.toggle('hidden', !over);
  if (over) {
    $('resTitle').textContent = s.phase === 'top' ? '完攀！' : '掉下來了';
    $('resBody').textContent = s.phase === 'top' ? `時間 ${fmt(s.time)}　第 ${s.attempts} 次嘗試　${s.moves} 個動作` : `${s.fallReason}　爬了 ${fmt(s.time)}　第 ${s.attempts} 次嘗試`;
  }
}

// ---- 迴圈：規則用固定的 1/60 秒一步，畫面跟著螢幕更新 ----
const STEP = 1 / 60;
let last = performance.now(), acc = 0;
function frame(t: number): void {
  acc += Math.min(0.1, (t - last) / 1000); last = t;
  while (acc >= STEP) { step(s, STEP); acc -= STEP; now += STEP; }
  renderer.draw(s, view, now, !!bodyGrab, showForces);
  // 落地瞬間畫面輕震
  const bump = (age: number, amp: number): number => (age >= 0 && age < 0.2 ? Math.sin(age * 90) * amp * (1 - age / 0.2) : 0);
  const shake = s.landT < 0 ? 0 : Math.round(bump(s.landT, 3) + bump(s.landT - CROUCH_T - TOPPLE_T * 0.85, 5)); // 腳著地震一下，背著地再震一下
  cv.style.transform = shake ? `translateY(${shake}px)` : '';
  hud();
  requestAnimationFrame(frame);
}
layout();
requestAnimationFrame(frame);

// 給測試用
(window as unknown as { __tb: unknown }).__tb = { get s() { return s; }, get view() { return view; }, GROUND_PX };
