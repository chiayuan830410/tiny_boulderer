import { LIMBS } from "./core/types.js?v=c539c78af2";
import { dist } from "./core/body.js?v=c539c78af2";
import { ANGLES, testWall } from "./core/wall.js?v=c539c78af2";
import { CROUCH_T, TOPPLE_T, SNAP, TOP_HOLD_SECONDS, bail, handOnHold, bodyJoints, beginDrag, canPick, dragTo, endDrag, limbEnd, moveBody, newState, setMode, step } from "./core/sim.js?v=c539c78af2";
import { GROUND_PX, PPM, Renderer } from "./render/draw.js?v=c539c78af2";
const $ = (id) => document.getElementById(id);
const cv = $("cv"), stage = $("stage");
const ctx = cv.getContext("2d");
const renderer = new Renderer(ctx);
let s = newState(testWall());
let view = { x0: 0, w: s.wall.width };
let bodyGrab = null;
let flash = "", flashUntil = 0;
let showForces = false;
let now = 0;
function layout() {
  const hud2 = $("hud").offsetHeight, hint = $("hint").offsetHeight;
  const availW = window.innerWidth, availH = window.innerHeight - hud2 - hint;
  const phone = availW < 560 && availH > availW;
  document.body.classList.toggle("phone", phone);
  if (phone) {
    const xs = s.wall.holds.map((h) => h.x), mid = (Math.min(...xs) + Math.max(...xs)) / 2, w = 2.4;
    view = { x0: Math.max(0, Math.min(s.wall.width - w, mid - w / 2)), w };
  } else view = { x0: 0, w: s.wall.width };
  const size = renderer.bufferSize(s, view);
  cv.width = size.w;
  cv.height = size.h;
  ctx.imageSmoothingEnabled = false;
  let scale = Math.min(availW / size.w, availH / size.h);
  if (scale >= 1) scale = Math.floor(scale);
  cv.style.width = Math.floor(size.w * scale) + "px";
  cv.style.height = Math.floor(size.h * scale) + "px";
  stage.style.width = cv.style.width;
}
window.addEventListener("resize", layout);
function toWorld(e) {
  const r = cv.getBoundingClientRect();
  return { x: view.x0 + (e.clientX - r.left) / r.width * view.w, y: s.wall.height - (e.clientY - r.top) / r.height * (cv.height / PPM) };
}
const pickRadius = () => document.body.classList.contains("phone") ? 0.22 : 0.17;
function say(msg) {
  flash = msg;
  flashUntil = now + 1.6;
}
cv.addEventListener("pointerdown", (e) => {
  if (s.phase !== "pre" && s.phase !== "climb") return;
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
    if (beginDrag(s, best, p)) cv.setPointerCapture(e.pointerId);
    else if (!canPick(s, best)) say("\u7246\u4E0A\u53EA\u5269\u9019\u96BB\u624B\u6293\u8457\uFF0C\u4E0D\u80FD\u653E");
    return;
  }
  if (s.mode === "manual") {
    const j = bodyJoints(s), mid = { x: (s.pelvis.x + j.neck.x) / 2, y: (s.pelvis.y + j.neck.y) / 2 };
    if (dist(mid, p) < 0.35) {
      bodyGrab = { dx: s.pelvis.x - p.x, dy: s.pelvis.y - p.y };
      cv.setPointerCapture(e.pointerId);
    }
  }
});
cv.addEventListener("pointermove", (e) => {
  const p = toWorld(e);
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
};
cv.addEventListener("pointerup", release);
cv.addEventListener("pointercancel", release);
$("btnMode").addEventListener("click", () => {
  setMode(s, s.mode === "auto" ? "manual" : "auto");
  say(s.mode === "auto" ? "\u81EA\u52D5\u6A21\u5F0F\uFF1A\u8EAB\u9AD4\u81EA\u5DF1\u627E\u4F4D\u7F6E" : "\u624B\u52D5\u6A21\u5F0F\uFF1A\u62D6\u8EAB\u9AD4\u4E0A\u7684\u5341\u5B57\u79FB\u52D5\u91CD\u5FC3");
});
const restart = () => {
  s = newState(s.wall, s.mode, s.attempts);
  bodyGrab = null;
  layout();
};
$("btnRetry").addEventListener("click", () => {
  if (s.phase === "climb") {
    bail(s);
    bodyGrab = null;
  } else if (s.phase !== "falling") restart();
});
$("btnAgain").addEventListener("click", restart);
const angleName = (a) => a < 0 ? `slab ${a}\xB0` : a === 0 ? "\u5782\u76F4 0\xB0" : `\u5916\u50BE ${a}\xB0`;
$("btnAngle").addEventListener("click", () => {
  const next = ANGLES[(ANGLES.indexOf(s.wall.angle) + 1) % ANGLES.length];
  s = newState(testWall(next), s.mode, 0);
  bodyGrab = null;
  layout();
  say(`\u7246\u9762\u63DB\u6210 ${angleName(next)}`);
});
$("btnForce").addEventListener("click", () => {
  showForces = !showForces;
  $("btnForce").classList.toggle("on", showForces);
});
const fmt = (t) => `${Math.floor(t / 60)}:${(t % 60).toFixed(1).padStart(4, "0")}`;
function bar(id, v, danger) {
  const el = $(id);
  el.style.width = Math.max(0, Math.min(100, v)).toFixed(1) + "%";
  const bad = danger ? v : 100 - v;
  el.style.background = bad > 80 ? "#ff4b4b" : bad > 55 ? "#ffb020" : "#4fe08a";
}
function hud() {
  bar("pumpL", s.pump.lh, true);
  bar("pumpR", s.pump.rh, true);
  bar("stam", s.stamina, false);
  $("time").textContent = fmt(s.time);
  $("tries").textContent = `\u7B2C ${Math.max(1, s.attempts + (s.phase === "pre" ? 1 : 0))} \u6B21`;
  $("btnMode").textContent = s.mode === "auto" ? "\u91CD\u5FC3\uFF1A\u81EA\u52D5" : "\u91CD\u5FC3\uFF1A\u624B\u52D5";
  $("btnAngle").textContent = angleName(s.wall.angle);
  let hint;
  if (now < flashUntil) hint = flash;
  else if (s.phase === "pre") hint = handOnHold(s) ? "\u518D\u628A\u96D9\u8173\u8E29\u4E0A\u8CBC\u767D\u8272\u81A0\u5E36\u7684\u8D77\u6500\u9EDE\uFF0C\u5C31\u6703\u958B\u59CB\u8A08\u6642" : "\u5148\u628A\u624B\u62D6\u5230\u8CBC\u767D\u8272\u81A0\u5E36\u7684\u8D77\u6500\u9EDE\uFF08\u62D6\u624B\u638C\u7684\u767D\u9EDE\uFF09";
  else if (s.phase === "falling" || s.phase === "fall") hint = s.fallReason;
  else if (s.phase === "climb" && s.unstable > 0.08) hint = "\u6490\u4E0D\u4F4F\u4E86\uFF01\u5FEB\u8ABF\u6574\u624B\u8173\u6216\u91CD\u5FC3";
  else if (s.phase === "climb" && s.slipT < 1.2) hint = "\u8CBC\u5728\u7246\u4E0A\u7684\u624B\u8173\u6ED1\u6389\u4E86";
  else if (s.topTimer > 0) hint = `\u7A69\u4F4F\uFF01${s.topTimer.toFixed(1)} / ${TOP_HOLD_SECONDS} \u79D2`;
  else if (s.drag && (s.drag.limb === "lh" || s.drag.limb === "rh")) hint = "\u4EAE\u767D\u6846\u7684\u9EDE\u6406\u5F97\u5230\uFF1B\u653E\u9032\u8EAB\u9AD4\u65C1\u7684\u865B\u7DDA\u5708 = \u624B\u653E\u4E0B\u4F11\u606F\uFF1B\u653E\u5728\u7246\u9762\u4E0A = \u6490\u7246";
  else if (s.drag) hint = s.phase === "climb" ? "\u4EAE\u767D\u6846\u7684\u9EDE\u6406\u5F97\u5230\uFF1B\u653E\u5728\u7246\u9762\u4E0A = \u8E22\u7246\uFF0Fflag" : "\u4EAE\u767D\u6846\u7684\u9EDE\u6406\u5F97\u5230";
  else hint = s.mode === "manual" ? "\u624B\u52D5\u6A21\u5F0F\uFF1A\u62D6\u8EAB\u9AD4\u4E0A\u7684\u5341\u5B57\u79FB\u52D5\u91CD\u5FC3\uFF0C\u518D\u4F38\u624B\u8173" : "\u96D9\u624B\u6293\u4F4F TOP \u9EDE\u7A69\u4F4F 3 \u79D2\u5C31\u5B8C\u6500";
  $("hint").textContent = hint;
  $("hint").classList.toggle("warn", s.phase === "climb" && s.unstable > 0.08);
  const over = s.phase === "top" || s.phase === "fall";
  $("result").classList.toggle("hidden", !over);
  if (over) {
    $("resTitle").textContent = s.phase === "top" ? "\u5B8C\u6500\uFF01" : "\u6389\u4E0B\u4F86\u4E86";
    $("resBody").textContent = s.phase === "top" ? `\u6642\u9593 ${fmt(s.time)}\u3000\u7B2C ${s.attempts} \u6B21\u5617\u8A66\u3000${s.moves} \u500B\u52D5\u4F5C` : `${s.fallReason}\u3000\u722C\u4E86 ${fmt(s.time)}\u3000\u7B2C ${s.attempts} \u6B21\u5617\u8A66`;
  }
}
const STEP = 1 / 60;
let last = performance.now(), acc = 0;
function frame(t) {
  acc += Math.min(0.1, (t - last) / 1e3);
  last = t;
  while (acc >= STEP) {
    step(s, STEP);
    acc -= STEP;
    now += STEP;
  }
  renderer.draw(s, view, now, !!bodyGrab, showForces);
  const bump = (age, amp) => age >= 0 && age < 0.2 ? Math.sin(age * 90) * amp * (1 - age / 0.2) : 0;
  const shake = s.landT < 0 ? 0 : Math.round(bump(s.landT, 3) + bump(s.landT - CROUCH_T - TOPPLE_T * 0.85, 5));
  cv.style.transform = shake ? `translateY(${shake}px)` : "";
  hud();
  requestAnimationFrame(frame);
}
layout();
requestAnimationFrame(frame);
window.__tb = { get s() {
  return s;
}, get view() {
  return view;
}, GROUND_PX };
//# sourceMappingURL=main.js.map
