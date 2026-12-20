import { LIMBS } from "./core/types.js?v=c2deaa3065";
import { dist } from "./core/body.js?v=c2deaa3065";
import { ANGLES } from "./core/wall.js?v=c2deaa3065";
import { CROUCH_T, SNAP, TOPPLE_T, TOP_HOLD_SECONDS, bail, beginDrag, canPick, dragTo, endDrag, handOnHold, moveBody, newState, setMode, step, armFatigue } from "./core/sim.js?v=c2deaa3065";
import { LEVELS } from "./gen/levels.js?v=c2deaa3065";
import { searchRoute } from "./gen/grade.js?v=c2deaa3065";
import { GROUND_M, PPM, Renderer } from "./render/draw.js?v=c2deaa3065";
import { MAX_YAW, flatBounds, project, unproject } from "./render/persp.js?v=c2deaa3065";
import { setSound, sfx, unlockAudio } from "./ui/audio.js?v=c2deaa3065";
import { FREE_LEVELS, better, load, store } from "./ui/storage.js?v=c2deaa3065";
import { GEN_VERSION } from "./gen/generator.js?v=c2deaa3065";
import { angleName, keyOf, labelOf, readUrl, shareUrl, shareable, wallOf } from "./ui/route.js?v=c2deaa3065";
const $ = (id) => document.getElementById(id);
const cv = $("cv"), stage = $("stage"), loupe = $("loupe");
const ctx = cv.getContext("2d"), lctx = loupe.getContext("2d");
const renderer = new Renderer(ctx);
const cv2 = $("cv2"), ctx2 = cv2.getContext("2d"), renderer2 = new Renderer(ctx2);
const SIDE_YAW = -Math.PI / 2;
let view2 = { x0: 0, y0: 0, w: 3, h: 4.75 }, sideOn = false;
const GYRO_GAIN = 2.5, GYRO_WINDOW = 8;
const gyroBuf = [];
let yaw = 0, yawTarget = 0, gyroOn = false, gyroBase = null, gyroSeen = false;
const save = load(GEN_VERSION);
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
  const wallH = Math.min(flatBounds(s.wall).top, 4.7) + GROUND_M + 0.05;
  scale = clamp(phone ? Math.round(w / (2.7 * PPM)) : Math.floor(h / (wallH * PPM)), 1, 6);
  sideOn = !phone && w >= 760;
  let sideW = 0;
  if (sideOn) {
    const fb2 = flatBounds(s.wall, SIDE_YAW), x0 = fb2.x0 - 0.35, x1 = fb2.x1 + 1.5;
    sideW = Math.min(Math.floor(w * 0.42), Math.ceil((x1 - x0) * PPM * scale));
    cv2.width = Math.ceil(sideW / scale);
    cv2.height = Math.ceil(h / scale);
    cv2.style.width = cv2.width * scale + "px";
    cv2.style.height = cv2.height * scale + "px";
    ctx2.imageSmoothingEnabled = false;
    view2 = { x0, y0: -GROUND_M, w: cv2.width / PPM, h: cv2.height / PPM };
  }
  cv2.classList.toggle("hidden", !sideOn);
  const mainW = w - sideW;
  cv.width = Math.ceil(mainW / scale);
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
  const wall = s.wall, fb = flatBounds(wall, yaw), width = fb.x1 - fb.x0;
  let f = project(wall, { x: s.pelvis.x, y: s.pelvis.y + 0.35 }, 0.3, yaw);
  if (s.drag) {
    const t = project(wall, s.drag.target, 0, yaw);
    f = { x: f.x + (t.x - f.x) * 0.25, y: f.y + (t.y - f.y) * 0.25 };
  }
  const x = view.w >= width ? fb.x0 + (width - view.w) / 2 : clamp(f.x - view.w / 2, fb.x0 - 0.15, fb.x1 - view.w + 0.15);
  const y = view.h >= fb.top + GROUND_M ? -GROUND_M : clamp(f.y - view.h * 0.42, -GROUND_M, fb.top - view.h + 0.1);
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
  if (challenge) say(`\u8981\u6253\u6557\u7684\u6210\u7E3E\uFF1A${fmtBest(challenge)}`, 5);
}
function restart() {
  startRoute(route, true);
}
function toFlat(e) {
  const r = cv.getBoundingClientRect();
  return { x: view.x0 + (e.clientX - r.left) / r.width * view.w, y: view.y0 + (1 - (e.clientY - r.top) / r.height) * view.h };
}
const toWorld = (e) => unproject(s.wall, toFlat(e), yaw);
function toScreen(p) {
  return flatToScreen(project(s.wall, p, 0, yaw));
}
function flatToScreen(f) {
  const r = cv.getBoundingClientRect();
  return { x: r.left + (f.x - view.x0) / view.w * r.width, y: r.top + (1 - (f.y - view.y0) / view.h) * r.height };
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
  const p = toWorld(e), f = toFlat(e);
  let best = null, bd = pickRadius();
  for (const l of LIMBS) {
    const d = dist(renderer.ends[l], f);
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
    if (dist(renderer.torso, f) < 0.35) {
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
function onTilt(e) {
  if (!gyroOn || e.gamma === null) return;
  gyroSeen = true;
  gyroBuf.push(e.gamma);
  if (gyroBuf.length > GYRO_WINDOW) gyroBuf.shift();
  const avg = gyroBuf.reduce((a, b) => a + b, 0) / gyroBuf.length;
  if (gyroBase === null) gyroBase = avg;
  yawTarget = clamp((avg - gyroBase) * GYRO_GAIN * Math.PI / 180, -MAX_YAW, MAX_YAW);
}
on("btnView", () => {
  if (gyroOn) {
    gyroOn = false;
    yawTarget = 0;
    window.removeEventListener("deviceorientation", onTilt);
    $("btnView").classList.remove("on");
    say("\u8996\u89D2\u56DE\u5230\u6B63\u9762");
    return;
  }
  const start = () => {
    gyroOn = true;
    gyroBase = null;
    gyroSeen = false;
    gyroBuf.length = 0;
    window.addEventListener("deviceorientation", onTilt);
    $("btnView").classList.add("on");
    say("\u5DE6\u53F3\u50BE\u659C\u624B\u6A5F\u53EF\u4EE5\u8F49\u8996\u89D2\uFF1B\u518D\u6309\u4E00\u6B21\u56DE\u6B63\u9762", 3);
    setTimeout(() => {
      if (gyroOn && !gyroSeen) say("\u9019\u53F0\u88DD\u7F6E\u6C92\u6709\u63D0\u4F9B\u50BE\u659C\u611F\u61C9\u7684\u8CC7\u6599", 3);
    }, 1500);
  };
  const DOE = window.DeviceOrientationEvent;
  if (!DOE) {
    say("\u9019\u53F0\u88DD\u7F6E\u6C92\u6709\u50BE\u659C\u611F\u61C9");
    return;
  }
  if (typeof DOE.requestPermission === "function") DOE.requestPermission().then((r) => r === "denied" ? say("\u6C92\u6709\u53D6\u5F97\u611F\u61C9\u7684\u6B0A\u9650\uFF0C\u8ACB\u5230\u700F\u89BD\u5668\u8A2D\u5B9A\u88E1\u5141\u8A31\u52D5\u4F5C\u8207\u65B9\u5411") : start(), () => start());
  else start();
});
if (!("ontouchstart" in window) && !(navigator.maxTouchPoints > 0)) $("btnView").classList.add("hidden");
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
      const i = g * 3 + c, b = save.best["L" + i], locked = i > Math.max(save.unlocked, FREE_LEVELS - 1);
      html += `<button class="lv ${b ? "done" : ""}" data-lv="${i}" ${locked ? "disabled" : ""}>${locked ? "\u9396" : b ? `\u2713 ${b.a} \u6B21<br>${fmt(b.t)}` : `${i + 1}`}</button>`;
    }
    html += "</div>";
  }
  $("levels").innerHTML = html;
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
  } else {
    save.tries[key] = s.attempts;
    msg = `${s.fallReason}\u3000\u722C\u4E86 ${fmt(s.time)}\u3000\u7B2C ${s.attempts} \u6B21\u5617\u8A66`;
  }
  store(save);
  $("resTitle").textContent = topped ? "\u5B8C\u6500\uFF01" : "\u6389\u4E0B\u4F86\u4E86";
  $("resBody").innerHTML = msg;
  $("btnNext").classList.toggle("hidden", !(topped && route.kind === "level" && route.idx + 1 < LEVELS.length));
  $("btnShare").classList.toggle("hidden", !shareable(route));
  $("result").classList.remove("hidden");
}
function bar(id, v, danger) {
  const el = $(id);
  el.style.width = clamp(v, 0, 100).toFixed(1) + "%";
  const bad = danger ? v : 100 - v;
  el.style.background = bad > 80 ? "#ff4b4b" : bad > 55 ? "#ffb020" : "#4fe08a";
}
function hud() {
  bar("pumpL", armFatigue(s, "l"), true);
  bar("pumpR", armFatigue(s, "r"), true);
  bar("stam", s.stamina, false);
  $("time").textContent = fmt(s.time);
  $("tries").textContent = `\u7B2C ${Math.max(1, s.attempts + (s.phase === "pre" ? 1 : 0))} \u6B21`;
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
let loupeCorner = -1;
function drawLoupe() {
  const show = !!s.drag && touchDrag;
  loupe.classList.toggle("hidden", !show);
  if (!show || !s.drag) {
    loupeCorner = -1;
    return;
  }
  const size = loupe.clientWidth || 264, R = Math.max(12, Math.round(size / (scale * 2)));
  if (loupe.width !== R) {
    loupe.width = R;
    loupe.height = R;
  }
  lctx.imageSmoothingEnabled = false;
  const ft = project(s.wall, s.drag.target, 0, yaw), tx = Math.round((ft.x - view.x0) * PPM), ty = cv.height - Math.round((ft.y - view.y0) * PPM);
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
  const r = stage.getBoundingClientRect(), half = loupe.offsetWidth / 2 + 8;
  const far = (k) => Math.hypot((k & 1 ? r.right - half : r.left + half) - pointer.x, (k & 2 ? r.bottom - half : r.top + half) - pointer.y);
  let best = loupeCorner;
  for (let k = 0; k < 4; k++) if (far(k) > far(best) * (loupeCorner < 0 ? 1 : 1.1)) best = k;
  if (best < 0) best = 0;
  loupeCorner = best;
  loupe.style.left = best & 1 ? "auto" : "8px";
  loupe.style.right = best & 1 ? "8px" : "auto";
  loupe.style.top = best & 2 ? "auto" : "8px";
  loupe.style.bottom = best & 2 ? "8px" : "auto";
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
  yaw += (yawTarget - yaw) * 0.2;
  if (Math.abs(yaw - yawTarget) < 2e-3) yaw = yawTarget;
  renderer.draw(s, view, now, { bodyGrab: !!bodyGrab, showForces, yaw });
  if (sideOn) renderer2.draw(s, view2, now, { showForces, yaw: SIDE_YAW, overlay: false });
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
}, get yaw() {
  return yaw;
}, get pointer() {
  return pointer;
}, get yawTarget() {
  return yawTarget;
}, get sideOn() {
  return sideOn;
}, save, startRoute, toScreen, limbScreen: (l) => flatToScreen(renderer.ends[l]) };
//# sourceMappingURL=main.js.map
