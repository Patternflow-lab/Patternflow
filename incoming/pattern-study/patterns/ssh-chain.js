// ===== Patternflow pattern =====
// Title:   SSH Chain
// Family:  sshchain
// Idea:    The local density of states of an open chain of 32 sites, two columns to a site and the energy up the 128 rows, so that two bands of standing-wave rings in teal and lavender sit apart across a gap, and where the weak bond ends the chain, or a domain wall between the two dimerisations runs along it, a round amber state shines in the middle of the gap and fades into the chain along its exponential tail, while the gap closes and reopens and the edge states melt into the bands and come back.
// Author:  patternflow-lab
// Date:    2026-12-02
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: the Su-Schrieffer-Heeger chain of polyacetylene (Wu-Pei Su, John Robert Schrieffer and Alan Heeger, 1979, years from memory) and the zero mode on a wall between two dimerisations of a Dirac field (Roman Jackiw and Claudio Rebbi, 1976, year from memory), a chain diagonalised again every frame with the implicit QL algorithm, original, pattern round 325
// Round:   325
// ===============================
// @matrix 64x128
// @knobs Hue=0..1, Dimer=0..4, Disorder=0..1, Wall=0..0.6
//
// Knob 1: Hue. 0 to 1, opening at 0. It slides the palette through five sets and never pairs a red with a green. At 0 the lower band is teal, the upper band lavender and the states in the gap amber going to white; at 0.25 azure and violet; at 0.5 indigo and magenta; at 1 violet-rose and pink. The states in the gap stay gold to white in all of them.
// Knob 2: Dimer. 0 to 4, opening at 2. Where the dimerisation m of the chain is centred, the hoppings being 1 + m and 1 - m in turn, so v over w is (1 + m) / (1 - m). At 2 the centre is m = -0.14 (v over w 0.75), which puts the two sides of the wall at v over w 0.3 (topological, a wide gap) and 1.6 (a narrow one); at 0 the centre is -0.48 and the whole chain is topological, so only the two ends carry states; at 4 the centre is +0.2 and nothing sits in the gap. On top of the knob the dimerisation wanders by up to 0.27 on slow waves of 55 to 140 s, so the gap shuts and opens on its own.
// Knob 3: Disorder. 0 to 1, opening at 0. The size of the random on-site energies, up to 0.15 at 0 and 0.68 at 1 in units of the mean hopping, and half as much in the hoppings. Each site and bond wobbles on its own two waves of 20 to 110 s. At 0 the rings are clean and the states in the gap hold near the middle; at 1 the band edges blur into the gap, the rings break into blobs where the states have localised and the edge states slide off the middle.
// Knob 4: Wall. 0 to 0.6, opening at 0.06. How fast the domain wall runs along the chain. It swings to and fro on two incommensurate sine phases whose rate is 0.03 + 1.5 K4 rad/s: at 0 its fastest is 0.6 site a second, at the opening 2.3 sites (4.5 columns) a second with a swing of about 50 s, at 0.6 some 17 sites a second. Now and then it leaves the chain at one end and comes back, and while it is off only the end states are left.
//
// What is drawn. Thirty-two sites of two columns each, the energy E up the rows from -2.25 to 2.25 in units of the mean hopping (28 rows to a unit), and the brightness is the exact local density of states, the sum over the eigenstates n of |psi_n(x)|^2 times a line at E_n. The line is 0.9 of a Lorentzian 0.04 wide and 0.1 of one 0.3 wide; the levels lie 0.12 apart (3.4 rows) in the bands, so the lines part into rings and ripples. The chain is the tridiagonal matrix with hoppings tau (1 + m) on the even bonds and tau (1 - m) on the odd ones and m = m0 + A tanh((bond - xw) / xi), the wall at xw and 2 to 5 columns thick. With v over w below 1 an open end holds a state at E = 0 that falls as (v / w)^j over j cells; above 1 it holds none; and a wall across which m changes sign holds one too. Every frame the 32 by 32 matrix goes through the implicit QL algorithm with its eigenvectors, and the states that lie inside the gap of the clean chain (half the gap or less from the middle) are the amber ones. The probability of a state is smoothed over its neighbouring sites, since a state of one sublattice only would light every other site, and drawn linearly between the sites.
// Cosmetic. A staggered energy (the Rice-Mele chain) of up to 0.24 and a common shift of up to 0.19 lift the edge states off the middle and break the mirror symmetry of the spectrum; the mean hopping breathes by 9 percent, so the band edges at plus and minus twice that move. The rings ride on the density along each row, and their contrast is lifted 2.8 times, which is not physics; the glow of the bands into the gap is the brightness blurred up and down the rows and put back on, and the gap holds a floor of dim light that grows with its width. Eight waves of 35 to 120 s and 24 to 94 LED across, none of which belongs to the model, light and darken the panel in patches and turn the hue, six more wash the red, green and blue of the picture on their own, and every column shimmers a few percent on its own two periods of 14 to 64 s. The hot states are spread a little both ways so that they are round.

const W = 64;
const H = 128;
const N = 32;                                       // sites; two columns each
const CPS = W / N;
const EMAX = 2.25;
const { floor, abs, exp, sin, cos, sqrt, PI, min, max, tanh, pow } = Math;
const TAU = 2 * PI;
const cl = (v, a, b) => (v < a ? a : v > b ? b : v);
const sstep = (x) => (x <= 0 ? 0 : x >= 1 ? 1 : x * x * (3 - 2 * x));

const G1 = 0.04, G2 = 0.3, A1 = 0.9, A2 = 0.1;   // the two Lorentzians of a line
const NHZ = 8;                                      // haze waves

export function setup(params) {
  params.s = null;
}

function init() {
  const S = {
    t: 0,
    k: [0, 2, 0, 0.06],
    kk: null,
    ph1: -0.5, ph2: 2.1,                 // the wall's two phases
    d: new Float64Array(N),
    e: new Float64Array(N),
    zt: new Float64Array(N * N),
    P: new Float64Array(W),
    PS: new Float64Array(N),
    hot: new Float64Array(N),
    eps: new Float64Array(N),
    tb: new Float64Array(N),
    LC: new Float32Array(H * W),
    LH: new Float32Array(H * W),
    BL: new Float32Array(H * W),
    BX: new Float32Array(H * W),
    HB: new Float32Array(H * W),
    T2: new Float32Array(H * W),
    gapS: 0.6,
    TM: new Float32Array(H * W),
    done: false,
    wob: new Float64Array(N * 8),       // per site and bond: two waves each, omega and phase
    shim: new Float64Array(W * 4),      // per column
    hz: [],
    xw: 20, mmid: 0, aw: 0.4, gap: 0.6, off: 0,
  };
  for (let i = 0; i < N; i++) {
    const b = i * 8;
    S.wob[b] = TAU / (20 + 90 * Math.random());
    S.wob[b + 1] = TAU * Math.random();
    S.wob[b + 2] = TAU / (20 + 90 * Math.random());
    S.wob[b + 3] = TAU * Math.random();
    S.wob[b + 4] = TAU / (20 + 90 * Math.random());
    S.wob[b + 5] = TAU * Math.random();
    S.wob[b + 6] = TAU / (20 + 90 * Math.random());
    S.wob[b + 7] = TAU * Math.random();
  }
  for (let x = 0; x < W; x++) {
    S.shim[x * 4] = TAU / (14 + 50 * Math.random());
    S.shim[x * 4 + 1] = TAU * Math.random();
    S.shim[x * 4 + 2] = TAU / (14 + 50 * Math.random());
    S.shim[x * 4 + 3] = TAU * Math.random();
  }
  for (let j = 0; j < NHZ; j++) {
    const lam = 24 + 70 * Math.random();
    const ang = TAU * Math.random();
    S.hz.push({
      kx: TAU / lam * cos(ang), ky: TAU / lam * sin(ang) * 0.6,
      w: TAU / (35 + 85 * Math.random()), p: TAU * Math.random(),
      a: 0.6 + 0.4 * Math.random(), s: j % 2,
    });
  }
  S.wash = [];
  for (let j = 0; j < 6; j++) {
    const lam = 30 + 80 * Math.random(), ang = TAU * Math.random();
    S.wash.push({ kx: TAU / lam * cos(ang), ky: TAU / lam * sin(ang) * 0.7, w: TAU / (40 + 80 * Math.random()), p: TAU * Math.random() });
  }
  return S;
}

// Implicit QL with eigenvectors for a symmetric tridiagonal matrix. d is the diagonal, e[i] the
// coupling of i and i + 1 (e[n - 1] = 0), zt row i the eigenvector of eigenvalue d[i].
function tqli(d, e, zt, n) {
  zt.fill(0);
  for (let i = 0; i < n; i++) zt[i * n + i] = 1;
  for (let l = 0; l < n; l++) {
    let iter = 0, m;
    do {
      for (m = l; m < n - 1; m++) {
        const dd = abs(d[m]) + abs(d[m + 1]);
        if (abs(e[m]) <= 1e-15 * dd) break;
      }
      if (m !== l) {
        if (iter++ === 50) break;
        let g = (d[l + 1] - d[l]) / (2 * e[l]);
        let r = sqrt(g * g + 1);
        g = d[m] - d[l] + e[l] / (g + (g >= 0 ? abs(r) : -abs(r)));
        let s = 1, c = 1, p = 0, i;
        for (i = m - 1; i >= l; i--) {
          const f = s * e[i], b = c * e[i];
          r = sqrt(f * f + g * g);
          e[i + 1] = r;
          if (r === 0) { d[i + 1] -= p; e[m] = 0; break; }
          s = f / r; c = g / r;
          g = d[i + 1] - p;
          r = (d[i] - g) * s + 2 * c * b;
          p = s * r;
          d[i + 1] = g + p;
          g = c * r - b;
          const o0 = i * n, o1 = (i + 1) * n;
          for (let k = 0; k < n; k++) {
            const f2 = zt[o1 + k];
            zt[o1 + k] = s * zt[o0 + k] + c * f2;
            zt[o0 + k] = c * zt[o0 + k] - s * f2;
          }
        }
        if (r === 0 && i >= l) continue;
        d[l] -= p; e[l] = g; e[m] = 0;
      }
    } while (m !== l);
  }
}

export function update(dt, input, params) {
  if (!params.s) params.s = init();
  const S = params.s;
  const kv = (input && input.knobValues) || [0, 2, 0, 0.06];
  for (let i = 0; i < 4; i++) if (isFinite(kv[i])) S.k[i] = kv[i];
  const d = cl(dt || 0, 0, 0.1);
  if (!S.kk) S.kk = S.k.slice();
  else {
    const ee = 1 - exp(-d / 0.25);
    for (let i = 0; i < 4; i++) S.kk[i] += (S.k[i] - S.kk[i]) * ee;
  }
  S.t += d;
  step(S, d);
}

function step(S, d) {
  const t = S.t + 11;
  const K = S.kk;
  // ---- the model's parameters
  const sp = 0.03 + 1.5 * cl(K[3], 0, 0.6);
  S.ph1 += d * sp;
  S.ph2 += d * sp * 0.6180339;
  const u = sin(S.ph1) + 0.42 * sin(S.ph2 + 1.1);
  const xw = 0.5 * (N - 1) + 0.47 * N * u;
  const xi = 1.7 + 0.4 * sin(0.083 * t + 0.4) + 0.25 * sin(0.151 * t + 2.0);
  const mc = (cl(K[1], 0, 4) - 2) * 0.17 - 0.08;
  const mmid = mc - 0.06 + 0.13 * sin(0.0733 * t + 1.9) + 0.09 * sin(0.0447 * t + 4.6) + 0.05 * sin(0.1139 * t + 0.3);
  const aw = 0.37 + 0.09 * sin(0.0611 * t + 3.1) + 0.05 * sin(0.1371 * t + 1.2);
  const tau = 1 + 0.055 * sin(0.0571 * t + 0.9) + 0.035 * sin(0.0301 * t + 2.2);
  const us = 0.15 * sin(0.0467 * t + 0.7) + 0.09 * sin(0.0821 * t + 3.3);
  const sh = 0.12 * sin(0.0391 * t + 2.2) + 0.07 * sin(0.0873 * t + 5.1);
  const D = 0.1 + 0.35 * cl(K[2], 0, 1);
  S.xw = xw; S.mmid = mmid; S.aw = aw; S.off = sh;
  const mL = mmid - aw, mR = mmid + aw;
  const lenL = cl(xw / 5, 0, 1), lenR = cl((N - 1 - xw) / 5, 0, 1);
  const gapE = 2 * min(abs(mL) + (1 - lenL), abs(mR) + (1 - lenR));
  S.gap = sqrt(gapE * gapE + 4 * us * us);
  S.gapS += (S.gap - S.gapS) * (1 - exp(-d / 2));

  // ---- the matrix
  const dg = S.d, eg = S.e, wob = S.wob;
  for (let n = 0; n < N; n++) {
    const b = n * 8;
    const w1 = 0.62 * sin(wob[b] * t + wob[b + 1]) + 0.38 * sin(wob[b + 2] * t + wob[b + 3]);
    dg[n] = sh + (n & 1 ? -us : us) + D * 1.5 * w1;
    if (n < N - 1) {
      const w2 = 0.62 * sin(wob[b + 4] * t + wob[b + 5]) + 0.38 * sin(wob[b + 6] * t + wob[b + 7]);
      const m = mmid + aw * tanh((n + 0.5 - xw) / xi);
      eg[n] = tau * (1 + (n & 1 ? -m : m)) + 0.5 * D * 1.5 * w2;
    } else eg[n] = 0;
  }
  tqli(dg, eg, S.zt, N);

  // ---- which states are the amber ones
  const hot = S.hot;
  const open = sstep((S.gap - 0.08) / 0.25);
  for (let n = 0; n < N; n++) {
    const q = abs(dg[n] - sh) / (S.gap + 0.03);
    hot[n] = open * (1 - sstep((q - 0.5) / 0.4));
  }

  // ---- the local density of states
  const LC = S.LC, LH = S.LH, zt = S.zt, P = S.P, PS = S.PS;
  LC.fill(0); LH.fill(0);
  for (let n = 0; n < N; n++) {
    const En = dg[n], hn = hot[n], o = n * N;
    for (let x = 0; x < N; x++) {
      const a = zt[o + (x > 0 ? x - 1 : 0)], b = zt[o + x], c = zt[o + (x < N - 1 ? x + 1 : N - 1)];
      PS[x] = 0.25 * a * a + 0.5 * b * b + 0.25 * c * c;
    }
    for (let x = 0; x < W; x++) {
      const q = cl((x + 0.5) / CPS - 0.5, 0, N - 1), i0 = min(floor(q), N - 2), f = q - i0;
      P[x] = PS[i0] * (1 - f) + PS[i0 + 1] * f;
    }
    for (let y = 0; y < H; y++) {
      const E = EMAX - ((y + 0.5) / H) * 2 * EMAX - En;
      const E2 = E * E;
      const kv = A1 * G1 / (PI * (E2 + G1 * G1)) + A2 * G2 / (PI * (E2 + G2 * G2));
      const base = y * W;
      if (hn > 0.995) { for (let x = 0; x < W; x++) LH[base + x] += kv * P[x]; }
      else if (hn < 0.005) { for (let x = 0; x < W; x++) LC[base + x] += kv * P[x]; }
      else {
        const ch = kv * hn, cc = kv - ch;
        for (let x = 0; x < W; x++) { LH[base + x] += ch * P[x]; LC[base + x] += cc * P[x]; }
      }
    }
  }
  S.done = true;
}

function hsv(h, s, v, out) {
  h -= floor(h);
  const i = floor(h * 6), f = h * 6 - i;
  const p = v * (1 - s), q = v * (1 - s * f), t2 = v * (1 - s * (1 - f));
  switch (i % 6) {
    case 0: out[0] = v; out[1] = t2; out[2] = p; break;
    case 1: out[0] = q; out[1] = v; out[2] = p; break;
    case 2: out[0] = p; out[1] = v; out[2] = t2; break;
    case 3: out[0] = p; out[1] = q; out[2] = v; break;
    case 4: out[0] = t2; out[1] = p; out[2] = v; break;
    default: out[0] = v; out[1] = p; out[2] = q;
  }
}

// Palette stops over the Hue knob: lower band, upper band, hot state, as hues on the wheel.
const PAL = [
  [0.00, 0.47, 0.72, 0.09],
  [0.25, 0.56, 0.78, 0.11],
  [0.50, 0.67, 0.86, 0.13],
  [0.75, 0.77, 0.90, 0.14],
  [1.00, 0.85, 0.93, 0.12],
];
function palette(k, out) {
  k = cl(k, 0, 1);
  let i = 0;
  while (i < PAL.length - 2 && k > PAL[i + 1][0]) i++;
  const f = (k - PAL[i][0]) / (PAL[i + 1][0] - PAL[i][0]);
  for (let j = 0; j < 3; j++) out[j] = PAL[i][j + 1] + (PAL[i + 1][j + 1] - PAL[i][j + 1]) * f;
}

export function draw(display, params) {
  if (!params.s) update(0, { knobValues: [0, 2, 0, 0.06] }, params);
  const S = params.s;
  const t = S.t + 11;
  const K = S.kk;
  const pal = [0, 0, 0];
  palette(K[0], pal);
  const LC = S.LC, LH = S.LH;

  // ---- haze: slow waves that are not part of the model
  const hz = S.hz;
  const hzc = [];
  for (let j = 0; j < NHZ; j++) hzc.push(hz[j].w * t + hz[j].p);
  const wsh = S.wash, wc = [];
  for (let j = 0; j < 6; j++) wc.push(wsh[j].w * t + wsh[j].p);
  const col = [0, 0, 0], col2 = [0, 0, 0];
  const bright = S.BL, TM = S.TM, BX = S.BX, HB = S.HB, T2 = S.T2;
  const CON = 2.8;

  for (let i = 0; i < W * H; i++) bright[i] = LC[i] + LH[i];
  // a vertical blur of the brightness: the glow of the bands into the gap
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      let acc = 0, wt = 0;
      for (let k = -15; k <= 15; k += 3) {
        const yy = y + k;
        if (yy < 0 || yy >= H) continue;
        const g = exp(-(k * k) / 130);
        acc += g * bright[yy * W + x]; wt += g;
      }
      TM[y * W + x] = acc / wt;
    }
  }
  // along each row of the cool field, the mean over 11 columns: what the fringes ride on
  for (let y = 0; y < H; y++) {
    const o = y * W;
    for (let x = 0; x < W; x++) {
      let acc = 0, n = 0;
      for (let k = -5; k <= 5; k++) { const xx = x + k; if (xx >= 0 && xx < W) { acc += LC[o + xx]; n++; } }
      BX[o + x] = acc / n;
    }
  }
  // the hot field spread a little both ways, so a state is a round blob
  for (let y = 0; y < H; y++) {
    const o = y * W;
    for (let x = 0; x < W; x++) {
      let acc = 0, wt = 0;
      for (let k = -2; k <= 2; k++) {
        const xx = x + k;
        if (xx < 0 || xx >= W) continue;
        const g = 3 - abs(k);
        acc += g * LH[o + xx]; wt += g;
      }
      T2[o + x] = acc / wt;
    }
  }
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      let acc = 0, wt = 0;
      for (let k = -2; k <= 2; k++) {
        const yy = y + k;
        if (yy < 0 || yy >= H) continue;
        const g = 3 - abs(k);
        acc += g * T2[yy * W + x]; wt += g;
      }
      HB[y * W + x] = acc / wt;
    }
  }

  const gapF = sstep(S.gapS / 1.1);
  for (let y = 0; y < H; y++) {
    const E = EMAX - ((y + 0.5) / H) * 2 * EMAX;
    const eb = sstep((E - S.off + 1.5) / 3);       // 0 low band, 1 high band
    for (let x = 0; x < W; x++) {
      const i = y * W + x;
      let hzA = 0, hzB = 0;
      for (let j = 0; j < NHZ; j++) {
        const v = sin(hz[j].kx * x + hz[j].ky * y + hzc[j]) * hz[j].a;
        if (hz[j].s) hzB += v; else hzA += v;
      }
      hzA *= 0.3; hzB *= 0.3;
      const shim = 1 + 0.035 * sin(S.shim[x * 4] * t + S.shim[x * 4 + 1]) + 0.025 * sin(S.shim[x * 4 + 2] * t + S.shim[x * 4 + 3]);
      const gain = (1 + 0.65 * hzA) * shim;
      const lc = LC[i];
      const lcc = max(0, BX[i] + CON * (lc - BX[i]));
      const fl = 1 - exp(-pow(lcc / 0.4, 0.85));
      const fg = 1 - exp(-pow(TM[i] / 0.4, 0.85));
      const floor0 = 0.13 + 0.09 * hzB + 0.1 * gapF;
      const bc = floor0 + (1 - floor0) * (fl + 0.5 * fg * (1 - fl));
      const lh = 0.55 * LH[i] + 0.9 * HB[i];
      const bh = 1 - exp(-pow(lh / 0.5, 0.85));
      // cool band colour
      const hc = pal[0] + (pal[1] - pal[0]) * eb + 0.08 * hzB;
      hsv(hc, 0.82 - 0.3 * bc * bc, bc * gain, col);
      // hot colour
      hsv(pal[2] + 0.02 * hzB, 0.9 * (1 - bh * bh * bh), bh * (0.85 + 0.3 * gain), col2);
      let w0 = 0, w1 = 0, w2 = 0;
      for (let j = 0; j < 6; j++) {
        const v = sin(wsh[j].kx * x + wsh[j].ky * y + wc[j]);
        if (j < 2) w0 += v; else if (j < 4) w1 += v; else w2 += v;
      }
      let r = (col[0] + col2[0]) * (1 + 0.1 * w0), g = (col[1] + col2[1]) * (1 + 0.1 * w1), b = (col[2] + col2[2]) * (1 + 0.1 * w2);
      r = 1 - exp(-1.5 * r); g = 1 - exp(-1.5 * g); b = 1 - exp(-1.5 * b);
      display.setPixel(x, y, floor(255 * r), floor(255 * g), floor(255 * b));
    }
  }
}
