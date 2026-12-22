// ===== Patternflow pattern =====
// Title:   More Edge Than Middle
// Family:  flatworm
// Idea:    A sea flatworm grows more edge than its middle has room for, so it can never lie flat, and it swims by running that spare edge down both its sides from head to tail as one ruffle after another, showing its painted back and its pale belly by turns.
// Author:  patternflow-lab
// Date:    2026-12-22
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: original, pattern round 662
// Round:   662
// ===============================
// @matrix 64x128
// @knobs Frill=-1..1, Worms=1..5, Stroke=-1..1, Pleats=-1..1
//
// Knob 1: Frill. How much more edge there is than middle. At -1 a leaf that barely ripples; at 1 so
// much of it that every ruffle curls right over and shows what is under it.
// Knob 2: Worms. How many swim: one that fills the water at 1, five small ones at 5.
// Knob 3: Stroke. How the two sides keep time. At -1 they beat together and the whole animal bucks
// like a butterfly swimmer; at 1 one side is up where the other is down, and it screws through the water.
// Knob 4: Pleats. How many ruffles run down a side at once: at -1 one long wing beat, at 1 a lace hem.

const W = 64, H = 128, N = W * H;
const SW = W * 2, SH = H * 2; // samples: two by two to an LED
const TICK = 16667; // 60 ticks a second
const ND = 7; // places for worms: five, and two on their way out
const NR = 49, NC = 15; // ribs down the largest body and points along a rib, edge to edge
const NT = 9; // coats

const tdiv = (a, b) => Math.trunc(a / b);
const iabs = (v) => (v < 0 ? -v : v);
const clip = (v, a, b) => (v < a ? a : v > b ? b : v);
const rnd32 = () => Math.floor(Math.random() * 4294967296);

// Bhaskara's sine, 4096 to the turn, Q14
const SIN = new Int16Array(4096);
for (let a = 0; a < 4096; a++) {
  const p = a & 2047, q = p * (2048 - p);
  const v = tdiv(16384 * (q >> 4), (5242880 - q) >> 6);
  SIN[a] = a < 2048 ? v : -v;
}
const sn = (a) => SIN[(a >> 4) & 4095]; // angles are 65536 to the turn
const cs = (a) => SIN[((a >> 4) + 1024) & 4095];

// how wide a body is from head to tail, 256ths of its widest, by 64ths of its length
const GIRTH = new Int16Array(65);
for (let i = 0; i <= 64; i++) {
  const q = i < 22 ? 22 - i : 0, r = i > 34 ? i - 34 : 0;
  GIRTH[i] = 256 - tdiv(q * q * q * 128, 10648) - tdiv(r * r * 236, 900);
}

// by how many swim: how long a body is and how wide to one side, LEDs Q8, and ribs and points to a side
const LONG = [23600, 21000, 17000, 14600, 12800];
const WIDE = [6900, 5600, 4600, 3900, 3400];
const RIBS = [48, 40, 32, 28, 24];
const SIDE = [7, 6, 5, 5, 4];

// the coats: back, back lit, mark, rim, inside the rim, belly, belly rim, spare
const COATS = [
  [0x9c0c22, 0xd82a30, 0xf08a60, 0xfff4e4, 0xf0648c, 0xf08478, 0xfff0e0, 0x600818], // the Spanish dancer
  [0x2a48c8, 0x4a86f0, 0xff8a1c, 0x3a1470, 0xd8e6ff, 0x9cbcf4, 0x5a30a0, 0xfff2d8], // blue, an orange line down it
  [0x181026, 0x30204a, 0xf4e040, 0xff7a10, 0xffc030, 0x8a62b0, 0xff9a40, 0x0c0818], // black and yellow
  [0xb01448, 0xe03468, 0xffe8f0, 0x5a18a8, 0xb890f0, 0xf0a0c0, 0x7a40c8, 0x700c30], // crimson with white dots
  [0x2c0e30, 0x5a1c54, 0x8a3070, 0xa01840, 0xff8a24, 0xb070a8, 0xff70a8, 0xff70a8], // velvet, three rims
  [0xe8d8b0, 0xfff4d8, 0x20140c, 0xf07818, 0x20140c, 0xffe8c8, 0xf09038, 0xf09028], // tiger
  [0x0c7c84, 0x20b8ac, 0xf8e048, 0xffe030, 0x083848, 0x8ce0cc, 0xffe868, 0x083848], // sea green with yellow dots
  [0x3a1430, 0x62204c, 0xf088a8, 0xf4c8d0, 0x201020, 0xd89cb0, 0xffe0e4, 0xfff0e8], // the Persian carpet
  [0xe89a10, 0xffc830, 0xfff0c0, 0x7a1cb0, 0xf4f0ff, 0xffdc90, 0x9a48d0, 0xb03c10], // gold with a purple hem
];

// value noise for the blotches, 0..255
const hash = (x, y) => {
  let h = (Math.imul(x, 374761393) + Math.imul(y, 668265263)) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) & 255;
};
function noise(x, y) {
  const i = x >> 4, j = y >> 4, f = x & 15, g = y & 15;
  const a = hash(i, j) * (16 - f) + hash(i + 1, j) * f, b = hash(i, j + 1) * (16 - f) + hash(i + 1, j + 1) * f;
  return (a * (16 - g) + b * g) >> 8;
}
// Which of a coat's colours lies u 128ths down the body and v 32nds out from the middle.
function dye(c, u, v) {
  const a = 31 - v, n = noise(u * 3 + c * 97, v * 3 + c * 41);
  // dots in staggered rows
  const dot = (su, sv, r2) => {
    const j = tdiv(v, sv), x = (u + (j & 1 ? su >> 1 : 0)) % su, dx = x * 2 - su + 1, dy = (v % sv) * 2 - sv + 1;
    return dx * dx + dy * dy < r2 * 4;
  };
  if (c === 0) return a < 3 ? 3 : a < 6 ? 4 : n > 158 ? 2 : n > 110 ? 1 : 0;
  if (c === 1) return a < 3 ? 3 : a < 5 ? 4 : v < 3 ? 2 : v < 5 ? 7 : n > 120 ? 1 : 0;
  if (c === 2) return a < 5 ? 3 : a < 7 ? 4 : ((v * 4 + (SIN[(u * 97) & 4095] >> 10) + (n >> 4) + 4) >> 4) & 1 ? 2 : n > 120 ? 1 : 0;
  if (c === 3) return a < 3 ? 3 : a < 6 ? 4 : dot(10, 8, 6) ? 2 : n > 120 ? 1 : 0;
  if (c === 4) return a < 3 ? 3 : a < 6 ? 7 : a < 9 ? 4 : v < 2 ? 2 : n > 128 ? 1 : 0;
  if (c === 5) {
    const w = (u + (SIN[(v * 260 + 300) & 4095] >> 12) + (n >> 5)) % 13;
    return a < 3 ? 3 : v > 9 && w < 5 ? 2 : v < 7 && n > 118 ? 7 : n > 130 ? 1 : 0;
  }
  if (c === 6) return a < 3 ? 3 : a < 5 ? 4 : dot(14, 11, 10) ? 2 : dot(14, 11, 22) ? 7 : n > 126 ? 1 : 0;
  if (c === 7) return a < 2 ? 3 : a < 5 ? 4 : v < 2 ? 2 : (u + (v >> 1)) % 12 < 4 && v > 4 ? 2 : 0 ? 7 : n > 126 ? 1 : 0;
  return a < 4 ? 3 : a < 6 ? 4 : v < 2 ? 7 : n > 170 ? 2 : n > 118 ? 1 : 0;
}
const SEEN = [0, 2, 8, 0, 0, 0, 0, 5];
const TEX = new Uint8Array(NT * 4096);
for (let c = 0; c < NT; c++) for (let u = 0; u < 128; u++) for (let v = 0; v < 32; v++) TEX[c * 4096 + u * 32 + v] = dye(c, u, v);

// 1 over the length of a normal whose squares add up to i << 14, Q23
const INV = new Uint16Array(800);
for (let i = 0, r = 0; i < 800; i++) {
  const q = i * 16384 + 8192;
  while ((r + 1) * (r + 1) <= q) r++;
  INV[i] = i < 32 ? 0 : tdiv(8388608, r);
}

// how bright a back and a belly are by how far they face the light, -256 to 256 in eights
const BACK = new Uint8Array(65), BELLY = new Uint8Array(65);
for (let i = 0; i <= 64; i++) {
  const d = i - 32; // -32..32
  BACK[i] = clip(9 + (d > 0 ? tdiv(d * 5, 4) : d >> 2) + (d > 26 ? (d - 26) * 3 : 0), 3, 63);
  BELLY[i] = 10 + (d > 0 ? (d * 3) >> 2 : iabs(d) >> 1);
}

// the water, dark below to lit above
const SEA = [0x00081c, 0x001236, 0x002458, 0x00447e, 0x0070a4, 0x0aa4c4, 0x5cd8e0];
const WATER = new Uint32Array(256);
for (let i = 0; i < 256; i++) {
  const j = tdiv(i * 6, 256), f = i * 6 - j * 256, a = SEA[j], b = SEA[j + 1];
  let v = 0;
  for (let s = 16; s >= 0; s -= 8) v |= (((a >> s) & 255) + ((((b >> s) & 255) - ((a >> s) & 255)) * f >> 8)) << s;
  WATER[i] = v;
}

const rnd = (s, n) => {
  s.rs = (Math.imul(s.rs, 1664525) + 1013904223) >>> 0;
  return ((s.rs >>> 16) * n) >>> 16;
};

const newWorm = () => ({
  on: 0, out: 0, x: 0, y: 0, a: 0, av: 0, // where its middle is, LEDs Q12, which way it swims, and how fast that turns, Q4
  tx: 0, ty: 0, tl: 0, // where it is bound and for how long
  ph: 0, g: 256, rest: 0, next: 0, // its beat, how hard it beats, how long it glides, and till it glides again
  roll: 0, rv: 0, loop: 0, // how far it leans over, and how far through a somersault it is
  sw: 0, coat: 0, deep: 0, sz: 256, life: 0, lv: 0, // a slow sway, its coat, how deep it swims, its size
  RAMP: new Uint32Array(8 * 64),
});
const newState = () => ({
  init: 0, acc: 0, rs: 1, t: 0, k1: 0, k2: 512, k3: 0, k4: 15,
  D: [0, 1, 2, 3, 4, 5, 6].map(newWorm),
  X: new Int16Array(NR * NC), Y: new Int16Array(NR * NC), Z: new Int16Array(NR * NC), L: new Int16Array(NR * NC), // a body's points, LEDs Q4, and how they face the light
  CB: new Uint16Array(N * 4), ZB: new Int16Array(N * 4), // four samples an LED: whose colour each is and how near it lies
  B: new Int32Array(W + 64),
});

const mix = (a, b, k) => {
  let v = 0;
  for (let s = 16; s >= 0; s -= 8) v |= (((a >> s) & 255) + (((((b >> s) & 255) - ((a >> s) & 255)) * k) >> 8)) << s;
  return v;
};
// a worm's colours from shade to full light, seen through the water it swims in
function dress(d) {
  const C = COATS[d.coat], far = d.deep * 22;
  for (let m = 0; m < 8; m++) {
    const lit = mix(C[m], 0xfffaf0, 40 + (((C[m] >> 16) + ((C[m] >> 8) & 255)) >> 2)); // a dark skin shines less
    for (let i = 0; i < 64; i++) {
      let v = i < 40 ? mix(0x04102c, C[m], 40 + tdiv(i * 216, 40)) : mix(C[m], lit, (i - 40) * 10);
      v = mix(v, 0x00507c, far);
      d.RAMP[m * 64 + i] = v;
    }
  }
}

// sends a worm in, or sets it down in the picture when the piece begins
function enter(s, d, here) {
  const n = (s.k2 + 128) >> 8;
  d.on = 1;
  d.out = 0;
  d.lv = n - 1;
  // a coat nobody is wearing
  for (let q = 0; q < 12; q++) {
    d.coat = rnd(s, NT);
    let same = false;
    for (const e of s.D) if (e !== d && e.on && e.coat === d.coat) same = true;
    if (!same) break;
  }
  // a depth nobody is swimming at
  let used = 0;
  for (const e of s.D) if (e !== d && e.on) used |= 1 << e.deep;
  d.deep = 0;
  while ((used >> d.deep) & 1) d.deep++;
  d.sz = 262 - d.deep * 12 - rnd(s, 16);
  const from = rnd(s, 4), half = LONG[d.lv] >> 1; // which side it comes in from: below, above, left or right
  if (here) {
    d.x = (n < 2 ? 32 : (here & 1 ? 18 : 38) + rnd(s, 8)) << 12;
    d.y = (20 + tdiv((here * 2 - 1) * 44, n) + rnd(s, 8)) << 12;
    d.a = 49152 + rnd(s, 12000) - 6000 + (here & 1) * 32768;
  } else if (from < 3) {
    const up = from !== 1;
    d.x = (10 + rnd(s, 44)) << 12;
    d.y = up ? (H << 12) + (half << 4) + 24576 : -(half << 4) - 24576;
    d.a = up ? 49152 : 16384;
  } else {
    const r = rnd(s, 2);
    d.x = r ? (W << 12) + (half << 4) + 24576 : -(half << 4) - 24576;
    d.y = (24 + rnd(s, 80)) << 12;
    d.a = r ? 32768 : 0;
  }
  d.a &= 65535;
  d.av = 0;
  d.tl = 0;
  d.ph = rnd(s, 65536);
  d.g = 256;
  d.rest = 0;
  d.next = 240 + rnd(s, 500);
  d.roll = rnd(s, 12000) - 6000;
  d.rv = 0;
  d.loop = 0;
  d.sw = rnd(s, 65536);
  d.life = 1100 + rnd(s, 900);
  dress(d);
}

const near = (a) => (((a + 32768) & 65535) - 32768); // a turn, the short way round

function swim(s, d) {
  const half = (LONG[d.lv] >> 1) << 4;
  // where to next
  if (--d.tl <= 0) {
    let best = -1000000;
    for (let q = 0; q < 6; q++) {
      const x = 14 + rnd(s, 36), y = 12 + rnd(s, 104);
      let v = iabs(y - (d.y >> 12)) * 2 - iabs(x - (d.x >> 12));
      v = v > 100 ? 100 : v;
      for (const e of s.D) if (e !== d && e.on) v += Math.min(iabs(x - e.tx) + iabs(y - e.ty), 60);
      if (v > best) {
        best = v;
        d.tx = x;
        d.ty = y;
      }
    }
    d.tl = 200 + rnd(s, 260);
    if (d.out) {
      // off by the nearer end
      d.ty = d.y < H << 11 ? -300 : H + 300;
      d.tl = 9999;
    }
  }
  if (!d.out && --d.life <= 0) {
    d.out = 1;
    d.tl = 0;
  }
  const ex = d.tx - (d.x >> 12), ey = d.ty - (d.y >> 12);
  // which side of its nose that is, and how far
  const side = ey * cs(d.a) - ex * sn(d.a), fore = ex * cs(d.a) + ey * sn(d.a);
  const want = side > 0 ? (fore > 0 && side < fore >> 1 ? tdiv(side, (fore >> 10) + 1) >> 3 : 64) : fore > 0 && -side < fore >> 1 ? -(tdiv(-side, (fore >> 10) + 1) >> 3) : -64;
  d.av += (want * 34 - d.av) >> 5;
  d.a = (d.a + (d.av >> 4)) & 65535;
  // it beats, and now and then it lets go, spreads out and sinks
  if (d.rest > 0) {
    d.rest--;
    d.g += (40 - d.g) >> 5;
    d.y += 260;
    if (d.rest === 0) d.g = 400;
  } else {
    d.g += d.g > 256 ? -1 : (287 - d.g) >> 5;
    if (--d.next <= 0) {
      if (rnd(s, 5) < 2 && !d.loop) d.loop = 1;
      else d.rest = 70 + rnd(s, 80);
      d.next = 380 + rnd(s, 700);
    }
  }
  if (d.loop) {
    d.loop += 1;
    if (d.loop > 240) d.loop = 0;
  }
  if (!d.out && d.life < 5000) {
    // it is loath to leave
    const x = d.x >> 12, y = d.y >> 12;
    d.x += (x < 20 ? 20 - x : x > 44 ? 44 - x : 0) << 6;
    d.y += (y < 34 ? 34 - y : y > 94 ? 94 - y : 0) << 6;
  }
  const v = ((((400 + d.lv * 20) * d.g) >> 8) * (100 - iabs(want))) >> 6;
  d.x += (cs(d.a) * v) >> 13;
  d.y += (sn(d.a) * v) >> 13;
  d.ph = (d.ph + (((800 + d.lv * 80) * d.g) >> 8)) & 0xffffff;
  d.sw = (d.sw + 97 + d.deep * 9) & 0xffffff;
  // it leans into its turns and sways, and with its sides out of step it goes on turning over
  const lean = ((sn(d.sw) * 7000) >> 14) + ((sn((d.sw * 5) >> 1) * 2600) >> 14) + d.av * 2;
  if (s.k3 > 96) d.rv += (((s.k3 - 96) * 3) - d.rv) >> 5;
  else d.rv += ((near(lean - d.roll) >> 6) - d.rv) >> 3;
  d.roll = (d.roll + d.rv) & 65535;
  // gone
  if (d.out) {
    const x = d.x, y = d.y, m = half + 40960;
    if (x < -m || x > (W << 12) + m || y < -m || y > (H << 12) + m) d.on = 0;
  }
}

function tick(s) {
  s.t = (s.t + 1) >>> 0;
  const n = (s.k2 + 128) >> 8;
  let in_ = 0;
  for (const d of s.D) if (d.on && !d.out) in_++;
  if (in_ < n) {
    for (const d of s.D)
      if (!d.on) {
        enter(s, d, 0);
        break;
      }
  } else if (in_ > n)
    for (const d of s.D)
      if (d.on && !d.out) {
        d.out = 1;
        d.tl = 0;
        break;
      }
  for (const d of s.D) if (d.on) swim(s, d);
}

export function update(dt, input, params) {
  if (!params.st) params.st = newState();
  const s = params.st, kv = (input && input.knobValues) || [0, 2, 0, 0.06];
  const kn = (v, lo, hi) => clip(Math.floor(v * 256), lo, hi);
  s.k1 = kn(kv[0], -256, 256);
  s.k2 = kn(kv[1], 256, 1280);
  s.k3 = kn(kv[2], -256, 256);
  s.k4 = kn(kv[3], -256, 256);
  if (!s.init) {
    s.rs = rnd32() >>> 0 || 1;
    s.init = 1;
    const n = (s.k2 + 128) >> 8;
    for (let i = 0; i < n; i++) enter(s, s.D[i], i + 1);
  }
  s.acc += clip(Math.floor(dt * 1000000 + 0.5), 0, 100000);
  while (s.acc >= TICK) {
    s.acc -= TICK;
    tick(s);
  }
}

// lays out a body's points and how each faces the light
function build(s, d) {
  const { X, Y, Z, L } = s;
  const lv = d.lv, nu = RIBS[lv], nv = SIDE[lv], nc = nv * 2 + 1;
  const len = (LONG[lv] * d.sz) >> 8, wide = (WIDE[lv] * d.sz) >> 8;
  const kf = s.k1 + 256, kp = s.k4 + 256; // 0..512
  const g = d.g > 256 ? 256 : d.g;
  const frill = ((4200 + kf * 52) * (90 + ((g * 166) >> 8))) >> 8; // how far the edge curls, 65536 to the turn
  const waves = 78000 + kp * 256 + ((kp * kp * 3) >> 2); // ruffles down a side, Q16
  const flat = 8 + ((kp * 130) >> 9); // how much of the half width from the middle stays flat, 256ths
  const lag = 32768 * (s.k3 + 256) >> 9; // how far one side is behind the other
  const buck = 900 + (s.k3 < 0 ? 2300 - s.k3 * 30 : tdiv((256 - s.k3) * 2300, 256)); // how far the whole body bucks
  const bend = clip(d.av * 7, -16000, 16000);
  const seg = tdiv(len, nu), ear = (nv + 1) >> 1;
  let sx = 0, sy = 0, sz = 0, mx = 0, my = 0, mz = 0;
  for (let i = 0; i <= nu; i++) {
    const u = tdiv(i * 65536, nu); // Q16 down the body
    const pu = ((u >> 8) * (waves >> 8)) & 0xffffff, ph = pu - d.ph;
    const an = d.a + ((bend * (32768 - u)) >> 16);
    // a somersault runs down it from the head
    let lp = 0;
    if (d.loop) {
      const q = clip(d.loop * 400 - (u >> 1), 0, 65536) >> 1;
      lp = 32768 - (cs(q) << 1);
    }
    const pt = lp + ((sn((u * 5 >> 2) - (d.ph >> 1)) * buck) >> 14);
    const ro = d.roll + ((sn(ph + 9000) * (s.k3 + 256) * 9) >> 14);
    const ca = cs(an), sa = sn(an), cp = cs(pt), sp = sn(pt), cr = cs(ro), sr = sn(ro);
    const Tx = (ca * cp) >> 14, Ty = (sa * cp) >> 14, Tz = sp;
    const Ax = (-sp * ca) >> 14, Ay = (-sp * sa) >> 14, Az = cp; // up out of a body that does not lean
    const Nx = (-sa * cr + Ax * sr) >> 14, Ny = (ca * cr + Ay * sr) >> 14, Nz = (Az * sr) >> 14;
    const Ux = (Ax * cr + sa * sr) >> 14, Uy = (Ay * cr - ca * sr) >> 14, Uz = (Az * cr) >> 14;
    const gw = (wide * (GIRTH[u >> 10] + (((GIRTH[Math.min((u >> 10) + 1, 64)] - GIRTH[u >> 10]) * ((u >> 2) & 255)) >> 8))) >> 8;
    const row = i * NC + nv;
    X[row] = sx >> 4;
    Y[row] = sy >> 4;
    Z[row] = sz >> 4;
    const tame = 110 + ((sn(u >> 1) * 146) >> 14); // less ruffle at the two ends
    for (let sd = -1; sd < 2; sd += 2) {
      const pp = ph + (sd < 0 ? lag : 0) + (sn((d.sw >> 1) + (u >> 1)) >> 3);
      const c = (((sn(pp) * frill) >> 14) * tame) >> 8, ax = (((cs(pp) * (frill >> 4)) >> 14) * tame) >> 8;
      let r = 0, h = 0;
      for (let j = 1; j <= nv; j++) {
        const m = tdiv((j * 2 - 1) * 128, nv); // the middle of this step out, 0..256
        const e = m > flat ? tdiv((m - flat) * 256, 256 - flat) : 0, th = (c * ((e * e) >> 8)) >> 7;
        r += tdiv(cs(th), nv);
        h += tdiv(sn(th), nv);
        const q = tdiv(j * 256, nv), e2 = q > flat ? tdiv((q - flat) * 256, 256 - flat) : 0;
        const R = sd * ((r * gw) >> 14), Q = (h * gw) >> 14;
        let A = (((ax * ((e2 * e2) >> 8)) >> 8) * gw) * 5 >> 14;
        // two ears at the front, folds of the edge that it feels its way with
        if (i < 2 && j === ear) A += i ? wide >> 4 : wide >> 2;
        const p = row + sd * j;
        X[p] = (sx + ((Nx * R + Ux * Q + Tx * A) >> 14)) >> 4;
        Y[p] = (sy + ((Ny * R + Uy * Q + Ty * A) >> 14)) >> 4;
        Z[p] = (sz + ((Nz * R + Uz * Q + Tz * A) >> 14)) >> 4;
      }
    }
    if (i === nu >> 1) {
      mx = sx;
      my = sy;
      mz = sz;
    }
    sx -= (Tx * seg) >> 14;
    sy -= (Ty * seg) >> 14;
    sz -= (Tz * seg) >> 14;
  }
  // the middle rib to where the worm is
  const ox = (d.x >> 8) - (mx >> 4), oy = (d.y >> 8) - (my >> 4), oz = -(mz >> 4);
  for (let i = 0; i <= nu; i++)
    for (let p = i * NC, e = p + nc; p < e; p++) {
      X[p] += ox;
      Y[p] += oy;
      Z[p] += oz;
    }
  for (let i = 0; i <= nu; i++)
    for (let j = 0; j < nc; j++) {
      const p = i * NC + j, a = i ? p - NC : p, b = i < nu ? p + NC : p, c = j ? p - 1 : p, e = j < nc - 1 ? p + 1 : p;
      const ax = X[b] - X[a], ay = Y[b] - Y[a], az = Z[b] - Z[a], bx = X[e] - X[c], by = Y[e] - Y[c], bz = Z[e] - Z[c];
      let nx = ay * bz - az * by, ny = az * bx - ax * bz, nz = ax * by - ay * bx;
      const m = Math.max(iabs(nx), iabs(ny), iabs(nz), 1);
      const sh = 31 - Math.clz32(m) - 10;
      if (sh > 0) {
        nx >>= sh;
        ny >>= sh;
        nz >>= sh;
      } else {
        nx <<= -sh;
        ny <<= -sh;
        nz <<= -sh;
      }
      const q = nx * nx + ny * ny + nz * nz;
      L[p] = ((nx * 90 + ny * 159 - nz * 179) * (INV[q >> 14] >> 3)) >> 20;
    }
}

// one corner to another to a third, u and v down the body and across it
function tri(s, d, own, base, A, B, C, ua, va, ub, vb, uc, vc) {
  const { X, Y, Z, L, CB, ZB } = s;
  const x0 = X[A], y0 = Y[A];
  let ar = (X[B] - x0) * (Y[C] - y0) - (X[C] - x0) * (Y[B] - y0);
  if (ar === 0) return;
  const back = ar < 0;
  if (ar < 0) {
    let t = B;
    B = C;
    C = t;
    t = ub;
    ub = uc;
    uc = t;
    t = vb;
    vb = vc;
    vc = t;
    ar = -ar;
  }
  const x1 = X[B], y1 = Y[B], x2 = X[C], y2 = Y[C];
  const xa = Math.max((Math.min(x0, x1, x2) + 3) >> 3, 0), xb = Math.min((Math.max(x0, x1, x2) - 4) >> 3, SW - 1);
  const ya = Math.max((Math.min(y0, y1, y2) + 3) >> 3, 0), yb = Math.min((Math.max(y0, y1, y2) - 4) >> 3, SH - 1);
  if (xa > xb || ya > yb) return;
  const inv = tdiv(4194304, ar);
  const px = xa * 8 + 4, py = ya * 8 + 4;
  // twice the area each sample leaves over against B and against C
  let r1 = (px - x0) * (y2 - y0) - (x2 - x0) * (py - y0), r2 = (x1 - x0) * (py - y0) - (px - x0) * (y1 - y0);
  const dx1 = (y2 - y0) * 8, dy1 = (x0 - x2) * 8, dx2 = (y0 - y1) * 8, dy2 = (x1 - x0) * 8;
  const z0 = Z[A], zb = Z[B] - z0, zc = Z[C] - z0, l0 = L[A], lb = L[B] - l0, lc = L[C] - l0;
  ub -= ua;
  uc -= ua;
  vb -= va;
  vc -= va;
  const T = d.coat * 4096;
  for (let y = ya; y <= yb; y++, r1 += dy1, r2 += dy2)
    for (let x = xa, e1 = r1, e2 = r2, p = y * SW + xa; x <= xb; x++, p++, e1 += dx1, e2 += dx2) {
      if ((e1 | e2) < 0 || e1 + e2 > ar) continue;
      const w1 = (e1 * inv) >> 10, w2 = (e2 * inv) >> 10; // Q12
      const z = base + z0 + ((zb * w1 + zc * w2) >> 12);
      if (z <= ZB[p]) continue;
      ZB[p] = z;
      const l = l0 + ((lb * w1 + lc * w2) >> 12), u = (ua + ((ub * w1 + uc * w2) >> 12)) >> 4, v = (va + ((vb * w1 + vc * w2) >> 12)) >> 4;
      const o = v < 0 ? -v - 1 : v;
      let m = TEX[T + (u > 127 ? 127 : u) * 32 + (o > 31 ? 31 : o)], h;
      if (back) h = BACK[clip((l + 256) >> 3, 0, 64)];
      else {
        // the marks of its back show through a belly
        h = BELLY[clip((256 - l) >> 3, 0, 64)] + SEEN[m];
        m = o > 27 ? 6 : 5;
      }
      CB[p] = own + m * 64 + h;
    }
}

function paint(s, d) {
  const lv = d.lv, nu = RIBS[lv], nv = SIDE[lv];
  const base = (3 - d.deep) * 4600, own = (s.D.indexOf(d) + 1) * 512;
  build(s, d);
  for (let i = 0; i < nu; i++) {
    const ua = tdiv(i * 2047, nu), ub = tdiv((i + 1) * 2047, nu);
    for (let j = 0; j < nv * 2; j++) {
      const p = i * NC + j, va = tdiv((j - nv) * 511, nv), vb = tdiv((j + 1 - nv) * 511, nv);
      tri(s, d, own, base, p, p + NC, p + NC + 1, ua, va, ub, va, ub, vb);
      tri(s, d, own, base, p, p + NC + 1, p + 1, ua, va, ub, vb, ua, vb);
    }
  }
}

export function draw(display, params) {
  const s = params.st;
  if (!s || !s.init) return;
  const { CB, ZB, G, B } = s, t = s.t;
  // the water: light from above, in shafts that wander
  for (let i = 0; i < W + 64; i++) {
    const a = sn(i * 900 + t * 21) + sn(i * 1493 - t * 13 + 20000), b = sn(i * 577 - t * 9 + 7000);
    B[i] = a > 0 && b > 0 ? ((a >> 7) * (b >> 7)) >> 7 : 0; // 0..255
  }
  CB.fill(0);
  ZB.fill(-32768);
  for (let k = 0; k < ND; k++) for (const d of s.D) if (d.on && d.deep === k) paint(s, d);
  for (let y = 0; y < H; y++) {
    const g = 150 - y + ((y * y) >> 9), f = H - y, sl = (y * 100) >> 8;
    for (let x = 0; x < W; x++) {
      const p = y * 2 * SW + x * 2, w = WATER[clip(g + ((B[x + sl] * f) >> 8), 0, 255)];
      let r = 0, gr = 0, b = 0;
      // whatever swims nearer keeps the light off
      const o = CB[p], u = o && x > 2 && y > 4 ? CB[p - 6 - 10 * SW] : 0, dark = u && (u >> 9) !== (o >> 9) && s.D[(u >> 9) - 1].deep < s.D[(o >> 9) - 1].deep;
      for (let q = 0; q < 4; q++) {
        const c = CB[p + (q & 1) + (q >> 1) * SW], v = c ? s.D[(c >> 9) - 1].RAMP[c & 511] : w;
        r += v >> 16;
        gr += (v >> 8) & 255;
        b += v & 255;
      }
      if (dark) {
        r = (r * 9) >> 4;
        gr = (gr * 9) >> 4;
        b = (b * 11) >> 4;
      }
      display.setPixel(x, y, r >> 2, gr >> 2, b >> 2);
    }
  }
}
