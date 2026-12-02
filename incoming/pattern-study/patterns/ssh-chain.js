// ===== Patternflow pattern =====
// Title:   SSH Chain
// Family:  sshchain
// Idea:    The local density of states of an open chain of 64 sites whose hopping alternates strong and weak, one site to a column and the energy up the 128 rows, so that two bands of standing-wave fringes in teal and lavender sit apart across a gap, and where the weak bond ends the chain, or a domain wall between the two dimerisations runs along it, a round amber state shines in the middle of the gap and fades into the chain along its exponential tail, while the gap closes and reopens and the edge states melt into the bands and come back.
// Author:  patternflow-lab
// Date:    2026-12-02
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: the Su-Schrieffer-Heeger chain of polyacetylene (Wu-Pei Su, John Robert Schrieffer and Alan Heeger, 1979, years from memory) and the zero mode on a wall between two dimerisations of a Dirac field (Roman Jackiw and Claudio Rebbi, 1976, year from memory), a chain diagonalised again every frame with the implicit QL algorithm, original, pattern round 325
// Round:   325
// ===============================
// @matrix 64x128
// @knobs Hue=0..1, Dimer=0..4, Disorder=0..1, Wall=0..0.6
//
// Knob 1: Hue. 0 to 1, opening at 0. It turns the whole palette round the wheel: at 0 the lower band is teal, the upper band lavender and the states in the gap amber going to white; at 0.5 the bands are rose and apricot and the states blue-white. The bands stay a short step apart in hue, so no setting pairs a red with a green.
// Knob 2: Dimer. 0 to 4, opening at 2. Where the dimerisation of the chain is centred. At 2 the strong and weak hoppings v and w are equal on average and the gap sits shut or just open; below 2 the weak bond comes first, v over w drops to 0.4 at 0 and the chain is topological, the ends carry their states and the gap is wide; above 2 the strong bond comes first, v over w climbs to 2.5 at 4 and the gap is wide with nothing in it. The dimerisation still wanders by about 0.2 round the knob on slow waves of 60 to 140 s, so the gap opens and closes by itself.
// Knob 3: Disorder. 0 to 1, opening at 0. The width of the random on-site energies, 0.05 at 0 and 0.55 at 1 in units of the mean hopping, plus half as much random in the hoppings. Each site and bond wobbles on its own period of 20 to 110 s. At 0 the fringes are clean arches and the edge states hold at the middle of the gap; at 1 the band edges blur into the gap, the arches break into localised blobs and the edge states slide off the middle.
// Knob 4: Wall. 0 to 0.6, opening at 0.06. How fast the domain wall runs along the chain. At 0 it creeps (one site in 5 s); at 0.06 it crosses the 64 sites in about 40 s; at 0.6 it sweeps 16 sites a second. The wall leaves each end of the chain and returns, and while it is off the chain only the end states are left.
//
// What is drawn. Sixty-four sites make the 64 columns, the energy E runs up the rows from -2.25 to 2.25 in units of the mean hopping, and the brightness is the exact local density of states sum over n of |psi_n(x)|^2 times a line at E_n. The line is 0.75 of a Lorentzian 0.05 wide and 0.25 of one 0.3 wide, wider than the level spacing of 0.06, so the levels join. The chain is the tridiagonal matrix with hoppings 1 + m for the even bonds and 1 - m for the odd ones, m = m0 + A tanh((bond - xw) / xi), the wall at xw and 2.5 to 4 sites wide. With v over w = (1 + m) / (1 - m) below 1 an open end holds a state at E = 0 that falls as (v / w)^j over j cells; above 1 it holds none; and a wall across which m changes sign holds one too. Every frame the 64 by 64 matrix goes through the implicit QL algorithm with its eigenvectors (about 3 ms), and the states that lie inside the gap of the clean chain are coloured as the amber ones. The brightness curve is a logarithm, and each row of sites is smoothed over its neighbours, since a state of one sublattice only would light every other column.
// Cosmetic. The staggered energy of the Rice-Mele chain wanders by 0.1 and a common shift by 0.1, which lifts the edge states off the middle a little and breaks the mirror symmetry of the spectrum, and the mean hopping breathes by 6 percent so the band edges at plus and minus twice that move. A haze of six waves of 35 to 120 s, none of which belongs to the model, lights and darkens the panel in patches and turns the hue a little, and a faint column-by-column shimmer on its own periods rides on top. A little of the brightness is spread up and down the rows, so the gap holds a glow from the bands.

const W = 64;
const H = 128;
const N = 32;                                       // sites; two columns each
const CPS = W / N;
const EMAX = 2.25;
const { floor, abs, exp, sin, cos, sqrt, PI, min, max, tanh, pow } = Math;
const TAU = 2 * PI;
const cl = (v, a, b) => (v < a ? a : v > b ? b : v);
const sstep = (x) => (x <= 0 ? 0 : x >= 1 ? 1 : x * x * (3 - 2 * x));

const G1 = 0.03, G2 = 0.3, A1 = 0.9, A2 = 0.1;   // the two Lorentzians of a line
const NHZ = 6;                                      // haze waves

export function setup(params) {
  params.s = null;
}

function init() {
  const S = {
    t: 0,
    k: [0, 2, 0, 0.06],
    kk: null,
    ph1: 0.9, ph2: 2.1,                 // the wall's two phases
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
  const sp = 0.012 + 0.9 * cl(K[3], 0, 0.6);
  S.ph1 += d * sp;
  S.ph2 += d * sp * 0.6180339;
  const u = sin(S.ph1) + 0.42 * sin(S.ph2 + 1.1);
  const xw = 0.5 * (N - 1) + 0.47 * N * u;
  const xi = 1.7 + 0.4 * sin(0.083 * t + 0.4) + 0.25 * sin(0.151 * t + 2.0);
  const mc = (cl(K[1], 0, 4) - 2) * 0.17;
  const mmid = mc - 0.06 + 0.13 * sin(0.0733 * t + 1.9) + 0.09 * sin(0.0447 * t + 4.6) + 0.05 * sin(0.1139 * t + 0.3);
  const aw = 0.37 + 0.09 * sin(0.0611 * t + 3.1) + 0.05 * sin(0.1371 * t + 1.2);
  const tau = 1 + 0.055 * sin(0.0571 * t + 0.9) + 0.035 * sin(0.0301 * t + 2.2);
  const us = 0.1 * sin(0.0467 * t + 0.7) + 0.06 * sin(0.0821 * t + 3.3);
  const sh = 0.09 * sin(0.0391 * t + 2.2) + 0.05 * sin(0.0873 * t + 5.1);
  const D = 0.05 + 0.5 * cl(K[2], 0, 1);
  S.xw = xw; S.mmid = mmid; S.aw = aw; S.off = sh;
  const mL = mmid - aw, mR = mmid + aw;
  const lenL = cl(xw / 5, 0, 1), lenR = cl((N - 1 - xw) / 5, 0, 1);
  const gapE = 2 * min(abs(mL) + (1 - lenL), abs(mR) + (1 - lenR));
  S.gap = sqrt(gapE * gapE + 4 * us * us);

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

export function draw(display, params) {
  if (!params.s) update(0, { knobValues: [0, 2, 0, 0.06] }, params);
  const S = params.s;
  const t = S.t + 11;
  const K = S.kk;
  const hue0 = cl(K[0], 0, 1);
  const LC = S.LC, LH = S.LH;

  // ---- haze: slow waves that are not part of the model
  const hz = S.hz;
  const hzc = [];
  for (let j = 0; j < NHZ; j++) hzc.push(hz[j].w * t + hz[j].p);
  const col = [0, 0, 0], col2 = [0, 0, 0];
  const bright = S.BL;
  const CON = 2.6;

  // brightness first, kept for the bloom
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const i = y * W + x;
      bright[i] = LC[i] + LH[i];
    }
  }
  const TM = S.TM;
  // a vertical blur of the brightness: the glow of the bands into the gap
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      let acc = 0, wt = 0;
      for (let k = -9; k <= 9; k += 3) {
        const yy = y + k;
        if (yy < 0 || yy >= H) continue;
        const g = exp(-(k * k) / 60);
        acc += g * bright[yy * W + x]; wt += g;
      }
      TM[y * W + x] = acc / wt;
    }
  }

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
      hzA *= 0.34; hzB *= 0.34;
      const shim = 1 + 0.07 * sin(S.shim[x * 4] * t + S.shim[x * 4 + 1]) + 0.05 * sin(S.shim[x * 4 + 2] * t + S.shim[x * 4 + 3]);
      const gain = (1 + 0.42 * hzA) * shim;
      const lc = LC[i], lh = LH[i];
      const lcc = max(0, TM[i] + CON * (lc - TM[i]));
      const fl = 1 - exp(-pow(lcc / 0.4, 0.85));
      const fg = 1 - exp(-pow(TM[i] / 0.4, 0.85));
      const floor0 = 0.12 + 0.07 * hzB;
      const bc = floor0 + (1 - floor0) * (fl + 0.5 * fg * (1 - fl));
      const bh = 1 - exp(-pow(lh / 0.5, 0.85));
      // cool band colour
      const hc = hue0 + 0.47 + 0.23 * eb + 0.045 * hzB;
      hsv(hc, 0.82 - 0.3 * bc * bc, bc * gain, col);
      // hot colour
      hsv(hue0 + 0.09 + 0.02 * hzB, 0.95 * (1 - bh * bh * bh), bh * (0.85 + 0.3 * gain), col2);
      let r = col[0] + col2[0], g = col[1] + col2[1], b = col[2] + col2[2];
      r = 1 - exp(-1.5 * r); g = 1 - exp(-1.5 * g); b = 1 - exp(-1.5 * b);
      display.setPixel(x, y, floor(255 * r), floor(255 * g), floor(255 * b));
    }
  }
}
