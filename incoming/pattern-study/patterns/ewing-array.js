// ===== Patternflow pattern =====
// Title:   Ewing Array
// Family:  magnetism
// Idea:    A board of magnetised needles, each free to swing on its own pivot and held by the fields of its neighbours, is worked by a magnet that wanders round it: the needles settle into chains and closed rings that hold against the magnet as it turns, until the strain is too much and a whole group swings over at once, the swing running from needle to needle and the steel catching the lamp as it goes, and the group rings for a moment before it settles into its new grip.
// Author:  patternflow-lab
// Date:    2026-12-14
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: James Alfred Ewing's model of magnetic hysteresis (1890), in which a board of pivoted compass needles that act only on each other holds its arrangement against a rising field and then gives way in sudden collapses. Original code, pattern round 474.
// Round:   474
// ===============================
// @matrix 64x128
// @knobs Grip=-1..1, Lattice=0..4, Oil=-1..1, Magnet=-1..1
//
// Knob 1: Grip. How hard the needles hold each other, from a quarter to four times the opening pull. At -1 the magnet wins nearly everywhere and the needles sweep round with its field in long curves; at the opening chains and rings hold until the magnet comes close; at 1 the board sits in upright columns and only a close pass turns a group.
// Knob 2: Lattice. How the pivots are laid out: a brick bond at 0, where the needles lie in level rows, the square grid at the opening 2, where columns, rows and rings take turns, and from there a jumble up to 3 LEDs off the grid at 4, where close needles pair head to tail into short curved chains with dark gaps between.
// Knob 3: Oil. How thick the oil the needles turn in: at -1 a needle keeps 98% of its speed a step and a group that swings over rings for two seconds; at the opening 93%; at 1 71%, and a group creeps round without overshooting.
// Knob 4: Magnet. How strong the wandering magnet is, doubling every third of a unit: an eighth of the opening pull at -1, where only a close pass turns a group, and eight times at 1, where the needles near it follow it round like filings.
//
// What the picture is. 128 needles stand on an 8 by 16 board, each about 7.5 LEDs long with a red north half, a steel south half and a brass cap over its pivot. A lamp hangs over the board and drifts round it; its pool lights the board faintly, the needles under it are brighter, and a needle shines pink-white when it lies across the line to the lamp or swings through that angle. A magnet under the board drifts round on two slow swings, sometimes well off the panel, and turns as it goes. The needles hold each other in head-to-tail chains, upright columns and rings round the edge; when the magnet's pull outgrows that hold a whole block flips from columns to rows in about a second, a chain runs across the board as the wall between the two, and the block rings and settles. Every 25 to 65 seconds the board is knocked and every needle shivers.
// The model. Angles are 65536ths of a turn and places 16ths of an LED, 60 steps a second, all in whole numbers with sines from a 1025-step table built from a series. Each needle feels up to 24 neighbours within 18 LEDs through the dipole torque [0.5 sin(b-a) + 1.5 sin(2p-a-b)] / r^3, where p is the bearing between them, and the magnet through the same form with its distance softened by a 6 LED height and its pull capped. A needle whose pull is weak and which is all but still sticks on its pivot. The first update runs 20 seconds before the first frame.
// What is not exact. Ewing's needles turned on real pivots in air under an even field; here the field comes from one wandering dipole, the needles move in a flat plane with a fixed oil, and the sticking pivot stands in for the friction that let his board hold.

const W = 64;
const H = 128;
const NP = W * H;
const NC = 8; // needles across
const NR = 16; // needles down
const N = NC * NR;
const NB = 24; // neighbours each needle feels at most
const TICK = 16667; // microseconds a step, 60 steps a second
const PRE = 1200; // steps run before the first frame, 20 s
const HALF = 60; // a needle's half length, 16ths of an LED

// a quarter of a sine wave in 1024 steps, 16384ths, from a series in whole numbers so every copy builds the same
const QS = new Int32Array(1025);
for (let t = 0; t <= 1024; t++) {
  const z = t * 64; // 65536ths of a quarter turn
  const z2 = Math.floor((z * z) / 65536);
  let p = 11;
  p = 307 - Math.floor((p * z2) / 65536);
  p = 5223 - Math.floor((p * z2) / 65536);
  p = 42334 - Math.floor((p * z2) / 65536);
  p = 102944 - Math.floor((p * z2) / 65536);
  QS[t] = Math.min(16384, Math.floor((Math.floor((p * z) / 65536) * 16384 + 32768) / 65536));
}
// sine of an angle in 65536ths of a turn, 16384ths
function sn(a) {
  a &= 65535;
  const q = a >> 14;
  const i = (a & 16383) >> 4;
  if (q === 0) return QS[i];
  if (q === 1) return QS[1024 - i];
  if (q === 2) return -QS[i];
  return -QS[1024 - i];
}
const cs = (a) => sn(a + 16384);
// the angle whose tangent is t/1024, for t up to 1024, in 65536ths of a turn
const AT = new Int32Array(1025);
{
  let i = 0;
  for (let t = 0; t <= 1024; t++) {
    while (i < 512 && QS[i] * 1024 < t * QS[1024 - i]) i++;
    AT[t] = i * 16;
  }
}
function atan2i(y, x) {
  const ax = x < 0 ? -x : x;
  const ay = y < 0 ? -y : y;
  if (ax === 0 && ay === 0) return 0;
  let b;
  if (ax >= ay) b = AT[Math.floor((ay * 1024) / ax)];
  else b = 16384 - AT[Math.floor((ax * 1024) / ay)];
  if (x < 0) b = 32768 - b;
  if (y < 0) b = 65536 - b;
  return b & 65535;
}
// the floor of the square root
function isqrt(n) {
  if (n <= 0) return 0;
  let lo = 0;
  let hi = 1;
  while (hi * hi <= n) hi *= 2;
  while (hi - lo > 1) {
    const m = Math.floor((lo + hi) / 2);
    if (m * m <= n) lo = m;
    else hi = m;
  }
  return lo;
}
// 2 to the power y/4096 times b
function pow2(b, y) {
  const e = y >> 12;
  const f = y - (e << 12);
  const fr = 4096 + ((f * (2689 + ((f * 1407) >> 12))) >> 12);
  const v = b * fr;
  return e >= 0 ? (v >> 12) << e : v >> (12 - e);
}
// how much a needle shines for its angle across the line to the lamp (half turns in 256 steps), 256ths: cos^2 of
// twice the angle
const GL = new Int32Array(256);
for (let k = 0; k < 256; k++) {
  let c = cs(k * 256);
  if (c < 0) c = 0;
  let v = c; // 16384ths
  v = Math.floor((v * v) / 16384);
  GL[k] = v >> 6;
}
// the lamp hangs 44 LEDs over the board: how much light reaches a spot (d^2 in steps of 64 square LEDs), 256ths,
// for the needles (never below 150) and for the board
const LF = new Int32Array(256);
const BF = new Int32Array(256);
for (let i = 0; i < 256; i++) {
  LF[i] = 150 + Math.floor((106 * 1936) / (1936 + 64 * i));
  BF[i] = Math.floor((256 * 1936) / (1936 + 64 * i));
}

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

// needles: pivot (16ths of an LED), angle (65536ths of a turn, north end), turning speed (16ths of an angle a step)
const PX = new Int32Array(N);
const PY = new Int32Array(N);
const JX = new Int32Array(N); // each pivot's own shove in the jumble, 16ths of an LED
const JY = new Int32Array(N);
const A = new Int32Array(N);
const WV = new Int32Array(N);
const TQ = new Int32Array(N);
// neighbours: who, how strongly (4096ths of a nearest neighbour), and twice the angle of the line between
const NBN = new Int32Array(N);
const NBQ = new Int32Array(N * NB);
const NBC = new Int32Array(N * NB);
const NB2 = new Int32Array(N * NB);
// the frame
const FR = new Uint8Array(NP);
const FG = new Uint8Array(NP);
const FB = new Uint8Array(NP);

function newState() {
  return {
    seed: 1,
    k1: 0,
    k2: 2048,
    k3: 0,
    k4: 245,
    lat: -1, // the Lattice the neighbour table was built for
    // the magnet's three phases and the lamp's
    p1: 0,
    p2: 0,
    p3: 0,
    pl: 0,
    pm: 0,
    tap: 0, // steps to the next knock on the board
    tacc: 0,
    init: false,
  };
}

function readKnobs(st, kv) {
  st.k1 = Math.max(-4096, Math.min(4096, Math.floor(kv[0] * 4096)));
  st.k2 = Math.max(0, Math.min(4096, Math.floor(kv[1] * 1024)));
  st.k3 = Math.max(-4096, Math.min(4096, Math.floor(kv[2] * 4096)));
  st.k4 = Math.max(-4096, Math.min(4096, Math.floor(kv[3] * 4096)));
}

// lay the pivots out for Lattice and find each needle's neighbours
function lay(st) {
  const k2 = st.k2;
  st.lat = k2;
  const off = Math.max(0, 2048 - k2); // 2048 a brick bond, 0 a square grid
  const jit = Math.max(0, k2 - 2048); // 0 none, 2048 a full jumble
  for (let j = 0; j < NR; j++) {
    for (let i = 0; i < NC; i++) {
      const k = j * NC + i;
      const sh = (j & 1) === 0 ? -1 : 1;
      PX[k] = i * 128 + 64 + Math.floor((sh * 32 * off) / 2048) + Math.floor((JX[k] * jit) / 2048);
      PY[k] = j * 128 + 64 + Math.floor((JY[k] * jit) / 2048);
    }
  }
  for (let k = 0; k < N; k++) {
    let n = 0;
    for (let q = 0; q < N && n < NB; q++) {
      if (q === k) continue;
      const dx = PX[k] - PX[q];
      const dy = PY[k] - PY[q];
      const r2 = dx * dx + dy * dy;
      if (r2 > 85000) continue; // 18 LEDs
      const r = isqrt(r2);
      NBQ[k * NB + n] = q;
      // 4096 at 8 LEDs (128 sixteenths), falling as the cube
      NBC[k * NB + n] = Math.min(16384, Math.floor((4096 * 2097152) / (r2 * r)));
      NB2[k * NB + n] = (atan2i(dy, dx) * 2) & 65535;
      n++;
    }
    NBN[k] = n;
  }
}

function step(st) {
  if (st.k2 !== st.lat) lay(st);
  st.p1 = (st.p1 + 7) & 65535;
  st.p2 = (st.p2 + 11) & 65535;
  st.p3 = (st.p3 + 5) & 65535;
  st.pl = (st.pl + 4) & 65535;
  st.pm = (st.pm + 3) & 65535;
  // the magnet: wanders round the board on two slow swings, sometimes right over it, and turns as it goes
  const mx = 512 + Math.floor((900 * sn(st.p1)) / 16384);
  const my = 1024 + Math.floor((1500 * sn(st.p2 + 9000)) / 16384);
  const mg = (st.p3 * 3 + Math.floor((12000 * sn(st.p1 + st.p2)) / 16384)) & 65535;
  const ms = pow2(16384, st.k4 * 3); // 2048 at -1, 16384 at 0, 131072 at 1
  const grip = pow2(4096, st.k1 * 2); // a quarter to four times
  // Oil: how much of its speed a needle keeps a step
  const keep = 4096 - pow2(300, st.k3 * 2);
  for (let k = 0; k < N; k++) {
    const a = A[k];
    let t = 0;
    const base = k * NB;
    for (let n = 0; n < NBN[k]; n++) {
      const b = A[NBQ[base + n]];
      const s1 = sn(b - a);
      const s2 = sn(NB2[base + n] - a - b);
      t += (NBC[base + n] * (s1 + 3 * s2)) >> 15;
    }
    t = Math.floor((t * grip) / 4096);
    // the magnet, a dipole softened by its 6 LED height under the board
    const dx = PX[k] - mx;
    const dy = PY[k] - my;
    const r2 = dx * dx + dy * dy + 9216;
    const r = isqrt(r2);
    const c = Math.min(32767, Math.floor((ms * 2097152) / Math.floor((r2 * r) / 64)));
    const ph = (atan2i(dy, dx) * 2) & 65535;
    t += (c * (sn(mg - a) + 3 * sn(ph - a - mg))) >> 15;
    TQ[k] = t;
  }
  for (let k = 0; k < N; k++) {
    let w = WV[k];
    const t = TQ[k];
    // a pivot sticks while the pull on it is weak and it is all but still
    if (w > -24 && w < 24 && t > -160 && t < 160) {
      WV[k] = 0;
      continue;
    }
    w += t >> 2;
    w = Math.floor((w * keep) / 4096);
    if (w > 40000) w = 40000;
    if (w < -40000) w = -40000;
    WV[k] = w;
    A[k] = (A[k] + (w >> 4)) & 65535;
  }
  // now and then a knock on the board shakes every needle a little
  if (--st.tap <= 0) {
    st.tap = 1500 + rndInt(st, 2400);
    for (let k = 0; k < N; k++) WV[k] += rndInt(st, 2400) - 1200;
  }
}

function begin(st) {
  st.seed = rnd32() | 1;
  for (let k = 0; k < N; k++) {
    JX[k] = rndInt(st, 96) - 48;
    JY[k] = rndInt(st, 96) - 48;
    A[k] = rndInt(st, 65536);
    WV[k] = 0;
  }
  st.p1 = rndInt(st, 65536);
  st.p2 = rndInt(st, 65536);
  st.p3 = rndInt(st, 65536);
  st.pl = rndInt(st, 65536);
  st.pm = rndInt(st, 65536);
  st.tap = 600 + rndInt(st, 1200);
  lay(st);
  for (let k = 0; k < PRE; k++) step(st);
}

export function update(dt, input, params) {
  if (!params.st) params.st = newState();
  const st = params.st;
  readKnobs(st, (input && input.knobValues) || [0, 2, 0, 0.06]);
  let us = Math.round(dt * 1e6);
  if (us > 100000) us = 100000;
  if (!st.init) {
    st.init = true;
    begin(st);
  }
  st.tacc += us;
  while (st.tacc >= TICK) {
    st.tacc -= TICK;
    step(st);
  }
}

export function draw(display, params) {
  if (!params.st || !params.st.init) update(0, null, params);
  const st = params.st;
  // the lamp wanders over the board, and the board shows the pool it throws
  const lx = 512 + Math.floor((560 * sn(st.pl)) / 16384);
  const ly = 1024 + Math.floor((1000 * sn(st.pm + 20000)) / 16384);
  // the pool changes by less than a level an LED, so it is worked out once for each two by two LEDs
  for (let y = 0; y < H; y += 2) {
    const dy = y * 16 + 16 - ly;
    const dy2 = dy * dy;
    for (let x = 0; x < W; x += 2) {
      const dx = x * 16 + 16 - lx;
      const i = (dx * dx + dy2) >> 14;
      const f = BF[i > 255 ? 255 : i];
      const r = 7 + ((16 * f) >> 8);
      const g = 8 + ((13 * f) >> 8);
      const b = 13 + ((9 * f) >> 8);
      const p = y * W + x;
      FR[p] = r;
      FR[p + 1] = r;
      FR[p + W] = r;
      FR[p + W + 1] = r;
      FG[p] = g;
      FG[p + 1] = g;
      FG[p + W] = g;
      FG[p + W + 1] = g;
      FB[p] = b;
      FB[p + 1] = b;
      FB[p + W] = b;
      FB[p + W + 1] = b;
    }
  }
  for (let k = 0; k < N; k++) {
    const a = A[k];
    const ca = cs(a); // 16384ths
    const sa = sn(a);
    const cx = PX[k];
    const cy = PY[k];
    // light on this needle, and its shine: brightest when it lies across the line to the lamp, or when it swings
    // fast enough to pass through that angle within the frame
    const ex = cx - lx;
    const ey = cy - ly;
    const li = (ex * ex + ey * ey) >> 14;
    const L = LF[li > 255 ? 255 : li];
    const wv = WV[k] < 0 ? -WV[k] : WV[k];
    let gl = GL[((a - atan2i(ey, ex) - 16384) & 32767) >> 7] + (wv >> 4);
    if (gl > 256) gl = 256;
    const g = (gl * L) >> 8;
    const nr = ((180 * L) >> 8) + ((75 * g) >> 8);
    const ng = ((28 * L) >> 8) + ((170 * g) >> 8);
    const nb = ((24 * L) >> 8) + ((150 * g) >> 8);
    const sr = ((100 * L) >> 8) + ((155 * g) >> 8);
    const sg = ((112 * L) >> 8) + ((143 * g) >> 8);
    const sb = ((136 * L) >> 8) + ((119 * g) >> 8);
    const pr = (190 * L) >> 8;
    const pg = (150 * L) >> 8;
    const pb = (80 * L) >> 8;
    // the box the lozenge can reach: half its length along the needle, 30 sixteenths across
    const aca = ca < 0 ? -ca : ca;
    const asa = sa < 0 ? -sa : sa;
    const bx = ((HALF * aca + 28 * asa) >> 14) + 2;
    const by = ((HALF * asa + 28 * aca) >> 14) + 2;
    const x0 = Math.max(0, (cx - bx - 8) >> 4);
    const x1 = Math.min(W - 1, (cx + bx - 8) >> 4);
    const y0 = Math.max(0, (cy - by - 8) >> 4);
    const y1 = Math.min(H - 1, (cy + by - 8) >> 4);
    for (let y = y0; y <= y1; y++) {
      const py = y * 16 + 8 - cy;
      for (let x = x0; x <= x1; x++) {
        const px = x * 16 + 8 - cx;
        const u = (px * ca + py * sa) >> 14; // 16ths of an LED along the needle, north positive
        const au = u < 0 ? -u : u;
        if (au > HALF) continue;
        let v = (py * ca - px * sa) >> 14;
        if (v < 0) v = -v;
        const wd = 20 - ((20 * au) / HALF | 0) + 8; // half width plus half an LED, 16ths
        const cov = wd - v; // 16ths
        if (cov <= 0) continue;
        const cv = cov > 16 ? 16 : cov;
        const p = y * W + x;
        const r = u > 0 ? nr : sr;
        const gg = u > 0 ? ng : sg;
        const bb = u > 0 ? nb : sb;
        FR[p] = FR[p] + (((r - FR[p]) * cv) >> 4);
        FG[p] = FG[p] + (((gg - FG[p]) * cv) >> 4);
        FB[p] = FB[p] + (((bb - FB[p]) * cv) >> 4);
        // the brass cap over the pivot
        const d2 = u * u + v * v;
        if (d2 < 169) {
          const cb = (169 - d2) >> 3;
          FR[p] = FR[p] + (((pr - FR[p]) * cb) >> 4);
          FG[p] = FG[p] + (((pg - FG[p]) * cb) >> 4);
          FB[p] = FB[p] + (((pb - FB[p]) * cb) >> 4);
        }
      }
    }
  }
  for (let p = 0; p < NP; p++) display.setPixel(p & 63, p >> 6, FR[p], FG[p], FB[p]);
}

