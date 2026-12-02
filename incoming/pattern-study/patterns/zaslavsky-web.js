// ===== Patternflow pattern =====
// Title:   Zaslavsky Web
// Family:  hamiltonianweb
// Idea:    A window onto the plane of a kicked oscillator whose kick period is a rational share of its own, where a couple of thousand orbits of the area-preserving web map leave short glowing trails, so the chaotic ones run hot gold and crimson along a thin lace of channels that threads between islands in which the regular ones trace nested closed rosettes in cool blue, green and violet, while the kick strength, the resonance, the window's turn, drift and zoom all wander on periods that never meet and the lace breathes.
// Author:  patternflow-lab
// Date:    2026-12-02
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: the stochastic web of the kicked oscillator, from memory George Zaslavsky, Rashid Sagdeev and collaborators 1986 to 1991 (Chernikov, Sagdeev, Usikov and Zaslavsky, Nature 1987), the map u' = (u + K sin v) cos a + v sin a, v' = -(u + K sin v) sin a + v cos a with a = 2 pi / q, whose chaotic layer is a square lattice at q = 4, a hexagonal one at q = 6 and a quasicrystal at q = 5, 8 and 12
// Round:   314
// ===============================
// @matrix 64x128
// @knobs Hue=0..1, Kick=0.4..6, Fold=0..1, Zoom=0..1
//
// Knob 1: Hue. Turns the whole palette round the wheel, 0 to 1 once. At 0 the chaotic lace is gold and crimson and the islands blue, green and violet on a navy ground.
// Knob 2: Kick. 0.4 to 6, opening at 2. The kick strength K of the map, on a log scale, K 1.05 to 1.95 for the square lattice and less for the others. Low, the web is hair thin round big regular islands; high, the channels fatten and the islands shrink to small jewels.
// Knob 3: Fold. 0 to 1, opening at 0. The symmetry of the web, a = 2 pi / q: q is 4 (square lattice) at 0, 6 (hexagonal) at 0.25, 5 at 0.5, 8 at 0.75 and 12 at 1, and the knob snaps from one q to the next in a short stretch between them, the orbits of the old web fading out and the new one in at staggered moments.
// Knob 4: Zoom. 0 to 1, opening at 0.06. How much of the plane the panel shows, from a little under two web cells across at 0 to six at 1.

const W = 64, H = 128, NPIX = W * H;
const { floor, abs, exp, sqrt, sin, cos, log, atan2, PI, min, max } = Math;
const TAU = 2 * PI;
const SQ3 = sqrt(3);
const cl = (v, a, b) => (v < a ? a : v > b ? b : v);
const sstep = (a, b, x) => {
  const t = cl((x - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};
const frac = (x) => x - floor(x);

// ---- the orbits ------------------------------------------------------------------
const NCH = 1500;          // slots that hold a chaotic orbit, in the web
const NRG = 300;           // slots that hold a regular orbit, in an island
const N = NCH + NRG;
const STEP_CH = 3;         // map steps a frame
const STEP_RG = 7;
const QS = [4, 6, 5, 8, 12];
const TRAIL = 1.15;        // seconds a splat takes to fall to 1/e
const PROBE = 300;         // steps of the test that sorts an orbit chaotic or regular, the first 70 a quick cut
const MARGIN = 6;          // LEDs outside the panel where an orbit may be anchored

const U = new Float64Array(N), V = new Float64Array(N);          // where the orbit is
const AX = new Float64Array(N), AY = new Float64Array(N);        // the anchor: the picture shows the copy of the orbit nearest this point
const CX = new Float64Array(N), CY = new Float64Array(N);        // running centre of what has been drawn
const AGE = new Float64Array(N), LIFE = new Float64Array(N), STEPS = new Float64Array(N), WAIT = new Float64Array(N);
const QI = new Int8Array(N), ALIVE = new Uint8Array(N);
const RQ = new Float64Array(N), HA = new Float64Array(N), PH = new Float64Array(N), HO = new Float64Array(N), WT = new Float64Array(N), OM = new Float64Array(N);

const ROTC = QS.map((q) => Array.from({ length: q }, (_, k) => cos((TAU * k) / q)));
const ROTS = QS.map((q) => Array.from({ length: q }, (_, k) => sin((TAU * k) / q)));
const accR = new Float32Array(NPIX), accG = new Float32Array(NPIX), accB = new Float32Array(NPIX);
const hueF = new Float32Array(NPIX);      // slow hue offset per LED
const gainF = new Float32Array(NPIX);     // slow brightness factor per LED

// ---- colour ----------------------------------------------------------------------
const NL = 256;
const hotR = new Float32Array(NL), hotG = new Float32Array(NL), hotB = new Float32Array(NL);
const coolR = new Float32Array(NL), coolG = new Float32Array(NL), coolB = new Float32Array(NL);
let cr = 0, cg = 0, cb = 0;
function hsv(h, s, v) {
  h = (h - floor(h)) * 6;
  const i = floor(h) % 6, f = h - floor(h), p = v * (1 - s), q = v * (1 - f * s), t = v * (1 - (1 - f) * s);
  cr = i === 0 || i === 5 ? v : i === 1 ? q : i === 4 ? t : p;
  cg = i === 1 || i === 2 ? v : i === 0 ? t : i === 3 ? q : p;
  cb = i === 3 || i === 4 ? v : i === 2 ? t : i === 5 ? q : p;
}
// the hot palette is indexed by heat 0..1 (a young orbit is 1), the cool one by hue 0..1 round the wheel
function buildLuts(hue) {
  for (let i = 0; i < NL; i++) {
    const heat = i / (NL - 1);
    hsv(hue + 0.93 + 0.21 * heat, 0.94 - 0.5 * heat * heat * heat, 0.82 + 0.18 * heat);
    hotR[i] = cr; hotG[i] = cg; hotB[i] = cb;
    const h = i / NL;
    // blue and violet read darker than green and gold at the same value, so they get more of it
    hsv(hue + h, 0.78, 0.8 + 0.2 * (cos(TAU * (h - 0.62)) * 0.5 + 0.5));
    coolR[i] = cr; coolG[i] = cg; coolB[i] = cb;
  }
}

// ---- wandering ----------------------------------------------------------------------
// a sum of two sines whose periods in seconds share no ratio
function wob(t, p1, p2, f1, f2, a1) {
  return a1 * sin(TAU * (t / p1 + f1)) + (1 - a1) * sin(TAU * (t / p2 + f2));
}

export function setup(params) {
  params.st = null;
}

function clampKnobs(kv) {
  const n = (i, d) => (kv[i] === kv[i] && kv[i] !== undefined ? kv[i] : d);
  return [cl(n(0, 0), 0, 1), cl(n(1, 2), 0.4, 6), cl(n(2, 0), 0, 1), cl(n(3, 0.06), 0, 1)];
}

// ---- the window, recomputed every frame ---------------------------------------------
// the kick each q takes from the knob: K = KC * kb^KP, with kb the knob's own 0.8 to 2.7. Every web is a thin lace at the open knob, and
// the quasicrystals, whose chaos floods the plane much sooner, are held to a smaller range
const KC = [1.18, 0.98, 0.81, 0.77, 0.72];
const KP = [0.5, 0.5, 0.5, 0.5, 0.5];
const G = { cu: 0, cv: 0, cs: 1, sn: 0, s: 0.2, Kq: new Float64Array(5), ca: new Float64Array(5), sa: new Float64Array(5) };
function geometry(st) {
  const t = st.t, ks = st.ks;
  const cells = 2.0 * Math.pow(2, (ks[3] - 0.06) * 1.7);
  // the quasicrystals are a star about the origin, so they are shown a little closer
  const s = (cells * TAU * (1 - 0.26 * sstep(1.3, 1.7, st.fold * 4))) / W;
  const th = 0.45 * wob(t, 131, 57.3, 0.13, 0.71, 0.6);
  G.s = s * (1 + 0.06 * wob(t, 89.7, 43.1, 0.4, 0.2, 0.55));
  G.cs = cos(th);
  G.sn = sin(th);
  // the lattices may roam over the plane, the quasicrystals have their centre at the origin
  const roam = 1 - 0.8 * sstep(1.3, 1.7, st.fold * 4);
  G.cu = roam * (1.9 * wob(t, 71.3, 163.9, 0.3, 0.9, 0.5) + 0.8 * sin(TAU * (t / 37.1 + 0.55)));
  G.cv = roam * (2.3 * wob(t, 97.7, 53.9, 0.8, 0.05, 0.5) + 0.8 * sin(TAU * (t / 41.3 + 0.15)));
  // the knob's 0.4 to 6 is a log scale from 0.8 to 2.7, so the open 2 is 1.14, which is K 1.26 for the square lattice, a lace and not a sea
  const kb = 0.8 * Math.pow(3.4, (ks[1] - 0.4) / 5.6) * (1 + 0.13 * wob(t, 83.1, 47.9, 0.6, 0.35, 0.5));
  const dev = 0.005 * wob(t, 107.9, 61.7, 0.25, 0.45, 0.5);
  for (let i = 0; i < 5; i++) {
    // the lattices need the exact angle for their drawing to line up; the quasicrystals may drift off it
    const a = (TAU / QS[i]) * (1 + (i < 2 ? 0 : dev * (1 + 0.3 * i)));
    G.Kq[i] = KC[i] * Math.pow(kb, KP[i]);
    G.ca[i] = cos(a);
    G.sa[i] = sin(a);
  }
  ringFractions();
}

// for a circle round the origin, the share of it that falls on the panel: an orbit of a quasicrystal web turns about the origin
// and spends only that share of its steps in the picture, so it is drawn that much stronger
const RF = new Float32Array(64);
function ringFractions() {
  const gcs = G.cs, gsn = G.sn, s = G.s;
  // the 64 bins reach the radius of the circle round the panel's centre that holds the whole panel
  G.rk = sqrt(G.cu * G.cu + G.cv * G.cv) + 0.5 * s * sqrt(W * W + H * H) + 1.5;
  G.rdr = G.rk / 63;
  for (let b = 0; b < 64; b++) {
    const r = (b + 0.5) * G.rdr;
    let n = 0;
    for (let k = 0; k < 40; k++) {
      const ph = (TAU * k) / 40;
      const du = r * cos(ph) - G.cu, dv = r * sin(ph) - G.cv;
      const x = 31.5 + (du * gcs + dv * gsn) / s, y = 63.5 + (-du * gsn + dv * gcs) / s;
      if (x > -1 && x < W && y > -1 && y < H) n++;
    }
    RF[b] = max(n / 40, 0.1);
  }
}

// ---- the test: run an orbit and say if it is chaotic --------------------------------
// the tangent vector grows by e^pLog over the run. Regular orbits end under 7.5 at 300 steps, those of the web over 11, and the
// sticky rims between them are sorted at 9.5, so the panel has no gap where neither kind may start.
let pLog = 0;
function probe(u, v, K, ca, sa, chaotic) {
  let a = 1, b = 0, lg = 0;
  for (let n = 0; n < PROBE; n++) {
    const cv = cos(v);
    const w = u + K * sin(v);
    const na = ca * a + (K * cv * ca + sa) * b;
    const nb = -sa * a + (-K * cv * sa + ca) * b;
    u = w * ca + v * sa;
    v = -w * sa + v * ca;
    const m = sqrt(na * na + nb * nb);
    lg += log(m);
    a = na / m;
    b = nb / m;
    if (n === 69 && (chaotic ? lg < 3.5 : lg > 6)) {
      pLog = chaotic ? 0 : 99;
      return 70;
    }
  }
  pLog = lg;
  return PROBE;
}

// seed slot i with an orbit of its class; true when one was found
function seed(st, i, tries) {
  const chaotic = i < NCH;
  const qi = QI[i];
  const ca = G.ca[qi], sa = G.sa[qi], K = G.Kq[qi];
  let ok = false, u = 0, v = 0;
  for (let k = 0; k < tries; k++) {
    const x = -MARGIN + Math.random() * (W + 2 * MARGIN), y = -MARGIN + Math.random() * (H + 2 * MARGIN);
    const dx = (x - 31.5) * G.s, dy = (y - 63.5) * G.s;
    u = G.cu + dx * G.cs - dy * G.sn;
    v = G.cv + dx * G.sn + dy * G.cs;
    st.spent += probe(u, v, K, ca, sa, chaotic);
    if (chaotic ? pLog > 9.5 : pLog < 9.5) { ok = true; break; }
  }
  if (!ok) return false;
  if (!chaotic && qi < 2 && Math.random() < 0.4) {
    // regular seeds are spread over the plane by area, which leaves the core of an island bare. Find the island's centre
    // from the copies of the orbit nearest the seed and pull the seed in toward it by a random share.
    let a = u, b = v, mx = 0, my = 0;
    for (let n = 0; n < 60; n++) {
      const wv = a + K * sin(b);
      const na = wv * ca + b * sa;
      b = -wv * sa + b * ca;
      a = na;
      let du = a - u, dv = b - v;
      if (qi === 0) { du -= Math.round(du / TAU) * TAU; dv -= Math.round(dv / TAU) * TAU; }
      else { const c = Math.round(dv / TAU), m = Math.round((du - c * B6U) / B6); du -= m * B6 + c * B6U; dv -= c * TAU; }
      mx += du; my += dv;
    }
    const lam = 0.08 + 0.92 * Math.random();
    const nu = u + mx / 60 * (1 - lam), nv = v + my / 60 * (1 - lam);
    st.spent += probe(nu, nv, K, ca, sa, false);
    if (pLog < 7.5) { u = nu; v = nv; }
  }
  if (!chaotic && qi >= 2 && u * u + v * v < 49 && Math.random() < 0.45) {
    // the same for the star of a quasicrystal, whose island sits on the origin
    const lam = 0.08 + 0.92 * Math.random();
    st.spent += probe(u * lam, v * lam, K, ca, sa, false);
    if (pLog < 7.5) { u *= lam; v *= lam; }
  }
  U[i] = u; V[i] = v;
  AX[i] = u; AY[i] = v;
  CX[i] = u; CY[i] = v;
  AGE[i] = 0;
  STEPS[i] = 0;
  LIFE[i] = chaotic ? 9 + 34 * Math.random() : 16 + 50 * Math.random();
  HA[i] = 0.05 + 0.1 * Math.random();
  PH[i] = TAU * Math.random();
  // each ring has a hue of its own a little off its neighbours' and a brightness of its own, so nested rings stay apart
  HO[i] = (Math.random() - 0.5) * 0.22;
  WT[i] = chaotic ? 1 : 0.45 + 0.9 * Math.random();
  OM[i] = (Math.random() < 0.5 ? -1 : 1) * TAU / (6 + 12 * Math.random());
  ALIVE[i] = 1;
  return true;
}

// which q a slot should hold for the fold the knob has reached
function wantQ(st, i) {
  const f = cl(st.fold, 0, 1) * (QS.length - 1);
  const base = min(floor(f), QS.length - 2);
  return RQ[i] < sstep(0.43, 0.57, f - base) ? base + 1 : base;
}

function initState(params, kv) {
  const k = clampKnobs(kv);
  const st = { t: 0, k, ks: k.slice(), hue: -9, spent: 0, expo: 0, fold: k[2], acc: 0, turn: 0 };
  params.st = st;
  for (let i = 0; i < N; i++) {
    RQ[i] = Math.random();
    ALIVE[i] = 0;
    WAIT[i] = 0;
  }
  accR.fill(0); accG.fill(0); accB.fill(0);
  geometry(st);
  buildLuts(st.ks[0]);
  st.hue = st.ks[0];
  for (let i = 0; i < N; i++) {
    QI[i] = wantQ(st, i);
    if (st.spent < 1.5e6 && seed(st, i, 30)) AGE[i] = Math.random() * LIFE[i] * 0.8;
  }
  // two seconds of orbits unseen, so the first frame is already a picture
  for (let f = 0; f < 60; f++) frame(st, 1 / 30, 30000);
  return st;
}

// ---- splats --------------------------------------------------------------------------
function hfAt(x, y) {
  const xi = x < 0 ? 0 : x > W - 1 ? W - 1 : Math.round(x), yi = y < 0 ? 0 : y > H - 1 ? H - 1 : Math.round(y);
  return hueF[yi * W + xi];
}
// a soft blob: the point shared among its four LEDs
function splat(x, y, w, R, G2, B) {
  if (x < -0.5 || x >= W - 0.5 || y < -0.5 || y >= H - 0.5) return;
  const x0 = floor(x), y0 = floor(y), fx = x - x0, fy = y - y0;
  const o = y0 * W + x0;
  const xin0 = x0 >= 0, xin1 = x0 + 1 < W, yin0 = y0 >= 0, yin1 = y0 + 1 < H;
  if (xin0 && yin0) { const a = (1 - fx) * (1 - fy) * w; accR[o] += a * R; accG[o] += a * G2; accB[o] += a * B; }
  if (xin1 && yin0) { const a = fx * (1 - fy) * w; accR[o + 1] += a * R; accG[o + 1] += a * G2; accB[o + 1] += a * B; }
  if (xin0 && yin1) { const a = (1 - fx) * fy * w; accR[o + W] += a * R; accG[o + W] += a * G2; accB[o + W] += a * B; }
  if (xin1 && yin1) { const a = fx * fy * w; accR[o + W + 1] += a * R; accG[o + W + 1] += a * G2; accB[o + W + 1] += a * B; }
}
// a chaotic orbit: heat follows the slow hue field of the panel and the orbit's own count of steps, crimson to gold and back
function plotHot(x, y, w, hb) {
  if (x < -0.5 || x >= W - 0.5 || y < -0.5 || y >= H - 0.5) return;
  const heat = hb + 2.6 * hfAt(x, y);
  let li = (heat * (NL - 1)) | 0;
  li = li < 0 ? 0 : li > NL - 1 ? NL - 1 : li;
  splat(x, y, w, hotR[li], hotG[li], hotB[li]);
}
// a regular orbit: hue runs with the turning angle round its island and grows with the radius, so rings that touch are near in hue;
// each island takes a base hue from the slow field
function plotCool(x, y, w, ex, ey, i, hDrift, s, now) {
  if (x < -0.5 || x >= W - 0.5 || y < -0.5 || y >= H - 0.5) return;
  const ang = atan2(ey, ex);
  const rr = sqrt(ex * ex + ey * ey) / s;
  const hh = 0.5 + 2.2 * hfAt(x, y) + 0.03 * rr + HA[i] * cos(ang - PH[i]) + HO[i] + hDrift;
  const li = floor(frac(hh) * NL) & 255;
  // the same number of splats spread over a longer ring is dimmer, so a ring weighs as much as its radius; and a bright arc runs
  // round each ring, once in six to eighteen seconds, so a ring is never still
  const g = min(3, 0.5 + rr / 12) * (1 + 0.6 * cos(2 * ang - OM[i] * now + PH[i]));
  splat(x, y, w * g, coolR[li], coolG[li], coolB[li]);
}

// ---- one frame of orbits ---------------------------------------------------------------
const B6 = 4 * PI / SQ3, B6U = 2 * PI / SQ3;     // the hexagonal lattice of the q = 6 web: (B6, 0) and (B6U, 2 pi)
function frame(st, d, budget) {
  const dec = exp(-d / TRAIL);
  for (let p = 0; p < NPIX; p++) {
    accR[p] *= dec;
    accG[p] *= dec;
    accB[p] *= dec;
  }
  geometry(st);
  const s = G.s, gcs = G.cs, gsn = G.sn, gcu = G.cu, gcv = G.cv;
  const now = st.t;
  // an orbit of a quasicrystal web that has turned away to where no copy of it can reach the panel is of no use
  const rKill = G.rk * G.rk, rinv = 1 / G.rdr;
  // reseed the dead and the expired
  st.turn = (st.turn + 97) % N;
  const t0 = st.spent;
  for (let j = 0; j < N; j++) {
    const i = (j + st.turn) % N;
    if (ALIVE[i] && AGE[i] >= LIFE[i]) ALIVE[i] = 0;
    if (ALIVE[i]) continue;
    if (st.spent - t0 > budget || WAIT[i] > now) continue;
    QI[i] = wantQ(st, i);
    if (!seed(st, i, 14)) WAIT[i] = now + 0.25 + 0.5 * Math.random();
  }
  // advance every orbit and splat it
  const hDrift = 0.2 * wob(now, 113.3, 71.9, 0.2, 0.6, 0.5);
  for (let i = 0; i < N; i++) {
    if (!ALIVE[i]) continue;
    const chaotic = i < NCH;
    const qi = QI[i];
    const ca = G.ca[qi], sa = G.sa[qi], K = G.Kq[qi];
    let u = U[i], v = V[i];
    const ax = AX[i], ay = AY[i];
    // the anchor must stay on the panel, or the orbit is of no use there
    const axp = 31.5 + ((ax - gcu) * gcs + (ay - gcv) * gsn) / s, ayp = 63.5 + (-(ax - gcu) * gsn + (ay - gcv) * gcs) / s;
    if (qi < 2 && (axp < -MARGIN - 8 || axp > W + MARGIN + 8 || ayp < -MARGIN - 8 || ayp > H + MARGIN + 8)) { ALIVE[i] = 0; continue; }
    const ns = chaotic ? STEP_CH : STEP_RG;
    const env = sstep(0, 1.4, AGE[i]) * (1 - sstep(LIFE[i] - 1.6, LIFE[i], AGE[i]));
    const w = (chaotic ? 0.95 : 1.9 * WT[i]) * env;
    let steps = STEPS[i];
    let cx = CX[i], cy = CY[i];
    for (let n = 0; n < ns; n++) {
      const wv = u + K * sin(v);
      u = wv * ca + v * sa;
      v = -wv * sa + v * ca;
      steps++;
      let du, dv, wk = 1;
      if (qi === 0) {
        // the square lattice: the map commutes with shifts by 2 pi in u and in v, so draw the copy nearest the anchor
        du = u - ax; dv = v - ay;
        du -= Math.round(du / TAU) * TAU;
        dv -= Math.round(dv / TAU) * TAU;
      } else if (qi === 1) {
        du = u - ax; dv = v - ay;
        const c = Math.round(dv / TAU), a = Math.round((du - c * B6U) / B6);
        du -= a * B6 + c * B6U;
        dv -= c * TAU;
      } else {
        // a quasicrystal: no shift of the plane maps the web onto itself, so the orbit is drawn as it runs and only turns out of the picture
        const r2 = u * u + v * v;
        if (r2 > rKill) { ALIVE[i] = 0; break; }
        du = u - ax; dv = v - ay;
        wk = 1 / RF[min(63, (sqrt(r2) * rinv) | 0)];
      }
      const qx = ax + du, qy = ay + dv;
      const x = 31.5 + ((qx - gcu) * gcs + (qy - gcv) * gsn) / s;
      const y = 63.5 + (-(qx - gcu) * gsn + (qy - gcv) * gcs) / s;
      if (chaotic) {
        const hb = 0.55 + 0.2 * sin(steps * 0.0026 + PH[i]);
        plotHot(x, y, w, hb);
        if (qi >= 2) {
          // far from the star the web is a sea, and a sea looks the same turned by 2 pi / q: draw every turned copy, so the corners get as many splats as the middle
          const r = sqrt(u * u + v * v), cw = w * sstep(5, 8, r);
          if (cw > 0.001) {
            // turning about the origin of the plane is a turn about its LED in the picture
            const ox = 31.5 + (-gcu * gcs - gcv * gsn) / s, oy = 63.5 + (gcu * gsn - gcv * gcs) / s;
            const ex = x - ox, ey = y - oy;
            const rc = ROTC[qi], rs = ROTS[qi];
            for (let k = 1; k < rc.length; k++) plotHot(ox + ex * rc[k] - ey * rs[k], oy + ex * rs[k] + ey * rc[k], cw, hb);
          }
        }
      } else {
        cx += (qx - cx) * 0.02;
        cy += (qy - cy) * 0.02;
        plotCool(x, y, w * wk, qx - cx, qy - cy, i, hDrift, s, now);
      }
    }
    U[i] = u; V[i] = v; CX[i] = cx; CY[i] = cy; STEPS[i] = steps;
    AGE[i] += d;
  }
  st.t += d;
}

export function update(dt, input, params) {
  const kv = (input && input.knobValues) || [0, 2, 0, 0.06];
  const st = params.st || initState(params, kv);
  const d = cl(dt || 0, 0, 0.1);
  st.k = clampKnobs(kv);
  const a = 1 - exp(-d / 0.25);
  st.ks[0] = st.k[0];
  for (let i = 1; i < 4; i++) st.ks[i] += (st.k[i] - st.ks[i]) * a;
  st.fold += (st.k[2] - st.fold) * (1 - exp(-d / 0.12));
  // orbits whose q is no longer the one the fold asks for fade out at staggered moments and are seeded again
  st.acc += d;
  if (st.acc > 0.1) {
    st.acc = 0;
    for (let i = 0; i < N; i++) {
      if (ALIVE[i] && wantQ(st, i) !== QI[i] && LIFE[i] - AGE[i] > 3.6) LIFE[i] = AGE[i] + 1.6 + Math.random() * 2;
    }
  }
  if (abs(st.ks[0] - st.hue) > 0.002) {
    buildLuts(st.ks[0]);
    st.hue = st.ks[0];
  }
  frame(st, d, 40000);
  fields(st);
}

// hue and gain fields over the panel: sums of plane waves that drift in time. A wave sin(2 pi (kx x + ky y + t / P + p)) is the sum
// of a column term times a row term, so the 8192 LEDs cost a few multiplies each and no trigonometry.
const WAVES = [
  // kx, ky, period in seconds, phase
  [0.0143, 0.0089, 83.7, 0.6],
  [-0.0097, 0.0061, 131.3, 0.7],
  [0.0071, 0.0113, 67.1, 0.1],
  [-0.0123, -0.0052, 173.9, 0.45],
];
const wcS = new Float32Array(4 * W), wcC = new Float32Array(4 * W), wrS = new Float32Array(4 * H), wrC = new Float32Array(4 * H);
function fields(st) {
  const t = st.t;
  for (let j = 0; j < 4; j++) {
    const wv = WAVES[j];
    for (let x = 0; x < W; x++) {
      wcS[j * W + x] = sin(TAU * wv[0] * x);
      wcC[j * W + x] = cos(TAU * wv[0] * x);
    }
    for (let y = 0; y < H; y++) {
      const a = TAU * (wv[1] * y + t / wv[2] + wv[3]);
      wrS[j * H + y] = sin(a);
      wrC[j * H + y] = cos(a);
    }
  }
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const w1 = wcS[x] * wrC[y] + wcC[x] * wrS[y];
      const w2 = wcS[W + x] * wrC[H + y] + wcC[W + x] * wrS[H + y];
      const w3 = wcS[2 * W + x] * wrC[2 * H + y] + wcC[2 * W + x] * wrS[2 * H + y];
      const w4 = wcS[3 * W + x] * wrC[3 * H + y] + wcC[3 * W + x] * wrS[3 * H + y];
      hueF[y * W + x] = 0.1 * w1 + 0.08 * w2;
      gainF[y * W + x] = 0.84 + 0.16 * (0.55 * w3 + 0.45 * w4);
    }
  }
}

export function draw(display, params) {
  if (!params.st) update(0, { knobValues: [0, 2, 0, 0.06] }, params);
  const st = params.st;
  // exposure: the mean of the strongest channel over the panel, smoothed
  let sum = 0;
  for (let p = 0; p < NPIX; p++) sum += max(accR[p], accG[p], accB[p]);
  const mean = sum / NPIX;
  st.expo = st.expo === 0 ? mean : st.expo + (mean - st.expo) * 0.04;
  const inv = 1 / max(st.expo, 1e-3);
  const norm = 1 / log(1 + 2.2 * 6);
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const p = y * W + x;
      const r = accR[p], g = accG[p], b = accB[p];
      const m = max(r, g, b);
      let R = 3, G2 = 6, B = 20;
      if (m > 1e-4) {
        const sc = (min(1, log(1 + 2.2 * m * inv) * norm) * 176 * gainF[p]) / m;
        R += r * sc;
        G2 += g * sc;
        B += b * sc;
      }
      display.setPixel(x, y, min(255, R) | 0, min(255, G2) | 0, min(255, B) | 0);
    }
  }
}
