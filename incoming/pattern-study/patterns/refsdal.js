// ===== Patternflow pattern =====
// Title:   Refsdal
// Family:  stronglens
// Idea:    A cluster of galaxies bends the light of the faint galaxies far behind it, so a field of them drifting past is drawn into blue arcs, rings and crosses round a warm core, small halos bend the arcs where they sit, and now and then a star blows up in one of the galaxies and its flash runs round the images one after another, each late by the time its path took.
// Author:  patternflow-lab
// Date:    2026-12-07
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: Strong gravitational lensing by a cluster (Einstein, 1936, and Zwicky, 1937, years from memory): a softened isothermal halo with an outer shear and up to five small halos for the member galaxies, and every LED asks where on the sky behind it its light started (inverse ray shooting) and reads a field of galaxies there; a lensed supernova whose images flash at different times (Sjur Refsdal, 1964, year from memory); original, pattern round 378
// Round:   380
// ===============================
// @matrix 64x128
// @knobs Mass=-1..1, Shear=0..4, Clumps=-1..1, Tint=0..1
//
// Knob 1: Mass. How heavy the cluster is. At -1 the ring it can make is 10 LEDs across the radius and most of the sky sits plain round it; at 0, the opening, 17; at 1, 26, so a ring would nearly fill the panel and the arcs come off the middle of every galaxy that drifts behind.
// Knob 2: Shear. How much the cluster is stretched by the clusters round it. At 0 a galaxy right behind the core is drawn as a whole ring; at 2, the opening, the ring breaks into a cross of four images when a galaxy passes behind; at 4 the cross is wide and the arcs fold over each other.
// Knob 3: Clumps. How many of the cluster's member galaxies pull on the light as well. At -1 none, only the one smooth halo; at 0, the opening, two and a half, each a warm blob that dents the arcs near it; at 1 five.
// Knob 4: Tint. The colour of the galaxies behind. At 0.06, the opening, mostly blue with a few gold and pink; turning it walks the whole sky once round the colour wheel.

const W = 64;
const H = 128;
const NG = 576;
const NC = 5;
const RC2 = 1240; // the core of the big halo squared, Q8 LEDs (2.2 LEDs)
const RCS2 = 502; // the core of a small halo squared, Q8 (1.4 LEDs)
const R2 = 64000; // the reach of a small halo squared, Q8 (15.8 LEDs)
const FGN = 1152;
const FMN = 480;
const SNN = 512;
const SNR = 128; // how far from a star's place in the sky its flash reaches, Q4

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

// ---- tables that never change ----
const T1 = new Uint16Array(1024); // 65536 over the square root of the squared distance, near
const T2 = new Uint16Array(704); // the same, far
const RREC = new Uint16Array(1024); // 2^22 over a squared distance plus a core
const SQ = new Uint32Array(65536); // the sky again, each texel with its right, lower and lower-right neighbours' light in one word
const AXR = new Int32Array(W); // one row's pull from the small halos
const AYR = new Int32Array(W);
const LBX = new Int16Array(W * H); // where each LED's light started on the sky, Q4, before the sky's drift
const LBY = new Int16Array(W * H);
const FGB = new Uint16Array(W * H); // the warm glow of the cluster's galaxies, by LED
const CFB = new Uint8Array(W * H); // how much of the sky shows through, by LED
const FGT = new Uint8Array(FGN); // the warm glow of the cluster's central galaxy by squared distance
const FGM = new Uint8Array(FMN); // the glow of a member galaxy
const CFT = new Uint8Array(FGN); // how much of the sky shows through at the very middle, by squared distance
const SNB = new Uint8Array(SNN); // a flash in the sky by squared distance
const LC = new Uint8Array(256); // the flash over time, 64 ms steps
const HBASE = new Int32Array(16);
const SBASE = new Int32Array(16);
const PALR = new Int32Array(16);
const PALG = new Int32Array(16);
const PALB = new Int32Array(16);
const MIX = [0, 0, 0, 1, 1, 2, 2, 3, 3, 15, 15, 0, 1, 2, 4, 5, 6, 7, 8];

// hue degrees and saturation of the sixteen colours a galaxy can have
const HDEG = [222, 232, 214, 240, 190, 180, 44, 36, 322, 306, 22, 264, 218, 205, 48, 232];
const SSAT = [190, 160, 170, 200, 190, 150, 170, 190, 150, 170, 200, 150, 90, 80, 90, 120];

// ---- the sky behind the cluster, a torus 256 texels across, painted once ----
const SI = new Uint8Array(65536);
const SC = new Uint8Array(65536);

let CR = 0, CG = 0, CB = 0;
function hsvTo(h, s, v) {
  const sec = (h >> 8) % 6;
  const f = h & 255;
  const p = (v * (255 - s)) >> 8;
  const q = (v * (255 - ((s * f) >> 8))) >> 8;
  const t = (v * (255 - ((s * (255 - f)) >> 8))) >> 8;
  if (sec === 0) { CR = v; CG = t; CB = p; }
  else if (sec === 1) { CR = q; CG = v; CB = p; }
  else if (sec === 2) { CR = p; CG = v; CB = t; }
  else if (sec === 3) { CR = p; CG = q; CB = v; }
  else if (sec === 4) { CR = t; CG = p; CB = v; }
  else { CR = v; CG = p; CB = q; }
}

// one galaxy: an ellipse with a bright core and a soft body, added to the sky
function paint(cx, cy, sa, sb, ang, amp, ci) {
  const ca = Math.cos(ang), sn = Math.sin(ang);
  const R = Math.floor(3.3 * sa) + 1;
  const x0 = Math.floor(cx) - R, y0 = Math.floor(cy) - R;
  for (let yy = y0; yy <= y0 + 2 * R; yy++) {
    for (let xx = x0; xx <= x0 + 2 * R; xx++) {
      const px = xx + 0.5 - cx, py = yy + 0.5 - cy;
      const u = (px * ca + py * sn) / sa, v = (py * ca - px * sn) / sb;
      const e = u * u + v * v;
      if (e > 10.5) continue;
      const val = Math.floor(amp * (0.58 * Math.exp(-e * 0.5) + 0.42 * Math.exp(-e * 3.2)) + 0.5);
      if (val < 1) continue;
      const k = (yy & 255) * 256 + (xx & 255);
      const old = SI[k];
      if (val >= old) SC[k] = ci;
      const s = old + val;
      SI[k] = s > 255 ? 255 : s;
    }
  }
}

function build(seed) {
  rs = (seed | 1) >>> 0;
  for (let i = 0; i < 8; i++) rnd();
  for (let i = 0; i < 1024; i++) T1[i] = Math.floor(65536 / Math.sqrt(64 * i + 32) + 0.5);
  for (let i = 0; i < 704; i++) T2[i] = Math.floor(65536 / Math.sqrt(2048 * i + 1024) + 0.5);
  for (let i = 0; i < 1024; i++) RREC[i] = Math.floor(4194304 / (64 * i + 32));
  for (let i = 0; i < FGN; i++) {
    const r2 = (i + 0.5) / 8; // squared LEDs
    const v = 255 * (0.62 * Math.exp(-r2 / (2 * 2.0 * 2.0)) + 0.38 * Math.exp(-r2 / (2 * 4.2 * 4.2)));
    FGT[i] = Math.floor(v + 0.5);
  }
  for (let i = 0; i < FGN; i++) {
    const r = Math.sqrt((i + 0.5) / 8);
    let f = (r - 1.8) / 3.7;
    f = f < 0 ? 0 : f > 1 ? 1 : f;
    CFT[i] = Math.floor(255 * f * f * (3 - 2 * f) + 0.5);
  }
  for (let i = 0; i < FMN; i++) {
    const r2 = (i + 0.5) / 8;
    FGM[i] = Math.floor(255 * Math.exp(-r2 / (2 * 2.3 * 2.3)) + 0.5);
  }
  for (let i = 0; i < SNN; i++) {
    const r2 = ((i + 0.5) * 32) / 256;
    const v = 255 * Math.exp(-r2 / (2 * 1.6 * 1.6)) + 70 * Math.exp(-r2 / (2 * 3.6 * 3.6));
    SNB[i] = v > 255 ? 255 : Math.floor(v + 0.5);
  }
  for (let i = 0; i < 256; i++) {
    let v;
    if (i < 16) v = 255 * Math.sin((i / 16) * 1.5707963);
    else if (i < 150) v = 255 - (i - 16) * 0.75;
    else v = 154.5 * Math.pow(0.93, i - 150);
    LC[i] = v < 0 ? 0 : Math.floor(v + 0.5);
  }
  for (let i = 0; i < 16; i++) {
    HBASE[i] = Math.floor((HDEG[i] * 1536) / 360);
    SBASE[i] = SSAT[i];
  }
  SI.fill(0);
  SC.fill(0);
  for (let g = 0; g < NG; g++) {
    // one galaxy to a cell of a 24 by 24 grid, so no patch of the sky is empty or crowded
    const cx = Math.floor(((g % 24) * 65536 + (rnd() % 65536)) / 24) / 256;
    const cy = Math.floor((Math.floor(g / 24) * 65536 + (rnd() % 65536)) / 24) / 256;
    const cls = rnd() % 100;
    let sa, amp;
    if (cls < 12) { sa = 2.8 + (rnd() % 100) / 62; amp = 190 + (rnd() % 66); }
    else if (cls < 45) { sa = 2.1 + (rnd() % 100) / 140; amp = 150 + (rnd() % 80); }
    else { sa = 1.7 + (rnd() % 100) / 200; amp = 105 + (rnd() % 80); }
    let sb = sa * (0.38 + (rnd() % 100) / 160);
    if (sb < 1.4) sb = 1.4;
    const ang = ((rnd() % 1000) / 1000) * 3.14159265;
    const ci = MIX[rnd() % 19];
    paint(cx, cy, sa, sb, ang, amp, ci);
    if (rnd() % 100 < 45) {
      const nk = 1 + (rnd() % 2);
      for (let k = 0; k < nk; k++) {
        const off = (k === 0 ? 1 : -1) * sa * (0.8 + (rnd() % 100) / 120);
        const kamp = 210 + (rnd() % 45);
        const kci = 12 + (rnd() % 3);
        paint(cx + off * Math.cos(ang), cy + off * Math.sin(ang), 1.4, 1.4, 0, kamp, kci);
      }
    }
  }
}

// the opening: a big blue galaxy behind the core so the first thing to see is a ring that then breaks
function paintOpening() {
  const cx = (512 + 1600 + 24 - 6) / 16;
  const cy = (1024 + 800 + 34 + 8) / 16;
  paint(cx, cy, 4.0, 2.7, 0.9, 235, 0);
  paint(cx + 3.4 * Math.cos(0.9), cy + 3.4 * Math.sin(0.9), 1.5, 1.5, 0, 250, 12);
  paint(cx - 3.0 * Math.cos(0.9), cy - 3.0 * Math.sin(0.9), 1.5, 1.5, 0, 235, 13);
}

// the faint tails of the galaxies are cut, and each texel gets its neighbours in the same word
function pack() {
  for (let k = 0; k < 65536; k++) if (SI[k] < 12) SI[k] = 0;
  for (let ty = 0; ty < 256; ty++) {
    const y1 = ((ty + 1) & 255) * 256;
    for (let tx = 0; tx < 256; tx++) {
      const x1 = (tx + 1) & 255;
      SQ[ty * 256 + tx] = (SI[ty * 256 + tx] | (SI[ty * 256 + x1] << 8) | (SI[y1 + tx] << 16) | (SI[y1 + x1] << 24)) >>> 0;
    }
  }
}

function newState() {
  return {
    built: false,
    tus: 0, tms: 0, tr: 0,
    ox: 1600, oy: 800, ax: 0, ay: 0,
    cx: 512, cy: 1024, thE: 272, gam: 820, cs: 128, hue: 15,
    g1: 0, g2: 0, na: 0, bg: 180,
    ev: 0, evc: 0, evt: 0, snx: 0, sny: 0, ex: 0, ey: 0,
    vx: 0, vy: 0, pal: -1,
    fc: 0, lensAll: 1, lt: -1, lg: -1, lc: -1,
  };
}

const CPX = new Int32Array(NC);
const CPY = new Int32Array(NC);
const CMS = new Int32Array(NC); // how hard each small halo pulls, Q4 LED squared
const CGN = new Int32Array(NC); // how bright its galaxy glows
// where each small halo lives: a home in Q4 LEDs from the core, how far it wanders, and two slow rates
const HX = [-92, 118, 40, -134, 70];
const HY = [-120, 70, 200, 150, -210];
const AX = [70, 90, 60, 80, 110];
const AY = [96, 66, 100, 72, 80];
const FA = [1400, 1030, 760, 1200, 910];
const FB = [830, 1310, 1090, 690, 1240];
const MH = [360, 400, 310, 340, 290];

function setPalette(st) {
  const shift = ((st.hue - 15) * 1536) >> 8;
  for (let i = 0; i < 16; i++) {
    hsvTo((HBASE[i] + shift + 3072) % 1536, SBASE[i], 255);
    PALR[i] = CR;
    PALG[i] = CG;
    PALB[i] = CB;
  }
  st.pal = st.hue;
}

export function setup(params) {
  params.st = newState();
  build(rnd32());
  paintOpening();
  pack();
  const st = params.st;
  st.evc = 9000 + (rnd() % 8000);
  st.built = true;
}

export function update(dt, input, params) {
  if (!params.st || !params.st.built) setup(params);
  const st = params.st;
  const kv = (input && input.knobValues) || [0, 2, 0, 0.06];
  const k1 = kv[0] < -1 ? -1 : kv[0] > 1 ? 1 : kv[0];
  const k2 = kv[1] < 0 ? 0 : kv[1] > 4 ? 4 : kv[1];
  const k3 = kv[2] < -1 ? -1 : kv[2] > 1 ? 1 : kv[2];
  const k4 = kv[3] < 0 ? 0 : kv[3] > 1 ? 1 : kv[3];
  st.thE = 160 + ((Math.floor((k1 + 1) * 128) * 320) >> 8);
  st.gam = Math.floor(k2 * 410);
  st.cs = Math.floor((k3 + 1) * 128);
  // what the small halos hold the big one has less of
  st.thE -= (st.thE * st.cs * 72) >> 16;
  st.hue = Math.floor(k4 * 256);
  if (st.thE !== st.lt || st.gam !== st.lg || st.cs !== st.lc) {
    st.lensAll = 1;
    st.lt = st.thE;
    st.lg = st.gam;
    st.lc = st.cs;
  }
  st.fc = (st.fc + 1) & 65535;
  const us = Math.round(dt * 1e6);
  st.tus = (st.tus + us) >>> 0;
  st.tr += us;
  const ms = Math.floor(st.tr / 1000);
  st.tr -= ms * 1000;
  st.tms = (st.tms + ms) >>> 0;
  const t = st.tms;
  if (st.pal !== st.hue) setPalette(st);
  // the sky drifts past, its heading turning once in thirteen minutes
  const dp = ((Math.imul(t, 87) >>> 16) + 100) & 1023;
  const vm = 22 + ((SIN[(Math.imul(t, 41) >>> 16) & 1023] * 8) >> 14);
  st.vx = (SIN[dp] * vm) >> 14;
  st.vy = (SIN[(dp + 256) & 1023] * vm) >> 14;
  st.ax += st.vx * ms;
  st.ay += st.vy * ms;
  const sx = (st.ax / 1000) | 0;
  const sy = (st.ay / 1000) | 0;
  st.ax -= sx * 1000;
  st.ay -= sy * 1000;
  st.ox = (st.ox + sx) & 4095;
  st.oy = (st.oy + sy) & 4095;
  // the core, the shear and the small halos
  st.cx = 512 + ((SIN[(Math.imul(t, 211) >>> 16) & 1023] * 26) >> 14) + ((SIN[(Math.imul(t, 487) >>> 16) & 1023] * 12) >> 14);
  st.cy = 1024 + ((SIN[(Math.imul(t, 173) >>> 16) & 1023] * 34) >> 14) + ((SIN[(Math.imul(t, 389) >>> 16) & 1023] * 14) >> 14);
  const sp = (Math.imul(t, 90) >>> 16) & 1023;
  st.g1 = (st.gam * SIN[(sp + 256) & 1023]) >> 14;
  st.g2 = (st.gam * SIN[sp]) >> 14;
  let na = 0;
  for (let i = 0; i < NC; i++) {
    let s = st.cs * 5 - i * 256;
    s = s < 0 ? 0 : s > 256 ? 256 : s;
    if (s === 0) continue;
    const a1 = (Math.imul(t, FA[i]) >>> 16) & 1023;
    const a2 = (Math.imul(t, FB[i]) >>> 16) & 1023;
    CPX[na] = HX[i] + ((SIN[a1] * AX[i]) >> 14);
    CPY[na] = HY[i] + ((SIN[(a2 + 100 * i) & 1023] * AY[i]) >> 14);
    CMS[na] = (MH[i] * s) >> 8;
    CGN[na] = (190 * s) >> 8;
    na++;
  }
  st.na = na;
  // a star blows up now and then in a galaxy about to cross behind the core
  if (!st.ev) {
    st.evc -= ms;
    if (st.evc <= 0) {
      const px = (rnd() % 41) - 20;
      const bx0 = -st.vx * 6 + ((px * -st.vy) >> 4);
      const by0 = -st.vy * 6 + ((px * st.vx) >> 4);
      st.snx = (st.ox + st.cx + bx0) & 4095;
      st.sny = (st.oy + st.cy + by0) & 4095;
      const ai = rnd() & 1023;
      st.ex = SIN[(ai + 256) & 1023] >> 6;
      st.ey = SIN[ai] >> 6;
      st.evt = st.tms;
      st.ev = 1;
    }
  } else if (((st.tms - st.evt) >>> 0) > 15500) {
    st.ev = 0;
    st.evc = 14000 + (rnd() % 30000);
  }
}

// where the light of every LED in one row started on the sky: the big halo, the shear, the small halos
function lensRow(st, y) {
  const cx = st.cx, cy = st.cy, thE = st.thE, g1 = st.g1, g2 = st.g2, na = st.na;
  const ay0 = y * 16 + 8;
  const dy = ay0 - cy;
  const RRECR = Math.floor(4194304 / (R2 + RCS2));
  AXR.fill(0);
  AYR.fill(0);
  for (let i = 0; i < na; i++) {
    const ey = dy - CPY[i];
    const ey2 = ey * ey;
    if (ey2 >= R2) continue;
    const pxq = cx + CPX[i];
    let xa = (pxq - 254) >> 4;
    let xb = ((pxq + 254) >> 4) + 1;
    if (xa < 0) xa = 0;
    if (xb > W - 1) xb = W - 1;
    for (let x = xa; x <= xb; x++) {
      const ex = x * 16 + 8 - pxq;
      const ne = ex * ex + ey2;
      if (ne < R2) {
        const f = RREC[(ne + RCS2) >> 6] - RRECR;
        if (f > 0) {
          AXR[x] += (CMS[i] * ex * f) >> 18;
          AYR[x] += (CMS[i] * ey * f) >> 18;
        }
      }
    }
  }
  let k = y * W;
  for (let x = 0; x < W; x++, k++) {
    const ax0 = x * 16 + 8;
    const dx = ax0 - cx;
    const nn = dx * dx + dy * dy + RC2;
    const T = nn < 65536 ? T1[nn >> 6] : T2[nn >> 11];
    let ax = ((dx * T * thE) >> 16) + AXR[x];
    let ay = ((dy * T * thE) >> 16) + AYR[x];
    ax += (g1 * dx + g2 * dy) >> 12;
    ay += (g2 * dx - g1 * dy) >> 12;
    LBX[k] = ax0 - ax;
    LBY[k] = ay0 - ay;
  }
}

// the warm glow of the central galaxy and the members, and the hole the glow leaves in the sky behind
function glow(st) {
  const cx = st.cx, cy = st.cy, na = st.na, bg = st.bg;
  FGB.fill(0);
  CFB.fill(255);
  let ya = (cy - 192) >> 4, yb = ((cy + 192) >> 4) + 1;
  let xa = (cx - 192) >> 4, xb = ((cx + 192) >> 4) + 1;
  if (ya < 0) ya = 0;
  if (yb > H - 1) yb = H - 1;
  if (xa < 0) xa = 0;
  if (xb > W - 1) xb = W - 1;
  for (let y = ya; y <= yb; y++) {
    const dy = y * 16 + 8 - cy;
    for (let x = xa; x <= xb; x++) {
      const dx = x * 16 + 8 - cx;
      const ni = (dx * dx + dy * dy) >> 5;
      if (ni < FGN) {
        FGB[y * W + x] = (FGT[ni] * bg) >> 8;
        CFB[y * W + x] = CFT[ni];
      }
    }
  }
  for (let i = 0; i < na; i++) {
    const pxq = cx + CPX[i], pyq = cy + CPY[i];
    let ya2 = (pyq - 124) >> 4, yb2 = ((pyq + 124) >> 4) + 1;
    let xa2 = (pxq - 124) >> 4, xb2 = ((pxq + 124) >> 4) + 1;
    if (ya2 < 0) ya2 = 0;
    if (yb2 > H - 1) yb2 = H - 1;
    if (xa2 < 0) xa2 = 0;
    if (xb2 > W - 1) xb2 = W - 1;
    for (let y = ya2; y <= yb2; y++) {
      const ey = y * 16 + 8 - pyq;
      for (let x = xa2; x <= xb2; x++) {
        const ex = x * 16 + 8 - pxq;
        const ne = (ex * ex + ey * ey) >> 5;
        if (ne < FMN) FGB[y * W + x] += (FGM[ne] * CGN[i]) >> 8;
      }
    }
  }
}

export function draw(display, params) {
  if (!params.st || !params.st.built) update(0, null, params);
  const st = params.st;
  const ox = st.ox, oy = st.oy;
  const ev = st.ev;
  const age = ev ? (st.tms - st.evt) >>> 0 : 0;
  const snx = st.snx, sny = st.sny, exv = st.ex, eyv = st.ey, cx = st.cx, cy = st.cy, thE = st.thE;
  const all = st.lensAll;
  st.lensAll = 0;
  const part = st.fc & 7;
  for (let y = 0; y < H; y++) if (all || (y & 7) === part) lensRow(st, y);
  glow(st);
  let k = 0;
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++, k++) {
      const ux = LBX[k] + ox;
      const uy = LBY[k] + oy;
      const ix = (ux >> 4) & 255;
      const iy = (uy >> 4) & 255;
      let r = 0, g = 0, bl = 0;
      const wd = SQ[iy * 256 + ix];
      if (wd !== 0) {
        const fx = ux & 15, fy = uy & 15;
        const a = (wd & 255) * (16 - fx) + ((wd >>> 8) & 255) * fx;
        const b = ((wd >>> 16) & 255) * (16 - fx) + (wd >>> 24) * fx;
        let v = (a * (16 - fy) + b * fy) >> 8;
        v = (v * CFB[k]) >> 8;
        if (v > 0) {
          const c = SC[(((uy + 8) >> 4) & 255) * 256 + (((ux + 8) >> 4) & 255)];
          r = (PALR[c] * v) >> 8;
          g = (PALG[c] * v) >> 8;
          bl = (PALB[c] * v) >> 8;
        }
      }
      let fg = FGB[k];
      if (fg > 0) {
        if (fg > 255) fg = 255;
        r += (fg * 255) >> 8;
        g += (fg * 196) >> 8;
        bl += (fg * 120) >> 8;
      }
      if (ev) {
        const sdx = ((ux - snx + 2048) & 4095) - 2048;
        if (sdx > -SNR && sdx < SNR) {
          const sdy = ((uy - sny + 2048) & 4095) - 2048;
          if (sdy > -SNR && sdy < SNR) {
            const kk = (sdx * sdx + sdy * sdy) >> 5;
            if (kk < SNN && SNB[kk] > 0) {
              const dx = x * 16 + 8 - cx, dy = y * 16 + 8 - cy;
              const nn = dx * dx + dy * dy + RC2;
              const T = nn < 65536 ? T1[nn >> 6] : T2[nn >> 11];
              const rr = (((nn >> 8) * T) >> 8);
              let dl = 2200 + (thE - rr) * 16 + ((dx * exv + dy * eyv) >> 5);
              if (dl < 0) dl = 0;
              const li = (age - dl) >> 6;
              if (li > 0 && li < 256) {
                const sv = (SNB[kk] * LC[li]) >> 8;
                r += (sv * 215) >> 8;
                g += (sv * 235) >> 8;
                bl += sv;
              }
            }
          }
        }
      }
      const m0 = r > g ? (r > bl ? r : bl) : g > bl ? g : bl;
      if (m0 < 8) continue;
      if (r > 255) r = 255;
      if (g > 255) g = 255;
      if (bl > 255) bl = 255;
      const m = r > g ? (r > bl ? r : bl) : g > bl ? g : bl;
      if (m > 150) {
        let w = (m - 150) * 3;
        w = w > 200 ? 200 : w;
        r += ((255 - r) * w) >> 9;
        g += ((255 - g) * w) >> 9;
        bl += ((255 - bl) * w) >> 9;
      }
      display.setPixel(x, y, r, g, bl);
    }
  }
}
