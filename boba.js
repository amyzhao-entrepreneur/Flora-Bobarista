// Draws the exact boba that somebody made in Flora Bobarista, and lets it be sipped until the cup is empty.
// The whole drink is inside the link, after the "#". Nothing is sent anywhere.
// boba/data.js comes first: it holds every picture and color there is.
(() => {
"use strict";

const FORMAT = 2, LONGEST = 3000;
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

function readLink(text) {
  if (!text || text.length > LONGEST || !/^[A-Za-z0-9_-]+$/.test(text)) throw new Error("not a boba");
  const raw = atob(text.replace(/-/g, "+").replace(/_/g, "/") + "=".repeat((4 - text.length % 4) % 4));
  const all = Uint8Array.from(raw, c => c.charCodeAt(0)), bytes = all.subarray(0, all.length - 1);
  let sum = 2166136261;
  for (const c of bytes) sum = Math.imul(sum ^ c, 16777619) >>> 0;
  if (((sum ^ sum >>> 16) & 255) !== all[all.length - 1]) throw new Error("damaged");

  const r = new Bits(bytes), list = (n, make) => Array.from({ length: n }, make);
  if (r.get(4) !== FORMAT) throw new Error("newer");
  const d = { serial: r.get(32), cup: r.get(16) };
  const name = () => new TextDecoder().decode(Uint8Array.from(list(r.get(8), () => r.get(8))))
    .replace(/[\u0000-\u001f\u007f-\u009f\u200e\u200f\u2028-\u202e\u2066-\u2069]/g, "").trim();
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
  if (r.get(1)) d.straw = { key: r.get(16), foot: [r.x(), r.y()], tip: [r.x(), r.y()], dips: r.y() };
  if (r.get(1)) d.lid = { key: r.get(16), high: r.y() };
  if (r.get(1)) d.ear = { key: r.get(16), view: r.get(6), x: r.x(), y: r.y(), behind: r.get(1) === 1 };
  const kinds = list(r.get(6), () => r.get(16));
  d.top = list(r.get(8), () => {
    switch (r.get(2)) {
      case 0: return { t: "deco", kind: kinds[r.get(6)], view: r.get(10), x: r.x(), y: r.y() };
      case 1: return { t: "drizzle", kind: r.get(16), points: list(r.get(7), () => [r.x(), r.y()]) };
      case 2: return { t: "special", key: r.get(16), x: r.x(), y: r.y(), scale: r.get(7) / 100, roll: (r.get(8) - 128) / 40, dips: r.y() };
      default:
        switch (r.get(2)) {
          case 0: return { t: "cream" };
          case 1: return { t: "straw" };
          case 2: return { t: "wedge", key: r.get(16), view: r.get(4), x: r.x(), y: r.y() };
          default: return { t: "deco", slid: true, kind: kinds[r.get(6)], view: r.get(10), x: r.x(), y: r.y(), roll: (r.get(5) - 16) / 12, behind: r.get(1) === 1 };
        }
    }
  });
  return d;
}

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
for (const [id, p] of Object.entries(book.pictures)) (byKey[p.f & 65535] ??= []).push(Object.assign(p, { id, cup: id.split(":").find(x => cupNames.has(x)) }));
/// The picture a link means. Two may have the same number, but never two of the same kind for the same cup (pack.py looks after that).
const pick = (key, kinds, cup = "") => byKey[key]?.find(p => kinds.includes(p.id.split(":")[0]) && (!p.cup || p.cup === cup || p.cup === cup.split("~")[0]));
for (const l of Object.values(book.liquids)) for (const k of ["deep", "base", "light"]) l[k] = hex(l[k]);

const picture = src => new Promise((ok, no) => {
  const i = new Image();
  i.onload = () => (i.decode ? i.decode().catch(() => {}) : Promise.resolve()).then(() => ok(i));
  i.onerror = no;
  i.src = src;
});

// MARK: the boba

const STRAW = 0.092, SYRUP = 0.022;

class Boba {
  /// Seconds of sipping in one cup.
  static HOLD = 13;

  static async load(text, home = "boba/") {
    const b = new Boba(readLink(text));
    // each picture once; a missing one leaves that piece out, only the cup has to be there
    await Promise.all([...b.needs].map(async p => {
      if (!p.img) try { p.img = await picture(home + p.f + ".webp"); } catch { if (p === b.cupPicture) throw new Error("offline"); }
    }));
    return b;
  }

  constructor(d) {
    this.d = d;
    const shape = book.cups[d.cup];
    if (!shape) throw new Error("newer");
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
    // cream on the outside of the cup: what ran over, and what a film pressed out
    this.runs = this.cream ? [["o", d.cream.over], ["p", d.cream.pressed]].map(([k, n]) => ({ view: n - 1, over: k === "o", pic: n && need(P[`runs:${cream.id}:${base}:${d.cream.way}:${k}`]), far: n && k === "o" && need(P[`runs:${cream.id}:${base}:${d.cream.way}:b`]), back: n && need(P[`runs:${cream.id}:${base}:${d.cream.way}:${k === "o" ? "a" : "q"}`]) })).filter(r => r.pic && r.view < r.pic.n) : [];
    this.wear(need, P);
    const straw = d.straw && need(pick(d.straw.key, ["straw"])), lid = d.lid && need(pick(d.lid.key, ["lid", "flap"], shape.id));
    this.straw = straw ? { ...d.straw, pic: straw } : null;
    this.lid = lid ? { ...d.lid, pic: lid, back: need(P["back:" + lid.id]) } : null;
    if (base === "milk-carton" && this.lid && book.roofs) this.fold(need, P);
    else if (this.side && this.lid && /:flat/.test(this.lid.pic.id)) this.fit(need, P);
    const film = this.lid && /:flat|^petals/.test(this.lid.pic.id);
    this.top = d.top.map(t => {
      if (t.t === "deco" || t.t === "drizzle") {
        const k = book.decorations[t.kind];
        if (!k) return null;
        if (t.t === "drizzle") return t.points.length ? { ...t, color: k.color } : null;
        // pictures of things that a film pressed thin are counted after the usual ones
        const usual = P["deco:" + k.id], more = t.slid || !usual ? 0 : usual.n || 1, thin = !t.slid && t.view >= more;
        const pic = P[(t.slid ? "slid:" : thin ? "thin:" : "deco:") + k.id], view = thin ? t.view - more : t.view;
        return pic && view < (pic.n || 1) ? { ...t, view, pic: need(pic), big: !!pic.b } : null;
      }
      if (t.t === "special" || t.t === "wedge") {
        const pic = need(pick(t.key, [t.t], shape.id));
        // on a sealed cup it stands on the film, only the sugar crust is part of the drink
        return pic ? { ...t, pic, big: !!pic.b, guest: film && t.t === "special" && !(t.dips > -0.3) && !/brulee/.test(pic.id) } : null;
      }
      return t;
    }).filter(Boolean);
    if (this.straw && !this.top.some(t => t.t === "straw")) this.top.push({ t: "straw" });

    this.plan();
    this.sipped = 0;
    this.moves = [];
    this.crumbs = [];
  }

  /// The milk carton has a roof instead of a lid: glass in the color of the straw, its folds and a fin. The half that is at the back stands up while the carton is open.
  fold(need, P) {
    const { id, high } = this.lid.pic, color = id.split(":").pop(), up = this.lid.high - high, end = this.side ? "~" + this.side : "";
    this.flap = need(P[this.side ? "flap:" + this.shape.id : "flap:milk-carton:" + color]);
    if (this.side) this.fin = this.dye(need(P["flapfin:" + this.shape.id]), color, 0.35);
    if (id.startsWith("flap:")) { this.lid = null; return; }
    const i = book.roofs.reduce((best, tall, i) => Math.abs(tall - book.roofs[0] - up) < Math.abs(book.roofs[best] - book.roofs[0] - up) ? i : best, 0);
    Object.assign(this.lid, { up, tint: hex(color).map(v => 1 - (1 - (1 - (1 - v) * 0.2925) ** 0.45) * 0.5), back: need(P[`back:roof:${i}${end}`]), roof: need(P[`roof:${i}${end}`]), folds: need(P[`folds:${i}${end}`]) });
    if (this.side) this.lid.pic = this.dye(need(P["fin:" + this.shape.id]), color, 0.35);
  }

  /// A flat lid on a cup that is not round and stands turned. The film is the same from every side, and the rim comes from the picture of the cup.
  fit(need, P) {
    const { id } = this.lid.pic, flower = this.bear && id.includes("flatColor");
    const pic = flower ? this.dye(need(P["petals:" + this.side % 3]), id.split(":").pop(), 0.6) : need(P["film:" + id]);
    if (pic) Object.assign(this.lid, { pic, bare: !flower, button: flower && need(P.button) });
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
    if (this.straw) y = Math.max(y, this.straw.tip[1]);
    if (this.lid) y = Math.max(y, this.lid.high);
    for (const pic of [this.cupPicture, this.flap]) if (pic) y = Math.max(y, pic.y / book.ppu);
    for (const t of this.top) if (t.pic) y = Math.max(y, t.y + (t.pic.y / book.ppu));
    return y + 0.05;
  }
  get width() { return Math.max(this.cupPicture.w / book.ppu, (this.petals && this.front?.w || 0) / book.ppu, 1.3); }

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
    for (let k = 0; k <= n; k++) {
      const y = y0 + (y1 - y0) * k / n, row = this.row(y);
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
    if (!bites && !t.roll) { this.put(g, pic, x, y, k * own, v); return; }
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
    this.busy = false;
    const sink = (this.topY(f) - this.topY(this.full)) * cos;
    const wide = y => this.radius(this.row(y), 0), narrow = wide(this.topY(f)) / Math.max(0.05, wide(this.topY(this.full)));

    // its shadow on the table
    g.save();
    g.translate(this.X(0.02), this.Y(-0.03)); g.scale(1, 0.24);
    const r = (this.petals ? this.sides(shape.rows * 0.6)[0][0] * 2.2 : this.cupPicture.w / book.ppu) * 0.52 * this.s, soft = g.createRadialGradient(0, 0, r * 0.35, 0, 0, r * 1.15);
    soft.addColorStop(0, "rgba(150,90,100,.30)"); soft.addColorStop(1, "rgba(150,90,100,0)");
    g.fillStyle = soft; g.fillRect(-r * 1.3, -r * 1.3, r * 2.6, r * 2.6);
    g.restore();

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
    if (this.straw) inside.push({ z: 0.02, straw: true });
    inside.sort((a, b) => a.z - b.z);
    empty();
    for (const q of inside) {
      if (q.straw) {
        this.tube(i, this.milky && wet ? surface : -1);
        for (const t of this.top) if (t.dips > -0.3) this.long(i, t, now, this.milky && wet ? surface : -1);
        continue;
      }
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
      this.put(g, c.pic, x, y, k, c.number % (c.pic.n || 1));
    }

    // the top
    const left = this.creamLeft(), base = this.topY(this.full) * cos, piped = this.cream && this.cream.style === "whipped";
    // cream melts down onto the tea, and what lies on it comes along
    const settle = y => (this.cream && y > base ? base + (y - base) * left : y) + sink;
    const enter = this.straw ? Math.max(this.straw.foot[1] + 0.01, settle(this.straw.dips)) : 0;
    if (lift < 1 && this.lid.roof && !this.lid.dyed) Object.assign(this.lid, { dyed: true, back: this.tinted(this.lid.back, this.lid.tint), roof: this.tinted(this.lid.roof, this.lid.tint) });
    if (lift < 1 && this.lid.back) this.cover(g, this.lid.back, lift);
    const beyond = () => { for (const { far, view } of this.runs) if (far && left > 0.02) this.fade(g, smooth(0.02, 0.4, left), () => this.put(g, far, 0, 0, 1, view)); };
    if (lift === 1 || this.lid.back) beyond();      // cream on the far side of the rim
    // what is on the glass is in front of all that is in the cup, also of flat cream
    const glass = () => { this.syrup(g, true); if (this.face) this.put(g, this.face, 0, 0); };
    const hung = [];
    for (const t of this.top) {
      if (t.slid) continue;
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
        if (this.straw) this.tube(g, enter);
      } else if (t.t === "drizzle") {
        const thick = this.cream ? left : 1 - smooth(0.4, 0.7, p);
        if (thick > 0.05) { g.save(); this.inside(g); this.drizzle(g, t, q => [q[0] * narrow, settle(q[1])], thick); g.restore(); }
      } else if (t.dips > -0.3) { this.long(g, t, now, Math.max(t.y, settle(t.dips))); hung.push(t); }
      else if (t.t === "wedge" && !this.lid?.back) hung.push(t);
      else if (t.t === "wedge") {      // a dome closes over it, so it stands inside the rim
        g.save(); g.beginPath();
        g.rect(0, 0, g.canvas.width, this.Y(shape.h * cos - Math.sqrt(Math.max(0, shape.rim ** 2 - t.x ** 2)) * this.sin)); g.clip();
        this.morsel(g, t, t.x, t.y, now);
        g.restore();
      }
      else if (t.guest && lift < 1) continue;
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
    const hang = () => { for (const t of hung) {
      if (t.t === "wedge") { this.morsel(g, t, t.x, t.y, now); continue; }
      // a cane that hangs over the rim: what is above it, and what is outside the cup
      const out = shape.rim * this.s;
      g.save(); g.beginPath(); g.rect(0, 0, g.canvas.width, middle);
      g.rect(0, middle, this.cx - out, g.canvas.height); g.rect(this.cx + out, middle, g.canvas.width, g.canvas.height); g.clip();
      this.long(g, t, now, Math.max(t.y, settle(t.dips)));
      g.restore();
    } };
    if (!film) hang();

    if (lift < 1) {
      if (lift > 0) this.busy = true;
      if (this.lid.roof) { this.cover(g, this.lid.roof, lift); this.cover(g, this.lid.folds, lift); }
      this.cover(g, this.dyed(this.lid.pic), lift, this.lid.up);
      if (this.lid.button) this.cover(g, this.lid.button, lift);
      if (this.lid.bare && !lift) this.put(g, this.rim, 0, 0);
      if (screw && !lift) near(() => this.put(g, this.rim, 0, 0));      // the cap stands inside the rim
      if (film) beyond();
      if (film || screw) outside(true);
      if (film && !petals) slipped();
      if (film) hang();
      for (const t of this.top) {
        if (t.t === "straw" && this.straw) this.tube(g, (this.lid.roof ? shape.h + 0.89 * (this.lid.high - shape.h - 0.134) : Math.max(this.lid.high, shape.h) - 0.005) * cos + lift * lift * 0.55, this.lid.roof ? 0.6 : undefined);
        else if (t.guest) this.morsel(g, t, t.x * narrow, settle(t.y), now);
      }
      if (this.lid.roof && this.straw) this.half(g, lift);
    }
    flower(false);
    if (this.straw) this.riding(g, now, enter);
    if (this.front) this.put(g, this.front, 0, 0);
    this.moves = this.moves.filter(m => now - m.start < 800);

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

  fade(g, alpha, draw) { g.save(); g.globalAlpha = alpha; draw(); g.restore(); }

  /// A lid, or one half of a dome, on its way up.
  cover(g, pic, t, up) {
    if (!pic?.img) return;
    const h = this.shape.h, z = this.s / book.ppu;
    g.save();
    g.globalAlpha = 1 - smooth(0.35, 1, t);
    g.translate(this.X(0), this.Y(h * this.cos + t * t * 0.55)); if (up !== undefined) g.translate(0, -up * this.cos * this.s); else g.scale(1, pic.high - h > 0.1 ? (this.lid.high - h) / (pic.high - h) : 1);
    g.drawImage(pic.img, -pic.x * z, -(pic.y - h * this.cos * book.ppu) * z, pic.w * z, pic.h * z);
    g.restore();
  }

  /// A candy cane or a skewer that stands in the drink, from a height upward.
  long(g, t, now, from) {
    g.save();
    if (from > -1) { g.beginPath(); g.rect(0, 0, g.canvas.width, this.Y(from)); g.clip(); }
    this.morsel(g, t, t.x, t.y, now);
    g.restore();
  }

  drizzle(g, t, at, thick) {
    const p = t.points.map(q => { const [x, y] = at(q); return [this.X(x), this.Y(y)]; }), w = 0.043 * this.s * (0.5 + 0.5 * thick);
    g.save();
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
    g.strokeStyle = syrupy(t.color, 0.52); g.lineWidth = w; line(0, w * 0.1);
    g.strokeStyle = syrupy(t.color, 0.9); g.lineWidth = w * 0.82; line(0, -w * 0.06);
    g.strokeStyle = "rgba(255,255,255,.3)"; g.lineWidth = w * 0.2; line(-w * 0.06, -w * 0.22);
    g.restore();
  }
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
