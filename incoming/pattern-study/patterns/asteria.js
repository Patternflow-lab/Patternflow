// ===== Patternflow pattern =====
// Title:   Asteria
// Family:  asterism
// Idea:    Needles of one mineral grown inside another along three directions scatter every lamp that shines on the domed stone into a six-rayed star of silk light, centred where the lamp is mirrored on the dome, so as the stone is turned in the hand and the lamps move, each star glides over it, its rays sweep across the needles and light them one by one, and stars from different lamps slide through each other.
// Author:  patternflow-lab
// Date:    2026-12-14
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: asterism in star sapphire, where light scattered by rutile needles lying along the three a-axes of corundum gathers into a band across the cabochon for each set of needles; original code, pattern round 490.
// Round:   490
// ===============================
// @matrix 64x128
// @knobs Habit=-1..1, Silk=0..4, Dome=-1..1, Zoning=-1..1
//
// Knob 1: Habit. How the needles grow. At -1 they all lie one way and each lamp draws a single broad band of light across the stone, a cat's eye; at the opening they lie along three directions 60 degrees apart and each lamp is a six-rayed star; at 1 a second set of platelets grows between them, coarser and golden, and each star has twelve rays, six white and six gold.
// Knob 2: Silk. How many needles there are. At 0 the stone is clean, a clear deep blue, and a lamp shows only as a point with a few needles glinting near it; at the opening the rays are whole and silky; at 4 the stone is thick with silk, milky, its rays broad and bright and the sheen of the needles everywhere under the light.
// Knob 3: Dome. How high the stone is cut. At -1 a low dome: the rays run long and soft and a star slides far for a small turn of the hand, off over the edge; at 1 a high dome: the stars sit tight and sharp near the middle and hardly move.
// Knob 4: Zoning. How strongly the stone keeps the hexagons it grew in. At -1 one even blue; at the opening faint bands; at 1 broad hexagonal bands: clear dark blue with almost no silk, milky bands thick with it, a yellow band, so every ray is cut into lengths, bright where it crosses the milky bands and gone where it crosses the clear ones.
//
// What the picture is. An oval cabochon fills the panel, seen from straight above on dark cloth. The body is a deep blue that glows a little lighter under each lamp and darkens to navy at the rim. Three lamps stand round it: a warm bulb, a cool window and a small candle flame, and each throws a star on it whose centre sits where that lamp is mirrored in the dome: a bright pinpoint with rays running out from it across the stone, fading toward the rim and bending on the steep ends of the dome. The bulb's star is the brightest and sharpest, the window's is broader and pale blue and dims when a cloud passes, the candle's is small and orange and trembles with the flame. The stone rests in a hand that trembles a little, tips it to a new angle every few seconds, now and then a long way, and sometimes holds still, so all three stars glide together; the lamps wander as well. Once in a while a torch is carried past and its star streaks across the stone from one side to the other in a few seconds.
// The model. Everything is integers. The dome is a cap that is round near the middle of the oval and steepens toward its ends; each LED keeps 4 over its height, and the tilt of the surface there is its offset from the middle times that, times the dome's height. A lamp's star centre is where the surface tilt equals the lamp's tilt, so a ray of the needles that lie along direction n is the line where (tilt - lamp tilt) . n is zero. Each ray is walked one column (or row) at a time: the crossing is found by stepping from the last one to where that projection changes sign, the falloff is read there, and the LEDs either side are lit through a ray profile table by the projection carried on at its local slope. The needles are short dashes laid on a 1-LED grid along each family's direction, each with a rank, and Silk decides how many ranks show; a needle under a ray adds its glint to the ray, and under the lamp's glow the first two families add a sheen. Zoning reads a hexagonal distance from the middle, cut into bands of random width with their own colour and silk. The glow under the lamps is worked out on a grid 4 LEDs across and 8 down and filled in between. The hand is a damped spring that walks to a new tilt every 2 to 9 seconds, a long way one time in four and nowhere one time in eight, with a tremor of two sines on top; the lamps add slow sums of sines whose periods share no factor, the window's light follows clouds that come every 3 to 11 seconds, the flame a flicker that settles toward a new random level every few steps, and the torch comes every 25 to 70 seconds.

const W = 64;
const H = 128;
const N = W * H;
const TICK = 16667; // microseconds a step, 60 a second
const NF = 6; // needle families: 0, 60, 120 degrees, then 30, 90, 150
const FANG = [0, 683, 1365, 341, 1024, 1707]; // their directions, 4096ths of a turn
const BASEA = 150; // the stone's needles are turned this far from the panel's axes, 4096ths
const NL = 4; // bulb, window, flame, torch
// lamp colours, 256ths, and their ray widths in 256ths of tilt
const LCOL = [
  [255, 206, 150],
  [150, 192, 255],
  [255, 146, 60],
  [228, 236, 255],
];
const LW = [14, 18, 11, 12];
// body colours of the zones, 256ths: deep blue, clear and dark, milky with silk, a yellow band, cornflower
const ZCOL = [
  [12, 30, 120],
  [4, 12, 72],
  [84, 112, 212],
  [112, 92, 26],
  [36, 76, 224],
];
const ZSILK = [256, 24, 440, 40, 200]; // silk in each zone, 256ths
const BODY = [18, 40, 150];
const MILK = [96, 116, 160];
const DOMES = [120, 145, 174, 211, 256, 310, 375, 454, 550, 550]; // dome scale by Dome, 256ths

// sine in Q14, 4096 steps a turn
const SIN = new Int32Array(4096);
{
  const Q24 = 16777216;
  for (let i = 0; i <= 1024; i++) {
    const x = Math.floor((i * 26353590) / 1024);
    const x2 = Math.floor((x * x) / Q24);
    let t = Q24 - Math.floor(x2 / 72);
    t = Q24 - Math.floor(Math.floor((x2 * t) / Q24) / 42);
    t = Q24 - Math.floor(Math.floor((x2 * t) / Q24) / 20);
    t = Q24 - Math.floor(Math.floor((x2 * t) / Q24) / 6);
    SIN[i] = Math.floor((Math.floor((x * t) / Q24) + 512) / 1024);
  }
  for (let j = 1; j <= 1024; j++) SIN[1024 + j] = SIN[1024 - j];
  for (let j = 1; j < 2048; j++) SIN[2048 + j] = -SIN[j];
}
const COS = (a) => SIN[(a + 1024) & 4095];

// exp(-i/64) in Q12
const EX = new Int32Array(1024);
{
  let e = 16777216;
  for (let i = 0; i < 1024; i++) {
    EX[i] = e >> 12;
    e = Math.floor((e * 16517109) / 16777216);
  }
}
const ex = (i) => (i >= 1024 ? 0 : EX[i]);

function isqrt(n) {
  if (n <= 0) return 0;
  let x = n;
  let y = Math.floor((x + 1) / 2);
  while (y < x) {
    x = y;
    y = Math.floor((x + Math.floor(n / x)) / 2);
  }
  return x;
}

// across a ray: index = |offset| * 64 / width, a sharp core on soft wings, Q12
const RN = 128; // past this the wings are under a two-hundredth of the ray
const RAY = new Int32Array(RN);
for (let i = 0; i < RN; i++) {
  const g = ex((i * i) >> 5); // exp(-2 z^2), z = i/64
  const e = ex(i * 2); // exp(-2 z)
  RAY[i] = (g * 2950 + e * 1146) >> 12;
}
// along a ray: by squared distance from the centre >> 9, Q12, to e^-4 at the end
const FALL = new Int32Array(512);
for (let i = 0; i < 512; i++) FALL[i] = ex((i * 3) >> 3);
// the pinpoint at the centre: by squared distance >> 4, Q12
const CN = 96;
const CORE = new Int32Array(CN);
for (let i = 0; i < CN; i++) CORE[i] = ex(i * 3);
// the body's glow under a lamp: by squared distance >> 9, Q12
const GLOW = new Int32Array(512);
for (let i = 0; i < 512; i++) GLOW[i] = ex(Math.floor((i * 64) / 70));

// needle directions, Q14
const NX = new Int32Array(NF);
const NY = new Int32Array(NF);
for (let k = 0; k < NF; k++) {
  NX[k] = COS(FANG[k] + BASEA);
  NY[k] = SIN[(FANG[k] + BASEA) & 4095];
}

// the stone, built once
const INVS = new Int32Array(N); // 4 over the dome's height, 1024ths: the tilt is (2x + 1 - 64) INVS D / 2^18 in 256ths
const RIM = new Uint8Array(N); // body light by height, 256ths; off the stone, the cloth's
const CZ = new Uint8Array(N); // how much of the LED the stone covers, 0..16, and its zone << 5
const NM = new Uint8Array(3 * N); // needles: two families a byte, a nibble each, rank << 2 | glint
let built = 0;

function hash(a, b, c) {
  let h = (Math.imul(a, 374761393) + Math.imul(b, 668265263) + Math.imul(c, -2048144789)) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return (h ^ (h >>> 16)) >>> 0;
}

// dark cloth with slow folds
function cloth(x, y) {
  return 200 + (SIN[(x * 70 + y * 23 + (SIN[(y * 37) & 4095] >> 6)) & 4095] >> 9);
}

function build(seed) {
  // zones: hexagons about the middle, edges along the needles
  const bounds = new Int32Array(24);
  let r = 0;
  for (let i = 0; i < 24; i++) {
    r += 48 + ((hash(seed, i, 7) >>> 20) % 120); // 3 to 10.5 LEDs, 16ths
    bounds[i] = r;
  }
  const zt = new Int32Array(25);
  for (let i = 0; i < 25; i++) zt[i] = i === 0 ? 4 : (hash(seed, i, 11) >>> 22) % 5;
  for (let y = 0; y < H; y++)
    for (let x = 0; x < W; x++) {
      const p = y * W + x;
      let inside = 0;
      for (let sy = 0; sy < 4; sy++)
        for (let sx = 0; sx < 4; sx++) {
          const u = (x * 8 + sx * 2 + 1 - 256) * 16; // Q12 of 32 LEDs
          const v = (y * 8 + sy * 2 + 1 - 512) * 8; // Q12 of 64 LEDs
          if (((u * u) >> 12) + ((v * v) >> 12) < 4096) inside++;
        }
      const u = (2 * x + 1 - 64) * 64; // Q12 of 32 LEDs
      const v = (2 * y + 1 - 128) * 32; // Q12 of 64 LEDs
      const r2 = ((u * u) >> 12) + ((v * v) >> 12);
      const s = r2 >= 4096 ? 0 : isqrt((4096 - r2) << 12); // height, Q12
      // a cap round in the middle that steepens toward the oval's ends
      INVS[p] = Math.floor(16777216 / (s < 900 ? 900 : s));
      RIM[p] = 36 + ((s * 100) >> 12);
      const X = 2 * x + 1 - 64; // half LEDs
      const Y = 2 * y + 1 - 128;
      let d = 0;
      for (let k = 0; k < 3; k++) {
        // the edge normal is the needle direction turned a quarter
        let m = (X * -NY[k] + Y * NX[k]) >> 11; // 16ths of an LED
        if (m < 0) m = -m;
        if (m > d) d = m;
      }
      let z = 0;
      while (z < 24 && d > bounds[z]) z++;
      CZ[p] = inside | (zt[z] << 5);
      if (!inside) RIM[p] = cloth(x, y);
    }
  // needles
  NM.fill(0);
  for (let k = 0; k < NF; k++) {
    const cx = NX[k];
    const cy = NY[k];
    for (let y = 0; y < H; y++)
      for (let x = 0; x < W; x++) {
        // along and across the needles, 16ths of an LED
        const a = (x * cx + y * cy) >> 10;
        const b = (y * cx - x * cy) >> 10;
        const row = (b + 8) >> 4;
        const off = (b + 8) & 15;
        const across = off < 8 ? off : 16 - off; // 0 on the row's line, 8 between rows
        if (across > 5) continue;
        const shift = (hash(seed, row, k * 31 + 3) >>> 26) * 6; // 0..378, 16ths
        const ac = a + 4096 + shift;
        const cell = ac >> 7; // cells of 8 LEDs
        const h = hash(seed + k, row, cell);
        const len = 40 + ((h >>> 8) & 31); // 2.5 to 4.4 LEDs
        const start = (h >>> 16) & 63; // where it starts in the cell
        const at = (ac & 127) - start;
        if (at < 0 || at > len) continue;
        const end = at < len - at ? at : len - at;
        let gl = end >= 12 ? 3 : 1 + ((end * 2) / 12) | 0;
        if (across > 2) gl--;
        if (gl <= 0) continue;
        const nib = ((h >>> 30) << 2) | gl;
        const q = (k >> 1) * N + y * W + x;
        NM[q] |= (k & 1) ? nib << 4 : nib;
      }
  }
  built = seed;
}

// -------- state --------

function next(st) {
  let s = st.seed;
  s = (s ^ (s << 13)) >>> 0;
  s = (s ^ (s >>> 17)) >>> 0;
  s = (s ^ (s << 5)) >>> 0;
  st.seed = s;
  return s;
}
const rndInt = (st, n) => ((next(st) >>> 16) * n) >>> 16;
const rnd32 = () => Math.floor(Math.random() * 4294967296) >>> 0;

function newState() {
  return {
    init: false,
    seed: 1,
    stone: 1,
    tacc: 0,
    k1: 0,
    k2: 4096,
    k3: 0,
    k4: 245,
    t: 0,
    // the hand, 4096ths of tilt
    hx: 0,
    hy: 0,
    vx: 0,
    vy: 0,
    tx: 0,
    ty: 0,
    ht: 0,
    // lamp wander phases, then the hand's tremor
    ph: new Int32Array(10),
    // clouds over the window
    wl: 150,
    wt: 150,
    wn: 300,
    // the flame
    fl: 256,
    ft: 256,
    fn: 0,
    // the torch
    tq: 0, // steps until it comes
    tn: 0, // steps of its pass, 0 when it is not passing
    ta: 0, // steps into its pass
    tsx: 0,
    tsy: 0,
    tex: 0,
    tey: 0,
    // lamps this step, 256ths of tilt and intensity
    lx: new Int32Array(NL),
    ly: new Int32Array(NL),
    li: new Int32Array(NL),
  };
}

function readKnobs(st, kv) {
  st.k1 = Math.max(-4096, Math.min(4096, Math.floor(kv[0] * 4096)));
  st.k2 = Math.max(0, Math.min(8192, Math.floor(kv[1] * 2048)));
  st.k3 = Math.max(-4096, Math.min(4096, Math.floor(kv[2] * 4096)));
  st.k4 = Math.max(-4096, Math.min(4096, Math.floor(kv[3] * 4096)));
}

const FREQ = [11, 7, 5, 13, 3, 4, 17, 9, 160, 113]; // wander and tremor speeds, phase units a step
function lamps(st) {
  const ph = st.ph;
  // the hand, and its tremor
  const hx = (st.hx >> 4) + ((SIN[(ph[8] >> 12) & 4095] * 10) >> 14);
  const hy = (st.hy >> 4) + ((SIN[(ph[9] >> 12) & 4095] * 14) >> 14);
  // the bulb wanders widest
  st.lx[0] = hx - 40 + ((SIN[(ph[0] >> 12) & 4095] * 120 + SIN[(ph[1] >> 12) & 4095] * 60) >> 14);
  st.ly[0] = hy - 30 + ((SIN[(ph[2] >> 12) & 4095] * 230 + SIN[(ph[3] >> 12) & 4095] * 90) >> 14);
  st.li[0] = 256;
  // the window hangs high and drifts slowly
  st.lx[1] = hx + 80 + ((SIN[(ph[4] >> 12) & 4095] * 70) >> 14);
  st.ly[1] = hy - 300 + ((SIN[(ph[5] >> 12) & 4095] * 90) >> 14);
  st.li[1] = st.wl;
  // the flame stands low and trembles
  st.lx[2] = hx - 90 + ((SIN[(ph[6] >> 12) & 4095] * 30) >> 14);
  st.ly[2] = hy + 250 + ((SIN[(ph[7] >> 12) & 4095] * 40) >> 14);
  st.li[2] = (st.fl * 120) >> 8;
  // the torch
  if (st.tn > 0) {
    const f = Math.floor((st.ta * 4096) / st.tn); // how far through its pass, 4096ths
    st.lx[3] = hx + st.tsx + (((st.tex - st.tsx) * f) >> 12);
    st.ly[3] = hy + st.tsy + (((st.tey - st.tsy) * f) >> 12);
    st.li[3] = (SIN[(f >> 1) & 4095] * 300) >> 14;
  } else st.li[3] = 0;
}

function step(st) {
  st.t++;
  for (let i = 0; i < 10; i++) st.ph[i] = (st.ph[i] + FREQ[i] * 977) | 0;
  // the hand: a damped spring toward a tilt it changes every few seconds
  if (--st.ht <= 0) {
    const r = rndInt(st, 8);
    if (r === 0) {
      // a rest: it holds the stone where it is
      st.tx = st.hx;
      st.ty = st.hy;
    } else {
      const reach = r < 3 ? 4200 : 2000;
      st.tx = rndInt(st, 2 * reach + 1) - reach;
      st.ty = rndInt(st, 2 * reach * 2 + 1) - reach * 2;
    }
    st.ht = 120 + rndInt(st, 400);
  }
  st.vx += ((st.tx - st.hx) >> 7) - ((st.vx * 20) >> 8);
  st.vy += ((st.ty - st.hy) >> 7) - ((st.vy * 20) >> 8);
  st.hx += st.vx >> 2;
  st.hy += st.vy >> 2;
  // the flame
  if (--st.fn <= 0) {
    st.ft = 150 + rndInt(st, 130);
    st.fn = 3 + rndInt(st, 7);
  }
  st.fl += (st.ft - st.fl) >> 2;
  // clouds pass the window
  if (--st.wn <= 0) {
    st.wt = 60 + rndInt(st, 150);
    st.wn = 180 + rndInt(st, 500);
  }
  st.wl += (st.wt - st.wl) >> 6;
  // the torch
  if (st.tn > 0) {
    if (++st.ta >= st.tn) {
      st.tn = 0;
      st.tq = 1500 + rndInt(st, 2700);
    }
  } else if (--st.tq <= 0) {
    const side = rndInt(st, 2) ? 1 : -1;
    st.tsx = side * (520 + rndInt(st, 200));
    st.tex = -side * (520 + rndInt(st, 200));
    st.tsy = rndInt(st, 900) - 450;
    st.tey = rndInt(st, 900) - 450;
    st.tn = 170 + rndInt(st, 90);
    st.ta = 0;
  }
  lamps(st);
}

function begin(st) {
  st.seed = rnd32() | 1;
  st.stone = (next(st) >>> 1) | 1;
  for (let i = 0; i < 10; i++) st.ph[i] = next(st) | 0;
  st.ht = 120 + rndInt(st, 300);
  st.tq = 600 + rndInt(st, 1800);
  st.fn = 0;
  // the bulb's star opens near the middle
  st.ph[0] = 0;
  st.ph[2] = 0;
  lamps(st);
}

export function update(dt, input, params) {
  if (!params.st) params.st = newState();
  const st = params.st;
  readKnobs(st, (input && input.knobValues) || [0, 2, 0, 0.06]);
  let us = Math.round(dt * 1e6);
  if (us > 100000) us = 100000;
  if (!st.init) {
    st.init = true;
    begin(st);
  }
  if (built !== st.stone) build(st.stone);
  st.tacc += us;
  while (st.tacc >= TICK) {
    st.tacc -= TICK;
    step(st);
  }
}

// -------- drawing --------

const ACT = new Int32Array(NF); // each family's strength this frame, Q12
const AK = new Int32Array(NF); // the families that show, in order
const LI = new Int32Array(NL);
const LX = new Int32Array(NL);
const LY = new Int32Array(NL);
const LC = new Int32Array(NL * 3);
const IW = new Int32Array(NL); // each lamp's ray scale
const CX = new Int32Array(NL); // the LED its star is centred on
const CY = new Int32Array(NL);
const ZC = new Int32Array(5 * 3);
const ZS = new Int32Array(5);
const GV = new Int32Array(16); // a needle's glint by its nibble at this Silk
const SHT = new Int32Array(5 * 256); // the sheen of the first two families' needles, by zone and their byte
const LB = new Uint8Array(3 * N); // the stars' light this frame; the LED clamps at 255, so it does too
const WT = new Int32Array(NF * 80); // what a ray is worth by showing family, needle nibble and zone
const GA = new Int32Array(17); // the glow on a grid 4 LEDs across and 8 down: the row above,
const GB = new Int32Array(17); // the row below,
const GR = new Int32Array(17); // and between them at this row
let D = 256; // the dome this frame
const WS = new Int32Array([4096, 4096, 4096, 6554, 6554, 6554]); // how broad each family's rays are, 4096ths
// the second set are platelets of another mineral, and their rays come out golden
const TINT = [256, 256, 256, 256, 256, 256, 256, 256, 256, 256, 204, 104, 256, 204, 104, 256, 204, 104];
let nl = 0; // lamps lit this frame

// the glow under the lamps along grid row j (every eighth row), at every fourth LED
function glowRow(dst, j) {
  const y = 8 * j > H - 1 ? H - 1 : 8 * j;
  const gyq = 16 * j - 127;
  for (let b = 0; b < 17; b++) {
    const x = 4 * b > W - 1 ? W - 1 : 4 * b;
    const m = (INVS[y * W + x] * D) >> 8;
    const gx = ((8 * b - 63) * m) >> 10;
    const gy = (gyq * m) >> 10;
    let glow = 0;
    for (let i = 0; i < nl; i++) {
      const dx = gx - LX[i];
      const dy = gy - LY[i];
      let d2 = dx * dx + dy * dy;
      if (d2 > 67108864) d2 = 67108864;
      const gi = d2 >> 9;
      if (gi < 512) glow += (GLOW[gi] * LI[i]) >> 8;
    }
    dst[b] = glow;
  }
}

function addLight(p, v, fr, fg, fb) {
  const q = 3 * p;
  let r = LB[q] + ((v * fr) >> 16);
  LB[q] = r > 255 ? 255 : r;
  r = LB[q + 1] + ((v * fg) >> 16);
  LB[q + 1] = r > 255 ? 255 : r;
  r = LB[q + 2] + ((v * fb) >> 16);
  LB[q + 2] = r > 255 ? 255 : r;
}

// where on the stone a lamp is mirrored, and the pinpoint there
function core(i) {
  let X = 0;
  let Y = 0;
  for (let r = 0; r < 3; r++) {
    let px = (X + 63) >> 1;
    let py = (Y + 127) >> 1;
    px = px < 0 ? 0 : px > W - 1 ? W - 1 : px;
    py = py < 0 ? 0 : py > H - 1 ? H - 1 : py;
    const m = (INVS[py * W + px] * D) >> 8;
    X = ((LX[i] * 1024) / m) | 0;
    Y = ((LY[i] * 1024) / m) | 0;
  }
  const cx = (X + 63) >> 1;
  const cy = (Y + 127) >> 1;
  CX[i] = cx;
  CY[i] = cy;
  const pc = (cx < 0 ? 0 : cx > W - 1 ? W - 1 : cx) + (cy < 0 ? 0 : cy > H - 1 ? H - 1 : cy) * W;
  const rad = ((20480 / ((INVS[pc] * D) >> 8)) | 0) + 1; // 40 of tilt, in LEDs, and a margin
  const li = LI[i];
  const fr = (li * LC[i * 3]) >> 5;
  const fg = (li * LC[i * 3 + 1]) >> 5;
  const fb = (li * LC[i * 3 + 2]) >> 5;
  const y0 = cy - rad < 0 ? 0 : cy - rad;
  const y1 = cy + rad > H - 1 ? H - 1 : cy + rad;
  const x0 = cx - rad < 0 ? 0 : cx - rad;
  const x1 = cx + rad > W - 1 ? W - 1 : cx + rad;
  for (let y = y0; y <= y1; y++)
    for (let x = x0; x <= x1; x++) {
      const p = y * W + x;
      if ((CZ[p] & 31) === 0) continue;
      const m = (INVS[p] * D) >> 8;
      const dx = ((2 * x + 1 - 64) * m >> 10) - LX[i];
      const dy = ((2 * y + 1 - 128) * m >> 10) - LY[i];
      const ci = (dx * dx + dy * dy) >> 4;
      if (ci >= CN) continue;
      addLight(p, CORE[ci], fr, fg, fb);
    }
}

// one ray: the line across the stone where the tilt, less the lamp's, is square to family k.
// Walked one column (or row) at a time: the crossing is found by stepping from the last one
// to where that projection changes sign, the falloff is read there, and the LEDs either side
// are lit by the projection, carried on from the crossing at its local slope.
function proj(p, x, y, nx, ny, c) {
  const m = (INVS[p] * D) >> 8;
  return (((2 * x + 1 - 64) * m) >> 10) * nx + (((2 * y + 1 - 128) * m) >> 10) * ny - c;
}

function ray(i, j) {
  const k = AK[j];
  const nx = NX[k];
  const ny = NY[k];
  const c = LX[i] * nx + LY[i] * ny;
  const iw = ((IW[i] * 4096) / WS[k]) | 0;
  const lim = ((((RN << 14) - 1) / iw) | 0) + 1 << 10; // a projection under this reads the ray
  const li = LI[i];
  const wt = j * 80;
  const plane = (k >> 1) * N;
  const hi = k & 1;
  const cols = (ny < 0 ? -ny : ny) >= (nx < 0 ? -nx : nx);
  const steps = cols ? W : H;
  const vmax = cols ? H - 1 : W - 1;
  const sv = cols ? W : 1; // a step across the walk, in the frame
  let e = cols ? CY[i] : CX[i];
  if (e < 0) e = 0;
  if (e > vmax - 1) e = vmax - 1;
  for (let u = 0; u < steps; u++) {
    const su = cols ? u : u * W;
    // the crossing: between e and e + 1
    let pa = cols ? proj(su + e * sv, u, e, nx, ny, c) : proj(su + e, e, u, nx, ny, c);
    let pb = cols ? proj(su + (e + 1) * sv, u, e + 1, nx, ny, c) : proj(su + e + 1, e + 1, u, nx, ny, c);
    if (pa !== 0 && pa < 0 === pb < 0) {
      const down = (pa < 0 ? -pa : pa) < (pb < 0 ? -pb : pb);
      let found = false;
      while (down ? e > 0 : e < vmax - 1) {
        if (down) {
          e--;
          pb = pa;
          pa = cols ? proj(su + e * sv, u, e, nx, ny, c) : proj(su + e, e, u, nx, ny, c);
          if (pa === 0 || pa < 0 !== pb < 0) {
            found = true;
            break;
          }
          if ((pa < 0 ? -pa : pa) >= (pb < 0 ? -pb : pb)) break;
        } else {
          e++;
          pa = pb;
          pb = cols ? proj(su + (e + 1) * sv, u, e + 1, nx, ny, c) : proj(su + e + 1, e + 1, u, nx, ny, c);
          if (pa === 0 || pa < 0 !== pb < 0) {
            found = true;
            break;
          }
          if ((pb < 0 ? -pb : pb) >= (pa < 0 ? -pa : pa)) break;
        }
      }
      if (!found) continue;
    }
    // the falloff, from the lamp's own mirror point
    const pe = su + e * sv;
    const m = (INVS[pe] * D) >> 8;
    const dx = (((2 * (cols ? u : e) + 1 - 64) * m) >> 10) - LX[i];
    const dy = (((2 * (cols ? e : u) + 1 - 128) * m) >> 10) - LY[i];
    const fi = (dx * dx + dy * dy) >> 9;
    if (fi >= 512) continue;
    const fl = (FALL[fi] * li) >> 8;
    const fr = (fl * ((LC[i * 3] * TINT[k * 3]) >> 8)) >> 8;
    const fg = (fl * ((LC[i * 3 + 1] * TINT[k * 3 + 1]) >> 8)) >> 8;
    const fb = (fl * ((LC[i * 3 + 2] * TINT[k * 3 + 2]) >> 8)) >> 8;
    const slope = pb - pa;
    // back from the crossing, then on past it
    for (let side = 0; side < 2; side++) {
      let v = side ? e + 1 : e;
      let pl = side ? pb : pa;
      for (let n = 0; n < 48 && v >= 0 && v <= vmax; n++) {
        const t = pl < 0 ? -pl : pl;
        if (t >= lim) break;
        const p = su + v * sv;
        const cz = CZ[p];
        if ((cz & 31) !== 0) {
          const nb = NM[plane + p];
          addLight(p, (RAY[((t >> 10) * iw) >> 14] * WT[wt + (hi ? nb >> 4 : nb & 15) * 5 + (cz >> 5)]) >> 8, fr, fg, fb);
        }
        if (side) {
          v++;
          pl += slope;
        } else {
          v--;
          pl -= slope;
        }
      }
    }
  }
}

export function draw(display, params) {
  if (!params.st || !params.st.init) update(0, null, params);
  const st = params.st;
  // Habit: the first family always, the next two from -1 to 0, the last three from 0 to 1
  const a1 = Math.min(4096, st.k1 + 4096);
  ACT[0] = 4096;
  ACT[1] = ACT[2] = a1;
  ACT[3] = ACT[4] = ACT[5] = Math.max(0, st.k1);
  // the first three families share the light; the second set adds its own
  const tot = ACT[0] + ACT[1] + ACT[2];
  const gain = Math.floor((4096 * 11264) / (tot + 3072));
  // the cat's eye: as the other families go, the one left draws a broader band
  WS[0] = 4096 + ((Math.max(0, -st.k1) * 18432) >> 12);
  // the second set of needles is coarser, so its rays are broader
  for (let k = 0; k < NF; k++) ACT[k] = (ACT[k] * gain) >> 12;
  // Silk
  const silk = st.k2; // 0..8192
  const dens = 256 + ((silk * 4096) >> 13); // how many of the four ranks show, 1024ths
  for (let n = 0; n < 16; n++) {
    let w = dens - (n >> 2) * 1024;
    if (w < 0) w = 0;
    if (w > 1024) w = 1024;
    GV[n] = ((n & 3) * w * 80) >> 10; // 0..240
  }
  const sheen = 16 + ((silk * 96) >> 13);
  const base = 6 + ((silk * 218) >> 13); // the smooth part of a ray
  const wide = 200 + ((silk * 112) >> 13); // ray width, 256ths of its own
  const milk = (silk * silk) >> 18; // 0..256
  // Dome
  const dj = st.k3 + 4096;
  const di = dj >> 10;
  const df = dj & 1023;
  D = DOMES[di] + (((DOMES[di + 1] - DOMES[di]) * df) >> 10);
  // Zoning
  const zq = (st.k4 + 4096) >> 5; // 0..256
  const zon = (zq * zq) >> 8;
  const zon2 = (zon * zon) >> 8;
  for (let z = 0; z < 5; z++) {
    for (let c = 0; c < 3; c++) {
      const b = BODY[c] + (((MILK[c] - BODY[c]) * milk) >> 8);
      const zc = ZCOL[z][c] + (((MILK[c] - ZCOL[z][c]) * milk) >> 8);
      ZC[z * 3 + c] = b + (((zc - b) * (z === 2 || z === 3 ? zon2 : zq)) >> 8);
    }
    ZS[z] = 256 + (((ZSILK[z] - 256) * zon) >> 8);
  }
  let na = 0;
  for (let k = 0; k < NF; k++) if (ACT[k] > 0) AK[na++] = k;
  for (let b = 0; b < 256; b++) {
    const v = ((GV[b & 15] + ((GV[b >> 4] * a1) >> 12)) * sheen) >> 8;
    for (let z = 0; z < 5; z++) SHT[z * 256 + b] = (v * ZS[z]) >> 8;
  }
  for (let j = 0; j < na; j++)
    for (let n = 0; n < 16; n++)
      for (let z = 0; z < 5; z++) WT[j * 80 + n * 5 + z] = ((base + ((GV[n] * ZS[z]) >> 8)) * ACT[AK[j]]) >> 12;
  // the stars
  LB.fill(0);
  nl = 0;
  for (let l = 0; l < NL; l++) {
    if (st.li[l] <= 0) continue;
    LX[nl] = st.lx[l];
    LY[nl] = st.ly[l];
    LI[nl] = st.li[l];
    LC[nl * 3] = LCOL[l][0];
    LC[nl * 3 + 1] = LCOL[l][1];
    LC[nl * 3 + 2] = LCOL[l][2];
    IW[nl] = Math.floor((64 * 1024 * 256) / (LW[l] * wide));
    core(nl);
    for (let j = 0; j < na; j++) ray(nl, j);
    nl++;
  }
  glowRow(GB, 0);
  for (let y = 0; y < H; y++) {
    const fy = y & 7;
    if (fy === 0) {
      GA.set(GB);
      glowRow(GB, (y >> 3) + 1);
    }
    for (let b = 0; b < 17; b++) GR[b] = (GA[b] * (8 - fy) + GB[b] * fy) >> 3;
    let gq = 0; // the glow here, in quarters, stepped along each 4-LED span
    let gd = 0;
    for (let x = 0; x < W; x++) {
      if ((x & 3) === 0) {
        gq = GR[x >> 2] << 2;
        gd = GR[(x >> 2) + 1] - GR[x >> 2];
      } else gq += gd;
      const p = y * W + x;
      const cz = CZ[p];
      const cov = cz & 31;
      let R = 0;
      let G = 0;
      let B = 0;
      if (cov > 0) {
        const z = cz >> 5;
        const glow = gq >> 2;
        // the body, lighter under the lamps, and the silk's sheen there
        const lit = RIM[p] + (glow >> 5);
        // the needles of the first two families catch it
        const sh = (SHT[((cz & 0xe0) << 3) | NM[p]] * (glow >> 4)) >> 10;
        const q = 3 * p;
        R = ((ZC[z * 3] * lit) >> 8) + ((sh * 5) >> 3) + LB[q];
        G = ((ZC[z * 3 + 1] * lit) >> 8) + ((sh * 3) >> 2) + LB[q + 1];
        B = ((ZC[z * 3 + 2] * lit) >> 8) + ((sh * 7) >> 3) + LB[q + 2];
        if (cov < 16) {
          // the rim, over the cloth
          const c = cloth(x, y);
          const k = 16 - cov;
          R = (R * cov + ((c * 30) >> 8) * k) >> 4;
          G = (G * cov + ((c * 26) >> 8) * k) >> 4;
          B = (B * cov + ((c * 32) >> 8) * k) >> 4;
        }
      } else {
        const c = RIM[p];
        R = (c * 30) >> 8;
        G = (c * 26) >> 8;
        B = (c * 32) >> 8;
      }
      display.setPixel(x, y, R > 255 ? 255 : R, G > 255 ? 255 : G, B > 255 ? 255 : B);
    }
  }
}
