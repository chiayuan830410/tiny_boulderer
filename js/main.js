import { LIMBS } from "./core/types.js?v=965f31b52e";
import { dist } from "./core/body.js?v=965f31b52e";
import { ANGLES } from "./core/wall.js?v=965f31b52e";
import { TOWER_REAL_HEIGHT } from "./core/tower.js?v=965f31b52e";
import { CROUCH_T, SNAP, TOPPLE_T, TOP_HOLD_SECONDS, bail, beginDrag, bodyJoints, canPick, dragTo, endDrag, handOnHold, limbEnd, moveBody, newState, onLedge, setMode, step } from "./core/sim.js?v=965f31b52e";
import { LEVELS } from "./gen/levels.js?v=965f31b52e";
import { searchRoute } from "./gen/grade.js?v=965f31b52e";
import { GROUND_M, PPM, Renderer } from "./render/draw.js?v=965f31b52e";
import { setSound, sfx, unlockAudio } from "./ui/audio.js?v=965f31b52e";
import { better, load, store } from "./ui/storage.js?v=965f31b52e";
import { angleName, keyOf, labelOf, readUrl, shareUrl, shareable, wallOf } from "./ui/route.js?v=965f31b52e";
const $ = (id) => document.getElementById(id);
const cv = $("cv"), stage = $("stage"), loupe = $("loupe");
const ctx = cv.getContext("2d"), lctx = loupe.getContext("2d");
const renderer = new Renderer(ctx);
const save = load();
setSound(save.sound);
let route = { kind: "practice", angle: 0 };
let s = newState(wallOf(route));
let challenge = null;
let lastResult = null;
let view = { x0: 0, y0: -GROUND_M, w: 4, h: 4.75 };
let scale = 3, phone = false;
let bodyGrab = null;
let touchDrag = false, pointer = { x: 0, y: 0 };
let flash = "", flashUntil = 0, now = 0, showForces = false, inMenu = true, resultShown = false;
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
function say(msg, sec = 1.8) {
  flash = msg;
  flashUntil = now + sec;
}
const fmt = (t) => `${Math.floor(t / 60)}:${(t % 60).toFixed(1).padStart(4, "0")}`;
const fmtBest = (b) => `\u7B2C ${b.a} \u6B21\u5B8C\u6500\u3000${fmt(b.t)}`;
function layout() {
  const w = stage.clientWidth, h = stage.clientHeight;
  if (!w || !h) return;
  phone = w < 560;
  document.body.classList.toggle("phone", phone);
  const wallH = Math.min(s.wall.height, 4.5) + GROUND_M + 0.05;
  scale = clamp(phone ? Math.round(w / (2.7 * PPM)) : Math.floor(h / (wallH * PPM)), 1, 6);
  cv.width = Math.ceil(w / scale);
  cv.height = Math.ceil(h / scale);
  cv.style.width = cv.width * scale + "px";
  cv.style.height = cv.height * scale + "px";
  ctx.imageSmoothingEnabled = false;
  view.w = cv.width / PPM;
  view.h = cv.height / PPM;
  const t = camTarget();
  view.x0 = t.x;
  view.y0 = t.y;
}
function camTarget() {
  const wall = s.wall;
  let fx = s.pelvis.x, fy = s.pelvis.y + 0.35;
  if (s.drag) {
    fx += (s.drag.target.x - fx) * 0.25;
    fy += (s.drag.target.y - fy) * 0.25;
  }
  const x = view.w >= wall.width ? (wall.width - view.w) / 2 : clamp(fx - view.w / 2, -0.15, wall.width - view.w + 0.15);
  const y = view.h >= wall.height + GROUND_M ? -GROUND_M : clamp(fy - view.h * 0.42, -GROUND_M, wall.height - view.h + 0.1);
  return { x, y };
}
window.addEventListener("resize", layout);
function startRoute(r, keepChallenge = false) {
  route = r;
  if (!keepChallenge) challenge = null;
  s = newState(wallOf(r), s.mode, save.tries[keyOf(r)] ?? 0);
  bodyGrab = null;
  lastResult = null;
  resultShown = false;
  inMenu = false;
  $("menu").classList.add("hidden");
  $("result").classList.add("hidden");
  $("btnAngle").classList.toggle("hidden", r.kind !== "practice");
  $("label").textContent = labelOf(r);
  layout();
  prev = snapshot();
  if (r.kind === "tower") say("\u81F4\u656C Alex Honnold\uFF1A2026 \u5E74 1 \u6708 25 \u65E5\u5F92\u624B\u6500\u767B\u53F0\u5317 101\uFF0C1 \u5C0F\u6642 31 \u5206", 6);
  else if (challenge) say(`\u8981\u6253\u6557\u7684\u6210\u7E3E\uFF1A${fmtBest(challenge)}`, 5);
}
function restart() {
  startRoute(route, true);
}
function toWorld(e) {
  const r = cv.getBoundingClientRect();
  return { x: view.x0 + (e.clientX - r.left) / r.width * view.w, y: view.y0 + (1 - (e.clientY - r.top) / r.height) * view.h };
}
const capture = (e) => {
  try {
    cv.setPointerCapture(e.pointerId);
  } catch {
  }
};
const pickRadius = () => phone ? 0.24 : 0.17;
cv.addEventListener("pointerdown", (e) => {
  unlockAudio();
  if (inMenu || s.phase !== "pre" && s.phase !== "climb") return;
  const p = toWorld(e);
  let best = null, bd = pickRadius();
  for (const l of LIMBS) {
    const d = dist(limbEnd(s, l, now), p);
    if (d < bd) {
      bd = d;
      best = l;
    }
  }
  if (best) {
    if (beginDrag(s, best, p)) {
      capture(e);
      touchDrag = e.pointerType !== "mouse";
      pointer = { x: e.clientX, y: e.clientY };
    } else if (!canPick(s, best)) say("\u53EA\u5269\u9019\u96BB\u624B\u6293\u8457\uFF0C\u653E\u6389\u6703\u6490\u4E0D\u4F4F");
    return;
  }
  if (s.mode === "manual") {
    const j = bodyJoints(s), mid = { x: (s.pelvis.x + j.neck.x) / 2, y: (s.pelvis.y + j.neck.y) / 2 };
    if (dist(mid, p) < 0.35) {
      bodyGrab = { dx: s.pelvis.x - p.x, dy: s.pelvis.y - p.y };
      capture(e);
    }
  }
});
cv.addEventListener("pointermove", (e) => {
  const p = toWorld(e);
  pointer = { x: e.clientX, y: e.clientY };
  if (s.drag) dragTo(s, p);
  else if (bodyGrab) moveBody(s, { x: p.x + bodyGrab.dx, y: p.y + bodyGrab.dy });
});
const release = () => {
  const d = s.drag;
  if (d) {
    if (s.phase === "pre" && (d.limb === "lf" || d.limb === "rf") && !handOnHold(s) && s.wall.holds.some((h) => h.start && dist(h, d.target) < SNAP)) say("\u5148\u7528\u624B\u6293\u4F4F\u8D77\u6500\u9EDE\uFF0C\u8173\u624D\u80FD\u96E2\u5730");
    endDrag(s);
  }
  bodyGrab = null;
  touchDrag = false;
};
cv.addEventListener("pointerup", release);
cv.addEventListener("pointercancel", release);
const on = (id, fn) => $(id).addEventListener("click", () => {
  unlockAudio();
  sfx.click();
  fn();
});
on("btnMode", () => {
  setMode(s, s.mode === "auto" ? "manual" : "auto");
  say(s.mode === "auto" ? "\u81EA\u52D5\u6A21\u5F0F\uFF1A\u8EAB\u9AD4\u81EA\u5DF1\u627E\u6700\u7701\u529B\u7684\u4F4D\u7F6E" : "\u624B\u52D5\u6A21\u5F0F\uFF1A\u62D6\u8EAB\u9AD4\u4E0A\u7684\u5341\u5B57\u79FB\u52D5\u91CD\u5FC3");
});
on("btnRetry", () => {
  if (s.phase === "climb") {
    bail(s);
    bodyGrab = null;
  } else if (s.phase !== "falling") restart();
});
on("btnAgain", restart);
on("btnAngle", () => {
  if (route.kind !== "practice") return;
  const next = ANGLES[(ANGLES.indexOf(route.angle) + 1) % ANGLES.length];
  startRoute({ kind: "practice", angle: next });
  say(`\u7246\u9762\u63DB\u6210 ${angleName(next)}`);
});
on("btnForce", () => {
  showForces = !showForces;
  $("btnForce").classList.toggle("on", showForces);
});
on("btnSound", () => {
  save.sound = !save.sound;
  setSound(save.sound);
  store(save);
  unlockAudio();
  $("btnSound").textContent = save.sound ? "\u97F3\u6548\uFF1A\u958B" : "\u97F3\u6548\uFF1A\u95DC";
});
on("btnMenu", () => openMenu());
on("btnMenu2", () => openMenu());
on("btnNext", () => {
  if (route.kind === "level" && route.idx + 1 < LEVELS.length) startRoute({ kind: "level", idx: route.idx + 1 });
});
on("btnShare", () => {
  const url = shareUrl(route, lastResult);
  const done = () => {
    $("btnShare").textContent = "\u5DF2\u8907\u88FD\u9023\u7D50";
    setTimeout(() => {
      $("btnShare").textContent = "\u8907\u88FD\u6311\u6230\u9023\u7D50";
    }, 1500);
  };
  if (navigator.clipboard) navigator.clipboard.writeText(url).then(done, () => window.prompt("\u8907\u88FD\u9019\u500B\u9023\u7D50\uFF1A", url));
  else window.prompt("\u8907\u88FD\u9019\u500B\u9023\u7D50\uFF1A", url);
});
function openMenu() {
  inMenu = true;
  bodyGrab = null;
  s.drag = null;
  const cols = ["slab \u221210\xB0", "\u5782\u76F4", "\u5916\u50BE 20\xB0"];
  let html = '<div class="lvhead"><span></span>' + cols.map((c) => `<span>${c}</span>`).join("") + "</div>";
  for (let g = 0; g < 7; g++) {
    html += `<div class="lvrow"><span class="g">V${g}</span>`;
    for (let c = 0; c < 3; c++) {
      const i = g * 3 + c, b = save.best["L" + i], locked = i > save.unlocked;
      html += `<button class="lv ${b ? "done" : ""}" data-lv="${i}" ${locked ? "disabled" : ""}>${locked ? "\u9396" : b ? `\u2713 ${b.a} \u6B21<br>${fmt(b.t)}` : `${i + 1}`}</button>`;
    }
    html += "</div>";
  }
  $("levels").innerHTML = html;
  const tb = save.best["T101"];
  $("towerBest").textContent = tb ? `\u6700\u4F73\uFF1A${fmtBest(tb)}` : "";
  $("btnSound").textContent = save.sound ? "\u97F3\u6548\uFF1A\u958B" : "\u97F3\u6548\uFF1A\u95DC";
  $("genMsg").textContent = "";
  $("menu").classList.remove("hidden");
  $("result").classList.add("hidden");
}
$("levels").addEventListener("click", (e) => {
  const b = e.target.closest("button[data-lv]");
  if (b && !b.disabled) {
    unlockAudio();
    sfx.click();
    startRoute({ kind: "level", idx: +b.dataset.lv });
  }
});
on("btnTower", () => startRoute({ kind: "tower" }));
on("btnPractice", () => startRoute({ kind: "practice", angle: 0 }));
let genBusy = false;
on("btnGen", () => {
  if (genBusy) return;
  const angle = +$("selAngle").value, target = +$("selGrade").value;
  const typed = $("inSeed").value.trim();
  const seed = /^\d+$/.test(typed) ? +typed % 4294967296 : Math.floor(Math.random() * 1e6);
  const it = searchRoute(angle, target, seed, 6);
  genBusy = true;
  let n = 0;
  const tick = () => {
    n++;
    $("genMsg").textContent = `\u751F\u6210\u4E2D\u2026\u7B2C ${n} \u6B21\u5617\u8A66\uFF08\u6C42\u89E3\u5668\u6B63\u5728\u8A66\u722C\uFF0C\u5916\u50BE\u7246\u6703\u6BD4\u8F03\u4E45\uFF09`;
    setTimeout(() => {
      const r = it.next();
      if (!r.done) return tick();
      genBusy = false;
      const f = r.value;
      if (!f) {
        $("genMsg").textContent = "\u9019\u7D44\u689D\u4EF6\u627E\u4E0D\u5230\u722C\u5F97\u5B8C\u7684\u7DDA\uFF0C\u63DB\u500B\u7A2E\u5B50\u78BC\u6216\u96E3\u5EA6\u518D\u8A66";
        return;
      }
      $("genMsg").textContent = "";
      startRoute({ kind: "free", spec: f.spec, grade: f.grade });
      if (f.grade !== target) say(`\u6E4A\u4E0D\u5230 V${target}\uFF0C\u9019\u689D\u7B97\u51FA\u4F86\u662F V${f.grade}`, 4);
    }, 30);
  };
  tick();
});
const snapshot = () => ({ c: LIMBS.map((l) => {
  const c = s.contacts[l];
  return c.kind === "hold" ? "h" + c.id : c.kind === "wall" ? `w${c.x},${c.y}` : c.kind;
}), phase: s.phase, landT: s.landT, slipT: s.slipT });
let prev = snapshot(), warnAt = 0;
function sounds() {
  const cur = snapshot();
  LIMBS.forEach((l, i) => {
    if (cur.c[i] === prev.c[i] || cur.phase === "falling" || cur.phase === "fall") return;
    const hand = l === "lh" || l === "rh";
    if (cur.c[i][0] === "h") hand ? sfx.grab() : sfx.foot();
    else if (cur.c[i][0] === "w") sfx.foot();
    else if (cur.c[i] === "free" && prev.c[i] !== "free") cur.slipT < 0.1 ? sfx.slip() : sfx.release();
  });
  if (cur.phase === "falling" && prev.phase === "climb") sfx.fall();
  if (cur.landT >= 0 && prev.landT < 0) sfx.thud(0.7);
  const lie = CROUCH_T + TOPPLE_T * 0.85;
  if (cur.landT >= lie && prev.landT < lie && prev.landT >= 0) sfx.thud(1);
  if (cur.phase === "top" && prev.phase !== "top") sfx.top();
  if (s.phase === "climb" && s.unstable > 0.05 && now > warnAt) {
    sfx.warn();
    warnAt = now + 0.18;
  }
  prev = cur;
}
function finish() {
  const key = keyOf(route), topped = s.phase === "top";
  let msg;
  if (topped) {
    lastResult = { a: s.attempts, t: Math.round(s.time * 10) / 10 };
    const old = save.best[key];
    if (!old || better(lastResult, old)) save.best[key] = lastResult;
    save.tries[key] = 0;
    if (route.kind === "level") save.unlocked = Math.max(save.unlocked, Math.min(LEVELS.length - 1, route.idx + 1));
    msg = `${fmtBest(lastResult)}\u3000${s.moves} \u500B\u52D5\u4F5C`;
    if (challenge) msg += better(lastResult, challenge) ? `<br>\u8D0F\u4E86\uFF01\u5C0D\u65B9\u662F${fmtBest(challenge)}` : `<br>\u9084\u6C92\u8D0F\uFF1A\u5C0D\u65B9\u662F${fmtBest(challenge)}`;
    else if (old && !better(lastResult, old)) msg += `<br>\u4F60\u7684\u6700\u4F73\uFF1A${fmtBest(old)}`;
    if (route.kind === "tower") msg += `<br>\u767B\u9802 ${TOWER_REAL_HEIGHT} \u516C\u5C3A\u3002\u81F4\u656C Alex Honnold`;
  } else {
    save.tries[key] = s.attempts;
    msg = `${s.fallReason}\u3000\u722C\u4E86 ${fmt(s.time)}\u3000\u7B2C ${s.attempts} \u6B21\u5617\u8A66`;
    if (route.kind === "tower") msg += `<br>\u722C\u5230 ${towerMeters(s.fallFromY)} \u516C\u5C3A`;
  }
  store(save);
  $("resTitle").textContent = topped ? "\u5B8C\u6500\uFF01" : "\u6389\u4E0B\u4F86\u4E86";
  $("resBody").innerHTML = msg;
  $("btnNext").classList.toggle("hidden", !(topped && route.kind === "level" && route.idx + 1 < LEVELS.length));
  $("btnShare").classList.toggle("hidden", !shareable(route));
  $("result").classList.remove("hidden");
}
const towerMeters = (y) => {
  const top = s.wall.holds.find((h) => h.top);
  return Math.round(clamp(y / top.y, 0, 1) * TOWER_REAL_HEIGHT);
};
function bar(id, v, danger) {
  const el = $(id);
  el.style.width = clamp(v, 0, 100).toFixed(1) + "%";
  const bad = danger ? v : 100 - v;
  el.style.background = bad > 80 ? "#ff4b4b" : bad > 55 ? "#ffb020" : "#4fe08a";
}
function hud() {
  bar("pumpL", s.pump.lh, true);
  bar("pumpR", s.pump.rh, true);
  bar("stam", s.stamina, false);
  $("time").textContent = fmt(s.time);
  $("tries").textContent = route.kind === "tower" && s.phase !== "pre" ? `${towerMeters(s.pelvis.y + 0.7)} m` : `\u7B2C ${Math.max(1, s.attempts + (s.phase === "pre" ? 1 : 0))} \u6B21`;
  $("btnMode").textContent = s.mode === "auto" ? "\u91CD\u5FC3\uFF1A\u81EA\u52D5" : "\u91CD\u5FC3\uFF1A\u624B\u52D5";
  if (route.kind === "practice") $("btnAngle").textContent = angleName(route.angle);
  const warn = s.phase === "climb" && s.unstable > 0.08;
  let hint;
  if (now < flashUntil) hint = flash;
  else if (s.phase === "pre") hint = handOnHold(s) ? "\u518D\u628A\u96D9\u8173\u8E29\u4E0A\u8CBC\u767D\u8272\u81A0\u5E36\u7684\u8D77\u6500\u9EDE\uFF0C\u5C31\u6703\u958B\u59CB\u8A08\u6642" : "\u5148\u628A\u624B\u62D6\u5230\u8CBC\u767D\u8272\u81A0\u5E36\u7684\u8D77\u6500\u9EDE\uFF08\u62D6\u624B\u638C\u7684\u767D\u9EDE\uFF09";
  else if (s.phase === "falling" || s.phase === "fall") hint = s.fallReason;
  else if (warn) hint = "\u6490\u4E0D\u4F4F\u4E86\uFF01\u5FEB\u8ABF\u6574\u624B\u8173\u6216\u91CD\u5FC3";
  else if (s.phase === "climb" && s.slipT < 1.2) hint = "\u8CBC\u5728\u7246\u4E0A\u7684\u624B\u8173\u6ED1\u6389\u4E86";
  else if (s.topTimer > 0) hint = `\u7A69\u4F4F\uFF01${s.topTimer.toFixed(1)} / ${TOP_HOLD_SECONDS} \u79D2`;
  else if (s.phase === "climb" && onLedge(s)) hint = "\u7AD9\u5728\u5E73\u53F0\u4E0A\uFF1A\u53EF\u4EE5\u653E\u958B\u96D9\u624B\u4F11\u606F";
  else if (s.drag && (s.drag.limb === "lh" || s.drag.limb === "rh")) hint = "\u4EAE\u767D\u6846\u7684\u9EDE\u6406\u5F97\u5230\uFF1B\u653E\u9032\u865B\u7DDA\u5708 = \u624B\u653E\u4E0B\u4F11\u606F\uFF1B\u653E\u5728\u7246\u9762\u4E0A = \u6490\u7246";
  else if (s.drag) hint = s.phase === "climb" ? "\u4EAE\u767D\u6846\u7684\u9EDE\u6406\u5F97\u5230\uFF1B\u653E\u5728\u7246\u9762\u4E0A = \u8E22\u7246\uFF0Fflag" : "\u4EAE\u767D\u6846\u7684\u9EDE\u6406\u5F97\u5230";
  else hint = s.mode === "manual" ? "\u624B\u52D5\u6A21\u5F0F\uFF1A\u62D6\u8EAB\u9AD4\u4E0A\u7684\u5341\u5B57\u79FB\u52D5\u91CD\u5FC3\uFF0C\u518D\u4F38\u624B\u8173" : "\u96D9\u624B\u6293\u4F4F TOP \u9EDE\u7A69\u4F4F 3 \u79D2\u5C31\u5B8C\u6500";
  $("hint").textContent = hint;
  $("hint").classList.toggle("warn", warn);
  if ((s.phase === "top" || s.phase === "fall") && !resultShown) {
    resultShown = true;
    finish();
  }
}
function drawLoupe() {
  const show = !!s.drag && touchDrag;
  loupe.classList.toggle("hidden", !show);
  if (!show || !s.drag) return;
  const size = loupe.clientWidth || 132, R = Math.max(12, Math.round(size / (scale * 2)));
  if (loupe.width !== R) {
    loupe.width = R;
    loupe.height = R;
  }
  lctx.imageSmoothingEnabled = false;
  const tx = Math.round((s.drag.target.x - view.x0) * PPM), ty = cv.height - Math.round((s.drag.target.y - view.y0) * PPM);
  lctx.fillStyle = "#1b1f2a";
  lctx.fillRect(0, 0, R, R);
  lctx.drawImage(cv, tx - (R >> 1), ty - (R >> 1), R, R, 0, 0, R, R);
  const c = R >> 1;
  lctx.fillStyle = "#ffffff";
  for (const d of [3, 4]) {
    lctx.fillRect(c - d, c, 1, 1);
    lctx.fillRect(c + d, c, 1, 1);
    lctx.fillRect(c, c - d, 1, 1);
    lctx.fillRect(c, c + d, 1, 1);
  }
  const r = stage.getBoundingClientRect(), left = !(pointer.x - r.left < r.width * 0.5 && pointer.y - r.top < size + 60);
  loupe.style.left = left ? "8px" : "auto";
  loupe.style.right = left ? "auto" : "8px";
}
const STEP = 1 / 60;
let last = performance.now(), acc = 0;
function frame(t) {
  acc += Math.min(0.1, (t - last) / 1e3);
  last = t;
  while (acc >= STEP) {
    if (!inMenu) step(s, STEP);
    acc -= STEP;
    now += STEP;
  }
  const ct = camTarget();
  view.x0 += (ct.x - view.x0) * 0.18;
  view.y0 += (ct.y - view.y0) * (s.phase === "falling" ? 0.5 : 0.18);
  if (s.drag) dragTo(s, toWorld({ clientX: pointer.x, clientY: pointer.y }));
  renderer.draw(s, view, now, !!bodyGrab, showForces);
  const bump = (age, amp) => age >= 0 && age < 0.2 ? Math.sin(age * 90) * amp * (1 - age / 0.2) : 0;
  const shake = s.landT < 0 ? 0 : Math.round(bump(s.landT, 3) + bump(s.landT - CROUCH_T - TOPPLE_T * 0.85, 5));
  cv.style.transform = shake ? `translateY(${shake}px)` : "";
  drawLoupe();
  if (!inMenu) {
    sounds();
    hud();
  }
  requestAnimationFrame(frame);
}
const linked = readUrl();
layout();
if (linked) {
  challenge = linked.challenge;
  startRoute(linked.route, true);
} else openMenu();
requestAnimationFrame(frame);
window.__tb = { get s() {
  return s;
}, get view() {
  return view;
}, get route() {
  return route;
}, get scale() {
  return scale;
}, save, startRoute };
//# sourceMappingURL=main.js.map
