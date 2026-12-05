// ===== Patternflow pattern =====
// Title:   Snap Domes
// Family:  snapdome
// Idea:    Seen from above, a steel plate is packed with hexagonally laid snap domes that each rest dished in or bulged out, and torches wandering under the plate heat them until a dome clicks over and shoves heat into its neighbours so the click runs on as an avalanche, then each dome clicks back only after it has cooled well below where it went, so the road of every torch stays written in bulged domes that go back one by one.
// Author:  patternflow-lab
// Date:    2026-12-05
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: original, pattern round 352; bistable snap-through domes (the metal dome of a tact switch, the bimetal snap disc of a thermostat) as threshold cells with a lower return threshold than switching threshold, and the tempering colours of steel as the colour of the temperature
// Round:   352
// ===============================
// @matrix 64x128
// @knobs Hysteresis=-1..1, Coupling=0..4, Torch=1..5, Flaw=0..1
//
// Knob 1: Hysteresis. How far below its switching temperature a dome has to cool before it clicks back, -1 to 1 and 0 when it opens. At -1 it clicks back at 82 to 93% of the temperature it went at, a second or two after the flame has left it, so a dome follows the torch and the plate keeps no road; at 0 it returns at 31 to 35%, about twelve seconds after the flame, and each torch trails a road of bulged domes behind it; at 1 it returns at 7 to 8%, the plate has to cool for half a minute before a dome lets go, and the bulged domes stand in big slow clumps.
// Knob 2: Coupling. How much heat a dome shares with its neighbours, 0 to 4 and 2 when it opens. Each click pushes a kick of heat into all six neighbours, from none at 0 to 29% of the switching temperature at 4, and the heat also seeps from dome to dome eleven times faster at 4 than at 0. At 0 the domes click one by one where the flame is; at 2 a click takes along the domes already warm round it; at 4 an avalanche runs through the whole warm halo of a torch in under a second and the halo is wide.
// Knob 3: Torch. How many torches wander under the plate and how wide each one is, 1 to 5 and 1 when it opens. One torch is a broad flame heating a patch 48 LED across; five are narrow ones heating patches 26 LED across, so five roads cross, share heat and click each other on. A fraction brings the next torch up slowly over two seconds.
// Knob 4: Flaw. The share of flawed domes, 0 to 1 and 0.06 when it opens. A weak dome switches at 55% of the temperature of a sound one, so it clicks first and starts an avalanche; a hard dome never clicks, so it stands dished in through any heat and the avalanche goes round it. At 0.06 there are about three weak and two hard; at 1 a third of the plate is weak and three in ten are hard, and the avalanches start everywhere and stop at the hard domes.
//
// The picture. The panel looks straight down at a steel plate with 153 domes on it in 18 staggered rows, 8 or 9 to a row, each about 8 LED across, touching its neighbours with a thin dark gap at the corners. A dome is a shaded spherical cap with the light at the upper left: bulged, it is bright at the upper left with a small glint and dark at the lower right; dished in, it is the other way about, dark at the upper left and bright at the lower right. The colour is the temperature of the dome by the tempering colours of steel: cold is a grey-blue silver, then pale straw, dark straw, bronze, purple and blue at the hottest, by a 256 step table. So a cold plate is silver dishes, and where a torch has been the bulged domes stand bronze and purple and cool back through straw to silver.
//
// The click. A dome clicks over the moment its temperature reaches its own switching temperature, which is hashed from the seed and varies 8% either way from dome to dome. It flattens for 0.09 s, flashes white and sends a thin white ring out from its middle past its rim, and it adds one kick of heat to each of its six neighbours. A dome that clicks back flashes less. A dome that has just clicked cannot click again for 0.32 s.
//
// The heat. Each dome keeps one temperature. Every 0.04 s a dome takes a share of the difference to each of its six neighbours, cools by about 8% a second, takes the kicks of the clicks of the last step and the heat of the torches. Clicks are found for all the domes before any heat moves, so an avalanche runs one ring of domes a step and never faster along one direction of the plate.
//
// The torches. A torch is a heat source whose power falls off with the square of the distance from its centre. It travels along a path made of four sines with slow periods that no two share (29, 43, 67 and 97 s for the first torch, other primes for the others), burns for 22 to 48 s, goes out over 3 s, and after 0.3 to 1.5 s dark lights again in another place with new phases drawn at random, so no road is ever walked twice. The power flickers by 12% with a period near 3 s, and the flame breathes 16% wider and narrower with a period of 37 to 59 s. Every half second to two seconds an ember leaves the flame, lands on a dome near it and warms it by 0.3 to 0.7 of a switching temperature, so the edge of a road is ragged. The plate has already been heated for a minute when it opens, and on until a torch has burned for 14 s, so the first frame is a plate with a flame on it and its road behind.
//
// The device twin, snap-domes.h, draws the same frames: every number is an integer, the sine is Bhaskara's rational formula, the shading tables are built with an integer square root, the clocks count microseconds and every random number is one 32-bit draw, so a .h that draws esp_random() where this draws Math.random() matches it frame for frame.

const W = 64;
const H = 128;
const NR = 18; // rows of domes
const N = 153; // 9 rows of 8 and 9 rows of 9
const NT = 5; // torches
const STEP_US = 40000; // the plate moves 25 times a second
const PRE_STEPS = 1500; // 60 s of plate made when the pattern opens
const RAMP_US = 3000000;
const REFRACT = 8; // steps a dome cannot click again after it clicks
const SNAP_MS = 90;
const COOL = 14; // 4096ths of its temperature a dome cools by a step
const PW = 100; // the heat a torch gives a dome at its centre in a step, at full power
const KAPPA = 700;
const T_MAX = 16383;
const HARD = 30000;

const clampi = (v, a, b) => (v < a ? a : v > b ? b : v);
const smooth = (t) => (t * t * (768 - 2 * t)) >> 16; // 0..256 to 0..256

// ---------------------------------------------------------------- tables
const SIN = new Int16Array(1024); // Q14, 1024 steps a turn (Bhaskara's rational formula)
for (let i = 0; i < 512; i++) {
  const q = i * (512 - i);
  const v = Math.floor((262144 * q) / (1310720 - 4 * q));
  SIN[i] = v;
  SIN[i + 512] = -v;
}
const isqrt = (n) => {
  let r = Math.floor(Math.sqrt(n));
  while (r * r > n) r--;
  while ((r + 1) * (r + 1) <= n) r++;
  return r;
};
function h32(a, b, c) {
  let h = (Math.imul(a, 374761393) + Math.imul(b, 668265263) + Math.imul(c, 2246822519)) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  h ^= h >>> 16;
  return h >>> 0;
}

// the dome lattice: 18 rows, even rows 8 domes at x = 4, 12 .. 60, odd rows 9 at x = 0, 8 .. 64 (half domes at the edges)
const CX = new Int16Array(N);
const CY = new Int16Array(N);
const NB = new Uint8Array(N * 6); // six neighbours of a dome, or the dome itself where the plate ends
const DOME = new Uint8Array(W * H); // the dome each LED belongs to: the nearest centre
const LOC = new Uint8Array(W * H); // where in its dome: 12 by 12 LED, row by 12 plus column
{
  const grid = new Int16Array(NR * 9).fill(-1);
  let n = 0;
  for (let r = 0; r < NR; r++) {
    const y = 4 + (((r * 240 + 17) / 34) | 0);
    const cols = r & 1 ? 9 : 8;
    for (let s = 0; s < cols; s++) {
      CX[n] = r & 1 ? 8 * s : 4 + 8 * s;
      CY[n] = y;
      grid[r * 9 + s] = n++;
    }
  }
  const at = (r, s) => (r < 0 || r >= NR || s < 0 || s >= (r & 1 ? 9 : 8) ? -1 : grid[r * 9 + s]);
  n = 0;
  for (let r = 0; r < NR; r++)
    for (let s = 0; s < (r & 1 ? 9 : 8); s++) {
      const list = r & 1 ? [at(r, s - 1), at(r, s + 1), at(r - 1, s - 1), at(r - 1, s), at(r + 1, s - 1), at(r + 1, s)] : [at(r, s - 1), at(r, s + 1), at(r - 1, s), at(r - 1, s + 1), at(r + 1, s), at(r + 1, s + 1)];
      for (let j = 0; j < 6; j++) NB[n * 6 + j] = list[j] < 0 ? n : list[j];
      n++;
    }
  for (let y = 0; y < H; y++)
    for (let x = 0; x < W; x++) {
      let best = 1 << 30;
      let bi = 0;
      for (let c = 0; c < N; c++) {
        const dx = 2 * x + 1 - 2 * CX[c];
        const dy = 2 * y + 1 - 2 * CY[c];
        const d2 = dx * dx + dy * dy;
        if (d2 < best) {
          best = d2;
          bi = c;
        }
      }
      const ix = (2 * x + 1 - 2 * CX[bi] + 11) >> 1;
      const iy = (2 * y + 1 - 2 * CY[bi] + 11) >> 1;
      DOME[y * W + x] = bi;
      LOC[y * W + x] = clampi(iy, 0, 11) * 12 + clampi(ix, 0, 11);
    }
}

// a dome as a spherical cap, painted out to 4.2 LED with a soft rim, lit from the upper left. Five shapes of it:
// 0 dished in, 1 bulged out, 2 flat (mid click), 3 a weak dome at rest, a shallow dish, 4 a hard dome, a deep dark one. Q8 throughout.
const NSEL = 5;
const RF = 1075; // 4.2 LED
const SGN = [-1, 1, 0, -1, -1];
const RSS = [1382, 1382, 1382, 2700, 1090]; // radius of the cap, 5.4 LED, 10.5 LED, 4.3 LED
const GAINS = [184, 256, 232, 214, 140]; // a dish is dimmer than a bulge
const GAPV = 7; // the dark gap between domes
const FLOOR = 60;
const LX = -107, LY = -159, LZ = 169; // the light, a unit vector
const HX = -59, HY = -87, HZ = 233; // half way between the light and the eye
const DF = new Uint8Array(NSEL * 144); // the brightness of a LED of a dome in its own colour
const SP = new Uint8Array(NSEL * 144); // the glint
const RAD = new Uint16Array(144); // distance from the dome's middle, Q8 LED
const FLP = new Uint8Array(144); // how strongly a click's flash lights it
for (let iy = 0; iy < 12; iy++)
  for (let ix = 0; ix < 12; ix++) {
    const loc = iy * 12 + ix;
    const dx2 = 2 * ix - 11;
    const dy2 = 2 * iy - 11;
    const rq = isqrt((dx2 * dx2 + dy2 * dy2) * 16384);
    RAD[loc] = rq;
    FLP[loc] = Math.max(80, 256 - ((rq * 150 / RF) | 0));
    const cov = clampi(RF + 128 - rq, 0, 256);
    const rc = Math.min(rq, RF);
    const dxq = dx2 * 128;
    const dyq = dy2 * 128;
    for (let sel = 0; sel < NSEL; sel++) {
      const sg = SGN[sel];
      const RS = RSS[sel];
      const zs = isqrt(RS * RS - rc * rc);
      let ndl, ndh;
      if (sg !== 0) {
        ndl = ((sg * (dxq * LX + dyq * LY) + zs * LZ) / RS) | 0;
        ndh = ((sg * (dxq * HX + dyq * HY) + zs * HZ) / RS) | 0;
      } else {
        ndl = LZ;
        ndh = HZ;
      }
      ndl = clampi(ndl, 0, 256);
      ndh = clampi(ndh, 0, 256);
      const diffuse = ((FLOOR + (((256 - FLOOR) * ndl) >> 8)) * GAINS[sel]) >> 8;
      const s2 = (ndh * ndh) >> 8;
      const s4 = (s2 * s2) >> 8;
      const s8 = (s4 * s4) >> 8;
      const s16 = (s8 * s8) >> 8;
      DF[sel * 144 + loc] = Math.min(255, (diffuse * cov + GAPV * (256 - cov)) >> 8);
      SP[sel * 144 + loc] = (((s16 * 217) >> 8) * cov) >> 8;
    }
  }
const FL = new Uint16Array(32); // a click's flash by age in 16 ms
const RP = new Uint16Array(16); // a ring's profile by distance in eighths of a LED
for (let i = 0; i < 32; i++) {
  const v = Math.min(256, (20 - i) * 13);
  FL[i] = i < 20 ? (v * v) >> 8 : 0;
}
for (let i = 0; i < 16; i++) {
  const v = (8 - i) * 32;
  RP[i] = i < 8 ? (v * v) >> 8 : 0;
}
// the temperature of steel as colour: grey-blue silver, straw, bronze, purple, blue
const COL = new Uint8Array(256 * 3);
{
  const K = [
    [0, 96, 108, 130],
    [48, 134, 144, 162],
    [84, 228, 208, 142],
    [110, 216, 168, 76],
    [140, 194, 116, 50],
    [168, 160, 62, 106],
    [204, 122, 62, 192],
    [238, 52, 102, 236],
    [255, 70, 150, 255],
  ];
  for (let i = 0; i < 256; i++) {
    let k = 0;
    while (k < 7 && i >= K[k + 1][0]) k++;
    const a = K[k];
    const b = K[k + 1];
    const t = ((i - a[0]) * 256) / (b[0] - a[0]) | 0;
    for (let c = 0; c < 3; c++) COL[i * 3 + c] = a[c + 1] + (((b[c + 1] - a[c + 1]) * t) >> 8);
  }
}
// temperature to colour step: a dome reaches bronze at its switching temperature and goes on to purple and blue the hotter it is driven
const TC = new Uint8Array(1024); // by T >> 4
for (let i = 0; i < 1024; i++) {
  const t = i << 4;
  TC[i] = t < 2400 ? ((t * 150) / 2400) | 0 : 150 + isqrt((((t - 2400) * 79) / 100) | 0);
}
// the torches' four path clocks, the flicker clock and the breathing clock: 2^32 / period in microseconds, periods of primes in seconds
const PS = 6;
const RATE = new Int32Array([
  148, 100, 64, 44, 1300, 116, // 29 43 67 97 and 37 s for the breath
  139, 91, 60, 43, 1390, 105, // 31 47 71 101, 41
  116, 81, 59, 42, 1480, 91, // 37 53 73 103, 47
  105, 73, 54, 40, 1570, 81, // 41 59 79 107, 53
  70, 52, 48, 39, 1660, 73, // 61 83 89 109, 59
]);

// one 32-bit random draw; the twin's esp_random()
const rnd32 = () => Math.floor(Math.random() * 4294967296);

function newState() {
  return {
    ready: false,
    seed: 0,
    T: new Int32Array(N),
    T2: new Int32Array(N),
    kick: new Int32Array(N),
    heat: new Int32Array(N),
    hi: new Int32Array(N),
    jt: new Uint8Array(N),
    kind: new Uint8Array(N),
    hh: new Uint32Array(N),
    sg: new Uint8Array(N),
    dw: new Uint8Array(N),
    age: new Int32Array(N).fill(4000),
    amp: new Uint8Array(N),
    ph: new Uint32Array(NT * PS),
    tl: new Int32Array(NT),
    tgap: new Int32Array(NT),
    thold: new Int32Array(NT),
    tlen: new Int32Array(NT),
    m16: new Int32Array(NT),
    sk: new Int32Array(NT).fill(10),
    acc: 0,
    q1: 0, q2: 0, q3: 16, q4: -1,
    loR: 90, kappa: 0, kd: 2, rad: 24,
    br: new Int32Array(N), bg: new Int32Array(N), bb: new Int32Array(N), sel: new Uint8Array(N),
    fw: new Int32Array(N), rr: new Int32Array(N), ra: new Int32Array(N),
  };
}

// a torch lights again: new phases for its path, a dark gap, then 22 to 48 s of flame
function relight(st, k) {
  for (let i = 0; i < 4; i++) st.ph[k * PS + i] = rnd32();
  st.ph[k * PS + 5] = rnd32();
  const gap = 300000 + (rnd32() >>> 22) * 1200;
  const hold = 22000000 + (rnd32() >>> 20) * 6350;
  st.tgap[k] = gap;
  st.thold[k] = hold;
  st.tlen[k] = gap + 2 * RAMP_US + hold;
  st.tl[k] = 0;
}

// the switching temperatures: 9% either way by hash, a weak dome at 55%, a hard one never
function flaws(st) {
  const pwQ = (st.q4 * 90) >> 6;
  const phQ = (st.q4 * 77) >> 6;
  for (let c = 0; c < N; c++) {
    const h = st.hh[c];
    const u1 = h & 255;
    const u2 = (h >>> 8) & 255;
    const u3 = (h >>> 16) & 255;
    let base = 2200 + ((u1 * 400) >> 8);
    st.kind[c] = 0;
    if (u2 < pwQ) {
      base = (base * 141) >> 8;
      st.kind[c] = 1;
    } else if (u2 >= 256 - phQ) {
      base = HARD;
      st.kind[c] = 2;
    }
    st.hi[c] = base;
    st.jt[c] = 226 + ((u3 * 30) >> 8);
  }
}

function knobs(st, kv) {
  const q1 = clampi(Math.floor(kv[0] * 64 + 0.5), -64, 64);
  const q2 = clampi(Math.floor(kv[1] * 16 + 0.5), 0, 64);
  const q3 = clampi(Math.floor(kv[2] * 16 + 0.5), 16, 80);
  const q4 = clampi(Math.floor(kv[3] * 64 + 0.5), 0, 64);
  st.q3 = q3;
  st.loR = 90 - (((q1 < 0 ? 148 : 70) * q1) >> 6);
  st.kappa = (q2 * q2 * KAPPA) >> 12;
  st.kd = 1 + ((q2 * 10) >> 6);
  const r = 24 - (((q3 - 16) * 11) >> 6);
  st.rad = r;
  if (q4 !== st.q4 && st.ready) {
    st.q4 = q4;
    flaws(st);
  }
  st.q4 = q4;
}

// one step of the plate, 0.04 s
function step(st) {
  const T = st.T, T2 = st.T2, kick = st.kick, heat = st.heat, sg = st.sg, dw = st.dw, hi = st.hi, jt = st.jt, age = st.age, amp = st.amp;

  // the torches: where they are and what they give
  heat.fill(0);
  const lim = (STEP_US * 2147) >> 16;
  for (let k = 0; k < NT; k++) {
    st.tl[k] += STEP_US;
    if (st.tl[k] >= st.tlen[k]) relight(st, k);
    for (let i = 0; i < PS; i++) st.ph[k * PS + i] = (st.ph[k * PS + i] + Math.imul(STEP_US, RATE[k * PS + i])) >>> 0;
    const tgt = clampi(st.q3 - 16 * k, 0, 16) * 4096;
    st.m16[k] += clampi(tgt - st.m16[k], -lim, lim);
    const t = st.tl[k];
    const t1 = st.tgap[k];
    const t2 = t1 + RAMP_US;
    const t3 = t2 + st.thold[k];
    let env;
    if (t < t1) env = 0;
    else if (t < t2) env = smooth(((t - t1) * 256 / RAMP_US) | 0);
    else if (t < t3) env = 256;
    else env = 256 - smooth(((t - t3) * 256 / RAMP_US) | 0);
    const a = ((st.m16[k] >> 8) * env) >> 8;
    if (a <= 0) continue;
    const pw = (((PW * a) >> 8) * (224 + ((32 * SIN[st.ph[k * PS + 4] >>> 22]) >> 14))) >> 8;
    const px = 32 + ((20 * SIN[st.ph[k * PS] >>> 22]) >> 14) + ((8 * SIN[st.ph[k * PS + 1] >>> 22]) >> 14);
    const py = 64 + ((44 * SIN[st.ph[k * PS + 2] >>> 22]) >> 14) + ((16 * SIN[st.ph[k * PS + 3] >>> 22]) >> 14);
    // the flame breathes, 16% wider and narrower
    const rk = (st.rad * (256 + ((41 * SIN[st.ph[k * PS + 5] >>> 22]) >> 14))) >> 8;
    const R2 = rk * rk;
    for (let c = 0; c < N; c++) {
      const dx = CX[c] - px;
      const dy = CY[c] - py;
      const d2 = dx * dx + dy * dy;
      if (d2 >= R2) continue;
      const q = (((R2 - d2) << 12) / R2) | 0;
      heat[c] += ((((pw * ((q * q) >> 12)) >> 12) * (T_MAX - T[c])) >> 14);
    }
    // an ember thrown off the flame lands on a dome round it and warms it by 0.3 to 0.7 of a switching temperature
    if (--st.sk[k] <= 0) {
      const r = rnd32();
      st.sk[k] = 12 + (r >>> 27);
      const sx = clampi(px + (((((r & 63) - 32) * st.rad) * 5) >> 7), 0, W - 1);
      const sy = clampi(py + (((((r >>> 6) & 63) - 32) * st.rad * 5) >> 7), 0, H - 1);
      const d = DOME[sy * W + sx];
      const v = T[d] + 700 + ((r >>> 16) & 1023);
      T[d] = v > T_MAX ? T_MAX : v;
    }
  }

  // the clicks, found from the temperatures as they stood
  for (let c = 0; c < N; c++) {
    if (dw[c] < 255) dw[c]++;
    if (dw[c] < REFRACT) continue;
    if (!sg[c]) {
      if (T[c] >= hi[c]) {
        sg[c] = 1;
        dw[c] = 0;
        age[c] = 0;
        amp[c] = 255;
        for (let j = 0; j < 6; j++) {
          const n = NB[c * 6 + j];
          if (n !== c) kick[n] += st.kappa;
        }
      }
    } else {
      const lo = ((((hi[c] * st.loR) >> 8) * jt[c]) >> 8);
      if (T[c] < lo) {
        sg[c] = 0;
        dw[c] = 0;
        age[c] = 0;
        amp[c] = 140;
      }
    }
  }

  // the heat
  const kd = st.kd;
  for (let c = 0; c < N; c++) {
    const t = T[c];
    let s = 0;
    for (let j = 0; j < 6; j++) s += T[NB[c * 6 + j]] - t;
    let nt = t + ((kd * s) >> 8) - ((t * COOL + 4095) >> 12) + kick[c] + heat[c];
    kick[c] = 0;
    T2[c] = nt < 0 ? 0 : nt > T_MAX ? T_MAX : nt;
  }
  st.T = T2;
  st.T2 = T;
}

function burning(st) {
  for (let k = 0; k < NT; k++) {
    if (st.q3 - 16 * k < 16) continue;
    const t = st.tl[k] - st.tgap[k] - RAMP_US;
    if (t >= 14000000 && t < st.thold[k] - 3000000) return true;
  }
  return false;
}

function begin(st) {
  st.ready = true;
  st.seed = rnd32() | 0;
  for (let c = 0; c < N; c++) st.hh[c] = h32(c, st.seed, 91);
  flaws(st);
  for (let k = 0; k < NT; k++) {
    relight(st, k);
    st.tl[k] = (st.tlen[k] >> 12) * (rnd32() >>> 20);
    st.ph[k * PS + 4] = rnd32();
    st.m16[k] = clampi(st.q3 - 16 * k, 0, 16) * 4096;
  }
  for (let i = 0; i < PRE_STEPS; i++) step(st);
  // and on until a torch that is wanted has been burning for 14 s, so the plate opens with a flame on it and a road behind
  for (let i = 0; i < 3000 && !burning(st); i++) step(st);
  st.age.fill(4000);
  st.acc = 0;
}

export function setup(params) {
  params.st = newState();
}

export function update(dt, input, params) {
  if (!params.st) params.st = newState();
  const st = params.st;
  const kv = (input && input.knobValues) || [0, 2, 1, 0.06];
  knobs(st, kv);
  const us = Math.round(dt * 1e6);
  if (!st.ready) {
    begin(st);
    return;
  }
  const dq = us >> 10;
  const age = st.age;
  for (let c = 0; c < N; c++) {
    const a = age[c] + dq;
    age[c] = a > 4000 ? 4000 : a;
  }
  st.acc += us;
  while (st.acc >= STEP_US) {
    st.acc -= STEP_US;
    step(st);
  }
}

export function draw(display, params) {
  if (!params.st || !params.st.ready) update(0, null, params);
  const st = params.st;
  const T = st.T, sg = st.sg, age = st.age, amp = st.amp;

  // each dome's colour, shape and flash this frame
  const br = st.br, bg = st.bg, bb = st.bb, sel = st.sel, fw = st.fw, rr = st.rr, ra = st.ra;
  for (let c = 0; c < N; c++) {
    const k = TC[T[c] >> 4] * 3;
    br[c] = COL[k];
    bg[c] = COL[k + 1];
    bb[c] = COL[k + 2];
    const a = age[c];
    sel[c] = a < SNAP_MS ? 2 : sg[c] ? 1 : st.kind[c] === 1 ? 3 : st.kind[c] === 2 ? 4 : 0;
    if (a < 420) {
      fw[c] = (FL[a >> 4] * amp[c]) >> 8;
      rr[c] = a << 2;
      ra[c] = (amp[c] * (420 - a)) / 420 | 0;
    } else {
      fw[c] = 0;
      ra[c] = 0;
    }
  }

  for (let y = 0; y < H; y++)
    for (let x = 0; x < W; x++) {
      const p = y * W + x;
      const d = DOME[p];
      const l = LOC[p];
      const o = sel[d] * 144 + l;
      const df = DF[o];
      const sp = SP[o];
      let r = (br[d] * df) >> 8;
      let g = (bg[d] * df) >> 8;
      let b = (bb[d] * df) >> 8;
      r += ((255 - r) * sp) >> 8;
      g += ((255 - g) * sp) >> 8;
      b += ((255 - b) * sp) >> 8;
      if (ra[d] > 0) {
        let w = (fw[d] * FLP[l]) >> 8;
        let e = RAD[l] - rr[d];
        if (e < 0) e = -e;
        e >>= 5;
        if (e < 8) {
          const v = (RP[e] * ra[d]) >> 8;
          if (v > w) w = v;
        }
        r += ((255 - r) * w) >> 8;
        g += ((255 - g) * w) >> 8;
        b += ((255 - b) * w) >> 8;
      }
      display.setPixel(x, y, r, g, b);
    }
}
