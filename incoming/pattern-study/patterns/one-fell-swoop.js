// ===== Patternflow pattern =====
// Title:   One Fell Swoop
// Family:  onefellswoop
// Idea:    Thick wet paint and one blade as wide as the panel. Blobs of five colours are squeezed out in a row, and the blade comes down on them and drags the lot from one end of the panel to the other in a single stroke, round an S one time and a long bend the next. Every colour stays in its own lane as a fat ridge of paint, and picks up another where the blade runs over a blob left lying in its way. The next row is out before the light has stopped moving on the last one, and the next stroke goes straight over the top. After every third stroke the blade comes back with one colour on it and wipes the canvas for the next, and all that is left of the old picture is its ridges under the new paint
// Author:  patternflow-lab
// Date:    2026-12-27
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: original, pattern round 744; paint dragged with a blade the width of the canvas is how Gerhard Richter made his abstract pictures from 1980 on
// Round:   744
// ===============================
// @matrix 64x128
// @knobs Swing=-1..1, Blobs=0..4, Load=-1..1, Paint=0..1
// Buttons: K1 tap makes the next stroke now, and hurries one that is under way
//
// Knob 1: how the blade swings, from straight down the panel, through an open S, to an S with its ends curled right round
// Knob 2: how many blobs go under the blade, from two, which leave two broad lanes, to ten
// Knob 3: how much paint is in a blob, from so little that the lanes run thin and what is under them shows, to so much that the blade leaves deep grooves in it
// Knob 4: the paint, five colours to a set
//
// A stroke is two arcs joined in the middle. In an S the blade turns about a point on
// its left and then about one on its right, and in a bend it is the same point twice.
// Every LED knows how far round the arc it is and how far along the blade, so when
// the edge gets to it, it takes what that bit of the blade is carrying. The blade
// keeps a tally of paint for every half LED of its length: blobs add to it, what it
// leaves behind comes off it, and a little creeps to either side. It is notched where two
// lanes meet, so each one stands up from the next.
//
// The canvas does not hold colours. It holds how much of each of the five paints is
// on an LED, four of them in the four bytes of a word and the fifth as what is
// missing from 255, so knob 4 repaints a picture that is already there. The other three
// show in a stroke, so turning one of them makes the blade do the last stroke over, same
// blobs, same way round, with the knob where it is now.
//
// Everything is integers, so the device copy next to this file lands on the same LED.

const W = 64, H = 128, N = W * H, TICK = 16667, Q = 16384, BINS = 176, MID = 88, LINES = 16, MANY = 14, SPAN = 62, WIPE = 30, WAIT = 28; // a tick is in microseconds, 60 a second; a quarter turn, which is also 1 in the tables; half LEDs along the blade, and its middle; the most steps the blade takes in a tick; blobs; and how many ticks a stroke takes, and the one that clears the canvas, and the row of blobs before a stroke
const LANES = [2, 3, 5, 7, 10];
const PAINTS = 5, SETS = 5, PAINT = [
  0xfff6e0, 0x1fb4ff, 0xff5a4a, 0xffd23a, 0x2430e0,
  0xffe9c8, 0xff4a2a, 0x18a8ff, 0xff9ad0, 0xffc81e,
  0xc3a6ff, 0xd8f23c, 0xff2e88, 0xffffff, 0x005e6a,
  0xffe2b8, 0xff2e4a, 0xff8a1e, 0x8a1e9c, 0x18c8a8,
  0x0c0a2a, 0xff2d6a, 0x19e0d0, 0xf6f24a, 0x6a3cff,
];
const LOW = [-256, 0, -256, 0], HIGH = [256, 1024, 256, 256];
const clip = (v, a, b) => (v < a ? a : v > b ? b : v);
const div = (a, b) => Math.trunc(a / b);
const ints = (n) => new Int32Array(n);
const root = (n) => (n <= 0 ? 0 : Math.floor(Math.sqrt(n)));
const bend = () => ({ px: 0, py: 0, r: 0, way: 1, flip: 1, start: 0, end: 0 });
const newState = () => {
  const s = { acc: 0, first: 1, tapped: 0, seed: 1, deal: 1, k: ints(4), want: ints(4), made: ints(4),
    col: new Uint32Array(N), hgt: new Int16Array(N), U: new Int16Array(N), V: new Uint16Array(N), // the canvas: the paints, how thick they lie; and where the stroke crosses each LED
    nick: ints(BINS), rib: ints(BINS), amt: ints(BINS), hue: new Uint32Array(BINS), skip: ints(BINS), lc: new Uint32Array(BINS * LINES), ld: ints(BINS * LINES),
    blob: Array.from({ length: MANY }, () => ({ n: 0, x: 0, y: 0, u: 0, v: 0, r: 0, w: 0, c: 0, at: 0 })), many: 0, order: ints(PAINTS),
    arcs: [bend(), bend()], box: ints(4), now: 0, half: 0, front: 0, full: 0, rough: 0, phase: 0, t: 0, count: 0, sway: 0, ground: 0, clear: 0, span: SPAN, wait: WAIT, r: 0, a: 0,
    sin: ints(1026), arc: ints(258), hyp: ints(258), pal: ints(PAINTS) };
  for (let i = 0; i <= 256; i++) { const x = i << 6, y = (x * x) >> 14, v = (x * (25736 - ((y * (10584 - ((y * (1306 - ((y * 77) >> 14))) >> 14))) >> 14))) >> 14; s.sin[i] = s.sin[512 - i] = v, s.sin[512 + i] = s.sin[1024 - i] = -v; }
  s.sin[1024] = 0, s.sin[1025] = s.sin[1];
  for (let i = 0; i <= 257; i++) s.arc[i] = (i * (8192 + (((256 - i) * 2847) >> 8))) >> 8, s.hyp[i] = root((65536 + i * i) * 4096);
  return s;
};
const sine = (s, a) => { const i = (a >> 6) & 1023, t = s.sin; return t[i] + (((t[i + 1] - t[i]) * (a & 63)) >> 6); };
const cosine = (s, a) => sine(s, a + Q);
function polar(s, x, y) { // how far off and which way round, 65536 to a turn
  const ax = x < 0 ? -x : x, ay = y < 0 ? -y : y, big = ax > ay ? ax : ay, small = ax > ay ? ay : ax;
  if (!big) { s.r = s.a = 0; return; }
  const q = div(small * 4096, big), i = q >> 4, f = q & 15, { arc, hyp } = s;
  s.r = (big * (hyp[i] + (((hyp[i + 1] - hyp[i]) * f) >> 4))) >> 14;
  let a = arc[i] + (((arc[i + 1] - arc[i]) * f) >> 4);
  if (ay > ax) a = Q - a;
  if (x < 0) a = 32768 - a;
  s.a = (y < 0 ? -a : a) & 65535;
}
const rnd = (s, n) => { s.seed = (Math.imul(s.seed, 1664525) + 1013904223) >>> 0; return (s.seed >>> 8) % n; };
const mix = (a, b, f) => { // f of 256 of the way from a to b, all four bytes
  const g = 256 - f;
  return ((((a & 0xff00ff) * g + (b & 0xff00ff) * f) >>> 8 & 0xff00ff) | (((a >>> 8 & 0xff00ff) * g + (b >>> 8 & 0xff00ff) * f) & 0xff00ff00)) >>> 0;
};
const pure = (c) => (c ? (255 << ((c - 1) * 8)) >>> 0 : 0); // nothing but paint c
const atX = (s, A, a, r) => A.px + ((cosine(s, a) * (r >> 3)) >> 11), atY = (s, A, a, r) => A.py + ((sine(s, a) * (r >> 3)) >> 11);
function around(s, a, wide, off) { // the box of LEDs this far off the blade, when it is at this angle
  const A = s.arcs[s.now], r0 = Math.max(0, A.r - wide), r1 = A.r + wide, t = A.start + A.way * a, x0 = atX(s, A, t, r0), x1 = atX(s, A, t, r1), y0 = atY(s, A, t, r0), y1 = atY(s, A, t, r1);
  s.box[0] = Math.max(0, (Math.min(x0, x1) - off) >> 6), s.box[1] = Math.min(W - 1, (Math.max(x0, x1) + off) >> 6);
  s.box[2] = Math.max(0, (Math.min(y0, y1) - off) >> 6), s.box[3] = Math.min(H - 1, (Math.max(y0, y1) + off) >> 6);
}
function chart(s, n) { // where arc n crosses each LED: how far along the blade, and how far round
  const { U, V } = s, { px, py, r, way, flip, start } = s.arcs[n];
  s.now = n, s.front = 0;
  for (let y = 0, i = 0; y < H; y++) for (let x = 0; x < W; x++, i++) polar(s, x * 64 + 32 - px, y * 64 + 32 - py), U[i] = (s.r - r) * flip, V[i] = ((s.a - start) * way) & 65535;
}
function reach(s, A, a, way, over, most) { // how far round the middle of the blade gets before it is this far off the panel
  const step = Math.max(8, div(2670080, A.r));
  let t = 0;
  for (; t < most; t += step) { const x = atX(s, A, a + way * t, A.r), y = atY(s, A, a + way * t, A.r); if (x < -over || x > W * 64 + over || y < -over || y > H * 64 + over) break; }
  return Math.min(t, most);
}
function squeeze(s, n, u, v, w, size, c, at) { // a blob for the blade to run into, which picks it up no wider than w, so the lanes stay apart
  const b = s.blob[s.many++], A = s.arcs[n], a = A.start + A.way * v, q = A.r + u * A.flip;
  b.n = n, b.u = u, b.v = v, b.r = (w * size) >> 8, b.w = Math.min(w, b.r), b.c = c, b.at = at, b.x = atX(s, A, a, q), b.y = atY(s, A, a, q);
}
function plan(s, clear, same) { // the next stroke, or the one that clears the canvas for it; or the same one again, for a knob that has turned
  if (!same) s.deal = (s.deal + 2654435769) >>> 0;
  s.seed = Math.imul(s.deal ^ (s.deal >>> 15), 741103597) >>> 0;
  const { k, order, nick, amt, hue } = s, [A, B] = s.arcs, tight = clear ? 0 : k[0] + 256, loose = 256 - tight, curl = Math.max(0, -loose);
  s.made.set(k), s.many = 0, s.phase = 0, s.t = 0, s.wait = s.clear ? 7 : WAIT, s.clear = clear, s.span = clear ? WIPE : SPAN;
  s.half = clear ? 2816 : 2112 - curl * 3;
  const snake = !clear && s.count & 1, turn = rnd(s, 2) ? 1 : -1, down = rnd(s, 2) * 32768 + Q;
  let r = loose > 0 ? 2560 + div(loose * loose * 334, 1024) : 2560 - curl * 4, dir = down;
  if (snake) dir += turn * (1000 + rnd(s, 3000) + (loose > 0 ? tight * 14 : 3584 + curl * 30));
  else if (!clear) dir += rnd(s, 9000) - 4500, r += loose > 0 ? r >> 1 : (r * (256 - curl)) >> 9;
  const side = (dir - turn * Q) & 65535, over = snake ? (side + 32768) & 65535 : side; // which way the blade is from the point it turns about
  const jx = 2048 + (clear ? 0 : snake ? (rnd(s, 13) - 6) * 64 : (cosine(s, side) * 9) >> 8), jy = 4096 + (clear ? 0 : (rnd(s, 25) - 12) * 64), most = 26000 + curl * (snake ? 90 : 20);
  A.r = B.r = r, A.way = turn, B.way = snake ? -turn : turn, A.flip = 1, B.flip = snake ? -1 : 1;
  A.px = jx - ((cosine(s, side) * (r >> 3)) >> 11), A.py = jy - ((sine(s, side) * (r >> 3)) >> 11);
  B.px = jx - ((cosine(s, over) * (r >> 3)) >> 11), B.py = jy - ((sine(s, over) * (r >> 3)) >> 11);
  A.end = reach(s, A, side, -turn, clear ? 320 : -448, most), A.start = (side - turn * A.end) & 65535;
  B.end = reach(s, B, over, B.way, 896, most), B.start = over;
  if (clear) A.end += B.end, B.end = 0; // all in one
  s.full = A.end + B.end, s.rough = clear ? 36 : 100 + ((k[2] * (k[2] < 0 ? 70 : 150)) >> 8);
  for (let i = 0, a = 128, b = rnd(s, 256), at = 0, n = 6; i < BINS; i++) { // the edge of the blade is not quite straight
    if (at === n) a = b, b = rnd(s, 256), n = 4 + rnd(s, 6), at = 0;
    const t = div(at++ * 256, n);
    nick[i] = a + (((b - a) * ((t * t * (768 - 2 * t)) >> 16)) >> 8), amt[i] = hue[i] = 0;
  }
  for (let i = 0, c = 0; i < PAINTS; i++) if (i !== s.ground) order[c++] = i;
  for (let i = PAINTS - 2; i > 0; i--) { const j = rnd(s, i + 1), t = order[i]; order[i] = order[j], order[j] = t; }
  if (clear) amt.fill(60000), s.ground = order[0], hue.fill(pure(s.ground)); // it comes loaded with one colour
  chart(s, 0);
  const n = clear ? 1 : LANES[(k[1] + 128) >> 8], gap = div(s.half * 2, n);
  for (let i = 0; i < BINS; i++) { // and it is notched, so each lane stands up from its neighbours
    const u = (i - MID) * 32 + 16 + s.half, t = u < 0 || u >= gap * n ? 256 : div(Math.abs((u % gap) * 2 - gap) * 256, gap), q = (t * t) >> 8;
    s.rib[i] = 40 + ((nick[i] * s.rough) >> 8) + (clear ? 0 : ((256 - ((q * q) >> 8)) * (90 + (k[2] >> 3))) >> 8);
  }
  if (clear) { swoop(s); return; }
  const size = 256 + ((k[2] * (k[2] < 0 ? 100 : 120)) >> 8);
  for (let i = 0; i < n; i++) { const u = (gap >> 1) - s.half + gap * i, v = div((384 + rnd(s, 400)) * 10430, Math.max(r + u, 600)); squeeze(s, 0, u, v, clip((gap * 5) >> 3, 160, 704), size, order[i & 3], 1 + div(i * Math.max(0, s.wait - 14), n)); }
  for (let i = 0, e = rnd(s, n); i < 2; i++, e = (e + (n >> 1)) % n) { const v = (B.end >> 3) + rnd(s, Math.max(1, B.end >> 1)); squeeze(s, 1, (gap >> 1) - s.half + gap * e, v, clip((gap * 5) >> 3, 200, 576), size, order[(e + 2) & 3], Math.max(1, s.wait - 12 + i * 4)); }
}
function edge(s, at, l, len) { // the blade is at this angle: what it picks up, and what it leaves on line l
  const { amt, hue, nick, skip, lc, ld, now } = s, A = s.arcs[now], pour = 256 + (s.k[2] < 0 ? (s.k[2] * 150) >> 8 : s.k[2]), o = l * BINS, runs = 256 - (Math.max(0, s.k[2]) >> 1);
  for (let j = 0; j < s.many; j++) {
    const b = s.blob[j], e = div((at - b.v) * ((A.r + b.u * A.flip) >> 6), 163);
    if (b.n !== now || e >= b.r || e <= -b.r) continue;
    const far = b.r * b.r - e * e, h = Math.min(b.w, root(far)), to = Math.min(BINS - 1, MID + ((b.u + h) >> 5));
    for (let i = Math.max(0, MID + ((b.u - h) >> 5)); i <= to; i++) {
      const c = (i - MID) * 32 + 16 - b.u, p = (root(far - c * c) * pour * len) >> 11;
      if (p > 0) hue[i] = mix(hue[i], pure(b.c), Math.min(256, div(p * (b.n ? 1400 : 512), amt[i] + p))), amt[i] += p;
    }
  }
  const out = s.half >> 5;
  for (let i = 0, a0 = 0, h0 = 0; i < BINS; i++) {
    const a = amt[i], h = hue[i], a1 = i < BINS - 1 ? amt[i + 1] : 0, creep = (a0 + a1) >> 5;
    if (creep) hue[i] = mix(h, a0 > a1 ? h0 : hue[i + 1], Math.min(200, div(creep * runs, a + creep + 1)));
    a0 = a, h0 = h, amt[i] = a - (a >> 4) + creep;
    if (i < MID - out || i > MID + out) { ld[o + i] = 0; continue; }
    skip[i] += ((rnd(s, 256) - skip[i]) * 40) >> 8;
    const give = Math.min(50 + (nick[i] >> 2), amt[i] >> 4);
    amt[i] -= Math.min(amt[i], (give * len) >> 6), lc[o + i] = hue[i], ld[o + i] = (clip(give * 6 - (skip[i] - 60) * 2, 0, 256) * give) >> 8;
  }
}
function drag(s, to) { // the blade goes on to this angle, and leaves a film behind it
  const from = s.front, { U, V, col, hgt, lc, ld, rib, half } = s, press = s.clear ? 11 : 8, outer = (s.arcs[s.now].r + half) >> 6, go = to - from, back = div(667520, s.arcs[s.now].r); // and an LED behind where the arc starts
  if (go <= 0) return;
  const n = clip(div(go * outer, 10430) + 1, 1, LINES), step = div(go, n) + 1, len = Math.max(1, div(step * outer, 163)); // len is a line in 64ths of an LED
  for (let l = 0; l < n; l++) edge(s, from + l * step, l, len);
  around(s, from + (go >> 1), half + 128, div((go + back * 2) * outer, 326) + 192);
  for (let y = s.box[2]; y <= s.box[3]; y++) for (let x = s.box[0], i = y * W + x; x <= s.box[1]; x++, i++) {
    let v = V[i] - from;
    if (!from && v > 65536 - back) v = 0;
    if (v < 0 || v >= go) continue;
    const u = U[i] + MID * 32, b = u >> 5, f = (u & 31) << 3;
    if (b < 0 || b >= BINS - 1) continue;
    const o = div(v, step) * BINS + b, d0 = ld[o], d1 = ld[o + 1], d = (d0 * (256 - f) + d1 * f) >> 8, cover = Math.min(256, d * 9);
    if (!d) continue;
    col[i] = mix(col[i], d0 ? (d1 ? mix(lc[o], lc[o + 1], f) : lc[o]) : lc[o + 1], cover);
    const h = rib[b] + (d >> 1) + (half - Math.abs(U[i]) < 128 && !s.clear ? 60 : 0);
    hgt[i] += ((h - hgt[i]) * cover) >> press;
  }
  s.front = to;
}
function daub(s, b, r) { // a blob on the canvas, a little out of round
  const { col, hgt } = s, o = r + (r >> 2), x0 = Math.max(0, (b.x - o) >> 6), x1 = Math.min(W - 1, (b.x + o) >> 6), y0 = Math.max(0, (b.y - o) >> 6), y1 = Math.min(H - 1, (b.y + o) >> 6), c = pure(b.c);
  for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
    polar(s, x * 64 + 32 - b.x, y * 64 + 32 - b.y);
    const e = r + (((sine(s, s.a * 3 + b.u * 90) + sine(s, s.a * 2 + b.v * 50)) * r) >> 18), a = clip((e - s.r + 32) << 2, 0, 256), i = y * W + x;
    if (!a) continue;
    const z = Math.max(0, div(s.r * 256, e) - 128), lift = 256 - ((z * z) >> 6);
    col[i] = mix(col[i], c, a), hgt[i] += ((70 + ((Math.max(0, lift) * Math.min(r, 420)) >> 9) - hgt[i]) * a) >> 8;
  }
}
function swoop(s) { // all of it out at once, and go
  for (let j = 0; j < s.many; j++) daub(s, s.blob[j], s.blob[j].r);
  s.phase = 1, s.t = 0;
}
function stroke(s) { // slow, fast, slow; and to clear, faster and faster
  const x = div(++s.t * 1024, s.span), to = div(s.full * (s.clear ? (x * (x + 1024)) >> 11 : (((x * x) >> 10) * (3072 - 2 * x)) >> 10), 1024), cut = s.arcs[0].end;
  if (!s.now) { drag(s, Math.min(to, cut)); if (to > cut) chart(s, 1); }
  if (s.now) drag(s, to - cut);
  if (s.t >= s.span) s.phase = 2, s.t = 0;
}
function next(s, now) { // three strokes, and then a clean canvas
  if (!now && !s.clear && s.count % 3 === 0) { plan(s, 1); return; }
  s.count++, plan(s, 0);
}
function step(s) {
  const { k, made, many } = s;
  for (let i = 0; i < 4; i++) { const d = s.want[i] - k[i]; k[i] += d >> 3 || (d > 0 ? 1 : 0); }
  s.sway = (s.sway + 300) & 65535;
  if (s.phase === 1) { for (let i = s.tapped ? 3 : 1; i && s.phase === 1; i--) stroke(s); return; }
  const turned = Math.abs(k[0] - made[0]) > 30 || Math.abs(k[1] - made[1]) > 130 || Math.abs(k[2] - made[2]) > 30;
  if (s.tapped || (turned && s.clear)) { s.tapped = 0, next(s, 1), swoop(s); return; }
  if (turned) { plan(s, 0, 1), swoop(s); return; } // so show what the knob does
  s.t++;
  if (s.phase) { if (s.clear || s.t > 3) next(s, 0); return; }
  for (let j = 0; j < many; j++) { const b = s.blob[j], e = s.t - b.at; if (e === 0 || e === 2 || e === 4) daub(s, b, (b.r * (5 + (e * 3 >> 2))) >> 3); }
  if (s.t > s.wait) s.phase = 1, s.t = 0;
}
export function setup(params) { params.st = newState(); }
export function update(dt, input, params) {
  if (!params.st) setup(params);
  const s = params.st, kv = (input && input.knobValues) || [0, 2, 0, 0];
  for (let i = 0; i < 4; i++) s.want[i] = clip(Math.floor(kv[i] * 256 + 0.5), LOW[i], HIGH[i]);
  if (s.first) { // it opens on a clean canvas, with a stroke already under way
    s.first = 0, s.seed = s.deal = Math.floor(Math.random() * 4294967296) >>> 0, s.k.set(s.want), s.hgt.fill(60);
    s.ground = rnd(s, PAINTS), plan(s, 1);
    while (s.phase === 1) stroke(s);
    s.count = 1, plan(s, 0), swoop(s);
    for (let i = 0; i < 14; i++) stroke(s);
  }
  if (input && input.btnPressed && input.btnPressed[0]) s.tapped = 1;
  s.acc += clip(Math.floor(dt * 1000000 + 0.5), 0, 100000);
  while (s.acc >= TICK) s.acc -= TICK, step(s);
}
function tint(s, c) { // what a mixture of the paints looks like
  const { pal } = s, w1 = c & 255, w2 = (c >>> 8) & 255, w3 = (c >>> 16) & 255, w4 = c >>> 24, w0 = 256 - w1 - w2 - w3 - w4;
  const rb = ((pal[0] & 0xff00ff) * w0 + (pal[1] & 0xff00ff) * w1 + (pal[2] & 0xff00ff) * w2 + (pal[3] & 0xff00ff) * w3 + (pal[4] & 0xff00ff) * w4) >>> 8;
  const g = (pal[0] & 0xff00) * w0 + (pal[1] & 0xff00) * w1 + (pal[2] & 0xff00) * w2 + (pal[3] & 0xff00) * w3 + (pal[4] & 0xff00) * w4;
  return (rb & 0xff00ff) | ((g >>> 8) & 0xff00);
}
export function draw(display, params) {
  const s = params.st, { col, hgt, U, V, pal, hue, amt, half, front } = s, at = s.k[3] * (SETS - 1), set = Math.min(SETS - 2, at >> 8), f = clip((at - set * 256 - 64) * 2, 0, 256);
  for (let i = 0; i < PAINTS; i++) pal[i] = mix(PAINT[set * PAINTS + i], PAINT[(set + 1) * PAINTS + i], f);
  const la = 8192 + ((sine(s, s.sway) * 7000) >> 14), deep = 320 + ((s.k[2] * 110) >> 8), lx = (cosine(s, la) * deep) >> 14, ly = (sine(s, la) * deep) >> 14; // the light is up on the left, and wanders
  const blade = s.phase < 2, going = s.phase === 1, { r: ar, flip } = s.arcs[s.now];
  let was = 1, base = 0; // no mixture is 1
  around(s, front, half + 192, 720);
  const [x0, x1, y0, y1] = s.box;
  for (let y = 0, i = 0; y < H; y++) for (let x = 0; x < W; x++, i++) {
    const c = col[i], lean = (hgt[x < W - 1 ? i + 1 : i] - hgt[x ? i - 1 : i]) * lx + (hgt[y < H - 1 ? i + W : i] - hgt[y ? i - W : i]) * ly, sh = clip(lean >> 8, -120, 120);
    if (c !== was) was = c, base = tint(s, c);
    let paint = base, much = 236 + sh, shine = sh > 44 ? ((sh - 44) * 3) >> 1 : 0, bar = 0, on = 0;
    if (blade && x >= x0 && x <= x1 && y >= y0 && y <= y1) {
      const u = U[i];
      if (u > -half - 160 && u < half + 160) {
        const d = (((V[i] - front + 32768) & 65535) - 32768) * ((ar + u * flip) >> 6); // 163 to a 64th of an LED
        if (d > -84760 && d < 101060) {
          const e = div(d, 163);
          if (e > 28) { // the paint it is pushing
            const q = clip((u >> 5) + MID, 0, BINS - 1), fat = Math.min(amt[q] >> 4, 300 + s.k[2]), z = e - 60;
            if (going && z < fat) paint = tint(s, hue[q]), much = 270 - (z < fat >> 1 ? 0 : div((z - (fat >> 1)) * 200, fat)), shine = 0;
          } else if (e < -238) much = (much * (110 + div(Math.max(0, -270 - e) * 146, 250))) >> 8; // its shadow
          on = Math.min(clip((92 - e) * 4, 0, 256), clip((e + 302) * 4, 0, 256));
          if (on) bar = e > -108 ? mix(0x101018, 0xfcfcff, clip((22 - e) * 4, 0, 256)) : mix(mix(0xfcfcff, 0xb4b8c8, clip((-108 - e) * 4, 0, 256)), 0x282838, clip((-178 - e) * 4, 0, 256)); // the blade
        }
      }
    }
    let r = clip((((paint >>> 16) * much) >> 8) + shine, 0, 255), g = clip(((((paint >>> 8) & 255) * much) >> 8) + shine, 0, 255), b = clip((((paint & 255) * much) >> 8) + shine, 0, 255);
    if (on) r += (((bar >>> 16) - r) * on) >> 8, g += ((((bar >>> 8) & 255) - g) * on) >> 8, b += (((bar & 255) - b) * on) >> 8;
    display.setPixel(x, y, r, g, b);
  }
}
