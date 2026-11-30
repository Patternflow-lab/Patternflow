// ===== Patternflow pattern =====
// Title:   Concerted Switch
// Family:  allostery
// Idea:    A bath of four-subunit proteins, each in one of two shapes for all four subunits at once, flips from tense indigo to relaxed coral together as a wandering ligand activity crosses the steep part of the Monod-Wyman-Changeux binding curve drawn below.
// Author:  patternflow-lab
// Date:    2026-11-30
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: cooperative binding of oxygen to haemoglobin (Christian Bohr, 1904, and A. V. Hill, 1910), the concerted model of allostery (Jacques Monod, Jeffries Wyman and Jean-Pierre Changeux, 1965), the sequential model set against it (Daniel Koshland, George Nemethy and David Filmer, 1966). All from memory. The bath, the wandering ligand and the picture are original, pattern round 292
// Round:   292
// ===============================
// @matrix 64x128
// @knobs Hue=0..1, Temperature=0.4..4, Ligand=-1..1, Cooperativity=-1..1
//
// Knob 1: Hue. Added to the hue of both shapes and of the plot, one turn over the range. At 0 the tense shape is indigo-violet and the relaxed one coral, with a warm-white core where a ligand sits; at 0.25 the relaxed proteins are green and the tense ones crimson, at 0.5 azure and lime, at 0.75 violet-pink and teal.
// Knob 2: Temperature. The clock of the bath. At 2 a site takes or drops a ligand about 3 times a second, a protein can change shape about 9 times a second, and it diffuses with D = 1.4 LED^2 a second; at 0.4 those are 0.6, 1.8 and 0.28, at 4 they are 6, 18 and 2.8. The equilibrium does not move, only how soon the bath reaches it: when the ligand activity jumps up by 1.8 decades the bath is half relaxed after 5.6 s at 0.4, 1.2 s at 2 and 0.6 s at 4, and 90 percent relaxed after 15, 2.8 and 1.6 s. At 0.4 the cyan dot, the measured bound fraction, trails the curve by seconds.
// Knob 3: Ligand. The centre of the ligand activity's wander, from 1.4 decades below the half-saturation activity at -1 to 1.4 above at 1 (at the opening, half saturation is alpha 4.4 and the centre is 10^0.64). Round the centre it wanders by four sines of 29 to 170 s (0.09 to 0.36 decade) and a slow random walk of 0.22 decade, so it never repeats. Over 900 s at the other knobs as they open: at -1 the bath stays tense, 1 percent of it relaxed; at -0.5 12 percent, with 8 crossings of half and half; at 0 57 percent, 27 crossings and 60 percent of the time in the mixed state; at 0.5 92 percent; at 1 all relaxed and the marker sits at the top right of the plot.
// Knob 4: Cooperativity. The allosteric constant L0 = [T] / [R] with no ligand, 10^(2.6 + 2.6 K) below 0 and 10^(2.6 + 1.6 K) above: 1 at -1, 20 at -0.5, 400 at 0, 500 at the opening, 16000 at 1. The Hill slope at half saturation is 1.15, 1.9, 2.7, 2.7 and 3.0, and the share of proteins holding none or all four ligands at half saturation is 17 percent at -1 (a non-cooperative site would give 13), 37 at -0.5, 61 at the opening and 68 at 1. At -1 the bright curve lies on the grey hyperbola and the bath relaxes without a switch; at 1 it is a step 0.7 decade wide. The curve slides right as it sharpens: half saturation at alpha 1.1, 1.9, 4.2, 4.4 and 11.
//
// What the picture is. Above, 92 proteins diffuse in a dark fluid. A protein is four soft discs round a middle, 3 LED across each. Tense (T) it is a tight indigo knot; relaxed (R) the subunits stand 3.3 LED apart in coral, with a faint glow round them, and it takes a LED more room, so a relaxed bath is a crowd. A bound ligand is a warm-white core in its subunit. A protein that changes shape opens or closes with a little overshoot, and passes through magenta on the way. Below, the plot: log ligand activity across, bound fraction up. The bright line is the MWC curve, coloured by the share of proteins in R at that activity; the grey ghost is the hyperbola of a site that does not cooperate; the warm-white dot is the present activity on the curve and the cyan dot is the bound fraction the bath really holds, joined by a bar, with the last twenty seconds of it as faint beads. The strip under the plot is the colour the proteins should have at each activity.
// The model. Each protein has a shape s (T or R) and four sites, each empty or full. The weight of a configuration is L0^[s = T] times a^k for R or (c a)^k for T, with k sites full, a the ligand activity in units of K_R and c = K_R / K_T = 0.01. Summing gives Z = L0 (1 + c a)^4 + (1 + a)^4 and the bound fraction Y = [L0 c a (1 + c a)^3 + a (1 + a)^3] / Z, which is what the plot draws. The bath is kept at that weight by heat-bath moves: a site is drawn again from a / (1 + a) (R) or c a / (1 + c a) (T), and a shape is drawn again as R against T = 1 : L0 c^k. Both moves leave the weights where they are, so at a fixed a the bath settles on the exact MWC distribution; with a moving it chases it.
// What is exact and what is not. The curve, the weights and the moves are the model as Monod, Wyman and Changeux wrote it, with c = 0.01 and L0 from 1 to 16000 (the values usually quoted for haemoglobin are of this order, L0 near 10^4 and c a little above 0.01, from memory; at c = 0.01 and L0 = 9000 the Hill slope at half saturation comes out 3.0 here, against the 2.7 to 3 usually quoted for haemoglobin). The rates are chosen so the panel reads. The wander of the ligand, the Brownian bodies, the push between them and the colours are inventions for this picture. At this disc size 110 proteins already pack a relaxed bath solid, so there are 92.

const W = 64, H = 128, BH = 96, N = 92;
// Geometry in LEDs: the protein's size for the push, the distance of a subunit
// from the middle, and the edge of a subunit disc.
const RAD_T = 2.7, RAD_R = 3.7, RHO_T = 1.1, RHO_R = 2.3, DISC = 2.05;
// The tetramer: four sites. R grips the ligand with dissociation constant K_R,
// T with K_T = K_R / c. alpha is the ligand activity in units of K_R, L0 is
// [T] / [R] with no ligand at all.
const CC = 0.01;
const LA0 = -2, LA1 = 3.2;          // log10 alpha across the plot
const PX0 = 3, PX1 = 60;            // plot columns
const PYT = 102, PYB = 119;         // plot rows, Y = 1 and Y = 0
const SY0 = 122, SY1 = 125;         // the strip of equilibrium colour
const WASH = 0.13;
const { floor, ceil, sqrt, sin, cos, exp, abs, min, max, pow, random, PI, tanh } = Math;
const cl = (v, a, b) => (v < a ? a : v > b ? b : v);
const sm = (t) => {
  t = cl(t, 0, 1);
  return t * t * (3 - 2 * t);
};
const gauss = () => (random() + random() + random() + random() - 2) * 1.7320508;

function hsv(h, s, v, out) {
  h = (h - floor(h)) * 6;
  const i = floor(h) % 6, f = h - floor(h), p = v * (1 - s), q = v * (1 - f * s), t = v * (1 - (1 - f) * s);
  const rgb = [[v, t, p], [q, v, p], [p, v, t], [p, q, v], [t, p, v], [v, p, q]][i];
  out[0] = rgb[0];
  out[1] = rgb[1];
  out[2] = rgb[2];
}

// The exact MWC curves. Y is the fraction of the four sites that are occupied
// and pR the fraction of proteins that are in R, both at ligand activity a.
function mwcY(a, L0) {
  const ca = CC * a, t = 1 + ca, r = 1 + a;
  const t3 = t * t * t, r3 = r * r * r;
  return (L0 * ca * t3 + a * r3) / (L0 * t3 * t + r3 * r);
}
function mwcR(a, L0) {
  const t = 1 + CC * a, r = 1 + a;
  const t2 = t * t, r2 = r * r;
  return (r2 * r2) / (L0 * t2 * t2 + r2 * r2);
}
// log10 of the activity at which half the sites are full.
function midOf(L0) {
  let lo = -4, hi = 6;
  for (let i = 0; i < 40; i++) {
    const m = 0.5 * (lo + hi);
    if (mwcY(pow(10, m), L0) < 0.5) lo = m;
    else hi = m;
  }
  return 0.5 * (lo + hi);
}

const AMP = [0.36, 0.32, 0.22, 0.09];
const PER = [101.3, 66.1, 169.7, 29.3];
const OU_STD = 0.22, OU_TAU = 18;

// Palette: hue of T and of R, at the knob's zero.
const HT = 0.7, HR = 1.05;

export function setup(params) {
  const S = {
    hue: 0, tf: 1, L0: 3000, ctr: 0.8, cs: 0.8, la: 0.9, t: 0, rw: 0, warm: false, pin: false,
    ph: [0, 0, 0, 0], midL: -99, midV: 0,
    X: new Float32Array(N), Y: new Float32Array(N), TH: new Float32Array(N),
    st: new Uint8Array(N), bit: new Uint8Array(N * 4),
    op: new Float32Array(N), ov: new Float32Array(N), SB: new Float32Array(N * 4), J: new Float32Array(N * 8),
    pR: new Float32Array(5), Ym: 0.3, Rm: 0.3,
    RC: new Float32Array(W * BH), GC: new Float32Array(W * BH), BC: new Float32Array(W * BH), KC: new Float32Array(W * BH),
    LG: new Float32Array(16 * 25), LT: new Float32Array(16 * 25),
    fog: new Float32Array(9 * 13),
    CI: new Float32Array(W * 32), CP: new Float32Array(W * 32), GI: new Float32Array(W * 32),
    PRr: new Float32Array(W * 32), PGg: new Float32Array(W * 32), PBb: new Float32Array(W * 32),
    TX: new Float32Array(64), TY: new Float32Array(64), TW: new Float32Array(64), ti: 0, tacc: 0,
    c: [0, 0, 0],
  };
  // The ligand's wander starts a little above the middle of the transition.
  for (let tries = 0; tries < 200; tries++) {
    let s = 0;
    for (let i = 0; i < 4; i++) {
      S.ph[i] = random() * 2 * PI;
      s += AMP[i] * sin(S.ph[i]);
    }
    if (abs(s - 0.2) < 0.15) break;
  }
  for (let i = 0; i < N; i++) {
    S.X[i] = 3 + random() * 58;
    S.Y[i] = 3 + random() * 90;
    S.TH[i] = random() * 2 * PI;
  }
  for (let i = 0; i < 9 * 13; i++) S.fog[i] = gauss();
  params.s = S;
  for (let it = 0; it < 60; it++) push(S, 0.5);
}

function wander(S) {
  let s = 0;
  for (let i = 0; i < 4; i++) s += AMP[i] * sin(2 * PI * S.t / PER[i] + S.ph[i]);
  let la = S.cs + s + S.rw;
  // Soft walls at the ends of the plot.
  if (la > 2.5) la = 2.5 + 0.6 * tanh((la - 2.5) / 0.6);
  else if (la < -1.3) la = -1.3 - 0.6 * tanh((-1.3 - la) / 0.6);
  S.la = la;
}

// One heat-bath sweep. Each site, with probability 1 - exp(-rho h), is drawn
// afresh from its occupancy in the protein's present shape, a / (1 + a); and
// the shape, with probability 1 - exp(-kappa h), is drawn afresh from the
// shape's weight given the sites: R against T as 1 : L0 c^k. Both moves keep
// the MWC weights, T: L0 (c a)^k and R: a^k, so the cloud relaxes to the
// exact MWC distribution at a fixed a, and chases it while a moves.
function kin(S, h) {
  const a = pow(10, S.la), aT = CC * a;
  const pbR = a / (1 + a), pbT = aT / (1 + aT);
  const pS = 1 - exp(-3 * S.tf * h), pF = 1 - exp(-9 * S.tf * h);
  const pR = S.pR;
  let ck = 1;
  for (let k = 0; k < 5; k++) {
    pR[k] = 1 / (1 + S.L0 * ck);
    ck *= CC;
  }
  const st = S.st, bit = S.bit;
  let sum = 0, nR = 0;
  for (let i = 0; i < N; i++) {
    const pb = st[i] ? pbR : pbT, o = i * 4;
    let k = 0;
    for (let q = 0; q < 4; q++) {
      if (random() < pS) bit[o + q] = random() < pb ? 1 : 0;
      k += bit[o + q];
    }
    if (random() < pF) st[i] = random() < pR[k] ? 1 : 0;
    sum += k;
    nR += st[i];
  }
  S.sumK = sum;
  S.nR = nR;
}

// Soft discs push apart, the walls turn a protein back.
function push(S, k) {
  const X = S.X, Y = S.Y, op = S.op;
  for (let i = 0; i < N; i++) {
    const ri = RAD_T + (RAD_R - RAD_T) * cl(op[i], 0, 1);
    for (let j = i + 1; j < N; j++) {
      const dx = X[j] - X[i];
      if (dx > 7 || dx < -7) continue;
      const dy = Y[j] - Y[i];
      if (dy > 7 || dy < -7) continue;
      const rj = RAD_T + (RAD_R - RAD_T) * cl(op[j], 0, 1);
      const R = ri + rj, d2 = dx * dx + dy * dy;
      if (d2 >= R * R) continue;
      const d = sqrt(d2) || 0.01, o = 0.5 * k * (R - d) / d;
      let ux = dx * o, uy = dy * o;
      if (d2 < 1e-4) {
        ux = (random() - 0.5) * 0.3;
        uy = (random() - 0.5) * 0.3;
      }
      X[i] -= ux;
      Y[i] -= uy;
      X[j] += ux;
      Y[j] += uy;
    }
    const m = 2.6;
    if (X[i] < m) X[i] = 2 * m - X[i];
    else if (X[i] > W - 1 - m) X[i] = 2 * (W - 1 - m) - X[i];
    if (Y[i] < m) Y[i] = 2 * m - Y[i];
    else if (Y[i] > BH - 1 - m) Y[i] = 2 * (BH - 1 - m) - Y[i];
    X[i] = cl(X[i], 0.5, W - 1.5);
    Y[i] = cl(Y[i], 0.5, BH - 1.5);
  }
}

function step(S, h) {
  S.t += h;
  if (!S.pin) {
    S.rw += -S.rw / OU_TAU * h + OU_STD * sqrt(2 / OU_TAU * h) * gauss();
    wander(S);
  }
  kin(S, h);
  const tf = S.tf, X = S.X, Y = S.Y, TH = S.TH, op = S.op, ov = S.ov, st = S.st;
  const dd = sqrt(2 * 1.4 * tf * h), dr = sqrt(2 * 0.12 * tf * h);
  const jd = exp(-h / 0.45), jn = sqrt(1 - jd * jd);
  for (let i = 0; i < N; i++) {
    X[i] += dd * gauss();
    Y[i] += dd * gauss();
    TH[i] += dr * gauss();
    // The shape closes or opens with a little overshoot.
    const tg = st[i];
    ov[i] += (196 * (tg - op[i]) - 13 * ov[i]) * h;
    op[i] += ov[i] * h;
    const sg = 0.07 + 0.3 * cl(op[i], 0, 1);
    for (let q = 0; q < 8; q++) S.J[i * 8 + q] = S.J[i * 8 + q] * jd + sg * jn * gauss();
    for (let q = 0; q < 4; q++) {
      const j = i * 4 + q, b = S.bit[j];
      S.SB[j] += (b - S.SB[j]) * (1 - exp(-(b ? 11 : 5) * h));
    }
  }
  push(S, 0.3);
}

function advance(S, total) {
  while (total > 1e-6) {
    const h = min(total, 0.04);
    step(S, h);
    total -= h;
  }
}

export function update(dt, input, params) {
  if (!params.s) setup(params);
  const S = params.s, k = input.knobValues || [0, 2, 0, 0.06];
  S.hue = k[0];
  S.tf = cl(k[1], 0.4, 4) / 2;
  const kc = cl(k[3], -1, 1);
  S.logL = kc < 0 ? 2.6 + 2.6 * kc : 2.6 + 1.6 * kc;
  S.L0 = pow(10, S.logL);
  if (abs(S.logL - S.midL) > 1e-4) {
    S.midL = S.logL;
    S.midV = midOf(S.L0);
  }
  S.ctr = S.midV + 1.4 * cl(k[2], -1, 1);
  if (!S.warm) {
    // Eight seconds at the opening ligand, so the bath is in equilibrium.
    S.warm = true;
    S.pin = true;
    S.cs = S.ctr;
    S.la = S.ctr + 0.2;
    advance(S, 8);
    S.pin = false;
    S.t = 0;
  }
  const d = cl(dt || 0, 0, 0.1);
  // The centre of the wander follows the knob over about half a second.
  S.cs += (S.ctr - S.cs) * (1 - exp(-d / 0.5));
  advance(S, d);
  const y = S.sumK / (4 * N), r = S.nR / N, e = 1 - exp(-d / 0.25);
  S.Ym += (y - S.Ym) * e;
  S.Rm += (r - S.Rm) * e;
  // The fog of free ligand drifts.
  const dec = exp(-d / 6), sg = sqrt(1 - dec * dec);
  for (let i = 0; i < 9 * 13; i++) S.fog[i] = S.fog[i] * dec + sg * gauss();
  S.tacc += d;
  if (S.tacc > 0.3) {
    S.tacc = 0;
    S.TX[S.ti] = S.la;
    S.TY[S.ti] = S.Ym;
    S.TW[S.ti] = 1;
    S.ti = (S.ti + 1) % 64;
  }
}

// The picture ---------------------------------------------------------------

function put(display, x, y, c) {
  display.setPixel(x, y, Math.round(cl(c[0], 0, 1) * 255), Math.round(cl(c[1], 0, 1) * 255), Math.round(cl(c[2], 0, 1) * 255));
}

function drawBath(display, S) {
  const RC = S.RC, GC = S.GC, BC = S.BC, KC = S.KC, c = S.c;
  RC.fill(0);
  GC.fill(0);
  BC.fill(0);
  KC.fill(0);
  const LG = S.LG, LT = S.LT;
  LG.fill(0);
  for (let i = 0; i < N; i++) {
    const op = cl(S.op[i], -0.1, 1.15), o = cl(op, 0, 1), sh = sm(o);
    const hh = S.hue + HT + (HR - HT) * sh;
    hsv(hh, 0.78 - 0.1 * sh, 0.52 + 0.3 * sh, c);
    const cr = c[0], cg = c[1], cb = c[2];
    const rho = RHO_T + (RHO_R - RHO_T) * op;
    for (let q = 0; q < 4; q++) {
      const a = S.TH[i] + q * 0.5 * PI + 0.35 * (op - o);
      const sx = S.X[i] + rho * cos(a) + S.J[i * 8 + q * 2], sy = S.Y[i] + rho * sin(a) + S.J[i * 8 + q * 2 + 1];
      const x0 = max(0, floor(sx - 2.2)), x1 = min(W - 1, ceil(sx + 2.2));
      const y0 = max(0, floor(sy - 2.2)), y1 = min(BH - 1, ceil(sy + 2.2));
      const sb = S.SB[i * 4 + q];
      for (let y = y0; y <= y1; y++) {
        const dy = y - sy;
        for (let x = x0; x <= x1; x++) {
          const dx = x - sx, d2 = dx * dx + dy * dy;
          if (d2 > DISC * DISC) continue;
          const w = sm((DISC - sqrt(d2)) / 1.35);
          const k = y * W + x;
          RC[k] += cr * w;
          GC[k] += cg * w;
          BC[k] += cb * w;
          if (sb > 0.01) KC[k] += sb * 1.15 * exp(-d2 * 1.7);
        }
      }
    }
    // The glow of a relaxed protein goes in the coarse map, 4 LEDs a cell.
    const gx = S.X[i] / 4, gy = S.Y[i] / 4 + 0.5;
    const ix = floor(gx), iy = floor(gy), fx = gx - ix, fy = gy - iy, w = sm(o) * 0.55;
    LG[iy * 16 + ix] += w * (1 - fx) * (1 - fy);
    LG[iy * 16 + ix + 1] += w * fx * (1 - fy);
    LG[(iy + 1) * 16 + ix] += w * (1 - fx) * fy;
    LG[(iy + 1) * 16 + ix + 1] += w * fx * fy;
  }
  // Blur the glow map twice with a 3 x 3 box.
  for (let pass = 0; pass < 3; pass++) {
    const src = pass & 1 ? LT : LG, dst = pass & 1 ? LG : LT;
    for (let y = 0; y < 25; y++)
      for (let x = 0; x < 16; x++) {
        let s = 0, n = 0;
        for (let yy = max(0, y - 1); yy <= min(24, y + 1); yy++)
          for (let xx = max(0, x - 1); xx <= min(15, x + 1); xx++) {
            s += src[yy * 16 + xx];
            n++;
          }
        dst[y * 16 + x] = s / 9;
      }
  }
  // Colour of the glow, and of the free ligand in the fluid.
  const hr = S.hue + HR;
  hsv(hr, 0.7, 1, c);
  const gr = c[0], gg = c[1], gb = c[2];
  const a = pow(10, S.la), lig = a / (a + 3);
  const fa = 0.012 + 0.05 * lig;
  hsv(S.hue + 0.1, 0.45, 1, c);
  const fr = c[0], fgc = c[1], fb = c[2];
  for (let y = 0; y < BH; y++) {
    const gy = y / 4 + 0.5, giy = min(23, floor(gy)), gfy = gy - giy;
    const ny = y / 8, niy = min(11, floor(ny)), nfy = sm(ny - niy);
    for (let x = 0; x < W; x++) {
      const gx = x / 4 - 0.5, gix = cl(floor(gx), 0, 14), gfx = cl(gx - gix, 0, 1);
      const o = giy * 16 + gix;
      const g = ((LT[o] * (1 - gfx) + LT[o + 1] * gfx) * (1 - gfy) + (LT[o + 16] * (1 - gfx) + LT[o + 17] * gfx) * gfy) * 0.5;
      const nx = x / 8, nix = min(7, floor(nx)), nfx = sm(nx - nix);
      const no = niy * 9 + nix;
      const nz = (S.fog[no] * (1 - nfx) + S.fog[no + 1] * nfx) * (1 - nfy) + (S.fog[no + 9] * (1 - nfx) + S.fog[no + 10] * nfx) * nfy;
      const f = fa * cl(0.6 + 0.4 * nz, 0, 1.6);
      const k = y * W + x;
      let r = RC[k] + gr * g + fr * f + 0.012, gC = GC[k] + gg * g + fgc * f + 0.01, b = BC[k] + gb * g + fb * f + 0.03;
      const m = max(r, gC, b);
      if (m > 0.8) {
        const mm = 0.8 + 0.2 * (1 - exp(-(m - 0.8) / 0.2)), sc = mm / m;
        r *= sc;
        gC *= sc;
        b *= sc;
      }
      const kk = min(1, KC[k]);
      if (kk > 0) {
        const w = kk * kk * (3 - 2 * kk);
        r = r * (1 - 0.6 * w) + w;
        gC = gC * (1 - 0.6 * w) + 0.93 * w;
        b = b * (1 - 0.6 * w) + 0.8 * w;
      }
      c[0] = r;
      c[1] = gC;
      c[2] = b;
      put(display, x, y, c);
    }
  }
}

// Pixel coordinates of the plot.
const px = (la) => PX0 + (la - LA0) / (LA1 - LA0) * (PX1 - PX0);
const py = (Y) => PYB - Y * (PYB - PYT);

// A stroke of the curve, as a distance profile written with max. Each sample
// carries its own R fraction so the line takes the colour of the shape.
function stroke(S, fn, withR) {
  const CI = S.CI, CP = S.CP, L0 = S.L0;
  const n = 640;
  let lx = 0, ly = 0, lla = 0, first = true;
  for (let i = 0; i <= n; i++) {
    const la = LA0 + (LA1 - LA0) * i / n;
    const x = px(la), y = py(fn(pow(10, la), L0));
    if (!first) {
      const m = max(1, ceil(max(abs(x - lx), abs(y - ly)) / 0.3));
      for (let j = 1; j <= m; j++) {
        const f = j / m, sx = lx + (x - lx) * f, sy = ly + (y - ly) * f;
        const pr = withR ? mwcR(pow(10, lla + (la - lla) * f), L0) : 0;
        const x0 = max(0, floor(sx - 2)), x1 = min(W - 1, ceil(sx + 2));
        const y0 = max(98, floor(sy - 2)), y1 = min(127, ceil(sy + 2));
        for (let yy = y0; yy <= y1; yy++) {
          const dy = yy - sy;
          for (let xx = x0; xx <= x1; xx++) {
            const dx = xx - sx, dd = sqrt(dx * dx + dy * dy);
            const w = cl((1.75 - dd) / 0.95, 0, 1);
            const k = (yy - 96) * W + xx;
            if (w > CI[k]) {
              CI[k] = w;
              CP[k] = pr;
            }
          }
        }
      }
    }
    lx = x;
    ly = y;
    lla = la;
    first = false;
  }
}

// Adds a soft dot or bar of one colour into the plot buffers: full inside the
// radius rd, falling to nothing over one LED more. A bar runs from y0 to y1.
function blob(S, x0, y0, y1, rd, cr, cg, cb, wgt) {
  const ya = min(y0, y1), yb = max(y0, y1);
  const PRr = S.PRr, PGg = S.PGg, PBb = S.PBb;
  for (let y = max(96, floor(ya - rd - 1.5)); y <= min(127, ceil(yb + rd + 1.5)); y++) {
    const ey = y < ya ? ya - y : y > yb ? y - yb : 0;
    for (let x = max(0, floor(x0 - rd - 1.5)); x <= min(W - 1, ceil(x0 + rd + 1.5)); x++) {
      const dx = x - x0, e = sqrt(dx * dx + ey * ey), w = sm((rd + 1 - e) / 1.6) * wgt;
      if (w <= 0) continue;
      const k = (y - 96) * W + x;
      PRr[k] += (cr - PRr[k]) * w;
      PGg[k] += (cg - PGg[k]) * w;
      PBb[k] += (cb - PBb[k]) * w;
    }
  }
}

function drawPlot(display, S) {
  const c = S.c, CI = S.CI, CP = S.CP, GI = S.GI, L0 = S.L0;
  const PRr = S.PRr, PGg = S.PGg, PBb = S.PBb;
  CI.fill(0);
  CP.fill(0);
  stroke(S, (a) => a / (1 + a), false);
  GI.set(CI);
  CI.fill(0);
  stroke(S, mwcY, true);
  for (let y = 96; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const k = (y - 96) * W + x;
      let r = 0.008, g = 0.006, b = 0.026;
      if (y >= 98) {
        // The plot sits on a wash of the colour the proteins should have at that
        // activity, stronger under the curve than over it.
        const xc = cl(x, PX0, PX1), la = LA0 + (xc - PX0) / (PX1 - PX0) * (LA1 - LA0), aa = pow(10, la), sh = sm(mwcR(aa, L0));
        if (y >= SY0 && y <= SY1 && x >= PX0 - 1 && x <= PX1 + 1) {
          hsv(S.hue + HT + (HR - HT) * sh, 0.78 - 0.1 * sh, 0.22 + 0.38 * sh, c);
        } else {
          const under = x >= PX0 && x <= PX1 && y >= PYT - 1 && y <= PYB + 2 && y > py(mwcY(aa, L0));
          hsv(S.hue + HT + (HR - 0.07 - HT) * sh, 0.62, WASH * (under ? 1.2 : 1), c);
        }
        r = c[0];
        g = c[1];
        b = c[2];
      }
      const gi = GI[k];
      if (gi > 0) {
        r += 0.22 * gi;
        g += 0.22 * gi;
        b += 0.28 * gi;
      }
      const ci = CI[k];
      if (ci > 0) {
        const sh = sm(CP[k]), wt = ci * ci;
        hsv(S.hue + HT + (HR - HT) * sh, 0.7 - 0.45 * ci * ci * ci, 0.95, c);
        r += (c[0] - r) * wt;
        g += (c[1] - g) * wt;
        b += (c[2] - b) * wt;
      }
      PRr[k] = r;
      PGg[k] = g;
      PBb[k] = b;
    }
  }
  // Where the bath has been: the last twenty seconds of the measured Y.
  hsv(S.hue + HR + 0.5, 0.35, 1, c);
  for (let q = 1; q < 64; q++) {
    const i = (S.ti - q + 128) % 64, w = (1 - q / 64) * 0.5;
    if (S.TW[i] > 0 && w > 0.04) blob(S, px(S.TX[i]), py(cl(S.TY[i], 0, 1)), py(cl(S.TY[i], 0, 1)), 1.0, c[0], c[1], c[2], w * w);
  }
  const cx = px(S.la), cyc = py(mwcY(pow(10, S.la), L0)), cym = py(cl(S.Ym, 0, 1));
  // The tick down to the strip, the gap between the curve and the bath, the
  // two dots.
  blob(S, cx, cyc, SY1 + 2, 1.0, 1, 0.9, 0.78, 0.22);
  hsv(S.hue + HR + 0.5, 0.45, 1, c);
  blob(S, cx, cyc, cym, 0.9, c[0], c[1], c[2], 0.45);
  blob(S, cx, cyc, cyc, 2.0, 1, 0.93, 0.8, 1);
  blob(S, cx, cym, cym, 1.7, c[0], c[1], c[2], 1);
  for (let y = 96; y < H; y++)
    for (let x = 0; x < W; x++) {
      const k = (y - 96) * W + x;
      c[0] = PRr[k];
      c[1] = PGg[k];
      c[2] = PBb[k];
      put(display, x, y, c);
    }
}

export function draw(display, params) {
  const S = params.s;
  if (!S) return;
  drawBath(display, S);
  drawPlot(display, S);
}
