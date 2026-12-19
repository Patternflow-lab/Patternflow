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
// @knobs Timber=-1..1, Knots=0..4, Sawn=-1..1, Growth=-1..1
//
// Knob 1: Timber. Which tree the board came from. At -1 pale maple with faint rings and curly
// stripes across it that bow over its knots and turn light and dark as the window light moves;
// then pine, straw yellow with hard orange latewood; in the middle oak, golden with strong rings
// and the flecks of its rays; then cherry, salmon red; at 1 walnut, dark chocolate with a pale
// band of sapwood.
// Knob 2: Knots. How many branches the board was cut through: none at 0, two in the middle, twelve at 4.
// Knob 3: Sawn. How the board was cut from the log. At -1 quarter-sawn, the rings running down it
// as straight stripes; in the middle plain-sawn from above the heart, the rings drawn as nested
// cathedral arches; at 1 cut through the heart, the rings closing into tight ovals round the pith.
// Knob 4: Growth. How fast the tree grew. At -1 slowly in a crowded old wood, the rings tight, even
// and straight; in the middle as a tree grows in the open, the rings wandering a little; at 1 fast,
// the rings wide and uneven and swinging about.
//
// The board lies on a slate bench, lit from a window on the left. The plane works across it and
// back, each stroke running up the board in a lane that takes about half the last one again, and
// the shaving rolls up ahead of the blade and goes off the end. Each sweep across takes the face
// down by a hair and leaves it level, and because the board was sawn at a slant to the log's
// heart, that hair moves the rings by several LEDs: the arches slide along the board, and the
// knots grow or shrink as the face goes down through the cones of their branches. Behind the
// blade the face is already the new one, so the figure changes a lane at a time as it passes.
// A fresh lane has a sheen that fades over a few seconds. The planer works in runs of strokes,
// stops to sight along the board, and now and then stops longer to hone the iron. After nearly
// forty sweeps, about four minutes, the board slides off and the next one comes in, sawn from
// another log. The window light warms and cools over ten minutes and swings slowly enough to
// turn maple's stripes over.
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
const NKN = 12; // knots at most
const DMAX = 640; // planed this deep, Q4, the board is done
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
const WF = vtab(3, 37); // ray flecks and fine figure, 8 apart
// a roll's height across it, Q8 in, 0..128 out
// a shaving's roll seen from above, Q8 from its foot at the blade to its top: how far round
// the roll that is, 4096 to the turn, and how brightly the window up the board lights it there
const RA = new Int32Array(257), RL = new Int32Array(257);
for (let q = 0, a = 0; q <= 256; q++) {
  while (a < 2048 && COS(a) > 16384 - q * 128) a++;
  RA[q] = a;
  const dot = (-7373 * COS(a) + 14582 * SIN[a]) >> 14;
  RL[q] = 96 + (dot > 0 ? (dot * 200) >> 14 : 0) + (dot > 15000 ? tdiv((dot - 15000) * 70, 1384) : 0);
}
// square roots by table: sqrt(m) in Q5 for m below 4096, and anything larger cut down by
// an even shift to land in it, so a root costs a count of leading zeros and one read
const SQT = new Uint16Array(4096);
for (let m = 0; m < 4096; m++) SQT[m] = isqrt(m << 10);
function fsq(n) {
  if (n < 4096) return SQT[n] >> 5;
  const e = (32 - Math.clz32(n) - 11) >> 1;
  return (SQT[n >> (e << 1)] << e) >> 5;
}
// 65536 over a radius, by sixteenths of an LED
const RCP = new Int32Array(256);
for (let i = 0; i < 256; i++) RCP[i] = tdiv(65536, i * 16 + 8);

// the five timbers at -1, -1/2, 0, 1/2 and 1: maple, pine, oak, cherry, walnut
const T_ER = [238, 242, 228, 224, 132], T_EG = [218, 212, 178, 142, 86], T_EB = [176, 146, 104, 98, 58]; // earlywood
const T_LR = [200, 170, 100, 124, 52], T_LG = [166, 80, 54, 54, 30], T_LB = [124, 28, 22, 34, 18]; // latewood
const T_RW = [76, 116, 84, 66, 76]; // a ring's width, Q4 LEDs
const T_LS = [140, 104, 112, 132, 120]; // where the latewood starts in the ring, of 256
const T_CON = [150, 256, 246, 200, 220]; // how dark the latewood gets, of 256
const T_RAY = [0, 0, 230, 50, 20]; // ray flecks
const T_CRL = [210, 0, 0, 30, 70]; // curl
const T_SAP = [0, 30, 40, 110, 230]; // how pale the sapwood is
const SAPC = [222, 192, 144]; // sapwood
const BENCH = [50, 54, 62]; // the bench under the board: cool, so the timber stands off it
const KSLOT = [2, 8, 5, 10, 0, 6, 3, 11, 1, 7, 4, 9]; // the bands down the board the knots take, the first two far apart

function newState() {
  return {
    init: 0, acc: 0, tc: 0, rs: 1,
    k1: 0, k2: 512, k3: 0, k4: 15, nk: 2,
    w1: 0, w2: 0, w3: 0,
    // the board: its heart's place and slant, Q4 and Q12, and where it sits in the noise
    bpu: 0, bsu: 0, bsv: 0, br0: 0, rsh: 0, tx: 0, ty: 0,
    YF: new Int32Array(NYR), // each year's width, Q8 of the timber's
    YD: new Int32Array(NYR), // and how dark its latewood, of 256
    // each knot: where it meets the face at the top, how its branch slants, Q8 per depth, its size, and the depth it surfaces at
    KX: new Int32Array(NKN), KY: new Int32Array(NKN), KSU: new Int32Array(NKN), KSV: new Int32Array(NKN),
    KR0: new Int32Array(NKN), KG: new Int32Array(NKN), KS: new Int32Array(NKN), KD: new Int32Array(NKN),
    DEP: new Int32Array(W), // how deep each column is planed, Q4
    FRS: new Int32Array(W), // a fresh lane's sheen, of 256
    DF: new Int32Array(W), DF2: new Int32Array(W), // the face the figure is cut from: now, and once the stroke is done
    sk: 0, sx0: 0, sx1: 0, sby: 0, ssp: 0, ltg: 0, swait: 40, srun: 0, // the stroke, and the depth it takes its lane to
    sld: 0, sph: 0, // the board sliding off (1) or on (2), and how far, of 256
    lx: BX0 - 18, ldir: 1, tgt: 0, // where the last lane started, which way the sweep goes, and how deep it takes the face
    bn: 0, // boards so far
    COL: new Int32Array(256 * 3), // the timber's ramp from earlywood to latewood
    LATE: new Int32Array(256), // and the profile through a ring
    RT: new Uint8Array(RMQ), // each radius: how far into the ramp
    // what the face was last drawn for: the knobs, the board
    c1: -9999, c3: -9999, c4: -9999, cn: -1, cb: -1,
    ALB: new Uint8Array(N * 3), // the face in the window's full light, by board row
    CDP: new Int16Array(N), // the depth each LED of it was drawn at, -1 for none
    CRL: new Int8Array(N), // maple's curl there, half its strength
    // the knots and eyes cut by one column at one depth
    kd: -1, KV: new Int32Array(NKN), KCY: new Int32Array(NKN), KIY: new Int32Array(NKN), KKR: new Int32Array(NKN), KDX: new Int32Array(NKN),
    LC: new Int32Array(W * 3), // each column's light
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
    s.KY[k] = (4 + KSLOT[k] * 10 + rndi(s, 8)) * 16;
    s.KX[k] = (BX0 + 7 + rndi(s, BX1 - BX0 - 13)) * 16 + 8;
    s.KSU[k] = rndi(s, 129) - 64;
    s.KSV[k] = 40 + rndi(s, 120);
    s.KR0[k] = 30 + rndi(s, 30);
    s.KG[k] = 24 + rndi(s, 42);
    // a quarter of the branches start below the face and surface as it goes down
    s.KS[k] = rndi(s, 4) === 0 ? 40 + rndi(s, 520) : -64;
    s.KD[k] = rndi(s, 3) === 0 ? 1 : 0;
  }
  for (let x = 0; x < W; x++) {
    s.DEP[x] = 0;
    s.FRS[x] = 0;
  }
  s.tgt = 14;
  s.bn++;
}

// the timber's ramp from earlywood to latewood, the profile through a ring, and for each
// radius how far into the ramp the board's rings put it, as wide and as uneven as the tree grew them
function tone(s, k1, k4) {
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
  const rw = (at5(T_RW, k1) * at3([124, 256, 520], k4)) >> 8, ev = at3([40, 256, 420], k4);
  let r = 0, y = 0;
  while (r < RMQ) {
    let w = (rw * (256 + (((s.YF[y % NYR] - 256) * ev) >> 8))) >> 8;
    if (w < 24) w = 24;
    const yd = s.YD[y % NYR];
    for (let i = 0; i < w && r < RMQ; i++, r++) s.RT[r] = (s.LATE[tdiv(i * 256, w)] * yd) >> 8;
    y++;
  }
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
    // the next lane overlaps the last by about half the iron, 22 to 29 LEDs wide; the planer
    // works across the board and back, keeping it flat, so the face goes down a sweep at a time
    const iw = 22 + rndi(s, 8);
    let x0 = s.lx + s.ldir * ((iw >> 1) + rndi(s, 5));
    if (s.ldir > 0 && x0 + iw > BX1 + 5) {
      x0 = BX1 + 5 - iw;
      s.ldir = -1;
      s.tgt += 14 + rndi(s, 6);
    } else if (s.ldir < 0 && x0 < BX0 - 4) {
      x0 = BX0 - 4;
      s.ldir = 1;
      s.tgt += 14 + rndi(s, 6);
    }
    s.lx = x0;
    s.sx0 = x0 < BX0 ? BX0 : x0;
    s.sx1 = x0 + iw - 1 > BX1 ? BX1 : x0 + iw - 1;
    s.sby = (H + 2) * 16;
    s.ssp = 38 + rndi(s, 20);
    s.ltg = s.tgt + rndi(s, 5) - 2;
    s.sk = 1;
    return;
  }
  s.sby -= s.ssp;
  for (let x = s.sx0; x <= s.sx1; x++) s.FRS[x] = 256;
  if (s.sby < -10 * 16) {
    let m = 0;
    for (let x = s.sx0; x <= s.sx1; x++) if (s.DEP[x] < s.ltg) s.DEP[x] = s.ltg;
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
  s.nk = [0, 1, 2, 6, 12][(s.k2 + 128) >> 8];
  if (!s.init) {
    s.init = 1;
    s.rs = (rnd32() | 1) >>> 0;
    s.rs = (s.rs ^ (rnd32() & 0xffff0000)) >>> 0;
    if (s.rs === 0) s.rs = 1;
    s.w1 = rnd(s);
    s.w2 = rnd(s);
    s.w3 = rnd(s);
    newBoard(s);
    // the board has been planed a while already, three sweeps down
    for (let x = BX0; x <= BX1; x++) s.DEP[x] = 40;
    s.tgt = 54;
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


// the knots one column cuts at depth d: which of them reach it, and their size there
function cutAt(s, x, d, G) {
  s.kd = d;
  for (let k = 0; k < NKN; k++) {
    s.KV[k] = 0;
    if (k >= s.nk || d < s.KS[k]) continue;
    // a branch is thickest where it leaves the trunk, so its knot shrinks as the face goes down
    let kr = s.KR0[k] + ((s.KG[k] * (DMAX - d)) >> 9);
    if (s.KS[k] >= 0 && (d - s.KS[k]) * 3 < kr) kr = (d - s.KS[k]) * 3;
    if (kr < 8) continue;
    const au = (kr * G.kst) >> 8, ay = kr + (kr >> 2);
    const cx = s.KX[k] + ((s.KSU[k] * d) >> 8), cy = s.KY[k] - ((s.KSV[k] * d) >> 8);
    const dx = ((x * 16 + 8 - cx) * tdiv(65536, au)) >> 8; // Q8 of the knot's radius
    if (dx >= 1024 || dx <= -1024) continue;
    s.KV[k] = 1;
    s.KCY[k] = cy;
    s.KIY[k] = tdiv(65536, ay);
    s.KKR[k] = kr;
    s.KDX[k] = dx * dx;
  }
}

// one LED of the face at depth d, in the window's full light
function face(s, x, yb, d, G) {
  const p = yb * W + x, o = p * 3;
  const yq = yb * 16 + 8 - 1024;
  const pu = G.PU + ((s.bsu * yq) >> 12), pv = G.PV + ((s.bsv * yq) >> 12);
  const du = x * 16 - 504 - pu, dv = pv - d;
  const r = fsq(du * du + dv * dv);
  // knots pull the rings round them
  let def = 0, kn = 0;
  for (let k = 0; k < s.nk; k++) {
    if (!s.KV[k]) continue;
    const dy = ((yb * 16 + 8 - s.KCY[k]) * s.KIY[k]) >> 8;
    if (dy >= 1024 || dy <= -1024) continue;
    const q2 = s.KDX[k] + dy * dy;
    if (q2 >= 1048576) continue;
    const q = fsq(q2); // 256 at the knot's edge
    if (q < 256) kn = s.KD[k] && q > 206 ? 199 : 1 + ((q * 190) >> 8);
    const b = 1024 - q;
    def -= (((b * b) >> 10) * s.KKR[k]) >> 8;
  }
  // the rings wander through the log
  const cq = dv + yb * 4 + s.ty * 16, iy = cq >> 4, fy = (cq & 15) << 4, ix = ((du >> 4) + s.tx) & 127;
  const wa0 = WA[(iy & 127) * 128 + ix], wa1 = WA[((iy + 1) & 127) * 128 + ix];
  let rr = r + (((((wa0 << 8) + (wa1 - wa0) * fy) >> 8) * G.a1) >> 7) + def + s.rsh;
  rr = rr < 0 ? 0 : rr >= RMQ ? RMQ - 1 : rr;
  const t = s.RT[rr], COL = s.COL;
  let cr = COL[t * 3], cg = COL[t * 3 + 1], cb = COL[t * 3 + 2];
  // walnut and cherry keep a pale band of sapwood towards the bark
  if (G.sap && r > G.sap0) {
    const m = r - G.sap0 > 160 ? G.sap : tdiv((r - G.sap0) * G.sap, 160);
    cr += ((SAPC[0] - cr) * m) >> 8;
    cg += ((SAPC[1] - cg) * m) >> 8;
    cb += ((SAPC[2] - cb) * m) >> 8;
  }
  let g = 256;
  // oak's rays show as flecks where the face runs along the radius
  if (G.ray) {
    const fl = WF[(((rr >> 3) + s.tx) & 127) * 128 + ((yb * 3 + s.ty) & 127)];
    if (fl > 40) g += ((((fl - 40) * ((iabs(du) * RCP[r >= 4096 ? 255 : r >> 4]) >> 8)) >> 8) * G.ray) >> 8;
  }
  if (kn) {
    if (kn === 199) g = (g * 60) >> 8; // the bark round a dead knot
    else {
      // a knot: the branch's own wood, dark and reddish, in rings of its own
      const ring = (SIN[(kn * 60) & 4095] >> 10) + 16;
      cr = (COL[690] * (150 + ring)) >> 8;
      cg = (COL[691] * (118 + ring)) >> 8;
      cb = (COL[692] * (100 + ring)) >> 8;
    }
  }
  const R = (cr * g) >> 8, Gc = (cg * g) >> 8, B = (cb * g) >> 8;
  s.ALB[o] = R > 255 ? 255 : R;
  s.ALB[o + 1] = Gc > 255 ? 255 : Gc;
  s.ALB[o + 2] = B > 255 ? 255 : B;
  // maple's curl: stripes across the board that the light turns over, arching round a knot
  s.CRL[p] = G.crl ? (SIN[(((yb * 700 - def * 44) & 4095) + WF[((yb >> 1) & 127) * 128 + ((x * 3) & 127)] * 6) & 4095] * G.crl) >> 15 : 0;
  s.CDP[p] = d;
}

export function draw(display, params) {
  const s = params.st;
  if (!s) return;
  const k1 = s.k1, k3 = s.k3, k4 = s.k4;
  // the face is kept between frames and drawn again only where the plane has lowered it,
  // or all of it when a knob turns or a new board comes in
  if (k1 !== s.c1 || k4 !== s.c4 || s.bn !== s.cb) tone(s, k1, k4);
  if (k1 !== s.c1 || k3 !== s.c3 || k4 !== s.c4 || s.nk !== s.cn || s.bn !== s.cb) {
    s.CDP.fill(-1);
    s.c1 = k1;
    s.c3 = k3;
    s.c4 = k4;
    s.cn = s.nk;
    s.cb = s.bn;
  }
  // where the heart lies under the face's middle: Sawn turns it round to the side, or lifts it to just under the face
  const phi = k3 < 0 ? (-k3 * 1024) >> 8 : 0;
  const rk = k3 > 0 ? s.br0 - (((s.br0 - 40) * k3) >> 8) : s.br0;
  const G = {
    phi,
    // quarter-sawn, a knot is cut along its branch and draws out across the board
    kst: 256 + (k3 < 0 ? -k3 * 2 : 0),
    PU: ((s.bpu * COS(phi)) >> 14) + ((SIN[phi] * rk) >> 14),
    PV: (COS(phi) * rk) >> 14,
    // how far the rings wander, Q4 per 128 of the table
    a1: at3([6, 40, 200], k4),
    ray: at5(T_RAY, k1),
    crl: at5(T_CRL, k1),
    sap: at5(T_SAP, k1),
    sap0: s.br0 + 400,
  };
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
  const DEP = s.DEP, LC = s.LC, ALB = s.ALB, CDP = s.CDP, CRL = s.CRL;
  // each column's light: the window on the left, the sheen of a fresh lane, the step down into a lane
  for (let x = BX0; x <= BX1; x++) {
    let l = 226 - (((x - BX0) * 34) >> 6) + ldr + ((s.FRS[x] * 22) >> 8);
    if (x > BX0 && DEP[x] > DEP[x - 1] + 2) l -= 12;
    if (x < BX1 && DEP[x] > DEP[x + 1] + 2) l += 6;
    if (x === BX0) l += 14;
    else if (x === BX1) l -= 40;
    LC[x * 3] = l;
    LC[x * 3 + 1] = (l * LG) >> 8;
    LC[x * 3 + 2] = (l * LB) >> 8;
  }
  // the stroke: the blade's row, and the shaving rolling up ahead of it
  const st = s.sk && !s.sld;
  const blade = st ? s.sby >> 4 : -999;
  // the figure is cut from a smooth face, each column the mean of the nine round it; behind
  // the blade it is already the face the stroke will leave, so nothing jumps when it ends
  const DF = s.DF, DF2 = s.DF2;
  for (let x = BX0; x <= BX1; x++) {
    let a = 0, b = 0;
    for (let j = x - 4; j <= x + 4; j++) {
      const c = j < BX0 ? BX0 : j > BX1 ? BX1 : j;
      const v = DEP[c];
      a += v;
      b += st && c >= s.sx0 && c <= s.sx1 && v < s.ltg ? s.ltg : v;
    }
    DF[x] = tdiv(a, 9);
    DF2[x] = tdiv(b, 9);
  }
  let cd = 0, yt = 0, ye = -999, rph = 0;
  if (st) {
    // the roll grows as the shaving winds onto it, and turns as it goes
    const trav = (H + 2) * 16 - s.sby;
    cd = 32 + isqrt(trav << 3);
    if (cd > 150) cd = 150;
    yt = (s.sby - cd) >> 4;
    ye = s.sby >> 4;
    rph = trav * 3;
  }
  // a shaving is thin and paler than the face it came off
  const er = s.COL[0] + ((255 - s.COL[0]) >> 3), eg = s.COL[1] + ((255 - s.COL[1]) >> 3), eb = s.COL[2] + ((255 - s.COL[2]) >> 3);
  for (let x = 0; x < W; x++) {
    s.kd = -1;
    const lane = st && x >= s.sx0 && x <= s.sx1;
    const edge = x === s.sx0 || x === s.sx1;
    const side = st && (x === s.sx1 + 1 || x === s.sx1 + 2); // the roll's shadow falls to the right
    for (let y = 0; y < H; y++) {
      const yb = y - off;
      if (x < BX0 || x > BX1 || yb < 0 || yb >= H) {
        // the bench
        const n = WF[((y * 3) & 127) * 128 + ((x * 5) & 127)] >> 4;
        display.setPixel(x, y, BENCH[0] + n, BENCH[1] + n, BENCH[2] + n);
        continue;
      }
      if (lane && y >= yt && y <= ye) {
        // the shaving's roll: dark where it faces the blade, bright where it faces the window,
        // and the edges of the ribbon wound on it turning as it rolls
        let q = tdiv((s.sby - y * 16 - 8) * 256, cd);
        q = q < 0 ? 0 : q > 256 ? 256 : q;
        let b = RL[q] - (edge ? 50 : 0);
        if (SIN[((((RA[q] * cd) >> 8) + rph) * 9) & 4095] > 9000) b = (b * 176) >> 8;
        const R = (er * b) >> 8, Gc = (((eg * b) >> 8) * LG) >> 8, B = (((eb * b) >> 8) * LB) >> 8;
        display.setPixel(x, y, R > 255 ? 255 : R, Gc > 255 ? 255 : Gc, B > 255 ? 255 : B);
        continue;
      }
      const d = yb > blade ? DF2[x] : DF[x];
      const p = yb * W + x, o = p * 3;
      if (CDP[p] !== d) {
        if (s.kd !== d) cutAt(s, x, d, G);
        face(s, x, yb, d, G);
      }
      let lr = LC[x * 3], lg = LC[x * 3 + 1], lb = LC[x * 3 + 2];
      if (G.crl) {
        const gc = 256 + ((CRL[p] * lsw) >> 15);
        lr = (lr * gc) >> 8;
        lg = (lg * gc) >> 8;
        lb = (lb * gc) >> 8;
      }
      let R = (ALB[o] * lr) >> 8, Gc = (ALB[o + 1] * lg) >> 8, B = (ALB[o + 2] * lb) >> 8;
      R = R > 255 ? 255 : R;
      Gc = Gc > 255 ? 255 : Gc;
      B = B > 255 ? 255 : B;
      // the roll's shadow on the face, behind it and to its right
      let sh = 256;
      if (lane && y > ye && y <= ye + 3 && x > s.sx0) sh = 120 + (y - ye) * 34;
      else if (side && y > yt && y <= ye + 1) sh = x === s.sx1 + 1 ? 150 : 200;
      if (sh < 256) {
        R = (R * sh) >> 8;
        Gc = (Gc * sh) >> 8;
        B = (B * sh) >> 8;
      }
      display.setPixel(x, y, R, Gc, B);
    }
  }
}
