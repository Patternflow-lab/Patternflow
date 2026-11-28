// ===== Patternflow pattern =====
// Title:   Efflorescence
// Family:  efflorescence
// Idea:    A wall of porous stone draws salty ground water up by capillary suction while a swinging weather dries it, so the damp front climbs and falls, the salt crystallises into a white crust where it dries, and showers wash the crust down again.
// Author:  patternflow-lab
// Date:    2026-11-28
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: capillary rise into a porous solid (Edward Washburn, 1921, from memory), unsaturated flow with a saturation-dependent diffusivity (Lorenzo Richards, 1931, from memory), salt that crystallises where an evaporating pore front dries and clogs the pores (George Scherer, 1999, and Carlos Rodriguez-Navarro and Eric Doehne, 1999, both from memory), banding of a precipitate in a gel as a stack of rings (Raphael Liesegang, 1896, from memory), original code, pattern round 278
// Round:   278
// ===============================
// @matrix 64x128
// @knobs Hue=0..1, Rise=0..4, Salt=-1..1, Weather=-1..1
//
// Knob 1: Hue. Turns the stone, the damp stone, the water sheen and the pale halo of the front round the wheel: dry stone is 0.59 + K (slate blue), damp stone 0.58 and 0.56, sheen and halo 0.50. The crust takes no hue and stays near white. At 0 the wall is blue-grey over dark teal, at 0.25 violet, at 0.5 clay, at 0.75 green.
// Knob 2: Rise. The conductivity of the stone, times 2^(0.7 (K - 2)): 0.38 at 0, 1 at 2 where it opens, 2.6 at 4. The damp front follows it within seconds. Over 300 s the mean height of the front (moisture above 0.3) was 29 rows from the bottom at 0, 54 at 2 and 82 at 4; at 2 the 5 to 95 percent range was 23 to 106 rows, showers included.
// Knob 3: Salt. Scales the salt in the ground water and all the salt already in the wall at once, 3.2^(0.75 K): 0.42 at -1, 1 at 0, 2.4 at 1. Cells holding more than half a full crust covered 2.3 percent of the wall at -1, 7.8 at 0 and 19.8 at 1; the crust mass in the wall was 9.9, 26 and 68. At -1 the crust is a thin line along the front, at 1 it is a broad band with fingers.
// Knob 4: Weather. How hard and how fast the evaporation swings. Four waves of 13, 19, 31 and 47 s are slowed or sped by 0.8 + 0.7 s (s = (K + 1) / 2): periods of 16 to 59 s at -1, 11 to 40 s where it opens, 9 to 31 s at 1, and their depth in log evaporation grows from 2.1 x 0.55 to 2.6 x 1.05. A shower comes every 45 s at -1, every 16 s at 0.06 and every 9 s at 1 (5, 17 and 20 in 300 s).
//
// What the picture is. A vertical section of a stone wall, no brick and no joint: every LED is stone. Dry stone is cool slate grey-blue and grainy, damp stone is darker with a teal sheen that drifts in patches, a thin pale halo marks the front, dissolved salt lights the water faintly, and the crust is white, cream where it is new and thin, paler and greyer as it ages. A faint pale stain stays where crust has formed again and again, so old tide marks show above the damp.
// The model. Moisture theta lives on a 32 x 64 lattice, one cell 2 x 2 LEDs. It diffuses with D = D0 exp(5 theta) times a pore factor from smooth noise, a quarter as fast sideways, with a gravity drain 0.3 theta^3, the bottom two rows held at theta = 1 and evaporation E(t, x, y) theta that is stronger higher up. Showers add water. Salt rides the water flux (upwind), crystallises where it passes 0.1 theta, needs up to 2.2 times that to start a crystal unless one is already next to it, grows 7 times faster on crystal, blocks pores (D / (1 + 1.2 m)), dissolves where the water is fresh, and flakes off at 0.012 a second, faster in the top 8 rows, while crust thicker than one and a half full crusts spalls in seconds. The bottom brings salt in, so the wall neither fills nor empties: over 900 s the mean brightness of the four quarters stayed within 1 to 7 percent.
// What is exact and what is drawn. The transport, the clogging and the chemistry are the model. The weather is invented: four sideways-travelling waves, random dry spells, showers with their own rivulets, and gusts that wander column by column. A slow controller nudges the exposure so no wall opens soaked or bone dry. The pore field is a blend of four noise fields that turns slowly (190 to 330 s), standing for pore damage. The first frame comes after 150 s of model time and a few tide marks are laid down before that. The crust level depends on the step size (at calm weather 0.35 s steps leave about 1 unit of crust in the wall and 0.04 s steps about 20), so the pattern is tuned at its own 0.04 s step. Cloud shade, the sheen, the stain, the age colour of the crust and the grain are drawing choices.

const W = 64, H = 128, NX = 32, NY = 64, N = NX * NY;
const { floor, sqrt, exp, log, sin, cos, min, max, abs, pow, PI } = Math;
const TAU = 2 * PI;
const cl = (v, a, b) => (v < a ? a : v > b ? b : v);
const sm = (a, b, v) => ((v = cl((v - a) / (b - a), 0, 1)), v * v * (3 - 2 * v));

function hsv(h, s, v, o) {
  h = (h - floor(h)) * 6;
  const i = floor(h) % 6, f = h - floor(h), p = v * (1 - s), q = v * (1 - f * s), t = v * (1 - (1 - f) * s);
  o[0] = i === 0 || i === 5 ? v : i === 1 ? q : i === 4 ? t : p;
  o[1] = i === 1 || i === 2 ? v : i === 0 ? t : i === 3 ? q : p;
  o[2] = i === 3 || i === 4 ? v : i === 2 ? t : i === 5 ? q : p;
}

// ---- model constants (lattice units: one cell = 2 x 2 LEDs, seconds)
const STEP = 0.04;       // model step in real seconds
const PRE = 150;         // seconds of model time run before the first frame, 0.06 s a step, about 0.8 s of wall time
const NB = 2;            // rows at the bottom held at full moisture, the ground
const D0 = 5.6;          // conductivity of dry stone
const KD = 5.0;          // D = D0 exp(KD theta)
const BP = 1.6;          // pore noise on D
const AB = 1.2;          // pore blocking: D / (1 + AB m)
const DXF = 0.25;        // sideways conductivity relative to up and down
const NS = 1.2;          // supersaturation a new crystal needs, spread by the nucleation field
const GR = 0.30;         // gravity flux, cells per second at theta = 1
const EB = 0.4;          // evaporation rate
const CS = 0.10;         // saturation: dissolved salt per unit of moisture
const CIN = 0.009;       // salt in the ground water at the opening Salt knob
const KP = 4;            // crystallisation rate
const BOOST = 6;         // crystal catalyses crystal
const M0 = 0.025;        // crust mass at which crystal growth is half as fast again
const KDIS = 4.0;        // dissolution rate
const MREF = 0.11;       // crust mass that reads as mostly covered
const NTOP = 8;          // rows where crust flakes off
const KTOP = 0.05;        // extra flaking at the very top
const WGAIN = 0.12;      // how fast crystals clog the pores for good
const WT = 350;          // seconds the clogging takes to heal
const FRT = 70;          // seconds a new crust takes to look old
const SPALL = 0.3;
const KFL = 0.012;       // crust that flakes off everywhere
// drifting sun and shade: wavelength (cells), direction, drift period (s), weight
const SUNS = [[26, 0.4, 37, 0.9], [18, 2.1, 29, 0.8], [12, 4.0, 53, 0.7], [34, 5.3, 71, 0.7]];
const NA = 9;            // gusts: this many anchors across the wall, each with its own wandering exposure
const WKX = [TAU / 110, -TAU / 80, TAU / 150, -TAU / 95];  // how the phase of each weather wave runs along the wall, per cell
const WP = [13, 19, 31, 47];   // periods of the weather waves (s) at Weather = -0.43
const WW = [0.4, 0.45, 0.4, 0.3];

// smooth value noise, a few octaves from wavelength wl1 down to wl0, stretched sideways by asp, scaled to zero mean and unit spread
function field(out, nx, ny, wl0, wl1, oct, asp) {
  const acc = new Float64Array(nx * ny);
  for (let o = 0; o < oct; o++) {
    const wl = oct > 1 ? wl1 * pow(wl0 / wl1, o / (oct - 1)) : wl1;
    const cx = wl * asp, cy = wl;
    const gx = Math.ceil(nx / cx) + 3, gy = Math.ceil(ny / cy) + 3;
    const g = new Float64Array(gx * gy);
    for (let q = 0; q < g.length; q++) g[q] = Math.random() * 2 - 1;
    const ox = Math.random() * cx, oy = Math.random() * cy, wgt = pow(0.72, o);
    for (let j = 0; j < ny; j++) {
      const v = (j + oy) / cy, j0 = floor(v), fv = v - j0, sv = fv * fv * (3 - 2 * fv);
      for (let i = 0; i < nx; i++) {
        const u = (i + ox) / cx, i0 = floor(u), fu = u - i0, su = fu * fu * (3 - 2 * fu);
        const q = j0 * gx + i0;
        const a0 = g[q] + (g[q + 1] - g[q]) * su, a1 = g[q + gx] + (g[q + gx + 1] - g[q + gx]) * su;
        acc[j * nx + i] += wgt * (a0 + (a1 - a0) * sv);
      }
    }
  }
  let s1 = 0, s2 = 0;
  for (let k = 0; k < nx * ny; k++) { s1 += acc[k]; s2 += acc[k] * acc[k]; }
  const m = s1 / (nx * ny), sd = sqrt(s2 / (nx * ny) - m * m) || 1;
  for (let k = 0; k < nx * ny; k++) out[k] = (acc[k] - m) / sd;
}

export function setup(params) {
  // four pore-size fields; the stone's pores are a slowly turning blend of them (salt damage keeps changing the pore network)
  const PK = [];
  for (let c = 0; c < 4; c++) { const f = new Float64Array(N); field(f, NX, NY, 3, 14, 3, 1.5); PK.push(f); }
  const Q = new Float64Array(N);
  field(Q, NX, NY, 1.6, 5, 3, 1.2);
  const P = new Float32Array(N), PF = new Float64Array(N), NUC = new Float64Array(N);
  const G1 = new Float32Array(W * H), G2 = new Float32Array(W * H);
  field(G1, W, H, 2.2, 7, 3, 1.3);
  field(G2, W, H, 1.6, 4, 2, 1);
  const G3 = new Float32Array(W * H);
  field(G3, W, H, 3.2, 9, 2, 4.5);
  const th = new Float64Array(N), s = new Float64Array(N), m = new Float64Array(N);
  for (let j = 0; j < NY; j++) for (let i = 0; i < NX; i++) {
    const z = (NY - 1 - j) / (NY - 1);
    th[j * NX + i] = 0.04 + 0.96 * exp(-z * 4);
    s[j * NX + i] = CIN * th[j * NX + i];
  }
  // the wall has a few tide marks from weather before the first frame
  const nb = 3 + floor(Math.random() * 2);
  for (let b = 0; b < nb; b++) {
    const jb = 8 + (46 * (b + Math.random() * 0.8)) / nb, sg = 1 + Math.random() * 1.6, am = 0.12 + 0.2 * Math.random();
    for (let j = 0; j < NY; j++) for (let i = 0; i < NX; i++) {
      const d = (j - jb - 2.2 * PK[0][j * NX + i]) / sg;
      m[j * NX + i] += am * exp(-0.5 * d * d) * (0.6 + 0.4 * Math.random());
    }
  }
  const ph = []; for (let i = 0; i < 12; i++) ph.push(TAU * Math.random());
  params.s = {
    th, s, m, PF: PF, NUC: NUC, G1, G2, G3, D: new Float64Array(N), t0: new Float64Array(N), EF: new Float64Array(N).fill(1), U: new Float32Array(N), sw: SUNS.map(() => TAU * Math.random()),
    wth: ph, t: 0, acc: 0, k: null, ks: 1, spells: [], rain: 0, calm: 0, lc: 0, CF: new Float64Array(NX).fill(1), gz: new Float64Array(NA),
    PK, Q, P, mo: [TAU * Math.random(), TAU * Math.random(), TAU * Math.random()], mt: 1e9, fr: new Float32Array(N), wk: new Float32Array(N), RF: new Float64Array(NX).fill(1), dF: new Float32Array(N), dV: new Float32Array(N), dX: new Float32Array(N), sh0: 0, sh1: 0, sh2: 0, sh3: 0, dW: new Float32Array(N), dC: new Float32Array(N), dT: new Float32Array(N), dG: new Float32Array(N), dS: new Float32Array(N), dU: new Float32Array(N),
  };
  morph(params.s, 0);
}

// the pore field at this moment: two planes of rotation at slow, unrelated rates, so it never comes back
function morph(S, dts) {
  S.mt += dts;
  S.mo[0] += TAU * dts / 190; S.mo[1] += TAU * dts / 330; S.mo[2] += TAU * dts / 260;
  if (S.mt < 0.4) return;
  S.mt = 0;
  const [a, b, c] = S.mo, ca = cos(a), sa = sin(a), cb = cos(b), sb = sin(b), cg = cos(c), sg = sin(c);
  const w0 = ca * cb, w1 = sa * cb, w2 = cg * sb, w3 = sg * sb;
  const { PK, Q, P, PF, NUC } = S;
  for (let k = 0; k < N; k++) {
    const p = w0 * PK[0][k] + w1 * PK[1][k] + w2 * PK[2][k] + w3 * PK[3][k];
    P[k] = p;
    PF[k] = exp(BP * cl(p, -2.2, 2.2));
    NUC[k] = 1 + NS * (0.5 + 0.5 * Math.tanh(0.9 * Q[k] + 0.35 * p));
  }
}

function weather(S, dts, s01) {
  S.t += dts;
  const spd = 0.8 + 0.7 * s01, A = 0.55 + 0.5 * s01;
  for (let i = 0; i < 4; i++) S.wth[i] += TAU * dts * spd / WP[i];
  S.wth[4] += TAU * dts / 113; S.wth[5] += TAU * dts / 197; S.wth[6] += TAU * dts / 311;
  const sl = 0.55 * sin(S.wth[4]) + 0.5 * sin(S.wth[5]) + 0.4 * sin(S.wth[6]);
  const rr = 1 / 45 + (1 / 9 - 1 / 45) * pow(s01, 1.3);
  if (S.calm === 0 && Math.random() < rr * dts) S.spells.push({ t0: S.t, dur: 2.5 + 4 * Math.random(), a: 0.25 + 0.75 * Math.random() * Math.random(), kind: 1, k1: TAU / (5 + 5 * Math.random()), k2: TAU / (3 + 2.4 * Math.random()), p1: TAU * Math.random(), p2: TAU * Math.random() });
  if (S.calm === 0 && Math.random() < 0.5 * rr * dts) S.spells.push({ t0: S.t, dur: 10 + 12 * Math.random(), a: 0.7 + 0.6 * Math.random(), kind: 0 });
  let rain = 0, spd0 = 0;
  S.RF.fill(0);
  for (let i = S.spells.length - 1; i >= 0; i--) {
    const sp = S.spells[i], u = (S.t - sp.t0) / sp.dur;
    if (u >= 1) { S.spells.splice(i, 1); continue; }
    const b = sin(PI * u) * sin(PI * u);
    if (sp.kind === 0) spd0 += 0.5 * sp.a * b;
    else {
      rain += sp.a * b;
      // every shower runs down the wall in its own rivulets
      for (let i = 0; i < NX; i++) S.RF[i] += sp.a * b * exp(0.8 * sin(sp.k1 * i + sp.p1) + 0.4 * sin(sp.k2 * i + sp.p2) - 0.4);
    }
  }
  // the weather is a set of slow waves that cross the wall sideways, so the two edges are never at the same point of the cycle
  const gs = 2.1 + 0.5 * s01, am = 1 - 0.8 * S.calm;
  // gusts: each anchor's exposure wanders on its own, correlation time about 22 s
  const gk = sqrt(2 * dts / 22);
  for (let a = 0; a < NA; a++) {
    const u1 = Math.random() || 1e-9, u2 = Math.random();
    S.gz[a] += -S.gz[a] * dts / 22 + gk * sqrt(-2 * log(u1)) * cos(TAU * u2);
  }
  for (let i = 0; i < NX; i++) {
    const fa = (i / (NX - 1)) * (NA - 1), a0 = min(NA - 2, floor(fa)), fq = fa - a0, sq = fq * fq * (3 - 2 * fq);
    const gust = S.gz[a0] + (S.gz[a0 + 1] - S.gz[a0]) * sq;
    let w = 0;
    for (let c = 0; c < 4; c++) w += WW[c] * sin(S.wth[c] - WKX[c] * (i - 16));
    S.CF[i] = exp(cl((0.2 * sl + A * w + spd0) * am + 0.27 * gust * (0.4 + 0.6 * am), -1.1, 0.7) * gs);
  }
  S.rain = rain;
  if (rain > 0) for (let i = 0; i < NX; i++) S.RF[i] /= rain; else S.RF.fill(1);
}

const TA = new Float64Array(NY), TB = new Float64Array(NY), TC = new Float64Array(NY), TD = new Float64Array(NY), TX = new Float64Array(NY);
const DV = new Float64Array(NY);

function thomas(n) {
  for (let i = 1; i < n; i++) {
    const w = TA[i] / TB[i - 1];
    TB[i] -= w * TC[i - 1]; TD[i] -= w * TD[i - 1];
  }
  TX[n - 1] = TD[n - 1] / TB[n - 1];
  for (let i = n - 2; i >= 0; i--) TX[i] = (TD[i] - TC[i] * TX[i + 1]) / TB[i];
}

function moveSalt(s, th0, a, b, f, h) {
  // upwind: salt leaves the cell the water leaves, at that cell's concentration
  const src = f > 0 ? a : b;
  const c = s[src] / max(th0[src], 0.03);
  let tr = abs(f) * h * (c > 1.3 * CS ? 1.3 * CS : c);
  if (tr > 0.45 * s[src]) tr = 0.45 * s[src];
  if (f > 0) { s[a] -= tr; s[b] += tr; } else { s[b] -= tr; s[a] += tr; }
}

function sub(S, h, rf, cin, E, R) {
  const { th, s, m, PF, NUC, D } = S;
  const dR = D0 * rf;
  const wk = S.wk;
  // evaporation (implicit) and rain
  for (let j = 0; j < NY; j++) {
    const z = (NY - 1 - j) / (NY - 1);
    const ev0 = E * (0.45 + 1.1 * z), rn0 = R * (0.5 + 0.5 * (1 - z));
    for (let i = 0; i < NX; i++) {
      const k = j * NX + i;
      const t = th[k] / (1 + h * ev0 * S.EF[k] * S.CF[i]);
      th[k] = t + h * rn0 * S.RF[i] * (1 - t);
    }
  }
  // sideways, implicit
  for (let k = 0; k < N; k++) D[k] = dR * exp(KD * th[k]) * PF[k] / (1 + AB * m[k]) * exp(-0.6 * wk[k]);
  const th0 = S.t0;
  for (let j = 0; j < NY; j++) {
    const r = j * NX;
    for (let i = 0; i < NX; i++) {
      const k = r + i;
      th0[k] = th[k];
      const dl = i > 0 ? DXF * 0.5 * (D[k] + D[k - 1]) : 0, dr = i < NX - 1 ? DXF * 0.5 * (D[k] + D[k + 1]) : 0;
      TA[i] = -h * dl; TC[i] = -h * dr; TB[i] = 1 + h * (dl + dr); TD[i] = th[k];
    }
    thomas(NX);
    for (let i = 0; i < NX; i++) th[r + i] = TX[i] < 0 ? 0 : TX[i] > 1 ? 1 : TX[i];
    for (let i = 0; i < NX - 1; i++) {
      const a = r + i, b = a + 1;
      moveSalt(s, th0, a, b, -DXF * 0.5 * (D[a] + D[b]) * (th[b] - th[a]), h);
    }
  }
  // up and down, implicit, gravity explicit
  for (let k = 0; k < N; k++) D[k] = dR * exp(KD * th[k]) * PF[k] / (1 + AB * m[k]) * exp(-0.6 * wk[k]);
  const nf = NY - NB;
  for (let i = 0; i < NX; i++) {
    for (let j = 0; j < NY; j++) th0[j * NX + i] = th[j * NX + i];
    for (let j = 0; j < NY - 1; j++) DV[j] = 0.5 * (D[j * NX + i] + D[(j + 1) * NX + i]);
    for (let j = 0; j < nf; j++) {
      const k = j * NX + i;
      let gu = 0, gd = 0;
      if (j > 0) { const q = k - NX; gu = GR * th[q] * th[q] * th[q] / (1 + AB * m[q]); const l = 0.45 * th[q] / h; if (gu > l) gu = l; }
      { gd = GR * th[k] * th[k] * th[k] / (1 + AB * m[k]); const l = 0.45 * th[k] / h; if (gd > l) gd = l; }
      const up = j > 0 ? DV[j - 1] : 0, dn = DV[j];
      TA[j] = -h * up; TB[j] = 1 + h * (up + dn);
      TD[j] = th[k] - h * (gd - gu);
      if (j < nf - 1) TC[j] = -h * dn; else { TC[j] = 0; TD[j] += h * dn; }
    }
    thomas(nf);
    for (let j = 0; j < nf; j++) { const q = TX[j]; th[j * NX + i] = q < 0 ? 0 : q > 1 ? 1 : q; }
    for (let j = 0; j < NY - 1; j++) {
      const a = j * NX + i, b = a + NX;
      let g = GR * th0[a] * th0[a] * th0[a] / (1 + AB * m[a]);
      const l = 0.45 * th0[a] / h; if (g > l) g = l;
      moveSalt(s, th0, a, b, -DV[j] * (th[b] - th[a]) + g, h);
    }
  }
  // chemistry
  const kdh = 1 - exp(-KDIS * h);
  for (let k = 0; k < N; k++) {
    const t = th[k], te = t > 0.04 ? t : 0.04;
    let sk = s[k], mk = m[k];
    const nb = max(k % NX > 0 ? m[k - 1] : 0, k % NX < NX - 1 ? m[k + 1] : 0, k >= NX ? m[k - NX] : 0, k < N - NX ? m[k + NX] : 0);
    const lim = mk + nb < 0.004 ? CS * te * NUC[k] : CS * te;
    const ex = sk - lim;
    if (ex > 0) {
      const rate = KP * (1 + BOOST * mk / (mk + M0));
      const dm = ex * (1 - exp(-rate * h));
      sk -= dm; mk += dm;
      S.fr[k] += 3 * dm / MREF;
      S.wk[k] += WGAIN * dm / MREF;
    } else if (mk > 1e-6) {
      const de = CS * t - sk;
      if (de > 0) {
        let dm = de * kdh * (t / (t + 0.1));
        if (dm > mk) dm = mk;
        sk += dm; mk -= dm;
      }
    }
    s[k] = sk; m[k] = mk;
  }
  for (let j = 0; j < NY - NB; j++) {
    const f = exp(-h * (KFL + (j < NTOP ? KTOP * (1 - j / NTOP) : 0)));
    for (let i = 0; i < NX; i++) {
      const k = j * NX + i, mk = m[k];
      // thick crust spalls: the part above two full crusts falls off in a few seconds
      const sp = mk > 1.5 * MREF ? exp(-h * SPALL * (mk / (1.5 * MREF) - 1)) : 1;
      m[k] = mk * f * sp; s[k] *= f;
    }
  }
  const ff = exp(-h / FRT), fr = S.fr;
  const wf = exp(-h / WT);
  for (let k = 0; k < N; k++) { fr[k] = (fr[k] > 1 ? 1 : fr[k]) * ff; wk[k] = (wk[k] > 1.5 ? 1.5 : wk[k]) * wf; }
  for (let j = NY - NB; j < NY; j++) for (let i = 0; i < NX; i++) { const k = j * NX + i; th[k] = 1; s[k] = cin; m[k] = 0; }
}

const SC = new Float64Array(NX), SS = new Float64Array(NX), RC = new Float64Array(NY), RS = new Float64Array(NY);
function sunField(S, dts, s01) {
  const U = S.U, EF = S.EF;
  U.fill(0);
  for (let c = 0; c < SUNS.length; c++) {
    const [wl, an, per, wt] = SUNS[c];
    S.sw[c] += TAU * dts / per;
    const kx = TAU / wl * cos(an), ky = TAU / wl * sin(an);
    for (let i = 0; i < NX; i++) { SC[i] = cos(kx * i); SS[i] = sin(kx * i); }
    for (let j = 0; j < NY; j++) { RC[j] = cos(ky * j + S.sw[c]); RS[j] = sin(ky * j + S.sw[c]); }
    for (let j = 0; j < NY; j++) {
      const rc = RC[j], rs = RS[j];
      for (let i = 0; i < NX; i++) U[j * NX + i] += wt * (SS[i] * rc + SC[i] * rs);
    }
  }
  const g = 0.6 + 0.35 * s01;
  for (let q = 0; q < N; q++) EF[q] = exp(g * U[q]);
}

function simStep(S, dts) {
  const k = S.k;
  const s01 = (cl(k[3], -1, 1) + 1) / 2;
  weather(S, dts, s01);
  morph(S, dts);
  const rf = pow(2, (cl(k[1], 0, 4) - 2) * 0.7);
  const ks = pow(3.2, 0.75 * cl(k[2], -1, 1));
  if (abs(ks - S.ks) > 1e-6) {
    const r = ks / S.ks;
    for (let q = 0; q < N; q++) { S.s[q] *= r; S.m[q] *= r; }
    S.ks = ks;
  }
  const cin = CIN * ks;
  sunField(S, dts, s01);
  // the wall's exposure settles slowly to whatever keeps about the same share of it damp, so no stone opens bone dry or soaked
  let mw = 0;
  for (let q = 0; q < N; q++) mw += S.th[q];
  mw /= N;
  S.lc = cl(S.lc + dts * 0.15 * (mw - (0.34 + 0.07 * (cl(k[1], 0, 4) - 2))), -1.3, 1.3);
  let E = EB * exp(S.lc), R = 0.8 * S.rain;
  if (S.rain > 0) E *= 1 - 0.85 * min(1, S.rain);
  sub(S, dts, rf, cin, E, R);
}

export function update(dt, input, params) {
  if (!params.s) setup(params);
  const S = params.s, kv = (input && input.knobValues) || [0, 2, 0, 0.06], d = cl(dt || 0, 0, 0.1);
  let first = false;
  if (!S.k) {
    S.k = [0, 2, 0, 0.06];
    for (let i = 0; i < 4; i++) if (isFinite(kv[i])) S.k[i] = kv[i];
    S.ks = pow(3.2, 0.75 * cl(S.k[2], -1, 1));
    for (let q = 0; q < N; q++) { S.s[q] *= S.ks; }
    first = true;
  } else {
    const al = 1 - exp(-d / 0.2);
    for (let i = 0; i < 4; i++) if (isFinite(kv[i])) S.k[i] += (kv[i] - S.k[i]) * al;
  }
  if (first) {
    let a = PRE;
    while (a > 0) { S.calm = a < 10 ? 1 : 0; simStep(S, 0.06); a -= 0.06; }
    S.calm = 0;
  }
  S.acc += d;
  while (S.acc >= STEP) { S.acc -= STEP; simStep(S, STEP); }
}

const C = [0, 0, 0];

export function draw(display, params) {
  const S = params.s;
  if (!S || !S.k) return;
  const th = S.th, m = S.m, s = S.s, U = S.U;
  const { dW, dC, dT, dG, dS, dU, dF, dV, dX } = S;
  S.sh0 = S.t * 0.29; S.sh1 = S.t * 0.19; S.sh2 = S.t * 0.23; S.sh3 = S.t * 0.13;
  for (let j = 0; j < NY; j++) {
    for (let i = 0; i < NX; i++) {
      const q = j * NX + i, t = th[q];
      dW[q] = sm(0.08, 0.42, t);
      dC[q] = m[q] > 8 * MREF ? 8 : m[q] / MREF;
      dT[q] = t;
      const gx = th[j * NX + min(NX - 1, i + 1)] - th[j * NX + max(0, i - 1)];
      const gy = th[min(NY - 1, j + 1) * NX + i] - th[max(0, j - 1) * NX + i];
      dG[q] = sm(0.06, 0.4, 0.5 * sqrt(gx * gx + gy * gy));
      const te = t > 0.05 ? t : 0.05;
      dS[q] = sm(0.08, 0.95, s[q] / (te * CS));
      dU[q] = U[q];
      dF[q] = S.fr[q] > 1 ? 1 : S.fr[q];
      dX[q] = S.wk[q];
      dV[q] = 0.5 + 0.28 * (sin(0.36 * i + 0.17 * j - S.sh0) + sin(-0.21 * i + 0.33 * j + S.sh1) + sin(0.12 * i - 0.41 * j - S.sh2) + sin(0.44 * i + 0.05 * j + S.sh3));
    }
  }
  const hue = S.k[0];
  for (let y = 0; y < H; y++) {
    let v = (y + 0.5) / 2 - 0.5; v = cl(v, 0, NY - 1);
    const j0 = min(NY - 2, floor(v)), fy = v - j0;
    const sky = 1.06 - 0.14 * (y / (H - 1));
    for (let x = 0; x < W; x++) {
      let u = (x + 0.5) / 2 - 0.5; u = cl(u, 0, NX - 1);
      const i0 = min(NX - 2, floor(u)), fx = u - i0;
      const a = j0 * NX + i0, b = a + 1, c = a + NX, e = c + 1;
      const w00 = (1 - fx) * (1 - fy), w10 = fx * (1 - fy), w01 = (1 - fx) * fy, w11 = fx * fy;
      const g2n = S.G2[y * W + x];
      const wet = dW[a] * w00 + dW[b] * w10 + dW[c] * w01 + dW[e] * w11;
      const xm = dC[a] * w00 + dC[b] * w10 + dC[c] * w01 + dC[e] * w11;
      const cc = sm(0.2, 1.0, xm * (1 + 0.3 * g2n));
      const tk = 1 - exp(-xm / 4);
      const tt = dT[a] * w00 + dT[b] * w10 + dT[c] * w01 + dT[e] * w11;
      const hl = dG[a] * w00 + dG[b] * w10 + dG[c] * w01 + dG[e] * w11;
      const gl = dS[a] * w00 + dS[b] * w10 + dS[c] * w01 + dS[e] * w11;
      const un = dU[a] * w00 + dU[b] * w10 + dU[c] * w01 + dU[e] * w11;
      const sv = dV[a] * w00 + dV[b] * w10 + dV[c] * w01 + dV[e] * w11;
      const wx = dX[a] * w00 + dX[b] * w10 + dX[c] * w01 + dX[e] * w11;
      const pn = S.P[a] * w00 + S.P[b] * w10 + S.P[c] * w01 + S.P[e] * w11;
      const fs = dF[a] * w00 + dF[b] * w10 + dF[c] * w01 + dF[e] * w11;
      const g1 = S.G1[y * W + x], g2 = S.G2[y * W + x], g3 = S.G3[y * W + x];
      const tx = 0.06 * g1 + 0.05 * g3 + 0.04 * g2;
      const shade = sky * (1 + 0.035 * un);
      const dp = sm(0.45, 1, tt);
      hsv(0.59 + hue, 0.2, 0.58 * (1 + tx + 0.035 * pn) * shade, C);
      let r = C[0], g = C[1], bl = C[2];
      hsv(0.58 + hue, 0.30, 0.42 * (1 + 1.4 * tx + 0.08 * pn) * shade, C);
      r += (C[0] - r) * wet; g += (C[1] - g) * wet; bl += (C[2] - bl) * wet;
      hsv(0.56 + hue, 0.38, 0.31 * (1 + 1.6 * tx + 0.1 * pn) * shade, C);
      r += (C[0] - r) * dp * wet; g += (C[1] - g) * dp * wet; bl += (C[2] - bl) * dp * wet;
      // salt left in the pores stains the stone paler, a tide mark
      const st = 0.3 * sm(0.03, 0.9, wx) * (1 - 0.5 * wet);
      r += (0.86 - r) * st; g += (0.88 - g) * st; bl += (0.9 - bl) * st;
      // a film of water on the damp stone catches the light in drifting patches
      hsv(0.5 + hue, 0.4, 1, C);
      const sh = 0.2 * wet * (1 - 0.6 * dp) * sm(0.45, 1.05, sv) * (0.6 + 0.4 * pn);
      r += C[0] * sh * 0.5; g += C[1] * sh * 0.7; bl += C[2] * sh * 0.7;
      // dissolved salt, a cold glow in the water
      hsv(0.5 + hue, 0.35, 1, C);
      const gg = 0.22 * gl * wet * (1 - 0.5 * dp);
      r += C[0] * gg; g += C[1] * gg; bl += C[2] * gg;
      // the front
      hsv(0.5 + hue, 0.2, 1, C);
      const hh = 0.34 * hl * (0.4 + 0.6 * wet);
      r += C[0] * hh; g += C[1] * hh; bl += C[2] * hh;
      // crust: bright and warm where it is new, paler and greyer as it ages
      const lum = 0.82 + 0.16 * tk + 0.06 * g1 + 0.06 * g2;
      const cr = 0.86 + 0.14 * fs, cg = 0.88 + 0.12 * fs, cb = 0.92 + 0.07 * fs - 0.06 * (1 - tk) * fs;
      r += (cr * lum - r) * cc; g += (cg * lum - g) * cc; bl += (cb * lum - bl) * cc;
      display.setPixel(x, y, r > 1 ? 255 : r < 0 ? 0 : (r * 255) | 0, g > 1 ? 255 : g < 0 ? 0 : (g * 255) | 0, bl > 1 ? 255 : bl < 0 ? 0 : (bl * 255) | 0);
    }
  }
}
