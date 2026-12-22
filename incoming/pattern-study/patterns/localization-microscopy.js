// ===== Patternflow pattern =====
// Title:   Localization Microscopy
// Family:  localizationmicroscopy
// Idea:    A hexagonal lattice of ring-shaped clusters of blinking emitters shows only as soft blue blobs and a blurred haze in the camera frame, while the centre of each blob, found to a fraction of an LED, is plotted as a crisp warm dot that piles up with the others into a map of beaded rings, where two emitters lit at once merge into one blob and leave a false dot between them.
// Author:  patternflow-lab
// Date:    2026-12-01
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: original, pattern round 309; after single-molecule localization microscopy, STORM (Michael Rust, Mark Bates and Xiaowei Zhuang, 2006), PALM (Eric Betzig and colleagues, 2006) and FPALM (Samuel Hess and colleagues, 2006), and the precision with which the centre of a Gaussian spot can be found (Russell Thompson, Daniel Larson and Watt Webb, 2002)
// Round:   309
// ===============================
// @matrix 64x128
// @knobs Hue=0..1, Rate=0..4, Precision=-1..1, Scale=-1..1
//
// Knob 1: Hue. Turns the colours round the wheel together, the soft camera blobs and the crisp dots keeping about half a turn between them. At 0 the camera frame is blue and the localizations are gold.
// Knob 2: Rate. 0 to 4, opening at 2. How many emitters are lit at once, about 2 across the whole panel at 0, 7 at the opening and 45 at 4, on top of a slow swell of its own. Low, every blob stands alone and the rings build up clean, a dot at a time. High, blobs overlap, two of them are read as one and the dot lands between them, so false dots fill the gaps in the rings and the rings thicken into fat doughnuts.
// Knob 3: Precision. -1 to 1, opening at 0. How many photons each blink gives, which sets how far a found centre lies from the true one, 1.3 LEDs at -1, 0.4 at 0 and 0.11 at 1, and how big the dot is drawn. The camera blobs brighten a little with it. Coarse, the rings are fat bands of scatter, sharp they are thin necklaces of beads.
// Knob 4: Scale. -1 to 1, opening at 0. The size of the rings and the pitch of their lattice together, from rings 6 LEDs across at -1, below what the blur can show, through 10.5 at the opening to 17 at 1, wide enough for the blurred haze to show them as rings. Turning it clears the old dots, so the map rebuilds at the new size within a few seconds.

const W = 64, H = 128, NPX = W * H;
const { floor, ceil, min, max, abs, exp, log, sqrt, sin, cos, pow, PI } = Math;
const TAU = 2 * PI;
const cl = (v, a, b) => (v < a ? a : v > b ? b : v);
const sstep = (a, b, x) => {
  const t = cl((x - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};

const SIG = 3.5;          // sigma of the spot one emitter makes on the camera, in LEDs (FWHM 8)
const TC = 0.16;          // seconds one camera frame lasts
const PSTAY = 0.56;       // chance a lit emitter is still lit in the next frame
const TAUD = 24;          // seconds the localizations take to fade (e-folding; 40 to 60 s to nothing)
const TAUH = 80;          // seconds the blurred sum of the camera frames takes to fade
const LINK = 2 * SIG;     // two spots closer than this have no dip between them and are read as one
const SIGW = 1.2 * SIG;   // width of the window the spot finder takes its centroid in
const LAG = 0.1;          // seconds from a camera frame to its dots
const SD0 = 0.56;         // least sigma of a drawn dot, so about 2 LEDs across at half height
const PRERUN = 20;        // seconds the first picture has been running
const GC = 2, GW = W / GC, GH = H / GC;   // the haze lives on 2 x 2 LED cells
const NB = 220;           // blobs that can be on screen
const NA = 420;           // lit emitters that can be tracked in one frame
const NP = 700;           // dots waiting to be drawn

// ---- random ---------------------------------------------------------------
function rnd(st) {
  let t = (st.rs = (st.rs + 0x6d2b79f5) >>> 0);
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}
const gs = (st) => sqrt(-2 * log(rnd(st) + 1e-12)) * cos(TAU * rnd(st));

// ---- colour ---------------------------------------------------------------
let cr = 0, cg = 0, cb = 0;
function hsv(h, s, v) {
  h = (h - floor(h)) * 6;
  const i = floor(h) % 6, f = h - floor(h), p = v * (1 - s), q = v * (1 - f * s), t = v * (1 - (1 - f) * s);
  cr = i === 0 || i === 5 ? v : i === 1 ? q : i === 4 ? t : p;
  cg = i === 1 || i === 2 ? v : i === 0 ? t : i === 3 ? q : p;
  cb = i === 3 || i === 4 ? v : i === 2 ? t : i === 5 ? q : p;
}
// the panel shows blue and red dimmer than green and yellow of the same value, so the dim ones are lifted a little
const lumGain = () => 1.2 - 0.45 * (0.3 * cr + 0.59 * cg + 0.11 * cb);

// ---- the lattice -------------------------------------------------------------
// ring sites of a hexagonal lattice, indexed (i, j); the lattice is laid out by the smallest pitch the Scale knob allows and
// the sites a larger pitch pushes off the panel are skipped
const sites = [];
for (let j = -10; j <= 10; j++) {
  const lo = ceil(-5.3 - 0.5 * j), hi = floor(5.3 - 0.5 * j);
  for (let i = lo; i <= hi; i++) sites.push([i + 0.5 * j, 0.8660254 * j]);
}
const NS = sites.length;

export function setup(params) {
  const st = {
    init: false, t: 0, ca: 0, rs: (Math.random() * 4294967296) >>> 0,
    k: [0, 2, 0, 0.06], kp: null, ref: 0,
    A: 7, sl: 0.35, sc: 0.53, pk: 0.42,
    // sites
    sRf: new Float64Array(NS), sN: new Int32Array(NS), sE: new Int32Array(NS), sSm: new Uint8Array(NS),
    sSpin: new Float64Array(NS), sOm: new Float64Array(NS), sPs: new Float64Array(NS), sAm: new Float64Array(NS),
    // emitters
    eAng: null, eRj: null, eW: null, eOn: null, eB: null, eBlob: null,
    // blobs
    bx: new Float32Array(NB), by: new Float32Array(NB), bb: new Float32Array(NB), bv: new Float32Array(NB), bt: new Float32Array(NB), bOn: new Uint8Array(NB),
    // lit emitters of one frame
    ax: new Float64Array(NA), ay: new Float64Array(NA), ab: new Float64Array(NA), ag: new Int32Array(NA),
    // dots waiting for their moment
    px: new Float32Array(NP), py: new Float32Array(NP), ps: new Float32Array(NP), pd: new Float64Array(NP), pn: 0,
    RB: new Float32Array(NPX), PB: new Float32Array(NPX), F: new Float32Array(NPX), HB: new Float32Array(GW * GH),
    nh: 10, wm: 1, rot: 0, rc: 1, rs2: 0, dx: 0, dy: 0,
  };
  let ne = 0;
  for (let s = 0; s < NS; s++) {
    const small = rnd(st) < 0.2;
    st.sSm[s] = small ? 1 : 0;
    st.sN[s] = small ? 6 : 9 + floor(rnd(st) * 5);
    st.sRf[s] = (small ? 0.55 : 0.9) * (1 + 0.12 * (rnd(st) - 0.5) * 2);
    st.sE[s] = ne; ne += st.sN[s];
    st.sSpin[s] = (rnd(st) - 0.5) * 0.024;
    st.sOm[s] = 0.06 + 0.08 * rnd(st); st.sPs[s] = TAU * rnd(st); st.sAm[s] = 0.025 + 0.025 * rnd(st);
  }
  st.eAng = new Float64Array(ne); st.eRj = new Float64Array(ne); st.eW = new Float64Array(ne);
  st.eOn = new Uint8Array(ne); st.eB = new Float64Array(ne); st.eBlob = new Int32Array(ne).fill(-1);
  let sw = 0;
  for (let s = 0; s < NS; s++) {
    const n = st.sN[s], ph = TAU * rnd(st);
    for (let q = 0; q < n; q++) {
      const e = st.sE[s] + q;
      st.eAng[e] = ph + TAU * (q + 0.3 * (rnd(st) - 0.5)) / n;
      st.eRj[e] = 1 + 0.035 * gs(st);
      st.eW[e] = exp(0.25 * gs(st));
      sw += st.eW[e];
    }
  }
  for (let e = 0; e < ne; e++) st.eW[e] /= sw / ne;
  params.st = st;
}

// ---- the world ---------------------------------------------------------------
const ls = [0, 0, 0];   // scratch: site centre and ring radius
// where a site sits at time t; sets ls[0..1], and ls[2] is the radius of its ring
function sitePos(st, s, P, R) {
  const u = sites[s][0] * P, v = sites[s][1] * P;
  ls[0] = 32 + st.dx + st.rc * u - st.rs2 * v;
  ls[1] = 64 + st.dy + st.rs2 * u + st.rc * v;
  ls[2] = R * st.sRf[s] * (1 + st.sAm[s] * sin(st.sOm[s] * st.t + st.sPs[s]));
}

const gxs = new Float64Array(24), gys = new Float64Array(24);
// the blob of one emitter, summed into the haze, at dose d
function hazeAdd(HB, x, y, d) {
  const R3 = 3 * SIG;
  const g0 = max(0, floor((x - R3) / GC)), g1 = min(GW - 1, ceil((x + R3) / GC));
  const h0 = max(0, floor((y - R3) / GC)), h1 = min(GH - 1, ceil((y + R3) / GC));
  if (g0 > g1 || h0 > h1) return;
  const inv = 0.5 / (SIG * SIG);
  for (let g = g0; g <= g1; g++) { const ex = (g + 0.5) * GC - x; gxs[g - g0] = exp(-ex * ex * inv); }
  for (let h = h0; h <= h1; h++) { const ey = (h + 0.5) * GC - y; gys[h - h0] = d * exp(-ey * ey * inv); }
  for (let h = h0; h <= h1; h++) {
    const a = gys[h - h0], row = h * GW;
    for (let g = g0; g <= g1; g++) HB[row + g] += a * gxs[g - g0];
  }
}

// a drawn dot of amplitude 1 at (x, y), into buffer B
function dot(B, x, y, amp, sd) {
  const rr = ceil(3.2 * sd) + 0.6;
  const x0 = max(0, ceil(x - rr)), x1 = min(W - 1, floor(x + rr - 1));
  const y0 = max(0, ceil(y - rr)), y1 = min(H - 1, floor(y + rr - 1));
  const inv = 0.5 / (sd * sd);
  for (let yy = y0; yy <= y1; yy++) {
    const ey = yy + 0.5 - y;
    for (let xx = x0; xx <= x1; xx++) {
      const ex = xx + 0.5 - x, r2 = ex * ex + ey * ey;
      if (r2 > 10.2 * sd * sd) continue;
      const o = yy * W + xx, kk = amp * exp(-r2 * inv);
      B[o] += kk * (1 - B[o]);
    }
  }
}

const par = new Int32Array(NA);
const find = (a) => { while (par[a] !== a) { par[a] = par[par[a]]; a = par[a]; } return a; };

// one camera frame: emitters blink on and off, the lit ones make blobs, and the spot finder reads the blobs
function tick(st, P, R) {
  const t = st.t, pOff = 1 - PSTAY;
  // the share of emitters lit at once that gives A lit in the whole panel
  const perE = 0.8660254 * P * P / 9.3;
  let f = cl(st.A * st.wm / 8192 * perE, 0, 0.8);
  const pOn = f * pOff / (1 - f);
  const lo = -3 * SIG, hiX = W + 3 * SIG, hiY = H + 3 * SIG;
  let na = 0;
  for (let s = 0; s < NS; s++) {
    sitePos(st, s, P, R);
    const cx = ls[0], cy = ls[1], rad = ls[2];
    const on = cx > lo - rad && cx < hiX + rad && cy > lo - rad && cy < hiY + rad;
    const n = st.sN[s], e0 = st.sE[s];
    for (let q = 0; q < n; q++) {
      const e = e0 + q;
      let lit = st.eOn[e] === 1;
      if (lit) {
        if (!on || rnd(st) >= PSTAY) {
          lit = false; st.eOn[e] = 0;
          const b = st.eBlob[e];
          if (b >= 0) { st.bt[b] = 0; st.eBlob[e] = -1; }
        }
      } else if (on && rnd(st) < pOn * st.eW[e]) {
        lit = true; st.eOn[e] = 1;
        st.eB[e] = cl(exp(0.3 * gs(st)), 0.6, 1.8);
        st.eAng[e] += 0.3 * gs(st);   // the emitters slide along the scaffold between blinks
      }
      if (!lit) continue;
      const ang = st.eAng[e] + st.sSpin[s] * t, rr = rad * st.eRj[e];
      const x = cx + rr * cos(ang), y = cy + rr * sin(ang);
      let b = st.eBlob[e];
      if (b < 0) {
        for (let k = 0; k < NB; k++) if (!st.bOn[k]) { b = k; break; }
        if (b >= 0) { st.bOn[b] = 1; st.bv[b] = 0; st.eBlob[e] = b; }
      }
      if (b >= 0) { st.bx[b] = x; st.by[b] = y; st.bb[b] = st.eB[e]; st.bt[b] = 1; }
      if (na < NA) { st.ax[na] = x; st.ay[na] = y; st.ab[na] = st.eB[e]; na++; }
    }
  }
  // the spot finder: spots with no dip between them are one spot, and its centre is the Gaussian-windowed centroid
  for (let a = 0; a < na; a++) par[a] = a;
  const L2 = LINK * LINK;
  for (let a = 0; a < na; a++)
    for (let c = a + 1; c < na; c++) {
      const dx = st.ax[a] - st.ax[c];
      if (dx > LINK || dx < -LINK) continue;
      const dy = st.ay[a] - st.ay[c];
      if (dx * dx + dy * dy < L2) { const ra = find(a), rc = find(c); if (ra !== rc) par[ra] = rc; }
    }
  const s2 = SIG * SIG, w2 = SIGW * SIGW, v2 = s2 + w2, wl = 2 * v2, reach2 = 9 * v2;
  for (let a = 0; a < na; a++) { st.ag[a] = find(a); }
  for (let a = 0; a < na; a++) {
    if (st.ag[a] !== a) continue;
    let sb = 0, sx = 0, sy = 0;
    for (let c = 0; c < na; c++) if (st.ag[c] === a) { sb += st.ab[c]; sx += st.ab[c] * st.ax[c]; sy += st.ab[c] * st.ay[c]; }
    const mx = sx / sb, my = sy / sb;
    let wt = sb, nx = sx, ny = sy;
    for (let c = 0; c < na; c++) {
      if (st.ag[c] === a) continue;
      const dx = st.ax[c] - mx, dy = st.ay[c] - my, d2 = dx * dx + dy * dy;
      if (d2 > reach2) continue;
      const w = st.ab[c] * exp(-d2 / wl);
      wt += w; nx += w * ((w2 * st.ax[c] + s2 * mx) / v2); ny += w * ((w2 * st.ay[c] + s2 * my) / v2);
    }
    const sg = st.sl / sqrt(sb);
    if (st.pn < NP) {
      st.px[st.pn] = nx / wt + sg * gs(st); st.py[st.pn] = ny / wt + sg * gs(st); st.ps[st.pn] = cl(SD0 + 0.3 * (sg - 0.15), SD0, 1.0); st.pd[st.pn] = t + LAG; st.pn++;
    }
  }
}

function stepWorld(st, d) {
  const k = st.k, kp = st.kp;
  // the knobs, eased a little so a turn is a glide
  const u = k[1] / 4, ge = 1 - exp(-d / 0.3);
  st.A += (2.2 * exp(3.02 * pow(u, 1.35)) - st.A) * ge;
  st.sl += (0.38 * exp(-1.2 * k[2]) - st.sl) * ge;
  const tsc = (k[3] + 1) / 2;
  st.sc += (tsc - st.sc) * (1 - exp(-d / 0.45));
  st.pk = 0.62 * exp(0.3 * k[2]);
  // a turn of the rate, precision or scale knob clears the old dots, which were made at the other setting
  if (kp) {
    const mv = abs(k[1] - kp[1]) / 4 + abs(k[2] - kp[2]) / 2 + abs(k[3] - kp[3]) / 2;
    st.ref = min(st.ref + 7 * mv, 1.3);
  }
  st.kp = [k[0], k[1], k[2], k[3]];
  st.ref *= exp(-d / 2.2);
  const boost = 1 + 9 * st.ref;

  st.t += d;
  const t = st.t;
  // the sample drifts a little as a whole and turns a very little, on periods that never come round together
  st.dx = 1.0 * sin(0.0255 * t + 0.9) + 0.8 * sin(0.0113 * t + 3.1);
  st.dy = 1.3 * sin(0.0211 * t + 2.2) + 0.9 * sin(0.0089 * t + 0.4);
  st.rot = 0.008 * sin(0.0317 * t + 1.7) + 0.006 * sin(0.0127 * t + 5.0);
  st.rc = cos(st.rot); st.rs2 = sin(st.rot);
  // the activation density swells and ebbs on its own, so flurries of blinks come through now and then
  st.wm = 1 + 0.22 * sin(0.0837 * t + 1.0) + 0.17 * sin(0.0317 * t + 4.1) + 0.1 * sin(0.2113 * t + 2.3);

  const Rr = 3 * pow(2.8667, st.sc), P = (3.6 - 0.4 * st.sc) * Rr;
  st.nh = max(st.A / TC * TAUH * TAU * SIG * SIG / 8192, 0.5);
  st.ca += d;
  while (st.ca >= TC) { st.ca -= TC; tick(st, P, Rr); }

  // blobs rise quickly and fall a little slower; the haze is their sum
  const up = 1 - exp(-d / 0.05), dn = 1 - exp(-d / 0.09), dose = d / TC;
  for (let b = 0; b < NB; b++) {
    if (!st.bOn[b]) continue;
    const tg = st.bt[b];
    st.bv[b] += (tg - st.bv[b]) * (tg > st.bv[b] ? up : dn);
    if (tg === 0 && st.bv[b] < 0.01) { st.bOn[b] = 0; continue; }
    hazeAdd(st.HB, st.bx[b], st.by[b], st.bv[b] * st.bb[b] * dose);
  }
  // the dots whose moment has come
  let w = 0;
  for (let i = 0; i < st.pn; i++) {
    if (st.pd[i] <= t) { dot(st.RB, st.px[i], st.py[i], 1, st.ps[i]); dot(st.PB, st.px[i], st.py[i], 1, st.ps[i]); }
    else { st.px[w] = st.px[i]; st.py[w] = st.py[i]; st.ps[w] = st.ps[i]; st.pd[w] = st.pd[i]; w++; }
  }
  st.pn = w;
  const dr = exp(-d * boost / TAUD), dp = exp(-d / 0.22), dh = exp(-d * (1 + 10 * st.ref) / TAUH);
  const RB = st.RB, PB = st.PB, HB = st.HB;
  for (let i = 0; i < NPX; i++) {
    const a = RB[i] * dr, b = PB[i] * dp;
    RB[i] = a < 1e-4 ? 0 : a; PB[i] = b < 1e-4 ? 0 : b;
  }
  for (let i = 0; i < GW * GH; i++) { const a = HB[i] * dh; HB[i] = a < 1e-4 ? 0 : a; }
}

export function update(dt, input, params) {
  if (!params.st) setup(params);
  const st = params.st, kv = (input && input.knobValues) || [0, 2, 0, 0.06];
  st.k = [cl(kv[0], 0, 1), cl(kv[1], 0, 4), cl(kv[2], -1, 1), cl(kv[3], -1, 1)];
  const d = cl(dt || 0, 0, 0.1);
  if (!st.init) {
    st.init = true;
    const k = st.k, u = k[1] / 4;
    st.A = 2.2 * exp(3.02 * pow(u, 1.35)); st.sl = 0.38 * exp(-1.2 * k[2]); st.sc = (k[3] + 1) / 2;
    st.kp = [k[0], k[1], k[2], k[3]];
    // the first picture has been running for a while: the dots are part way into their rings
    for (let f = 0; f < PRERUN * 30; f++) stepWorld(st, 1 / 30);
    st.ref = 0;
  }
  stepWorld(st, d);
}

// ---- drawing ------------------------------------------------------------------
const XI = new Int32Array(W * 2), XW = new Float32Array(W * 2), YI = new Int32Array(H * 2), YW = new Float32Array(H * 2);
function linTable(n, count, idx, wt) {
  for (let p = 0; p < n; p++) {
    const g = (p + 0.5) / GC - 0.5, i = floor(g), f = g - i;
    idx[p * 2] = cl(i, 0, count - 1); idx[p * 2 + 1] = cl(i + 1, 0, count - 1);
    wt[p * 2] = 1 - f; wt[p * 2 + 1] = f;
  }
}
linTable(W, GW, XI, XW);
linTable(H, GH, YI, YW);
const gcx = new Float64Array(24), gcy = new Float64Array(24);

export function draw(display, params) {
  const st = params.st;
  if (!st) return;
  if (!st.init) update(0, { knobValues: st.k }, params);
  const { F, RB, PB, HB } = st, k1 = st.k[0];

  // ---- the camera frame: the lit emitters as Gaussian spots
  F.fill(0);
  const inv = 0.5 / (SIG * SIG), R3 = 3 * SIG;
  for (let b = 0; b < NB; b++) {
    if (!st.bOn[b] || st.bv[b] < 0.015) continue;
    const x = st.bx[b], y = st.by[b], a = st.bv[b] * st.bb[b] * st.pk;
    const x0 = max(0, ceil(x - R3 - 0.5)), x1 = min(W - 1, floor(x + R3 - 0.5));
    const y0 = max(0, ceil(y - R3 - 0.5)), y1 = min(H - 1, floor(y + R3 - 0.5));
    if (x0 > x1 || y0 > y1) continue;
    for (let xx = x0; xx <= x1; xx++) { const ex = xx + 0.5 - x; gcx[xx - x0] = exp(-ex * ex * inv); }
    for (let yy = y0; yy <= y1; yy++) { const ey = yy + 0.5 - y; gcy[yy - y0] = a * exp(-ey * ey * inv); }
    for (let yy = y0; yy <= y1; yy++) {
      const ay = gcy[yy - y0], row = yy * W;
      for (let xx = x0; xx <= x1; xx++) F[row + xx] += ay * gcx[xx - x0];
    }
  }

  // ---- colours: the camera in blue, the found centres in gold, half a turn apart
  const hr = 0.585 + k1, hd = 0.125 + k1;
  hsv(hr, 0.86, 1);
  const bLoR = cr, bLoG = cg, bLoB = cb, bG = lumGain();
  hsv(hr - 0.02, 0.5, 1);
  const bHiR = cr, bHiG = cg, bHiB = cb;
  // the dots run through a hot ramp with age: coral when old, gold when fresh, near white at the moment they land
  hsv(hd - 0.15, 0.85, 1); let gn = lumGain();
  const d0R = cr * gn, d0G = cg * gn, d0B = cb * gn;
  hsv(hd - 0.01, 0.86, 1); gn = lumGain();
  const d1R = cr * gn, d1G = cg * gn, d1B = cb * gn;
  hsv(hd + 0.03, 0.68, 1); gn = lumGain();
  const d2R = cr * gn, d2G = cg * gn, d2B = cb * gn;
  hsv(hd + 0.04, 0.26, 1);
  const d3R = cr, d3G = cg, d3B = cb;
  const hz = 1 / st.nh;

  for (let y = 0; y < H; y++) {
    const yo = y * 2, ya = YI[yo] * GW, yb = YI[yo + 1] * GW, wa = YW[yo], wb = YW[yo + 1];
    for (let x = 0; x < W; x++) {
      const i = y * W + x, xo = x * 2;
      const hv = wa * (XW[xo] * HB[ya + XI[xo]] + XW[xo + 1] * HB[ya + XI[xo + 1]]) + wb * (XW[xo] * HB[yb + XI[xo]] + XW[xo + 1] * HB[yb + XI[xo + 1]]);
      // the blurred sum of everything that flashed, kept dim, plus the spots of this frame
      const hp = pow(min(max(hv * hz - 0.25, 0), 8), 0.65), hh = 0.17 * hp / (1 + 0.45 * hp), fv = F[i];
      let v = hh + fv / (1 + 0.6 * fv);
      v = min(v, 1);
      const s = sstep(0.2, 0.95, v);
      let r = (bLoR + (bHiR - bLoR) * s) * v * bG, g = (bLoG + (bHiG - bLoG) * s) * v * bG, b = (bLoB + (bHiB - bLoB) * s) * v * bG;
      const q = RB[i];
      if (q > 0.004) {
        const al = pow(q, 0.85) * sstep(0.035, 0.12, q), wh = min(PB[i] * 1.1, 1), keep = pow(1 - al, 1.25);
        const a1 = sstep(0.06, 0.5, q), a2 = sstep(0.55, 1, q);
        let dr = d0R + (d1R - d0R) * a1, dg = d0G + (d1G - d0G) * a1, db = d0B + (d1B - d0B) * a1;
        dr += (d2R - dr) * a2; dg += (d2G - dg) * a2; db += (d2B - db) * a2;
        dr += (d3R - dr) * wh; dg += (d3G - dg) * wh; db += (d3B - db) * wh;
        r = r * keep + dr * al; g = g * keep + dg * al; b = b * keep + db * al;
      }
      display.setPixel(x, y, Math.round(cl(r, 0, 1) * 255), Math.round(cl(g, 0, 1) * 255), Math.round(cl(b, 0, 1) * 255));
    }
  }
}
