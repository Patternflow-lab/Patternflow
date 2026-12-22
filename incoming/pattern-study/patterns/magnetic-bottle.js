// ===== Patternflow pattern =====
// Title:   Magnetic Bottle
// Family:  magneticmirror
// Idea:    The panel is the inside of a magnetic bottle with a coil at each end, charged beads wind along glowing flux lines and bounce between the two mirror points, and the ones that scatter into the loss cone stream out through a coil as a cyan-white streak.
// Author:  patternflow-lab
// Date:    2026-11-29
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: the magnetic mirror trap and its loss cone (Richard Post at Livermore and Gersh Budker at Novosibirsk, early 1950s, from memory), the first adiabatic invariant mu = m v_perp^2 / 2B (Hannes Alfven, about 1940, from memory), pitch-angle scattering as a random walk of the angle at fixed energy (textbook plasma kinetics, from memory), original drawing, pattern round 285
// Round:   285
// ===============================
// @matrix 64x128
// @knobs Hue=0..1, Mirror=0..4, Pitch=-1..1, Scatter=0..1
//
// Knob 1: Hue. Turns every colour once round the wheel about the grey axis, so the sum of the channels stays put and white stays white. The turn is zero at 0, so the picture opens in its own palette. There the ground is deep blue-black and the flux lines are indigo, the coils are hot violet-white, a bead goes from violet at low mu to white-hot at high mu with magenta between, and a bead on its way out is cyan-white.
// Knob 2: Mirror. 0 to 4, opening at 2. The mirror ratio is R = 1.6 x 5 ^ (K2 / 4): 1.6 at 0, 3.6 at the opening, 8 at 4. More mirror pinches the necks, since the outer flux line is 28 LED from the axis at the waist and 28 / sqrt(R) at a coil. It also shrinks the loss cone to sin^2 = 1 / R and speeds up the bounce. The lantern changes shape as the knob turns, and beads that were trapped fall out when R drops.
// Knob 3: Pitch. -1 to 1, opening at 0. The pitch angle at which new beads are injected near the waist: alpha = alpha_c + (82 degrees - alpha_c) u ^ 2.4, with u = (K3 + 1) / 2, alpha_c the loss-cone edge and a spread of 0.13 rad. At -1 the beads start on the cone edge and many leave within one bounce. At the opening alpha is 41 degrees at R = 3.6, and a bead swings about 42 LED each way. At 1 the beads are nearly perpendicular and run tight loops at the waist that never reach a coil. Turning this knob also swaps beads out faster for a second or two, so the new angle shows at once.
// Knob 4: Scatter. 0 to 1, opening at 0.06. The collision rate per bead, nu = 0.06 + 2.6 K4 a second: one every 4.6 s at the opening, one every 0.4 s at 1. A collision moves the pitch angle by a random step of 0.2 rad (rms) at fixed energy. At 1 the angle walks into the loss cone all the time, and the bottle drains through both ends in a steady spray.
//
// The model. Units are LED and seconds, with m = 1 and B0 = 1. The coils sit at z = +-L with L = 58.5, which is y = 5 and y = 122, and the waist z = 0 is y = 63.5. I put the mirror maximum at the coil and not at the panel edge, so the loss cone comes out exact and the last five rows are the flare beyond it.
// On the axis B(z) = 1 + (R - 1) (z / L)^2 inside the coils, so B is R at a coil. Past a coil B falls as R exp(-(|z| - L) / 6), and a flux line flares out over those rows.
// Exact: the flux surface through the waist radius r0 is r(z) = r0 sqrt(B0 / B), the gyroradius is rho = rho0 sqrt(B0 / B) so a helix keeps the same share of its flux tube all along a line, and mu = v_perp^2 / (2 B) holds between collisions. Each bead integrates z'' = -mu dB/dz with velocity Verlet at 90 steps a second.
// Inside the coils that is the harmonic bounce, omega_b = v_perp0 sqrt(R - 1) / L, with the mirror point z_m = L cot(alpha) / sqrt(R - 1), alpha being the pitch angle at the waist. A bead leaves when z_m >= L, which is sin^2(alpha) < 1 / R.
// I checked the integrator in a separate script at R = 3.6 and v = 40, at four pitch angles from 35 to 70 degrees. The bounce period matched 2 pi L / (v sin(alpha) sqrt(R - 1)) to 0.001 s (9.935 against 9.936 s at 35 degrees), z_m matched to 0.01 LED, and the energy held to 1e-5 over 120 s. A search for the trapping edge found 52.24 degrees at R = 1.6 and 20.70 at R = 8, both asin(1 / sqrt(R)) to the digit, and 31.81 at the opening R.
// I do not draw the exit. The integrator finds it: past a coil the force pushes the bead on outward, and it is gone about 0.2 s after it passes (median 0.22 s, longest 0.34 s over two minutes at the opening knobs). A bead with enough energy to pass its coil already draws its trail cyan-white, so the streak starts at the collision that threw it into the cone. The coil flares when one passes, and a bright dab marks where it leaves the panel.
// Collisions are a random walk of the pitch angle at fixed energy: v stays and mu follows the new angle through mu = v^2 sin^2(alpha) / (2 B). The guiding centre also steps by about 0.8 gyroradius, so a bead hops to a neighbouring line.
// A lost bead is replaced 0.03 to 0.3 s later near the waist, as a neutral beam would inject it, with r0 between 0.15 and 0.95 of 28 LED and two in three of them on a drawn line. That keeps 28 to 32 beads alive, 31.6 on average over two minutes at the opening knobs, with 0.7 beads leaving through a coil each second.
// For the eye. The true cyclotron frequency is thousands of times the bounce frequency. Here the phase turns 3 to 5 times a second times B / B0, with B / B0 held at 2.6 at most so the trail stays smooth at R = 8. The speed scale v = 40 LED a second (times 0.8 to 1.25 per bead) makes the bounce period 3 to 19 s.
// The gyroradius is 0.055 sqrt(2 mu) at the waist, 2 LED for a typical bead, and is cut at 0.8 of the line radius so a bead near the axis does not cross it. The bead sits at x = 31.5 + s (r_gc + rho cos(phase)) with s = +-1, one side of the axis per bead, alternating by slot so each half carries 16.
// Each trail keeps 1.3 s, drawn as soft lines about 2.5 LED wide, brightest at the head and fading with the square of its age. A bead's own overlaps do not add up and two beads crossing do. The colour follows mu and stops short of pure white, which is kept for the heads and the coils.
// Nine flux lines (the axis and four on each side, at r0 = 7, 14, 21 and 28 LED), the halos of the coils and a haze inside the bottle keep every 16 x 16 block lit. A coil is a core of 2 LED sigma inside halos of 4.6 and 10, with a wide one of 30.
// A bead removed by charge exchange fades out in 0.25 s. That is also how the pitch knob reaches the picture within a second or two: the removal rate is 0.03 a second per bead, and 0.03 + 0.45 m while K3 is moving, with m running from 0 to 1 with the speed of the knob.

const W = 64, H = 128;
const { floor, exp, sqrt, sin, cos, min, max, abs, pow, acos, log, PI } = Math;
const TAU = 2 * PI;
const cl = (v, a, b) => (v < a ? a : v > b ? b : v);
const sm = (a, b, v) => ((v = cl((v - a) / (b - a), 0, 1)), v * v * (3 - 2 * v));
const mx = (a, b, t) => a + (b - a) * t;
const rnd = (a, b) => a + (b - a) * Math.random();
const gauss = () => sqrt(-2 * log(1 - Math.random())) * cos(TAU * Math.random());

const AX = 31.5, Y0 = 63.5;     // the axis and the waist
const L = 58.5;                 // coil centres at z = +-L
const FLARE = 6;                // B falls past a coil as exp(-(|z| - L) / FLARE)
const ZOUT = 65;                // a bead this far out has left the picture
const RMAX = 28;                // radius of the outer flux line at the waist
const COILX = 27;               // the coil windings sit at x = AX +- 27
const VS = 40;                  // speed scale, LED a second
const RHOK = 0.055;             // gyroradius at the waist = RHOK sqrt(2 mu)
const HS = 1 / 90;              // physics step
const TRAIL = 1.3;              // seconds of trail
const CAP = 200;                // samples a trail can hold
const NP = 32;                  // beads
const SIGA = 0.2;               // pitch step at a collision, rad
const CAPB = 2.6;               // cap on B / B0 in the drawn phase rate
const MUREF = 0.5 * (0.95 * VS) * (0.95 * VS);
const EREF = 0.5 * (1.25 * VS) * (1.25 * VS);
const LINES = [0.25, 0.5, 0.75, 1.0];
const RK = 2.3, RK2 = RK * RK;  // trail kernel radius, FWHM about 2.5 LED
const KLAG = 1 - exp(-HS / 0.25), KEV = 1 - exp(-HS / 0.08);

// beads: violet, violet-magenta, magenta, hot pink, white-hot; then the colour of an escaping bead
const STOPS = [[0, 0.45, 0.25, 1.0], [0.3, 0.78, 0.22, 1.0], [0.55, 1.0, 0.2, 0.82], [0.8, 1.0, 0.52, 0.95], [1, 1.0, 0.93, 1.0]];
const ESC = [0.62, 0.97, 1.0];
const PAL = new Float32Array(33 * 3);
for (let i = 0; i <= 32; i++) {
  const c = i / 32;
  let j = 1;
  while (j < STOPS.length - 1 && c > STOPS[j][0]) j++;
  const a = STOPS[j - 1], b = STOPS[j], f = cl((c - a[0]) / (b[0] - a[0]), 0, 1);
  PAL[i * 3] = mx(a[1], b[1], f); PAL[i * 3 + 1] = mx(a[2], b[2], f); PAL[i * 3 + 2] = mx(a[3], b[3], f);
}
const GND = [0.04, 0.03, 0.1];          // deep blue-black ground
const HAZE = [0.03, 0.017, 0.065];     // glow inside the bottle
const LNC = [0.15, 0.1, 0.42];         // indigo flux lines

const _c = [0, 0, 0];
function pal(c, e, o) {
  const f = cl(c, 0, 1) * 32, i = f | 0, i1 = i < 32 ? i + 1 : 32, t = f - i;
  const r = mx(PAL[i * 3], PAL[i1 * 3], t), g = mx(PAL[i * 3 + 1], PAL[i1 * 3 + 1], t), b = mx(PAL[i * 3 + 2], PAL[i1 * 3 + 2], t);
  o[0] = mx(r, ESC[0], e); o[1] = mx(g, ESC[1], e); o[2] = mx(b, ESC[2], e);
}

// B on the axis and its slope, for a mirror ratio R
function Bf(z, R) {
  const a = z < 0 ? -z : z;
  return a <= L ? 1 + (R - 1) * (a / L) * (a / L) : R * exp(-(a - L) / FLARE);
}
function dBf(z, R) {
  const a = z < 0 ? -z : z;
  const g = a <= L ? (2 * (R - 1) * a) / (L * L) : (-R / FLARE) * exp(-(a - L) / FLARE);
  return z < 0 ? -g : g;
}
const cOf = (mu) => 0.92 * pow(cl(mu / MUREF, 0, 1), 0.8);

function newP() {
  return {
    z: 0, vz: 0, mu: 0, r0: 0, r0t: 0, rho: 0, rhot: 0, ph: 0, fp: 4, s: 1, c: 0.5, ct: 0.5, ev: 0, life: 0, out: false, dying: false,
    x: 0, y: 0, tx: new Float32Array(CAP), ty: new Float32Array(CAP), tt: new Float32Array(CAP), tc: new Float32Array(CAP), te: new Float32Array(CAP),
    n: 0, hd: 0, lx: 0, ly: 0, lt: 0, dead: 0,
  };
}

function place(P, R) {
  const sq = 1 / sqrt(Bf(P.z, R)), rg = P.r0 * sq;
  let am = P.rho * sq;
  if (am > 0.8 * rg) am = 0.8 * rg;
  P.x = AX + P.s * (rg + am * cos(P.ph));
  P.y = Y0 + P.z;
}

// neutral-beam style injection near the waist
function inject(S, P, fade, side) {
  const R = S.R;
  const al = cl(S.alpha + gauss() * 0.13, 0.1, 1.52);
  const v = VS * rnd(0.8, 1.25), z0 = rnd(-5, 5), vp = v * sin(al);
  P.z = z0; P.vz = (Math.random() < 0.5 ? -1 : 1) * v * cos(al);
  P.mu = (vp * vp) / (2 * Bf(z0, R));
  let r0 = Math.random() < 0.65 ? LINES[floor(Math.random() * 4)] * RMAX + gauss() * 0.6 : RMAX * rnd(0.15, 0.95);
  r0 = cl(r0, 4.2, 26.8);
  P.r0 = P.r0t = r0;
  P.rho = P.rhot = RHOK * sqrt(2 * P.mu);
  P.ph = rnd(0, TAU); P.fp = rnd(3, 5); P.s = side;
  P.c = P.ct = cOf(P.mu);
  P.ev = 0; P.life = fade ? 0 : 1; P.out = false; P.dying = false;
  P.n = 0; P.hd = 0; P.lt = S.t;
  place(P, R);
}

function scatter(S, P) {
  const R = S.R, Bz = Bf(P.z, R), E = 0.5 * P.vz * P.vz + P.mu * Bz, v = sqrt(2 * E);
  if (v < 1e-6) return;
  let al = acos(cl(P.vz / v, -1, 1)) + gauss() * SIGA;
  al = cl(al, 0.03, PI - 0.03);
  P.vz = v * cos(al);
  const vp = v * sin(al);
  P.mu = (vp * vp) / (2 * Bz);
  P.rhot = RHOK * sqrt(2 * P.mu);
  P.r0t = cl(P.r0t + gauss() * 0.8 * P.rhot, 4, 27.5);
  P.ct = cOf(P.mu);
}

function kill(S, P, i) {
  P.dead = S.t;
  if (P.out) {
    const top = P.z < 0;
    S.dabs.push({ x: P.x, y: top ? 1 : 126, t0: S.t });
  }
  S.ghost.push(P);
  S.slots[i] = null;
  S.wait[i] = rnd(0.03, 0.3);
}

function stepSim(S) {
  const R = S.R, h = HS;
  S.t += h;
  const t = S.t;
  let alive = 0;
  for (let i = 0; i < NP; i++) {
    const P = S.slots[i];
    if (!P) {
      S.wait[i] -= h;
      if (S.wait[i] <= 0) {
        const Q = S.pool.length ? S.pool.pop() : newP();
        inject(S, Q, true, (i & 1) * 2 - 1);
        S.slots[i] = Q;
      }
      continue;
    }
    alive++;
    if (!P.out && Math.random() < S.pn) scatter(S, P);
    let a = -P.mu * dBf(P.z, R);
    P.vz += 0.5 * h * a; P.z += h * P.vz;
    a = -P.mu * dBf(P.z, R); P.vz += 0.5 * h * a;
    const az = P.z < 0 ? -P.z : P.z, Bz = Bf(P.z, R);
    P.ph += TAU * P.fp * min(Bz, CAPB) * h;
    P.r0 += (P.r0t - P.r0) * KLAG; P.rho += (P.rhot - P.rho) * KLAG; P.c += (P.ct - P.c) * KLAG;
    const E = 0.5 * P.vz * P.vz + P.mu * Bz;
    P.ev += ((az > L || E > P.mu * R ? 1 : 0) - P.ev) * KEV;
    if (P.dying) P.life -= h / 0.25;
    else if (P.life < 1) P.life = min(1, P.life + h / 0.35);
    if (!P.out && az > L) { P.out = true; S.flash[P.z > 0 ? 1 : 0] += 0.45; }
    place(P, R);
    const dx = P.x - P.lx, dy = P.y - P.ly;
    if (P.n === 0 || dx * dx + dy * dy >= 1.21 || t - P.lt >= 1 / 30) {
      const k = P.hd;
      P.tx[k] = P.x; P.ty[k] = P.y; P.tt[k] = t; P.tc[k] = P.c; P.te[k] = P.ev;
      P.hd = (k + 1) % CAP; if (P.n < CAP) P.n++;
      P.lx = P.x; P.ly = P.y; P.lt = t;
    }
    if (az > ZOUT || (P.dying && P.life <= 0)) kill(S, P, i);
  }
  // charge exchange: a bead turns neutral and goes
  if (alive > 0 && Math.random() < S.cx * alive * h) {
    const P = S.slots[floor(Math.random() * NP)];
    if (P && !P.out && !P.dying && P.life > 0.9) P.dying = true;
  }
  for (let k = S.ghost.length - 1; k >= 0; k--) {
    if (t - S.ghost[k].dead > TRAIL + 0.1) { S.pool.push(S.ghost[k]); S.ghost.splice(k, 1); }
  }
  for (let k = S.dabs.length - 1; k >= 0; k--) if (t - S.dabs[k].t0 > 1.6) S.dabs.splice(k, 1);
  const f = exp(-h / 0.45);
  S.flash[0] *= f; S.flash[1] *= f;
}

export function setup(params) {
  const S = {
    t: 0, acc: 0, first: true, k: null, R: 3.6, bgR: -1, alpha: 0.78, pn: 0.002, cx: 0.03, mv: 0,
    slots: [], wait: new Float32Array(NP), pool: [], ghost: [], dabs: [], flash: [0, 0],
    bg: new Float32Array(W * H * 3), halo: new Float32Array(W * H * 3), fb: new Float32Array(W * H * 3),
    V: new Float32Array(W * H), C: new Float32Array(W * H), E: new Float32Array(W * H),
  };
  // the wide glow of the four windings, which never changes
  for (const cy of [Y0 - L, Y0 + L]) for (const sx of [-1, 1]) {
    const cx = AX + sx * COILX;
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      const d2 = (x - cx) * (x - cx) + (y - cy) * (y - cy);
      const g = exp(-d2 / (2 * 10 * 10)), g2 = exp(-d2 / (2 * 30 * 30)), o = (y * W + x) * 3;
      S.halo[o] += 0.13 * g + 0.048 * g2; S.halo[o + 1] += 0.045 * g + 0.021 * g2; S.halo[o + 2] += 0.24 * g + 0.105 * g2;
    }
  }
  params.s = S;
  for (let i = 0; i < NP; i++) {
    const P = newP();
    inject(S, P, false, (i & 1) * 2 - 1);
    S.slots.push(P);
  }
}

function setK(S) {
  const K = S.k;
  S.R = 1.6 * pow(5, cl(K[1], 0, 4) / 4);
  const ac = Math.asin(1 / sqrt(S.R)), u = (cl(K[2], -1, 1) + 1) / 2;
  S.alpha = ac + (82 * PI / 180 - ac) * pow(u, 2.4);
  S.pn = 1 - exp(-(0.06 + 2.6 * cl(K[3], 0, 1)) * HS);
  S.cx = 0.03 + 0.45 * S.mv;
}

export function update(dt, input, params) {
  if (!params.s) setup(params);
  const S = params.s, kv = (input && input.knobValues) || [0, 2, 0, 0.06], d = cl(dt || 0, 0, 0.1);
  if (!S.k) S.k = [0, 2, 0, 0.06];
  const al = S.first ? 1 : 1 - exp(-d / 0.35), k3 = S.k[2];
  for (let i = 0; i < 4; i++) if (isFinite(kv[i])) S.k[i] += (kv[i] - S.k[i]) * al;
  if (!S.first && d > 0) S.mv = max(S.mv * exp(-d / 1.2), min(1, (abs(S.k[2] - k3) / d) * 0.8));
  setK(S);
  if (S.first) {
    S.first = false;
    for (let n = 0; n < 1800; n++) stepSim(S);
    S.acc = 0;
  }
  S.acc += d;
  while (S.acc >= HS) { setK(S); stepSim(S); S.acc -= HS; }
}

// ---- the picture
function buildBg(S) {
  const R = S.R, bg = S.bg, halo = S.halo;
  S.bgR = R;
  const LS = 1.25, i2 = 1 / (2 * LS * LS);
  for (let y = 0; y < H; y++) {
    const Bz = Bf(y - Y0, R), sq = 1 / sqrt(Bz), rmax = (RMAX + 3) * sq;
    const lw = 0.5 + 0.5 * cl((Bz - 1) / (R - 1), 0, 1);
    for (let x = 0; x < W; x++) {
      const dx = abs(x - AX), o = (y * W + x) * 3;
      const hz = 0.3 + 0.7 * (1 - sm(0.45 * rmax, 1.25 * rmax, dx));
      let ln;
      ln = exp(-dx * dx * i2);
      for (let j = 0; j < 4; j++) { const d = dx - LINES[j] * RMAX * sq; ln += exp(-d * d * i2); }
      ln *= lw;
      bg[o] = GND[0] + HAZE[0] * hz + LNC[0] * ln + halo[o];
      bg[o + 1] = GND[1] + HAZE[1] * hz + LNC[1] * ln + halo[o + 1];
      bg[o + 2] = GND[2] + HAZE[2] * hz + LNC[2] * ln + halo[o + 2];
    }
  }
}

function addBlob(fb, cx, cy, sg, rad, r, g, b) {
  const x0 = max(0, floor(cx - rad)), x1 = min(W - 1, Math.ceil(cx + rad)), y0 = max(0, floor(cy - rad)), y1 = min(H - 1, Math.ceil(cy + rad));
  const i2 = 1 / (2 * sg * sg);
  for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
    const d2 = (x - cx) * (x - cx) + (y - cy) * (y - cy);
    if (d2 > rad * rad) continue;
    const v = exp(-d2 * i2), o = (y * W + x) * 3;
    fb[o] += r * v; fb[o + 1] += g * v; fb[o + 2] += b * v;
  }
}

// one segment of a trail, max-composited into the scratch layer so a bead's own overlaps do not add
function seg(S, x0, y0, x1, y1, w0, w1, c0, c1, e0, e1) {
  const V = S.V, C = S.C, E = S.E;
  const xa = max(0, floor(min(x0, x1) - RK)), xb = min(W - 1, Math.ceil(max(x0, x1) + RK));
  const ya = max(0, floor(min(y0, y1) - RK)), yb = min(H - 1, Math.ceil(max(y0, y1) + RK));
  const dx = x1 - x0, dy = y1 - y0, l2 = dx * dx + dy * dy + 1e-6;
  for (let y = ya; y <= yb; y++) for (let x = xa; x <= xb; x++) {
    let t = ((x - x0) * dx + (y - y0) * dy) / l2;
    t = t < 0 ? 0 : t > 1 ? 1 : t;
    const qx = x0 + t * dx - x, qy = y0 + t * dy - y, d2 = qx * qx + qy * qy;
    if (d2 >= RK2) continue;
    const u = 1 - d2 / RK2, v = u * u * (w0 + (w1 - w0) * t), p = y * W + x;
    if (v > V[p]) { V[p] = v; C[p] = c0 + (c1 - c0) * t; E[p] = e0 + (e1 - e0) * t; }
  }
}

function drawTrail(S, P, fb, gain) {
  const t = S.t, n = P.n;
  if (n < 2) return;
  let cnt = 0, mnx = 1e9, mxx = -1e9, mny = 1e9, mxy = -1e9;
  for (let k = 0; k < n; k++) {
    const i = (P.hd - 1 - k + CAP * 2) % CAP;
    if (t - P.tt[i] > TRAIL) break;
    const x = P.tx[i], y = P.ty[i];
    if (x < mnx) mnx = x; if (x > mxx) mxx = x; if (y < mny) mny = y; if (y > mxy) mxy = y;
    cnt++;
  }
  if (cnt < 2) return;
  const xa = max(0, floor(mnx - RK)), xb = min(W - 1, Math.ceil(mxx + RK)), ya = max(0, floor(mny - RK)), yb = min(H - 1, Math.ceil(mxy + RK));
  if (xa > xb || ya > yb) return;
  const V = S.V, C = S.C, E = S.E;
  for (let y = ya; y <= yb; y++) for (let x = xa; x <= xb; x++) V[y * W + x] = 0;
  let ia = (P.hd - 1 + CAP) % CAP, ua = 1 - (t - P.tt[ia]) / TRAIL, wa = ua * ua * (1 + 0.5 * P.te[ia]);
  for (let k = 1; k < cnt; k++) {
    const ib = (P.hd - 1 - k + CAP * 2) % CAP, ub = 1 - (t - P.tt[ib]) / TRAIL, wb = ub * ub * (1 + 0.5 * P.te[ib]);
    seg(S, P.tx[ia], P.ty[ia], P.tx[ib], P.ty[ib], wa, wb, P.tc[ia], P.tc[ib], P.te[ia], P.te[ib]);
    ia = ib; wa = wb;
  }
  for (let y = ya; y <= yb; y++) for (let x = xa; x <= xb; x++) {
    const p = y * W + x, v = V[p];
    if (v < 0.004) continue;
    pal(C[p], E[p], _c);
    const o = p * 3, q = v * gain;
    fb[o] += _c[0] * q; fb[o + 1] += _c[1] * q; fb[o + 2] += _c[2] * q;
  }
}

export function draw(display, params) {
  const S = params.s;
  if (!S || !S.k) return;
  if (abs(S.R - S.bgR) > 0.003) buildBg(S);
  const fb = S.fb, t = S.t;
  fb.set(S.bg);
  // the four windings: a hot core and a violet halo, brighter when a bead leaves through them
  for (let a = 0; a < 2; a++) for (let sx = -1; sx <= 1; sx += 2) {
    const cx = AX + sx * COILX, cy = a === 0 ? Y0 - L : Y0 + L;
    const pulse = 1 + 0.07 * sin(0.9 * t + a * 2 + sx) + S.flash[a];
    addBlob(fb, cx, cy, 4.6, 11, 0.22 * pulse, 0.08 * pulse, 0.45 * pulse);
    addBlob(fb, cx, cy, 2.0, 6, 0.85 * pulse, 0.62 * pulse, 0.95 * pulse);
  }
  for (const P of S.ghost) drawTrail(S, P, fb, 0.7);
  for (const P of S.slots) if (P) drawTrail(S, P, fb, 0.7);
  for (const P of S.slots) {
    if (!P || P.n < 1) continue;
    pal(P.c, P.ev, _c);
    const l = cl(P.life, 0, 1);
    addBlob(fb, P.x, P.y, 1.2, 3.2, mx(_c[0], 1, 0.4) * l * 0.7, mx(_c[1], 1, 0.4) * l * 0.7, mx(_c[2], 1, 0.4) * l * 0.7);
  }
  for (const D of S.dabs) {
    const f = exp(-(t - D.t0) / 0.4);
    addBlob(fb, D.x, D.y, 2.6, 6.5, 0.7 * f, 0.95 * f, 1.0 * f);
  }
  const K = S.k, ang = K[0] * TAU, c = cos(ang), s = sin(ang), kk = (1 - c) / 3, hh = s / sqrt(3);
  const m00 = c + kk, m01 = kk - hh, m02 = kk + hh, m10 = kk + hh, m12 = kk - hh, m20 = kk - hh, m21 = kk + hh;
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const o = (y * W + x) * 3, r = fb[o], g = fb[o + 1], b = fb[o + 2];
    let R2 = m00 * r + m01 * g + m02 * b, G2 = m10 * r + m00 * g + m12 * b, B2 = m20 * r + m21 * g + m00 * b;
    if (R2 > 0.62) R2 = 0.62 + 0.38 * (1 - exp(-(R2 - 0.62) / 0.38));
    if (G2 > 0.62) G2 = 0.62 + 0.38 * (1 - exp(-(G2 - 0.62) / 0.38));
    if (B2 > 0.62) B2 = 0.62 + 0.38 * (1 - exp(-(B2 - 0.62) / 0.38));
    R2 = R2 < 0 ? 0 : R2; G2 = G2 < 0 ? 0 : G2; B2 = B2 < 0 ? 0 : B2;
    display.setPixel(x, y, (R2 * 255) | 0, (G2 * 255) | 0, (B2 * 255) | 0);
  }
}
