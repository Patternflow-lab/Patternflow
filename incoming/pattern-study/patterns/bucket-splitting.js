// ===== Patternflow pattern =====
// Title:   Bucket Splitting
// Family:  rfbucket
// Idea:    A cloud of particles circles in the well of a synchrotron's RF bucket, phase across the panel and energy up it, and as harmonics of the RF are ramped in the well opens into several and the cloud is pulled apart into as many bunches, or, ramped too fast, shears into rainbow spiral filaments.
// Author:  patternflow-lab
// Date:    2026-12-02
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: longitudinal phase stability and the RF bucket (Vladimir Veksler, 1944; Edwin McMillan, 1945), synchrotron oscillation and the separatrix, and bunch splitting by adiabatic harmonic ramps in the CERN Proton Synchrotron (Roland Garoby and colleagues, 2000s, for the LHC beams), from memory
// Round:   313
// ===============================
// @matrix 64x128
// @knobs Hue=0..1, Ramp=0..4, Harmonic=-1..1, Spread=0..1
//
// Knob 1: Hue. 0 to 1, opening at 0. Adds the knob to a base hue of 0.52, so the knob turns the picture once round the wheel and 0 is cyan. A particle keeps the hue of where it started, up to 0.24 of a turn either side of the base by its angle round its well and 0.1 more by how far out it began, so a sheared cloud is a rainbow of filaments, and every 10 to 32 s a patch of the cloud is dyed a hue 0.22 to 0.5 away. A colour wave of 0.07 and 0.05 runs through the cloud by energy, over 32 and 54 s. The palette also swings by 0.16 and 0.07 of a turn over 174 and 62 s, the haze by 0.14 over 257 s. At the opening the cloud runs from green through cyan to violet and pink, inside a violet separatrix.
// Knob 2: Ramp. 0 to 4, opening at 2. How fast the RF programme moves between well shapes. The programme clock runs at 0.12 + exp(1.15 (K - 2)) of real time: 0.22 at 0, 0.43 at 1, 1.1 at 2, 3.6 at 3 and 10 at 4. A ramp takes 7 to 17 programme seconds, a hold 4 to 12 and a phase jump 2 to 4, so at the opening a ramp lasts 6 to 15 s against 3.9 s for a turn round a two-well bucket: the cloud breathes and sheds filaments. At 1 a ramp takes 17 to 39 s and a split is nearly clean. At 3 it takes 2 to 4.7 s and at 4 under 2 s, a sudden change that winds the cloud into spirals. At 0 a bucket stays 18 to 55 s between ramps of 33 to 76 s. The particles keep their pace, and the RF voltage breathes by 13 and 9 percent over 24 and 57 s while its phase wanders by 0.26 and 0.17 rad over 41 and 98 s, so a held bucket still stirs its bunch.
// Knob 3: Harmonic. -1 to 1, opening at 0. Which number of wells the programme picks next, the one it is in being picked 0.4 times as often. The chance of one to four wells is 8, 86, 5 and 0.5 percent at -1, 25, 41, 26 and 7 at 0, and 13, 7, 50 and 31 at 1. A bucket of n wells is a potential about 2 to 3 deep whose main term is cos(n phase): two wells are the fundamental against 0.6 to 1.55 of its second harmonic, three and four are the third and fourth harmonic with a little of the first, so the wells sit at +-80 degrees, at 0 and +-120, at +-45 and +-135. A bunch circles in 5.7, 3.9, 2.1 and 1.7 s in one to four wells.
// Knob 4: Spread. 0 to 1, opening at 0.06. The emittance of the cloud. Fresh particles are drawn from a thermal bunch whose energy spread is 0.16 + 1.07 sqrt(K) scaled units, 4 rows at 0, 11 at the opening, 19 at 0.25 and 33 at 1, where the cloud fills the bucket, about 120 rows high, and shows the whole fish. The friction and kicks hold the cloud at that temperature too, over about three minutes, and each particle is drawn again once in 100 s on average. At 0 two tight bunches ring with light on their orbits, at the opening a bunch is a bright core in a halo with spiral arms, and at 1 the cloud is a field of light with the wells as bands.
//
// The model. 3400 test particles (phase, energy), 4 symplectic Euler turns a frame: the energy takes a kick of minus the slope of the potential, then the phase moves by the energy. The potential is U = sum for h = 1 to 4 of A_h cos h(phase - s) + B_h sin h(phase - s), where s, the phase of the RF, jumps and wanders. The panel is one RF period wide (10.2 LED a radian), the energy up it 26.7 rows a unit, the rim at +-2.4. The separatrix is the level set of H = energy squared over 2 plus U through each hill of U (a fish for one well, a figure of eight for two), drawn 2 LED wide; the haze is the same H, so the wells show before the particles feel them.
// The cloud feels a gentle friction, 0.006 per scaled time (175 s for an orbit's energy to fall by e), with kicks of the same temperature. A hundredth of the particles a second is drawn afresh, by exp(-(U - U_well) / T) across the wells, and any that reach the rim at once, so the cloud never leaks away. A fresh bunch is drawn 1.45 to 2 times too long and 0.75 too tall for its well, so it breathes.
// The picture. Each particle splats a gaussian of sigma 1.12 LED, wrapped across the left and right edge, and half the light is blurred by a 1-2-1 kernel. The density goes through x to the 0.78 relative to the busiest 70 LED; the colour is the particles' mean, pushed from grey and whitened by up to 60 percent in a full core. The haze carries six drifting plane waves of 29 to 71 LED and 33 to 79 s that tint it in patches. They have no physics behind them, and neither has the colour wave through the cloud: they are the slow clocks of the two biggest masses.

const W = 64, H = 128, NPX = W * H;
const { floor, min, max, abs, exp, log, sqrt, sin, cos, atan2, pow, tanh, PI } = Math;
const TAU = 2 * PI;
const cl = (v, a, b) => (v < a ? a : v > b ? b : v);
const sstep = (a, b, x) => {
  const t = cl((x - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};

const N = 3400;                 // test particles
const M = 512;                  // nodes of the force table round one RF period
const NH = 4;                   // harmonics of the RF
const DLIM = 2.4;               // energy deviation at the top and bottom edge, scaled units
const PXD = (H / 2) / DLIM;     // rows a unit of energy deviation is
const PXR = W / TAU;            // columns a radian of RF phase is
const RATE = 0.95;              // scaled time a second of panel
const SUB = 4;                  // symplectic turns a frame
const GAMMA = 0.006;            // damping of the energy deviation, per scaled time
const REINJ = 0.01;             // chance a second that a particle is drawn again from the bunch
const SPL = 1.12;               // splat sigma, LED
const TAPS = 8;
const NWV = 6;                  // drifting waves of the haze
const MISM = 1.45;              // least stretch of a fresh bunch in phase, so it breathes
const DEPTH = [0, 2.65, 2.55, 2.35, 2.15];   // depth of the potential for one to four wells

const F32 = (n) => new Float32Array(n);
function rnd(st) {
  let t = (st.rs = (st.rs + 0x6d2b79f5) >>> 0);
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}
function gauss(st) {
  return (rnd(st) + rnd(st) + rnd(st) - 1.5) * 2;
}

// hue wheel as a table
const PAL = F32(360 * 3);
(function () {
  for (let i = 0; i < 360; i++) {
    const h = (i / 360) * 6, k = floor(h) % 6, f = h - floor(h);
    const s = 0.86, v = 1, p = v * (1 - s), q = v * (1 - f * s), t = v * (1 - (1 - f) * s);
    const r = k === 0 || k === 5 ? v : k === 1 ? q : k === 4 ? t : p;
    const g = k === 1 || k === 2 ? v : k === 0 ? t : k === 3 ? q : p;
    const b = k === 3 || k === 4 ? v : k === 2 ? t : k === 5 ? q : p;
    PAL[i * 3] = r; PAL[i * 3 + 1] = g; PAL[i * 3 + 2] = b;
  }
})();

export function setup(params) {
  const st = {
    init: false, time: 0, rs: (Math.random() * 4294967296) >>> 0,
    k: [0, 2, 0, 0.06], ks: [0, 2, 0, 0.06],
    phi: F32(N), del: F32(N), hue: F32(N),
    // the force table
    CT: [], ST: [], U: F32(M + 1), F: F32(M + 1), BM: F32(M + 1), BP: F32(M + 1), BW: F32(M + 1),
    hills: [], hillU: [],
    // the programme
    A: [0, 0, 0, 0], B: [0, 0, 0, 0], shift: 0,
    w0: null, w1: null, mode: 'hold', pc: 0, tEnd: 0, tStart: 0, tr: 1, vs: 1,
    sig: 0.4, acc: 0, nCur: 1, tagAt: 6,
    // the picture
    D: F32(NPX), R: F32(NPX), G: F32(NPX), Bl: F32(NPX),
    colU: F32(W), colF: F32(W), rowH: F32(H), rowD: F32(H),
    pk: 0, ph: [], dtl: 1 / 30,
  };
  for (let h = 1; h <= NH; h++) {
    const c = F32(M + 1), s = F32(M + 1);
    for (let m = 0; m <= M; m++) {
      const a = h * (-PI + (m * TAU) / M);
      c[m] = cos(a); s[m] = sin(a);
    }
    st.CT.push(c); st.ST.push(s);
  }
  for (let i = 0; i < 8; i++) st.ph.push(rnd(st) * TAU);
  // six plane waves that drift over the haze: wavelength 29 to 71 LED, period 33 to 79 s, at random angles
  st.wv = [];
  const wl = [29, 37, 45, 53, 63, 71], wp = [33.1, 37.7, 44.9, 53.1, 61.7, 79.3];
  for (let j = 0; j < NWV; j++) {
    const th = rnd(st) * TAU;
    st.wv.push({ kx: (TAU / wl[j]) * cos(th), ky: (TAU / wl[j]) * sin(th), om: (TAU / wp[j]) * (rnd(st) < 0.5 ? -1 : 1), p: rnd(st) * TAU });
  }
  st.WSX = F32(NWV * W); st.WCX = F32(NWV * W); st.WSY = F32(NWV * H); st.WCY = F32(NWV * H);
  params.st = st;
}

// ---- the RF programme
// amplitude c of the cos term with sign (positive: a well at phase 0) and a phase offset e: U = -c cos(h phi + e)
function waypoint(st, n) {
  const c = [0, 0, 0, 0], e = [0, 0, 0, 0];
  const r = () => rnd(st);
  if (n === 1) {
    c[0] = 1; c[1] = -0.04 + 0.1 * r(); e[1] = (r() - 0.5) * 1.2;
  } else if (n === 2) {
    c[0] = 1; c[1] = -(0.6 + 0.95 * r()); e[1] = (r() - 0.5) * 0.5;
  } else if (n === 3) {
    c[2] = 1; c[0] = -0.1 + 0.35 * r(); c[1] = (r() - 0.5) * 0.2; e[2] = (r() - 0.5) * 0.6;
  } else {
    c[3] = -1; c[0] = (r() - 0.5) * 0.2; c[1] = -0.1 + 0.4 * r(); e[3] = (r() - 0.5) * 0.4;
  }
  const A = [0, 0, 0, 0], B = [0, 0, 0, 0];
  for (let h = 0; h < NH; h++) { A[h] = -c[h] * cos(e[h]); B[h] = c[h] * sin(e[h]); }
  // scale to the depth of the well
  let lo = 1e9, hi = -1e9;
  for (let i = 0; i < 96; i++) {
    const p = -PI + (i * TAU) / 96;
    let u = 0;
    for (let h = 0; h < NH; h++) u += A[h] * cos((h + 1) * p) + B[h] * sin((h + 1) * p);
    if (u < lo) lo = u;
    if (u > hi) hi = u;
  }
  const sc = (DEPTH[n] * (0.88 + 0.24 * r())) / (hi - lo);
  for (let h = 0; h < NH; h++) { A[h] *= sc; B[h] *= sc; }
  return { A, B, n, s: 0 };
}

function pickN(st) {
  const k3 = st.ks[2];
  const w = [0, 0.26 * exp(-0.4 * abs(k3)), 0.42 * exp(-1.5 * k3), 0.24 * exp(1.0 * k3) + 0.03, 0.07 * exp(1.8 * k3)];
  w[st.nCur] *= 0.4;
  let t = w[1] + w[2] + w[3] + w[4], x = rnd(st) * t;
  for (let n = 1; n <= 4; n++) { x -= w[n]; if (x <= 0) return n; }
  return 2;
}

function startRamp(st) {
  const kick = rnd(st) < 0.3;
  let w1;
  if (kick) {
    w1 = { A: st.w0.A.slice(), B: st.w0.B.slice(), n: st.w0.n, s: 0 };
    let s = (0.5 + 0.8 * rnd(st)) * (rnd(st) < 0.5 ? -1 : 1);
    if (abs(st.w0.s + s) > 1.5) s = -s;
    w1.s = st.w0.s + s;
    st.tr = 3 * (0.7 + 0.6 * rnd(st));
  } else {
    const n = pickN(st);
    w1 = waypoint(st, n);
    w1.s = rnd(st) < 0.4 ? (rnd(st) - 0.5) * 0.5 : 0;
    st.tr = 12 * (0.6 + 0.8 * rnd(st));
  }
  st.w1 = w1;
  st.mode = 'ramp';
  st.tStart = st.pc;
}

function progStep(st, dt) {
  const k2 = st.ks[1];
  const vt = 0.12 + exp(1.15 * (k2 - 2));
  st.vs += (vt - st.vs) * (1 - exp(-dt / 0.6));
  st.pc += dt * st.vs;
  if (st.mode === 'hold' && st.pc >= st.tEnd) startRamp(st);
  let u = 0;
  if (st.mode === 'ramp') {
    u = (st.pc - st.tStart) / st.tr;
    if (u >= 1) {
      st.w0 = st.w1; st.nCur = st.w1.n; st.mode = 'hold'; st.tEnd = st.pc + 4 + 8 * rnd(st);
      u = 0;
    }
  }
  const e = st.mode === 'ramp' ? u * u * (3 - 2 * u) : 0;
  const w0 = st.w0, w1 = st.mode === 'ramp' ? st.w1 : st.w0;
  // the RF voltage breathes and its phase wanders whatever the ramp knob says
  const t = st.time, ph = st.ph;
  const mod = 1 + 0.13 * sin(TAU * t / 23.7 + ph[3]) + 0.09 * sin(TAU * t / 57.1 + ph[4]);
  for (let h = 0; h < NH; h++) {
    st.A[h] = (w0.A[h] + (w1.A[h] - w0.A[h]) * e) * mod;
    st.B[h] = (w0.B[h] + (w1.B[h] - w0.B[h]) * e) * mod;
  }
  st.shift = w0.s + (w1.s - w0.s) * e + 0.26 * sin(TAU * t / 41.3 + ph[5]) + 0.17 * sin(TAU * t / 97.9 + ph[6]);
}

// ---- potential, force table, hills and basins
function table(st) {
  const { A, B, U, F, CT, ST } = st;
  const Ac = [0, 0, 0, 0], Bc = [0, 0, 0, 0];
  for (let h = 0; h < NH; h++) {
    const cs = cos((h + 1) * st.shift), sn = sin((h + 1) * st.shift);
    Ac[h] = A[h] * cs - B[h] * sn;
    Bc[h] = A[h] * sn + B[h] * cs;
  }
  for (let m = 0; m <= M; m++) {
    let u = 0, f = 0;
    for (let h = 0; h < NH; h++) {
      const c = CT[h][m], s = ST[h][m];
      u += Ac[h] * c + Bc[h] * s;
      f += (h + 1) * (Ac[h] * s - Bc[h] * c);
    }
    U[m] = u; F[m] = f;
  }
  // hills (local maxima of the potential) and the basin each node belongs to
  const hl = [];
  for (let m = 0; m < M; m++) {
    const p = U[(m + M - 1) % M], q = U[m + 1 > M - 1 ? 0 : m + 1];
    if (U[m] > p && U[m] >= q) hl.push(m);
  }
  if (hl.length === 0) {
    let am = 0;
    for (let m = 1; m < M; m++) if (U[m] > U[am]) am = m;
    hl.push(am);
  }
  const basinMin = (a, b) => {
    // lowest node of the stretch after hill a up to hill b, round the circle
    let best = (a + 1) % M, bv = 1e9;
    let m = a;
    for (let guard = 0; guard < M; guard++) {
      m = (m + 1) % M;
      if (U[m] < bv) { bv = U[m]; best = m; }
      if (m === b) break;
    }
    return best;
  };
  for (let guard = 0; guard < 8 && hl.length > 1; guard++) {
    // drop the hill that stands least above its two basins
    const k = hl.length;
    const mins = [];
    for (let j = 0; j < k; j++) mins.push(U[basinMin(hl[j], hl[(j + 1) % k])]);
    let wj = -1, wp = 0.03;
    for (let j = 0; j < k; j++) {
      const pr = U[hl[j]] - max(mins[(j + k - 1) % k], mins[j]);
      if (pr < wp) { wp = pr; wj = j; }
    }
    if (wj < 0) break;
    hl.splice(wj, 1);
  }
  const k = hl.length;
  st.hills = hl;
  const { BM, BP, BW } = st;
  const dphi = TAU / M;
  for (let j = 0; j < k; j++) {
    const a = hl[j], b = hl[(j + 1) % k];
    const bi = basinMin(a, b);
    const bu = U[bi];
    const c2 = (U[(bi + 1) % M] - 2 * U[bi] + U[(bi + M - 1) % M]) / (dphi * dphi);
    const om = sqrt(max(0.3, c2));
    const pos = -PI + bi * dphi;
    let m = a;
    for (let guard = 0; guard < M; guard++) {
      BM[m] = bu; BP[m] = pos; BW[m] = om;
      m = (m + 1) % M;
      if (m === b) break;
    }
  }
  BM[M] = BM[0]; BP[M] = BP[0]; BW[M] = BW[0];
  // the distinct hill energies, highest first
  const lv = [];
  for (let j = 0; j < k; j++) lv.push(U[hl[j]]);
  lv.sort((x, y) => y - x);
  const out = [];
  for (let j = 0; j < lv.length; j++) if (j === 0 || abs(lv[j] - out[out.length - 1]) > 0.025) out.push(lv[j]);
  st.hillU = out;
  let lo = 1e9;
  for (let m = 0; m < M; m++) if (U[m] < lo) lo = U[m];
  st.uMin = lo;
}

// ---- particles
function spread(k4) {
  return 0.16 + 1.07 * sqrt(cl(k4, 0, 1));
}

function inject(st, i, age) {
  const sig = st.sig, T = sig * sig;
  const { U, BM, BP, BW } = st;
  let m = 0, ok = false;
  for (let tr = 0; tr < 70; tr++) {
    m = (rnd(st) * M) | 0;
    if (rnd(st) < exp(-(U[m] - BM[m]) / T)) { ok = true; break; }
  }
  const pc = BP[m], om = BW[m];
  let phi;
  if (ok) phi = -PI + ((m + rnd(st)) * TAU) / M;
  else phi = pc + (sig / om) * gauss(st);
  const dl = 0.75 * sig * gauss(st);
  phi = pc + cl(0.28 / (sig / om), MISM, 2.0) * (phi - pc);
  let d = phi - pc;
  d -= TAU * Math.round(d / TAU);
  const u = (d * om) / sig, v = dl / sig;
  const th = atan2(v, u), r = sqrt(u * u + v * v);
  const t = st.time - age;
  const h0 = 0.07 * sin(0.0113 * t + 1.1);
  const th0 = 0.0173 * t + 2.1;
  st.phi[i] = phi > PI ? phi - TAU : phi < -PI ? phi + TAU : phi;
  st.del[i] = dl;
  st.hue[i] = h0 + 0.24 * cos(th - th0) + 0.1 * tanh(0.7 * (r - 1.3));
}


// a patch of the cloud is dyed a new hue now and then, so a shear shows as coloured filaments
function tag(st) {
  const { phi, del, hue } = st;
  for (let tr = 0; tr < 6; tr++) {
    const j = (rnd(st) * N) | 0;
    const pj = phi[j], dj = del[j];
    const R2 = 36, idx = [];
    for (let i = 0; i < N; i++) {
      let dp = phi[i] - pj;
      dp -= TAU * Math.round(dp / TAU);
      const dx = dp * PXR, dy = (del[i] - dj) * PXD;
      if (dx * dx + dy * dy < R2) idx.push(i, dx, dy);
    }
    if (idx.length < 3 * 28 && tr < 5) continue;
    const th = (rnd(st) < 0.5 ? -1 : 1) * (0.22 + 0.28 * rnd(st));
    for (let q = 0; q < idx.length; q += 3) hue[idx[q]] = th + 0.012 * idx[q + 1] + 0.006 * idx[q + 2];
    return;
  }
}

function step(st, dt) {
  st.time += dt;
  const a = 1 - exp(-dt / 0.35);
  st.ks[0] = st.k[0];
  st.ks[1] += (st.k[1] - st.ks[1]) * a;
  st.ks[2] += (st.k[2] - st.ks[2]) * a;
  st.ks[3] += (st.k[3] - st.ks[3]) * (1 - exp(-dt / 1.5));
  st.sig = spread(st.ks[3]);
  progStep(st, dt);
  table(st);
  const { phi, del, F } = st;
  const hu = (dt * RATE) / SUB;
  const sc = M / TAU;
  for (let s = 0; s < SUB; s++) {
    for (let i = 0; i < N; i++) {
      let p = phi[i];
      if (p > PI) p -= TAU; else if (p < -PI) p += TAU;
      const q = (p + PI) * sc, j = min(q | 0, M - 1), f = q - j;
      let d = del[i] + hu * (F[j] + (F[j + 1] - F[j]) * f);
      p += hu * d;
      if (p > PI) p -= TAU; else if (p < -PI) p += TAU;
      phi[i] = p; del[i] = d;
    }
  }
  // a little friction and a kick of the same temperature, so the bunch keeps its emittance
  const dtu = dt * RATE, T = st.sig * st.sig;
  const fr = 1 - GAMMA * dtu, kk = sqrt(2 * GAMMA * T * dtu);
  const lim = DLIM * 1.04;
  for (let i = 0; i < N; i++) {
    let d = del[i] * fr + kk * gauss(st);
    del[i] = d;
    if (!(d <= lim && d >= -lim)) inject(st, i, 0);
  }
  if (st.time >= st.tagAt) { tag(st); st.tagAt = st.time + 10 + 22 * rnd(st); }
  st.acc += N * REINJ * dt;
  while (st.acc >= 1) {
    st.acc -= 1;
    inject(st, (rnd(st) * N) | 0, 0);
  }
  st.dtl = dt;
}

function begin(st) {
  const kv = st.k;
  st.ks = kv.slice();
  st.sig = spread(kv[3]);
  st.pc = 0;
  st.nCur = 0;
  st.w0 = waypoint(st, pickN(st));
  st.nCur = st.w0.n;
  st.mode = 'hold';
  st.tEnd = 3 + 6 * rnd(st);
  st.vs = 0.12 + exp(1.15 * (kv[1] - 2));
  progStep(st, 0);
  table(st);
  for (let i = 0; i < N; i++) inject(st, i, rnd(st) * 70);
  // the beam has been circling for a while already
  for (let i = 0; i < 1200; i++) step(st, 1 / 30);
}

export function update(dt, input, params) {
  if (!params.st) setup(params);
  const st = params.st, kv = (input && input.knobValues) || [0, 2, 0, 0.06];
  st.k = [cl(kv[0], 0, 1), cl(kv[1], 0, 4), cl(kv[2], -1, 1), cl(kv[3], 0, 1)];
  if (!st.init) { st.init = true; begin(st); }
  step(st, cl(dt || 0, 0, 0.1));
}

// ---- picture
const WXS = F32(TAPS), WYS = F32(TAPS);
const TMP = F32(NPX);
// half the light stays, half is spread by a 1-2-1 kernel, so a lone particle is a glow and not a dot
function soften(b) {
  for (let y = 0; y < H; y++) {
    const r = y * W;
    for (let x = 0; x < W; x++) TMP[r + x] = 0.25 * b[r + ((x + W - 1) & (W - 1))] + 0.5 * b[r + x] + 0.25 * b[r + ((x + 1) & (W - 1))];
  }
  for (let y = 0; y < H; y++) {
    const r = y * W, ru = (y > 0 ? y - 1 : 0) * W, rd = (y < H - 1 ? y + 1 : H - 1) * W;
    for (let x = 0; x < W; x++) b[r + x] = 0.5 * b[r + x] + 0.5 * (0.25 * TMP[ru + x] + 0.5 * TMP[r + x] + 0.25 * TMP[rd + x]);
  }
}

export function draw(display, params) {
  const st = params.st;
  if (!st) return;
  if (!st.init) update(0, { knobValues: st.k }, params);
  const { D, R, G, Bl, phi, del, hue, U, F, colU, colF, rowH, rowD } = st;
  D.fill(0); R.fill(0); G.fill(0); Bl.fill(0);
  const t = st.time;
  const hb = 0.52 + st.ks[0] + 0.16 * sin(TAU * t / 173.9 + st.ph[0]) + 0.07 * sin(TAU * t / 61.7 + st.ph[1]);
  const inv2 = 1 / (2 * SPL * SPL);
  const sc = M / TAU;
  const uMin = st.uMin, eOut = st.hillU[0];
  const eInv = 1 / max(0.3, eOut - uMin);
  const w1 = TAU * t / 31.7 - st.ph[7], w2 = TAU * t / 53.9 - st.ph[0] * 1.7;
  for (let i = 0; i < N; i++) {
    const px = (phi[i] + PI) * PXR - 0.5, py = H / 2 - del[i] * PXD - 0.5;
    if (py < -4 || py > H + 3) continue;
    const ix = floor(px), iy = floor(py), fx = px - ix, fy = py - iy;
    for (let k = 0; k < TAPS; k++) {
      const dx = k - 3 - fx, dy = k - 3 - fy;
      WXS[k] = exp(-dx * dx * inv2);
      WYS[k] = exp(-dy * dy * inv2);
    }
    // a colour wave runs through the cloud by energy
    const qu = (phi[i] + PI) * sc, ju = min(qu | 0, M - 1);
    const ui = U[ju] + (U[ju + 1] - U[ju]) * (qu - ju);
    const ei = (0.5 * del[i] * del[i] + ui - uMin) * eInv;
    let hh = hue[i] + hb + 0.07 * sin(3.0 * ei - w1) + 0.05 * sin(5.1 * ei - w2);
    hh -= floor(hh);
    const ci = ((hh * 360) | 0) * 3;
    const cr = PAL[ci], cg = PAL[ci + 1], cb = PAL[ci + 2];
    for (let ky = 0; ky < TAPS; ky++) {
      const y = iy + ky - 3;
      if (y < 0 || y >= H) continue;
      const wy = WYS[ky], row = y * W;
      for (let kx = 0; kx < TAPS; kx++) {
        const x = (ix + kx - 3 + W) & (W - 1);
        const w = wy * WXS[kx], p = row + x;
        D[p] += w; R[p] += w * cr; G[p] += w * cg; Bl[p] += w * cb;
      }
    }
  }
  soften(D); soften(R); soften(G); soften(Bl);
  // the density that counts as full
  let mx = 0;
  for (let p = 0; p < NPX; p++) if (D[p] > mx) mx = D[p];
  const hist = new Int32Array(64);
  const hs = 63.99 / max(mx, 1e-3);
  for (let p = 0; p < NPX; p++) hist[(D[p] * hs) | 0]++;
  let cum = 0, b = 63;
  for (; b > 0; b--) { cum += hist[b]; if (cum >= 70) break; }
  const pkNow = max(4, (b + 0.5) / hs);
  if (st.pk === 0) st.pk = pkNow;
  st.pk += (pkNow - st.pk) * (1 - exp(-st.dtl / 3));
  const dn = 1.0 * pow(st.pk, 0.7) * pow(22, 0.3);

  // columns and rows of the potential
  for (let x = 0; x < W; x++) {
    const q = ((x + 0.5) / W) * M, j = q | 0, f = q - j;
    colU[x] = U[j] + (U[j + 1] - U[j]) * f;
    colF[x] = F[j] + (F[j + 1] - F[j]) * f;
  }
  for (let y = 0; y < H; y++) {
    const d = (H / 2 - (y + 0.5)) / PXD;
    rowD[y] = d; rowH[y] = 0.5 * d * d;
  }
  const levels = st.hillU, nl = levels.length;
  const dphx = TAU / W, ddy = 1 / PXD;
  // colours of the haze and of the separatrix
  const hz = 0.52 + st.ks[0] + 0.14 * sin(TAU * t / 257.3 + st.ph[2]);
  const hw1 = TAU * t / 43.1 + st.ph[4], hw2 = TAU * t / 71.9 + st.ph[6];
  const { WSX, WCX, WSY, WCY, wv } = st;
  for (let j = 0; j < NWV; j++) {
    const c = wv[j].p - wv[j].om * t;
    for (let x = 0; x < W; x++) { const a = wv[j].kx * x + c; WSX[j * W + x] = sin(a); WCX[j * W + x] = cos(a); }
    for (let y = 0; y < H; y++) { const a = wv[j].ky * y; WSY[j * H + y] = sin(a); WCY[j * H + y] = cos(a); }
  }
  for (let y = 0; y < H; y++) {
    const ry = (y - 63.5) / 64;
    for (let x = 0; x < W; x++) {
      const p = y * W + x;
      const rx = (x - 31.5) / 32;
      const vg = 1 - 0.3 * (rx * rx + ry * ry);
      const Hh = rowH[y] + colU[x];
      // haze: the energy landscape, brightest at the bottom of the wells
      const e = (Hh - uMin) / max(0.3, eOut - uMin);
      let hzv = e < 1 ? 0.1 + 0.09 * exp(-2.6 * e) : 0.04 + 0.16 * exp(-3 * e);
      let sb = 0, sh = 0;
      for (let j = 0; j < 3; j++) {
        sb += WSX[j * W + x] * WCY[j * H + y] + WCX[j * W + x] * WSY[j * H + y];
        sh += WSX[(j + 3) * W + x] * WCY[(j + 3) * H + y] + WCX[(j + 3) * W + x] * WSY[(j + 3) * H + y];
      }
      sb *= 1 / 3; sh *= 1 / 3;
      hzv *= vg * (1 + 0.25 * sin(3.4 * e - hw1) + 0.15 * sin(6.3 * e - hw2) + 0.8 * sb);
      let hq = hz + 0.1 + 0.5 * sh;
      const hzi = (((hq - floor(hq)) * 360) | 0) * 3;
      let r = PAL[hzi] * hzv, g = PAL[hzi + 1] * hzv, bl = PAL[hzi + 2] * hzv;
      // separatrices
      let sl = 0;
      const gx = colF[x] * dphx, gy = rowD[y] * ddy;
      const gr = sqrt(gx * gx + gy * gy) + 0.03;
      for (let l = 0; l < nl; l++) {
        const d = abs(Hh - levels[l]) / gr;
        const wgt = l === 0 ? 1 : 0.7;
        sl += wgt * exp(-d * d / 0.9);
      }
      sl = min(1, sl) * 0.3 * vg;
      if (sl > 0.004) {
        const sq = hz + 0.23 + 0.14 * sh + 0.08 * sb;
        const spi = (((sq - floor(sq)) * 360) | 0) * 3;
        r += PAL[spi] * sl; g += PAL[spi + 1] * sl; bl += PAL[spi + 2] * sl;
      }
      // the particles
      const dd = D[p];
      if (dd > 0.01) {
        const x0 = max(0, dd / dn - 0.03);
        let a = pow(x0, 0.78);
        const inv = 1 / dd;
        let pr = R[p] * inv, pg = G[p] * inv, pb = Bl[p] * inv;
        const mn = 0.55 * min(pr, pg, pb), mxc = max(pr, pg, pb) - mn + 1e-4;
        pr = (pr - mn) / mxc; pg = (pg - mn) / mxc; pb = (pb - mn) / mxc;
        const wh = sstep(0.9, 1.4, a) * 0.6;
        const aa = min(1.1, a);
        r += (pr * (1 - wh) + wh) * aa; g += (pg * (1 - wh) + wh) * aa; bl += (pb * (1 - wh) + wh) * aa;
      }
      display.setPixel(x, y, (cl(r, 0, 1) * 255 + 0.5) | 0, (cl(g, 0, 1) * 255 + 0.5) | 0, (cl(bl, 0, 1) * 255 + 0.5) | 0);
    }
  }
}
