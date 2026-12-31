// ===== Patternflow pattern =====
// Title:   Conical Phase
// Family:  conical-phase
// Idea:    Every LED is a mirror the size of itself, and every mirror leans the
//          same amount. What differs is which way. Each is turned three
//          quarters of a turn and a little more from the one on its left, so no
//          two neighbours show you the same light, and out of single points a
//          cloth comes that nobody wove. Two magnets turn off the edge of the
//          panel. Where their field is strong the lean closes, the mirrors
//          stand up together and the cloth melts into one smooth mirror with a
//          lamp in it. The field also bends which way each one leans, and that
//          is what the threads follow.
//          (The cone every spin of a helimagnet leans on, and the field that
//          closes it, seen as mirrors under two lamps. From memory)
// Author:  patternflow-lab
// Date:    2026-12-31
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: original, pattern round 805, sheet 807
// Round:   807
// ===============================
// @matrix 64x128
// @knobs Field=-1..1, Tube=0..4, Agree=0..1, Far=-1..1
// Buttons: K4 tap sends the two magnets on, each the way it is going
//
// Knob 1: Field. How strong the field is. Down here the mirrors all lean and the whole panel is cloth. On the way up smooth mirror comes in from the edges and eats into it, and up there broad bands of light and dark slide over nearly all of the panel
// Knob 2: Tube. How broad the two lamps are. Down here they are thin tubes, the cloth goes out but for a sprinkle of points and the smooth mirror holds one bright line. On the way up they fill, and up there it is day and all that is left dark is a seam
// Knob 3: Agree. How far the mirrors agree which way to lean. Down here each goes its own way. On the way up they come round to one another, the points gather, and up there the cloth has run together into broad folds with a trace of the weave left in them
// Knob 4: Far. How far off the lamps are, and so how many times over the mirrors show them. Down here there is one, larger than the panel, and the cloth is a grain in its light. On the way up they go off and shrink, and up there they stand close together and stripe everything
//
const W = 64, H = 128;
const { max, min } = Math;
const clip = (v, a, b) => (v < a ? a : v > b ? b : v);
const mag = (v) => (v < 0 ? -v : v);
const div = (a, b) => Math.trunc(a / b);
const wide = (a, b, k) => Math.floor((a * b) / 2 ** k); // a product too large for 32 bits, and down again
const mix = (h, v) => { h = Math.imul(h ^ v, 2654435761), h ^= h >>> 15, h = Math.imul(h, 1274126177); return (h ^ (h >>> 13)) >>> 0; };
const LOW = [-1, 0, 0, -1], TOP = [1, 4, 1, 1]; // where the four knobs end
const GLIDE = 41; // the picture goes from one step of a knob to the next. It sets off in the frame the knob moves and nine tenths of the way take a tenth of a second, 1024 to a second
const STEP = 8; // 1024 to a second
const NEXT = [3242174893, 2447445414]; // how much further round every mirror leans than the one on its left and the one above it, 4294967296 to a turn
const WALK = 7400000; // how much further round they all go in a step
const SWEEP = 4194304; // and how much further round again the field takes them, once round where it is as strong as closes the cones
const LEAN = 27648; // how far a mirror leans where there is no field, 65536 from one lamp to the next of its kind
const TILT = [6920602, 235930, 1376]; // how far the field leans the whole sheet, in the middle, by an LED, and by an LED times an LED
const HOLD = [2950, 2050, 2560]; // how strong the field is in the middle, 4096 to what closes the cones, and how much K1 takes away and adds
const PULL = [26214, 275]; // how much stronger it is by an LED and by an LED times an LED, 4194304 to what closes the cones
const NEAR = 2662; // K4 has the lamps nearer or further off by as much as this, 4096 to where they open
const AIM = 32768; // what stays where it is when they do. It is off to one side, so that everything slides
const AGREE = 58; // how nearly all the mirrors lean one way with K3 up, 64 to every one
const DRIVE = [18931, -1262], TIE = [8300, 6310], DRAG = 253; // what turns the two magnets, how hard they turn each other, and how much of it is lost, 65536 to all
const FLICK = [22649242, 72]; // how quickly a tap would turn the two on if it came at once, 4294967296 to a turn in a step, and how much of the push goes into it in a step and of the turning is lost, 1024 to all
// the two lamps, 65536 from one to the next of its kind: where each hangs, how broad it is and how far its light falls off with K2 down, in the middle and up
const LAMP = [[18022, 0, 3300, 2458, 12288, 12288, 4915], [-13517, 0, 2300, 1229, 8602, 9830, 4915]];
const INK = [[[0, 4, 4, 7], [90, 88, 80, 71], [170, 200, 187, 167], [256, 255, 250, 238]], [[0, 4, 4, 7], [90, 15, 25, 64], [200, 40, 66, 170], [256, 40, 66, 170]]];

export function setup(params) {
  const s = params.st = {
    k: new Int32Array(4), on: 0, seed: Math.floor(Math.random() * 4294967296) >>> 0, part: 0, left: 0, rest: 999,
    a: new Int32Array(2), v: new Int32Array(2), push: 0, spin: 0, off: 0, walk: 0,
    side: new Int32Array(1024), cos: new Int16Array(1024), lean: new Int16Array(1025), tone: new Uint32Array(2048),
  };
  for (let i = 0; i < 1024; i++) s.cos[i] = sine(i * 64 + 16384);
  for (let i = 0; i <= 1024; i++) s.lean[i] = root(268435456 - i * i * 256);
  for (let i = 0; i < 2; i++) s.a[i] = deal(s, 65536) * 65536;
  for (let i = 1500 + deal(s, 1000); i > 0; i--) step(s);
}

const deal = (s, n) => { s.seed = mix(s.seed, 5); return Math.floor((((s.seed >>> 8) & 65535) * n) / 65536); };
function root(v) { let r = 0; for (let b = 32768; b; b >>= 1) if ((r + b) * (r + b) <= v) r += b; return r; }
function sine(t) { // 65536 to a turn, 16384 to one
  let x = t & 16383;
  if (t & 16384) x = 16384 - x;
  const q = (x * x) >> 14, r = (x * (25733 - ((q * (10538 - ((q * 1189) >> 14))) >> 14))) >> 14;
  return t & 32768 ? -r : r;
}

function tune(s) { // the light of the two lamps, by how far a mirror leans
  const q = s.k[1] >> 5, i = q < 4096 ? 1 : 3, h = q < 4096 ? q : q - 4096, t = (h * (12288 - h)) >> 13; // most at first
  const [one, two] = LAMP.map((l) => [l[0], l[i] + (((l[i + 2] - l[i]) * t) >> 12), l[i + 1] + (((l[i + 3] - l[i + 1]) * t) >> 12)]);
  for (let n = 0; n < 2048; n++) {
    let best = 0, ink = INK[0];
    for (const [at, core, soft] of [one, two]) {
      const d = mag(((n * 32 - at) << 16) >> 16), v = clip(256 - div((d - core) * 256, soft), 0, 256);
      if (v > best) best = v, ink = at === one[0] ? INK[0] : INK[1];
    }
    let j = 0;
    while (j < 2 && best > ink[j + 1][0]) j++;
    const c = ink[j], e = ink[j + 1];
    let all = 0;
    for (let z = 1; z < 4; z++) all |= (c[z] + div((e[z] - c[z]) * (best - c[0]), e[0] - c[0])) << (8 * z - 8);
    s.tone[n] = all;
  }
}

function step(s) { // two magnets that turn in each other's field, one of them driven
  const { a, v } = s, p = sine(((a[0] + a[1]) >> 16) & 65535), m = sine(((a[0] - a[1]) >> 16) & 65535);
  v[0] += DRIVE[0] - ((TIE[0] * p) >> 14) - ((TIE[1] * m) >> 14) - wide(v[0], DRAG, 16);
  v[1] += DRIVE[1] - ((TIE[0] * p) >> 14) + ((TIE[1] * m) >> 14) - wide(v[1], DRAG, 16);
  a[0] = (a[0] + v[0]) | 0, a[1] = (a[1] + v[1]) | 0, s.off = (s.off + s.spin) | 0;
  const push = wide(s.push, FLICK[1], 10);
  s.push -= push, s.spin += push - wide(s.spin, FLICK[1], 10), s.walk = (s.walk + WALK) | 0;
}

export function update(dt, input, params) {
  const s = params.st, v = (input && input.knobValues) || [];
  s.part += clip(Math.floor(dt * 1000000 + 0.5), 0, 100000) * 16;
  const t = div(s.part, 15625);
  s.part -= t * 15625, s.rest = min(999, s.rest + t);
  let moved = !s.on, aside = !s.on;
  for (let i = 0; i < 4; i++) {
    const to = Math.floor(clip(v[i] ?? [0, 2, 0, 0.06][i], LOW[i], TOP[i]) * 65536 + 0.5), d = to - s.k[i];
    if (d) s.k[i] = !s.on || mag(d) < 128 ? to : s.k[i] + div(d * t, t + GLIDE), moved = moved || i === 1, aside = aside || i === 2;
  }
  s.on = 1;
  if (moved) tune(s);
  if (aside) for (let i = 0, k = wide(s.k[2], 114688 - ((3 * s.k[2]) >> 2), 16); i < 1024; i++) s.side[i] = Math.imul(1023 - i, k * AGREE); // every mirror goes on round, all the same way, to where they agree
  if (input && input.btnPressed && input.btnPressed[3] && s.rest > 350) { // both the way they are going, and less far the thinner the lamps are and the more of them there are
    const less = min(3440 + (s.k[1] >> 6), 4096, div(16777216, 4096 + (((s.k[3] >> 4) * NEAR) >> 12))), far = wide(FLICK[0], (((less * less) >> 12) * less) >> 12, 12);
    s.rest = 0, s.push = s.v[1] < 0 ? -far : far;
  }
  for (s.left += t; s.left >= STEP; s.left -= STEP) step(s);
}

export function draw(display, params) {
  const s = params.st, { cos, lean, tone } = s, by = 4096 + (((s.k[3] >> 4) * NEAR) >> 12); // how far off the lamps are, 4096 to where they open
  const [ta, tb] = [-1, 1].map((w, i) => ((s.a[i] + w * s.off + (((s.v[i] + w * s.spin) * s.left) >> 3)) >> 16) & 65535), go = (s.walk + ((WALK * s.left) >> 3)) | 0;
  const ca = sine((ta + 16384) & 65535), sa = sine(ta), cb = sine((tb + 16384) & 65535), sb = sine(tb);
  const [f0, f1, f2] = TILT.map((v) => wide(v, by, 12)), amp = wide(LEAN, by, 12), aim = AIM - ((AIM * by) >> 12);
  const fx = wide(f1, ca, 14), fy = wide(f1, sa, 14), fd = wide(f2, cb, 14), fm = wide(f2, sb, 13);
  const hold = (HOLD[0] + ((HOLD[s.k[0] < 0 ? 1 : 2] * (s.k[0] >> 4)) >> 12)) * 1024, hx = wide(PULL[0], cb, 14), hy = wide(PULL[0], sb, 14), hd = wide(PULL[1], ca, 14), hm = wide(PULL[1], sa, 13);
  const [stepX, stepY] = NEXT, { side } = s;
  const mid = wide(f0, cb, 14), walk = (go - Math.imul(hold >> 12, SWEEP)) | 0;
  for (let y = 0; y < H; y++) {
    const q = 2 * y - 127;
    // across a row both are a square and no more, in half LEDs from the middle
    const a0 = mid - fy * q - fd * q * q, a1 = fx + fm * q, b0 = hold + hy * q - hd * q * q, b1 = hx + hm * q;
    let turn = (Math.imul(stepY, y - 64) + Math.imul(stepX, -32)) | 0;
    for (let x = 0, p = -63; x < W; x++, p += 2, turn = (turn + stepX) | 0) {
      const h = (b0 + p * (b1 + p * hd)) >> 12;
      let at = ((a0 + p * (a1 + p * fd)) >> 10) + aim;
      if (h < 1024) at += (((lean[h < 0 ? 0 : h] * cos[(turn + side[turn >>> 22] + walk + h * SWEEP) >>> 22]) >> 14) * amp) >> 14;
      const c = tone[(at & 65535) >> 5];
      display.setPixel(x, y, c & 255, (c >> 8) & 255, c >> 16);
    }
  }
}
