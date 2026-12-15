// ===== Patternflow pattern =====
// Title:   Winogradsky Column
// Family:  winogradsky
// Idea:    A glass column of pond mud and water seen from the side, where microbes sort themselves into coloured layers along the light, oxygen and sulfide gradients: a green-teal film of algae at the lit top, a gold band of oxygen breathers beneath, rust-orange and magenta bacteria where light meets rising sulfide, an olive-lime layer in the dim water below them and iron-black mud at the foot, while blooms spread as patches, plumes of sulfide-rich water climb in streaks and gas bubbles rise from the mud in jittery paths.
// Author:  patternflow-lab
// Date:    2026-12-02
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: the Winogradsky column (Sergei Winogradsky, 1880s, year from memory), the sulfur cycle of microbial mats as a reaction-diffusion model with Monod growth and a sulfide-oxygen chemocline (after textbook models of microbial mats, from memory), the drawing original, pattern round 327
// Round:   327
// ===============================
// @matrix 64x128
// @knobs Hue=0..1, Light=0..4, Feed=-1..1, Bubbles=-1..1
//
// Knob 1: Hue. 0 to 1, opening at 0. Turns the guild colours round the wheel together without changing their brightness (and the water a little); at 0 the algae are green-teal, the oxygen breathers gold, the purple non-sulfur bacteria rust-orange, the purple sulfur bacteria magenta, the green sulfur bacteria olive-lime.
// Knob 2: Light. 0 to 4, opening at 2. How bright the daylight on top is, 0.7 of a full day at 0, 1.25 at 2 and 1.8 at 4 (the day itself wanders on four slow waves and clouds drift over it). Dim, the algal film at the top thins and the water dims; bright, the film thickens, shades more of what lies under it and the layers below grow faster.
// Knob 3: Feed. -1 to 1, opening at 0. How much organic carbon seeps up from the mud, 0.26 at -1, 0.55 at 0 and 1.16 at 1 of the oxygen saturation of the water. Little, the sulfate reducers make little sulfide, the chemocline sinks toward the mud and the colour layers settle low in a clear dark water; much, sulfide climbs, the layers rise and thin out, the mud glows warmer toward its foot and the iron-black reaches up.
// Knob 4: Bubbles. -1 to 1, opening near 0. How often gas bubbles nucleate in the mud (one in about 37 s at -1, one in 6.5 s at the opening, one in 1.4 s at 1, never more than 14 at once) and how hard the water is stirred: sideways mixing, the shear that tilts streaks of sulfide, the strength of the plumes and slow waves that rock the layers up and down, 0.5 LED at -1 and 3.9 LED at 1.
//
// What is drawn. A model grid of 32 by 64 cells, each two LED across, upsampled smoothly to the 64 by 128 panel. The top is the water surface and the light, the bottom is the mud, whose surface lies on a wavy line about row 80. Six populations live in the grid: algae, aerobic heterotrophs, purple non-sulfur bacteria, purple sulfur bacteria, green sulfur bacteria and sulfate reducers. Each grows by Monod kinetics on what it needs (light, oxygen, organic carbon or sulfide), is shut down by what poisons it (oxygen for the anaerobes, sulfide for the algae), is held between a small floor and a ceiling of space, and a slow share control steers the mean amount of each toward a target so no guild is lost and none takes the column.
// Chemistry. Oxygen is fixed at saturation at the surface and made by the algae; sulfide is made by the sulfate reducers where organic carbon seeps in and eaten by the sulfur bacteria and by oxygen, which is what sets the sharp chemocline; iron sulfide fills the mud wherever sulfide meets it and slowly dissolves, which is what blackens it. Light falls with depth in two channels, visible for the algae and red-infrared for the purple and green bacteria, each shaded by the biomass above. Each guild also sits in a soft window of depth against the chemocline (the heterotrophs against the algal film), shifted sideways by slow noise of its own, so the mats are wavy, patchy and never ruled.
// Events. Each bloom, plume and bubble has its own clock. A bloom is a patch of one guild with a boost to its growth that spreads into a mat and ends when its life is over; some are seeded off their niche and are outcompeted. A plume lifts sulfide and carbon in a vertical column of water for 20 to 50 s. A bubble is a disc 3 to 4 LED across with a cream rim and a short bright trail, nucleated in the mud where sulfate reducers are thick, jittering as it rises, lifting sulfide and stirring the sediment as it goes, and it opens into a ring at the surface.
// Cosmetic. Soft light slides over the water the way sunlight does through waves, twenty-two haze lobes of different periods brighten and tint it, and each guild pulses a little on its own clock. Every slow clock also wanders in phase, so none comes round to the same state twice. None of it is in the model.

const W = 64;
const H = 128;
const GW = 32;
const GH = 64;
const GN = GW * GH;
const { floor, exp, log, sin, cos, sqrt, PI, min, max, abs } = Math;
const TAU = 2 * PI;
const cl = (v, a, b) => (v < a ? a : v > b ? b : v);
const sm = (a, b, v) => {
  const u = cl((v - a) / (b - a), 0, 1);
  return u * u * (3 - 2 * u);
};
const gauss = () => (Math.random() + Math.random() + Math.random() + Math.random() - 2) * 1.7320508;

const TS = 4.5;             // model seconds per panel second
const HSTEP = 0.2;          // model step
const NG = 6;               // algae, heterotrophs, purple non-sulfur, purple sulfur, green sulfur, sulfate reducers
const YI = 40;              // mean sediment surface, grid row
const FLOOR = 0.006;        // no population falls below this
const KCAP = 1.5;           // ceiling of space

//                algae  het    PNS    PS     GS     SRB
const MU = [0.115, 0.11, 0.14, 0.15, 0.085, 0.115];
const MORT = [0.03, 0.03, 0.022, 0.03, 0.024, 0.03];
const DB = [0.3, 0.2, 0.15, 0.15, 0.15, 0.1];
const SEED_W = [0.1, 0.15, 0.2, 0.26, 0.17, 0.12];
// the mean amount of each guild per cell that the slow share control steers toward, so no guild is lost and none takes the column
const SHARE = [0.05, 0.04, 0.03, 0.03, 0.026, 0];

// species colours at hue 0, additive, 0..255
const COL = [
  [16, 150, 120],   // algae, green-teal
  [236, 168, 30],   // aerobic heterotrophs, gold
  [225, 84, 24],    // purple non-sulfur, rust-orange
  [196, 36, 205],   // purple sulfur, magenta-purple
  [150, 208, 28],   // green sulfur, olive-lime
];
const CREAM = [246, 232, 190];

const MIXN = [[1, 0.2, -0.3, 0.1], [0.3, 0.9, 0.2, -0.4], [-0.4, 0.3, 1, 0.2], [0.2, -0.5, 0.3, 1], [-0.3, 0.4, -0.5, 0.8]];
const NDAY = 4;
const DAYP = [71.3, 117.9, 43.7, 197.3];
const NHZ = 22;
const NCL = 4;
const NSH = 5;

// ---- model ---------------------------------------------------------------------------------
function growth(g, L, Li, o, s, c) {
  switch (g) {
    case 0: return MU[0] * L / (L + 0.15) / (1 + s / 0.12);
    case 1: return MU[1] * c / (c + 0.14) * o / (o + 0.1);
    case 2: return MU[2] * Li / (Li + 0.12) * c / (c + 0.02) / (1 + o / 0.14) / (1 + s / 0.25);
    case 3: return MU[3] * Li / (Li + 0.06) * s / (s + 0.04) / (1 + o / 0.1);
    case 4: return MU[4] * Li / (Li + 0.012) * s / (s + 0.04) / (1 + o / 0.05);
    default: return MU[5] * c / (c + 0.3) / (1 + o / 0.03);
  }
}

// where a guild sits, rel rows above (negative) or below (positive) the row where the oxygen has gone: the
// trade-offs that fix this (light colour, oxygen and sulfide tolerance, who eats whose waste) are folded into one soft window
const WC = [0, 0, -3.5, 2.5, 8, 0], WS = [1, 4.6, 3.2, 3, 3.6, 1], WF = [1, 0.12, 0.1, 0.08, 0.1, 1];
function nicheWin(g, rel) {  // the heterotrophs are measured from row 14, under the algal film that feeds them; the others from the chemocline
  const d = (rel - WC[g]) / WS[g];
  return WF[g] + (1 - WF[g]) * exp(-0.5 * d * d);
}

function knobSet(kv) {
  const k1 = isFinite(kv[0]) ? kv[0] : 0;
  const k2 = isFinite(kv[1]) ? kv[1] : 2;
  const k3 = isFinite(kv[2]) ? kv[2] : 0;
  const k4 = isFinite(kv[3]) ? kv[3] : 0.06;
  const lk = cl(k2, 0, 4) / 4;
  const fk = cl(k3, -1, 1);
  const bk = (cl(k4, -1, 1) + 1) * 0.5;
  return {
    hue: cl(k1, 0, 1),
    lk,
    i0: 0.7 + 1.1 * lk,
    shine: 0.8 + 0.3 * lk,
    mshine: 0.85 + 0.25 * lk,
    cin: 0.55 * exp(0.75 * fk),
    rate: 0.14 * exp(1.65 * (cl(k4, -1, 1))),
    lat: 0.5 + 1.2 * bk,
    shear: 0.04 + 0.5 * bk * bk,
    plume: 0.7 + 0.7 * bk,
    bk,
  };
}

function initState(kv) {
  const st = {
    kn: knobSet(kv), t: 0, acc: 0, warm: 0,
    B: [], O: new Float32Array(GN), S: new Float32Array(GN), C: new Float32Array(GN), F: new Float32Array(GN),
    L: new Float32Array(GN), Li: new Float32Array(GN), D: new Float32Array(GN),
    nO: new Float32Array(GN), nS: new Float32Array(GN), nC: new Float32Array(GN), nB: [],
    nf: [new Float32Array(GN), new Float32Array(GN), new Float32Array(GN), new Float32Array(GN)], off: [new Float32Array(GN), new Float32Array(GN), new Float32Array(GN), new Float32Array(GN), new Float32Array(GN)], mud: new Float32Array(GN), bst: [], rowTmp: new Float32Array(GW), nut: new Float32Array(GH), zc: new Float32Array(GW).fill(26), zt: new Float32Array(GW), gk: [1, 1, 1, 1, 1, 1],
    cloud: new Float32Array(GW), up: new Float32Array(GW), shr: new Float32Array(GH), yI: new Float32Array(GW),
    hzf: new Float32Array(GN), gbuf: [new Float32Array(GN), new Float32Array(GN), new Float32Array(GN)],
    gF: new Float32Array(GN), gN: new Float32Array(GN), gCov: new Float32Array(GN), gD: new Float32Array(GN), gH: new Float32Array(GN), gSh: new Float32Array(GN),
    day: 1, dph: new Float64Array(NDAY), dom: new Float64Array(NDAY),
    hz: [], gp: [], cl: [], sw: [], nzp: [], ifp: [], shp: [],
    blooms: [], plumes: [], bubbles: [], pops: [],
    wp: [TAU * Math.random(), TAU * Math.random()], warp: new Float32Array(W), nextBloom: 2, nextPlume: 3, nextBubble: 1, bubAcc: 0,
  };
  for (let g = 0; g < NG; g++) { st.B.push(new Float32Array(GN)); st.nB.push(new Float32Array(GN)); st.bst.push(new Float32Array(GN)); }
  for (let k = 0; k < NDAY; k++) { st.dph[k] = TAU * Math.random(); st.dom[k] = TAU / (DAYP[k] * (0.97 + 0.06 * Math.random())); }
  for (let k = 0; k < NHZ; k++) {
    st.hz.push({
      x: Math.random() * W, y: Math.random() * H * 0.9, sx: 8 + 14 * Math.random(), sy: 5 + 12 * Math.random(),
      vx: (Math.random() - 0.5) * 0.5, vy: (Math.random() - 0.5) * 0.25, ph: TAU * Math.random(), om: TAU / (13 + 40 * Math.random()),
      a: 0.5 + Math.random() * 0.5, tint: Math.random() - 0.5,
    });
  }
  for (let k = 0; k < 6; k++) st.gp.push({ ph: TAU * Math.random(), om: TAU / (11 + 34 * Math.random()), a: 0.22 + 0.16 * Math.random() });
  for (let k = 0; k < NCL; k++) {
    st.cl.push({ x: Math.random() * GW, sg: 3 + 4 * Math.random(), v: (0.05 + 0.1 * Math.random()) * (Math.random() < 0.5 ? -1 : 1), ph: TAU * Math.random(), om: TAU / (24 + 40 * Math.random()), a: 0.35 + 0.3 * Math.random() });
  }
  for (let k = 0; k < NSH; k++) {
    st.sw.push({ kx: 0.09 + 0.07 * Math.random(), ky: 0.16 + 0.14 * Math.random(), vx: (Math.random() - 0.5) * 0.9, vy: 0.5 + 1.2 * Math.random(), ph: TAU * Math.random(), a: 0.045 + 0.03 * Math.random() });
  }
  for (let k = 0; k < 12; k++) st.nzp.push({ ax: (k < 3 ? 0.35 : 0.5) + 0.5 * Math.random(), ay: (k < 3 ? 0.18 : 0.26) + 0.3 * Math.random(), p1: TAU * Math.random(), p2: TAU * Math.random(), o1: TAU / (14 + 36 * Math.random()), o2: TAU / (16 + 40 * Math.random()), a: 0.6 + 0.4 * Math.random() });
  for (let k = 0; k < 3; k++) st.ifp.push({ ax: 0.2 + 0.7 * Math.random(), p: TAU * Math.random(), om: TAU / (79 + 140 * Math.random()), a: 0.9 + 0.8 * Math.random() });
  for (let k = 0; k < 2; k++) st.shp.push({ ky: 0.14 + 0.2 * Math.random(), p: TAU * Math.random(), om: TAU / (31 + 50 * Math.random()), a: 0.7 + 0.3 * Math.random() });
  // starting profiles, then the chemistry settles during the warm-up
  const B = st.B;
  for (let x = 0; x < GW; x++) {
    const nx = 0.55 + 0.45 * sin(0.4 * x + 1.3) * sin(0.17 * x + 0.4);
    for (let y = 0; y < GH; y++) {
      const i = y * GW + x;
      const bump = (c, w) => exp(-((y - c) * (y - c)) / (w * w));
      B[0][i] = (0.7 * exp(-y / 6)) * nx + FLOOR;
      B[1][i] = 0.24 * bump(13, 6) * nx + FLOOR;
      B[2][i] = 0.38 * bump(28, 4.5) * (1.3 - nx) + FLOOR;
      B[3][i] = 0.38 * bump(34, 4) * nx + FLOOR;
      B[4][i] = 0.22 * bump(37, 4) * (1.2 - nx) + FLOOR;
      B[5][i] = 1.1 * sm(YI - 1, YI + 8, y) * nx + FLOOR;
      st.O[i] = max(0, 1 - y / (27 - 9 * log(st.kn.cin / 0.55))) * max(0, 1 - y / (27 - 9 * log(st.kn.cin / 0.55)));
      st.S[i] = 0.16 * (st.kn.cin / 0.55) * sm(24, YI + 4, y);
      st.C[i] = 0.06 + 0.3 * sm(YI - 6, GH - 1, y);
      st.F[i] = cl(0.6 * st.kn.cin / 0.55, 0.15, 0.95) * sm(YI - 2, YI + 5, y);
    }
  }
  // events already under way at the opening, each at its own age
  for (let k = 0; k < 6; k++) { spawnBloom(st); st.blooms[k].t0 = -st.blooms[k].life * Math.random() * 0.7; }
  for (let k = 0; k < 3; k++) { spawnPlume(st); st.plumes[k].t0 = -st.plumes[k].life * Math.random() * 0.7; }
  for (let k = 0; k < 3; k++) { spawnBubble(st, true); }
  return st;
}

function nicheY(st, g, x) {
  // the row where this guild would grow fastest in column x, found by looking at a few rows
  let best = -1, by = YI;
  const lo = g === 0 ? 1 : g === 1 ? 6 : 12, hi = g === 5 ? GH - 4 : YI + 3;
  for (let k = 0; k < 7; k++) {
    const y = lo + floor(Math.random() * (hi - lo));
    const i = y * GW + x;
    const v = growth(g, st.L[i], st.Li[i], st.O[i], st.S[i], st.C[i]) * (g === 5 || g === 0 ? 1 : nicheWin(g, y - (g === 1 ? 14 : st.zc[x]) - 10 * st.off[g][y * GW + x])) / MU[g] - 0.3 * MORT[g] / MU[g] + 0.02 * gauss();
    if (v > best) { best = v; by = y; }
  }
  return by;
}

function spawnBloom(st) {
  let r = Math.random() * SEED_W.reduce((a, b) => a + b, 0), g = 0;
  while (g < NG - 1 && r > SEED_W[g]) { r -= SEED_W[g]; g++; }
  const x = floor(Math.random() * GW);
  let y = nicheY(st, g, x);
  if (Math.random() < 0.3) y = cl(y + floor((Math.random() - 0.5) * 18), 2, GH - 3);   // some are seeded off their niche
  st.blooms.push({ g, x, y, r0: 2 + 2.5 * Math.random(), vr: 0.1 + 0.12 * Math.random(), t0: st.t, life: 26 + 44 * Math.random(), boost: 1 + 1.3 * Math.random() });
}

function spawnPlume(st) {
  st.plumes.push({ x: Math.random() * GW, sg: 1.3 + 1.2 * Math.random(), t0: st.t, life: 20 + 30 * Math.random(), amp: 0.5 + 0.6 * Math.random(), vx: (Math.random() - 0.5) * 0.25, top: 8 + floor(Math.random() * 18), ph: TAU * Math.random() });
}

function spawnBubble(st, anywhere) {
  // nucleates in the mud where sulfate reducers are thick and iron sulfide is black
  let bx = 0, by = 0, best = -1;
  for (let k = 0; k < 4; k++) {
    const gx = floor(Math.random() * GW), gy = YI + 4 + floor(Math.random() * (GH - YI - 6));
    const i = gy * GW + gx;
    const v = st.B[5][i] + 0.5 * st.F[i] + 0.3 * Math.random();
    if (v > best) { best = v; bx = gx; by = gy; }
  }
  const x = cl(bx * 2 + Math.random() * 2, 4, W - 4);
  let y = by * 2 + Math.random() * 2;
  if (anywhere) y = YI * 2 + 10 + Math.random() * (H - YI * 2 - 14) * (Math.random() < 0.5 ? 1 : 0.15 + Math.random());
  st.bubbles.push({ x, y, vx: 0, ph: TAU * Math.random(), om: TAU / (0.7 + 1.1 * Math.random()), ja: 2.5 + 3 * Math.random(), sp: 0.7 + 0.6 * Math.random(), r0: 1.5 + 0.15 * Math.random(), trail: [], age: 0, pop: -1 });
}

// per-frame fields that the model steps read: light waves, clouds, wavy sediment line, lateral noise
function frameFields(st, d) {
  const kn = st.kn, t = st.t;
  for (let k = 0; k < NDAY; k++) st.dph[k] += st.dom[k] * d;
  const dd = 0.63 + 0.2 * sin(st.dph[0]) + 0.14 * sin(st.dph[1]) + 0.1 * sin(st.dph[2]) + 0.06 * sin(st.dph[3]);
  st.day = cl(dd, 0.12, 1.15);
  const I = kn.i0 * st.day;
  for (let x = 0; x < GW; x++) {
    let c = 1;
    for (let k = 0; k < NCL; k++) {
      const q = st.cl[k];
      let dx = abs(x - (q.x + q.v * t)) % GW;
      if (dx > GW / 2) dx = GW - dx;
      const dep = q.a * (0.5 + 0.5 * sin(q.ph + q.om * t));
      c *= 1 - dep * exp(-dx * dx / (2 * q.sg * q.sg));
    }
    st.cloud[x] = I * c;
    let yi = YI;
    for (let k = 0; k < 3; k++) { const p = st.ifp[k]; yi += p.a * sin(p.ax * x + p.p + p.om * t); }
    st.yI[x] = yi;
  }
  for (let y = 0; y < GH; y++) {
    let s = 0;
    for (let k = 0; k < 2; k++) { const p = st.shp[k]; s += p.a * sin(p.ky * y + p.p + p.om * t); }
    st.shr[y] = s * (1 - sm(YI - 6, YI + 6, y) * 0.6);
  }
  for (let y = 0; y < GH; y++) st.nut[y] = exp(-y / (7 + 3 * kn.lat));
  // mud mask
  for (let y = 0; y < GH; y++) for (let x = 0; x < GW; x++) st.mud[y * GW + x] = sm(st.yI[x] - 1.5, st.yI[x] + 1.5, y);
  // lateral noise in growth, four separable products with their own slow clocks
  const nf = st.nf;
  for (let f = 0; f < 4; f++) nf[f].fill(0);
  for (let k = 0; k < 12; k++) {
    const q = st.nzp[k];
    const dst = nf[k % 4];
    for (let y = 0; y < GH; y++) {
      const sy = sin(q.ay * y + q.p2 + q.o2 * t) * q.a * 0.55;
      for (let x = 0; x < GW; x++) dst[y * GW + x] += sy * sin(q.ax * x + q.p1 + q.o1 * t);
    }
  }
  // each guild reads its own mix of the four fields: its offset against the chemocline and its mottle
  for (let g = 0; g < 5; g++) {
    const m = MIXN[g], o = st.off[g];
    for (let i = 0; i < GN; i++) o[i] = m[0] * nf[0][i] + m[1] * nf[1][i] + m[2] * nf[2][i] + m[3] * nf[3][i];
  }
  // plumes: upward speed per column
  st.up.fill(0);
  for (let k = st.plumes.length - 1; k >= 0; k--) {
    const p = st.plumes[k];
    const age = t - p.t0;
    if (age > p.life) { st.plumes.splice(k, 1); continue; }
    const env = sm(0, 0.2 * p.life, age) * (1 - sm(0.65 * p.life, p.life, age)) * (0.75 + 0.25 * sin(p.ph + 0.5 * age));
    p.x += p.vx * d;
    for (let x = 0; x < GW; x++) {
      let dx = abs(x - p.x) % GW;
      if (dx > GW / 2) dx = GW - dx;
      st.up[x] += p.amp * env * exp(-dx * dx / (2 * p.sg * p.sg));
    }
  }
  // blooms: a boost of growth for one guild in a patch that spreads
  for (let g = 0; g < NG; g++) st.bst[g].fill(1);
  for (let k = st.blooms.length - 1; k >= 0; k--) {
    const b = st.blooms[k];
    const age = t - b.t0;
    if (age > b.life) { st.blooms.splice(k, 1); continue; }
    const env = sm(0, 0.18 * b.life, age) * (1 - sm(0.6 * b.life, b.life, age));
    const R = b.r0 + b.vr * age * TS * 0.5;
    const arr = st.bst[b.g];
    const x0 = floor(b.x - R - 3), x1 = floor(b.x + R + 3), y0 = max(0, floor(b.y - R * 0.7 - 3)), y1 = min(GH - 1, floor(b.y + R * 0.7 + 3));
    for (let y = y0; y <= y1; y++) {
      for (let xx = x0; xx <= x1; xx++) {
        const dx = xx - b.x, dy = (y - b.y) / 0.7;
        const r2 = dx * dx + dy * dy;
        if (r2 > (R + 3) * (R + 3)) continue;
        const x = ((xx % GW) + GW) % GW;
        arr[y * GW + x] += b.boost * env * (1 - sm(R * 0.6, R + 2.5, sqrt(r2)));
      }
    }
  }
}

function step(st, h) {
  const kn = st.kn;
  const A = st.B[0], Hh = st.B[1], Np = st.B[2], Pp = st.B[3], Gg = st.B[4], Sr = st.B[5];
  const O = st.O, S = st.S, C = st.C, F = st.F, Lt = st.L, mud = st.mud;
  const nO = st.nO, nS = st.nS, nC = st.nC, nB = st.nB, B = st.B;
  const lat = kn.lat;
  // light, top to bottom, shaded by the biomass above
  // the algae take the visible light; the purple and green bacteria live on the light that is left in the red and infrared
  const Li = st.Li;
  for (let x = 0; x < GW; x++) {
    let I = st.cloud[x], J = I;
    for (let y = 0; y < GH; y++) {
      const i = y * GW + x;
      Lt[i] = I; Li[i] = J;
      I *= exp(-(0.03 + 0.22 * A[i] + 0.08 * (Np[i] + Pp[i]) + 0.06 * Gg[i] + 0.05 * Hh[i] + 0.9 * mud[i]));
      J *= exp(-(0.02 + 0.05 * A[i] + 0.12 * (Np[i] + Pp[i]) + 0.1 * Gg[i] + 0.9 * mud[i]));
    }
  }
  // the chemocline row of each column, from the oxygen, smoothed sideways
  const zc = st.zc, zt = st.zt;
  for (let x = 0; x < GW; x++) {
    let y = 1;
    while (y < GH - 1 && O[y * GW + x] > 0.12) y++;
    const a = O[(y - 1) * GW + x], b = O[y * GW + x];
    zt[x] = y - 1 + (a - 0.12) / max(1e-4, a - b);
  }
  for (let pass = 0; pass < 2; pass++) for (let x = 0; x < GW; x++) zc[x] = pass ? 0.5 * zc[x] + 0.25 * (zc[(x + GW - 1) % GW] + zc[(x + 1) % GW]) : 0.5 * zt[x] + 0.25 * (zt[(x + GW - 1) % GW] + zt[(x + 1) % GW]);
  const dsum = [0, 0, 0, 0, 0, 0];
  const gk = st.gk;
  for (let y = 0; y < GH; y++) {
    const yu = y > 0 ? y - 1 : 0, yd = y < GH - 1 ? y + 1 : GH - 1;
    for (let x = 0; x < GW; x++) {
      const i = y * GW + x;
      const xl = y * GW + (x > 0 ? x - 1 : GW - 1), xr = y * GW + (x < GW - 1 ? x + 1 : 0);
      const iu = yu * GW + x, id = yd * GW + x;
      const o = O[i], s = S[i], c = C[i], L = Lt[i], Lj = Li[i], f = F[i];
      const dco = (0.7 - 0.38 * mud[i]);
      const dl = dco * lat;
      // diffusion of the three solutes
      const lO = dl * (O[xl] + O[xr] - 2 * o) + dco * (O[iu] + O[id] - 2 * o);
      let lS = dl * (S[xl] + S[xr] - 2 * s) + dco * (S[iu] + S[id] - 2 * s);
      let lC = dl * (C[xl] + C[xr] - 2 * c) + dco * (C[iu] + C[id] - 2 * c);
      // growth, with a ceiling of space and lateral noise
      const tot = A[i] + Hh[i] + Np[i] + Pp[i] + Gg[i] + Sr[i];
      const cap = max(0, 1 - tot / KCAP);
      const nzv = exp(0.8 * st.nf[0][i]);
      let rA = 0, rC = 0, rS = 0, rO = 0;
      for (let g = 0; g < NG; g++) {
        const b = B[g][i];
        const pot = growth(g, L, Lj, o, s, c) * (g === 5 ? 0.12 + 0.88 * mud[i] : g === 0 ? 0.12 + 0.88 * st.nut[y] : nicheWin(g, y - (g === 1 ? 14 : st.zc[x]) - 10 * st.off[g][i]));
        const gr = pot * cap * st.bst[g][i] * nzv * gk[g];
        const mort = MORT[g];
        const bl = B[g];
        const lb = DB[g] * (bl[xl] + bl[xr] - 2 * b) + 0.03 * (bl[iu] + bl[id] - 2 * b);
        let v = b + h * (b * (gr - mort) + lb);
        // what the neighbours keep dormant: a thin inoculum wherever the guild could grow well
        const fl = FLOOR + 0.1 * (pot / MU[g]) * (pot / MU[g]);
        if (v < fl) v = fl;
        else if (v > 1.4) v = 1.4;
        nB[g][i] = v;
        dsum[g] += v;
        rC += (g === 0 ? 0.3 : g === 1 ? 0.25 : 0.05) * mort * b;
        switch (g) {
          case 0: rO += 0.15 * gr * b; break;
          case 1: rO -= 0.05 * gr * b; rC -= 0.08 * gr * b; break;
          case 2: rC -= 0.06 * gr * b; break;
          case 3: rS -= 0.05 * gr * b; break;
          case 4: rS -= 0.06 * gr * b; break;
          default: rS += 0.1 * gr * b * exp(0.6 * st.nf[2][i]); rC -= 0.05 * gr * b; break;
        }
      }
      // sulfide and oxygen meet
      let ox = 1.6 * o * s;
      const oxMax = min(o * 2 / h, s / h) * 0.5;
      if (ox > oxMax) ox = oxMax;
      // iron sulfide
      const fe = 0.1 + 0.9 * mud[i];
      let dF = 0.05 * s * fe * (1 - f) - 0.008 * f - 0.18 * f * o;
      nS[i] = s + h * (lS + rS - ox - 0.01 * s * mud[i]);
      lC += 0.02 * mud[i] * (kn.cin * (0.3 + 0.7 * sm(YI, GH - 1, y)) - c) - 0.025 * c * (1 - mud[i]);
      nO[i] = o + h * (lO + rO - 0.5 * ox);
      nC[i] = c + h * (lC + rC);
      F[i] = cl(f + h * dF, 0, 1);
    }
  }
  for (let g = 0; g < NG; g++) { const t = B[g]; st.B[g] = nB[g]; st.nB[g] = t; }
  for (let g = 0; g < NG - 1; g++) gk[g] = cl(gk[g] + h * 0.035 * (SHARE[g] - dsum[g] / GN) / SHARE[g], 0.3, 5);
  // plumes lift sulfide and carbon, a shear tilts the water, bubbles pump
  const up = st.up;
  for (let x = 0; x < GW; x++) {
    const u = up[x] * kn.plume * h;
    if (u < 0.002) continue;
    for (let y = 0; y < GH - 1; y++) {
      const i = y * GW + x;
      const prof = sm(1, 12, y) * (1 - 0.8 * sm(YI + 4, GH - 1, y) * 0.3);
      const k = min(0.5, u * prof);
      nS[i] += k * (nS[i + GW] - nS[i]);
      nC[i] += k * (nC[i + GW] - nC[i]);
    }
  }
  const sh = kn.shear * h;
  const rt = st.rowTmp;
  const bs = [nS, nC, nO];
  for (let y = 1; y < GH; y++) {
    const s = st.shr[y] * sh;
    if (abs(s) < 1e-4) continue;
    const sf = floor(s), fr = s - sf;
    for (let q = 0; q < 3; q++) {
      const a = bs[q];
      const base = y * GW;
      for (let x = 0; x < GW; x++) {
        const x0 = (((x - sf) % GW) + GW) % GW, x1 = (x0 - 1 + GW) % GW;
        rt[x] = a[base + x0] * (1 - fr) + a[base + x1] * fr;
      }
      for (let x = 0; x < GW; x++) a[base + x] = rt[x];
    }
  }
  const D = st.D;
  for (let i = 0; i < GN; i++) { D[i] *= 0.985; }
  // boundaries: oxygen at saturation on top, organic carbon seeping in at the foot
  for (let x = 0; x < GW; x++) {
    nO[x] = 1; nS[x] = 0; nC[x] = 0;
    nO[GW + x] += 0.15 * (1 - nO[GW + x]);
    const feed = kn.cin * (0.75 + 0.5 * (0.5 + 0.5 * sin(0.7 * x + 0.5 * st.t * 0.1 + 1.3) * sin(0.31 * x - 0.17 * st.t * 0.1)));
    nC[(GH - 1) * GW + x] = feed;
    nC[(GH - 2) * GW + x] += 0.4 * (feed - nC[(GH - 2) * GW + x]);
    nO[(GH - 1) * GW + x] = 0;
  }
  for (let i = 0; i < GN; i++) {
    O[i] = cl(nO[i], 0, 1.05);
    S[i] = cl(nS[i], 0, 3);
    C[i] = cl(nC[i], 0, 3);
  }
}

export function setup(params) { params.st = null; }

function bubbleStep(st, d) {
  const kn = st.kn;
  st.bubAcc += d * kn.rate;
  while (st.bubAcc >= 1 && st.bubbles.length < 14) { st.bubAcc -= 1; spawnBubble(st, false); }
  if (st.bubAcc >= 1) st.bubAcc = 0.99;
  const S = st.S, C = st.C, Dd = st.D;
  for (let k = st.bubbles.length - 1; k >= 0; k--) {
    const b = st.bubbles[k];
    b.age += d;
    const inMud = b.y > st.yI[cl(floor(b.x / 2), 0, GW - 1)] * 2;
    if (b.pop < 0) {
      const sp = (inMud ? 6.5 : 11) * b.sp;
      b.y -= sp * d;
      b.vx = b.ja * sin(b.ph + b.om * b.age) + b.ja * 0.5 * sin(2.3 * b.ph + 2.7 * b.om * b.age) + 0.8 * gauss();
      b.x += b.vx * d;
      b.x = cl(b.x, 4, W - 4);
      b.r = b.r0 + 0.6 * (1 - b.y / H);
      const last = b.trail[b.trail.length - 1];
      if (!last || (last.x - b.x) * (last.x - b.x) + (last.y - b.y) * (last.y - b.y) > 1.6) b.trail.push({ x: b.x, y: b.y, a: 0 });
      // stirs the sediment and lifts a little of what lies under it
      const gx = cl(floor(b.x / 2), 0, GW - 1), gy = cl(floor(b.y / 2), 1, GH - 3);
      const kk = min(0.4, 2.5 * d);
      for (let dy = -1; dy <= 1; dy++) {
        const yy = cl(gy + dy, 1, GH - 3);
        for (let dx = -1; dx <= 1; dx++) {
          const xx = (gx + dx + GW) % GW, i = yy * GW + xx;
          S[i] += kk * (S[i + 2 * GW] - S[i]);
          C[i] += kk * (C[i + 2 * GW] - C[i]);
          if (inMud) Dd[i] = min(1, Dd[i] + 3 * d * (dx === 0 && dy === 0 ? 1 : 0.5));
        }
      }
      if (b.y < 5) { b.pop = 0; }
    } else {
      b.pop += d;
      if (b.pop > 0.5) { st.bubbles.splice(k, 1); continue; }
    }
    for (const q of b.trail) q.a += d;
    while (b.trail.length && b.trail[0].a > 1.1) b.trail.shift();
  }
}

export function update(dt, input, params) {
  const kv = (input && input.knobValues) || [0, 2, 0, 0.06];
  const st = params.st || (params.st = initState(kv));
  st.kn = knobSet(kv);
  const d = cl(dt || 0, 0, 0.1);
  if (!st.warm) {
    st.warm = 1;
    frameFields(st, 0);
    for (let i = 0; i < 550; i++) step(st, HSTEP);
  }
  st.t += d;
  // every slow clock also wanders a little, so no wave comes round to the same phase twice
  const rw = 0.06 * sqrt(d), rv = 0.27 * sqrt(d);
  for (let k = 0; k < NDAY; k++) st.dph[k] += rw * gauss();
  for (const q of st.hz) q.ph += rv * gauss();
  for (const q of st.gp) q.ph += q.om * d + rv * gauss();
  for (const q of st.cl) q.ph += rw * gauss();
  for (const q of st.nzp) { q.p1 += rv * gauss(); q.p2 += rv * gauss(); }
  for (const q of st.sw) q.ph += rv * gauss();
  for (const q of st.ifp) q.p += rw * gauss();
  for (const q of st.shp) q.p += rw * gauss();
  for (let k = 0; k < 2; k++) st.wp[k] += rw * gauss();
  frameFields(st, d);
  st.acc += d * TS;
  let guard = 0;
  while (st.acc >= HSTEP && guard < 4) { step(st, HSTEP); st.acc -= HSTEP; guard++; }
  if (st.acc > 2 * HSTEP) st.acc = 0;
  if (st.t >= st.nextBloom) { if (st.blooms.length < 11) spawnBloom(st); st.nextBloom = st.t + 2 + 5 * Math.random(); }
  if (st.t >= st.nextPlume) { if (st.plumes.length < 5) spawnPlume(st); st.nextPlume = st.t + 6 + 14 * Math.random(); }
  bubbleStep(st, d);
}

// ---- drawing -------------------------------------------------------------------------------
// species colours turned round the wheel in YIQ, which keeps their luminance
function colours(hue) {
  const a = TAU * hue, ca = cos(a), sa = sin(a);
  const out = [];
  for (let g = 0; g < 5; g++) {
    const c = COL[g];
    const Y = 0.299 * c[0] + 0.587 * c[1] + 0.114 * c[2];
    const I = 0.596 * c[0] - 0.274 * c[1] - 0.322 * c[2];
    const Q = 0.211 * c[0] - 0.523 * c[1] + 0.312 * c[2];
    const I2 = I * ca - Q * sa, Q2 = I * sa + Q * ca;
    out.push([max(0, Y + 0.956 * I2 + 0.621 * Q2), max(0, Y - 0.272 * I2 - 0.647 * Q2), max(0, Y - 1.106 * I2 + 1.703 * Q2)]);
  }
  return out;
}

const WATER_TOP = [7, 58, 66];
const WATER_DEEP = [5, 40, 54];
const UMBER = [86, 52, 28];
const GRAPHITE = [37, 34, 54];

function paintGrid(st) {
  const B = st.B, kn = st.kn;
  const col = colours(kn.hue);
  const [gr, gg, gb] = st.gbuf;
  const t = st.t;
  const day = 0.6 + 0.4 * st.day;
  for (let y = 0; y < GH; y++) {
    for (let x = 0; x < GW; x++) {
      const i = y * GW + x;
      // light that reaches this cell, as the model saw it
      const lf = cl(st.L[i] / (kn.i0 * 0.8), 0, 1);
      const shade = (0.5 + 0.5 * sqrt(lf)) * kn.shine;
      let mr = 0, mg = 0, mb = 0, sw = 0, cov = 1;
      const n1 = st.nf[0][i], n2 = st.nf[1][i];
      for (let k = 0; k < 5; k++) {
        // each guild is seen through its own lateral mottle, so a mat is a set of patches and tongues and not a ruled stripe
        const be = B[k][i] * (1 + 0.6 * st.off[k][i]) * (k === 0 ? 0.7 + 0.6 * kn.lk : 1);
        const w = sm(0.04, 0.3, be) * (1 + st.gp[k].a * sin(st.gp[k].ph));
        const om = w * sqrt(w);
        mr += om * col[k][0]; mg += om * col[k][1]; mb += om * col[k][2]; sw += om;
        cov *= 1 - 0.95 * cl(w, 0, 1);
      }
      cov = 1 - cov;
      if (sw > 1e-6) { mr /= sw; mg /= sw; mb /= sw; }
      const ink = cov * (0.72 + 0.28 * shade / kn.shine) * kn.shine * (0.85 + 0.15 * day);
      let r = mr * ink, g = mg * ink, b = mb * ink;
      // sulfide haze, pale and warm, makes the plumes visible
      const s = st.S[i];
      const sh2 = (1 - st.mud[i]) * (1 - exp(-1.3 * s)) * 0.5;
      r += 40 * sh2 * shade; g += 36 * sh2 * shade; b += 16 * sh2 * shade;
      // the organic carbon in the mud
      const cc = st.mud[i] * min(1.2, 1.6 * st.C[i]) * (0.35 + 0.65 * cl((y - YI) / 18, 0, 1)) * 0.6;
      r += 84 * cc; g += 46 * cc; b += 14 * cc;
      gr[i] = r; gg[i] = g; gb[i] = b;
      st.gCov[i] = cov;
      st.gF[i] = st.F[i];
      st.gN[i] = 0.6 * n1 + 0.4 * n2;
      st.gSh[i] = shade;
    }
  }
  // haze lobes and sliding light, on the grid
  const hzf = st.hzf;
  hzf.fill(0);
  const gd = st.gD;
  for (let i = 0; i < GN; i++) gd[i] = st.D[i];
  const hs = st.hz;
  for (let k = 0; k < NHZ; k++) {
    const q = hs[k];
    const cx = ((q.x + q.vx * t) % W + W) % W, cy = (q.y + 14 * sin(0.03 * t * (k + 1) + k) + q.vy * t * 0) ;
    const amp = q.a * sin(q.ph + q.om * t);
    const gx0 = floor((cx - 2.5 * q.sx) / 2), gx1 = floor((cx + 2.5 * q.sx) / 2);
    const gy0 = max(0, floor((cy - 2.5 * q.sy) / 2)), gy1 = min(GH - 1, floor((cy + 2.5 * q.sy) / 2));
    for (let y = gy0; y <= gy1; y++) {
      const dy = (y * 2 + 1 - cy) / q.sy;
      for (let xx = gx0; xx <= gx1; xx++) {
        const dx = (xx * 2 + 1 - cx) / q.sx;
        const x = ((xx % GW) + GW) % GW;
        hzf[y * GW + x] += amp * exp(-0.5 * (dx * dx + dy * dy));
      }
    }
  }
  const sw = st.sw;
  for (let y = 0; y < GH; y++) {
    const dep = 1 - 0.7 * sm(0, YI, y) * 0.8;
    for (let x = 0; x < GW; x++) {
      const i = y * GW + x;
      let v = 0;
      for (let k = 0; k < NSH; k++) { const q = sw[k]; v += q.a * sin(q.kx * x * 2 + q.ky * y * 2 + q.ph + (q.vx * 0 + q.vy) * t * 1.0); }
      const m = st.mud[i];
      hzf[i] = hzf[i] * 0.5 + v * (1 - m) * dep;
    }
  }
}

const yiLed = new Float32Array(W);

export function draw(display, params) {
  if (!params.st) update(0, { knobValues: [0, 2, 0, 0.06] }, params);
  const st = params.st, kn = st.kn;
  paintGrid(st);
  const [gr, gg, gb] = st.gbuf;
  const gF = st.gF, gD = st.gD, hzf = st.hzf, gSh = st.gSh, gN = st.gN, gCov = st.gCov;
  for (let x = 0; x < W; x++) {
    const gx = (x + 0.5) * 0.5 - 0.5;
    const x0 = floor(gx), fx = gx - x0;
    yiLed[x] = (st.yI[((x0 % GW) + GW) % GW] * (1 - fx) + st.yI[(((x0 + 1) % GW) + GW) % GW] * fx) * 2;
  }
  const out = st.out || (st.out = new Float32Array(W * H * 3));
  // stirring sets the water rocking: the layers lift and sink in slow waves across the panel
  const wa = 0.5 + 3.4 * kn.bk * kn.bk;
  const wp = st.wp, tt = st.t;
  const warp = st.warp;
  for (let x = 0; x < W; x++) warp[x] = wa * (0.6 * sin(TAU * x / 41 + wp[0] + TAU * tt / 11.3) + 0.4 * sin(TAU * x / 23.5 - wp[1] - TAU * tt / 7.9));
  for (let y = 0; y < H; y++) {
    const tw = y / H;
    const wr = WATER_TOP[0] + (WATER_DEEP[0] - WATER_TOP[0]) * tw, wg = WATER_TOP[1] + (WATER_DEEP[1] - WATER_TOP[1]) * tw, wb = WATER_TOP[2] + (WATER_DEEP[2] - WATER_TOP[2]) * tw;
    for (let x = 0; x < W; x++) {
      const gx = (x + 0.5) * 0.5 - 0.5;
      const yw = y + warp[x];
      const gy = cl((yw + 0.5) * 0.5 - 0.5, 0, GH - 1.001);
      const y0 = floor(gy), fy = gy - y0, y1 = y0 + 1;
      let xa = floor(gx);
      const fx = gx - xa;
      const xb = (xa + 1) % GW;
      xa = ((xa % GW) + GW) % GW;
      const i00 = y0 * GW + xa, i10 = y0 * GW + xb, i01 = y1 * GW + xa, i11 = y1 * GW + xb;
      const w00 = (1 - fx) * (1 - fy), w10 = fx * (1 - fy), w01 = (1 - fx) * fy, w11 = fx * fy;
      let r = gr[i00] * w00 + gr[i10] * w10 + gr[i01] * w01 + gr[i11] * w11;
      let g = gg[i00] * w00 + gg[i10] * w10 + gg[i01] * w01 + gg[i11] * w11;
      let b = gb[i00] * w00 + gb[i10] * w10 + gb[i01] * w01 + gb[i11] * w11;
      const cv = gCov[i00] * w00 + gCov[i10] * w10 + gCov[i01] * w01 + gCov[i11] * w11;
      const F = gF[i00] * w00 + gF[i10] * w10 + gF[i01] * w01 + gF[i11] * w11;
      const Dd = gD[i00] * w00 + gD[i10] * w10 + gD[i01] * w01 + gD[i11] * w11;
      const hz = hzf[i00] * w00 + hzf[i10] * w10 + hzf[i01] * w01 + hzf[i11] * w11;
      const sh = gSh[i00] * w00 + gSh[i10] * w10 + gSh[i01] * w01 + gSh[i11] * w11;
      const mn = gN[i00] * w00 + gN[i10] * w10 + gN[i01] * w01 + gN[i11] * w11;
      const m = sm(yiLed[x] - 2.4, yiLed[x] + 2.4, yw + 0.5);
      // water: dark teal, brighter near the light, lifted and tinted by the slow haze lobes
      const lightW = (0.6 + 0.4 * sh) * (0.65 + 0.7 * kn.lk);
      const wf = lightW * (1 + 1.2 * (hz < -0.3 ? -0.3 : hz));
      let br = wr * wf, bg = wg * wf, bb = wb * wf;
      // mud: umber at the sediment line going to iron-sulfide black with depth and with the iron sulfide the model has made, mottled, lighter where bubbles stirred it
      const dep = cl((yw + 0.5 - yiLed[x]) / 60, 0, 1);
      const blk = cl(1.7 * F - 0.25 + 0.6 * dep + 0.2 * mn, 0, 1);
      const bk = blk * blk * (3 - 2 * blk);
      const mf = (1 + 0.7 * Dd + 0.6 * hz) * (1 + 0.16 * mn) * kn.mshine;
      const mr = (UMBER[0] + (GRAPHITE[0] - UMBER[0]) * bk) * mf, mg = (UMBER[1] + (GRAPHITE[1] - UMBER[1]) * bk) * mf, mb = (UMBER[2] + (GRAPHITE[2] - UMBER[2]) * bk) * mf;
      br += (mr - br) * m; bg += (mg - bg) * m; bb += (mb - bb) * m;
      const o = (y * W + x) * 3;
      const k0 = 1 - cv, k1 = 1 + 0.7 * hz;
      out[o] = br * k0 + r * k1; out[o + 1] = bg * k0 + g * k1; out[o + 2] = bb * k0 + b * k1;
    }
  }
  drawBubbles(st, out);
  for (let p = 0; p < W * H; p++) {
    let r = out[p * 3], g = out[p * 3 + 1], bl = out[p * 3 + 2];
    const mx = r > g ? (r > bl ? r : bl) : (g > bl ? g : bl);
    if (mx > 200) { const k = (200 + 55 * (1 - exp(-(mx - 200) / 55))) / mx; r *= k; g *= k; bl *= k; }
    display.setPixel(p % W, (p / W) | 0, r < 0 ? 0 : (r + 0.5) | 0, g < 0 ? 0 : (g + 0.5) | 0, bl < 0 ? 0 : (bl + 0.5) | 0);
  }
}

function blob(out, cx, cy, rad, rr, gg, bb, a, ring) {
  const x0 = max(0, floor(cx - rad - 1.5)), x1 = min(W - 1, floor(cx + rad + 1.5));
  const y0 = max(0, floor(cy - rad - 1.5)), y1 = min(H - 1, floor(cy + rad + 1.5));
  for (let y = y0; y <= y1; y++) {
    for (let x = x0; x <= x1; x++) {
      const d = sqrt((x + 0.5 - cx) * (x + 0.5 - cx) + (y + 0.5 - cy) * (y + 0.5 - cy));
      let w;
      if (ring) {
        const rim = cl(1 - abs(d - (rad - 0.45)) / 0.95, 0, 1);
        const inner = cl((rad - d) / 1.2, 0, 1) * 0.3;
        w = rim * 1.0 + inner * (1 - rim);
      } else {
        w = cl(1 - d / rad, 0, 1);
        w = w * w * (3 - 2 * w);
      }
      if (w <= 0) continue;
      const o = (y * W + x) * 3;
      const k = a * w;
      out[o] += (rr - out[o]) * k * (ring ? 1 : 0.7);
      out[o + 1] += (gg - out[o + 1]) * k * (ring ? 1 : 0.7);
      out[o + 2] += (bb - out[o + 2]) * k * (ring ? 1 : 0.7);
    }
  }
}

function drawBubbles(st, out) {
  for (const b of st.bubbles) {
    // the trail: short, soft, two LED across
    for (const q of b.trail) {
      const a = 0.55 * exp(-q.a / 0.45);
      if (a > 0.04) blob(out, q.x, q.y, 2.1, CREAM[0], CREAM[1], CREAM[2], a, false);
    }
    if (b.pop < 0) {
      const r = b.r || b.r0;
      blob(out, b.x, b.y, r + 0.2, 20, 14, 8, 0.28, false);
      blob(out, b.x, b.y, r + 0.55, CREAM[0], CREAM[1], CREAM[2], 0.95, true);
    } else {
      const k = b.pop / 0.5;
      blob(out, b.x, b.y + 0.5, 2.6 + 2.2 * k, CREAM[0], CREAM[1], CREAM[2], 0.9 * (1 - k), true);
    }
  }
}
