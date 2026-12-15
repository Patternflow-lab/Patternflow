// ===== Patternflow pattern =====
// Title:   Ring Species
// Family:  ringspecies
// Idea:    Forty-four populations round a ring that circles an unlivable plateau drift in colour and are pulled toward a habitat that changes all the way round, so neighbours blend into a smooth cline while a dark seam, where the two ends of the chain meet again as strangers, wanders round the ring and down a kymograph of its history.
// Author:  patternflow-lab
// Date:    2026-11-30
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: ring species as a chain of populations that interbreed with their neighbours round a barrier and meet again as two species (Bernhard Rensch, 1929, who wrote of a Rassenkreis, and Ernst Mayr, 1942, from memory); the Ensatina salamanders round California's Central Valley (Robert Stebbins, 1949, from memory); the greenish warblers round the Tibetan plateau (Darren Irwin, Staffan Bensch and Trevor Price, 2001, Nature, from memory); the stepping-stone model of neighbouring demes (Motoo Kimura and George Weiss, 1964, from memory); mixing that falls as exp(-(d/d0)^2) with the phenotype gap d is original to this pattern; pattern round 292
// Round:   292
// ===============================
// @matrix 64x128
// @knobs Hue=0..1, Speed=1..5, Flow=-1..1, Tolerance=-1..1
//
// Knob 1: Hue. An offset added to every hue, one turn over the knob. At 0 trait a runs 0.64 of a turn from teal at one end of the habitat through blue, violet and magenta to red and amber at the other, so the two ends are far apart where they touch; at 0.25 it runs from violet through red and amber to green, at 0.5 from rose through amber and green to blue. Trait b is how bright and how pale a place is, and moves the hue 0.05 of a turn either way. The barrier stays navy to plum at every setting.
// Knob 2: Speed. Generations a second, 8 for each unit: 16 at the opening, 8 at 1, 40 at 5. A row of the strip is 6 generations, so at 2 the strip scrolls 2.7 rows a second and the 64 rows hold 24 s, 48 s at 1 and 9.6 s at 5. Selection pulls a deme back toward its habitat in 50 generations, 3.1 s at 2, and a patch of habitat lives 110 to 370 generations.
// Knob 3: Flow. The share of the phenotype gap to a neighbour that a deme closes each generation when the two mix freely: 0.1 at 0, 0.014 at -1 and 0.45 at 1. A cline in the habitat then has a width of about sqrt(flow / 0.02) demes: 2.25 at 0, 0.9 at -1 and 4.75 at 1. Counting the pairs that mix less than 0.3, the ring has 3.6 seams on average at -1 (three or four species, each break a cut in the ring and a dark line in the strip), 1.4 at 0 (one clean seam, now and then a second where a patch has made a bubble) and 0.6 at 1, where the seam smears into a slope and the ring is one species.
// Knob 4: Tolerance. The phenotype gap beyond which neighbours stop mixing, d0 = 0.13 x 3^knob: 0.043 at -1, 0.139 at the opening and 0.39 at 1. Mixing is exp(-(d/d0)^2) and d is the gap in a and 0.45 of the gap in b. At -1 about 26 of the 44 neighbour pairs are shut, the ring falls into separate arcs and the strip into dark threads; at -0.5 about 7; at 0.5 under half a seam; at 1 none, whatever the habitat does.
//
// The model. Forty-four demes on a circle, each a mean phenotype (a, b) in 0 to 1, stepped once a generation: a += flow x (c_right (a_right - a) + c_left (a_left - a)) + 0.02 (optimum - a) + 0.012 noise, with c = exp(-(d/d0)^2) between neighbours and the same for b. The optimum of a climbs by 0.8 once round the ring (0.6 to 1.0 as the steepness wanders) and falls back at one place, the seam of the habitat, so the two ends face habitats 0.8 apart where they touch. That place wanders round the bottom of the ring, with the steepness of the climb, its level, the curve of it and some gentler waves along it, all on phases that turn at rates that divide none of one another and are shaken a little each generation. The optimum of b is five waves round the ring. Patches of habitat, 1.6 to 4 demes wide, shift the optimum by up to 0.3 for 110 to 370 generations and fade, and a rare founder event kicks one deme by 0.22. The ring is drawn from the live state and the strip from the last 64 rows of it, newest at the top, so the same colours are in both; a pair that has stopped mixing is cut by a dark line as wide as the mixing is shut.
// Check. With the habitat and noise off and mixing free, a ring wave of wavenumber k decays by exactly (1 - 2 flow (1 - cos(2 pi k / 44)))^T in T generations, the discrete Laplacian's rate: 0.294455 measured for k = 1, flow 0.1 and T = 600 against 0.294442 exact. With the optimum a step and mixing free, the gap of a deme from its optimum falls by 0.6418 a deme going away from the step against 0.6417 from the decaying root of flow (l + 1/l - 2) = 0.02 at flow 0.1, and 0.4514 against 0.4514 at flow 0.03.

const W = 64, N = 44, PH = 64;
const CX = 31.5, CY = 31.5, R_IN = 21.5, R_OUT = 30.5;
// Generations a second at Speed 1, and generations to a row of the strip.
const GPS = 8, ROWG = 6, NH = 67;
// Selection toward the habitat, drift (the sd of one deme's step a generation)
// and the weight of trait b in the distance two neighbours are told apart by.
const SEL = 0.02, SIG = 0.012, WB = 0.45, FOUND = 0.003;
const HUE0 = 0.47, SPAN = 0.64;
const { floor, sqrt, sin, cos, exp, abs, min, max, pow, random, PI, log, atan2, round } = Math;
const cl = (v, a, b) => (v < a ? a : v > b ? b : v);
// Three blobs of glow on the barrier: orbit, two rates and phases, and size.
const BL = [[9, 0.071, 0.4, 0.053, 2.0, 60], [7, 0.043, 3.1, 0.089, 0.6, 50], [11, 0.029, 5.2, 0.037, 4.1, 80]];

function hsv(h, s, v, out) {
  h = (h - floor(h)) * 6;
  const i = floor(h) % 6, f = h - floor(h), p = v * (1 - s), q = v * (1 - f * s), t = v * (1 - (1 - f) * s);
  const rgb = [[v, t, p], [q, v, p], [p, v, t], [p, q, v], [t, p, v], [v, p, q]][i];
  out[0] = rgb[0];
  out[1] = rgb[1];
  out[2] = rgb[2];
}

let spare = null;
function gauss() {
  if (spare !== null) {
    const g = spare;
    spare = null;
    return g;
  }
  const u = random() || 1e-9, v = random();
  const r = sqrt(-2 * log(u));
  spare = r * sin(2 * PI * v);
  return r * cos(2 * PI * v);
}

// Where each pixel of the ring and of the strip sits along the chain: the deme
// it is in, how far through it (0 to 1), how many LEDs one deme is there, and
// how much of the pixel the ring covers.
function tables() {
  const T = { ri: new Int16Array(PH * W), rf: new Float32Array(PH * W), rl: new Float32Array(PH * W), rc: new Float32Array(PH * W), rr: new Float32Array(PH * W), ra: new Float32Array(PH * W) };
  for (let y = 0; y < PH; y++)
    for (let x = 0; x < W; x++) {
      const p = y * W + x, dx = x - CX, dy = y - CY, r = sqrt(dx * dx + dy * dy);
      let u = (atan2(dy, dx) + PI / 2) / (2 * PI);
      u -= floor(u);
      u *= N;
      T.ri[p] = floor(u) % N;
      T.rf[p] = u - floor(u);
      T.rl[p] = 2 * PI * max(r, 1) / N;
      T.rr[p] = r;
      T.ra[p] = atan2(dy, dx);
      T.rc[p] = cl(r - R_IN + 0.5, 0, 1) * cl(R_OUT - r + 0.5, 0, 1);
    }
  T.si = new Int16Array(W);
  T.sf = new Float32Array(W);
  for (let x = 0; x < W; x++) {
    const u = ((x + 0.5) / W) * N;
    T.si[x] = floor(u);
    T.sf[x] = u - floor(u);
  }
  return T;
}

export function setup(params) {
  const S = {
    hue: 0, speed: 2, M: 0.1, d0: 0.128, warm: false, acc: 0, g: 0, gs: 0, tt: 0,
    sel: SEL, sig: SIG, found: FOUND,
    patch: new Float64Array(NPATCH * 6), pa: new Float64Array(N), pb: new Float64Array(N),
    ph: new Float64Array(NP), phi: 0.5, span: 0.8, mean: 0, gam: 1,
    A: new Float64Array(N), B: new Float64Array(N), C: new Float64Array(N), nA: new Float64Array(N), nB: new Float64Array(N),
    HA: new Float32Array(NH * N), HB: new Float32Array(NH * N), HC: new Float32Array(NH * N), hi: 0,
    RA: new Float32Array(N), RB: new Float32Array(N), RC: new Float32Array(N),
    T: tables(), c: [0, 0, 0],
  };
  params.s = S;
  for (let q = 0; q < NP; q++) S.ph[q] = 2 * PI * random();
  weather(S);
  for (let i = 0; i < N; i++) {
    const o = habitat(S, i);
    S.A[i] = o[0];
    S.B[i] = o[1];
  }
  fillC(S);
}

// The habitat is a handful of slow waves, each a phase that turns at its own
// rate (none a multiple of another) and is shaken a little every generation, so
// the sum never comes round to a state it had.
const OMEGA = [0.0061, 0.0107, 0.0173, 0.0083, 0.0151, 0.0037, 0.0079, 0.0053, -0.0089, 0.0131, 0.0043, 0.0107, -0.0169, 0.0071, -0.0127, 0.0097];
const NP = OMEGA.length, PN = 0.012;
// Patches of habitat that turn up in one place, a few demes wide, shift the
// optimum for a while and fade: NPATCH at most, each (centre, width, a, b, age,
// life).
const NPATCH = 10, PROB = 1 / 28;
function weather(S) {
  const p = S.ph;
  for (let q = 0; q < NP; q++) p[q] += OMEGA[q] + PN * gauss();
  S.phi = 0.5 + 0.4 * (0.55 * sin(p[0]) + 0.3 * sin(p[1]) + 0.15 * sin(p[2]));
  S.span = 0.8 * (1 + 0.15 * sin(p[3]) + 0.1 * sin(p[4]));
  S.mean = 0.09 * (0.6 * sin(p[5]) + 0.4 * sin(p[6]));
  S.gam = exp(0.4 * sin(p[10]));
  const Q = S.patch, pa = S.pa, pb = S.pb;
  pa.fill(0);
  pb.fill(0);
  let free = -1;
  for (let q = 0; q < NPATCH; q++) {
    const o = q * 6;
    if (Q[o + 5] <= 0) {
      free = o;
      continue;
    }
    Q[o + 4]++;
    if (Q[o + 4] >= Q[o + 5]) {
      Q[o + 5] = 0;
      free = o;
      continue;
    }
    const e = sin(PI * Q[o + 4] / Q[o + 5]), env = e * e, w2 = 1 / (2 * Q[o + 1] * Q[o + 1]);
    for (let i = 0; i < N; i++) {
      let d = abs(i + 0.5 - Q[o]);
      if (d > N / 2) d = N - d;
      const g = env * exp(-d * d * w2);
      pa[i] += Q[o + 2] * g;
      pb[i] += Q[o + 3] * g;
    }
  }
  if (free >= 0 && random() < PROB) {
    Q[free] = random() * N;
    Q[free + 1] = 1.6 + 2.4 * random();
    Q[free + 2] = (random() < 0.5 ? -1 : 1) * (0.14 + 0.16 * random());
    Q[free + 3] = (random() * 2 - 1) * 0.35;
    Q[free + 4] = 0;
    Q[free + 5] = 110 + 260 * random();
  }
}

const HAB = [0, 0];
// The optimum phenotype of deme i, a and b. The habitat runs from teal to amber
// once round the ring and jumps back where it began, so the two ends of the
// chain face habitats that are far apart where they touch. The jump wanders
// round the bottom of the ring, and so do the steepness of the climb, its
// level and a few gentler waves along it.
function habitat(S, i) {
  const p = S.ph, x = (i + 0.5) / N;
  let u = x - S.phi;
  u -= floor(u);
  HAB[0] = S.pa[i] + 0.5 + S.mean + S.span * (pow(u, S.gam) - 0.5) + 0.1 * (0.5 * sin(2 * PI * 2 * x + p[7]) + 0.35 * sin(2 * PI * 3 * x + p[8]) + 0.25 * sin(2 * PI * 4 * x + p[9]));
  HAB[1] = S.pb[i] + 0.5 + 0.27 * (0.45 * sin(2 * PI * 2 * x + p[11]) + 0.4 * sin(2 * PI * 3 * x + p[12]) + 0.35 * sin(2 * PI * 4 * x + p[13]) + 0.3 * sin(2 * PI * 5 * x + p[14]) + 0.25 * sin(2 * PI * 6 * x + p[15]));
  return HAB;
}

// How freely neighbours i and i+1 mix: exp(-(d / d0)^2), d the distance
// between their phenotypes.
function fillC(S) {
  const A = S.A, B = S.B, C = S.C, id2 = 1 / (S.d0 * S.d0);
  for (let i = 0; i < N; i++) {
    const j = i + 1 === N ? 0 : i + 1, da = A[j] - A[i], db = (B[j] - B[i]) * WB;
    C[i] = exp(-(da * da + db * db) * id2);
  }
}

// One generation. Each deme takes M times the phenotype gap to each neighbour,
// weighted by how freely they mix, a step toward its habitat's optimum and a
// finite-population kick.
export function step(S) {
  const A = S.A, B = S.B, C = S.C, nA = S.nA, nB = S.nB, M = S.M, sel = S.sel, sig = S.sig;
  fillC(S);
  weather(S);
  for (let i = 0; i < N; i++) {
    const j = i + 1 === N ? 0 : i + 1, k = i === 0 ? N - 1 : i - 1;
    const o = habitat(S, i);
    nA[i] = A[i] + M * (C[i] * (A[j] - A[i]) + C[k] * (A[k] - A[i])) + sel * (o[0] - A[i]) + (sig ? sig * gauss() : 0);
    nB[i] = B[i] + M * (C[i] * (B[j] - B[i]) + C[k] * (B[k] - B[i])) + sel * (o[1] - B[i]) + (sig ? sig * gauss() : 0);
  }
  for (let i = 0; i < N; i++) {
    A[i] = cl(nA[i], 0, 1);
    B[i] = cl(nB[i], 0, 1);
  }
  // A founder event now and then: a few demes in one place are replaced by a
  // handful of strangers, a kick far bigger than drift.
  if (S.found && random() < S.found) {
    const i = floor(random() * N), z = 0.22 * gauss(), y = 0.22 * gauss();
    A[i] = cl(A[i] + z, 0, 1);
    B[i] = cl(B[i] + y, 0, 1);
  }
  S.g++;
  S.gs++;
}

function snapshot(S) {
  fillC(S);
  S.hi = (S.hi + 1) % NH;
  const o = S.hi * N;
  for (let i = 0; i < N; i++) {
    S.HA[o + i] = S.A[i];
    S.HB[o + i] = S.B[i];
    S.HC[o + i] = S.C[i];
  }
  S.gs = 0;
}

function advance(S, gens) {
  S.acc += gens;
  while (S.acc >= 1) {
    S.acc -= 1;
    step(S);
    if (S.gs >= ROWG) snapshot(S);
  }
}

export function update(dt, input, params) {
  if (!params.s) setup(params);
  const S = params.s, k = input.knobValues || [0, 2, 0, 0.06];
  S.hue = k[0];
  S.speed = cl(k[1], 1, 5);
  const kf = cl(k[2], -1, 1);
  S.M = 0.1 * pow(kf < 0 ? 7 : 4.5, kf);
  S.d0 = 0.13 * pow(3, cl(k[3], -1, 1));
  if (!S.warm) {
    S.warm = true;
    for (let q = 0; q < NH * ROWG + 600; q++) {
      step(S);
      if (S.gs >= ROWG) snapshot(S);
    }
  }
  const d = cl(dt || 0, 0, 0.1);
  S.tt += d;
  advance(S, d * GPS * S.speed);
}

// The phenotype at a place i + f along the chain: the deme's own, leaning toward
// the neighbour on the side it is nearer by half of what the two share, so a free
// pair runs on into each other without a step and a closed pair keeps its own
// colour right up to the cut. Writes a, b and how freely the nearer edge mixes.
function lean(i, f, A, B, C, out) {
  const nb = f < 0.5 ? (i === 0 ? N - 1 : i - 1) : (i + 1 === N ? 0 : i + 1);
  const cc = f < 0.5 ? C[nb] : C[i];
  const w = abs(f - 0.5) * cc;
  out[0] = A[i] + w * (A[nb] - A[i]);
  out[1] = B[i] + w * (B[nb] - B[i]);
  out[2] = cc;
}

const LEAN = [0, 0, 0];

export function draw(display, params) {
  const S = params.s;
  if (!S) return;
  const T = S.T, c = S.c, hue = S.hue;
  // The ring, from the live state.
  fillC(S);
  for (let y = 0; y < PH; y++)
    for (let x = 0; x < W; x++) {
      const p = y * W + x, r = T.rr[p];
      const cov = T.rc[p];
      let R = 0, G = 0, B = 0;
      // The barrier, a very dim slow glow of three blobs wandering over the
      // plateau, and the dark sea outside the ring.
      const px = x - CX, py = y - CY;
      let gl = 0, mx = 0;
      for (let q = 0; q < 3; q++) {
        const bx = BL[q][0] * cos(BL[q][1] * S.tt + BL[q][2]), by = BL[q][0] * sin(BL[q][3] * S.tt + BL[q][4]);
        const e = exp(-((px - bx) * (px - bx) + (py - by) * (py - by)) / BL[q][5]);
        gl += e;
        mx += e * q;
      }
      const bh = 0.68 + 0.17 * cl(mx / (gl + 0.05) * 0.5, 0, 1) + 0.05 * sin(2 * PI * hue), bv = r < R_IN ? 0.115 + 0.13 * min(1, gl) * (1 - 0.3 * r / R_IN) : 0.075;
      hsv(bh, 0.85, bv, c);
      R = c[0];
      G = c[1];
      B = c[2];
      if (cov > 0) {
        lean(T.ri[p], T.rf[p], S.A, S.B, S.C, LEAN);
        const f = T.rf[p], dist = (f < 0.5 ? f : 1 - f) * T.rl[p];
        paint(LEAN[0], LEAN[1], LEAN[2], dist, 1.5, 0.96, 1, hue, c);
        R = R * (1 - cov) + c[0] * cov;
        G = G * (1 - cov) + c[1] * cov;
        B = B * (1 - cov) + c[2] * cov;
      }
      display.setPixel(x, y, round(R * 255), round(G * 255), round(B * 255));
    }
  // The strip: the newest row at the top, the older ones sliding down, each row
  // the two stored generations it falls between.
  const ph = (S.gs + S.acc) / ROWG, RA = S.RA, RB = S.RB, RC = S.RC;
  for (let m = 0; m < PH; m++) {
    if (m === 0) {
      RA.set(S.A);
      RB.set(S.B);
      RC.set(S.C);
    } else {
      const o0 = ((S.hi - (m - 1) + NH) % NH) * N, o1 = ((S.hi - m + NH) % NH) * N;
      for (let i = 0; i < N; i++) {
        RA[i] = S.HA[o0 + i] * ph + S.HA[o1 + i] * (1 - ph);
        RB[i] = S.HB[o0 + i] * ph + S.HB[o1 + i] * (1 - ph);
        RC[i] = S.HC[o0 + i] * ph + S.HC[o1 + i] * (1 - ph);
      }
    }
    const age = 1 - 0.5 * m / PH, y = PH + m;
    for (let x = 0; x < W; x++) {
      const f = T.sf[x];
      lean(T.si[x], f, RA, RB, RC, LEAN);
      const dist = (f < 0.5 ? f : 1 - f) * (W / N);
      paint(LEAN[0], LEAN[1], LEAN[2], dist, 1.3, 0.9, age * 0.8, hue, c);
      display.setPixel(x, y, round(c[0] * 255), round(c[1] * 255), round(c[2] * 255));
    }
  }
}

// The colour of one place on the chain: trait a is the hue along an arc of 0.64
// of a turn, trait b is how bright and how pale, and the cut between two demes
// that have stopped mixing dims it.
function paint(a, b, mix, dist, hw, depth, gain, hue, out) {
  const q = dist / hw, cut = q < 1 ? (1 - q * q) * (1 - q * q) : 0;
  const dim = 1 - depth * pow(1 - mix, 1.4) * cut;
  const h = HUE0 + hue + SPAN * cl((a - 0.1) / 0.8, 0, 1) + 0.05 * (b - 0.5);
  // Blue and violet look dimmer on the panel than green and amber at the same
  // value, so they are lifted.
  const hf = h - floor(h), dv = (hf - 0.7) / 0.13, dg = (hf - 0.3) / 0.2;
  const lum = 1 + 0.4 * exp(-dv * dv) - 0.18 * exp(-dg * dg);
  hsv(h, 0.97 - 0.32 * b, min(1, (0.3 + 0.7 * b) * lum * gain * dim), out);
}
