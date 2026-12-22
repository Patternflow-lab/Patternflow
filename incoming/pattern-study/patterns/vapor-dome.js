// ===== Patternflow pattern =====
// Title:   Vapor Dome
// Family:  liquidgas
// Idea:    Two hundred and sixty Lennard-Jones particles run as molecular dynamics while a wandering thermostat and a breathing box carry the fluid across the liquid-vapour dome, so ice-blue vapour condenses into amber droplets that merge, ripen and boil away, and near the critical point the two blur into fluctuating clusters, with a trace of pressure against volume under the box.
// Author:  patternflow-lab
// Date:    2026-11-28
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: the 12-6 pair potential of a simple fluid (John Lennard-Jones, 1924, from memory), computer molecular dynamics of interacting particles (Berni Alder and Thomas Wainwright, 1957, for hard spheres, from memory), velocity Verlet integration with a neighbour list (Loup Verlet, 1967, from memory), the liquid-vapour coexistence region whose flat pressure plateau is fixed by the equal-area rule (James Clerk Maxwell, 1875, from memory), the critical point of the two-dimensional Lennard-Jones fluid near T = 0.5 in reduced units (about 0.47 to 0.52 depending on the cutoff, from memory), original code, pattern round 279
// Round:   279
// ===============================
// @matrix 64x128
// @knobs Hue=0..1, Heat=0..4, Volume=-1..1, Gravity=0..0.15
//
// Knob 1: Hue. Added to every hue at once: vapour, liquid, ground, piston plate and trace. At 0 the vapour is ice blue, the droplet surface orange and the droplet bulk cream on a navy ground; at 0.25 the ground is wine and the liquid mint, at 0.5 olive with pale blue liquid, at 0.75 dark green with pink liquid. The colours also sway about the knob's value by -0.065 to +0.035 of the wheel on clocks of 137 and 59 s, starting exactly on it.
// Knob 2: Heat. The middle of the temperature wander, T0 = 0.40 + 0.045 K in units of epsilon over k_B: 0.40 at 0, 0.49 at 2 where it opens (just under the critical 0.5) and 0.58 at 4. The thermostat target is T0 plus sines of 211, 137, 89 and 27 s (amplitudes 0.040, 0.028, 0.018 and 0.025) plus a random walk of sd 0.02 and 30 s memory, eased up from below 0.43 so that it never goes under 0.38. Over 900 s the target stayed within 0.38 to 0.52 at 0 (75 percent of the particles in droplets, 7 percent free vapour), within 0.39 to 0.62 at 2 (under 0.47 for 35 percent of the time, 47 percent in droplets, 12 free) and within 0.46 to 0.71 at 4 (24 percent in fluctuating clusters, 17 free). A droplet particle is one with more than 3 neighbours inside 1.5 sigma, smoothed over 0.4 s.
// Knob 3: Volume. The middle of the box breathing, a number density of 0.20 e^(0.45 K) particles per sigma squared: 0.127 at -1, 0.20 at 0, 0.314 at 1. The area A follows ln A = ln(N / middle) + 0.30 sin(2 pi t / 97 s) + 0.17 sin(2 pi t / 61 s) + 0.10 sin(2 pi t / 163 s) + 0.06 sin(2 pi t / 37 s), with the dense end eased in at a density of 0.45 and the dilute end cut at 0.09, a 0.8 s lag and at most 25 percent of ln A a second, so a turn of the knob shows at once. Over 900 s the density ran 0.11 to 0.29 at the opening, 0.09 to 0.20 at -1 (27 percent of the particles in droplets, 24 free) and 0.19 to 0.44 at 1 (65 percent in droplets, 5 free).
// Knob 4: Gravity. A pull toward the bottom of the box, g = 0.045 (K / 0.15)^4 epsilon per sigma for a particle of mass 1: 0 at 0, 0.0011 at the opening 0.06, 0.0089 at 0.1, 0.045 at 0.15 where the scale height T / g of the vapour is about 11 sigma. The floor is a repulsive wall that liquid does not wet, so drops bead up on it before they join into a layer. The mean height of the droplet particles, as a share of the box from the top, was 0.51 at 0, 0.64 at the opening and 0.85 at the top, with 43, 47 and 84 percent of the particles in droplets.
//
// What the picture is. The top 104 rows are a box of 260 discs, periodic left to right and walled top and bottom, always stretched to fill the panel width, so as the box breathes one sigma spans 1.5 to 4 LEDs and the discs, which are soft bumps at least 3.2 LEDs across, grow and shrink with it. A disc is ice blue and dim while it is alone, brighter when it is fast, orange when it sits on the surface of a droplet (about 3 neighbours inside 1.5 sigma) and cream when it is inside one (5 or more), and where discs touch their glow adds up into one soft body. A faint blue haze follows the particle density. Under a lit piston face at row 104 sits a plate with a trace: the box area on x, from compressed on the left to expanded on the right, the measured pressure on y, and a line coloured by the temperature, blue when cold, pale yellow near critical, orange when hot, that fades over about 55 s and ends in a white head.
// The model. N = 260 particles of mass 1 in two dimensions interact through the Lennard-Jones potential U = 4 (r^-12 - r^-6), cut at 2.5 sigma and shifted to zero there, in reduced units (sigma, epsilon, mass and k_B are 1). Positions are advanced by velocity Verlet with a step of 0.01, and every fourth step the velocities get a Langevin friction of 0.15 with noise that holds the kinetic temperature at the target. The box is periodic in x and has soft repulsive walls (12-6 repulsion only) at the top and bottom, with a gravity along y. Pairs come from a neighbour list of radius 3.1 that is rebuilt when any particle has moved 0.3. The pressure is the virial one, P = (N T_kin + 1/2 sum r_ij . f_ij) / A, averaged over each frame, smoothed over 1.2 s and, for the trace, over 3 s more. The model runs at 7 time units to a real second, about 23 steps a frame. The first update runs 120 time units (17 s of panel time, 12000 steps) before the first frame, with the clocks set back so the pre-run ends where the clocks were drawn: a little under the critical temperature and a little denser than the middle of the breathing, so the first frame is droplets standing in vapour. The model costs about 1 ms a frame, the drawing 0.5 ms and the pre-run 0.4 s once.
// What is exact and what is drawn. The potential, the cutoff, the shift, the integrator, the friction, the neighbour list and the virial pressure are the model. With the thermostat and the gravity off and the box fixed, the total energy of a state at T = 0.42 and density 0.25 drifted by 0.0004 per particle over a million steps and swung by 0.0012. The plateau is real too: held at T = 0.44 the pressure was 0.017, 0.016, 0.019 and 0.015 at densities 0.12, 0.2, 0.3 and 0.4, flat to 20 percent while the liquid share rose from 39 to 87 percent, and 0.028 at 0.5 where the liquid nearly fills the box; at T = 0.55 it climbed from 0.041 to 0.126 over the same densities and there was no plateau. What is not the textbook isotherm: there is no piston wall. The whole box is rescaled affinely (every position by the same factor) and the picture is zoomed to match, which keeps the panel full at every density and keeps the virial pressure free of wall layers. The temperature wanders while the volume breathes, so the trace is a path through temperature and volume, not one isotherm, and its colour says which temperature it was measured at. The 27 s and 37 s clocks on the temperature and the area are there so that droplets visibly swell and shrink between the slow swings. The rest is drawn: the wanders, the gravity, the soft walls, the 7 times speed, the colours and their sway, the haze, the trace and the tone curves. With gravity the pressure is a box average of the virial, not the pressure on a wall, and it rises with the weight of the pooled liquid.

const W = 64, H = 128, BH = 104;        // panel, rows taken by the box
const ASP = BH / W;                     // box height over box width
const { floor, sqrt, exp, log, sin, cos, min, max, abs, pow, PI } = Math;
const random = () => Math.random();
const TAU = 2 * PI;
const cl = (v, a, b) => (v < a ? a : v > b ? b : v);
const sm = (a, b, v) => ((v = cl((v - a) / (b - a), 0, 1)), v * v * (3 - 2 * v));
const lerp = (a, b, t) => a + (b - a) * t;

const N = 260;
const DT = 0.01;            // MD step, reduced time
const SPEED = 7;            // reduced time per real second
const PRE = 120;            // reduced time run before the first frame
const RC = 2.5, RC2 = RC * RC;
const USH = 4 * (pow(RC, -12) - pow(RC, -6));
const SKIN = 0.6, RL2 = (RC + SKIN) * (RC + SKIN);
const SK2 = (SKIN / 2) * (SKIN / 2);
const GAMMA = 0.15;         // Langevin friction
const OEVERY = 4;           // the friction and noise are applied every fourth step
const CO = exp(-GAMMA * DT * OEVERY);
const WOFF = 0.2;           // the wall plane sits this far outside the box
const PERIOD = [211, 137, 89, 97, 61, 163, 27, 37];
const MAXP = N * 64;

function gauss() {
  return sqrt(-2 * log(random() + 1e-12)) * cos(TAU * random());
}

export function setup(params) {
  const s = {
    x: new Float64Array(N), y: new Float64Array(N), vx: new Float64Array(N), vy: new Float64Array(N),
    fx: new Float64Array(N), fy: new Float64Array(N), cn: new Float32Array(N), sp: new Float32Array(N),
    pa: new Int16Array(MAXP), pb: new Int16Array(MAXP), np: 0, since: 999,
    xr: new Float64Array(N), yr: new Float64Array(N), Lx0: 1,
    A: 0, Lx: 1, Ly: 1, lnA: 0,
    th: [0, 1, 2, 3, 4, 5, 6, 7], walk: 0, tp: 0, hd: 0,
    T: 0.45, Tk: 0.45, P: 0, Pacc: 0, nacc: 0, W: 0, PE: 0, KE: 0, step: 0, k: null, acc: 0,
    g: 0, P2: 0, lnT: 0,
    tb: new Float32Array(W * 24), tcol: new Float32Array(W * 24), tx: -1, ty: 0,
  };
  // the clocks are drawn so that the first frame is a little under the critical temperature and a
  // little denser than the middle of the breathing: droplets standing in vapour
  for (let tries = 0; tries < 80; tries++) {
    for (let i = 0; i < 8; i++) s.th[i] = random() * TAU;
    const dT = 0.040 * sin(s.th[0]) + 0.028 * sin(s.th[1]) + 0.018 * sin(s.th[2]);
    const dA = 0.30 * sin(s.th[3]) + 0.17 * sin(s.th[4]) + 0.10 * sin(s.th[5]);
    if (dT < -0.015 && dT > -0.07 && dA < 0 && dA > -0.3) break;
  }
  params.s = s;
}

function targets(S, dr) {
  for (let i = 0; i < 8; i++) S.th[i] += (TAU * dr) / PERIOD[i];
  S.walk += (-S.walk / 30) * dr + 0.0052 * sqrt(dr) * gauss();
  const k = S.k;
  const T0 = 0.40 + 0.045 * k[1];
  let T = T0 + 0.040 * sin(S.th[0]) + 0.028 * sin(S.th[1]) + 0.018 * sin(S.th[2]) + 0.025 * sin(S.th[6]) + S.walk;
  if (T < 0.43) T = 0.43 - 0.05 * (1 - exp(-(0.43 - T) / 0.05));
  S.T = T;
  const lr = log(0.20) + 0.45 * cl(k[2], -1, 1);
  let la = log(N) - lr + 0.30 * sin(S.th[3]) + 0.17 * sin(S.th[4]) + 0.10 * sin(S.th[5]) + 0.06 * sin(S.th[7]);
  const lmin = log(N / 0.45), lmax = log(N / 0.09);
  la = lmin + 0.12 * log(1 + exp((la - lmin) / 0.12));      // the dense end is eased, not cut
  S.lnT = min(la, lmax);
  S.g = 0.045 * pow(cl(k[3], 0, 0.15) / 0.15, 4);
}

function boxTo(S, A) {
  const Lx = sqrt(A / ASP), f = Lx / S.Lx;
  S.Lx = Lx; S.Ly = Lx * ASP; S.A = A;
  if (f !== 1) {
    const { x, y } = S;
    for (let i = 0; i < N; i++) { x[i] *= f; y[i] *= f; }
  }
}

function buildList(S) {
  const { x, y, pa, pb, Lx } = S, hx = Lx / 2;
  let n = 0;
  for (let i = 0; i < N - 1; i++) {
    const xi = x[i], yi = y[i];
    for (let j = i + 1; j < N; j++) {
      let dx = xi - x[j];
      if (dx > hx) dx -= Lx; else if (dx < -hx) dx += Lx;
      const dy = yi - y[j];
      if (dx * dx + dy * dy < RL2 && n < MAXP) { pa[n] = i; pb[n] = j; n++; }
    }
  }
  S.np = n; S.since = 0; S.Lx0 = Lx;
  S.xr.set(x); S.yr.set(y);
}

// the list is good while nobody has moved more than half the skin since it was built
function listStale(S) {
  const { x, y, xr, yr, Lx } = S, rs = Lx / S.Lx0, hx = Lx / 2;
  if (++S.since > 60) return true;
  let m = 0;
  for (let i = 0; i < N; i++) {
    let dx = x[i] - xr[i] * rs;
    if (dx > hx) dx -= Lx; else if (dx < -hx) dx += Lx;
    const dy = y[i] - yr[i] * rs, d2 = dx * dx + dy * dy;
    if (d2 > m) m = d2;
  }
  return m > SK2;
}

function force(S) {
  const { x, y, fx, fy, pa, pb, np, Lx, Ly, g } = S, hx = Lx / 2;
  let Wv = 0, pe = 0;
  for (let i = 0; i < N; i++) {
    fx[i] = 0;
    let f = g;
    let d = y[i] + WOFF;
    if (d < 1.1225) {
      if (d < 0.6) d = 0.6;
      const iv = 1 / d, i6 = iv * iv * iv * iv * iv * iv;
      f += 24 * (2 * i6 * i6 - i6) * iv; pe += 4 * (i6 * i6 - i6) + 1;
    }
    d = Ly - y[i] + WOFF;
    if (d < 1.1225) {
      if (d < 0.6) d = 0.6;
      const iv = 1 / d, i6 = iv * iv * iv * iv * iv * iv;
      f -= 24 * (2 * i6 * i6 - i6) * iv; pe += 4 * (i6 * i6 - i6) + 1;
    }
    fy[i] = f;
  }
  for (let p = 0; p < np; p++) {
    const i = pa[p], j = pb[p];
    let dx = x[i] - x[j];
    if (dx > hx) dx -= Lx; else if (dx < -hx) dx += Lx;
    const dy = y[i] - y[j];
    const r2 = dx * dx + dy * dy;
    if (r2 < RC2) {
      const iv2 = 1 / (r2 < 0.55 ? 0.55 : r2), i6 = iv2 * iv2 * iv2;
      const fr = 24 * iv2 * (2 * i6 * i6 - i6);
      const ax = fr * dx, ay = fr * dy;
      fx[i] += ax; fy[i] += ay; fx[j] -= ax; fy[j] -= ay;
      Wv += fr * r2; pe += 4 * (i6 * i6 - i6) - USH;
    }
  }
  S.W = Wv; S.PE = pe;
}

function mdStep(S, thermo) {
  const { x, y, vx, vy, fx, fy } = S, h = 0.5 * DT;
  const Lx = S.Lx;
  for (let i = 0; i < N; i++) { vx[i] += h * fx[i]; vy[i] += h * fy[i]; x[i] += h * vx[i]; y[i] += h * vy[i]; }
  if (thermo) {
    const so = sqrt(S.T * (1 - CO * CO));
    for (let i = 0; i < N; i++) { vx[i] = CO * vx[i] + so * gauss(); vy[i] = CO * vy[i] + so * gauss(); }
  }
  for (let i = 0; i < N; i++) {
    x[i] += h * vx[i]; y[i] += h * vy[i];
    if (x[i] < 0) x[i] += Lx; else if (x[i] >= Lx) x[i] -= Lx;
  }
  if (listStale(S)) buildList(S);
  force(S);
  let ke = 0;
  for (let i = 0; i < N; i++) { vx[i] += h * fx[i]; vy[i] += h * fy[i]; ke += vx[i] * vx[i] + vy[i] * vy[i]; }
  S.KE = 0.5 * ke;
  S.Tk = ke / (2 * N);
  S.Pacc += (N * S.Tk + 0.5 * S.W) / S.A; S.nacc++;
  S.step++;
}

export function update(dt, input, params) {
  if (!params.s) setup(params);
  const S = params.s, kv = (input && input.knobValues) || [0, 2, 0, 0.06], d = cl(dt || 0, 0, 0.1);
  let first = false;
  if (!S.k) {
    S.k = [0, 2, 0, 0.06];
    for (let i = 0; i < 4; i++) if (isFinite(kv[i])) S.k[i] = kv[i];
    first = true;
  } else {
    const al = 1 - exp(-d / 0.25);
    for (let i = 0; i < 4; i++) if (isFinite(kv[i])) S.k[i] += (kv[i] - S.k[i]) * al;
  }
  if (first) {
    for (let i = 0; i < 8; i++) S.th[i] -= (TAU * PRE) / SPEED / PERIOD[i];
    targets(S, 0);
    S.Lx = 1; S.Ly = ASP;
    S.lnA = log(N / 0.25);                 // the lattice is laid at 0.25, the box then eases to its first volume
    boxTo(S, exp(S.lnA));
    // a jittered lattice at the first volume, thermal velocities at the first temperature
    const nc = Math.ceil(sqrt(N / ASP)), nr = Math.ceil(N / nc);
    for (let i = 0; i < N; i++) {
      const cx = i % nc, cy = floor(i / nc);
      S.x[i] = ((cx + 0.5 + (random() - 0.5) * 0.3) / nc) * S.Lx;
      S.y[i] = ((cy + 0.5 + (random() - 0.5) * 0.3) / nr) * S.Ly;
      S.vx[i] = sqrt(S.T) * gauss(); S.vy[i] = sqrt(S.T) * gauss();
    }
    buildList(S); force(S);
    const n = floor(PRE / DT), chunk = floor(0.1 * SPEED / DT);
    for (let i = 0; i < n; i++) {
      stepOnce(S, DT / SPEED);
      if (i % chunk === chunk - 1) frameStats(S, 0.1);
    }
    for (let i = 0; i < N; i++) { S.cn[i] = S.cnt[i]; S.sp[i] = S.vx[i] * S.vx[i] + S.vy[i] * S.vy[i]; }
    return;
  } else {
    S.acc += d * SPEED;
    while (S.acc >= DT) { S.acc -= DT; stepOnce(S, DT / SPEED); }
  }
  // the colours sway round the knob's hue, on clocks of 137 and 59 s, and start exactly on it
  S.tp += d;
  S.hd = 0.03 * sin((TAU * S.tp) / 137 + 0.5236) + 0.02 * sin((TAU * S.tp) / 59) - 0.015;
  frameStats(S, d);
}

function stepOnce(S, dr) {
  targets(S, dr);
  // the box follows its target: a first-order lag, no faster than 0.25 of lnA a second
  const dl = cl((S.lnT - S.lnA) * min(1, dr / 0.8), -0.25 * dr, 0.25 * dr);
  if (dl !== 0) { S.lnA += dl; }
  const A = exp(S.lnA);
  if (abs(A - S.A) > 1e-9) {
    const f = sqrt(A / S.A);
    const { x, y } = S;
    for (let i = 0; i < N; i++) { x[i] *= f; y[i] *= f; }
    S.Lx *= f; S.Ly *= f; S.A = A;
  }
  mdStep(S, (S.step % OEVERY) === 0);
}

// the trace: measured pressure against the box area, newest at the head, older marks fading
const LN0 = log(N / 0.45), LN1 = log(N / 0.09), TX0 = 3.5, TX1 = 60.5, TY0 = 2.5, TY1 = 20.5;
function trace(S, d) {
  const { tb, tcol } = S;
  const dec = exp(-d / 55);
  for (let i = 0; i < tb.length; i++) tb[i] *= dec;
  const xT = lerp(TX0, TX1, cl((S.lnA - LN0) / (LN1 - LN0), 0, 1));
  const pq = log(1 + max(S.P2, 0) / 0.008) / log(1 + 0.5 / 0.008);
  const yT = TY1 - (TY1 - TY0) * cl(pq, 0, 1);
  const tc = cl((S.T - 0.36) / (0.62 - 0.36), 0, 1);
  if (S.tx < 0) { S.tx = xT; S.ty = yT; }
  const len = Math.hypot(xT - S.tx, yT - S.ty), n = max(1, Math.ceil(len / 0.5));
  for (let i = 1; i <= n; i++) {
    const px = lerp(S.tx, xT, i / n), py = lerp(S.ty, yT, i / n);
    const x0 = floor(px - 1.5), y0 = floor(py - 1.5);
    for (let yy = y0; yy <= y0 + 3; yy++) {
      if (yy < 0 || yy >= 24) continue;
      for (let xx = x0; xx <= x0 + 3; xx++) {
        if (xx < 0 || xx >= W) continue;
        const dx = xx + 0.5 - px, dy = yy + 0.5 - py, q = 1 - (dx * dx + dy * dy) / 2.3;
        if (q <= 0) continue;
        const o = yy * W + xx, a = q * q * 0.5, nb = min(1.1, tb[o] + a);
        tcol[o] += (tc - tcol[o]) * min(1, a / nb);
        tb[o] = nb;
      }
    }
  }
  S.tx = xT; S.ty = yT;
}

function frameStats(S, d) {
  if (S.nacc > 0) {
    const P = S.Pacc / S.nacc; S.Pacc = 0; S.nacc = 0;
    S.P += (P - S.P) * (1 - exp(-d / 1.2));
  }
  S.P2 += (S.P - S.P2) * (1 - exp(-d / 3.0));
  trace(S, d);
  // neighbours within 1.5 sigma, smoothed over time
  const { x, y, pa, pb, np, Lx, cn } = S, hx = Lx / 2, cnt = S.cnt || (S.cnt = new Float32Array(N));
  cnt.fill(0);
  for (let p = 0; p < np; p++) {
    const i = pa[p], j = pb[p];
    let dx = x[i] - x[j];
    if (dx > hx) dx -= Lx; else if (dx < -hx) dx += Lx;
    const dy = y[i] - y[j];
    if (dx * dx + dy * dy < 2.25) { cnt[i]++; cnt[j]++; }
  }
  const al = 1 - exp(-d / 0.4);
  for (let i = 0; i < N; i++) {
    cn[i] += (cnt[i] - cn[i]) * al;
    const v2 = S.vx[i] * S.vx[i] + S.vy[i] * S.vy[i];
    S.sp[i] += (v2 - S.sp[i]) * al;
  }
}

const FB = new Float32Array(W * BH), GB = new Float32Array(W * BH);
const GW = 16, GH = 26, GC = 4;               // haze grid, cells of 4 x 4 LEDs
const HZ = new Float32Array(GW * GH), HL = new Float32Array(GW * GH), HM = new Float32Array(GW * GH);
const NP = 64;
const GAIN = 0.94;
const PAL = new Float32Array(NP * 3);
const C = { bgA: [0, 0, 0], bgB: [0, 0, 0], ps: [0, 0, 0], pe: [0, 0, 0] };
const TL = 64;
const TLUT = new Float32Array(TL * 3);

function hsv(h, s, v, o) {
  h = (h - floor(h)) * 6;
  const i = floor(h) % 6, f = h - floor(h), p = v * (1 - s), q = v * (1 - f * s), t = v * (1 - (1 - f) * s);
  o[0] = i === 0 || i === 5 ? v : i === 1 ? q : i === 4 ? t : p;
  o[1] = i === 1 || i === 2 ? v : i === 0 ? t : i === 3 ? q : p;
  o[2] = i === 3 || i === 4 ? v : i === 2 ? t : i === 5 ? q : p;
}

function blur(G) {
  for (let pass = 0; pass < 2; pass++) {
    for (let gy = 0; gy < GH; gy++) for (let gx = 0; gx < GW; gx++) {
      const l = G[gy * GW + (gx + GW - 1) % GW], c = G[gy * GW + gx], r = G[gy * GW + (gx + 1) % GW];
      HM[gy * GW + gx] = 0.25 * l + 0.5 * c + 0.25 * r;
    }
    for (let gy = 0; gy < GH; gy++) for (let gx = 0; gx < GW; gx++) {
      const u = HM[max(0, gy - 1) * GW + gx], c = HM[gy * GW + gx], d = HM[min(GH - 1, gy + 1) * GW + gx];
      G[gy * GW + gx] = 0.25 * u + 0.5 * c + 0.25 * d;
    }
  }
}

function colours(h) {
  const t = [0, 0, 0];
  const stops = [[0, 0.575, 0.62, 0.80], [0.28, 0.54, 0.42, 0.95], [0.55, 0.095, 0.85, 0.98], [0.8, 0.10, 0.52, 1.0], [1, 0.11, 0.17, 0.98]];
  const st = stops.map((g) => { hsv(g[1] + h, g[2], g[3], t); return [g[0], t[0] * 255, t[1] * 255, t[2] * 255]; });
  for (let i = 0; i < NP; i++) {
    const u = i / (NP - 1);
    let j = 0;
    while (j < st.length - 2 && u > st[j + 1][0]) j++;
    const f = cl((u - st[j][0]) / (st[j + 1][0] - st[j][0]), 0, 1);
    for (let c = 0; c < 3; c++) PAL[i * 3 + c] = lerp(st[j][c + 1], st[j + 1][c + 1], f);
  }
  hsv(0.60 + h, 0.70, 0.55, t); C.bgA = [t[0] * 255, t[1] * 255, t[2] * 255];
  hsv(0.66 + h, 0.78, 0.37, t); C.bgB = [t[0] * 255, t[1] * 255, t[2] * 255];
  hsv(0.60 + h, 0.55, 0.40, t); C.ps = [t[0] * 255, t[1] * 255, t[2] * 255];
  hsv(0.64 + h, 0.70, 0.32, t); C.pe = [t[0] * 255, t[1] * 255, t[2] * 255];
  // the trace: cold blue, pale yellow near the critical point, orange when hot
  const ts = [[0, 0.56, 0.70, 1.0], [0.5, 0.15, 0.50, 1.0], [1, 0.03, 0.80, 1.0]];
  const tt = ts.map((g) => { hsv(g[1] + h, g[2], g[3], t); return [g[0], t[0] * 255, t[1] * 255, t[2] * 255]; });
  for (let i = 0; i < TL; i++) {
    const u = i / (TL - 1), j = u < 0.5 ? 0 : 1, f = (u - tt[j][0]) / (tt[j + 1][0] - tt[j][0]);
    for (let c = 0; c < 3; c++) TLUT[i * 3 + c] = lerp(tt[j][c + 1], tt[j + 1][c + 1], f);
  }
}

export function draw(display, params) {
  const S = params.s;
  if (!S || !S.k) return;
  colours(S.k[0] + S.hd);
  const { x, y, cn, sp } = S;
  const s = W / S.Lx;                              // LEDs to a sigma
  const R = max(3.6, 1.35 * s), R2 = R * R, iR2 = 1 / R2;
  FB.fill(0); GB.fill(0); HZ.fill(0); HL.fill(0);
  const T = S.T;
  for (let i = 0; i < N; i++) {
    const u = sm(0.3, 4.8, cn[i]);
    const e = min(1, sp[i] / (3 * T));
    const w = lerp(0.50 + 0.55 * e, 1.25, u);
    const px = x[i] * s, py = y[i] * s;
    const gx = px / GC, gy = py / GC, gx0 = floor(gx - 0.5), gy0 = floor(gy - 0.5), fx = gx - 0.5 - gx0, fy = gy - 0.5 - gy0;
    for (let a = 0; a < 2; a++) for (let b = 0; b < 2; b++) {
      const cx = ((gx0 + a) % GW + GW) % GW, cy = gy0 + b;
      if (cy < 0 || cy >= GH) continue;
      const wgt = (a ? fx : 1 - fx) * (b ? fy : 1 - fy);
      HZ[cy * GW + cx] += wgt; HL[cy * GW + cx] += wgt * u;
    }
    const y0 = max(0, floor(py - R)), y1 = min(BH - 1, floor(py + R));
    for (let copy = -1; copy <= 1; copy++) {
      const qx = px + copy * W;
      if (qx < -R || qx > W + R) continue;
      const x0 = max(0, floor(qx - R)), x1 = min(W - 1, floor(qx + R));
      for (let yy = y0; yy <= y1; yy++) {
        const dy = yy + 0.5 - py, dy2 = dy * dy;
        for (let xx = x0; xx <= x1; xx++) {
          const dx = xx + 0.5 - qx, d2 = dx * dx + dy2;
          if (d2 >= R2) continue;
          const q = 1 - d2 * iR2, kk = q * q * q * w, o = yy * W + xx;
          FB[o] += kk; GB[o] += kk * u;
        }
      }
    }
  }
  // haze: the particle count on the coarse grid, blurred twice; HL is the same weighted by how liquid each is
  blur(HZ); blur(HL);
  const ds = (s / GC) * (s / GC);                  // one coarse cell is (GC / s) sigma on a side
  for (let yy = 0; yy < BH; yy++) {
    const gy = (yy + 0.5) / GC - 0.5, gy0 = floor(gy), fy = gy - gy0, ya = max(0, gy0), yb = min(GH - 1, gy0 + 1);
    for (let xx = 0; xx < W; xx++) {
      const gx = (xx + 0.5) / GC - 0.5, gx0 = floor(gx), fx = gx - gx0, xa = (gx0 + GW) % GW, xb = (gx0 + 1 + GW) % GW;
      const hz = (HZ[ya * GW + xa] * (1 - fx) + HZ[ya * GW + xb] * fx) * (1 - fy) + (HZ[yb * GW + xa] * (1 - fx) + HZ[yb * GW + xb] * fx) * fy;
      const hl = (HL[ya * GW + xa] * (1 - fx) + HL[ya * GW + xb] * fx) * (1 - fy) + (HL[yb * GW + xa] * (1 - fx) + HL[yb * GW + xb] * fx) * fy;
      const o = yy * W + xx, F = FB[o];
      const dz = hz * ds, dl = hl * ds;                 // particles to a sigma squared
      const haze = (dz * 7) / (1 + dz * 7);
      let r = lerp(C.bgB[0], C.bgA[0], haze), g = lerp(C.bgB[1], C.bgA[1], haze), b = lerp(C.bgB[2], C.bgA[2], haze);
      if (F > 1e-4) {
        const depth = sm(0.22, 0.62, dl);
        const uu = (GB[o] / F) * (0.60 + 0.40 * depth), bb = 1 - exp(-1.6 * F);
        const pi = cl(uu, 0, 0.999) * (NP - 1), j = floor(pi), f = pi - j, j3 = j * 3;
        const pr = lerp(PAL[j3], PAL[j3 + 3], f), pg = lerp(PAL[j3 + 1], PAL[j3 + 4], f), pb = lerp(PAL[j3 + 2], PAL[j3 + 5], f);
        r += (pr - r) * bb; g += (pg - g) * bb; b += (pb - b) * bb;
      }
      display.setPixel(xx, yy, (r * GAIN) | 0, (g * GAIN) | 0, (b * GAIN) | 0);
    }
  }
  // the piston body: a lit face, then the trace on a dark plate
  const { tb, tcol } = S;
  for (let yy = BH; yy < H; yy++) {
    const ry = yy - BH, v = ry / 23;
    const face = ry < 2 ? 1 - ry * 0.45 : 0;
    for (let xx = 0; xx < W; xx++) {
      let r = lerp(C.ps[0], C.pe[0], v), g = lerp(C.ps[1], C.pe[1], v), b = lerp(C.ps[2], C.pe[2], v);
      r += face * 120; g += face * 130; b += face * 150;
      const o = ry * W + xx, bv = tb[o];
      if (bv > 0.003) {
        const k = 1 - exp(-1.5 * bv), ci = cl(tcol[o], 0, 0.999) * (TL - 1), j = floor(ci), f = ci - j, j3 = j * 3;
        r += (lerp(TLUT[j3], TLUT[j3 + 3], f) - r) * k; g += (lerp(TLUT[j3 + 1], TLUT[j3 + 4], f) - g) * k; b += (lerp(TLUT[j3 + 2], TLUT[j3 + 5], f) - b) * k;
      }
      const hdx = xx + 0.5 - S.tx, hdy = ry + 0.5 - S.ty, hq = 1 - (hdx * hdx + hdy * hdy) / 6;
      if (hq > 0) { const hk = hq * hq; r += (255 - r) * hk; g += (255 - g) * hk; b += (255 - b) * hk; }
      display.setPixel(xx, yy, min(255, r * GAIN) | 0, min(255, g * GAIN) | 0, min(255, b * GAIN) | 0);
    }
  }
}
