// ===== Patternflow pattern =====
// Title:   Sisyphus Lattice
// Family:  sisyphus
// Idea:    Atoms in a standing-wave light lattice climb the hills of two opposite potentials and are pumped to the other state at the top of every hill, so each pump takes away 2 U0 of energy and the cloud condenses from a hot haze into layers sitting in the cyan and magenta wells, until recoil kicks and random heating pulses fling it open again.
// Author:  patternflow-lab
// Date:    2026-12-02
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: Sisyphus cooling in lin-perp-lin polarisation gradients (J. Dalibard and C. Cohen-Tannoudji 1989; first seen by P. D. Lett et al. 1988); simplified one-dimensional semiclassical model with two opposite optical potentials, position-dependent optical pumping and random recoil; the weak molasses friction, the photon-scattering diffusion that grows with the recoil, the uneven beam envelope, the heating pulses and the sliding of the lattice are the pattern's own
// Round:   324
// ===============================
// @matrix 64x128
// @knobs Hue=0..1, Depth=0.6..4, Recoil=0.2..2.5, Slide=-1..1
//
// Knob 1: Hue. 0 to 1, opening at 0. Turns the pair of state colours round the wheel together; at 0 the plus state is cyan and the minus state magenta, the wells glow in those colours and the heating pulses are a pale mix of the two.
// Knob 2: Depth. 0.6 to 4, opening at 2. The light shift U0: a swing in a well takes 1.8 s at 0.6, 1 s at 2 and 0.7 s at 4; the deeper the lattice the brighter its bands and the tighter and colder the layers, and at 0.6 with a strong recoil the wells hardly hold the cloud.
// Knob 3: Recoil. 0.2 to 2.5, opening at 0.2. The size of the random kick each pumping event gives an atom, and of the photon scattering in between: at 0.2 the layers are rows of round beads swinging in their wells, at 2.5 one atom in five or more flies between the layers as a streak and pump rings flash all over.
// Knob 4: Slide. -1 to 1, opening at 0.06. The drift of the standing wave, 6 LED per second upward at -1 to 6 downward at +1, on top of its own slow wander of about 3; the bands slide and the trapped layers are carried along with them.

// The model, in panel units (LED, seconds, unit mass). The lattice runs along y with
// period LAM = 25.6 LED (five periods, ten rows of wells). An atom in internal state s (+1 or -1) feels U_s(y) = s U0 cos(phi),
// phi = 2 pi (y - yl) / LAM, where yl is the slowly sliding lattice offset. It is pumped to
// the other state at the rate G0 (1 + s cos phi) / 2: largest on its own hill top, zero in its
// own valley, where the other state has its valley. A pump at phi changes the energy by
// -2 s U0 cos phi, so pumps on hill tops take energy out (Sisyphus). Each pump also gives a
// random recoil kick. Between pumps the atoms still scatter photons, a velocity diffusion
// that grows with the recoil and is the same at every depth, so a shallow lattice runs hotter.
// A weak molasses friction lets the layers settle a little below the bare Sisyphus
// temperature. Along x the atoms are free between two reflecting walls with a weak damping
// (the real thing cools all three axes; here only y is modelled).
// Simplified: semiclassical point atoms, instantaneous pumps, no interactions.

const W = 64, H = 128, NPX = W * H;
const { floor, abs, exp, sqrt, sin, cos, min, max, PI } = Math;
const TAU = 2 * PI;
const cl = (v, a, b) => (v < a ? a : v > b ? b : v);
const rnd = () => Math.random();

const LAM = H / 5, KL = TAU / LAM;   // 25.6 LED: five periods, ten layers of wells
const S = LAM / 16;        // velocities scale with the period at a fixed swing time
const NA = 150;            // atoms
const TR = 5;              // trail length in frames
const NSUB = 5;            // sub-steps per frame
const G0 = 1.8;            // pumping rate scale, per second
const DAMPX = 0.35;        // damping of vx, per second
const DIFF = 6 * S * S;    // velocity diffusion, LED^2/s^3
const VC2 = (14 * S) ** 2, VF2 = (50 * S) ** 2, VMAX = 150 * S;
const NR = 64;             // pump rings kept at once
const RING_LIFE = 0.36;
// glow grids: x nodes every 8 LED, y nodes every 2 LED (y wraps), so a filled layer glows as a band
const GX = 9, GY = 64, GS = GX * GY;
// shading and tint field nodes every 4 LED
const FX = 17, FY = 33;
const NT = 17;             // tint steps
// the beams are not perfectly even: a coarse envelope of the lattice depth (4 x 8 nodes) wanders slowly
const EX = 4, EY = 8;

// ---- colours ----------------------------------------------------------------------
let cr = 0, cg = 0, cb = 0;
function hsv(h, s, v) {
  h -= floor(h);
  const i = floor(h * 6), f = h * 6 - i;
  const p = v * (1 - s), q = v * (1 - f * s), t = v * (1 - (1 - f) * s);
  const k = i % 6;
  cr = k === 0 || k === 5 ? v : k === 1 ? q : k === 4 ? t : p;
  cg = k === 1 || k === 2 ? v : k === 0 ? t : k === 3 ? q : p;
  cb = k === 3 || k === 4 ? v : k === 2 ? t : k === 5 ? q : p;
}
function palette(P, h) {
  P.hc = h;
  hsv(0.5 + h, 0.92, 1); P.cp[0] = cr * 255; P.cp[1] = cg * 255; P.cp[2] = cb * 255;
  hsv(0.85 + h, 0.86, 1); P.cm[0] = cr * 255; P.cm[1] = cg * 255; P.cm[2] = cb * 255;
  for (let c = 0; c < 3; c++) P.cw[c] = 0.5 * (P.cp[c] + P.cm[c]) * 0.55 + 255 * 0.45;
  // the bands take a slow tint across the panel: teal and rose one way, azure and violet the other
  for (let n = 0; n < NT; n++) {
    const u = (n / (NT - 1)) * 2 - 1;
    hsv(0.5 + h + 0.065 * u, 0.92, 1); P.tp[n * 3] = cr * 255; P.tp[n * 3 + 1] = cg * 255; P.tp[n * 3 + 2] = cb * 255;
    hsv(0.85 + h - 0.065 * u, 0.86, 1); P.tm[n * 3] = cr * 255; P.tm[n * 3 + 1] = cg * 255; P.tm[n * 3 + 2] = cb * 255;
  }
}

function knobSet(kv) {
  const d = cl(kv[1], 0.6, 4), r = cl(kv[2], 0.2, 2.5), s = cl(kv[3], -1, 1);
  return { h: cl(kv[0], 0, 1), depth: d, U0: 128 * S * S * d, kappa: 8 * S * r, diff: DIFF * (1 + 1.6 * r * r) / 1.064, slide: 6 * s };
}

// slow plane waves of the shading field: wavelengths and periods that share no divisor
const WV = [];
for (let k = 0; k < 10; k++) {
  const fr = (v) => v - floor(v);
  const ang = k * 2.399963 + 0.4;
  const lam = (k < 6 ? 46 : 70) + 70 * fr(k * 0.618034 + 0.21);
  const per = [37, 53, 71, 97, 61, 83, 41, 59, 79, 113][k];
  WV.push([cos(ang) * TAU / lam, sin(ang) * TAU / lam, (k & 1 ? 1 : -1) * TAU / per, k * 1.3]);
}

export function setup(P) {
  P.ready = false;
  P.t = 0;
  P.K = knobSet([0, 2, 0.2, 0.06]);
  P.cp = new Float32Array(3); P.cm = new Float32Array(3); P.cw = new Float32Array(3);
  P.tp = new Float32Array(NT * 3); P.tm = new Float32Array(NT * 3);
  palette(P, 0);
  P.ax = new Float32Array(NA); P.ay = new Float32Array(NA);
  P.vx = new Float32Array(NA); P.vy = new Float32Array(NA);
  P.st = new Int8Array(NA);
  P.tx = new Float32Array(NA * TR); P.ty = new Float32Array(NA * TR);
  P.th = 0;
  for (let i = 0; i < NA; i++) {
    P.ax[i] = 2 + rnd() * (W - 4);
    P.ay[i] = rnd() * H;
    const a = rnd() * TAU, v = (15 + 25 * rnd()) * S;
    P.vx[i] = v * cos(a); P.vy[i] = v * sin(a);
    P.st[i] = rnd() < 0.5 ? 1 : -1;
    for (let j = 0; j < TR; j++) { P.tx[i * TR + j] = P.ax[i]; P.ty[i * TR + j] = P.ay[i]; }
  }
  // pump rings: x, y, age, strength, state
  P.rx = new Float32Array(NR); P.ry = new Float32Array(NR); P.ra = new Float32Array(NR).fill(9);
  P.rs = new Float32Array(NR); P.rc = new Int8Array(NR); P.rn = 0;
  P.gp = new Float32Array(GS); P.gm = new Float32Array(GS);
  P.fn = new Float32Array(FX * FY); P.fm = new Float32Array(FX * FY);
  P.yl = rnd() * LAM;
  P.vl = 0;
  P.wob = 0;                                // a small random wander of the lattice speed
  P.ph = [rnd() * TAU, rnd() * TAU, rnd() * TAU, rnd() * TAU, rnd() * TAU];
  P.nextPulse = 3 + 6 * rnd();
  P.pulseY = 0; P.pulseH = 10; P.pulseAge = 9;
  P.br = 1;
  P.env = new Float32Array(EX * EY);
  for (let k = 0; k < EX * EY; k++) P.env[k] = 0.25 * (rnd() + rnd() + rnd() - 1.5) * 2;
  P.ea = new Float32Array(NA).fill(1);
  P.buf = new Float32Array(NPX * 3);
  P.rowp = new Float32Array(H); P.rowm = new Float32Array(H);
  P.hot = new Float32Array(NA); P.tc = new Float32Array(3);
}

function envAt(P, x, y) {
  const xs = cl(x / (W - 1), 0, 1) * (EX - 1), ix = min(EX - 2, floor(xs)), u = xs - ix;
  const ys = y / (H / EY), iy = floor(ys) % EY, iy1 = (iy + 1) % EY;
  let v = ys - floor(ys);
  v = v * v * (3 - 2 * v);
  const e = P.env;
  return 1 + (e[iy * EX + ix] * (1 - u) + e[iy * EX + ix + 1] * u) * (1 - v) + (e[iy1 * EX + ix] * (1 - u) + e[iy1 * EX + ix + 1] * u) * v;
}

function pumpRing(P, x, y, strength, s) {
  const k = P.rn;
  P.rn = (k + 1) % NR;
  P.rx[k] = x; P.ry[k] = y; P.ra[k] = 0; P.rs[k] = strength; P.rc[k] = s;
}

function step(P, dt, live) {
  const K = P.K, ph = P.ph;
  P.t += dt;
  const t = P.t;
  // the lattice depth breathes by up to 25 percent, on periods that do not divide each other
  const b = 0.5 * sin(TAU * t / 37 + ph[0]) + 0.3 * sin(TAU * t / 59 + ph[1]) + 0.2 * sin(TAU * t / 89 + ph[2]);
  P.br = 1 + 0.25 * b;
  const U = K.U0 * P.br;
  // the lattice slides: the knob, a slow wander of about 3 LED/s and a small random walk
  P.wob += (-P.wob * 0.08 + 0.35 * (rnd() * 2 - 1) * sqrt(30)) * dt;
  P.wob = cl(P.wob, -1.5, 1.5);
  const wander = 2 * sin(TAU * t / 43 + ph[3]) + 1.4 * sin(TAU * t / 67 + ph[4]) + P.wob;
  const target = K.slide + wander;
  P.vl += (target - P.vl) * (1 - exp(-dt * 2));

  const h = dt / NSUB;
  const dx = exp(-DAMPX * h);
  const F = U * KL;
  // the envelope drifts as a slow random walk with a 25 s memory
  const env = P.env, ea = P.ea;
  for (let k = 0; k < EX * EY; k++)
    env[k] = cl(env[k] * (1 - dt / 25) + 0.25 * sqrt(2 * dt / 25) * (rnd() + rnd() + rnd() - 1.5) * 2, -0.5, 0.5);
  for (let i = 0; i < NA; i++) ea[i] = envAt(P, P.ax[i], P.ay[i]);
  const ax = P.ax, ay = P.ay, vx = P.vx, vy = P.vy, st = P.st;
  const kap = min(K.kappa, 1.25 * sqrt(U));
  // photon scattering goes on in the valleys too: a momentum diffusion that grows with the recoil, the same at every depth
  const sdv = sqrt(6 * K.diff * h);
  const vl = P.vl;
  for (let n = 0; n < NSUB; n++) {
    P.yl += P.vl * h;
    if (P.yl > H) P.yl -= H; else if (P.yl < 0) P.yl += H;
    const yl = P.yl;
    for (let i = 0; i < NA; i++) {
      const s = st[i];
      let y = ay[i], x = ax[i];
      let u = vy[i] + s * F * ea[i] * sin(KL * (y - yl)) * h + sdv * (rnd() * 2 - 1);
      // a weak molasses: a Doppler-shaped friction on slow atoms and a broad one on very fast atoms,
      // so the layers settle a little below the Sisyphus temperature and a hot cloud cannot boil off
      const r = u - vl, r2 = r * r;
      u -= r * h * (0.35 / (1 + r2 / VC2) + 0.2 * r2 / (r2 + VF2));
      if (u > VMAX) u = VMAX; else if (u < -VMAX) u = -VMAX;
      let v = vx[i] * dx + sdv * (rnd() * 2 - 1);
      x += v * h; y += u * h;
      if (x < 2) { x = 4 - x; v = abs(v); } else if (x > W - 2) { x = 2 * (W - 2) - x; v = -abs(v); }
      if (y >= H) y -= H; else if (y < 0) y += H;
      const c = cos(KL * (y - yl));
      if (rnd() < G0 * 0.5 * (1 + s * c) * h) {
        // pumped: the potential jumps from s U0 c to -s U0 c, the recoil kick is random
        st[i] = -s;
        const a = rnd() * TAU;
        u += kap * sin(a); v += kap * cos(a);
        if (live) {
          const drop = s * c;   // 1 on the hill top: 2 U0 taken away
          if (drop > 0.45) pumpRing(P, x, y, drop, -s);
        }
      }
      ax[i] = x; ay[i] = y; vx[i] = v; vy[i] = u;
    }
  }

  // a floor of heating so the cloud never freezes into a still crystal
  let ek = 0;
  for (let i = 0; i < NA; i++) { const r = vy[i] - P.vl; ek += r * r; }
  ek = 0.5 * ek / NA / U;
  if (ek < 0.18) {
    const kick = sqrt(U) * 0.15;
    for (let j = 0; j < 3; j++) { const i = floor(rnd() * NA); vy[i] += kick * (rnd() * 2 - 1); vx[i] += kick * (rnd() * 2 - 1); }
  }
  P.ek = ek;

  // heating pulses: a random band of atoms is shaken hot and cools again
  if (t > P.nextPulse) {
    P.nextPulse = t + 7 + 13 * rnd();
    P.pulseY = rnd() * H;
    // most pulses shake one band of the cloud, about one in five shakes most of the panel
    P.pulseH = rnd() < 0.2 ? 34 + 20 * rnd() : 9 + 10 * rnd();
    P.pulseAge = 0;
    const kv = (40 + 30 * rnd()) * S;
    const sg = rnd() < 0.5 ? 1 : -1;
    for (let i = 0; i < NA; i++) {
      let d = ay[i] - P.pulseY;
      if (d > H / 2) d -= H; else if (d < -H / 2) d += H;
      const w = exp(-(d * d) / (2 * P.pulseH * P.pulseH));
      if (w < 0.05) continue;
      vy[i] += w * kv * (sg * 0.6 + (rnd() * 2 - 1));
      vx[i] += w * kv * 0.5 * (rnd() * 2 - 1);
    }
  }
  P.pulseAge += dt;

  // trails
  P.th = (P.th + 1) % TR;
  const o = P.th;
  for (let i = 0; i < NA; i++) { P.tx[i * TR + o] = ax[i]; P.ty[i * TR + o] = ay[i]; }
  for (let k = 0; k < NR; k++) P.ra[k] += dt;

  // fluorescence: each atom keeps lighting the grid of its state colour, which fades in about a second
  const gp = P.gp, gm = P.gm;
  const dec = exp(-dt / 0.9);
  for (let k = 0; k < GS; k++) { gp[k] *= dec; gm[k] *= dec; }
  for (let i = 0; i < NA; i++) {
    const g = st[i] > 0 ? gp : gm;
    const fx = ax[i] / 8, fy = ay[i] / 2;
    const ix = min(GX - 2, floor(fx)), iy = floor(fy) % GY;
    const ux = fx - ix, uy = fy - floor(fy);
    const iy1 = (iy + 1) % GY;
    const w = dt;
    g[iy * GX + ix] += w * (1 - ux) * (1 - uy);
    g[iy * GX + ix + 1] += w * ux * (1 - uy);
    g[iy1 * GX + ix] += w * (1 - ux) * uy;
    g[iy1 * GX + ix + 1] += w * ux * uy;
  }
}

export function update(dt, input, P) {
  if (!P.ax) setup(P);
  const kv = (input && input.knobValues) || [0, 2, 0.2, 0.06];
  P.K = knobSet(kv);
  if (abs(P.K.h - P.hc) > 1e-4) palette(P, P.K.h);
  if (!P.ready) {
    P.ready = true;
    // thirty seconds of model time, so the first frame is a cooled cloud with stragglers
    for (let i = 0; i < 900; i++) step(P, 1 / 30, i > 880);
  }
  step(P, cl(dt, 0, 0.1), true);
}

// ---- drawing ------------------------------------------------------------------------
function blend(buf, p, r, g, b, a) {
  buf[p] += (r - buf[p]) * a;
  buf[p + 1] += (g - buf[p + 1]) * a;
  buf[p + 2] += (b - buf[p + 2]) * a;
}

function capsule(buf, x0, y0, x1, y1, rad, col, a0) {
  const lx = x1 - x0, ly = y1 - y0, l2 = lx * lx + ly * ly;
  const xa = max(0, floor(min(x0, x1) - rad)), xb = min(W - 1, floor(max(x0, x1) + rad));
  const ya = floor(min(y0, y1) - rad), yb = floor(max(y0, y1) + rad);
  for (let yy = ya; yy <= yb; yy++) {
    const yw = yy < 0 ? yy + H : yy >= H ? yy - H : yy;
    for (let xx = xa; xx <= xb; xx++) {
      const px = xx + 0.5 - x0, py = yy + 0.5 - y0;
      let q = l2 > 0 ? (px * lx + py * ly) / l2 : 0;
      q = q < 0 ? 0 : q > 1 ? 1 : q;
      const ex = px - q * lx, ey = py - q * ly;
      const d = sqrt(ex * ex + ey * ey);
      const a = cl(rad + 0.5 - d, 0, 1) * a0 * (1 - 0.35 * q);
      if (a > 0.01) blend(buf, (yw * W + xx) * 3, col[0], col[1], col[2], a);
    }
  }
}

export function draw(display, P) {
  if (!P.ready) update(0, { knobValues: [0, 2, 0.2, 0.06] }, P);
  const K = P.K, buf = P.buf, cp = P.cp, cm = P.cm, cw = P.cw, t = P.t;
  const yl = P.yl;
  // bands: cyan where the plus state has its valley, magenta where the minus state has its
  const amp = (0.16 + 0.035 * K.depth) * (0.85 + 0.15 * P.br);
  const rowp = P.rowp, rowm = P.rowm;
  for (let y = 0; y < H; y++) {
    const c = cos(KL * (y + 0.5 - yl));
    let wp = 0.5 * (1 - c), wm = 0.5 * (1 + c);
    wp *= wp * (1.6 - 0.6 * wp); wm *= wm * (1.6 - 0.6 * wm);
    rowp[y] = amp * wp; rowm[y] = amp * wm;
  }
  // a broad soft shading field and a slower tint field that drift over the bands
  const fn = P.fn, fm = P.fm, tp = P.tp, tm = P.tm;
  for (let j = 0; j < FY; j++)
    for (let i = 0; i < FX; i++) {
      let f = 0, g = 0;
      for (let k = 0; k < 6; k++) { const w = WV[k]; f += sin(w[0] * i * 4 + w[1] * j * 4 + w[2] * t + w[3]); }
      for (let k = 6; k < 10; k++) { const w = WV[k]; g += sin(w[0] * i * 4 + w[1] * j * 4 + w[2] * t + w[3]); }
      fn[j * FX + i] = cl((0.78 + 0.16 * f) * envAt(P, i * 4, j * 4), 0.35, 1.3);
      fm[j * FX + i] = cl(0.5 + 0.22 * g, 0, 1) * (NT - 1);
    }
  // the pale glow of a heating pulse
  const pa = P.pulseAge < 1.2 ? exp(-P.pulseAge * 3.2) * min(1, P.pulseAge * 12) : 0;
  const gp = P.gp, gm = P.gm;
  const gk = 0.62;
  for (let y = 0; y < H; y++) {
    const o = y * 3;
    const bp = rowp[y], bm = rowm[y];
    const fy = (y + 0.5) / 4, j = min(FY - 2, floor(fy)), uy = fy - j;
    const gyf = (y + 0.5) / 2 - 0.0, gy0 = floor(gyf) % GY, vy = gyf - floor(gyf), gy1 = (gy0 + 1) % GY;
    let pw = 0;
    if (pa > 0.004) {
      let d = y + 0.5 - P.pulseY;
      if (d > H / 2) d -= H; else if (d < -H / 2) d += H;
      pw = pa * exp(-(d * d) / (2 * P.pulseH * P.pulseH)) * (P.pulseH > 25 ? 0.3 : 0.5);
    }
    for (let x = 0; x < W; x++) {
      const fx = (x + 0.5) / 4, i = min(FX - 2, floor(fx)), ux = fx - i;
      const q = j * FX + i;
      const f = (fn[q] * (1 - ux) + fn[q + 1] * ux) * (1 - uy) + (fn[q + FX] * (1 - ux) + fn[q + FX + 1] * ux) * uy;
      const ti = (((fm[q] * (1 - ux) + fm[q + 1] * ux) * (1 - uy) + (fm[q + FX] * (1 - ux) + fm[q + FX + 1] * ux) * uy + 0.5) | 0) * 3;
      const fp = bp * f, fq = bm * f;
      const gxf = (x + 0.5) / 8, gi = min(GX - 2, floor(gxf)), gu = gxf - gi;
      const a0 = gy0 * GX + gi, a1 = gy1 * GX + gi;
      const lp = ((gp[a0] * (1 - gu) + gp[a0 + 1] * gu) * (1 - vy) + (gp[a1] * (1 - gu) + gp[a1 + 1] * gu) * vy) * gk;
      const lm = ((gm[a0] * (1 - gu) + gm[a0 + 1] * gu) * (1 - vy) + (gm[a1] * (1 - gu) + gm[a1 + 1] * gu) * vy) * gk;
      const ep = lp < 0.4 ? lp : 0.4, em = lm < 0.4 ? lm : 0.4;
      const p = (y * W + x) * 3;
      buf[p] = fp * tp[ti] + fq * tm[ti] + ep * cp[0] + em * cm[0];
      buf[p + 1] = fp * tp[ti + 1] + fq * tm[ti + 1] + ep * cp[1] + em * cm[1];
      buf[p + 2] = fp * tp[ti + 2] + fq * tm[ti + 2] + ep * cp[2] + em * cm[2];
      if (pw > 0) {
        const sh = pw * (0.7 + 0.3 * sin(x * 0.19 + y * 0.07 + t * 3));
        buf[p] += (cw[0] - buf[p]) * sh; buf[p + 1] += (cw[1] - buf[p + 1]) * sh; buf[p + 2] += (cw[2] - buf[p + 2]) * sh;
      }
    }
  }

  // trails: capsules back through the last frames, fading
  const ax = P.ax, ay = P.ay, st = P.st, tx = P.tx, ty = P.ty, vx = P.vx, vy = P.vy;
  // hot atoms run paler: 0 for an atom swinging in its well, 1 for one flying across the hills
  const hot = P.hot, tc = P.tc;
  for (let i = 0; i < NA; i++) {
    const sp = abs(vy[i] - P.vl) + 0.5 * abs(vx[i]);
    hot[i] = cl((sp - 30 * S) / (50 * S), 0, 1);
  }
  for (let i = 0; i < NA; i++) {
    const c0 = st[i] > 0 ? cp : cm, hw = 0.45 * hot[i];
    tc[0] = c0[0] + (255 - c0[0]) * hw; tc[1] = c0[1] + (255 - c0[1]) * hw; tc[2] = c0[2] + (255 - c0[2]) * hw;
    const col = tc;
    let px = ax[i], py = ay[i];
    for (let k = 1; k < TR; k++) {
      const o = i * TR + ((P.th - k + TR) % TR);
      const qx = tx[o], qy = ty[o];
      const dy = qy - py;
      if (abs(dy) > 24) break;
      if (abs(qx - px) + abs(dy) > 0.6) capsule(buf, px, py, qx, qy, 1.05, col, 0.85 * (1 - (k - 1) / (TR - 1)));
      px = qx; py = qy;
    }
  }
  // pump rings, in the colour of the state the atom has just been pumped into
  for (let k = 0; k < NR; k++) {
    const age = P.ra[k];
    if (age >= RING_LIFE) continue;
    const u = age / RING_LIFE;
    const rad = 2.6 + 4.4 * u, a0 = P.rs[k] * (1 - u) * (1.15 - u);
    const col = P.rc[k] > 0 ? cp : cm;
    const x0 = P.rx[k], y0 = P.ry[k];
    const e = rad + 1.6;
    for (let yy = floor(y0 - e); yy <= floor(y0 + e); yy++) {
      const yw = yy < 0 ? yy + H : yy >= H ? yy - H : yy;
      for (let xx = max(0, floor(x0 - e)); xx <= min(W - 1, floor(x0 + e)); xx++) {
        const ddx = xx + 0.5 - x0, ddy = yy + 0.5 - y0;
        const d = abs(sqrt(ddx * ddx + ddy * ddy) - rad);
        const a = cl(1.6 - d, 0, 1) * a0;
        if (a > 0.01) blend(buf, (yw * W + xx) * 3, col[0], col[1], col[2], a);
      }
    }
  }
  // beads: state colour, white-hot centre, soft edge
  for (let i = 0; i < NA; i++) {
    const col = st[i] > 0 ? cp : cm, hh = 0.4 * hot[i];
    const x0 = ax[i], y0 = ay[i];
    for (let yy = floor(y0 - 3); yy <= floor(y0 + 3); yy++) {
      const yw = yy < 0 ? yy + H : yy >= H ? yy - H : yy;
      for (let xx = max(0, floor(x0 - 3)); xx <= min(W - 1, floor(x0 + 3)); xx++) {
        const ddx = xx + 0.5 - x0, ddy = yy + 0.5 - y0;
        const d = sqrt(ddx * ddx + ddy * ddy);
        if (d > 3) continue;
        // a dark rim first, so beads packed in a row stay apart, then the bead over it
        const p = (yw * W + xx) * 3, k = 1 - 0.5 * cl(3 - d, 0, 1);
        buf[p] *= k; buf[p + 1] *= k; buf[p + 2] *= k;
        const a = cl(2.2 - d, 0, 1);
        if (a <= 0.01) continue;
        const wh = cl(1.5 - d, 0, 1) * 0.7 + hh;
        blend(buf, p, col[0] + (255 - col[0]) * wh, col[1] + (255 - col[1]) * wh, col[2] + (255 - col[2]) * wh, a);
      }
    }
  }

  for (let i = 0; i < NPX; i++) {
    const p = i * 3;
    display.setPixel(i % W, (i / W) | 0, cl(buf[p], 0, 255) | 0, cl(buf[p + 1], 0, 255) | 0, cl(buf[p + 2], 0, 255) | 0);
  }
}
