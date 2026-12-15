// ===== Patternflow pattern =====
// Title:   Shock Acceleration
// Family:  shockacceleration
// Idea:    A planar collisionless shock stands across the panel with fast cold plasma pouring down on it from above and slow hot plasma leaving below, and about a thousand real test particles are rolled through it by Monte Carlo: each is thrown in a new direction by the magnetic ripples frozen into whichever side it is on, so every trip across the shock and back makes it faster by the fraction (4/3)(u1 - u2)/v while some are swept away below, and the few that keep crossing climb from violet through teal, green and gold to white and light a wide glow ahead of the shock, while a strip of bars at the right edge counts the particles that leave and builds the power law that the compression ratio sets.
// Author:  patternflow-lab
// Date:    2026-12-02
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: first-order Fermi acceleration at a shock, found four times in 1977 and 1978 (Georgy Krymskii; William Axford, Edward Leer and George Skadron; Anthony Bell; Roger Blandford and Jeremiah Ostriker, years from memory), after Enrico Fermi's 1949 picture of cosmic rays gaining energy from moving magnetic clouds (year from memory); the gain per cycle (4/3)(u1 - u2)/v, the loss 4 u2 / v and the index 3r/(r - 1) of the phase-space density are Bell's; the mean free path that grows with energy as lambda ~ p^alpha, which sends the fastest particles farthest up the precursor, is Bohm-style scaling (David Bohm, 1949, from memory); a scattering that keeps the speed in the frame of the fluid and changes the direction is the test-particle Monte Carlo of Donald Ellison, Frank Jones and David Eichler (1981, from memory). Original code, round 319.
// Round:   319
// ===============================
// @matrix 64x128
// @knobs Hue=0..1, Injection=0.3..3, Compression=-1..1, FreePath=-1..1
//
// Knob 1: Hue. 0 to 1, opening at 0. Turns every colour round the wheel together about the grey axis, with its brightness kept. At 0 the plasma above the shock runs from ink indigo (38, 40, 94) at the top to teal (16, 62, 84) at the shock with steel-blue to aqua fibres, the glow in front of the shock from pale teal to cream-white, the plasma below from wine plum (38, 18, 38) deep down to dusty rose (150, 102, 124) just through the shock, and the particles climb from violet (78, 54, 196) through azure, teal (52, 204, 186) and yellow-green to gold (236, 192, 72) and white. At 0.25 the sky is green and the plasma below periwinkle, and at 0.5 the sky is amber and the plasma below green.
// Knob 2: Injection. 0.3 to 3, opening at 2. How fast new thermal particles are fed in above the shock: 14 a second at 0.3, 93 at 2 and 140 at 3. About 160 are alive at 0.3, 1050 at the opening and 1600 at 3, and up to 16, 28 and 35 of them are drawn as heads. The glow is a faint fringe at 0.3, stands 11 LED tall at the opening (to half tone) and 23 at 3, and the bars thin out and fill in to match.
// Knob 3: Compression. -1 to 1, opening at 0. The compression ratio r = u1 / u2 of the shock, r = 1.5 + 2.5 sqrt((k + 1) / 2): 1.5 at -1, 3.3 at the opening, 4 at 1. The plasma below leaves at u1 / r, 7.3 LED a second at -1, 3.4 at the opening and 2.75 at 1, and what it carries across the shock is squeezed r times. The particles' spectrum falls as E to the minus 3/(r - 1) per log energy, an index of 6, 1.3 and 1: at -1 nothing alive passes 5 times thermal and there is no glow, and at 1 the bars fall off slowest and the glow stands 25 LED tall.
// Knob 4: FreePath. -1 to 1, opening at 0.06. How fast the mean free path grows with energy, lambda ~ E^alpha with alpha = (k + 1) / 2, so 0 at -1, 0.53 at the opening and 1 at 1. A particle of a given energy ranges farther up the precursor the larger alpha is, so the whole climb stops sooner. At -1 the fastest alive are 20 times thermal (30 at the peaks), they range over the upper panel as long straight runs and the glow stands 23 LED tall; at the opening they reach 12 (19 at the peaks) and the glow 11; at 1 they stop at 8 (10 at the peaks), a fast particle is thrown a long way at each scattering and the glow is 13 LED tall.
//
// The model. Lengths are LEDs and the shock is the row 50, flat. Above it plasma flows down at u1 = 11 LED a second, below it at u2 = u1 / r. A particle has a velocity w in the shock frame with three components, two in the panel and one into it, so that a scattering is isotropic in three dimensions as the theory needs. Between scatterings it flies straight. The wait to the next one is exponential with mean lambda / v, v being its speed in the frame of the fluid it is in, and lambda = lambda0 (v / v0)^alpha; the thermal speed is v0 = 5 u1 and lambda0 = 0.8 LED, which puts a thermal particle's precursor D / u1 = lambda v / (3 u1) at 1.3 LED. A scattering throws the particle in a random direction at the same v in that fluid's frame, w' = U + v n with U the fluid's velocity; the directions come from a table of 16384 drawn once. Crossing the shock changes nothing in w, but v is measured from the other fluid afterwards, and that is the whole acceleration. New particles come in thermal 2 to 16 LED above the shock. A particle is removed when it leaves the panel, when it reaches 30 times thermal, or when it is so far below the shock that a return is out of the question (5 downstream diffusion lengths, D / u2 = r times the upstream one), and the injection replaces it.
// The check. Run alone through an endless shock with a constant mean free path and the speed held at each cycle, the same step gives a mean gain per cycle of 0.0827 against the (4/3)(u1 - u2)/v = 0.0833 of the theory at r = 4 and v = 12 u1, 0.0416 against 0.0417 at v = 24 u1 and 0.0250 against 0.0250 at 40 u1, so within 1 percent; at r = 3.3, 2.5 and 1.5 and v = 12 u1 it is 0.0765, 0.0662 and 0.0365 against 0.0771, 0.0667 and 0.0370. The chance of never coming back is 0.078 against 4 u2 / v = 0.083 at r = 4 and v = 12 u1 and 0.040 against 0.042 at 24 u1, a few percent low, and 0.19 against 0.22 at r = 1.5, where u is not small beside v. In the panel the particles that leave pile up in the bars with a slope in log energy of 1.45 at the opening against the 3/(r - 1) = 1.3 of the theory, 1.8 against 1.6 at r = 2.9, and 6.3 against 6 at r = 1.5, a little steep where the box of the panel starts to cut the tail.
// What is drawn. The plasma on each side is a texture of fibres in material coordinates, carried by the flow. Above, the fibres run along the field at 11 LED a second, wavy as Alfven waves make them; below, they lie across the flow, because a field line carried through a shock lies down, and each parcel keeps the squeeze it got when it crossed, so turning Compression leaves bands of the old scale sliding down at the new speed. The ripples are strongest at the shock and fade over 15 LED above and 55 below. The sky goes from indigo to teal with the row, and the plasma below from dusty rose at the shock to wine plum 55 LED down, with the troughs of the fibres staying plum and the crests rose. A soft cream band 2.4 LED wide, swaying by about 1 LED, marks the shock, and it flashes in the colour of a particle for each crossing above 1.15 times thermal. Particles are drawn as heads with a trail of the last 9 frames, coloured by the log of the speed, a few from each band of energy, so the rare fast ones stand out; the thermal swarm is left to the glow. The glow is the time the particles above 1.2 times thermal spend in each 2 by 2 LED, weighted by how far they are above it, fading over 1.6 s, drawn pale teal to cream above the shock and at a tenth of the weight, in dusty rose, below it, so ahead of the shock it is wide where the fast ones range far. The strip on the right, columns 55 to 63, counts the particles that leave in 24 bins of log energy from 0.62 to 30 times thermal, a bar to every 5 rows with the thermal pile at the bottom, with a memory of 45 s and a log count scale (8.3 LED is 3.2 decades), and a dotted line of the theoretical slope fixed on the middle bins.
// The first update rolls 24 s of the model, the first 20 of them at a quarter of the injection and then with every particle copied, so that the tail of the spectrum has stood before the first frame.

const W = 64, H = 128, NPX = W * H;
const { floor, ceil, abs, exp, sin, cos, sqrt, log, pow, min, max, PI } = Math;
const TAU = 2 * PI;
const cl = (v, a, b) => (v < a ? a : v > b ? b : v);
const sst = (a, b, v) => {
  const t = cl((v - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};
const mix = (a, b, t) => a + (b - a) * t;
const rnd = Math.random;

// ---- the shock frame
const WS = 54;            // the particles live in columns 0..53 and wrap; the strip is columns 55..63
const SX = 55;
const YS = 50;            // row of the shock
const U1 = 11;            // LED/s, flow above
const V0 = 5 * U1;        // thermal speed in the frame of the fluid
const LAM0 = 0.8;         // LED, mean free path at thermal speed
const L10 = LAM0 * V0 / (3 * U1); // 1.33 LED, the thermal precursor D / u1
const QLO = 0.62, QMAX = 30, NB = 24;
const BW = (log(QMAX) - log(QLO)) / NB;
const QCOL = 12;          // speed, in thermal units, that is white
const NP = 2000;
const TP = 9;             // frames of trail
const GX = 27, GY = 64;   // the glow grid, 2 x 2 LED
const NHIST = 1024, HDT = 0.1, NV = 7;
const ND = 16384;         // random directions, drawn once, that a scattering picks from
let DIRS = null;

// ---- colours: the energy ramp
const STOPS = [[0, [78, 54, 196]], [0.22, [38, 140, 218]], [0.42, [52, 204, 186]], [0.58, [170, 220, 104]], [0.78, [236, 192, 72]], [1, [212, 206, 196]]];
const RAMP = new Float32Array(65 * 3);
(function () {
  for (let k = 0; k <= 64; k++) {
    const u = k / 64;
    let i = 0;
    while (i < STOPS.length - 2 && u > STOPS[i + 1][0]) i++;
    const a = STOPS[i], b = STOPS[i + 1];
    const t = sst(0, 1, cl((u - a[0]) / (b[0] - a[0]), 0, 1));
    for (let c = 0; c < 3; c++) RAMP[k * 3 + c] = mix(a[1][c], b[1][c], t);
  }
})();
const uOf = (q) => cl(log(q) / log(QCOL), 0, 1);

// the plasma: ink indigo at the top of the sky going to teal at the shock, fibres lifting the base by the delta;
// below, wine plum going to dusty rose, from the deep to the parcels just through the shock
const UB0 = [38, 40, 94], UB1 = [16, 62, 84], UF0 = [66, 86, 76], UF1 = [80, 114, 92];
const DB0 = [38, 18, 38], DB1 = [50, 26, 46], DF0 = [74, 46, 56], DF1 = [100, 76, 78];

// the hue turn, in YIQ, so that brightness stays
let M = [1, 0, 0, 0, 1, 0, 0, 0, 1], hueNow = -1;
function setHue(h) {
  hueNow = h;
  const c = cos(TAU * h), s = sin(TAU * h);
  const a = 0.299, b = 0.587, d = 0.114;
  const i0 = 0.596, i1 = -0.274, i2 = -0.322, q0 = 0.211, q1 = -0.523, q2 = 0.312;
  const ri0 = c * i0 - s * q0, ri1 = c * i1 - s * q1, ri2 = c * i2 - s * q2;
  const rq0 = s * i0 + c * q0, rq1 = s * i1 + c * q1, rq2 = s * i2 + c * q2;
  M = [a + 0.956 * ri0 + 0.621 * rq0, b + 0.956 * ri1 + 0.621 * rq1, d + 0.956 * ri2 + 0.621 * rq2,
    a - 0.272 * ri0 - 0.647 * rq0, b - 0.272 * ri1 - 0.647 * rq1, d - 0.272 * ri2 - 0.647 * rq2,
    a - 1.106 * ri0 + 1.703 * rq0, b - 1.106 * ri1 + 1.703 * rq1, d - 1.106 * ri2 + 1.703 * rq2];
}

// ---- value noise
let SEED = 0;
function hsh(i, j) {
  let h = Math.imul(i, 374761393) ^ Math.imul(j, 668265263) ^ SEED;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  h ^= h >>> 16;
  return (h >>> 0) / 4294967296;
}
function vn(x, y) {
  const ix = floor(x), iy = floor(y), fx = x - ix, fy = y - iy;
  const u = fx * fx * (3 - 2 * fx), v = fy * fy * (3 - 2 * fy);
  const a = hsh(ix, iy), b = hsh(ix + 1, iy), c = hsh(ix, iy + 1), d = hsh(ix + 1, iy + 1);
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
}
// fibres in material coordinates l (along the flow) and x across it; above the shock they run along the flow,
// below it the field has been laid across the flow, so they lie flat
function fibre(x, l, t, side) {
  const w = ((vn(l * 0.065 + 11.3, t * 0.11 + 3.1) - 0.5) * 3.4 + (vn(l * 0.15 + 4.7, t * 0.19 + 9.2) - 0.5) * 1.6) * (side ? 0.3 : 1);
  const a = side ? vn(x * 0.06 + w, l * 0.05) : vn(x * 0.17 + w, l * 0.042);
  const b = side ? vn(x * 0.13 + w * 1.5 + 7.7, l * 0.08 + 3.3) : vn(x * 0.3 + w * 1.5 + 7.7, l * 0.065 + 3.3);
  return side ? 0.7 * a + 0.3 * b : 0.62 * a + 0.38 * b;
}

// ---- state
function initState(params, kv) {
  SEED = floor(rnd() * 2147483647);
  DIRS = new Float32Array(ND * 3);
  for (let k = 0; k < ND; k++) {
    const mu = 2 * rnd() - 1, ph = TAU * rnd(), sn = sqrt(1 - mu * mu);
    DIRS[k * 3] = sn * cos(ph); DIRS[k * 3 + 1] = mu; DIRS[k * 3 + 2] = sn * sin(ph);
  }
  const st = {
    t: 0, acc: 0, rs: 1, k: [0, 2, 0, 0.06], r: 3.3, u2: U1 / 3.3, alpha: 0.5, rate: 28,
    PX: new Float64Array(NP), PY: new Float64Array(NP), WX: new Float64Array(NP), WY: new Float64Array(NP), WZ: new Float64Array(NP),
    Q: new Float32Array(NP), vis: new Float32Array(NP), cnt: new Int32Array(NV), alive: new Uint8Array(NP), free: [],
    TX: new Float32Array(NP * TP), TY: new Float32Array(NP * TP), TH: new Uint8Array(NP), TN: new Uint8Array(NP),
    gl: new Float32Array(GX * GY),
    fl: new Float32Array(WS * 3), hist: new Float32Array(NB), nAlive: 0,
    hS: new Float64Array(NHIST), hT: new Float64Array(NHIST), hHead: 0, hN: 0, S2: 0, hAcc: 0,
    ltab: new Float32Array(H - YS + 6), buf: new Float32Array(NPX * 3), full: false,
  };
  for (let i = NP - 1; i >= 0; i--) st.free.push(i);
  params.st = st;
  setKnobs(st, kv);
  // history of the downstream displacement, started with 60 s of the opening flow
  pushHist(st, -60, -60 * st.u2);
  pushHist(st, 0, 0);
  // the tail of the spectrum takes some 25 s to stand, so the first 20 s run with a quarter of the
  // injection and every particle is then copied, each copy flying on its own path from there
  st.full = false;
  st.rs = 0.25;
  for (let k = 0; k < 200; k++) step(st, 0.1);
  clone(st, 1 / st.rs);
  st.rs = 1;
  st.full = true;
  for (let k = 0; k < 40; k++) step(st, 0.1);
  for (let k = 0; k < 12; k++) step(st, 1 / 30);
  return st;
}

function setKnobs(st, kv) {
  st.k[0] = kv[0];
  const inj = cl(kv[1], 0.3, 3);
  st.rate = 14 + (inj - 0.3) * (126 / 2.7);
  const u = cl((kv[2] + 1) / 2, 0, 1);
  st.r = 1.5 + 2.5 * sqrt(u);
  st.u2 = U1 / st.r;
  st.alpha = cl((kv[3] + 1) / 2, 0, 1);
}

function pushHist(st, t, s) {
  const i = (st.hHead + st.hN) & (NHIST - 1);
  st.hS[i] = s; st.hT[i] = t;
  if (st.hN < NHIST) st.hN++; else st.hHead = (st.hHead + 1) & (NHIST - 1);
}
// time at which the displacement was s
function timeOfDisp(st, s) {
  let lo = 0, hi = st.hN - 1;
  const at = (k) => (st.hHead + k) & (NHIST - 1);
  if (s <= st.hS[at(0)]) return st.hT[at(0)] - (st.hS[at(0)] - s) / st.u2;
  while (hi - lo > 1) {
    const m = (lo + hi) >> 1;
    if (st.hS[at(m)] <= s) lo = m; else hi = m;
  }
  const a = at(lo), b = at(hi);
  const f = (s - st.hS[a]) / max(1e-9, st.hS[b] - st.hS[a]);
  return st.hT[a] + (st.hT[b] - st.hT[a]) * cl(f, 0, 1);
}

// ---- the Monte Carlo
function spawn(st, i) {
  const vf = V0 * (0.75 + 0.5 * rnd());
  const mu = 2 * rnd() - 1, ph = TAU * rnd(), s = sqrt(1 - mu * mu);
  st.PX[i] = rnd() * WS;
  st.PY[i] = YS - 2 - 14 * rnd();
  st.WX[i] = vf * s * cos(ph);
  st.WY[i] = U1 + vf * mu;
  st.WZ[i] = vf * s * sin(ph);
  st.alive[i] = 1; st.TN[i] = 0; st.TH[i] = 0; st.Q[i] = 1;
  st.nAlive++;
}
function clone(st, f) {
  const k = 1 - exp(-st.t / 45);
  for (let b = 0; b < NB; b++) st.hist[b] *= f / k;
  const src = [];
  for (let i = 0; i < NP; i++) if (st.alive[i]) src.push(i);
  for (const i of src) {
    let c = floor(f - 1 + rnd());
    while (c-- > 0 && st.free.length) {
      const j = st.free.pop();
      st.PX[j] = st.PX[i]; st.PY[j] = st.PY[i]; st.WX[j] = st.WX[i]; st.WY[j] = st.WY[i]; st.WZ[j] = st.WZ[i];
      st.Q[j] = st.Q[i]; st.alive[j] = 1; st.TN[j] = 0; st.TH[j] = 0; st.nAlive++;
    }
  }
}
function die(st, i, q) {
  const b = cl(floor((log(max(q, QLO)) - log(QLO)) / BW), 0, NB - 1);
  st.hist[b] += 1;
  st.alive[i] = 0; st.free.push(i); st.nAlive--;
}
function deposit(st, x, y, w) {
  const gx = x * 0.5 - 0.5, gy = y * 0.5 - 0.5;
  const ix = floor(gx), iy = floor(gy);
  const fx = gx - ix, fy = gy - iy;
  if (iy < -1 || iy >= GY) return;
  const x0 = ((ix % GX) + GX) % GX, x1 = (x0 + 1) % GX;
  for (let k = 0; k < 4; k++) {
    const yy = iy + (k >> 1);
    if (yy < 0 || yy >= GY) continue;
    st.gl[yy * GX + ((k & 1) ? x1 : x0)] += w * ((k & 1) ? fx : 1 - fx) * ((k >> 1) ? fy : 1 - fy);
  }
}
function advance(st, i, T) {
  let x = st.PX[i], y = st.PY[i], wx = st.WX[i], wy = st.WY[i], wz = st.WZ[i];
  const U2 = st.u2, al = st.alpha, full = st.full;
  let guard = 0, fresh = true, vf = 0, tm = 0;
  while (T > 1e-7 && guard++ < 600) {
    const up = y < YS;
    const Uy = up ? U1 : U2;
    if (fresh) {
      const fy = wy - Uy;
      vf = sqrt(wx * wx + fy * fy + wz * wz);
      tm = LAM0 * pow(vf / V0, al) / vf;   // the mean wait, which a scattering leaves as it was
      fresh = false;
    }
    const tau = -log(1 - rnd()) * tm;
    let tc = 1e9;
    if (up) { if (wy > 1e-9) tc = (YS - y) / wy; } else if (wy < -1e-9) tc = (YS - y) / wy;
    const ds = min(tau, tc, T);
    if (full) {
      const q = vf / V0;
      const len = sqrt(wx * wx + wy * wy) * ds;
      const ns = 1 + floor(len / 2.5);
      const wgt = max(0, q - 1.2) * ds / ns * (up ? 1 : 0.1);
      if (wgt > 0) {
        for (let s = 0; s < ns; s++) {
          const f = (s + 0.5) / ns;
          const xx = x + wx * ds * f;
          deposit(st, xx - WS * floor(xx / WS), y + wy * ds * f, wgt);
        }
      }
    }
    x += wx * ds; y += wy * ds; T -= ds;
    if (ds === tc) {
      y = up ? YS + 1e-5 : YS - 1e-5;
      fresh = true;
      const q = sqrt(wx * wx + (wy - U2) * (wy - U2) + wz * wz) / V0;
      if (q >= QMAX) { st.PX[i] = x; st.PY[i] = y; die(st, i, q); return; }
      if (full && q > 1.15) {
        const xm = x - WS * floor(x / WS), c = floor(uOf(q) * 64) * 3, w = min(1.4, 0.16 * (q - 1));
        const ix = floor(xm);
        for (let k = -1; k <= 1; k++) {
          const j = (((ix + k) % WS) + WS) % WS, a = w * (k === 0 ? 0.5 : 0.25);
          st.fl[j * 3] += RAMP[c] * a; st.fl[j * 3 + 1] += RAMP[c + 1] * a; st.fl[j * 3 + 2] += RAMP[c + 2] * a;
        }
      }
    } else if (ds === tau) {
      const d3 = floor(rnd() * ND) * 3;
      wx = vf * DIRS[d3]; wy = Uy + vf * DIRS[d3 + 1]; wz = vf * DIRS[d3 + 2];
    }
    if (y < 0 || y > H) { st.PX[i] = x; st.PY[i] = y; die(st, i, sqrt(wx * wx + (wy - U2) * (wy - U2) + wz * wz) / V0); return; }
  }
  st.PX[i] = x - WS * floor(x / WS); st.PY[i] = y; st.WX[i] = wx; st.WY[i] = wy; st.WZ[i] = wz;
  const q = sqrt(wx * wx + (wy - U2) * (wy - U2) + wz * wz) / V0;
  st.Q[i] = q;
  // swept away: far enough below the shock that a return is out of the question
  if (y > YS + 5 * st.r * L10 * pow(q, 1 + al)) die(st, i, q);
}

function step(st, d) {
  st.t += d;
  const full = st.full;
  // the memories
  const gd = exp(-d / 1.6), fd = exp(-d / 0.22), hd = exp(-d / 45);
  if (full) {
    const n = GX * GY;
    for (let j = 0; j < n; j++) st.gl[j] *= gd;
  }
  for (let j = 0; j < st.fl.length; j++) st.fl[j] *= fd;
  for (let b = 0; b < NB; b++) st.hist[b] *= hd;
  // injection
  st.acc += st.rate * st.rs * d;
  while (st.acc >= 1) {
    st.acc -= 1;
    if (st.free.length) spawn(st, st.free.pop());
  }
  for (let i = 0; i < NP; i++) {
    if (!st.alive[i]) continue;
    advance(st, i, d);
    if (full && st.alive[i]) {
      const h = (st.TH[i] + 1) % TP, o = i * TP + h;
      st.TX[o] = st.PX[i]; st.TY[o] = st.PY[i];
      st.TH[i] = h; if (st.TN[i] < TP) st.TN[i]++;
    }
  }
  st.S2 += st.u2 * d;
  st.hAcc += d;
  if (st.hAcc >= HDT) { st.hAcc -= HDT; pushHist(st, st.t, st.S2); }
}

export function setup(params) {
  params.st = null;
}

export function update(dt, input, params) {
  const kv = (input && input.knobValues) || [0, 2, 0, 0.06];
  const st = params.st || initState(params, kv);
  setKnobs(st, kv);
  const d = cl(dt || 0, 0, 0.1);
  if (d > 0) step(st, d);
}

// ---- painting
function plasmaRows(st) {
  // the material coordinate of the plasma below the shock, row by row
  const nt = st.ltab.length;
  for (let k = 0; k < nt; k++) {
    const T = timeOfDisp(st, st.S2 - k);
    st.ltab[k] = YS - U1 * T;
  }
}
function drawFrame(st) {
  const buf = st.buf, t = st.t;
  if (abs(st.k[0] - hueNow) > 0.002) setHue(st.k[0]);
  plasmaRows(st);
  const lt = st.ltab, ln = lt.length;
  const sx = st.sx || (st.sx = new Float32Array(W));
  for (let x = 0; x < W; x++) sx[x] = 0.9 * sin(x * 0.19 + t * 0.4 + 0.8 * sin(t * 0.17)) + 0.6 * sin(x * 0.43 - t * 0.55 + 1.7);
  for (let y = 0; y < H; y++) {
    const gy = cl(y * 0.5 - 0.25, 0, GY - 1.001), iy = floor(gy), fy = gy - iy;
    const tq = pow(min(1, (y + 0.5) / YS), 1.3), de = exp(-max(0, y + 0.5 - YS) / 55);
    for (let x = 0; x < W; x++) {
      const dd = y + 0.5 - (YS + sx[x]);
      let rr, gg, bb;
      if (dd < 0) {
        const l = y - U1 * t;
        const f = fibre(x, l, t, 0);
        const v = min(1.15, sst(0.22, 0.72, f) * (0.7 + 0.45 * exp(dd / 15)));
        rr = mix(UB0[0], UB1[0], tq) + v * mix(UF0[0], UF1[0], tq);
        gg = mix(UB0[1], UB1[1], tq) + v * mix(UF0[1], UF1[1], tq);
        bb = mix(UB0[2], UB1[2], tq) + v * mix(UF0[2], UF1[2], tq);
      } else {
        const k = cl(dd, 0, ln - 2.001), ik = floor(k);
        const l = lt[ik] + (lt[ik + 1] - lt[ik]) * (k - ik);
        const f = fibre(x, l, t, 1);
        const v = min(1.1, sst(0.2, 0.8, f) * (0.8 + 0.3 * de));
        rr = mix(DB0[0], DB1[0], de) + v * mix(DF0[0], DF1[0], de);
        gg = mix(DB0[1], DB1[1], de) + v * mix(DF0[1], DF1[1], de);
        bb = mix(DB0[2], DB1[2], de) + v * mix(DF0[2], DF1[2], de);
      }
      // the glow of the particles
      const gxx = (x + 0.5) * 0.5 - 0.5;
      const ix = floor(gxx), fx = gxx - ix;
      const x0 = (((ix % GX) + GX) % GX), x1 = (x0 + 1) % GX;
      const a = iy * GX, b = a + GX;
      const w00 = (1 - fx) * (1 - fy), w10 = fx * (1 - fy), w01 = (1 - fx) * fy, w11 = fx * fy;
      const gl = st.gl[a + x0] * w00 + st.gl[a + x1] * w10 + st.gl[b + x0] * w01 + st.gl[b + x1] * w11;
      const tg = 1 - exp(-gl / 1.1);
      const o = (y * W + x) * 3;
      const sg = 205 * sqrt(tg), h = tg, k = 1 - 0.55 * tg;
      if (dd < 0) {
        buf[o] = rr * k + sg * mix(0.1, 0.98, h);
        buf[o + 1] = gg * k + sg * mix(0.62, 0.97, h);
        buf[o + 2] = bb * k + sg * mix(0.72, 0.9, h);
      } else {
        // below the shock the same particles light the hot plasma a dusty rose
        const sd = 0.55 * sg;
        buf[o] = rr + sd * mix(0.85, 1.0, h);
        buf[o + 1] = gg + sd * mix(0.45, 0.82, h);
        buf[o + 2] = bb + sd * mix(0.55, 0.78, h);
      }
    }
  }
  // the shock band
  for (let x = 0; x < WS; x++) {
    const yc = YS + sx[x];
    const j = x * 3;
    for (let y = max(0, floor(yc - 4)); y <= min(H - 1, ceil(yc + 4)); y++) {
      const e = (y + 0.5 - yc) / 1.2;
      const w = exp(-e * e);
      const o = (y * W + x) * 3;
      buf[o] += w * (90 + 100 * (1 - exp(-st.fl[j] / 700)));
      buf[o + 1] += w * (90 + 100 * (1 - exp(-st.fl[j + 1] / 700)));
      buf[o + 2] += w * (96 + 100 * (1 - exp(-st.fl[j + 2] / 700)));
    }
  }
}

function blob(buf, cx, cy, rad, r, g, b, a, over) {
  const x0 = max(0, floor(cx - rad - 1)), x1 = min(W - 1, ceil(cx + rad + 1));
  const y0 = max(0, floor(cy - rad - 1)), y1 = min(H - 1, ceil(cy + rad + 1));
  for (let y = y0; y <= y1; y++) {
    const dy = y + 0.5 - cy;
    for (let x = x0; x <= x1; x++) {
      const dx = x + 0.5 - cx;
      const dd = sqrt(dx * dx + dy * dy);
      const c = cl(rad + 0.5 - dd, 0, 1) * a;
      if (c <= 0) continue;
      const o = (y * W + x) * 3;
      if (over) { const k = 1 - c; buf[o] = buf[o] * k + r * c; buf[o + 1] = buf[o + 1] * k + g * c; buf[o + 2] = buf[o + 2] * k + b * c; }
      else { buf[o] += r * c; buf[o + 1] += g * c; buf[o + 2] += b * c; }
    }
  }
}
function seg(buf, x0, y0, x1, y1, rad, r, g, b, a0, a1) {
  const len = sqrt((x1 - x0) * (x1 - x0) + (y1 - y0) * (y1 - y0));
  const n = max(1, ceil(len / 0.8));
  for (let k = 0; k <= n; k++) {
    const f = k / n;
    blob(buf, mix(x0, x1, f), mix(y0, y1, f), rad, r, g, b, mix(a0, a1, f), true);
  }
}

function drawParticles(st) {
  const buf = st.buf, vis = st.vis, cnt = st.cnt;
  cnt.fill(0);
  const vinit = st.vinit;
  const cap = 2 + cl(st.k[1], 0.3, 3);
  for (let i = 0; i < NP; i++) {
    let target = 0;
    const q = st.Q[i];
    if (st.alive[i] && st.PY[i] < YS + 38) {
      // thermal particles are left to the glow; the rest are drawn by energy, a few of each
      const b = q > 1.8 ? min(NV - 1, floor(log(q / 1.8) / 0.4)) : -1;
      if (b >= 0 && cnt[b] < cap) { cnt[b]++; target = 1; }
    }
    vis[i] = vinit ? vis[i] + (target - vis[i]) * 0.2 : target;
    const a = vis[i];
    if (a < 0.02) continue;
    const u = uOf(q), c = floor(u * 64) * 3;
    const cr = RAMP[c], cg = RAMP[c + 1], cb = RAMP[c + 2];
    const n = st.TN[i];
    for (let k = 0; k < n - 1; k++) {
      const h0 = (st.TH[i] - k + TP) % TP, h1 = (st.TH[i] - k - 1 + TP) % TP;
      const x0 = st.TX[i * TP + h0], y0 = st.TY[i * TP + h0], x1 = st.TX[i * TP + h1], y1 = st.TY[i * TP + h1];
      if (abs(x0 - x1) > WS / 2) continue;
      const f0 = 1 - k / TP, f1 = 1 - (k + 1) / TP;
      seg(buf, x0, y0, x1, y1, 0.9, cr, cg, cb, 0.9 * a * f0 * f0, 0.9 * a * f1 * f1);
    }
    blob(buf, st.PX[i], st.PY[i], 1.2 + 0.7 * u, cr, cg, cb, a, true);
    blob(buf, st.PX[i], st.PY[i], 0.9 + 0.3 * u, cr + (255 - cr) * 0.35, cg + (255 - cg) * 0.35, cb + (255 - cb) * 0.35, 0.5 * a, true);
    blob(buf, st.PX[i], st.PY[i], 3.2, cr, cg, cb, 0.15 * a);
  }
  st.vinit = true;
}

function drawStrip(st) {
  const buf = st.buf;
  for (let y = 0; y < H; y++) {
    for (let x = SX - 1; x < W; x++) {
      const o = (y * W + x) * 3;
      buf[o] *= 0.62; buf[o + 1] *= 0.62; buf[o + 2] *= 0.62;
      buf[o] += 4; buf[o + 1] += 6; buf[o + 2] += 12;
    }
  }
  for (let y = 0; y < H; y++) {
    const o = (y * W + SX - 1) * 3;
    buf[o] += 26; buf[o + 1] += 28; buf[o + 2] += 48;
  }
  const s = 3 / (st.r - 1);
  // anchor the dotted line on the middle bins
  let num = 0, den = 0;
  for (let b = 3; b < 11; b++) {
    const lg = log(1 + st.hist[b]) / log(10);
    const q = QLO * exp((b + 0.5) * BW);
    const wgt = st.hist[b] > 3 ? 1 : 0;
    num += wgt * (lg + s * log(q) / log(10)); den += wgt;
  }
  const C = den > 0 ? num / den : 2;
  const BARW = 8.3, DEC = 3.2;
  for (let b = 0; b < NB; b++) {
    const yc = 123 - b * 5;
    const q = QLO * exp((b + 0.5) * BW);
    const len = BARW * cl(log(1 + st.hist[b]) / log(10) / DEC, 0, 1);
    const u = uOf(q), c = floor(u * 64) * 3;
    if (len > 0.3) {
      const L = max(len, 1.2);
      for (let y = floor(yc - 2); y <= ceil(yc + 2); y++) {
        if (y < 0 || y >= H) continue;
        const cy = cl(1.7 - abs(y + 0.5 - yc), 0, 1);
        if (cy <= 0) continue;
        for (let x = SX; x < W; x++) {
          const cx = cl(SX + L - x, 0, 1);
          if (cx <= 0) continue;
          const o = (y * W + x) * 3;
          const k = cx * cy * (0.75 + 0.25 * (x - SX) / BARW);
          buf[o] += RAMP[c] * k; buf[o + 1] += RAMP[c + 1] * k; buf[o + 2] += RAMP[c + 2] * k;
        }
      }
    }
  }
  for (let y = 4; y < 124; y += 4) {
    const bq = (123 - y) / 5 + 0.5;
    const q = QLO * exp((bq) * BW);
    const lr = BARW * (C - s * log(q) / log(10)) / DEC;
    if (lr < 0.5 || lr > BARW + 0.5) continue;
    blob(buf, SX + lr, y + 0.5, 0.75, 190, 190, 214, 0.8);
  }
}

export function draw(display, params) {
  if (!params.st) update(0, { knobValues: [0, 2, 0, 0.06] }, params);
  const st = params.st;
  drawFrame(st);
  drawParticles(st);
  drawStrip(st);
  const buf = st.buf;
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const o = (y * W + x) * 3;
      const r0 = buf[o], g0 = buf[o + 1], b0 = buf[o + 2];
      let r = M[0] * r0 + M[1] * g0 + M[2] * b0, g = M[3] * r0 + M[4] * g0 + M[5] * b0, b = M[6] * r0 + M[7] * g0 + M[8] * b0;
      r = r < 0 ? 0 : r; g = g < 0 ? 0 : g; b = b < 0 ? 0 : b;
      if (r > 150) r = 150 + 50 * (1 - exp(-(r - 150) / 50));
      if (g > 150) g = 150 + 50 * (1 - exp(-(g - 150) / 50));
      if (b > 150) b = 150 + 50 * (1 - exp(-(b - 150) / 50));
      display.setPixel(x, y, (r + 0.5) | 0, (g + 0.5) | 0, (b + 0.5) | 0);
    }
  }
}
