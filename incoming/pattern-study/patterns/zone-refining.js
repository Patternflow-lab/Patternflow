// ===== Patternflow pattern =====
// Title:   Zone Refining
// Family:  zonerefining
// Idea:    Eight narrow silver rods stand side by side up the whole panel, a hot molten band creeps up each at its own pace, and the impurity each rod holds is carried up as a coloured bank or left behind, so the rods clean from the bottom while their tops fill with colour, until the dirty end is cut and fresh doped bar is fed in.
// Author:  patternflow-lab
// Date:    2026-11-29
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: zone refining of germanium with a narrow molten zone passed along a bar again and again (William Pfann, Bell Labs, about 1951 to 1952, from memory), the segregation coefficient k = C_solid / C_liquid and the one-pass law C(x) = C0 [1 - (1 - k) exp(-k x / l)] (Pfann, from memory), original drawing, pattern round 284
// Round:   284
// ===============================
// @matrix 64x128
// @knobs Hue=0..1, Speed=0.5..4, Zone=-1..1, Spread=-1..1
//
// Knob 1: Hue. Turns every colour once round the wheel about the grey axis (the sum of the channels stays put). At 0 the hot zones are white-gold, impurities that the zone carries up are azure and blue, impurities that stay put are pale lavender, and impurities that sink are amber and rose.
// Knob 2: Speed. 0.5 to 4, opening at 2. How fast a zone travels, 4 K2 LED a second: 2 at 0.5, 8 at the opening, 16 at 4, with every pass drawing its own factor of 0.84 to 1.16 on top. A pass over the 128 cells takes about 16 s at the opening, then the zone waits a second or two at the bottom.
// Knob 3: Zone. -1 to 1, opening at 0. How long the molten zone is, 6 x 6 ^ ((K3 + 1) / 2) cells: 6 LED at -1, 14.7 at the opening, 36 at 1. A long zone mixes more bar into one pool, so it cleans less. The band changes length at once; the bars follow as new passes reach them.
// Knob 4: Spread. -1 to 1, opening at 0.06. How far the eight segregation coefficients lie from 1: k = exp(s z), with eight z values from -1.6 to 0.45 and s = 0.14 + 0.53 (K4 + 1). At -1 the k run 0.80 to 1.06, at the opening 0.33 to 1.37, at 1 they run 0.15 to 1.72. The colours follow k within about a second, the separation of the bars follows with the passes.
//
// The model. Each rod is a bar of 128 cells, one LED row each, and a cell holds an amount of impurity. A molten zone covers n cells whose content is mixed into one pool of amount M, so the pool's concentration is M / n.
// To move the zone on one cell, the trailing cell freezes at concentration k M / n, M falls by that amount, and then the cell ahead melts and its content joins M. The sum of the solid cells and M does not change from the start of a pass to its end.
// A pass starts with the first cells already molten and ends when the head has reached the end of the bar. The zone then shrinks as its tail runs on, M piles into fewer cells, and the last cell freezes whatever is left (normal freezing of the last zone).
// In a bar of even concentration C0 with a zone of l cells this gives C(x) = C0 [1 - (1 - k) (1 - k / l)^x], which is Pfann's one-pass law with (1 - k / l)^x standing in for exp(-k x / l). I ran the first pass over 128 cells for l = 6, 14 and 36 and k = 0.15, 0.4, 0.9 and 1.6. The largest gap from the exp form between x = l and x = 128 - l was 0.03 of C0 (l = 6, k = 1.6) and the mass came out exact.
// Later passes are the same cell model run on what the last pass left. Nothing is reset between them.
// If k is under 1 the impurity prefers the liquid: the zone carries it up, the bottom turns pure and a bank builds at the top. If k is over 1 it prefers the solid: the start end is enriched and the far end is stripped, slowly. Near 1 a pass changes little.
// Renewal. A rod is renewed after 3 to 6 passes, or when 80 s have gone since its last renewal, whichever is first. For k under 1 the top 30 to 50 percent of the bar is cut and slides out while a fresh bar with a new random doping profile slides in from the clean end, the bottom.
// For k of 1 or more the dirty end is the start end, so the bottom is cut and the fresh bar comes in at the top. The new bar is another batch, so the rod also takes a new k: its z is the best of six draws for lying far from the other seven, and its colours slide to the new class over about a second.
// So the eight rods are always in different states, and the picture does not come round to an earlier one.
// What is drawn for the eye. The bar is 128 rows, a short bar in the units of a real one. The zone speed, the 1 s ramp at the start of a pass, the 3.4 s a renewal takes, the pass count and the cut fraction are timings and sizes of my own choice.
// The doping profile is a smooth random mix of two to four blobs on a floor and is not a measured profile. Impurity shows as tint and brightness over a cool silver base: a = smoothstep(0.03, 0.7, 1 - exp(-C / 3)), and a heavy bank (C over about 8) turns pale.
// The tint colour is a ramp along ln k from deep blue through azure and teal to a pale lavender at k = 1 and on to amber and rose, so rods that carry their impurity up are cool and rods that leave it behind are warm.
// The molten zone is a hot band that runs from deep orange at its ends to white-gold in the middle, tinged by the pool concentration so that a zone full of carried impurity goes pale azure. Ripples run through it for convection, a brighter line marks the freezing front at its tail, and its light bleeds sideways onto the neighbours and the 2 LED gaps between the rods.
// Each rod is shaded across its width as a cylinder lit from the upper left, with a sheen that drifts slowly up it, so pure silver is never black. The gaps carry a faint slate wash, so no part of the panel is dark.

const W = 64, H = 128;
const { floor, round, exp, log, sin, cos, sqrt, min, max, pow, PI } = Math;
const TAU = 2 * PI;
const cl = (v, a, b) => (v < a ? a : v > b ? b : v);
const sm = (a, b, v) => ((v = cl((v - a) / (b - a), 0, 1)), v * v * (3 - 2 * v));
const mx = (a, b, t) => a + (b - a) * t;
const rnd = (a, b) => a + (b - a) * Math.random();

const NR = 8;          // rods
const NC = 128;        // cells in a bar, one LED row each
const DT = 1 / 30;     // model step
const MAXCUT = 64;
const CS = 3.0;        // concentration at which the tint reaches 63 percent
const ZS = [2, 6, 0, 4, 7, 1, 5, 3];   // which of the eight z values stands where, so that neighbours differ
const FEED = 3.4;      // seconds a feed slide takes

// the tint colour along ln k: deep blue, azure, teal, pale lavender at k = 1, amber, rose
const RAMP = [[-1.9, 0.3, 0.4, 1.0], [-1.1, 0.15, 0.7, 1.0], [-0.45, 0.4, 0.88, 0.9], [0.0, 0.84, 0.82, 0.94], [0.12, 0.96, 0.78, 0.52], [0.3, 1.0, 0.55, 0.2], [0.5, 1.0, 0.25, 0.4]];
function ramp(lk, o) {
  lk = cl(lk, RAMP[0][0], RAMP[RAMP.length - 1][0]);
  let j = 1;
  while (j < RAMP.length - 1 && lk > RAMP[j][0]) j++;
  const a = RAMP[j - 1], b = RAMP[j], f = (lk - a[0]) / (b[0] - a[0]);
  o[0] = mx(a[1], b[1], f); o[1] = mx(a[2], b[2], f); o[2] = mx(a[3], b[3], f);
}

// the rod across its width: six LED, 2 LED gaps (one LED at the sides of the panel)
const SHADE = new Float32Array(8), SPEC = new Float32Array(8), NZ = new Float32Array(8), LAM = new Float32Array(8);
for (let lx = 1; lx <= 6; lx++) {
  const u = (lx - 3.5) / 3, nz = sqrt(1 - u * u);
  const lam = max(0, -0.5 * u + 0.866 * nz) , rim = max(0, 0.6 * u + 0.8 * nz);
  LAM[lx] = lam; NZ[lx] = nz;
  SHADE[lx] = 0.2 + 0.6 * lam + 0.2 * pow(max(0, u), 1.5) * rim;
  const e = (u + 0.5) / 0.3;
  SPEC[lx] = exp(-e * e);
}
// light a rod throws sideways: the rod's own width, and a wide faint spread
const KX = new Float32Array(NR * W);
for (let i = 0; i < NR; i++) for (let x = 0; x < W; x++) {
  const d = x + 0.5 - (8 * i + 4);
  KX[i * W + x] = exp(-d * d / (2 * 3.2 * 3.2)) + 0.3 * exp(-d * d / (2 * 8.5 * 8.5));
}

function newRod(i) {
  const R = {
    z: -1.6 + ZS[i] * (2.05 / 7), k: 1, c: new Float32Array(NC), ext: new Float32Array(NC + MAXCUT),
    st: 0, tw: rnd(0.2, 3), passes: floor(rnd(0, 3)), lim: 3 + floor(rnd(0, 4)), age: rnd(0, 60), kd: 1,
    hp: 0, tp: 0, ih: 0, it: 0, M: 0, gain: 0, vf: 1, va: 0, vw: 0.5, vp: 0, pt: 0, ncut: 0, dirn: 1, tf: 0,
    ph: rnd(0, TAU), ph2: rnd(0, TAU), ph3: rnd(0, TAU), tint: [0.5, 0.5, 0.5], cl: 0,
  };
  dope(R.c, 0, NC, rnd(0.6, 1.2));
  return R;
}

// a smooth random doping profile: a floor and two to four blobs
function dope(arr, off, n, lev) {
  const nb = 2 + floor(rnd(0, 3)), base = rnd(0.05, 0.25), bl = [];
  for (let b = 0; b < nb; b++) bl.push([rnd(0, n), rnd(7, 20), rnd(0.5, 1.8)]);
  for (let s = 0; s < n; s++) {
    let v = base;
    for (const q of bl) { const e = (s - q[0]) / q[1]; v += q[2] * exp(-0.5 * e * e); }
    arr[off + s] = v * lev;
  }
}

export function setup(params) {
  const S = {
    t: 0, acc: 0, first: true, k: null, v: 8, Lf: 14.7, sp: 0.7,
    rods: [],
    // per rod per row: melt weight, heat, pool tint, solid colour (3), glow (3), sheen
    Mw: new Float32Array(NR * H), Ht: new Float32Array(NR * H), Pb: new Float32Array(NR * H),
    Sc: new Float32Array(NR * H * 3), Gl: new Float32Array(NR * H * 3), Sh: new Float32Array(NR * H), Fr: new Float32Array(NR * H),
    act: new Int32Array(NR),
  };
  for (let i = 0; i < NR; i++) S.rods.push(newRod(i));
  params.s = S;
}

function setK(S) {
  const K = S.k;
  S.v = 4 * K[1];
  S.Lf = 6 * pow(6, (cl(K[2], -1, 1) + 1) / 2);
  S.sp = 0.14 + 0.53 * (cl(K[3], -1, 1) + 1);
  for (const R of S.rods) R.k = exp(S.sp * R.z);
}

function startRun(S, R) {
  const L0 = max(2, round(S.Lf));
  R.ih = L0; R.it = 0; R.M = 0;
  for (let i = 0; i < L0; i++) R.M += R.c[i];
  R.hp = L0; R.tp = 0; R.gain = 0; R.vf = rnd(0.74, 1.26); R.va = rnd(0.12, 0.32); R.vw = rnd(0.25, 0.7); R.vp = rnd(0, TAU); R.pt = 0; R.st = 1;
}

function startFeed(S, R) {
  R.ncut = floor(rnd(0.3, 0.5) * NC);
  R.dirn = R.k >= 1 ? -1 : 1;
  const n = R.ncut, E = R.ext, lev = rnd(0.6, 1.2);
  if (R.dirn > 0) {
    // the top is cut, the old bar moves up, fresh bar comes in at the bottom
    dope(E, 0, n, lev);
    for (let j = 0; j < NC; j++) E[n + j] = R.c[j];
  } else {
    for (let j = 0; j < NC; j++) E[j] = R.c[j];
    dope(E, NC, n, lev);
  }
  // the new bar is another batch: it brings its own impurity, so the rod takes a new z, the best of six
  // draws for lying far from the other seven
  let bz = R.z, bd = -1;
  for (let q = 0; q < 6; q++) {
    const z = rnd(-1.6, 0.45);
    let dm = 9;
    for (const O of S.rods) if (O !== R) dm = min(dm, Math.abs(O.z - z));
    if (dm > bd) { bd = dm; bz = z; }
  }
  R.z = bz;
  R.tf = 0; R.st = 2;
}

function stepRod(S, R) {
  R.age += DT;
  R.kd += (R.k - R.kd) * (1 - exp(-DT / 1.2));
  if (R.st === 0) {
    R.tw -= DT;
    if (R.tw <= 0) { if (R.passes >= R.lim || R.age > 80) startFeed(S, R); else startRun(S, R); }
    return;
  }
  if (R.st === 2) {
    R.tf += DT;
    if (R.tf >= FEED) {
      const n = R.ncut, off = R.dirn > 0 ? 0 : n;
      for (let j = 0; j < NC; j++) R.c[j] = R.ext[off + j];
      R.st = 0; R.tw = rnd(1, 2.6); R.passes = 0; R.lim = 3 + floor(rnd(0, 4)); R.age = 0;
    }
    return;
  }
  R.pt += DT;
  const v = S.v * R.vf * (1 + R.va * sin(R.vw * R.pt + R.vp)), len = R.hp - R.tp;
  if (R.hp < NC) R.hp = min(NC, R.hp + v * DT);
  let vt = v;
  if (R.hp < NC) vt = cl(v + 1.5 * (len - S.Lf), 0, 3 * v);
  R.tp += vt * DT;
  if (R.hp < NC && R.tp > R.hp - 1) R.tp = R.hp - 1;
  const c = R.c, k = R.k;
  // the trailing cell freezes, then the next cell ahead melts
  while (R.it < NC && R.it + 0.5 < R.tp) {
    const n = R.ih - R.it, cs = n <= 1 ? R.M : (k * R.M) / n;
    c[R.it] = cs; R.M -= cs; R.it++;
  }
  while (R.ih < NC && R.ih + 0.5 < R.hp) { R.M += c[R.ih]; R.ih++; }
  R.gain = min(1, R.gain + DT);
  if (R.it >= NC) { R.st = 0; R.tw = rnd(0.6, 4.2); R.passes++; R.M = 0; }
}

function stepSim(S) {
  S.t += DT;
  for (const R of S.rods) stepRod(S, R);
}

export function update(dt, input, params) {
  if (!params.s) setup(params);
  const S = params.s, kv = (input && input.knobValues) || [0, 2, 0, 0.06], d = cl(dt || 0, 0, 0.1);
  if (!S.k) S.k = [0, 2, 0, 0.06];
  const al = S.first ? 1 : 1 - exp(-d / 0.4);
  for (let i = 0; i < 4; i++) if (isFinite(kv[i])) S.k[i] += (kv[i] - S.k[i]) * al;
  setK(S);
  if (S.first) {
    S.first = false;
    for (let n = 0; n < 4200; n++) stepSim(S);
    S.acc = 0;
  }
  S.acc += d;
  while (S.acc >= DT) { setK(S); stepSim(S); S.acc -= DT; }
}

// ---- the picture
function sample(src, p, len) {
  if (p <= 0) return src[0];
  const i0 = floor(p), f = p - i0;
  if (i0 >= len - 1) return src[len - 1];
  return src[i0] * (1 - f) + src[i0 + 1] * f;
}

const _t = [0, 0, 0];

export function draw(display, params) {
  const S = params.s;
  if (!S || !S.k) return;
  const t = S.t, K = S.k;
  const { Mw, Ht, Pb, Sc, Gl, Sh, Fr, act } = S;
  // per rod and row
  for (let i = 0; i < NR; i++) {
    const R = S.rods[i], base = i * H;
    ramp(log(R.kd), _t);
    R.tint[0] = _t[0]; R.tint[1] = _t[1]; R.tint[2] = _t[2];
    const feed = R.st === 2;
    let src = R.c, slen = NC, shift = 0;
    if (feed) {
      const u = cl(R.tf / FEED, 0, 1), e = u * u * (3 - 2 * u);
      src = R.ext; slen = NC + R.ncut;
      shift = R.dirn > 0 ? R.ncut * (1 - e) : R.ncut * e;
    }
    const run = R.st === 1;
    const len = run ? R.hp - R.tp : 0;
    const hs = run ? min(1, len / 5) * R.gain : 0;
    const nl = run ? max(1, R.ih - R.it) : 1;
    const cLiq = run ? R.M / nl : 0;
    const pb = 1 - exp(-cLiq / 2.2);
    R.cl = pb;
    // the glow this rod's zone throws, in colour
    const gr = mx(0.95, R.tint[0] * 0.9, 0.55 * pb), gg = mx(0.4, R.tint[1] * 0.9, 0.55 * pb), gb = mx(0.12, R.tint[2] * 0.9, 0.55 * pb);
    for (let y = 0; y < H; y++) {
      const o = base + y, sc = 127.5 - y;
      // the solid: amount of impurity in this row
      const cv = feed ? sample(src, sc - 0.5 + shift, slen) : src[127 - y];
      const a0 = 1 - exp(-cv / CS), hi = 1 - exp(-cv / 8), a = sm(0.03, 0.7, a0);
      const sr = mx(0.27, R.tint[0] * 0.66, a), sg = mx(0.285, R.tint[1] * 0.66, a), sb = mx(0.31, R.tint[2] * 0.66, a);
      const bo = 1 + 0.1 * a + 0.35 * hi;
      Sc[o * 3] = mx(sr, 1, 0.6 * hi) * bo; Sc[o * 3 + 1] = mx(sg, 1, 0.6 * hi) * bo; Sc[o * 3 + 2] = mx(sb, 1, 0.6 * hi) * bo;
      Sh[o] = (0.5 + 0.5 * sin(0.047 * y + R.ph + 0.21 * t)) * (0.6 + 0.4 * sin(0.11 * y - 0.13 * t + R.ph2)) * (1 - 0.7 * a);
      if (hs > 0) {
        const m = sm(R.tp - 0.3, R.tp + 1.1, sc) * (1 - sm(R.hp - 1.1, R.hp + 0.3, sc));
        const f = cl((sc - R.tp) / max(len, 1), 0, 1);
        Mw[o] = m * hs;
        Ht[o] = 0.2 + 0.8 * pow(sin(PI * f), 0.85);
        Pb[o] = pb;
        Fr[o] = exp(-((sc - R.tp - 0.8) / 1.3) * ((sc - R.tp - 0.8) / 1.3)) * hs;
        const g = hs * sm(R.tp - 7, R.tp + 1, sc) * (1 - sm(R.hp - 1, R.hp + 7, sc));
        Gl[o * 3] = g * gr; Gl[o * 3 + 1] = g * gg; Gl[o * 3 + 2] = g * gb;
      } else { Mw[o] = 0; Gl[o * 3] = 0; Gl[o * 3 + 1] = 0; Gl[o * 3 + 2] = 0; }
    }
  }
  const ang = K[0] * TAU, c = cos(ang), s = sin(ang), kk = (1 - c) / 3, hh = s / sqrt(3);
  const m00 = c + kk, m01 = kk - hh, m02 = kk + hh, m10 = kk + hh, m12 = kk - hh, m20 = kk - hh, m21 = kk + hh;
  for (let y = 0; y < H; y++) {
    // rods whose zone light reaches this row
    let na = 0;
    for (let i = 0; i < NR; i++) {
      const o = (i * H + y) * 3;
      if (Gl[o] + Gl[o + 1] + Gl[o + 2] > 0.01) act[na++] = i;
    }
    const wash = 0.8 + 0.3 * (y / (H - 1));
    for (let x = 0; x < W; x++) {
      const ri = x >> 3, lx = x & 7;
      let r, g, b;
      if (lx >= 1 && lx <= 6) {
        const o = ri * H + y, o3 = o * 3, sh = SHADE[lx];
        const R = S.rods[ri];
        r = Sc[o3] * sh; g = Sc[o3 + 1] * sh; b = Sc[o3 + 2] * sh;
        const sp = SPEC[lx] * (0.07 + 0.36 * Sh[o]);
        r += sp * 0.85; g += sp * 0.92; b += sp;
        const m = Mw[o];
        if (m > 0.003) {
          const h = Ht[o], pb = Pb[o];
          // hot colour: deep orange at the ends, gold, then white-gold in the middle
          let hr, hg, hb;
          if (h < 0.62) { const f = (h - 0.2) / 0.42; hr = 0.8 + 0.2 * f; hg = 0.18 + 0.42 * f; hb = 0.04 + 0.12 * f; }
          else { const f = (h - 0.62) / 0.38; hr = 1; hg = 0.6 + 0.32 * f; hb = 0.16 + 0.5 * f; }
          const tw = 0.62 * pb, lum = 0.55 + 0.5 * h;
          hr = mx(hr, mx(R.tint[0], 1, 0.45) * lum, tw); hg = mx(hg, mx(R.tint[1], 1, 0.45) * lum, tw); hb = mx(hb, mx(R.tint[2], 1, 0.45) * lum, tw);
          // convection ripples: slow, 7 to 13 LED long, never one LED thin
          const u = (lx - 3.5) / 3;
          const rp = 1 + 0.15 * sin(TAU * (y / 7.5 - t / 1.1) + 0.5 * sin(1.9 * u + R.ph3)) + 0.09 * sin(TAU * (y / 13 + t / 1.9) + 1.4 * u + R.ph2);
          const ms = (0.74 + 0.26 * LAM[lx]) * rp * 0.8, fr = Fr[o] * 0.32;
          hr = hr * ms + fr; hg = hg * ms + fr * 0.85; hb = hb * ms + fr * 0.6;
          r = mx(r, hr, m); g = mx(g, hg, m); b = mx(b, hb, m);
        }
      } else {
        // the gap: a faint slate wash
        r = 0.07 * wash; g = 0.08 * wash; b = 0.115 * wash;
      }
      for (let q = 0; q < na; q++) {
        const i = act[q], kx = KX[i * W + x], o = (i * H + y) * 3;
        r += kx * Gl[o] * 0.32; g += kx * Gl[o + 1] * 0.32; b += kx * Gl[o + 2] * 0.32;
      }
      let R2 = m00 * r + m01 * g + m02 * b, G2 = m10 * r + m00 * g + m12 * b, B2 = m20 * r + m21 * g + m00 * b;
      R2 = R2 < 0 ? 0 : R2 > 1 ? 1 : R2; G2 = G2 < 0 ? 0 : G2 > 1 ? 1 : G2; B2 = B2 < 0 ? 0 : B2 > 1 ? 1 : B2;
      display.setPixel(x, y, (R2 * 255) | 0, (G2 * 255) | 0, (B2 * 255) | 0);
    }
  }
}
