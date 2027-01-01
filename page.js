// The page around the boba: the words, the finger, and what is remembered about this boba on this phone.
(() => {
"use strict";
const $ = id => document.getElementById(id), canvas = $("boba"), table = $("table"), ring = $("ring"), g = canvas.getContext("2d");
const store = window.FLORA.appStoreId ? `https://apps.apple.com/app/id${window.FLORA.appStoreId}` : "";
const apple = /iPhone|iPad|iPod/.test(navigator.userAgent) || (/Macintosh/.test(navigator.userAgent) && navigator.maxTouchPoints > 1);
const forWhom = apple ? "" : "For iPhone and iPad";

let boba = null, holding = false, pointer = null, last = 0, running = false, saved = 0, turn = 0;
let sealed = false;      // a note lies in front of the boba and has to be read first
let dragging = false, taps = 0, early = null, over = 0, sharp = 1;      // `over`: how far the canvas reaches up behind the words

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
// a straw that somebody put in stays in
const strawIn = () => { try { return memory[name() + "-straw"] || localStorage.getItem(name() + "-straw") === "1"; } catch { return memory[name() + "-straw"]; } };
function rememberStraw() { memory[name() + "-straw"] = true; try { localStorage.setItem(name() + "-straw", "1"); } catch {} }
function remember() {
  const v = Math.max(boba.sipped, remembered());
  memory[name()] = v;
  saved = v;
  try { localStorage.setItem(name(), v >= 1 ? "1" : v.toFixed(3)); } catch {}
}

// MARK: drawing

function fit() {
  const w = table.clientWidth, k = sharp = Math.min(3, window.devicePixelRatio || 1);
  // a straw that is dragged in needs room above the drink, up to the top of the page
  over = boba?.reach ? Math.max(0, Math.round(table.getBoundingClientRect().top)) : 0;
  canvas.style.top = -over + "px"; canvas.style.height = over ? `calc(100% + ${over}px)` : "";
  const h = table.clientHeight + over;
  if (canvas.width !== Math.round(w * k) || canvas.height !== Math.round(h * k)) { canvas.width = Math.round(w * k); canvas.height = Math.round(h * k); }
  if (!boba) return;
  const tall = table.clientHeight * k, wide = boba.reach ? boba.width / 2 + Math.max(boba.reach, boba.width / 2) : boba.width;
  // room for its shadow below
  boba.s = Math.min(tall / (boba.height + 0.34), canvas.width / (wide + (boba.reach ? 0.24 : 0.4)));
  boba.cy = over * k + tall / 2 + (boba.height - 0.28) / 2 * boba.s;
  center(performance.now());
  wake();
}
/// The drink stands in the middle, or together with the straw beside it.
function center(now) {
  let shift = 0;
  if (boba.reach && (boba.beside || boba.settled)) {
    const t = boba.beside ? 0 : Math.min(1, (now - boba.settled) / 600);
    shift = Math.max(0, boba.reach - boba.width / 2) / 2 * (1 - t * t * (3 - 2 * t));
    if (t < 1 && !boba.beside) boba.busy = true; else if (t === 1) boba.settled = 0;
  }
  boba.cx = canvas.width / 2 - shift * boba.s;
}
function wake() { if (!running) { running = true; last = 0; requestAnimationFrame(frame); } }
function frame(now) {
  if (!boba) { running = false; return; }
  const dt = last ? Math.min(0.05, (now - last) / 1000) : 0;
  last = now;
  if (holding) {
    boba.sip(boba.sipped + dt / Boba.HOLD, now);
    ring.style.setProperty("--done", boba.sipped * 100);
    Sip.level(boba.sipped);
    if (boba.sipped - saved > 0.05) remember();
    if (boba.sipped >= 1) finish();
  }
  boba.busy = false;
  if (boba.beside) {
    const popped = boba.popped;
    boba.carry(dt, now);
    if (!popped && boba.popped) navigator.vibrate?.(12);
    if (!boba.beside) ready();
  }
  center(now);
  g.clearRect(0, 0, canvas.width, canvas.height);
  boba.draw(g, now);
  if (holding || boba.busy) requestAnimationFrame(frame); else running = false;
}

// MARK: the straw

function letGo() { dragging = false; table.classList.remove("dragging"); $("words").classList.remove("aside"); }
function ready() {
  const at = pointer !== null && !dragging && early;
  letGo(); early = null;
  if (!at) pointer = null;
  rememberStraw();
  canvas.setAttribute("aria-label", "The boba. Press and hold to sip.");
  tell("Press and hold to sip");
  if (at) press(...at);      // a finger that was already waiting on the cup
}
function take(x, y) {
  early = null;
  if (boba.way) { early = [x, y]; return; }
  dragging = boba.grab(x * sharp, (y + over) * sharp, 30 * sharp);
  if (dragging) { taps = 0; table.classList.add("dragging"); $("words").classList.add("aside"); }
  // somebody who only taps gets it put in at the third time
  else if (++taps > 2) boba.insert();
  else boba.hop(performance.now());
  wake();
}

// MARK: the finger

function press(x, y) {
  if (sealed || !boba || holding || boba.sipped >= 1) return;
  // the same boba may be open on another page of this browser
  const before = remembered();
  if (before > boba.sipped) boba.sip(before, 0, true);
  if (boba.sipped >= 1) { finish(); return wake(); }
  holding = true;
  move(x, y);
  ring.style.setProperty("--done", boba.sipped * 100);
  ring.classList.add("on");
  tell("Keep holding to sip");
  Sip.on(boba.sipped);
  wake();
}
function move(x, y) { ring.style.transform = `translate(${x}px, ${y}px)`; }
function release() {
  pointer = null;
  if (dragging) { letGo(); boba?.drop(); wake(); return; }
  if (!holding) return;
  holding = false;
  Sip.off();
  ring.classList.remove("on");
  remember();
  if (boba.sipped < 1) tell("Press and hold to sip");
}
function finish() {
  holding = false; pointer = null;
  Sip.finish();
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
  if (sealed || pointer !== null || e.button > 0) return;
  pointer = e.pointerId;
  try { canvas.setPointerCapture(pointer); } catch {}
  if (boba?.beside) take(...place(e)); else press(...place(e));
});
canvas.addEventListener("pointermove", e => {
  if (e.pointerId !== pointer) return;
  const [x, y] = place(e);
  if (dragging) { boba.drag(x * sharp, (y + over) * sharp); wake(); } else if (holding) move(x, y);
});
for (const t of ["pointerup", "pointercancel", "lostpointercapture"]) canvas.addEventListener(t, e => { if (e.pointerId === pointer) release(); });
// a long press must not mark text, open a menu, zoom or scroll
for (const t of ["touchstart", "touchmove", "touchend"]) canvas.addEventListener(t, e => { if (e.cancelable) e.preventDefault(); }, { passive: false });
for (const t of ["contextmenu", "selectstart", "dragstart"]) table.addEventListener(t, e => e.preventDefault());
canvas.addEventListener("keydown", e => { if (e.key === " " || e.key === "Enter") { e.preventDefault(); if (e.repeat || sealed) return; if (!boba?.beside) press(table.clientWidth / 2, table.clientHeight * 0.6); else if (!boba.way) { boba.insert(); wake(); } } });
canvas.addEventListener("keyup", e => { if (e.key === " " || e.key === "Enter") release(); });
canvas.addEventListener("blur", release);
window.addEventListener("blur", release);
window.addEventListener("pagehide", release);
document.addEventListener("visibilitychange", () => { if (document.hidden) release(); });
window.addEventListener("resize", fit);
if (window.ResizeObserver) new ResizeObserver(fit).observe(table);

// MARK: the note. It comes in an envelope with a heart on it, in front of the boba, and the first sip waits until it is open.

const post = $("post"), envelope = $("envelope");
function deliver(note, then) {
  sealed = true; seal.then = then;
  $("note").textContent = note;
  post.classList.remove("open", "gone"); post.hidden = false;
  document.body.classList.add("sealed");
  envelope.disabled = false;
  envelope.setAttribute("aria-label", "An envelope closed with a heart. Press to read the note.");
  canvas.tabIndex = -1; canvas.setAttribute("aria-hidden", "true");
}
function seal() {}
envelope?.addEventListener("click", () => {
  if (!sealed || post.classList.contains("open")) return;
  post.classList.add("open");
  navigator.vibrate?.(12);
  envelope.setAttribute("aria-label", "The note says: " + $("note").textContent);
  tell("");
  setTimeout(() => { if (sealed) $("close").focus({ preventScroll: true }); }, 1300);
});
$("close")?.addEventListener("click", () => {
  if (!sealed || !post.classList.contains("open")) return;
  putAway();
  seal.then?.();
});
/// The boba is free. `now`: another link was opened meanwhile, so nothing has to melt away.
function putAway(now) {
  if (!post) return;       // a browser can still hold the page from before the notes for a few minutes
  sealed = false;
  document.body.classList.remove("sealed");
  canvas.removeAttribute("aria-hidden");
  post.classList.add("gone");
  if (now) post.hidden = true; else setTimeout(() => { if (!sealed) post.hidden = true; }, 350);
}

// MARK: opening a link

async function open() {
  const mine = ++turn, text = location.hash.slice(1);
  release();
  putAway(true);
  boba = null; taps = 0; early = null;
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
    if (boba.beside) { boba.lean(); if (saved > 0 || strawIn()) { boba.beside = false; boba.pose(0, 0, 0); boba.straw.out = false; } }
    canvas.setAttribute("role", "button"); canvas.tabIndex = 0;
    canvas.setAttribute("aria-label", boba.beside ? "The boba, with its straw beside it. Press to put the straw in." : "The boba. Press and hold to sip.");
    fit();
    const hint = () => boba.beside ? "Drag the straw into the boba" : Sip.needsTap() ? "Tap to start" : "Press and hold to sip";
    const greet = hint => say("A boba for " + (alone(boba.d.to) || "you"), "From " + (alone(boba.d.from) || "a friend"), hint);
    if (boba.d.note && post) {
      const reach = canvas.tabIndex;
      deliver(boba.d.note, () => { canvas.tabIndex = reach; if (saved >= 1) empty(); else tell(hint()); });
      greet("Tap the envelope to read your note");
    } else if (saved >= 1) empty(); else greet(hint());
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
