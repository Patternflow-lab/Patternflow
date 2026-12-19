// ===== Patternflow pattern =====
// Title:   Shavings
// Family:  wood
// Idea:    Every stroke of a plane lifts a curl off a board and lowers its face a little further into the tree it was sawn from, so the grain under the blade is a new slice of the same growth rings: the cathedral arches slide and open, knots surface as dark eyes that swell and shrink, and lane by lane the figure on the board is redrawn.
// Author:  patternflow-lab
// Date:    2026-12-19
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: hand planing and the figure of plain-sawn and quarter-sawn timber; original, pattern round 619
// Round:   619
// ===============================
// @matrix 64x128
// @knobs Timber=-1..1, Knots=0..4, Sawn=-1..1, Burl=-1..1
//
// Knob 1: Timber. Which tree the board came from. At -1 pale maple with faint rings and curly
// stripes across it that turn light and dark as the window light moves; then pine, straw yellow
// with hard orange latewood; in the middle oak, golden with strong rings and the flecks of its
// rays; then cherry, salmon red; at 1 walnut, dark chocolate with a pale band of sapwood.
// Knob 2: Knots. How many branches the board was cut through: none at 0, two in the middle, six at 4.
// Knob 3: Sawn. How the board was cut from the log. At -1 quarter-sawn, the rings running down it
// as straight stripes; in the middle plain-sawn from above the heart, the rings drawn as nested
// cathedral arches; at 1 cut through the heart, the rings closing into tight ovals round the pith.
// Knob 4: Burl. How the tree grew. At -1 straight and even, every ring a clean curve; in the middle
// as trees grow, the rings wandering; at 1 a burl, the rings buckled round clusters of small eyes.
//
// The board lies on a dark bench, lit from a window on the left. A plane takes it a lane at a time
// from the bottom up, a little to one side of the last lane, and the shaving rolls up ahead of the
// blade and goes off the end. Behind the blade the face is a hair lower, and because the board was
// sawn at a slant to the log's heart, that hair moves the rings by several LEDs: the arches slide
// along the board, the knots grow or shrink as the face goes down through the cones of their
// branches. A fresh lane has a sheen that fades over a few seconds. The planer works in runs of
// strokes, stops to sight along the board, and now and then stops longer to hone the iron. When the
// board is planed down to its last few millimetres it slides off and the next one comes in, sawn
// from another log. The window light warms and cools over ten minutes and swings slowly enough
// to turn maple's stripes over.
//
// The device twin, shavings.h, draws the same frames: every number is an integer, the radius from
// the heart is an integer square root, the wander of the rings is a value-noise table built from a
// hash, and the random generator is a xorshift seeded from two 32-bit draws.

const W = 64, H = 128, N = W * H;
const TICK = 33333; // 30 ticks a second
const PRE = 900; // ticks of planing before the panel opens: thirty seconds
const BX0 = 5, BX1 = 58; // the board's edge columns
const RMQ = 4096; // the ring table reaches 256 LEDs from the heart, Q4
const NYR = 96; // years in a log
const NKN = 6; // knots at most
const NEY = 14; // burl eyes
const DMAX = 448; // planed this deep, Q4, the board is done
const D1 = 238600; // the window light's round: ten minutes
const D2 = 1663000; // the light's swing over maple: a turn in 86 s
const D3 = 1006000; // the light's small drift: a turn in 142 s

const rnd32 = () => Math.floor(Math.random() * 4294967296);
const tdiv = (a, b) => Math.trunc(a / b);
const iabs = (v) => (v < 0 ? -v : v);
// a knob across five anchors at -1, -1/2, 0, 1/2 and 1 (v is Q8, -256..256)
function at5(T, v) {
  const p = v + 256, i = p >= 512 ? 3 : p >> 7, f = p - (i << 7);
  return T[i] + tdiv((T[i + 1] - T[i]) * f, 128);
}
// a knob between three anchors at -1, 0 and 1
const at3 = (T, v) => (v < 0 ? T[0] + tdiv((T[1] - T[0]) * (v + 256), 256) : T[1] + tdiv((T[2] - T[1]) * v, 256));

// Bhaskara's sine, 4096 to the turn, Q14
const SIN = new Int32Array(4096);
for (let a = 0; a < 4096; a++) {
  const p = a & 2047, q = p * (2048 - p);
  const v = Math.trunc((16 * q * 16384) / (20971520 - 4 * q));
  SIN[a] = a < 2048 ? v : -v;
}
const COS = (a) => SIN[(a + 1024) & 4095];

function isqrt(n) {
  let r = 0, b = 1 << 30;
  while (b > n) b >>= 2;
  while (b !== 0) {
    if (n >= r + b) {
      n -= r + b;
      r = (r >> 1) + b;
    } else r >>= 1;
    b >>= 2;
  }
  return r;
}

// a hash of two lattice points and a salt, -127..127
function hsh(i, j, s) {
  let h = (Math.imul(i, 0x27d4eb2d) ^ Math.imul(j, 0x165667b1) ^ Math.imul(s, 0x9e3779b9)) >>> 0;
  h = Math.imul(h ^ (h >>> 15), 0x2c1b3c6d) >>> 0;
  h = Math.imul(h ^ (h >>> 12), 0x297a2d39) >>> 0;
  h = (h ^ (h >>> 15)) >>> 0;
  return (h % 255) - 127;
}
// smoothstep over a lattice step of 2^k, Q8
function smw(k) {
  const n = 1 << k, T = new Int32Array(n);
  for (let i = 0; i < n; i++) {
    const t = tdiv(i * 256, n);
    T[i] = (t * t * (768 - 2 * t)) >> 16;
  }
  return T;
}
// a 128 by 128 value-noise table that wraps, its lattice 2^k apart
function vtab(k, salt) {
  const T = new Int8Array(128 * 128), S = smw(k), L = 128 >> k, M = L - 1;
  for (let y = 0; y < 128; y++)
    for (let x = 0; x < 128; x++) {
      const gx = x >> k, gy = y >> k, fx = S[x & ((1 << k) - 1)], fy = S[y & ((1 << k) - 1)];
      const a = hsh(gx, gy, salt), b = hsh((gx + 1) & M, gy, salt), c = hsh(gx, (gy + 1) & M, salt), d = hsh((gx + 1) & M, (gy + 1) & M, salt);
      const top = a + (((b - a) * fx) >> 8), bot = c + (((d - c) * fx) >> 8);
      T[y * 128 + x] = top + (((bot - top) * fy) >> 8);
    }
  return T;
}
const WA = vtab(4, 11); // the rings' wander, a lattice 16 LEDs apart
const WB = vtab(2, 23); // a burl's buckling, 4 apart
const WF = vtab(3, 37); // ray flecks and fine figure, 8 apart
// a roll's height across it, Q8 in, 0..128 out
const CYL = new Int32Array(257);
for (let q = 0; q <= 256; q++) CYL[q] = isqrt(q * (256 - q)) >> 0;

// the five timbers at -1, -1/2, 0, 1/2 and 1: maple, pine, oak, cherry, walnut
const T_ER = [236, 242, 226, 224, 132], T_EG = [212, 210, 176, 140, 86], T_EB = [168, 140, 104, 96, 60]; // earlywood
const T_LR = [206, 196, 148, 156, 72], T_LG = [168, 106, 88, 72, 40], T_LB = [116, 40, 40, 44, 30]; // latewood
const T_RW = [76, 116, 84, 66, 76]; // a ring's width, Q4 LEDs
const T_LS = [150, 128, 146, 160, 150]; // where the latewood starts in the ring, of 256
const T_CON = [80, 248, 210, 130, 170]; // how dark the latewood gets, of 256
const T_RAY = [0, 0, 230, 50, 20]; // ray flecks
const T_CRL = [210, 0, 0, 30, 70]; // curl
const T_SAP = [0, 30, 40, 110, 230]; // how pale the sapwood is
const SAPC = [222, 192, 144]; // sapwood
const BENCH = [30, 20, 15];
const KSLOT = [1, 4, 2, 5, 0, 3]; // the bands down the board the knots take, the first two far apart

function newState() {
  return {
    init: 0, acc: 0, tc: 0, rs: 1,
    k1: 0, k2: 512, k3: 0, k4: 15, nk: 2,
    w1: 0, w2: 0, w3: 0,
    // the board: its heart's place and slant, Q4 and Q12, and where it sits in the noise
    bpu: 0, bsu: 0, bsv: 0, br0: 0, rsh: 0, tx: 0, ty: 0,
    YF: new Int32Array(NYR), // each year's width, Q8 of the timber's
    YD: new Int32Array(NYR), // and how dark its latewood, of 256
    KY: new Int32Array(NKN), KA: new Int32Array(NKN), KG: new Int32Array(NKN), KR: new Int32Array(NKN), KD: new Int32Array(NKN),
    EX: new Int32Array(NEY), EY: new Int32Array(NEY), EZ: new Int32Array(NEY), ES: new Int32Array(NEY), ER: new Int32Array(NEY),
    DEP: new Int32Array(W), // how deep each column is planed, Q4
    FRS: new Int32Array(W), // a fresh lane's sheen, of 256
    sk: 0, sx0: 0, sx1: 0, sby: 0, ssp: 0, scut: 0, swait: 40, srun: 0, // the stroke
    sld: 0, sph: 0, // the board sliding off (1) or on (2), and how far, of 256
    rw: -1, // the ring width the table was built for
    FRT: new Uint8Array(RMQ), YRT: new Uint8Array(RMQ), // each radius: how far through its ring, and its year
    ck: -9999, COL: new Int32Array(256 * 3), // the timber the ramp was made for, and the ramp
    LATE: new Int32Array(256),
    DEF: new Int32Array(N), // how far knots and eyes push the rings, Q4
    KN: new Uint8Array(N), // 1..190 inside a knot by how far from its middle, 199 its bark, 200..214 a burl's eye
    FB: new Uint8Array(N * 3), // the frame
  };
}

function rnd(s) {
  let x = s.rs;
  x ^= x << 13;
  x ^= x >>> 17;
  x ^= x << 5;
  s.rs = x >>> 0;
  return s.rs;
}
const rndi = (s, k) => ((rnd(s) >>> 16) * k) >>> 16;

function newBoard(s) {
  s.bpu = rndi(s, 321) - 160;
  s.bsu = rndi(s, 401) - 200;
  s.bsv = (440 + rndi(s, 420)) * (rndi(s, 2) ? 1 : -1);
  s.br0 = 1040 + rndi(s, 480);
  s.rsh = rndi(s, 1600);
  s.tx = rndi(s, 128);
  s.ty = rndi(s, 128);
  let f = 256;
  for (let i = 0; i < NYR; i++) {
    f += rndi(s, 161) - 80;
    f += (256 - f) >> 2;
    s.YF[i] = f < 150 ? 150 : f > 380 ? 380 : f;
    s.YD[i] = 200 + rndi(s, 57);
  }
  for (let k = 0; k < NKN; k++) {
    s.KY[k] = (6 + KSLOT[k] * 19 + rndi(s, 14)) * 16;
    s.KA[k] = rndi(s, 801) - 400;
    s.KG[k] = 8 + rndi(s, 7);
    s.KR[k] = 40 + rndi(s, 100);
    s.KD[k] = rndi(s, 3) === 0 ? 1 : 0;
  }
  for (let e = 0; e < NEY; e++) {
    s.EX[e] = (BX0 + 3 + rndi(s, BX1 - BX0 - 5)) * 16;
    s.EY[e] = rndi(s, 128) * 16;
    s.EZ[e] = rndi(s, DMAX + 64) - 32;
    s.ES[e] = 120 + rndi(s, 160);
    s.ER[e] = 40 + rndi(s, 48);
  }
  for (let x = 0; x < W; x++) {
    s.DEP[x] = 0;
    s.FRS[x] = 0;
  }
  s.rw = -1;
}

// the ring table: for each radius, how far through its year and which year
function rings(s, rw) {
  let r = 0, y = 0;
  while (r < RMQ) {
    const w = (rw * s.YF[y % NYR]) >> 8;
    for (let i = 0; i < w && r < RMQ; i++, r++) {
      s.FRT[r] = tdiv(i * 256, w);
      s.YRT[r] = y % NYR;
    }
    y++;
  }
  s.rw = rw;
}
// the timber's ramp from earlywood to latewood, and the profile through a ring
function ramp(s, k1) {
  const er = at5(T_ER, k1), eg = at5(T_EG, k1), eb = at5(T_EB, k1);
  const lr = at5(T_LR, k1), lg = at5(T_LG, k1), lb = at5(T_LB, k1);
  for (let t = 0; t < 256; t++) {
    s.COL[t * 3] = er + (((lr - er) * t) >> 8);
    s.COL[t * 3 + 1] = eg + (((lg - eg) * t) >> 8);
    s.COL[t * 3 + 2] = eb + (((lb - eb) * t) >> 8);
  }
  const ls = at5(T_LS, k1), con = at5(T_CON, k1), top = 236;
  for (let f = 0; f < 256; f++) {
    let v;
    if (f < ls) v = 0;
    else if (f < top) {
      const p = tdiv((f - ls) * 256, top - ls);
      v = (p * p * (768 - 2 * p)) >> 16;
    } else v = 256 - tdiv((f - top) * 256, 256 - top);
    s.LATE[f] = (v * con) >> 8;
  }
  s.ck = k1;
}

function tick(s) {
  s.tc++;
  s.w1 = (s.w1 + D1) >>> 0;
  s.w2 = (s.w2 + D2) >>> 0;
  s.w3 = (s.w3 + D3) >>> 0;
  for (let x = 0; x < W; x++) s.FRS[x] -= s.FRS[x] >> 5;
  // the board sliding off the bench and the next one on
  if (s.sld) {
    s.sph += 5;
    if (s.sph >= 256) {
      if (s.sld === 1) {
        newBoard(s);
        s.sld = 2;
        s.sph = 0;
      } else {
        s.sld = 0;
        s.sph = 0;
        s.swait = 30;
      }
    }
    return;
  }
  if (!s.sk) {
    if (--s.swait > 0) return;
    // the next lane: a little to one side of the shallowest, the iron 22 to 29 LEDs wide
    const iw = 22 + rndi(s, 8);
    let best = BX0, bd = 1 << 30;
    for (let x0 = BX0 - 6; x0 <= BX1 - iw + 7; x0 += 2) {
      let d = 0;
      for (let x = x0; x < x0 + iw; x++) d += s.DEP[x < BX0 ? BX0 : x > BX1 ? BX1 : x];
      d = tdiv(d, iw) + rndi(s, 12);
      if (d < bd) {
        bd = d;
        best = x0;
      }
    }
    s.sx0 = best < BX0 ? BX0 : best;
    s.sx1 = best + iw - 1 > BX1 ? BX1 : best + iw - 1;
    s.sby = (H + 2) * 16;
    s.ssp = 38 + rndi(s, 20);
    s.scut = 5 + rndi(s, 4);
    s.sk = 1;
    return;
  }
  s.sby -= s.ssp;
  for (let x = s.sx0; x <= s.sx1; x++) s.FRS[x] = 256;
  if (s.sby < -10 * 16) {
    let m = 0;
    for (let x = s.sx0; x <= s.sx1; x++) s.DEP[x] += s.scut;
    for (let x = BX0; x <= BX1; x++) m += s.DEP[x];
    s.sk = 0;
    s.srun++;
    // runs of strokes, a pause to sight along the board, and now and then a longer one to hone
    if (rndi(s, 60) === 0) s.swait = 180 + rndi(s, 90);
    else if (s.srun >= 4 + rndi(s, 5)) {
      s.srun = 0;
      s.swait = 40 + rndi(s, 70);
    } else s.swait = 6 + rndi(s, 12);
    if (tdiv(m, BX1 - BX0 + 1) > DMAX) {
      s.sld = 1;
      s.sph = 0;
    }
  }
}

export function update(dt, input, params) {
  if (!params.st) params.st = newState();
  const s = params.st;
  const kv = (input && input.knobValues) || [0, 2, 0, 0.06];
  const cl = (v, lo, hi) => {
    const q = Math.floor(v * 256);
    return q < lo ? lo : q > hi ? hi : q;
  };
  s.k1 = cl(kv[0], -256, 256);
  s.k2 = cl(kv[1], 0, 1024);
  s.k3 = cl(kv[2], -256, 256);
  s.k4 = cl(kv[3], -256, 256);
  s.nk = [0, 1, 2, 4, 6][(s.k2 + 128) >> 8];
  if (!s.init) {
    s.init = 1;
    s.rs = (rnd32() | 1) >>> 0;
    s.rs = (s.rs ^ (rnd32() & 0xffff0000)) >>> 0;
    if (s.rs === 0) s.rs = 1;
    s.w1 = rnd(s);
    s.w2 = rnd(s);
    s.w3 = rnd(s);
    newBoard(s);
    // the board has been worked a while: its lanes stand at different depths
    for (let x = BX0; x <= BX1; x++) s.DEP[x] = 40 + ((x - BX0) >> 3) * 3;
    for (let t = 0; t < PRE; t++) tick(s);
  }
  let us = Math.round(dt * 1e6);
  us = us < 0 ? 0 : us > 100000 ? 100000 : us;
  s.acc += us;
  while (s.acc >= TICK) {
    s.acc -= TICK;
    tick(s);
  }
}

export function draw(display, params) {
  const s = params.st;
  if (!s) return;
  const k1 = s.k1, k3 = s.k3, k4 = s.k4;
  const rw = at5(T_RW, k1);
  if (rw !== s.rw) rings(s, rw);
  if (k1 !== s.ck) ramp(s, k1);
  const COL = s.COL, LATE = s.LATE, FRT = s.FRT, YRT = s.YRT, YD = s.YD, DEF = s.DEF, KN = s.KN, DEP = s.DEP, FRS = s.FRS, FB = s.FB;
  const ray = at5(T_RAY, k1), crl = at5(T_CRL, k1), sap = at5(T_SAP, k1);
  // where the heart lies under the face's middle: below it, beside it, or just under the face
  const phi = k3 < 0 ? (-k3 * 1024) >> 8 : 0;
  const rk = k3 > 0 ? s.br0 - (((s.br0 - 40) * k3) >> 8) : s.br0;
  const PU = ((s.bpu * COS(phi)) >> 14) + ((SIN[phi] * rk) >> 14);
  const PV = (COS(phi) * rk) >> 14;
  // how far the rings wander, Q4 per 128 of the table, and how hard a burl buckles them
  const a1 = at3([6, 40, 64], k4), a2 = k4 > 0 ? (k4 * 56) >> 8 : 0;
  // the board sliding: how far down its rows are drawn, LEDs
  let off = 0;
  if (s.sld === 1) off = (s.sph * s.sph * 132) >> 16;
  else if (s.sld === 2) {
    const p = 256 - s.sph;
    off = -((p * p * 132) >> 16);
  }
  // the window light: warmer and cooler through its round, swinging slowly enough to turn maple's stripes
  const LG = 248 + ((SIN[s.w1 >>> 20] * 8) >> 14), LB = 228 + ((SIN[((s.w1 >>> 20) + 1024) & 4095] * 18) >> 14);
  const lsw = SIN[s.w2 >>> 20];
  const ldr = (SIN[s.w3 >>> 20] * 10) >> 14;
  let dm = 0;
  for (let x = BX0; x <= BX1; x++) dm += DEP[x];
  dm = tdiv(dm, BX1 - BX0 + 1);

  // knots and burl eyes: how far they push the rings, and what lies inside a knot
  DEF.fill(0);
  KN.fill(0);
  for (let k = 0; k < s.nk; k++) {
    const ang = (phi + s.KA[k]) & 4095;
    const ux = -SIN[ang], uv = -COS(ang); // the branch, from the heart toward the face, Q14
    if (uv > -1200) continue; // a branch running along the face is not cut across
    const ky = s.KY[k];
    const pu = PU + ((s.bsu * (ky - 1024)) >> 12), pv = PV + ((s.bsv * (ky - 1024)) >> 12);
    const t = tdiv((dm - pv) * 16384, uv); // how far out along the branch the face is, Q4
    if (t < 0 || t > 3600) continue;
    const cu = pu + ((ux * t) >> 14), cy = ky - ((s.KR[k] * t) >> 8);
    const kr = 16 + ((s.KG[k] * t) >> 8);
    let eu = tdiv(16384 * 16, -uv); // stretched across the face where the branch slants, Q4
    if (eu > 64) eu = 64;
    const au = (kr * eu) >> 4, ay = kr + (kr >> 2);
    const cx = (cu + 504) >> 4, cyl = (cy >> 4) + off;
    const rxl = ((au * 3) >> 4) + 1, ryl = ((ay * 3) >> 4) + 1;
    const xa = cx - rxl < BX0 ? BX0 : cx - rxl, xb = cx + rxl > BX1 ? BX1 : cx + rxl;
    const ya = cyl - ryl < 0 ? 0 : cyl - ryl, yb = cyl + ryl > H - 1 ? H - 1 : cyl + ryl;
    const iau = tdiv(65536, au), iay = tdiv(65536, ay), dead = s.KD[k];
    for (let y = ya; y <= yb; y++) {
      const dy = (((y - off) * 16 + 8 - cy) * iay) >> 8; // Q8 of the knot's radius
      const dy2 = dy * dy;
      if (dy2 >= 589824) continue;
      for (let x = xa; x <= xb; x++) {
        const dx = ((x * 16 - 504 - cu) * iau) >> 8;
        const q2 = dx * dx + dy2;
        if (q2 >= 589824) continue;
        const p = y * W + x, q = isqrt(q2); // 256 at the knot's edge
        if (q < 256) KN[p] = dead && q > 206 ? 199 : 1 + ((q * 190) >> 8);
        const b = 768 - q;
        DEF[p] -= (((b * b) >> 10) * kr) >> 9;
      }
    }
  }
  if (k4 > 0) {
    for (let e = 0; e < NEY; e++) {
      const dz = iabs(dm - s.EZ[e]);
      if (dz >= s.ES[e]) continue;
      const st = tdiv((s.ES[e] - dz) * k4, s.ES[e]); // of 256
      const er = 12 + ((s.ER[e] * st) >> 8);
      const cx = s.EX[e] >> 4, cyl = (s.EY[e] >> 4) + off, rl = ((er * 3) >> 4) + 1;
      const xa = cx - rl < BX0 ? BX0 : cx - rl, xb = cx + rl > BX1 ? BX1 : cx + rl;
      const ya = cyl - rl < 0 ? 0 : cyl - rl, yb = cyl + rl > H - 1 ? H - 1 : cyl + rl;
      const ie = tdiv(65536, er);
      for (let y = ya; y <= yb; y++) {
        const dy = (((y - off) * 16 + 8 - s.EY[e]) * ie) >> 8;
        for (let x = xa; x <= xb; x++) {
          const dx = ((x * 16 + 8 - s.EX[e]) * ie) >> 8;
          const q2 = dx * dx + dy * dy;
          if (q2 >= 589824) continue;
          const q = isqrt(q2), p = y * W + x;
          if (q < 60 && KN[p] === 0) KN[p] = 200 + (q >> 2);
          const b = 768 - q;
          DEF[p] += (((b * b) >> 10) * er * st) >> 17;
        }
      }
    }
  }

  // the face, row by row
  const sap0 = s.br0 + 400;
  const blade = s.sk && !s.sld ? s.sby >> 4 : -999;
  for (let y = 0; y < H; y++) {
    const yb = y - off;
    const yq = yb * 16 + 8 - 1024;
    const pu = PU + ((s.bsu * yq) >> 12), pv = PV + ((s.bsv * yq) >> 12);
    const cph = (yb * 700) & 4095;
    for (let x = 0; x < W; x++) {
      const o = (y * W + x) * 3;
      if (x < BX0 || x > BX1 || yb < 0 || yb >= H) {
        // the bench
        const n = WF[((y * 3) & 127) * 128 + ((x * 5) & 127)] >> 4;
        FB[o] = BENCH[0] + n;
        FB[o + 1] = BENCH[1] + (n >> 1);
        FB[o + 2] = BENCH[2] + (n >> 1);
        continue;
      }
      const p = y * W + x;
      let d = DEP[x];
      if (yb > blade && x >= s.sx0 && x <= s.sx1) d += s.scut;
      const du = x * 16 - 504 - pu, dv = pv - d;
      const r = isqrt(du * du + dv * dv);
      // the rings wander through the log, and in a burl they buckle
      const cq = dv + yb * 4 + s.ty * 16, iy = cq >> 4, fy = (cq & 15) << 4;
      const ix = ((du >> 4) + s.tx) & 127;
      const wa0 = WA[(iy & 127) * 128 + ix], wa1 = WA[((iy + 1) & 127) * 128 + ix];
      let rr = r + ((((wa0 << 8) + (wa1 - wa0) * fy) >> 8) * a1 >> 7) + DEF[p] + s.rsh;
      if (a2) rr += (WB[(iy & 127) * 128 + ((ix + s.tx * 3) & 127)] * a2) >> 6;
      rr = rr < 0 ? 0 : rr >= RMQ ? RMQ - 1 : rr;
      const t = (LATE[FRT[rr]] * YD[YRT[rr]]) >> 8;
      let cr = COL[t * 3], cg = COL[t * 3 + 1], cb = COL[t * 3 + 2];
      // walnut and cherry keep a pale band of sapwood towards the bark
      if (sap && r > sap0) {
        const m = r - sap0 > 160 ? sap : tdiv((r - sap0) * sap, 160);
        cr += ((SAPC[0] - cr) * m) >> 8;
        cg += ((SAPC[1] - cg) * m) >> 8;
        cb += ((SAPC[2] - cb) * m) >> 8;
      }
      let g = 256;
      // oak's rays show as flecks where the face runs along the radius
      if (ray) {
        const fl = WF[(((rr >> 3) + s.tx) & 127) * 128 + ((yb * 3 + s.ty) & 127)];
        if (fl > 40) g += ((((fl - 40) * tdiv(iabs(du) * 256, r + 1)) >> 8) * ray) >> 8;
      }
      // maple's curl: stripes across the board that the light turns over
      if (crl) {
        const wv = WF[((yb >> 1) & 127) * 128 + ((x * 3) & 127)];
        g += (((SIN[(cph + wv * 6) & 4095] * crl) >> 14) * lsw) >> 16;
      }
      const kn = KN[p];
      if (kn) {
        if (kn >= 200) g = (g * (96 + ((kn - 200) << 2))) >> 8; // a burl's pin knot
        else if (kn === 199) g = (g * 60) >> 8; // the bark round a dead knot
        else {
          // a knot: darker, reddish, in rings of its own
          const ring = (SIN[(kn * 60) & 4095] >> 10) + 16;
          cr = (cr * (120 + ring)) >> 8;
          cg = (cg * (84 + ring)) >> 8;
          cb = (cb * (72 + ring)) >> 8;
        }
      }
      // the window on the left, the sheen of a fresh lane, the step down into a lane
      let l = 226 - (((x - BX0) * 34) >> 6) + ldr + ((FRS[x] * 22) >> 8);
      if (x > BX0 && DEP[x] > DEP[x - 1] + 2) l -= 30;
      if (x < BX1 && DEP[x] > DEP[x + 1] + 2) l += 10;
      if (x === BX0) l += 14;
      else if (x === BX1) l -= 40;
      g = (g * l) >> 8;
      const R = (((cr * g) >> 8) * 256) >> 8, G = (((cg * g) >> 8) * LG) >> 8, B = (((cb * g) >> 8) * LB) >> 8;
      FB[o] = R > 255 ? 255 : R;
      FB[o + 1] = G > 255 ? 255 : G;
      FB[o + 2] = B > 255 ? 255 : B;
    }
  }

  // the shaving rolling up ahead of the blade, and its shadow on the fresh face behind it
  if (s.sk && !s.sld) {
    const trav = (H + 2) * 16 - s.sby;
    let cd = 28 + ((isqrt(trav << 4) * 3) >> 2);
    if (cd > 112) cd = 112;
    const yt = (s.sby - cd) >> 4, ye = s.sby >> 4;
    const er = COL[0], eg = COL[1], eb = COL[2];
    for (let y = yt < 0 ? 0 : yt; y <= ye + 2 && y < H; y++) {
      for (let x = s.sx0; x <= s.sx1; x++) {
        const o = (y * W + x) * 3;
        if (y > ye) {
          if (x > s.sx0 + 1) {
            FB[o] = (FB[o] * 170) >> 8;
            FB[o + 1] = (FB[o + 1] * 170) >> 8;
            FB[o + 2] = (FB[o + 2] * 170) >> 8;
          }
          continue;
        }
        let q = tdiv((s.sby - y * 16 - 8) * 256, cd);
        q = q < 0 ? 0 : q > 256 ? 256 : q;
        const b = 150 + CYL[q] + (q > 128 ? 24 : 0) - (x === s.sx0 || x === s.sx1 ? 40 : 0);
        const R = (er * b) >> 8, G = (((eg * b) >> 8) * LG) >> 8, B = (((eb * b) >> 8) * LB) >> 8;
        FB[o] = R > 255 ? 255 : R;
        FB[o + 1] = G > 255 ? 255 : G;
        FB[o + 2] = B > 255 ? 255 : B;
      }
    }
  }
  for (let y = 0; y < H; y++)
    for (let x = 0; x < W; x++) {
      const o = (y * W + x) * 3;
      display.setPixel(x, y, FB[o], FB[o + 1], FB[o + 2]);
    }
}
