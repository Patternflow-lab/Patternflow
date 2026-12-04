// ===== Patternflow pattern =====
// Title:   Seiche
// Family:  seiche
// Idea:    Wind has dropped on a closed tank of water laid down in bands of dye, and the whole body of it rocks end to end in standing waves that obey the real dispersion relation, so the surface tips up on one side and down on the other while every band bends with the water that carries it, deep bands barely, and under the still lines of the wave the bands only slide sideways.
// Author:  patternflow-lab
// Date:    2026-12-04
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: the seiche, a standing wave in an enclosed basin (François-Alphonse Forel on Lake Geneva, 1870s to 1890s, years from memory); linear water-wave theory with the dispersion relation w^2 = g k tanh(k h) and its particle displacements (Airy, Stokes, Lamb's Hydrodynamics, from memory); wind set-up of a lake surface; the layered dye of stratified tank experiments; the damped modes, the paddle and the drawing by Lagrangian label original, pattern round 342
// Round:   342
// ===============================
// @matrix 64x128
// @knobs Mode=1..5, Depth=0.9..2.4, Strata=4..12, Wind=-1..1
//
// Knob 1: Mode. Which standing wave the water rocks in, 1 to 5. At 1, the opening, the fundamental: the whole body tips from one end to the other with one still line down the middle. At 2 there are two humps and two still lines, at 5 five humps. Between whole numbers two neighbouring modes rock together, each at its share, so the picture glides from one pattern to the next. Every mode keeps ringing in the background, so turning the knob shows each at its current swing at once; the neighbours of the chosen mode show at about a quarter.
// Knob 2: Depth. How deep the water stands, 0.9 to 2.4: 39 LED, 86 LED at the opening, 103 LED. Shallow, the waves are slow (a swing of the fundamental takes 9.5 s at 0.9, 7.2 s at 2) and the bands tilt as a whole and slide a long way sideways; deep, the motion hugs the surface, the lower bands stay flat and mode 2 swings in 4.6 s.
// Knob 3: Strata. How many bands of dye the water holds, 4 at the opening and 12 at most, each in its own colour and in uneven thickness (the thinnest 5 LED at 12 bands in the deepest water). A band is never left under 2.4 LED: in shallow water the last ones are given up, so 0.9 holds 10 at most. More bands cut the water into finer stripes and show more of how it bends.
// Knob 4: Wind. A steady wind along the tank, from -1 (blowing left) to 1 (blowing right), 0.06 at the opening. It piles the water against the downwind end, and the surface at the two ends stands 11 to 14 LED off its rest level at the extremes. Turn it back and the tilted water is let go and rocks, mostly in the fundamental, until it settles level again.
//
// The picture. A glass tank seen from the side, the panel's width: two LED walls and a floor in steel blue, dark air above and the water below, laid down in bands of dye (coral, indigo, cream, teal, ochre, plum, aqua, violet, rose, pine, sand, night) with soft edges, darker with depth. The surface is a bright line two LED thick with a pale foam under it and a faint glow over it. Above each still line of a sounding mode a thin light climbs from the water. The dye does not stand still: each band swings between two hues, the edges between bands drift, streaks of lighter and darker dye creep along each band at a pace of their own, and a coarse grid of light moves over the water.
//
// The water. Each of six modes is a damped oscillator, w^2 = g k tanh(k h) with k = n pi / L, so the periods are not whole multiples of each other and the picture does not come round again. A mode's surface is a cos(k x), and the water below it moves by the exact linear field: up and down by a sinh(k (z + h)) / sinh(k h) profile, to and fro by a cosh(k (z + h)) / sinh(k h) one, so the motion dies away with depth and is purely sideways under a still line. Every LED is coloured by the dye that is there: the label it would have at rest, found from the displacement at the place the water came from. The water is drawn four times as high as the dispersion relation has it, so the bands bend through the whole column, and the sideways slide is divided by four to match.
//
// The pushes. About every 2.4 to 11.6 s a paddle at a random place along the tank, or a gust from one side, gives the modes a kick of random strength: a paddle excites each mode by the value of its cosine at that place, a gust the odd modes, mostly the first. The first mode loses its swing by a factor of e in 30 s, the sixth in 5.5 s, and the kicks are sized so each settles at about the same swing. The swings are held so that together they come to no more than 36 percent of the depth, the surface slope stays under 1 and no band folds over.
//
// The device twin, seiche.h, draws the same frames: the cosine and sine of every mode along the tank are tables of Q14 integers built at load, the depth profiles are Q12 tables rebuilt when Depth moves (from two exponentials a mode, not a sinh a row), the colours are a table indexed by the label in quarter LED, and the time is microseconds in 16.666 ms steps. The first update draws one 32-bit number for the dyes and then runs 60 s of water; each kick is four more, so a .h that draws esp_random() where this draws Math.random() matches it.

const W = 64;
const H = 128;
const L = 60; // inner width of the tank in LED, columns 2 to 61
const X0 = 2;
const YB = 126; // the floor starts at this row
const WALL_TOP = 8;
const NM = 6; // modes
const STEP_US = 16666;
const PRE_STEPS = 3600; // 60 s of water run before the first frame
const GRAV = 18; // px / s^2, a swing of the fundamental in deep water takes 6.5 s
const EXAG = 4; // the tank is drawn this much deeper than its true shape
const NV = 76; // the wandering variables: colours 0-11, streaks 12-23, their weights 24-35, light 36-63, edges 64-75
const LUT_N = 480; // label in quarter LED, from 20 LED above the surface to 100 below
const LOFF = 80;
const PI = Math.PI;

// cos (n pi x / L) at every quarter LED across the tank, and sin at each column's centre, in Q14
const CX = new Int16Array(NM * 241);
const SX = new Int16Array(NM * L);
for (let n = 0; n < NM; n++) {
  for (let j = 0; j <= 240; j++) CX[n * 241 + j] = Math.round(Math.cos(((n + 1) * PI * j) / 240) * 16384);
  for (let x = 0; x < L; x++) SX[n * L + x] = Math.round(Math.sin(((n + 1) * PI * (x + 0.5)) / L) * 16384);
}
// how much of a step each mode keeps, the size of a kick that lets every mode settle alike, and what a gust and the wind do to it
const DEC = new Float64Array(NM);
const KICK = new Float64Array(NM);
const GUST = [1, 0, 0.42, 0, 0.28, 0];
const SLOPE = [0.8, 0.9, 1, 1, 1, 1]; // the steepest surface each mode swings to
const CW = new Float64Array(NM);
for (let n = 0; n < NM; n++) {
  const f = 1 + 0.18 * n * n;
  DEC[n] = Math.exp((-f * STEP_US) / 30e6);
  KICK[n] = 0.86 * Math.sqrt(f);
  CW[n] = n % 2 === 0 ? (-8 / (PI * PI)) / ((n + 1) * (n + 1)) : 0;
}
// the beam over a still line: weight by height in quarter LED, 52 quarters (13 LED), squared
const FADE = new Uint8Array(81);
for (let h = 0; h < 52; h++) FADE[h] = Math.floor(((52 - h) * (52 - h) * 255) / 2704);
// the light on the water is a coarse grid, 4 nodes across and 7 down, read between its nodes:
// which node and how far along, for each column and each row
const CSEG = new Uint8Array(L), CFR = new Uint8Array(L), RSEG = new Uint8Array(H), RFR = new Uint8Array(H);
for (let x = 0; x < L; x++) {
  CSEG[x] = Math.floor(x / 20);
  CFR[x] = Math.floor(((x % 20) * 256) / 20);
}
for (let y = 0; y < H; y++) {
  RSEG[y] = Math.min(5, Math.floor(y / 21));
  RFR[y] = Math.min(255, Math.floor(((y - RSEG[y] * 21) * 256) / 21));
}
// one turn of cosine in 304 steps, Q14: the streaks of the dye are a sum of its first twelve
// harmonics, each with a weight that wanders
const COS304 = new Int16Array(304);
for (let i = 0; i < 304; i++) COS304[i] = Math.round(Math.cos((i * 2 * PI) / 304) * 16384);

// dye colours, top down for four bands and in the same order as more are added, and the
// colour each one slowly swings to and back (the same brightest channel, so the water keeps its light)
const DYE = [
  [236, 86, 64], [46, 38, 150], [250, 226, 168], [0, 150, 142], [206, 148, 34], [122, 32, 106],
  [126, 222, 210], [84, 84, 216], [232, 116, 148], [16, 98, 84], [230, 196, 96], [30, 22, 96],
];
const TWIN = [
  [236, 168, 56], [150, 40, 140], [250, 176, 190], [96, 150, 40], [206, 70, 60], [40, 60, 122],
  [190, 222, 126], [40, 170, 216], [232, 176, 70], [100, 98, 16], [230, 120, 150], [96, 22, 60],
];
// the creep of the streaks of each band: whole-turn rates a microsecond, no two alike
const RATE = [17, 13, 21, 15, 23, 11, 19, 14, 22, 12, 18, 16];
const WT = [10, 16, 8, 13, 7, 15, 9, 12, 8, 14, 10, 11]; // uneven thicknesses
const SKY = [52, 28, 78]; // at the water; the sky darkens to SKY_TOP
const SKY_TOP = [3, 3, 14];
const GLOW = [140, 120, 190];
const LINE = [236, 250, 255];
const FOAM = [190, 232, 255];
const BEAM = [255, 232, 170];
const WALL = [78, 100, 150];

// one 32-bit random draw; the twin's esp_random()
const rnd32 = () => Math.floor(Math.random() * 4294967296);

function newState() {
  return {
    primed: false, depth: -1, N: 0, dirty: true, m: 1,
    q: new Float64Array(NM), p: new Float64Array(NM), vq: new Float64Array(NM), vp: new Float64Array(NM), eq: new Float64Array(NM),
    RC: new Float64Array(NM), RS: new Float64Array(NM), amax: new Float64Array(NM), kx: new Float64Array(NM), kc: new Float64Array(NM),
    A: new Float64Array(NM), gn: new Float64Array(NM),
    Sq: new Int16Array(NM * H), CHq: new Int16Array(NM * H), dd16: new Int16Array(H),
    cl: new Int32Array(36), crp: new Int32Array(12), sgn: new Int32Array(12), STK: new Int16Array(608), V: new Int32Array(NV).fill(32768), rs: 1, GR: new Int32Array(28), RV: new Int32Array(4), LUT: new Uint8Array(LUT_N * 3), LUTO: new Uint8Array(LUT_N), BW: new Uint8Array(L), bq: new Int32Array(13),
    HW: 0, ys0: 0, EW: 0, cap: 0, gap: 1500000, acc: 0, fl: 0x2545f491, lutT: 0,
    ph: Uint32Array.from({ length: 12 }, (_, k) => Math.imul(k + 1, 0x9e3779b9) >>> 0),
  };
}

// everything that follows the water's depth: where the rest surface stands, each mode's
// frequency, and the profiles of the motion down the water
function rebuildDepth(st, depth) {
  const HW = 43 * depth;
  const hph = HW / EXAG;
  const ys0 = YB - HW;
  st.HW = HW;
  st.ys0 = ys0;
  st.EW = Math.min(28, 0.3 * HW);
  st.cap = Math.min(0.36 * HW, ys0 - 10);
  for (let y = 0; y < H; y++) st.dd16[y] = Math.floor(16 * (y + 0.5 - ys0) + 0.5);
  const yr = Math.max(0, Math.ceil(ys0 - 0.5));
  const dd0 = yr + 0.5 - ys0;
  for (let n = 0; n < NM; n++) {
    const k = ((n + 1) * PI) / L;
    const v = Math.exp(-2 * k * hph);
    const om = Math.sqrt((GRAV * k * (1 - v)) / (1 + v));
    const th = (om * STEP_US) / 1e6;
    st.RC[n] = DEC[n] * Math.cos(th);
    st.RS[n] = DEC[n] * Math.sin(th);
    st.kx[n] = k;
    st.kc[n] = ((k / EXAG) * (1 + v)) / (1 - v);
    st.amax[n] = Math.min(0.22 * HW, (SLOPE[n] * L) / ((n + 1) * PI));
    const kE = k / EXAG;
    const inv = 1 / (1 - v);
    const rho = Math.exp(-kE);
    const rinv = 1 / rho;
    let u = Math.exp(-kE * dd0);
    let w = v / u;
    for (let y = 0; y < H; y++) {
      let s, c;
      if (y < yr) {
        s = 1;
        c = (1 + v) * inv;
      } else {
        s = (u - w) * inv;
        c = (u + w) * inv;
        u *= rho;
        w *= rinv;
      }
      s = s < 0 ? 0 : s;
      st.Sq[n * H + y] = Math.floor(s * 4096 + 0.5);
      st.CHq[n * H + y] = Math.floor((c / EXAG) * 4096 + 0.5);
    }
  }
}

// the colour at each label: dye bands with soft edges, darker with depth, then the surface
// line, the foam under it and the glow over it
function buildLUT(st) {
  const HWq = Math.floor(st.HW * 256 + 0.5);
  const bq = st.bq;
  // as many bands as asked for, but none under 2.4 LED thick
  let N = st.N, total = 0, thin = 99;
  for (let i = 0; i < N; i++) total += WT[i];
  for (let i = 0; i < N; i++) thin = thin < WT[i] ? thin : WT[i];
  while (N > 2 && HWq * thin < 614 * total) {
    N--;
    total -= WT[N];
    thin = 99;
    for (let i = 0; i < N; i++) thin = thin < WT[i] ? thin : WT[i];
  }
  let cum = 0;
  for (let i = 0; i < N; i++) {
    bq[i] = Math.floor((HWq * cum) / total);
    cum += WT[i];
  }
  // the bands' edges wander a little and each band's colour swings, each on a clock of its own
  const cl = st.cl;
  for (let i = 0; i < N; i++) {
    let w = (st.V[i] - 16384) >> 8;
    w = w < 0 ? 0 : w > 255 ? 255 : w;
    cl[i * 3] = DYE[i][0] + (((TWIN[i][0] - DYE[i][0]) * w) >> 8);
    cl[i * 3 + 1] = DYE[i][1] + (((TWIN[i][1] - DYE[i][1]) * w) >> 8);
    cl[i * 3 + 2] = DYE[i][2] + (((TWIN[i][2] - DYE[i][2]) * w) >> 8);
  }
  for (let i = 1; i < N; i++) {
    const a = WT[i - 1] < WT[i] ? WT[i - 1] : WT[i];
    const amp = Math.floor((HWq * a * 115) / total) >> 8; // up to 0.45 of the thinner band
    let o = (amp * (st.V[64 + i] - 32768)) >> 15;
    o = o > amp ? amp : o < -amp ? -amp : o;
    bq[i] += o;
  }
  // the streaks of each band creep along at a pace of their own, alternate bands the opposite way,
  // and each band's streaks are strong or faint by a weight that wanders
  for (let i = 0; i < N; i++) {
    st.sgn[i] = 32 + ((st.V[24 + i] * 120) >> 16);
    const o = (((st.ph[i] >>> 16) * 304) >>> 16) % 304;
    st.crp[i] = (i & 1 ? 304 - o : o) + i * 61;
    if (st.crp[i] >= 304) st.crp[i] -= 304;
  }
  // the streaks: twelve harmonics with weights that wander, in quarter LED across 76 LED
  const STK = st.STK;
  for (let i = 0; i < 304; i++) {
    let t = 0;
    for (let k = 1; k <= 12; k++) t += ((st.V[11 + k] - 32768) * COS304[(k * i) % 304]) >> 14;
    t >>= 8;
    t = t > 256 ? 256 : t < -256 ? -256 : t;
    STK[i] = t;
    STK[i + 304] = t;
  }
  const LUT = st.LUT;
  for (let e = 0; e < LUT_N; e++) {
    const lam = (e - LOFF) * 64; // Q8 LED
    let r, g, b;
    if (lam < 0) {
      // over the water the entry is what is added to the sky
      const h = -lam;
      let gw = 0;
      if (h < 1536) {
        const t = Math.floor((1536 - h) / 6);
        gw = (((t * t) >> 8) * 120) >> 8;
      }
      r = (GLOW[0] * gw) >> 8;
      g = (GLOW[1] * gw) >> 8;
      b = (GLOW[2] * gw) >> 8;
    } else {
      r = cl[0]; g = cl[1]; b = cl[2];
      let lay = 0;
      for (let i = 1; i < N; i++) {
        let t = ((lam - bq[i] + 230) * 142) >> 8;
        t = t < 0 ? 0 : t > 256 ? 256 : t;
        if (t > 128) lay = i;
        const s = (t * t * (768 - 2 * t)) >> 16;
        r += ((cl[i * 3] - r) * s) >> 8;
        g += ((cl[i * 3 + 1] - g) * s) >> 8;
        b += ((cl[i * 3 + 2] - b) * s) >> 8;
      }
      st.LUTO[e] = lay;
      const l2 = lam > HWq ? HWq : lam;
      const f = 256 - Math.floor((l2 * 72) / HWq);
      r = (r * f) >> 8;
      g = (g * f) >> 8;
      b = (b * f) >> 8;
      if (lam >= 460 && lam < 1150) {
        const t = Math.floor(((1150 - lam) * 256) / 690);
        const w = (((t * t) >> 8) * 140) >> 8;
        r += ((FOAM[0] - r) * w) >> 8;
        g += ((FOAM[1] - g) * w) >> 8;
        b += ((FOAM[2] - b) * w) >> 8;
      }
    }
    // the line: lit from half a LED above the surface to 1.8 under it
    let lw = 0;
    if (lam >= -154 && lam < 0) lw = Math.floor(((lam + 154) * 256) / 154);
    else if (lam >= 0 && lam < 205) lw = 256;
    else if (lam >= 205 && lam < 460) lw = Math.floor(((460 - lam) * 256) / 255);
    if (lw > 0) {
      if (lam < 0) {
        r += (LINE[0] * lw) >> 8;
        g += (LINE[1] * lw) >> 8;
        b += (LINE[2] * lw) >> 8;
      } else {
        r += ((LINE[0] - r) * lw) >> 8;
        g += ((LINE[1] - g) * lw) >> 8;
        b += ((LINE[2] - b) * lw) >> 8;
      }
    }
    LUT[e * 3] = r > 255 ? 255 : r;
    LUT[e * 3 + 1] = g > 255 ? 255 : g;
    LUT[e * 3 + 2] = b > 255 ? 255 : b;
  }
}

// one 16.7 ms step of every mode: a damped rotation of (displacement, velocity / w); the
// wind's modes rotate about the level the wind holds the water at
function step(st) {
  const { q, p, vq, vp, eq, RC, RS } = st;
  for (let n = 0; n < NM; n++) {
    let a = q[n], b = p[n];
    q[n] = RC[n] * a + RS[n] * b;
    p[n] = -RS[n] * a + RC[n] * b;
    const e = eq[n];
    a = vq[n] - e;
    b = vp[n];
    vq[n] = e + RC[n] * a + RS[n] * b;
    vp[n] = -RS[n] * a + RC[n] * b;
  }
  // the dyes and the light wander: each variable is a mean-reverting walk (a correlation time
  // of about 34 s), three of them to a draw of a generator of their own
  let r = st.rs;
  for (let i = 0; i < NV; i += 3) {
    r ^= r << 13;
    r ^= r >>> 17;
    r ^= r << 5;
    r >>>= 0;
    for (let c = 0; c < 3 && i + c < NV; c++) {
      let n = (((r >>> (10 * c)) & 1023) - 512) * 2;
      let v = st.V[i + c];
      if (i + c >= 36 && i + c < 64) {
        // the light changes faster: about 8 s
        n = n * 2;
        v += n - ((v - 32768) >> 9);
      } else v += n - ((v - 32768) >> 11);
      st.V[i + c] = v < 0 ? 0 : v > 65535 ? 65535 : v;
    }
  }
  st.rs = r;
  st.gap -= STEP_US;
  if (st.gap <= 0) kick(st);
}

// a paddle or a gust: four draws
function kick(st) {
  const r1 = rnd32(), r2 = rnd32(), r3 = rnd32(), r4 = rnd32();
  st.gap = 2400000 + (r1 >>> 16) * 140;
  const j = (((r2 >>> 16) * 240) >> 16);
  const s = 0.55 + (r3 >>> 16) / 65536;
  const sg = r4 >>> 31 ? -1 : 1;
  const gust = ((r4 >>> 8) & 3) === 3;
  for (let n = 0; n < NM; n++) {
    const c = gust ? GUST[n] : CX[n * 241 + j] / 16384;
    st.p[n] += KICK[n] * s * sg * c;
  }
}

export function setup(params) {
  params.st = newState();
}

export function update(dt, input, params) {
  if (!params.st) params.st = newState();
  const st = params.st;
  const kv = (input && input.knobValues) || [1, 2, 4, 0.06];
  const mode = kv[0] < 1 ? 1 : kv[0] > 5 ? 5 : kv[0];
  const depth = kv[1] < 0.9 ? 0.9 : kv[1] > 2.4 ? 2.4 : kv[1];
  let N = Math.floor(kv[2] + 0.5);
  N = N < 4 ? 4 : N > 12 ? 12 : N;
  const wind = kv[3] < -1 ? -1 : kv[3] > 1 ? 1 : kv[3];
  st.m = mode;
  if (depth !== st.depth) {
    st.depth = depth;
    rebuildDepth(st, depth);
    st.dirty = true;
  }
  if (N !== st.N) {
    st.N = N;
    st.dirty = true;
  }
  for (let n = 0; n < NM; n++) st.eq[n] = wind * CW[n];
  if (!st.primed) {
    st.primed = true;
    st.rs = rnd32() | 1;
    for (let n = 0; n < NM; n++) st.vq[n] = st.eq[n];
    for (let i = 0; i < PRE_STEPS; i++) step(st);
  }
  const us = Math.round(dt * 1e6);
  st.fl = (st.fl + Math.imul(us, 3006)) >>> 0;
  for (let k = 0; k < 12; k++) st.ph[k] = (st.ph[k] + Math.imul(us, RATE[k])) >>> 0;
  st.lutT += us;
  if (st.dirty || st.lutT >= 66666) {
    buildLUT(st);
    st.dirty = false;
    st.lutT = 0;
  }
  st.acc += us;
  while (st.acc >= STEP_US) {
    st.acc -= STEP_US;
    step(st);
  }
}

export function draw(display, params) {
  if (!params.st || !params.st.primed) update(0, null, params);
  const st = params.st;
  const { A, gn, LUT, LUTO, BW, Sq, CHq, dd16, crp, STK, sgn } = st;

  // this frame's swing of each mode: the chosen modes by their shares, and the wind's
  let sumA = 0, sumS = 0, sumD = 0;
  for (let n = 0; n < NM; n++) {
    const d = Math.abs(n + 1 - st.m);
    const t = 1 - d / 1.5;
    const g = t <= 0 ? 0 : t * t * (3 - 2 * t);
    gn[n] = g;
    const a = st.amax[n] * g * st.q[n] + st.EW * st.vq[n];
    A[n] = a;
    const aa = a < 0 ? -a : a;
    sumA += aa;
    sumS += aa * st.kx[n];
    sumD += aa * st.kc[n];
  }
  let sc = 1;
  if (sumA * sc > st.cap) sc = st.cap / sumA;
  if (sumS * sc > 1) sc = 1 / sumS;
  if (sumD * sc > 0.7) sc = 0.7 / sumD;
  const act = [0, 0, 0, 0, 0, 0], Ai = [0, 0, 0, 0, 0, 0];
  let na = 0;
  for (let n = 0; n < NM; n++) {
    const ai = Math.floor(sc * A[n] * 16 + 0.5);
    if (ai !== 0) {
      act[na] = n;
      Ai[na] = ai;
      na++;
    }
  }

  // a light over each still line of each mode that is ringing
  BW.fill(0);
  for (let n = 0; n < NM; n++) {
    const R = Math.sqrt(st.q[n] * st.q[n] + st.p[n] * st.p[n]) * gn[n] * gn[n];
    let w = Math.floor(R * 330);
    if (w < 30) continue;
    w = w > 255 ? 255 : w;
    for (let j = 0; j <= n; j++) {
      const c = Math.floor(((j + 0.5) * L) / (n + 1) + 0.5);
      if (BW[c - 1] < w) BW[c - 1] = w;
      if (BW[c] < w) BW[c] = w;
    }
  }
  const ph = st.fl >>> 24;

  // the light grid, this frame
  const GR = st.GR, RV = st.RV;
  for (let i = 0; i < 28; i++) GR[i] = ((st.V[36 + i] - 32768) * 200) >> 15;

  const yFirst = Math.max(0, Math.floor(st.ys0 - sumA * sc) - 21);
  const sv = [0, 0, 0, 0, 0, 0], dh = [0, 0, 0, 0, 0, 0];
  const bc = [0, 0, 0, 0, 0, 0], bs = [0, 0, 0, 0, 0, 0];
  for (let k = 0; k < na; k++) {
    bc[k] = act[k] * 241;
    bs[k] = act[k] * L;
  }
  for (let y = 0; y < H; y++) {
    const wall = y >= WALL_TOP;
    if (y >= YB) {
      for (let x = 0; x < W; x++) display.setPixel(x, y, WALL[0], WALL[1], WALL[2]);
      continue;
    }
    // the sky darkens upwards, as the square of the height
    const sk = y < st.ys0 ? Math.floor(((y * 256) / st.ys0) ** 2 / 256) : 256;
    const sr = SKY_TOP[0] + (((SKY[0] - SKY_TOP[0]) * sk) >> 8);
    const sg = SKY_TOP[1] + (((SKY[1] - SKY_TOP[1]) * sk) >> 8);
    const sb = SKY_TOP[2] + (((SKY[2] - SKY_TOP[2]) * sk) >> 8);
    if (wall) {
      display.setPixel(0, y, WALL[0], WALL[1], WALL[2]);
      display.setPixel(1, y, WALL[0], WALL[1], WALL[2]);
      display.setPixel(62, y, WALL[0], WALL[1], WALL[2]);
      display.setPixel(63, y, WALL[0], WALL[1], WALL[2]);
    } else {
      display.setPixel(0, y, sr, sg, sb);
      display.setPixel(1, y, sr, sg, sb);
      display.setPixel(62, y, sr, sg, sb);
      display.setPixel(63, y, sr, sg, sb);
    }
    if (y < yFirst) {
      for (let x = 0; x < L; x++) display.setPixel(X0 + x, y, sr, sg, sb);
      continue;
    }
    const dd = dd16[y];
    {
      const ro = RSEG[y] * 4, rf = RFR[y];
      for (let c = 0; c < 4; c++) RV[c] = GR[ro + c] + (((GR[ro + 4 + c] - GR[ro + c]) * rf) >> 8);
    }
    for (let k = 0; k < na; k++) {
      const o = act[k] * H + y;
      sv[k] = (Ai[k] * Sq[o] + 2048) >> 12;
      dh[k] = (Ai[k] * CHq[o] + 2048) >> 12;
    }
    for (let x = 0; x < L; x++) {
      let xi = 0;
      for (let k = 0; k < na; k++) xi += dh[k] * SX[bs[k] + x];
      let j = 4 * x + 2 + (xi >> 16);
      j = j < 0 ? 0 : j > 240 ? 240 : j;
      let zi = 0;
      for (let k = 0; k < na; k++) zi += sv[k] * CX[bc[k] + j];
      const lam = dd + (zi >> 14);
      let idx = (lam >> 2) + LOFF;
      let r, g, b;
      if (idx < 0) {
        r = sr; g = sg; b = sb;
      } else {
        if (idx > LUT_N - 1) idx = LUT_N - 1;
        const o = idx * 3;
        r = LUT[o]; g = LUT[o + 1]; b = LUT[o + 2];
        if (idx < LOFF) {
          r += sr; g += sg; b += sb;
          r = r > 255 ? 255 : r;
          g = g > 255 ? 255 : g;
          b = b > 255 ? 255 : b;
        } else if (idx >= LOFF + 9) {
          const ly = LUTO[idx];
          const cs = CSEG[x];
          let f = 256 + ((STK[j + crp[ly]] * sgn[ly]) >> 8) + RV[cs] + (((RV[cs + 1] - RV[cs]) * CFR[x]) >> 8);
          f = f < 90 ? 90 : f > 380 ? 380 : f;
          r = (r * f) >> 8;
          g = (g * f) >> 8;
          b = (b * f) >> 8;
          r = r > 255 ? 255 : r;
          g = g > 255 ? 255 : g;
          b = b > 255 ? 255 : b;
        }
        const bw = BW[x];
        if (bw !== 0 && idx < LOFF) {
          const hq = LOFF - idx;
          const u = (hq * 9 - ph) & 255;
          const tri = u < 128 ? u * 2 : (255 - u) * 2;
          let i = (((FADE[hq] * bw) >> 8) * (110 + ((tri * 145) >> 8))) >> 8;
          r += (BEAM[0] * i) >> 8;
          g += (BEAM[1] * i) >> 8;
          b += (BEAM[2] * i) >> 8;
          r = r > 255 ? 255 : r;
          g = g > 255 ? 255 : g;
          b = b > 255 ? 255 : b;
        }
      }
      display.setPixel(X0 + x, y, r, g, b);
    }
  }
}
