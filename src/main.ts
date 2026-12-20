// 進入點：選單、遊戲迴圈、輸入、鏡頭、資訊列、成績與分享（SPEC 第 4、13、16、17、18 節）
import { LIMBS, Limb, Vec } from './core/types.js';
import { dist } from './core/body.js';
import { ANGLES } from './core/wall.js';
import { TOWER_REAL_HEIGHT } from './core/tower.js';
import { CROUCH_T, SNAP, State, TOPPLE_T, TOP_HOLD_SECONDS, bail, beginDrag, bodyJoints, canPick, dragTo, endDrag, handOnHold, limbEnd, moveBody, newState, onLedge, setMode, step } from './core/sim.js';
import { LEVELS } from './gen/levels.js';
import { searchRoute } from './gen/grade.js';
import { GROUND_M, PPM, Renderer, View } from './render/draw.js';
import { setSound, sfx, unlockAudio } from './ui/audio.js';
import { Best, better, load, store } from './ui/storage.js';
import { Route, angleName, keyOf, labelOf, readUrl, shareUrl, shareable, wallOf } from './ui/route.js';

const $ = <T extends HTMLElement>(id: string): T => document.getElementById(id) as T;
const cv = $<HTMLCanvasElement>('cv'), stage = $('stage'), loupe = $<HTMLCanvasElement>('loupe');
const ctx = cv.getContext('2d')!, lctx = loupe.getContext('2d')!;
const renderer = new Renderer(ctx);
const save = load();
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
  const wallH = Math.min(s.wall.height, 4.5) + GROUND_M + 0.05;
  scale = clamp(phone ? Math.round(w / (2.7 * PPM)) : Math.floor(h / (wallH * PPM)), 1, 6);
  cv.width = Math.ceil(w / scale); cv.height = Math.ceil(h / scale);
  cv.style.width = cv.width * scale + 'px'; cv.style.height = cv.height * scale + 'px';
  ctx.imageSmoothingEnabled = false;
  view.w = cv.width / PPM; view.h = cv.height / PPM;
  const t = camTarget(); view.x0 = t.x; view.y0 = t.y;
}
function camTarget(): Vec {
  const wall = s.wall;
  let fx = s.pelvis.x, fy = s.pelvis.y + 0.35;
  if (s.drag) { fx += (s.drag.target.x - fx) * 0.25; fy += (s.drag.target.y - fy) * 0.25; }
  const x = view.w >= wall.width ? (wall.width - view.w) / 2 : clamp(fx - view.w / 2, -0.15, wall.width - view.w + 0.15);
  const y = view.h >= wall.height + GROUND_M ? -GROUND_M : clamp(fy - view.h * 0.42, -GROUND_M, wall.height - view.h + 0.1);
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
  if (r.kind === 'tower') say('致敬 Alex Honnold：2026 年 1 月 25 日徒手攀登台北 101，1 小時 31 分', 6);
  else if (challenge) say(`要打敗的成績：${fmtBest(challenge)}`, 5);
}
function restart(): void { startRoute(route, true); }

// ---------- 輸入 ----------
function toWorld(e: { clientX: number; clientY: number }): Vec {
  const r = cv.getBoundingClientRect();
  return { x: view.x0 + ((e.clientX - r.left) / r.width) * view.w, y: view.y0 + (1 - (e.clientY - r.top) / r.height) * view.h };
}
const capture = (e: PointerEvent): void => { try { cv.setPointerCapture(e.pointerId); } catch { /* 沒抓到也沒關係 */ } };
const pickRadius = (): number => (phone ? 0.24 : 0.17);

cv.addEventListener('pointerdown', e => {
  unlockAudio();
  if (inMenu || (s.phase !== 'pre' && s.phase !== 'climb')) return;
  const p = toWorld(e);
  let best: Limb | null = null, bd = pickRadius();
  for (const l of LIMBS) { const d = dist(limbEnd(s, l, now), p); if (d < bd) { bd = d; best = l; } }
  if (best) {
    if (beginDrag(s, best, p)) { capture(e); touchDrag = e.pointerType !== 'mouse'; pointer = { x: e.clientX, y: e.clientY }; }
    else if (!canPick(s, best)) say('只剩這隻手抓著，放掉會撐不住');
    return;
  }
  if (s.mode === 'manual') {
    const j = bodyJoints(s), mid = { x: (s.pelvis.x + j.neck.x) / 2, y: (s.pelvis.y + j.neck.y) / 2 };
    if (dist(mid, p) < 0.35) { bodyGrab = { dx: s.pelvis.x - p.x, dy: s.pelvis.y - p.y }; capture(e); }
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
      const i = g * 3 + c, b = save.best['L' + i], locked = i > save.unlocked;
      html += `<button class="lv ${b ? 'done' : ''}" data-lv="${i}" ${locked ? 'disabled' : ''}>${locked ? '鎖' : b ? `✓ ${b.a} 次<br>${fmt(b.t)}` : `${i + 1}`}</button>`;
    }
    html += '</div>';
  }
  $('levels').innerHTML = html;
  const tb = save.best['T101'];
  $('towerBest').textContent = tb ? `最佳：${fmtBest(tb)}` : '';
  $('btnSound').textContent = save.sound ? '音效：開' : '音效：關';
  $('genMsg').textContent = '';
  $('menu').classList.remove('hidden'); $('result').classList.add('hidden');
}
$('levels').addEventListener('click', e => {
  const b = (e.target as HTMLElement).closest('button[data-lv]') as HTMLButtonElement | null;
  if (b && !b.disabled) { unlockAudio(); sfx.click(); startRoute({ kind: 'level', idx: +b.dataset.lv! }); }
});
on('btnTower', () => startRoute({ kind: 'tower' }));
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
    if (route.kind === 'tower') msg += `<br>登頂 ${TOWER_REAL_HEIGHT} 公尺。致敬 Alex Honnold`;
  } else {
    save.tries[key] = s.attempts;
    msg = `${s.fallReason}　爬了 ${fmt(s.time)}　第 ${s.attempts} 次嘗試`;
    if (route.kind === 'tower') msg += `<br>爬到 ${towerMeters(s.fallFromY)} 公尺`;
  }
  store(save);
  $('resTitle').textContent = topped ? '完攀！' : '掉下來了';
  $('resBody').innerHTML = msg;
  $('btnNext').classList.toggle('hidden', !(topped && route.kind === 'level' && route.idx + 1 < LEVELS.length));
  $('btnShare').classList.toggle('hidden', !shareable(route));
  $('result').classList.remove('hidden');
}
const towerMeters = (y: number): number => { const top = s.wall.holds.find(h => h.top)!; return Math.round(clamp(y / top.y, 0, 1) * TOWER_REAL_HEIGHT); };

// ---------- 資訊列 ----------
function bar(id: string, v: number, danger: boolean): void {
  const el = $(id);
  el.style.width = clamp(v, 0, 100).toFixed(1) + '%';
  const bad = danger ? v : 100 - v;
  el.style.background = bad > 80 ? '#ff4b4b' : bad > 55 ? '#ffb020' : '#4fe08a';
}
function hud(): void {
  bar('pumpL', s.pump.lh, true); bar('pumpR', s.pump.rh, true); bar('stam', s.stamina, false);
  $('time').textContent = fmt(s.time);
  $('tries').textContent = route.kind === 'tower' && s.phase !== 'pre' ? `${towerMeters(s.pelvis.y + 0.7)} m` : `第 ${Math.max(1, s.attempts + (s.phase === 'pre' ? 1 : 0))} 次`;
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
  else if (s.phase === 'climb' && onLedge(s)) hint = '站在平台上：可以放開雙手休息';
  else if (s.drag && (s.drag.limb === 'lh' || s.drag.limb === 'rh')) hint = '亮白框的點搆得到；放進虛線圈 = 手放下休息；放在牆面上 = 撐牆';
  else if (s.drag) hint = s.phase === 'climb' ? '亮白框的點搆得到；放在牆面上 = 踢牆／flag' : '亮白框的點搆得到';
  else hint = s.mode === 'manual' ? '手動模式：拖身體上的十字移動重心，再伸手腳' : '雙手抓住 TOP 點穩住 3 秒就完攀';
  $('hint').textContent = hint;
  $('hint').classList.toggle('warn', warn);
  if ((s.phase === 'top' || s.phase === 'fall') && !resultShown) { resultShown = true; finish(); }
}

// ---------- 放大鏡：手機上手指會擋住要抓的點，所以在旁邊放大顯示拖曳的位置 ----------
function drawLoupe(): void {
  const show = !!s.drag && touchDrag;
  loupe.classList.toggle('hidden', !show);
  if (!show || !s.drag) return;
  const size = loupe.clientWidth || 132, R = Math.max(12, Math.round(size / (scale * 2)));
  if (loupe.width !== R) { loupe.width = R; loupe.height = R; }
  lctx.imageSmoothingEnabled = false;
  const tx = Math.round((s.drag.target.x - view.x0) * PPM), ty = cv.height - Math.round((s.drag.target.y - view.y0) * PPM);
  lctx.fillStyle = '#1b1f2a'; lctx.fillRect(0, 0, R, R);
  lctx.drawImage(cv, tx - (R >> 1), ty - (R >> 1), R, R, 0, 0, R, R);
  const c = R >> 1;
  lctx.fillStyle = '#ffffff';
  for (const d of [3, 4]) { lctx.fillRect(c - d, c, 1, 1); lctx.fillRect(c + d, c, 1, 1); lctx.fillRect(c, c - d, 1, 1); lctx.fillRect(c, c + d, 1, 1); }
  // 手指在左上角時，放大鏡移到右邊，不要被手擋住
  const r = stage.getBoundingClientRect(), left = !(pointer.x - r.left < r.width * 0.5 && pointer.y - r.top < size + 60);
  loupe.style.left = left ? '8px' : 'auto'; loupe.style.right = left ? 'auto' : '8px';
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
  renderer.draw(s, view, now, !!bodyGrab, showForces);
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
(window as unknown as { __tb: unknown }).__tb = { get s() { return s; }, get view() { return view; }, get route() { return route; }, get scale() { return scale; }, save, startRoute };
