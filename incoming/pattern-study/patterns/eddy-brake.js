// ===== Patternflow pattern =====
// Title:   Eddy Brake
// Family:  eddycurrent
// Idea:    A brushed metal sheet slides down the whole panel under three drifting magnet poles, the current its motion drives swirls round each pole in cyan streaks, and the Joule heat it makes is carried off below as a copper to white wake.
// Author:  patternflow-lab
// Date:    2026-11-29
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: eddy currents in a conductor moving through a magnetic field (Francois Arago's spinning disc, 1824; Leon Foucault, 1855, who felt a copper disc heat and resist in a strong field; both from memory), the sign of the braking force (Heinrich Lenz, 1834, from memory), Joule heating (James Joule, 1840, from memory), the thin-sheet stream-function treatment of a moving magnet over a conductor (John Reitz, 1970, from memory), line integral convolution (Brian Cabral and Leith Leedom, 1993, from memory), Lagrangian-Eulerian advection of noise (Bruno Jobard, Gordon Erlebacher and Yousuff Hussaini, 2002, from memory), original drawing, pattern round 284
// Round:   284
// ===============================
// @matrix 64x128
// @knobs Hue=0..1, Speed=0.8..3, Field=-1..1, Spread=-1..1
//
// Knob 1: Hue. Turns the whole palette once round the wheel about the grey axis, so the sum of the three channels stays put: slate-teal metal, cyan-white currents, copper to white heat at 0, the same again at 1.
// Knob 2: Speed. 0.8 to 3, opening at 2. How fast the sheet slides, 4.6 LED a second for each unit, and about that value, since the speed wanders a fifth either way. The current grows with it and so does the speed of the streaks; the heat grows with the square, so the wake gets longer and hotter. Counted on four runs at each setting, the visible wake (heat past 0.2 of the palette) ends 22 to 34 rows below the highest pole at 0.8, 64 to 73 at 2 and 76 to 94 at 3.
// Knob 3: Field. -1 to 1, opening at 0. The strength and size of the pole faces: B is 2^(0.6 K) times its opening value (0.66 to 1.5) and the pole radius is 4.4 + 1.1 K LED. Streaks brighten, the heat rises with B squared, the glows grow and the wake widens.
// Knob 4: Spread. -1 to 1, opening at 0.06. How far apart the three poles stand, from 0.3 of the layout at -1 (about 12 LED across, their loops running into one) to 1.2 at 1 (about 47 LED across, each pole with its own pair of loops and its own wake).
//
// The model. A thin sheet of metal slides down the panel (+y) at the speed v under a field B(x, y) that points out of it and is made by three Gaussian pole faces, B = sum of s_i B_i exp(-r^2 / 2 sigma_i^2) with s_i = +1, -1, +1.
// The sheet's charges feel a force v x B = v B along x. At a low magnetic Reynolds number the field of the currents themselves is small, so the current J is the part of sigma v B x-hat that has no divergence: a thin sheet cannot pile charge up. Write J = (dpsi/dy, -dpsi/dx);
// the Laplacian of psi is then v dB/dy, a source with one sign on the leading edge of a pole and the other on the trailing edge, so every pole drives a pair of loops that turn opposite ways and close through the sheet round it. With a Gaussian pole the Poisson problem has a closed form:
// if the Laplacian of Phi is B, then dPhi/dy = B_i sigma^2 (y - y_i) (1 - exp(-r^2 / 2 sigma^2)) / r^2, and psi = v dPhi/dy, summed over the poles. J follows by differentiating once more, by hand, with no grid solver. Checked on 200 random points in a scratch script: div J is under 1e-9, J matches the finite-difference
// derivative of psi to 4e-9, and the Laplacian of psi matches v dB/dy to 6e-8. The current falls off like 1 / r^2 outside the poles, so three poles reach each other across the panel and an infinite sheet needs no edge.
// Heat. Joule heat per area is J^2 over sigma. The sheet carries it down at its own speed, it spreads by conduction (0.25 LED squared a second) and the sheet sheds it (a 3.8 s time constant), so T obeys dT/dt + v dT/dy = D (laplacian T) + J^2 - T / tau on the 64 by 128 grid, with cold metal coming in at the top.
// It is stepped at 30 Hz, the shift down being a semi-Lagrangian one with linear interpolation, and the first update runs 14 s of it so the panel opens with the wake in place. The wake e-folds in v tau LED, which is why Speed lengthens it. The field is taken every other step, since the poles move a few hundredths of a LED in one.
// What is drawn for the eye. The sheet's look: a texture that lives in the sheet, made a row at a time and scrolled at v. Each column of it is a slow random walk blurred sideways, once for the brushing and once, over 7 columns and a longer memory, for the soft bands of a rolled sheet. The heat colour runs through a square-law curve and an exposure that follows the hottest point over a few seconds,
// so a sheet at three times the speed is longer and hotter and not simply white, and the metal's streaks show through the wake. The streaks of current: a field of soft noise (1.2 LED cells, a share redrawn every step) is carried along J, each pixel looking back along the current to where its light was a step ago, with fresh noise mixed in
// in proportion to the speed, so a streak keeps about 12 LED however fast it goes. That field is then smoothed along the current lines, 7 LED each way, so what is drawn lies on one current line, and cut into strokes at a threshold taken from its own spread where the current is strong, and shown where the current is not weak against its own peak.
// The current's direction and relative size are exact; the strokes and their brightness are not. The pole glows (cool for the + poles, warm for the - poles, each with a ring at about 1.5 sigma) are B itself, drawn as a soft disc; a magnet face does not glow. Two soft bands of light lie across the metal at slopes of their own and wander, which is a lamp and not physics.
// The poles wander on an Ornstein-Uhlenbeck walk of 9 s memory (place, size and strength, the strength between 0.55 and 1.25 of what the Field knob says, as if a magnet were lifted off the sheet and set down again) plus slow sines of periods that do not divide, and the sheet's speed and the two lamp bands wander in the same way, so the picture does not come round again. Real eddy-current brakes have finite sheets, soft iron poles, a B that varies through the sheet's thickness and a currents' field that pushes back on B; none of that is here.

const W = 64, H = 128, NPX = W * H;
const { floor, exp, sqrt, sin, cos, tanh, min, max, pow, PI } = Math;
const TAU = 2 * PI;
const cl = (v, a, b) => (v < a ? a : v > b ? b : v);
const sm = (a, b, v) => ((v = cl((v - a) / (b - a), 0, 1)), v * v * (3 - 2 * v));
const mx = (a, b, t) => a + (b - a) * t;
const rnd = (a, b) => a + (b - a) * Math.random();

const DT = 1 / 30;
const NPOL = 3;
const CW = 54, CH = 108, CS = 0.83;                 // the cells of the noise the streaks are made of, 1.2 LED each
const SLEN = 12, KS = 7;                             // how far a streak runs before fresh noise replaces it, LED; the half length of the smoothing along the current
const SGN = [1, -1, 1];
const OFFX = [-20, 19, 0], OFFY = [-8, 3, 17];     // the opening layout of the poles, LED from the centre
const SIGK = [1, 1.12, 0.92];                       // each pole's size against the Field knob's size
const JC = 4.4;                                      // current scale: with v = 2 and B = 1 the peak of |J| is about 4
const SPD = 4;                                       // LED a second of streak speed for each unit of |J|
const TAU_H = 3.8, DIFF = 0.25;                       // cooling time constant, conduction, LED^2 / s
const T0B = 12.5;                                     // the heat that reads as 63 percent of the way up the palette at the opening
const NRB = H + 1;                                   // rows of the sheet texture, one more than the panel
const RUN = 14;                                      // seconds of physics before the first frame

// heat palette: the colour of the glow, by how far up it is
const HP = [[0, 0.0, 0.0, 0.0], [0.12, 0.14, 0.05, 0.02], [0.32, 0.4, 0.14, 0.04], [0.55, 0.76, 0.32, 0.07], [0.75, 1.0, 0.58, 0.16], [0.92, 1.0, 0.85, 0.5], [1.0, 1.0, 0.96, 0.85]];
const NQ = 64, HLUT = new Float32Array(NQ * 3);
for (let i = 0; i < NQ; i++) {
  const q = i / (NQ - 1);
  let k = 1;
  while (k < HP.length - 1 && q > HP[k][0]) k++;
  const f = (q - HP[k - 1][0]) / (HP[k][0] - HP[k - 1][0]);
  for (let j = 0; j < 3; j++) HLUT[i * 3 + j] = mx(HP[k - 1][j + 1], HP[k][j + 1], cl(f, 0, 1));
}
export function setup(params) {
  const S = {
    mu: 0.25, sd: 0.05, jpk: 4, t: 0, first: true, k: null, acc: 0, tpk: 30,
    T: new Float32Array(NPX), T2: new Float32Array(NPX),
    Jm: new Float32Array(NPX), Ux: new Float32Array(NPX), Uy: new Float32Array(NPX), GN: new Float32Array(NPX), GS: new Float32Array(NPX),
    L: new Float32Array(NPX), N: new Float32Array(NPX), N2: new Float32Array(NPX), In: new Float32Array(NPX), Jx: new Float32Array(NPX), Jy: new Float32Array(NPX), cell: new Float32Array(CW * CH), n: 0,
    rows: new Float32Array(NRB * W), rhead: 0, roff: 0, col: new Float32Array(W), col2: new Float32Array(W), tmpr: new Float32Array(W),
    px: new Float32Array(NPOL), py: new Float32Array(NPOL), pa: new Float32Array(NPOL), ps2: new Float32Array(NPOL), psg: new Float32Array(NPOL),
    ou: new Float32Array(NPOL * 4 + 3), vw: [TAU / rnd(21, 29), rnd(0, TAU), TAU / rnd(33, 47), rnd(0, TAU)], pw: [], cw: [rnd(0, TAU), rnd(0, TAU), TAU / rnd(70, 130), TAU / rnd(50, 90)],
  };
  for (let i = 0; i < NPOL; i++) {
    // sines a coordinate with periods from 19 s to 210 s, drawn at random so none divides another
    S.pw.push({ wx: [TAU / rnd(19, 38), rnd(0, TAU), TAU / rnd(41, 77), rnd(0, TAU)], wy: [TAU / rnd(21, 40), rnd(0, TAU), TAU / rnd(43, 83), rnd(0, TAU)], wb: [TAU / rnd(17, 33), rnd(0, TAU), TAU / rnd(37, 71), rnd(0, TAU)], wz: [TAU / rnd(29, 61), rnd(0, TAU)], wl: [TAU / rnd(110, 210), rnd(0, TAU), TAU / rnd(110, 210), rnd(0, TAU)] });
  }
  for (let i = 0; i < NPOL * 4 + 3; i++) S.ou[i] = gauss() * 1.73;
  for (let y = 0; y < NRB; y++) newRow(S, y);
  for (let x = 0; x < W; x++) { S.col[x] = rnd(-1, 1); S.col2[x] = rnd(-1, 1); }
  for (let i = 0; i < CW * CH; i++) S.cell[i] = Math.random();
  for (let i = 0; i < NPX; i++) S.N[i] = 0.2;
  params.s = S;
}

function gauss() {
  return Math.random() + Math.random() + Math.random() + Math.random() - 2;
}

// one row of the sheet's texture. Fine: each column a random walk with a memory of about 28 rows, smoothed twice sideways, the brushing.
// Broad: a walk of about 66 rows smoothed over 7 columns twice, the soft bands of a rolled sheet that are 10 to 15 LED across
function newRow(S, idx) {
  const c = S.col, c2 = S.col2, tr = S.tmpr, r = S.rows;
  for (let x = 0; x < W; x++) c[x] = 0.965 * c[x] + 0.32 * gauss();
  for (let x = 0; x < W; x++) c2[x] = 0.985 * c2[x] + 0.35 * gauss();
  for (let x = 0; x < W; x++) {
    const a = c[(x + W - 1) % W], b = c[x], d = c[(x + 1) % W];
    tr[x] = 0.25 * a + 0.5 * b + 0.25 * d;
  }
  for (let x = 0; x < W; x++) r[idx * W + x] = 0.25 * tr[(x + W - 1) % W] + 0.5 * tr[x] + 0.25 * tr[(x + 1) % W];
  for (let x = 0; x < W; x++) {
    let a = 0;
    for (let k = -3; k <= 3; k++) a += c2[(x + k + W) % W];
    tr[x] = a / 7;
  }
  for (let x = 0; x < W; x++) {
    let a = 0;
    for (let k = -3; k <= 3; k++) a += tr[(x + k + W) % W];
    r[idx * W + x] += a / 7 * 1.3;
  }
}

// ---- the field. Sets the globals: the current (J = dpsi/dy, -dpsi/dx), and the glow of each polarity
let gJx = 0, gJy = 0, gN = 0, gS = 0;
function fieldAt(S, x, y) {
  let jx = 0, jy = 0, bn = 0, bs = 0;
  for (let i = 0; i < NPOL; i++) {
    const dx = x - S.px[i], dy = y - S.py[i], r2 = dx * dx + dy * dy, s2 = S.ps2[i], u = r2 / s2, a = S.pa[i];
    let g, gp, e = 0;
    if (u < 0.002) { g = (1 - 0.5 * u) / s2; gp = -(1 - 0.6667 * u) / (4 * s2 * s2); e = 1 - u; }
    else if (u > 14) { g = 1 / r2; gp = -1 / (r2 * r2); }
    else { e = exp(-u); g = (1 - e) / r2; gp = (u * e + e - 1) / (r2 * r2); }
    jx += a * (g + 2 * dy * dy * gp);
    jy -= a * 2 * dx * dy * gp;
    // the pole's own glow: B itself and a ring at 1.5 sigma
    const rg = (u - 1.12) / 0.8, ring = rg * rg < 1 ? (1 - rg * rg) * (1 - rg * rg) : 0;
    const gl = (0.62 * e + 0.35 * ring) * S.psg[i];
    if (SGN[i] > 0) bn += gl; else bs += gl;
  }
  gJx = jx; gJy = jy; gN = bn; gS = bs;
}

// ---- one step of the sheet
function stepSim(S, dt) {
  S.t += dt;
  const t = S.t, K = S.k;
  // the sheet's speed is not held: it wanders about the knob by a fifth either way, which is what a person pulling the sheet does
  const kf = K[2], kp = K[3], ks = K[1] * (1 + 0.12 * sin(S.vw[0] * t + S.vw[1]) + 0.08 * sin(S.vw[2] * t + S.vw[3]) + 0.1 * S.ou[NPOL * 4]);
  const vp = ks, Bs = pow(2, 0.6 * kf), sg0 = 4.4 + 1.1 * kf;
  const vs = 4.6 * ks;
  const spread = mx(0.3, 1.2, (kp + 1) / 2);
  const cx = 32 + 3 * sin(S.cw[2] * t + S.cw[0]), cy = 31 + 3 * sin(S.cw[3] * t + S.cw[1]);
  // a wander that has no period: an Ornstein-Uhlenbeck walk of 9 s memory for each pole's place, strength and size
  const od = exp(-dt / 9), on = sqrt(1 - od * od);
  for (let q = 0; q < NPOL * 4 + 3; q++) S.ou[q] = S.ou[q] * od + on * gauss() * 1.73;
  for (let i = 0; i < NPOL; i++) {
    const w = S.pw[i], o = i * 4;
    const x = cx + spread * OFFX[i] + 6.5 * S.ou[o] + 2.5 * sin(w.wx[2] * t + w.wx[3]) + 4 * sin(w.wl[0] * t + w.wl[1]);
    const y = cy + spread * OFFY[i] + 6 * S.ou[o + 1] + 2 * sin(w.wy[2] * t + w.wy[3]) + 3 * sin(w.wl[2] * t + w.wl[3]);
    S.px[i] = 32 + 27 * tanh((x - 32) / 27);
    S.py[i] = 33 + 22 * tanh((y - 33) / 22);
    const sg = sg0 * SIGK[i] * (1 + 0.1 * sin(w.wz[0] * t + w.wz[1]) + 0.1 * S.ou[o + 2]), B = Bs * (0.55 + 0.7 * sm(-1.3, 1.3, S.ou[o + 3])) * (1 + 0.14 * sin(w.wb[0] * t + w.wb[1]) + 0.1 * sin(w.wb[2] * t + w.wb[3]));
    S.psg[i] = B;
    S.ps2[i] = 2 * sg * sg;
    S.pa[i] = SGN[i] * JC * vp * B * sg * sg;   // psi = v B sigma^2 dy (1 - e) / r^2, in display units
  }
  // the field on the grid, and the heat that goes with it
  const Jm = S.Jm, GN = S.GN, GS = S.GS, T = S.T, T2 = S.T2;
  // the poles move a few hundredths of a LED a step, so the field is taken every other step
  if ((S.n++ & 1) === 0) {
    let pkj = 0;
    for (let y = 0; y < H; y++) {
      for (let x = 0; x < W; x++) {
        fieldAt(S, x + 0.5, y + 0.5);
        const i = y * W + x, m = sqrt(gJx * gJx + gJy * gJy);
        Jm[i] = m;
        S.Ux[i] = m > 1e-6 ? gJx / m : 0; S.Uy[i] = m > 1e-6 ? gJy / m : 0;
        S.Jx[i] = gJx; S.Jy[i] = gJy;
        if (m > pkj) pkj = m;
        GN[i] = gN; GS[i] = gS;
      }
    }
    S.jpk = pkj;
  }
  // the heat: shift down by v dt, then conduct, cool and add the Joule term
  const s = min(vs * dt, 0.95);
  for (let y = H - 1; y >= 1; y--) for (let x = 0; x < W; x++) T[y * W + x] = T[y * W + x] * (1 - s) + T[(y - 1) * W + x] * s;
  for (let x = 0; x < W; x++) T[x] *= 1 - s;
  const dd = DIFF * dt, cool = dt / TAU_H;
  let pk = 0;
  for (let y = 0; y < H; y++) {
    const ym = y > 0 ? y - 1 : 0, yp = y < H - 1 ? y + 1 : H - 1;
    for (let x = 0; x < W; x++) {
      const xm = x > 0 ? x - 1 : 0, xp = x < W - 1 ? x + 1 : W - 1, i = y * W + x, c = T[i];
      const lap = T[y * W + xm] + T[y * W + xp] + T[ym * W + x] + T[yp * W + x] - 4 * c;
      const j = Jm[i];
      const v = c + dd * lap - cool * c + dt * j * j;
      T2[i] = v;
      if (v > pk) pk = v;
    }
  }
  S.T = T2; S.T2 = T;
  S.tpk += (pk - S.tpk) * (1 - exp(-dt / 2.5));
  // the sheet's texture slides down by v dt
  S.roff += s;
  while (S.roff >= 1) {
    S.roff -= 1;
    S.rhead = (S.rhead + NRB - 1) % NRB;
    newRow(S, S.rhead);
  }
  stepStreaks(S, dt);
}

// ---- the streaks: noise carried along J. Each step looks back along the current to where the light at a pixel was a step ago
// and mixes in fresh noise, the more of it the faster the current runs, so the streaks lie along the current lines and keep about one length
function stepStreaks(S, dt) {
  const cell = S.cell, In = S.In, N = S.N, N2 = S.N2, Jx = S.Jx, Jy = S.Jy, Jm = S.Jm;
  // the cells are redrawn and the noise laid out every other step
  if ((S.n & 1) === 0) {
    for (let q = 0; q < 660; q++) cell[floor(Math.random() * CW * CH)] = Math.random();
    for (let y = 0; y < H; y++) {
      const fy = (y + 0.5) * CS, iy = floor(fy), ty = fy - iy, r0 = iy * CW, r1 = (iy + 1) * CW;
      for (let x = 0; x < W; x++) {
        const fx = (x + 0.5) * CS, ix = floor(fx), tx = fx - ix;
        const c = (cell[r0 + ix] * (1 - tx) + cell[r0 + ix + 1] * tx) * (1 - ty) + (cell[r1 + ix] * (1 - tx) + cell[r1 + ix + 1] * tx) * ty;
        In[y * W + x] = c < 0.5 ? 0 : c > 0.8 ? 1 : sm(0.5, 0.8, c);
      }
    }
  }
  const k = dt * SPD;
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const i = y * W + x;
      const bx = x - k * Jx[i], by = y - k * Jy[i];
      let v;
      if (bx < 0 || by < 0 || bx > W - 1.001 || by > H - 1.001) v = In[i];
      else {
        const x0 = floor(bx), y0 = floor(by), tx = bx - x0, ty = by - y0, j = y0 * W + x0;
        v = (N[j] * (1 - tx) + N[j + 1] * tx) * (1 - ty) + (N[j + W] * (1 - tx) + N[j + W + 1] * tx) * ty;
      }
      const be = cl(k * Jm[i] / SLEN, 0.03, 0.14);
      N2[i] = v + be * (In[i] - v);
    }
  }
  S.N = N2; S.N2 = N;
}

export function update(dt, input, params) {
  if (!params.s) setup(params);
  const S = params.s, kv = (input && input.knobValues) || [0, 2, 0, 0.06], d = cl(dt || 0, 0, 0.1);
  if (!S.k) S.k = [0, 2, 0, 0.06];
  const al = S.first ? 1 : 1 - exp(-d / 0.4);
  for (let i = 0; i < 4; i++) if (isFinite(kv[i])) S.k[i] += (kv[i] - S.k[i]) * al;
  if (S.first) {
    S.first = false;
    // the sheet has been sliding for a while: 14 s of the physics in steps of two frames
    const dtp = 4.6 * S.k[1] * 1.3 * 2 * DT < 0.9 ? 2 * DT : DT, n = floor(RUN / dtp);
    for (let q = 0; q < n; q++) stepSim(S, dtp);
    S.acc = 0;
  }
  S.acc += d;
  while (S.acc >= DT) { stepSim(S, DT); S.acc -= DT; }
}

// ---- the picture
export function draw(display, params) {
  const S = params.s;
  if (!S || !S.k) return;
  const K = S.k, T = S.T, rows = S.rows;
  // the current drawn as light: the carried noise smoothed along the current lines, KS steps of one LED each way
  const Nn = S.N, Ux = S.Ux, Uy = S.Uy, Jm = S.Jm, L = S.L, jlo = 0.02 * S.jpk, jst = 0.1 * S.jpk, jabs = 0.55 + 0.45 * sm(0.5, 3.5, S.jpk);
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const i = y * W + x;
      if (Jm[i] < jlo) { L[i] = 0; continue; }
      let acc = Nn[i], wsum = 1;
      for (let dir = -1; dir <= 1; dir += 2) {
        let px = x + 0.5, py = y + 0.5;
        for (let k = 1; k <= KS; k++) {
          const gx = px < 0 ? 0 : px >= W ? W - 1 : px | 0, gy = py < 0 ? 0 : py >= H ? H - 1 : py | 0, j = gy * W + gx;
          px += dir * Ux[j]; py += dir * Uy[j];
          const hx = px < 0 ? 0 : px >= W ? W - 1 : px | 0, hy = py < 0 ? 0 : py >= H ? H - 1 : py | 0;
          const w = 1 - k / (KS + 1);
          acc += w * Nn[hy * W + hx]; wsum += w;
        }
      }
      L[i] = acc / wsum;
    }
  }
  // the smoothed noise is turned into strokes by a threshold set from its own spread where the current is strong, so a streak is one in four there however the noise came out
  {
    let a = 0, b = 0, n = 0;
    for (let i = 0; i < NPX; i += 3) if (Jm[i] > jst) { a += L[i]; b += L[i] * L[i]; n++; }
    if (n > 20) { a /= n; b = sqrt(max(b / n - a * a, 1e-6)); S.mu += (a - S.mu) * 0.1; S.sd += (b - S.sd) * 0.1; }
  }
  const ang = K[0] * TAU, c = cos(ang), s = sin(ang), kk = (1 - c) / 3, hh = s / sqrt(3);
  const m00 = c + kk, m01 = kk - hh, m02 = kk + hh, m10 = kk + hh, m12 = kk - hh, m20 = kk - hh, m21 = kk + hh;
  // the exposure of the heat follows the hottest point, so a sheet at three times the speed is hotter and longer and not just white
  const T0 = T0B * pow(max(S.tpk, 0.3) / 20, 0.9);
  const f = S.roff, bandx = 17 * S.ou[NPOL * 4 + 1] + 9 * sin(0.0173 * S.t + S.cw[1]), bandy = 20 * S.ou[NPOL * 4 + 2] + 8 * sin(0.0291 * S.t + S.cw[0]);
  for (let y = 0; y < H; y++) {
    const ra = ((S.rhead + y + 1) % NRB) * W, rb = ((S.rhead + y) % NRB) * W;
    for (let x = 0; x < W; x++) {
      const i = y * W + x;
      // the brushed metal, in the sheet's own frame
      const tex = (1 - f) * rows[ra + x] + f * rows[rb + x];
      const lum = cl(0.92 + 0.4 * tex, 0.55, 1.4);
      const lq = (x - 32 + 0.3 * (y - 64) - bandx) / 14, lr = (x - 32 - 0.35 * (y - 64) - bandy) / 12, sheen = 1 + 0.3 * exp(-lq * lq) + 0.22 * exp(-lr * lr);
      let r = 0.13 * lum * sheen, g = 0.21 * lum * sheen, b = 0.245 * lum * sheen;
      // the heat
      const tn = 1 - exp(-pow(T[i] / T0 * (1 + 0.28 * tex), 2.1));
      if (tn > 0.01) {
        const qi = ((tn * (NQ - 1)) + 0.5) | 0, al = sm(0.02, 0.3, tn);
        const hr = HLUT[qi * 3], hg = HLUT[qi * 3 + 1], hb = HLUT[qi * 3 + 2];
        r = 1 - (1 - r) * (1 - hr * al); g = 1 - (1 - g) * (1 - hg * al); b = 1 - (1 - b) * (1 - hb * al);
      }
      // the currents
      const jw = sm(0, 1, S.Jm[i] / S.jpk) * 0.16;
      const I = sm(0.4, 1.5, (S.L[i] - S.mu) / S.sd) * sm(0.03 * S.jpk, 0.17 * S.jpk, S.Jm[i]) * jabs * (1 - 0.55 * sm(0.5, 0.95, S.Jm[i] / S.jpk)), wh = sm(0.7, 1, I);
      const sr = 0.32 + 0.5 * wh, sg = 0.9 + 0.1 * wh, sb = 1;
      const ii = 0.8 * I + jw * 0.35;
      r = 1 - (1 - r) * (1 - sr * ii); g = 1 - (1 - g) * (1 - sg * ii); b = 1 - (1 - b) * (1 - sb * ii);
      // the pole glows, over everything
      const gn = S.GN[i], gs = S.GS[i];
      r = 1 - (1 - r) * (1 - 0.2 * gn - 0.5 * gs);
      g = 1 - (1 - g) * (1 - 0.26 * gn - 0.14 * gs);
      b = 1 - (1 - b) * (1 - 0.7 * gn - 0.28 * gs);
      let R = m00 * r + m01 * g + m02 * b, G = m10 * r + m00 * g + m12 * b, B = m20 * r + m21 * g + m00 * b;
      R = R < 0 ? 0 : R > 1 ? 1 : R; G = G < 0 ? 0 : G > 1 ? 1 : G; B = B < 0 ? 0 : B > 1 ? 1 : B;
      display.setPixel(x, y, (R * 255) | 0, (G * 255) | 0, (B * 255) | 0);
    }
  }
}
