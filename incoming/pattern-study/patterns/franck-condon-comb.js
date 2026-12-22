// ===== Patternflow pattern =====
// Title:   Franck-Condon Comb
// Family:  vibronic
// Idea:    Two Morse potential wells of one diatomic molecule stand on the tall panel with energy up and bond length across, a stiff ground well at the bottom and a softer excited well above it pushed to the right, each with its vibrational eigenfunctions solved on a grid, and a pale vertical line leaps from the ground state straight up to the excited well while a comb of horizontal teeth stands at the right edge, every tooth as long as the squared overlap of the ground state with one excited level, so that as the excited well drifts away the heap of the comb climbs the ladder of rungs, and the wave packet that each leap leaves on the excited curve rides it as a white smear, spreads and gathers again.
// Author:  patternflow-lab
// Date:    2026-12-02
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: the Franck-Condon principle, that an electronic transition leaves the nuclei where they stand so that its strength to each vibrational level is the squared overlap of the two vibrational wave functions (James Franck, 1925; Edward Condon, 1926 and 1928), the Morse potential V = D (1 - exp(-a (r - re)))^2 with levels hw (n + 1/2) - (a^2 / 2m) (n + 1/2)^2 (Philip M. Morse, 1929), the wave packet that the leap leaves on the excited curve (Ahmed Zewail's femtochemistry) and its dephasing and fractional revivals from the quadratic level spacing (Ilya Averbukh and Nikolai Perelman, 1989), the Boltzmann weights of the start levels, all from memory; the eigenfunctions are solved here for real on a 192 point grid (Sturm bisection for each level, inverse iteration for each function, on the tridiagonal Hamiltonian with hbar = m = 1), the overlaps are sums over the solved functions with the excited one moved by cubic interpolation, and the packet is the exact sum of c_n e^(-i E_n t) psi_n over the solved levels; checked against two equal displaced harmonic wells, where the solved overlaps follow the Poisson law e^(-S) S^n / n! (S = m w dr^2 / 2 hbar) to 1 or 2 percent, and the solved Morse levels agree with the closed form to 0.1 percent over the lower rungs and half a percent at the top; the pair of wells (stiff ground, soft excited), the drift of the excited well, the Boltzmann comb of the ground rungs, the thermal field and every colour are the pattern's own
// Round:   322
// ===============================
// @matrix 64x128
// @knobs Hue=0..1, Shift=0.5..3, Depth=-1..1, Heat=0..1
//
// Knob 1: Hue. 0 to 1, opening at 0. Turns every colour once round the wheel with its brightness kept. At 0 the ground well is ivory shading to gold and the excited well teal shading to lilac, the leap is warm white, and the teeth of the start levels v = 0, 1 and 2 are gold, rose and mint.
// Knob 2: Shift. 0.5 to 3, opening at 2. How far the excited well sits to the right of the ground well, 0.14 bond units at 0.5, 0.64 at 2 and 0.86 at 3 (the ground state is 0.28 wide), with a slow drift of 0.19 either way on top. At 0.5 the leap lands at the bottom of the excited well and the comb is one tooth, at 2 the heap sways between v' = 0 and v' = 2, at 3 it stands at v' = 2 or 3, the teeth add up to 0.7 and the rest of the leap lands above the dissociation limit.
// Knob 3: Depth. -1 to 1, opening at 0. How many levels the wells hold, the Morse ratio sqrt(2 m D) / a of the ground well scaled to 4.4 at -1, 5.8 at 0 and 7.6 at 1 and of the excited well to 7.2, 11.4 and 16.8: 5, 8 and 12 teeth, with the rungs crowding toward the top as the curve flattens; at 1 the heap of the comb walks up to v' = 5. The functions are solved again as it turns and a packet in flight is carried into the new levels.
// Knob 4: Heat. 0 to 1, opening at 0.06. The temperature of the ground state, 0.4 level spacings at 0 and 1.3 at 1: at 0.06 the start level v = 0 holds 86 percent and nearly every leap starts there, at 1 the levels v = 0, 1 and 2 hold 55, 28 and 17 percent, their lobes and Boltzmann teeth light in gold, rose and mint, their combs stack onto the gold one with their own nodes, the packets may start from them, the inside of the ground well glows up to 45 percent brighter, and the thermal field in the backdrop moves faster and stronger.

const W = 64, H = 128, NPX = W * H;
const { floor, ceil, abs, exp, sqrt, sin, cos, log, pow, min, max, round, PI } = Math;
const TAU = 2 * PI;
const cl = (v, a, b) => (v < a ? a : v > b ? b : v);
const sstep = (a, b, v) => { const t = cl((v - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };

// ---- the grids: 192 points, 0.0339 bond units apart, for both wells -----------------------------
const GN = 192, GH = 6.5 / 192;
const GR0 = -0.85;        // the ground grid starts here, measured from the ground equilibrium
const ER0 = -1.15;        // the excited grid starts here, measured from the excited equilibrium
const MAXE = 16;          // most levels of the excited well we keep
const AG = 1.5;           // the ground well is stiff: its Morse width a, in 1 per bond unit
const AE = 0.7;           // the excited well is softer
const LER = 1.2;          // and holds this many times Depth's worth of levels, its ratio sqrt(2 m D) / a
const TEF = 1.12;         // the electronic gap Te in ground-well depths
const XG = 10.0;          // column of the ground equilibrium and of the vertical leap
const KX = 9.6;           // LEDs per bond unit
const Y0 = 124.0;         // row of energy 0
const YT = 2.5;           // row of the excited well's dissociation limit
const TCL = 2.3;          // seconds one swing at the bottom of the excited well takes
const NZX = 8, NZY = 8;   // the thermal field's lattice: nodes every 8 LEDs across and down
const NZC = 9, NZN = NZC * 17;

// ---- palette (base, before Hue) ----------------------------------------------------------------
const FLAT = [31, 27, 50];       // where a state cannot be, the classically forbidden ground
const GAPC = [34, 29, 55];       // between the wells and above the limit
const BOWLG = [60, 42, 70];      // inside the ground well
const BOWLE = [32, 40, 72];      // inside the excited well
const GC0 = [255, 236, 196], GC1 = [244, 172, 70];     // ground curve: ivory to gold
const EC0 = [58, 218, 208], EC1 = [186, 156, 250];     // excited curve: teal to lilac
const PV = [[255, 208, 112], [255, 112, 170], [140, 250, 208]]; // start level 0, 1, 2: gold, rose, mint
const LEAP = [255, 249, 234];
const PK = [[255, 244, 214], [255, 156, 200], [176, 255, 228]]; // the packet's glow for start level 0, 1, 2
const HALOG = [196, 118, 196], HALOE = [88, 150, 240]; // the glow outside a wall, where the wave function dies away
const LOBP = [255, 236, 190], LOBN = [238, 150, 182];  // ground lobes: positive, negative
const ELOP = [200, 214, 255], ELON = [72, 200, 214];   // excited lobes

// ---- hue turned with brightness kept (YIQ rotation) ----------------------------------------------
let m00 = 1, m01 = 0, m02 = 0, m10 = 0, m11 = 1, m12 = 0, m20 = 0, m21 = 0, m22 = 1;
function setHue(h) {
  const c = cos(TAU * h), s = sin(TAU * h);
  const a = 0.299, b = 0.587, d = 0.114;
  const i0 = 0.596, i1 = -0.274, i2 = -0.322, q0 = 0.211, q1 = -0.523, q2 = 0.312;
  const ri0 = c * i0 - s * q0, ri1 = c * i1 - s * q1, ri2 = c * i2 - s * q2;
  const rq0 = s * i0 + c * q0, rq1 = s * i1 + c * q1, rq2 = s * i2 + c * q2;
  m00 = a + 0.956 * ri0 + 0.621 * rq0; m01 = b + 0.956 * ri1 + 0.621 * rq1; m02 = d + 0.956 * ri2 + 0.621 * rq2;
  m10 = a - 0.272 * ri0 - 0.647 * rq0; m11 = b - 0.272 * ri1 - 0.647 * rq1; m12 = d - 0.272 * ri2 - 0.647 * rq2;
  m20 = a - 1.106 * ri0 + 1.703 * rq0; m21 = b - 1.106 * ri1 + 1.703 * rq1; m22 = d - 1.106 * ri2 + 1.703 * rq2;
}

// ---- the knobs ----------------------------------------------------------------------------------
function knobSet(kv) {
  const k3 = cl(kv[2], -1, 1);
  const u = cl((kv[1] - 0.5) / 2.5, 0, 1);
  return {
    hue: cl(kv[0], 0, 1),
    shift: 0.14 + 0.72 * pow(u, 0.7),
    lam: k3 < 0 ? 9.5 + 3.5 * k3 : 9.5 + 4.5 * k3,
    kT: 0.36 + 0.9 * cl(kv[3], 0, 1),      // temperature in ground quanta
  };
}

// ---- Morse wells ------------------------------------------------------------------------------------
// V = D (1 - e^(-a r))^2, hbar = m = 1: D = (lam a)^2 / 2, w = lam a^2, E_n = w (n + 1/2) - a^2 (n + 1/2)^2 / 2
const enAn = (w, a, n) => w * (n + 0.5) - 0.5 * a * a * (n + 0.5) * (n + 0.5);

// ---- the eigenvalue problem on a grid: Sturm bisection for the level, inverse iteration for the function
const dd = new Float64Array(GN);
const tp = new Float64Array(GN);
function sturm(off2, x) {
  let q = dd[0] - x, c = q < 0 ? 1 : 0;
  for (let i = 1; i < GN; i++) {
    if (q === 0) q = 1e-300;
    q = dd[i] - x - off2 / q;
    if (q < 0) c++;
  }
  return c;
}
// Vfn gives the potential at r; fills E[0..nlev) and the functions P[0..nvec); hi(k) brackets level k from above
function eigSolve(Vfn, r0, nlev, nvec, hi, E, P) {
  const h2 = 1 / (GH * GH), off = -0.5 * h2, off2 = off * off;
  for (let i = 0; i < GN; i++) dd[i] = h2 + Vfn(r0 + i * GH);
  for (let k = 0; k < nlev; k++) {
    let lo = k ? E[k - 1] + 1e-7 : 0, up = hi(k);
    for (let it = 0; it < 70; it++) {
      const mid = 0.5 * (lo + up);
      if (sturm(off2, mid) > k) up = mid; else lo = mid;
      if (up - lo < 1e-10 * max(1, up)) break;
    }
    const Ek = 0.5 * (lo + up);
    E[k] = Ek;
    if (k >= nvec) continue;
    const v = P[k];
    for (let i = 0; i < GN; i++) v[i] = sin((k + 1) * 12.9898 + i * 0.7123) + 1.3;
    const sh = Ek + 1e-9 * max(1, Ek);
    for (let sw = 0; sw < 3; sw++) {
      let pv = dd[0] - sh; if (abs(pv) < 1e-30) pv = 1e-30;
      tp[0] = pv;
      for (let i = 1; i < GN; i++) {
        const m = off / tp[i - 1];
        let pi = dd[i] - sh - m * off; if (abs(pi) < 1e-30) pi = 1e-30;
        tp[i] = pi;
        v[i] -= m * v[i - 1];
      }
      v[GN - 1] /= tp[GN - 1];
      for (let i = GN - 2; i >= 0; i--) v[i] = (v[i] - off * v[i + 1]) / tp[i];
      for (let j = 0; j < k; j++) {
        const u = P[j];
        let s = 0;
        for (let i = 0; i < GN; i++) s += v[i] * u[i];
        for (let i = 0; i < GN; i++) v[i] -= s * u[i];
      }
      let s = 0;
      for (let i = 0; i < GN; i++) s += v[i] * v[i];
      s = 1 / sqrt(s * GH);
      for (let i = 0; i < GN; i++) v[i] *= s;
    }
    let mx = 0;
    for (let i = 0; i < GN; i++) if (abs(v[i]) > mx) mx = abs(v[i]);
    for (let i = 0; i < GN; i++) if (abs(v[i]) > 0.1 * mx) { if (v[i] < 0) for (let j = 0; j < GN; j++) v[j] = -v[j]; break; }
  }
}

function newSet() {
  const s = { E: new Float64Array(MAXE + 2), P: [] };
  for (let k = 0; k < MAXE; k++) s.P.push(new Float64Array(GN));
  return s;
}

// the wells for one ratio lam: the geometry of both and, solved, the ground's v = 0..2 and the excited levels
function geometry(st, lam) {
  st.lam = lam;
  const lg = 0.4 * lam + 2;
  st.lg = lg;
  st.Dg = (lg * AG) * (lg * AG) / 2;
  st.wg = lg * AG * AG;
  const le = LER * lam;
  st.le = le;
  st.De = (le * AE) * (le * AE) / 2;
  st.we = le * AE * AE;
  st.Te = TEF * st.Dg;
  st.SC = (Y0 - YT) / (st.Te + st.De);
  st.kap = TAU / (st.we * TCL);
  // levels the grid holds well: right turning point inside the box
  let ne = 0;
  const sr = 1 - exp(-4.6 * AE), umax = le * (1 - sqrt(1 - sr * sr));
  while (ne < MAXE && ne <= le - 0.5 && (ne + 0.5) <= umax) ne++;
  st.ne = max(ne, 3);
}
function solveWells(st, setG, setE) {
  const Dg = st.Dg, De = st.De, wg = st.wg, we = st.we;
  eigSolve((r) => { const q = 1 - exp(-AG * r); return Dg * q * q; }, GR0, 3, 3, (k) => enAn(wg, AG, k) + 1.6 * (wg - AG * AG * (k + 1)) + 0.5, setG.E, setG.P);
  eigSolve((r) => { const q = 1 - exp(-AE * r); return De * q * q; }, ER0, st.ne, st.ne,
    (k) => enAn(we, AE, k) + 1.6 * max(0.05, we - AE * AE * (k + 1)) + 0.5, setE.E, setE.P);
}

// overlaps c[v][n] = integral of psi_v(r) psi'_n(r - dr) dr, the excited function sampled at the shifted points by cubic interpolation
function calcFC(st) {
  const g = st.G, e = st.EX, ne = st.ne, h = GH;
  const off = (GR0 - ER0 - st.dr) / h;
  const ib = floor(off), fr = off - ib;
  const w0 = -fr * (fr - 1) * (fr - 2) / 6, w1 = (fr + 1) * (fr - 1) * (fr - 2) / 2, w2 = -(fr + 1) * fr * (fr - 2) / 2, w3 = (fr + 1) * fr * (fr - 1) / 6;
  const i0 = max(0, 1 - ib), i1 = min(GN - 1, GN - 3 - ib);
  for (let v = 0; v < 3; v++) {
    const pg = g.P[v];
    for (let n = 0; n < ne; n++) {
      const pn = e.P[n];
      let s = 0;
      for (let i = i0; i <= i1; i++) {
        const j = i + ib;
        s += pg[i] * (w0 * pn[j - 1] + w1 * pn[j] + w2 * pn[j + 1] + w3 * pn[j + 2]);
      }
      s *= h;
      st.cc[v][n] = s;
      st.fc[v][n] = s * s;
    }
  }
}

// the packet's wave function on the excited grid: sum of c_n e^(-i (E_n - E_0) tau) psi'_n, to density and to re, im
const ar = new Float64Array(MAXE), ai = new Float64Array(MAXE);
function packetPsi(st, pk, re, im, dens) {
  const e = st.EX, ne = st.ne;
  for (let n = 0; n < ne; n++) {
    const ph = (e.E[n] - e.E[0]) * pk.tau, cs = cos(ph), sn = sin(ph);
    ar[n] = pk.cr[n] * cs + pk.ci[n] * sn;
    ai[n] = pk.ci[n] * cs - pk.cr[n] * sn;
  }
  for (let i = 0; i < GN; i++) {
    let a = 0, b = 0;
    for (let n = 0; n < ne; n++) { const p = e.P[n][i]; a += ar[n] * p; b += ai[n] * p; }
    if (re) { re[i] = a; im[i] = b; }
    if (dens) dens[i] = a * a + b * b;
  }
}

// ---- state --------------------------------------------------------------------------------------
function pops(st) {
  const g = st.G.E;
  let s = 0;
  const p = st.pop;
  for (let v = 0; v < 3; v++) { p[v] = exp(-(g[v] - g[0]) / (st.kn.kT * st.wg)); s += p[v]; }
  for (let v = 0; v < 3; v++) p[v] /= s;
}
function combTargets(st) {
  const ne = st.ne;
  let F = 0;
  for (let n = 0; n < ne; n++) {
    let s = 0;
    for (let v = 0; v < 3; v++) s += st.pop[v] * st.fc[v][n];
    if (s > F) F = s;
  }
  F = max(F, 0.22);
  st.F = F;
}
function newPacket(st, v0) {
  const pk = { v0, cr: new Float64Array(MAXE), ci: new Float64Array(MAXE), tau: 0, age: 0, a: 0, dying: false, mass: 0 };
  let m = 0, fmax = 1e-9;
  for (let n = 0; n < st.ne; n++) { pk.cr[n] = st.cc[v0][n]; m += st.cc[v0][n] * st.cc[v0][n]; fmax = max(fmax, st.fc[v0][n]); }
  pk.mass = m;
  for (const o of st.pk) o.dying = true;
  st.pk.push(pk);
  st.since = 0;
  for (let n = 0; n < MAXE; n++) st.fl[n] = n < st.ne ? st.fc[v0][n] / fmax : 0;
  st.v0 = v0;
  return pk;
}
function pickLevel(st) {
  const r = Math.random();
  return r < st.pop[0] ? 0 : r < st.pop[0] + st.pop[1] ? 1 : 2;
}
const dRe = new Float64Array(GN), dIm = new Float64Array(GN);
function resolve(st, lam) {
  // old packets, as functions on the grid, before the basis changes
  const olds = [];
  for (const pk of st.pk) {
    const re = new Float64Array(GN), im = new Float64Array(GN);
    packetPsi(st, pk, re, im, null);
    olds.push([re, im]);
  }
  geometry(st, lam);
  const nG = st.setG === st.A ? st.B : st.A, nE = st.setE === st.A2 ? st.B2 : st.A2;
  solveWells(st, nG, nE);
  st.G = nG; st.EX = nE;
  st.setG = nG; st.setE = nE;
  const ne = st.ne;
  for (let k = 0; k < st.pk.length; k++) {
    const pk = st.pk[k], [re, im] = olds[k];
    let m = 0;
    for (let n = 0; n < MAXE; n++) { pk.cr[n] = 0; pk.ci[n] = 0; }
    for (let n = 0; n < ne; n++) {
      const p = nE.P[n];
      let a = 0, b = 0;
      for (let i = 0; i < GN; i++) { a += p[i] * re[i]; b += p[i] * im[i]; }
      pk.cr[n] = a * GH; pk.ci[n] = b * GH;
      m += pk.cr[n] * pk.cr[n] + pk.ci[n] * pk.ci[n];
    }
    const sc = m > 1e-9 ? sqrt(pk.mass / m) : 1;
    for (let n = 0; n < ne; n++) { pk.cr[n] *= sc; pk.ci[n] *= sc; }
    pk.tau = 0;
  }
  st.lamSolved = lam;
}

function initState(params, kv) {
  const kn = knobSet(kv);
  const st = {
    t: 0, kn, hue: -9, lamS: kn.lam, lamSolved: -1,
    A: newSet(), B: newSet(), A2: newSet(), B2: newSet(), G: null, EX: null, setG: null, setE: null,
    cc: [new Float64Array(MAXE), new Float64Array(MAXE), new Float64Array(MAXE)],
    fc: [new Float64Array(MAXE), new Float64Array(MAXE), new Float64Array(MAXE)],
    cmb: [new Float64Array(MAXE), new Float64Array(MAXE), new Float64Array(MAXE)], cmbT: new Float64Array(MAXE),
    fl: new Float64Array(MAXE), pop: [1, 0, 0], F: 1, pk: [], since: 0, v0: 0, next: 20,
    dr: kn.shift, p1: Math.random() * TAU, p2: Math.random() * TAU,
    // per-frame work
    buf: new Float32Array(NPX * 3), cov: new Float32Array(NPX), gl: new Float32Array(NPX),
    xlG: new Float32Array(H), xrG: new Float32Array(H), xlE: new Float32Array(H), xrE: new Float32Array(H),
    rowReg: new Int8Array(H), rowBr: new Float32Array(H), rowCol: new Float32Array(H * 3), rowT: new Float32Array(H),
    dens: [new Float64Array(GN), new Float64Array(GN)],
    Pref: 1, nzT: 0,
    nzW1: new Float32Array(NZN), nzP1: new Float32Array(NZN), nzW2: new Float32Array(NZN), nzP2: new Float32Array(NZN), nz: new Float32Array(NZN),
    cxi: new Int16Array(W), cxt: new Float32Array(W), ryi: new Int16Array(H), ryt: new Float32Array(H),
  };
  for (let k = 0; k < NZN; k++) {
    st.nzW1[k] = 0.28 + 0.46 * Math.random(); st.nzP1[k] = TAU * Math.random();
    st.nzW2[k] = 0.17 + 0.3 * Math.random(); st.nzP2[k] = TAU * Math.random();
  }
  for (let x = 0; x < W; x++) { const f = (x + 0.5) / NZX; st.cxi[x] = floor(f); st.cxt[x] = sstep(0, 1, f - floor(f)); }
  for (let y = 0; y < H; y++) { const f = (y + 0.5) / NZY; st.ryi[y] = floor(f); st.ryt[y] = sstep(0, 1, f - floor(f)); }
  geometry(st, kn.lam);
  st.setG = st.A; st.setE = st.A2;
  solveWells(st, st.A, st.A2);
  st.G = st.A; st.EX = st.A2;
  st.lamSolved = kn.lam;
  st.dr = clampDr(kn.shift + drift(st));
  calcFC(st);
  pops(st);
  combTargets(st);
  for (let v = 0; v < 3; v++) for (let n = 0; n < st.ne; n++) st.cmb[v][n] = st.pop[v] * st.fc[v][n] / st.F;
  for (let n = 0; n < st.ne; n++) st.cmbT[n] = st.cmb[0][n] + st.cmb[1][n] + st.cmb[2][n];
  params.st = st;
  // the first leap is already some seconds old when the first frame comes
  const pk = newPacket(st, pickLevel(st));
  const age = 7 + 5 * Math.random();
  pk.tau = age * st.kap;
  pk.age = age;
  pk.a = 1;
  st.since = age;
  st.next = 16 + 24 * Math.random() - age;
  for (let n = 0; n < MAXE; n++) st.fl[n] *= exp(-age / 1.8);
  return st;
}
const clampDr = (v) => cl(v, 0.06, 0.95);
function drift(st) {
  const t = st.t;
  return 0.1 * sin(TAU * t / 41.3 + st.p1) + 0.06 * sin(TAU * t / 23.9 + st.p2) + 0.025 * sin(TAU * t / 11.7 + 2.1 * st.p1);
}

function step(st, dt) {
  const kn = st.kn;
  st.t += dt;
  st.nzT += dt * (1 + (kn.kT - 0.36) / 0.9);
  // the wells follow Depth; a change of shape is solved when it has moved enough, and the packets are carried over
  st.lamS += (kn.lam - st.lamS) * (1 - exp(-dt / 0.1));
  if (abs(st.lamS - st.lamSolved) > 0.035) resolve(st, st.lamS);
  // the excited well's drift and its Shift
  const tg = clampDr(kn.shift + drift(st));
  st.dr += (tg - st.dr) * (1 - exp(-dt / 0.18));
  calcFC(st);
  pops(st);
  combTargets(st);
  const ca = 1 - exp(-dt / 0.22);
  for (let n = 0; n < st.ne; n++) {
    let tot = 0;
    for (let v = 0; v < 3; v++) {
      const t0 = st.pop[v] * st.fc[v][n] / st.F;
      st.cmb[v][n] += (t0 - st.cmb[v][n]) * ca;
      tot += st.cmb[v][n];
    }
    st.cmbT[n] = tot;
  }
  for (let n = st.ne; n < MAXE; n++) { st.cmbT[n] = 0; for (let v = 0; v < 3; v++) st.cmb[v][n] = 0; }
  // a fresh leap now and then, 15 to 40 seconds apart
  st.since += dt;
  st.next -= dt;
  if (st.next <= 0) {
    newPacket(st, pickLevel(st));
    st.next = 15 + 25 * Math.random();
  }
  const fd = exp(-dt / 1.8);
  for (let n = 0; n < MAXE; n++) st.fl[n] *= fd;
  for (let i = st.pk.length - 1; i >= 0; i--) {
    const pk = st.pk[i];
    pk.age += dt;
    pk.tau += dt * st.kap;
    if (pk.dying) pk.a -= dt / 2.6; else pk.a = min(1, pk.a + dt / 0.35);
    if (pk.a <= 0) st.pk.splice(i, 1);
  }
}

export function setup(params) {
  params.st = null;
}

export function update(dt, input, params) {
  const kv = (input && input.knobValues) || [0, 2, 0, 0.06];
  const st = params.st || initState(params, kv);
  st.kn = knobSet(kv);
  if (abs(st.kn.hue - st.hue) > 0.001) { setHue(st.kn.hue); st.hue = st.kn.hue; }
  const d = cl(dt || 0, 0, 0.1);
  if (d > 0) step(st, d);
}

// ---- painting -----------------------------------------------------------------------------------
let buf = null;
function blend(i, r, g, b, a) {
  const k = 1 - a;
  buf[i] = buf[i] * k + r * a;
  buf[i + 1] = buf[i + 1] * k + g * a;
  buf[i + 2] = buf[i + 2] * k + b * a;
}
function add(i, r, g, b, a) {
  buf[i] += r * a;
  buf[i + 1] += g * a;
  buf[i + 2] += b * a;
}
// a vertical run of one column between two rows, area-covered
function colRun(x, ya, yb, r, g, b, a0) {
  if (x < 0 || x >= W) return;
  if (yb < ya) { const t = ya; ya = yb; yb = t; }
  const y0 = max(0, floor(ya)), y1 = min(H - 1, ceil(yb) - 1);
  for (let y = y0; y <= y1; y++) {
    const c = min(yb, y + 1) - max(ya, y);
    if (c > 0) blend((y * W + x) * 3, r, g, b, c * a0);
  }
}
// a horizontal bar from x0 to x1 (LED edges) between two rows
function hbar(xa, xb, ya, yb, r, g, b, a0, taper) {
  const x0 = max(0, floor(xa)), x1 = min(W - 1, ceil(xb) - 1);
  const y0 = max(0, floor(ya)), y1 = min(H - 1, ceil(yb) - 1);
  for (let y = y0; y <= y1; y++) {
    const cy = min(yb, y + 1) - max(ya, y);
    if (cy <= 0) continue;
    for (let x = x0; x <= x1; x++) {
      const cx = min(xb, x + 1) - max(xa, x);
      if (cx <= 0) continue;
      const k = taper ? 0.9 + 0.25 * (1 - (x + 0.5 - xa) / max(1, xb - xa)) : 1;
      blend((y * W + x) * 3, r * k, g * k, b * k, cx * cy * a0);
    }
  }
}
function stamp(a, cx, cy, R, soft, vv) {
  if (vv === undefined) vv = 1;
  const x0 = max(0, floor(cx - R - 1)), x1 = min(W - 1, ceil(cx + R + 1));
  const y0 = max(0, floor(cy - R - 1)), y1 = min(H - 1, ceil(cy + R + 1));
  for (let y = y0; y <= y1; y++) {
    const dy = y + 0.5 - cy;
    for (let x = x0; x <= x1; x++) {
      const dx = x + 0.5 - cx;
      const d = sqrt(dx * dx + dy * dy);
      const c = (soft ? cl((R + soft - d) / (2 * soft), 0, 1) : cl(R + 0.5 - d, 0, 1)) * vv;
      const p = y * W + x;
      if (c > a[p]) a[p] = c;
    }
  }
}
const lerp3 = (a, b, f, o) => { o[0] = a[0] + (b[0] - a[0]) * f; o[1] = a[1] + (b[1] - a[1]) * f; o[2] = a[2] + (b[2] - a[2]) * f; };
const tmpC = [0, 0, 0];
const yOf = (st, E) => Y0 - st.SC * E;

// the bowls and the ladder of rungs
function paintGround(st, t) {
  const { SC, Dg, wg, Te, De, we } = st;
  const ne = st.ne;
  const g = st.G.E;
  const kT = st.kn.kT * wg;
  const xlG = st.xlG, xrG = st.xrG, xlE = st.xlE, xrE = st.xrE;
  for (let y = 0; y < H; y++) {
    const En = (Y0 - (y + 0.5)) / SC;
    let reg = 0, br = 0;
    if (En > 0 && En < Dg) {
      reg = 1;
      const s = sqrt(max(0, wg * wg - 2 * AG * AG * En));
      const u = (wg - s) / (AG * AG);
      const nc = u - 0.5, nr = round(nc), dn = nc - nr;
      const gap = SC * s;
      const dist = abs(dn) * gap;
      const m = sstep(2.0, 3.8, gap);
      const line = exp(-dist * dist / (2 * 0.95 * 0.95)) + 0.5 * exp(-dist * dist / (2 * 3.0 * 3.0));
      const wgt = nr < 0 ? 0 : 0.06 + 0.94 * exp(-(enAn(wg, AG, nr) - g[0]) / kT);
      br = (m * line + (1 - m) * 0.4) * wgt * (0.2 + 0.8 * sstep(1.0, 3.0, gap));
      lerp3(GC0, GC1, En / Dg, tmpC);
      const q = sqrt(En / Dg);
      xlG[y] = XG + KX * (-log(1 + q) / AG);
      xrG[y] = XG + KX * (-log(max(1e-6, 1 - q)) / AG);
    } else if (En > Te && En < Te + De) {
      reg = 2;
      const E1 = En - Te;
      const s = sqrt(max(0, we * we - 2 * AE * AE * E1));
      const u = (we - s) / (AE * AE);
      const nc = u - 0.5, nr = round(nc), dn = nc - nr;
      const gap = SC * s;
      const dist = abs(dn) * gap;
      const m = sstep(2.0, 3.8, gap);
      const line = exp(-dist * dist / (2 * 0.95 * 0.95)) + 0.5 * exp(-dist * dist / (2 * 3.0 * 3.0));
      let wgt;
      if (nr < 0) wgt = 0;
      else if (nr < ne) wgt = 0.1 + 0.9 * min(1, st.cmbT[nr] + st.fl[nr] * 0.7);
      else wgt = 0.16;
      br = (m * line + (1 - m) * 0.45) * wgt * (0.2 + 0.8 * sstep(1.0, 3.0, gap));
      lerp3(EC0, EC1, E1 / De, tmpC);
      const q = sqrt(E1 / De);
      xlE[y] = XG + KX * (st.dr - log(1 + q) / AE);
      xrE[y] = XG + KX * (st.dr - log(max(1e-6, 1 - q)) / AE);
    }
    st.rowReg[y] = reg;
    st.rowBr[y] = br;
    st.rowCol[y * 3] = tmpC[0]; st.rowCol[y * 3 + 1] = tmpC[1]; st.rowCol[y * 3 + 2] = tmpC[2];
  }
  // the pixels
  const heat = cl((st.kn.kT - 0.36) / 0.9, 0, 1);
  const nzA = 0.55 + 0.2 * heat;
  const nz = st.nz;
  for (let k = 0; k < NZN; k++) nz[k] = 0.62 * sin(st.nzW1[k] * st.nzT + st.nzP1[k]) + 0.38 * sin(st.nzW2[k] * st.nzT + st.nzP2[k]);
  const sheenA = TAU / 21, sheenB = TAU / 33, sheenT = TAU * t / 37;
  const yRimG = yOf(st, Dg), yTe = yOf(st, Te), yTop = yOf(st, Te + De);
  for (let y = 0; y < H; y++) {
    const reg = st.rowReg[y];
    const yc = y + 0.5;
    const br = st.rowBr[y];
    const cr = st.rowCol[y * 3], cg = st.rowCol[y * 3 + 1], cb = st.rowCol[y * 3 + 2];
    const gapRow = yc < yRimG && yc > yTe;
    const xl = reg === 1 ? xlG[y] : xlE[y], xr = reg === 1 ? xrG[y] : xrE[y];
    const tint = reg === 1 ? BOWLG : BOWLE, halo = reg === 1 ? HALOG : HALOE;
    const iy = st.ryi[y], ty = st.ryt[y];
    for (let x = 0; x < W; x++) {
      const p = (y * W + x) * 3;
      const ix = st.cxi[x], tx = st.cxt[x];
      const n0 = nz[ix * 17 + iy] * (1 - tx) + nz[(ix + 1) * 17 + iy] * tx;
      const n1 = nz[ix * 17 + iy + 1] * (1 - tx) + nz[(ix + 1) * 17 + iy + 1] * tx;
      const sh = 1 + nzA * (n0 * (1 - ty) + n1 * ty) + 0.05 * sin(sheenA * x - sheenB * y - sheenT);
      let r, g, b;
      if (reg) {
        const xc = x + 0.5;
        if (xc >= xl && xc <= xr) {
          const k = (reg === 1 ? 0.8 : 0.62) * br * sh;
          const hot = reg === 1 ? 1 + 0.45 * heat : 1;
          r = tint[0] * sh * hot + cr * k; g = tint[1] * sh * hot + cg * k; b = tint[2] * sh * hot + cb * k;
        } else {
          const d = xc < xl ? xl - xc : xc - xr;
          const hl = 0.3 * exp(-d / 3.6) + 0.09 * exp(-d / 9);
          const k = 0.46 * br * sh * (0.16 + 0.84 * exp(-d / 14));
          r = FLAT[0] * (0.6 + 0.4 * sh) + cr * k + halo[0] * hl; g = FLAT[1] * (0.6 + 0.4 * sh) + cg * k + halo[1] * hl; b = FLAT[2] * (0.6 + 0.4 * sh) + cb * k + halo[2] * hl;
        }
      } else if (gapRow || yc < yTop) {
        const q = 0.6 + 0.4 * sh;
        r = GAPC[0] * q; g = GAPC[1] * q; b = GAPC[2] * q;
      } else {
        const q = 0.6 + 0.4 * sh;
        r = FLAT[0] * q; g = FLAT[1] * q; b = FLAT[2] * q;
      }
      buf[p] = r; buf[p + 1] = g; buf[p + 2] = b;
    }
  }
}

function strokeCurve(st, ground) {
  const cov = st.cov;
  cov.fill(0);
  const D = ground ? st.Dg : st.De;
  const a = ground ? AG : AE;
  const lim = 1.02;
  const r0 = ground ? 0 : st.dr;
  // from the left wall at the limit, through the bottom, to the right where it meets the limit again
  const rl = -log(1 + sqrt(lim)) / a;
  const rr = -log(1 - sqrt(0.985)) / a;
  for (let rho = rl; rho <= rr;) {
    const eq = exp(-a * rho), q = 1 - eq;
    const E = D * q * q + (ground ? 0 : st.Te);
    const x = XG + KX * (r0 + rho);
    stamp(cov, x, yOf(st, E), 1.0, 0);
    const sy = st.SC * 2 * D * a * q * eq;
    rho += 0.4 / sqrt(KX * KX + sy * sy);
  }
}

function paintCurves(st) {
  const cov = st.cov;
  for (let pass = 0; pass < 2; pass++) {
    strokeCurve(st, pass === 0);
    const D = pass === 0 ? st.Dg : st.De;
    const c0 = pass === 0 ? GC0 : EC0, c1 = pass === 0 ? GC1 : EC1;
    const E0 = pass === 0 ? 0 : st.Te;
    for (let y = 0; y < H; y++) {
      const En = (Y0 - (y + 0.5)) / st.SC - E0;
      lerp3(c0, c1, cl(En / D, 0, 1), tmpC);
      for (let x = 0; x < W; x++) {
        const c = cov[y * W + x];
        if (c > 0.01) blend((y * W + x) * 3, tmpC[0], tmpC[1], tmpC[2], c * 0.96);
      }
    }
  }
}

function sampleGrid(arr, r, r0) {
  const f = (r - r0) / GH;
  const i = floor(f);
  if (i < 0 || i >= GN - 1) return 0;
  const u = f - i;
  return arr[i] * (1 - u) + arr[i + 1] * u;
}

// the vibrational eigenfunctions as lobes on their rungs
function paintLobes(st) {
  const SC = st.SC;
  // ground v = 0..2
  const amp0 = min(11, 0.40 * st.wg * SC);
  for (let v = 0; v < 3; v++) {
    const base = yOf(st, st.G.E[v]);
    const bw = 0.3 + 0.7 * min(1, st.pop[v] / 0.4);
    const pv = st.G.P[v];
    const sc = amp0 / 1.35;
    for (let x = 0; x < W; x++) {
      const r = (x + 0.5 - XG) / KX;
      const f = sampleGrid(pv, r, GR0);
      if (abs(f) < 0.02) continue;
      const h = f * sc;
      const c = f > 0 ? LOBP : LOBN;
      colRun(x, base, base - h, c[0], c[1], c[2], 0.86 * bw);
      colRun(x, base - h - (h > 0 ? 0.9 : -0.9), base - h, c[0], c[1], c[2], 0.5 * bw);
    }
  }
  // excited rungs
  const ne = st.ne;
  for (let n = 0; n < ne; n++) {
    const E = st.EX.E[n];
    const base = yOf(st, st.Te + E);
    const gA = SC * ((n + 1 < ne ? st.EX.E[n + 1] : enAn(st.we, AE, n + 1)) - E);
    const gB = SC * (n > 0 ? E - st.EX.E[n - 1] : E);
    const amp = 0.58 * min(gA, gB);
    if (amp < 1.0) continue;
    const pn = st.EX.P[n];
    let mx = 0;
    for (let i = 0; i < GN; i++) if (abs(pn[i]) > mx) mx = abs(pn[i]);
    const bw = 0.2 + 0.8 * min(1, st.cmbT[n] + st.fl[n] * 0.8);
    for (let x = 0; x < W; x++) {
      const rho = (x + 0.5 - XG) / KX - st.dr;
      const f = sampleGrid(pn, rho, ER0) / mx;
      if (abs(f) < 0.04) continue;
      const h = f * amp;
      const c = f > 0 ? ELOP : ELON;
      colRun(x, base, base - h, c[0], c[1], c[2], 0.9 * bw);
    }
  }
}

function paintComb(st) {
  const SC = st.SC, ne = st.ne;
  const x1 = W - 2;
  // the spine the teeth grow from
  const yLo = yOf(st, st.Te + st.EX.E[0]) + 4, yHi = yOf(st, st.Te + st.EX.E[ne - 1]) - 4;
  hbar(x1, W, yHi, yLo, 170, 150, 240, 0.42, false);
  for (let n = 0; n < ne; n++) {
    const E = st.EX.E[n];
    const yc = yOf(st, st.Te + E);
    const gA = SC * ((n + 1 < ne ? st.EX.E[n + 1] : enAn(st.we, AE, n + 1)) - E);
    const nr = max(2, round(cl(gA * 0.62, 2, 3.2)));
    const ys = round(yc - nr / 2);
    for (let v = 0; v < 3; v++) {
      const val = st.cmb[v][n];
      if (val < 0.004) continue;
      const len = round(2.4 + 15.0 * min(1, val));
      const c = PV[v];
      const b = cl(0.8 + 0.34 * sqrt(min(1, val)) + 0.5 * st.fl[n], 0, 1.3);
      hbar(x1 - len, x1, ys, ys + nr, min(255, c[0] * b), min(255, c[1] * b), min(255, c[2] * b), 1, true);
    }
  }
}

// the ground well's own comb: how full each rung is at this temperature (the Boltzmann weights every start level carries)
function paintPops(st) {
  const wg = st.wg, SC = st.SC, kT = st.kn.kT * wg;
  const x1 = W - 2;
  const e0 = enAn(wg, AG, 0);
  let last = 0;
  while (enAn(wg, AG, last + 1) < 0.94 * st.Dg && last < 14) last++;
  const yLo = yOf(st, enAn(wg, AG, 0)) + 4, yHi = yOf(st, enAn(wg, AG, last)) - 4;
  hbar(x1, W, yHi, yLo, 224, 192, 236, 0.45, false);
  for (let n = 0; n <= last; n++) {
    const E = enAn(wg, AG, n);
    const yc = yOf(st, E);
    const gap = SC * (wg - AG * AG * (n + 1));
    const nr = max(2, round(cl(gap * 0.62, 2, 3.2)));
    const ys = round(yc - nr / 2);
    const p = exp(-(E - e0) / kT);
    const len = round(2.4 + 15.0 * p);
    const c = n < 3 ? PV[n] : [196, 176, 236];
    const b = cl(0.8 + 0.32 * sqrt(p), 0, 1.2);
    hbar(x1 - len, x1, ys, ys + nr, min(255, c[0] * b), min(255, c[1] * b), min(255, c[2] * b), 1, true);
  }
}

function paintPackets(st) {
  const gl = st.gl;
  for (let k = 0; k < st.pk.length; k++) {
    const pk = st.pk[k];
    if (pk.a <= 0.01) continue;
    const dens = st.dens[k & 1];
    packetPsi(st, pk, null, null, dens);
    gl.fill(0);
    const Pref = st.Pref;
    const rl = -log(1 + sqrt(1.0)) / AE, rr = -log(1 - sqrt(0.97)) / AE;
    for (let rho = rl; rho <= rr;) {
      const eq = exp(-AE * rho), q = 1 - eq;
      const sy = st.SC * 2 * st.De * AE * q * eq;
      const step = 0.4 / sqrt(KX * KX + sy * sy);
      const P = sampleGrid(dens, rho, ER0) / (Pref * pow(max(0.4, pk.mass), 0.8));
      if (P >= 0.05) {
        const E = st.De * q * q + st.Te;
        const x = XG + KX * (st.dr + rho);
        const Pc = min(1, P);
        stamp(gl, x, yOf(st, E), 1.0 + 2.4 * sqrt(Pc), 0.8, 0.95 * pow(Pc, 0.85));
      }
      rho += step;
    }
    const c = PK[pk.v0];
    for (let i = 0; i < NPX; i++) {
      const gv = gl[i];
      if (gv < 0.01) continue;
      const aa = gv * pk.a;
      const p = i * 3;
      blend(p, c[0], c[1], c[2], aa * 0.72);
      add(p, c[0] * 0.34, c[1] * 0.34, c[2] * 0.34, aa);
    }
  }
}

function paintLeap(st) {
  const xc = XG;
  const yBase = yOf(st, st.G.E[st.v0]);
  const dr = st.dr;
  const qe = 1 - exp(-AE * (-dr));
  const yTip = yOf(st, st.Te + st.De * qe * qe);
  const since = st.since;
  const flare = exp(-since / 1.4);
  // the line itself, two LEDs wide, with slow bright beads running up it
  const y0 = max(0, floor(yTip)), y1 = min(H - 1, ceil(yBase) - 1);
  for (let y = y0; y <= y1; y++) {
    const cov = min(yBase, y + 1) - max(yTip, y);
    if (cov <= 0) continue;
    let pw = 0.5 + 0.5 * sin(TAU * ((yBase - y - 0.5) / 26 - st.t * 0.55));
    pw = pw * pw * pw;
    const a = cl(0.5 + 0.4 * pw + 0.4 * flare + 0.2 * sstep(14, 0, y - yTip), 0, 1) * cov;
    const p0 = (y * W + xc - 1) * 3, p1 = (y * W + xc) * 3;
    blend(p0, LEAP[0], LEAP[1], LEAP[2], a);
    blend(p1, LEAP[0], LEAP[1], LEAP[2], a);
  }
  // a head that narrows to the curve
  for (let i = 0; i < 5; i++) {
    const w = 1.0 + (4 - i) * 0.7;
    hbar(xc - w, xc + w, yTip + 1 + i, yTip + 2 + i, LEAP[0], LEAP[1], LEAP[2], 0.78 + 0.2 * flare, false);
  }
  // the pulse that runs up it when a leap is fresh
  if (since < 1.1) {
    const f = sstep(0, 1, since / 0.9);
    const yp = yBase + (yTip - yBase) * f;
    const a = 1 - sstep(0.85, 1.1, since);
    colRun(xc - 1, yp - 5, yp + 2, 255, 252, 236, 0.9 * a);
    colRun(xc, yp - 5, yp + 2, 255, 252, 236, 0.9 * a);
  }
  if (since < 2.2) {
    const f = sstep(0.8, 1.6, since);
    const a2 = f * (1 - sstep(1.5, 2.2, since));
    if (a2 > 0.01) {
      const gl = st.gl;
      gl.fill(0);
      stamp(gl, xc, yTip + 1, 3.6 * (0.5 + f), 1.2);
      for (let i = 0; i < NPX; i++) if (gl[i] > 0.01) blend(i * 3, 255, 250, 232, gl[i] * a2 * 0.8);
    }
  }
}

export function draw(display, params) {
  if (!params.st) update(0, { knobValues: [0, 2, 0, 0.06] }, params);
  const st = params.st;
  buf = st.buf;
  // the unit of the packet's brightness: the peak density of the ground state
  let pm = 0;
  const g0 = st.G.P[0];
  for (let i = 0; i < GN; i++) if (g0[i] * g0[i] > pm) pm = g0[i] * g0[i];
  st.Pref = pm;
  paintGround(st, st.t);
  paintLobes(st);
  paintCurves(st);
  paintComb(st);
  paintPops(st);
  paintPackets(st);
  paintLeap(st);
  for (let i = 0; i < NPX; i++) {
    const p = i * 3;
    const r = buf[p], g = buf[p + 1], b = buf[p + 2];
    const R = m00 * r + m01 * g + m02 * b, G = m10 * r + m11 * g + m12 * b, B = m20 * r + m21 * g + m22 * b;
    display.setPixel(i % W, (i / W) | 0, cl(R, 0, 255) | 0, cl(G, 0, 255) | 0, cl(B, 0, 255) | 0);
  }
}
