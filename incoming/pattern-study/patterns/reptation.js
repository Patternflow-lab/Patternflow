// ===== Patternflow pattern =====
// Title:   Reptation
// Family:  reptation
// Idea:    Long glowing chains crawl through the gaps of a gel of fixed steel posts, each body following its head's path exactly like a snake in a tube, sliding back and forth along its own contour with head and tail swapping whenever it reverses, drifting and stretching along a field when there is one, and leaving a faint ghost of its old tube behind.
// Author:  patternflow-lab
// Date:    2026-12-01
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: the reptation model of entangled polymer motion (Pierre-Gilles de Gennes, 1971; Masao Doi and Sam Edwards, 1978), biased reptation under a field as in gel electrophoresis (Lumpkin and Zimm, 1982; Slater and Noolandi, 1985), and field-inversion electrophoresis (Carle, Frank and Olson, 1986)
// Round:   309
// ===============================
// @matrix 64x128
// @knobs Hue=0..1, Speed=0.2..3, Mesh=-3..1, Field=-0.12..0.12
//
// Knob 1: Hue. Turns the colours of the chains round the wheel together, one full turn over the range. At 0 the chains run from azure at the tail through teal and green to a gold head, each a little off the others, and all of them drift a tenth of the wheel either way over a minute or so.
// Knob 2: Speed. 0.2 to 3, opening at 2. How fast a chain slides along its own contour, a mean of about 4 LEDs a second at 0.2, 7 at the opening and 9 at 3. Slow, the chains hang in their tubes and only the beads on them creep; fast, they shoot through a gap and turn round.
// Knob 3: Mesh. -3 to 1, opening at 0. How fine the gel is, five casts of posts a step apart: 16 LEDs between posts and 4 chains at -3, 12.8 and 4 at -2, 10.7 and 5 at -1, 9.1 and 6 at the opening, 8 and 7 at 1. Tight, the tubes kink at every post; loose, a chain sweeps through wide pores. The gel is cast again when the knob crosses a step.
// Knob 4: Field. -0.12 to 0.12, opening at 0.06. The strength and direction of the electric field along the panel, down at the positive end and up at the negative. At 0 the chains only diffuse and swap head and tail; at the ends they drift one way, 2 to 4 LEDs a second (about 1.4 at the opening), stretch out along the field and flare at the head as it pushes into each new gap. The field eases and turns back for a couple of seconds now and then.

const W = 64, H = 128, NPX = W * H;
const { floor, ceil, min, max, abs, exp, log, sqrt, sin, cos, tanh, pow, PI } = Math;
const TAU = 2 * PI;
const cl = (v, a, b) => (v < a ? a : v > b ? b : v);
const sstep = (a, b, x) => {
  const t = cl((x - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};
const f32 = (n) => new Float32Array(n);
const mod = (a, n) => ((a % n) + n) % n;

// the five casts of the gel: posts across, posts down, chains, and the contour of a chain in LEDs
const LEVELS = [
  { nx: 4, ny: 10, nch: 4, len: 70 },
  { nx: 5, ny: 12, nch: 4, len: 80 },
  { nx: 6, ny: 14, nch: 5, len: 72 },
  { nx: 7, ny: 16, nch: 6, len: 68 },
  { nx: 8, ny: 18, nch: 7, len: 64 },
];
const MAXN = 64;         // pores a chain may hold
const MAXP = 900;        // points of the sampled path
const DS = 0.75;         // LEDs between sampled points
const PAD = 1.5;         // LEDs before the gap at which an end reaches for the next pore
const HYS = 2.5;         // LEDs an end must back off before the pore behind it is let go
const SIG = 6.2;         // LEDs a second, the spread of a chain's sliding speed at Speed 5
const TAUV = 1.4;       // seconds a chain keeps its sliding direction
const VD = 14;           // LEDs a second a straight chain drifts along a full field
const KAP = 2.3;         // how hard the field bends the choice of the next pore
const PERSIST = 0.6;     // weight of turning the same way twice in a row
const TAUG = 2.7;        // seconds a ghost tube takes to fade by a factor of e

// ---- random ----
function rnd(st) {
  let t = (st.rs = (st.rs + 0x6d2b79f5) >>> 0);
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}
const gs = (st) => sqrt(-2 * log(rnd(st) + 1e-12)) * cos(TAU * rnd(st));

function hash2(ix, iy, sd) {
  let h = Math.imul(ix, 374761393) ^ Math.imul(iy, 668265263) ^ Math.imul(sd, 1442695041);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}
function vnoise(x, y, sd) {
  const ix = floor(x), iy = floor(y), fx = x - ix, fy = y - iy;
  const ux = fx * fx * (3 - 2 * fx), uy = fy * fy * (3 - 2 * fy);
  const a = hash2(ix, iy, sd), b = hash2(ix + 1, iy, sd), c = hash2(ix, iy + 1, sd), d = hash2(ix + 1, iy + 1, sd);
  return a + (b - a) * ux + (c - a) * uy + (a - b - c + d) * ux * uy;
}

// ---- colour ----
let cr = 0, cg = 0, cb = 0;
function hsv(h, s, v) {
  const f = (n) => { const k = (n + (h - floor(h)) * 6) % 6; return v * (1 - s * cl(min(k, 4 - k), 0, 1)); };
  cr = f(5); cg = f(3); cb = f(1);
}

// ---- the gel: posts on a staggered lattice, the pores between them the triangles of it ----
// post (i, j) of a torus nx wide and ny tall, i and j counted without wrapping
let PXo = 0, PYo = 0;
function post(st, i, j) {
  const nx = st.nx, ny = st.ny, ii = mod(i, nx), jj = mod(j, ny), k = jj * nx + ii;
  PXo = (ii + 0.5 * (jj & 1)) * st.sx + st.jx[k] + ((i - ii) / nx) * W;
  PYo = (jj + 0.5) * st.sy + st.jy[k] + ((j - jj) / ny) * H;
}
// the centre of pore (ci, cj, t); t 0 has its edge on row cj, t 1 on row cj + 1
let CXo = 0, CYo = 0;
function centroid(st, ci, cj, t) {
  const p = cj & 1, a = t === 0 ? ci : ci + 1, b = t === 0 ? ci + 1 : ci + p, c = t === 0 ? ci + p : ci + p + 1;
  let x = 0, y = 0;
  post(st, a, cj); x += PXo; y += PYo;
  post(st, b, t === 0 ? cj : cj + 1); x += PXo; y += PYo;
  post(st, c, cj + 1); x += PXo; y += PYo;
  CXo = x / 3; CYo = y / 3;
}
// the three pores that share an edge with this one, as (ci, cj, t) triples in NB
const NB = new Int32Array(9);
function nbs(ci, cj, t) {
  const p = mod(cj, 2);
  if (t === 0) {
    NB[0] = ci - 1 + p; NB[1] = cj - 1; NB[2] = 1;
    NB[3] = ci - 1; NB[4] = cj; NB[5] = 1;
    NB[6] = ci; NB[7] = cj; NB[8] = 1;
  } else {
    NB[0] = ci; NB[1] = cj; NB[2] = 0;
    NB[3] = ci + 1; NB[4] = cj; NB[5] = 0;
    NB[6] = ci + p; NB[7] = cj + 1; NB[8] = 0;
  }
}
const key = (st, ci, cj, t) => (mod(ci, st.nx) * st.ny + mod(cj, st.ny)) * 2 + t;

// ---- a chain: the pores it threads, and the smooth path through their centres ----
function newChain(id) {
  return {
    id, n: 0, ci: new Int32Array(MAXN), cj: new Int32Array(MAXN), ct: new Int32Array(MAXN),
    pts: f32(MAXP * 2), cum: f32(MAXP), np: 0, J: f32(MAXN),
    a0: 0, L: 80, v: 0, blk: 0, dsm: 0, ph1: 0, ph2: 0, off: 0, fl0: 0, fl1: 0, sh: 0,
  };
}
const TX = new Float64Array(MAXN), TY = new Float64Array(MAXN);
function pushPt(ch, x, y) {
  const k = ch.np++;
  ch.pts[2 * k] = x; ch.pts[2 * k + 1] = y;
  ch.cum[k] = k ? ch.cum[k - 1] + sqrt((x - ch.pts[2 * k - 2]) ** 2 + (y - ch.pts[2 * k - 1]) ** 2) : 0;
}
// the path runs from the centre of the first pore to the middle of the gap, then a quadratic arc round every
// pore's centre from gap to gap, so it crosses each gap at its middle and bends away from every post
function buildPath(st, ch) {
  const n = ch.n;
  for (let k = 0; k < n; k++) { centroid(st, ch.ci[k], ch.cj[k], ch.ct[k]); TX[k] = CXo; TY[k] = CYo; }
  ch.np = 0;
  let mx = (TX[0] + TX[1]) / 2, my = (TY[0] + TY[1]) / 2;
  let m = max(1, ceil(sqrt((mx - TX[0]) ** 2 + (my - TY[0]) ** 2) / DS));
  for (let i = 0; i <= m; i++) pushPt(ch, TX[0] + ((mx - TX[0]) * i) / m, TY[0] + ((my - TY[0]) * i) / m);
  ch.J[0] = ch.cum[ch.np - 1];
  for (let k = 1; k < n - 1; k++) {
    const nx2 = (TX[k] + TX[k + 1]) / 2, ny2 = (TY[k] + TY[k + 1]) / 2;
    const len = sqrt((TX[k] - mx) ** 2 + (TY[k] - my) ** 2) + sqrt((nx2 - TX[k]) ** 2 + (ny2 - TY[k]) ** 2);
    m = max(2, ceil((len * 0.95) / DS));
    for (let i = 1; i <= m; i++) {
      const u = i / m, a = (1 - u) * (1 - u), b = 2 * u * (1 - u), c = u * u;
      pushPt(ch, a * mx + b * TX[k] + c * nx2, a * my + b * TY[k] + c * ny2);
    }
    mx = nx2; my = ny2;
    ch.J[k] = ch.cum[ch.np - 1];
  }
  const ex = TX[n - 1], ey = TY[n - 1];
  m = max(1, ceil(sqrt((ex - mx) ** 2 + (ey - my) ** 2) / DS));
  for (let i = 1; i <= m; i++) pushPt(ch, mx + ((ex - mx) * i) / m, my + ((ey - my) * i) / m);
}
let AX = 0, AY = 0;
// the point of the path at arc length a
function at(ch, a) {
  const np = ch.np, cum = ch.cum, pts = ch.pts;
  if (a <= 0) { AX = pts[0]; AY = pts[1]; return; }
  if (a >= cum[np - 1]) { AX = pts[2 * np - 2]; AY = pts[2 * np - 1]; return; }
  let lo = 0, hi = np - 1;
  while (hi - lo > 1) { const mid = (lo + hi) >> 1; if (cum[mid] <= a) lo = mid; else hi = mid; }
  const f = (a - cum[lo]) / (cum[hi] - cum[lo] + 1e-9);
  AX = pts[2 * lo] + (pts[2 * hi] - pts[2 * lo]) * f;
  AY = pts[2 * lo + 1] + (pts[2 * hi + 1] - pts[2 * lo + 1]) * f;
}

// reach for a free pore next to one end of the chain and thread it. end 1 is the head side, 0 the other.
const CAND = new Int32Array(9), CW = new Float64Array(3);
function extend(st, ch, end) {
  const n = ch.n;
  if (n >= MAXN - 1) return false;
  const k = end ? n - 1 : 0, q = end ? n - 2 : 1;
  const ci = ch.ci[k], cj = ch.cj[k], ct = ch.ct[k];
  nbs(ci, cj, ct);
  centroid(st, ci, cj, ct);
  const ex = CXo, ey = CYo;
  centroid(st, ch.ci[q], ch.cj[q], ch.ct[q]);
  const px = CXo, py = CYo, hx = ex - px, hy = ey - py;
  let pt = 0;
  if (n >= 3) {
    const r = end ? n - 3 : 2;
    centroid(st, ch.ci[r], ch.cj[r], ch.ct[r]);
    const c = (px - CXo) * hy - (py - CYo) * hx;
    pt = c > 0 ? 1 : -1;
  }
  let m = 0, ws = 0;
  for (let s = 0; s < 3; s++) {
    const a = NB[s * 3], b = NB[s * 3 + 1], t = NB[s * 3 + 2];
    if (a === ch.ci[q] && b === ch.cj[q] && t === ch.ct[q]) continue;
    if (st.owner[key(st, a, b, t)] >= 0) continue;
    centroid(st, a, b, t);
    const dx = CXo - ex, dy = CYo - ey, len = sqrt(dx * dx + dy * dy) + 1e-9;
    const turn = hx * dy - hy * dx > 0 ? 1 : -1;
    const w = (turn === pt ? PERSIST : 1) * exp((KAP * st.ef * dy) / len);
    CAND[m * 3] = a; CAND[m * 3 + 1] = b; CAND[m * 3 + 2] = t; CW[m] = w; ws += w; m++;
  }
  if (m === 0) return false;
  let r = rnd(st) * ws, s = 0;
  while (s < m - 1 && r > CW[s]) { r -= CW[s]; s++; }
  const a = CAND[s * 3], b = CAND[s * 3 + 1], t = CAND[s * 3 + 2];
  st.owner[key(st, a, b, t)] = ch.id;
  if (end) {
    ch.ci[n] = a; ch.cj[n] = b; ch.ct[n] = t; ch.n = n + 1;
    buildPath(st, ch);
    ch.fl1 = 1;
  } else {
    const j0 = ch.J[0];
    ch.ci.copyWithin(1, 0, n); ch.cj.copyWithin(1, 0, n); ch.ct.copyWithin(1, 0, n);
    ch.ci[0] = a; ch.cj[0] = b; ch.ct[0] = t; ch.n = n + 1;
    buildPath(st, ch);
    const d = ch.J[1] - j0;
    ch.a0 += d; ch.sh += d;
    ch.fl0 = 1;
  }
  return true;
}
// let go of the pore at the tail end, or at the head end
function trim(st, ch, end) {
  const n = ch.n;
  if (end) {
    const k = n - 1;
    st.owner[key(st, ch.ci[k], ch.cj[k], ch.ct[k])] = -1;
    ch.n = n - 1;
    buildPath(st, ch);
  } else {
    st.owner[key(st, ch.ci[0], ch.cj[0], ch.ct[0])] = -1;
    const j1 = ch.J[1];
    ch.ci.copyWithin(0, 1, n); ch.cj.copyWithin(0, 1, n); ch.ct.copyWithin(0, 1, n);
    ch.n = n - 1;
    buildPath(st, ch);
    const d = ch.J[0] - j1;
    ch.a0 += d; ch.sh += d;
  }
}
// bring a chain that has drifted whole periods away back to the lattice's own coordinates
function renorm(st, ch) {
  const mid = ch.n >> 1, si = floor(ch.ci[mid] / st.nx) * st.nx, sj = floor(ch.cj[mid] / st.ny) * st.ny;
  if (si === 0 && sj === 0) return;
  for (let k = 0; k < ch.n; k++) { ch.ci[k] -= si; ch.cj[k] -= sj; }
  buildPath(st, ch);
}

// ---- seeding ----
function seedChain(st, ch, len) {
  const nx = st.nx, ny = st.ny;
  for (let tries = 0; tries < 80; tries++) {
    const ci = floor(rnd(st) * nx), cj = floor(rnd(st) * ny), ct = floor(rnd(st) * 2);
    if (st.owner[key(st, ci, cj, ct)] >= 0) continue;
    nbs(ci, cj, ct);
    const open = [];
    for (let s = 0; s < 3; s++) if (st.owner[key(st, NB[s * 3], NB[s * 3 + 1], NB[s * 3 + 2])] < 0) open.push(s);
    if (!open.length) continue;
    const s = open[floor(rnd(st) * open.length)], b0 = NB[s * 3], b1 = NB[s * 3 + 1], b2 = NB[s * 3 + 2];
    ch.n = 2; ch.sh = 0;
    ch.ci[0] = ci; ch.cj[0] = cj; ch.ct[0] = ct;
    ch.ci[1] = b0; ch.cj[1] = b1; ch.ct[1] = b2;
    st.owner[key(st, ci, cj, ct)] = ch.id; st.owner[key(st, b0, b1, b2)] = ch.id;
    ch.L = len; ch.a0 = 0;
    buildPath(st, ch);
    let ok = true;
    for (let g = 0; g < 80 && ch.J[ch.n - 2] - ch.J[0] - 2 * PAD - len < 6; g++) {
      const end = rnd(st) < 0.5 ? 1 : 0;
      if (!extend(st, ch, end) && !extend(st, ch, 1 - end)) { ok = false; break; }
    }
    if (ok) {
      const slack = ch.J[ch.n - 2] - ch.J[0] - 2 * PAD - len;
      ch.a0 = ch.J[0] + PAD + 0.5 + rnd(st) * max(0, slack - 1);
      return true;
    }
    for (let k = 0; k < ch.n; k++) st.owner[key(st, ch.ci[k], ch.cj[k], ch.ct[k])] = -1;
    ch.n = 0;
  }
  return false;
}

// cast the gel at a level: posts, their jitter, the ground, and the chains
function castGel(st, lv) {
  const L = LEVELS[lv];
  st.lv = lv; st.nx = L.nx; st.ny = L.ny; st.sx = W / L.nx; st.sy = H / L.ny;
  const np = L.nx * L.ny;
  st.jx = f32(np); st.jy = f32(np); st.pb = f32(np);
  const amp = 0.13 * st.sx;
  for (let k = 0; k < np; k++) { st.jx[k] = (rnd(st) - 0.5) * 2 * amp; st.jy[k] = (rnd(st) - 0.5) * 2 * amp; st.pb[k] = 0.85 + 0.3 * rnd(st); }
  st.owner = new Int16Array(np * 2).fill(-1);
  st.GR.fill(0); st.GG.fill(0); st.GB.fill(0);
  st.ch = [];
  for (let c = 0; c < L.nch; c++) {
    const ch = newChain(c);
    ch.ph1 = rnd(st) * TAU; ch.ph2 = rnd(st) * TAU;
    ch.off = ((c + 0.5) / L.nch - 0.5) * 0.2 + (rnd(st) - 0.5) * 0.03;
    ch.v = (rnd(st) - 0.5) * 6;
    let len = L.len * (0.88 + 0.24 * rnd(st));
    let ok = seedChain(st, ch, len);
    for (let g = 0; g < 6 && !ok; g++) { len *= 0.9; ok = seedChain(st, ch, len); }
    if (ok) st.ch.push(ch);
  }
  for (let k = 0; k < st.ch.length; k++) st.ch[k].id = k;
  for (let i = 0; i < st.owner.length; i++) st.owner[i] = -1;
  for (const ch of st.ch) for (let k = 0; k < ch.n; k++) st.owner[key(st, ch.ci[k], ch.cj[k], ch.ct[k])] = ch.id;
  // the posts as they are drawn, wrapped onto the panel
  st.posts = [];
  for (let j = 0; j < L.ny; j++)
    for (let i = 0; i < L.nx; i++) { post(st, i, j); st.posts.push([PXo, PYo, st.pb[j * L.nx + i], rnd(st) * TAU, 0.17 + 0.3 * rnd(st)]); }
  buildGround(st);
}

function buildGround(st) {
  const { GND } = st;
  for (let y = 0, i = 0; y < H; y++) {
    for (let x = 0; x < W; x++, i++) {
      const m = 0.9 + 0.2 * (0.6 * vnoise(x * 0.07, y * 0.05, 11) + 0.4 * vnoise(x * 0.17, y * 0.13, 12));
      GND[i] = m * (0.96 + 0.08 * sin(y * 0.031 + 1.1));
    }
  }
}

// ---- stamping the ghost tubes ----
function stampGhost(st, ch, lo, hi) {
  if (hi - lo < 0.05) return;
  hsv(0.56 + st.k1 + st.hw + ch.off, 0.52, 0.72);
  const gr = cr, gg = cg, gb = cb, { GR, GG, GB } = st;
  for (let a = lo; a <= hi + 1e-6; a += 0.6) {
    at(ch, a);
    const x0 = floor(AX - 2), x1 = floor(AX + 2), y0 = floor(AY - 2), y1 = floor(AY + 2);
    for (let y = y0; y <= y1; y++) {
      const yy = mod(y, H);
      for (let x = x0; x <= x1; x++) {
        const dx = x + 0.5 - AX, dy = y + 0.5 - AY, c = cl((1.9 - sqrt(dx * dx + dy * dy)) / 1.2, 0, 1);
        if (c <= 0) continue;
        const i = yy * W + mod(x, W);
        if (c * gr > GR[i]) GR[i] = c * gr;
        if (c * gg > GG[i]) GG[i] = c * gg;
        if (c * gb > GB[i]) GB[i] = c * gb;
      }
    }
  }
}

// ---- the world ----
function stepChain(st, ch, h) {
  const hs = h * st.sp, L = ch.L;
  at(ch, ch.a0); const yb = AY;
  at(ch, ch.a0 + L); const ya = AY;
  const mu = st.ef * VD * tanh((5 * (ya - yb)) / L) * st.sp * exp(-ch.blk / 0.9);
  const a = exp(-hs / TAUV);
  ch.v = mu + (ch.v - mu) * a + SIG * st.sp * sqrt(1 - a * a) * gs(st) * (1 - 0.3 * abs(st.e));
  ch.v = cl(ch.v, -4 * SIG * st.sp, 4 * SIG * st.sp);
  ch.sh = 0;
  const old0 = ch.a0;
  ch.a0 += ch.v * h;
  let g = 0, hit = false;
  while (ch.a0 + L > ch.J[ch.n - 2] - PAD && g++ < 3) {
    if (!extend(st, ch, 1)) {
      ch.a0 = ch.J[ch.n - 2] - PAD - L;
      if (ch.v > 0) ch.v *= -0.5;
      hit = true;
      break;
    }
  }
  g = 0;
  while (ch.a0 < ch.J[0] + PAD && g++ < 3) {
    if (!extend(st, ch, 0)) {
      ch.a0 = ch.J[0] + PAD;
      if (ch.v < 0) ch.v *= -0.5;
      hit = true;
      break;
    }
  }
  while (ch.n > 4 && ch.a0 > ch.J[1] + HYS) trim(st, ch, 0);
  while (ch.n > 4 && ch.a0 + L < ch.J[ch.n - 3] - HYS) trim(st, ch, 1);
  // a chain that keeps butting a closed gap loses its push for a while, so a jam can come undone
  ch.blk = hit ? min(ch.blk + hs, 6) : max(0, ch.blk - hs * 2);
  renorm(st, ch);
  // the tube it leaves behind
  const o0 = old0 + ch.sh, o1 = o0 + L, n0 = ch.a0, n1 = n0 + L;
  if (n0 > o0) stampGhost(st, ch, o0, n0);
  if (n1 < o1) stampGhost(st, ch, n1, o1);
  ch.dsm += (tanh(ch.v / (2.2 * st.sp + 0.5)) - ch.dsm) * (1 - exp(-h / 0.35));
  const f = exp(-h / 0.42);
  ch.fl0 *= f; ch.fl1 *= f;
}

function stepWorld(st, h) {
  const { GR, GG, GB } = st;
  // the field is not held steady: now and then it eases and turns back for a couple of seconds, as in
  // field-inversion gel electrophoresis, so a jam of chains pushing on each other comes undone
  const raw = 0.55 * sin((TAU * st.t) / 8.3) + 0.45 * sin((TAU * st.t) / 5.9 + 1.3);
  st.ef = st.e * (1 - 1.8 * sstep(0.3, 0.75, raw));
  const dec = exp(-h / TAUG);
  for (let i = 0; i < NPX; i++) { GR[i] *= dec; GG[i] *= dec; GB[i] *= dec; }
  for (const ch of st.ch) stepChain(st, ch, h);
  st.t += h;
  // the colours wander slowly round their opening hue, two periods that never meet
  const u = TAU * (st.t - st.t0);
  st.hw = 0.14 * sin(u / 41) + 0.09 * sin(u / 27);
}

export function setup(params) {
  const st = {
    init: false, t: 0, t0: 0, hw: 0, rs: (Math.random() * 4294967296) >>> 0,
    k: [0, 2, 0, 0.06], k1: 0, sp: 1, e: 0.5, ef: 0.5, lv: -1, want: 3, fade: 1,
    nx: 6, ny: 14, sx: 0, sy: 0, jx: null, jy: null, pb: null, owner: null, ch: [], posts: [],
    GND: f32(NPX), GR: f32(NPX), GG: f32(NPX), GB: f32(NPX),
    R: f32(NPX), G: f32(NPX), B: f32(NPX), TA: f32(NPX), TR: f32(NPX), TG: f32(NPX), TB: f32(NPX),
    LR: f32(NPX), LG: f32(NPX), LB: f32(NPX),
  };
  params.st = st;
}

function warm(st) {
  for (let f = 0; f < 780; f++) stepWorld(st, 1 / 30);
}

export function update(dt, input, params) {
  if (!params.st) setup(params);
  const st = params.st, kv = (input && input.knobValues) || [0, 2, 0, 0.06];
  st.k = [cl(kv[0], 0, 1), cl(kv[1], 0.2, 3), cl(kv[2], -3, 1), cl(kv[3], -0.12, 0.12)];
  st.k1 = st.k[0];
  const d = cl(dt || 0, 0, 0.1);
  const spT = 0.85 + 0.55 * pow(st.k[1] / 2, 1.2), eT = st.k[3] / 0.12;
  st.want = cl(floor(st.k[2] + 3.5), 0, 4);
  if (!st.init) {
    st.init = true;
    st.sp = spT; st.e = eT;
    castGel(st, st.want);
    warm(st);
    st.t0 = st.t; st.hw = 0;
    st.fade = 1;
  } else {
    st.sp += (spT - st.sp) * (1 - exp(-d / 0.3));
    st.e += (eT - st.e) * (1 - exp(-d / 0.45));
    if (st.want !== st.lv) {
      st.fade -= d / 0.3;
      if (st.fade <= 0) { castGel(st, st.want); warm(st); st.fade = 0; }
    } else if (st.fade < 1) st.fade = min(1, st.fade + d / 0.7);
  }
  if (d > 0) stepWorld(st, d);
}

// ---- drawing ----
const sq = (v) => v * v;
const LUT = f32(64 * 3);

export function draw(display, params) {
  const st = params.st;
  if (!st) return;
  if (!st.init) update(0, { knobValues: st.k }, params);
  const { R, G, B, TA, TR, TG, TB, LR, LG, LB, GND, GR, GG, GB } = st;
  const k1 = st.k1, t = st.t;

  // the gel and the ghost tubes: a haze that drifts across the panel, two slow layers going different ways,
  // the one making it brighter and darker, the other leaning it between azure and indigo
  for (let j = 0; j < 64; j++) {
    hsv(0.63 + 0.08 * k1 + 0.14 * (j / 63 - 0.5), 0.74, 0.23);
    LUT[j * 3] = cr; LUT[j * 3 + 1] = cg; LUT[j * 3 + 2] = cb;
  }
  for (let y = 0, i = 0; y < H; y++) {
    for (let x = 0; x < W; x++, i++) {
      const n1 = vnoise((x + 2 * t) * 0.04, (y - 1.3 * t) * 0.03, 21), n2 = vnoise((x - 1.1 * t) * 0.055, (y + 1.7 * t) * 0.045, 22);
      const n3 = vnoise((x + 0.8 * t) * 0.09, (y + 1.5 * t) * 0.08, 23);
      const gnd = GND[i] * (-0.2 + 2.4 * (0.45 * n1 + 0.33 * n2 + 0.22 * n3)), j = floor(cl(n2, 0, 0.999) * 64) * 3;
      R[i] = LUT[j] * gnd + GR[i] * 0.8; G[i] = LUT[j + 1] * gnd + GG[i] * 0.8; B[i] = LUT[j + 2] * gnd + GB[i] * 0.8;
      TA[i] = 0; TR[i] = 0; TG[i] = 0; TB[i] = 0; LR[i] = 0; LG[i] = 0; LB[i] = 0;
    }
  }

  // the posts, dim steel
  hsv(0.6 + 0.1 * k1, 0.28, 0.7);
  const s0 = cr, s1 = cg, s2 = cb, rp = 1.0 + 0.04 * st.sx;
  for (const p of st.posts) {
    const sh = p[2] * (0.55 + 0.45 * sin(t * p[4] + p[3]));
    const x0 = floor(p[0] - 2.6), x1 = floor(p[0] + 2.6), y0 = floor(p[1] - 2.6), y1 = floor(p[1] + 2.6);
    for (let y = y0; y <= y1; y++) {
      const yy = mod(y, H);
      for (let x = x0; x <= x1; x++) {
        const dx = x + 0.5 - p[0], dy = y + 0.5 - p[1], d = sqrt(dx * dx + dy * dy), c = cl((rp + 0.55 - d) / 1.1, 0, 1);
        if (c <= 0) continue;
        const i = yy * W + mod(x, W), lit = sh * (0.8 + 0.5 * Math.exp(-(sq(dx + 0.5) + sq(dy + 0.5)) / 1.4));
        R[i] += (s0 * lit - R[i]) * c; G[i] += (s1 * lit - G[i]) * c; B[i] += (s2 * lit - B[i]) * c;
      }
    }
  }

  // the chains: strokes 3 LEDs thick from a cool tail to a warm head, beads on them that slide with the body
  for (const ch of st.ch) {
    const L = ch.L, dm = (ch.dsm + 1) / 2, hb = 0.55 + k1 + st.hw + ch.off;
    let k = 0;
    for (let xi = 0; xi <= L + 1e-6; xi += 0.55, k++) {
      const u = xi / L, wv = (1 - u) * (1 - dm) + u * dm, w = wv * wv * (3 - 2 * wv);
      hsv(hb + 0.04 * (1 - w) - 0.44 * pow(w, 3), 0.92 - 0.5 * pow(w, 3), 0.55 + 0.45 * pow(w, 0.7));
      const bead = 0.76 + 0.15 * sin(xi * 0.69 + ch.ph1) + 0.09 * sin(xi * 1.13 + ch.ph2);
      const r = cr * bead, g = cg * bead, b = cb * bead;
      at(ch, ch.a0 + xi);
      const px = AX, py = AY;
      const x0 = floor(px - 2), x1 = floor(px + 2), y0 = floor(py - 2), y1 = floor(py + 2);
      for (let y = y0; y <= y1; y++) {
        const yy = mod(y, H);
        for (let x = x0; x <= x1; x++) {
          const cov = cl((2.05 - sqrt(sq(x + 0.5 - px) + sq(y + 0.5 - py))) / 1.0, 0, 1);
          if (cov <= 0) continue;
          const o = yy * W + mod(x, W);
          if (cov > TA[o]) TA[o] = cov;
          if (cov * r > TR[o]) TR[o] = cov * r;
          if (cov * g > TG[o]) TG[o] = cov * g;
          if (cov * b > TB[o]) TB[o] = cov * b;
        }
      }
      if (k % 3 === 0) {
        const hx0 = floor(px - 3.5), hx1 = floor(px + 3.5), hy0 = floor(py - 3.5), hy1 = floor(py + 3.5);
        for (let y = hy0; y <= hy1; y++) {
          const yy = mod(y, H);
          for (let x = hx0; x <= hx1; x++) {
            const f = 0.17 * exp(-(sq(x + 0.5 - px) + sq(y + 0.5 - py)) / 3.4), o = yy * W + mod(x, W);
            LR[o] += f * r; LG[o] += f * g; LB[o] += f * b;
          }
        }
      }
    }
  }
  for (let i = 0; i < NPX; i++) {
    const ta = TA[i];
    R[i] = R[i] * (1 - ta) + TR[i] + LR[i];
    G[i] = G[i] * (1 - ta) + TG[i] + LG[i];
    B[i] = B[i] * (1 - ta) + TB[i] + LB[i];
  }

  // a flare where an end has just pushed into a new gap
  for (const ch of st.ch) {
    for (let e = 0; e < 2; e++) {
      const f = e ? ch.fl1 : ch.fl0;
      if (f < 0.03) continue;
      at(ch, e ? ch.a0 + ch.L : ch.a0);
      const px = AX, py = AY, rr = 2 + 5 * (1 - f);
      hsv(0.12 + k1 + st.hw, 0.45, 1);
      const x0 = floor(px - 8), x1 = floor(px + 8), y0 = floor(py - 8), y1 = floor(py + 8);
      for (let y = y0; y <= y1; y++) {
        const yy = mod(y, H);
        for (let x = x0; x <= x1; x++) {
          const r2 = sq(x + 0.5 - px) + sq(y + 0.5 - py), r = sqrt(r2);
          const q = f * (0.55 * exp(-r2 / 2.6) + 0.5 * exp(-sq((r - rr) / 1.2)));
          if (q < 0.01) continue;
          const o = yy * W + mod(x, W);
          R[o] += q * cr; G[o] += q * cg; B[o] += q * cb;
        }
      }
    }
  }

  const fd = st.fade * st.fade * (3 - 2 * st.fade);
  for (let y = 0, i = 0; y < H; y++)
    for (let x = 0; x < W; x++, i++)
      display.setPixel(x, y, (cl(R[i] * fd, 0, 1) * 255 + 0.5) | 0, (cl(G[i] * fd, 0, 1) * 255 + 0.5) | 0, (cl(B[i] * fd, 0, 1) * 255 + 0.5) | 0);
}
