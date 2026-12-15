// ===== Patternflow pattern =====
// Title:   Replication Timing
// Family:  replication
// Idea:    Eight chromosomes stand side by side, each going through its own S phase: origins fire along the strand and every one sends two forks out in both directions, leaving behind a lens-shaped eye of two daughter strands, the eyes meet and fuse until the strand is copied, it rests, zips back into one line and starts again, and because every strand follows the same replication-timing program the early domains light first at the same height on all of them, so rows of eyes line up across the panel and never repeat.
// Author:  patternflow-lab
// Date:    2026-12-01
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: bidirectional replication from origins (John Cairns, 1963; the replicon model of Francois Jacob, Sydney Brenner and Francois Cuzin, 1963), nucleation-and-growth kinetics (Andrey Kolmogorov, 1937; William Johnson and Robert Mehl, 1939; Melvin Avrami, 1939) applied to DNA replication (Herrick, Jun, Bechhoefer and Bensimon, 2002), from memory; pattern round 308
// Round:   310
// ===============================
// @matrix 64x128
// @knobs Hue=0..1, ForkSpeed=0.5..3, Origins=-1..1, Program=0..0.1
//
// Knob 1: Hue. Turns the whole palette round the wheel together: lavender strands, lime-to-amber daughters, magenta origins and white forks at 0.
// Knob 2: Fork speed. 0.5 to 3, opening at 2, which is 1.4 rows a second for a fork. How fast the two forks of an origin run apart, so how fast an eye lengthens and how long one S phase lasts: about 46 seconds a cycle at the bottom and 21 at the top.
// Knob 3: Origins. -1 to 1, opening at 0. How readily origins fire, each step up making a free spot five times likelier to light, so a strand is copied from two eyes at the bottom and from six at the top, and the eyes are small and crowded when it is high.
// Knob 4: Program. 0 to 0.1, opening at 0.06. How strongly the one timing program all eight strands share steers the origins. At 0 an origin is as likely anywhere and the eyes stand wherever they like; near 0.1 they open only in the early domains, the same rows on every strand, and the late domains are copied by forks that arrive from outside.

const W = 64, H = 128;
const { floor, ceil, min, max, abs, exp, sin, log, PI } = Math;
const TAU = 2 * PI;
const cl = (v, a, b) => (v < a ? a : v > b ? b : v);
const sstep = (a, b, x) => {
  const t = cl((x - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};

// ---- the strands ------------------------------------------------------------
const NS = 8, PITCH = W / NS;                // strands, and the LEDs between their centres
const G = 256;                               // cells along a genome
const Y0 = 5, Y1 = 123, CELL = (Y1 - Y0) / G; // a genome fills rows 5 to 123, half a row to a cell
const MAXE = 40;                             // eyes a strand can hold
const SEP = 6;                               // no origin within this many cells of a replicated one
const ORG = 0.012;                           // origins per row a second where the program is 1 and the S phase is under way
const VROW = 0.7;                            // rows a second for one unit of the speed knob
const WMAX = 5;                              // the two daughters of an old eye stand this far apart
const LW = 3.0;                              // rows behind a fork over which an eye opens
const DH = 0.05, DG = 0.45;                  // how far a strand's tint and brightness drift
const NF = 96;                               // flashes that can be alive at once

// ---- random -----------------------------------------------------------------
function rnd(st) {
  let t = (st.rs = (st.rs + 0x6d2b79f5) >>> 0);
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}

// ---- colour -----------------------------------------------------------------
let cr = 0, cg = 0, cb = 0;
function hsv(h, s, v) {
  h = (h - floor(h)) * 6;
  const i = floor(h) % 6, f = h - floor(h), p = v * (1 - s), q = v * (1 - f * s), t = v * (1 - (1 - f) * s);
  cr = i === 0 || i === 5 ? v : i === 1 ? q : i === 4 ? t : p;
  cg = i === 1 || i === 2 ? v : i === 0 ? t : i === 3 ? q : p;
  cb = i === 3 || i === 4 ? v : i === 2 ? t : i === 5 ? q : p;
}

// ---- the replication-timing program -----------------------------------------
// One landscape for every strand: five or six domains of early and late replication with soft edges, and late ends.
function buildProgram(st) {
  const nd = 5 + (rnd(st) < 0.5 ? 0 : 1);
  const mind = 0.11 * G;
  let cuts = [];
  for (let tries = 0; tries < 400; tries++) {
    cuts = [];
    for (let d = 1; d < nd; d++) cuts.push(0.1 * G + rnd(st) * 0.8 * G);
    cuts.sort((a, b) => a - b);
    let ok = G - cuts[cuts.length - 1] >= mind;
    for (let d = 0; d < cuts.length; d++) if (cuts[d] - (d ? cuts[d - 1] : 0) < mind) ok = false;
    if (ok) break;
    cuts = [];
  }
  if (!cuts.length) for (let d = 1; d < nd; d++) cuts.push((d * G) / nd);
  const lev = [];
  const flip = rnd(st) < 0.5 ? 0 : 1;
  for (let d = 0; d < nd; d++) lev.push(((d + flip) & 1 ? 0.82 : 0.26) + 0.3 * (rnd(st) - 0.5));
  lev[0] = 0.2; lev[nd - 1] = 0.2;
  let lo = 9, hi = -9;
  for (let d = 0; d < nd; d++) { lo = min(lo, lev[d]); hi = max(hi, lev[d]); }
  const raw = new Float64Array(G);
  for (let k = 0; k < G; k++) {
    let d = 0;
    while (d < cuts.length && k >= cuts[d]) d++;
    raw[k] = (lev[d] - lo) / (hi - lo);
  }
  const RAD = 14, ker = [];
  let ks = 0;
  for (let j = -RAD; j <= RAD; j++) { const w = exp(-(j * j) / (2 * 4.5 * 4.5)); ker.push(w); ks += w; }
  const p = st.pk;
  for (let k = 0; k < G; k++) {
    let s = 0;
    for (let j = -RAD; j <= RAD; j++) s += ker[j + RAD] * raw[cl(k + j, 0, G - 1)];
    const end = 0.3 + 0.7 * sstep(0, 16, k) * sstep(G, G - 16, k);
    p[k] = (s / ks) * end;
  }
  let a = 9, b = -9;
  for (let k = 0; k < G; k++) { a = min(a, p[k]); b = max(b, p[k]); }
  for (let k = 0; k < G; k++) p[k] = 0.15 + 0.85 * ((p[k] - a) / (b - a));
}

export function setup(params) {
  const st = {
    init: false, t: 5, rs: (Math.random() * 4294967296) >>> 0, fr: 0,
    k: [0, 2, 0, 0.06], ks: [0, 2, 0, 0.06],
    pk: new Float32Array(G),
    ph: new Uint8Array(NS), tm: new Float64Array(NS), du: new Float64Array(NS), mu: new Float64Array(NS).fill(1),
    nrep: new Int16Array(NS), ne: new Uint8Array(NS), br: new Float64Array(NS), yc: new Float64Array(NS),
    // each strand's slow drift of brightness and tint: a period and a phase for each
    pa: new Float64Array(NS), qa: new Float64Array(NS), pb: new Float64Array(NS), qb: new Float64Array(NS),
    rt: new Float64Array(NS * G).fill(-1),
    el: new Float32Array(NS * MAXE), er: new Float32Array(NS * MAXE), ea: new Uint8Array(NS * MAXE),
    ol: new Float32Array(MAXE), or: new Float32Array(MAXE),
    fs: new Int8Array(NF).fill(-1), fy: new Float32Array(NF), ft: new Float64Array(NF), fk: new Uint8Array(NF), fn: 0,
  };
  buildProgram(st);
  for (let i = 0; i < NS; i++) {
    st.ph[i] = 0; st.tm[i] = 0; st.du[i] = 0.5 + rnd(st) * 30; st.mu[i] = 0.75 + 0.5 * rnd(st);
    st.br[i] = rnd(st) * TAU;
    st.pa[i] = 43 + 61 * rnd(st); st.pb[i] = 57 + 79 * rnd(st); st.qa[i] = rnd(st) * TAU; st.qb[i] = rnd(st) * TAU;
  }
  params.st = st;
}

function flash(st, i, k, kind) {
  const n = st.fn;
  st.fs[n] = i; st.fy[n] = Y0 + (k + 0.5) * CELL; st.ft[n] = st.t; st.fk[n] = kind;
  st.fn = (n + 1) % NF;
}

// ---- one strand, one step ---------------------------------------------------
function startS(st, i) {
  st.ph[i] = 1; st.tm[i] = 0; st.ne[i] = 0; st.nrep[i] = 0;
  st.mu[i] = 0.75 + 0.5 * rnd(st);
}

function fireOrigin(st, i, k) {
  const o = i * G, e = i * MAXE;
  for (let q = max(0, k - SEP); q <= min(G - 1, k + SEP); q++) if (st.rt[o + q] >= 0) return;
  const n = st.ne[i];
  if (n >= MAXE) return;
  let pos = 0;
  while (pos < n && st.el[e + pos] < k) pos++;
  for (let q = n; q > pos; q--) { st.el[e + q] = st.el[e + q - 1]; st.er[e + q] = st.er[e + q - 1]; st.ea[e + q] = st.ea[e + q - 1]; }
  st.el[e + pos] = st.er[e + pos] = k + 0.5; st.ea[e + pos] = 3;
  st.ne[i] = n + 1;
  st.rt[o + k] = st.t; st.nrep[i]++;
  flash(st, i, k, 0);
}

function growEyes(st, i, dc, dt) {
  const o = i * G, e = i * MAXE, n = st.ne[i];
  const { el, er, ea, ol, or, rt } = st;
  const t = st.t;
  for (let q = 0; q < n; q++) {
    const l = el[e + q], r = er[e + q];
    ol[q] = l; or[q] = r;
    let f = ea[e + q], nl = l, nr = r;
    if (f & 1) { nl = l - dc; if (nl <= 0) { nl = 0; f &= ~1; } }
    if (f & 2) { nr = r + dc; if (nr >= G) { nr = G; f &= ~2; } }
    el[e + q] = nl; er[e + q] = nr; ea[e + q] = f;
  }
  // the right fork of one eye meets the left fork of the next
  for (let q = 0; q < n - 1; q++) {
    if (er[e + q] >= el[e + q + 1]) {
      const m = 0.5 * (er[e + q] + el[e + q + 1]);
      er[e + q] = m; el[e + q + 1] = m;
    }
  }
  const spd = dc / max(dt, 1e-6);
  for (let q = 0; q < n; q++) {
    const nl = el[e + q], nr = er[e + q];
    for (let k = max(0, ceil(or[q] - 0.5)); k <= min(G - 1, floor(nr - 0.5)); k++)
      if (rt[o + k] < 0) { rt[o + k] = t - (nr - (k + 0.5)) / spd; st.nrep[i]++; }
    for (let k = max(0, ceil(nl - 0.5)); k <= min(G - 1, floor(ol[q] - 0.5)); k++)
      if (rt[o + k] < 0) { rt[o + k] = t - ((k + 0.5) - nl) / spd; st.nrep[i]++; }
  }
  // fuse the eyes that have met
  let q = 0;
  while (q < st.ne[i] - 1) {
    if (er[e + q] >= el[e + q + 1] - 1e-4) {
      flash(st, i, floor(er[e + q]), 1);
      er[e + q] = er[e + q + 1]; ea[e + q] = (ea[e + q] & 1) | (ea[e + q + 1] & 2);
      for (let j = q + 1; j < st.ne[i] - 1; j++) { el[e + j] = el[e + j + 1]; er[e + j] = er[e + j + 1]; ea[e + j] = ea[e + j + 1]; }
      st.ne[i]--;
    } else q++;
  }
}

function stepStrand(st, i, dt, v, om, prog) {
  st.tm[i] += dt;
  const ph = st.ph[i];
  if (ph === 0) {
    if (st.tm[i] >= st.du[i]) startS(st, i);
  } else if (ph === 1) {
    const ts = st.tm[i];
    const o = i * G;
    // the origin firing rate climbs as S phase goes on
    const sv = (0.1 + 0.9 * sstep(0, 7, ts)) * (1 + ts / 35);
    const lam = ORG * CELL * om * sv * dt;
    if (lam > 0) {
      for (let k = 0; k < G; k++) {
        if (st.rt[o + k] >= 0) continue;
        if (rnd(st) < lam * (1 - prog + prog * st.pk[k])) fireOrigin(st, i, k);
      }
    }
    growEyes(st, i, (v * st.mu[i] * dt) / CELL, dt);
    if (st.nrep[i] >= G || ts > 300) {
      st.ph[i] = 2; st.tm[i] = 0; st.du[i] = 2 + 3 * rnd(st);
    }
  } else if (ph === 2) {
    if (st.tm[i] >= st.du[i]) { st.ph[i] = 3; st.tm[i] = 0; st.du[i] = 1.25; st.yc[i] = Y0 + 20 + rnd(st) * (Y1 - Y0 - 40); }
  } else if (st.tm[i] >= st.du[i]) {
    const o = i * G;
    for (let k = 0; k < G; k++) st.rt[o + k] = -1;
    st.ne[i] = 0; st.nrep[i] = 0;
    st.ph[i] = 0; st.tm[i] = 0; st.du[i] = 1 + 3 * rnd(st);
  }
}

function world(st, dt) {
  const v = VROW * st.ks[1], om = exp(log(5) * st.ks[2]), prog = st.ks[3] * 10;
  st.t += dt;
  for (let i = 0; i < NS; i++) stepStrand(st, i, dt, v, om, prog);
}

// ---- update -----------------------------------------------------------------
export function update(dt, input, params) {
  if (!params.st) setup(params);
  const st = params.st, kv = (input && input.knobValues) || [0, 2, 0, 0.06];
  st.k = [cl(kv[0], 0, 1), cl(kv[1], 0.5, 3), cl(kv[2], -1, 1), cl(kv[3], 0, 0.1)];
  const d = cl(dt || 0, 0, 0.1);
  if (!st.init) {
    st.init = true;
    st.ks = st.k.slice();
    // the strands have been cycling for a minute before the first frame, each at its own stage
    for (let f = 0; f < 1800; f++) world(st, 1 / 30);
  }
  const a = 1 - exp(-d / 0.3);
  st.ks[0] = st.k[0];
  for (let q = 1; q < 4; q++) st.ks[q] += (st.k[q] - st.ks[q]) * a;
  if (d > 0) world(st, d);
}

// ---- draw -------------------------------------------------------------------
const R = new Float32Array(W * H), Gc = new Float32Array(W * H), B = new Float32Array(W * H);
const NL = 128;                              // age lookup for the daughter colour, a quarter second a step
const lutR = new Float32Array(NS * NL), lutG = new Float32Array(NS * NL), lutB = new Float32Array(NS * NL);
const lavS = new Float32Array(NS * 3), gainS = new Float32Array(NS);

export function draw(display, params) {
  const st = params.st;
  if (!st) return;
  if (!st.init) update(0, { knobValues: st.k }, params);
  const hue = st.ks[0], t = st.t;
  const vrow = VROW * st.ks[1];

  hsv(0.83 + hue, 0.8, 0.05); const g0 = cr, g1 = cg, g2 = cb;
  hsv(0.16 + hue, 0.22, 1.0); const hot = [cr, cg, cb];
  hsv(0.88 + hue, 0.8, 1.0); const mag = [cr, cg, cb];
  // every strand drifts slowly in brightness and in tint, each on its own periods, so no two minutes look alike
  for (let s = 0; s < NS; s++) {
    const ho = hue + DH * sin(TAU * t / st.pb[s] + st.qb[s]);
    gainS[s] = 1 + DG * sin(TAU * t / st.pa[s] + st.qa[s]);
    hsv(0.73 + ho, 0.52, 0.9); lavS[3 * s] = cr; lavS[3 * s + 1] = cg; lavS[3 * s + 2] = cb;
    for (let n = 0; n < NL; n++) {
      const age = n * 0.25;
      const mix = 1 - exp(-age / 9);
      hsv(0.27 - 0.185 * mix + ho, 0.8 + 0.1 * mix, 0.86);
      const hb = exp(-age / 1.1) * 0.8, q = s * NL + n;
      lutR[q] = cr + (hot[0] - cr) * hb; lutG[q] = cg + (hot[1] - cg) * hb; lutB[q] = cb + (hot[2] - cb) * hb;
    }
  }
  for (let i = 0; i < W * H; i++) { R[i] = g0; Gc[i] = g1; B[i] = g2; }

  const su = 0.9, sd = 0.55;
  const iu = 1 / (2 * su * su), id = 1 / (2 * sd * sd);
  for (let s = 0; s < NS; s++) {
    const xc = PITCH * (s + 0.5), ph = st.ph[s], tm = st.tm[s], o = s * G, gn = gainS[s];
    const lav = [lavS[3 * s], lavS[3 * s + 1], lavS[3 * s + 2]];
    const xa = max(0, floor(xc - PITCH / 2 - 1)), xb = min(W - 1, ceil(xc + PITCH / 2 + 1));
    // how far the strand has gone in the splitting, and the colour it is moving toward
    const yc = st.yc[s];
    const breathe = ph === 2 ? 1.06 + 0.16 * sin(TAU * tm / 2.7 + st.br[s]) : ph === 3 ? 1.06 : 1;
    const vr = vrow * st.mu[s];
    for (let y = 0; y < H; y++) {
      for (let sub = 0; sub < 2; sub++) {
        const ys = y + 0.25 + 0.5 * sub;
        const cap = 0.5 * sstep(Y0 - 1.5, Y0 + 0.4, ys) * sstep(Y1 + 1.5, Y1 - 0.4, ys);
        if (cap <= 0) continue;
        const k = cl(floor((ys - Y0) / CELL), 0, G - 1);
        // the two daughters snap together in a wave that runs out from one point of the strand
        const fr = ph === 3 ? tm * 80 - abs(ys - yc) : -1;
        const split = ph === 3 ? sstep(0, 22, fr) : 0;
        const pulse = ph === 3 ? 0.55 * exp(-(fr - 7) * (fr - 7) / 40) : 0;
        const rtv = ph === 0 ? -1 : st.rt[o + k];
        if (rtv < 0) {
          // not copied yet: one soft lavender line, two LEDs wide
          const a = cap * gn * (ph === 0 ? 0.9 + 0.1 * sin(TAU * tm / 3.1 + st.br[s]) : 1);
          for (let x = xa; x <= xb; x++) {
            const dx = x + 0.5 - xc, w = a * exp(-dx * dx * iu);
            const p = y * W + x;
            R[p] += w * lav[0]; Gc[p] += w * lav[1]; B[p] += w * lav[2];
          }
        } else {
          const age = t - rtv;
          const dist = age * vr;
          const op = WMAX * (1 - exp(-dist / LW)) * (1 - split);
          const ln = s * NL + min(NL - 1, floor(age * 4));
          // two daughters, the same weight as the one line they came from when they lie together
          const nrm = 1 / (1 + exp(-op * op * id * 0.5));
          const lumen = (0.05 + 0.24 * exp(-age / 6)) * sstep(0.5, 2.5, op);
          const a = cap * 1.2 * (1 + 0.6 * (gn - 1)) * breathe * nrm * (1 - split);
          const lr = lutR[ln], lg = lutG[ln], lb = lutB[ln];
          const au = cap * gn * split, ap = cap * pulse;
          for (let x = xa; x <= xb; x++) {
            const dx = x + 0.5 - xc, d1 = dx - 0.5 * op, d2 = dx + 0.5 * op;
            // between the two lie a faint lumen, so an eye reads as a lens and not as two wires
            const w = a * (exp(-d1 * d1 * id) + exp(-d2 * d2 * id) + lumen * (1 - sstep(0.4 * op, 0.5 * op + 0.2, abs(dx))));
            const p = y * W + x;
            const wu = au * exp(-dx * dx * iu) + ap * exp(-dx * dx * iu * 0.5);
            R[p] += w * lr + wu * lav[0] + 0.3 * wu * hot[0]; Gc[p] += w * lg + wu * lav[1] + 0.3 * wu * hot[1]; B[p] += w * lb + wu * lav[2] + 0.3 * wu * hot[2];
          }
        }
      }
    }
  }

  // forks: a little white flame on the tip of every one
  for (let s = 0; s < NS; s++) {
    if (st.ph[s] !== 1) continue;
    const xc = PITCH * (s + 0.5), e = s * MAXE;
    for (let q = 0; q < st.ne[s]; q++) {
      const f = st.ea[e + q];
      for (let side = 0; side < 2; side++) {
        if (!(f & (1 << side))) continue;
        const pos = side ? st.er[e + q] : st.el[e + q];
        const yy = Y0 + pos * CELL;
        sprite(xc, yy, 1.1, 0.5, hot);
      }
    }
  }
  // origin and termination flashes
  for (let n = 0; n < NF; n++) {
    const s = st.fs[n];
    if (s < 0) continue;
    const age = t - st.ft[n];
    if (age > 1.2) { st.fs[n] = -1; continue; }
    const xc = PITCH * (s + 0.5);
    if (st.fk[n] === 0) sprite(xc, st.fy[n], 1.6, 0.95 * exp(-age / 0.3), mag);
    else sprite(xc, st.fy[n], 1.2, 0.7 * exp(-age / 0.35), hot);
  }

  for (let p = 0; p < W * H; p++) {
    const y = floor(p / W), x = p - y * W;
    display.setPixel(x, y, tone(R[p]), tone(Gc[p]), tone(B[p]));
  }
}

function sprite(x, y, sg, amp, col) {
  const rad = ceil(sg * 2.6), inv = 1 / (2 * sg * sg);
  const x0 = max(0, floor(x - rad)), x1 = min(W - 1, ceil(x + rad));
  const y0 = max(0, floor(y - rad)), y1 = min(H - 1, ceil(y + rad));
  for (let yy = y0; yy <= y1; yy++) {
    const dy = yy + 0.5 - y;
    for (let xx = x0; xx <= x1; xx++) {
      const dx = xx + 0.5 - x, w = amp * exp(-(dx * dx + dy * dy) * inv);
      const p = yy * W + xx;
      R[p] += w * col[0]; Gc[p] += w * col[1]; B[p] += w * col[2];
    }
  }
}

// a soft shoulder, so a bright head saturates into its own colour and no channel passes about 200
function tone(v) {
  if (v <= 0) return 0;
  const o = v <= 0.6 ? v : 0.6 + 0.4 * (1 - exp(-(v - 0.6) / 0.4));
  return Math.round(255 * 0.78 * o);
}
