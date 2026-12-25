// The page around the boba: the words, the finger, and what is remembered about this boba on this phone.
(() => {
"use strict";
const $ = id => document.getElementById(id), canvas = $("boba"), table = $("table"), ring = $("ring"), g = canvas.getContext("2d");
const store = window.FLORA.appStoreId ? `https://apps.apple.com/app/id${window.FLORA.appStoreId}` : "";
const apple = /iPhone|iPad|iPod/.test(navigator.userAgent) || (/Macintosh/.test(navigator.userAgent) && navigator.maxTouchPoints > 1);
const forWhom = apple ? "" : "For iPhone and iPad";

let boba = null, holding = false, pointer = null, last = 0, running = false, saved = 0, turn = 0;

// MARK: words. The old ones leave before the new ones come.

let writing = 0;
function say(title, line, hint, after) {
  const mine = ++writing, all = [$("words"), $("hint")];
  const write = () => {
    if (mine !== writing) return;
    $("title").textContent = title; $("title").classList.toggle("long", [...title].length > 28); $("line").textContent = line; $("hint").textContent = hint;
    document.title = title.replace(/[\u2068\u2069]/g, "");
    if (after) after();
    all.forEach(e => e.classList.remove("away"));
  };
  if (!$("title").textContent) return write();
  all.forEach(e => e.classList.add("away"));
  setTimeout(write, 260);
}
// a name written from right to left must not turn the words around it
const alone = name => name && "\u2068" + name + "\u2069";
function tell(hint) { if ($("hint").textContent !== hint) $("hint").textContent = hint; }

function invite() {
  // shown once the cup is empty, and on the page without a boba
  if (store) { $("get").href = store; $("get").hidden = false; }
  $("open").hidden = !(apple && store);
  $("made").hidden = true;
  $("more").hidden = false;
}

// MARK: what this phone remembers. An empty cup stays empty.

const memory = {};
const name = () => "boba-" + boba.d.serial;
function remembered() {
  let v = memory[name()] || 0;
  try { v = Math.max(v, +localStorage.getItem(name()) || 0); } catch {}
  return Math.min(1, v);
}
function remember() {
  const v = Math.max(boba.sipped, remembered());
  memory[name()] = v;
  saved = v;
  try { localStorage.setItem(name(), v >= 1 ? "1" : v.toFixed(3)); } catch {}
}

// MARK: drawing

function fit() {
  const w = table.clientWidth, h = table.clientHeight, k = Math.min(3, window.devicePixelRatio || 1);
  if (canvas.width !== Math.round(w * k) || canvas.height !== Math.round(h * k)) { canvas.width = Math.round(w * k); canvas.height = Math.round(h * k); }
  if (!boba) return;
  // room for its shadow below
  boba.s = Math.min(canvas.height / (boba.height + 0.34), canvas.width / (boba.width + 0.4));
  boba.cx = canvas.width / 2;
  boba.cy = canvas.height / 2 + (boba.height - 0.28) / 2 * boba.s;
  wake();
}
function wake() { if (!running) { running = true; last = 0; requestAnimationFrame(frame); } }
function frame(now) {
  if (!boba) { running = false; return; }
  const dt = last ? Math.min(0.05, (now - last) / 1000) : 0;
  last = now;
  if (holding) {
    boba.sip(boba.sipped + dt / Boba.HOLD, now);
    ring.style.setProperty("--done", boba.sipped * 100);
    if (boba.sipped - saved > 0.05) remember();
    if (boba.sipped >= 1) finish();
  }
  g.clearRect(0, 0, canvas.width, canvas.height);
  boba.draw(g, now);
  if (holding || boba.busy) requestAnimationFrame(frame); else running = false;
}

// MARK: the finger

function press(x, y) {
  if (!boba || holding || boba.sipped >= 1) return;
  // the same boba may be open on another page of this browser
  const before = remembered();
  if (before > boba.sipped) boba.sip(before, 0, true);
  if (boba.sipped >= 1) { finish(); return wake(); }
  holding = true;
  move(x, y);
  ring.style.setProperty("--done", boba.sipped * 100);
  ring.classList.add("on");
  tell("Keep holding to sip");
  wake();
}
function move(x, y) { ring.style.transform = `translate(${x}px, ${y}px)`; }
function release() {
  pointer = null;
  if (!holding) return;
  holding = false;
  ring.classList.remove("on");
  remember();
  if (boba.sipped < 1) tell("Press and hold to sip");
}
function finish() {
  holding = false; pointer = null;
  ring.classList.remove("on");
  remember();
  empty();
}
function empty() {
  canvas.setAttribute("aria-label", "An empty cup.");
  canvas.removeAttribute("role"); canvas.tabIndex = -1;
  table.classList.add("empty");
  say("All gone", "Want to make one back?", store ? forWhom : "Flora Bobarista is coming to the App Store soon.", invite);
}

const place = e => { const r = table.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; };
canvas.addEventListener("pointerdown", e => {
  if (pointer !== null || e.button > 0) return;
  pointer = e.pointerId;
  try { canvas.setPointerCapture(pointer); } catch {}
  press(...place(e));
});
canvas.addEventListener("pointermove", e => { if (e.pointerId === pointer && holding) move(...place(e)); });
for (const t of ["pointerup", "pointercancel", "lostpointercapture"]) canvas.addEventListener(t, e => { if (e.pointerId === pointer) release(); });
// a long press must not mark text, open a menu, zoom or scroll
for (const t of ["touchstart", "touchmove", "touchend"]) canvas.addEventListener(t, e => { if (e.cancelable) e.preventDefault(); }, { passive: false });
for (const t of ["contextmenu", "selectstart", "dragstart"]) table.addEventListener(t, e => e.preventDefault());
canvas.addEventListener("keydown", e => { if (e.key === " " || e.key === "Enter") { e.preventDefault(); if (!e.repeat) press(table.clientWidth / 2, table.clientHeight * 0.6); } });
canvas.addEventListener("keyup", e => { if (e.key === " " || e.key === "Enter") release(); });
canvas.addEventListener("blur", release);
window.addEventListener("blur", release);
window.addEventListener("pagehide", release);
document.addEventListener("visibilitychange", () => { if (document.hidden) release(); });
window.addEventListener("resize", fit);
if (window.ResizeObserver) new ResizeObserver(fit).observe(table);

// MARK: opening a link

async function open() {
  const mine = ++turn, text = location.hash.slice(1);
  release();
  boba = null;
  document.body.classList.remove("ready", "home");
  table.classList.remove("empty");
  $("get").hidden = $("open").hidden = $("more").hidden = true;
  $("made").hidden = false;
  if (store) $("game").href = store; else $("game").removeAttribute("href");

  if (!text) {
    document.body.classList.add("home", "ready");
    say("Flora Bobarista", "Make boba inspired by flowers.", store ? forWhom : "Coming to the App Store soon.", invite);
    return;
  }
  try {
    const b = await Boba.load(text);
    if (mine !== turn) return;
    boba = b;
    saved = remembered();
    if (saved > 0) boba.sip(saved, 0, true);
    canvas.setAttribute("role", "button"); canvas.tabIndex = 0;
    canvas.setAttribute("aria-label", "The boba. Press and hold to sip.");
    fit();
    if (saved >= 1) empty(); else say("A boba for " + (alone(boba.d.to) || "you"), "From " + (alone(boba.d.from) || "a friend"), "Press and hold to sip");
    requestAnimationFrame(() => document.body.classList.add("ready"));
  } catch (e) {
    if (mine !== turn) return;
    document.body.classList.add("ready");
    if (e.message === "offline") say("No connection", "Please check your internet and open the link again.", "");
    else if (e.message === "newer") say("Please try again", "This boba is newer than the page. Close it and open the link again.", "");
    else say("This boba got lost", "The link is not complete. Please ask your friend to send it again.", "");
  }
}
window.addEventListener("hashchange", open);
open();
})();
