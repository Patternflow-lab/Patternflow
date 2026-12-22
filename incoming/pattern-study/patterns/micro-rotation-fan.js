// ===== Patternflow pattern =====
// Title:   Micro-Rotation Fan
// Family:  cordic
// Idea:    Every sign choice of a CORDIC rotation is drawn at once, a binary feather whose root is on the left edge, whose nodes sit at the angle of the partial vector and at a radius that counts the stage, and whose twigs end on a thin arc, while four slowly sweeping target angles each light their own path through it in mint, a rose wedge between the current vector and the target narrows stage by stage, and a target that crosses a decision boundary makes its lit path fork at that node and go down the other branch; turn the gain up and the stages fall back onto the circles of radius 1.6468 where the real partial vectors lie.
// Author:  patternflow-lab
// Date:    2026-12-02
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: the CORDIC rotation algorithm, from memory: Jack Volder (1959) turned a vector by an angle with shifts and adds only, by micro-rotations of plus or minus arctan(2^-i), a binary search on the angle whose steps sum to about 99.88 degrees and whose pseudo-rotations grow the vector by the gain 1.6468; John Walther (1971) generalised it to the linear and hyperbolic modes; here the circular mode is drawn as the whole tree of partial vectors with the search path lit
// Round:   315
// ===============================
// @matrix 64x128
// @knobs Hue=0..1, Sweep=0.3..3, Stages=4..7, Gain=0..1
//
// Knob 1: Hue. 0 to 1, opening at 0. Turns the whole palette round the wheel with its brightness kept. At 0 the ground is indigo and plum, the twigs run from lavender to pale gold, the lit paths are mint and the leftover wedges are rose.
// Knob 2: Sweep. 0.3 to 3, opening at 2. How fast the four target angles sweep: at 0.3 one swing takes a quarter of an hour or more, at 2 between 23 and 74 seconds, at 3 between 10 and 33, where the decision flips come in flurries and the front that walks the stages runs faster too.
// Knob 3: Stages. 4 to 7, opening at 4. How many micro-rotations are drawn, from 16 leaves and fat strokes to 128 leaves in a fine feather; a slow drift of its own adds or takes away about one stage either way.
// Knob 4: Gain. 0 to 1, opening at 0.06. At 0 each stage sits one step further out from the root, so the whole tree opens like a fan; toward 1 the stages fall back onto the circles of radius 1, 1.414, 1.581 and on to 1.6468, the CORDIC gain, where the partial vectors really lie, and the fan folds into a thin crescent.

const W = 64, H = 128, NPX = W * H;
const { floor, ceil, abs, exp, sqrt, sin, cos, atan, atan2, min, max, PI } = Math;
const TAU = 2 * PI;
const cl = (v, a, b) => (v < a ? a : v > b ? b : v);
const sstep = (a, b, x) => {
  const t = cl((x - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};

// ---- the tree of partial vectors, in the unit frame -------------------------------
// node n sits at depth d = floor(log2 n); its children 2n (sign -1) and 2n+1 (sign +1)
// are the vector after the micro-rotation of stage d: (x - s y 2^-d, y + s x 2^-d)
const DMAX = 9;
const NN = 1 << (DMAX + 1);
const MICRO = new Float64Array(DMAX);
for (let i = 0; i < DMAX; i++) MICRO[i] = atan(Math.pow(2, -i));
const TX = new Float64Array(NN), TY = new Float64Array(NN), TA = new Float64Array(NN), TR = new Float64Array(NN);
const TD = new Uint8Array(NN);
TX[1] = 1;
for (let n = 1; n < (1 << DMAX); n++) {
  const d = 31 - Math.clz32(n);
  const p = Math.pow(2, -d);
  for (let b = 0; b < 2; b++) {
    const s = b ? 1 : -1, c = 2 * n + b;
    TX[c] = TX[n] - s * TY[n] * p;
    TY[c] = TY[n] + s * TX[n] * p;
    TD[c] = d + 1;
  }
}
for (let n = 1; n < NN; n++) {
  TA[n] = atan2(TY[n], TX[n]);
  TR[n] = sqrt(TX[n] * TX[n] + TY[n] * TY[n]);
}

// ---- palette, turned round the wheel by Hue ---------------------------------------
const BASE = {
  indigo: [46, 32, 92],
  plum: [74, 32, 82],
  lav: [160, 140, 208],
  gold: [200, 178, 116],
  mint: [90, 198, 162],
  rose: [134, 88, 120],
  lemon: [214, 206, 160],
  pale: [176, 232, 208],
  halo: [96, 74, 150],
};
const pal = {};
for (const k in BASE) pal[k] = [0, 0, 0];
const stageCol = [];
for (let i = 0; i < DMAX; i++) stageCol.push([0, 0, 0]);
function buildPalette(h) {
  const c = cos(TAU * h), s = sin(TAU * h);
  const a = 0.299, b = 0.587, d = 0.114;
  const i0 = 0.596, i1 = -0.274, i2 = -0.322, q0 = 0.211, q1 = -0.523, q2 = 0.312;
  const ri0 = c * i0 - s * q0, ri1 = c * i1 - s * q1, ri2 = c * i2 - s * q2;
  const rq0 = s * i0 + c * q0, rq1 = s * i1 + c * q1, rq2 = s * i2 + c * q2;
  const m00 = a + 0.956 * ri0 + 0.621 * rq0, m01 = b + 0.956 * ri1 + 0.621 * rq1, m02 = d + 0.956 * ri2 + 0.621 * rq2;
  const m10 = a - 0.272 * ri0 - 0.647 * rq0, m11 = b - 0.272 * ri1 - 0.647 * rq1, m12 = d - 0.272 * ri2 - 0.647 * rq2;
  const m20 = a - 1.106 * ri0 + 1.703 * rq0, m21 = b - 1.106 * ri1 + 1.703 * rq1, m22 = d - 1.106 * ri2 + 1.703 * rq2;
  for (const k in BASE) {
    const [r, g, bl] = BASE[k];
    pal[k][0] = cl(m00 * r + m01 * g + m02 * bl, 0, 255);
    pal[k][1] = cl(m10 * r + m11 * g + m12 * bl, 0, 255);
    pal[k][2] = cl(m20 * r + m21 * g + m22 * bl, 0, 255);
  }
}

// stroke width and brightness by stage: fat and bright early, thin and dim late
const WIDTH = [3.4, 3.0, 2.6, 2.2, 1.9, 1.6, 1.4, 1.3, 1.2];
const DIM = [0.78, 0.72, 0.64, 0.56, 0.48, 0.4, 0.34, 0.28, 0.24];

// ---- the four targets -------------------------------------------------------------
const NT = 4;
const PULSE = [3.7, 4.3, 5.1, 6.1];  // seconds a pass of the stage-by-stage front takes, one per target
const REACH = [1, 0.82, 0.92, 0.68];  // how far each target swings, as a share of the common reach
const PER = [41, 67, 89, 131];   // seconds a sweep takes at Sweep 2
const PER2 = [53, 97, 71, 113];  // and the slower second sweep laid on it
const PH0 = [0.2, 0.72, 0.43, 0.97];
const PH20 = [0.5, 0.15, 0.9, 0.3];

function initState() {
  const st = {
    t: 0,
    ks: [0, 2, 4, 0.06],
    hue: -1,
    ph: PH0.slice(),
    ph2: PH20.slice(),
    th: new Float64Array(NT),
    g: [],
    path: [],
    prev: [],
    flare: new Float32Array(NN),
    pulse: [0.0, 0.31, 0.58, 0.84],
    gsum: new Float32Array(NN),
    gpul: new Float32Array(NN),
    mark: new Uint8Array(NN),
    litJ: new Int16Array(NT * 4 * DMAX), litC: new Int16Array(NT * 4 * DMAX), litG: new Float32Array(NT * 4 * DMAX),
    nLit: 0,
    SX: new Float32Array(NN), SY: new Float32Array(NN), rho: new Float32Array(NN),
    ox: 5, oy: 63.5, s: 58, tau: 0,
    neff: 4,
    acc: new Float32Array(NPX * 3),
    phi: new Float32Array(NPX), rad: new Float32Array(NPX),
  };
  for (let j = 0; j < NT; j++) {
    st.g.push(new Float32Array(NN));
    st.path.push(new Int16Array(DMAX + 1));
    st.prev.push(new Int16Array(DMAX + 1));
  }
  return st;
}

function clampKnobs(kv) {
  return [cl(kv[0], 0, 1), cl(kv[1], 0.3, 3), cl(kv[2], 4, 7), cl(kv[3], 0, 1)];
}

function findPath(th, out) {
  let n = 1, z = th;
  out[0] = 1;
  for (let i = 0; i < DMAX; i++) {
    const s = z >= 0 ? 1 : -1;
    n = 2 * n + (s > 0 ? 1 : 0);
    z -= s * MICRO[i];
    out[i + 1] = n;
  }
}

function step(st, d, kv, first) {
  const k = clampKnobs(kv);
  const a = first ? 1 : 1 - exp(-d / 0.35);
  st.ks[0] = k[0];
  for (let i = 1; i < 4; i++) st.ks[i] += (k[i] - st.ks[i]) * a;
  st.t += d;
  const t = st.t;
  for (let j = 0; j < NT; j++) st.pulse[j] = (st.pulse[j] + (d * st.ks[1] * st.ks[1]) / (4 * PULSE[j])) % 1;
  if (abs(st.ks[0] - st.hue) > 0.002) {
    buildPalette(st.ks[0]);
    st.hue = st.ks[0];
  }

  // where the targets are
  const speed = Math.pow(st.ks[1] / 1.5, 2);
  // the common reach drifts between 56 and 94 degrees, short of the 99.88 degree limit
  const amp = ((56 + 38 * (0.5 + 0.5 * sin(TAU * (t / 283) + 1.0))) * PI) / 180;
  for (let j = 0; j < NT; j++) {
    st.ph[j] += (d * speed) / PER[j];
    st.ph2[j] += (d * speed) / PER2[j];
    st.th[j] = amp * REACH[j] * (0.8 * sin(TAU * st.ph[j]) + 0.2 * sin(TAU * st.ph2[j]));
  }

  // the fan breathes, tilts and wanders a little, each on its own period
  st.tau = 0.19 * sin(TAU * (t / 197) + 0.7) + 0.1 * sin(TAU * (t / 311) + 2.1);
  st.s = 58 * (1 + 0.04 * sin(TAU * (t / 151) + 1.3) + 0.02 * sin(TAU * (t / 89) + 4.0));
  st.ox = 5 + 2 * sin(TAU * (t / 127) + 0.4);
  st.oy = 63.5 + 5 * sin(TAU * (t / 163) + 3.1);
  st.neff = cl(st.ks[2] + 0.75 * sin(TAU * (t / 233) + 0.9) + 0.4 * sin(TAU * (t / 149) + 3.7), 3.2, 7.9);

  // node positions on the panel
  // the angle is the partial vector's own; the radius is the stage when Gain is 0
  // and the true length of the vector, one of 1, 1.414, 1.581 ... 1.6468, when it is 1
  const R = st.s, G = st.ks[3], Rt = R / 1.6468;
  for (let n = 1; n < NN; n++) {
    const dd = TD[n];
    const rho = (1 - G) * R * min(1, dd / st.neff) + G * Rt * TR[n];
    const a = TA[n] + st.tau;
    st.rho[n] = rho;
    st.SX[n] = st.ox + rho * cos(a);
    st.SY[n] = st.oy - rho * sin(a);
  }

  // the binary searches, one per target, and the glow each edge keeps
  // a lit edge fades more quickly the deeper it is, so the fine twigs flicker and the trunk lingers
  const upA = [], dnA = [];
  for (let k = 0; k <= DMAX; k++) {
    upA.push(first ? 1 : 1 - exp(-d / (0.1 * Math.pow(0.85, k))));
    dnA.push(first ? 0 : exp(-d / (0.9 * Math.pow(0.72, k))));
  }
  st.gsum.fill(0);
  st.gpul.fill(0);
  st.nLit = 0;
  for (let j = 0; j < NT; j++) {
    const path = st.path[j], prev = st.prev[j], g = st.g[j];
    findPath(st.th[j], path);
    // the first stage whose choice changed is where the lit path forks
    if (!first) {
      for (let i = 0; i < DMAX; i++) {
        if (path[i + 1] !== prev[i + 1]) {
          if (path[i] === prev[i]) st.flare[path[i]] = 1;
          break;
        }
      }
    }
    for (let i = 0; i <= DMAX; i++) {
      prev[i] = path[i];
      st.mark[path[i]] = 1;
    }
    const pj = st.pulse[j] * (st.neff + 1.6);
    for (let c = 2; c < NN; c++) {
      const v = g[c];
      if (st.mark[c]) g[c] = v + (1 - v) * upA[TD[c]];
      else if (v > 0) g[c] = v < 0.01 ? 0 : v * dnA[TD[c]];
      const w = g[c];
      if (w > 0.02) {
        st.gsum[c] += w;
        const dz = pj - (TD[c] - 0.5);
        if (dz < 2 && dz > -2) st.gpul[c] += w * exp(-dz * dz * 1.6);
        if (st.nLit < st.litC.length) {
          const q = st.nLit++;
          st.litJ[q] = j; st.litC[q] = c; st.litG[q] = w;
        }
      }
    }
    for (let i = 0; i <= DMAX; i++) st.mark[path[i]] = 0;
  }
  const fd = first ? 0 : exp(-d / 1.0);
  for (let n = 1; n < NN; n++) {
    const v = st.flare[n];
    if (v > 0) st.flare[n] = v < 0.02 || first ? 0 : v * fd;
  }
}

export function setup(params) {
  params.st = null;
}

export function update(dt, input, params) {
  const kv = (input && input.knobValues) || [0, 2, 4, 0.06];
  if (!params.st) {
    const st = initState();
    params.st = st;
    step(st, 0, kv, true);
    // let the glows settle on the opening paths
    for (let n = 0; n < 12; n++) step(st, 0.05, kv, false);
    st.flare.fill(0);
    return;
  }
  step(params.st, cl(dt || 0, 0, 0.1), kv, false);
}

// ---- drawing ---------------------------------------------------------------------
let ACC = null, PHI = null, RAD = null;

function stroke(ax, ay, bx, by, hw, k, r, g, b, over) {
  const dx = bx - ax, dy = by - ay;
  const l2 = dx * dx + dy * dy;
  const il2 = l2 > 1e-9 ? 1 / l2 : 0;
  const m = hw + 1.3;
  const x0 = max(0, floor(min(ax, bx) - m)), x1 = min(W - 1, ceil(max(ax, bx) + m));
  const y0 = max(0, floor(min(ay, by) - m)), y1 = min(H - 1, ceil(max(ay, by) + m));
  const sw = 1 / 1.2;
  for (let y = y0; y <= y1; y++) {
    for (let x = x0; x <= x1; x++) {
      const px = x + 0.5 - ax, py = y + 0.5 - ay;
      let u = (px * dx + py * dy) * il2;
      u = u < 0 ? 0 : u > 1 ? 1 : u;
      const ex = px - u * dx, ey = py - u * dy;
      let c = (hw + 0.6 - sqrt(ex * ex + ey * ey)) * sw;
      if (c <= 0) continue;
      if (c > 1) c = 1;
      c *= k;
      const p = (y * W + x) * 3;
      if (over) {
        ACC[p] += (r - ACC[p]) * c;
        ACC[p + 1] += (g - ACC[p + 1]) * c;
        ACC[p + 2] += (b - ACC[p + 2]) * c;
      } else {
        ACC[p] += r * c;
        ACC[p + 1] += g * c;
        ACC[p + 2] += b * c;
      }
    }
  }
}

function disc(cx, cy, rad, k, r, g, b, over) {
  const m = rad + 1.3;
  const x0 = max(0, floor(cx - m)), x1 = min(W - 1, ceil(cx + m));
  const y0 = max(0, floor(cy - m)), y1 = min(H - 1, ceil(cy + m));
  for (let y = y0; y <= y1; y++) {
    for (let x = x0; x <= x1; x++) {
      const ex = x + 0.5 - cx, ey = y + 0.5 - cy;
      let c = (rad + 0.6 - sqrt(ex * ex + ey * ey)) * (1 / 1.2);
      if (c <= 0) continue;
      if (c > 1) c = 1;
      c *= k;
      const p = (y * W + x) * 3;
      if (over) {
        ACC[p] += (r - ACC[p]) * c;
        ACC[p + 1] += (g - ACC[p + 1]) * c;
        ACC[p + 2] += (b - ACC[p + 2]) * c;
      } else {
        ACC[p] += r * c;
        ACC[p + 1] += g * c;
        ACC[p + 2] += b * c;
      }
    }
  }
}

function ring(cx, cy, r0, hw, k, r, g, b) {
  const m = r0 + hw + 1.3;
  const x0 = max(0, floor(cx - m)), x1 = min(W - 1, ceil(cx + m));
  const y0 = max(0, floor(cy - m)), y1 = min(H - 1, ceil(cy + m));
  for (let y = y0; y <= y1; y++) {
    for (let x = x0; x <= x1; x++) {
      const ex = x + 0.5 - cx, ey = y + 0.5 - cy;
      let c = (hw + 0.6 - abs(sqrt(ex * ex + ey * ey) - r0)) * (1 / 1.2);
      if (c <= 0) continue;
      if (c > 1) c = 1;
      c *= k;
      const p = (y * W + x) * 3;
      ACC[p] += (r - ACC[p]) * c;
      ACC[p + 1] += (g - ACC[p + 1]) * c;
      ACC[p + 2] += (b - ACC[p + 2]) * c;
    }
  }
}

// the pie of angles between two directions from the root of the rotation, out to a radius
function wedge(lo, hi, R, k, r, g, b) {
  const rmax = R + 3;
  for (let i = 0; i < NPX; i++) {
    const rr = RAD[i];
    if (rr > rmax) continue;
    const p = PHI[i];
    if (p < lo - 0.3 || p > hi + 0.3) continue;
    const e = 1.6 / (rr > 5 ? rr : 5);
    const a = sstep(lo - e, lo + e, p) * sstep(hi + e, hi - e, p);
    if (a <= 0) continue;
    const f = a * sstep(R + 1.5, R - 1.5, rr) * sstep(4, 18, rr) * k;
    const q = i * 3;
    ACC[q] += r * f;
    ACC[q + 1] += g * f;
    ACC[q + 2] += b * f;
  }
}

export function draw(display, params) {
  if (!params.st) update(0, { knobValues: [0, 2, 4, 0.06] }, params);
  const st = params.st;
  ACC = st.acc; PHI = st.phi; RAD = st.rad;
  const t = st.t, neff = st.neff, ox = st.ox, oy = st.oy, tau = st.tau;
  const { SX, SY } = st;
  const dA = floor(neff), fr = neff - dA;
  const dTop = min(DMAX, ceil(neff));

  // ---- the ground: indigo to plum in slow waves round the root, a glow at the root ------
  const ind = pal.indigo, plm = pal.plum, hal = pal.halo;
  const w1 = TAU * (t / 113), w2 = TAU * (t / 71), w3 = TAU * (t / 163), w4 = TAU * (t / 7.3);
  for (let y = 0; y < H; y++) {
    const dy = oy - (y + 0.5);
    for (let x = 0; x < W; x++) {
      const i = y * W + x;
      const dx = x + 0.5 - ox;
      const rr = sqrt(dx * dx + dy * dy);
      const ph = atan2(dy, dx);
      RAD[i] = rr; PHI[i] = ph;
      const m = 0.5 + 0.5 * sin(0.9 + w1 + rr * 0.05 + ph * 1.1);
      const m2 = 0.5 + 0.5 * sin(2.2 + w2 - rr * 0.02 + ph * 0.6);
      const m3 = 0.5 + 0.5 * sin(4.1 + w3 + rr * 0.012 - ph * 1.2);
      const rip = 0.1 * sin(rr * 0.16 - w4);
      const b = (0.9 + 0.5 * (m2 - 0.5) + 0.42 * (m3 - 0.5) + rip) * (1 - 0.3 * sstep(25, 105, rr));
      const gl = 0.55 * (1 - sstep(0, 34, rr)) * (0.6 + 0.4 * m3);
      const q = i * 3;
      ACC[q] = (ind[0] + (plm[0] - ind[0]) * m) * b + hal[0] * gl;
      ACC[q + 1] = (ind[1] + (plm[1] - ind[1]) * m) * b + hal[1] * gl;
      ACC[q + 2] = (ind[2] + (plm[2] - ind[2]) * m) * b + hal[2] * gl;
    }
  }

  // ---- the leftover angle: a wedge from each lit vector to its target -----------------
  const rose = pal.rose;
  for (let j = 0; j < NT; j++) {
    const ta = st.th[j] + tau;
    // the first vector lies along the axis
    if (st.rho[1] > 6) wedge(min(tau, ta), max(tau, ta), st.rho[1], 0.16, rose[0], rose[1], rose[2]);
  }
  for (let q = 0; q < st.nLit; q++) {
    const c = st.litC[q], d = TD[c];
    const vis = cl(neff - (d - 1), 0, 1);
    if (vis <= 0) continue;
    const j = st.litJ[q];
    const ta = st.th[j] + tau, na = TA[c] + tau;
    const R = st.rho[c];
    wedge(min(na, ta), max(na, ta), R, 0.16 * st.litG[q] * vis, rose[0], rose[1], rose[2]);
  }

  // ---- the full tree, dim: every sign choice of every stage -------------------------
  const nEdge = 1 << (dTop + 1);
  // the stroke colour runs from lavender at the root to pale gold at the last stage drawn
  for (let i = 0; i < DMAX; i++) {
    const u = cl(i / (neff - 1), 0, 1);
    for (let c = 0; c < 3; c++) stageCol[i][c] = pal.lav[c] + (pal.gold[c] - pal.lav[c]) * u;
  }
  // twigs that crowd closer than a couple of LEDs are dimmed so the arc stays a haze, not a glare
  const dens = [];
  for (let i = 0; i < DMAX; i++) dens.push(cl((st.rho[1 << (i + 1)] * 3.49) / (1 << (i + 1)) / 2.2, 0.3, 1));
  for (let c = 2; c < nEdge; c++) {
    const i = TD[c] - 1;
    const f = cl(neff - i, 0, 1);
    if (f <= 0) continue;
    const par = c >> 1;
    const col = stageCol[i];
    stroke(SX[par], SY[par], SX[c], SY[c], WIDTH[i] * 0.5, DIM[i] * f * dens[i], col[0], col[1], col[2], false);
  }
  // the leaves, on their thin arc
  const gold = pal.gold;
  for (let k = 0; k < 2; k++) {
    const d = dA + k;
    if (d < 1 || d > DMAX) continue;
    const wgt = k === 0 ? 1 - fr * 0.8 : fr;
    if (wgt <= 0.02) continue;
    const kl = 0.55 * wgt * cl((st.rho[1 << d] * 3.49) / (1 << d) / 2.6, 0.12, 1);
    for (let c = 1 << d; c < 2 << d; c++) disc(SX[c], SY[c], 1.0, kl, gold[0], gold[1], gold[2], false);
  }

  // ---- the lit paths: the binary searches, in mint -----------------------------------
  const mint = pal.mint, pm = pal.pale;
  for (let c = 2; c < nEdge; c++) {
    const gs = st.gsum[c];
    if (gs < 0.03) continue;
    const i = TD[c] - 1;
    const f = cl(neff - i, 0, 1);
    if (f <= 0) continue;
    const par = c >> 1;
    const gg = min(1, gs) * f;
    if (i < 4) stroke(SX[par], SY[par], SX[c], SY[c], WIDTH[i] * 0.5 + 1.0, 0.18 * gg, mint[0], mint[1], mint[2], true);
    stroke(SX[par], SY[par], SX[c], SY[c], WIDTH[i] * 0.5 + 0.2, 0.9 * gg, mint[0], mint[1], mint[2], true);
    const pu = min(1, st.gpul[c]) * f;
    if (pu > 0.04) stroke(SX[par], SY[par], SX[c], SY[c], WIDTH[i] * 0.5 + 0.2, 0.8 * pu, pm[0], pm[1], pm[2], true);
  }
  // the tip of each vector, where the path meets the arc
  for (let q = 0; q < st.nLit; q++) {
    const c = st.litC[q], d = TD[c];
    let w = 0;
    if (d === dA) w = 1 - fr;
    else if (d === dA + 1) w = fr;
    if (w <= 0.02) continue;
    disc(SX[c], SY[c], 2.3, 0.9 * min(1, st.litG[q]) * w, mint[0], mint[1], mint[2], true);
  }

  // ---- where a sign flipped, a flare ----------------------------------------------------
  const lem = pal.lemon;
  for (let n = 1; n < 64; n++) {
    const v = st.flare[n];
    if (v < 0.03) continue;
    const d = TD[n];
    if (d > 5 || n >= (1 << dTop)) continue;
    const big = 7 / (1 + 0.4 * d);
    ring(SX[n], SY[n], 1.2 + big * (1 - v), 0.9, v, lem[0], lem[1], lem[2]);
    if (v > 0.4) disc(SX[n], SY[n], 1.6, min(1, (v - 0.4) * 2.4), lem[0], lem[1], lem[2], true);
  }

  // ---- out: no channel goes above 196, a colour that would is scaled down whole --------
  for (let i = 0; i < NPX; i++) {
    const p = i * 3;
    let r = ACC[p], g = ACC[p + 1], b = ACC[p + 2];
    const top = max(r, g, b);
    if (top > 150) {
      const k = (150 + 46 * (1 - exp(-(top - 150) / 46))) / top;
      r *= k; g *= k; b *= k;
    }
    display.setPixel(i % W, (i / W) | 0, r | 0, g | 0, b | 0);
  }
}
