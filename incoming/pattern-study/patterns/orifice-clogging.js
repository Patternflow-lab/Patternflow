// ===== Patternflow pattern =====
// Title:   Orifice Clogging
// Family:  clogging
// Idea:    Soft round grains pour down the tall panel onto a steel wall with one gap in its middle, and when the gap is only three or so grains wide they jam into an arch over it and the flow stops dead, until a shove from behind or a bounce breaks the arch and the grains burst through for a few seconds and jam again; the grains that carry the weight light up gold on the cool ones, so a jam reads as a bright dome over the gap and a burst as the dome falling in.
// Author:  patternflow-lab
// Date:    2026-12-02
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: silo discharge and the Beverloo law, the flow rate growing as (D - k d)^(3/2) with the gap D and the grain size d (Beverloo with Leniger and van de Velde, 1961); arches and intermittent clogging of a granular flow through an orifice (To, Lai and Pak, 2001; Zuriguel and colleagues, 2005); the faster-is-slower effect of a crowd at a bottleneck (Helbing, Farkas and Vicsek, 2000); soft discrete-element contacts with a sticking tangential spring (Cundall and Strack, 1979), all from memory; the gap range, the push law and the shakes are this pattern's own choices
// Round:   311
// ===============================
// @matrix 64x128
// @knobs Hue=0..1, Gap=0..6, Push=-1..1, Jostle=-1..1
//
// Knob 1: Hue. Turns the palette round the wheel, one full turn over the range, the cool grains and the gold of the load together. At 0 the grains run from cyan to violet and the load is amber. The palette also drifts on its own, a full turn in about 260 s, so the knob sets where the colour is, not where it stays.
// Knob 2: Gap. 0 to 6, opening at 2. The width of the opening in grain diameters, 2.55 at 0 (10 LED), 2.75 at the opening (11 LED), 3.1 at 3, 3.75 at 4, 4.7 at 5 and 6 at 6 (24 LED). The bars move with it over about half a second. At 0 the gap is jammed 68 percent of the time, at 2 42 percent, at 3 12 percent with 7 grains a second through, from 4 up hardly ever, and at 6 the grains pour at 17 a second.
// Knob 3: Push. -1 to 1, opening at 0. How hard the grains are driven down. A grain in the heap feels 20 LED/s^2 at -1, 105 at 0 and 190 at 1, and a grain falling free settles at 22 LED/s whatever the knob says, so the knob sets the pressure and not the speed. At -1 the heap sits loose with little gold and jams take 3 percent of the time. At 0.5 the gold chains are thick and jams run 14 s on average and take 50 percent of the time. The count through the gap hardly moves, 3.4 a second at -1 and 3.6 at 0.5, so the knob changes how they arrive, steadily at -1 and in bursts at 0.5.
// Knob 4: Jostle. -1 to 1, opening at 0.06. The random shaking of the grains and the shoves that break an arch: a random acceleration of 8 LED/s^2 at -1 and 74 at 1, and a shove every 33 s on average at -1 and every 8 s at 1. At -1 the arches hold 22 s on average, up to 56 s, and the pile sits still; at 1 they hold 9 s and the grains shimmer.
//
// The model. 160 grains, radii 1.75 to 2.3 LED, each a disc with a normal spring and damper, a tangential spring that sticks and then slips at 0.5 of the normal force, and a spin, so that grains roll. 10 substeps a frame, a grid for the neighbours, and a stiffness that grows with the push so a contact squeezes the same share of a grain at any load. The wall is two bars 4 LED thick across rows 68 to 71, rounded at the lip; the sides of the panel reflect.
// The drive is the crowd model's: a grain relaxes toward 22 LED/s downward over a time that gives the heap the pressure of the Push knob, and above the wall it is tipped up to half toward the gap, so the heap is a mound leaning on the arch from both sides. The pressure also wanders between 0.6 and 1.6 times the knob's and rises by up to 1.3 times its value over 28 s of a jam, the crowd pushing harder the longer it waits.
// A grain that falls off the bottom waits 1.5 s and then 8 s on average, less when many wait, and returns at a random x above the heap, so the grains stay 160. A jam is a gap no grain has crossed for 1.2 s. From 10 s into one the shoves come up to 13 times as often and, from 15 s, up to 5 times as hard. At the opening the gap is jammed 42 percent of the time, for 12 s on average, and the longest of ten minutes is 26 s.
// The picture. Each grain is a disc, light core and darker rim, at its own hue within 0.05 to 0.14 of a turn of the base. Where it carries the weight (its largest contact force over its weight at the pressure the knob sets, so a long jam brightens) it passes through pale to amber, and a soft link 2 LEDs wide joins touching grains that carry more than five weights, so the force chains show as bright branches over the dim heap. A faint haze lights the heap, a gold one the loaded grains; fast grains whiten and trail. The bars are dim steel with a brighter lip. Behind all of it a wash of 18 to 38 out of 255 turns once round the wheel every 71 s on a clock of its own, so a long jam still changes colour.

const W = 64, H = 128, NPX = W * H;
const { floor, ceil, min, max, abs, exp, log, sqrt, sin, cos, pow, PI } = Math;
const TAU = 2 * PI;
const cl = (v, a, b) => (v < a ? a : v > b ? b : v);
const sstep = (a, b, x) => {
  const t = cl((x - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};

const N = 160;
const RLO = 1.75, RHI = 2.3;    // grain radii, LED
const DMEAN = 4.05;             // mean diameter, LED
const CX = 32;                  // the gap's centre
const WY0 = 68, WY1 = 72;       // the wall's rows
const RC = 1.3;                 // the wall's corner radius
const SUB = 10;                 // substeps
const FRAME = 1 / 30;
// contacts: stiffness per unit of pressure and its bounds, tangential share, damping share, friction of grains and of the wall
const KSC = 70, KMIN = 2500, KMAX = 12000, KT = 0.5, ZETA = 0.5, MU = 0.5, MUW = 0.4, MC = 8;
const TAUX = 0.5;               // drag on the sideways speed, s
const VMAX = 85;                // the fastest a grain is let go, LED/s
const VT = 22;                  // the speed a free grain falls at, LED/s
const G0 = 20, G1 = 190;        // the push, as the acceleration a grain in the heap feels, LED/s^2
const CELL = 5, GW = 13, YOFF = 14, GH = ceil((H + 30) / CELL) + 1;   // contact grid
const PREWARM = 8;              // s run before the first frame
const BELT0 = 1.5, BELT = 8;    // wait before a fallen grain returns: least and mean extra, s
const BETA = 0.5;               // tip toward the gap above the wall
const HDRIFT = 0.0038;          // the palette's own drift, turns a second
const STRESS = 1.3;             // extra pressure of a long jam
const CAP0 = 10, PDMP = 1.2;    // when the shoves grow, s; how far pressure swallows a shake

function rnd(st) {
  let t = (st.rs = (st.rs + 0x6d2b79f5) >>> 0);
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}
function gauss(st) {
  const u = max(1e-6, rnd(st)), v = rnd(st);
  return cl(sqrt(-2 * log(u)) * cos(TAU * v), -3, 3);
}

let cr = 0, cg = 0, cb = 0;
function hsv(h, s, v) {
  h = (h - floor(h)) * 6;
  const i = floor(h) % 6, f = h - floor(h), p = v * (1 - s), q = v * (1 - f * s), t = v * (1 - (1 - f) * s);
  cr = i === 0 || i === 5 ? v : i === 1 ? q : i === 4 ? t : p;
  cg = i === 1 || i === 2 ? v : i === 0 ? t : i === 3 ? q : p;
  cb = i === 3 || i === 4 ? v : i === 2 ? t : i === 5 ? q : p;
}

// Gap 0..6 to 2.55 .. 6 grain diameters, the narrow end spread out
function gapOf(raw) { return 2.55 + 3.45 * pow(cl(raw, 0, 6) / 6, 2.6); }
function pushOf(raw) { return (cl(raw, -1, 1) + 1) * 0.5; }
function jostOf(raw) { return (cl(raw, -1, 1) + 1) * 0.5; }

export function setup(params) {
  const F = () => new Float64Array(N);
  const st = {
    init: false, time: 0, rs: (Math.random() * 4294967296) >>> 0,
    k: [0, 2, 0, 0.06],
    gap: 3, push: 0.5, jost: 0.5, vbar: 0, kn: 6000,
    x: F(), y: F(), vx: F(), vy: F(), r: F(), m: F(), ax: F(), ay: F(), nx: F(), ny: F(),
    wait: F(), al: F(), mf: F(), ld: F(), hid: F(), om: F(), on: new Uint8Array(N),
    cj: new Int32Array(N * MC).fill(-1), cs: new Int32Array(N * MC), cx: new Float64Array(N * MC), wx: new Float64Array(N * 2), ws: new Int32Array(N * 2), stamp: 2,
    head: new Int32Array(GW * GH), next: new Int32Array(N),
    pi: new Int32Array(1200), pj: new Int32Array(1200), pf: new Float32Array(1200), pn: 0,
    w: 0, tPass: 0, passes: 0,
    stress: 0, nwait: 0, wref: 100, hue: 0,
    lk: new Float32Array(N * N),
    B: new Float32Array(NPX * 3),
  };
  for (let i = 0; i < N; i++) {
    st.r[i] = RLO + (RHI - RLO) * rnd(st);
    st.m[i] = (st.r[i] / 1.95) * (st.r[i] / 1.95);
  }
  params.st = st;
}

function gOf(st) { return (G0 + (G1 - G0) * cl(st.push * exp(0.3 * st.w), 0, 1.15)) * (1 + STRESS * st.stress); }

function free(st, x, y, r) {
  for (let j = 0; j < N; j++) {
    if (!st.on[j]) continue;
    const dx = st.x[j] - x, dy = st.y[j] - y, rr = st.r[j] + r + 0.3;
    if (dx * dx + dy * dy < rr * rr) return false;
  }
  return true;
}

function place(st, i, top) {
  const r = st.r[i];
  for (let a = 0; a < 24; a++) {
    const x = r + (W - 2 * r) * rnd(st);
    const y = top ? 2 + (WY0 - 8) * rnd(st) : -r - 0.5 - 4 * rnd(st);
    if (!free(st, x, y, r)) continue;
    st.x[i] = x; st.y[i] = y; st.vx[i] = 0; st.vy[i] = top ? 0 : 0.5 * VT;
    st.nx[i] = st.ny[i] = 0; st.om[i] = 0;
    st.on[i] = 1;
    st.hid[i] = rnd(st) * 2 - 1;
    return true;
  }
  return false;
}

function substep(st, h) {
  const kn = st.kn;
  const { x, y, vx, vy, r, m, ax, ay, on, head, next } = st;
  head.fill(-1);
  for (let i = 0; i < N; i++) {
    ax[i] = 0; ay[i] = 0; st.al[i] = 0;
    if (!on[i]) continue;
    const gx = cl(floor(x[i] / CELL), 0, GW - 1), gy = cl(floor((y[i] + YOFF) / CELL), 0, GH - 1);
    const c = gy * GW + gx;
    next[i] = head[c]; head[c] = i;
  }
  const mf = st.mf;
  st.pn = 0;
  const om = st.om, cj = st.cj, cs = st.cs, cx = st.cx, stamp = st.stamp;
  const pairs = (i0, j0) => {
    const i = i0 < j0 ? i0 : j0, j = i0 < j0 ? j0 : i0;
    const dx = x[j] - x[i], dy = y[j] - y[i], rr = r[i] + r[j], d2 = dx * dx + dy * dy;
    if (d2 >= rr * rr) return;
    let d = sqrt(d2), nx, ny;
    if (d < 1e-5) { nx = 1; ny = 0; d = 1e-5; } else { nx = dx / d; ny = dy / d; }
    const del = min(rr - d, 0.9 * min(r[i], r[j]));
    const rvx = vx[j] - vx[i], rvy = vy[j] - vy[i];
    const vn = rvx * nx + rvy * ny;
    const me = (m[i] * m[j]) / (m[i] + m[j]);
    let fn = kn * del - 2 * ZETA * sqrt(kn * me) * vn;
    if (fn < 0) fn = 0;
    // the tangential spring, kept while the two touch
    const vt = -rvx * ny + rvy * nx - r[i] * om[i] - r[j] * om[j];
    let k = -1, base = i * MC;
    for (let q = 0; q < MC; q++) if (cj[base + q] === j) { k = base + q; break; }
    if (k >= 0 && cs[k] < stamp - 1) { cx[k] = 0; }
    if (k < 0) {
      for (let q = 0; q < MC; q++) if (cs[base + q] < stamp - 1) { k = base + q; break; }
      if (k >= 0) { cj[k] = j; cx[k] = 0; }
    }
    let ft = 0;
    if (k >= 0) {
      cs[k] = stamp;
      let xi = cx[k] + vt * h;
      const lim = MU * fn;
      let f = -KT * kn * xi;
      if (f > lim) { f = lim; xi = -lim / (KT * kn); } else if (f < -lim) { f = -lim; xi = lim / (KT * kn); }
      cx[k] = xi; ft = f;
    }
    const fx = fn * nx - ft * ny, fy = fn * ny + ft * nx;
    ax[j] += fx / m[j]; ay[j] += fy / m[j];
    ax[i] -= fx / m[i]; ay[i] -= fy / m[i];
    st.al[j] += (-r[j] * ft) / (0.5 * m[j] * r[j] * r[j]);
    st.al[i] += (-r[i] * ft) / (0.5 * m[i] * r[i] * r[i]);
    if (fn > mf[i]) mf[i] = fn;
    if (fn > mf[j]) mf[j] = fn;
    if (st.pn < 1200) { st.pi[st.pn] = i; st.pj[st.pn] = j; st.pf[st.pn] = fn; st.pn++; }
  };
  for (let gy = 0; gy < GH; gy++) {
    for (let gx = 0; gx < GW; gx++) {
      let i = head[gy * GW + gx];
      while (i >= 0) {
        let j = next[i];
        while (j >= 0) { pairs(i, j); j = next[j]; }
        if (gx + 1 < GW) { j = head[gy * GW + gx + 1]; while (j >= 0) { pairs(i, j); j = next[j]; } }
        if (gy + 1 < GH) {
          if (gx > 0) { j = head[(gy + 1) * GW + gx - 1]; while (j >= 0) { pairs(i, j); j = next[j]; } }
          j = head[(gy + 1) * GW + gx]; while (j >= 0) { pairs(i, j); j = next[j]; }
          if (gx + 1 < GW) { j = head[(gy + 1) * GW + gx + 1]; while (j >= 0) { pairs(i, j); j = next[j]; } }
        }
        i = next[i];
      }
    }
  }
  // walls and the drive
  const D = st.gap * DMEAN, xl = CX - D / 2, xr = CX + D / 2, bv = st.vbar;
  const v0 = VT, tau = VT / gOf(st);
  st.stamp++;
  for (let i = 0; i < N; i++) {
    if (!on[i]) continue;
    const ri = r[i], mi = m[i];
    // the two bars, as boxes with rounded corners
    if (y[i] > WY0 - ri - RC - 1 && y[i] < WY1 + ri + RC + 1) {
      for (let s = 0; s < 2; s++) {
        let px, py, bvx;
        if (s === 0) { px = min(x[i], xl - RC); bvx = -bv; } else { px = max(x[i], xr + RC); bvx = bv; }
        py = cl(y[i], WY0 + RC, WY1 - RC);
        let dx = x[i] - px, dy = y[i] - py, d2 = dx * dx + dy * dy;
        const rr = ri + RC;
        if (d2 >= rr * rr) continue;
        let d = sqrt(d2), nx, ny;
        if (d < 1e-5) { nx = 0; ny = -1; d = 0; } else { nx = dx / d; ny = dy / d; }
        const del = min(rr - d, 0.9 * ri);
        const rvx = vx[i] - bvx, rvy = vy[i];
        const vn = rvx * nx + rvy * ny;
        let fn = kn * del - 2 * ZETA * sqrt(kn * mi) * vn;
        if (fn < 0) fn = 0;
        const vt = -rvx * ny + rvy * nx - ri * om[i];
        const wk = i * 2 + s;
        if (st.ws[wk] < stamp - 1) st.wx[wk] = 0;
        st.ws[wk] = stamp;
        let xi = st.wx[wk] + vt * h;
        const lim = MUW * fn;
        let ft = -KT * kn * xi;
        if (ft > lim) { ft = lim; xi = -lim / (KT * kn); } else if (ft < -lim) { ft = -lim; xi = lim / (KT * kn); }
        st.wx[wk] = xi;
        ax[i] += (fn * nx - ft * ny) / mi; ay[i] += (fn * ny + ft * nx) / mi;
        st.al[i] += (-ri * ft) / (0.5 * mi * ri * ri);
        if (fn > mf[i]) mf[i] = fn;
      }
    }
    // the side walls
    if (x[i] < ri) {
      const del = ri - x[i];
      const fn = max(0, kn * del - 2 * ZETA * sqrt(kn * mi) * vx[i]);
      ax[i] += fn / mi;
      if (x[i] < 0.4 * ri) { x[i] = 0.4 * ri; if (vx[i] < 0) vx[i] = -vx[i] * 0.3; }
    } else if (x[i] > W - ri) {
      const del = x[i] - (W - ri);
      const fn = max(0, kn * del + 2 * ZETA * sqrt(kn * mi) * vx[i]);
      ax[i] -= fn / mi;
      if (x[i] > W - 0.4 * ri) { x[i] = W - 0.4 * ri; if (vx[i] > 0) vx[i] = -vx[i] * 0.3; }
    }
    // the drive: down, tipped toward the gap for the grains still above the wall, and the jostle
    const wt = BETA * (1 - sstep(WY0 - 8, WY0 + 1, y[i]));
    let ex = 0, ey = 1;
    if (wt > 0) {
      const gx = CX - x[i], gy = WY0 - 1 - y[i], gd = sqrt(gx * gx + gy * gy) + 1e-3;
      ex = wt * gx / gd; ey = 1 - wt + wt * gy / gd;
    }
    ay[i] += (v0 * ey - vy[i]) / tau + st.ny[i];
    ax[i] += (v0 * ex - vx[i]) / (ex === 0 ? TAUX : tau) + st.nx[i];
    vx[i] += ax[i] * h; vy[i] += ay[i] * h;
    om[i] += st.al[i] * h; om[i] *= 1 - 0.6 * h;
    if (om[i] > 40) om[i] = 40; else if (om[i] < -40) om[i] = -40;
    const sp = sqrt(vx[i] * vx[i] + vy[i] * vy[i]);
    if (sp > VMAX) { vx[i] *= VMAX / sp; vy[i] *= VMAX / sp; }
    const yo = y[i];
    x[i] += vx[i] * h; y[i] += vy[i] * h;
    if (yo < WY1 + 2.5 && y[i] >= WY1 + 2.5 && abs(x[i] - CX) < D / 2 + 3) {
      st.passes++;
      st.tPass = st.time;
    }
    if (y[i] > H + 5) { on[i] = 0; x[i] = -50; y[i] = -50; st.wait[i] = BELT0 - (BELT * log(max(1e-6, rnd(st)))) / (1 + st.nwait / 10); st.nwait++; }
    if (y[i] < -14) { y[i] = -14; if (vy[i] < 0) vy[i] = 0; }
  }
}

function frame(st, d) {
  // slow random walk of the push, and the grains' own jostle
  st.w += (-st.w * d) / 25 + sqrt((2 * d) / 25) * gauss(st) * 0.9;
  st.w = cl(st.w, -1.6, 1.6);
  const J = st.jost;
  // a crowd pressed hard swallows a shake
  const dmp = 1 / (1 + PDMP * cl(st.push * exp(0.3 * st.w), 0, 1.15));
  const sig = (8 + 66 * J * J) * (0.5 + 0.5 * dmp);
  const tn = 0.1, a = exp(-d / tn), b = sig * sqrt(1 - a * a);
  for (let i = 0; i < N; i++) {
    if (!st.on[i]) continue;
    st.nx[i] = st.nx[i] * a + b * gauss(st);
    st.ny[i] = st.ny[i] * a + b * gauss(st);
  }
  // the shoves, more often and harder the longer the gap stays blocked
  const age = max(0, st.time - st.tPass - 1.2);
  const lam = (0.03 + 0.09 * J) * (1 + 12 * sstep(CAP0, CAP0 + 12, age));
  if (rnd(st) < lam * d) {
    let A = (4 + 9 * J) * exp(0.9 * abs(gauss(st))) * dmp;
    A *= 1 + 4 * sstep(CAP0 + 5, CAP0 + 20, age);
    const D = st.gap * DMEAN, sg = 10 + D * 0.5;
    for (let i = 0; i < N; i++) {
      if (!st.on[i]) continue;
      const dx = st.x[i] - CX, dy = st.y[i] - (WY0 - 2);
      const f = exp(-(dx * dx + dy * dy) / (2 * sg * sg));
      const th = TAU * rnd(st);
      st.vx[i] += A * f * cos(th); st.vy[i] += A * f * sin(th);
    }
  }
  // the crowd pushes harder the longer it is held, and lets go when the gap opens
  const sT = cl(age / 28, 0, 1), sa = 1 - exp(-d / (sT > st.stress ? 12 : 0.6));
  st.stress += (sT - st.stress) * sa;
  st.hue += HDRIFT * d;
  st.kn = cl(KSC * gOf(st), KMIN, KMAX);
  const h = d / SUB;
  for (let s = 0; s < SUB; s++) {
    st.time += h;
    if (s === 0) st.mf.fill(0);
    substep(st, h);
  }
  // the strength of each touching pair, eased over a few frames
  {
    const lk = st.lk, ea = 1 - exp(-d / 0.12);
    for (let q = 0; q < N * N; q++) lk[q] *= 1 - ea;
    for (let q = 0; q < st.pn; q++) { const o = st.pi[q] * N + st.pj[q]; lk[o] += st.pf[q] * ea; }
  }
  // load, as weights, eased
  const e = 1 - exp(-d / 0.15), wref = 45 + 0.55 * gOf(st) / (1 + STRESS * st.stress);
  st.wref = wref;
  for (let i = 0; i < N; i++) {
    if (!st.on[i]) { st.ld[i] = 0; continue; }
    const wgt = st.m[i] * wref;
    const l = st.mf[i] / wgt;
    st.ld[i] += (l - st.ld[i]) * e;
  }
  // grains that fell out come back at the top
  for (let i = 0; i < N; i++) if (!st.on[i]) { st.wait[i] -= d; if (st.wait[i] <= 0 && place(st, i, false)) st.nwait--; }
}

export function update(dt, input, params) {
  if (!params.st) setup(params);
  const st = params.st, kv = (input && input.knobValues) || [0, 2, 0, 0.06];
  st.k = [cl(kv[0], 0, 1), cl(kv[1], 0, 6), cl(kv[2], -1, 1), cl(kv[3], -1, 1)];
  const d = cl(dt || 0, 0, 0.1);
  const gT = gapOf(st.k[1]), pT = pushOf(st.k[2]), jT = jostOf(st.k[3]);
  if (!st.init) {
    st.init = true;
    st.gap = gT; st.push = pT; st.jost = jT;
    for (let i = 0; i < N; i++) { st.on[i] = 0; if (!place(st, i, true)) { st.wait[i] = 0; st.nwait++; } }
    st.tPass = 0;
    for (let t = 0; t < PREWARM; t += FRAME) frame(st, FRAME);
  }
  const a = 1 - exp(-d / 0.45), a3 = 1 - exp(-d / 0.5);
  const g0 = st.gap;
  st.gap += (gT - st.gap) * a;
  st.vbar = d > 0 ? ((st.gap - g0) * DMEAN * 0.5) / d : 0;    // right bar moves +x when the gap widens
  st.push += (pT - st.push) * a3;
  st.jost += (jT - st.jost) * a3;
  if (d > 0) frame(st, d);
}

export function draw(display, params) {
  const st = params.st;
  if (!st) return;
  if (!st.init) update(0, { knobValues: st.k }, params);
  const B = st.B;
  const h0 = st.k[0] + 0.58 + st.hue;
  // a dim wash on its own 71 s clock, stronger toward the foot
  hsv(st.k[0] + st.time / 71 + 0.1, 0.8, 1);
  for (let y = 0; y < H; y++) {
    const a = 0.07 + 0.08 * sstep(30, 110, y);
    for (let x = 0; x < W; x++) { const o = (y * W + x) * 3; B[o] = cr * a; B[o + 1] = cg * a; B[o + 2] = cb * a; }
  }
  const D = st.gap * DMEAN, xl = CX - D / 2, xr = CX + D / 2;
  const spread = 0.095 + 0.045 * sin(TAU * st.time / 173 + 1.3);
  // the hot end of the load: gold against the cool grains
  hsv(h0 - 0.53, 0.8, 1); const hr = cr, hg = cg, hb = cb;
  hsv(h0 + 0.02, 0.22, 0.92); const pr = cr, pg = cg, pb = cb;
  const yc = (WY0 + WY1) / 2, hy = (WY1 - WY0) / 2;

  // a faint haze round every grain, and a gold one round the loaded ones, behind everything
  hsv(h0 + 0.03, 0.7, 1); const qr = cr, qg = cg, qb = cb;
  for (let i = 0; i < N; i++) {
    if (!st.on[i]) continue;
    const gl = sstep(3.5, 21, st.ld[i]);
    const R = 10, x0 = max(0, floor(st.x[i] - R)), x1 = min(W - 1, ceil(st.x[i] + R));
    const y0 = max(0, floor(st.y[i] - R)), y1 = min(H - 1, ceil(st.y[i] + R));
    for (let yy = y0; yy <= y1; yy++) {
      const ey = yy + 0.5 - st.y[i];
      for (let xx = x0; xx <= x1; xx++) {
        const ex = xx + 0.5 - st.x[i], d2 = ex * ex + ey * ey;
        if (d2 > 100) continue;
        const f0 = 0.12 * exp(-d2 / 16), f1 = 0.26 * gl * exp(-d2 / 12), o = (yy * W + xx) * 3;
        B[o] += qr * f0 + hr * f1; B[o + 1] += qg * f0 + hg * f1; B[o + 2] += qb * f0 + hb * f1;
      }
    }
  }

  // the wall
  for (let y = WY0 - 2; y <= WY1 + 1; y++) {
    for (let x = 0; x < W; x++) {
      const px = x + 0.5, py = y + 0.5;
      const left = px < CX;
      const cxm = left ? (xl - 20) / 2 : (xr + W + 20) / 2, hx = left ? (xl + 20) / 2 : (W + 20 - xr) / 2;
      const qx = abs(px - cxm) - hx + RC, qy = abs(py - yc) - hy + RC;
      const sd = sqrt(max(qx, 0) * max(qx, 0) + max(qy, 0) * max(qy, 0)) + min(max(qx, qy), 0) - RC;
      const cov = cl(0.5 - sd, 0, 1);
      if (cov <= 0) continue;
      const lip = exp(-abs(px - (left ? xl : xr)) / 3.5);
      const rim = 1 + 0.55 * cl(1 + sd / 1.4, 0, 1) + 0.9 * lip;
      const o = (y * W + x) * 3;
      B[o] = 0.21 * rim * cov; B[o + 1] = 0.26 * rim * cov; B[o + 2] = 0.35 * rim * cov;
    }
  }

  // the grains
  for (let i = 0; i < N; i++) {
    if (!st.on[i]) continue;
    const gl = sstep(3, 18, st.ld[i]);
    const sp = sqrt(st.vx[i] * st.vx[i] + st.vy[i] * st.vy[i]);
    const fl = sstep(6, 24, sp);
    // cool, pale, then gold with the load, mixed in RGB so it skips green
    hsv(h0 + spread * st.hid[i], 0.78, 0.76); const ar = cr, ag = cg, ab = cb;
    let rr, gg, bb;
    if (gl < 0.5) { const u = gl * 2; rr = ar + (pr - ar) * u; gg = ag + (pg - ag) * u; bb = ab + (pb - ab) * u; }
    else { const u = (gl - 0.5) * 2; rr = pr + (hr - pr) * u; gg = pg + (hg - pg) * u; bb = pb + (hb - pb) * u; }
    // fast grains whiten and brighten
    rr += (1 - rr) * 0.2 * fl; gg += (1 - gg) * 0.2 * fl; bb += (1 - bb) * 0.2 * fl;
    cr = rr; cg = gg; cb = bb;
    if (sp > 9) {
      const tl = 0.05;
      disc(B, st.x[i] - st.vx[i] * tl * 2, st.y[i] - st.vy[i] * tl * 2, st.r[i] - 0.5, cr, cg, cb, 0.22 * fl);
      disc(B, st.x[i] - st.vx[i] * tl, st.y[i] - st.vy[i] * tl, st.r[i] - 0.4, cr, cg, cb, 0.4 * fl);
    }
    disc(B, st.x[i], st.y[i], st.r[i] - 0.3, cr, cg, cb, 1);
  }

  // the chains: a soft bright link between touching grains that carry much
  for (let q = 0; q < st.pn; q++) {
    const i = st.pi[q], j = st.pj[q];
    const f = st.lk[i * N + j] / (st.wref * 0.5 * (st.m[i] + st.m[j]));
    const a = sstep(5, 26, f);
    if (a < 0.03) continue;
    line(B, st.x[i], st.y[i], st.x[j], st.y[j], hr, hg, hb, 0.55 * a);
  }

  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const o = (y * W + x) * 3;
      display.setPixel(x, y, tone(B[o]), tone(B[o + 1]), tone(B[o + 2]));
    }
  }
}

function tone(v) {
  v = v < 0.8 ? v : 0.8 + 0.2 * Math.tanh((v - 0.8) / 0.2);
  return (cl(v, 0, 1) * 255 + 0.5) | 0;
}

// a disc, round at one LED a pixel: a light core and a darker rim, a highlight up and to the left
function disc(B, cx, cy, R, r, g, b, al) {
  const x0 = max(0, floor(cx - R - 1)), x1 = min(W - 1, ceil(cx + R + 1));
  const y0 = max(0, floor(cy - R - 1)), y1 = min(H - 1, ceil(cy + R + 1));
  for (let yy = y0; yy <= y1; yy++) {
    const ey = yy + 0.5 - cy;
    for (let xx = x0; xx <= x1; xx++) {
      const ex = xx + 0.5 - cx, d = sqrt(ex * ex + ey * ey);
      const cov = cl(R + 0.5 - d, 0, 1) * al;
      if (cov <= 0) continue;
      const u = min(1, d / R);
      const hx = ex + 0.3 * R, hy = ey + 0.3 * R;
      const hh = exp(-(hx * hx + hy * hy) / (0.3 * R * R));
      const s = 1 - 0.4 * u * u + 0.25 * hh;
      const o = (yy * W + xx) * 3;
      B[o] = B[o] * (1 - cov) + r * s * cov;
      B[o + 1] = B[o + 1] * (1 - cov) + g * s * cov;
      B[o + 2] = B[o + 2] * (1 - cov) + b * s * cov;
    }
  }
}

// a soft line two LEDs wide, added
function line(B, x0, y0, x1, y1, r, g, b, a) {
  const dx = x1 - x0, dy = y1 - y0, len2 = dx * dx + dy * dy;
  if (len2 < 1e-6) return;
  const xa = max(0, floor(min(x0, x1) - 2)), xb = min(W - 1, ceil(max(x0, x1) + 2));
  const ya = max(0, floor(min(y0, y1) - 2)), yb = min(H - 1, ceil(max(y0, y1) + 2));
  for (let yy = ya; yy <= yb; yy++) {
    for (let xx = xa; xx <= xb; xx++) {
      const px = xx + 0.5 - x0, py = yy + 0.5 - y0;
      const t = cl((px * dx + py * dy) / len2, 0, 1);
      const ex = px - t * dx, ey = py - t * dy, d2 = ex * ex + ey * ey;
      if (d2 > 4) continue;
      const f = a * exp(-d2 / 1.1), o = (yy * W + xx) * 3;
      B[o] += r * f; B[o + 1] += g * f; B[o + 2] += b * f;
    }
  }
}
