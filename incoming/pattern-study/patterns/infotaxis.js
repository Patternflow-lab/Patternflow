// ===== Patternflow pattern =====
// Title:   Infotaxis
// Family:  olfactorysearch
// Idea:    A searcher that smells a hidden, wandering source in a gusting wind walks to wherever its belief would shrink most, and the picture is that belief: a broad glow that cuts to a wedge upwind of each puff it catches, slides as the source drifts and burns to a bright core as hits pile up.
// Author:  patternflow-lab
// Date:    2026-11-30
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: infotaxis, Massimo Vergassola, Emmanuel Villermaux and Boris Shraiman, 2007; a Bayesian search that moves to where the expected entropy of its belief falls most.
// Round:   299
// ===============================
// @matrix 64x128
// @knobs Hue=0..1, Wind=0..4, Scent=0..1, Wander=0..1
//
// Knob 1: Hue. Turns the hot end of the heat map round the wheel while the ground only sways about indigo, so it never goes brown; at 0 the belief runs dark indigo, violet, magenta, orange, near white. The searcher, its trail and the pulses stay pale aqua on any hue, and the hot end drifts a little on its own over half a minute or so.
// Knob 2: Wind. 0 to 4, opening at 2. How fast the wind carries the puffs, from about 1 cell a second to 3.5 (a cell is 2 LEDs), and how far and how fast it turns. A gust comes and goes on top, so the wedge cut upwind of each hit swings wide and the plume stretches at the high end, and sits nearly still at the low one.
// Knob 3: Scent. 0 to 1, opening at 0. How often the source lets go of a puff, from 1.6 a second to 4.6; the puffs ride the wind to the end of the panel as a teal plume. The nose also smells a puff that is not there about once in twelve seconds, which cuts a false wedge into the belief. A rich plume gives hits all the time and the belief burns to a core fast; a thin one leaves the searcher mostly in silence, hunting through a wide glow.
// Knob 4: Wander. 0 to 1, opening near the low end. How fast the hidden source drifts, in bursts, from about 1.5 cells a second to 4.5 on average, and never still for long. A slow source is caught and held, a quick one outruns the searcher, and the belief has to stay broad and be found again.

const W = 64, H = 128, NPX = W * H;
const GX = 32, GY = 64, N = GX * GY;
const { floor, min, max, abs, exp, log, sqrt, sin, cos, atan2, tanh, pow, PI } = Math;
const TAU = 2 * PI;
const cl = (v, a, b) => (v < a ? a : v > b ? b : v);
const frac = (v) => v - floor(v);
const sstep = (a, b, x) => {
  const t = cl((x - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};
const gauss = () => (Math.random() + Math.random() + Math.random() - 1.5) * 2;
const ouStep = (v, d, tau, sd) => {
  const a = exp(-d / tau);
  return v * a + sd * sqrt(1 - a * a) * gauss();
};
const wrapA = (a) => a - TAU * floor((a + PI) / TAU);

const SUB = 1 / 30;        // one physics step
const DEC = 0.36;          // a decision about three times a second
const PRE = 45;            // seconds run before the first frame
const NT = 44;             // trail samples, one per step
const MAXP = 150, MAXPU = 6;
const FALSE_RATE = 0.08;   // the nose now and then smells a puff that is not there, per second
const GLOW = 0.33;         // the top of the afterglow on the colour ramp
const CORE = 0.4;          // the share of the belief that sighting pulls onto the source
const TAUQ = 12;           // the time constant of the belief's afterglow, seconds
const SIGHT = 2;           // the searcher sees the source inside this many cells
const TAUC = 20;           // a puff goes stale with this time constant, which sets how far downwind a hit can come from

// ---- colour ---------------------------------------------------------------
function hsv(h, s, v, out, o) {
  h = (h - floor(h)) * 6;
  const i = floor(h) % 6, f = h - floor(h), p = v * (1 - s), q = v * (1 - f * s), t = v * (1 - (1 - f) * s);
  out[o] = (i === 0 || i === 5 ? v : i === 1 ? q : i === 4 ? t : p) * 255;
  out[o + 1] = (i === 1 || i === 2 ? v : i === 0 ? t : i === 3 ? q : p) * 255;
  out[o + 2] = (i === 3 || i === 4 ? v : i === 2 ? t : i === 5 ? q : p) * 255;
}
// A dim colour on the red-orange-yellow stretch of the wheel reads brown, so it is lifted and paled there.
function dim(h, s, v, out, o) {
  const c = frac(h), b = c > 0.9 ? sstep(0.9, 0.97, c) : 1 - sstep(0.12, 0.2, c);
  hsv(h, s * (1 - 0.5 * b), min(1, v * (1 + 1.1 * b * (1 - v))), out, o);
}
// The heat ramp: position, hue, saturation, value.
const KEY = [
  [0.0, 0.665, 0.9, 0.21],
  [0.2, 0.735, 0.9, 0.31],
  [0.4, 0.83, 0.88, 0.44],
  [0.62, 0.97, 0.85, 0.7],
  [0.8, 1.06, 0.7, 0.93],
  [1.0, 1.1, 0.08, 1],
];
// The ground sways about indigo with the Hue knob, so it never goes brown; the hot end of the ramp turns through
// the whole wheel, and drifts a little on its own (hd). The tones between run from one to the other the short way round.
function buildLut(st, hue) {
  const lut = st.lut, g = 0.665 + 0.1 * sin(TAU * hue), p = 1.06 + hue;
  const dh = p - g - floor(p - g + 0.5) + st.hd;
  for (let i = 0; i < 256; i++) {
    const t = i / 255;
    let k = 0;
    while (k < KEY.length - 2 && t > KEY[k + 1][0]) k++;
    const a = KEY[k], b = KEY[k + 1], f = cl((t - a[0]) / (b[0] - a[0]), 0, 1);
    dim(g + dh * sstep(0, 0.8, t), a[2] + (b[2] - a[2]) * f, a[3] + (b[3] - a[3]) * f, lut, i * 3);
  }
  hsv(g - 0.165, 0.6, 0.95, st.teal, 0);
}

// ---- state ----------------------------------------------------------------
export function setup(params) {
  const CX = new Float64Array(N), CY = new Float64Array(N);
  for (let j = 0; j < GY; j++)
    for (let i = 0; i < GX; i++) {
      CX[j * GX + i] = i + 0.5;
      CY[j * GX + i] = j + 0.5;
    }
  const xi0 = new Int32Array(W), xi1 = new Int32Array(W), xf = new Float32Array(W);
  const yi0 = new Int32Array(H), yi1 = new Int32Array(H), yf = new Float32Array(H);
  for (let x = 0; x < W; x++) {
    const u = (x + 0.5) / 2 - 0.5, i0 = floor(u);
    xi0[x] = cl(i0, 0, GX - 1);
    xi1[x] = cl(i0 + 1, 0, GX - 1);
    xf[x] = u - i0;
  }
  for (let y = 0; y < H; y++) {
    const u = (y + 0.5) / 2 - 0.5, i0 = floor(u);
    yi0[y] = cl(i0, 0, GY - 1);
    yi1[y] = cl(i0 + 1, 0, GY - 1);
    yf[y] = u - i0;
  }
  const ci = 4 + floor(Math.random() * (GX - 8)), cj = 8 + floor(Math.random() * (GY - 16));
  params.st = {
    t: -PRE, init: false, acc: 0, k: [0, 2, 0, 0.06], dtc: 0,
    CX, CY, P: new Float64Array(N).fill(1 / N), T: new Float64Array(N), Rb: new Float64Array(N), lw: new Float64Array(N),
    Q: new Float64Array(N).fill(1 / N), qs: new Float64Array(N), lnP: new Float64Array(N), srt: new Float64Array(N), vc: new Float32Array(N), lo: -9,
    // the hidden source
    sx: 6 + Math.random() * 20, sy: 10 + Math.random() * 44, sh: Math.random() * TAU, sz: gauss(),
    // the wind
    wf1: Math.random() * TAU, wf2: Math.random() * TAU, wou: 0.4 * gauss(), gz: gauss(), phi: PI / 2, wsp: 3, wc: 0, wsn: 1,
    L: 20, R0: 1,
    // the searcher
    ci, cj, mdx: 0, mdy: 0, ax: ci + 0.5, ay: cj + 0.5, px: ci + 0.5, py: cj + 0.5, dtm: 0,
    trail: new Float32Array(2 * NT), tn: 0,
    // puffs, pulses, the star
    pn: 0, pgx: new Float32Array(MAXP), pgy: new Float32Array(MAXP), pvx: new Float32Array(MAXP), pvy: new Float32Array(MAXP),
    pag: new Float32Array(MAXP), pit: new Float32Array(MAXP), pck: new Uint8Array(MAXP), S: new Float32Array(N),
    un: 0, ux: new Float32Array(MAXPU), uy: new Float32Array(MAXPU), ua: new Float32Array(MAXPU).fill(9),
    found: false, star: 0, lastStar: -99, hits: 0,
    // display
    hue: -9, hd: 0, hdo: 0, hdb: -9, lut: new Float32Array(768), teal: new Float32Array(3),
    xi0, xi1, xf, yi0, yi1, yf,
    R: new Float32Array(NPX), G: new Float32Array(NPX), B: new Float32Array(NPX),
  };
}

// ---- the belief -----------------------------------------------------------
// The Vergassola hit rate at the searcher from a source at each cell: a cone that opens downwind of the
// source and thins as exp(-downwind / L), nearly zero upwind.
function rates(st, px, py, out) {
  const { CX, CY } = st, wc = st.wc, wsn = st.wsn, il = 1 / st.L, R0 = st.R0, fl = 0.003 * R0;
  for (let c = 0; c < N; c++) {
    const dx = px - CX[c], dy = py - CY[c];
    const u = dx * wc + dy * wsn, v = dy * wc - dx * wsn;
    if (u > 0) {
      const sg = 1.5 + 0.3 * u;
      out[c] = R0 * exp(-(v * v) / (2 * sg * sg) - u * il) + fl;
    } else out[c] = R0 * exp(-(v * v) / 3.38 + u * 1.4) + fl;
  }
}

function diffuse(st, a) {
  const P = st.P, T = st.T;
  for (let j = 0; j < GY; j++) {
    const r = j * GX;
    for (let i = 0; i < GX; i++) {
      const p = P[r + i], l = i > 0 ? P[r + i - 1] : p, q = i < GX - 1 ? P[r + i + 1] : p;
      T[r + i] = p + a * (l + q - 2 * p);
    }
  }
  for (let j = 0; j < GY; j++) {
    const r = j * GX;
    for (let i = 0; i < GX; i++) {
      const c = r + i, p = T[c], u = j > 0 ? T[c - GX] : p, dn = j < GY - 1 ? T[c + GX] : p;
      P[c] = p + a * (u + dn - 2 * p);
    }
  }
}

function bayes(st, d, hit, D) {
  const P = st.P, Rb = st.Rb, R0 = st.R0;
  rates(st, st.px, st.py, Rb);
  // Nothing in sight: the cells round the searcher are ruled out, quickly.
  if (!st.found) {
    const px = st.px, py = st.py;
    const i0 = max(0, floor(px - 3)), i1 = min(GX - 1, floor(px + 3)), j0 = max(0, floor(py - 3)), j1 = min(GY - 1, floor(py + 3));
    for (let j = j0; j <= j1; j++)
      for (let i = i0; i <= i1; i++) {
        const dx = i + 0.5 - px, dy = j + 0.5 - py, dd = sqrt(dx * dx + dy * dy);
        Rb[j * GX + i] += 4.5 * (1 - sstep(SIGHT - 0.35, SIGHT + 0.4, dd));
      }
  }
  if (hit) {
    const fl = 0.25 * R0 * d;
    for (let c = 0; c < N; c++) {
      const x = 1 - exp(-Rb[c] * d);
      P[c] *= x > fl ? x : fl;
    }
  } else for (let c = 0; c < N; c++) P[c] *= exp(-Rb[c] * d);
  diffuse(st, D * d);
  let s = 0;
  for (let c = 0; c < N; c++) s += P[c];
  const m = 0.012 * d;
  if (!(s > 1e-280)) {
    P.fill(1 / N);
    return;
  }
  const k = (1 - m) / s, f = m / N;
  for (let c = 0; c < N; c++) P[c] = P[c] * k + f;
}

// Seen it: while the source is inside the searcher's sight, the cells round where it really is gain mass, over
// a second or two, until about half the belief sits there. The rest of it keeps its shape under them.
function sighted(st, d) {
  const P = st.P, { CX, CY } = st, nu = 3 * d;
  let core = 0;
  for (let c = 0; c < N; c++) {
    const dx = CX[c] - st.sx, dy = CY[c] - st.sy;
    if (dx * dx + dy * dy < 9) core += P[c];
  }
  if (core > CORE) return;
  let s = 0;
  for (let c = 0; c < N; c++) {
    const dx = CX[c] - st.sx, dy = CY[c] - st.sy;
    const q = (P[c] *= 1 + nu * exp(-(dx * dx + dy * dy) / 8));
    s += q;
  }
  for (let c = 0; c < N; c++) P[c] /= s;
}

// ---- the move rule --------------------------------------------------------
// For each of stay and the eight neighbours: the entropy of the belief after one more look at the plume,
// averaged over hit and silence, less the chance that the look finds the source outright.
function decide(st) {
  const { P, Rb, lw } = st;
  for (let c = 0; c < N; c++) lw[c] = log(P[c]);
  let best = 1e9, bx = 0, by = 0;
  for (let my = -1; my <= 1; my++)
    for (let mx = -1; mx <= 1; mx++) {
      const ci = st.ci + mx, cj = st.cj + my;
      if (ci < 1 || ci > GX - 2 || cj < 1 || cj > GY - 2) continue;
      const qx = ci + 0.5, qy = cj + 0.5;
      rates(st, qx, qy, Rb);
      let Zh = 0, Ah = 0, Zn = 0, An = 0, Pf = 0;
      for (let c = 0; c < N; c++) {
        const x = Rb[c] * DEC, n = exp(-x), h = 1 - n, p = P[c], ph = p * h, pn = p * n;
        Zh += ph;
        Zn += pn;
        if (h > 1e-9) Ah += ph * (lw[c] + log(h));
        An += pn * (lw[c] - x);
      }
      const i0 = max(0, ci - 3), i1 = min(GX - 1, ci + 3), j0 = max(0, cj - 3), j1 = min(GY - 1, cj + 3);
      for (let j = j0; j <= j1; j++)
        for (let i = i0; i <= i1; i++) {
          const dx = i - ci, dy = j - cj;
          if (dx * dx + dy * dy < SIGHT * SIGHT) Pf += P[j * GX + i];
        }
      const Eh = Zh > 1e-12 ? Zh * log(Zh) - Ah : 0, En = Zn > 1e-12 ? Zn * log(Zn) - An : 0;
      let E = (Eh + En) * (1 - Pf);
      // A small push to keep going the way it was going, and against standing still.
      E -= 0.004 * (mx * st.mdx + my * st.mdy);
      if (mx === 0 && my === 0) E += 0.006;
      E += 1e-4 * Math.random();
      if (E < best) {
        best = E;
        bx = mx;
        by = my;
      }
    }
  st.mdx = bx;
  st.mdy = by;
  st.ci += bx;
  st.cj += by;
}

// ---- one physics step -----------------------------------------------------
function simStep(st, d) {
  const t = (st.t += d), k = st.k;
  // The wind: a direction that turns on two slow swings and a wander, a speed that gusts.
  const turn = 0.55 + 0.25 * k[1], rate = 1.4 + 0.7 * k[1];
  st.wf1 += (TAU * d * rate) / 283;
  st.wf2 += (TAU * d * rate) / 117;
  st.wou = ouStep(st.wou, d, 50 / rate, 0.3 * turn);
  st.gz = ouStep(st.gz, d, 13, 1);
  st.hdo = ouStep(st.hdo, d, 30, 0.1);
  st.hd = 0.11 * tanh(st.hdo / 0.11) - 0.045;
  st.phi = PI / 2 + (1.9 * sin(st.wf1) + 0.5 * sin(st.wf2)) * turn + st.wou;
  st.wsp = (0.8 + 0.7 * k[1]) * (0.5 + 1.0 * sstep(-0.8, 1.2, st.gz));
  st.wc = cos(st.phi);
  st.wsn = sin(st.phi);
  const lam = 1.6 + 3 * k[2];
  st.R0 = 0.85 * lam;
  st.L = cl(st.wsp * TAUC, 10, 36);

  // The hidden source wanders: it runs along a heading that turns, and is steered back from the walls.
  st.sz = ouStep(st.sz, d, 9, 1);
  const sp = min(9, (1.5 + 3 * k[3]) * (0.5 + 0.5 * exp(0.8 * st.sz - 0.32)));
  st.sh += sqrt(d) * 0.6 * gauss();
  const wl = min(st.sx - 1.5, 30.5 - st.sx, (st.sy - 1.5) * 0.5, (62.5 - st.sy) * 0.5), wgt = cl(1 - wl / 6, 0, 1);
  if (wgt > 0) st.sh += wrapA(atan2(32 - st.sy, 16 - st.sx) - st.sh) * wgt * 3 * d;
  st.sx = cl(st.sx + cos(st.sh) * sp * d, 1.5, 30.5);
  st.sy = cl(st.sy + sin(st.sh) * sp * d, 1.5, 62.5);

  // Puffs leave the source at random, ride the wind and a little turbulence, and swell as they go.
  if (Math.random() < lam * d && st.pn < MAXP) {
    const n = st.pn++;
    st.pgx[n] = st.sx;
    st.pgy[n] = st.sy;
    st.pvx[n] = 0.6 * gauss();
    st.pvy[n] = 0.6 * gauss();
    st.pag[n] = 0;
    st.pit[n] = 0.55 + 0.9 * Math.random();
    st.pck[n] = 0;
  }
  const wx = st.wsp * st.wc, wy = st.wsp * st.wsn, ta = exp(-d / 3), tb = 0.9 * sqrt(1 - ta * ta);
  let hit = false;
  for (let n = st.pn - 1; n >= 0; n--) {
    st.pvx[n] = st.pvx[n] * ta + tb * gauss();
    st.pvy[n] = st.pvy[n] * ta + tb * gauss();
    st.pgx[n] += (wx + st.pvx[n]) * d;
    st.pgy[n] += (wy + st.pvy[n]) * d;
    const ag = (st.pag[n] += d);
    const x = st.pgx[n], y = st.pgy[n];
    if (ag > 45 || x < -10 || x > 42 || y < -10 || y > 74) {
      const l = --st.pn;
      if (n !== l) {
        st.pgx[n] = st.pgx[l];
        st.pgy[n] = st.pgy[l];
        st.pvx[n] = st.pvx[l];
        st.pvy[n] = st.pvy[l];
        st.pag[n] = st.pag[l];
        st.pit[n] = st.pit[l];
        st.pck[n] = st.pck[l];
      }
      continue;
    }
    if (!st.pck[n]) {
      const r = min(8, 1.8 + 0.6 * ag) + 0.55, dx = x - st.px, dy = y - st.py;
      if (dx * dx + dy * dy < r * r) {
        st.pck[n] = 1;
        if (Math.random() < exp(-ag / TAUC)) hit = true;
      }
    }
  }

  // Sensor noise: now and then the nose reports a puff that nobody sent, and the belief believes it.
  if (!hit && Math.random() < FALSE_RATE * d) hit = true;

  // The searcher glides to its target cell through two soft stages.
  const gk = 1 - exp(-d / 0.11);
  st.dtm += d;
  if (st.dtm >= DEC) {
    st.dtm -= DEC;
    decide(st);
  }
  st.ax += (st.ci + 0.5 - st.ax) * gk;
  st.ay += (st.cj + 0.5 - st.ay) * gk;
  st.px += (st.ax - st.px) * gk;
  st.py += (st.ay - st.py) * gk;
  const ti = (st.tn++ % NT) * 2;
  st.trail[ti] = st.px;
  st.trail[ti + 1] = st.py;

  // Found: the source is inside the searcher's sight.
  const fdx = st.sx - st.px, fdy = st.sy - st.py, fd2 = fdx * fdx + fdy * fdy;
  if (!st.found && fd2 < SIGHT * SIGHT) {
    st.found = true;
    if (t - st.lastStar > 1.8) st.star = 1;
    st.lastStar = t;
  } else if (st.found && fd2 > 2.8 * 2.8) st.found = false;
  if (st.found) {
    st.lastStar = t;
    sighted(st, d);
  }
  if (hit) {
    st.hits++;
    const u = st.un++ % MAXPU;
    st.ux[u] = st.px;
    st.uy[u] = st.py;
    st.ua[u] = 0;
  }
  for (let u = 0; u < MAXPU; u++) if (st.ua[u] < 9) st.ua[u] += d;
  st.star *= exp(-d / 1.3);

  // The belief: what the searcher just smelt, then the source's drift.
  const spd = 1.5 + 3 * k[3];
  bayes(st, d, hit, 0.15 + 0.17 * spd * spd);
  const qa = d / TAUQ, Q = st.Q, P = st.P;
  for (let c = 0; c < N; c++) Q[c] += (P[c] - Q[c]) * qa;
}

// ---- the scent ------------------------------------------------------------
// Every puff splatted on the cell grid, so the plume runs from the source down the wind to the end of the panel,
// swelling and thinning as it goes.
function scent(st) {
  const S = st.S;
  S.fill(0);
  for (let n = 0; n < st.pn; n++) {
    const ag = st.pag[n], rc = min(8, 1.8 + 0.6 * ag), cx = st.pgx[n], cy = st.pgy[n];
    const k = 0.2 * st.pit[n] * exp(-ag / 22) * sstep(0, 0.5, ag + 0.25);
    const i0 = max(0, floor(cx - rc - 1)), i1 = min(GX - 1, floor(cx + rc + 1)), j0 = max(0, floor(cy - rc - 1)), j1 = min(GY - 1, floor(cy + rc + 1));
    for (let j = j0; j <= j1; j++) {
      const dy = j + 0.5 - cy;
      for (let i = i0; i <= i1; i++) {
        const dx = i + 0.5 - cx;
        S[j * GX + i] += k * (1 - sstep(rc * 0.45, rc + 0.3, sqrt(dx * dx + dy * dy)));
      }
    }
  }
}

// ---- display values -------------------------------------------------------
// The belief is shown by the logarithm of its height over a reference that follows the plateau of the
// belief, or a tenth of its top when it is peaked, so a flat glow reads as a middle colour, a sharpened
// wedge climbs to white, and silence cuts fall to indigo, at any level.
function prepare(st, d) {
  const { P, Q, lnP, srt, qs, vc } = st;
  let mx = 0;
  for (let c = 0; c < N; c++) {
    const p = P[c], l = log(p);
    lnP[c] = l;
    srt[c] = p;
    qs[c] = Q[c];
    if (p > mx) mx = p;
  }
  srt.sort();
  qs.sort();
  const ref = log(max(srt[floor(0.74 * N)], 0.07 * mx));
  if (st.dtc === 0) st.lo = ref;
  else st.lo += (ref - st.lo) * (1 - exp(-d / 0.6));
  st.dtc = 1;
  const l0 = st.lo, is = 1 / 4, lq = log(qs[N >> 1]);
  for (let c = 0; c < N; c++) {
    let t = 0.4 + (lnP[c] - l0) * is;
    // the afterglow: where the belief has lately been, a dim violet under the quiet ground
    const g = GLOW * cl(0.42 + log(Q[c]) * 0.16 - lq * 0.16, 0, 1);
    if (g > t) t = g;
    vc[c] = t < 0 ? 0 : t > 1 ? 1 : t;
  }
  scent(st);
}

// ---- update and draw ------------------------------------------------------
export function update(dt, input, params) {
  if (!params.st) setup(params);
  const st = params.st, kv = (input && input.knobValues) || [0, 2, 0, 0.06];
  st.k = [cl(kv[0], 0, 1), cl(kv[1], 0, 4), cl(kv[2], 0, 1), cl(kv[3], 0, 1)];
  if (!st.init) {
    st.init = true;
    // Run the first 45 s before the first frame, so a search is already under way.
    while (st.t < 0) simStep(st, SUB);
    st.star = 0;
    st.ua.fill(9);
  }
  const d = cl(dt || 0, 0, 0.1);
  st.acc += d;
  while (st.acc >= SUB) {
    simStep(st, SUB);
    st.acc -= SUB;
  }
  prepare(st, max(d, 1e-3));
}

// Blend colour (r, g, b) over pixel o with weight a.
function over(R, G, B, o, r, g, b, a) {
  R[o] += (r - R[o]) * a;
  G[o] += (g - G[o]) * a;
  B[o] += (b - B[o]) * a;
}

export function draw(display, params) {
  const st = params.st;
  if (!st) return;
  if (!st.init) update(0, { knobValues: st.k }, params);
  const hue = st.k[0];
  if (abs(hue - st.hue) > 1e-4 || abs(st.hd - st.hdb) > 0.002) {
    st.hue = hue;
    st.hdb = st.hd;
    buildLut(st, hue);
  }
  const { R, G, B, vc, S, lut, xi0, xi1, xf, yi0, yi1, yf, teal } = st;
  const tr = teal[0], tg = teal[1], tb = teal[2];

  // the belief, smoothly interpolated from its 32 x 64 cells to the 64 x 128 LEDs
  for (let y = 0, o = 0; y < H; y++) {
    const r0 = yi0[y] * GX, r1 = yi1[y] * GX, fy = yf[y], gy = 1 - fy;
    for (let x = 0; x < W; x++, o++) {
      const i0 = xi0[x], i1 = xi1[x], fx = xf[x], gx = 1 - fx;
      const v = (vc[r0 + i0] * gx + vc[r0 + i1] * fx) * gy + (vc[r1 + i0] * gx + vc[r1 + i1] * fx) * fy;
      const q = ((v < 0 ? 0 : v > 1 ? 1 : v) * 255 + 0.5) | 0, l = q * 3;
      const sv = (S[r0 + i0] * gx + S[r0 + i1] * fx) * gy + (S[r1 + i0] * gx + S[r1 + i1] * fx) * fy, al = sv / (1 + sv);
      R[o] = lut[l] + (tr - lut[l]) * al;
      G[o] = lut[l + 1] + (tg - lut[l + 1]) * al;
      B[o] = lut[l + 2] + (tb - lut[l + 2]) * al;
    }
  }

  // hit pulses: a ring that swells from the searcher to 12 LEDs and fades
  for (let u = 0; u < MAXPU; u++) {
    const age = st.ua[u];
    if (age >= 0.95) continue;
    const e = age / 0.95, rr = 2.6 + 9.4 * (1 - (1 - e) * (1 - e)), k = 0.85 * pow(1 - e, 1.3);
    const cx = st.ux[u] * 2, cy = st.uy[u] * 2, ext = rr + 2.4;
    const x0 = max(0, floor(cx - ext)), x1 = min(W - 1, floor(cx + ext)), y0 = max(0, floor(cy - ext)), y1 = min(H - 1, floor(cy + ext));
    for (let y = y0; y <= y1; y++) {
      const dy = y + 0.5 - cy;
      for (let x = x0; x <= x1; x++) {
        const dx = x + 0.5 - cx, w = abs(sqrt(dx * dx + dy * dy) - rr);
        const a = k * cl((1.7 - w) / 0.9, 0, 1);
        if (a > 0.004) over(R, G, B, y * W + x, 225, 255, 250, a);
      }
    }
  }

  // the searcher: a dark shadow so it reads on any belief, a fading trail, a bright ring
  const sx = st.px * 2, sy = st.py * 2;
  {
    const x0 = max(0, floor(sx - 6)), x1 = min(W - 1, floor(sx + 6)), y0 = max(0, floor(sy - 6)), y1 = min(H - 1, floor(sy + 6));
    for (let y = y0; y <= y1; y++) {
      const dy = y + 0.5 - sy;
      for (let x = x0; x <= x1; x++) {
        const dx = x + 0.5 - sx, a = 0.6 * (1 - sstep(2.6, 5.4, sqrt(dx * dx + dy * dy)));
        if (a > 0.004) over(R, G, B, y * W + x, 4, 0, 14, a);
      }
    }
  }
  // the source, as a soft white star for a moment after it is found
  if (st.star > 0.01) {
    const cx = st.sx * 2, cy = st.sy * 2, s = st.star;
    const x0 = max(0, floor(cx - 13)), x1 = min(W - 1, floor(cx + 13)), y0 = max(0, floor(cy - 13)), y1 = min(H - 1, floor(cy + 13));
    for (let y = y0; y <= y1; y++) {
      const dy = y + 0.5 - cy;
      for (let x = x0; x <= x1; x++) {
        const dx = x + 0.5 - cx, adx = abs(dx), ady = abs(dy), r2 = dx * dx + dy * dy;
        const px = abs(dx - dy) * 0.7071, qx = abs(dx + dy) * 0.7071, ar = (adx + ady) * 0.7071;
        let a = 1.2 * exp(-r2 / 10);
        a += 1.0 * exp(-(ady * ady) / 2.6) * exp(-adx / 6);
        a += 1.0 * exp(-(adx * adx) / 2.6) * exp(-ady / 6);
        a += 0.55 * exp(-(px * px) / 2.6) * exp(-ar / 4.5);
        a += 0.55 * exp(-(qx * qx) / 2.6) * exp(-ar / 4.5);
        a = min(1, a) * s;
        if (a > 0.01) over(R, G, B, y * W + x, 255, 252, 240, a);
      }
    }
  }
  for (let q = 1; q < NT; q += 1) {
    const age = q * SUB, idx = ((st.tn - 1 - q + NT * 4) % NT) * 2;
    if (st.tn - 1 - q < 0) break;
    const cx = st.trail[idx] * 2, cy = st.trail[idx + 1] * 2, k = 0.55 * pow(1 - age / (NT * SUB), 1.5);
    const x0 = max(0, floor(cx - 2.2)), x1 = min(W - 1, floor(cx + 2.2)), y0 = max(0, floor(cy - 2.2)), y1 = min(H - 1, floor(cy + 2.2));
    for (let y = y0; y <= y1; y++) {
      const dy = y + 0.5 - cy;
      for (let x = x0; x <= x1; x++) {
        const dx = x + 0.5 - cx, a = k * 0.28 * cl((1.9 - sqrt(dx * dx + dy * dy)) / 0.9, 0, 1);
        if (a > 0.003) over(R, G, B, y * W + x, 215, 255, 250, a);
      }
    }
  }
  {
    const x0 = max(0, floor(sx - 4.5)), x1 = min(W - 1, floor(sx + 4.5)), y0 = max(0, floor(sy - 4.5)), y1 = min(H - 1, floor(sy + 4.5));
    for (let y = y0; y <= y1; y++) {
      const dy = y + 0.5 - sy;
      for (let x = x0; x <= x1; x++) {
        const dx = x + 0.5 - sx, w = abs(sqrt(dx * dx + dy * dy) - 1.7), a = cl((1.5 - w) / 0.9, 0, 1);
        if (a > 0.004) over(R, G, B, y * W + x, 225, 255, 252, a);
      }
    }
  }

  for (let o = 0, y = 0; y < H; y++)
    for (let x = 0; x < W; x++, o++) display.setPixel(x, y, floor(min(255, R[o])), floor(min(255, G[o])), floor(min(255, B[o])));
}
