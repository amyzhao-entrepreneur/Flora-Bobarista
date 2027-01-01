// Draws the exact boba that somebody made in Flora Bobarista, and lets it be sipped until the cup is empty.
// The whole drink is inside the link, after the "#". Nothing is sent anywhere.
// boba/data.js comes first: it holds every picture and color there is.
(() => {
"use strict";

const FORMATS = [2, 3], SHORT = 4, NOTE = 5, LONGEST = 3000;
const clamp = (v, a = 0, b = 1) => Math.max(a, Math.min(b, v));
const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a)); return t * t * (3 - 2 * t); };
const mix = (a, b, t) => a.map((v, i) => v + (b[i] - v) * t);

// MARK: reading a link. Anybody can write one, so nothing in it is trusted.

class Bits {
  constructor(bytes) { this.b = bytes; this.i = 0; }
  get(n) {
    let v = 0;
    for (; n > 0; n--, this.i++) {
      const at = this.i >> 3;
      if (at >= this.b.length) throw new Error("too short");
      v = v * 2 + (this.b[at] >> (7 - (this.i & 7)) & 1);
    }
    return v;
  }
  x() { return (this.get(8) - 128) / 100; }
  y() { return (this.get(9) - 40) / 100; }
}

const CONTROL = /[\u0000-\u001f\u007f-\u009f\u200e\u200f\u2028-\u202e\u2066-\u2069]/g;       // signs that are not seen but move others around

function readLink(text) {
  // dots may be put into a link: Messages cuts one with more than 301 letters and digits in a row
  text = (text || "").replace(/\./g, "");
  if (!text || text.length > LONGEST || !/^[A-Za-z0-9_-]+$/.test(text)) throw new Error("not a boba");
  const raw = atob(text.replace(/-/g, "+").replace(/_/g, "/") + "=".repeat((4 - text.length % 4) % 4));
  const all = Uint8Array.from(raw, c => c.charCodeAt(0)), bytes = all.subarray(0, all.length - 1);
  let sum = 2166136261;
  for (const c of bytes) sum = Math.imul(sum ^ c, 16777619) >>> 0;
  if (((sum ^ sum >>> 16) & 255) !== all[all.length - 1]) throw new Error("damaged");

  // format 5 is format 4 with a note after the two names
  if (bytes[0] === SHORT * 16 || bytes[0] === NOTE * 16) return readShort(bytes.subarray(1), bytes[0] === NOTE * 16);

  const r = new Bits(bytes), list = (n, make) => Array.from({ length: n }, make);
  const format = r.get(4);
  if (!FORMATS.includes(format)) throw new Error("newer");
  const more = format > 2;       // since format 3: no straw yet, closed lids, the logo, powder, and a top that went around
  const d = { serial: r.get(32), cup: r.get(16) };
  const name = () => new TextDecoder().decode(Uint8Array.from(list(r.get(8), () => r.get(8))))
    .replace(CONTROL, "").trim();
  d.to = name();
  d.from = name();
  d.pours = list(r.get(4), () => ({ key: r.get(16), amount: r.get(8) / 255, blend: r.get(3) / 7 }));
  d.squeezed = r.get(1) === 1;
  d.around = r.get(4);
  const inCup = bits => {
    const kinds = list(r.get(bits), () => r.get(16)), out = [];
    if (!kinds.length) return out;
    let number = 0;
    for (let runs = r.get(8); runs > 0; runs--) {
      const kind = kinds[r.get(bits)];
      for (let n = r.get(8); n > 0; n--, number++) {
        if (!r.get(1)) continue;
        out.push({ kind, number, x: r.x(), y: r.y(), z: (r.get(5) - 16) / 20 });
      }
    }
    return out;
  };
  d.pieces = inCup(5);
  d.ice = inCup(4);
  d.syrups = list(r.get(6), () => ({ kind: r.get(16), points: list(r.get(7), () => [r.get(8) / 255 * 2 * Math.PI, r.get(7) / 80, r.get(3) / 4 + 0.5]) }));
  if (r.get(1)) d.cream = { key: r.get(16), view: r.get(3), low: r.y(), high: r.y(), wide: r.x(), over: r.get(4), pressed: r.get(3) };
  if (d.cream?.over || d.cream?.pressed) d.cream.way = r.get(5);
  // the straw may still lie beside the drink: then this is where it will be
  if (r.get(1)) d.straw = { beside: more && r.get(1) === 1, key: r.get(16), foot: [r.x(), r.y()], tip: [r.x(), r.y()], dips: r.y() };
  if (r.get(1)) d.lid = { key: r.get(16), high: r.y(), shut: more && r.get(1) === 1 };
  if (r.get(1)) d.ear = { key: r.get(16), view: r.get(6), x: r.x(), y: r.y(), behind: r.get(1) === 1 };
  if (more && r.get(1)) d.sticker = { angle: r.get(9) / 512 * 2 * Math.PI, y: r.get(9) / 200, size: r.get(7) / 200 };
  if (more && r.get(1)) d.logo = { symbol: r.get(5), color: r.get(2), back: r.get(4), symbolAt: [r.get(8) / 255, r.get(8) / 255], nameAt: [r.get(8) / 255, r.get(8) / 255], font: r.get(4), name: name() };
  d.dust = more ? list(r.get(2), () => ({ key: r.get(16), shakes: r.get(3) })) : [];
  const under = () => d.dust.map(() => r.get(3));      // how many shakes of each powder came after something
  // where a skewer or something under a film comes out of piped cream: rows of spots around it, each with how far it is in front of the cream there
  const shore = () => { const n = more && r.get(1) ? r.get(5) : 0; return n ? { top: r.y(), rows: list(n, () => list(11, () => r.get(3))) } : null; };
  const kinds = list(r.get(6), () => r.get(16));
  d.top = list(r.get(8), () => {
    switch (r.get(2)) {
      case 0: return { t: "deco", kind: kinds[r.get(6)], view: r.get(more ? 11 : 10), x: r.x(), y: r.y(), roll: more ? (r.get(4) - 8) / 12 : 0, under: under(), shore: shore() };
      case 1: return { t: "drizzle", kind: r.get(16), points: list(r.get(7), () => [r.x(), r.y()]), under: under() };
      case 2: return { t: "special", key: r.get(16), x: r.x(), y: r.y(), scale: r.get(7) / 100, roll: (r.get(8) - 128) / 40, dips: r.y(), side: more ? r.get(5) : 0, shore: shore() };
      default:
        switch (r.get(2)) {
          case 0: return { t: "cream" };
          case 1: return { t: "straw" };
          case 2: return { t: "wedge", key: r.get(16), view: r.get(4), x: r.x(), y: r.y(), behind: more && r.get(1) === 1 };
          default: return { t: "deco", slid: true, kind: kinds[r.get(6)], view: r.get(10), x: r.x(), y: r.y(), roll: (r.get(5) - 16) / 12, behind: r.get(1) === 1 };
        }
    }
  });
  return d;
}

// MARK: short links. Since format 4 the whole drink is one very large number (BobaPack.swift in the game writes it, in the same
// order). Every value takes exactly the room it needs, and those that come often take less: COMMON, and it learns while it goes.

// how coarse a full drink is: the grid for what is in the cup and its steps of depth, the grid of the top, of syrup around and up, and of
// drizzle; whether pictures, turns and rolls are told; and from which on the page puts some pieces in place by itself
const LEVELS = [[1, 1, 1, 1, 1, 1, "pictures turns rolls"], [2, 1, 1, 1, 1, 1, "pictures turns rolls"], [2, 2, 2, 2, 2, 2, "pictures turns rolls"], [2, 2, 2, 2, 2, 2, "turns rolls"],
  [3, 3, 3, 3, 3, 3, "turns"], [4, 4, 4, 3, 3, 3, ""], [4, 4, 4, 3, 3, 4, "page"], [5, 5, 4, 4, 4, 4, "page"], [5, 8, 5, 5, 4, 4, "page"], [6, 8, 5, 6, 4, 4, "page"], [6, 8, 5, 6, 5, 5, "page"],
  [6, 8, 6, 7, 5, 5, "page"], [6, 8, 6, 8, 5, 6, "page"]].map(([grid, depth, top, around, up, drizzle, tells]) => ({ grid, depth, top, around, up, drizzle, ...Object.fromEntries(tells.split(" ").map(t => [t, true])) }));
const LETTERS = " etaoinshrdlucmfwypvbgkjqxz'.,!-&0123456789";
const WORK = 3e6;        // no real drink comes near this: a link made by hand must not keep the page busy
const MOST = 260;        // so many pieces, and no more, does the page put into a cup by itself

class Packed {
  constructor(bytes) {   // the last byte is the lowest
    this.x = []; this.learned = {}; this.was = {}; this.work = 0;
    for (let i = bytes.length - 1; i >= 0; i -= 2) this.x.push(bytes[i] + (i ? bytes[i - 1] * 256 : 0));
  }
  /// One of `n` values that all come equally often.
  u(n) { const x = this.x; if ((this.work += x.length + 1) > WORK) throw new Error("damaged"); let r = 0; for (let i = x.length - 1; i >= 0; i--) { r = r * 65536 + x[i]; x[i] = Math.floor(r / n); r %= n; } while (x.length && !x[x.length - 1]) x.pop(); return r; }
  back(n, add) { const x = this.x; for (let i = 0; i < x.length; i++) { add += x[i] * n; x[i] = add % 65536; add = Math.floor(add / 65536); } while (add) { x.push(add % 65536); add = Math.floor(add / 65536); } }
  pick(w, sum) { const r = this.u(sum); let c = 0, v = 0; while (c + w[v] <= r) c += w[v++]; this.back(w[v], r - c); return v; }
  /// One of `n` values. `own` keeps count of its own.
  s(name, n, own = name) {
    const m = this.learned[own] ??= { w: Array.from({ length: n }, (_, i) => COMMON[name] ? COMMON[name][i] ?? 1 : 24) }; m.sum ??= m.w.reduce((a, b) => a + b, 0);
    const v = this.pick(m.w, m.sum); m.w[v] += 24; m.sum += 24; return v;
  }
  yes(name) { return this.s(name, 2) === 1; }
  /// A number that is mostly near 0: how many digits, then the digits, then on which side of 0.
  n(name) {
    const k = this.s(name, 12); if (!k) return 0;
    const v = this.u(2 ** (k - 1)) + 2 ** (k - 1), minus = this.s(name + " back", 2, name + (this.was[name] ?? 0)); this.was[name] = minus ? 2 : 1; return minus ? -v : v;
  }
  h(name, usual) { return (this.n(name) + usual) / 100; }
  key(all) { const i = this.u(all.length + 1); return i < all.length ? all[i] : this.u(65536); }
  name() {
    if (this.yes("is the café")) return "Flora Bobarista Café";
    let out = "", up = true, last = 0;
    for (let n = this.u(64); n > 0; n--) {
      const k = this.s(last ? "sign" : "letter", LETTERS.length + 1);
      if (k < LETTERS.length) { const l = LETTERS[k]; out += l >= "a" && l <= "z" && this.s(up ? "large first" : "large", 2) ? l.toUpperCase() : l; up = l === " "; last = 0; continue; }
      if (this.s("sign near", 2)) last = (last >> 7) * 128 + this.u(128);
      else { const k = this.s("sign from", 6); last = k === 5 ? this.u(544) * 2048 + this.u(2048) : [0x80, 0x4e00, 0x1f000, 0x200d, 0xfe0f][k] + this.u([0x780, 0x5200, 0x1000, 1, 1][k]); }
      out += String.fromCodePoint(Math.min(last, 0x10ffff)); up = false;
    }
    return out.replace(CONTROL, "").trim();
  }
  /// Places on a grid, from its upper left to its lower right.
  places(grid) {
    let left = this.u(256); if (!left) return [];
    const x = this.u(320) - 160, y = this.u(420) - 60, wide = this.u(320) + 1, tall = this.u(420) + 1, out = [];
    for (let cell = 0; left; ) {
      const rest = wide * tall - cell - 1;
      if (rest > 0 && this.pick([left, rest], left + rest)) { cell++; continue; }
      out.push([(x + cell % wide * grid) / 100, (y - Math.floor(cell / wide) * grid) / 100]); left--;
    }
    return out;
  }
}

function readShort(bytes, noted) {
  const r = new Packed(bytes), list = (n, make) => Array.from({ length: n }, make), L = LEVELS[r.u(16)];
  if (!L) throw new Error("newer");
  const d = { serial: r.u(4096) * 4096 + r.u(4096), cup: r.key(KNOWN.cups), to: r.name(), from: r.name() };
  d.note = noted ? r.name() : "";
  d.pours = list(r.s("pours", 16), () => ({ key: r.key(KNOWN.liquids), amount: r.u(256) / 255, blend: r.s("blend", 8) / 7 }));
  d.squeezed = r.yes("squeezed");
  d.around = r.s("around", 12);
  const inCup = (what, known) => {
    const kinds = [], kind = (name, own) => { const k = r.s(name, 33, own); if (!k) kinds.push(r.key(known)); return kinds[(k || kinds.length) - 1]; };
    const all = r.places(L.grid).map(([x, y], i) => {
      if (!i) kinds.push(r.key(known));
      const k = i ? kind("kind", what + "kind") : kinds[0], z = (r.s(`${what} deep ${L.depth}`, Math.floor(32 / L.depth) + 1) * L.depth - 16) / 20;
      return { kind: k, number: L.pictures ? r.u(48) : i * 7 % 48, x, y, z };
    });
    if (L.page && what === "pieces") d.rest = list(r.s("fills", 32), () => ({ kind: kind("fill kind"), count: r.n("fill count"), low: r.s("fill low", 16) / 10, high: r.s("fill high", 16) / 10 }));
    return all;
  };
  d.pieces = inCup("pieces", KNOWN.toppings);
  d.ice = inCup("ice", KNOWN.ices);

  // a line of syrup goes around the cup without a seam, and the picture needs it in parts that each lie within one turn
  const sweets = []; let first = [0, 0], thick = 0;
  d.syrups = list(r.u(128), () => {
    let k = r.s("sweet", 64), x, y; if (!k) k = sweets.push(r.key(KNOWN.syrups));
    const points = list(r.s("bends", 128) + 1, (_, j) => {
      if (j) { x += r.n("sweet x"); y += r.n("sweet y"); } else { x = first[0] + r.n("sweet next"); y = first[1] + r.n("sweet top"); first = [x, y]; }
      if (!j || !L.page) thick = r.s("thick", 8, "thick" + thick);
      return [x * L.around / 255 * 2 * Math.PI, y * L.up / 80, thick / 4 + 0.5];
    });
    return withinTurns(points).map(points => ({ kind: sweets[k - 1], points }));
  }).flat();

  if (r.yes("cream")) { d.cream = { key: r.key(KNOWN.creams), view: r.s("cream view", 8), low: r.h("low", 94), high: r.h("high", 127), wide: r.h("wide", 52), over: r.s("ran", 16), pressed: r.s("pressed", 8) }; if (d.cream.over || d.cream.pressed) d.cream.way = r.u(32); }
  if (r.yes("straw")) { const foot = [r.h("foot x", -13), r.h("foot y", 10)]; d.straw = { foot, beside: r.yes("beside"), key: r.key(KNOWN.straws), tip: [r.h("tip x", 7), r.h("tip y", 212)], dips: r.h("dips", 125) }; }
  if (r.yes("lid")) d.lid = { key: r.key(KNOWN.lids), high: r.h("lid high", 150), shut: r.yes("shut") };
  if (r.yes("ear")) d.ear = { key: r.key(KNOWN.ears), view: r.u(64), x: r.h("ear x", 0), y: r.h("ear y", 100), behind: r.yes("ear behind") };
  if (r.yes("sticker")) d.sticker = { angle: r.u(512) / 512 * 2 * Math.PI, y: r.u(512) / 200, size: r.u(128) / 200 };
  if (r.yes("logo")) d.logo = { symbol: r.u(32), color: r.u(4), back: r.u(16), symbolAt: [r.u(256) / 255, r.u(256) / 255], nameAt: [r.u(256) / 255, r.u(256) / 255], font: r.u(16), name: r.name() };
  d.dust = list(r.s("dusts", 4), () => ({ key: r.key(KNOWN.decorations), shakes: r.u(8) }));
  let was = d.dust.map(() => 0);
  const under = () => was = was.map(v => v + r.n("under"));
  const shore = () => {
    if (!r.yes("shore")) return null;
    const top = r.h("shore top", 150), rows = [];
    for (let n = r.u(32), j = 0; j < n; j++) { rows.push([]); for (let i = 0; i < 11; i++) { const a = i ? rows[j][i - 1] : j ? rows[j - 1][0] : 3, b = j ? rows[j - 1][i] : a, k = i && j ? rows[j - 1][i - 1] : a; rows[j].push(r.s("shore", 8, "shore" + clamp(a + b - k, Math.min(a, b), Math.max(a, b)))); } }
    return { top, rows };
  };

  const kinds = []; d.top = [];
  const kind = () => { let k = r.s("deco kind", 64); if (!k) k = kinds.push({ key: r.key(KNOWN.decorations), spins: r.s("spins", 16), most: r.n("views") }); return k - 1; };
  const view = (k, any) => { const { spins, most } = kinds[k], lean = r.s("lean", Math.max(0, most) + 1, "lean" + k) * spins; return lean + (L.turns ? r.u(Math.max(1, spins)) : any % Math.max(1, spins)); };
  for (let what; (what = r.s("what", 8)); ) {
    if (what === 1) {
      r.places(L.top).forEach(([x, y], i) => { const k = kind(), v = view(k, i * 7 + 3); d.top.push({ t: "deco", kind: kinds[k].key, view: v, x, y, roll: L.rolls ? r.n("roll") / 12 : 0, under: under(), shore: shore() }); });
      if (L.page) for (let n = r.s("top fills", 32); n > 0; n--) { const k = kind(), v = view(k, 0); d.top.push({ t: "rest", kind: kinds[k].key, count: r.n("fill count"), view: v, spins: Math.max(1, kinds[k].spins), under: was }); }
    } else if (what === 2) {
      let k = r.s("drizzle", 64), x, y; if (!k) k = kinds.push({ key: r.key(KNOWN.decorations), spins: 1, most: 0 });
      const points = list(r.s("turns", 128) + 1, (_, j) => { if (j) { x += r.n("run x"); y += r.n("run y"); } else { x = r.u(320) - 160; y = r.u(420) - 60; } return [x * L.drizzle / 100, y * L.drizzle / 100]; });
      d.top.push({ t: "drizzle", kind: kinds[k - 1].key, points, under: under() });
    } else if (what === 3) d.top.push({ t: "special", key: r.key(KNOWN.specials), x: r.h("special x", 0), y: r.h("special y", 110), scale: r.n("scale") / 100 + 1, roll: r.n("special roll") / 40, dips: r.h("special dips", -40), side: r.u(32), shore: shore() });
    else if (what === 4) d.top.push({ t: "wedge", key: r.key(KNOWN.specials), view: r.u(16), x: r.h("wedge x", 0), y: r.h("wedge y", 100), behind: r.yes("wedge behind") });
    else if (what === 7) d.top.push({ t: "deco", slid: true, kind: kinds[kind()].key, view: r.u(1024), x: r.h("slid x", 0), y: r.h("slid y", 80), roll: r.n("slid roll") / 12, behind: r.yes("slid behind") });
    else d.top.push({ t: what === 5 ? "cream" : "straw" });
  }
  if (r.x.length) throw new Error("damaged");
  return d;
}

/// A line in parts that each lie within one turn of the cup, from 0 to all the way around.
function withinTurns(all) {
  const whole = 2 * Math.PI, turn = x => Math.floor(x / whole), out = []; let now = turn(all[0][0]), last = all[0], part = [[last[0] - now * whole, last[1], last[2]]];
  for (const q of all.slice(1)) {
    for (let guard = 0; turn(q[0]) !== now && guard < 40; guard++) {
      const up = q[0] > last[0], k = ((up ? now + 1 : now) * whole - last[0]) / (q[0] - last[0] || 1), at = last.map((v, i) => v + (q[i] - v) * k);
      part.push([up ? whole : 0, at[1], at[2]]); out.push(part); part = [[up ? 0 : whole, at[1], at[2]]]; now += up ? 1 : -1;
    }
    part.push([q[0] - now * whole, q[1], q[2]]); last = q;
  }
  if (part.length > 1 || !out.length) out.push(part);
  const long = out.filter(p => p.some(q => Math.hypot(q[0] - p[0][0], q[1] - p[0][1]) > 1e-4)); return long.length ? long : [out[0]];
}

/// A very full cup says of some pieces only which, how many and between which heights. They go into the gaps between the others, always
/// the same way for the same boba.
function fillIn(d) {
  const cup = book.cups[d.cup]; let seed = d.serial || 1, more = MOST;
  if (!cup) return;
  const dice = () => { seed = seed + 0x6d2b79f5 >>> 0; let t = Math.imul(seed ^ seed >>> 15, seed | 1); t ^= t + Math.imul(t ^ t >>> 7, t | 61); return ((t ^ t >>> 14) >>> 0) / 4294967296; };
  const mixed = rest => { const all = rest.flatMap(f => Array(clamp(f.count, 0, MOST)).fill(f)).slice(0, more); more -= all.length; for (let i = all.length - 1; i > 0; i--) { const j = dice() * (i + 1) | 0; [all[i], all[j]] = [all[j], all[i]]; } return all; };
  // of some spots the one that is farthest from everything that is there
  const spot = (all, r, near, enough, tries, any) => { let best, most = -Infinity; for (let i = 0; i < tries; i++) { const [x, y] = any(); let free = enough; for (const p of all) free = Math.min(free, Math.hypot(p.x - x, p.y - y) - near * (p.r + r)); if (free > most) { most = free; best = { x, y, r }; } } all.push(best); return best; };
  if (d.rest?.length) {
    const size = k => book.toppings[k]?.r ?? 0.07, all = d.pieces.map(p => ({ x: p.x, y: p.y, r: size(p.kind) }));
    const round = y => Math.max(...cup.r[Math.round(clamp((y - cup.from) / (cup.h - cup.from)) * (cup.rows - 1))].map((r, i, row) => r * Math.sin(i / row.length * 2 * Math.PI))) / 1000, wide = (y, r) => Math.max(0.05, Math.min(round(y - r), round(y), round(y + r)) - r * 1.1);
    // seen a little from above, the bottom of a round cup is lowest in the middle
    const bottom = (x, y, r) => cup.from - book.pitch * Math.sqrt(Math.max(0, round(y) ** 2 - x * x)) + r;
    d.pieces = [...d.pieces, ...mixed(d.rest).map(f => {
      const r = size(f.kind), at = spot(all, r, 0.7, 0.15, 40, () => { const y = f.low + (f.high - f.low) * dice(), x = (dice() * 2 - 1) * wide(y, r); return [x, Math.max(y, bottom(x, y, r))]; });
      return { kind: f.kind, number: dice() * 48 | 0, x: at.x, y: at.y, z: -0.1 + dice() * 0.4 };
    })];
  }
  // on the top they lie between those whose place is known, turned like most of their kind
  const top = []; let run = [];
  const close = () => {
    const rest = run.filter(t => t.t === "rest"), here = run.filter(t => t.t !== "rest"); run = [];
    if (!rest.length || !here.length) { top.push(...here); return; }
    const all = here.map(t => ({ x: t.x, y: t.y, r: 0.05 })), known = [...all], mid = ["x", "y"].map(k => known.reduce((s, p) => s + p[k], 0) / known.length), one = () => known[dice() * known.length | 0];
    const put = mixed(rest).map(f => {
      const p = spot(all, 0.05, 0.6, 0.5, 60, () => { const a = one(), b = one(), t = dice(); return [mid[0] + (a.x + (b.x - a.x) * t - mid[0]) * 0.95, mid[1] + (a.y + (b.y - a.y) * t - mid[1]) * 0.95]; });
      const far = t => Math.hypot(t.x - p.x, t.y - p.y), near = here.filter(t => t.kind === f.kind).sort((a, b) => far(a) - far(b))[0];
      return { t: "deco", kind: f.kind, view: Math.floor(f.view / f.spins) * f.spins + (dice() * f.spins | 0), x: p.x, y: p.y, roll: 0, under: near?.under ?? f.under, shore: null };
    });
    top.push(...[...put, ...here].map((t, i) => [t, i]).sort((a, b) => b[0].y - a[0].y || a[1] - b[1]).map(a => a[0]));
  };
  for (const t of d.top) if (t.t === "rest" || t.t === "deco" && !t.slid) run.push(t); else { close(); top.push(t); }
  close(); d.top = top;
}

// Frozen on Dec 31, 2026: links that were sent are read with these. NEVER CHANGE THEM (the game has the same in BobaPackTables.swift).
const KNOWN = { cups: [8653,9022,9591,9816,20021,23368,26935,28580,32352,34064,34950,35605,35666,36781,37122,38369,39692,40353,40662,41973,42090,44352,44755,45624,46411,50536,51474,51847,53153,53532,54187,55991,56864,57372,62957,63096,63603,64350,64423,64476,64563,64932,65082],
  liquids: [605,638,2989,3823,4483,7430,8724,9015,11175,13151,14354,16467,16685,17746,17886,19059,19870,20662,20989,22879,26115,26495,26853,29340,30697,32056,34473,35566,35700,39219,40869,43518,44830,45097,47707,48178,48212,48633,51878,53420,55106,58683,58738,59517,59601,61214,61528,63021,63535,63612,63883,65051],
  toppings: [4621,6703,8074,9139,11534,21740,23941,24711,25402,25446,27855,31114,45670,47197,48261,48685,53349,54689,57717,62164,63726,63949,64477,65162],
  ices: [1576,3706,12427,18450,20044,52057,52127,65031],
  syrups: [1734,2116,2758,9141,10248,11423,33544,34049,37222,37512,45070,46771,48021,48251,49580],
  creams: [6224,42755,62673],
  decorations: [8082,8366,9380,11297,11547,13075,14113,14799,16768,16903,16982,19120,19441,20006,21362,22386,22416,23210,24964,25317,26211,26566,26655,26848,26997,27018,27449,28467,28932,31438,32060,32143,32797,33238,33389,36415,37222,37437,38565,38639,39804,41878,41961,43130,43378,44809,46423,47504,49352,50476,52320,53079,56596,57541,60216,61143,62861],
  straws: [3996,5501,5536,5543,6322,6502,6544,7030,7079,7279,7696,8761,9311,10584,10605,10808,13190,13376,15115,17431,17897,20599,21070,21282,23548,24937,27096,29142,31612,37882,39608,41255,42305,42371,43264,44291,45836,50201,52619,53682,54282,55142,55194,58433,58758,58776,61619,62480,62606,64317],
  lids: [140,151,233,333,373,402,565,608,973,1013,1081,1415,1561,1715,1978,1986,2108,2212,2433,2650,2779,2805,2908,2975,3023,3167,3184,3291,3293,3467,3918,4487,4513,4545,4768,4879,5036,5360,5390,5539,5608,5897,5965,5993,6060,6197,6533,6592,6598,6648,6708,6734,7298,7302,7328,7642,7739,7755,7814,8290,8528,8633,9233,9263,9401,9454,10053,10543,10873,10946,11835,11882,11936,12197,12216,12487,12612,12625,13051,13231,13396,13916,14920,14945,15312,15361,15703,15824,16338,16493,16508,16572,16649,16817,16974,16993,17073,17180,17309,17607,17700,17829,17893,18003,18570,18659,18886,19039,19943,20032,20084,20099,20195,20263,20317,20418,20568,20865,20952,21000,21119,21136,21231,21302,21546,21690,21729,21877,22099,22242,22414,22537,22594,22888,23154,23254,23399,23510,23545,23601,23635,23682,23686,23743,23923,24204,25009,25013,25233,25285,25655,25674,25733,26347,26403,26494,26709,26827,27369,27474,27510,27560,27749,27891,27911,28004,28213,28254,28385,28619,28635,28653,29068,29090,29099,29166,29261,29283,29329,29780,29814,29850,30151,30260,30268,30339,30347,30461,30647,30795,30941,31237,31522,31532,31761,32162,32321,32435,32561,32800,32913,33242,33287,33877,33884,33985,34052,34200,34367,34407,34426,34466,35141,35155,35332,35464,35491,35622,35646,35750,35828,36102,36186,36363,37202,37540,37578,37810,37900,38396,38532,38690,38773,38845,39075,39361,39476,39874,39882,39944,39967,40152,40216,40600,40635,40850,40854,40917,41208,41527,42122,42183,42465,42491,42496,42684,42790,43062,43283,43604,43796,43823,43941,44002,44073,44324,44797,45111,45374,45503,45733,45734,45845,46028,46104,46297,46443,46449,46457,47007,47156,47793,47978,48147,48237,48733,48891,49059,49723,50075,50106,50278,50337,50433,50536,50673,50926,50966,51023,51081,51271,51272,51604,51654,51742,51851,51885,52427,52518,52882,53015,53153,53177,53319,53384,53398,53405,53782,53943,54035,54045,54642,54693,54856,54980,55001,55018,55197,55349,55451,55481,55820,55961,56112,56225,56252,56523,56553,56742,56918,56964,57118,57167,57287,57331,57731,57773,57794,57802,57837,58037,58118,58122,58126,58183,58400,58523,58742,58930,58972,59012,59058,59127,59150,59224,59281,59775,59845,59917,59986,60314,60379,60527,60615,61058,61077,61221,61591,61814,61993,62011,62040,62173,62245,62250,62363,62380,62403,62423,62443,62549,62778,62834,62933,63244,63352,63368,63455,63868,63894,64131,64152,64324,64578,64739,64940,65038,65169,65222,65294,65343,65482],
  ears: [827,1620,1650,1775,2067,2236,2345,2562,3019,3034,3821,4499,4604,4976,5219,6530,6828,6933,7716,8834,9134,9292,9467,9644,10059,10383,10797,10855,10964,10968,11439,11677,11958,12078,12210,12274,12280,12317,12365,12369,12476,12587,12795,12806,13009,13166,13562,13600,13605,13751,13892,14116,14389,14496,14643,14787,14822,14874,15081,15500,15721,16107,16171,16202,16252,16326,16707,17510,17609,17677,18354,18871,19209,19237,19281,19563,19608,19842,19907,20056,20308,20487,20658,20781,20884,20917,20955,21182,21201,21290,21356,21528,21717,21830,21858,22019,22405,22417,22615,22698,22754,22789,22841,22957,23086,23229,23295,23321,23690,23900,24111,24520,24588,24830,24946,24984,25205,25315,25322,25453,25573,25706,25815,26080,26343,26478,26527,27672,27731,27789,27846,27957,28002,28578,28864,29405,29523,30123,30171,30217,30434,30453,30907,30912,31060,31093,31124,31130,31556,31681,31688,32049,32305,32414,32598,32891,33028,33089,33458,33625,34191,34351,34970,35325,35432,35640,35774,35827,36141,36378,36398,36551,36820,37060,37326,37359,37365,37608,37691,37728,37746,37847,37930,37936,38187,38484,38493,38593,38979,39382,39467,40205,40525,40752,40835,40888,41131,41432,42074,42442,42725,44043,44193,44343,44423,45038,45073,45544,45585,45710,45743,46396,46585,46971,47246,47524,47550,47819,48022,48300,48387,48984,49060,50654,50961,51332,52041,53084,53821,53980,54731,54795,55132,55246,55359,55378,55495,55567,55628,55672,55693,56035,56094,56301,56895,57111,57258,57850,57929,57932,58075,58098,58651,59174,59284,59767,60128,60529,60652,60688,60706,60914,61174,61281,61353,61468,61494,61571,61583,61652,61767,61899,62006,62248,62269,62433,62450,62502,62602,62673,63183,63248,63294,63488,63513,63600,63641,63747,63834,64086,64229,64394,64485,64746,64779,64857,65104,65247,65527],
  specials: [858,899,970,1084,1296,1455,1661,2484,2511,2855,2857,2928,3121,3238,3597,3674,3738,5084,5279,5487,5996,7178,7356,7552,7925,7955,8117,8201,9461,9830,9969,10039,10090,10310,12410,12488,12570,14407,14539,15001,15115,15312,15432,15544,16680,17064,17371,17605,17682,17877,18038,18049,18145,18246,18503,18676,18730,18793,18974,18982,19121,19353,19440,19652,19656,19939,20233,20287,20315,21515,21705,23218,23384,23666,23777,23960,24007,24331,24365,24696,24813,25644,25862,26034,26413,26450,26523,26904,27381,27850,29532,29574,29735,29844,29865,29899,30229,31370,31489,31686,31751,31836,31892,31955,32051,32083,32238,32249,32480,32612,33226,33504,33912,34037,34142,34421,34765,36243,36337,36482,38652,39167,39760,41690,42675,43012,43155,43528,43838,44687,45875,46001,46174,46313,46452,46564,46669,46963,47047,47210,47424,47661,47838,48063,48093,48328,48347,48353,48359,48800,49038,49231,49250,49378,49393,49521,49592,49623,50257,50530,51085,51240,51534,51921,51930,53179,53461,54176,54835,55644,56055,56900,57016,57490,57697,57753,57951,58164,58334,58356,58929,58947,59385,59498,59840,60185,60664,60748,60779,61514,62356,62445,63239,63920,63998,64045,64077,64182,64387,64807,64894,65035,65099,65240,65246]};
const COMMON = {"letter":[60,100,50,95,65,65,70,45,35,60,35,55,35,25,35,15,12,28,15,10,20,18,14,8,1,2,5,4,4,2,3,2,4,2,2,2,2,2,2,2,2,2,2,25],
  "sign":[15,25,13,24,17,17,18,12,9,15,9,14,9,7,9,4,3,7,4,3,5,5,4,2,1,1,2,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,420],
  "large first":[40,200],
  "large":[230,8],
  "sign near":[60,180],
  "sign from":[60,90,60,20,30,10],
  "is the café":[100,140],
  "pours":[1,192,48,1,1,1,1,1,1,1,1,1,1,1,1,1],
  "blend":[240,1,1,1,1,1,1,1],
  "squeezed":[240,1],
  "around":[174,9,11,4,11,2,6,5,1,1,12,5],
  "pieces deep 1":[1,1,1,1,1,1,1,2,3,6,11,13,13,19,20,14,13,27,17,18,18,16,17,7,4,1,1,1,1,1,1,1,1],
  "kind":[2,223,7,3,2,1,2,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1],
  "ice deep 1":[1,1,1,1,1,2,1,1,1,5,15,20,20,15,13,16,17,16,12,17,18,24,13,5,2,1,2,1,1,1,1,1,1],
  "sweet":[54,186,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1],
  "bends":[1,128,88,14,1,7,2,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1],
  "sweet next":[1,3,42,62,61,47,9,11,4,1,1,1],
  "sweet next back":[230,10],
  "sweet top":[193,1,1,1,2,17,18,10,1,1,1,1],
  "sweet top back":[233,7],
  "thick":[1,22,37,1,181,1,1,1],
  "sweet x":[77,90,49,11,5,5,4,1,1,1,1,1],
  "sweet x back":[120,120],
  "sweet y":[1,1,6,60,127,43,3,1,1,1,1,1],
  "sweet y back":[21,219],
  "cream":[38,202],
  "straw":[31,209],
  "foot x":[58,1,3,32,137,3,6,1,1,1,1,1],
  "foot x back":[195,45],
  "foot y":[134,99,7,1,1,1,1,1,1,1,1,1],
  "beside":[215,25],
  "tip x":[133,4,7,55,1,4,37,1,1,1,1,1],
  "tip y":[72,30,79,21,16,13,10,1,1,1,1,1],
  "tip y back":[226,14],
  "dips":[18,25,13,40,45,58,38,3,1,1,1,1],
  "dips back":[139,101],
  "lid":[90,150],
  "lid high":[1,1,4,1,79,77,81,1,1,1,1,1],
  "lid high back":[128,112],
  "shut":[191,49],
  "ear":[191,49],
  "ear x":[1,1,6,1,6,1,228,1,1,1,1,1],
  "ear x back":[48,192],
  "ear y":[1,1,1,1,1,204,36,1,1,1,1,1],
  "ear y back":[240,1],
  "ear behind":[204,36],
  "sticker":[226,14],
  "logo":[226,14],
  "dusts":[210,30,1,1],
  "what":[40,60,48,20,3,32,33,3],
  "deco kind":[177,12,16,15,8,6,5,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1],
  "spins":[1,1,1,51,8,41,1,1,31,1,109,1,1,1,1,1],
  "views":[86,1,15,15,54,41,22,5,1,1,1,1],
  "lean":[88,1,14,2,2,5,9,1,3,37,1,7,2,3,1,1,1,12,2,2,1,1,1,1,5,2,1,3,1,1,3,1,1,1,1,1,1,1,3,1,1,2,1,2,1,1,1,1,1,1,1,1,1,1,1,1,1,2,1,6,1,1,1,1,2,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1],
  "roll":[167,34,20,20,1,1,1,1,1,1,1,1],
  "shore":[162,6,5,4,5,5,2,51],
  "views back":[240,1],
  "pieces deep 2":[1,1,1,1,5,17,25,38,27,44,37,33,11,2,1,1,1],
  "ice deep 2":[1,1,2,3,2,19,40,28,33,28,35,37,7,3,2,1,1],
  "pieces deep 4":[1,1,11,54,72,71,30,2,1],
  "ice deep 4":[1,3,8,70,62,71,21,5,1],
  "pieces deep 8":[1,11,67,161,1],
  "fills":[1,217,11,2,2,2,5,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1],
  "fill kind":[21,209,8,2,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1],
  "fill count":[1,26,20,17,161,16,1,1,1,1,1,1],
  "fill count back":[240,1],
  "fill low":[67,163,9,1,1,2,1,1,1,1,1,1,1,1,1,1],
  "fill high":[1,6,87,118,9,5,2,1,2,3,6,2,1,1,1,1],
  "ice deep 8":[1,45,127,65,2],
  "top fills":[214,4,7,7,1,1,3,3,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1],
  "cream view":[4,170,12,4,6,26,12,6],
  "low":[45,1,23,16,51,89,15,1,1,1,1,1],
  "low back":[94,146],
  "high":[41,9,32,15,34,29,76,4,1,1,1,1],
  "high back":[145,95],
  "wide":[18,28,41,83,56,15,1,1,1,1,1,1],
  "wide back":[137,103],
  "ran":[230,1,1,1,1,1,1,3,6,1,1,1,1,1,1,1],
  "pressed":[222,4,4,1,9,1,1,1],
  "drizzle":[124,69,38,4,2,4,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1],
  "turns":[4,51,29,22,11,6,13,7,66,6,3,4,5,2,3,3,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1],
  "run x":[8,22,67,85,42,16,1,1,1,1,1,1],
  "run x back":[98,142],
  "run y":[62,93,63,19,3,1,1,1,1,1,1,1],
  "run y back":[61,179],
  "foot y back":[96,144],
  "tip x back":[28,212],
  "roll back":[113,127],
  "under":[114,39,58,30,1,1,1,1,1,1,1,1],
  "under back":[158,82],
  "special x":[30,1,12,17,36,130,15,1,1,1,1,1],
  "special x back":[162,78],
  "special y":[3,3,16,24,36,73,27,57,1,1,1,1],
  "special y back":[128,112],
  "scale":[206,1,6,10,7,3,4,4,1,1,1,1],
  "special roll":[145,2,17,42,30,4,1,1,1,1,1,1],
  "special roll back":[168,72],
  "special dips":[143,1,1,1,1,1,1,7,90,1,1,1],
  "wedge x":[1,13,13,1,1,67,147,1,1,1,1,1],
  "wedge x back":[107,133],
  "wedge y":[1,1,1,1,27,160,53,1,1,1,1,1],
  "wedge y back":[213,27],
  "wedge behind":[173,67],
  "slid x":[1,1,1,1,1,1,221,19,1,1,1,1],
  "slid x back":[161,79],
  "slid y":[1,1,1,1,87,41,112,1,1,1,1,1],
  "slid y back":[207,33],
  "slid roll":[54,14,33,112,27,1,1,1,1,1,1,1],
  "slid behind":[74,166],
  "shore top":[1,1,12,37,34,80,51,26,1,1,1,1],
  "shore top back":[65,175],
  "slid roll back":[127,113],
  "scale back":[131,109],
  "special dips back":[240,1]};

// MARK: colors, mixed the way the game does it

const hex = s => [1, 3, 5].map(i => parseInt(s.slice(i, i + 2), 16) / 255);
const curve = Float32Array.from({ length: 1025 }, (_, i) => { const v = i / 1024; return v <= 0.0031308 ? 12.92 * v : 1.055 * v ** (1 / 2.4) - 0.055; });
const css = (c, light = 1, warm = [1, 1, 1]) => `rgb(${c.map((v, i) => Math.round(Math.min(1, curve[Math.round(clamp(v) * 1024)] * light * warm[i]) * 255)).join()})`;
/// Syrup and drizzle the way the light falls on them, a little deeper than their plain color.
const plain = s => hex(s).map(v => v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
const syrupy = (s, k, more = 0.016) => css(plain(s).map((v, i) => v * k * [1, 0.92, 0.88][i] + more));

function tone(l, t, magic) {
  let { deep, base, light } = l;
  if (magic > 0) {
    const p = l.purple ? magic : magic * 0.62;
    deep = mix(deep, l.purple ? [0.52, 0.03, 0.62] : [0.95, 0.42, 0.40], p);
    base = mix(base, l.purple ? [0.83, 0.13, 0.76] : [0.98, 0.45, 0.55], p);
    light = mix(light, l.purple ? [0.98, 0.42, 0.84] : [1, 0.55, 0.70], p);
  }
  return t < 0.45 ? mix(deep, base, smooth(0, 0.45, t)) : mix(base, light, smooth(0.45, 1, t));
}

// MARK: the pictures

const book = window.BOBA_BOOK, byKey = {}, cupNames = new Set(Object.values(book.cups).map(c => c.id));
for (const [id, p] of Object.entries(book.pictures)) (byKey[p.f & 65535] ??= []).push(Object.assign(p, { id, cup: id.split(":").find(x => cupNames.has(x)), side: /^special:.*~\d+$/.test(id) && !cupNames.has(id.split(":").pop()) }));
/// The picture a link means. Two may have the same number, but never two of the same kind for the same cup (pack.py looks after that).
const pick = (key, kinds, cup = "") => byKey[key]?.find(p => !p.side && kinds.includes(p.id.split(":")[0]) && (!p.cup || p.cup === cup || p.cup === cup.split("~")[0]));
for (const l of Object.values(book.liquids)) for (const k of ["deep", "base", "light"]) l[k] = hex(l[k]);

const picture = src => new Promise((ok, no) => {
  const i = new Image();
  i.onload = () => (i.decode ? i.decode().catch(() => {}) : Promise.resolve()).then(() => ok(i));
  i.onerror = no;
  i.src = src;
});

// MARK: the boba

const STRAW = 0.092, SYRUP = 0.022, SHINE = 0.025;

class Boba {
  /// Seconds of sipping in one cup.
  static HOLD = 13;

  static async load(text, home = "boba/") {
    const b = new Boba(readLink(text));
    // each picture once; a missing one leaves that piece out, only the cup has to be there
    await Promise.all([...b.needs].map(async p => {
      if (!p.img) try { p.img = await picture(home + p.f + ".webp"); } catch { if (p === b.cupPicture) throw new Error("offline"); }
    }).concat(b.logo ? [b.logo.ready()] : []));
    b.dust();
    return b;
  }

  constructor(d) {
    this.d = d;
    const shape = book.cups[d.cup];
    if (!shape) throw new Error("newer");
    fillIn(d);
    this.shape = shape;
    // a cup that was turned has pictures of its own: "teddy-bear~3" is the bear, three steps around
    const [base, side = 0] = shape.id.split("~");
    this.base = base; this.side = +side;
    this.bear = base === "teddy-bear"; this.petals = base === "flower-glass";
    this.sin = Math.sin(book.pitch); this.cos = Math.cos(book.pitch);
    this.needs = new Set();
    const need = p => { if (p) this.needs.add(p); return p; }, P = book.pictures;
    this.cupPicture = need(P["cup:" + shape.id]);
    this.rim = need(P["rim:" + shape.id]);
    this.skin = need(P["skin:" + shape.id]);
    this.face = need(P["face:" + shape.id]);
    this.front = need(P["front:" + shape.id]);      // the near petals of the flower glass, or an ear of the bear
    this.mist = this.petals ? 0.04 : base === "milk-carton" ? 0.012 : 0;   // molded glass lightens what is behind it, dark colors most

    this.pours = d.pours.map(p => ({ ...p, liquid: book.liquids[p.key] })).filter(p => p.liquid && p.amount > 0);
    this.full = clamp(this.pours.reduce((s, p) => s + p.amount, 0));
    this.milky = this.pours.some(p => p.liquid.opaque);
    this.veil = this.pours.reduce((s, p) => s + p.amount * (p.liquid.opaque ? 0.22 : 0.08), 0) / Math.max(0.0001, this.full);
    this.magic = d.squeezed && this.pours.some(p => p.liquid.purple) ? 1 : 0;

    // in a cup that was turned a star or a bear is seen from another side
    const around = id => d.around && P[`${id}~${d.around}`] || P[id];
    this.pieces = d.pieces.map(p => { const k = book.toppings[p.kind]; return k && { ...p, r: k.r, pic: need(around("topping:" + k.id)) }; }).filter(p => p && p.pic);
    this.ice = d.ice.map(p => { const k = book.ices[p.kind]; return k && { ...p, pic: need(around("ice:" + k.id)) }; }).filter(p => p && p.pic);
    this.syrups = d.syrups.map(s => ({ color: book.syrups[s.kind], points: s.points })).filter(s => s.color && s.points.length);
    // what the syrup does to the tea when it melts: its color, and how much of it there is
    const much = this.syrups.map(s => s.points.reduce((sum, q, i, all) => sum + (i ? Math.min(0.3, Math.hypot(0.5 * (q[0] - all[i - 1][0]), q[1] - all[i - 1][1])) : 0.04) * q[2], 0)), all = much.reduce((a, b) => a + b, 0);
    this.sweet = all && { share: Math.min(0.36, all * 0.1), color: this.syrups.reduce((c, s, i) => c.map((v, j) => v + plain(s.color)[j] * much[i] / all), [0, 0, 0]) };
    const cream = d.cream && book.creams[d.cream.key];
    const creamy = v => v >= 0 ? P[`cream:${cream.id}:${shape.id}:${v}`] || creamy(v - 1) : null;
    this.cream = cream && { ...d.cream, style: cream.style, pic: need(creamy(d.cream.view)) };
    if (this.cream && !this.cream.pic) this.cream = null;
    this.powders = d.dust.map(q => ({ ...q, colors: book.decorations[q.key]?.colors })).filter(q => q.shakes && q.colors?.length);
    if (this.cream && this.powders.length) this.cream.up = need(P[this.cream.pic.id.replace(/^cream:[^:]+/, "up:" + cream.style)]);
    // cream on the outside of the cup: what ran over, and what a film pressed out
    this.runs = this.cream ? [["o", d.cream.over], ["p", d.cream.pressed]].map(([k, n]) => ({ view: n - 1, over: k === "o", pic: n && need(P[`runs:${cream.id}:${base}:${d.cream.way}:${k}`]), far: n && k === "o" && need(P[`runs:${cream.id}:${base}:${d.cream.way}:b`]), back: n && need(P[`runs:${cream.id}:${base}:${d.cream.way}:${k === "o" ? "a" : "q"}`]) })).filter(r => r.pic && r.view < r.pic.n) : [];
    this.wear(need, P);
    const straw = d.straw && need(pick(d.straw.key, ["straw"])), lid = d.lid && need(pick(d.lid.key, ["lid", "flap"], shape.id));
    this.straw = straw ? { ...d.straw, pic: straw, home: { foot: d.straw.foot, tip: d.straw.tip, dips: d.straw.dips } } : null;
    this.beside = !!(this.straw && d.straw.beside);
    this.lid = lid ? { ...d.lid, pic: lid, back: need(P["back:" + lid.id]) } : null;
    if (this.lid && d.lid.shut) {      // without a straw the lid has no opening
      this.lid.shutPic = need(P["shut:" + lid.id]); this.lid.shutBack = need(P["shut:back:" + lid.id]);
      if (this.bear && /flatColor/.test(lid.id)) this.lid.plug = need(P["shut:button"]);
    }
    if (d.logo && book.logo) this.logo = new Logo(d.logo, need);
    this.sticker = this.logo && d.sticker?.size ? d.sticker : null;
    if (base === "milk-carton" && this.lid && book.roofs) this.fold(need, P);
    else if (this.side && this.lid && /:flat/.test(this.lid.pic.id)) this.fit(need, P);
    const film = this.lid && /:flat|^petals/.test(this.lid.pic.id);
    this.top = d.top.map(t => {
      if (t.t === "deco" || t.t === "drizzle") {
        const k = book.decorations[t.kind];
        if (!k) return null;
        if (t.t === "drizzle") return t.points.length ? { ...t, color: k.color } : null;
        // pictures of things that a film pressed thin are counted after the usual ones, and then those that lean far
        let view = t.view, pic = P["slid:" + k.id];
        if (!t.slid) for (const kind of ["deco:", "thin:", "steep:"]) {
          pic = P[kind + k.id];
          if (!pic || view < (pic.n || 1)) break;
          view -= pic.n || 1;
        }
        return pic && view < (pic.n || 1) ? { ...t, view, pic: need(pic), big: !!pic.b } : null;
      }
      if (t.t === "special" || t.t === "wedge") {
        const front = pick(t.key, [t.t], shape.id), pic = need(front && t.side && P[`${front.id}~${t.side}`] || front);
        // on a sealed cup it stands on the film, only the sugar crust is part of the drink
        return pic ? { ...t, pic, big: !!pic.b, guest: film && t.t === "special" && !(t.dips > -0.3) && !/brulee/.test(pic.id) } : null;
      }
      return t;
    }).filter(Boolean);
    // a cane that hangs over the near side of the rim comes twice: the second one says what of it is in front of the glass
    this.top = this.top.filter((t, i, all) => {
      const of = t.t === "special" && t.shore && !(t.dips > -0.3) && all.slice(0, i).findLast(u => u.t === "special" && u.pic === t.pic && u.dips > -0.3);
      if (of) of.hook = t.shore;
      return !of;
    });
    for (const t of this.top) if (t.dips > -0.3) t.deep = this.depth(t);
    if (this.straw && !this.top.some(t => t.t === "straw")) this.top.push({ t: "straw" });
    const inFront = this.top.findIndex(t => t.t === "straw");
    if (inFront >= 0) this.top.forEach((t, i) => { if (i < inFront) t.beyond = true; else if (t.t === "drizzle") t.over = true; });

    this.plan();
    this.sipped = 0;
    this.moves = [];
    this.crumbs = [];
  }

  /// How far in front of the middle of the cup the lower end of a cane or a skewer is. The link does not say it, but how it is turned and where it is seen do.
  depth(t) {
    const cane = /^special:candy/.test(t.pic.id), out = cane ? 0.1 : 0.05, a = (t.side || 0) * Math.PI / 12, c = Math.cos(a), s = Math.sin(a);
    if (cane && this.lid?.back || Math.abs(c) < 0.35) {
      if (!cane) return 0.02;
      const foot = this.shape.wall + 0.052 + (this.lid?.back && this.cream ? 0.2 : 0);
      return Math.max(-0.6, Math.min(0.6, (foot * this.cos - t.y) / this.sin));
    }
    return out * c - (t.x - out * s) / c * s;
  }

  /// The milk carton has a roof instead of a lid: glass in the color of the straw, its folds and a fin. The half that is at the back stands up while the carton is open.
  fold(need, P) {
    const { id, high } = this.lid.pic, color = id.split(":").pop(), up = this.lid.high - high, end = this.side ? "~" + this.side : "";
    this.flap = need(P[this.side ? "flap:" + this.shape.id : "flap:milk-carton:" + color]);
    if (this.side) this.fin = this.dye(need(P["flapfin:" + this.shape.id]), color, 0.35);
    if (id.startsWith("flap:")) { this.lid = null; return; }
    const i = book.roofs.reduce((best, tall, i) => Math.abs(tall - book.roofs[0] - up) < Math.abs(book.roofs[best] - book.roofs[0] - up) ? i : best, 0);
    Object.assign(this.lid, { up, tint: hex(color).map((v, i) => (1 - (1 - (1 - (1 - v) * 0.2925) ** 0.45) * 0.5) * [1, 0.995, 0.98][i]), back: need(P[`back:roof:${i}${end}`]), roof: need(P[`roof:${i}${end}`]), folds: need(P[`folds:${i}${end}`]), beyond: need(P[`back:folds:${i}${end}`]) });
    if (this.side) this.lid.pic = this.dye(need(P["fin:" + this.shape.id]), color, 0.35);
  }

  /// A flat lid on a cup that is not round and stands turned. The film is the same from every side, and the rim comes from the picture of the cup.
  fit(need, P) {
    const { id } = this.lid.pic, flower = this.bear && id.includes("flatColor");
    const pic = flower ? this.dye(need(P["petals:" + this.side % 3]), id.split(":").pop(), 0.6) : need(P["film:" + id]);
    if (pic) Object.assign(this.lid, { pic, button: flower && need(P.button) });
  }

  /// The flower at the ear of the bear.
  wear(need, P) {
    const e = this.d.ear, name = e && pick(e.key, ["ear"])?.id;
    if (!name) return;
    const part = Math.floor(e.view / 8), pic = need(P[part ? `${name}~${part}` : name]);
    if (pic) this.ear = { ...e, pic, view: e.view % 8 };
  }

  /// Something that was drawn in white and gets the color of the straw, `soft` parts of it white. The color goes on when the picture is there.
  dye(pic, color, soft) { return pic && { ...pic, img: null, white: pic, tint: hex(color).map(v => v + (1 - v) * soft) }; }
  dyed(pic) {
    if (pic?.white && !pic.img && pic.white.img) pic.img = this.tinted(pic.white, pic.tint).img;
    return pic;
  }

  /// White glass in a color.
  tinted(pic, tint) {
    if (!pic?.img) return pic;
    const sheet = document.createElement("canvas"), q = sheet.getContext("2d");
    sheet.width = pic.w; sheet.height = pic.h;
    q.drawImage(pic.img, 0, 0);
    q.globalCompositeOperation = "multiply"; q.fillStyle = `rgb(${tint.map(v => Math.round(v * 255)).join()})`; q.fillRect(0, 0, pic.w, pic.h);
    q.globalCompositeOperation = "destination-in"; q.drawImage(pic.img, 0, 0);
    return { ...pic, img: sheet };
  }

  /// How tall the whole thing is, straw and all, so the page can make room for it.
  get height() {
    let y = this.shape.h * this.cos + 0.1;
    if (this.straw) y = Math.max(y, this.straw.home.tip[1]);
    if (this.lid) y = Math.max(y, this.lid.high);
    for (const pic of [this.cupPicture, this.flap]) if (pic) y = Math.max(y, pic.y / book.ppu);
    for (const t of this.top) if (t.pic) y = Math.max(y, t.y + (t.pic.y / book.ppu));
    return y + 0.05;
  }
  get width() { return Math.max(this.cupPicture.w / book.ppu, (this.petals && this.front?.w || 0) / book.ppu, 1.3); }

  // MARK: a straw that is still beside the drink. It leans on the cup until somebody drags it in.

  /// Where the straw is, as a distance from its place in the drink: to the right, up along its own way, and how much more it leans.
  pose(right, up, lean) {
    const { foot, tip } = this.straw.home, x = tip[0] - foot[0], y = tip[1] - foot[1], long = Math.hypot(x, y), a = Math.atan2(x, y);
    const from = [foot[0] + right + Math.sin(a) * up, foot[1] + Math.cos(a) * up];
    // it turns around its middle, where the finger is
    const mid = [from[0] + x / 2, from[1] + y / 2], half = [Math.sin(a + lean) * long / 2, Math.cos(a + lean) * long / 2];
    Object.assign(this.straw, { right, up, lean, foot: [mid[0] - half[0], mid[1] - half[1]], tip: [mid[0] + half[0], mid[1] + half[1]] });
  }
  /// The highest thing the straw has to go through, and how far out it is when its point just touches that.
  get gate() {
    const { foot, tip, dips } = this.straw.home, top = this.lid && this.sipped === 0 ? this.lid.high * this.cos : dips;
    return (top - foot[1]) / Math.max(0.1, (tip[1] - foot[1]) / Math.hypot(tip[0] - foot[0], tip[1] - foot[1]));
  }
  /// A film has to be pierced, and every lid that is still closed. Other domes, caps and the flower lid of the bear have a hole.
  get sealed() { return !!this.lid && this.sipped === 0 && (this.shut || /:flat/.test(this.lid.pic.id) && !(this.bear && /flatColor/.test(this.lid.pic.id))); }
  /// A lid that came without an opening has none until the straw has gone through it.
  get shut() { return !!this.lid?.shut && (!this.straw || (this.beside && !this.popped)); }

  /// Its place beside the cup: on the table, leaning on whatever sticks out farthest.
  lean() {
    const { foot, tip } = this.straw.home, long = Math.hypot(tip[0] - foot[0], tip[1] - foot[1]), LEAN = 0.2, k = 60;
    const c = document.createElement("canvas"), q = c.getContext("2d"), keep = [this.s, this.cx, this.cy, this.beside, this.straw];
    c.width = Math.ceil(3.4 * k); c.height = Math.ceil((this.height + 0.3) * k);
    Object.assign(this, { s: k, cx: c.width / 2, cy: c.height - 0.2 * k, beside: false, straw: null, bare: true });
    this.draw(q, 0);
    this.bare = false; this.tank = null;
    [this.s, this.cx, this.cy, this.beside, this.straw] = keep;
    const px = q.getImageData(0, 0, c.width, c.height).data;
    let at = 0;
    for (let y = 0; y < c.height; y++) {
      const up = (c.height - 0.2 * k - y) / k;
      if (up < 0 || up > long * Math.cos(LEAN)) continue;
      let x = c.width - 1;
      while (x > 0 && px[(y * c.width + x) * 4 + 3] < 90) x--;
      at = Math.max(at, (x + 1 - c.width / 2) / k + Math.tan(LEAN) * up);
    }
    // the middle of the straw, seen from the middle it has in the drink
    const low = at + STRAW / Math.cos(LEAN) + 0.01, a = Math.atan2(tip[0] - foot[0], tip[1] - foot[1]), up = (0.03 + Math.cos(LEAN) * long / 2 - (foot[1] + tip[1]) / 2) / Math.cos(a);
    this.rest = { right: low - Math.sin(LEAN) * long / 2 - (foot[0] + tip[0]) / 2 - Math.sin(a) * up, up, lean: -LEAN - a };
    this.pose(this.rest.right, this.rest.up, this.rest.lean);
    this.straw.out = true;
    /// how far the whole picture reaches to the right
    this.reach = low + STRAW;
  }

  /// A finger comes down at a spot of the canvas. True when it is on the straw; `near` is how far beside it still counts.
  grab(px, py, near) {
    const x = (px - this.cx) / this.s, y = (this.cy - py) / this.s, { foot, tip } = this.straw;
    const dx = tip[0] - foot[0], dy = tip[1] - foot[1], t = clamp(((x - foot[0]) * dx + (y - foot[1]) * dy) / (dx * dx + dy * dy));
    if (Math.hypot(x - foot[0] - dx * t, y - foot[1] - dy * t) > Math.max(0.2, near / this.s)) return false;
    const [mx, my] = this.moved(this.straw);
    this.hand = { x: x - mx, y: y - my, at: [mx, my] };
    this.way = null;
    return true;
  }
  drag(px, py) { if (this.hand) this.hand.at = [(px - this.cx) / this.s - this.hand.x, (this.cy - py) / this.s - this.hand.y]; }
  /// Let go: over the cup it goes in, anywhere else it goes back to its place beside it.
  drop() {
    if (!this.hand) return;
    this.hand = null;
    const { right, up, out } = this.straw, over = Math.abs(right) < this.width * 0.45 && up < this.gate + 1.2;
    this.way = !out ? [[0, 0, 0]] : over ? this.over() : [[this.rest.right, this.rest.up, this.rest.lean]];
  }
  /// The straw goes in without being dragged, for a keyboard and for somebody who taps.
  insert() { this.hand = null; this.way = this.over(); }
  over() { return [[0, this.gate + 0.1, 0], [0, 0, 0]]; }
  /// It hops a little: this is what has to be moved.
  hop(now) { if (!this.hand && !this.way) this.hopped = now; }

  /// The straw as a plain shift of its middle, and back.
  moved({ right, up }) { const [s, c] = this.slope; return [right + s * up, c * up]; }
  get slope() { const { foot, tip } = this.straw.home, x = tip[0] - foot[0], y = tip[1] - foot[1], l = Math.hypot(x, y); return [x / l, y / l]; }

  /// Moves the straw on by one picture.
  carry(dt, now) {
    if (!this.beside) return;
    const s = this.straw, gate = this.gate;
    let right, up, lean, pace = 30;
    if (this.hand) {
      const [sin, cos] = this.slope, far = Math.hypot(this.hand.at[0] - this.moved(this.rest)[0], this.hand.at[1] - this.moved(this.rest)[1]);
      up = this.hand.at[1] / cos; right = this.hand.at[0] - sin * up; lean = this.rest.lean * (1 - smooth(0, 0.45, far));
      const wide = this.lid && this.sipped === 0 ? 0.42 : Math.max(0.42, this.shape.rim * 0.75);
      // above the opening it lines up by itself, the more the lower it comes
      if (!s.out || (up > gate - 0.3 && Math.abs(right) < wide && s.up >= gate - 0.02)) {
        right *= s.out ? smooth(0, 0.4, up - gate) : 0;
        if (up < gate) up = this.press(up, gate, now);
      }
    } else if (this.way) {
      [right, up, lean] = this.way[0];
      pace = this.way.length > 1 ? 13 : right ? 9 : 16;
      if (!right && up < gate) up = this.press(up, gate, now);
    } else if (this.hopped) {
      const e = (now - this.hopped) / 420;
      if (e >= 1) this.hopped = null;
      const h = e < 1 ? Math.sin(e * Math.PI) * 0.1 : 0;
      this.pose(this.rest.right, this.rest.up + h, this.rest.lean);
      this.busy = true;
      return;
    } else return;

    const k = 1 - Math.exp(-pace * dt), to = (a, b) => a + (b - a) * k;
    let next = [to(s.right, right), to(s.up, up), to(s.lean, lean)];
    // pushed in at an even pace, so it can be seen going through
    if (this.way && !s.out) next[1] = Math.max(up, s.up - Math.min(3.4 * dt, Math.max(0.6 * dt, (s.up - up) * k * 2)));
    // into the drink only straight from above
    if (s.out && next[1] < gate && s.up >= gate - 0.02 && Math.abs(next[0]) < 0.03 && Math.abs(next[2]) < 0.03) s.out = false;
    else if (!s.out && next[1] > gate + 0.03) s.out = true;
    if (!s.out) { next[0] = 0; next[2] = 0; } else if (Math.abs(right) < 0.01 && s.up >= gate - 0.02) next[1] = Math.max(next[1], gate - 0.01);
    this.pose(...next);
    this.busy = true;
    if (this.way && Math.hypot(next[0] - right, next[1] - up, next[2] - lean) < 0.02) {
      if (this.way.length > 1) this.way.shift();
      else if (s.out) { this.pose(this.rest.right, this.rest.up, this.rest.lean); this.way = null; }
    }
    if (!s.out && next[1] < gate * (this.hand ? 0.45 : 0.01)) {
      if (this.hand) { this.hand = null; this.way = [[0, 0, 0]]; }
      else { this.pose(0, 0, 0); s.out = false; this.beside = false; this.way = null; this.settled = now; }
    }
  }
  /// A film or a lid holds the point for a moment, then it pops through.
  press(up, gate, now) {
    if (this.popped || !this.sealed) return up;
    if (this.straw.out) return Math.max(up, gate - 0.02);
    if (this.hand ? up > gate - 0.16 : false) return gate - 0.03;
    this.popped = now;
    return up;
  }

  // MARK: what happens when. `sipped` runs from 0 (full) to 1 (empty).

  plan() {
    // what lies highest is eaten first, so nothing is ever left hanging in the air
    const eat = this.top.filter(t => t.pic).reverse();
    eat.forEach((t, i) => { t.at = 0.05 + 0.5 * (i + 0.5) / eat.length; });
    this.eaten = eat.length ? 0.6 : 0.1;
    this.creamFrom = this.cream ? Math.min(0.3, this.eaten * 0.45) : 0;
    this.creamTo = this.cream ? Math.max(0.66, this.eaten) : 0;
    this.pieces.forEach((p, i) => { p.slot = i; p.gone = false; p.at = [p.x, p.y, p.z]; });
    this.slots = this.pieces.map(p => [p.x, p.y, p.z]);
    this.ice.forEach((c, i) => { c.away = 0.5 + 0.45 * (i + 0.5) / this.ice.length; });
  }
  /// How much of the syrup is in the tea by now.
  get melted() { return this.sweet ? smooth(0.03, 0.5, this.sipped) : 0; }
  level(p = this.sipped) { return this.full * clamp(1 - (p - 0.01) / 0.97); }
  creamLeft(p = this.sipped) { return this.cream ? 1 - smooth(this.creamFrom, this.creamTo, p) : 0; }

  /// Goes on sipping. With `still` everything jumps to its place (a boba that was opened again).
  sip(to, now = 0, still = false) {
    const from = this.sipped;
    this.sipped = clamp(to);
    const n = this.pieces.length, gone = Math.floor(n * clamp((this.sipped - 0.04) / 0.92) + 0.0001);
    let left = this.pieces.filter(p => !p.gone);
    while (n - left.length < gone && left.length) { this.suck(left, now, still); left = this.pieces.filter(p => !p.gone); }
    if (!still) for (const t of this.top) if (t.pic && t.at > from && t.at <= this.sipped) t.bitten = now;
    if (!still && this.lid && from === 0) this.lifted = now;
    return this.sipped;
  }

  /// One piece goes up the straw. The one on top of the pile rolls into its place.
  suck(left, now, still) {
    const foot = this.straw ? this.straw.foot : [0, 0.1];
    const near = left.reduce((a, b) => Math.hypot(a.at[0] - foot[0], a.at[1] - foot[1]) < Math.hypot(b.at[0] - foot[0], b.at[1] - foot[1]) ? a : b);
    const last = left.reduce((a, b) => a.slot > b.slot ? a : b);
    near.gone = true;
    if (!still) this.moves.push({ piece: near, from: near.at, start: now });
    if (last !== near) {
      last.slot = near.slot;
      if (!still) last.roll = { from: last.at, start: now + 90 };
      last.at = this.slots[near.slot];
    }
  }

  // MARK: drawing

  /// Where a spot of the drink is on the canvas.
  X(x) { return this.cx + x * this.s; }
  Y(y) { return this.cy - y * this.s; }

  put(g, pic, x, y, k = 1, view = 0) {
    if (!pic.img) return;
    const z = this.s / book.ppu, c = pic.c || 1;
    g.drawImage(pic.img, view % c * pic.w, Math.floor(view / c) * pic.h, pic.w, pic.h, this.X(x) - pic.x * z * k, this.Y(y) - pic.y * z * k, pic.w * z * k, pic.h * z * k);
  }

  radius(row, turn) {
    const { r, rows, turns } = this.shape, j = clamp(row, 0, rows - 1), a = Math.floor(j), b = Math.min(rows - 1, a + 1);
    const i = (turn % turns + turns) % turns, i0 = Math.floor(i), i1 = (i0 + 1) % turns, u = j - a, v = i - i0;
    return ((r[a][i0] * (1 - v) + r[a][i1] * v) * (1 - u) + (r[b][i0] * (1 - v) + r[b][i1] * v) * u) / 1000;
  }
  /// The outermost spots of the wall, right and left, as [how far, which direction]. On a round cup they are straight to the sides.
  sides(row) {
    return this.ends(row).map(i => { const a = i / this.shape.turns * 2 * Math.PI, d = this.radius(row, i); return [d * Math.cos(a), d * Math.sin(a)]; });
  }
  ends(row) {
    const k = clamp(Math.round(row * 4), 0, (this.shape.rows - 1) * 4), all = this.shape.sides ??= [];
    if (!all[k]) {
      const { turns } = this.shape, x = i => this.radius(k / 4, i) * Math.cos(i / turns * 2 * Math.PI);
      let right = 0, left = turns / 2;
      for (let i = 0; i < turns; i++) { if (x(i) > x(right) + 0.002) right = i; if (x(i) < x(left) - 0.002) left = i; }
      all[k] = [right, left];
    }
    return all[k];
  }
  row(y) { return (y - this.shape.from) / (this.shape.h - this.shape.from) * (this.shape.rows - 1); }
  topY(f) { return this.shape.wall + f * (this.shape.h - this.shape.wall); }

  /// The color of the tea at a level of the cup and a direction around it, with every pour blended in.
  color(f, a) {
    a += (this.d.around || 0) * Math.PI / 6;       // it went around with the cup
    const t = f / 0.9, first = this.pours[0];
    let c = tone(first.liquid, t, this.magic), below = first.amount;
    for (let k = 1; k < this.pours.length; k++) {
      const l = this.pours[k], b = l.blend, soft = 0.012 + 0.2 * smooth(0, 0.75, b);
      const wave = (0.005 + 0.03 * b) * Math.sin(2 * a + 1.7 * k) + (0.003 + 0.02 * b) * Math.sin(5 * a + 0.6 * k);
      let s = smooth(below - soft, below + soft, f + wave);
      const stirred = 0.85 * smooth(0.6, 1, b), share = l.amount / Math.max(0.0001, below + l.amount);
      s = s + (share - s) * stirred + 0.1 * stirred * Math.sin(3 * a + 14 * f + k);
      c = mix(c, tone(l.liquid, t, this.magic), clamp(s));
      below += l.amount;
    }
    if (this.mist) c = mix(c, [1, 1, 1], this.mist);
    // melted syrup: streaks at first, then all through the tea
    if (this.melted > 0) {
      const m = this.melted, streak = Math.sin(2 * a + 9 * f + 1) * 0.6 + Math.sin(3 * a - 15 * f + 5 * m) * 0.4;
      c = mix(c, this.sweet.color, clamp(this.sweet.share * m * (1 + streak * (1 - 0.75 * m))));
    }
    return c;
  }

  tea(g) {
    const f = this.level();
    if (f < 0.004 || !this.pours.length) return;
    const { turns, light } = this.shape, half = turns / 2, drunk = this.full - f;
    const y0 = this.shape.from, y1 = this.topY(f), n = Math.max(2, Math.ceil((y1 - y0) / 0.02));
    const arc = y => {
      const row = this.row(y);
      return Array.from({ length: half + 1 }, (_, i) => { const a = i / turns * 2 * Math.PI, r = this.radius(row, i); return [this.X(r * Math.cos(a)), this.Y(y * this.cos - r * Math.sin(a) * this.sin)]; });
    };
    const paint = (y, shade) => {
      const row = this.row(y), level = (y - this.shape.wall) / (this.shape.h - this.shape.wall) + drunk;
      const [right, left] = this.sides(row).map(q => this.X(q[0])), fill = g.createLinearGradient(left, 0, right, 0);
      const j = clamp(Math.round(row), 0, this.shape.rows - 1);
      let was = -1;
      for (let i = half; i >= 0; i -= 2) {
        const a = i / turns * 2 * Math.PI, at = clamp((this.X(this.radius(row, i) * Math.cos(a)) - left) / Math.max(1, right - left));
        if (at < was) continue;
        was = at;
        fill.addColorStop(at, shade(this.color(level, a), light[j][i]));
      }
      return fill;
    };
    // one smooth outline: both sides, and a ring at every level (all turning the same way, so together they are one shape)
    const under = arc(y0), over = arc(y1), left = [];
    g.save();
    g.beginPath();
    for (let k = 0; k <= n * 2; k++) {
      const y = y0 + (y1 - y0) * k / n / 2, [a, b] = this.sides(this.row(y)).map(([x, z]) => [this.X(x), this.Y(y * this.cos - z * this.sin)]);
      k ? g.lineTo(...a) : g.moveTo(...a);
      left.push(b);
    }
    for (const [x, v] of left.reverse()) g.lineTo(x, v);
    g.closePath();
    // (closer together near the bottom, where the wall curves in: with few rings the edge of the tea would look wavy)
    const bend = Math.min(y1, y0 + 0.24), fine = Math.max(1, Math.ceil((bend - y0) / 0.004)), rings = Array.from({ length: fine + 1 }, (_, k) => y0 + (bend - y0) * k / fine);
    for (let k = 1; k <= n; k++) { const y = y0 + (y1 - y0) * k / n; if (y > bend) rings.push(y); }
    for (const y of rings) {
      const row = this.row(y);
      for (let i = turns; i > 0; i--) {
        const a = i / turns * 2 * Math.PI, r = this.radius(row, i), x = this.X(r * Math.cos(a)), v = this.Y(y * this.cos - r * Math.sin(a) * this.sin);
        i === turns ? g.moveTo(x, v) : g.lineTo(x, v);
      }
      g.closePath();
    }
    g.clip();
    // and in it the colors, strip by strip from the bottom up
    // (where the wall turns back, behind an outermost edge of the carton, it goes on straight to the side)
    const [er, el] = this.ends(this.row((y0 + y1) / 2)), first = er < half ? er : 0, last = el <= half && el > first ? el : half, out = this.s * 0.1;
    const wide = p => p.map((q, i) => i <= first ? [p[first][0] + (first ? out * (1 - i / first) : out), p[first][1]] : i >= last ? [p[last][0] - (last < half ? out * (i - last) / (half - last) : out), p[last][1]] : q);
    let low = wide(under);
    for (let k = 1; k <= n; k++) {
      const y = y0 + (y1 - y0) * k / n, high = wide(k === n ? over : arc(y));
      g.fillStyle = paint(y - (y1 - y0) / n / 2, (c, l) => css(c, l / 255, this.shape.warm));
      if (k === 1) {      // the bottom of the cup
        g.beginPath();
        low.forEach(([x, v], i) => i ? g.lineTo(x, v) : g.moveTo(x, v));
        g.closePath(); g.fill();
      }
      g.beginPath();
      high.forEach(([x, v], i) => i ? g.lineTo(x, v) : g.moveTo(x, v));
      for (let i = half; i >= 0; i--) g.lineTo(low[i][0], low[i][1] + (k === 1 ? 0 : 0.8));
      g.closePath();
      g.fill();
      low = high;
    }
    g.restore();
    // the surface
    const row = this.row(y1);
    g.beginPath();
    for (let i = 0; i < turns; i++) {
      const a = i / turns * 2 * Math.PI, r = this.radius(row, i);
      g.lineTo(this.X(r * Math.cos(a)), this.Y(y1 * this.cos - r * Math.sin(a) * this.sin));
    }
    g.closePath();
    g.fillStyle = paint(y1, c => css(mix(c, [1, 0.95, 0.95], 0.3), 0.996));
    g.fill();
  }

  /// The syrup on the wall, the far side or the near side of the cup: thick round lines, painted on a layer of their own.
  /// With the first sips it runs down into the tea, gets soft and melts away, so nothing of it is left on the glass.
  syrup(g, front) {
    const p = this.sipped, there = 1 - smooth(0.12, 0.52, p);
    if (!this.syrups.length || there <= 0) return;
    const low = this.shape.wall + 0.03, full = this.topY(this.full), now = this.topY(this.level()), m = this.melted;
    const flow = (q, top) => {
      if (!p || q[1] <= low) return q;
      const from = full + (Math.max(full, top) + 0.02 - full) * smooth(0, 0.16, p);
      return [q[0] + 0.12 * m * Math.sin(8 * q[1] + 20 * p), low + (q[1] - low) * (now - low) / (from - low), q[2] * (1 + 0.7 * m)];
    };
    const layer = this.paint ??= document.createElement("canvas"), i = layer.getContext("2d");
    if (layer.width !== g.canvas.width || layer.height !== g.canvas.height) { layer.width = g.canvas.width; layer.height = g.canvas.height; } else i.clearRect(0, 0, layer.width, layer.height);
    for (const s of this.syrups) {
      s.fine ??= fine(soften(s.points));
      s.top ??= Math.max(...s.fine.map(q => q[1]));
      let run = [];
      for (const w of s.fine) {
        const q = flow(w, s.top);
        if ((Math.sin(q[0]) >= 0) === front) run.push(q);
        else { this.ribbon(i, run, s.color); run = []; }
      }
      this.ribbon(i, run, s.color);
    }
    // it lies under the shine and the folds of the glass
    if (front && this.mist && this.skin?.img) { i.globalCompositeOperation = "source-atop"; this.put(i, this.skin, 0, 0); i.globalCompositeOperation = "source-over"; }
    const strong = there * (front ? 1 : 0.85) * (this.bear ? 0.78 : 1), soft = 4 * smooth(0.02, 0.42, p), step = Math.floor(soft), part = soft - step;
    const put = (k, alpha) => {
      if (alpha <= 0.004) return;
      g.save();
      if (k) this.inside(g);
      g.globalAlpha = alpha; g.imageSmoothingQuality = "high";
      g.drawImage(this.blurred(layer, k), 0, 0, layer.width, layer.height);
      g.restore();
    };
    put(step, strong * (1 - part)); put(step + 1, strong * part);
  }

  /// A picture made soft: half as large again and again. (Safari on older iPhones has no blur for a canvas.)
  blurred(layer, times) {
    let from = layer;
    for (let k = 1; k <= times; k++) {
      const to = (this.small ??= [])[k] ??= document.createElement("canvas"), w = Math.ceil(layer.width / 2 ** k), h = Math.ceil(layer.height / 2 ** k), q = to.getContext("2d");
      if (to.width !== w || to.height !== h) { to.width = w; to.height = h; } else q.clearRect(0, 0, w, h);
      q.drawImage(from, 0, 0, w, h);
      from = to;
    }
    return from;
  }

  ribbon(g, run, color) {
    if (!run.length) return;
    let p = run.map(q => {
      const r = this.radius(this.row(q[1]), q[0] / (2 * Math.PI) * this.shape.turns) * 0.998;
      return [this.X(r * Math.cos(q[0])), this.Y(q[1] * this.cos - r * Math.sin(q[0]) * this.sin), 2 * SYRUP * q[2] * this.s * (0.5 + 0.5 * Math.abs(Math.sin(q[0]))) * (this.bear ? 0.8 : 1)];
    });
    // syrup is thick: it does not follow every fold of the glass
    for (let k = this.bear ? 14 : 2; k > 0; k--) p = p.map((q, i) => i && i < p.length - 1 ? q.map((v, j) => (p[i - 1][j] + 2 * v + p[i + 1][j]) / 4) : q);
    // which way each spot of the line faces
    const side = p.map((q, i) => {
      const a = p[Math.max(0, i - 1)], b = p[Math.min(p.length - 1, i + 1)], x = b[0] - a[0], y = b[1] - a[1], l = Math.hypot(x, y) || 1;
      return [-y / l, x / l];
    });
    const line = (color, wide, dx, dy) => {
      const edge = k => p.map(([x, y, w], i) => [x + (dx + side[i][0] * k * wide / 2) * w, y + (dy + side[i][1] * k * wide / 2) * w]);
      g.fillStyle = color;
      if (p.length > 1) {
        g.beginPath();
        edge(1).concat(edge(-1).reverse()).forEach(([x, y], i) => i ? g.lineTo(x, y) : g.moveTo(x, y));
        g.closePath(); g.fill();
      }
      for (const [x, y, w] of [p[0], p[p.length - 1]]) { g.beginPath(); g.arc(x + dx * w, y + dy * w, w * wide / 2, 0, 7); g.fill(); }
    };
    line(syrupy(color, 0.55), 1, 0, 0);
    line(syrupy(color, 0.74), 0.84, -0.04, -0.03);
    line(syrupy(color, 0.94), 0.6, -0.08, -0.05);
    line(syrupy(color, 0.94, 0.16), 0.15, -0.16, -0.1);
  }

  /// The straw between two heights (as seen on the page), measured along its middle.
  tube(g, from, bow = this.sin) {
    const { foot, tip, pic } = this.straw;
    if (!pic.img) return;
    const x0 = this.X(foot[0]), y0 = this.Y(foot[1]), x1 = this.X(tip[0]), y1 = this.Y(tip[1]);
    const long = Math.hypot(x1 - x0, y1 - y0), z = this.s / book.ppu;
    const a = clamp((from - foot[1]) / Math.max(0.01, tip[1] - foot[1])) * long, b = long + 40, r = STRAW * this.s, round = r * bow;
    g.save();
    g.translate(x0, y0); g.rotate(Math.atan2(x1 - x0, y0 - y1));
    // the lower end is round, the way it goes into the tea or the cream
    if (a > 0) {
      g.beginPath(); g.moveTo(-r * 1.2, -b); g.lineTo(-r * 1.2, -a);
      g.ellipse(0, -a, r * 1.02, round, 0, Math.PI, 0, true);
      g.lineTo(r * 1.2, -a); g.lineTo(r * 1.2, -b); g.closePath(); g.clip();
    }
    // the open top and the point keep their shape, what is between them is as long as it has to be
    const head = 90, top = pic.y - pic.long * this.cos * book.ppu, tail = Math.round(pic.y - (pic.slant + 0.06) * book.ppu);
    const part = (from, to, at, tall) => g.drawImage(pic.img, 0, from, pic.w, to - from, -pic.x * z, at, pic.w * z, tall);
    part(0, top + head, -long - top * z, (top + head) * z + 0.6);
    part(top + head, tail, -long + head * z, Math.max(1, long - head * z - (pic.y - tail) * z + 0.6));
    part(tail, pic.h, (tail - pic.y) * z, (pic.h - tail) * z);
    g.restore();
  }

  /// Only what lies on the straw is drawn after this.
  onStraw(g) {
    const { foot, tip } = this.straw, x0 = this.X(foot[0]), y0 = this.Y(foot[1]), x1 = this.X(tip[0]), y1 = this.Y(tip[1]), r = STRAW * this.s / Math.hypot(x1 - x0, y1 - y0), x = (y1 - y0) * r, y = (x0 - x1) * r;
    g.beginPath(); g.moveTo(x0 - x, y0 - y); g.lineTo(x0 + x, y0 + y); g.lineTo(x1 + x, y1 + y); g.lineTo(x1 - x, y1 - y); g.closePath(); g.clip();
  }

  /// What is on its way up the straw shows through it a little.
  riding(g, now, from) {
    const { foot, tip } = this.straw;
    g.save();
    for (const m of this.moves) {
      const t = (now - m.start - 170) / 620;
      if (t <= 0 || t >= 0.97) continue;
      const y = foot[1] + (tip[1] - foot[1]) * t, x = foot[0] + (tip[0] - foot[0]) * t;
      if (y < from) continue;
      g.globalAlpha = 0.5 * smooth(0, 0.08, t) * (1 - smooth(0.9, 0.97, t));
      this.put(g, m.piece.pic, x, y, Math.min(1, 0.078 / m.piece.r), m.piece.number % (m.piece.pic.n || 1));
    }
    g.restore();
  }

  /// One thing from the top. Big ones lose three bites, little ones are gone in one.
  morsel(g, t, x, y, now) {
    let k = 1, bites = 0;
    if (this.sipped >= t.at) {
      const e = t.bitten === undefined ? Infinity : now - t.bitten;
      if (t.big) {
        if (e >= 780) return;
        bites = 1 + Math.floor(e / 260);
        if (t.crumbs !== bites) { t.crumbs = bites; this.crumble(t, x, y, now); }
      } else {
        if (e > 200) return;
        k = 1 + 0.18 * Math.sin(Math.min(1, e / 90) * Math.PI) - smooth(60, 200, e);
      }
      this.busy = true;
    }
    if (k <= 0.02) return;
    const pic = t.pic, own = t.t === "special" ? t.scale / (pic.scale || 1) : 1, v = t.view || 0;
    if (!pic.img) return;
    if (!bites) {
      if (!t.roll) { this.put(g, pic, x, y, k * own, v); return; }
      const mx = this.X(x), my = this.Y(y);
      g.save(); g.translate(mx, my); g.rotate(t.roll); g.translate(-mx, -my); this.put(g, pic, x, y, k * own, v); g.restore();
      return;
    }
    // drawn on a little sheet of its own, so a bite takes only from this one
    const z = this.s / book.ppu * own, w = Math.ceil(pic.w * z) + 4, h = Math.ceil(pic.h * z) + 4, c = pic.c || 1;
    this.sheet ??= document.createElement("canvas");
    const sheet = this.sheet, q = sheet.getContext("2d");
    if (sheet.width < w || sheet.height < h) { sheet.width = Math.max(sheet.width, w); sheet.height = Math.max(sheet.height, h); }
    q.globalCompositeOperation = "source-over";
    q.clearRect(0, 0, sheet.width, sheet.height);
    q.drawImage(pic.img, v % c * pic.w, Math.floor(v / c) * pic.h, pic.w, pic.h, 2, 2, pic.w * z, pic.h * z);
    if (bites && pic.b) {
      const [bx, by, bw, bh] = pic.b[Math.min(v, pic.b.length - 1)].map(n => n * z), tall = bh > bw * 1.5, r = (tall ? bw : Math.min(bw, bh * 1.6)) * 0.34;
      q.globalCompositeOperation = "destination-out";
      for (let b = 1; b <= bites; b++) {
        // from the upper right to the lower left, or down along something tall
        const far = [0.02, 0.36, 0.72][b - 1];
        const mx = 2 + bx + (tall ? bw * (b % 2 ? 0.75 : 0.25) : bw * (1 - far)), my = 2 + by + (tall ? bh * far : bh * (0.15 + far * 0.5));
        if (tall) { q.beginPath(); q.rect(0, 0, w, 2 + by + bh * far); q.fill(); }
        for (const [dx, dy, s] of [[0, 0, 1.15], [-0.75, 0.7, 0.72], [0.55, 0.95, 0.72], [0.8, -0.5, 0.9], [-0.35, -0.9, 0.85]]) { q.beginPath(); q.arc(mx + dx * r, my + dy * r, r * s * (tall ? 1.35 : 1), 0, 7); q.fill(); }
      }
    }
    g.save();
    g.translate(this.X(x), this.Y(y)); g.rotate(t.roll || 0);
    g.drawImage(sheet, 0, 0, w, h, -pic.x * z - 2, -pic.y * z - 2, w, h);
    g.restore();
  }

  crumble(t, x, y, now) {
    for (let i = 0; i < 5; i++) this.crumbs.push({ x, y: y + 0.03, vx: (i - 2) * 0.16 + Math.random() * 0.1, vy: 0.5 + Math.random() * 0.5, r: 0.008 + Math.random() * 0.009, color: t.pic.m || "#E58AA2", start: now });
  }

  draw(g, now) {
    const { cos, shape } = this, f = this.level(), p = this.sipped;
    const sink = (this.topY(f) - this.topY(this.full)) * cos;
    const wide = y => this.radius(this.row(y), 0), narrow = wide(this.topY(f)) / Math.max(0.05, wide(this.topY(this.full)));

    // its shadow on the table
    g.save();
    g.translate(this.X(0.02), this.Y(-0.03)); g.scale(1, 0.24);
    const r = (this.petals ? this.sides(shape.rows * 0.6)[0][0] * 2.2 : this.cupPicture.w / book.ppu) * 0.52 * this.s, soft = g.createRadialGradient(0, 0, r * 0.35, 0, 0, r * 1.15);
    soft.addColorStop(0, "rgba(150,90,100,.30)"); soft.addColorStop(1, "rgba(150,90,100,0)");
    if (!this.bare) { g.fillStyle = soft; g.fillRect(-r * 1.3, -r * 1.3, r * 2.6, r * 2.6); }
    g.restore();
    // a straw beside the cup has a little shadow too, as long as it stands there
    if (this.beside && this.straw.out && this.straw.foot[1] < 0.3) {
      const k = 1 - clamp((this.straw.foot[1] - 0.03) / 0.27), w = STRAW * 2.6 * this.s;
      g.save(); g.translate(this.X(this.straw.foot[0] + 0.02), this.Y(-0.01)); g.scale(1, 0.3);
      const spot = g.createRadialGradient(0, 0, 0, 0, 0, w); spot.addColorStop(0, `rgba(150,90,100,${0.38 * k})`); spot.addColorStop(1, "rgba(150,90,100,0)");
      g.fillStyle = spot; g.fillRect(-w, -w, 2 * w, 2 * w); g.restore();
    }

    // the lid comes off with the first sip
    const lift = !this.lid || !this.dyed(this.lid.pic).img ? 1 : p === 0 ? 0 : this.lifted === undefined ? 1 : clamp((now - this.lifted) / 520);
    if (this.flap?.img && lift > 0.3) {      // the back of the roof unfolds
      const k = smooth(0.3, 1, lift), foot = this.Y(shape.h * cos + shape.rim * this.sin);
      g.save(); g.translate(0, foot); g.scale(1, k); g.translate(0, -foot);
      this.put(g, this.flap, 0, 0);
      if (this.fin) this.put(g, this.dyed(this.fin), 0, 0);
      g.restore();
    }
    const flower = back => { if (this.ear && this.ear.behind === back) this.put(g, this.ear.pic, this.ear.x, this.ear.y, 1, this.ear.view); };
    flower(true);
    for (const t of this.top) if (t.slid && t.behind) this.morsel(g, t, t.x, t.y, now);
    // cream on the outside of the cup goes back up over the rim as it is sipped, and so nothing of it stays there
    const rest = this.creamLeft(), high = (shape.h + shape.lip) * cos + shape.rim * this.sin;
    const shrinking = (pic, view) => { if (pic && rest > 0.02) this.fade(g, smooth(0.02, 0.4, rest), () => {
      g.translate(0, this.Y(high)); g.scale(1, 0.25 + 0.75 * rest ** 0.8); g.translate(0, -this.Y(high));       // thin at the end, but never a flat line above the rim
      this.put(g, pic, 0, 0, 1, view);
    }); };
    for (const { back, view } of this.runs) shrinking(back, view);
    for (const t of this.top) if (t.behind && t.t === "wedge") this.morsel(g, t, t.x, t.y, now);      // a slice on the far side of the rim
    const label = this.label();
    if (label) g.drawImage(label.back, this.X(0) + label.x, this.Y(0) + label.y, label.w, label.h);
    this.put(g, this.cupPicture, 0, 0);
    this.syrup(g, false);
    const tank = this.tank ??= document.createElement("canvas"), i = tank.getContext("2d"), wet = f > 0.01;
    const empty = () => { if (tank.width !== g.canvas.width || tank.height !== g.canvas.height) { tank.width = g.canvas.width; tank.height = g.canvas.height; } else i.clearRect(0, 0, tank.width, tank.height); };
    if (f > 0.06) this.tea(g);
    else if (f > 0.004) {      // the last of it fades away
      empty();
      this.tea(i);
      g.globalAlpha = smooth(0.004, 0.06, f); g.drawImage(tank, 0, 0); g.globalAlpha = 1;
    }

    // toppings and the straw, from far to near
    const surface = this.topY(f) * cos, inside = [];
    for (const q of this.pieces) {
      if (q.gone) continue;
      let at = q.at;
      if (q.roll) {
        const t = clamp((now - q.roll.start) / 260);
        at = mix(q.roll.from, q.at, t * t * (3 - 2 * t));
        if (t < 1) this.busy = true; else q.roll = null;
      }
      inside.push({ z: at[2], piece: q, at });
    }
    for (const m of this.moves) {      // on its way to the end of the straw
      const t = (now - m.start) / 190;
      if (t < 1) inside.push({ z: 0.6, piece: m.piece, at: mix(m.from, this.straw ? [...this.straw.foot, 0] : [m.from[0], m.from[1] + 0.3, 0], t * t), k: 1 - 0.55 * t, fade: 1 - smooth(0.6, 1, t) });
    }
    // a straw that is not in yet is in front of everything
    const inIt = this.straw && !(this.beside && this.straw.out);
    if (inIt) inside.push({ z: 0.02, tall: true });
    for (const t of this.top) if (t.dips > -0.3) inside.push({ z: t.deep, long: t });      // a skewer or a cane, also without the straw
    inside.sort((a, b) => a.z - b.z);
    empty();
    for (const q of inside) {
      if (q.tall) { this.tube(i, this.milky && wet ? surface : -1); continue; }
      if (q.long) { this.long(i, q.long, now, this.milky && wet ? surface : -1); continue; }
      i.globalAlpha = q.fade ?? 1;
      this.put(i, q.piece.pic, q.at[0], q.at[1], q.k || 1, q.piece.number % (q.piece.pic.n || 1));
      i.globalAlpha = 1;
    }
    if (this.mist) { i.globalCompositeOperation = "source-atop"; i.fillStyle = `rgba(255,246,244,${this.mist * 2})`; i.fillRect(0, 0, tank.width, tank.height); i.globalCompositeOperation = "source-over"; }
    const line = wet ? clamp(Math.round(this.Y(surface)), 0, tank.height) : tank.height;
    if (line > 0) g.drawImage(tank, 0, 0, tank.width, line, 0, 0, tank.width, line);
    if (line < tank.height) {
      g.globalAlpha = 1 - this.veil;
      g.drawImage(tank, 0, line, tank.width, tank.height - line, 0, line, tank.width, tank.height - line);
      g.globalAlpha = 1;
    }
    if (this.skin) this.put(g, this.skin, 0, 0);

    // ice floats down with the tea and melts away
    let pile = shape.wall;
    for (const q of this.pieces) if (!q.gone) pile = Math.max(pile, q.at[1] / cos + q.r);
    for (const [i, c] of [...this.ice.entries()].sort((a, b) => a[1].z - b[1].z)) {
      const k = (1 - 0.3 * p) * (1 - smooth(c.away - 0.1, c.away, p));
      if (k <= 0.02) continue;
      const low = Math.min(c.y, (pile + 0.1 + i % 3 * 0.07) * cos), y = Math.max(c.y + sink, Math.min(low, surface - 0.05));   // never above the tea
      const x = c.x * Math.min(1, wide(y / cos) / Math.max(0.05, wide(c.y / cos))) * (1 - 0.1 * p);
      const dusty = c.dusty && this.sipped < 0.6 ? c.dusty : null;
      this.put(g, dusty || c.pic, x, y, k, dusty ? 0 : c.number % (c.pic.n || 1));
    }
    this.sifted(g, f);

    // the top
    const left = this.creamLeft(), base = this.topY(this.full) * cos, piped = this.cream && this.cream.style === "whipped";
    // cream melts down onto the tea, and what lies on it comes along
    const settle = y => (this.cream && y > base ? base + (y - base) * left : y) + sink;
    const enter = this.straw ? Math.max(this.straw.foot[1] + 0.01, settle(this.straw.dips)) : 0;
    const shut = this.shut, top = this.lid && (shut && this.lid.shutPic || this.lid.pic), far = this.lid && (shut && this.lid.shutBack || this.lid.back);
    if (lift < 1 && this.lid.roof && !this.lid.dyed) Object.assign(this.lid, { dyed: true, back: this.tinted(this.lid.back, this.lid.tint), roof: this.tinted(this.lid.roof, this.lid.tint) });
    if (lift < 1 && far) { this.cover(g, this.lid.roof ? this.lid.back : far, lift); if (this.lid.beyond) this.cover(g, this.lid.beyond, lift); }
    const beyond = () => { for (const { far, view } of this.runs) if (far && left > 0.02) this.fade(g, smooth(0.02, 0.4, left), () => this.put(g, far, 0, 0, 1, view)); };
    if (lift === 1 || this.lid.back) beyond();      // cream on the far side of the rim
    // what is on the glass is in front of all that is in the cup, also of flat cream
    const glass = () => {
      this.syrup(g, true);
      if (this.face) this.put(g, this.face, 0, 0);
      if (label) g.drawImage(label.front, this.X(0) + label.x, this.Y(0) + label.y, label.w, label.h);
    };
    const hung = [];
    for (const t of this.top) {
      if (t.slid || t.behind) continue;
      if (t.t === "cream") {
        if (!this.cream) continue;
        if (left < 0.02 || !this.cream.pic.img) continue;
        const { pic, low, high, wide: w } = this.cream, z = this.s / book.ppu;
        g.save();
        this.inside(g);
        if (left < 0.12) g.globalAlpha = left / 0.12;
        // what is nearer is lower in the picture. That stays, also where a lid presses the cream flat.
        const near = w * this.sin, was = pic.low * cos - pic.wide * this.sin, tall = ((high - low) * cos + near) / Math.max(0.01, pic.high * cos - was), at = was + (base - low * cos + near) / tall;
        g.translate(this.X(0), this.Y(base + sink));
        g.scale(w / pic.wide * narrow * (piped ? 0.5 + 0.5 * left : 1), tall * left);
        g.drawImage(pic.img, -pic.x * z, -(pic.y - at * book.ppu) * z, pic.w * z, pic.h * z);
        g.restore();
      } else if (t.t === "straw") {
        if (inIt) this.tube(g, enter);
      } else if (t.t === "drizzle") {
        const thick = this.cream ? left : 1 - smooth(0.4, 0.7, p);
        if (thick > 0.05 && (!t.over || inIt)) { g.save(); this.inside(g); if (t.over) this.onStraw(g); this.drizzle(g, t, q => [q[0] * narrow, settle(q[1])], thick); g.restore(); }
      } else if (t.dips > -0.3) { this.rising(g, t, now, settle); hung.push(t); }
      else if (t.t === "wedge" && !this.lid?.back) hung.push(t);
      else if (t.t === "wedge") {      // a dome closes over it, so it stands inside the rim
        const edge = this.Y(shape.h * cos - Math.sqrt(Math.max(0, shape.rim ** 2 - t.x ** 2)) * this.sin);
        g.save(); g.beginPath(); g.rect(0, 0, g.canvas.width, edge); g.clip();
        this.morsel(g, t, t.x, t.y, now);
        g.restore();
        // below the rim it is seen through the glass and a little tea, if it stands on the near side and no cream is there
        if (!this.cream && (this.topY(this.full) + 0.08) * cos - t.y > 0) {
          g.save(); g.beginPath(); g.rect(0, edge, g.canvas.width, g.canvas.height); g.clip(); g.globalAlpha = 0.75;
          this.morsel(g, t, t.x, t.y, now);
          g.restore();
        }
      }
      else if (t.guest && lift < 1) continue;
      else if (t.shore) this.rising(g, t, now, settle, narrow);
      else this.morsel(g, t, t.x * narrow, settle(t.y), now);
    }
    // the near half of the rim, in front of what is in the cup, and then what hangs over it
    glass();
    const middle = this.Y(shape.h * cos), near = draw => { g.save(); g.beginPath(); g.rect(0, middle, g.canvas.width, g.canvas.height); g.clip(); draw(); g.restore(); };
    near(() => this.put(g, this.rim, 0, 0));
    // it lies over the edge of a film too, and below a screw cap: then it comes after the lid. Only the flower lid of the bear covers what was pressed out
    const film = lift < 1 && !this.lid.back, screw = lift < 1 && /domeScrew/.test(this.lid.pic.id), petals = film && this.bear && /petals|flatColor/.test(this.lid.pic.id);
    const outside = over => { for (const { pic, view } of this.runs.filter(r => r.over === over)) shrinking(pic, view); };
    const slipped = () => { outside(false); for (const t of this.top) if (t.slid && !t.behind) this.morsel(g, t, t.x, t.y, now); };
    if (!film && !screw) outside(true);
    if (!film || petals) slipped();
    const hang = (under, only) => { for (const t of only || hung) {
      if (under && t.t !== "wedge") continue;
      if (t.t === "wedge") {
        if (petals && !under && Math.abs(t.x) > 0.1) {      // the flower lid of the bear closes over the inner half
          const x = this.X(t.x);
          g.save(); g.beginPath(); if (t.x > 0) g.rect(x, 0, g.canvas.width - x, g.canvas.height); else g.rect(0, 0, x, g.canvas.height); g.clip();
          this.morsel(g, t, t.x, t.y, now);
          g.restore(); continue;
        }
        // half of it is inside the cup. Below the film or in the cream that is not seen, in tea it is seen through the glass, and the rim runs in front of it
        const at = Math.min(shape.rim, Math.abs(t.x)), x = this.X(t.x), y = this.Y(shape.h * cos - Math.sqrt(shape.rim ** 2 - at ** 2) * this.sin);
        const inner = up => { g.moveTo(x, y - up); g.lineTo(this.X(0), middle - up); g.lineTo(this.X(0), g.canvas.height); g.lineTo(x, g.canvas.height); g.closePath(); };
        const within = Math.abs(t.x) > 0.1, hides = film && !/flatClear/.test(this.lid.pic.id);
        g.save();
        if (within) { g.beginPath(); g.rect(0, 0, g.canvas.width, g.canvas.height); inner(0); g.clip("evenodd"); }
        this.morsel(g, t, t.x, t.y, now);
        g.restore();
        if (!within) continue;
        if (!this.cream && !hides) { g.save(); g.beginPath(); inner(0); g.clip(); g.globalAlpha = 0.75; this.morsel(g, t, t.x, t.y, now); g.restore(); }
        if (!hides) { g.save(); g.beginPath(); inner(0.05 * this.s); g.clip(); near(() => this.put(g, this.rim, 0, 0)); g.restore(); }
        continue;
      }
      // a cane that hangs over the rim: what is outside the cup, and above a film all that is over the rim
      const out = shape.rim * this.s;
      g.save(); g.beginPath(); if (film) g.rect(0, 0, g.canvas.width, middle);
      if (!t.hook) { g.rect(0, middle, this.cx - out, g.canvas.height); g.rect(this.cx + out, middle, g.canvas.width, g.canvas.height); }
      g.clip();
      this.rising(g, t, now, settle);
      g.restore();
      if (t.hook) { g.save(); this.ashore(g, t.hook, this.middle(t), y => y); this.morsel(g, t, t.x, t.y, now); g.restore(); }      // and what hangs down in front of the glass
    } };
    if (!film) hang();

    if (lift < 1) {
      if (lift > 0) this.busy = true;
      if (this.lid.roof) {
        this.cover(g, this.lid.roof, lift);
        this.cover(g, this.lid.roof, lift, undefined, SHINE);      // the light on the glass comes on top of what is behind it
        this.cover(g, this.lid.folds, lift);
      }
      if (petals) hang(true);
      this.cover(g, this.dyed(top), lift, this.lid.up);
      if (this.lid.button || shut && this.lid.plug) this.cover(g, shut && this.lid.plug || this.lid.button, lift);
      if (screw && !lift) near(() => this.put(g, this.rim, 0, 0));      // the cap stands inside the rim
      if (this.logo && /flatLogo/.test(this.lid.pic.id)) this.printed(g, lift);
      if (film) beyond();
      if (film || screw) outside(true);
      if (film && !petals) slipped();
      for (const t of this.top) {
        if (film && hung.includes(t)) hang(false, [t]);
        else if (t.t === "straw" && inIt) this.tube(g, (this.lid.roof ? shape.h + 0.89 * (this.lid.high - shape.h - 0.134) : Math.max(this.lid.high, shape.h) - 0.005) * cos + lift * lift * 0.55, this.lid.roof ? 0.6 : undefined);
        else if (t.guest) this.morsel(g, t, t.x * narrow, settle(t.y), now);
      }
      if (this.lid.roof && inIt) this.half(g, lift);
    }
    flower(false);
    if (this.straw) this.riding(g, now, enter);
    if (this.front) this.put(g, this.front, 0, 0);
    if (this.straw && !inIt) this.tube(g, -1);
    this.moves = this.moves.filter(m => now - m.start < 800);
    // pop!
    const e = this.popped ? (now - this.popped) / 320 : 1;
    if (e < 1 && this.straw) {
      const { foot, tip, dips } = this.straw.home, y = this.lid ? this.lid.high * cos : dips, x = foot[0] + (tip[0] - foot[0]) * (y - foot[1]) / (tip[1] - foot[1]);
      g.save(); g.translate(this.X(x), this.Y(y)); g.lineCap = "round"; g.lineWidth = 0.026 * this.s; g.strokeStyle = "#DB6A8B"; g.globalAlpha = 0.85 * (1 - e * e);
      for (const a of [-1.25, -0.85, 0.85, 1.25]) {
        const r = STRAW + 0.05 + 0.11 * smooth(0, 1, e), l = 0.07 * (1 - e * 0.6);
        g.beginPath(); g.moveTo(Math.sin(a) * r * this.s, -Math.cos(a) * r * this.s); g.lineTo(Math.sin(a) * (r + l) * this.s, -Math.cos(a) * (r + l) * this.s); g.stroke();
      }
      g.restore();
      this.busy = true;
    }

    for (const c of this.crumbs) {
      const t = (now - c.start) / 1000;
      g.globalAlpha = clamp(1 - t / 0.6); g.fillStyle = c.color;
      g.beginPath(); g.arc(this.X(c.x + c.vx * t), this.Y(c.y + c.vy * t - 2.6 * t * t), c.r * this.s, 0, 7); g.fill();
    }
    g.globalAlpha = 1;
    this.crumbs = this.crumbs.filter(c => now - c.start < 600);
    if (this.moves.length || this.crumbs.length || (this.lifted !== undefined && now - this.lifted < 520)) this.busy = true;
  }

  /// The straw comes out in the middle of the carton's fin: the half that is nearer is in front of it.
  half(g, lift) {
    const a = this.side * Math.PI / 12 - Math.PI / 3, way = Math.cos(a) < 0 ? -1 : 1, x = Math.sin(a) * way, z = Math.cos(a) * way;
    if (z < 0.05) return;
    const at = this.X(x * STRAW), top = this.Y(this.lid.high * this.cos + lift * lift * 0.55 - z * STRAW * this.sin), { width, height } = g.canvas;
    g.save(); g.beginPath();
    if (Math.abs(x) < 0.15) g.rect(0, top, width, height); else if (x < 0) g.rect(0, 0, at, height); else g.rect(at, 0, width - at, height);
    g.clip();
    this.cover(g, this.dyed(this.lid.pic), lift, this.lid.up);
    g.restore();
  }

  /// From here on nothing is drawn outside the glass, except above the rim.
  inside(g) {
    const { rows, from, h } = this.shape, spot = j => this.Y((from + (h - from) * j / (rows - 1)) * this.cos);
    g.beginPath(); g.rect(0, 0, g.canvas.width, this.Y(h * this.cos));
    g.moveTo(this.X(this.sides(rows - 1)[0][0]), spot(rows - 1));
    for (let j = rows - 1; j >= 0; j--) g.lineTo(this.X(this.sides(j)[0][0]), spot(j));
    g.lineTo(this.X(0), this.Y(from * this.cos - 0.3));
    for (let j = 0; j < rows; j++) g.lineTo(this.X(this.sides(j)[1][0]), spot(j));
    g.closePath(); g.clip();
  }

  // MARK: the café logo as a sticker on the cup

  /// How far the outside of the cup is from its middle, in a direction as it is seen, at a height.
  wall(a, y) {
    const { out, h, step } = book.cups[this.d.cup].out ? book.cups[this.d.cup] : this.own ??= Object.values(book.cups).find(c => c.id === this.base);
    const j = clamp(y / h) * (out.length - 1), j0 = Math.floor(j), j1 = Math.min(out.length - 1, j0 + 1), n = out[0].length;
    const i = ((a + this.side * step) / (2 * Math.PI) % 1 + 1) % 1 * n, i0 = Math.floor(i) % n, i1 = (i0 + 1) % n, u = i - Math.floor(i), v = j - j0;
    return ((out[j0][i0] * (1 - u) + out[j0][i1] * u) * (1 - v) + (out[j1][i0] * (1 - u) + out[j1][i1] * u) * v) / 1000;
  }
  outside(a, y) { const r = this.wall(a, y); return [r * Math.cos(a), y, r * Math.sin(a)]; }

  /// How the sticker lies on the wall, the same sum as in the game (StickerSheet in Sticker.swift). It is a little stiff: it bends as the
  /// wall does all in all, and never follows a fold. So it is round everywhere. Gives a function: a place on it, from -1 to 1 to the
  /// right and up, as where that is and the way it faces there.
  lying() {
    const { angle, y: mid, size } = this.sticker, dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2], unit = v => { const l = Math.hypot(...v) || 1; return v.map(q => q / l); };
    const sides = o => { const r = unit([o[2], 0, -o[0]]); return [r, [o[1] * r[2] - o[2] * r[1], o[2] * r[0] - o[0] * r[2], o[0] * r[1] - o[1] * r[0]]]; };
    let middle = this.outside(angle, mid), out = unit([middle[0], 0, middle[2]]), [right, up] = sides(out), c;
    // the wall behind it, and a little more, so the round edge is there too
    const n = 11, wide = size * 1.5 / Math.max(0.15, Math.hypot(middle[0], middle[2])), wall = [];
    for (let j = -n; j <= n; j++) for (let i = -n; i <= n; i++) wall.push(this.outside(angle + wide * i / n, Math.max(0.01, mid + size * 1.2 * j / n)));
    // every place of the wall behind it: how far right and up it is from the middle, and how far out
    const behind = () => wall.map(p => { const q = p.map((v, k) => v - middle[k]); return [dot(q, right), dot(q, up), dot(q, out)]; }).filter(p => p[0] * p[0] + p[1] * p[1] <= size * size);
    for (let k = 0; k < 3; k++) {
      c = even(behind());
      // it faces the way the wall does there, all in all, and stays upright
      middle = middle.map((v, k) => v + out[k] * c[0]);
      out = unit(out.map((v, k) => v - right[k] * c[1] - up[k] * c[2]));
      [right, up] = sides(out);
    }
    // two ways across each other, and how much it bends along each: outward or not at all
    const a = -2 * c[3], b = -c[4], d = -2 * c[5], half = (a + d) / 2, far = Math.sqrt((a - d) ** 2 / 4 + b * b), turn = 0.5 * Math.atan2(2 * b, a - d), way = [Math.cos(turn), Math.sin(turn)];
    const bend = [half + far, half - far].map(v => clamp(v, 0, 1.2 / size)), across = (u, v) => [u * way[0] + v * way[1], v * way[0] - u * way[1]];
    const low = (x, k) => k < 0.001 ? 0 : (1 - Math.sqrt(Math.max(0, 1 - k * k * x * x))) / k;
    // out until it only touches the wall
    const most = Math.max(...behind().map(p => { const [x, y] = across(p[0], p[1]); return p[2] + low(x, bend[0]) + low(y, bend[1]); }));
    middle = middle.map((v, k) => v + out[k] * most);
    const first = right.map((v, k) => v * way[0] + up[k] * way[1]), second = up.map((v, k) => v * way[0] - right[k] * way[1]);
    const one = (x, k) => k < 0.001 ? [x, 0, 0] : [Math.sin(k * x) / k, (1 - Math.cos(k * x)) / k, Math.tan(clamp(k * x, -1.4, 1.4))];
    return (u, v) => {
      const p = across(u * size, v * size), q = one(p[0], bend[0]), r = one(p[1], bend[1]);
      return { at: middle.map((v, k) => v + first[k] * q[0] + second[k] * r[0] - out[k] * (q[1] + r[1])), out: unit(out.map((v, k) => v + first[k] * q[2] + second[k] * r[2])) };
    };
  }

  /// The sticker bent around the cup, the way the game lays it on, in two pictures: what is seen of its front, and of its plain back through the glass.
  label() {
    if (!this.sticker || !this.logo) return null;
    if (this.bent?.s === this.s) return this.bent;
    const { size } = this.sticker, n = 28, place = this.lying(), spots = [], light = [];
    for (let j = 0; j <= n; j++) for (let i = 0; i <= n; i++) {
      const { at, out } = place(i / n * 2 - 1, j / n * 2 - 1), p = at.map((v, k) => v + out[k] * 0.007);
      spots.push([p[0], -(p[1] * this.cos - p[2] * this.sin), i / n, 1 - j / n]);
      // the light falls on it the way it does in the game: measured there, by the way the wall looks
      light.push([[0.816, -0.076, 0.223, 0.112], [0.767, -0.072, 0.216, 0.105], [0.737, -0.068, 0.199, 0.096]].map(k => k[0] + k[1] * out[0] + k[2] * out[1] + k[3] * out[2]));
    }
    const xs = spots.map(p => p[0]), ys = spots.map(p => p[1]), left = Math.min(...xs) - 0.01, top = Math.min(...ys) - 0.01, wide = Math.max(...xs) + 0.01 - left, tall = Math.max(...ys) + 0.01 - top;
    // twice as fine as it is shown, so its edge is smooth
    const k = Math.min(2 * this.s, 1100), w = Math.ceil(wide * k), h = Math.ceil(tall * k), side = Math.min(700, Math.max(64, Math.round(2 * size * k)));
    const art = this.logo.sticker(side).getContext("2d").getImageData(0, 0, side, side).data;
    const sheets = [0, 1].map(() => { const c = document.createElement("canvas"); c.width = w; c.height = h; return c; }), pens = sheets.map(c => c.getContext("2d")), images = pens.map(q => q.createImageData(w, h));
    spots.forEach((p, i) => { p.i = i; });
    const fill = (a, b, c) => {
      const [ax, ay, bx, by, cx, cy] = [a, b, c].flatMap(p => [(p[0] - left) * k, (p[1] - top) * k]), area = (bx - ax) * (cy - ay) - (cx - ax) * (by - ay);
      if (Math.abs(area) < 1e-6) return;
      const front = area < 0, px = images[front ? 0 : 1].data, lit = [0, 1, 2].map(k => (light[a.i][k] + light[b.i][k] + light[c.i][k]) / 3), dim = (v, k) => curve[Math.min(1024, line[v | 0] * lit[k] * 1024) | 0] * 255 + 0.5;
      for (let y = Math.max(0, Math.floor(Math.min(ay, by, cy))); y <= Math.min(h - 1, Math.ceil(Math.max(ay, by, cy))); y++) for (let x = Math.max(0, Math.floor(Math.min(ax, bx, cx))); x <= Math.min(w - 1, Math.ceil(Math.max(ax, bx, cx))); x++) {
        const u = ((x - ax) * (cy - ay) - (cx - ax) * (y - ay)) / area, v = ((bx - ax) * (y - ay) - (x - ax) * (by - ay)) / area;
        if (u < -0.001 || v < -0.001 || u + v > 1.001) continue;
        const sx = clamp((a[2] + (b[2] - a[2]) * u + (c[2] - a[2]) * v) * side - 0.5, 0, side - 1.001), sy = clamp((a[3] + (b[3] - a[3]) * u + (c[3] - a[3]) * v) * side - 0.5, 0, side - 1.001);
        const x0 = sx | 0, y0 = sy | 0, fx = sx - x0, fy = sy - y0, i = (y0 * side + x0) * 4, o = (y * w + x) * 4;
        const mixed = m => (art[i + m] * (1 - fx) + art[i + 4 + m] * fx) * (1 - fy) + (art[i + side * 4 + m] * (1 - fx) + art[i + side * 4 + 4 + m] * fx) * fy;
        const alpha = mixed(3);
        for (let m = 0; m < 3; m++) px[o + m] = dim(front ? mixed(m) : [255, 246, 243][m], m);
        px[o + 3] = alpha;
      }
    };
    for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) { const a = j * (n + 1) + i; fill(spots[a], spots[a + 1], spots[a + n + 1]); fill(spots[a + n + 1], spots[a + 1], spots[a + n + 2]); }
    pens.forEach((q, i) => q.putImageData(images[i], 0, 0));
    return this.bent = { s: this.s, front: sheets[0], back: sheets[1], x: left * this.s, y: top * this.s, w: w / k * this.s, h: h / k * this.s };
  }

  /// The logo in the ring of its film. The film came in the color of the logo, so its light is known.
  printed(g, lift) {
    const own = this.lid.pic, R = this.shape.lid, wide = 2 * R * 167 / 256 * this.s, tall = wide * this.sin;
    if (!own.img || !(wide > 4)) return;
    if (this.stamp?.s !== this.s) {
      const k = 2, c = document.createElement("canvas"), q = c.getContext("2d", { willReadFrequently: true }), w = Math.ceil(wide * k), h = Math.ceil(tall * k);
      c.width = 1; c.height = 1;
      const y = own.y - this.lid.high * this.cos * book.ppu;
      q.drawImage(own.img, own.x - 2, y - 2, 4, 4, 0, 0, 1, 1);
      const seen = q.getImageData(0, 0, 1, 1).data, lit = plain(this.logo.back).map((v, i) => clamp(line[seen[i]] / Math.max(0.01, v), 0.5, 1.4));
      c.width = w; c.height = h;
      q.scale(1, h / w);
      this.logo.badge(q, w);
      const image = q.getImageData(0, 0, w, h), d = image.data;
      for (let i = 0; i < d.length; i++) if (i % 4 < 3) d[i] = curve[Math.min(1024, line[d[i]] * lit[i % 4] * 1024) | 0] * 255 + 0.5;
      q.setTransform(1, 0, 0, 1, 0, 0);
      q.putImageData(image, 0, 0);
      this.stamp = { s: this.s, c };
    }
    g.save();
    g.globalAlpha = 1 - smooth(0.35, 1, lift);
    if (!/petals/.test(own.id)) g.drawImage(this.stamp.c, this.X(0) - wide / 2, this.Y(this.lid.high * this.cos + lift * lift * 0.55) - tall / 2, wide, tall);
    g.restore();
  }

  // MARK: powder, a veil over everything that was there when it was shaken

  /// Sifts it over the pictures of this drink, once.
  dust() {
    if (!this.powders.length) return;
    const all = this.powders.map(q => q.shakes), cream = this.cream;
    if (cream?.pic.img) cream.pic = this.powdered(cream.pic, 0, all, { up: cream.up, steep: cream.style === "whipped" ? 1.15 : 5, folds: cream.style === "whipped" }) || cream.pic;
    for (const t of this.top) {
      if (!t.under?.some(Boolean)) continue;
      if (t.t === "deco" && t.pic.img) { const pic = this.powdered(t.pic, t.view, t.under, { steep: 1.6, fine: true }); if (pic) { t.pic = pic; t.view = 0; } }
      if (t.t === "drizzle") t.grains = this.grains(plain(t.color).map(v => v * 0.85), t.under);
    }
    if (cream && cream.style !== "whipped") return;
    const line = this.topY(this.full) * this.cos;
    for (const c of this.ice) if (c.pic.img && c.y + 0.1 > line) c.dusty = this.powdered(c.pic, c.number % (c.pic.n || 1), all, { steep: 1.6, from: line - c.y, x: c.x });
  }

  /// One cell of a picture with powder on it. `up` is the picture of how much stays on each spot, in the hue that colored powder has there;
  /// without one, what is higher gets more. `folds`: piped cream has some on its steep sides too. The darker half of `up` is then how
  /// much is left under a fold, and the lighter half how thick it lies above that.
  powdered(pic, view, shakes, { up, steep, from, fine, folds, x: right = 0 }) {
    const c = pic.c || 1, sheet = document.createElement("canvas"), g = sheet.getContext("2d"), { w, h } = pic;
    sheet.width = w; sheet.height = h;
    g.drawImage(pic.img, view % c * w, Math.floor(view / c) * h, w, h, 0, 0, w, h);
    const image = g.getImageData(0, 0, w, h), d = image.data;
    let mask = null, y0 = 0, y1 = h;
    if (up) {
      if (!up.img) return null;
      const m = document.createElement("canvas"), q = m.getContext("2d");
      m.width = w; m.height = h;
      q.drawImage(up.img, pic.x - up.x, pic.y - up.y, up.w, up.h);
      mask = q.getImageData(0, 0, w, h).data;
    } else {
      const some = y => { for (let x = 0; x < w; x++) if (d[(y * w + x) * 4 + 3] > 90) return true; return false; };
      while (y0 < h - 1 && !some(y0)) y0++;
      while (y1 > y0 + 1 && !some(y1 - 1)) y1--;
      if (from !== undefined) y1 = Math.min(y1, pic.y - from * book.ppu);       // only what stands out of the tea
    }
    const sift = powder(this.powders, shakes, steep, fine), many = !fine && this.powders.some(q => q.colors.length > 1), out = [0, 0, 0], hue = [0, 0, 0], high = this.topY(this.full);
    for (let y = y0, i = y0 * w * 4; y < y1; y++) for (let x = 0; x < w; x++, i += 4) {
      if (!d[i + 3]) continue;
      const much = mask ? mask[i + 3] / 255 : 0.25 + 0.75 * (1 - smooth(0.2, 1, (y - y0) / (y1 - y0)));
      if (much < 0.01) continue;
      const thick = folds ? 0.38 + 0.62 * clamp(2 * much - 1) : 1;
      if (mask) { hue[0] = line[mask[i]]; hue[1] = line[mask[i + 1]]; hue[2] = line[mask[i + 2]]; }
      else if (many && x % 4 === 0) hueAt(right + (x - pic.x) / book.ppu, 0, high).forEach((v, k) => { hue[k] = v; });
      out[0] = line[d[i]]; out[1] = line[d[i + 1]]; out[2] = line[d[i + 2]];
      sift(out, (x - pic.x) / book.ppu, (y - pic.y) / book.ppu, thick, folds ? clamp(2 * much) : much, hue);
      d[i] = curve[out[0] * 1024 | 0] * 255 + 0.5; d[i + 1] = curve[out[1] * 1024 | 0] * 255 + 0.5; d[i + 2] = curve[out[2] * 1024 | 0] * 255 + 0.5;
    }
    g.putImageData(image, 0, 0);
    return { ...pic, img: sheet, n: 1, c: 1, b: pic.b && [pic.b[Math.min(view, pic.b.length - 1)]] };
  }

  /// Single grains on a line of syrup, as a little picture that repeats: `under` is the color of the syrup as light.
  grains(under, shakes) {
    const n = 128, sift = powder(this.powders, shakes, 1, true), c = document.createElement("canvas"), g = c.getContext("2d"), image = g.createImageData(n, n), d = image.data;
    c.width = c.height = n;
    for (let i = 0; i < n * n; i++) {
      const out = [...under], [now, a] = (sift(out, i % n / book.ppu, Math.floor(i / n) / book.ppu, 1, 0.9), over(under, out));
      now.forEach((v, k) => { d[i * 4 + k] = v; });
      d[i * 4 + 3] = a * 255;
    }
    g.putImageData(image, 0, 0);
    return c;
  }

  /// The veil on the tea where no cream hides it. It goes down with the tea and gets lost in it.
  sifted(g, f) {
    if (!this.powders.length || !this.pours.length || (this.cream && this.cream.style !== "whipped")) return;
    const there = 1 - smooth(0.25, 0.7, this.sipped), y = this.topY(f), row = this.row(y), { turns } = this.shape;
    if (there <= 0 || f < 0.02) return;
    if (!this.floats) {
      const base = mix(this.color(this.full, Math.PI / 2), [1, 0.95, 0.95], 0.3), sift = powder(this.powders, this.powders.map(q => q.shakes), 5);
      // a little picture of it, seen from straight above
      const n = 192, c = document.createElement("canvas"), q = c.getContext("2d"), image = q.createImageData(n, n), many = this.powders.some(q => q.colors.length > 1), high = this.topY(this.full);
      c.width = c.height = n;
      for (let i = 0; i < n * n; i++) {
        const out = [...base];
        const x = (i % n / n - 0.5) * 1.6, z = (Math.floor(i / n) / n - 0.5) * 1.6;
        sift(out, x, z * 0.2, 1, 1, many ? hueAt(x, z, high) : base);
        const [now, a] = over(base, out);
        now.forEach((v, k) => { image.data[i * 4 + k] = v; });
        image.data[i * 4 + 3] = a * 255;
      }
      q.putImageData(image, 0, 0);
      this.floats = c;
    }
    g.save();
    g.beginPath();
    for (let i = 0; i < turns; i++) { const a = i / turns * 2 * Math.PI, r = this.radius(row, i) * 0.995; g.lineTo(this.X(r * Math.cos(a)), this.Y(y * this.cos - r * Math.sin(a) * this.sin)); }
    g.closePath(); g.clip();
    g.globalAlpha = there;
    g.drawImage(this.floats, this.X(-0.8), this.Y(y * this.cos + 0.8 * this.sin), 1.6 * this.s, 1.6 * this.sin * this.s);
    g.restore();
  }

  fade(g, alpha, draw) { g.save(); g.globalAlpha = alpha; draw(); g.restore(); }

  /// A lid, or one half of a dome, on its way up.
  cover(g, pic, t, up, shine) {
    if (!pic?.img) return;
    const h = this.shape.h, z = this.s / book.ppu, high = this.lid.shutPic?.high ?? pic.high;     // a lid keeps its size when the straw opens it
    g.save();
    g.globalAlpha = 1 - smooth(0.35, 1, t);
    if (shine) { g.globalAlpha *= shine; g.globalCompositeOperation = "lighter"; }
    g.translate(this.X(0), this.Y(h * this.cos + t * t * 0.55)); if (up !== undefined) g.translate(0, -up * this.cos * this.s); else g.scale(1, high - h > 0.1 ? (this.lid.high - h) / (high - h) : 1);
    g.drawImage(pic.img, -pic.x * z, -(pic.y - h * this.cos * book.ppu) * z, pic.w * z, pic.h * z);
    g.restore();
  }

  /// What is seen of a candy cane or a skewer above the drink. In piped cream it ends where the cream begins, spot by spot.
  rising(g, t, now, settle, narrow = 1) {
    if (!t.shore) return this.long(g, t, now, settle(t.dips));
    g.save();
    this.ashore(g, t.shore, this.middle(t) * narrow, settle);
    // a skewer stands where it is, everything else goes down with the cream
    this.morsel(g, t, t.x * narrow, t.t === "deco" ? settle(t.y) : t.y, now);
    g.restore();
  }
  /// The middle of the little grid around something: a cane is wide only at its upper end, so there it is around that.
  middle(t) {
    if (!/^special:candy/.test(t.pic.id)) return t.x;
    return t.x + Math.tan(t.roll) * ((this.shape.h + 0.1) * this.cos - t.y) + 0.12 * Math.cos(t.side * Math.PI / 12) * (/:left/.test(t.pic.id) ? -1 : 1);
  }
  /// From here on only what the grid shows is drawn.
  ashore(g, { top, rows }, x, settle) {
    const last = rows[0].length - 1;
    const X = i => this.X(x + (i === 0 ? -0.4 : i === last ? 0.4 : (i - last / 2) * 0.04)), Y = j => this.Y(settle(top - j * 0.04));
    g.beginPath(); g.rect(0, 0, g.canvas.width, Y(0));
    for (let j = 0; j + 1 < rows.length; j++) for (let i = 0; i < last; i++) {
      const spots = [[i, j], [i + 1, j], [i + 1, j + 1], [i, j + 1]].map(([a, b]) => [X(a), Y(b), rows[b][a] - 3.5]), line = [];
      spots.forEach((p, k) => {
        const q = spots[(k + 1) % 4];
        if (p[2] > 0) line.push(p);
        if (p[2] > 0 !== q[2] > 0) { const u = p[2] / (p[2] - q[2]); line.push([p[0] + (q[0] - p[0]) * u, p[1] + (q[1] - p[1]) * u]); }
      });
      line.forEach(([x, y], k) => k ? g.lineTo(x, y) : g.moveTo(x, y));
      if (line.length) g.closePath();
    }
    g.clip();
  }

  /// A candy cane or a skewer that stands in the drink, from a height upward.
  long(g, t, now, from) {
    g.save();
    if (from > -1) { g.beginPath(); g.rect(0, 0, g.canvas.width, this.Y(from)); g.clip(); }
    this.morsel(g, t, t.x, t.y, now);
    g.restore();
  }

  drizzle(g, t, at, thick) {
    // the line lies flat on the cream, so seen from the front it is lower than it is wide: a round pen on paper that is pressed together
    const w = 0.052 * this.s * (0.5 + 0.5 * thick), flat = Math.hypot(this.sin, 0.55 * this.cos), p = t.points.map(q => { const [x, y] = at(q); return [this.X(x), this.Y(y) / flat]; });
    g.save();
    g.scale(1, flat);
    g.globalAlpha = smooth(0.05, 0.3, thick);
    g.lineCap = g.lineJoin = "round";
    const line = (dx, dy) => {
      g.beginPath(); g.moveTo(p[0][0] + dx, p[0][1] + dy);
      if (p.length === 1) g.lineTo(p[0][0] + dx + 0.1, p[0][1] + dy);
      for (let i = 1; i < p.length; i++) {
        if (i === p.length - 1) { g.lineTo(p[i][0] + dx, p[i][1] + dy); continue; }
        g.quadraticCurveTo(p[i][0] + dx, p[i][1] + dy, (p[i][0] + p[i + 1][0]) / 2 + dx, (p[i][1] + p[i + 1][1]) / 2 + dy);
      }
      g.stroke();
    };
    g.strokeStyle = syrupy(t.color, 0.68, 0.03); g.lineWidth = w; line(0, 0);
    g.strokeStyle = syrupy(t.color, 1, 0.05); g.lineWidth = w * 0.8; line(0, -w * 0.08);
    g.strokeStyle = "rgba(255,255,255,.3)"; g.lineWidth = w * 0.2; line(-w * 0.06, -w * 0.22);
    if (t.grains) {
      const grains = g.createPattern(t.grains, "repeat"), z = this.s / book.ppu;
      grains.setTransform(new DOMMatrix([z, 0, 0, z / flat, 0, 0]));
      g.strokeStyle = grains; g.lineWidth = w * 0.76; line(0, -w * 0.1);
    }
    g.restore();
  }
}

// MARK: the logo

/// The café logo the way the player arranged it: a round badge with a symbol and the name.
class Logo {
  constructor(d, need) {
    const { symbols, backs, fonts } = book.logo;
    this.d = d;
    this.symbol = d.symbol ? need(book.pictures[`logo:${symbols[d.symbol - 1]}:${Math.min(2, d.color)}`]) : null;
    this.back = backs[d.back] || backs[0];
    this.font = fonts[d.font] || fonts[0];
  }
  face(size) { const { id, scale } = this.font; return `${{ Fredoka: 600, Pacifico: 400 }[id] || 700} ${size * scale}px ${id}, Fredoka, system-ui, sans-serif`; }
  /// The letters have to be there before they are drawn. A slow one is not waited for.
  ready() { return Promise.race([document.fonts?.load(this.face(40), this.d.name || "a").catch(() => {}), new Promise(ok => setTimeout(ok, 2500))]); }

  /// The badge, `side` pixels wide, with the white edge of a sticker around it.
  sticker(side) {
    const c = document.createElement("canvas"), g = c.getContext("2d"), edge = side * 0.045;
    c.width = c.height = side;
    g.fillStyle = "#FFFDFB"; g.beginPath(); g.arc(side / 2, side / 2, side / 2 - side * 3 / 512, 0, 7); g.fill();
    g.translate(edge, edge);
    this.badge(g, side - 2 * edge);
    return c;
  }

  badge(g, side) {
    const { d } = this, r = side / 2, inner = r * 0.88, small = r * 0.27;
    g.fillStyle = this.back; g.beginPath(); g.arc(r, r, r, 0, 7); g.fill();
    g.strokeStyle = "#FFFAF8"; g.lineWidth = r * 0.035; g.beginPath(); g.arc(r, r, r * 0.93, 0, 7); g.stroke();
    if (this.symbol?.img) {
      // it always lies inside the badge
      const dx = d.symbolAt[0] * side - r, dy = d.symbolAt[1] * side - r, far = Math.hypot(dx, dy), k = Math.min(1, (inner - small * 1.12) / Math.max(0.001, far)), z = small / book.logo.radius, { w, h } = this.symbol;
      g.drawImage(this.symbol.img, r + dx * k - w * z / 2, r + dy * k - h * z / 2, w * z, h * z);
    }
    const { lines, size } = this.fit(g, r), { up, line } = this.font, step = line * size * (lines.length > 1 ? 0.86 : 1), tall = line * size + step * (lines.length - 1);
    g.font = this.face(size); g.fillStyle = book.logo.ink; g.textAlign = "left"; g.textBaseline = "alphabetic";
    const widths = lines.map(l => g.measureText(l).width), hw = Math.max(r * 0.2, ...widths) / 2, hh = tall / 2, x = d.nameAt[0] * side - r, y = d.nameAt[1] * side - r;
    const fits = k => Math.hypot(Math.abs(x * k) + hw, Math.abs(y * k) + hh) <= inner;
    let k = 1;
    if (!fits(1)) { let lo = 0, hi = 1; for (let i = 0; i < 18; i++) { const m = (lo + hi) / 2; if (fits(m)) lo = m; else hi = m; } k = lo; }
    lines.forEach((l, i) => g.fillText(l, r + x * k - widths[i] / 2, r + y * k - hh + step * i + up * size));
  }

  /// The name in one line or two, as large as there is room for: the same rules as in the game.
  fit(g, r) {
    const text = this.d.name || "Flora Bobarista Café", most = r * 0.25, least = r * 0.085, across = r * 1.3, down = r * 0.44, line = this.font.line * 100, slack = 1.04;
    g.font = this.face(100);
    const width = s => Math.max(1, g.measureText(s).width), one = Math.min(most, 100 * across / (width(text) * slack), 100 * down / line), all = [...text];
    let lines = [text], size = one;
    let cuts = all.length < 4 ? [] : all.flatMap((c, i) => c === " " ? [i] : []);
    const spaces = cuts.length > 0;
    if (!spaces && all.length >= 12) cuts = [all.length >> 1];
    const halves = cuts.map(i => [all.slice(0, i).join("").trim(), all.slice(spaces ? i + 1 : i).join("").trim()]).filter(q => q[0] && q[1]).map(q => [q, Math.max(width(q[0]), width(q[1]))]);
    if (halves.length) {
      const [pair, widest] = halves.reduce((a, b) => b[1] < a[1] ? b : a), two = Math.min(most, 100 * across / (widest * slack), 100 * down / (line * 1.86));
      if (two > one * 1.18 && (spaces || one < most * 0.5)) { lines = pair; size = two; }
    }
    if (size < least) {
      size = least;
      const limit = across * 100 / (least * slack);
      lines = lines.map(l => { let s = [...l]; while (s.length > 1 && width(s.join("") + "…") > limit) s.pop(); return s.join("") === l ? l : s.join("").trim() + "…"; });
    }
    return { lines, size };
  }
}

// MARK: powder. The same sum as in the game (Dust.swift), worked out once for each picture

/// What a color of the page is in light that adds up.
const line = Float32Array.from({ length: 256 }, (_, i) => { const v = i / 255; return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; });

/// Noise that repeats without a seam, every number from 0 to 1 equally often: fine grains, soft clouds, and patches.
let noises = null;
function noise() {
  if (noises) return noises;
  const n = 128, make = (seed, soften, times) => {
    let v = Float32Array.from({ length: n * n }, () => { seed = seed + 0x6D2B79F5 | 0; let t = Math.imul(seed ^ seed >>> 15, 1 | seed); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; });
    for (let k = 0; k < times * 2; k++) {
      const w = new Float32Array(n * n), at = k % 2 ? (a, b) => b * n + a : (a, b) => a * n + b;
      for (let a = 0; a < n; a++) {
        let sum = 0;
        for (let i = -soften; i <= soften; i++) sum += v[at(a, (i + n) % n)];
        for (let b = 0; b < n; b++) { w[at(a, b)] = sum; sum += v[at(a, (b + soften + 1) % n)] - v[at(a, (b - soften + n) % n)]; }
      }
      v = w;
    }
    const even = new Float32Array(n * n);
    Array.from(v.keys()).sort((a, b) => v[a] - v[b]).forEach((i, rank) => { even[i] = rank / (n * n - 1); });
    return even;
  };
  return noises = { n, grain: make(1, 1, 1), cloud: make(2, 7, 2), patch: make(3, 2, 2) };
}

/// The even sheet that is nearest to these places: how far out it is in the middle, how it leans, and how it bends.
function even(all) {
  const m = Array.from({ length: 6 }, () => Array(7).fill(0));
  for (const [x, y, z] of all) { const row = [1, x, y, x * x, x * y, y * y, z]; for (let i = 0; i < 6; i++) for (let j = 0; j < 7; j++) m[i][j] += row[i] * row[j]; }
  for (let i = 0; i < 6; i++) {
    let k = i;
    for (let r = i + 1; r < 6; r++) if (Math.abs(m[r][i]) > Math.abs(m[k][i])) k = r;
    if (Math.abs(m[k][i]) <= 1e-12) return Array(6).fill(0);
    [m[i], m[k]] = [m[k], m[i]];
    for (let r = 0; r < 6; r++) if (r !== i) { const f = m[r][i] / m[i][i]; for (let j = i; j < 7; j++) m[r][j] -= f * m[i][j]; }
  }
  return m.map((row, i) => row[6] / row[i]);
}

/// The hues of colored powder, soft, once around the rainbow. They run into each other.
const hues = [[1, 0.53, 0.69], [1, 0.65, 0.46], [1, 0.83, 0.40], [0.53, 0.87, 0.59], [0.49, 0.77, 0.98], [0.69, 0.57, 0.95]];
/// Which of them lies at a place of the drink: to the right, to the front, and up.
function hueAt(x, z, y = 0) {
  const u = x + 0.37 * y, v = z + 0.61 * y, m = book.clouds, n = 14, at = q => clamp((q + 0.85) / 1.7) * (n - 1.001);
  const i = at(u) | 0, j = at(v) | 0, a = at(u) - i, b = at(v) - j, k = j * n + i;
  const cloud = m ? ((m[k] * (1 - a) + m[k + 1] * a) * (1 - b) + (m[k + n] * (1 - a) + m[k + n + 1] * a) * b) / 255 : 0.5;
  const way = u * 0.72 + v * 0.54 + 0.42 * cloud, out = [0, 0, 0];
  hues.forEach((c, i) => {
    const q = way - i / 6 + 0.5, w = Math.max(0, 1 - 6 * Math.abs(q - Math.floor(q) - 0.5)), k = w * w * (3 - 2 * w);
    for (let c0 = 0; c0 < 3; c0++) out[c0] += c[c0] * k;
  });
  return out;
}

/// The color that a browser has to lay over `was` to get `now`, and how strong: it mixes finished colors, not light.
function over(was, now) {
  const [p, q] = [was, now].map(c => c.map(v => curve[Math.round(clamp(v) * 1024)] * 255));
  // as strong as it has to be, so no color runs over its end
  const a = Math.min(1, Math.max(0.02, ...q.map((v, i) => v > p[i] ? (v - p[i]) / Math.max(1, 255 - p[i]) : (p[i] - v) / Math.max(1, p[i]))) * 1.02);
  return [q.map((v, i) => clamp((v - p[i] * (1 - a)) / a / 255) * 255), a];
}

/// Gives a function that lays the powder on a color of light at a spot of the picture. `steep`: how much the ground is foreshortened
/// there. `fine`: on fruit, petals and syrup there are only single grains and no haze, so they keep their own color.
/// The function wants to know how thick it lies there (`thick`, 1 where it is flat), how much of it stays, and the hue of colored powder.
function powder(kinds, shakes, steep, fine) {
  const { n, grain, cloud, patch } = noise(), all = kinds.map((k, i) => ({ much: shakes[i], tones: k.colors.map(plain) })).filter(k => k.much > 0.001);
  const at = (map, x, y) => map[((Math.floor(y) % n + n) % n) * n + (Math.floor(x) % n + n) % n];
  const soft = (map, x, y) => { const fx = x - Math.floor(x), fy = y - Math.floor(y); return (at(map, x, y) * (1 - fx) + at(map, x + 1, y) * fx) * (1 - fy) + (at(map, x, y + 1) * (1 - fx) + at(map, x + 1, y + 1) * fx) * fy; };
  // seen flat from the side the grains run together. The single ones are a little coarser
  const wide = 2.4 * 256 / book.ppu * steep, far = clamp(Math.log2(Math.max(1, wide)) / 2), few = clamp(Math.log2(Math.max(1, wide * 0.8)) / 2), grainy = 0.42 + 0.58 * far;
  return (out, x, y, thick, stays, hue) => {
    const u = x * 2.4 * n, v = y * steep * 2.4 * n;       // half as many spots as in the game, twice as large in the noise
    for (const { much, tones } of all) {
      const shade = 0.93 + 0.2 * (at(patch, u * 2, v * 2) * (1 - far) + 0.5 * far), many = tones.length > 1;
      const one = () => tones[many ? Math.min(4, at(patch, u * 0.9 + 105, v * 0.9 + 197) * 5 | 0) : 0];
      const single = share => clamp((share - at(grain, u * 1.6 + 54, v * 1.6 + 146)) / 0.08 + 0.5) * clamp(share * 14);
      let a, tone;
      if (fine) {
        const share = 0.34 * (1 - 0.66 ** much), c = one();
        a = 0.94 * (single(share) * (1 - few) + share * few);
        tone = c.map(q => q * shade);
      } else {
        const k = much * thick * (0.88 + 0.24 * soft(cloud, u * 0.36 + 39, v * 0.36 + 21)), part = 1 - 0.75 ** k;
        const g = clamp((part - at(grain, u * 2, v * 2)) / grainy + 0.5) * clamp(part * 5), haze = 1 - 0.84 ** k;
        a = 1 - ((1 - haze) * (1 - 0.5 * g) * (1 - 0.5 * part * part)) ** 1.45;
        const bright = 1.45 + (1 - 1.45) * a;
        if (many) {
          // a pastel haze, and grains of every color all over it
          const q = single(0.25 * (1 - 0.55 ** k)) * (1 - few), c = q > 0 ? one() : hue, light = Math.min(1.12, bright);
          tone = hue.map((h, i) => h * light * (1 - q) + (c[i] * 0.84 + 0.16) * q);
          a = Math.max(a, 0.75 * q);
        } else {
          // a thin veil of a brown powder is golden, as if it colored the cream under it, not a paler brown
          const [c] = tones, least = clamp(Math.min(...c), 0.02, 0.9), gold = 0.8 * smooth(0, 0.1, c[0] - c[1]), power = gold ? Math.log(1 - 0.97 * a) / Math.log(least) : 0;
          tone = c.map(q => { const own = q * bright; return (gold ? own + (Math.max(0, Math.max(q, 0.02) ** power - (1 - a)) / Math.max(a, 0.02) - own) * gold : own) * shade; });
        }
      }
      const w = a * stays, light = 0.8 + 0.2 * Math.min(1.1, (out[0] * 0.3 + out[1] * 0.59 + out[2] * 0.11) / 0.85);
      for (let i = 0; i < 3; i++) out[i] = clamp(out[i] * (1 - w) + w * tone[i] * light);
    }
  };
}

/// A round line through a few points.
/// More spots along a line, so it follows a curved wall.
const fine = p => p.flatMap((q, i) => { const n = i ? Math.min(12, Math.ceil(Math.max(Math.abs(q[1] - p[i - 1][1]), Math.abs(q[0] - p[i - 1][0]) * 0.5) / 0.03)) : 1; return Array.from({ length: n }, (_, k) => i ? mix(p[i - 1], q, (k + 1) / n) : q); });
function soften(p) {
  if (p.length < 3) return p;
  const out = [], q = p.map(v => [...v]);
  for (let i = 1; i < q.length; i++) q[i][0] -= Math.round((q[i][0] - q[i - 1][0]) / (2 * Math.PI)) * 2 * Math.PI;
  for (let i = 0; i < q.length - 1; i++) {
    const a = q[Math.max(0, i - 1)], b = q[i], c = q[i + 1], d = q[Math.min(q.length - 1, i + 2)], n = clamp(Math.ceil(Math.hypot((c[0] - b[0]) * 0.5, c[1] - b[1]) / 0.025), 1, 24);
    for (let k = 0; k < n; k++) { const t = k / n; out.push(b.map((_, j) => 0.5 * (2 * b[j] + (c[j] - a[j]) * t + (2 * a[j] - 5 * b[j] + 4 * c[j] - d[j]) * t * t + (3 * b[j] - a[j] - 3 * c[j] + d[j]) * t * t * t))); }
  }
  out.push(q[q.length - 1]);
  return out;
}

window.Boba = Boba;
})();
