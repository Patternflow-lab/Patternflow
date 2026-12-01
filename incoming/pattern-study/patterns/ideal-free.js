// ===== Patternflow pattern =====
// Title:   Ideal Free
// Family:  idealfree
// Idea:    About 150 golden foragers sit on six drifting patches whose discs swell and glow with a food rate that wanders, flares and sags, and each now and then samples another patch by delayed head counts and, if the share per head looks better there, flies over on a curving comet track, so the crowd settles to the same pay in every patch, streams from one disc to another when a rate changes, and overshoots when the news is late.
// Author:  patternflow-lab
// Date:    2026-12-01
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: Ideal free distribution (Stephen Fretwell and Henry Lucas, 1970); input matching (Parker, 1978)
// Round:   302
// ===============================
// @matrix 64x128
// @knobs Hue=0..1, Restlessness=0..4, Crowding=-1..1, Volatility=0..0.12
//
// Knob 1: Hue. Turns the patches, the foragers and the travellers round the wheel while the ground only sways between navy and violet; at 0 the patches are teal and blue, the foragers lime and gold and the travellers a warm white. The foragers shade from lime towards gold in the patches that pay best per head.
// Knob 2: Restlessness. 0 to 4, opening at 2. How often a forager tries another patch. At 0 each looks about once in a minute and a half, so the crowd sits almost still and follows a change only slowly; at 4 each looks every few seconds and there are always some in the air on the curving tracks, with a faint trace of the busy lanes left between the discs.
// Knob 3: Crowding. -1 to 1, opening at 0. How hard the others cut your share, the interference exponent m of the pay r / n^m: 0.46 at -1, 1 at 0 and 2.2 at 1. Low, the crowd piles into the richest discs and leaves the poor ones nearly empty; at 0 the head count follows the rate and the discs fill evenly; high, everyone spreads out nearly equally and the small discs are packed while the big ones look sparse.
// Knob 4: Volatility. 0 to 0.12, opening at 0.06. How fast and how far the food rates change. At 0 they only swell and sag slowly and gently; at 0.12 they swing quickly and flares and crashes come every few seconds, a disc blazing up and swelling, the crowd rushing in a stream to it, then sliding away when it sags.

const W = 64, H = 128, NPX = W * H;
const { floor, min, max, abs, exp, log, sqrt, sin, cos, tanh, pow, PI } = Math;
const TAU = 2 * PI;
const cl = (v, a, b) => (v < a ? a : v > b ? b : v);
const sstep = (a, b, x) => {
  const t = cl((x - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};
const frac = (v) => v - floor(v);

const NP = 6;              // patches
const NF = 150;            // foragers, a constant
// Where each patch sits when it is not drifting, how rich it is on average, and its hue before the knob.
const AX = [21, 45, 19, 44, 22, 43];
const AY = [18, 35, 56, 76, 97, 113];
const BASE = [1.45, 0.8, 1.2, 0.68, 1.0, 1.3];
const PHUE = [0.53, 0.575, 0.495, 0.61, 0.55, 0.47];
// How fast the two slow sines of each patch's food rate turn, in Hz, and how far a patch wanders.
const F1 = [0.021, 0.0153, 0.0267, 0.0189, 0.0129, 0.0237];
const F2 = [0.0071, 0.0113, 0.0059, 0.0097, 0.0143, 0.0083];
const DRIFT = 5;
const TINFO = 3.0;         // seconds a head count takes to reach the foragers
const EPS = 0.1;           // a patch must look this much better before a forager goes
const TW = 32, TH = 64;    // the lane trace: cells of 2 x 2 LEDs
const TTRACE = 11;         // seconds the lanes take to fade
const NT = 6, TSTEP = 2.1; // tail points of a flying forager and the LEDs between them
const PRE = 40;            // seconds run before the first frame

const mulberry32 = (seed) => {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
};
const gauss = (r) => (r() + r() + r() - 1.5) * 2;

// ---- colour ---------------------------------------------------------------
function hsv(h, s, v, out, o) {
  h = (h - floor(h)) * 6;
  const i = floor(h) % 6, f = h - floor(h), p = v * (1 - s), q = v * (1 - f * s), t = v * (1 - (1 - f) * s);
  out[o] = (i === 0 || i === 5 ? v : i === 1 ? q : i === 4 ? t : p) * 255;
  out[o + 1] = (i === 1 || i === 2 ? v : i === 0 ? t : i === 3 ? q : p) * 255;
  out[o + 2] = (i === 3 || i === 4 ? v : i === 2 ? t : i === 5 ? q : p) * 255;
}
// A dim colour on the red-orange-yellow stretch of the wheel reads brown, so it is paled there; the return is how much more of it to lay.
function pale(h, s, out, o) {
  const c = frac(h), b = c > 0.9 ? sstep(0.9, 0.97, c) : 1 - sstep(0.12, 0.2, c);
  hsv(h, s * (1 - 0.5 * b), 1, out, o);
  return 1 + 0.7 * b;
}

// ---- state ----------------------------------------------------------------
export function setup(params) {
  const seed = (Math.random() * 4294967296) >>> 0;
  const r = mulberry32(seed), ph = () => r() * TAU;
  const f32 = (n) => new Float32Array(n);
  const st = {
    r, t: 0, init: false, hue: -9,
    k: [0, 2, 0, 0.06], ks: [0, 0.5, 0, 0.5],
    // patches
    cx: f32(NP), cy: f32(NP), lr: f32(NP), rate: f32(NP), rad: f32(NP), cloud: f32(NP), lvl: f32(NP),
    n: f32(NP), nobs: f32(NP), gp: f32(NP), ou: f32(NP), bt: f32(NP), bu: f32(NP), btau: f32(NP).fill(9),
    p1: Float32Array.from({ length: NP }, ph), p2: Float32Array.from({ length: NP }, ph), pd: Float32Array.from({ length: NP * 4 }, ph),
    gHere: f32(NP), gThere: f32(NP), wgt: f32(NP * NP), cnt: new Int16Array(NP), beg: new Int16Array(NP + 1), idx: new Int16Array(NF), fill: new Int16Array(NP),
    // foragers
    pat: new Int16Array(NF), fly: new Uint8Array(NF), ox: f32(NF), oy: f32(NF), vx: f32(NF), vy: f32(NF),
    px: f32(NF), py: f32(NF), rho: f32(NF), om: f32(NF), wait: f32(NF), lm: f32(NF), hj: f32(NF),
    ax: f32(NF), ay: f32(NF), tx: f32(NF), ty: f32(NF), cu: f32(NF), u: f32(NF), dur: f32(NF), len: f32(NF),
    trace: f32(TW * TH), tr: f32(NPX),
    bgR: f32(NPX), bgG: f32(NPX), bgB: f32(NPX),
    R: f32(NPX), G: f32(NPX), B: f32(NPX),
    pc: f32(NP * 3), pb: f32(NP), fh: f32(NP), tint: f32(3),
  };
  for (let f = 0; f < NF; f++) {
    st.rho[f] = sqrt(0.05 + 0.95 * r());
    st.om[f] = (r() < 0.5 ? -1 : 1) * (0.1 + 0.34 * r());
    st.lm[f] = 0.55 + 0.9 * r();
    st.hj[f] = (r() - 0.5) * 0.03;
  }
  params.st = st;
}

// ---- the patches ----------------------------------------------------------
// The food rate of a patch is its base rate times a slow sine pair, a drifting random part and now and then a flare or a crash, in the log.
function patches(st, dt) {
  const t = st.t, r = st.r, vol = st.ks[3], m = exp(0.78 * st.ks[2]);
  const spd = 0.4 + 1.6 * vol, amp = 0.32 + 0.6 * vol, sg = 0.13 + 0.26 * vol, brate = 0.05 * vol;
  for (let i = 0; i < NP; i++) {
    const pd = st.pd, q = i * 4;
    st.cx[i] = AX[i] + DRIFT * (0.62 * sin(TAU * (0.0113 + 0.0031 * i) * t + pd[q]) + 0.38 * sin(TAU * (0.0271 + 0.0019 * i) * t + pd[q + 1]));
    st.cy[i] = AY[i] + DRIFT * (0.62 * sin(TAU * (0.0097 + 0.0037 * i) * t + pd[q + 2]) + 0.38 * sin(TAU * (0.0233 + 0.0023 * i) * t + pd[q + 3]));
    st.p1[i] += TAU * F1[i] * spd * dt;
    st.p2[i] += TAU * F2[i] * spd * dt;
    const a = exp((-dt * spd) / 18);
    st.ou[i] = st.ou[i] * a + sg * sqrt(1 - a * a) * gauss(r);
    if (r() < brate * dt) {
      st.bt[i] = r() < 0.62 ? 0.8 + 0.6 * r() : -(0.7 + 0.5 * r());
      st.btau[i] = 8 + 6 * r();
    }
    st.bu[i] += (st.bt[i] - st.bu[i]) * (1 - exp(-dt / 0.8));
    st.bt[i] *= exp(-dt / st.btau[i]);
    st.lr[i] = cl(log(BASE[i]) + amp * (0.5 * sin(st.p1[i]) + 0.32 * sin(st.p2[i])) + st.ou[i] + st.bu[i], -1.5, 1.6);
    const rate = (st.rate[i] = exp(st.lr[i]));
    st.lvl[i] = cl((st.lr[i] + 1.2) / 2.4, 0, 1);
    const R = cl(7 * sqrt(rate), 4.3, 12.5);
    st.rad[i] += (R - st.rad[i]) * (1 - exp(-dt / 0.4));
    const nc = min(16, max(0.85 * st.rad[i], sqrt((st.n[i] * 9) / PI)));
    st.cloud[i] += (nc - st.cloud[i]) * (1 - exp(-dt / 1.2));
  }
  // what a forager can see: head counts a few seconds old, and how far each other patch is
  for (let i = 0; i < NP; i++) {
    st.nobs[i] += (st.n[i] - st.nobs[i]) * (1 - exp(-dt / TINFO));
    st.gHere[i] = st.rate[i] / pow(max(st.nobs[i], 1), m);
    st.gThere[i] = st.rate[i] / pow(st.nobs[i] + 1, m);
    const g = st.rate[i] / pow(max(st.n[i], 1), m);
    st.gp[i] += (g - st.gp[i]) * (1 - exp(-dt / 2));
    for (let j = 0; j < NP; j++) {
      const dx = st.cx[i] - st.cx[j], dy = st.cy[i] - st.cy[j], d2 = (dx * dx + dy * dy) / 2025;
      st.wgt[i * NP + j] = i === j ? 0 : 1 / (1 + d2);
    }
  }
}

// ---- the foragers ---------------------------------------------------------
function flightPoint(st, f, s, out) {
  const j = st.pat[f], bx = st.cx[j] + st.tx[f], by = st.cy[j] + st.ty[f], ax = st.ax[f], ay = st.ay[f];
  const dx = bx - ax, dy = by - ay, cx = (ax + bx) / 2 - dy * st.cu[f], cy = (ay + by) / 2 + dx * st.cu[f];
  const a = (1 - s) * (1 - s), b = 2 * (1 - s) * s, c = s * s;
  out[0] = a * ax + b * cx + c * bx;
  out[1] = a * ay + b * cy + c * by;
}
const ease = (u) => 0.55 * u + 0.45 * u * u * (3 - 2 * u);

function foragers(st, dt) {
  const r = st.r, m = exp(0.78 * st.ks[2]), lam = 0.012 + 0.42 * pow(st.ks[1], 1.4);
  const { pat, fly, ox, oy, vx, vy, px, py, cnt, beg, idx } = st;
  // who is in which patch
  cnt.fill(0);
  for (let f = 0; f < NF; f++) if (!fly[f]) cnt[pat[f]]++;
  for (let i = 0; i < NP; i++) {
    beg[i + 1] = beg[i] + cnt[i];
    st.n[i] = cnt[i];
  }
  const fill = st.fill;
  fill.fill(0);
  for (let f = 0; f < NF; f++) if (!fly[f]) idx[beg[pat[f]] + fill[pat[f]]++] = f;
  // residents: loop round the patch centre at their own radius and pace, and push each other apart
  const kd = exp(-1.6 * dt), sq = sqrt(dt);
  for (let i = 0; i < NP; i++) {
    const a = beg[i], b = beg[i + 1], cl2 = st.cloud[i];
    for (let p = a; p < b; p++) {
      const f = idx[p];
      let x = ox[f], y = oy[f], d = sqrt(x * x + y * y) + 1e-4;
      const nx = x / d, ny = y / d, tx = -ny, ty = nx;
      const pref = st.rho[f] * cl2;
      let acc = (pref - d) * 4.5 - (d > cl2 * 1.1 ? (d - cl2 * 1.1) * 8 : 0);
      const vt = vx[f] * tx + vy[f] * ty, tt = (st.om[f] * max(d, 2.5) - vt) / 0.7;
      let ax = nx * acc + tx * tt, ay = ny * acc + ty * tt;
      for (let q = a; q < b; q++) {
        if (q === p) continue;
        const g = idx[q], ex = x - ox[g], ey = y - oy[g], e2 = ex * ex + ey * ey;
        if (e2 < 10.9 && e2 > 1e-6) {
          const e = sqrt(e2), k = (3.3 - e) * 24 / e;
          ax += ex * k;
          ay += ey * k;
        }
      }
      vx[f] = (vx[f] + ax * dt + gauss(r) * 6 * sq) * kd;
      vy[f] = (vy[f] + ay * dt + gauss(r) * 6 * sq) * kd;
    }
    for (let p = a; p < b; p++) {
      const f = idx[p];
      ox[f] += vx[f] * dt;
      oy[f] += vy[f] * dt;
      px[f] = st.cx[i] + ox[f];
      py[f] = st.cy[i] + oy[f];
    }
  }
  // each forager now and then looks at one other patch and goes if its share there, counted with the heads it can see, is better
  for (let f = 0; f < NF; f++) {
    if (fly[f]) continue;
    st.wait[f] -= dt;
    if (st.wait[f] > 0) continue;
    const i = pat[f];
    st.wait[f] = -log(1 - r()) / (lam * st.lm[f]) + 0.4;
    let tot = 0;
    for (let j = 0; j < NP; j++) tot += st.wgt[i * NP + j];
    let pick = r() * tot, j = 0;
    for (; j < NP - 1; j++) {
      pick -= st.wgt[i * NP + j];
      if (pick <= 0) break;
    }
    if (j === i) continue;
    if (st.gThere[j] * exp(0.1 * gauss(r)) <= st.gHere[i] * exp(0.1 * gauss(r)) * (1 + EPS)) continue;
    // set off on a curve to a spot inside the other disc; every track bows to the same hand, so the two ways between a pair part
    const x0 = px[f], y0 = py[f], a0 = r() * TAU, rr = st.cloud[j] * sqrt(r()) * 0.9;
    st.ax[f] = x0;
    st.ay[f] = y0;
    st.tx[f] = cos(a0) * rr;
    st.ty[f] = sin(a0) * rr;
    st.cu[f] = 0.14 + 0.17 * r();
    const dx = st.cx[j] + st.tx[f] - x0, dy = st.cy[j] + st.ty[f] - y0, len = sqrt(dx * dx + dy * dy);
    st.len[f] = len * 1.12;
    st.dur[f] = cl(st.len[f] / (21 + 9 * r()), 1.2, 6);
    st.u[f] = 0;
    pat[f] = j;
    fly[f] = 1;
  }
  // flyers
  const tr = st.trace, tk = dt * 3, pt = [0, 0];
  const dec = exp(-dt / TTRACE);
  for (let c = 0; c < TW * TH; c++) tr[c] *= dec;
  for (let f = 0; f < NF; f++) {
    if (!fly[f]) continue;
    st.u[f] += dt / st.dur[f];
    const j = pat[f];
    if (st.u[f] >= 1) {
      fly[f] = 0;
      ox[f] = px[f] - st.cx[j];
      oy[f] = py[f] - st.cy[j];
      const a = r() * TAU;
      vx[f] = cos(a) * 1.5;
      vy[f] = sin(a) * 1.5;
      st.wait[f] = 2 - log(1 - r()) / (lam * st.lm[f]);
      continue;
    }
    flightPoint(st, f, ease(st.u[f]), pt);
    px[f] = pt[0];
    py[f] = pt[1];
    // the lane trace, bilinear into cells of 2 LEDs
    const gx = pt[0] / 2 - 0.5, gy = pt[1] / 2 - 0.5, i0 = floor(gx), j0 = floor(gy), fx = gx - i0, fy = gy - j0;
    for (let b = 0; b < 2; b++)
      for (let a = 0; a < 2; a++) {
        const ci = i0 + a, cj = j0 + b;
        if (ci >= 0 && ci < TW && cj >= 0 && cj < TH) tr[cj * TW + ci] += tk * (a ? fx : 1 - fx) * (b ? fy : 1 - fy);
      }
  }
}

function sim(st, dt) {
  st.t += dt;
  patches(st, dt);
  foragers(st, dt);
}

export function update(dt, input, params) {
  if (!params.st) setup(params);
  const st = params.st, kv = (input && input.knobValues) || [0, 2, 0, 0.06];
  st.k = [cl(kv[0], 0, 1), cl(kv[1], 0, 4), cl(kv[2], -1, 1), cl(kv[3], 0, 0.12)];
  const tgt = [st.k[0], st.k[1] / 4, st.k[2], st.k[3] / 0.12], d = cl(dt || 0, 0, 0.1);
  if (!st.init) {
    st.init = true;
    st.ks = tgt.slice();
    // Start with the crowd spread the way the rates ask, then run a while so that the first frame is already in motion.
    for (let i = 0; i < NP; i++) {
      st.lr[i] = log(BASE[i]);
      st.rate[i] = BASE[i];
      st.rad[i] = cl(7 * sqrt(BASE[i]), 4.3, 12.5);
      st.cloud[i] = st.rad[i];
      st.gp[i] = 1;
    }
    const m = exp(0.78 * st.ks[2]), w = [];
    let tot = 0;
    for (let i = 0; i < NP; i++) tot += w[i] = pow(BASE[i], 1 / m);
    const r = st.r;
    for (let f = 0; f < NF; f++) {
      let pick = r() * tot, i = 0;
      for (; i < NP - 1; i++) {
        pick -= w[i];
        if (pick <= 0) break;
      }
      const a = r() * TAU, rr = st.cloud[i] * sqrt(r());
      st.pat[f] = i;
      st.ox[f] = cos(a) * rr;
      st.oy[f] = sin(a) * rr;
      st.wait[f] = -log(1 - r()) * 4 + 0.5;
    }
    for (let i = 0; i < NP; i++) st.n[i] = st.nobs[i] = NF * w[i] / tot;
    for (let s = 0; s < PRE * 15; s++) sim(st, 1 / 15);
    st.trace.fill(0);
  }
  const a = 1 - exp(-d / 0.25);
  for (let i = 1; i < 4; i++) st.ks[i] += (tgt[i] - st.ks[i]) * a;
  st.ks[0] = tgt[0];
  if (d > 0) sim(st, d);
}

// ---- drawing --------------------------------------------------------------
function buildBg(st, h) {
  const c = [0, 0, 0];
  for (let y = 0, o = 0; y < H; y++) {
    hsv(0.64 + 0.09 * sin(TAU * h), 0.9, 0.1 + 0.035 * sin(PI * (y / H)), c, 0);
    for (let x = 0; x < W; x++, o++) {
      const v = 1 - 0.18 * abs(x - 31.5) / 31.5;
      st.bgR[o] = c[0] * v;
      st.bgG[o] = c[1] * v;
      st.bgB[o] = c[2] * v;
    }
  }
}

function over(R, G, B, o, r, g, b, a) {
  R[o] += (r - R[o]) * a;
  G[o] += (g - G[o]) * a;
  B[o] += (b - B[o]) * a;
}
function dot(st, cx, cy, sg, r, g, b, al) {
  const { R, G, B } = st, ext = 2.5 * sg, is = 1 / (2 * sg * sg);
  const x0 = max(0, floor(cx - ext)), x1 = min(W - 1, floor(cx + ext)), y0 = max(0, floor(cy - ext)), y1 = min(H - 1, floor(cy + ext));
  for (let y = y0; y <= y1; y++) {
    const dy = y + 0.5 - cy;
    for (let x = x0; x <= x1; x++) {
      const dx = x + 0.5 - cx, a = al * exp(-(dx * dx + dy * dy) * is);
      if (a > 0.01) over(R, G, B, y * W + x, r, g, b, a);
    }
  }
}

export function draw(display, params) {
  const st = params.st;
  if (!st) return;
  if (!st.init) update(0, { knobValues: st.k }, params);
  const h = st.k[0];
  if (abs(h - st.hue) > 1e-3) {
    st.hue = h;
    buildBg(st, h);
  }
  const { R, G, B, bgR, bgG, bgB, tr, trace, pc, pb, fh, tint } = st;
  for (let i = 0; i < NP; i++) pb[i] = pale(PHUE[i] + h, 0.8, pc, i * 3);
  const pbt = pale(0.5 + h, 0.5, tint, 0);

  // the lanes: the trace of where the travellers have lately gone, from its 2 LED cells up to the LEDs
  for (let y = 0, o = 0; y < H; y++) {
    const v = y / 2 - 0.5, j0 = floor(v), fy = v - j0, r0 = cl(j0, 0, TH - 1) * TW, r1 = cl(j0 + 1, 0, TH - 1) * TW;
    for (let x = 0; x < W; x++, o++) {
      const u = x / 2 - 0.5, i0 = floor(u), fx = u - i0, a0 = cl(i0, 0, TW - 1), a1 = cl(i0 + 1, 0, TW - 1);
      const q = (trace[r0 + a0] * (1 - fx) + trace[r0 + a1] * fx) * (1 - fy) + (trace[r1 + a0] * (1 - fx) + trace[r1 + a1] * fx) * fy;
      tr[o] = (0.34 * q) / (q + 1.2);
    }
  }
  for (let o = 0; o < NPX; o++) {
    const a = tr[o] * 0.6 * pbt;
    R[o] = bgR[o] + (tint[0] - bgR[o]) * a;
    G[o] = bgG[o] + (tint[1] - bgG[o]) * a;
    B[o] = bgB[o] + (tint[2] - bgB[o]) * a;
  }

  // the patches, a disc as large and as bright as its food rate, with a lighter core
  for (let i = 0; i < NP; i++) {
    const cx = st.cx[i], cy = st.cy[i], Rr = st.rad[i], lv = st.lvl[i], ext = 1.35 * Rr + 1.5, gain = pb[i];
    const r = pc[i * 3], g = pc[i * 3 + 1], b = pc[i * 3 + 2];
    const x0 = max(0, floor(cx - ext)), x1 = min(W - 1, floor(cx + ext)), y0 = max(0, floor(cy - ext)), y1 = min(H - 1, floor(cy + ext));
    const body = 0.14 + 0.2 * lv, core = 0.08 + 0.4 * pow(lv, 1.3), ic = 1 / (0.36 * Rr * Rr);
    for (let y = y0; y <= y1; y++) {
      const dy = y + 0.5 - cy;
      for (let x = x0; x <= x1; x++) {
        const dx = x + 0.5 - cx, d2 = dx * dx + dy * dy, d = sqrt(d2);
        let a = body * (1 - sstep(0.62 * Rr, 1.12 * Rr, d)) + core * exp(-d2 * ic);
        const rim = d - Rr;
        a += (0.12 + 0.16 * lv) * exp(-rim * rim / 1.4);
        a *= gain;
        if (a > 0.004) over(R, G, B, y * W + x, r, g, b, min(a, 0.92));
      }
    }
  }

  // the foragers: soft dots, lime where the pay per head is low and gold where it is high
  const gm = (() => {
    let s = 0, c = 0;
    for (let i = 0; i < NP; i++) {
      s += st.n[i] * st.gp[i];
      c += st.n[i];
    }
    return c > 0 ? s / c : 1;
  })();
  for (let i = 0; i < NP; i++) fh[i] = 0.5 + 0.5 * tanh(1.8 * log(max(st.gp[i], 1e-3) / max(gm, 1e-3)));
  const c3 = [0, 0, 0];
  for (let f = 0; f < NF; f++) {
    if (st.fly[f]) continue;
    hsv(0.2 - 0.085 * fh[st.pat[f]] + st.hj[f] + h, 0.92, 1, c3, 0);
    dot(st, st.px[f], st.py[f], 0.82, c3[0], c3[1], c3[2], 0.97);
  }

  // the travellers: a bright head and a short tail along the curve
  const pt = [0, 0], hd = [0, 0, 0], tl = [0, 0, 0];
  hsv(0.15 + h, 0.16, 1, hd, 0);
  hsv(0.13 + h, 0.62, 1, tl, 0);
  for (let f = 0; f < NF; f++) {
    if (!st.fly[f]) continue;
    const u = st.u[f], du = TSTEP / st.len[f];
    for (let k = NT; k >= 1; k--) {
      flightPoint(st, f, ease(max(0, u - k * du)), pt);
      const w = 1 - k / (NT + 1);
      dot(st, pt[0], pt[1], 0.75 + 0.25 * w, tl[0], tl[1], tl[2], 0.8 * w * w);
    }
    flightPoint(st, f, ease(u), pt);
    dot(st, pt[0], pt[1], 1.0, hd[0], hd[1], hd[2], 1);
  }

  for (let o = 0, y = 0; y < H; y++)
    for (let x = 0; x < W; x++, o++) display.setPixel(x, y, floor(min(255, R[o])), floor(min(255, G[o])), floor(min(255, B[o])));
}
