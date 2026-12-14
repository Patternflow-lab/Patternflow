// ===== Patternflow pattern =====
// Title:   Geoboard
// Family:  geoboard
// Idea:    Rubber bands hooked over a grid of pegs are drawn out over farther pegs by an unseen finger, and whenever it lifts one off a peg the band snaps tight onto the pegs still holding it, catching on every peg it sweeps across, and rings until it is still.
// Author:  patternflow-lab
// Date:    2026-12-14
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: Caleb Gattegno's geoboard (1950s), rubber bands on a grid of nails; a band let go of one peg contracts to the shortest loop around the pegs left, the convex chain of the pegs inside the swept triangle; original code, pattern round 485.
// Round:   485
// ===============================
// @matrix 64x128
// @knobs Pegs=-1..1, Bands=0..4, Span=-1..1, Pinch=-1..1
//
// Knob 1: Pegs. How close the pegs stand: 12 LEDs apart at -1, 5 by 11 pegs and bands of few long sides; 8 apart at the opening, 8 by 16; 5 apart at 1, 12 by 25, where the bands turn on many pegs and read as fine polygons. Turning it moves every band to the nearest pegs of the new grid and they all twang.
// Knob 2: Bands. How many bands are on the board, 2 at 0, 6 at the opening and 12 at 4. The finger lays a new band on the emptiest pegs or lifts the oldest away until the count is right.
// Knob 3: Span. How far the finger stretches them. At -1 every band hugs three or four neighbouring pegs and the board is small tight shapes; at the opening a band spans about a tenth of the board; at 1 they are drawn across most of it, pulled long and thin, and now and then one is stretched too far and breaks.
// Knob 4: Pinch. Which way the finger hooks. At -1 always outward, so every band stays a convex polygon; at the opening about one hook in six pushes a side inward round a peg and leaves a notch; at 1 most hooks push inward and a band may keep one corner more, so the bands are notched and zigzag.
//
// What the picture is. Seen from straight above, a dark board under one lamp at the upper left, with a grid of small steel pegs. Six rubber bands in different colours are stretched over the pegs, each a polygon whose corners are the pegs it wraps, and each goes round the outside of its pegs, so the peg heads sit inside its bends. An unseen finger works them one at a time. It takes a band by the middle of one side and draws it out to a farther peg and hooks it there; or it lifts one corner off its peg and carries it out to a farther one; or it lifts a band off one of its corner pegs, and the band snaps inward, catches on the pegs inside the triangle it sweeps, and rings, each side a string whose pitch rises as it gets shorter. Sometimes it only plucks a side. The band it works lies on top, with a dark rim where it crosses the others. Bands that are small are stretched, bands that grow too big, too long or too many-cornered are let go of a peg, and the finger reaches for pegs where the board is empty. Between bursts of work it rests, and now and then it takes away the band it has left alone longest and lays a new one, one cell of pegs, where the board is emptiest.
// The model. Every peg is a grid point and every band a cyclic list of them, in integers, 60 steps a second. A hook puts a new corner between two corners when the new sides cross nothing of the band; a carry moves one corner to a peg farther out when the band grows and stays untangled; a release replaces a corner by the convex hull chain of the pegs strictly inside the triangle of it and its two neighbours, on its side, which is the shortest loop the band can take once that peg lets go. The free corner springs to the chain's apex in a few steps, and then every side of the band vibrates in its first mode, its frequency inversely proportional to its length and its amplitude decaying. A band aims at an area set by Span, a length of about five sides of a square of that area and six corners, seven with Pinch. A peg is crowded by the corners of other bands near it and by each band it lies inside; hooks and carries go to the least crowded pegs, and a plain release lets go of the most crowded corner. The bands are drawn as capsules: each side is moved off its line by the bend at either end, so the band passes the peg on the outside of the bend, with an arc round each peg; each LED keeps the nearest distance to any of these in sixteenths of an LED, and a profile table turns that distance into cover and shading, lit rubber to its half width and dark beyond it. The pegs' heads are drawn last, over the bands they hold.

const W = 64;
const H = 128;
const TICK = 16667; // microseconds a step, 60 a second
const MAXB = 12; // bands at most
const VMAX = 12; // corners a band may hold
const PRE = 1200; // steps run before the first frame
const RQ = 20; // a band's half width, 16ths of an LED
const ROUT = 28; // the distance its cover reaches, 16ths of an LED
const SPACINGS = [12, 10, 9, 8, 7, 6, 5];
const COUNTS = [2, 3, 4, 5, 6, 7, 8, 10, 12];
const SNAPN = 14; // steps a released corner takes to snap
const LAYN = 12; // steps a new band takes to settle
const LIFTN = 10; // steps a band takes to leave
// rubber colours
const PAL = [
  [232, 60, 40],
  [250, 122, 18],
  [96, 196, 60],
  [20, 178, 160],
  [46, 104, 236],
  [142, 70, 222],
  [238, 78, 140],
  [228, 212, 40],
];
const NPAL = PAL.length;

// sine in Q14, 4096 steps a turn, from the Taylor series in integers
const SIN = new Int32Array(4096);
{
  const Q24 = 16777216;
  for (let i = 0; i <= 1024; i++) {
    const x = Math.floor((i * 26353590) / 1024);
    const x2 = Math.floor((x * x) / Q24);
    let t = Q24 - Math.floor(x2 / 72);
    t = Q24 - Math.floor(Math.floor((x2 * t) / Q24) / 42);
    t = Q24 - Math.floor(Math.floor((x2 * t) / Q24) / 20);
    t = Q24 - Math.floor(Math.floor((x2 * t) / Q24) / 6);
    SIN[i] = Math.floor((Math.floor((x * t) / Q24) + 512) / 1024);
  }
  for (let j = 1; j <= 1024; j++) SIN[1024 + j] = SIN[1024 - j];
  for (let j = 1; j < 2048; j++) SIN[2048 + j] = -SIN[j];
}

function isqrt(n) {
  if (n <= 0) return 0;
  let x = n;
  let y = Math.floor((x + 1) / 2);
  while (y < x) {
    x = y;
    y = Math.floor((x + Math.floor(n / x)) / 2);
  }
  return x;
}

// distance from a squared distance, both in 16ths of an LED, up to ROUT
const SQ = new Uint8Array(ROUT * ROUT + 1);
for (let i = 0; i <= ROUT * ROUT; i++) SQ[i] = isqrt(i);

// a band's cover and shading by distance from its middle, 256ths: lit rubber
// to about its half width, then a dark rim where it lies on whatever is under it,
// so a band laid across another stands off it
const PA = new Int32Array(ROUT + 1);
const PS = new Int32Array(ROUT + 1);
for (let d = 0; d <= ROUT; d++) {
  let a = (ROUT - d) * 40;
  if (a > 240) a = 240;
  PA[d] = a;
  let s = 256 - (((d * d * 100) / (RQ * RQ)) | 0);
  if (d > 18) s = (((256 - (((18 * 18 * 100) / (RQ * RQ)) | 0)) * (25 - d)) / 7) | 0;
  if (s < 0) s = 0;
  PS[d] = s;
}
// the half sine a ringing side takes, at its five inner sixths, Q12
const HALF = [0, 2048, 3547, 4096, 3547, 2048, 0];
// an easing for the finger's drag, Q12, 33 stops
const EASE = new Int32Array(33);
for (let i = 0; i <= 32; i++) EASE[i] = ((i * i * (96 - 2 * i)) * 4096 / 32768) | 0;

const BG = new Uint8Array(W * H * 3); // the board under the lamp
const FB = new Uint8Array(W * H * 3); // this frame
const DIST = new Uint8Array(W * H).fill(255); // nearest side of the band being drawn, 16ths
const TOUCH = new Uint16Array(W * H);

const rnd32 = () => Math.floor(Math.random() * 4294967296) >>> 0;
function next(st) {
  let s = st.seed;
  s = (s ^ (s << 13)) >>> 0;
  s = (s ^ (s >>> 17)) >>> 0;
  s = (s ^ (s << 5)) >>> 0;
  st.seed = s;
  return s;
}
const rndInt = (st, n) => ((next(st) >>> 16) * n) >>> 16;

function newBand() {
  return {
    st: 0, // 0 empty, 1 resting, 2 dragged, 3 snapping, 4 broken, 5 laid on, 6 lifted off
    tm: 0,
    cool: 0, // steps before an empty slot may take a new band
    n: 0,
    vc: new Int32Array(VMAX + 2), // its pegs, grid columns
    vr: new Int32Array(VMAX + 2), // and rows
    col: 0,
    amp: 0, // ringing, 256ths of an LED
    rt: 0, // steps since it was set ringing
    // the drag: which side, where the finger took it (16ths of an LED), the peg it goes to, how long
    e: 0,
    gx: 0,
    gy: 0,
    qc: 0,
    qr: 0,
    dur: 1,
    mv: 0, // 1 when the finger carries a corner off its peg instead of hooking a side
    brk: 0, // breaks when the drag ends
    // the snap: which corner, the free corner and its velocity, the apex it springs to, the chain
    i: 0,
    fx: 0,
    fy: 0,
    fvx: 0,
    fvy: 0,
    tx: 0,
    ty: 0,
    chn: 0,
    chc: new Int32Array(64),
    chr: new Int32Array(64),
    // the break: where along its length, the whole length and how far each end has whipped back
    bs: 0,
    bu: 0,
    blen: 0,
    be: 0,
  };
}

function newState() {
  const bands = [];
  for (let i = 0; i < MAXB; i++) bands.push(newBand());
  return {
    seed: 1,
    init: false,
    tacc: 0,
    bands,
    ord: new Int32Array(MAXB), // bottom to top
    sp: 8, // the grid
    cols: 8,
    rows: 16,
    x0: 4,
    y0: 4,
    gi: -1,
    target: 6,
    wait: 0, // the finger's rest
    k1: 0,
    k2: 4096,
    k3: 0,
    k4: 245,
  };
}

function readKnobs(st, kv) {
  st.k1 = Math.max(-4096, Math.min(4096, Math.floor(kv[0] * 4096)));
  st.k2 = Math.max(0, Math.min(8192, Math.floor(kv[1] * 2048)));
  st.k3 = Math.max(-4096, Math.min(4096, Math.floor(kv[2] * 4096)));
  st.k4 = Math.max(-4096, Math.min(4096, Math.floor(kv[3] * 4096)));
}

const gridIndex = (st) => ((st.k1 + 4096) * 6 + 4096) >> 13;
const countOf = (st) => COUNTS[(st.k2 + 512) >> 10];
// a band's area the finger aims at, as 4096ths of the board
function spanFrac(st) {
  const u = st.k3 + 4096; // 0..8192
  const F = [49, 140, 400, 820, 1500];
  const j = u >> 11;
  if (j >= 4) return F[4];
  return F[j] + ((((F[j + 1] - F[j]) * (u & 2047)) / 2048) | 0);
}
// how far a hook may reach, in LEDs
const reachOf = (st) => 10 + (((st.k3 + 4096) * 36) >> 13);
// a hook's chance of pushing inward, 4096ths
const pinchOf = (st) => (st.k4 < 0 ? (((st.k4 + 4096) * 585) >> 12) : 585 + ((st.k4 * 2000) >> 12));
// a hook's chance of breaking the band, 4096ths, before its stretch
const breakBase = (st) => (st.k3 < 0 ? 0 : (st.k3 * 160) >> 12);

function setGrid(st, gi) {
  const s = SPACINGS[gi];
  st.gi = gi;
  st.sp = s;
  st.cols = (((W - 6) / s) | 0) + 1;
  st.rows = (((H - 6) / s) | 0) + 1;
  st.x0 = (W - (st.cols - 1) * s) >> 1;
  st.y0 = (H - (st.rows - 1) * s) >> 1;
}

const pegX = (st, c) => (st.x0 + c * st.sp) << 4;
const pegY = (st, r) => (st.y0 + r * st.sp) << 4;
const cross = (ax, ay, bx, by, cx, cy) => (bx - ax) * (cy - ay) - (by - ay) * (cx - ax);
const sgn = (v) => (v > 0 ? 1 : v < 0 ? -1 : 0);

function area2(b) {
  let s = 0;
  const n = b.n;
  for (let i = 0; i < n; i++) {
    const j = i + 1 === n ? 0 : i + 1;
    s += b.vc[i] * b.vr[j] - b.vc[j] * b.vr[i];
  }
  return s;
}

// do segments a-b and c-d meet, counting a touch, in grid integers
function meets(ax, ay, bx, by, cx, cy, dx, dy) {
  const d1 = sgn(cross(ax, ay, bx, by, cx, cy));
  const d2 = sgn(cross(ax, ay, bx, by, dx, dy));
  const d3 = sgn(cross(cx, cy, dx, dy, ax, ay));
  const d4 = sgn(cross(cx, cy, dx, dy, bx, by));
  if (d1 * d2 < 0 && d3 * d4 < 0) return true;
  const on = (px, py, qx, qy, rx, ry) =>
    Math.min(px, qx) <= rx && rx <= Math.max(px, qx) && Math.min(py, qy) <= ry && ry <= Math.max(py, qy);
  if (d1 === 0 && on(ax, ay, bx, by, cx, cy)) return true;
  if (d2 === 0 && on(ax, ay, bx, by, dx, dy)) return true;
  if (d3 === 0 && on(cx, cy, dx, dy, ax, ay)) return true;
  if (d4 === 0 && on(cx, cy, dx, dy, bx, by)) return true;
  return false;
}

// does a closed list of pegs cross itself
function tangled(c, r, n) {
  for (let i = 0; i < n; i++) {
    const i2 = i + 1 === n ? 0 : i + 1;
    for (let j = i + 1; j < n; j++) {
      const j2 = j + 1 === n ? 0 : j + 1;
      if (j === i2 || i === j2) continue;
      if (meets(c[i], r[i], c[i2], r[i2], c[j], r[j], c[j2], r[j2])) return true;
    }
  }
  for (let i = 0; i < n; i++) for (let j = i + 1; j < n; j++) if (c[i] === c[j] && r[i] === r[j]) return true;
  return false;
}

// is a peg strictly inside a band, by its crossings
function inside(b, qc, qr) {
  let k = 0;
  const n = b.n;
  for (let i = 0; i < n; i++) {
    const j = i + 1 === n ? 0 : i + 1;
    const ac = b.vc[i];
    const ar = b.vr[i];
    const bc = b.vc[j];
    const br = b.vr[j];
    if (ar > qr !== br > qr) {
      // where the side crosses the peg's row, against the peg's column
      const s = cross(ac, ar, bc, br, qc, qr);
      if (br > ar ? s > 0 : s < 0) k++;
    }
  }
  return (k & 1) === 1;
}

// how crowded a peg is by the other bands: their corners near it, and each band it lies inside
function crowd(st, skip, qc, qr) {
  let s = 0;
  for (let k = 0; k < MAXB; k++) {
    const b = st.bands[k];
    if (k === skip || b.st === 0 || b.st === 4 || b.st === 6) continue;
    for (let i = 0; i < b.n; i++) {
      let dc = b.vc[i] - qc;
      let dr = b.vr[i] - qr;
      if (dc < 0) dc = -dc;
      if (dr < 0) dr = -dr;
      const m = dc > dr ? dc : dr;
      if (m <= 2) s += 3 - m;
    }
    if (inside(b, qc, qr)) s += 4;
  }
  return s;
}

function toTop(st, k) {
  let j = 0;
  for (let i = 0; i < MAXB; i++) if (st.ord[i] !== k) st.ord[j++] = st.ord[i];
  st.ord[MAXB - 1] = k;
}

function ring(b, a) {
  if (a > b.amp) b.amp = a;
  b.rt = 0;
}

// the band's area in LED squared, and its length in 16ths of an LED
const areaLed = (st, b) => ((Math.abs(area2(b)) * st.sp * st.sp) >> 1);
function perimeter(st, b) {
  let s = 0;
  for (let i = 0; i < b.n; i++) {
    const j = i + 1 === b.n ? 0 : i + 1;
    const dx = (b.vc[j] - b.vc[i]) * st.sp * 16;
    const dy = (b.vr[j] - b.vr[i]) * st.sp * 16;
    s += isqrt(dx * dx + dy * dy);
  }
  return s;
}

// a length in grid steps, 16ths
const glen = (dc, dr) => isqrt((dc * dc + dr * dr) * 256);

function leastColour(st) {
  const used = new Int32Array(NPAL);
  for (let k = 0; k < MAXB; k++) if (st.bands[k].st !== 0) used[st.bands[k].col]++;
  let best = rndInt(st, NPAL);
  for (let j = 0; j < NPAL; j++) {
    const c = (best + j) % NPAL;
    if (used[c] < used[best]) best = c;
  }
  return best;
}

// a new band round one cell of pegs where the board is emptiest
function lay(st, k, instant) {
  const b = st.bands[k];
  let bc = 0;
  let br = 0;
  let bs = 1 << 30;
  for (let t = 0; t < 8; t++) {
    const c = rndInt(st, st.cols - 1);
    const r = rndInt(st, st.rows - 1);
    const s = crowd(st, k, c, r) + crowd(st, k, c + 1, r + 1);
    if (s < bs) {
      bs = s;
      bc = c;
      br = r;
    }
  }
  const tri = rndInt(st, 3);
  b.n = tri === 0 ? 3 : 4;
  b.vc[0] = bc;
  b.vr[0] = br;
  b.vc[1] = bc + 1;
  b.vr[1] = br;
  b.vc[2] = bc + 1;
  b.vr[2] = br + 1;
  b.vc[3] = bc;
  b.vr[3] = br + 1;
  b.col = leastColour(st);
  b.amp = 0;
  b.rt = 0;
  b.tm = 0;
  b.st = instant ? 1 : 5;
  toTop(st, k);
}

// the chain of pegs a band catches on when corner i lets go
function chainFor(st, b, i, oc, or) {
  const n = b.n;
  const ia = i === 0 ? n - 1 : i - 1;
  const ib = i + 1 === n ? 0 : i + 1;
  const ac = b.vc[ia];
  const ar = b.vr[ia];
  const pc = b.vc[i];
  const pr = b.vr[i];
  const bc = b.vc[ib];
  const br = b.vr[ib];
  const s0 = sgn(cross(ac, ar, pc, pr, bc, br));
  if (s0 === 0) return 0;
  // the pegs strictly inside the triangle, and its two far corners
  const xs = [ac, bc];
  const ys = [ar, br];
  const c0 = Math.min(ac, pc, bc);
  const c1 = Math.max(ac, pc, bc);
  const r0 = Math.min(ar, pr, br);
  const r1 = Math.max(ar, pr, br);
  for (let r = r0; r <= r1; r++) {
    for (let c = c0; c <= c1; c++) {
      const a1 = sgn(cross(ac, ar, pc, pr, c, r));
      const a2 = sgn(cross(pc, pr, bc, br, c, r));
      const a3 = sgn(cross(bc, br, ac, ar, c, r));
      if (a1 === s0 && a2 === s0 && a3 === s0) {
        xs.push(c);
        ys.push(r);
      }
    }
  }
  const m = xs.length;
  if (m === 2) return 0;
  // their convex hull, Andrew's monotone chain, counterclockwise; sorted by row, then column,
  // the order the pegs were found in, so the sort only moves the two corners
  const idx = [];
  for (let j = 0; j < m; j++) idx.push(j);
  for (let a = 1; a < m; a++) {
    const v = idx[a];
    let b2 = a - 1;
    while (b2 >= 0 && (ys[idx[b2]] > ys[v] || (ys[idx[b2]] === ys[v] && xs[idx[b2]] > xs[v]))) {
      idx[b2 + 1] = idx[b2];
      b2--;
    }
    idx[b2 + 1] = v;
  }
  const hull = new Int32Array(2 * m + 2);
  let h = 0;
  for (let a = 0; a < m; a++) {
    const v = idx[a];
    while (h >= 2 && cross(xs[hull[h - 2]], ys[hull[h - 2]], xs[hull[h - 1]], ys[hull[h - 1]], xs[v], ys[v]) <= 0) h--;
    hull[h++] = v;
  }
  const lo = h + 1;
  for (let a = m - 2; a >= 0; a--) {
    const v = idx[a];
    while (h >= lo && cross(xs[hull[h - 2]], ys[hull[h - 2]], xs[hull[h - 1]], ys[hull[h - 1]], xs[v], ys[v]) <= 0) h--;
    hull[h++] = v;
  }
  h--; // the last repeats the first
  // walk the hull from A to B on P's side: P left of A->B walks it backward
  const side = sgn(cross(ac, ar, bc, br, pc, pr));
  let at = 0;
  while (hull[at] !== 0) at++;
  let k = 0;
  const stepDir = side > 0 ? h - 1 : 1;
  let j = (at + stepDir) % h;
  while (hull[j] !== 1 && k < 60) {
    oc[k] = xs[hull[j]];
    or[k] = ys[hull[j]];
    k++;
    j = (j + stepDir) % h;
  }
  return k;
}

function tryRelease(st, k, i) {
  const b = st.bands[k];
  const chc = b.chc;
  const chr = b.chr;
  const m = chainFor(st, b, i, chc, chr);
  const n2 = b.n - 1 + m;
  if (n2 < 3 || n2 > VMAX) return false;
  const c = new Int32Array(n2);
  const r = new Int32Array(n2);
  let j = 0;
  for (let a = 0; a < b.n; a++) {
    if (a === i) {
      for (let q = 0; q < m; q++) {
        c[j] = chc[q];
        r[j] = chr[q];
        j++;
      }
    } else {
      c[j] = b.vc[a];
      r[j] = b.vr[a];
      j++;
    }
  }
  if (tangled(c, r, n2)) return false;
  // spring the free corner to the chain's apex, or to the middle of the straight side
  const n = b.n;
  const ia = i === 0 ? n - 1 : i - 1;
  const ib = i + 1 === n ? 0 : i + 1;
  let tx = (pegX(st, b.vc[ia]) + pegX(st, b.vc[ib])) >> 1;
  let ty = (pegY(st, b.vr[ia]) + pegY(st, b.vr[ib])) >> 1;
  let best = -1;
  for (let q = 0; q < m; q++) {
    const d = Math.abs(cross(b.vc[ia], b.vr[ia], b.vc[ib], b.vr[ib], chc[q], chr[q]));
    if (d > best) {
      best = d;
      tx = pegX(st, chc[q]);
      ty = pegY(st, chr[q]);
    }
  }
  b.chn = m;
  b.i = i;
  b.fx = pegX(st, b.vc[i]);
  b.fy = pegY(st, b.vr[i]);
  b.fvx = 0;
  b.fvy = 0;
  b.tx = tx;
  b.ty = ty;
  b.st = 3;
  b.tm = 0;
  toTop(st, k);
  return true;
}

// a corner the band runs straight through holds nothing: it goes
function tidy(b) {
  let i = 0;
  while (i < b.n && b.n > 3) {
    const h = i === 0 ? b.n - 1 : i - 1;
    const j = i + 1 === b.n ? 0 : i + 1;
    const z = cross(b.vc[h], b.vr[h], b.vc[i], b.vr[i], b.vc[j], b.vr[j]);
    const dot = (b.vc[i] - b.vc[h]) * (b.vc[j] - b.vc[i]) + (b.vr[i] - b.vr[h]) * (b.vr[j] - b.vr[i]);
    if (z === 0 && dot > 0) {
      for (let a = i; a < b.n - 1; a++) {
        b.vc[a] = b.vc[a + 1];
        b.vr[a] = b.vr[a + 1];
      }
      b.n--;
    } else i++;
  }
}

function finishRelease(st, b) {
  const i = b.i;
  const m = b.chn;
  const n2 = b.n - 1 + m;
  const c = new Int32Array(VMAX + 2);
  const r = new Int32Array(VMAX + 2);
  let j = 0;
  for (let a = 0; a < b.n; a++) {
    if (a === i) {
      for (let q = 0; q < m; q++) {
        c[j] = b.chc[q];
        r[j] = b.chr[q];
        j++;
      }
    } else {
      c[j] = b.vc[a];
      r[j] = b.vr[a];
      j++;
    }
  }
  for (let a = 0; a < n2; a++) {
    b.vc[a] = c[a];
    b.vr[a] = r[a];
  }
  b.n = n2;
  tidy(b);
  // the snap's size sets the ring
  const dx = b.fx - b.tx;
  const dy = b.fy - b.ty;
  let a = (isqrt(dx * dx + dy * dy) * 16) / 3 | 0;
  a += 300;
  if (a > 900) a = 900;
  ring(b, a);
  b.st = 1;
}

function tryHook(st, k) {
  const b = st.bands[k];
  const n = b.n;
  if (n >= VMAX) return false;
  const ar = area2(b);
  const o = ar > 0 ? 1 : -1;
  const inward = rndInt(st, 4096) < pinchOf(st);
  // a side, the longer of two
  let e = rndInt(st, n);
  {
    const e2 = rndInt(st, n);
    const len = (q) => {
      const q2 = q + 1 === n ? 0 : q + 1;
      const dc = b.vc[q2] - b.vc[q];
      const dr = b.vr[q2] - b.vr[q];
      return dc * dc + dr * dr;
    };
    if (len(e2) > len(e)) e = e2;
  }
  const e1 = e + 1 === n ? 0 : e + 1;
  const ac = b.vc[e];
  const arr = b.vr[e];
  const bc = b.vc[e1];
  const br = b.vr[e1];
  const u = 1024 + rndInt(st, 2048); // where along the side, Q12
  const gc = (ac << 12) + (bc - ac) * u; // in grid units, Q12
  const gr = (arr << 12) + (br - arr) * u;
  const dc = bc - ac;
  const dr = br - arr;
  const ln = isqrt(dc * dc + dr * dr) || 1;
  // the outward normal: the band's inside is left of each side when its area is positive
  let nx = ((dr * 4096) / ln) | 0;
  let ny = ((-dc * 4096) / ln) | 0;
  if (o < 0) {
    nx = -nx;
    ny = -ny;
  }
  if (inward) {
    nx = -nx;
    ny = -ny;
  }
  const tx = ((dc * 4096) / ln) | 0;
  const ty = ((dr * 4096) / ln) | 0;
  const reachSteps = Math.max(1, ((reachOf(st) + (st.sp >> 1)) / st.sp) | 0);
  let qc = -1;
  let qr = -1;
  let bs = 1 << 30;
  for (let t = 0; t < 6; t++) {
    const rr = 1 + rndInt(st, inward ? Math.max(1, reachSteps >> 1) : reachSteps);
    const lat = rndInt(st, 3) - 1;
    const cc = (gc + nx * rr + tx * lat + 2048) >> 12;
    const cr = (gr + ny * rr + ty * lat + 2048) >> 12;
    if (cc < 0 || cr < 0 || cc >= st.cols || cr >= st.rows) continue;
    let dup = false;
    for (let a = 0; a < n; a++) if (b.vc[a] === cc && b.vr[a] === cr) dup = true;
    if (dup) continue;
    const side = sgn(cross(ac, arr, bc, br, cc, cr));
    // outward lies right of the side for a positive band
    const want = inward ? o : -o;
    if (side !== want) continue;
    const ins = inside(b, cc, cr);
    if (ins !== inward) continue;
    // the band with its new corner may cross nothing of itself
    const tc = new Int32Array(n + 1);
    const tr = new Int32Array(n + 1);
    for (let a = 0, j = 0; a < n; a++) {
      tc[j] = b.vc[a];
      tr[j] = b.vr[a];
      j++;
      if (a === e) {
        tc[j] = cc;
        tr[j] = cr;
        j++;
      }
    }
    const bad = tangled(tc, tr, n + 1);
    if (bad) continue;
    const s = crowd(st, k, cc, cr) * 4 + rndInt(st, 4);
    if (s < bs) {
      bs = s;
      qc = cc;
      qr = cr;
    }
  }
  if (qc < 0) return false;
  b.e = e;
  b.gx = (((gc * st.sp) >> 8) + (st.x0 << 4)) | 0;
  b.gy = (((gr * st.sp) >> 8) + (st.y0 << 4)) | 0;
  b.qc = qc;
  b.qr = qr;
  const ddx = (pegX(st, qc) - b.gx) >> 4;
  const ddy = (pegY(st, qr) - b.gy) >> 4;
  b.dur = 20 + ((isqrt(ddx * ddx + ddy * ddy) * 3) >> 2);
  if (b.dur > 54) b.dur = 54;
  b.mv = 0;
  b.tm = 0;
  b.st = 2;
  toTop(st, k);
  return true;
}

const TCJ = new Int32Array(VMAX + 4);
const TRJ = new Int32Array(VMAX + 4);

// the finger lifts a corner off its peg and stretches it out to a farther one:
// the band grows and keeps as many corners
function tryMove(st, k) {
  const b = st.bands[k];
  const n = b.n;
  const ar = area2(b);
  const o = ar > 0 ? 1 : -1;
  const e = rndInt(st, n);
  const h = e === 0 ? n - 1 : e - 1;
  const j = e + 1 === n ? 0 : e + 1;
  const vc = b.vc[e];
  const vr = b.vr[e];
  // outward: away from the middle of its neighbours where the corner sticks out, toward it where it is pinched in
  let dc = vc * 2 - b.vc[h] - b.vc[j];
  let dr = vr * 2 - b.vr[h] - b.vr[j];
  if (sgn(cross(b.vc[h], b.vr[h], vc, vr, b.vc[j], b.vr[j])) !== o) {
    dc = -dc;
    dr = -dr;
  }
  const ln = isqrt(dc * dc + dr * dr);
  if (ln === 0) return false;
  const nx = ((dc * 4096) / ln) | 0;
  const ny = ((dr * 4096) / ln) | 0;
  const reachSteps = Math.max(1, ((reachOf(st) + (st.sp >> 1)) / st.sp) | 0);
  let qc = -1;
  let qr = -1;
  let bs = 1 << 30;
  for (let t = 0; t < 6; t++) {
    const rr = 1 + rndInt(st, reachSteps);
    const lat = rndInt(st, 3) - 1;
    const cc = ((vc << 12) + nx * rr - ny * lat + 2048) >> 12;
    const cr = ((vr << 12) + ny * rr + nx * lat + 2048) >> 12;
    if (cc < 0 || cr < 0 || cc >= st.cols || cr >= st.rows) continue;
    let dup = false;
    for (let a = 0; a < n; a++) if (b.vc[a] === cc && b.vr[a] === cr) dup = true;
    if (dup) continue;
    for (let a = 0; a < n; a++) {
      TCJ[a] = a === e ? cc : b.vc[a];
      TRJ[a] = a === e ? cr : b.vr[a];
    }
    let s2 = 0;
    for (let a = 0; a < n; a++) {
      const q = a + 1 === n ? 0 : a + 1;
      s2 += TCJ[a] * TRJ[q] - TCJ[q] * TRJ[a];
    }
    // it has to grow, and stay the same way round
    if (s2 * o <= ar * o) continue;
    if (tangled(TCJ, TRJ, n)) continue;
    const s = crowd(st, k, cc, cr) * 4 + rndInt(st, 4);
    if (s < bs) {
      bs = s;
      qc = cc;
      qr = cr;
    }
  }
  if (qc < 0) return false;
  b.e = e;
  b.mv = 1;
  b.gx = pegX(st, vc);
  b.gy = pegY(st, vr);
  b.qc = qc;
  b.qr = qr;
  const ddx = (pegX(st, qc) - b.gx) >> 4;
  const ddy = (pegY(st, qr) - b.gy) >> 4;
  b.dur = 20 + ((isqrt(ddx * ddx + ddy * ddy) * 3) >> 2);
  if (b.dur > 54) b.dur = 54;
  b.tm = 0;
  b.st = 2;
  toTop(st, k);
  return true;
}

function finishHook(st, b) {
  const n = b.n;
  if (b.mv) {
    b.vc[b.e] = b.qc;
    b.vr[b.e] = b.qr;
    b.mv = 0;
  } else {
    for (let a = n; a > b.e + 1; a--) {
      b.vc[a] = b.vc[a - 1];
      b.vr[a] = b.vr[a - 1];
    }
    b.vc[b.e + 1] = b.qc;
    b.vr[b.e + 1] = b.qr;
    b.n = n + 1;
  }
  ring(b, 200);
  b.st = 1;
  // stretched too far, it breaks
  const p = perimeter(st, b) >> 4;
  let ch = breakBase(st) + (p > 260 ? ((p - 260) * 4096) / 600 | 0 : 0);
  if (rndInt(st, 4096) < ch) startBreak(st, b);
}

function startBreak(st, b) {
  // at the middle of its longest side
  let best = -1;
  let bs = 0;
  for (let i = 0; i < b.n; i++) {
    const j = i + 1 === b.n ? 0 : i + 1;
    const dc = b.vc[j] - b.vc[i];
    const dr = b.vr[j] - b.vr[i];
    const l = dc * dc + dr * dr;
    if (l > best) {
      best = l;
      bs = i;
    }
  }
  b.bs = bs;
  b.bu = 1024 + rndInt(st, 2048);
  b.blen = perimeter(st, b);
  b.be = 0;
  b.st = 4;
  b.tm = 0;
}

// the finger's next move
function act(st) {
  const tgt = countOf(st);
  let live = 0;
  let empty = -1;
  for (let k = 0; k < MAXB; k++) {
    const b = st.bands[k];
    if (b.st === 1 || b.st === 2 || b.st === 3 || b.st === 5) live++;
    else if (b.st === 0 && b.cool === 0 && empty < 0) empty = k;
  }
  if (live < tgt && empty >= 0) {
    lay(st, empty, false);
    st.wait = 8 + rndInt(st, 10);
    return;
  }
  if (live > tgt) {
    for (let i = 0; i < MAXB; i++) {
      const k = st.ord[i];
      const b = st.bands[k];
      if (b.st === 1) {
        b.st = 6;
        b.tm = 0;
        break;
      }
    }
    st.wait = 6 + rndInt(st, 8);
    return;
  }
  // now and then the band left alone longest comes off, and a new one goes on where the board is emptiest
  if (rndInt(st, 28) === 0) {
    for (let i = 0; i < MAXB; i++) {
      const b = st.bands[st.ord[i]];
      if (b.st === 1) {
        b.st = 6;
        b.tm = 0;
        break;
      }
    }
    st.wait = 6 + rndInt(st, 8);
    return;
  }
  // a band: of two drawn at random, the one farther from the size the finger wants
  const want = (spanFrac(st) * ((st.cols - 1) * st.sp) * ((st.rows - 1) * st.sp)) >> 12;
  // and how long it may grow, in LEDs: about five sides of a square that size,
  // a little more when the finger pinches, so no band reaches across the board on thin arms
  const pmax = (isqrt(want) * (20 + ((pinchOf(st) * 10) >> 12))) >> 2;
  // and how many corners: a geoboard band reads best with few, more when it pinches
  const ncap = 6 + ((pinchOf(st) * 3) >> 12);
  let rest = 0;
  for (let k = 0; k < MAXB; k++) if (st.bands[k].st === 1) rest++;
  let pick = -1;
  let far = -1;
  for (let t = 0; t < 2 && rest > 0; t++) {
    let q = rndInt(st, rest);
    for (let kk = 0; kk < MAXB; kk++) {
      if (st.bands[kk].st !== 1) continue;
      if (q-- > 0) continue;
      const a = areaLed(st, st.bands[kk]) + 1;
      let f = a > want ? ((a * 16) / (want + 1)) | 0 : ((want * 16) / a) | 0;
      const pk = perimeter(st, st.bands[kk]) >> 4;
      if (pk > pmax && ((pk * 32) / pmax | 0) > f) f = (pk * 32) / pmax | 0;
      if (f > far) {
        far = f;
        pick = kk;
      }
      break;
    }
  }
  if (pick < 0) {
    st.wait = 10;
    return;
  }
  const b = st.bands[pick];
  const a = areaLed(st, b);
  const p = perimeter(st, b) >> 4;
  let mode; // 0 hook, 1 release, 2 pluck, 3 carry a corner out
  const r = rndInt(st, 100);
  if (b.n <= 3) mode = r < 90 ? 0 : 2;
  else if (b.n >= VMAX) mode = r < 90 ? 1 : 2;
  else if (p > pmax) mode = r < 88 ? 1 : 2;
  else if (b.n >= ncap) mode = a * 10 < want * 7 ? (r < 80 ? 3 : r < 90 ? 1 : 2) : r < 85 ? 1 : 2;
  else if (a * 10 < want * 7) mode = r < 55 ? 0 : r < 80 ? 3 : r < 90 ? 1 : 2;
  else if (a * 100 > want * 145) mode = r < 85 ? 1 : r < 92 ? 0 : 2;
  else mode = r < 40 ? 0 : r < 52 ? 3 : r < 88 ? 1 : 2;
  let done = false;
  if (mode === 0) done = tryHook(st, pick);
  else if (mode === 3) done = tryMove(st, pick);
  else if (mode === 1) {
    // the corner farthest out when it is too big, any corner otherwise
    const n = b.n;
    let start = rndInt(st, n);
    if (p > pmax) {
      // too long: the sharpest spike, the corner whose going shortens it most
      let fd = -1;
      for (let i = 0; i < n; i++) {
        const h = i === 0 ? n - 1 : i - 1;
        const j = i + 1 === n ? 0 : i + 1;
        const d = glen(b.vc[i] - b.vc[h], b.vr[i] - b.vr[h]) + glen(b.vc[j] - b.vc[i], b.vr[j] - b.vr[i]) - glen(b.vc[j] - b.vc[h], b.vr[j] - b.vr[h]);
        if (d > fd) {
          fd = d;
          start = i;
        }
      }
    } else if (b.n >= ncap) {
      // too many corners: the one whose going catches the fewest pegs
      let fm = 1 << 30;
      const s0 = start;
      for (let q = 0; q < n; q++) {
        const i = (s0 + q) % n;
        const m = chainFor(st, b, i, b.chc, b.chr);
        if (m < fm) {
          fm = m;
          start = i;
        }
      }
    } else if (a * 100 <= want * 145) {
      // otherwise the corner deepest among the other bands, so bands spread over the board
      let fc = -1;
      const s0 = start;
      for (let q = 0; q < n; q++) {
        const i = (s0 + q) % n;
        const c = crowd(st, pick, b.vc[i], b.vr[i]);
        if (c > fc) {
          fc = c;
          start = i;
        }
      }
    } else {
      let cx = 0;
      let cy = 0;
      for (let i = 0; i < n; i++) {
        cx += b.vc[i];
        cy += b.vr[i];
      }
      let fd = -1;
      for (let i = 0; i < n; i++) {
        const dx = b.vc[i] * n - cx;
        const dy = b.vr[i] * n - cy;
        const d = dx * dx + dy * dy;
        if (d > fd) {
          fd = d;
          start = i;
        }
      }
    }
    for (let j = 0; j < n && !done; j++) done = tryRelease(st, pick, (start + j) % n);
  }
  if (!done) {
    ring(b, 380 + rndInt(st, 260));
    b.rt = 0;
  }
  // between bursts the finger rests
  st.wait = rndInt(st, 9) === 0 ? 100 + rndInt(st, 160) : 8 + rndInt(st, 26);
}

// a new grid: every band moves to the nearest pegs of it, and twangs
function regrid(st, gi) {
  const ox = st.x0;
  const oy = st.y0;
  const os = st.sp;
  for (let k = 0; k < MAXB; k++) {
    const b = st.bands[k];
    if (b.st === 3) finishRelease(st, b);
    if (b.st === 2) {
      b.st = 1;
      b.mv = 0;
    }
  }
  setGrid(st, gi);
  for (let k = 0; k < MAXB; k++) {
    const b = st.bands[k];
    if (b.st === 0) continue;
    let m = 0;
    for (let i = 0; i < b.n; i++) {
      const x = ox + b.vc[i] * os;
      const y = oy + b.vr[i] * os;
      let c = (((x - st.x0) * 2 + st.sp) / (2 * st.sp)) | 0;
      let r = (((y - st.y0) * 2 + st.sp) / (2 * st.sp)) | 0;
      if (x < st.x0) c = 0;
      if (y < st.y0) r = 0;
      if (c > st.cols - 1) c = st.cols - 1;
      if (r > st.rows - 1) r = st.rows - 1;
      if (m > 0 && b.vc[m - 1] === c && b.vr[m - 1] === r) continue;
      b.vc[m] = c;
      b.vr[m] = r;
      m++;
    }
    while (m > 1 && b.vc[m - 1] === b.vc[0] && b.vr[m - 1] === b.vr[0]) m--;
    b.n = m;
    if (m < 3 || tangled(b.vc, b.vr, m) || area2(b) === 0) {
      if (b.st === 4 || b.st === 6) b.st = 0;
      else lay(st, k, true);
    }
    ring(b, 420);
  }
}

function begin(st) {
  st.seed = rnd32() | 1;
  for (let i = 0; i < MAXB; i++) st.ord[i] = i;
  setGrid(st, gridIndex(st));
  const tgt = countOf(st);
  for (let k = 0; k < tgt; k++) lay(st, k, true);
  for (let s = 0; s < PRE; s++) step(st);
}

function step(st) {
  const gi = gridIndex(st);
  if (gi !== st.gi) regrid(st, gi);
  let busy = false;
  for (let k = 0; k < MAXB; k++) {
    const b = st.bands[k];
    if (b.cool > 0) b.cool--;
    if (b.amp > 0) {
      b.amp -= (b.amp * 22) >> 10;
      if (b.amp < 12) b.amp = 0;
      b.rt++;
    }
    switch (b.st) {
      case 2:
        busy = true;
        if (++b.tm >= b.dur) finishHook(st, b);
        break;
      case 3: {
        busy = true;
        b.fvx += (((b.tx - b.fx) * 60) >> 8) - ((b.fvx * 70) >> 8);
        b.fvy += (((b.ty - b.fy) * 60) >> 8) - ((b.fvy * 70) >> 8);
        b.fx += b.fvx;
        b.fy += b.fvy;
        if (++b.tm >= SNAPN) finishRelease(st, b);
        break;
      }
      case 4:
        b.be += 96;
        if (b.be * 2 >= b.blen) {
          b.st = 0;
          b.cool = 90 + rndInt(st, 90);
        }
        break;
      case 5:
        busy = true;
        if (++b.tm >= LAYN) {
          b.st = 1;
          ring(b, 520);
        }
        break;
      case 6:
        busy = true;
        if (++b.tm >= LIFTN) {
          b.st = 0;
          b.cool = 20;
        }
        break;
      default:
        break;
    }
  }
  if (st.wait > 0) st.wait--;
  else if (!busy) act(st);
}

export function update(dt, input, params) {
  if (!params.st) params.st = newState();
  const st = params.st;
  readKnobs(st, (input && input.knobValues) || [0, 2, 0, 0.06]);
  let us = Math.round(dt * 1e6);
  if (us > 100000) us = 100000;
  if (!st.init) {
    st.init = true;
    makeBoard();
    begin(st);
  }
  st.tacc += us;
  while (st.tacc >= TICK) {
    st.tacc -= TICK;
    step(st);
  }
}

// -------- drawing --------

// a dark slate board, a little lighter in the lamp's pool at the upper left
function makeBoard() {
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const dx = x - 18;
      const dy = y - 34;
      let g = 256 - (((dx * dx + dy * dy) * 256) / 9000 | 0);
      if (g < 0) g = 0;
      const k = (y * W + x) * 3;
      BG[k] = 7 + ((g * 13) >> 8);
      BG[k + 1] = 8 + ((g * 15) >> 8);
      BG[k + 2] = 10 + ((g * 17) >> 8);
    }
  }
}

let ntouch = 0;

// one side as a capsule into DIST: a to b in 16ths of an LED
function capsule(ax, ay, bx, by) {
  const dx = bx - ax;
  const dy = by - ay;
  const l2 = dx * dx + dy * dy;
  const L = isqrt(l2);
  const ux = L > 0 ? ((dx * 4096) / L) | 0 : 4096;
  const uy = L > 0 ? ((dy * 4096) / L) | 0 : 0;
  const steep = (dy < 0 ? -dy : dy) >= (dx < 0 ? -dx : dx);
  const half = L > 0 ? ((ROUT * L) / (steep ? (dy < 0 ? -dy : dy) : dx < 0 ? -dx : dx)) | 0 : ROUT;
  if (steep) {
    let y0 = ((ay < by ? ay : by) - ROUT - 10) >> 4;
    let y1 = ((ay > by ? ay : by) + ROUT - 6) >> 4;
    if (y0 < 0) y0 = 0;
    if (y1 > H - 1) y1 = H - 1;
    const ylo = ay < by ? ay : by;
    const yhi = ay > by ? ay : by;
    for (let y = y0; y <= y1; y++) {
      let py = (y << 4) + 8;
      if (py < ylo) py = ylo;
      if (py > yhi) py = yhi;
      const xl = dy !== 0 ? ax + (((py - ay) * dx) / dy | 0) : ax;
      let x0 = (xl - half - 10) >> 4;
      let x1 = (xl + half - 6) >> 4;
      if (x0 < 0) x0 = 0;
      if (x1 > W - 1) x1 = W - 1;
      for (let x = x0; x <= x1; x++) plot(x, y, ax, ay, bx, by, ux, uy, L);
    }
  } else {
    let x0 = ((ax < bx ? ax : bx) - ROUT - 10) >> 4;
    let x1 = ((ax > bx ? ax : bx) + ROUT - 6) >> 4;
    if (x0 < 0) x0 = 0;
    if (x1 > W - 1) x1 = W - 1;
    const xlo = ax < bx ? ax : bx;
    const xhi = ax > bx ? ax : bx;
    for (let x = x0; x <= x1; x++) {
      let px = (x << 4) + 8;
      if (px < xlo) px = xlo;
      if (px > xhi) px = xhi;
      const yl = ay + (((px - ax) * dy) / dx | 0);
      let y0 = (yl - half - 10) >> 4;
      let y1 = (yl + half - 6) >> 4;
      if (y0 < 0) y0 = 0;
      if (y1 > H - 1) y1 = H - 1;
      for (let y = y0; y <= y1; y++) plot(x, y, ax, ay, bx, by, ux, uy, L);
    }
  }
}

function plot(x, y, ax, ay, bx, by, ux, uy, L) {
  const px = (x << 4) + 8;
  const py = (y << 4) + 8;
  const rx = px - ax;
  const ry = py - ay;
  const t = (rx * ux + ry * uy) >> 12;
  let d;
  if (t < 0) {
    const d2 = rx * rx + ry * ry;
    if (d2 > ROUT * ROUT) return;
    d = SQ[d2];
  } else if (t > L) {
    const ex = px - bx;
    const ey = py - by;
    const d2 = ex * ex + ey * ey;
    if (d2 > ROUT * ROUT) return;
    d = SQ[d2];
  } else {
    d = (rx * uy - ry * ux) >> 12;
    if (d < 0) d = -d;
    if (d > ROUT) return;
  }
  const i = y * W + x;
  const was = DIST[i];
  if (was === 255) TOUCH[ntouch++] = i;
  if (d < was) DIST[i] = d;
}

// one side, ringing if the band rings: the first mode, its pitch rising as it shortens
function side(b, ax, ay, bx, by, j) {
  if (b.amp < 48) {
    capsule(ax, ay, bx, by);
    return;
  }
  const dx = bx - ax;
  const dy = by - ay;
  const L = isqrt(dx * dx + dy * dy);
  if (L < 32) {
    capsule(ax, ay, bx, by);
    return;
  }
  const len = L >> 4; // LEDs
  let w = (3800 / len) | 0;
  if (w < 80) w = 80;
  if (w > 600) w = 600;
  const c = SIN[(b.rt * w + j * 1100 + 1024) & 4095];
  let am = len >= 32 ? b.amp : (b.amp * len) >> 5;
  am = (am * c) >> 14; // 256ths of an LED
  const nx = -((dy * 4096) / L | 0);
  const ny = (dx * 4096) / L | 0;
  let lx = ax;
  let ly = ay;
  for (let k = 1; k <= 6; k++) {
    const off = ((am * HALF[k]) >> 12) >> 4; // 16ths of an LED
    const qx = ax + ((dx * k) / 6 | 0) + ((off * nx) >> 12);
    const qy = ay + ((dy * k) / 6 | 0) + ((off * ny) >> 12);
    capsule(lx, ly, qx, qy);
    lx = qx;
    ly = qy;
  }
}

// lays the band now in DIST over the frame, then clears DIST
function composite(b) {
  const p = PAL[b.col];
  const pr = p[0];
  const pg = p[1];
  const pb = p[2];
  for (let t = 0; t < ntouch; t++) {
    const i = TOUCH[t];
    const d = DIST[i];
    DIST[i] = 255;
    const a = PA[d];
    if (a === 0) continue;
    const s = PS[d];
    const k = i * 3;
    const cr = (pr * s) >> 8;
    const cg = (pg * s) >> 8;
    const cb = (pb * s) >> 8;
    FB[k] += ((cr - FB[k]) * a) >> 8;
    FB[k + 1] += ((cg - FB[k + 1]) * a) >> 8;
    FB[k + 2] += ((cb - FB[k + 2]) * a) >> 8;
  }
  ntouch = 0;
}

const PX = new Int32Array(VMAX + 4);
const PY = new Int32Array(VMAX + 4);
const UX = new Int32Array(VMAX + 4); // each side's direction, 4096ths
const UY = new Int32Array(VMAX + 4);
const FF = new Int32Array(VMAX + 4); // how far the band stands off each corner's peg, signed 16ths
const RWRAP = 28; // a peg's shaft and the band's own half width, 16ths of an LED

// a band goes round the outside of each peg it bends on, never through it:
// the peg sits on the inner side of the bend, so each side is moved off its
// line by the bend at either end, and each corner gets a short arc round its peg
function wrap(b, n, rw) {
  for (let i = 0; i < n; i++) {
    const j = i + 1 === n ? 0 : i + 1;
    const dx = PX[j] - PX[i];
    const dy = PY[j] - PY[i];
    const L = isqrt(dx * dx + dy * dy);
    UX[i] = L > 0 ? ((dx * 4096) / L) | 0 : 0;
    UY[i] = L > 0 ? ((dy * 4096) / L) | 0 : 0;
  }
  for (let v = 0; v < n; v++) {
    const i = v === 0 ? n - 1 : v - 1;
    // the bend, as the sine of its angle; a sharp one goes all the way round
    const z = (UX[i] * UY[v] - UY[i] * UX[v]) >> 12;
    const dot = (UX[i] * UX[v] + UY[i] * UY[v]) >> 12;
    let f = z * 4;
    if (dot < 0) f = z >= 0 ? 4096 : -4096;
    if (f > 4096) f = 4096;
    if (f < -4096) f = -4096;
    FF[v] = (f * rw) >> 12;
  }
  for (let i = 0; i < n; i++) {
    const j = i + 1 === n ? 0 : i + 1;
    const ux = UX[i];
    const uy = UY[i];
    side(b, PX[i] + ((FF[i] * uy) >> 12), PY[i] + ((FF[i] * -ux) >> 12), PX[j] + ((FF[j] * uy) >> 12), PY[j] + ((FF[j] * -ux) >> 12), i);
    // the arc round the peg at j, from this side's end to the next side's start
    const f = FF[j];
    if (f === 0) continue;
    const vx = UX[j];
    const vy = UY[j];
    if (ux * vx + uy * vy >= 0) {
      // a bend of a right angle or less: one chord is round enough
      capsule(PX[j] + ((f * uy) >> 12), PY[j] + ((f * -ux) >> 12), PX[j] + ((f * vy) >> 12), PY[j] + ((f * -vx) >> 12));
      continue;
    }
    const sx = uy + vy;
    const sy = -ux - vx;
    const sl = isqrt(sx * sx + sy * sy);
    let mx;
    let my;
    if (sl >= 1024) {
      mx = PX[j] + ((f * (((sx * 4096) / sl) | 0)) >> 12);
      my = PY[j] + ((f * (((sy * 4096) / sl) | 0)) >> 12);
    } else {
      const fa = f < 0 ? -f : f;
      mx = PX[j] + ((fa * ux) >> 12);
      my = PY[j] + ((fa * uy) >> 12);
    }
    capsule(PX[j] + ((f * uy) >> 12), PY[j] + ((f * -ux) >> 12), mx, my);
    capsule(mx, my, PX[j] + ((f * vy) >> 12), PY[j] + ((f * -vx) >> 12));
  }
}

function drawBand(st, b) {
  let n = 0;
  if (b.st === 4) {
    // broken: what is left between the two whipping ends, an open path
    const m = b.n;
    const xs = new Int32Array(m + 2);
    const ys = new Int32Array(m + 2);
    const i0 = b.bs;
    const i1 = i0 + 1 === m ? 0 : i0 + 1;
    xs[0] = pegX(st, b.vc[i0]) + (((pegX(st, b.vc[i1]) - pegX(st, b.vc[i0])) * b.bu) >> 12);
    ys[0] = pegY(st, b.vr[i0]) + (((pegY(st, b.vr[i1]) - pegY(st, b.vr[i0])) * b.bu) >> 12);
    for (let j = 0; j < m; j++) {
      const q = (i1 + j) % m;
      xs[j + 1] = pegX(st, b.vc[q]);
      ys[j + 1] = pegY(st, b.vr[q]);
    }
    xs[m + 1] = xs[0];
    ys[m + 1] = ys[0];
    const s0 = b.be;
    const s1 = b.blen - b.be;
    let s = 0;
    for (let j = 0; j <= m; j++) {
      const dx = xs[j + 1] - xs[j];
      const dy = ys[j + 1] - ys[j];
      const l = isqrt(dx * dx + dy * dy);
      const a = s0 > s ? s0 - s : 0;
      const z = s1 < s + l ? s1 - s : l;
      if (l > 0 && z > a) {
        capsule(xs[j] + ((dx * a) / l | 0), ys[j] + ((dy * a) / l | 0), xs[j] + ((dx * z) / l | 0), ys[j] + ((dy * z) / l | 0));
      }
      s += l;
    }
    composite(b);
    return;
  }
  for (let i = 0; i < b.n; i++) {
    if (b.st === 3 && i === b.i) {
      PX[n] = b.fx;
      PY[n] = b.fy;
      n++;
    } else if (b.st !== 2 || b.mv === 0 || i !== b.e) {
      // a carried corner is in the finger, not on its peg
      PX[n] = pegX(st, b.vc[i]);
      PY[n] = pegY(st, b.vr[i]);
      n++;
    }
    if (b.st === 2 && i === b.e) {
      const q = b.dur > 0 ? ((b.tm * 32) / b.dur) | 0 : 32;
      const f = EASE[q > 32 ? 32 : q];
      PX[n] = b.gx + (((pegX(st, b.qc) - b.gx) * f) >> 12);
      PY[n] = b.gy + (((pegY(st, b.qr) - b.gy) * f) >> 12);
      n++;
    }
  }
  let rw = RWRAP;
  if (b.st === 5 || b.st === 6) {
    // laid on from a wider loop, or lifted off to nothing, about its middle
    let cx = 0;
    let cy = 0;
    for (let i = 0; i < n; i++) {
      cx += PX[i];
      cy += PY[i];
    }
    cx = (cx / n) | 0;
    cy = (cy / n) | 0;
    const s = b.st === 5 ? 256 + (((LAYN - b.tm) * 256) / LAYN | 0) : (((LIFTN - b.tm) * 256) / LIFTN) | 0;
    for (let i = 0; i < n; i++) {
      PX[i] = cx + (((PX[i] - cx) * s) >> 8);
      PY[i] = cy + (((PY[i] - cy) * s) >> 8);
    }
    if (s < 256) rw = (RWRAP * s) >> 8;
  }
  wrap(b, n, rw);
  composite(b);
}

// a peg's head, over the bands it holds: 4 by 4 LEDs round a grid point
const HEAD = [0, 120, 120, 0, 120, 256, 230, 120, 120, 230, 200, 120, 0, 120, 120, 0];
function pegs(st) {
  for (let r = 0; r < st.rows; r++) {
    const cy = st.y0 + r * st.sp;
    for (let c = 0; c < st.cols; c++) {
      const cx = st.x0 + c * st.sp;
      for (let j = 0; j < 4; j++) {
        const y = cy - 2 + j;
        if (y < 0 || y >= H) continue;
        for (let i = 0; i < 4; i++) {
          const x = cx - 2 + i;
          if (x < 0 || x >= W) continue;
          const a = HEAD[j * 4 + i];
          if (a === 0) continue;
          const k = (y * W + x) * 3;
          const v = a === 256 ? 150 : a === 230 ? 112 : 84;
          FB[k] += ((v - FB[k]) * a) >> 8;
          FB[k + 1] += ((((v * 220) >> 8) - FB[k + 1]) * a) >> 8;
          FB[k + 2] += ((((v * 170) >> 8) - FB[k + 2]) * a) >> 8;
        }
      }
    }
  }
}

export function draw(display, params) {
  if (!params.st || !params.st.init) update(0, null, params);
  const st = params.st;
  FB.set(BG);
  for (let i = 0; i < MAXB; i++) {
    const b = st.bands[st.ord[i]];
    if (b.st !== 0) drawBand(st, b);
  }
  pegs(st);
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const k = (y * W + x) * 3;
      display.setPixel(x, y, FB[k], FB[k + 1], FB[k + 2]);
    }
  }
}
