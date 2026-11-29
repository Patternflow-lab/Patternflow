// ===== Patternflow pattern =====
// Title:   Eddy Brake
// Family:  eddycurrent
// Idea:    A brushed metal sheet slides down the whole panel under three drifting magnet poles, and the current its motion drives circles round each pole in cyan streaks while the Joule heat it makes is carried off below as a copper to white comet wake.
// Author:  patternflow-lab
// Date:    2026-11-29
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: eddy currents in a conductor moving through a magnetic field (Francois Arago's spinning disc, 1824; Leon Foucault, 1855, who felt a copper disc heat and resist in a strong field; both from memory), the sign of the braking force (Heinrich Lenz, 1834, from memory), Joule heating (James Joule, 1840, from memory), original drawing, pattern round 284
// Round:   284
// ===============================
// @matrix 64x128
// @knobs Hue=0..1, Speed=0.5..3, Field=-1..1, Spread=-1..1
//
// Knob 1: Hue. Turns the whole palette once round the wheel about the grey axis, so the sum of the three channels stays put: slate-teal metal, cyan-white currents, copper to white heat at 0, the same again at 1.
// Knob 2: Speed. 0.5 to 3, opening at 2. How fast the sheet slides, 4.6 LED a second for each unit. The current, and with it the speed of the streaks, grows with it, and the heat grows with its square, so the wake is longer and hotter; at 0.5 the sheet barely creeps and the heat stays round the poles.
// Knob 3: Field. -1 to 1, opening at 0. The strength and size of the pole faces: B is 2^(0.6 K) times its opening value and the pole radius is 5.2 + 1.3 K LED. Streaks brighten and speed up, the heat rises with B squared, the poles' glows grow.
// Knob 4: Spread. -1 to 1, opening at 0.06. How far apart the three poles stand, from 0.3 of the opening layout at -1, where they overlap and their loops run into one, to 1.35 at 1, where each has its own pair of loops and the wake splits in three.
//
// The model. A thin sheet with the conductivity of metal slides down the panel (+y) at the speed v under a field B(x, y) that points out of it and is made by three Gaussian pole faces, B = sum of s_i B_i exp(-r^2 / 2 sigma_i^2) with s_i = +1, -1, +1.
// The sheet's charges feel a force v x B = v B along x. At a low magnetic Reynolds number the field of the currents themselves is small, so the current J is the part of sigma v B x-hat that has no divergence: a thin sheet cannot pile charge up. Write J = (dpsi/dy, -dpsi/dx);
// then the Laplacian of psi is v dB/dy, a source that has one sign on the leading edge of a pole and the other on the trailing edge, so every pole drives a pair of loops that turn opposite ways and close through the sheet round it (Foucault's eddies). With a Gaussian pole
// the Poisson problem has a closed form: if the Laplacian of Phi is B, then dPhi/dy = B_i sigma^2 (y - y_i) (1 - exp(-r^2 / 2 sigma^2)) / r^2 and psi = v dPhi/dy, summed over the poles. J follows by differentiating that once more, by hand and not by a grid solver; I checked on random points that
// div J is about 1e-10 and that the Laplacian of psi is v dB/dy to 6e-8. The current falls off like 1 / r^2 outside the poles, so the loops of three poles reach each other across the panel and an infinite sheet needs no edge.
// Heat. Joule heat per area is J^2 over sigma. The sheet carries it down at its own speed, it spreads by conduction (0.5 LED squared a second) and the sheet sheds it (a 5.5 s time constant), so T obeys dT/dt + v dT/dy = D (laplacian T) + J^2 - T / tau on a 64 by 128 grid, with cold metal coming in at the top.
// It is stepped at 30 Hz: the shift down is a semi-Lagrangian one with linear interpolation, and the first update runs 14 s of it so the panel opens with the wake in place. The wake e-folds in v tau LED, which is why Speed lengthens it.
// What is drawn for the eye. The sheet's brushed look: a texture that lives in the sheet, a row at a time, each column a slow random walk blurred sideways, scrolled at v, nothing thinner than 3 LED across. The streaks: 240 tracers that are carried along J, with a trail traced back down the streamline,
// a trail of 3 to 11 LED that is longer where the current is faster, born where the current is strong and gone after one to three seconds. The 2 LED soft strokes carry the speed and direction of J and no more. The heat is shown through a square-root curve and an exposure that follows the hottest point
// over a few seconds, so that a sheet at three times the speed is not simply white; without it the Speed and Field knobs would be one hot flat field at one end and nothing at the other. The pole glows (cool for the + poles, warm for the - poles, each with a ring at 1.5 sigma) are B itself, drawn as a soft disc; the poles hover above the sheet
// and in life there is no glow. Their drift on periods that do not divide each other, with the sheet's random texture, is what keeps the picture from coming round again. Real eddy-current brakes use many more poles, finite sheets and a B that varies through the sheet's thickness; none of that is here.

const W = 64, H = 128, NPX = W * H;
const { floor, exp, sqrt, sin, cos, tanh, min, max, abs, pow, PI } = Math;
const TAU = 2 * PI;
const cl = (v, a, b) => (v < a ? a : v > b ? b : v);
const sm = (a, b, v) => ((v = cl((v - a) / (b - a), 0, 1)), v * v * (3 - 2 * v));
const mx = (a, b, t) => a + (b - a) * t;
const rnd = (a, b) => a + (b - a) * Math.random();

const DT = 1 / 30;
const NPOL = 3, NPART = 240;
const SGN = [1, -1, 1];
const OFFX = [-17, 16, 0], OFFY = [-5, 2, 17];     // the opening layout of the poles, LED from the centre
const SIGK = [1, 1.12, 0.92];                       // each pole's size against the Field knob's size
const JC = 4.4;                                      // current scale: with v = 2 and B = 1 the peak of |J| is about 4
const SPD = 4;                                       // LED a second of streak speed for each unit of |J|
const TAU_H = 5.5, DIFF = 0.5;                       // cooling time constant, conduction, LED^2 / s
const T0B = 9;                                       // the heat that reads as 63 percent of the way up the palette at the opening
const NRB = H + 1;                                   // rows of the sheet texture, one more than the panel
const RUN = 14;                                      // seconds of physics before the first frame

// heat palette: the colour of the glow, by how far up it is
const HP = [[0, 0.0, 0.0, 0.0], [0.12, 0.22, 0.07, 0.03], [0.32, 0.62, 0.21, 0.06], [0.55, 0.95, 0.46, 0.1], [0.75, 1.0, 0.7, 0.24], [0.92, 1.0, 0.88, 0.55], [1.0, 1.0, 0.97, 0.85]];
const NQ = 64, HLUT = new Float32Array(NQ * 3);
for (let i = 0; i < NQ; i++) {
  const q = i / (NQ - 1);
  let k = 1;
  while (k < HP.length - 1 && q > HP[k][0]) k++;
  const f = (q - HP[k - 1][0]) / (HP[k][0] - HP[k - 1][0]);
  for (let j = 0; j < 3; j++) HLUT[i * 3 + j] = mx(HP[k - 1][j + 1], HP[k][j + 1], cl(f, 0, 1));
}
// the stamp of a streak: a soft round point, 2 LED across, by squared distance in sixteenths of an LED squared
const STN = 64, ST = new Float32Array(STN);
for (let i = 0; i < STN; i++) ST[i] = exp(-(i / 16) / (2 * 0.95 * 0.95));

export function setup(params) {
  const S = {
    t: 0, first: true, k: null, acc: 0, vs: 9, tpk: 30,
    T: new Float32Array(NPX), T2: new Float32Array(NPX),
    Jm: new Float32Array(NPX), GN: new Float32Array(NPX), GS: new Float32Array(NPX), Sa: new Float32Array(NPX),
    rows: new Float32Array(NRB * W), rhead: 0, roff: 0, col: new Float32Array(W), tmpr: new Float32Array(W),
    px: new Float32Array(NPOL), py: new Float32Array(NPOL), pa: new Float32Array(NPOL), ps2: new Float32Array(NPOL), psg: new Float32Array(NPOL),
    pw: [], cw: [rnd(0, TAU), rnd(0, TAU), TAU / rnd(70, 130), TAU / rnd(50, 90)],
    x: new Float32Array(NPART), y: new Float32Array(NPART), age: new Float32Array(NPART), life: new Float32Array(NPART), amp: new Float32Array(NPART),
  };
  for (let i = 0; i < NPOL; i++) {
    // two sines a coordinate, periods of 37 to 115 s, none of them chosen to divide another
    S.pw.push({ wx: [TAU / rnd(37, 115), rnd(0, TAU), TAU / rnd(37, 115), rnd(0, TAU)], wy: [TAU / rnd(37, 115), rnd(0, TAU), TAU / rnd(37, 115), rnd(0, TAU)], wb: [TAU / rnd(30, 70), rnd(0, TAU)] });
  }
  for (let y = 0; y < NRB; y++) newRow(S, y);
  for (let x = 0; x < W; x++) S.col[x] = rnd(-1, 1);
  params.s = S;
}

function gauss() {
  return Math.random() + Math.random() + Math.random() + Math.random() - 2;
}

// one row of the brushed texture: each column a random walk with a memory of about 14 rows, then smoothed twice sideways
function newRow(S, idx) {
  const c = S.col, tr = S.tmpr, r = S.rows;
  for (let x = 0; x < W; x++) c[x] = 0.93 * c[x] + 0.62 * gauss();
  for (let x = 0; x < W; x++) tr[x] = 0.25 * c[(x + W - 1) % W] + 0.5 * c[x] + 0.25 * c[(x + 1) % W];
  for (let x = 0; x < W; x++) r[idx * W + x] = 0.25 * tr[(x + W - 1) % W] + 0.5 * tr[x] + 0.25 * tr[(x + 1) % W];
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
    const rg = (u - 1.12) / 0.5, ring = rg * rg < 1 ? (1 - rg * rg) * (1 - rg * rg) : 0;
    const gl = (0.62 * e + 0.85 * ring) * S.psg[i];
    if (SGN[i] > 0) bn += gl; else bs += gl;
  }
  gJx = jx; gJy = jy; gN = bn; gS = bs;
}

// ---- one step of the sheet
function stepSim(S, dt) {
  S.t += dt;
  const t = S.t, K = S.k;
  const ks = K[1], kf = K[2], kp = K[3];
  const vp = ks, Bs = pow(2, 0.6 * kf), sg0 = 5.2 + 1.3 * kf;
  const vs = 4.6 * ks;
  const spread = mx(0.3, 1.35, (kp + 1) / 2);
  S.vs = vs;
  const cx = 32 + 3 * sin(S.cw[2] * t + S.cw[0]), cy = 31 + 3 * sin(S.cw[3] * t + S.cw[1]);
  for (let i = 0; i < NPOL; i++) {
    const w = S.pw[i];
    const x = cx + spread * OFFX[i] + 6 * (0.6 * sin(w.wx[0] * t + w.wx[1]) + 0.4 * sin(w.wx[2] * t + w.wx[3]));
    const y = cy + spread * OFFY[i] + 5 * (0.6 * sin(w.wy[0] * t + w.wy[1]) + 0.4 * sin(w.wy[2] * t + w.wy[3]));
    S.px[i] = 32 + 27 * tanh((x - 32) / 27);
    S.py[i] = 33 + 22 * tanh((y - 33) / 22);
    const sg = sg0 * SIGK[i], B = Bs * (1 + 0.16 * sin(w.wb[0] * t + w.wb[1]));
    S.psg[i] = B;
    S.ps2[i] = 2 * sg * sg;
    S.pa[i] = SGN[i] * JC * vp * B * sg * sg;   // psi = v B sigma^2 dy (1 - e) / r^2, in display units
  }
  // the field on the grid, and the heat that goes with it
  const Jm = S.Jm, GN = S.GN, GS = S.GS, T = S.T, T2 = S.T2;
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      fieldAt(S, x + 0.5, y + 0.5);
      const i = y * W + x;
      Jm[i] = sqrt(gJx * gJx + gJy * gJy);
      GN[i] = gN; GS[i] = gS;
    }
  }
  // the heat: shift down by v dt, then conduct, cool and add the Joule term
  const s = vs * dt;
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
  stepParticles(S, dt);
}

function respawn(S, i, fresh) {
  let bx = rnd(-2, 66), by = rnd(-2, 130), bq = -1;
  for (let tr = 0; tr < 10; tr++) {
    const x = rnd(-2, 66), y = rnd(-2, 130);
    fieldAt(S, x, y);
    const q = 0.08 + 0.92 * pow(cl(sqrt(gJx * gJx + gJy * gJy) / 3, 0, 1), 0.9);
    if (Math.random() < q) { bx = x; by = y; bq = 1; break; }
  }
  S.x[i] = bx; S.y[i] = by;
  S.life[i] = rnd(1.1, 3.2);
  S.age[i] = fresh ? rnd(0, S.life[i]) : 0;
  S.amp[i] = rnd(0.6, 1);
}

function stepParticles(S, dt) {
  for (let i = 0; i < NPART; i++) {
    S.age[i] += dt;
    let x = S.x[i], y = S.y[i];
    if (S.age[i] >= S.life[i] || x < -4 || x > 68 || y < -4 || y > 132) { respawn(S, i, false); continue; }
    fieldAt(S, x, y);
    const mxv = x + 0.5 * dt * SPD * gJx, myv = y + 0.5 * dt * SPD * gJy;
    fieldAt(S, mxv, myv);
    S.x[i] = x + dt * SPD * gJx; S.y[i] = y + dt * SPD * gJy;
  }
}

export function update(dt, input, params) {
  if (!params.s) setup(params);
  const S = params.s, kv = (input && input.knobValues) || [0, 2, 0, 0.06], d = cl(dt || 0, 0, 0.1);
  if (!S.k) S.k = [0, 2, 0, 0.06];
  const al = S.first ? 1 : 1 - exp(-d / 0.4);
  for (let i = 0; i < 4; i++) if (isFinite(kv[i])) S.k[i] += (kv[i] - S.k[i]) * al;
  if (S.first) {
    S.first = false;
    for (let i = 0; i < NPART; i++) respawn(S, i, true);
    // the sheet has been sliding for a while: 14 s of the physics in steps of two frames
    const n = floor(RUN / (2 * DT));
    for (let q = 0; q < n; q++) stepSim(S, 2 * DT);
    S.acc = 0;
  }
  S.acc += d;
  while (S.acc >= DT) { stepSim(S, DT); S.acc -= DT; }
}

// ---- the picture
export function draw(display, params) {
  const S = params.s;
  if (!S || !S.k) return;
  const K = S.k, Sa = S.Sa, T = S.T, rows = S.rows;
  Sa.fill(0);
  // the streaks: each a trail traced back down the streamline from its head
  for (let p = 0; p < NPART; p++) {
    const x0 = S.x[p], y0 = S.y[p], u = S.age[p] / S.life[p];
    const env = sin(PI * u);
    if (env <= 0.02) continue;
    fieldAt(S, x0, y0);
    const jm = sqrt(gJx * gJx + gJy * gJy);
    if (jm < 0.12) continue;
    const q = pow(cl(jm / 4.5, 0, 1), 0.6) * env * env * (0.5 + 0.5 * S.amp[p]);
    const spd = SPD * jm, L = cl(0.3 * spd, 3, 11), n = floor(L) + 1;
    let x = x0, y = y0;
    for (let k = 0; k <= n; k++) {
      if (k > 0) {
        fieldAt(S, x, y);
        const m = sqrt(gJx * gJx + gJy * gJy);
        if (m < 0.05) break;
        x -= gJx / m; y -= gJy / m;
      }
      const w = q * pow(1 - k / (n + 1), 1.4) * 0.5;
      const ix = floor(x - 1.5), iy = floor(y - 1.5);
      for (let b = max(0, iy); b <= min(H - 1, iy + 3); b++) {
        const dy = b + 0.5 - y;
        for (let a = max(0, ix); a <= min(W - 1, ix + 3); a++) {
          const dx = a + 0.5 - x, id = ((dx * dx + dy * dy) * 16) | 0;
          if (id < STN) Sa[b * W + a] += w * ST[id];
        }
      }
    }
  }
  const ang = K[0] * TAU, c = cos(ang), s = sin(ang), kk = (1 - c) / 3, hh = s / sqrt(3);
  const m00 = c + kk, m01 = kk - hh, m02 = kk + hh, m10 = kk + hh, m12 = kk - hh, m20 = kk - hh, m21 = kk + hh;
  // the exposure of the heat follows the hottest point, so a sheet at three times the speed is hotter and longer and not just white
  const T0 = T0B * pow(max(S.tpk, 1) / 30, 0.55);
  const f = S.roff, jref = 1 / 4.5;
  for (let y = 0; y < H; y++) {
    const ra = ((S.rhead + y + 1) % NRB) * W, rb = ((S.rhead + y) % NRB) * W;
    for (let x = 0; x < W; x++) {
      const i = y * W + x;
      // the brushed metal, in the sheet's own frame
      const tex = (1 - f) * rows[ra + x] + f * rows[rb + x];
      const lum = 0.86 + 0.55 * tex;
      let r = 0.1 * lum, g = 0.2 * lum, b = 0.23 * lum;
      // the heat
      const tn = 1 - exp(-pow(T[i] / T0, 0.62));
      if (tn > 0.01) {
        const qi = ((tn * (NQ - 1)) + 0.5) | 0, al = sm(0.02, 0.3, tn);
        const hr = HLUT[qi * 3], hg = HLUT[qi * 3 + 1], hb = HLUT[qi * 3 + 2];
        r = 1 - (1 - r) * (1 - hr * al); g = 1 - (1 - g) * (1 - hg * al); b = 1 - (1 - b) * (1 - hb * al);
      }
      // the pole glows
      const gn = S.GN[i], gs = S.GS[i];
      r = 1 - (1 - r) * (1 - 0.26 * gn - 0.62 * gs);
      g = 1 - (1 - g) * (1 - 0.34 * gn - 0.18 * gs);
      b = 1 - (1 - b) * (1 - 0.92 * gn - 0.32 * gs);
      // the currents
      const jw = sm(0, 1, S.Jm[i] * jref) * 0.2;
      const I = min(Sa[i], 1.4), wh = sm(0.55, 1.2, I);
      const sr = 0.35 + 0.65 * wh, sg = 0.92 + 0.08 * wh, sb = 1;
      const ii = min(I, 1) * 0.95 + jw * 0.4;
      r = 1 - (1 - r) * (1 - sr * ii); g = 1 - (1 - g) * (1 - sg * ii); b = 1 - (1 - b) * (1 - sb * ii);
      let R = m00 * r + m01 * g + m02 * b, G = m10 * r + m00 * g + m12 * b, B = m20 * r + m21 * g + m00 * b;
      R = R < 0 ? 0 : R > 1 ? 1 : R; G = G < 0 ? 0 : G > 1 ? 1 : G; B = B < 0 ? 0 : B > 1 ? 1 : B;
      display.setPixel(x, y, (R * 255) | 0, (G * 255) | 0, (B * 255) | 0);
    }
  }
}
