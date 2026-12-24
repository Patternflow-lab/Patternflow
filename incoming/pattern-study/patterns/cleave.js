// ===== Patternflow pattern =====
// Title:   Cleave
// Family:  light
// Idea:    A clear solid with flat faces turns over in the dark. It cannot be seen, only what it catches: every face, near or far, is a mirror, and where one happens to hold a lamp it lights up as a pane of ivory, sea green or violet with a hard edge and a soft fall of light across it. Panes slide over one another, add up, and go out.
// Author:  patternflow-lab
// Date:    2026-12-24
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: original, pattern round 693; a convex solid as an intersection of half-spaces, each face clipped by all the others, and a lamp seen in a flat mirror as a soft disc at its mirror image, so a pane is a window on to a glow standing behind it
// Round:   693
// ===============================
// @matrix 64x128
// @knobs Part=-1..1, Cuts=0..4, Draw=-1..1, Spill=-1..1
//
// Knob 1: Part. Whole at 0. Toward 1 it is split across and the halves are drawn apart and tipped away from each other; toward -1 they are slid along the split instead.
// Knob 2: Cuts. How many times it has been cut: six broad faces at 0, ten at 2, sixteen small ones at 4. A new face comes in from outside.
// Knob 3: Draw. How far it is drawn out: as wide as it is tall at -1, a long splinter at 1.
// Knob 4: Spill. How wide each lamp throws: a small round glow inside the panes at -1, light from edge to edge at 1.
// Buttons: K1 tap cleaves it. It springs in two along a new split, the halves hang apart with their fresh faces lit, and in a few seconds they close and the split is gone.

const W = 64, H = 128;
const FACES = 16, LAMPS = 3, SUB = 8; // SUB lines to an LED for the edges
const TICK = 16667; // microseconds, 60 ticks a second
const LN = 448; // steps of the light, 128 to one breadth of a lamp
const KEEP = 500000; // how much light it likes to have, and by how much the lamps are turned up for it
// the way each face looks, Q14, the first four round a solid and each after it where there is most room left
const LOOK = [0, 0, 16384, 15401, 0, -5407, -7700, 13435, -5407, -7700, -13435, -5407, -15241, -928, 5939, -955, 654, -16343, 7728, -12896, 6513, 6286, 14147, 5366, -13919, 32, -8643, 6271, 12007, -9216, 6543, -12669, -8069, 12668, 2368, 10117, -6851, -12231, 8479, -7650, 9779, 10691, 9086, 2069, -13476, 14840, -6508, 2417];
// where the lamps hang, 64ths of an LED, and their light: none, a quarter, all of it
const LAMP = [-2496, 3456, 2880, -832, -3840, 3904, 5568, 1152, 1088];
const LIGHT = [[0x000000, 0x083a30, 0x32be96], [0x000000, 0x5a3a18, 0xffe6be], [0x000000, 0x141450, 0x5a5adc]];
const SPIN = [70, 123, 71, 149, 97]; // seconds to a turn of the clocks it tumbles by

const fl = Math.floor;
const clip = (v, a, b) => (v < a ? a : v > b ? b : v);
const SIN = new Int32Array(1025); // Q14, Bhaskara's rational sine
for (let i = 0; i <= 512; i++) {
  const v = i * (512 - i), q = fl((v * 262144) / (1310720 - 4 * v));
  SIN[i] = q, SIN[i + 512] = -q;
}
const sin16 = (a) => { const i = (a >> 6) & 1023; return SIN[i] + (((SIN[i + 1] - SIN[i]) * (a & 63)) >> 6); };
const cos16 = (a) => sin16(a + 16384);
function root(v) { let r = 0; for (let b = 32768; b; b >>= 1) if ((r + b) * (r + b) <= v) r += b; return r; }
// how a lamp falls off, Q12: e to the minus x to the one and a half, so it is broad on top and ends
const FALL = new Int32Array(LN);
for (let i = 0, v = 1 << 28, at = 0; i < LN; i++) {
  const x = (i * root(i << 15)) >> 11;
  while (at < x) v = fl((v * 65026) / 65536), at++;
  FALL[i] = v >> 16;
}

const rnd32 = () => Math.floor(Math.random() * 4294967296);
const mul = (a, b) => (a * b) >> 14;
// a direction made one long, Q14, and how long it was
function unit(x, y, z) { const l = root(x * x + y * y + z * z) || 1; return [fl((x * 16384) / l), fl((y * 16384) / l), fl((z * 16384) / l), l]; }

export function setup() {}
export function update(dt, input, params) {
  const first = !params.st;
  if (first) {
    const s = params.st = { ph: new Uint32Array(SPIN.length), k: new Int32Array(4), want: new Int32Array(4), n: [], d: [], bp: new Uint32Array(FACES), acc: 0, open: 0, pull: 0, hold: 0, cut: null, along: null, gain: 65536, rate: 65536, got: KEEP, rb: new Uint32Array(W * H), gr: new Uint32Array(W * H) };
    for (let i = 0; i < SPIN.length; i++) s.ph[i] = rnd32();
    for (let i = 0; i < FACES; i++) {
      const j = [0, 1, 2].map((c) => LOOK[i * 3 + c] + ((rnd32() >>> 19) - 4096));
      s.n.push(unit(j[0], j[1], j[2])), s.d.push(1400 + (rnd32() >>> 24)), s.bp[i] = rnd32();
    }
  }
  const s = params.st, kv = (input && input.knobValues) || [0, 2, 0, 0.06];
  for (let i = 0; i < 4; i++) {
    s.want[i] = clip(fl(kv[i] * 256), i === 1 ? 0 : -256, i === 1 ? 1024 : 256) * 256;
    if (first) s.k[i] = s.want[i];
  }
  if (first) split(s), lights(s), s.gain = aim(s);
  if (input && input.btnPressed && input.btnPressed[0]) {
    if (s.open < 2048 && Math.abs(s.k[0]) < 2048) split(s); // whole, so it can be split anywhere
    s.hold = 130;
  }
  s.acc += clip(fl(dt * 1000000 + 0.5), 0, 100000);
  while (s.acc >= TICK) s.acc -= TICK, step(s);
}
const aim = (s) => clip(fl((KEEP * 256) / s.got), 144, 640) * 256;
function step(s) {
  // it hurries through the poses that catch little light and lingers in those that catch much
  s.rate += (clip(fl((KEEP * 256) / s.got), 176, 768) * 256 - s.rate) >> 6;
  const r = s.rate >> 8;
  for (let i = 0; i < SPIN.length; i++) s.ph[i] += fl(279620 / SPIN[i]) * r;
  for (let i = 0; i < FACES; i++) s.bp[i] += fl(71582788 / (83 + i * 7));
  for (let i = 0; i < 4; i++) s.k[i] += (s.want[i] - s.k[i]) >> 3;
  if (s.hold) s.hold--;
  // open quickly and close slowly, neither swinging past
  s.pull += s.hold ? (((65536 - s.open) * 22) >> 14) - ((s.pull * 1200) >> 14) : ((-s.open * 5) >> 14) - ((s.pull * 580) >> 14);
  s.open += s.pull;
  s.gain += (aim(s) - s.gain) >> 6;
}

// how the solid is turned about the upright, tipped and rolled
function pose(s) {
  const wave = (i, by) => (sin16(s.ph[i] >>> 16) * by) >> 14;
  const a = s.ph[0] >>> 16, b = 3600 + wave(1, 5600), c = wave(2, 2600) + wave(3, 1500);
  return [cos16(a), sin16(a), cos16(b), sin16(b), cos16(c), sin16(c)];
}
function turn(R, v) {
  const x = mul(R[0], v[0]) + mul(R[1], v[2]), z = mul(R[0], v[2]) - mul(R[1], v[0]), y = mul(R[2], v[1]) - mul(R[3], z);
  return [mul(R[4], x) - mul(R[5], y), mul(R[5], x) + mul(R[4], y), mul(R[3], v[1]) + mul(R[2], z)];
}
function back(R, v) {
  const x = mul(R[4], v[0]) + mul(R[5], v[1]), y = mul(R[4], v[1]) - mul(R[5], v[0]), z = mul(R[2], v[2]) - mul(R[3], y);
  return [mul(R[0], x) - mul(R[1], z), mul(R[2], y) + mul(R[3], v[2]), mul(R[1], x) + mul(R[0], z)];
}
// a new split, more across the panel than along it, and the way the halves slide on it
function split(s) {
  const R = pose(s), side = (rnd32() >>> 17) - 16384, near = (rnd32() >>> 18) - 8192;
  s.cut = back(R, unit(side, 16384, near)), s.along = back(R, unit(16384, -side, 0));
}

// The solid as it stands now, whole or in two: each piece a list of the planes that bound it, x y z Q14 and how far out, 64ths of an
// LED, with how brightly the face is let show, of 256
function solid(s) {
  const k = [0, 1, 2, 3].map((i) => (s.k[i] + 128) >> 8), R = pose(s);
  const tall = 436 + ((k[2] * (k[2] < 0 ? 160 : 250)) >> 8), thin = 256 - (k[2] > 0 ? (k[2] * 56) >> 8 : 0); // how much taller than wide
  const cuts = 1536 + 2 * k[1] + Math.max(0, k[1] - 512);
  const face = (v) => { const t = turn(R, v); return unit(t[0], fl((t[1] * 256) / tall), t[2]); };
  const P = [];
  for (let i = 0; i < FACES; i++) {
    const u = clip(cuts - i * 256, 0, 256); // the last of them slides in from outside
    if (!u) break;
    const q = face(s.n[i]), d = s.d[i] + ((sin16(s.bp[i] >>> 16) * 150) >> 14) + (256 - u) * 10;
    P.push([q[0], q[1], q[2], fl((((d * thin) >> 8) * 16384) / q[3]), 256]);
  }
  const apart = Math.max(s.open >> 8, k[0]), slid = k[0] < 0 ? -k[0] : 0, gap = Math.max(apart, slid);
  if (gap <= 0) return [P];
  // two pieces: each is all of it on one side of the split, moved off and tipped
  const c = face(s.cut), way = turn(R, s.cut), on = turn(R, s.along), show = Math.min(256, gap * 4);
  const o = [0, 1, 2].map((i) => { const y = i === 1 ? tall : 256; return ((((way[i] * y) >> 8) * Math.max(0, apart) * 3) >> 14) + ((((on[i] * y) >> 8) * slid * 3) >> 14); });
  return [1, -1].map((m) => {
    const ct = cos16(m * apart * 7), st = sin16(m * apart * 7);
    return [...P, [-m * c[0], -m * c[1], -m * c[2], 0, show]].map((p) => {
      const x = mul(ct, p[0]) - mul(st, p[1]), y = mul(st, p[0]) + mul(ct, p[1]);
      return [x, y, p[2], p[3] + ((m * ((x * o[0] + y * o[1] + p[2] * o[2]) >> 7)) >> 7), p[4]];
    });
  });
}

// One face of a piece, cut out of a square by all the others: its corners in 256ths of an LED
function corners(P, i) {
  const p = P[i], sg = p[2] > 0 ? 1 : -1;
  let V = [[-25600, -25600], [25600, -25600], [25600, 25600], [-25600, 25600]];
  for (let j = 0; j < P.length && V.length; j++) {
    if (j === i) continue;
    const q = P[j], A = sg * (p[2] * q[0] - q[2] * p[0]), B = sg * (p[2] * q[1] - q[2] * p[1]), C = sg * (p[2] * q[3] - q[2] * p[3]) * 65536;
    const at = (v) => fl((C - A * v[0] - B * v[1]) / 4096), N = [];
    let a = V[V.length - 1], fa = at(a);
    for (const b of V) {
      const fb = at(b);
      if (fa >= 0 !== fb >= 0) N.push([a[0] + fl(((b[0] - a[0]) * fa) / (fa - fb)), a[1] + fl(((b[1] - a[1]) * fa) / (fa - fb))]);
      if (fb >= 0) N.push(b);
      a = b, fa = fb;
    }
    V = N;
  }
  return V;
}

// The light on every LED before it is drawn, 8ths, and how much there is in all
function lights(s) {
  const rb = s.rb, gr = s.gr, k3 = (s.k[3] + 128) >> 8, gain = s.gain >> 8;
  rb.fill(0), gr.fill(0);
  const breadth = 33 + ((k3 * (k3 < 0 ? 15 : 34)) >> 8), KQ = fl(524288 / (breadth * breadth));
  const L = LIGHT.map((c) => {
    const o = new Uint32Array(LN), g = new Uint32Array(LN);
    for (let i = 0; i < LN; i++) {
      const v = Math.min(8191, (FALL[i] * gain) >> 8), up = v >= 1024 ? 1 : 0, f = up ? v - 1024 : v, den = up ? 3072 : 1024;
      const m = (sh) => clip(fl(((((c[up] >> sh) & 255) * (den - f) + ((c[up + 1] >> sh) & 255) * f) * 8) / den), 0, 4095);
      o[i] = m(16) * 65536 + m(0), g[i] = m(8);
    }
    return [o, g];
  });
  // every face there is, and how far they reach, to keep them in the middle of the panel and inside it
  const F = [];
  let x0 = 25600, x1 = -25600, y0 = 25600, y1 = -25600;
  for (const P of solid(s)) for (let i = 0; i < P.length; i++) {
    if (Math.abs(P[i][2]) < 32) continue;
    const V = corners(P, i);
    if (V.length < 3) continue;
    for (const v of V) x0 = Math.min(x0, v[0]), x1 = Math.max(x1, v[0]), y0 = Math.min(y0, v[1]), y1 = Math.max(y1, v[1]);
    F.push([P[i], V]);
  }
  const mx = (x0 + x1) >> 1, my = (y0 + y1) >> 1, fit = Math.min(4096, fl((7800 * 8192) / Math.max(1, x1 - x0)), fl((15700 * 8192) / Math.max(1, y1 - y0)));
  const cover = new Int32Array(W + 2);
  for (const [p, V] of F) {
    for (const v of V) v[0] = ((v[0] - mx) * fit) >> 12, v[1] = ((v[1] - my) * fit) >> 12;
    const d = ((p[3] - ((p[0] * mx + p[1] * my) >> 16)) * fit) >> 12;
    // where each lamp stands in this mirror
    const M = [];
    for (let l = 0; l < LAMPS; l++) {
      const x = LAMP[l * 3], y = LAMP[l * 3 + 1], z = LAMP[l * 3 + 2], e = ((p[0] * x + p[1] * y + p[2] * z) >> 14) - d;
      if (p[2] > 0 ? e > 0 : e < 0) M.push([x - ((e * p[0]) >> 13), y - ((e * p[1]) >> 13), L[l][0], L[l][1]]);
    }
    const E = [];
    let top = H, low = -1;
    for (let j = 0, a = V[V.length - 1]; j < V.length; a = V[j++]) {
      let [xa, ya] = a, [xb, yb] = V[j], up = 1;
      if (ya > yb) [xa, ya, xb, yb, up] = [xb, yb, xa, ya, -1];
      const n = Math.max(0, (ya + 16399) >> 5), end = Math.min(H * SUB, (yb + 16399) >> 5); // the lines at 16 and every 32 on
      if (n >= end) continue;
      const dy = yb - ya, dx = (xb - xa) * 256;
      E.push({ n, end, up, x: (xa + 8192) * 256 + fl(((n * 32 - 16368 - ya) * dx) / dy), by: fl((32 * dx) / dy) });
      top = Math.min(top, n >> 3), low = Math.max(low, (end - 1) >> 3);
    }
    for (let y = top; y <= low; y++) {
      let from = W, to = -1;
      cover.fill(0);
      for (const e of E) while (e.n < e.end && e.n >> 3 === y) {
        const x = clip(e.x >> 8, 0, W * 256), c = x >> 8, f = x & 255;
        cover[c] += e.up * (256 - f), cover[c + 1] += e.up * f, from = Math.min(from, c), to = Math.max(to, c);
        e.x += e.by, e.n++;
      }
      const Y = y * 64 - 4064;
      for (let x = from, sum = 0; x <= to && x < W; x++) {
        sum += cover[x];
        const w = ((Math.abs(sum) >> 3) * p[4]) >> 8, o = y * W + x, X = x * 64 - 2016;
        if (!w) continue;
        for (const m of M) {
          const dx = X - m[0], dy = Y - m[1], q = (((dx * dx + dy * dy) >> 8) * KQ) >> 16;
          if (q >= LN) continue;
          const c = m[2][q];
          rb[o] += (((c >>> 16) * w) >> 8) * 65536 + (((c & 65535) * w) >> 8), gr[o] += (m[3][q] * w) >> 8;
        }
      }
    }
  }
  let got = 0;
  for (let o = 0; o < W * H; o++) got += Math.min(2040, Math.max(rb[o] >>> 16, rb[o] & 65535, gr[o]));
  s.got = Math.max(1000, fl((got * 32) / gain));
}

export function draw(display, params) {
  const s = params.st;
  lights(s);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const o = y * W + x;
    let r = s.rb[o] >>> 19, g = s.gr[o] >> 3, b = (s.rb[o] & 65535) >> 3;
    const m = Math.max(r, g, b);
    if (m < 12) continue;
    if (m > 255) { // past what an LED has it keeps its colour and the rest goes to white
      const c = fl(16711680 / m), w = (Math.min(255, m - 255) * 200) >> 8;
      r = (r * c) >> 16, g = (g * c) >> 16, b = (b * c) >> 16;
      r += ((255 - r) * w) >> 8, g += ((250 - g) * w) >> 8, b += ((235 - b) * w) >> 8;
    }
    display.setPixel(x, y, r, g, b);
  }
}
