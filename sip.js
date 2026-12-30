// The sound of sipping: "slurp, slurp". Tea is pulled up a straw into a mouth, soft and close.
// It is made right here out of a little breath, many tiny wet gulps and a mouth shape, so there is no recording to load.
// Amy, Dec 30: not "a water gurgling sound", and then "a little bit more liquidy, like they're slurping liquid and not air".
// It plays only while a finger holds the boba, and it stays silent on a phone that is switched to silent.
const Sip = (() => {
"use strict";

/// Which of the choices plays: "wet" (G: short slurps with a little liquid), "wetter" (H: the same with clearly more liquid),
/// "pearls" (I: lower and longer, wet, and a soft pop when a pearl comes up).
const KIND = "pearls", LOUD = 0.62, LEVEL = 0.1, RATE = 32000;

// MARK: making the sound

/// The same numbers every time, so the sound is the same on every phone.
function dice(seed) { return () => { seed = seed + 0x6D2B79F5 | 0; let t = Math.imul(seed ^ seed >>> 15, 1 | seed); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }

const bell = r => Math.sqrt(-2 * Math.log(1 - r())) * Math.cos(2 * Math.PI * r());

/// How each of the three slurps. The numbers were not guessed: a search moved them until the sound was close to
/// measurements of real straw slurps and the Mac's own sound recognition called it "slurp" and no longer "water".
/// mouth: its tones as [height, how narrow, how loud]. puffs: how many small puffs of air in a second, `uneven` ones,
/// each gone after `fall` seconds. wave, sway: a slower come and go on top. rise, round, lips: how the mouth moves.
/// breath: how much of the air is left. drops: tiny gulps in a second, `drop` is how the straw and mouth ring with each.
/// dark: everything above this gets softer. rumble: everything below gets softer.
const HOW = {
  wet: { long: [0.5, 0.62], gap: [0.17, 0.25], mouth: [[481, 4.69, 0.8], [1691, 5.26, 1], [2336, 2.54, 0.05], [5000, 7.27, 1], [5547, 3, 0.144]],
    puffs: 60.6, faster: 0.283, uneven: 0.569, fall: 0.00531, turn: 0.138, ticks: 0.418, air: 0.337, wave: 30, sway: 0.689, rise: 0.143, round: -0.297, when: 1.21, lips: 0.171, open: 0.08, close: 0.0337, floor: 0.1, swell: 0.785, dark: 2126, rumble: 380,
    breath: 0.674, drops: 49.6, drop: { tones: [[800, 0.171], [1795, 0.55], [2500, 0.05], [4204, 0.25]], ring: 0.00665, strong: 0.21, differ: 0.1, bent: 0.0833 } },
  wetter: { long: [0.5, 0.62], gap: [0.17, 0.25], mouth: [[481, 4.69, 0.8], [1691, 5.26, 1], [2336, 2.54, 0.05], [5000, 7.27, 1], [5547, 3, 0.144]],
    puffs: 60.6, faster: 0.283, uneven: 0.569, fall: 0.00531, turn: 0.138, ticks: 0.418, air: 0.518, wave: 30, sway: 0.689, rise: 0.143, round: -0.297, when: 1.21, lips: 0.171, open: 0.08, close: 0.0337, floor: 0.1, swell: 0.785, dark: 2126, rumble: 380,
    breath: 0.674, drops: 49.6, drop: { tones: [[800, 0.171], [1795, 0.8], [2500, 0.05], [4204, 0.25]], ring: 0.00665, strong: 0.255, differ: 0.1, bent: 0.0833 } },
  pearls: { long: [0.62, 0.76], gap: [0.38, 0.5], mouth: [[342, 4.91, 0.561], [550, 5, 1], [1700, 6.13, 0.12], [4849, 8.49, 0.314], [5714, 3, 0.109]],
    puffs: 137, faster: -0.0435, uneven: 1.22, fall: 0.00551, turn: 0.0992, ticks: 0.293, air: 0.624, wave: 4.94, sway: 1, rise: 0.198, round: -0.3, when: 1.1, lips: 0.394, open: 0.08, close: 0.126, floor: 0.223, swell: 0.642, dark: 3345, rumble: 489,
    breath: 0.681, drops: 49.7, drop: { tones: [[600, 0.983], [1850, 0.535], [2300, 0.2], [4800, 0.1]], ring: 0.00376, strong: 0.234, differ: 0.0694, bent: 0.0169 } },
};

/// One little gulp of tea: straw, tongue and cheeks ring together for a moment. Every gulp has a slightly different shape.
function drop(out, sr, at, r, { tones, ring, strong, differ, bent }, loud, deep) {
  const all = deep * Math.exp(bell(r) * differ), a = at * sr | 0, long = 0.6 + 0.8 * r();
  for (const [height, part] of tones) {
    const f = Math.min(6500, height * all * Math.exp(bell(r) * differ * 0.5)), fall = ring * long * Math.sqrt(1000 / f), bow = bell(r) * bent, g = loud * strong * part * (0.4 + 0.9 * r());
    let turn = 0;
    for (let i = 0, n = Math.min(out.length - a, fall * 6 * sr); i < n; i++) {
      const t = i / sr;
      turn += 2 * Math.PI * f * (1 + bow * Math.min(1, t / 0.02)) / sr;
      out[a + i] += g * Math.min(1, t / 0.0006) * Math.sin(turn) * Math.exp(-t / fall);
    }
  }
}

/// One slurp of `long` seconds, added to `out` from `at` seconds on. `deep`: a little lower or higher than usual.
function slurp(out, sr, at, r, how, long, loud = 1, deep = 1) {
  const n = Math.round(long * sr), from = Math.round(at * sr), gate = new Float32Array(n), tick = new Float32Array(n), bend = new Float32Array(n), drip = new Float32Array(n);
  // little gulps of tea let the air through in short puffs, close together and very uneven
  const one = [how.wave * (0.8 + 0.4 * r()), r() * 7], two = [how.wave * 2.3 * (0.8 + 0.4 * r()), r() * 7], wave = ([f, p], t) => Math.sin(2 * Math.PI * f * t + p);
  for (let t = 0.004 * r(); t < long; t -= Math.log(1 - r()) / (how.puffs * (1 + how.faster * t / long))) {
    const a = t * sr | 0, big = Math.min(4, Math.exp(bell(r) * how.uneven)) * Math.max(0.02, 1 - how.sway * (0.5 + 0.3 * wave(one, t) + 0.2 * wave(two, t)));
    const rise = 0.0006 * sr, fall = how.fall * (0.5 + r()) * sr, turn = how.turn * bell(r), hit = big * how.ticks * (r() < 0.5 ? -1 : 1), w = 0.0004 * sr;
    for (let i = a; i < Math.min(n, a + rise + fall * 5); i++) { const k = i - a, v = k < rise ? k / rise : Math.exp(-(k - rise) / fall); gate[i] += big * v; bend[i] += turn * v; }
    for (let i = a; i < Math.min(n, a + w * 2); i++) tick[i] += hit * Math.sin(Math.PI * (i - a) / (w * 2));
    // the tea itself: a little gulp comes with a puff, never by itself, so it is wet but never a stream
    const gulps = how.drops / how.puffs * Math.min(1.8, 0.4 + big);
    for (let c = gulps; c > 0; c--) if (c >= 1 || r() < c) drop(drip, sr, t + (c === gulps ? 0 : 0.005 * r()), r, how.drop, Math.min(1.8, 0.3 + big) * (0.4 + 0.6 * r()), deep * (1 + how.rise * (t / long - 0.5) * 2 + how.round * (Math.sin(Math.PI * Math.pow(t / long, how.when)) - 0.6)));
  }
  const tones = how.mouth.map(([f, q, g]) => ({ f: f * deep, k: 1 / q, g, a: 0, b: 0, c1: 0, c2: 0, c3: 0 }));
  const step = f => 1 - Math.exp(-2 * Math.PI * f / sr), dark = step(how.dark), rumble = step(how.rumble);
  let smooth = 0, turned = 0, d1 = 0, d2 = 0, low = 0;
  for (let i = 0; i < n; i++) {
    const t = i / sr, p = t / long;
    if (i % 16 === 0) {      // the mouth moves: "sl-ur-p"
      turned += 0.18 * (bend[i] - turned);
      const shape = (1 + how.rise * (p - 0.5) * 2 + how.round * (Math.sin(Math.PI * Math.pow(p, how.when)) - 0.6)) * (1 - how.lips * Math.max(0, 1 - (long - t) / 0.05)) * Math.max(0.5, Math.min(1.6, 1 + turned));
      for (const m of tones) { const g = Math.tan(Math.PI * Math.min(0.45, m.f * shape / sr)); m.c1 = 1 / (1 + g * (g + m.k)); m.c2 = g * m.c1; m.c3 = g * m.c2; }
    }
    const open = Math.min(1, t / how.open), shut = Math.min(1, (long - t) / how.close), arc = how.floor + (1 - how.floor) * (p < how.swell ? Math.sin(Math.PI / 2 * p / how.swell) : Math.cos(Math.PI / 2 * 0.6 * (p - how.swell) / (1 - how.swell)));
    smooth += 0.6 * (gate[i] - smooth);
    const x = ((r() * 2 - 1) * (how.air + smooth) + tick[i] * 3) * open * open * shut * arc;
    let y = 0;
    for (const m of tones) { const v3 = x - m.b, v1 = m.c1 * m.a + m.c2 * v3, v2 = m.b + m.c2 * m.a + m.c3 * v3; m.a = 2 * v1 - m.a; m.b = 2 * v2 - m.b; y += v1 * m.k * m.g; }
    d1 += dark * (y - d1); d2 += dark * (d1 - d2); low += rumble * (d2 - low);
    out[(from + i) % out.length] += ((d2 - low) * how.breath + drip[i] * open * shut * arc) * loud;
  }
}

/// A pearl arrives: a small, round, dull "pop", like lips letting go. It does not glide and it does not ring.
function pop(out, sr, at, r, loud) {
  const f = 370 + 80 * r(), n = 0.08 * sr | 0, from = Math.round(at * sr);
  let low = 0;
  for (let i = 0; i < n; i++) {
    const t = i / sr;
    low += 0.12 * (r() * 2 - 1 - low);
    out[(from + i) % out.length] += loud * Math.min(1, t / 0.0025) * (0.34 * Math.sin(2 * Math.PI * f * t) * Math.exp(-t / 0.0114) + 0.1 * Math.sin(2 * Math.PI * f * 2.4 * t) * Math.exp(-t / 0.0063) + 0.5 * low * Math.exp(-t / 0.0114));
  }
}

/// Which throw of the dice is used, for the slurps and for the last one: the best of sixty.
const SEEDS = { wet: [7, 8], wetter: [7, 8], pearls: [25, 30] };

/// Slurps with small breaths between them, that can go round and round. `starts` says where each one begins, in seconds.
function stream(sr, kind, seed = SEEDS[kind][0]) {
  const r = dice(seed), how = HOW[kind], some = ([a, b]) => a + (b - a) * r(), plan = [];
  let t = 0.02;
  for (let c = 0; c < { wet: 10, wetter: 10, pearls: 7 }[kind]; c++) { const long = some(how.long); plan.push([t, long, some([0.82, 1]), some([0.95, 1.06])]); t += long + some(how.gap); }
  const out = new Float32Array(Math.round(t * sr));
  for (const [at, long, loud, deep] of plan) slurp(out, sr, at, r, how, long, loud, deep);
  even(out, sr, kind === "pearls" ? LEVEL * 1.25 : LEVEL);
  if (kind === "pearls") plan.forEach(([at, long], c) => { if (c % 4 !== 2) pop(out, sr, at + long + 0.02, r, 0.24 + 0.08 * r()); });
  out.starts = plan.map(p => p[0]);
  return out;
}

/// The last sip: only a little is left, so there is more air in it, it stumbles, and a short one comes after it.
function last(sr, kind, seed = SEEDS[kind][1]) {
  const r = dice(seed), full = HOW[kind], how = { ...full, sway: 1, wave: 9, uneven: 0.9, close: 0.05, breath: Math.max(0.85, full.breath), air: Math.max(0.3, full.air), drops: full.drops * 0.6 }, out = new Float32Array(1.35 * sr | 0);
  slurp(out, sr, 0, r, how, 0.78);
  slurp(out, sr, 0.9, r, { ...how, close: 0.12 }, 0.42, 0.6, 1.05);
  return even(out, sr, LEVEL);
}

/// All of it at one loudness (measured only where there is sound), with the highest tips rounded off.
function even(out, sr, level) {
  const step = 0.05 * sr | 0, parts = [];
  for (let i = 0; i + step <= out.length; i += step) { let s = 0; for (let k = i; k < i + step; k++) s += out[k] * out[k]; parts.push(s / step); }
  const top = Math.max(...parts), heard = parts.filter(p => p > top / 30), k = level / Math.sqrt(heard.reduce((a, b) => a + b) / heard.length);
  for (let i = 0; i < out.length; i++) out[i] = 0.55 * Math.tanh(out[i] * k / 0.55);
  return out;
}

if (typeof window === "undefined") return { stream, last };

// MARK: playing it

let data = null, ctx = null, tone = null, run = null, end = null, holding = false;

/// Worked out while the page is still quiet, because it takes a moment and nothing may stop under a finger.
function ready() { if (!data) data = [stream(RATE, KIND), last(RATE, KIND)]; }
window.addEventListener("load", () => setTimeout(ready, 600));

function build() {
  if (ctx) return true;
  const Audio = window.AudioContext || window.webkitAudioContext;
  if (!Audio) return false;
  try {
    // under the friend's own music, and silent when the phone is
    if (navigator.audioSession) navigator.audioSession.type = "ambient";
    ctx = new Audio();
    ready();
    const buffer = d => { const b = ctx.createBuffer(1, d.length, RATE); b.getChannelData(0).set(d); return b; };
    [tone, end] = data.map(buffer);
    return true;
  } catch { ctx = null; return false; }
}
function wake() { if (ctx.state !== "running") ctx.resume().catch(() => {}); }
/// Every touch has its own volume, so what fades out never mixes with what begins.
function fade(g, to, over) {
  const now = ctx.currentTime;
  g.cancelScheduledValues(now); g.setValueAtTime(g.value, now); g.linearRampToValueAtTime(to, now + over);
}
let turn = -1;
function on() {
  holding = true;
  if (!ctx) return;          // the first touch of all: see `allow`
  wake();
  if (!run) {
    const source = ctx.createBufferSource(), volume = ctx.createGain();
    source.buffer = tone; source.loop = true; volume.gain.value = 0;
    source.connect(volume); volume.connect(ctx.destination);
    run = { source, gain: volume.gain };
    // every touch begins with a new slurp, never in the middle of a breath
    const starts = data[0].starts;
    turn = turn < 0 ? Math.random() * starts.length | 0 : (turn + 1 + (Math.random() * 3 | 0)) % starts.length;
    source.start(0, starts[turn]);
    fade(run.gain, LOUD, 0.02);
  }
}
function level() {}          // a slurp does not get higher or lower with the tea: that would sound like a cup filling up
function off() {
  if (!holding) return;
  holding = false;
  if (!ctx) return;
  const old = run;
  run = null;
  if (old) { fade(old.gain, 0, 0.09); old.source.stop(ctx.currentTime + 0.12); }
}
function finish() {
  if (!holding) return;
  off();
  if (!ctx) return;
  const s = ctx.createBufferSource(), g = ctx.createGain();
  s.buffer = end; g.gain.value = LOUD;
  s.connect(g); g.connect(ctx.destination);
  s.start(ctx.currentTime + 0.22);
}
// A page may only make a sound once somebody has clicked, pressed a key, or tapped: on a phone that counts when the finger
// lifts. Safari never plays anything on a page that tried before that (tested on iOS 26), so nothing is started earlier.
function allow(goOn) {
  if (!build()) return;
  wake();
  if (goOn && holding && !run) on();
}
for (const t of ["pointerup", "touchend"]) window.addEventListener(t, () => allow(false), { capture: true, passive: true });
for (const t of ["mousedown", "keydown"]) window.addEventListener(t, () => allow(true), true);
document.addEventListener("visibilitychange", () => { if (document.hidden && ctx) { off(); ctx.suspend().catch(() => {}); } });

/// True on a phone until the first tap: sound needs one.
const needsTap = () => !ctx && !!(window.AudioContext || window.webkitAudioContext) && matchMedia("(pointer: coarse)").matches;

return { on, level, off, finish, needsTap, get state() { return ctx ? ctx.state : "none"; } };
})();
if (typeof module !== "undefined") module.exports = Sip;
