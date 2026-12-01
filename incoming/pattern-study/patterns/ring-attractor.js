// ===== Patternflow pattern =====
// Title:   Ring Attractor
// Family:  ringattractor
// Idea:    Three independent head-direction compasses, each a ring of 32 neurons drawn as bars that grow outward, hold an activity bump where it stands with no input, carry it round the ring when a wandering turning signal opens one of two shifter rings, and pull it towards an amber landmark that jumps, slides, goes dark or shows up twice, so the bump follows slowly, leaps, splits in pink and settles, or drifts in the dark.
// Author:  patternflow-lab
// Date:    2026-12-01
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: Ring attractor network of head-direction cells (Kechen Zhang, 1996; Skaggs, Knierim, Kudrimoti and McNaughton, 1995); the fly's central-complex ring (Seelig and Jayaraman, 2015)
// Round:   302
// ===============================
// @matrix 64x128
// @knobs Hue=0..1, Turning=0..3, Landmark=0.2..2, Sharpness=0..1
//
// Knob 1: Hue. Turns the palette round the wheel and leaves the ground indigo; at 0 the bump is teal going to cyan and lilac at its tip, the landmark amber and a split bump pink. Each compass also wanders a little either side of that over half a minute or so, from green-teal to violet, so the three are seldom the same colour.
// Knob 2: Turning. 0 to 3, opening at 2. How hard the wandering turning signal opens the shifter rings. At 0 the bumps stay where they are and only noise and the landmark move them; at 3 they spin round their rings in bursts, a turn in three or four seconds at the quickest, with pauses between, and the clockwise and counter-clockwise shifter rings flare by turns where the bump is.
// Knob 3: Landmark. 0.2 to 2, opening at the minimum. How hard the amber landmark pulls the bump. At 0.2 the bump leans towards it only a little and is carried off by the turning and the noise, so the compass loses its way, most of all when the landmark is dark; around 1 it follows a moved landmark in a few seconds along a thin bridge of light; at 2 it leaps to it and, when two landmarks show at once, splits into two bumps, the second in pink.
// Knob 4: Sharpness. 0 to 1, opening near the bottom (0.06). How much the neurons inhibit one another. At 0 the bump is a wide soft fan about a fifth of the ring across, seven or eight bars; at 1 it is a narrow tuft of four bars about an eighth of the ring across, and the noise makes it tremble and wander.

const W = 64, H = 128, NPX = W * H;
const { floor, ceil, min, max, abs, exp, sqrt, sin, cos, atan2, pow, round, tanh, PI } = Math;
const TAU = 2 * PI;
const cl = (v, a, b) => (v < a ? a : v > b ? b : v);
const sstep = (a, b, x) => {
  const t = cl((x - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};
const frac = (v) => v - floor(v);

const N = 32;                   // neurons in each ring
const NCL = 5;                  // clouds of light behind the compasses
const NS = 8;                   // coarse points of each outer ring's spontaneous activity
const KD = 8;                   // reach of the attractor's excitation, in neurons each way
const SUB = 1 / 60;             // one step of the network, in seconds
const PRE = 26;                 // seconds run before the first frame
const TAUR = 0.09, TAUS = 0.09; // membrane times of the attractor and the shifters
const TN = 0.25;                // memory of the noise
const DL = 3, WB = 2.0;         // the shifters feed the attractor three neurons ahead or behind, a third of a turn in all, this hard
const G0 = 0.15, GV = 1.0;      // resting gate of the shifters, and how far the turning signal opens one
const NC = 3;                   // compasses, zig-zagging down the panel
const CXS = [24, 40, 24], CYS = [22, 64, 106];
// Base radius and longest bar of the four rings: the attractor, the clockwise and counter-clockwise shifters, the landmark ring.
const RB = [5.0, 15.7, 18.8, 21.7], LL = [9.6, 2.2, 2.2, 2.1];
const RMAX = 25.6;
const CT = new Float64Array(N), ST = new Float64Array(N);
for (let i = 0; i < N; i++) {
  CT[i] = cos((TAU * i) / N);
  ST[i] = sin((TAU * i) / N);
}

// ---- colour ---------------------------------------------------------------
function hsv(h, s, v, out, o) {
  h = (h - floor(h)) * 6;
  const i = floor(h) % 6, f = h - floor(h), p = v * (1 - s), q = v * (1 - f * s), t = v * (1 - (1 - f) * s);
  out[o] = i === 0 || i === 5 ? v : i === 1 ? q : i === 4 ? t : p;
  out[o + 1] = i === 1 || i === 2 ? v : i === 0 ? t : i === 3 ? q : p;
  out[o + 2] = i === 3 || i === 4 ? v : i === 2 ? t : i === 5 ? q : p;
}
// A dim colour on the red-orange-yellow stretch of the wheel reads brown, so it is lifted and paled there.
function dim(h, s, v, out, o) {
  const c = frac(h), b = c > 0.9 ? sstep(0.9, 0.97, c) : 1 - sstep(0.14, 0.24, c);
  hsv(h, s * (1 - 0.45 * b * (1 - v)), min(1, v * (1 + 1.1 * b * (1 - v))), out, o);
}
const NL = 32, TMP = new Float32Array(6);
// Look-up tables over activity 0..1 for each kind of bar, rebuilt as the hues wander. Keys are [activity, hue, saturation, value, turn],
// where turn says how far the hue knob carries that key round the wheel, so the dim bars keep to indigo and teal whatever the knob says.
function lut(out, h, sway, keys, warm) {
  for (let k = 0; k < NL; k++) {
    const u = k / (NL - 1);
    let j = 0;
    while (j < keys.length - 2 && u > keys[j + 1][0]) j++;
    const a = keys[j], b = keys[j + 1], f = cl((u - a[0]) / (b[0] - a[0]), 0, 1);
    if (warm) {
      // between two keys the colours are mixed as light, so indigo going to amber does not pass through green
      dim(a[1] + sway + (h - sway) * a[4], a[2], a[3], TMP, 0);
      dim(b[1] + sway + (h - sway) * b[4], b[2], b[3], TMP, 3);
      for (let q = 0; q < 3; q++) out[k * 3 + q] = TMP[q] + (TMP[q + 3] - TMP[q]) * f;
    } else {
      const ta = a[4] + (b[4] - a[4]) * f;
      dim(a[1] + (b[1] - a[1]) * f + sway + (h - sway) * ta, a[2] + (b[2] - a[2]) * f, a[3] + (b[3] - a[3]) * f, out, k * 3);
    }
  }
}
const KEY_BUMP = [[0, 0.58, 0.9, 0.5, 0], [0.42, 0.5, 0.85, 0.9, 1], [1, 0.73, 0.4, 1.0, 1]];
const KEY_PINK = [[0, 0.88, 0.85, 0.5, 0], [0.42, 0.92, 0.7, 0.9, 1], [1, 0.96, 0.32, 1.0, 1]];
const KEY_CW = [[0, 0.66, 0.8, 0.3, 0], [1, 0.7, 0.5, 0.85, 1]];
const KEY_CCW = [[0, 0.52, 0.85, 0.3, 0], [1, 0.46, 0.5, 0.85, 1]];
const KEY_LM = [[0, 0.62, 0.8, 0.5, 0], [0.14, 0.62, 0.8, 0.56, 0], [0.34, 0.085, 0.92, 0.8, 1], [0.7, 0.095, 0.88, 1.0, 1], [1, 0.108, 0.5, 1.0, 1]];

// ---- one compass ----------------------------------------------------------
const f32 = (n) => new Float32Array(n);
const f64 = (n) => new Float64Array(n);
function makeCx(st, idx) {
  const rnd = st.rnd, bump = rnd() * TAU, slow = () => 0.02 + 0.05 * rnd(), ph = () => rnd() * TAU;
  const c = {
    r: f64(N), nr: f64(N), sp: f64(N), sm: f64(N), nsp: f64(N), nsm: f64(N), nz: f64(N), tr: f64(N), rx: f64(N + 2 * KD),
    cue: f64(N), ke: f64(2 * KD + 1),
    slots: [{ ang: bump + (rnd() - 0.5) * 2.4, g: 1, gt: 1, tg: 0.5, to: 0, rate: 0 }, { ang: 0, g: 0, gt: 0, tg: 0.5, to: 0, rate: 0 }],
    cur: 0, next: 4 + 10 * rnd(), pend: [],
    // the turning signal's three sines, the noise's two, and the hue's two: none of them share a ratio
    tf: [[0.0713, 0.1131, 0.1873], [0.0617, 0.1297, 0.1693], [0.0821, 0.0973, 0.2011]][idx], tph: [ph(), ph(), ph()], tou: 0,
    nf: [[0.0337, 0.0419], [0.0291, 0.0473], [0.0373, 0.0313]][idx], nph: [ph(), ph()],
    kap: [1, 1.1, 0.92][idx], nsc: [1, 1.15, 0.9][idx], kerU: -9, v: 0, hue: 0,
    // how each ring's excitability and tint, and the bump's own hue and inhibition, wander: a pair of slow sines apiece
    rg: Array.from({ length: 4 }, () => [slow(), slow(), ph(), ph(), slow(), slow(), ph(), ph()]),
    bf: [slow(), slow(), ph(), ph()], gbf: [0.025 + 0.03 * rnd(), 0.015 + 0.03 * rnd(), ph(), ph()],
    gain: f64(4), th: bump, amp: 1, glow: 1, gf: [slow(), slow(), ph(), ph()],
    // spontaneous activity of the shifter and landmark rings, eight slow random values round each, and what is drawn
    sn: [null, f64(NS), f64(NS), f64(NS)], uS: [null, f32(N), f32(N), f32(N)],
    A: f32(N), T: f32(N), C: f32(N), D: f32(N), L: f32(N), K: f32(N),
    lutB: f32(NL * 3), lutK: f32(NL * 3), lutC: f32(NL * 3), lutD: f32(NL * 3), lutL: f32(NL * 3),
  };
  for (let i = 0; i < N; i++) c.r[i] = 0.6 * exp(3 * (CT[i] * cos(bump) + ST[i] * sin(bump) - 1));
  for (let q = 1; q < 4; q++) for (let i = 0; i < NS; i++) c.sn[q][i] = (rnd() + rnd() + rnd() - 1.5) * 2;
  return c;
}

// The sharpness knob, spread over u from 0.3 to 1, sets how narrow the excitation is, how much it excites and how much the whole ring inhibits.
const uOf = (k) => 0.3 + 0.7 * k;
const kapOf = (u) => 8 + 14 * u, jeOf = (u) => 3 + 2 * u, giOf = (u) => 3 + 17 * u;
function buildKernel(c, u) {
  const kap = kapOf(u) * c.kap, je = jeOf(u);
  let sum = 0;
  for (let d = -KD; d <= KD; d++) sum += c.ke[d + KD] = exp(kap * (cos((TAU * d) / N) - 1));
  for (let d = 0; d <= 2 * KD; d++) c.ke[d] *= je / sum;
  c.kerU = u;
}

const nextGap = (st) => 3 + 7 * st.rnd();
// The landmark's life: it jumps to a new bearing, slides to one, goes dark and comes back, or a second one lights beside it.
function startEvent(st, c, t) {
  const rnd = st.rnd, cur = c.slots[c.cur], oth = c.slots[1 - c.cur], sgn = rnd() < 0.5 ? -1 : 1, k = rnd();
  if (k < 0.25) {
    oth.ang = cur.ang + sgn * (0.7 + 2.3 * rnd());
    oth.g = 0; oth.gt = 1; oth.tg = 0.35; cur.gt = 0; cur.tg = 0.35;
    c.cur = 1 - c.cur;
    c.next = t + nextGap(st);
  } else if (k < 0.35) {
    const d = sgn * (0.5 + 1.4 * rnd()), dur = 3 + 5 * rnd();
    cur.to = cur.ang + d; cur.rate = abs(d) / dur;
    c.next = t + dur + nextGap(st);
  } else if (k < 0.5) {
    const dur = 5 + 7 * rnd();
    cur.gt = 0; cur.tg = 0.8;
    c.pend.push({ t: t + dur, kind: 1 });
    c.next = t + dur + nextGap(st);
  } else {
    oth.ang = cur.ang + sgn * (1.9 + 1.1 * rnd());
    oth.g = 0; oth.gt = 1; oth.tg = 0.7;
    const hold = 6 + 7 * rnd();
    c.pend.push({ t: t + hold, kind: 2 });
    c.next = t + hold + 1.5 + nextGap(st);
  }
}

function stepC(st, c, t, p) {
  const dt = SUB, rnd = st.rnd;
  const { r, nr, sp, sm, nsp, nsm, nz, rx, cue, ke } = c;
  // the landmark
  if (t >= c.next) startEvent(st, c, t);
  for (let i = c.pend.length - 1; i >= 0; i--) {
    const e = c.pend[i];
    if (t < e.t) continue;
    c.pend.splice(i, 1);
    const cur = c.slots[c.cur];
    if (e.kind === 1) {
      cur.ang += (rnd() < 0.5 ? -1 : 1) * (1 + 2 * rnd());
      cur.gt = 1; cur.tg = 0.6;
    } else {
      const lo = rnd() < 0.5 ? 0 : 1;
      c.slots[lo].gt = 0; c.slots[lo].tg = 1.2;
      if (lo === c.cur) c.cur = 1 - c.cur;
    }
  }
  cue.fill(0);
  const kc = 5 + 5 * p.u;
  for (const s of c.slots) {
    s.g += (s.gt - s.g) * (1 - exp(-dt / s.tg));
    if (s.rate > 0) {
      const d = s.to - s.ang, stp = s.rate * dt;
      if (abs(d) <= stp) { s.ang = s.to; s.rate = 0; } else s.ang += d > 0 ? stp : -stp;
    }
    if (s.g < 0.003) continue;
    const ca = cos(s.ang), sa = sin(s.ang), amp = s.g * p.cue;
    for (let i = 0; i < N; i++) cue[i] += amp * exp(kc * (CT[i] * ca + ST[i] * sa - 1));
  }
  // the turning signal: slow incommensurate sines and a random drift, with a dead band so that it stands still now and then
  const tf = c.tf, tp = c.tph;
  const mix = 0.55 * sin(TAU * tf[0] * t + tp[0]) + 0.45 * sin(TAU * tf[1] * t + tp[1]) + 0.35 * sin(TAU * tf[2] * t + tp[2]) + 0.6 * c.tou;
  c.tou += (-c.tou / 3.5) * dt + sqrt((2 * dt) / 3.5) * (rnd() + rnd() + rnd() - 1.5) * 2;
  const ex = abs(mix) - 0.28;
  c.v = p.turn * 0.33 * (ex > 0 ? (mix > 0 ? 1.3 * ex : -1.3 * ex) : 0);
  const v = c.v, gp = min(1.6, G0 + GV * max(v, 0)), gm = min(1.6, G0 + GV * max(-v, 0));
  // the noise grows and fades on its own
  const ne = 0.5 + 0.25 * sin(TAU * c.nf[0] * t + c.nph[0]) + 0.25 * sin(TAU * c.nf[1] * t + c.nph[1]);
  const sig = (0.07 + 0.09 * p.u) * (0.6 + 0.9 * ne) * c.nsc, ns = sig * sqrt((2 * dt) / TN) * 2;
  // the spontaneous activity of the outer rings wanders on its own
  for (let q = 1; q < 4; q++) {
    const sn = c.sn[q], tq = 2 + 1.5 * q, sq = sqrt((2 * dt) / tq) * 2;
    for (let i = 0; i < NS; i++) sn[i] += (-sn[i] / tq) * dt + sq * (rnd() + rnd() + rnd() - 1.5);
  }
  // the attractor
  let tot = 0;
  for (let i = 0; i < N; i++) tot += r[i];
  const gb = 1 + 0.26 * sin(TAU * c.gbf[0] * t + c.gbf[2]) + 0.14 * sin(TAU * c.gbf[1] * t + c.gbf[3]);
  const inh = (giOf(p.u) * gb * tot) / N;
  for (let j = 0; j < N + 2 * KD; j++) rx[j] = r[(j - KD + N) % N];
  const ar = dt / TAUR, as = dt / TAUS;
  for (let i = 0; i < N; i++) {
    let e = 0;
    for (let k = 0; k <= 2 * KD; k++) e += ke[k] * rx[i + k];
    const a = (i - DL - 1 + 2 * N) % N, b = (i + DL - 1) % N;
    const fb = WB * (0.25 * sp[a] + 0.5 * sp[(a + 1) % N] + 0.25 * sp[(a + 2) % N] + 0.25 * sm[b] + 0.5 * sm[(b + 1) % N] + 0.25 * sm[(b + 2) % N]);
    const h = e - inh + cue[i] + fb + nz[i];
    nr[i] = r[i] + ar * (-r[i] + (h > 0 ? h / (1 + h) : 0));
    nsp[i] = sp[i] + as * (-sp[i] + r[i] * gp);
    nsm[i] = sm[i] + as * (-sm[i] + r[i] * gm);
    nz[i] += (-nz[i] / TN) * dt + ns * (rnd() + rnd() + rnd() - 1.5);
    c.tr[i] += (r[i] - c.tr[i]) * (r[i] > c.tr[i] ? 0.2 : 0.012);
  }
  c.r = nr; c.nr = r; c.sp = nsp; c.nsp = sp; c.sm = nsm; c.nsm = sm;
}

function simStep(st) {
  const t = st.t;
  st.t += SUB;
  const k = st.ks, u = uOf(k[3]);
  const p = { u, turn: k[1], cue: (k[2] * giOf(u)) / 6 };
  for (let n = 0; n < NC; n++) {
    const c = st.cx[n];
    if (abs(c.kerU - u) > 0.003) buildKernel(c, u);
    stepC(st, c, t, p);
  }
}

// ---- state ----------------------------------------------------------------
export function setup(params) {
  let seed = floor(Math.random() * 4294967296) >>> 0;
  const rnd = () => {
    seed = (seed + 0x6d2b79f5) >>> 0;
    let t = seed;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  const st = {
    t: -PRE, init: false, acc: 0, rnd, k: [0, 2, 0.2, 0.06], ks: [0, 2, 0.2, 0.06], cx: null,
    R: f32(NPX), G: f32(NPX), B: f32(NPX), BGF: f32(NPX), bgc: f32(3),
    PO: null, PR: null, PA: null, PK: null, PF: null, pstart: null,
  };
  st.cx = [makeCx(st, 0), makeCx(st, 1), makeCx(st, 2)];
  // soft clouds of light that drift behind the compasses: each wanders over the whole panel on its own pair of slow sines
  const sl = () => 0.012 + 0.03 * rnd(), ph = () => rnd() * TAU;
  st.clouds = Array.from({ length: NCL }, () => ({ fx: [sl(), sl()], fy: [sl(), sl()], fh: [sl(), sl()], fb: [sl(), sl()], px: [ph(), ph()], py: [ph(), ph()], ph: [ph(), ph()], pb: [ph(), ph()], rad: 17 + 9 * rnd(), col: f32(3) }));
  buildPixels(st);
  params.st = st;
}

// For every LED near a compass: its offset, its radius, its bearing, the neuron whose bar it falls on and how far across the bar it is.
function buildPixels(st) {
  const lists = [[], [], []];
  for (let ci = 0; ci < NC; ci++)
    for (let y = 0; y < H; y++) {
      const dy = y + 0.5 - CYS[ci];
      if (abs(dy) > RMAX) continue;
      for (let x = 0; x < W; x++) {
        const dx = x + 0.5 - CXS[ci], rad = sqrt(dx * dx + dy * dy);
        if (rad <= RMAX) lists[ci].push([y * W + x, rad, atan2(dy, dx)]);
      }
    }
  const n = lists[0].length + lists[1].length + lists[2].length;
  st.PO = new Int32Array(n); st.PR = f32(n); st.PA = f32(n); st.PK = new Int32Array(n); st.PF = f32(n);
  st.pstart = [0, lists[0].length, lists[0].length + lists[1].length, n];
  let j = 0;
  for (let ci = 0; ci < NC; ci++)
    for (const [o, rad, ang] of lists[ci]) {
      const aN = frac(ang / TAU) * N, kk = floor(aN + 0.5);
      st.PO[j] = o; st.PR[j] = rad; st.PA[j] = ang; st.PK[j] = kk % N; st.PF[j] = aN - kk;
      j++;
    }
  // the ground is a little lighter inside each compass
  for (let y = 0; y < H; y++)
    for (let x = 0; x < W; x++) {
      let rad = 99;
      for (let ci = 0; ci < NC; ci++) rad = min(rad, sqrt((x + 0.5 - CXS[ci]) ** 2 + (y + 0.5 - CYS[ci]) ** 2));
      st.BGF[y * W + x] = 1 + 0.7 * (1 - sstep(21, 24.5, rad)) * sstep(3, 5, rad);
    }
}

export function update(dt, input, params) {
  if (!params.st) setup(params);
  const st = params.st, kv = (input && input.knobValues) || [0, 2, 0.2, 0.06];
  st.k = [cl(kv[0], 0, 1), cl(kv[1], 0, 3), cl(kv[2], 0.2, 2), cl(kv[3], 0, 1)];
  const d = cl(dt || 0, 0, 0.1);
  if (!st.init) {
    st.init = true;
    st.ks = st.k.slice();
    // Run the first seconds before the first frame, so the compasses are already settled and their landmarks have lived a little.
    while (st.t < 0) simStep(st);
  }
  const a = 1 - exp(-d / 0.2);
  for (let i = 1; i < 4; i++) st.ks[i] += (st.k[i] - st.ks[i]) * a;
  st.ks[0] = st.k[0];
  st.acc += d;
  while (st.acc >= SUB) {
    simStep(st);
    st.acc -= SUB;
  }
}

// ---- drawing --------------------------------------------------------------
function blob(R, G, B, cx, cy, rr, r, g, b, al) {
  const x0 = max(0, floor(cx - rr)), x1 = min(W - 1, ceil(cx + rr)), y0 = max(0, floor(cy - rr)), y1 = min(H - 1, ceil(cy + rr)), r2 = rr * rr;
  for (let y = y0; y <= y1; y++)
    for (let x = x0; x <= x1; x++) {
      const dx = x + 0.5 - cx, dy = y + 0.5 - cy, d2 = dx * dx + dy * dy;
      if (d2 >= r2) continue;
      let w = 1 - d2 / r2;
      w *= w * al;
      const o = y * W + x;
      R[o] += r * w; G[o] += g * w; B[o] += b * w;
    }
}

// The fraction of one neuron's bar that is lit at fraction f across it, when a share seam of its width is left dark between neighbours.
const cover = (f, seam) => 1 - sstep(0.5 - 0.5 * seam - 0.1, 0.5 - 0.5 * seam + 0.1, abs(f));

export function draw(display, params) {
  const st = params.st;
  if (!st) return;
  if (!st.init) update(0, { knobValues: st.k }, params);
  const { R, G, B, BGF, bgc } = st, t = st.t, ks = st.ks;
  const u = uOf(ks[3]), u3 = (ks[2] - 0.2) / 1.8;
  const sc = 1 / (0.5 - 0.1 * u);

  // each compass: its hues, its colour tables, its bump and what each ring shows
  for (let n = 0; n < NC; n++) {
    const c = st.cx[n], bf = c.bf;
    c.hue = ks[0] + [-0.05, -0.01, 0.03][n] + 0.09 * sin(TAU * bf[0] * t + bf[2]) + 0.05 * sin(TAU * bf[1] * t + bf[3]);
    const dh = [0, 0, 0, 0];
    for (let q = 0; q < 4; q++) {
      const w = c.rg[q];
      c.gain[q] = 0.95 + 0.42 * sin(TAU * w[0] * t + w[2]) + 0.28 * sin(TAU * w[1] * t + w[3]);
      dh[q] = 0.06 * sin(TAU * w[4] * t + w[6]) + 0.03 * sin(TAU * w[5] * t + w[7]);
    }
    const sway = 0.04 * sin(TAU * ks[0]) + 0.5 * (c.hue - ks[0]);
    lut(c.lutB, c.hue + dh[0], sway + dh[0], KEY_BUMP, false);
    lut(c.lutK, c.hue, sway, KEY_PINK, false);
    lut(c.lutC, c.hue + dh[1], sway + dh[1], KEY_CW, false);
    lut(c.lutD, c.hue + dh[2], sway + dh[2], KEY_CCW, false);
    lut(c.lutL, ks[0] + 0.5 * dh[3], sway + 0.5 * dh[3], KEY_LM, true);
    const { r, tr, sp, sm } = c;
    let pk = 0;
    for (let i = 1; i < N; i++) if (r[i] > r[pk]) pk = i;
    const y0 = r[(pk + N - 1) % N], y1 = r[pk], y2 = r[(pk + 1) % N], dn = y0 - 2 * y1 + y2;
    c.th = ((pk + (dn < -1e-6 ? cl((0.5 * (y0 - y2)) / dn, -0.5, 0.5) : 0)) * TAU) / N;
    c.amp = cl(y1 * sc, 0, 1.2);
    c.glow = 0.92 + 0.2 * sin(TAU * c.gf[0] * 0.8 * t + c.gf[2]) + 0.15 * sin(TAU * c.gf[1] * 0.9 * t + c.gf[3]);
    const ar = 0.85 + 0.2 * sin(TAU * c.rg[0][4] * 0.7 * t + c.rg[1][6]) + 0.12 * sin(TAU * c.rg[2][5] * 0.8 * t + c.rg[3][7]);
    for (let i = 0; i < N; i++) {
      const a = (i + N - 1) % N, b = (i + 1) % N;
      c.A[i] = (0.15 * r[a] + 0.7 * r[i] + 0.15 * r[b]) * sc * ar;
      c.T[i] = (0.15 * tr[a] + 0.7 * tr[i] + 0.15 * tr[b]) * sc * ar;
      c.C[i] = sp[i] * sc * 1.5;
      c.D[i] = sm[i] * sc * 1.5;
      const dth = abs((((TAU * i) / N - c.th + 3 * PI) % TAU) - PI);
      c.K[i] = sstep(0.85, 1.2, dth) * sstep(0.12, 0.36, r[i] * sc);
      let lin = 0;
      for (const s of c.slots) if (s.g > 0.003) lin += s.g * exp((5 + 5 * u) * (CT[i] * cos(s.ang) + ST[i] * sin(s.ang) - 1));
      c.L[i] = lin;
    }
    // the outer rings' spontaneous activity, from eight points to thirty-two through a Catmull-Rom curve
    for (let q = 1; q < 4; q++) {
      const src = c.sn[q], dst = c.uS[q], f = N / NS;
      for (let i = 0; i < NS; i++) {
        const p0 = src[(i + NS - 1) % NS], p1 = src[i], p2 = src[(i + 1) % NS], p3 = src[(i + 2) % NS];
        for (let k = 0; k < f; k++) {
          const s = k / f, v = p1 + 0.5 * s * (p2 - p0 + s * (2 * p0 - 5 * p1 + 4 * p2 - p3 + s * (3 * (p1 - p2) + p3 - p0)));
          dst[i * f + k] = 0.02 + 0.32 * (0.5 + 0.5 * tanh(1.5 * v));
        }
      }
    }
  }

  // the ground: deep indigo, lifted inside each compass, with the light of each bump spilling round it
  hsv(0.65 + 0.04 * sin(TAU * ks[0]), 0.9, 0.095, bgc, 0);
  const g0 = bgc[0] * 255, g1 = bgc[1] * 255, g2 = bgc[2] * 255;
  const sx = [0, 0, 0], sy = [0, 0, 0], sl = [0, 0, 0], sr = f32(9);
  for (let n = 0; n < NC; n++) {
    const c = st.cx[n], rt = RB[0] + 0.7 * LL[0];
    sx[n] = CXS[n] + rt * cos(c.th); sy[n] = CYS[n] + rt * sin(c.th);
    sl[n] = 0.16 * cl(c.amp, 0, 1);
    for (let q = 0; q < 3; q++) sr[n * 3 + q] = c.lutB[20 * 3 + q] * 255;
  }
  const SR2 = 23 * 23, qx = new Float32Array(NCL), qy = new Float32Array(NCL), qr2 = new Float32Array(NCL);
  for (let q = 0; q < NCL; q++) {
    const k = st.clouds[q];
    qx[q] = 32 + 26 * (0.6 * sin(TAU * k.fx[0] * t + k.px[0]) + 0.4 * sin(TAU * k.fx[1] * t + k.px[1]));
    qy[q] = 64 + 56 * (0.6 * sin(TAU * k.fy[0] * t + k.py[0]) + 0.4 * sin(TAU * k.fy[1] * t + k.py[1]));
    qr2[q] = k.rad * k.rad;
    const hh = 0.58 + 0.04 * sin(TAU * ks[0]) + 0.1 * sin(TAU * k.fh[0] * t + k.ph[0]) + 0.06 * sin(TAU * k.fh[1] * t + k.ph[1]);
    hsv(hh, 0.8, 0.3 * (0.6 + 0.3 * sin(TAU * k.fb[0] * t + k.pb[0]) + 0.1 * sin(TAU * k.fb[1] * t + k.pb[1])), k.col, 0);
  }
  for (let o = 0, y = 0; y < H; y++)
    for (let x = 0; x < W; x++, o++) {
      const f = BGF[o];
      let r = g0 * f, g = g1 * f, b = g2 * f;
      for (let n = 0; n < NC; n++) {
        const dx = x + 0.5 - sx[n], dy = y + 0.5 - sy[n], d2 = dx * dx + dy * dy;
        if (d2 < SR2) {
          const w = 1 - d2 / SR2, k = w * w * sl[n];
          r += sr[n * 3] * k; g += sr[n * 3 + 1] * k; b += sr[n * 3 + 2] * k;
        }
      }
      for (let q = 0; q < NCL; q++) {
        const dx = x + 0.5 - qx[q], dy = y + 0.5 - qy[q], d2 = dx * dx + dy * dy;
        if (d2 < qr2[q]) {
          const w = 1 - d2 / qr2[q], k = w * w * 255, c3 = st.clouds[q].col;
          r += c3[0] * k; g += c3[1] * k; b += c3[2] * k;
        }
      }
      R[o] = r; G[o] = g; B[o] = b;
    }

  // the rings, one neuron to a bar
  const { PO, PR, PA, PK, PF, pstart } = st;
  for (let n = 0; n < NC; n++) {
    const c = st.cx[n], { A, T, C, D, L, K, uS, lutB, lutK, lutC, lutD, lutL, gain } = c;
    for (let j = pstart[n]; j < pstart[n + 1]; j++) {
      const rad = PR[j];
      if (rad < 4) continue;
      const o = PO[j], k = PK[j], f = PF[j], kn = f >= 0 ? (k + 1) % N : (k + N - 1) % N, wn = abs(f);
      let cr = 0, cg = 0, cb = 0;
      // the attractor ring: bars that grow outward with each neuron's activity, and a trail where the bump has lately been
      if (rad < RB[0] + LL[0] * 1.15 + 3) {
        const a0 = A[k] + (A[kn] - A[k]) * wn * 0.3, a = a0 + 0.5 * max(0, T[k] + (T[kn] - T[k]) * wn * 0.3 - a0), pw = K[k];
        const len = 1.6 + LL[0] * pow(min(a, 1.1), 1.1), tip = RB[0] + len;
        const m = sstep(RB[0] - 0.9, RB[0] + 0.4, rad) * (1 - sstep(tip - 0.8, tip + 0.6, rad)) * cover(f, 0.04 + 0.2 * sstep(8, 13.5, rad));
        const rho = cl((rad - RB[0]) / len, 0, 1), ia = floor(cl(a, 0, 1) * (0.25 + 0.75 * rho) * (NL - 1) + 0.5);
        const body = m * (0.55 + 0.45 * rho * rho) * (0.8 * gain[0] + 0.38 * pow(cl(a, 0, 1), 0.7));
        let halo = 0;
        if (rad > tip - 0.5 && a > 0.12) halo = 0.3 * a * a * exp(-(rad - tip) / 1.7) * (1 - sstep(RB[1] - 1.2, RB[1] + 0.6, rad)) * (1 - sstep(0.3, 0.6, abs(f)));
        const w = body + halo;
        cr += w * (lutB[ia * 3] + (lutK[ia * 3] - lutB[ia * 3]) * pw);
        cg += w * (lutB[ia * 3 + 1] + (lutK[ia * 3 + 1] - lutB[ia * 3 + 1]) * pw);
        cb += w * (lutB[ia * 3 + 2] + (lutK[ia * 3 + 2] - lutB[ia * 3 + 2]) * pw);
      }
      // the shifters, which flare where the bump is when the turning signal opens them
      if (rad > RB[1] - 1 && rad < RB[1] + LL[1] + 1.8) {
        const a = max(C[k] + (C[kn] - C[k]) * wn, (uS[1][k] + (uS[1][kn] - uS[1][k]) * wn) * min(1.3, gain[1])), len = 2.1 + LL[1] * 0.5 * min(a, 1);
        const m = sstep(RB[1] - 0.8, RB[1] + 0.3, rad) * (1 - sstep(RB[1] + len - 0.7, RB[1] + len + 0.6, rad)) * cover(f, 0.14);
        const ia = floor(cl(a, 0, 1) * (NL - 1) + 0.5), w = m * (0.28 + 0.72 * cl(a, 0, 1)) * (0.45 + 0.55 * gain[1]);
        cr += w * lutC[ia * 3]; cg += w * lutC[ia * 3 + 1]; cb += w * lutC[ia * 3 + 2];
      }
      if (rad > RB[2] - 1 && rad < RB[2] + LL[2] + 1.8) {
        const a = max(D[k] + (D[kn] - D[k]) * wn, (uS[2][k] + (uS[2][kn] - uS[2][k]) * wn) * min(1.3, gain[2])), len = 2.1 + LL[2] * 0.5 * min(a, 1);
        const m = sstep(RB[2] - 0.8, RB[2] + 0.3, rad) * (1 - sstep(RB[2] + len - 0.7, RB[2] + len + 0.6, rad)) * cover(f, 0.14);
        const ia = floor(cl(a, 0, 1) * (NL - 1) + 0.5), w = m * (0.28 + 0.72 * cl(a, 0, 1)) * (0.45 + 0.55 * gain[2]);
        cr += w * lutD[ia * 3]; cg += w * lutD[ia * 3 + 1]; cb += w * lutD[ia * 3 + 2];
      }
      // the landmark ring
      if (rad > RB[3] - 1) {
        const a = min(1, max((L[k] + (L[kn] - L[k]) * wn) * (0.4 + 0.6 * u3), (uS[3][k] + (uS[3][kn] - uS[3][k]) * wn) * 0.55 * min(1.3, gain[3]))), len = 2.1 + LL[3] * 0.5 * a;
        const m = sstep(RB[3] - 0.8, RB[3] + 0.3, rad) * (1 - sstep(RB[3] + len - 0.7, RB[3] + len + 0.6, rad)) * cover(f, 0.14);
        const ia = floor(a * (NL - 1) + 0.5), w = m * (0.4 + 0.6 * a) * (0.45 + 0.55 * gain[3]);
        cr += w * lutL[ia * 3]; cg += w * lutL[ia * 3 + 1]; cb += w * lutL[ia * 3 + 2];
      }
      // a faint amber beam from each landmark towards the centre
      if (rad > 6 && rad < RB[3]) {
        const ang = PA[j];
        for (const s of c.slots) {
          if (s.g < 0.03) continue;
          let d = ang - s.ang;
          d -= TAU * round(d / TAU);
          if (abs(d) > 0.8) continue;
          const bm = 0.22 * s.g * (0.35 + 0.65 * u3) * exp(-(d * d) / 0.07) * sstep(6, RB[3], rad);
          cr += bm * lutL[22 * 3]; cg += bm * lutL[22 * 3 + 1]; cb += bm * lutL[22 * 3 + 2];
        }
      }
      const gl = c.glow * 255;
      R[o] += cr * gl; G[o] += cg * gl; B[o] += cb * gl;
    }
  }

  // the bridges of light from each landmark to its bump, and the landmarks themselves
  for (let n = 0; n < NC; n++) {
    const c = st.cx[n], cx = CXS[n], cy = CYS[n];
    for (const s of c.slots) {
      if (s.g < 0.04) continue;
      const rl = RB[3] + 1.2, lx = cx + rl * cos(s.ang), ly = cy + rl * sin(s.ang);
      const dth = ((s.ang - c.th + 3 * PI) % TAU) - PI;
      const pull = s.g * (0.3 + 0.7 * u3) * c.amp * (1 - 0.7 * sstep(1.9, 3.0, abs(dth)));
      if (pull > 0.03) {
        const rt = RB[0] + LL[0] * cl(c.amp, 0.3, 1) + 0.5, steps = min(40, ceil((abs(dth) * 0.5 * (rt + rl) + (rl - rt)) / 0.8));
        for (let k = 0; k <= steps; k++) {
          const q = k / steps, an = c.th + dth * q, rr = rt + (rl - rt) * q;
          const fl = 0.7 + 0.3 * sin(TAU * (q * 2.2 - t * 0.9)), ia = floor(q * 10 + 13), al = 0.3 * pull * fl;
          blob(R, G, B, cx + rr * cos(an), cy + rr * sin(an), 1.6, c.lutL[ia * 3] * 255, c.lutL[ia * 3 + 1] * 255, c.lutL[ia * 3 + 2] * 255, al);
        }
      }
      blob(R, G, B, lx, ly, 5.4, c.lutL[22 * 3] * 255, c.lutL[22 * 3 + 1] * 255, c.lutL[22 * 3 + 2] * 255, 0.55 * s.g);
      blob(R, G, B, lx, ly, 2.5, c.lutL[31 * 3] * 255, c.lutL[31 * 3 + 1] * 255, c.lutL[31 * 3 + 2] * 255, 0.95 * s.g);
    }
  }

  // soft knee so a bright bump keeps its colour instead of clipping to white
  const knee = (v) => (v < 190 ? v : 190 + 65 * (1 - exp(-(v - 190) / 65)));
  for (let o = 0, y = 0; y < H; y++)
    for (let x = 0; x < W; x++, o++) display.setPixel(x, y, floor(knee(R[o])), floor(knee(G[o])), floor(knee(B[o])));
}
