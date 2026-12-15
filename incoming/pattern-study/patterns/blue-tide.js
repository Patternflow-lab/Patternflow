// ===== Patternflow pattern =====
// Title:   Blue Tide
// Family:  ocean
// Idea:    Swell rolls onto a dark beach at night and every place the water is thrown about lights up electric blue, so the picture is the breaking itself: a crest that ignites where the sea shoals over a sandbar, a bright bore that dies away behind it, rip channels where the waves come in unbroken, and a lacy edge that runs up the sand and back and leaves it wet.
// Author:  patternflow-lab
// Date:    2026-12-06
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: original, pattern round 374; blue tides, the night glow of dinoflagellates such as Lingulodinium and Noctiluca, which flash blue where the water is sheared; the wave rows come from linear shoaling with the along-shore wavenumber held fixed (Snell's law), so crests bend to meet the beach, and the breaking test is the breaker index of Galvin (1968)
// Round:   374
// ===============================
// @matrix 64x128
// @knobs Swell=-1..1, Period=0..4, Angle=-1..1, Hue=0..1
//
// Knob 1: Swell. How big the waves are. At -1 the sea is nearly flat: faint ribbons run in and a thin line lights at the water's edge; at 0, the opening, they break over the sandbar and again on the beach; at 1 the surf zone is wide and the whole lower half is broken water.
// Knob 2: Period. How far apart the crests are, and how fast they come. At 0 a long lazy swell, 48 LEDs between crests at the top of the panel, two or three on the panel at a time; at 2, the opening, 34 LEDs; at 4 a short steep chop, 20 LEDs apart, coming about one and a half times as often.
// Knob 3: Angle. Which way the swell comes from. At -1 the crests come in from the right, about 15 degrees off straight; at 0, the opening, from the left at about 17 degrees, drifting a little; at 1 from the left at about 40 degrees, and the surf runs along the beach.
// Knob 4: Hue. The colour of the plankton. At 0.06, the opening, electric blue; 0.25 is teal, 0.5 is green.
//
// The sea. A beach seen from above with the water at the top of the panel and the sand at the bottom. Every row has a wavelength, 34 LEDs at the top and 12 at the shore at the opening (the sea gets shallower, the waves slow and crowd), and a phase that is the sum of the rows above it. A crest is where the phase of the wave, which grows with time and falls with the row and the column, comes to a whole number. The columns tilt it by a fixed rate per LED: that is Snell's law, and it is why a slanted swell bends to meet the shore.
//
// The light. The plankton flash where the water is sheared, so the glow is the breaking. The depth is a straight slope with a bar across it, cut by rip channels that drift along the beach on their own. Where the wave height beats the depth the wave breaks, and from there to the beach the glow stays on and fades behind each crest: bright at the front, a long tail behind. Unbroken swell shows as a ribbon. Behind the wash the sand stays wet and dries from the bottom up. A flicker of single plankton lights anywhere the water is lit, more of them where it is brighter. The layers are added and eased so the surf keeps its foam, and only the plankton reach white.
//
// Nothing here repeats. Four slow bends, each turning at a speed of its own, carry the crest lines about, and the set of big waves comes and goes on two slow clocks, so no minute of the sea is a copy of an earlier one.
//
// The device twin, blue-tide.h, draws the same frames: every clock is a 32-bit integer, the world steps in fixed 33 ms steps in integers, and the one random draw is made by esp_random() where this draws Math.random().

const W = 64;
const H = 128;
const STEP_US = 33333;
const YS = 100; // the waterline row

// sine in Q14, 1024 steps a turn, from Bhaskara's rational approximation in integers
const SIN = new Int32Array(1024);
for (let i = 0; i < 512; i++) {
  const v = i * (512 - i);
  const q = Math.floor((v * 262144) / (1310720 - 4 * v));
  SIN[i] = q;
  SIN[i + 512] = -q;
}
const EASE = new Int32Array(257); // 0 to 16384, a half cosine
for (let i = 0; i <= 256; i++) EASE[i] = (16384 - SIN[(2 * i + 256) & 1023]) >> 1;

function isqrt(n) {
  let r = 0,
    b = 1 << 30;
  while (b > n) b >>= 2;
  while (b) {
    if (n >= r + b) {
      n -= r + b;
      r = (r >> 1) + b;
    } else r >>= 1;
    b >>= 2;
  }
  return r;
}

// exp(-x) with x in Q12, in Q14: (1 / (1 + x/64)) ^ 64 by six squarings
function expneg(xq) {
  const a = xq >> 6;
  let v = Math.floor((4096 * 65536) / (4096 + a));
  for (let i = 0; i < 6; i++) v = Math.floor((v * v) / 65536);
  return v >> 2;
}
// 255 * exp(-n / den), n and den in the same unit
const ex255 = (n, den) => (255 * expneg(Math.floor((n * 4096) / den))) >> 14;

let rs = 1;
const rnd = () => {
  rs = (rs ^ (rs << 13)) >>> 0;
  rs = (rs ^ (rs >>> 17)) >>> 0;
  rs = (rs ^ (rs << 5)) >>> 0;
  return rs;
};
const rnd32 = () => Math.floor(Math.random() * 4294967296);
const rr = (n) => (rnd() >>> 8) % n;

function hsh(a, b, c) {
  let h = (Math.imul(a, 0x9e3779b1) ^ Math.imul(b, 0x85ebca77) ^ Math.imul(c, 0xc2b2ae3d)) >>> 0;
  h = (h ^ (h >>> 15)) >>> 0;
  h = Math.imul(h, 0x2c1b3c6d) >>> 0;
  h = (h ^ (h >>> 12)) >>> 0;
  return h;
}

const LAMA = new Int32Array(H); // wavelength by row, Q3 LEDs
const PHIA = new Int32Array(H); // phase by row, Q12 waves
const LAMB = new Int32Array(H);
const RIBS = new Int32Array(H); // how bright an unbroken swell is, by row, Q8
const PHIB = new Int32Array(H);
const DEP0 = new Int32Array(H); // depth of the sloping bed by row, Q4 LEDs
const GAU = new Int32Array(H); // the sandbar's profile by row, Q8
const CHY = new Int32Array(H); // how much deeper a rip channel is, by row, Q4 LEDs
const BORE = new Uint8Array(256); // glow of a broken wave by distance behind the crest, 1/8 LED, 32 ahead of it
const SWL = new Uint8Array(256); // glow of a swell that has not broken
const NZ = new Uint8Array(4096); // foam, 64 x 64 and soft
const OFX = new Uint8Array(32); // plankton clock offsets by 2 x 2 cell
const OFY = new Uint8Array(64);
const ENV8 = [255, 205, 160, 120, 85, 55, 32, 14];
const DENS = new Uint8Array(32);
const PAL = new Int32Array(256); // red, green and blue packed, and bit 24 set when the LED is bright enough to show
const SHP = new Uint8Array(128); // the swash edge: glow by the row's distance past the edge
const SWT = new Uint8Array(256); // how far the wash has run, by its age
const WMK = new Uint8Array(64); // how much of a row is water, by distance past the edge
const TONE = new Uint8Array(512); // light summed from the layers, eased so the surf keeps its foam

function buildWaves(l0) {
  // wavelength by row from the open sea (l0, Q3 LEDs) to the beach, and the phase that adds up from it
  const l0b = (l0 * 19) >> 5;
  let ph = 0;
  let phb = 0;
  for (let y = 0; y < H; y++) {
    const s = y < YS ? YS - y : 0;
    const D = s + 4;
    const r = isqrt(Math.floor((D << 16) / (D + 40)));
    LAMA[y] = (l0 * r) >> 8;
    LAMB[y] = (l0b * r) >> 8;
    PHIA[y] = ph;
    PHIB[y] = phb;
    ph += Math.floor(32768 / LAMA[y]);
    phb += Math.floor(32768 / LAMB[y]);
  }
}

function build() {
  for (let g = 0; g < 512; g++) TONE[g] = g <= 170 ? g : 170 + Math.floor((85 * (g - 170)) / (g - 85));
  for (let y = 0; y < H; y++) {
    DEP0[y] = y < YS ? 8 * (YS - y) + 10 : 10;
    RIBS[y] = 84 + Math.floor((y * 70) / YS);
    const dy = y - 62;
    GAU[y] = ex255(dy * dy, 49) + (ex255(dy * dy, 49) >> 8);
    let c = 0;
    if (y >= 52 && y < 66) c = Math.floor(((y - 52) * 200) / 14);
    else if (y >= 66 && y < 90) c = 200;
    else if (y >= 90 && y < 100) c = Math.floor(((100 - y) * 200) / 10);
    CHY[y] = c;
  }
  for (let i = 0; i < 256; i++) {
    const d = i - 32;
    if (d < 0) {
      BORE[i] = ex255(-d, 6);
      SWL[i] = ex255(d * d * 2, 324);
    } else {
      const a = ex255(d, 20);
      const b = ex255(d, 44);
      BORE[i] = (a * 150 + b * 100) >> 8;
      SWL[i] = ex255(d * d, 324);
    }
  }
  // foam: random, then two soft passes each way, then stretched
  const raw = new Int32Array(4096);
  for (let i = 0; i < 4096; i++) raw[i] = rr(256);
  for (let pass = 0; pass < 2; pass++) {
    const tmp = new Int32Array(4096);
    for (let y = 0; y < 64; y++)
      for (let x = 0; x < 64; x++) tmp[y * 64 + x] = (raw[y * 64 + ((x + 63) & 63)] + raw[y * 64 + x] * 2 + raw[y * 64 + ((x + 1) & 63)]) >> 2;
    for (let y = 0; y < 64; y++)
      for (let x = 0; x < 64; x++) raw[y * 64 + x] = (tmp[((y + 63) & 63) * 64 + x] + tmp[y * 64 + x] * 2 + tmp[((y + 1) & 63) * 64 + x]) >> 2;
  }
  let lo = 255,
    hi = 0;
  for (let i = 0; i < 4096; i++) {
    if (raw[i] < lo) lo = raw[i];
    if (raw[i] > hi) hi = raw[i];
  }
  for (let i = 0; i < 4096; i++) NZ[i] = Math.floor(((raw[i] - lo) * 255) / (hi - lo + 1));
  for (let i = 0; i < 32; i++) OFX[i] = rr(256);
  for (let i = 0; i < 64; i++) OFY[i] = rr(256);
  for (let i = 0; i < 32; i++) DENS[i] = 8 + i * 2;
  // the swash: a wash runs up fast and back slowly
  for (let u = 0; u < 256; u++) {
    let v = 0;
    if (u < 20) v = Math.floor((255 * u) / 20);
    else if (u < 170) {
      const lin = 255 - Math.floor(((u - 20) * 255) / 150);
      v = (lin * lin) >> 8;
    }
    SWT[u] = v;
  }
  // the edge of the wash, from -64 to +190 in Q4 rows past the edge in steps of two
  for (let i = 0; i < 128; i++) {
    const d = -64 + 2 * i;
    let v;
    if (d <= 0) v = (ex255(-d, 28) * 190 + ex255(-d, 90) * 65) >> 8;
    else v = (ex255(d, 40) * 110) >> 8;
    SHP[i] = v;
  }
  // coverage of water, in Q4 rows past the edge in steps of one: full to -8, none from 24
  for (let i = 0; i < 64; i++) {
    const d = -16 + i;
    let v = 255;
    if (d > -8) v = d >= 40 ? 0 : Math.floor(((40 - d) * 255) / 48);
    WMK[i] = v;
  }
}

const STOPS = [
  [0, 0, 0, 0],
  [20, 0, 4, 24],
  [50, 0, 26, 96],
  [100, 0, 80, 200],
  [160, 30, 170, 255],
  [215, 150, 235, 255],
  [255, 235, 255, 255],
];

function hrot(r, g, b, a) {
  // rotate a colour about the grey axis by a / 1024 of a turn, in YIQ
  const y = (77 * r + 150 * g + 29 * b) >> 8;
  const i = (153 * r - 70 * g - 82 * b) >> 8;
  const q = (54 * r - 134 * g + 80 * b) >> 8;
  const c = SIN[(a + 256) & 1023];
  const s = SIN[a & 1023];
  const i2 = (i * c - q * s) >> 14;
  const q2 = (i * s + q * c) >> 14;
  let R = y + ((245 * i2 + 159 * q2) >> 8);
  let G = y + ((-70 * i2 - 166 * q2) >> 8);
  let B = y + ((-283 * i2 + 436 * q2) >> 8);
  R = R < 0 ? 0 : R > 255 ? 255 : R;
  G = G < 0 ? 0 : G > 255 ? 255 : G;
  B = B < 0 ? 0 : B > 255 ? 255 : B;
  return [R, G, B];
}

function buildPalette(hk) {
  const a = ((hk - 15) * 4) & 1023;
  const rot = STOPS.map((k) => [k[0], ...hrot(k[1], k[2], k[3], a)]);
  for (let g = 0; g < 256; g++) {
    let j = 0;
    while (j < rot.length - 2 && g >= rot[j + 1][0]) j++;
    const k0 = rot[j],
      k1 = rot[j + 1];
    const span = k1[0] - k0[0];
    const t = Math.floor(((g - k0[0]) * 256) / span);
    const c3 = [0, 0, 0];
    for (let c = 0; c < 3; c++) c3[c] = k0[1 + c] + (((k1[1 + c] - k0[1 + c]) * t) >> 8);
    PAL[g] = c3[0] | (c3[1] << 8) | (c3[2] << 16) | (c3[0] > 19 || c3[1] > 19 || c3[2] > 19 ? 1 << 24 : 0);
  }
}

// what wanders: init, low, high, shortest and longest stay in steps
const WI = [
  [0, -14, 14, 600, 1500], // 0 the main swell's angle, Q12 waves per LED
  [0, -50, 50, 500, 1300], // 1 the second swell's angle
  [512, 0, 1024, 900, 2000], // 2 where the rips sit across, Q4 LEDs
  [150, 90, 210, 700, 1700], // 3 the second swell's height against the first, Q8
  [0, -128, 128, 500, 1300], // 4 the main swell's drift in phase
  [256, 150, 256, 600, 1500], // 5 how rich the plankton are, Q8
  [48, 36, 72, 800, 1800], // 6 how far apart the rip channels are, LEDs
  [220, 150, 256, 700, 1700], // 7 how deep the rip channels are, Q8
  [192, 100, 290, 600, 1500], // 8 how fast the wide bend along the shore turns, Q8 per step
  [192, 100, 290, 700, 1700], // 9 how fast the wide bend across the swell turns
  [256, 120, 400, 500, 1400], // 10 the tighter bend along the shore
  [256, 120, 400, 600, 1600], // 11 the tighter bend across the swell
];
const NW = WI.length;

let S = null;
const CHX = new Int32Array(W);
const WCX = new Int32Array(W);
const WRY = new Int32Array(H);
const EDG = new Int32Array(W);
const SWI = new Int32Array(W);
const WET = new Int32Array(W); // how far down the wash has wetted the sand, Q4 rows

function newState() {
  const w = [];
  for (let i = 0; i < NW; i++) w.push({ f: WI[i][0], t: WI[i][0], k: 0, d: 400 });
  return {
    built: false,
    acc: 0,
    tick: 0,
    sa: 0,
    sb: 0,
    w,
    hk: 15,
    k1q: 128,
    k2q: 128,
    k3q: 128,
    pa: 0,
    pb: 0,
    fa: 364,
    fb: 455,
    lamK: -1,
    tA: 0,
    tB: 0,
    kxA: 0,
    kxB: 0,
    hwA: 100,
    hwB: 60,
    rich: 256,
    palHk: -1,
    wc: 0,
    wr: 0,
    wd: 0,
    we: 0,
  };
}

function wander() {
  const st = S;
  for (let i = 0; i < NW; i++) {
    const w = st.w[i];
    w.k++;
    if (w.k >= w.d) {
      w.f = w.t;
      w.t = WI[i][1] + rr(WI[i][2] - WI[i][1]);
      w.k = 0;
      w.d = WI[i][3] + rr(WI[i][4] - WI[i][3]);
    }
  }
}

function wv(i) {
  const w = S.w[i];
  const e = EASE[Math.floor((w.k * 256) / w.d)];
  return w.f + (((w.t - w.f) * e) >> 14);
}

function setKnobs(st, kv) {
  const k1 = kv[0] < -1 ? -1 : kv[0] > 1 ? 1 : kv[0];
  const k2 = kv[1] < 0 ? 0 : kv[1] > 4 ? 4 : kv[1];
  const k3 = kv[2] < -1 ? -1 : kv[2] > 1 ? 1 : kv[2];
  const k4 = kv[3] < 0 ? 0 : kv[3] > 1 ? 1 : kv[3];
  st.k1q = Math.floor((k1 + 1) * 128);
  st.k2q = Math.floor(k2 * 64);
  st.k3q = Math.floor((k3 + 1) * 128);
  st.hk = Math.floor(k4 * 256) & 255;
  st.fa = 284 + ((st.k2q * 160) >> 8);
  st.fb = (st.fa * 5) >> 2;
}

export function setup(params) {
  params.st = newState();
  S = params.st;
  const seed = rnd32();
  rs = seed | 1;
  build();
  setKnobs(S, [0, 2, 0, 0.06]);
  buildPalette(S.hk);
  S.palHk = S.hk;
  S.lamK = S.k2q;
  buildWaves(448 - S.k2q);
  S.built = true;
  WET.fill(0);
  S.tick = rr(60000);
  S.pa = rnd();
  S.pb = rnd();
  S.sa = rnd() & 0xfffff;
  S.sb = rnd() & 0xfffff;
  S.wc = rnd();
  S.wr = rnd();
  S.wd = rnd();
  S.we = rnd();
  for (let i = 0; i < NW; i++) {
    const w = S.w[i];
    w.f = WI[i][1] + rr(WI[i][2] - WI[i][1]);
    w.t = WI[i][1] + rr(WI[i][2] - WI[i][1]);
    w.k = rr(300);
    w.d = WI[i][3] + rr(WI[i][4] - WI[i][3]);
  }
  for (let i = 0; i < 240; i++) step(); // a full wash, so the sand is already wet
}

function step() {
  const st = S;
  st.tick = (st.tick + 1) >>> 0;
  wander();
  st.sa = (st.sa + 218) >>> 0;
  st.sb = (st.sb + 143) >>> 0;
  const tick = st.tick;
  st.pa = (st.pa + st.fa) >>> 0;
  st.pb = (st.pb + st.fb) >>> 0;
  st.tA = (st.pa >>> 4) + wv(4);
  st.tB = st.pb >>> 4;
  // sets: two slow sines multiplied and squared, so big waves come now and then
  const a = (st.sa >>> 8) & 1023;
  const b = (st.sb >>> 8) & 1023;
  const u = 16384 + SIN[a];
  const v = 16384 + SIN[b];
  const s1 = (u * v) >> 15; // 0..32768
  const s2 = (s1 * s1) >> 15;
  const hbase = 28 + ((st.k1q * 150) >> 8);
  const setf = 185 + ((s2 * 71) >> 15);
  st.hwA = (hbase * setf) >> 8;
  st.hwB = (st.hwA * wv(3)) >> 8;
  st.rich = wv(5);
  // angle
  st.kxA = 36 + (((st.k3q - 128) * 70) >> 7) + wv(0);
  st.kxB = -((st.kxA * 3) >> 2) + wv(1);
  st.wc = (st.wc + wv(8)) >>> 0;
  st.wr = (st.wr + wv(9)) >>> 0;
  const wcp = st.wc >>> 8;
  const wrp = st.wr >>> 8;
  st.wd = (st.wd + wv(10)) >>> 0;
  st.we = (st.we + wv(11)) >>> 0;
  const wdp = st.wd >>> 8;
  const wep = st.we >>> 8;
  // the sandbar, cut by the rips
  const per = wv(6);
  const chd = wv(7);
  const off = wv(2);
  for (let x = 0; x < W; x++) {
    const ph = Math.floor((((x << 4) + off) * 1024) / (per << 4));
    const c14 = SIN[(ph + 256) & 1023];
    let m = c14 - 8192;
    if (m < 0) m = 0;
    const m8 = m >> 5; // 0..256
    const ch = (m8 * chd) >> 8;
    CHX[x] = ch;
    WCX[x] = (SIN[((x << 3) + wcp) & 1023] >> 4) + (SIN[((x * 20) + wdp) & 1023] >> 4);
  }
  for (let y = 0; y < H; y++) WRY[y] = (SIN[((y * 5) + wrp) & 1023] >> 4) + (SIN[((y * 13) + wep) & 1023] >> 4);
  // the swash
  const ps = (st.tA - PHIA[YS]) & 4095;
  for (let x = 0; x < W; x++) {
    const ux = ((ps - ((st.kxA * x) >> 2) - (WCX[x] >> 2)) & 4095) >> 4;
    const sw = SWT[ux];
    const fing = NZ[(ux >> 2) * 64 + x] - 128;
    const wob = (SIN[((x * 19) + tick * 5) & 1023] >> 10) + ((NZ[((tick >> 3) & 63) * 64 + x] - 128) >> 4);
    EDG[x] = (YS << 4) + (((st.hwA + 60) * 2 * sw) >> 8) + ((fing * sw) >> 9) + wob;
    const dry = WET[x] - ((tick & 3) === 0 ? 1 : 0); // the sand dries a sixteenth of a row every fourth step
    WET[x] = EDG[x] > dry ? EDG[x] : dry;
    SWI[x] = 24 + ((sw * 231) >> 8);
  }
}

export function update(dt, input, params) {
  if (!params.st || !params.st.built) setup(params);
  S = params.st;
  const st = S;
  const kv = (input && input.knobValues) || [0, 2, 0, 0.06];
  setKnobs(st, kv);
  if (st.palHk !== st.hk) {
    buildPalette(st.hk);
    st.palHk = st.hk;
  }
  if (st.lamK !== st.k2q) {
    buildWaves(448 - st.k2q);
    st.lamK = st.k2q;
  }
  const us = Math.round(dt * 1e6);
  st.acc += us;
  if (st.acc > 8 * STEP_US) st.acc = 8 * STEP_US;
  while (st.acc >= STEP_US) {
    step();
    st.acc -= STEP_US;
  }
}

// glow of one swell at a point: psi is its phase here, lam its wavelength, hw its height, x the column
function swell(P, lam, hw, x, D, rib) {
  const n = ((P + 1024) >> 12) & 63;
  const psiu = ((P + 1024) & 4095) - 1024;
  let idx = ((psiu * lam) >> 12) + 32;
  idx = idx < 0 ? 0 : idx > 255 ? 255 : idx;
  // nothing to draw: no ribbon here and the wave cannot break at this depth
  if (SWL[idx] === 0 && D >= ((hw * 280) >> 8)) return 0;
  const nz = NZ[((n * 7) & 63) * 64 + ((x + n * 11) & 63)];
  const amp = 90 + ((nz * 190) >> 8); // Q8
  const hh = (hw * amp) >> 8;
  const raw = hh - D;
  if (raw <= 0) return (SWL[idx] * ((amp * rib) >> 8)) >> 8;
  let bb = raw * 4;
  bb = bb > 255 ? 255 : bb;
  const fo = NZ[(((idx >> 5) + n * 5) & 63) * 64 + ((x + n * 13) & 63)];
  let G = (BORE[idx] * bb) >> 8;
  G = (G * (130 + ((fo * 126) >> 8))) >> 8;
  G += (((SWL[idx] * (256 - bb)) >> 8) * ((amp * rib) >> 8)) >> 8;
  return G;
}

const GA = new Int32Array(W); // both swells' glow on every second column
const SPR = new Uint8Array(32); // this cell pair's draw
const SPB = new Uint8Array(32); // and how much light it adds now
const DENX = new Int32Array(32);

// the second swell, plainer: its crests are all one size and the foam is not told apart
function swellB(P, lam, hw, x, D, rib) {
  const psiu = ((P + 1024) & 4095) - 1024;
  let idx = ((psiu * lam) >> 12) + 32;
  idx = idx < 0 ? 0 : idx > 255 ? 255 : idx;
  if (SWL[idx] === 0 && D >= ((hw * 280) >> 8)) return 0;
  const amp = 110 + ((NZ[x] * 140) >> 8);
  const raw = ((hw * amp) >> 8) - D;
  const rb = (SWL[idx] * ((amp * rib) >> 8)) >> 8;
  if (raw <= 0) return rb;
  let bb = raw * 4;
  bb = bb > 255 ? 255 : bb;
  return ((BORE[idx] * bb) >> 8) + ((rb * (256 - bb)) >> 8);
}

export function draw(display, params) {
  if (!params.st || !params.st.built) update(0, null, params);
  S = params.st;
  const st = S;
  const tick = st.tick;
  const tA = st.tA;
  const tB = st.tB;
  const kxA = st.kxA;
  const kxB = st.kxB;
  const hwA = st.hwA * 3;
  const hwB = st.hwB * 3;
  const rich = st.rich;
  for (let i = 0; i < 32; i++) DENX[i] = (((DENS[i] * 220) >> 8) * rich) >> 8;
  for (let y = 0; y < H; y++) {
    const baseA = tA - PHIA[y] - WRY[y];
    const baseB = tB - PHIB[y] - WRY[(y * 3 + 37) & 127];
    const lamA = LAMA[y];
    const lamB = LAMB[y];
    const bhg = (240 * GAU[y]) >> 8; // the bar's height in this row
    const dbase = DEP0[y] - bhg;
    const ck = bhg + CHY[y];
    const useB = y >= 60;
    const swashRow = y >= YS - 14;
    const rib = RIBS[y];
    if ((y & 1) === 0) {
      const ofy = OFY[y >> 1];
      for (let cx = 0; cx < 32; cx++) {
        const o = (OFX[cx] + ofy) & 7;
        const h = hsh(cx, y >> 1, (tick + o) >> 3);
        SPR[cx] = (h >> 8) & 255;
        SPB[cx] = (ENV8[(tick + o) & 7] * 150) >> 8;
      }
    }
    // the swells are drawn on every second column and the columns between take the mean of their neighbours
    for (let x = 0; x < W; x += 2) {
      let D = dbase + ((CHX[x] * ck) >> 8);
      if (D < 8) D = 8;
      // past the wash the sand shows no sea, so the swells are not asked
      const dq = swashRow ? (y << 4) - EDG[x] : -1000;
      let g = dq < 40 ? swell(baseA - kxA * x - WCX[x], lamA, hwA, x, D, rib) : 0;
      if (useB && dq < 40) g += swellB(baseB - kxB * x - (WCX[(x + 21) & 63] >> 1), lamB, hwB, x, D, rib >> 1);
      GA[x] = g;
    }
    for (let x = 0; x < W; x++) {
      const dyq = swashRow ? (y << 4) - EDG[x] : -1000;
      let G = (x & 1) === 0 ? GA[x] : (GA[x - 1] + GA[x < W - 1 ? x + 1 : x - 1]) >> 1;
      if (swashRow) {
        const wi = dyq < -16 ? 0 : dyq > 47 ? 63 : dyq + 16;
        G = (G * WMK[wi]) >> 8;
        let si = (dyq + 64) >> 1;
        si = si < 0 ? 0 : si > 127 ? 127 : si;
        G += (SHP[si] * SWI[x]) >> 8;
        // wet sand the wash left behind, a sheen that dries from the bottom up
        const wl = WET[x] - (y << 4);
        if (dyq > 0 && wl > 0) G += ((wl > 64 ? 64 : wl) * (96 + (NZ[((y * 3) & 63) * 64 + x] >> 1))) >> 7;
      }
      G = TONE[G > 511 ? 511 : G];
      // single plankton, in cells of two by two
      const cx = x >> 1;
      if (SPR[cx] < DENX[G >> 3]) {
        G += SPB[cx];
        G = G > 255 ? 255 : G;
      }
      const pv = PAL[G];
      if (pv >> 24) display.setPixel(x, y, pv & 255, (pv >> 8) & 255, (pv >> 16) & 255);
    }
  }
}
