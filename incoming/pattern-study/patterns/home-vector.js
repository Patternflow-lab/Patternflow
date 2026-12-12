// ===== Patternflow pattern =====
// Title:   Home Vector
// Family:  homevector
// Idea:    Walkers leave a glowing nest on winding paths and keep nothing but the running sum of their own steps, so when they turn back each one runs home along a ruler-straight line; the small errors in that sum make some lines miss and end in a widening spiral search, and now and then a gust carries everyone out sideways without their knowing, so they all run home to the same empty spot and search there together.
// Author:  patternflow-lab
// Date:    2026-12-12
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: original, pattern round 438; homing by path integration (Horst and Marie-Luise Mittelstaedt, 1980) and the systematic search of desert ants (Rüdiger Wehner and Mandyam Srinivasan, 1981), a walk summed step by step with an error in the sense of turning, run back along the sum
// Round:   438
// ===============================
// @matrix 64x128
// @knobs Veer=-1..1, Wander=0..4, Reach=-1..1, Nests=1..4
//
// Knob 1: Veer. How far each walker steers off the line its sum points along on the way home. It keeps re-aiming, so at 0 the homeward lines are straight spokes, and towards either end they curl into the nest as equiangular spirals, a pinwheel turning clockwise at 1 and anticlockwise at -1.
// Knob 2: Wander. How much the outward walk winds: at 0 not at all, so each walker goes out and comes back along the same ray; at 2 it meanders; at 4 it curls in tight loops close by the nest.
// Knob 3: Reach. How long a walker goes out before it turns home: at -1 short forays, a small bright rosette; at 0 about half the panel; at 1 long trips that run to the edges and come home from there.
// Knob 4: Nests. How many nests share the panel, one to four, each with its own walkers and its own star.

const W = 64;
const H = 128;
const N = W * H;
const NW = 16; // walkers
const TICK = 33333; // microseconds a step
const WARM = 360; // steps run before the first frame: 12 s
const VOUT = 180; // speeds, 256ths of an LED a step
const VHOME = 300;
const VSEEK = 170;
const PITCH = 768; // a search spiral widens by 3 LEDs a turn
const RMAX = 6144; // and gives up at 24 LEDs, going straight for the nest's glow
const REACH2 = 2304; // inside 3 LEDs of the nest a walker is home, in 16ths of an LED squared
const DEC = 65233; // what the trail keeps a step, 65536ths: a half-life of 5 s
const CUT = 10240; // and it ends at 40 of 255: under that a dim trail reads on the panel as a brown smudge, not light
const VMAX = 12743; // how far a walker veers on the way home at either end of Veer, 65536ths of a turn: 70 degrees
const BSPREAD = 3500; // each trip out is summed turned by its own error, about 5 degrees either way
const NOISE = 2000; // and every step by a little more, about 3 degrees
// a trail's strength out of 256 by what the walker is doing: out, home, searching, making for the glow
const LVL = [130, 255, 170, 120];
// walker colours, red, green and blue out of 255: amber, cyan, rose, lime, violet, coral, gold, sky
// prettier-ignore
const PAL = [255, 170, 40, 40, 220, 255, 255, 70, 160, 150, 255, 60, 160, 110, 255, 255, 110, 80, 255, 220, 60, 90, 170, 255];
const NPAL = 8;
// where the nests sit, LEDs, for one to four nests
// prettier-ignore
const NEST = [32, 64, 0, 0, 0, 0, 0, 0, 32, 36, 32, 92, 0, 0, 0, 0, 20, 30, 44, 64, 20, 98, 0, 0, 18, 28, 46, 40, 18, 88, 46, 100];
// how much the outward heading wanders a step, at nine places on Wander
const WANDER = [0, 700, 1500, 2400, 3400, 4600, 6200, 8200, 11000];
// how long a trip out lasts at least, in steps, at nine places on Reach; up to twice that
const TRIP = [24, 34, 48, 66, 90, 120, 160, 210, 270];
// and how much of that, out of 256, for one to four nests
const SHARE = [256, 200, 165, 145];
// the arctangent, 65536ths of a turn, of i/256 for i 0..256
// prettier-ignore
const ATN = [0, 41, 81, 122, 163, 204, 244, 285, 326, 367, 407, 448, 489, 529, 570, 610, 651, 692, 732, 773, 813, 854, 894, 935, 975, 1015, 1056, 1096, 1136, 1177, 1217, 1257, 1297, 1337, 1377, 1417, 1457, 1497, 1537, 1577, 1617, 1656, 1696, 1736, 1775, 1815, 1854, 1894, 1933, 1973, 2012, 2051, 2090, 2129, 2168, 2207, 2246, 2285, 2324, 2363, 2401, 2440, 2478, 2517, 2555, 2594, 2632, 2670, 2708, 2746, 2784, 2822, 2860, 2897, 2935, 2973, 3010, 3047, 3085, 3122, 3159, 3196, 3233, 3270, 3307, 3344, 3380, 3417, 3453, 3490, 3526, 3562, 3599, 3635, 3670, 3706, 3742, 3778, 3813, 3849, 3884, 3920, 3955, 3990, 4025, 4060, 4095, 4129, 4164, 4199, 4233, 4267, 4302, 4336, 4370, 4404, 4438, 4471, 4505, 4539, 4572, 4605, 4639, 4672, 4705, 4738, 4771, 4803, 4836, 4869, 4901, 4933, 4966, 4998, 5030, 5062, 5094, 5125, 5157, 5188, 5220, 5251, 5282, 5313, 5344, 5375, 5406, 5437, 5467, 5498, 5528, 5559, 5589, 5619, 5649, 5679, 5708, 5738, 5768, 5797, 5826, 5856, 5885, 5914, 5943, 5972, 6000, 6029, 6058, 6086, 6114, 6142, 6171, 6199, 6227, 6254, 6282, 6310, 6337, 6365, 6392, 6419, 6446, 6473, 6500, 6527, 6554, 6580, 6607, 6633, 6660, 6686, 6712, 6738, 6764, 6790, 6815, 6841, 6867, 6892, 6917, 6943, 6968, 6993, 7018, 7043, 7068, 7092, 7117, 7141, 7166, 7190, 7214, 7238, 7262, 7286, 7310, 7334, 7358, 7381, 7405, 7428, 7451, 7475, 7498, 7521, 7544, 7566, 7589, 7612, 7635, 7657, 7679, 7702, 7724, 7746, 7768, 7790, 7812, 7834, 7856, 7877, 7899, 7920, 7942, 7963, 7984, 8005, 8026, 8047, 8068, 8089, 8110, 8131, 8151, 8172, 8192];

// sine in Q15, 4096 steps a turn and one more, from a Taylor series in Q24 integers, so the twin builds the same table
const SIN = new Int32Array(4097);
{
  const ONE = 16777216;
  for (let i = 0; i <= 1024; i++) {
    const x = Math.floor((i * 26353590) / 1024);
    const x2 = Math.floor((x * x) / ONE);
    let t = ONE - Math.floor(x2 / 72);
    t = ONE - Math.floor(Math.floor((x2 * t) / ONE) / 42);
    t = ONE - Math.floor(Math.floor((x2 * t) / ONE) / 20);
    t = ONE - Math.floor(Math.floor((x2 * t) / ONE) / 6);
    SIN[i] = Math.min(32767, Math.floor((Math.floor((x * t) / ONE) + 256) / 512));
  }
  for (let j = 1; j <= 1024; j++) SIN[1024 + j] = SIN[1024 - j];
  for (let j = 1; j < 2048; j++) SIN[2048 + j] = -SIN[j];
  SIN[4096] = SIN[0];
}
// the sine of a in 65536ths of a turn, Q15, read between table steps
function sinQ(a) {
  a &= 65535;
  const i = a >> 4;
  const f = a & 15;
  return SIN[i] + (((SIN[i + 1] - SIN[i]) * f) >> 4);
}
const cosQ = (a) => sinQ(a + 16384);
// the direction of (x, y), 65536ths of a turn
function atan2Q(y, x) {
  const ax = x < 0 ? -x : x;
  const ay = y < 0 ? -y : y;
  if (ax === 0 && ay === 0) return 0;
  let a = ax >= ay ? ATN[((ay * 256) / ax) | 0] : 16384 - ATN[((ax * 256) / ay) | 0];
  if (x < 0) a = 32768 - a;
  if (y < 0) a = 65536 - a;
  return a & 65535;
}
// a nest's glow by the square of the distance, 16ths of an LED squared, out of 256
const GLOW = new Uint8Array(1024);
for (let i = 0; i < 1024; i++) {
  const v = Math.floor(61440 / (16 + (i >> 4))) - 640;
  GLOW[i] = v <= 0 ? 0 : Math.min(255, v >> 3);
}

const rnd32 = () => Math.floor(Math.random() * 4294967296) >>> 0;
function next(st) {
  let s = st.seed;
  s = (s ^ (s << 13)) >>> 0;
  s = (s ^ (s >>> 17)) >>> 0;
  s = (s ^ (s << 5)) >>> 0;
  st.seed = s;
  return s;
}
const rndInt = (st, n) => (((next(st) >>> 16) * n) >>> 16);
// three draws summed, about a bell, -3072..3069
const bell = (st) => rndInt(st, 2048) + rndInt(st, 2048) + rndInt(st, 2048) - 3072;

function newState() {
  return {
    seed: 1,
    init: false,
    tacc: 0,
    mode: new Int32Array(NW), // 0 out, 1 home, 2 searching, 3 making for the glow, 4 resting in the nest
    x: new Int32Array(NW), // where it is, 256ths of an LED
    y: new Int32Array(NW),
    hx: new Int32Array(NW), // where it believes it is from its nest, the sum of its steps
    hy: new Int32Array(NW),
    a: new Int32Array(NW), // heading
    bi: new Int32Array(NW), // this trip's error in its sense of turning
    timer: new Int32Array(NW),
    col: new Int32Array(NW),
    cx: new Int32Array(NW), // a search's centre, its angle and its radius
    cy: new Int32Array(NW),
    th: new Int32Array(NW),
    tt: new Int32Array(NW), // a search's radius, 256ths of an LED
    pulse: new Int32Array(4),
    nx: new Int32Array(4), // the nests now, 256ths of an LED
    ny: new Int32Array(4),
    pn: new Int32Array(8), // the nests' slow drift
    gust: 0,
    gt: 0,
    gx: 0,
    gy: 0,
    nn: 1,
    TR: new Uint16Array(N * 3), // the trail, 256ths
    OUT: new Uint8Array(N * 3),
    k1: 0,
    k2: 8192,
    k3: 0,
  };
}

function placeNests(st) {
  const base = (st.nn - 1) * 8;
  for (let i = 0; i < st.nn; i++) {
    st.nx[i] = NEST[base + i * 2] * 256 + ((sinQ(st.pn[i * 2] >> 8) * 1280) >> 15);
    st.ny[i] = NEST[base + i * 2 + 1] * 256 + ((sinQ(st.pn[i * 2 + 1] >> 8) * 2048) >> 15);
  }
}

function rest(st, i) {
  st.mode[i] = 4;
  st.timer[i] = 30 + rndInt(st, 90);
}

function init(st) {
  let s = rnd32();
  if (s === 0) s = 0x9e3779b9;
  st.seed = s;
  for (let p = 0; p < 8; p++) st.pn[p] = rndInt(st, 65536) << 8;
  placeNests(st);
  for (let i = 0; i < NW; i++) {
    st.col[i] = i % NPAL;
    rest(st, i);
    st.timer[i] = rndInt(st, 150);
  }
  st.gust = 1500 + rndInt(st, 1800);
  st.TR.fill(0);
}

// a value at nine places across a knob's range, read between them; t runs 0..4096
function lerp9(tab, t) {
  const p = t * 8;
  const i = p >> 12;
  if (i >= 8) return tab[8];
  return tab[i] + (((tab[i + 1] - tab[i]) * (p & 4095)) >> 12);
}

function step(st) {
  const { TR, OUT } = st;
  // the nests drift a few LEDs, each on its own slow beat
  for (let p = 0; p < 8; p++) st.pn[p] = (st.pn[p] + 1731 + p * 377) & 0xffffff;
  placeNests(st);
  for (let n = 0; n < 4; n++) st.pulse[n] = (st.pulse[n] * 241) >> 8;

  // now and then a gust carries everyone who is out 21 LEDs up or down the panel, where there is room,
  // over a second and a half, and nobody counts it
  if (st.gt > 0) st.gt--;
  else if (--st.gust <= 0) {
    st.gust = 1500 + rndInt(st, 1800);
    st.gt = 45;
    const ga = (rndInt(st, 2) === 0 ? 16384 : 49152) + rndInt(st, 10923) - 5461;
    st.gx = (cosQ(ga) * 120) >> 15;
    st.gy = (sinQ(ga) * 120) >> 15;
  }

  const veer = (st.k1 * VMAX) >> 12;
  const wander = lerp9(WANDER, st.k2 >> 2);
  // shorter where more nests share the panel, so each keeps a star of its own
  const trip = (lerp9(TRIP, (st.k3 + 4096) >> 1) * SHARE[st.nn - 1]) >> 8;

  for (let i = 0; i < NW; i++) {
    const n = i % st.nn;
    const nx = st.nx[n];
    const ny = st.ny[n];
    let m = st.mode[i];
    if (m === 4) {
      st.x[i] = nx;
      st.y[i] = ny;
      if (--st.timer[i] <= 0) {
        st.mode[i] = 0;
        st.a[i] = rndInt(st, 65536);
        st.bi[i] = (bell(st) * BSPREAD) >> 12;
        st.hx[i] = 0;
        st.hy[i] = 0;
        st.timer[i] = trip + rndInt(st, trip);
      }
      continue;
    }
    let v = VOUT;
    if (m === 0) {
      st.a[i] = (st.a[i] + ((bell(st) * wander) >> 12)) & 65535;
      if (--st.timer[i] <= 0) st.mode[i] = 1;
    } else if (m === 1) {
      // run back along the sum, re-aimed every step and veering by Veer, so at 0 a straight line and
      // off 0 an equiangular spiral into wherever the sum says home is
      st.a[i] = (atan2Q(-st.hy[i], -st.hx[i]) + veer) & 65535;
      // slowing to a quarter of the distance left, or a veering walker would circle it a step out for ever
      const ax = st.hx[i] < 0 ? -st.hx[i] : st.hx[i];
      const ay = st.hy[i] < 0 ? -st.hy[i] : st.hy[i];
      v = (ax > ay ? ax + (ay >> 1) : ay + (ax >> 1)) >> 2;
      v = v > VHOME ? VHOME : v < 40 ? 40 : v;
    } else if (m === 2) {
      // a spiral about where the sum said home was, widening 3 LEDs a turn and half its radius more,
      // so the loops open out as the search goes on
      const r = st.tt[i];
      const dth = ((VSEEK * 10430) / r) | 0;
      st.th[i] = (st.th[i] + dth) & 65535;
      st.tt[i] = r + (((PITCH + (r >> 1)) * dth) >> 16);
      const tx = st.cx[i] + ((cosQ(st.th[i]) * r) >> 15);
      const ty = st.cy[i] + ((sinQ(st.th[i]) * r) >> 15);
      st.a[i] = atan2Q(ty - st.y[i], tx - st.x[i]);
      if (r > RMAX) st.mode[i] = 3;
      v = VSEEK;
    } else {
      st.a[i] = atan2Q(ny - st.y[i], nx - st.x[i]);
      v = VHOME;
    }
    const a = st.a[i];
    let dx = (cosQ(a) * v) >> 15;
    let dy = (sinQ(a) * v) >> 15;
    // the step as the walker feels it, which is added to its sum: on the way out turned by the trip's
    // error, so the sum comes home wrong by that much of the distance, and always by a little noise
    const e = ((m === 0 ? st.bi[i] : 0) + ((bell(st) * NOISE) >> 12)) & 65535;
    const ce = cosQ(e);
    const se = sinQ(e);
    st.hx[i] += (dx * ce - dy * se) >> 15;
    st.hy[i] += (dx * se + dy * ce) >> 15;
    if (st.gt > 0) {
      dx += st.gx;
      dy += st.gy;
      if (m === 2) {
        st.cx[i] += st.gx;
        st.cy[i] += st.gy;
      }
    }
    let x = st.x[i] + dx;
    let y = st.y[i] + dy;
    if (x < 256 || x > 16128) {
      x = x < 256 ? 256 : 16128;
      if (m === 0) st.a[i] = (32768 - st.a[i]) & 65535;
    }
    if (y < 256 || y > 32512) {
      y = y < 256 ? 256 : 32512;
      if (m === 0) st.a[i] = (65536 - st.a[i]) & 65535;
    }
    st.x[i] = x;
    st.y[i] = y;
    const ex = (x - nx) >> 4;
    const ey = (y - ny) >> 4;
    const home = ex * ex + ey * ey < REACH2;
    if (m === 1) {
      const sx = st.hx[i] >> 4;
      const sy = st.hy[i] >> 4;
      if (sx * sx + sy * sy < 400) {
        // the sum says home: it is, or it searches here
        if (home) {
          rest(st, i);
          st.pulse[n] = 256;
          m = 4;
        } else {
          st.mode[i] = 2;
          st.cx[i] = x;
          st.cy[i] = y;
          st.th[i] = rndInt(st, 65536);
          st.tt[i] = 256;
          m = 2;
        }
      }
    } else if ((m === 2 || m === 3) && home) {
      rest(st, i);
      st.pulse[n] = 256;
      m = 4;
    }
    if (m === 4) continue;
    // its trail, two LEDs wide, as bright as what it is doing
    const lv = LVL[m];
    const c = st.col[i] * 3;
    const r8 = (PAL[c] * lv) >> 8;
    const g8 = (PAL[c + 1] * lv) >> 8;
    const b8 = (PAL[c + 2] * lv) >> 8;
    const px = (x - 128) >> 8;
    const py = (y - 128) >> 8;
    for (let v2 = 0; v2 < 2; v2++) {
      const yy = py + v2;
      if (yy < 0 || yy >= H) continue;
      for (let u = 0; u < 2; u++) {
        const xx = px + u;
        if (xx < 0 || xx >= W) continue;
        const p = (yy * W + xx) * 3;
        if (TR[p] < r8 << 8) TR[p] = r8 << 8;
        if (TR[p + 1] < g8 << 8) TR[p + 1] = g8 << 8;
        if (TR[p + 2] < b8 << 8) TR[p + 2] = b8 << 8;
      }
    }
  }

  // the trail fades, and the frame starts from it
  for (let p = 0; p < N * 3; p++) {
    let t = TR[p];
    if (t === 0) {
      OUT[p] = 0;
      continue;
    }
    t = (t * DEC) >>> 16;
    if (t < CUT) t = 0;
    TR[p] = t;
    OUT[p] = t >> 8;
  }
  // the nests glow, brighter as walkers come in
  for (let n = 0; n < st.nn; n++) {
    const lvl = 110 + ((st.pulse[n] * 146) >> 8);
    const cx = st.nx[n];
    const cy = st.ny[n];
    const x0 = (cx >> 8) - 7;
    const y0 = (cy >> 8) - 7;
    for (let yy = y0; yy <= y0 + 14; yy++) {
      if (yy < 0 || yy >= H) continue;
      const dy = (yy * 256 + 128 - cy) >> 4;
      for (let xx = x0; xx <= x0 + 14; xx++) {
        if (xx < 0 || xx >= W) continue;
        const dx = (xx * 256 + 128 - cx) >> 4;
        const d2 = (dx * dx + dy * dy) >> 4;
        if (d2 >= 1024) continue;
        const gl = (GLOW[d2] * lvl) >> 8;
        if (gl === 0) continue;
        const p = (yy * W + xx) * 3;
        const r = OUT[p] + gl;
        const g = OUT[p + 1] + ((gl * 236) >> 8);
        const b = OUT[p + 2] + ((gl * 200) >> 8);
        OUT[p] = r > 255 ? 255 : r;
        OUT[p + 1] = g > 255 ? 255 : g;
        OUT[p + 2] = b > 255 ? 255 : b;
      }
    }
  }
  // and each walker that is out shows as a bright head in its colour
  for (let i = 0; i < NW; i++) {
    if (st.mode[i] === 4) continue;
    const c = st.col[i] * 3;
    const r = (PAL[c] + 255) >> 1;
    const g = (PAL[c + 1] + 255) >> 1;
    const b = (PAL[c + 2] + 255) >> 1;
    const px = (st.x[i] - 128) >> 8;
    const py = (st.y[i] - 128) >> 8;
    for (let v2 = 0; v2 < 2; v2++) {
      const yy = py + v2;
      if (yy < 0 || yy >= H) continue;
      for (let u = 0; u < 2; u++) {
        const xx = px + u;
        if (xx < 0 || xx >= W) continue;
        const p = (yy * W + xx) * 3;
        OUT[p] = r;
        OUT[p + 1] = g;
        OUT[p + 2] = b;
      }
    }
  }
}

function readKnobs(st, kv) {
  st.k1 = Math.max(-4096, Math.min(4096, Math.floor(kv[0] * 4096)));
  st.k2 = Math.max(0, Math.min(16384, Math.floor(kv[1] * 4096)));
  st.k3 = Math.max(-4096, Math.min(4096, Math.floor(kv[2] * 4096)));
  st.nn = Math.max(1, Math.min(4, Math.floor(kv[3] + 0.5)));
}

export function update(dt, input, params) {
  if (!params.st) params.st = newState();
  const st = params.st;
  readKnobs(st, (input && input.knobValues) || [0, 2, 0, 1]);
  let us = Math.round(dt * 1e6);
  if (us > 100000) us = 100000;
  if (!st.init) {
    st.init = true;
    init(st);
    for (let k = 0; k < WARM; k++) step(st);
  }
  st.tacc += us;
  while (st.tacc >= TICK) {
    st.tacc -= TICK;
    step(st);
  }
}

export function draw(display, params) {
  if (!params.st || !params.st.init) update(0, null, params);
  const OUT = params.st.OUT;
  for (let y = 0; y < H; y++) {
    const row = y * W;
    for (let x = 0; x < W; x++) {
      const p = (row + x) * 3;
      display.setPixel(x, y, OUT[p], OUT[p + 1], OUT[p + 2]);
    }
  }
}
