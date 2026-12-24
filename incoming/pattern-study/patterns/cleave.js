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
const KEEP = 380000; // how much light it likes to have, and by how much the lamps are turned up for it
// the way each face looks, Q14, the first four round a solid and each after it where there is most room left
const LOOK = [0, 0, 16384, 15401, 0, -5407, -7700, 13435, -5407, -7700, -13435, -5407, -15241, -928, 5939, -955, 654, -16343, 7728, -12896, 6513, 6286, 14147, 5366, -13919, 32, -8643, 6271, 12007, -9216, 6543, -12669, -8069, 12668, 2368, 10117, -6851, -12231, 8479, -7650, 9779, 10691, 9086, 2069, -13476, 14840, -6508, 2417];
// where the lamps hang, 64ths of an LED, and their light: none, a quarter, all of it
const LAMP = [-1152, 704, 4352, 3904, 1152, 4480, -640, -4032, 1856];
const LIGHT = [[0x000000, 0x4c2440, 0xffe6be], [0x000000, 0x381a40, 0xb080d0], [0x000000, 0x122a40, 0x6ea6dc]];
// each is a tube: the way it lies, Q14, and how much longer than broad, squared and less one, Q8
const TUBE = [6000, 14200, -5500, -7200, 13800, 5000, 14500, 4600, 6100], LONG = 3600;
const SPIN = [97, 163, 127, 257]; // seconds to a turn of the clocks it tumbles by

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
// the root of anything, a little under, from the root of its first eight bits
const ROOT = new Int32Array(256);
for (let i = 0; i < 256; i++) ROOT[i] = root(i * 16777216);
const near = (v) => { const s = Math.clz32(v) & 30; return ROOT[(v << s) >>> 24] >> (s >> 1); };
// how a lamp falls off from its middle, Q12: e to the minus the square of the way out
const FALL = new Int32Array(LN);
for (let i = 0, v = 1 << 28; i < LN; i++) FALL[i] = v >> 16, v = fl((v * 65026) / 65536);

const rnd32 = () => Math.floor(Math.random() * 4294967296);
const mul = (a, b) => (a * b) >> 14;
// a direction made one long, Q14, and how long it was
function unit(x, y, z) { const l = root(x * x + y * y + z * z) || 1; return [fl((x * 16384) / l), fl((y * 16384) / l), fl((z * 16384) / l), l]; }

export function setup() {}
export function update(dt, input, params) {
  const first = !params.st;
  if (first) {
    const s = params.st = { ph: new Uint32Array(SPIN.length), k: new Int32Array(4), want: new Int32Array(4), n: [], d: [], bp: new Uint32Array(FACES), acc: 0, open: 0, pull: 0, hold: 0, cut: null, gain: 65536, rate: 65536, got: KEEP, rb: new Uint32Array(W * H), gr: new Uint32Array(W * H) };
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
  s.rate += (clip(fl((KEEP * 256) / s.got), 176, 512) * 256 - s.rate) >> 6;
  const r = s.rate >> 8;
  for (let i = 0; i < SPIN.length; i++) s.ph[i] += fl(279620 / SPIN[i]) * r;
  for (let i = 0; i < FACES; i++) s.bp[i] += fl(71582788 / (61 + i * 5));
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
// a new split, across the axis it spins on, so it stays across the panel while it is held open
function split(s) {
  const side = (rnd32() >>> 17) - 16384, front = (rnd32() >>> 17) - 16384;
  s.cut = unit(side >> 1, 16384, front >> 1);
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
    // each face wanders and comes and goes in its own time, so no turn finds the solid as the last one left it
    const [x, y, z] = s.n[i], w = s.bp[(i * 7 + 3) & 15] >>> 16;
    const q = face(unit(x + (cos16(w) >> 1), y + (sin16(w) >> 1), z + (sin16(w + 21845) >> 1))), d = s.d[i] + ((sin16(s.bp[i] >>> 16) * 280) >> 14) + (256 - u) * 10;
    P.push([q[0], q[1], q[2], fl((((d * thin) >> 8) * 16384) / q[3]), 256]);
  }
  const apart = Math.max(0, s.open >> 8, k[0]), slid = k[0] < 0 ? -k[0] : 0, gap = Math.max(apart, slid);
  if (!gap) return [P];
  // two pieces: each is all of it on one side of the split, moved off and tipped
  const c = face(s.cut), way = turn(R, s.cut), on = [way[1], -way[0], 0], show = Math.min(256, gap * 4);
  const o = [0, 1, 2].map((i) => { const y = i === 1 ? tall : 256; return ((((way[i] * y) >> 8) * apart * 4) >> 14) + ((((on[i] * y) >> 8) * slid * 3) >> 14); });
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
    const at = (v) => fl((C - A * v[0] - B * v[1]) / 65536), N = [];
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
  // a lamp is turned up by spreading, and only a little by burning brighter
  const lit = 256 + ((gain - 256) >> 2), wide = 188 + ((k3 * (k3 < 0 ? 36 : 260)) >> 8), breadth = (wide * (1024 + clip((gain - 256) * 4, -300, 1024))) >> 8;
  const KQ = fl(34359738368 / (breadth * breadth)); // Q16 of a step for an LED squared
  const L = LIGHT.map((c) => {
    const o = new Uint32Array(LN), g = new Uint32Array(LN);
    for (let i = 0; i < LN; i++) {
      const v = Math.min(8191, (FALL[i] * lit) >> 8), up = v >= 1024 ? 1 : 0, f = up ? v - 1024 : v, den = up ? 3072 : 1024;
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
    // where each lamp stands in this mirror and how it lies there: a x x + 2 b x y + c y y is how far out in its light an LED is
    const M = [];
    for (let l = 0; l < LAMPS; l++) {
      const x = LAMP[l * 3], y = LAMP[l * 3 + 1], z = LAMP[l * 3 + 2], e = ((p[0] * x + p[1] * y + p[2] * z) >> 14) - d;
      if (p[2] > 0 ? e <= 0 : e >= 0) continue;
      const u = TUBE[l * 3], v = TUBE[l * 3 + 1], lie = (p[0] * u + p[1] * v + p[2] * TUBE[l * 3 + 2]) >> 14;
      const tx = u - ((lie * p[0]) >> 13), ty = v - ((lie * p[1]) >> 13), xx = (tx * tx) >> 14, xy = (tx * ty) >> 14, yy = (ty * ty) >> 14;
      const n = fl((LONG * 16384) / (256 + ((LONG * (xx + yy)) >> 14))); // Q14
      const a = Math.max(1, fl((KQ * (16384 - ((n * xx) >> 14))) / 16384)), b = -fl((KQ * ((n * xy) >> 14)) / 16384), c = fl((KQ * (16384 - ((n * yy) >> 14))) / 16384);
      // its middle leans as it goes down, and it reaches less far to the sides the further down it is
      const lean = fl((-b * 4096) / a), reach = fl((LN * 268435456) / a), less = fl(((c - fl((b * b) / a)) * 4096) / a);
      M.push({ x: x - ((e * p[0]) >> 13), y: y - ((e * p[1]) >> 13), a, b, c, lean, reach, less, rb: L[l][0], gr: L[l][1] });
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
      const last = Math.min(to, W - 1), Y = y * 64 - 4064;
      for (let x = from, sum = 0; x <= last; x++) sum += cover[x], cover[x] = ((Math.abs(sum) >> 3) * p[4]) >> 8;
      for (const m of M) {
        // from where to where along this row its light comes
        const dy = Y - m.y, left = m.reach - fl((m.less * dy * dy) / 4096);
        if (left <= 0) continue;
        const h = near(left), mid = m.x + ((m.lean * dy) >> 12) + 2016, lo = Math.max(from, (mid - h + 63) >> 6), hi = Math.min(last, (mid + h) >> 6), dx = lo * 64 - 2016 - m.x;
        let q = fl((m.a * dx * dx + 2 * m.b * dx * dy + m.c * dy * dy) / 4096) + 128, by = fl((m.a * (2 * dx + 64) + 2 * m.b * dy) / 64);
        for (let x = lo; x <= hi; x++, q += by, by += 2 * m.a) {
          const w = cover[x], i = q >> 16, o = y * W + x;
          if (!w || i >>> 0 >= LN) continue;
          const c = m.rb[i];
          rb[o] += (((c >>> 16) * w) >> 8) * 65536 + (((c & 65535) * w) >> 8), gr[o] += (m.gr[i] * w) >> 8;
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
