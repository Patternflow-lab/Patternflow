// ===== Patternflow pattern =====
// Title:   Flip Walk
// Family:  catalan
// Idea:    A convex polygon on a tall ellipse is cut into flat jewel-coloured triangles by non-crossing diagonals, coloured by their depth in the tree the triangles form, while a biased random walk flips one diagonal at a time, the diagonal swinging across its quadrilateral to the opposite corners, so the cut wanders over the Catalan number of ways to make it and never settles into a scene.
// Author:  patternflow-lab
// Date:    2026-12-03
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: triangulations of a convex polygon counted by the Catalan numbers (Eugene Catalan, 1838, year from memory); the flip graph and its distance, rotation distance (Sleator, Tarjan and Thurston, 1988, year from memory); the biased walk, the swing of a flip and the drawing original, pattern round 333
// Round:   333
// ===============================
// @matrix 64x128
// @knobs Sides=8..16, Lean=0..4, Squareness=0..1, Lead=0.7..3.4
//
// Knob 1: Sides. How many corners the polygon has, 8 at the opening (six triangles, big bold facets) up to 16 (fourteen triangles). Each whole number is a different polygon; turning it cuts a new one and the picture fades in from the dark over half a second. The corners sit more thickly where the outline bends hardest, so no facet at the corners is thinner than about two LEDs.
// Knob 2: Lean. Which triangulations the walk likes. At 2, the opening, every diagonal is as likely to flip as any other and the cut wanders over all of them. Turned up, flips that gather diagonals at one corner win, until at 4 the polygon is a fan with one corner holding nearly every diagonal and a single lead wagging back and forth beside it. Turned down, flips that spread the diagonals out win, until at 0 no corner holds more than two or three and the cut is a zigzag of even triangles. A turn of the knob is felt at once: the next 2n + 6 flips come every 0.06 to 0.26 s and take 0.4 s, with the lean doubled. At the opening 8 sides there are only five diagonals and the pull is mild; from 10 sides up it is plain.
// Knob 3: Squareness. The outline's shape, from the ellipse at 0, the opening, to a rounded rectangle at 1, with the corners following it, so the facets grow broad in the panel's four corners.
// Knob 4: Lead. The width of the dark lead between facets, 0.7 LED at the opening (the knob's 0.06 is held to the lowest, so the facets always have a hairline between them) up to 3.4 LED, where the thin facets along the rim go out first and the rest shrink to lit panes.
//
// The picture. Every facet is one flat colour on a deep indigo ground. The colour comes from the facet's depth in the dual tree, the tree whose nodes are the triangles and whose edges are the diagonals they share, rooted at the triangle on the polygon's bottom side: a fan reads as a long gradient chain round its corner, a zigzag as a ribbon, a bushy cut as a short gradient. The jewel colours (teal, cobalt, violet, rose, coral) run out along a path and back about every 107 s, a step of 32 - n along it for every level of depth, so a deep fan spans the whole path and a bushy cut only a part of it. The brightness comes from a light that sways about 45 degrees either side over 75 s: every corner stands at its own slowly changing height, so each facet leans a little and catches the light by how it leans, and a flip changes how the surface folds. Facets one level apart are also shaded a little differently, so neighbours never merge.
//
// The walk. All diagonals of a convex polygon can be flipped: two triangles that share a diagonal make a convex quad abcd, and the flip swaps the diagonal ac for bd. A flip is picked among all the n - 3 diagonals with a weight exp(s * c * d / (n - 3)), s the Lean from the middle and d the change in the sum of squared diagonal counts, so Lean 2 is plain uniform flipping. A new flip starts every 0.6 to 2.5 s, takes 1.3 s and may overlap another when their quads share no triangle.
//
// The swing. A flip is drawn as the lead moving: its ends slide along the quad's other two sides, a from a to b and c from c to d, so the quad is always two convex facets that meet along the moving lead and are the two new triangles when the ends arrive. The corners drift round the outline on clocks of 21 to 130 s, so the polygon breathes too.
//
// The device twin, flip-walk.h, draws the same frames: the walk, the facets and the lead are integer arithmetic on tables built at load, the clocks count microseconds, and every random number is one 32-bit draw, so a .h that draws esp_random() where this draws Math.random() matches it frame for frame.

const W = 64;
const H = 128;
const MAXN = 16;
const ROWS = 9;
const PAD = 258;
const BIAS = 16;
const WAIT_MIN = 600000;
const WAIT_SPAN = 1900000;
const DUR = 1300000;
const HOT_MIN = 60000;
const HOT_SPAN = 200000;
const HOT_DUR = 400000;
const GROUND = [5, 6, 16];
const AMB = 116;
const DIFF = 190;
const ZAMP = 4000;

// sine in Q14, 512 steps a turn
const SIN = new Int16Array(512);
for (let i = 0; i < 512; i++) SIN[i] = Math.round(Math.sin((i * 2 * Math.PI) / 512) * 16384);

// The outline is a superellipse |x/a|^p + |y/b|^p = 1, ROWS exponents from 2 to 6. TAB[e][i] is
// cos(w)^(2/p) in Q15 at w = i/256 of a quarter turn: a point is (a sin^(2/p), b cos^(2/p)).
// CINV[e][j] is the w (Q16 of a quarter turn) at j/256 of the way along a quadrant measured by
// sqrt(curvature) * length to the power one half, so that corners spaced evenly in that measure
// give every ear of the polygon about the same height, whatever the outline.
const TAB = new Uint16Array(ROWS * PAD);
const CINV = new Uint16Array(ROWS * PAD);
for (let e = 0; e < ROWS; e++) {
  const k = 2 / (2 + e * 0.5);
  for (let i = 0; i <= 256; i++) TAB[e * PAD + i] = Math.round(32768 * Math.pow(Math.max(0, Math.cos((i * Math.PI) / 512)), k));
  TAB[e * PAD + 257] = TAB[e * PAD + 256];
  const N = 256;
  const px = new Float64Array(N + 1);
  const py = new Float64Array(N + 1);
  for (let i = 0; i <= N; i++) {
    const w = (i * Math.PI) / (2 * N);
    px[i] = 29 * Math.pow(Math.sin(w), k);
    py[i] = 61 * Math.pow(Math.max(0, Math.cos(w)), k);
  }
  const ds = new Float64Array(N);
  for (let i = 0; i < N; i++) ds[i] = Math.sqrt((px[i + 1] - px[i]) ** 2 + (py[i + 1] - py[i]) ** 2) + 1e-9;
  const turn = (i) => {
    const cr = (px[i + 1] - px[i]) * (py[i + 2] - py[i + 1]) - (py[i + 1] - py[i]) * (px[i + 2] - px[i + 1]);
    return Math.abs(cr) / (ds[i] * ds[i + 1]);
  };
  const M = new Float64Array(N + 1);
  for (let i = 0; i < N; i++) {
    const a = turn(i > 0 ? i - 1 : 0);
    const b = turn(i < N - 1 ? i : N - 2);
    M[i + 1] = M[i] + Math.sqrt(ds[i] * ((a + b) / 2));
  }
  let kk = 0;
  for (let j = 0; j <= 256; j++) {
    const target = (M[N] * j) / 256;
    while (kk < N - 1 && M[kk + 1] < target) kk++;
    const f = (target - M[kk]) / (M[kk + 1] - M[kk]);
    const w = (kk + (f < 0 ? 0 : f > 1 ? 1 : f)) / N;
    CINV[e * PAD + j] = Math.min(65535, Math.round(w * 65536));
  }
  CINV[e * PAD + 257] = CINV[e * PAD + 256];
}

// exp(-i/64) in Q16, for the weights of the walk
const EXPT = new Uint16Array(1024);
for (let i = 0; i < 1024; i++) EXPT[i] = Math.round(65535 * Math.exp(-i / 64));

// the colour path, 256 steps out and back: teal, azure, violet, magenta, rose, salmon and the same
// again in reverse, so the walk through it never passes through the muddy yellow-greens
const RING = [
  [12, 176, 168], [30, 118, 238], [130, 72, 242], [230, 62, 184], [246, 70, 134], [255, 104, 96],
];
const PAL = new Uint8Array(256 * 3);
for (let i = 0; i < 256; i++) {
  const u = i < 128 ? i * 2 : (255 - i) * 2;
  const t = u * (RING.length - 1);
  const a = RING[t >> 8];
  const b = RING[(t >> 8) + 1];
  const f = t & 255;
  for (let c = 0; c < 3; c++) PAL[i * 3 + c] = a[c] + (((b[c] - a[c]) * f) >> 8);
}

// one 32-bit random draw; the twin's esp_random()
const rnd32 = () => Math.floor(Math.random() * 4294967296);

function isqrt(v) {
  let r = 0;
  let b = 1 << 30;
  while (b > v) b >>= 2;
  while (b) {
    if (v >= r + b) {
      v -= r + b;
      r = (r >> 1) + b;
    } else r >>= 1;
    b >>= 2;
  }
  return r;
}

const mkFlip = () => ({ on: 0, a: 0, b: 0, c: 0, d: 0, q0: 0, q1: 0, q2: 0, q3: 0, ty: 0, t: 0, dur: 0, k1: 0, k2: 0, n1: 0, n2: 0 });

function newState() {
  return {
    n: 0, lean4: -1, sq: 0, gap: 1,
    ap: new Int8Array(256), dv: new Int16Array(256), dep: new Int8Array(256), busy: new Uint8Array(256),
    tx: new Int8Array(16), ty: new Int8Array(16), tz: new Int8Array(16), nt: 0,
    fl: [mkFlip(), mkFlip(), mkFlip()],
    wait: 0, hot: 0, veil: 256,
    t1: 0x13198a2e, t2: 0x03707344, t3: 0xa4093822, tp: 0x299f31d0, tq: 0x082efa98, tl: 0x452821e6,
  };
}

// the light: up and to the left, swaying 45 degrees either way on a 75 s clock, Q8, a unit vector
let LX = 0;
let LY = 0;
let LZ = 192;
const VX = new Int32Array(16);
const VY = new Int32Array(16);
const VZ = new Int32Array(16);
const DEG = new Int32Array(16);
const dgx = new Int32Array(16);
const dgz = new Int32Array(16);
const cX = new Int32Array(16);
const cY = new Int32Array(16);
const cZ = new Int32Array(16);
const cW = new Int32Array(16);
const cT = new Int32Array(16);
const cWt = new Int32Array(16);
let cTotal = 0;
const STK = new Int32Array(64);

const key3 = (x, y, z) => {
  const lo = x < y ? (x < z ? x : z) : y < z ? y : z;
  const hi = x > y ? (x > z ? x : z) : y > z ? y : z;
  return lo * 16 + hi;
};

// the triangles of the cut, and each one's depth in the dual tree rooted at the bottom side
function buildTris(st) {
  const n = st.n;
  let nt = 0;
  for (let z = 2; z < n; z++)
    for (let x = 0; x < z - 1; x++) {
      const y = st.ap[x * 16 + z];
      if (y >= 0) {
        st.tx[nt] = x;
        st.ty[nt] = y;
        st.tz[nt] = z;
        nt++;
      }
    }
  st.nt = nt;
  let sp = 0;
  STK[sp++] = n - 1;
  STK[sp++] = 0;
  while (sp) {
    const d = STK[--sp];
    const key = STK[--sp];
    st.dep[key] = d;
    const x = key >> 4;
    const z = key & 15;
    const y = st.ap[key];
    if (y - x >= 2) {
      STK[sp++] = x * 16 + y;
      STK[sp++] = d + 1;
    }
    if (z - y >= 2) {
      STK[sp++] = y * 16 + z;
      STK[sp++] = d + 1;
    }
  }
}

// every diagonal that can flip now, with its weight; returns how many
function listCands(st) {
  const n = st.n;
  const ap = st.ap;
  DEG.fill(0);
  let m = 0;
  for (let z = 2; z < n; z++)
    for (let x = 0; x < z - 1; x++)
      if (ap[x * 16 + z] >= 0 && !(x === 0 && z === n - 1)) {
        dgx[m] = x;
        dgz[m] = z;
        m++;
        DEG[x]++;
        DEG[z]++;
      }
  const lean = (st.lean4 - 8) * (st.hot ? 2 : 1);
  const emax = (((lean < 0 ? -lean : lean) * 28 * BIAS) / (n - 3)) | 0;
  let c = 0;
  cTotal = 0;
  for (let i = 0; i < m; i++) {
    const x = dgx[i];
    const z = dgz[i];
    const y = ap[x * 16 + z];
    let w = -1;
    let ty = 0;
    let pk = 0;
    for (let j = z + 1; j < n; j++)
      if (ap[x * 16 + j] === z) {
        w = j;
        ty = 0;
        pk = x * 16 + j;
        break;
      }
    if (w < 0)
      for (let h = 0; h < x; h++)
        if (ap[h * 16 + z] === x) {
          w = h;
          ty = 1;
          pk = h * 16 + z;
          break;
        }
    if (st.busy[x * 16 + z] || st.busy[pk]) continue;
    let d = 2 * (DEG[y] + DEG[w] - DEG[x] - DEG[z]) + 4;
    d = d < -28 ? -28 : d > 28 ? 28 : d;
    const e = ((lean * d * BIAS) / (n - 3)) | 0;
    const idx = emax - e > 1023 ? 1023 : emax - e;
    const wt = EXPT[idx] < 1 ? 1 : EXPT[idx];
    cX[c] = x;
    cY[c] = y;
    cZ[c] = z;
    cW[c] = w;
    cT[c] = ty;
    cWt[c] = wt;
    cTotal += wt;
    c++;
  }
  return c;
}

function pick() {
  let sel = Math.floor(((rnd32() >>> 12) * cTotal) / 1048576);
  let k = 0;
  while (sel >= cWt[k]) {
    sel -= cWt[k];
    k++;
  }
  return k;
}

// swap a diagonal of the quad q0 < q1 < q2 < q3: type 0 turns (q0,q2) into (q1,q3), type 1 (q1,q3) into (q0,q2)
function applyFlip(ap, q0, q1, q2, q3, ty) {
  if (ty === 0) {
    ap[q0 * 16 + q3] = q1;
    ap[q0 * 16 + q2] = -1;
    ap[q1 * 16 + q3] = q2;
  } else {
    ap[q0 * 16 + q3] = q2;
    ap[q1 * 16 + q3] = -1;
    ap[q0 * 16 + q2] = q1;
  }
}

function quadOf(k) {
  // the quad round candidate k, sorted
  const x = cX[k], y = cY[k], z = cZ[k], w = cW[k];
  return cT[k] === 0 ? [x, y, z, w] : [w, x, y, z];
}

function rebuild(st, n) {
  st.veil = st.n ? 0 : 256;
  st.n = n;
  st.ap.fill(-1);
  for (let z = 2; z < n; z++) st.ap[z] = z - 1; // a fan from corner 0 to start the walk from
  st.busy.fill(0);
  for (const f of st.fl) f.on = 0;
  const steps = 12 * n + 60;
  for (let i = 0; i < steps; i++) {
    listCands(st);
    const k = pick();
    const q = quadOf(k);
    applyFlip(st.ap, q[0], q[1], q[2], q[3], cT[k]);
  }
  buildTris(st);
  for (let i = 0; i < st.nt; i++) {
    const key = st.tx[i] * 16 + st.tz[i];
    st.dv[key] = st.dep[key] * 256;
  }
  st.wait = 350000;
  st.hot = 0;
}

function startFlip(st) {
  let f = null;
  for (const g of st.fl) if (!g.on) { f = g; break; }
  if (!f) return false;
  if (!listCands(st)) return false;
  const k = pick();
  const dir = rnd32() >>> 31;
  const q = quadOf(k);
  f.q0 = q[0]; f.q1 = q[1]; f.q2 = q[2]; f.q3 = q[3];
  f.ty = cT[k];
  let a, b, c, d;
  if (f.ty === 0) { a = q[0]; b = q[1]; c = q[2]; d = q[3]; } else { a = q[1]; b = q[2]; c = q[3]; d = q[0]; }
  if (dir) { const t = b; b = d; d = t; }
  f.a = a; f.b = b; f.c = c; f.d = d;
  f.k1 = key3(a, b, c);
  f.k2 = key3(a, c, d);
  f.n1 = key3(b, c, d);
  f.n2 = key3(a, b, d);
  st.busy[f.k1] = 1;
  st.busy[f.k2] = 1;
  f.t = 0;
  f.dur = st.hot ? HOT_DUR : DUR;
  f.on = 1;
  return true;
}

function finishFlip(st, f) {
  const d1 = st.dv[f.k1];
  const d2 = st.dv[f.k2];
  st.busy[f.k1] = 0;
  st.busy[f.k2] = 0;
  applyFlip(st.ap, f.q0, f.q1, f.q2, f.q3, f.ty);
  buildTris(st);
  st.dv[f.n1] = d1;
  st.dv[f.n2] = d2;
  f.on = 0;
}

export function setup(params) {
  params.st = newState();
}

export function update(dt, input, params) {
  if (!params.st) params.st = newState();
  const st = params.st;
  const kv = (input && input.knobValues) || [8, 2, 0, 0.06];
  let n = Math.floor(kv[0] + 0.5);
  n = n < 8 ? 8 : n > MAXN ? MAXN : n;
  let lean4 = Math.floor(kv[1] * 4 + 0.5);
  lean4 = lean4 < 0 ? 0 : lean4 > 16 ? 16 : lean4;
  const sq = kv[2] < 0 ? 0 : kv[2] > 1 ? 1 : kv[2];
  const lead = kv[3] < 0.7 ? 0.7 : kv[3] > 3.4 ? 3.4 : kv[3];
  st.sq = Math.floor(sq * 8 * 256);
  st.gap = Math.floor(lead * 16 + 0.5);
  const us = Math.round(dt * 1e6);

  if (n !== st.n) {
    st.lean4 = lean4;
    rebuild(st, n);
  } else if (lean4 !== st.lean4) {
    st.lean4 = lean4;
    st.hot = 2 * n + 6;
    if (st.wait > 120000) st.wait = 120000;
  }

  st.t1 = (st.t1 + Math.imul(us, 18)) >>> 0;
  st.t2 = (st.t2 + Math.imul(us, 11)) >>> 0;
  st.t3 = (st.t3 + Math.imul(us, 25)) >>> 0;
  st.tp = (st.tp + Math.imul(us, 40)) >>> 0;
  st.tl = (st.tl + Math.imul(us, 57)) >>> 0;
  st.tq = (st.tq + Math.imul(us, 44)) >>> 0;
  if (st.veil < 256) st.veil = Math.min(256, st.veil + Math.floor((us * 256) / 500000));

  for (const f of st.fl) {
    if (!f.on) continue;
    f.t += us;
    if (f.t >= f.dur) finishFlip(st, f);
  }
  st.wait -= us;
  if (st.wait <= 0) {
    if (startFlip(st)) {
      const r = rnd32();
      if (st.hot) {
        st.wait = HOT_MIN + Math.floor((r * HOT_SPAN) / 4294967296);
        st.hot--;
      } else st.wait = WAIT_MIN + Math.floor((r * WAIT_SPAN) / 4294967296);
    } else st.wait = 100000;
  }
  const a = Math.min(256, Math.floor((us * 256) / 350000));
  for (let i = 0; i < st.nt; i++) {
    const key = st.tx[i] * 16 + st.tz[i];
    const diff = st.dep[key] * 256 - st.dv[key];
    st.dv[key] = diff > -4 && diff < 4 ? st.dep[key] * 256 : st.dv[key] + ((diff * a) >> 8);
  }
}

// where every corner stands: Q4 LED, the outline row for this squareness, the drift of each corner round it
function place(st) {
  const n = st.n;
  const la = 328 + ((64 * SIN[st.tl >>> 23]) >> 14);
  LX = (169 * SIN[(la + 128) & 511]) >> 14;
  LY = (169 * SIN[la & 511]) >> 14;
  const ex = st.sq >> 8 >= 8 ? 7 : st.sq >> 8;
  const fe = st.sq >= 2048 ? 256 : st.sq & 255;
  const e0 = ex * PAD;
  const e1 = e0 + PAD;
  const A = 472 + ((10 * SIN[st.tp >>> 23]) >> 14);
  const B = 984 + ((14 * SIN[st.tq >>> 23]) >> 14);
  const ampg = Math.floor(13107 / n);
  const zamp = Math.floor(ZAMP / n);
  for (let i = 0; i < n; i++) {
    const m1 = 5 + ((i * 7 + 3) % 6);
    const m2 = 3 + ((i * 11 + 1) % 7);
    const m3 = 3 + ((i * 5 + 2) % 6);
    const o1 = Math.imul(i, 0x9e3779b9) >>> 0;
    const o2 = Math.imul(i + 5, 0x7f4a7c15) >>> 0;
    const o3 = Math.imul(i + 11, 0x85ebca6b) >>> 0;
    const dsum = 5 * SIN[(Math.imul(st.t1, m1) + o1) >>> 23] + 3 * SIN[(Math.imul(st.t2, m2) + o2) >>> 23];
    let g = (Math.floor(((2 * i + 1) * 32768) / n) + ((ampg * dsum) >> 17)) & 65535;
    const q = g >> 14;
    const r = g & 16383;
    const rr = q & 1 ? 16384 - r : r;
    const j = rr >> 6;
    const fr = rr & 63;
    const c0 = CINV[e0 + j] + (((CINV[e0 + j + 1] - CINV[e0 + j]) * fr) >> 6);
    const c1 = CINV[e1 + j] + (((CINV[e1 + j + 1] - CINV[e1 + j]) * fr) >> 6);
    const w = c0 + (((c1 - c0) * fe) >> 8);
    const pw = w >> 8;
    const pf = w & 255;
    const qw = 65536 - w;
    const qp = qw >> 8;
    const qf = qw & 255;
    const ty0 = TAB[e0 + pw] + (((TAB[e0 + pw + 1] - TAB[e0 + pw]) * pf) >> 8);
    const ty1 = TAB[e1 + pw] + (((TAB[e1 + pw + 1] - TAB[e1 + pw]) * pf) >> 8);
    const tx0 = TAB[e0 + qp] + (((TAB[e0 + qp + 1] - TAB[e0 + qp]) * qf) >> 8);
    const tx1 = TAB[e1 + qp] + (((TAB[e1 + qp + 1] - TAB[e1 + qp]) * qf) >> 8);
    const Ty = ty0 + (((ty1 - ty0) * fe) >> 8);
    const Tx = tx0 + (((tx1 - tx0) * fe) >> 8);
    const X = (A * Tx) >> 15;
    const Y = (B * Ty) >> 15;
    VX[i] = 512 + (q < 2 ? -X : X);
    VY[i] = 1024 + (q === 0 || q === 3 ? Y : -Y);
    VZ[i] = (zamp * SIN[(Math.imul(st.t3, m3) + o3) >>> 23]) >> 14;
  }
}

// how bright the light makes the flat facet i, j, k, Q8: 48 for one turned away, about 230 square on, over 300 for one leaning into the light
function shade(i, j, k) {
  const e1x = VX[j] - VX[i], e1y = VY[j] - VY[i], e1z = VZ[j] - VZ[i];
  const e2x = VX[k] - VX[i], e2y = VY[k] - VY[i], e2z = VZ[k] - VZ[i];
  let nx = (e1y * e2z - e1z * e2y) >> 9;
  let ny = (e1z * e2x - e1x * e2z) >> 9;
  let nz = (e1x * e2y - e1y * e2x) >> 9;
  if (nz < 0) { nx = -nx; ny = -ny; nz = -nz; }
  const m = isqrt(nx * nx + ny * ny + nz * nz);
  if (m < 4) return 230;
  let l = ((nx * LX + ny * LY + nz * LZ) / m) | 0;
  l = l < 0 ? 0 : l > 256 ? 256 : l;
  const v = AMB + ((l * DIFF) >> 8);
  return v;
}

const FB = new Uint8Array(W * H * 3);
const PX = new Int32Array(4);
const PY = new Int32Array(4);
const ECX = new Int32Array(4);
const ECY = new Int32Array(4);
const EOX = new Int32Array(4);
const EOY = new Int32Array(4);
const EV = new Int32Array(4);
const EST = new Int32Array(4);

// the span of LEDs in a row, counted from the box's left, where every edge's distance (Q18) is at least t
let SLO = 0;
let SHI = 0;
const floorDiv = (a, b) => Math.floor(a / b);
function span(t, ne, nx) {
  let lo = 0;
  let hi = nx - 1;
  for (let e = 0; e < ne; e++) {
    const v = EV[e];
    const s = EST[e];
    if (s > 0) {
      const l = -floorDiv(v - t, s);
      if (l > lo) lo = l;
    } else if (s < 0) {
      const h = floorDiv(v - t, -s);
      if (h < hi) hi = h;
    } else if (v < t) {
      lo = 1;
      hi = 0;
    }
  }
  SLO = lo;
  SHI = hi;
}

// the LEDs i0 to i1 (from the box's left) of a row that only part of the facet covers
function edgePixels(y, xa, i0, i1, ne, gp, alpha, dr, dg, db) {
  let p = (y * W + xa + i0) * 3;
  for (let i = i0; i <= i1; i++, p += 3) {
    let dm = EV[0] + EST[0] * i;
    for (let e = 1; e < ne; e++) {
      const d = EV[e] + EST[e] * i;
      if (d < dm) dm = d;
    }
    let c = 2 * (dm >> 14) - gp + 16;
    if (c <= 0) continue;
    c = (((c > 32 ? 32 : c) << 3) * alpha) >> 8;
    let v = FB[p] + ((dr * c) >> 8);
    FB[p] = v > 255 ? 255 : v < 0 ? 0 : v;
    v = FB[p + 1] + ((dg * c) >> 8);
    FB[p + 1] = v > 255 ? 255 : v < 0 ? 0 : v;
    v = FB[p + 2] + ((db * c) >> 8);
    FB[p + 2] = v > 255 ? 255 : v < 0 ? 0 : v;
  }
}

// one flat convex facet of 3 or 4 corners (Q4 LED) in colour r, g, b, its edges softened over one LED and pulled in by gap/2
function fillFacet(cnt, r, g, b, gap) {
  let area = 0;
  for (let i = 0; i < cnt; i++) {
    const j = i + 1 === cnt ? 0 : i + 1;
    area += PX[i] * PY[j] - PX[j] * PY[i];
  }
  if (area > -64 && area < 64) return;
  const sg = area > 0 ? 1 : -1;
  let ne = 0;
  let per = 0;
  let x0 = PX[0], x1 = PX[0], y0 = PY[0], y1 = PY[0];
  for (let i = 0; i < cnt; i++) {
    const j = i + 1 === cnt ? 0 : i + 1;
    if (PX[i] < x0) x0 = PX[i];
    if (PX[i] > x1) x1 = PX[i];
    if (PY[i] < y0) y0 = PY[i];
    if (PY[i] > y1) y1 = PY[i];
    const dx = PX[j] - PX[i];
    const dy = PY[j] - PY[i];
    const len = isqrt(dx * dx + dy * dy);
    if (len < 4) continue;
    per += len;
    ECX[ne] = ((-dy * sg * 16384) / len) | 0;
    ECY[ne] = ((dx * sg * 16384) / len) | 0;
    EOX[ne] = PX[i];
    EOY[ne] = PY[i];
    ne++;
  }
  if (ne < 3) return;
  // a facet whose inscribed circle, less the lead, is under a LED across fades out rather than show as a dim line
  const vis = ((area < 0 ? -area : area) / per | 0) - (gap >> 1);
  let alpha = (vis - 8) * 21;
  if (alpha <= 0) return;
  if (alpha > 256) alpha = 256;
  const xa = Math.max(0, (x0 >> 4) - 1);
  const xb = Math.min(W - 1, (x1 >> 4) + 1);
  const ya = Math.max(0, (y0 >> 4) - 1);
  const yb = Math.min(H - 1, (y1 >> 4) + 1);
  const dr = r - GROUND[0], dg = g - GROUND[1], db = b - GROUND[2];
  const nx = xb - xa + 1;
  const tp = (((gap - 16) >> 1) + 1) * 16384; // a LED is touched from here
  const tf = ((gap + 17) >> 1) * 16384; // and wholly covered from here
  for (let y = ya; y <= yb; y++) {
    const yc = y * 16 + 8;
    for (let e = 0; e < ne; e++) {
      EV[e] = ECY[e] * (yc - EOY[e]) + ECX[e] * (xa * 16 + 8 - EOX[e]);
      EST[e] = ECX[e] * 16;
    }
    span(tp, ne, nx);
    const olo = SLO;
    const ohi = SHI;
    if (olo > ohi) continue;
    span(tf, ne, nx);
    let ilo = SLO;
    let ihi = SHI;
    if (ilo < olo) ilo = olo;
    if (ihi > ohi) ihi = ohi;
    if (ilo > ihi) {
      edgePixels(y, xa, olo, ohi, ne, gap, alpha, dr, dg, db);
    } else {
      edgePixels(y, xa, olo, ilo - 1, ne, gap, alpha, dr, dg, db);
      let p = (y * W + xa + ilo) * 3;
      const sr = (dr * alpha) >> 8, sg2 = (dg * alpha) >> 8, sb = (db * alpha) >> 8;
      for (let i = ilo; i <= ihi; i++, p += 3) {
        let v = FB[p] + sr;
        FB[p] = v > 255 ? 255 : v < 0 ? 0 : v;
        v = FB[p + 1] + sg2;
        FB[p + 1] = v > 255 ? 255 : v < 0 ? 0 : v;
        v = FB[p + 2] + sb;
        FB[p + 2] = v > 255 ? 255 : v < 0 ? 0 : v;
      }
      edgePixels(y, xa, ihi + 1, ohi, ne, gap, alpha, dr, dg, db);
    }
  }
}

// Colour of a facet at depth dv (Q8) and light s (Q8), faded by the veil. Facets turned from the
// light fall toward a deep indigo rather than toward black, so a dark gold does not go to mud, and
// the ones leaning into the light go a quarter of the way to white.
const SHADOW = [40, 10, 74];
let CR = 0, CG = 0, CB = 0;
function colour(dv, s, phase, veil, pstep) {
  const i = (((dv * pstep) >> 8) + phase) & 255;
  // across a diagonal the depth always changes by one, so the odd ones are made a little darker and no two neighbours match
  const tri = Math.abs((dv & 511) - 256);
  const sp = (s * (216 + (tri * 40 >> 8))) >> 8;
  const k = sp > 256 ? 256 : sp;
  const hi = sp > 256 ? sp - 256 : 0;
  let v = 0;
  const out = [0, 0, 0];
  for (let c = 0; c < 3; c++) {
    const p = PAL[i * 3 + c];
    v = SHADOW[c] + (((p - SHADOW[c]) * k) >> 8);
    v += ((255 - v) * hi) >> 9;
    out[c] = (v * veil) >> 8;
  }
  CR = out[0];
  CG = out[1];
  CB = out[2];
}

export function draw(display, params) {
  if (!params.st || !params.st.n) update(0, null, params);
  const st = params.st;
  place(st);
  const pstep = 32 - st.n;
  const phase = ((st.tp >>> 24) + ((20 * SIN[st.tq >>> 23]) >> 14)) & 255;
  for (let i = 0; i < W * H; i++) {
    FB[i * 3] = GROUND[0];
    FB[i * 3 + 1] = GROUND[1];
    FB[i * 3 + 2] = GROUND[2];
  }
  for (let t = 0; t < st.nt; t++) {
    const x = st.tx[t], y = st.ty[t], z = st.tz[t];
    const key = x * 16 + z;
    if (st.busy[key]) continue;
    colour(st.dv[key], shade(x, y, z), phase, st.veil, pstep);
    PX[0] = VX[x]; PY[0] = VY[x];
    PX[1] = VX[y]; PY[1] = VY[y];
    PX[2] = VX[z]; PY[2] = VY[z];
    fillFacet(3, CR, CG, CB, st.gap);
  }
  for (const f of st.fl) {
    if (!f.on) continue;
    let s = ((f.t * 256) / f.dur) | 0;
    s = s > 256 ? 256 : s;
    const ease = (s * s * (768 - 2 * s)) >> 16;
    const ax = VX[f.a], ay = VY[f.a], bx = VX[f.b], by = VY[f.b];
    const cx = VX[f.c], cy = VY[f.c], dx = VX[f.d], dy = VY[f.d];
    const apx = ax + (((bx - ax) * ease) >> 8), apy = ay + (((by - ay) * ease) >> 8);
    const cpx = cx + (((dx - cx) * ease) >> 8), cpy = cy + (((dy - cy) * ease) >> 8);
    const s1 = shade(f.a, f.b, f.c);
    const s1b = shade(f.b, f.c, f.d);
    const s2 = shade(f.a, f.c, f.d);
    const s2b = shade(f.a, f.b, f.d);
    colour(st.dv[f.k1], s1 + (((s1b - s1) * ease) >> 8), phase, st.veil, pstep);
    PX[0] = apx; PY[0] = apy; PX[1] = bx; PY[1] = by; PX[2] = cx; PY[2] = cy; PX[3] = cpx; PY[3] = cpy;
    fillFacet(4, CR, CG, CB, st.gap);
    colour(st.dv[f.k2], s2 + (((s2b - s2) * ease) >> 8), phase, st.veil, pstep);
    PX[0] = ax; PY[0] = ay; PX[1] = apx; PY[1] = apy; PX[2] = cpx; PY[2] = cpy; PX[3] = dx; PY[3] = dy;
    fillFacet(4, CR, CG, CB, st.gap);
  }
  for (let y = 0; y < H; y++)
    for (let x = 0; x < W; x++) {
      const p = (y * W + x) * 3;
      display.setPixel(x, y, FB[p], FB[p + 1], FB[p + 2]);
    }
}
