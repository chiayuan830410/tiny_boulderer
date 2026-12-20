// 進入點：選單、遊戲迴圈、輸入、鏡頭、資訊列、成績與分享（SPEC 第 4、13、16、17、19 節）
import { LIMBS, Limb, Vec } from './core/types.js';
import { dist } from './core/body.js';
import { ANGLES } from './core/wall.js';
import { CROUCH_T, SNAP, State, TOPPLE_T, TOP_HOLD_SECONDS, bail, beginDrag, canPick, dragTo, endDrag, handOnHold, moveBody, newState, setMode, step, armFatigue } from './core/sim.js';
import { LEVELS } from './gen/levels.js';
import { searchRoute } from './gen/grade.js';
import { GROUND_M, PPM, Renderer, View } from './render/draw.js';
import { MAX_YAW, flatBounds, project, unproject } from './render/persp.js';
import { setSound, sfx, unlockAudio } from './ui/audio.js';
import { Best, FREE_LEVELS, better, load, store } from './ui/storage.js';
import { GEN_VERSION } from './gen/generator.js';
import { Route, angleName, keyOf, labelOf, readUrl, shareUrl, shareable, wallOf } from './ui/route.js';

const $ = <T extends HTMLElement>(id: string): T => document.getElementById(id) as T;
const cv = $<HTMLCanvasElement>('cv'), stage = $('stage'), loupe = $<HTMLCanvasElement>('loupe');
const ctx = cv.getContext('2d')!, lctx = loupe.getContext('2d')!;
const renderer = new Renderer(ctx);
// 實驗（SPEC 第 21 節）：電腦多一個側面圖；手機可以用陀螺儀轉視角
const cv2 = $<HTMLCanvasElement>('cv2'), ctx2 = cv2.getContext('2d')!, renderer2 = new Renderer(ctx2);
const SIDE_YAW = -Math.PI / 2; // 側面圖：從左側看，人在牆的右邊
let view2: View = { x0: 0, y0: 0, w: 3, h: 4.75 }, sideOn = false;
const GYRO_GAIN = 2.5, GYRO_WINDOW = 8; // 手機傾斜 1° 視角轉幾度；取最近幾筆感應資料平均
const gyroBuf: number[] = [];
let yaw = 0, yawTarget = 0, gyroOn = false, gyroBase: number | null = null, gyroSeen = false;
const save = load(GEN_VERSION);
setSound(save.sound);

let route: Route = { kind: 'practice', angle: 0 };
let s: State = newState(wallOf(route));
let challenge: Best | null = null; // 從挑戰連結進來時，要打敗的成績
let lastResult: Best | null = null; // 這一趟完攀的成績
let view: View = { x0: 0, y0: -GROUND_M, w: 4, h: 4.75 };
let scale = 3, phone = false;
let bodyGrab: { dx: number; dy: number } | null = null;
let touchDrag = false, pointer: { x: number; y: number } = { x: 0, y: 0 };
let flash = '', flashUntil = 0, now = 0, showForces = false, inMenu = true, resultShown = false;

const clamp = (v: number, lo: number, hi: number): number => Math.max(lo, Math.min(hi, v));
function say(msg: string, sec = 1.8): void { flash = msg; flashUntil = now + sec; }
const fmt = (t: number): string => `${Math.floor(t / 60)}:${(t % 60).toFixed(1).padStart(4, '0')}`;
const fmtBest = (b: Best): string => `第 ${b.a} 次完攀　${fmt(b.t)}`;

// ---------- 版面與鏡頭：畫布鋪滿可用的空間，牆太大時鏡頭跟著人走 ----------
function layout(): void {
  const w = stage.clientWidth, h = stage.clientHeight;
  if (!w || !h) return;
  phone = w < 560;
  document.body.classList.toggle('phone', phone);
  const wallH = Math.min(flatBounds(s.wall).top, 4.7) + GROUND_M + 0.05;
  scale = clamp(phone ? Math.round(w / (2.7 * PPM)) : Math.floor(h / (wallH * PPM)), 1, 6);
  // 電腦夠寬時，右邊切一塊畫側面圖
  sideOn = !phone && w >= 760;
  let sideW = 0;
  if (sideOn) {
    const fb2 = flatBounds(s.wall, SIDE_YAW), x0 = fb2.x0 - 0.35, x1 = fb2.x1 + 1.5;
    sideW = Math.min(Math.floor(w * 0.42), Math.ceil((x1 - x0) * PPM * scale));
    cv2.width = Math.ceil(sideW / scale); cv2.height = Math.ceil(h / scale);
    cv2.style.width = cv2.width * scale + 'px'; cv2.style.height = cv2.height * scale + 'px';
    ctx2.imageSmoothingEnabled = false;
    view2 = { x0, y0: -GROUND_M, w: cv2.width / PPM, h: cv2.height / PPM };
  }
  cv2.classList.toggle('hidden', !sideOn);
  const mainW = w - sideW;
  cv.width = Math.ceil(mainW / scale); cv.height = Math.ceil(h / scale);
  cv.style.width = cv.width * scale + 'px'; cv.style.height = cv.height * scale + 'px';
  ctx.imageSmoothingEnabled = false;
  view.w = cv.width / PPM; view.h = cv.height / PPM;
  const t = camTarget(); view.x0 = t.x; view.y0 = t.y;
}
function camTarget(): Vec {
  // 都用畫面上的位置算（牆有透視時，牆頂會比較寬或比較窄）
  const wall = s.wall, fb = flatBounds(wall, yaw), width = fb.x1 - fb.x0;
  let f = project(wall, { x: s.pelvis.x, y: s.pelvis.y + 0.35 }, 0.3, yaw);
  if (s.drag) { const t = project(wall, s.drag.target, 0, yaw); f = { x: f.x + (t.x - f.x) * 0.25, y: f.y + (t.y - f.y) * 0.25 }; }
  const x = view.w >= width ? fb.x0 + (width - view.w) / 2 : clamp(f.x - view.w / 2, fb.x0 - 0.15, fb.x1 - view.w + 0.15);
  const y = view.h >= fb.top + GROUND_M ? -GROUND_M : clamp(f.y - view.h * 0.42, -GROUND_M, fb.top - view.h + 0.1);
  return { x, y };
}
window.addEventListener('resize', layout);

// ---------- 開始一條線 ----------
function startRoute(r: Route, keepChallenge = false): void {
  route = r;
  if (!keepChallenge) challenge = null;
  s = newState(wallOf(r), s.mode, save.tries[keyOf(r)] ?? 0);
  bodyGrab = null; lastResult = null; resultShown = false; inMenu = false;
  $('menu').classList.add('hidden'); $('result').classList.add('hidden');
  $('btnAngle').classList.toggle('hidden', r.kind !== 'practice');
  $('label').textContent = labelOf(r);
  layout();
  prev = snapshot();
  if (challenge) say(`要打敗的成績：${fmtBest(challenge)}`, 5);
}
function restart(): void { startRoute(route, true); }

// ---------- 輸入 ----------
/** 螢幕上的位置 → 畫面座標（公尺） */
function toFlat(e: { clientX: number; clientY: number }): Vec {
  const r = cv.getBoundingClientRect();
  return { x: view.x0 + ((e.clientX - r.left) / r.width) * view.w, y: view.y0 + (1 - (e.clientY - r.top) / r.height) * view.h };
}
/** 螢幕上的位置 → 牆面上的位置（反算透視和視角） */
const toWorld = (e: { clientX: number; clientY: number }): Vec => unproject(s.wall, toFlat(e), yaw);
/** 牆面上的位置 → 螢幕上的位置（測試用） */
function toScreen(p: Vec): Vec {
  return flatToScreen(project(s.wall, p, 0, yaw));
}
function flatToScreen(f: Vec): Vec {
  const r = cv.getBoundingClientRect();
  return { x: r.left + ((f.x - view.x0) / view.w) * r.width, y: r.top + (1 - (f.y - view.y0) / view.h) * r.height };
}
const capture = (e: PointerEvent): void => { try { cv.setPointerCapture(e.pointerId); } catch { /* 沒抓到也沒關係 */ } };
const pickRadius = (): number => (phone ? 0.24 : 0.17);

cv.addEventListener('pointerdown', e => {
  unlockAudio();
  if (inMenu || (s.phase !== 'pre' && s.phase !== 'climb')) return;
  const p = toWorld(e), f = toFlat(e);
  let best: Limb | null = null, bd = pickRadius();
  for (const l of LIMBS) { const d = dist(renderer.ends[l], f); if (d < bd) { bd = d; best = l; } } // 用畫面上的位置比，手腳離牆有遠近也點得到
  if (best) {
    if (beginDrag(s, best, p)) { capture(e); touchDrag = e.pointerType !== 'mouse'; pointer = { x: e.clientX, y: e.clientY }; }
    else if (!canPick(s, best)) say('只剩這隻手抓著，放掉會撐不住');
    return;
  }
  if (s.mode === 'manual') {
    if (dist(renderer.torso, f) < 0.35) { bodyGrab = { dx: s.pelvis.x - p.x, dy: s.pelvis.y - p.y }; capture(e); }
  }
});
cv.addEventListener('pointermove', e => {
  const p = toWorld(e);
  pointer = { x: e.clientX, y: e.clientY };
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
  bodyGrab = null; touchDrag = false;
};
cv.addEventListener('pointerup', release);
cv.addEventListener('pointercancel', release);

const on = (id: string, fn: () => void): void => $(id).addEventListener('click', () => { unlockAudio(); sfx.click(); fn(); });
on('btnMode', () => { setMode(s, s.mode === 'auto' ? 'manual' : 'auto'); say(s.mode === 'auto' ? '自動模式：身體自己找最省力的位置' : '手動模式：拖身體上的十字移動重心'); });
on('btnRetry', () => { if (s.phase === 'climb') { bail(s); bodyGrab = null; } else if (s.phase !== 'falling') restart(); }); // 在牆上按重來 = 直接墜落
on('btnAgain', restart);
on('btnAngle', () => { if (route.kind !== 'practice') return; const next = ANGLES[(ANGLES.indexOf(route.angle) + 1) % ANGLES.length]; startRoute({ kind: 'practice', angle: next }); say(`牆面換成 ${angleName(next)}`); });
on('btnForce', () => { showForces = !showForces; $('btnForce').classList.toggle('on', showForces); });
on('btnSound', () => { save.sound = !save.sound; setSound(save.sound); store(save); unlockAudio(); $('btnSound').textContent = save.sound ? '音效：開' : '音效：關'; });
// 陀螺儀視角（手機）：左右傾斜手機就轉視角
function onTilt(e: DeviceOrientationEvent): void {
  if (!gyroOn || e.gamma === null) return;
  gyroSeen = true;
  // 移動視窗平均：取最近 GYRO_WINDOW 筆的平均，感應器的抖動才不會直接變成畫面在抖（SPEC 21.3）
  gyroBuf.push(e.gamma); if (gyroBuf.length > GYRO_WINDOW) gyroBuf.shift();
  const avg = gyroBuf.reduce((a, b) => a + b, 0) / gyroBuf.length;
  if (gyroBase === null) gyroBase = avg;
  yawTarget = clamp(((avg - gyroBase) * GYRO_GAIN * Math.PI) / 180, -MAX_YAW, MAX_YAW);
}
on('btnView', () => {
  if (gyroOn) { gyroOn = false; yawTarget = 0; window.removeEventListener('deviceorientation', onTilt); $('btnView').classList.remove('on'); say('視角回到正面'); return; }
  const start = (): void => {
    gyroOn = true; gyroBase = null; gyroSeen = false; gyroBuf.length = 0;
    window.addEventListener('deviceorientation', onTilt);
    $('btnView').classList.add('on'); say('左右傾斜手機可以轉視角；再按一次回正面', 3);
    setTimeout(() => { if (gyroOn && !gyroSeen) say('這台裝置沒有提供傾斜感應的資料', 3); }, 1500);
  };
  const DOE = (window as unknown as { DeviceOrientationEvent?: { requestPermission?: () => Promise<string> } }).DeviceOrientationEvent;
  if (!DOE) { say('這台裝置沒有傾斜感應'); return; }
  // iPhone 要先問權限；問不到也先試著收資料，1.5 秒內沒有資料才提示
  if (typeof DOE.requestPermission === 'function') DOE.requestPermission().then(r => (r === 'denied' ? say('沒有取得感應的權限，請到瀏覽器設定裡允許動作與方向') : start()), () => start());
  else start();
});
if (!('ontouchstart' in window) && !(navigator.maxTouchPoints > 0)) $('btnView').classList.add('hidden'); // 沒有觸控的裝置不顯示
on('btnMenu', () => openMenu());
on('btnMenu2', () => openMenu());
on('btnNext', () => { if (route.kind === 'level' && route.idx + 1 < LEVELS.length) startRoute({ kind: 'level', idx: route.idx + 1 }); });
on('btnShare', () => {
  const url = shareUrl(route, lastResult);
  const done = (): void => { $('btnShare').textContent = '已複製連結'; setTimeout(() => { $('btnShare').textContent = '複製挑戰連結'; }, 1500); };
  if (navigator.clipboard) navigator.clipboard.writeText(url).then(done, () => window.prompt('複製這個連結：', url)); else window.prompt('複製這個連結：', url);
});

// ---------- 選單 ----------
function openMenu(): void {
  inMenu = true; bodyGrab = null; s.drag = null;
  const cols = ['slab −10°', '垂直', '外傾 20°'];
  let html = '<div class="lvhead"><span></span>' + cols.map(c => `<span>${c}</span>`).join('') + '</div>';
  for (let g = 0; g < 7; g++) {
    html += `<div class="lvrow"><span class="g">V${g}</span>`;
    for (let c = 0; c < 3; c++) {
      const i = g * 3 + c, b = save.best['L' + i], locked = i > Math.max(save.unlocked, FREE_LEVELS - 1);
      html += `<button class="lv ${b ? 'done' : ''}" data-lv="${i}" ${locked ? 'disabled' : ''}>${locked ? '鎖' : b ? `✓ ${b.a} 次<br>${fmt(b.t)}` : `${i + 1}`}</button>`;
    }
    html += '</div>';
  }
  $('levels').innerHTML = html;
  $('btnSound').textContent = save.sound ? '音效：開' : '音效：關';
  $('genMsg').textContent = '';
  $('menu').classList.remove('hidden'); $('result').classList.add('hidden');
}
$('levels').addEventListener('click', e => {
  const b = (e.target as HTMLElement).closest('button[data-lv]') as HTMLButtonElement | null;
  if (b && !b.disabled) { unlockAudio(); sfx.click(); startRoute({ kind: 'level', idx: +b.dataset.lv! }); }
});
on('btnPractice', () => startRoute({ kind: 'practice', angle: 0 }));
// 自由模式：一步一步試，每一步之間讓畫面更新
let genBusy = false;
on('btnGen', () => {
  if (genBusy) return;
  const angle = +$<HTMLSelectElement>('selAngle').value, target = +$<HTMLSelectElement>('selGrade').value;
  const typed = $<HTMLInputElement>('inSeed').value.trim();
  const seed = /^\d+$/.test(typed) ? +typed % 4294967296 : Math.floor(Math.random() * 1e6);
  const it = searchRoute(angle, target, seed, 6);
  genBusy = true; let n = 0;
  const tick = (): void => {
    n++;
    $('genMsg').textContent = `生成中…第 ${n} 次嘗試（求解器正在試爬，外傾牆會比較久）`;
    setTimeout(() => {
      const r = it.next();
      if (!r.done) return tick();
      genBusy = false;
      const f = r.value;
      if (!f) { $('genMsg').textContent = '這組條件找不到爬得完的線，換個種子碼或難度再試'; return; }
      $('genMsg').textContent = '';
      startRoute({ kind: 'free', spec: f.spec, grade: f.grade });
      if (f.grade !== target) say(`湊不到 V${target}，這條算出來是 V${f.grade}`, 4);
    }, 30);
  };
  tick();
});

// ---------- 音效：比較前後兩格的狀態 ----------
type Snap = { c: string[]; phase: string; landT: number; slipT: number };
const snapshot = (): Snap => ({ c: LIMBS.map(l => { const c = s.contacts[l]; return c.kind === 'hold' ? 'h' + c.id : c.kind === 'wall' ? `w${c.x},${c.y}` : c.kind; }), phase: s.phase, landT: s.landT, slipT: s.slipT });
let prev: Snap = snapshot(), warnAt = 0;
function sounds(): void {
  const cur = snapshot();
  LIMBS.forEach((l, i) => {
    if (cur.c[i] === prev.c[i] || cur.phase === 'falling' || cur.phase === 'fall') return;
    const hand = l === 'lh' || l === 'rh';
    if (cur.c[i][0] === 'h') hand ? sfx.grab() : sfx.foot();
    else if (cur.c[i][0] === 'w') sfx.foot();
    else if (cur.c[i] === 'free' && prev.c[i] !== 'free') cur.slipT < 0.1 ? sfx.slip() : sfx.release();
  });
  if (cur.phase === 'falling' && prev.phase === 'climb') sfx.fall();
  if (cur.landT >= 0 && prev.landT < 0) sfx.thud(0.7);
  const lie = CROUCH_T + TOPPLE_T * 0.85;
  if (cur.landT >= lie && prev.landT < lie && prev.landT >= 0) sfx.thud(1);
  if (cur.phase === 'top' && prev.phase !== 'top') sfx.top();
  if (s.phase === 'climb' && s.unstable > 0.05 && now > warnAt) { sfx.warn(); warnAt = now + 0.18; }
  prev = cur;
}

// ---------- 成績 ----------
function finish(): void {
  const key = keyOf(route), topped = s.phase === 'top';
  let msg: string;
  if (topped) {
    lastResult = { a: s.attempts, t: Math.round(s.time * 10) / 10 };
    const old = save.best[key];
    if (!old || better(lastResult, old)) save.best[key] = lastResult;
    save.tries[key] = 0;
    if (route.kind === 'level') save.unlocked = Math.max(save.unlocked, Math.min(LEVELS.length - 1, route.idx + 1));
    msg = `${fmtBest(lastResult)}　${s.moves} 個動作`;
    if (challenge) msg += better(lastResult, challenge) ? `<br>贏了！對方是${fmtBest(challenge)}` : `<br>還沒贏：對方是${fmtBest(challenge)}`;
    else if (old && !better(lastResult, old)) msg += `<br>你的最佳：${fmtBest(old)}`;
  } else {
    save.tries[key] = s.attempts;
    msg = `${s.fallReason}　爬了 ${fmt(s.time)}　第 ${s.attempts} 次嘗試`;
  }
  store(save);
  $('resTitle').textContent = topped ? '完攀！' : '掉下來了';
  $('resBody').innerHTML = msg;
  $('btnNext').classList.toggle('hidden', !(topped && route.kind === 'level' && route.idx + 1 < LEVELS.length));
  $('btnShare').classList.toggle('hidden', !shareable(route));
  $('result').classList.remove('hidden');
}

// ---------- 資訊列 ----------
function bar(id: string, v: number, danger: boolean): void {
  const el = $(id);
  el.style.width = clamp(v, 0, 100).toFixed(1) + '%';
  const bad = danger ? v : 100 - v;
  el.style.background = bad > 80 ? '#ff4b4b' : bad > 55 ? '#ffb020' : '#4fe08a';
}
function hud(): void {
  // 左手、右手：該側手臂最累的肌群（SPEC 24.5）
  bar('pumpL', armFatigue(s, 'l'), true); bar('pumpR', armFatigue(s, 'r'), true); bar('stam', s.stamina, false);
  $('time').textContent = fmt(s.time);
  $('tries').textContent = `第 ${Math.max(1, s.attempts + (s.phase === 'pre' ? 1 : 0))} 次`;
  $('btnMode').textContent = s.mode === 'auto' ? '重心：自動' : '重心：手動';
  if (route.kind === 'practice') $('btnAngle').textContent = angleName(route.angle);
  const warn = s.phase === 'climb' && s.unstable > 0.08;
  let hint: string;
  if (now < flashUntil) hint = flash;
  else if (s.phase === 'pre') hint = handOnHold(s) ? '再把雙腳踩上貼白色膠帶的起攀點，就會開始計時' : '先把手拖到貼白色膠帶的起攀點（拖手掌的白點）';
  else if (s.phase === 'falling' || s.phase === 'fall') hint = s.fallReason;
  else if (warn) hint = '撐不住了！快調整手腳或重心';
  else if (s.phase === 'climb' && s.slipT < 1.2) hint = '貼在牆上的手腳滑掉了';
  else if (s.topTimer > 0) hint = `穩住！${s.topTimer.toFixed(1)} / ${TOP_HOLD_SECONDS} 秒`;
  else if (s.drag && (s.drag.limb === 'lh' || s.drag.limb === 'rh')) hint = '亮白框的點搆得到；放進虛線圈 = 手放下休息；放在牆面上 = 撐牆';
  else if (s.drag) hint = s.phase === 'climb' ? '亮白框的點搆得到；放在牆面上 = 踢牆／flag' : '亮白框的點搆得到';
  else hint = s.mode === 'manual' ? '手動模式：拖身體上的十字移動重心，再伸手腳' : '雙手抓住 TOP 點穩住 3 秒就完攀';
  $('hint').textContent = hint;
  $('hint').classList.toggle('warn', warn);
  if ((s.phase === 'top' || s.phase === 'fall') && !resultShown) { resultShown = true; finish(); }
}

// ---------- 放大鏡：手機上手指會擋住要抓的點，所以在旁邊放大顯示拖曳的位置 ----------
let loupeCorner = -1; // 放大鏡現在在哪個角落：0 左上、1 右上、2 左下、3 右下；-1 還沒出現
function drawLoupe(): void {
  const show = !!s.drag && touchDrag;
  loupe.classList.toggle('hidden', !show);
  if (!show || !s.drag) { loupeCorner = -1; return; }
  const size = loupe.clientWidth || 264, R = Math.max(12, Math.round(size / (scale * 2)));
  if (loupe.width !== R) { loupe.width = R; loupe.height = R; }
  lctx.imageSmoothingEnabled = false;
  const ft = project(s.wall, s.drag.target, 0, yaw), tx = Math.round((ft.x - view.x0) * PPM), ty = cv.height - Math.round((ft.y - view.y0) * PPM);
  lctx.fillStyle = '#1b1f2a'; lctx.fillRect(0, 0, R, R);
  lctx.drawImage(cv, tx - (R >> 1), ty - (R >> 1), R, R, 0, 0, R, R);
  const c = R >> 1;
  lctx.fillStyle = '#ffffff';
  for (const d of [3, 4]) { lctx.fillRect(c - d, c, 1, 1); lctx.fillRect(c + d, c, 1, 1); lctx.fillRect(c, c - d, 1, 1); lctx.fillRect(c, c + d, 1, 1); }
  // 位置：四個角落裡離手指最遠的那個（SPEC 第 19 節）。新的角落要遠一成以上才換，免得在邊界上跳來跳去
  const r = stage.getBoundingClientRect(), half = loupe.offsetWidth / 2 + 8;
  const far = (k: number): number => Math.hypot((k & 1 ? r.right - half : r.left + half) - pointer.x, (k & 2 ? r.bottom - half : r.top + half) - pointer.y);
  let best = loupeCorner;
  for (let k = 0; k < 4; k++) if (far(k) > far(best) * (loupeCorner < 0 ? 1 : 1.1)) best = k;
  if (best < 0) best = 0;
  loupeCorner = best;
  loupe.style.left = best & 1 ? 'auto' : '8px'; loupe.style.right = best & 1 ? '8px' : 'auto';
  loupe.style.top = best & 2 ? 'auto' : '8px'; loupe.style.bottom = best & 2 ? '8px' : 'auto';
}

// ---------- 迴圈：規則用固定的 1/60 秒一步，畫面跟著螢幕更新 ----------
const STEP = 1 / 60;
let last = performance.now(), acc = 0;
function frame(t: number): void {
  acc += Math.min(0.1, (t - last) / 1000); last = t;
  while (acc >= STEP) { if (!inMenu) step(s, STEP); acc -= STEP; now += STEP; }
  const ct = camTarget();
  view.x0 += (ct.x - view.x0) * 0.18; view.y0 += (ct.y - view.y0) * (s.phase === 'falling' ? 0.5 : 0.18);
  if (s.drag) dragTo(s, toWorld({ clientX: pointer.x, clientY: pointer.y })); // 鏡頭移動時，拖著的手腳要繼續跟著手指
  yaw += (yawTarget - yaw) * 0.2; if (Math.abs(yaw - yawTarget) < 0.002) yaw = yawTarget;
  renderer.draw(s, view, now, { bodyGrab: !!bodyGrab, showForces, yaw });
  if (sideOn) renderer2.draw(s, view2, now, { showForces, yaw: SIDE_YAW, overlay: false });
  // 落地瞬間畫面輕震：腳著地一下，背著地再一下
  const bump = (age: number, amp: number): number => (age >= 0 && age < 0.2 ? Math.sin(age * 90) * amp * (1 - age / 0.2) : 0);
  const shake = s.landT < 0 ? 0 : Math.round(bump(s.landT, 3) + bump(s.landT - CROUCH_T - TOPPLE_T * 0.85, 5));
  cv.style.transform = shake ? `translateY(${shake}px)` : '';
  drawLoupe();
  if (!inMenu) { sounds(); hud(); }
  requestAnimationFrame(frame);
}

// 從挑戰連結進來就直接開那條線，否則先看選單
const linked = readUrl();
layout();
if (linked) { challenge = linked.challenge; startRoute(linked.route, true); } else openMenu();
requestAnimationFrame(frame);

// 給測試用
(window as unknown as { __tb: unknown }).__tb = { get s() { return s; }, get view() { return view; }, get route() { return route; }, get scale() { return scale; }, get yaw() { return yaw; }, get pointer() { return pointer; }, get yawTarget() { return yawTarget; }, get sideOn() { return sideOn; }, save, startRoute, toScreen, limbScreen: (l: Limb) => flatToScreen(renderer.ends[l]) };
