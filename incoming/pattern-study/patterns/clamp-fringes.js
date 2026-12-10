// ===== Patternflow pattern =====
// Title:   Clamp Fringes
// Family:  polarization
// Idea:    A clear plastic sheet squeezed by clamps along its edges, seen through polarizers and a tint plate, so that every clamp raises nested rings of interference colour that crowd toward its tip, the rings crawl outward and back as the clamps tighten and let go, a clamp now and then slides to a new place or lets go altogether, and turning the analyzer swaps the blue and the yellow sides of every ring.
// Author:  patternflow-lab
// Date:    2026-12-10
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: Photoelasticity (David Brewster, 1816); the stress of a point load on an edge is the Flamant solution (Alfred Flamant, 1892); the tint plate is the full-wave plate of the polarizing microscope
// Round:   390
// ===============================
// @matrix 64x128
// @knobs Clamps=-1..1, Analyzer=0..4, Order=-1..1, Plate=0..1
//
// Knob 1: Clamps. How many clamps squeeze the sheet. At -1 two, to begin with one on the top edge and one on the bottom; at 0, the opening, five, one more on each side; at 1 eight. A clamp past the count fades in as the number grows. A clamp that lets go is set down again on another edge, so the layout does not stay.
// Knob 2: Analyzer. Which way the polarizers face. At 0 the rings are blue on the side toward the clamp and yellow on the side across; turning it to either end swings that round until the sides trade places and black lines of equal stress direction sweep across the sheet.
// Knob 3: Order. How hard the sheet shows its stress. At -1 the first ring stands 14 LEDs out from a clamp; at 0, the opening, 31; at 1 48, with five rings crowding a clamp.
// Knob 4: Plate. The tint plate in the light. At 0 none, so the sheet is dark and the rings are bright on black; at 0.73 the full-wave plate turns the whole sheet magenta and sets the rings blue and yellow; at 1 a thicker plate turns it blue-green.

const W = 64;
const H = 128;
const NPX = W * H;
const NL = 8; // clamps
const NB = 128; // the base table is NB by NB
const KT = 32768; // the base table's scale, so a stress of 1 / r LED reads KT / r
const RC2 = 25; // a clamp has a pad: distances are softened by this much squared
const WIN2 = 1296; // and the stress fades with distance squared over this, so the far side of the sheet rests

// sine in Q14, 1024 steps a turn, from Bhaskara's rational approximation in integers
const SIN = new Int32Array(1024);
for (let i = 0; i < 512; i++) {
  const v = i * (512 - i);
  const q = Math.floor((v * 262144) / (1310720 - 4 * v));
  SIN[i] = q;
  SIN[i + 512] = -q;
}

let rs = 1;
const rnd = () => {
  rs = (rs ^ (rs << 13)) >>> 0;
  rs = (rs ^ (rs >>> 17)) >>> 0;
  rs = (rs ^ (rs << 5)) >>> 0;
  return rs;
};
const rnd32 = () => Math.floor(Math.random() * 4294967296);

function hash(x, y, s) {
  let h = Math.imul(x, 0x27d4eb2d) ^ Math.imul(y, 0x165667b1) ^ Math.imul(s, 0x9e3779b1);
  h = Math.imul(h ^ (h >>> 15), 0x85ebca6b);
  h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35);
  return (h ^ (h >>> 16)) >>> 0;
}

// value noise on a PX by PY grid, 0 to 255
function vnoise(gx, gy, s) {
  const ix = gx >> 8, iy = gy >> 8;
  let fx = gx & 255, fy = gy & 255;
  fx = (fx * fx * (768 - 2 * fx)) >> 16;
  fy = (fy * fy * (768 - 2 * fy)) >> 16;
  const a = hash(ix, iy, s) & 255, b = hash(ix + 1, iy, s) & 255;
  const c = hash(ix, iy + 1, s) & 255, d = hash(ix + 1, iy + 1, s) & 255;
  const top = a * (256 - fx) + b * fx;
  const bot = c * (256 - fx) + d * fx;
  return (top * (256 - fy) + bot * fy) >> 16;
}

// floor(n / d) for d > 0, rounded to nearest, in integers that stay exact
function divRound(n, d) {
  return Math.floor((2 * n + d) / (2 * d));
}

// ---- tables that never change ----
const TRE = new Int16Array(NB * NB); // the stress of a unit clamp at u along its edge and v in from it, real part, [u][v]
const TIM = new Int16Array(NB * NB); // and imaginary part
const FT = new Int16Array(H * 127); // the base table turned to the analyzer, for clamps on the top and bottom: [v][u + 63]
const FS = new Int16Array(255 * 64); // and for clamps on the sides: [u + 127][v]
const PAL = new Uint32Array(1024); // interference colour by retardation, 4 nm a step
const RRE = new Int8Array(NPX); // the frozen-in stress of the moulding, real part
const RIM = new Int8Array(NPX); // and imaginary part
const SMO = new Int32Array(257); // a clamp's slide, Q12
const BEL = new Int32Array(257); // how far a clamp slackens in the middle of a slide, Q8
const CRE = new Int32Array(256); // how the plastic creeps back after a slide, Q8, 16 ms a step
const REL = new Int32Array(320); // a clamp's let-go and tightening, Q8, 16 ms a step
const GSQ = new Int32Array(256); // the swell when every clamp is tightened at once, Q8, 32 ms a step
const BRATE = [9873, 7421, 12011, 8317, 6803, 10459, 7919, 11273];
const BPH = [0, 311, 702, 119, 512, 901, 233, 620];
const ERATE = [1428, 1100, 945, 1266, 808, 1002, 1137, 849]; // the slow swell each clamp's breathing rides, 47 to 83 s a turn
const EPH = [410, 85, 770, 230, 620, 5, 950, 505];
const EDGE = [0, 1, 2, 3, 0, 1, 2, 3]; // where each clamp starts: top, bottom, left, right
const LEN = [64, 64, 128, 128]; // the length of each kind of edge
const POS0 = [22, 41, 50, 78, 48, 13, 100, 26];

const acc = new Int32Array(W);
let built = false;

function buildBase() {
  // u across and v in from the edge, both from the centre of an LED to the clamp's, so a row's centre is half an LED in: worked in half LEDs
  for (let u = 0; u < NB; u++) {
    for (let v = 0; v < NB; v++) {
      const uu = 2 * u, vv = 2 * v + 1;
      const s = uu * uu + vv * vv + 4 * RC2;
      const s2 = s * s;
      const re = divRound(2 * vv * (uu * uu - vv * vv) * KT, s2);
      const im = divRound(4 * uu * vv * vv * KT, s2);
      const wd = 4 * WIN2 + uu * uu + vv * vv;
      TRE[u * NB + v] = divRound(re * 4 * WIN2, wd);
      TIM[u * NB + v] = divRound(im * 4 * WIN2, wd);
    }
  }
}

// retardation to colour: three wavelengths of white light, washed out toward the high orders
function ic(d, lam) {
  const ph = ((d * 1024) / lam) | 0;
  return (16384 - SIN[(ph + 256) & 1023]) >> 1;
}
function buildPalette() {
  for (let i = 0; i < 1024; i++) {
    const d = i * 4 + 2;
    let r = ic(d, 640), g = ic(d, 545), b = ic(d, 460);
    let mix = d < 1400 ? 0 : (((d - 1400) * 256) / 2400) | 0;
    if (mix > 200) mix = 200;
    r += ((8192 - r) * mix) >> 8;
    g += ((8192 - g) * mix) >> 8;
    b += ((8192 - b) * mix) >> 8;
    // the first order is a bluish grey, which the panel's saturation turns cyan: pull the lowest retardations toward neutral
    const lo = d < 400 ? (((400 - d) * 160) / 400) | 0 : 0;
    const av = ((r + g + b) * 21845) >> 16;
    r += ((av - r) * lo) >> 8;
    g += ((av - g) * lo) >> 8;
    b += ((av - b) * lo) >> 8;
    r = (r * 255) >> 14;
    g = (g * 255) >> 14;
    b = (b * 255) >> 14;
    r = (r + ((r * r) >> 8)) >> 1;
    g = (g + ((g * g) >> 8)) >> 1;
    b = (b + ((b * b) >> 8)) >> 1;
    PAL[i] = (r > 255 ? 255 : r) | ((g > 255 ? 255 : g) << 8) | ((b > 255 ? 255 : b) << 16);
  }
}

function buildCurves() {
  for (let i = 0; i <= 256; i++) {
    const x = i * 16;
    SMO[i] = ((((x * x) >> 12) * (12288 - 2 * x)) >> 12);
    const s = SIN[(i * 2) & 1023];
    BEL[i] = (s * s) >> 20; // 0..256 at i = 128
  }
  for (let i = 0; i < 256; i++) {
    CRE[i] = (90 * (256 - i) * (256 - i)) >> 16;
  }
  for (let i = 0; i < 256; i++) {
    if (i < 80) {
      const x = ((i * 256) / 80) | 0;
      GSQ[i] = (x * x * (768 - 2 * x)) >> 16;
    } else {
      const x = 256 - ((((i - 80) * 256) / 176) | 0);
      GSQ[i] = (x * x * (768 - 2 * x)) >> 16;
    }
  }
  for (let i = 0; i < 320; i++) {
    if (i < 10) REL[i] = 256 - ((i * 256) / 10 | 0);
    else if (i < 100) REL[i] = 0;
    else {
      const x = ((i - 100) * 256) / 220 | 0;
      REL[i] = (x * x * (768 - 2 * x)) >> 16;
    }
  }
}

function buildMoulding() {
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const n1 = vnoise(x * 18 + 400, y * 14 + 900, 7);
      const n2 = vnoise(x * 33 + 71, y * 26 + 15, 19);
      const n3 = vnoise(x * 11 + 311, y * 9 + 622, 31);
      const phi = (y * 9 + ((SIN[(x * 13 + y * 3) & 1023] * 60) >> 14) + n1 * 3 + n2) & 1023;
      const e = 64 + (n3 >> 2);
      const i = y * W + x;
      RRE[i] = (e * SIN[(phi + 256) & 1023]) >> 14;
      RIM[i] = (e * SIN[phi & 1023]) >> 14;
    }
  }
}

function buildF(ph) {
  const c = SIN[(ph + 256) & 1023], s = SIN[ph & 1023];
  for (let u = 0; u < 64; u++) {
    for (let v = 0; v < H; v++) {
      const b = u * NB + v;
      const re = TRE[b] * c, im = TIM[b] * s;
      const row = v * 127 + 63;
      FT[row + u] = (re + im) >> 14;
      FT[row - u] = (re - im) >> 14;
    }
  }
  for (let u = 0; u < 128; u++) {
    for (let v = 0; v < 64; v++) {
      const b = u * NB + v;
      const re = TRE[b] * c, im = TIM[b] * s;
      FS[(127 + u) * 64 + v] = (re + im) >> 14;
      FS[(127 - u) * 64 + v] = (re - im) >> 14;
    }
  }
}

function newState() {
  const st = {
    built: false,
    tms: 0, tr: 0,
    phA: 0, phq: -1,
    evc: 4200,
    gvc: 52000, gon: 0, g0: 0,
    pos: new Int32Array(NL),
    hop: new Uint8Array(NL),
    hf: new Int32Array(NL),
    ht: new Int32Array(NL),
    h0: new Uint32Array(NL),
    hd: new Int32Array(NL),
    c0: new Uint32Array(NL),
    r0: new Uint32Array(NL),
    rel: new Uint8Array(NL),
    rg: new Uint8Array(NL),
    ed: new Uint8Array(NL),
    amp: new Int32Array(NL),
    plate: 575, cR: 0, sR: 0,
  };
  for (let i = 0; i < NL; i++) {
    st.pos[i] = POS0[i];
    st.ed[i] = EDGE[i];
    st.c0[i] = 0;
  }
  return st;
}

export function setup(params) {
  params.st = newState();
  rs = (rnd32() | 1) >>> 0;
  for (let i = 0; i < 8; i++) rnd();
  if (!built) {
    buildBase();
    buildPalette();
    buildCurves();
    buildMoulding();
    built = true;
  }
  const st = params.st;
  st.c0.fill(0);
  st.built = true;
}

function startEvent(st, nAct, t) {
  const i = rnd() % nAct;
  const kind = (rnd() >>> 8) & 7;
  if (st.hop[i] || st.rel[i]) return;
  if (kind < 6 || nAct < 3) {
    const len = LEN[st.ed[i]];
    let to = 8 + (rnd() % (len - 16));
    const from = st.pos[i];
    if (to - from < 12 && from - to < 12) to = from + 14 < len - 8 ? from + 14 : from - 14;
    st.hop[i] = 1;
    st.hf[i] = from;
    st.ht[i] = to;
    st.h0[i] = t;
    st.hd[i] = 1300 + (rnd() % 1400);
  } else {
    st.rel[i] = 1;
    st.rg[i] = 0;
    st.r0[i] = t;
  }
}

export function update(dt, input, params) {
  if (!params.st || !params.st.built) setup(params);
  const st = params.st;
  const kv = (input && input.knobValues) || [0, 2, 0, 0.06];
  const k1 = kv[0] < -1 ? -1 : kv[0] > 1 ? 1 : kv[0];
  const k2 = kv[1] < 0 ? 0 : kv[1] > 4 ? 4 : kv[1];
  const k3 = kv[2] < -1 ? -1 : kv[2] > 1 ? 1 : kv[2];
  const k4 = kv[3] < 0 ? 0 : kv[3] > 1 ? 1 : kv[3];
  const kq = Math.floor((k1 + 1) * 128);
  const g = Math.floor((k3 + 1) * 128);
  const us = Math.round(dt * 1e6);
  st.tr += us;
  let ms = Math.floor(st.tr / 1000);
  if (ms > 250) ms = 250;
  st.tr -= Math.floor(st.tr / 1000) * 1000;
  st.tms = (st.tms + ms) >>> 0;
  const t = st.tms;

  const n256 = 512 + 6 * kq; // the clamp count, 256 to the clamp
  const nAct = (n256 + 255) >> 8;

  // the analyzer drifts on its own, a little faster and slower, never back
  const rate = 9 + ((SIN[(Math.imul(t, 517) >>> 16) & 1023] * 5) >> 14);
  st.phA = (st.phA + rate * ms * 66) >>> 0;
  const ph = ((st.phA >>> 16) + Math.floor((k2 - 2) * 192)) & 1022;
  if (ph !== st.phq) {
    st.phq = ph;
    buildF(ph);
  }
  // the frozen-in stress turns on a slower clock of its own
  const phR = (Math.imul(t, 401) >>> 16) & 1023;
  const resAmp = 50 + (g >> 3);
  st.cR = (SIN[(phR + 256) & 1023] * resAmp) >> 7;
  st.sR = (SIN[phR & 1023] * resAmp) >> 7;
  st.plate = Math.floor(k4 * 840) - 40;

  // clamps now and then slide or let go
  st.evc -= ms;
  if (st.evc <= 0) {
    startEvent(st, nAct, t);
    st.evc = 6000 + (rnd() % 8000);
  }

  // now and then every clamp is tightened at once and the rings rush in toward the tips
  st.gvc -= ms;
  if (st.gvc <= 0 && !st.gon) {
    st.gon = 1;
    st.g0 = t;
    st.gvc = 60000 + (rnd() % 60000);
  }
  let gb = 0;
  if (st.gon) {
    const ag = (t - st.g0) >>> 5;
    if (ag >= 256) st.gon = 0;
    else gb = (GSQ[ag] * 190) >> 8;
  }

  const AN = (14 + ((g * 34) >> 8)) * 575;
  for (let i = 0; i < NL; i++) {
    let wn = n256 - 256 * i;
    wn = wn < 0 ? 0 : wn > 256 ? 256 : wn;
    if (wn === 0) {
      st.amp[i] = 0;
      continue;
    }
    // the breathing swells and slackens on a slower clock, so the rings sometimes all but rest
    const swell = 96 + (((SIN[(((Math.imul(t, ERATE[i]) >>> 16) + EPH[i]) & 1023)] + 16384) * 160) >> 15);
    let m = 256 + ((SIN[(((Math.imul(t, BRATE[i]) >>> 16) + BPH[i]) & 1023)] * ((88 * swell) >> 8)) >> 14);
    if (st.hop[i]) {
      const age = (t - st.h0[i]) >>> 0;
      const hd = st.hd[i];
      if (age >= hd) {
        st.hop[i] = 0;
        st.pos[i] = st.ht[i];
        st.c0[i] = t;
      } else {
        const q = Math.floor((age * 256) / hd);
        const mv = SMO[q];
        st.pos[i] = st.hf[i] + (((st.ht[i] - st.hf[i]) * mv) >> 12);
        m -= (BEL[q] * 140) >> 8;
      }
    }
    if (!st.hop[i]) {
      const ac = (t - st.c0[i]) >>> 0;
      if (st.c0[i] && ac < 4096) m += CRE[ac >> 4];
    }
    if (st.rel[i]) {
      const ar = (t - st.r0[i]) >>> 0;
      if (ar >= 5120) st.rel[i] = 0;
      else m = (m * REL[ar >> 4]) >> 8;
      if (ar >= 800 && !st.rg[i]) {
        // while it is let go the clamp is moved: it takes hold again on another edge
        st.rg[i] = 1;
        const e = (st.ed[i] + 1 + (rnd() % 3)) & 3;
        st.ed[i] = e;
        st.pos[i] = 8 + (rnd() % (LEN[e] - 16));
      }
    }
    m = (m * (256 + gb)) >> 8;
    let a = (((AN * m) >> 8) * wn) >> 8;
    if (a > 40000) a = 40000;
    st.amp[i] = a;
  }
}

function addLoad(y, edge, pos, a) {
  if (edge === 0) {
    const idx = y * 127 + 63 - pos;
    for (let x = 0; x < W; x++) acc[x] += Math.imul(a, FT[idx + x]);
  } else if (edge === 1) {
    const idx = (127 - y) * 127 + 63 + pos;
    for (let x = 0; x < W; x++) acc[x] += Math.imul(a, FT[idx - x]);
  } else if (edge === 2) {
    const base = (127 - (y - pos)) * 64;
    for (let x = 0; x < W; x++) acc[x] -= Math.imul(a, FS[base + x]);
  } else {
    const base = (127 + (y - pos)) * 64 + 63;
    for (let x = 0; x < W; x++) acc[x] -= Math.imul(a, FS[base - x]);
  }
}

export function draw(display, params) {
  if (!params.st || !params.st.built) update(0, null, params);
  const st = params.st;
  const cR = st.cR, sR = st.sR, plate = st.plate;
  for (let y = 0; y < H; y++) {
    const ro = y * W;
    for (let x = 0; x < W; x++) {
      acc[x] = (plate + ((RRE[ro + x] * cR + RIM[ro + x] * sR) >> 14)) * 32768;
    }
    for (let k = 0; k < NL; k++) {
      const a = st.amp[k];
      if (a) addLoad(y, st.ed[k], st.pos[k], a);
    }
    for (let x = 0; x < W; x++) {
      let d = acc[x] >> 15;
      if (d < 0) d = -d;
      let pi = d >> 2;
      if (pi > 1023) pi = 1023;
      const c = PAL[pi];
      display.setPixel(x, y, c & 255, (c >> 8) & 255, c >> 16);
    }
  }
}
