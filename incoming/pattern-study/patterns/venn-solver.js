// ===== Patternflow pattern =====
// Title:   Venn Solver
// Family:  eulerdiagram
// Idea:    Three to seven glowing discs, one for each set, whose areas are the sizes of the sets and whose overlaps are the sizes of their intersections, so that as the numbers drift the discs keep sliding and swelling to a new arrangement that makes the lens between every two of them the right size, and where discs meet their light adds into new colours.
// Author:  patternflow-lab
// Date:    2026-12-03
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: area-proportional Venn and Euler diagrams drawn with circles (Leland Wilkinson, "Exact and approximate area-proportional circular Venn and Euler diagrams", 2012, from memory); the lens area of two circles is the classical formula, inverted here once into a table and read by interpolation, and the discs are pulled to those distances by springs, in the manner of multidimensional scaling; the drifting data, the camps, the way a set joins or leaves and the light are original; simplified: three or more circles seldom allow every lens to be exact at once, so the pairwise lenses are only approached and the triple overlaps are whatever falls out
// Round:   331
// ===============================
// @matrix 64x128
// @knobs Sets=3..7, Overlap=0..1, Unevenness=0..1, Kinship=0..1
//
// Knob 1: Sets. 3 to 7, opening at 3. How many discs there are, rounded to a whole number. A new disc grows from nothing inside the disc it is most related to and pushes the others aside; a removed one shrinks away while the rest rearrange, each in about 0.8 s.
// Knob 2: Overlap. 0 to 1, opening at 1. How much of the smaller disc of a pair lies inside the other: at 0 the shares drift between 0 and 30 percent, so the discs touch or overlap a little; at 1 the closest pairs reach 52 percent for three sets, falling to 40 percent for seven, and up to 80 percent for three sets of very different size, which is near nesting.
// Knob 3: Unevenness. 0 to 1, opening at 0. How far the set sizes spread: at 0 the discs are equal in size, give or take a 12 percent swell of radius; at 1 the biggest disc has up to 16 times the area of the smallest and the rest are small, and which disc is the big one changes as the data drifts.
// Knob 4: Kinship. 0 to 1, opening at 0.06. How far the sets fall into two camps, even-numbered discs against odd-numbered: at 0 every pair overlaps by the same share, at 1 discs of one camp overlap by 45 to 90 percent and discs of different camps not at all, and the two clusters stand 30 percent of their touching distance apart.
//
// What the picture is. Each disc is a set; its area is the size of the set, and the lens where two discs overlap is the size of the
// intersection of the two sets. Every set has a size and every pair an overlap share, and all of them drift on their own clocks of three
// sines each (periods 40 to 70, 60 to 100 and 90 to 150 s, from random phases), so the numbers are never the same twice. The share is a part of the
// smaller disc, so the lens area is the share times the smaller area. Between two sets the share also falls with how far apart they sit on a
// hidden axis that drifts too, so some pairs are close kin and some are strangers and the group stretches into chains as often as it bunches.
// The solver. For two discs of radii R and r the lens area as a share of the smaller disc depends only on r/R and on how far the centres are
// between nested (d = R - r) and touching (d = R + r). setup() tabulates that for 16 radius ratios and 129 shares by bisection on the lens formula
// r1^2 acos((d^2+r1^2-r2^2)/(2 d r1)) + r2^2 acos((d^2+r2^2-r1^2)/(2 d r2)) - 1/2 sqrt((-d+r1+r2)(d+r1-r2)(d-r1+r2)(d+r1+r2)),
// so the distance a pair wants is found each frame by reading the table with a bilinear blend, with no libm call.
// Every pair is then joined by a spring with that distance as its rest length (a pair that should not overlap is only pushed apart, never
// pulled together). The discs have velocity and damping, so they glide, overshoot a little and settle in about a second; the solver steps
// at 90 Hz or slower, with distances from a reciprocal square root of one Newton step. The whole group is turned, without being deformed,
// toward an upright long axis (an axis swaying up to 40 degrees to either side), centred, and scaled so the bounding box of the discs fits the panel with a 4 LED margin; the scale
// follows in about a second and a half, so a swelling cluster does not jump. The first frame is solved before it is drawn: 260 steps, then
// three rounds of retargeting and 60 steps.
// The light. Each LED reads its distance to the edge of every disc near it. A disc is a one LED coverage at its edge times a fill that is
// brighter on one side (the side turns and fades on its own clock), plus a bright rim about 1.5 LED wide in a paler version of its colour,
// an inner glow of about 3 LED and a halo that dies out 4.5 LED beyond the edge. Everything is added in light (colour squared) and then compressed on the brightest channel,
// 1 - exp(-1.5 m) over m, which keeps the hue, so two discs make a new colour and three do not go to white at once; the result is square-rooted back.
// Colour. Each disc starts on its own hue (coral, sky, lime, violet, amber, teal, rose) and the hues go round the wheel at 0.006 to 0.016 of a turn a second,
// each its own way, but never nearer than 0.12 of the wheel (0.1 for seven discs) to one another, so overlaps never become one colour. Saturation and brightness
// wander on their own clocks, and a blue is weighed up and a yellow down by its luma so no disc is dim.
// Sizes: a set's area is 100 pi exp(Unevenness * 2.77 * q + 0.24 w), where q is 1 for the set with the highest drifting score and falls off as
// exp(-7 gap) below it and w is a swell of its own, so there is one big set and a spread of small ones; no disc is drawn under 3.5 LED in radius.
// The twin: patterns/venn-solver.h draws the same picture with floats, tables and no libm in the pixel loop.

const W = 64, H = 128, NMAX = 7, NP = 21;
const { exp, min, max, abs, atan2, cos, sin, sqrt, acos, PI } = Math;
const TAU = 2 * PI;
const fr = Math.fround;
const cl = (v, a, b) => (v < a ? a : v > b ? b : v);
const sstep = (a, b, v) => { const t = cl((v - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
const rnd32 = () => Math.floor(Math.random() * 4294967296);
const unit = (r) => r / 4294967296;

// first hues (turns), saturations; even discs are the warm ones, odd the cool ones
const HUES = [0.995, 0.56, 0.25, 0.76, 0.115, 0.46, 0.915];
const SATS = [0.82, 0.78, 0.8, 0.7, 0.95, 0.88, 0.78];

const PIDX = [];
for (let i = 0; i < NMAX; i++) PIDX.push([]);
{
  let n = 0;
  for (let i = 0; i < NMAX; i++) for (let j = i + 1; j < NMAX; j++) { PIDX[i][j] = n; PIDX[j][i] = n; n++; }
}

// clocks: first index of each bank
const CS = 0, CW = 7, CF = 14, CB = 35, CV = 42, CO = 49, CA = 50, CG = 57, NCLK = 71;
const SPRING = 14, DAMP = 9.5, SUB = 1 / 90;
const RUNIT = 10;         // layout radius of a disc of size 1
const MARGIN = 4;         // LED between a disc and the panel edge
const RMIN = 3.5;         // smallest drawn radius in LED
const LNR = 2.77;         // ln 16: the area of the largest over the smallest at Unevenness 1
const NR = 16, NF = 129;  // lens table: radius ratios 0.1 to 1, shares 0 to 1
const PLO = -4, PN = 136; // edge profile: 4 LED inside the edge to 4.5 outside, 16 steps a LED
const TMN = 384;          // tone table: 64 steps a unit of light, to 6
const ENN = 4096;         // square-root table

function lensArea(d, r1, r2) {
  if (d >= r1 + r2) return 0;
  const rm = min(r1, r2);
  if (d <= abs(r1 - r2)) return PI * rm * rm;
  const a = cl((d * d + r1 * r1 - r2 * r2) / (2 * d * r1), -1, 1);
  const b = cl((d * d + r2 * r2 - r1 * r1) / (2 * d * r2), -1, 1);
  const k = 0.5 * sqrt(max(0, (-d + r1 + r2) * (d + r1 - r2) * (d - r1 + r2) * (d + r1 + r2)));
  return r1 * r1 * acos(a) + r2 * r2 * acos(b) - k;
}

function hsv(h, s) {
  h = h - Math.floor(h);
  const i = Math.floor(h * 6), f = h * 6 - i;
  const q = 1 - f * s, t = 1 - (1 - f) * s, p = 1 - s;
  const k = i % 6;
  return [k === 0 ? 1 : k === 1 ? q : k === 2 || k === 3 ? p : k === 4 ? t : 1,
    k === 0 ? t : k === 1 || k === 2 ? 1 : k === 3 ? q : p,
    k === 0 || k === 1 ? p : k === 2 ? t : k === 3 || k === 4 ? 1 : q];
}

// 1 / sqrt(x) from the bit trick and one Newton step, in float, with no libm call: 0.2 percent at worst
const f32 = new Float32Array(1), u32 = new Uint32Array(f32.buffer);
function rsqrt(x) {
  f32[0] = x;
  u32[0] = 0x5f3759df - (u32[0] >>> 1);
  let y = f32[0];
  return fr(y * fr(1.5 - fr(0.5 * x * y * y)));
}

export function setup(params) {
  const p = params;
  p.init = false;
  // clocks: three sines each, a phase kept as a 32-bit integer that wraps by itself
  p.inc = new Uint32Array(NCLK * 3);
  p.ph = new Uint32Array(NCLK * 3);
  p.ck = new Float32Array(NCLK);
  const lo = [40, 60, 90], span = [30, 40, 60];
  for (let c = 0; c < NCLK; c++) {
    for (let q = 0; q < 3; q++) {
      const P = lo[q] + span[q] * unit(rnd32());
      p.inc[c * 3 + q] = Math.floor(4294.967296 / P + 0.5);
      p.ph[c * 3 + q] = rnd32();
    }
  }
  p.SIN = new Float32Array(1024);
  for (let i = 0; i < 1024; i++) p.SIN[i] = sin(i * (TAU / 1024));
  p.hs = new Float32Array(NMAX);       // how fast each disc's hue goes round the wheel, turns a second
  p.hue = new Float32Array(NMAX);
  for (let i = 0; i < NMAX; i++) {
    const a = unit(rnd32()), b = unit(rnd32());
    p.hs[i] = (a < 0.5 ? -1 : 1) * (0.006 + 0.010 * b);
    p.hue[i] = HUES[i];
  }
  p.x = new Float32Array(NMAX); p.y = new Float32Array(NMAX);
  p.vx = new Float32Array(NMAX); p.vy = new Float32Array(NMAX);
  p.pres = new Float32Array(NMAX);     // 0 absent .. 1 present
  p.sp = new Float32Array(NMAX);       // the same, eased
  p.rad = new Float32Array(NMAX);      // layout radius now
  p.D = new Float32Array(NP);
  p.one = new Uint8Array(NP);
  p.fx = new Float32Array(NMAX); p.fy = new Float32Array(NMAX);
  for (let i = 0; i < NMAX; i++) {   // starting positions on a tall ellipse
    const a = i * 2.399 + unit(rnd32()) * 0.6;
    p.x[i] = 6 * cos(a); p.y[i] = 12 * sin(a);
  }
  p.k = new Float32Array([3, 1, 0, 0.06]);   // smoothed knobs
  p.S = 1; p.cx = 0; p.cy = 0;               // fit
  // the lens table: for radii R = 1 and r = rho, the centre distance past nesting, as a share of 2 r, that gives a share of the small disc
  p.LT = new Float32Array(NR * NF);
  for (let a = 0; a < NR; a++) {
    const rho = 0.1 + 0.9 * a / (NR - 1);
    for (let b = 0; b < NF; b++) {
      const share = b / (NF - 1);
      let dlt;
      if (b === 0) dlt = 1;
      else if (b === NF - 1) dlt = 0;
      else {
        const target = share * PI * rho * rho;
        let l = 1 - rho, h = 1 + rho;
        for (let it = 0; it < 22; it++) {
          const mid = 0.5 * (l + h);
          if (lensArea(mid, 1, rho) > target) l = mid; else h = mid;
        }
        dlt = (0.5 * (l + h) - (1 - rho)) / (2 * rho);
      }
      p.LT[a * NF + b] = dlt;
    }
  }
  // the edge profile: rim, inner glow and halo against the signed distance to a disc's edge
  p.PROF = new Float32Array(PN + 2);
  const e4 = exp(-4 / 3.2), h4 = exp(-4.2 / 1.8);
  for (let k = 0; k <= PN + 1; k++) {
    const sd = PLO + k / 16;
    const rim = 1 - sstep(0.3, 1.25, abs(sd));
    const inner = sd < 0 ? max(0, 0.3 * (exp(sd / 3.2) - e4)) : 0;
    const halo = sd > 0.3 ? 0.12 * max(0, exp(-(sd - 0.3) / 1.8) - h4) : 0;
    p.PROF[k] = 0.95 * rim + inner + halo;
  }
  // light to display: compress the brightest channel, then take the square root
  p.TM = new Float32Array(TMN + 1);
  for (let k = 0; k <= TMN; k++) {
    const m = max(k, 0.5) / 64;
    p.TM[k] = (1 - exp(-1.5 * m)) / m;
  }
  p.ENC = new Uint8Array(ENN + 1);
  for (let k = 0; k <= ENN; k++) p.ENC[k] = Math.floor(255 * sqrt(k / ENN) + 0.5);
  p.act = [];
  for (let i = 0; i < NMAX; i++) p.act.push({ cx: 0, cy: 0, R: 1, R2: 1, iR: 1, Ro2: 1, Ri2: 0, outer: 0, fr: 0, fg: 0, fb: 0, rr: 0, rg: 0, rb: 0, sx: 0, sy: 0 });
  p.rowR = new Float32Array(W); p.rowG = new Float32Array(W); p.rowB = new Float32Array(W);
}

// every clock to its value, -1 to 1
function clocks(p, us) {
  const inc = p.inc, ph = p.ph, S = p.SIN, ck = p.ck;
  for (let i = 0; i < NCLK * 3; i++) ph[i] = ph[i] + inc[i] * us;
  for (let c = 0; c < NCLK; c++) {
    ck[c] = 0.45 * S[ph[c * 3] >>> 22] + 0.35 * S[ph[c * 3 + 1] >>> 22] + 0.2 * S[ph[c * 3 + 2] >>> 22];
  }
}

// the centre distance two discs of radii r1 and r2 want, for a lens of the given share of the smaller
function distFor(p, share, r1, r2) {
  const rM = max(r1, r2), rm = min(r1, r2);
  let a = (rm / rM - 0.1) * (15 / 0.9);
  a = a < 0 ? 0 : a > 15 ? 15 : a;
  const b = share * (NF - 1);
  const ia = Math.floor(a) > 14 ? 14 : Math.floor(a), ib = Math.floor(b) > NF - 2 ? NF - 2 : Math.floor(b);
  const fa = a - ia, fb = b - ib;
  const t = p.LT, o = ia * NF + ib;
  const dlt = (t[o] * (1 - fb) + t[o + 1] * fb) * (1 - fa) + (t[o + NF] * (1 - fb) + t[o + NF + 1] * fb) * fa;
  return (rM - rm) + dlt * 2 * rm;
}

// the data: sizes and pair overlaps for the knobs now; fills p.rad, p.D, p.one
function solveTargets(p, nT) {
  const k = p.k, ck = p.ck;
  const ov = cl(k[1], 0, 1), un = cl(k[2], 0, 1), kin = cl(k[3], 0, 1);
  let zmax = -9;
  for (let i = 0; i < nT; i++) { const z = 0.5 + 0.5 * ck[CS + i]; if (z > zmax) zmax = z; }
  for (let i = 0; i < NMAX; i++) {
    const z = 0.5 + 0.5 * ck[CS + i];
    const q = min(1, exp(7 * (z - zmax)));
    p.rad[i] = RUNIT * exp(0.5 * (un * LNR * q + 0.24 * ck[CW + i])) * p.sp[i];
  }
  const fmax = 0.52 - 0.03 * (nT - 3) + 0.3 * un;
  const fb = 0.03 + (fmax - 0.03) * ov;
  const gapFrac = 0.3 * kin;
  const camp = max(0, 0.45 + 0.45 * ov - fb) * 0.9 * kin;
  for (let i = 0; i < NMAX; i++) for (let j = i + 1; j < NMAX; j++) {
    const pi = PIDX[i][j];
    const g = ck[CF + pi];
    const da = abs(ck[CA + i] - ck[CA + j]);
    let f = fb * (1.3 - 0.9 * da) * (1 + 0.25 * g) + 0.14 * (1 + g) * (1 - ov);
    const same = ((i ^ j) & 1) === 0;
    if (same) f += camp;
    else f *= (1 - kin) * (1 - kin * 0.4);
    f = cl(f, 0, 0.96);
    const r1 = p.rad[i], r2 = p.rad[j];
    if (r1 < 1e-3 || r2 < 1e-3) { p.D[pi] = r1 + r2; p.one[pi] = 1; continue; }
    let D = distFor(p, f, r1, r2);
    p.one[pi] = f < 0.012 ? 1 : 0;
    if (!same) D += gapFrac * (r1 + r2) * (D >= r1 + r2 - 1e-3 ? 1 : 0.6);
    p.D[pi] = D;
  }
}

function relax(p, steps, h, c) {
  const x = p.x, y = p.y, vx = p.vx, vy = p.vy, fx = p.fx, fy = p.fy, sp = p.sp;
  const damp = exp(-c * h);
  for (let s = 0; s < steps; s++) {
    for (let i = 0; i < NMAX; i++) { fx[i] = 0; fy[i] = 0; }
    for (let i = 0; i < NMAX; i++) {
      if (p.pres[i] < 0.002) continue;
      for (let j = i + 1; j < NMAX; j++) {
        if (p.pres[j] < 0.002) continue;
        const pi = PIDX[i][j];
        const dx = x[j] - x[i], dy = y[j] - y[i];
        const d2 = dx * dx + dy * dy + 1e-6;
        const inv = rsqrt(d2);
        const e = d2 * inv - p.D[pi];
        if (p.one[pi] && e > 0) continue;
        const w = SPRING * e * inv * min(sp[i], sp[j]);
        fx[i] += w * dx; fy[i] += w * dy;
        fx[j] -= w * dx; fy[j] -= w * dy;
      }
    }
    for (let i = 0; i < NMAX; i++) {
      if (p.pres[i] < 0.002) continue;
      vx[i] = (vx[i] + fx[i] * h) * damp;
      vy[i] = (vy[i] + fy[i] * h) * damp;
      x[i] += vx[i] * h; y[i] += vy[i] * h;
    }
  }
}

// turn the whole group, rigidly, toward an upright long axis; recentre it
function orient(p, dt, snap) {
  let w = 0, mx = 0, my = 0, rs = 0, cnt = 0;
  for (let i = 0; i < NMAX; i++) {
    if (p.pres[i] < 0.01) continue;
    const a = p.rad[i] * p.rad[i];
    w += a; mx += a * p.x[i]; my += a * p.y[i]; rs += p.rad[i]; cnt++;
  }
  if (w <= 0) return;
  mx /= w; my /= w;
  let sxx = 0, syy = 0, sxy = 0;
  for (let i = 0; i < NMAX; i++) {
    if (p.pres[i] < 0.01) continue;
    const a = p.rad[i] * p.rad[i];
    const dx = p.x[i] - mx, dy = p.y[i] - my;
    sxx += a * dx * dx; syy += a * dy * dy; sxy += a * dx * dy;
  }
  sxx /= w; syy /= w; sxy /= w;
  const rbar = rs / cnt;
  const diff = sqrt((sxx - syy) * (sxx - syy) + 4 * sxy * sxy);
  const aniso = diff / (sxx + syy + 0.09 * rbar * rbar);
  const th = 0.5 * atan2(2 * sxy, sxx - syy);
  const want = PI / 2 + 0.7 * p.ck[CO];
  let dlt = want - th;
  dlt -= PI * Math.floor(dlt / PI + 0.5);
  const ang = snap ? dlt : cl(dlt * aniso * 1.1 * dt, -0.05, 0.05);
  const ca = cos(ang), sa = sin(ang);
  for (let i = 0; i < NMAX; i++) {
    const dx = p.x[i] - mx, dy = p.y[i] - my;
    p.x[i] = ca * dx - sa * dy; p.y[i] = sa * dx + ca * dy;
    const vx = p.vx[i], vy = p.vy[i];
    p.vx[i] = ca * vx - sa * vy; p.vy[i] = sa * vx + ca * vy;
  }
}

function fit(p, dt, snap) {
  let x0 = 1e9, x1 = -1e9, y0 = 1e9, y1 = -1e9;
  for (let i = 0; i < NMAX; i++) {
    if (p.pres[i] < 0.01) continue;
    const r = p.rad[i];
    x0 = min(x0, p.x[i] - r); x1 = max(x1, p.x[i] + r);
    y0 = min(y0, p.y[i] - r); y1 = max(y1, p.y[i] + r);
  }
  if (x1 < x0) return;
  const S = min((W - 2 * MARGIN) / (x1 - x0), (H - 2 * MARGIN) / (y1 - y0));
  const cx = 0.5 * (x0 + x1), cy = 0.5 * (y0 + y1);
  if (snap) { p.S = S; p.cx = cx; p.cy = cy; return; }
  const up = 1 - exp(-dt / 1.5), dn = 1 - exp(-dt / 0.3);
  p.S += (S - p.S) * (S < p.S ? dn : up);
  const kc = 1 - exp(-dt / 0.5);
  p.cx += (cx - p.cx) * kc; p.cy += (cy - p.cy) * kc;
}

// hues go round the wheel at their own speeds, and two discs never get nearer than 0.12 of the wheel (0.1 for seven)
function stepHues(p, dt, nT) {
  const h = p.hue, gap = min(0.12, 0.7 / nT);
  for (let i = 0; i < NMAX; i++) { h[i] += p.hs[i] * dt; h[i] -= Math.floor(h[i]); }
  for (let it = 0; it < 4; it++) {
    for (let i = 0; i < nT; i++) for (let j = i + 1; j < nT; j++) {
      let d = h[j] - h[i];
      d -= Math.floor(d + 0.5);
      const a = abs(d);
      if (a >= gap) continue;
      const push = 0.5 * (gap - a) * (d >= 0 ? 1 : -1);
      h[j] += push; h[i] -= push;
    }
  }
}

export function update(dt, input, params) {
  const p = params;
  dt = min(dt, 0.1);
  const us = Math.floor(dt * 1000000 + 0.5);
  const kv = input.knobValues || [3, 1, 0, 0.06];
  const first = !p.init;
  clocks(p, us);
  const ks = first ? 1 : 1 - exp(-dt / 0.12);
  for (let i = 0; i < 4; i++) p.k[i] += (kv[i] - p.k[i]) * ks;
  const nT = cl(Math.floor(kv[0] + 0.5), 3, 7);
  // presence: a disc grows in over 0.8 s or shrinks away
  for (let i = 0; i < NMAX; i++) {
    const target = i < nT ? 1 : 0;
    if (first) { p.pres[i] = target; continue; }
    const was = p.pres[i];
    if (target > was) {
      if (was <= 0.001) {
        // a new disc starts inside the disc it is most related to
        let host = -1, best = -1;
        for (let j = 0; j < NMAX; j++) {
          if (j === i || p.pres[j] < 0.5) continue;
          const sc = (((i ^ j) & 1) === 0 ? 1 : 0) + unit(rnd32());
          if (sc > best) { best = sc; host = j; }
        }
        if (host >= 0) {
          p.x[i] = p.x[host] + (unit(rnd32()) - 0.5) * 4; p.y[i] = p.y[host] + (unit(rnd32()) - 0.5) * 4;
          p.vx[i] = 0; p.vy[i] = 0;
        }
      }
      p.pres[i] = min(target, was + dt / 0.8);
    } else if (target < was) p.pres[i] = max(target, was - dt / 0.8);
  }
  for (let i = 0; i < NMAX; i++) p.sp[i] = sstep(0, 1, p.pres[i]);
  stepHues(p, first ? 0 : dt, nT);
  solveTargets(p, nT);
  if (first) {
    p.init = true;
    relax(p, 260, SUB, 14);
    orient(p, 0, true);
    for (let r = 0; r < 3; r++) { solveTargets(p, nT); relax(p, 60, SUB, 14); orient(p, 0, true); }
    fit(p, 0, true);
    return;
  }
  const steps = max(1, Math.floor(dt / SUB + 0.5));
  relax(p, steps, dt / steps, DAMP);
  orient(p, dt, false);
  fit(p, dt, false);
}

export function draw(display, params, time) {
  const p = params;
  if (!p.init) return;
  const ck = p.ck, act = p.act;
  let na = 0;
  for (let i = 0; i < NMAX; i++) {
    if (p.pres[i] < 0.01) continue;
    const d = act[na++];
    const R = max(RMIN * sstep(0, 0.4, p.pres[i]), p.rad[i] * p.S);
    d.cx = W / 2 + (p.x[i] - p.cx) * p.S; d.cy = H / 2 + (p.y[i] - p.cy) * p.S;
    d.R = R; d.R2 = R * R; d.iR = 1 / R;
    d.Ro2 = (R + 4.5) * (R + 4.5);
    d.Ri2 = R > 4 ? (R - 4) * (R - 4) : -1;
    d.outer = 9 * R + 20.25;
    const c = hsv(p.hue[i], cl(SATS[i] + 0.4 * ck[CV + i], 0.35, 1));
    // blue and violet are dim to the eye, yellow and green are bright: weigh each disc by its luma
    const luma = 0.299 * c[0] + 0.587 * c[1] + 0.114 * c[2];
    const b = cl(0.62 / luma, 0.8, 1.7) * (1 + 0.75 * ck[CB + i]);
    d.fr = c[0] * c[0] * 0.27 * b; d.fg = c[1] * c[1] * 0.27 * b; d.fb = c[2] * c[2] * 0.27 * b;
    const pr = c[0] + (1 - c[0]) * 0.5, pg = c[1] + (1 - c[1]) * 0.5, pb = c[2] + (1 - c[2]) * 0.5;
    d.rr = pr * pr * 0.9 * b; d.rg = pg * pg * 0.9 * b; d.rb = pb * pb * 0.9 * b;
    d.sx = 0.8 * ck[CG + 2 * i]; d.sy = 0.8 * ck[CG + 2 * i + 1];
  }
  const PROF = p.PROF, TM = p.TM, ENC = p.ENC, rowR = p.rowR, rowG = p.rowG, rowB = p.rowB;
  for (let y = 0; y < H; y++) {
    const py = y + 0.5;
    rowR.fill(0); rowG.fill(0); rowB.fill(0);
    for (let a = 0; a < na; a++) {
      const d = act[a];
      const dy = py - d.cy, dy2 = dy * dy;
      if (dy2 >= d.Ro2) continue;
      // the LEDs of this row within 4.5 of the disc's edge, and those deeper than 4 inside it
      const vo = d.Ro2 - dy2;
      const ho = vo * rsqrt(vo);
      const xa = max(0, Math.floor(d.cx - ho - 0.5) + 1), xb = min(W - 1, Math.floor(d.cx + ho - 0.5));
      if (xb < xa) continue;
      let x0 = xb + 1, x1 = xb;      // the deep inside: none unless the row cuts it
      if (d.Ri2 > dy2) {
        const vi = d.Ri2 - dy2;
        const hi = vi * rsqrt(vi);
        x0 = max(xa, Math.floor(d.cx - hi - 0.5) + 1); x1 = min(xb, Math.floor(d.cx + hi - 0.5));
        if (x1 < x0) { x0 = xb + 1; x1 = xb; }
      }
      for (let side = 0; side < 2; side++) {
        const e0 = side === 0 ? xa : x1 + 1, e1 = side === 0 ? x0 - 1 : xb;
        for (let x = e0; x <= e1; x++) {
          const dx = x + 0.5 - d.cx;
          const d2 = dx * dx + dy2;
          const dl = d2 - d.R2;
          if (dl > d.outer) continue;
          const sd = d2 * rsqrt(d2 + 1e-6) - d.R;
          const cov = sd < -0.5 ? 1 : sd > 0.5 ? 0 : 0.5 - sd;
          const k = Math.floor((sd - PLO) * 16);
          const pv = PROF[k < 0 ? 0 : k > PN ? PN : k];
          let fill = 0;
          if (cov > 0) {
            fill = 1 + (d.sx * dx + d.sy * dy) * d.iR;
            if (fill < 0.3) fill = 0.3;
            fill *= cov;
          }
          rowR[x] += fill * d.fr + pv * d.rr;
          rowG[x] += fill * d.fg + pv * d.rg;
          rowB[x] += fill * d.fb + pv * d.rb;
        }
        if (side === 0 && x1 >= x0) {
          // deep inside: a fill that changes by the same step from one LED to the next
          const step = d.sx * d.iR;
          let fill = 1 + (d.sx * (x0 + 0.5 - d.cx) + d.sy * dy) * d.iR;
          for (let x = x0; x <= x1; x++) {
            const f = fill < 0.3 ? 0.3 : fill;
            rowR[x] += f * d.fr; rowG[x] += f * d.fg; rowB[x] += f * d.fb;
            fill += step;
          }
        }
      }
    }
    for (let x = 0; x < W; x++) {
      let r = rowR[x], g = rowG[x], b = rowB[x];
      const m = r > g ? (r > b ? r : b) : (g > b ? g : b);
      if (m > 0.0005) {
        // compress the brightest channel, keep the hue
        const s = m < 6 ? TM[Math.floor(m * 64)] : 1 / m;
        r *= s; g *= s; b *= s;
      }
      let ir = Math.floor(r * ENN), ig = Math.floor(g * ENN), ib = Math.floor(b * ENN);
      if (ir > ENN) ir = ENN;
      if (ig > ENN) ig = ENN;
      if (ib > ENN) ib = ENN;
      display.setPixel(x, y, ENC[ir], ENC[ig], ENC[ib]);
    }
  }
}
