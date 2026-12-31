// Draws the exact boba that somebody made in Flora Bobarista, and lets it be sipped until the cup is empty.
// The whole drink is inside the link, after the "#". Nothing is sent anywhere.
// boba/data.js comes first: it holds every picture and color there is.
(() => {
"use strict";

const FORMATS = [2, 3], LONGEST = 3000;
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
  const format = r.get(4);
  if (!FORMATS.includes(format)) throw new Error("newer");
  const more = format > 2;       // since format 3: no straw yet, closed lids, the logo, powder, and a top that went around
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
