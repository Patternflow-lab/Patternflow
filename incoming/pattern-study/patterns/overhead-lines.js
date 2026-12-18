// ===== Patternflow pattern =====
// Title:   Overhead Lines
// Family:  wirebirds
// Idea:    Birds drop onto a few slack overhead wires and each sits only where it keeps its own elbow room from the next, so a line fills in clumps and gaps; a fright lifts a wire at once, the wire springs up and rocks, and the flock wheels overhead before it comes down again bird by bird in a new order, swallows in the afternoon, starlings at sunset and crows at dusk.
// Author:  patternflow-lab
// Date:    2026-12-18
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: original, pattern round 595
// Round:   595
// ===============================
// @matrix 64x128
// @knobs Hour=-1..1, Wires=0..4, Flock=-1..1, Slack=-1..1
//
// Knob 1: Hour. When it is, and so which birds come. At -1 a pale afternoon sky with swallows: small, fork-tailed, a body apart, and when they are put up they wheel overhead for a long while. At the opening a sunset with starlings, a bill or two apart. At 1 the last red of dusk under a dark sky with crows: big, heavy-billed, three bodies apart, and a fright sends most of them off the panel.
// Knob 2: Wires. How many wires cross the sky: 1, 2, 3 at the opening, 4 or 5.
// Knob 3: Flock. How many birds the hour brings. At -1 one or two, sitting alone with long empty wire between. At the opening most of the room on the wires taken. At 1 more than the wires can hold: the birds sit closer, every wire is full from end to end, a crowd wheels overhead waiting for a gap, and frights come oftener.
// Knob 4: Slack. How the wires hang. At -1 drawn taut and nearly straight, ringing quickly when a bird lands. At the opening a gentle sag. At 1 they droop deep, bend into a corner under every bird so a loaded wire hangs in straight pieces, bounce for seconds when a bird lands or goes, and the birds hop down the slope into the low middle and put their wings out when the wire drops under them.
//
// The wires. Each is held off the panel at both ends and hangs as a parabola as deep as its slack. A
// bird pulls it down to a corner where it sits, the string to either side straight, as a weight on a
// string does, and the corners add up. The wire's swing and its S are springs: a change of weight moves
// where the wire rests and not where it is, so a bird that lands sets it bouncing and a wire that
// empties springs up and rocks.
//
// A bird. Sitting, it keeps at least its elbow room from the next bird on the wire, turns round now and
// then, looks back over its shoulder, and hops aside if a newcomer sits too close. Its tail hangs below
// the wire. It leaves on its own after a while. Flying, it is seen from below or behind as the usual
// "m": the body and two wings beating through four positions, and gliding between beats as its kind does.
//
// The flock. A fright starts at one spot and runs along the wire at two LEDs a tick, so the birds go up
// in a ripple. Some leave the panel; the rest join a body that wheels on a slow path and turns as it
// goes, and after a while each picks a free spot and comes down to it. Now and then a hawk glides over,
// every wire goes up at once and the sky stays empty until it has gone. New birds arrive in small groups
// from either side whenever the wires hold fewer than the evening wants, and how many it wants drifts.
//
// The sky. Each hour has two weathers, and the light drifts between them over a minute or two, with the
// sun's glow low down drifting from side to side. Four flat-bottomed clouds go over on one wind, their
// tops and undersides coloured as the hour colours them, and each is replaced by a new one at the
// windward edge when it has gone.
//
// The device twin, overhead-lines.h, draws the same frames: every number is an integer, the sine is
// Bhaskara's approximation, the birds' shapes are counted from sixteen points per LED in setup(), and
// the random generator is a xorshift seeded from two 32-bit draws.

const W = 64, H = 128;
const TICK = 16667; // 60 ticks a second
const NB = 128;
const NWM = 5;
const WARM = 240;
const NS = 13; // kinds: swallow 0 .. starling 6 .. crow 12
const SW = 20, SH = 18; // a bird's box
const AXP = 10; // x = 0 is this column's left edge
const AYP = 17; // sitting: the feet on the top edge of this row
const AYF = 7; // flying: the body's middle on the top edge of this row
const NP = 8; // 0 sitting, 1 looking back, 2 wings up, 3..6 wingbeat, 7 gliding
const HW = 24, HH = 10, HAX = 12, HAY = 5; // the hawk's box
const XA = -8 << 8, XB = 72 << 8; // where each wire is held, just off the panel
const WT_ = 400; // a wire's thickness, Q8 LEDs

const rnd32 = () => Math.floor(Math.random() * 4294967296);

// sine in Q14, 4096 steps a turn, from Bhaskara's rational approximation
const SN = new Int32Array(4096);
for (let i = 0; i < 2048; i++) {
  const v = i * (2048 - i);
  const q = Math.floor((v * 65536) / (5242880 - v));
  SN[i] = q;
  SN[i + 2048] = -q;
}

function rnd(s) {
  let x = s.rs;
  x ^= x << 13;
  x ^= x >>> 17;
  x ^= x << 5;
  s.rs = x >>> 0;
  return s.rs;
}
const rndi = (s, n) => (((rnd(s) >>> 16) * n) >>> 16);

// a value at a knob from its three settings, at -1, 0 and 1
const at3 = (A, v) => (v < 0 ? A[0] + (((A[1] - A[0]) * (v + 256)) >> 8) : A[1] + (((A[2] - A[1]) * v) >> 8));
const ab = (v) => (v < 0 ? -v : v);

// ---- the birds' shapes, counted in setup ----
// in eighths of an LED from the anchor; a sitting bird faces +x
// body ellipse cx cy rx ry tilt, head cx cy r, bill cx cy rx ry, tail a, fork b, legs x y r
const PER = [
  [0, -16, 21, 10, 60, 16, -30, 9, 25, -30, 5, 2, -14, -12, -46, 14, 5, -14, -12, -34, 23, 3, 1, -5, 2],
  [0, -23, 25, 18, 60, 20, -48, 13, 37, -47, 12, 5, -18, -14, -37, 9, 8, -18, -14, -37, 9, 8, 2, -7, 3],
  [-2, -34, 39, 28, 60, 30, -69, 18, 53, -64, 17, 8, -30, -21, -57, 12, 14, -30, -21, -57, 12, 14, 5, -12, 5],
];
// flying, from below: body rx ry, shoulder, elbow and tip x, radii at shoulder, elbow and tip, tail length and r, scale
const FLY = [
  [7, 6, 4, 20, 54, 6, 4, 2, 20, 3, 440],
  [9, 8, 6, 20, 42, 9, 6, 3, 10, 5, 512],
  [13, 11, 8, 32, 68, 13, 10, 6, 16, 9, 760],
];
// the wing's elbow and tip heights through the beat, and gliding
const BEAT = [[-6, -14], [-2, -3], [2, 9], [-4, 3], [-2, -1]];

const kp = (T, k, j) => (k <= 6 ? T[0][j] + Math.trunc(((T[1][j] - T[0][j]) * k) / 6) : T[1][j] + Math.trunc(((T[2][j] - T[1][j]) * (k - 6)) / 6));

function inEll(x, y, cx, cy, rx, ry, tilt) {
  const dx = x - cx;
  const dy = y - cy + ((dx * tilt) >> 8);
  const a = dx * ry, b = dy * rx, c = rx * ry;
  return a * a + b * b <= c * c;
}
function inCap(x, y, ax, ay, bx, by, r1, r2) {
  if (r1 <= 0 && r2 <= 0) return false;
  const abx = bx - ax, aby = by - ay;
  const apx = x - ax, apy = y - ay;
  const den = abx * abx + aby * aby;
  const t = apx * abx + apy * aby;
  let d2, r;
  if (den === 0 || t <= 0) {
    d2 = apx * apx + apy * apy;
    r = r1;
  } else if (t >= den) {
    const qx = x - bx, qy = y - by;
    d2 = qx * qx + qy * qy;
    r = r2;
  } else {
    d2 = apx * apx + apy * apy - Math.trunc((t * t) / den);
    r = r1 + Math.trunc(((r2 - r1) * t) / den);
  }
  return d2 <= r * r;
}

function sitting(k, pose, x, y) {
  const P = (j) => kp(PER, k, j);
  const bcx = P(0), bcy = P(1), brx = P(2), bry = P(3);
  if (inEll(x, y, bcx, bcy, brx, bry, P(4))) return true;
  let hx = P(5), hy = P(6), kx = P(8), ky = P(9);
  if (pose === 1) {
    // looking back over its shoulder
    const back = hx - bcx;
    hx = bcx + (back >> 2);
    hy = hy + 2;
    kx = hx - (kx - P(5));
    ky = hy + (ky - P(6));
  }
  if (inEll(x, y, hx, hy, P(7), P(7), 0)) return true;
  if (inEll(x, y, kx, ky, P(10), P(11), 0)) return true;
  if (inCap(x, y, P(12), P(13), P(14), P(15), P(16), P(16) - 1)) return true;
  if (inCap(x, y, P(17), P(18), P(19), P(20), P(21), P(21))) return true;
  if (inCap(x, y, P(22), P(23), P(22), 0, P(24), P(24))) return true;
  if (pose === 2) {
    // wings up, as it lands, hops or takes off
    const f = kp(FLY, k, 10);
    const sx = bcx + 2, sy = bcy - (bry >> 1);
    const r1 = kp(FLY, k, 5), r2 = kp(FLY, k, 6);
    if (inCap(x, y, sx, sy, sx - ((10 * f) >> 8), sy - ((22 * f) >> 8), r1, r2)) return true;
    if (inCap(x, y, sx - 3, sy, sx - ((18 * f) >> 8), sy - ((17 * f) >> 8), r1, r2)) return true;
  }
  return false;
}

function flying(k, beat, x, y) {
  const F = (j) => kp(FLY, k, j);
  const f = F(10);
  if (inEll(x, y, 0, 0, F(0), F(1), 0)) return true;
  if (inCap(x, y, 0, 1, 0, F(8), F(9), 1)) return true;
  const ye = (BEAT[beat][0] * f) >> 8, yt = (BEAT[beat][1] * f) >> 8;
  for (let side = -1; side <= 1; side += 2) {
    const sx = side * F(2), ex = side * F(3), tx = side * F(4);
    if (inCap(x, y, sx, -1, ex, -1 + ye, F(5), F(6))) return true;
    if (inCap(x, y, ex, -1 + ye, tx, -1 + yt, F(6), F(7))) return true;
  }
  return false;
}

function hawk(x, y) {
  if (inCap(x, y, 0, -8, 0, 10, 4, 4)) return true;
  if (inEll(x, y, 0, -11, 4, 4, 0)) return true;
  if (inCap(x, y, 0, 10, 0, 22, 5, 7)) return true;
  for (let side = -1; side <= 1; side += 2) {
    if (inCap(x, y, side * 4, -3, side * 34, -6, 7, 5)) return true;
    if (inCap(x, y, side * 34, -6, side * 58, -1, 5, 2)) return true;
  }
  return false;
}

// coverage of each LED of each box, 0 to 16, from sixteen points
const SPR = new Uint8Array(NS * NP * SH * SW);
const HAWK = new Uint8Array(HH * HW);
for (let k = 0; k < NS; k++)
  for (let p = 0; p < NP; p++)
    for (let j = 0; j < SH; j++)
      for (let i = 0; i < SW; i++) {
        let c = 0;
        for (let b = 0; b < 4; b++)
          for (let a = 0; a < 4; a++) {
            const x = (i - AXP) * 8 + 1 + 2 * a;
            if (p < 3) {
              const y = (j - AYP) * 8 + 1 + 2 * b;
              if (sitting(k, p, x, y)) c++;
            } else {
              const y = (j - AYF) * 8 + 1 + 2 * b;
              if (flying(k, p - 3, x, y)) c++;
            }
          }
        SPR[((k * NP + p) * SH + j) * SW + i] = c;
      }
for (let j = 0; j < HH; j++)
  for (let i = 0; i < HW; i++) {
    let c = 0;
    for (let b = 0; b < 4; b++)
      for (let a = 0; a < 4; a++) if (hawk((i - HAX) * 8 + 1 + 2 * a, (j - HAY) * 8 + 1 + 2 * b)) c++;
    HAWK[j * HW + i] = c;
  }

// where each column sits along a wire, Q12, its swing shape 4u(1-u) and its S shape sin(2 pi u)
const U = new Int32Array(W), PW = new Int32Array(W), S2 = new Int32Array(W);
for (let x = 0; x < W; x++) {
  const u = Math.trunc((((x << 8) + 128 - XA) * 4096) / (XB - XA));
  U[x] = u;
  PW[x] = (4 * u * (4096 - u)) >> 12;
  S2[x] = SN[u & 4095] >> 2;
}

// the glow of the sun below the bottom edge, by squared distance over 16
const GLT = new Int32Array(1024);
for (let i = 0; i < 1024; i++) GLT[i] = Math.trunc(24576 / (96 + i));

// the sky at each hour, afternoon, sunset and dusk, in two weathers each: colour at rows 0, 48, 96
// and 127, then the sun's glow, its colour and strength of 256
const SKY = [
  [
    [[84, 140, 210], [120, 170, 225], [170, 200, 232], [200, 215, 230], [255, 240, 210, 50]],
    [[104, 140, 186], [142, 168, 200], [192, 200, 206], [222, 214, 200], [255, 230, 190, 70]],
  ],
  [
    [[34, 48, 104], [104, 92, 140], [232, 146, 92], [250, 190, 110], [255, 180, 90, 160]],
    [[40, 40, 100], [118, 80, 132], [226, 120, 120], [248, 168, 130], [255, 140, 120, 160]],
  ],
  [
    [[10, 14, 40], [30, 30, 70], [120, 60, 66], [190, 96, 54], [255, 110, 50, 120]],
    [[12, 12, 44], [40, 28, 72], [100, 50, 80], [170, 80, 80], [240, 90, 90, 110]],
  ],
];
const STOP = [0, 48, 96, 127];
// the clouds at each hour and weather: their tops' colour, then their undersides'
const CLOUD = [
  [[[250, 250, 252], [172, 184, 204]], [[224, 226, 232], [160, 164, 178]]],
  [[[100, 82, 130], [255, 178, 112]], [[112, 74, 118], [250, 140, 128]]],
  [[[30, 26, 48], [176, 72, 50]], [[34, 26, 52], [132, 56, 70]]],
];
const NC = 4; // clouds

// ---- the knobs' settings at -1, 0 and 1 ----
// by the hour, which is the birds' kind
const K_ELB = [1630, 2610, 5000]; // elbow room, Q8 LEDs between middles
const K_MASS = [128, 256, 600];
const K_VMAX = [250, 150, 96]; // Q8 LEDs a tick
const K_WB = [7600, 5400, 2700]; // wingbeat, Q16 of a beat a tick
const K_GLIDE = [2, 1, 0]; // beats of four spent gliding
const K_AIR = [620, 380, 150]; // ticks a flock wheels
const K_LEAVE = [40, 80, 190]; // of 256, the share that leaves the panel when put up
const K_GROUP = [5, 4, 2];
// by the flock
const F_OCC = [24, 200, 440]; // of 256, how much of the wires' room the hour wants filled
const F_FLUSH = [3600, 1800, 1200]; // mean ticks between frights
const DWMIN = 600, DWR = 1800; // ticks a bird sits before it goes of itself
const ALL = 110; // of 256, a fright that lifts every wire
const F_ELB = [320, 256, 190]; // of 256, the elbow room: a big flock sits closer
const S_SAG = [600, 28000, 90000]; // Q12 LEDs of sag in the middle, empty
const S_TENT = [16, 180, 1400]; // Q8 LEDs a bird of 256 pulls the middle down where it sits
const S_K1 = [700, 180, 40];
const S_C1 = [240, 60, 18];
const S_KICK = [20, 80, 200];
const NSAG = [256, 256, 256, 192, 154]; // of 256, the sag with 1 to 5 wires: four or five hang closer, so shallower

function newState() {
  return {
    init: 0, acc: 0, rs: 1, tick: 0,
    hr: 0, ni: 2, fl: 0, sl: 0, n: 3,
    ST: new Int32Array(NB), X: new Int32Array(NB), Y: new Int32Array(NB),
    VX: new Int32Array(NB), VY: new Int32Array(NB), WI: new Int32Array(NB), PX: new Int32Array(NB),
    F: new Int32Array(NB), PH: new Int32Array(NB), TM: new Int32Array(NB), DW: new Int32Array(NB),
    PO: new Int32Array(NB), PT: new Int32Array(NB), OX: new Int32Array(NB), OY: new Int32Array(NB),
    HX0: new Int32Array(NB), EX: new Int32Array(NB), EY: new Int32Array(NB), NX: new Int32Array(NB),
    WO: new Int32Array(NWM), WT: new Int32Array(NWM), A: new Int32Array(NWM), VA: new Int32Array(NWM),
    B: new Int32Array(NWM), VB: new Int32Array(NWM), YW: new Int32Array(NWM * W), DEF: new Int32Array(NWM * W),
    LD: new Int32Array(NB),
    ft: 0, ht: 0, hk: 0, hx: 0, hy: 0, hv: 0, hp: 0, quiet: 0, occ: 256, ot: 0,
    fa: 0, fb: 0, fc: 0, fr: 0,
    pv: 0, pw: 0, sa: 0, cw: 1,
    CX: new Int32Array(NC), CY: new Int32Array(NC), CL: new Int32Array(NC), CT: new Int32Array(NC),
    CV: new Int32Array(NC), CP: new Int32Array(NC),
    FB: new Uint8Array(W * H * 3),
  };
}

const kindOf = (s) => ((s.hr + 256) * 12 + 256) >> 9;
const elbOf = (s) => (at3(K_ELB, s.hr) * at3(F_ELB, s.fl)) >> 8;

// a cloud: a flat-bottomed, lumpy-topped bank drifting on the wind, new at the windward edge or anywhere
function cloud(s, c, edge) {
  s.CL[c] = (14 + rndi(s, 22)) << 8;
  s.CT[c] = (3 + rndi(s, 4)) << 8;
  s.CY[c] = (8 + rndi(s, 84)) << 8;
  s.CV[c] = 3 + rndi(s, 6);
  s.CP[c] = rndi(s, 4096);
  if (edge) s.CX[c] = s.cw > 0 ? -s.CL[c] : (W << 8) + s.CL[c];
  else s.CX[c] = rndi(s, W << 8);
}

// a free spot: a wire and a place on it at least an elbow from every bird there or coming
function spot(s, elb, i) {
  const ST = s.ST, WI = s.WI, PX = s.PX;
  for (let tries = 0; tries < 8; tries++) {
    const w = rndi(s, s.n);
    let x;
    const j = rndi(s, NB);
    if ((tries & 1) === 0 && ST[j] === 1 && WI[j] === w) x = PX[j] + (rnd(s) & 1 ? elb : -elb) + rndi(s, 160) - 80;
    else x = (4 << 8) + rndi(s, 56 << 8);
    if (x < 4 << 8 || x > 59 << 8) continue;
    let ok = true;
    for (let q = 0; q < NB && ok; q++) {
      if (q === i) continue;
      const st = ST[q];
      if ((st === 1 || st === 2 || st === 5 || st === 6) && WI[q] === w && ab(PX[q] - x) < elb) ok = false;
    }
    if (ok) {
      WI[i] = w;
      PX[i] = x;
      return true;
    }
  }
  return false;
}

function lift(s, i, leave) {
  const vmax = at3(K_VMAX, s.hr);
  s.VY[i] = -((vmax * 3) >> 2) - rndi(s, vmax >> 2);
  s.VX[i] = s.F[i] * (vmax >> 1) + rndi(s, vmax) - (vmax >> 1);
  if (leave) {
    s.ST[i] = 4;
    const side = rnd(s) & 1;
    s.EX[i] = side ? 84 << 8 : -20 << 8;
    s.EY[i] = -(10 << 8) - rndi(s, 30 << 8);
  } else {
    s.ST[i] = 3;
    s.TM[i] = at3(K_AIR, s.hr) + rndi(s, 200);
    s.OX[i] = rndi(s, 52 << 8) - (26 << 8);
    s.OY[i] = rndi(s, 44 << 8) - (22 << 8);
  }
}

function arrive(s, i) {
  const side = rnd(s) & 1;
  s.X[i] = side ? 72 << 8 : -8 << 8;
  s.Y[i] = (4 + rndi(s, 60)) << 8;
  s.VX[i] = side ? -100 : 100;
  s.VY[i] = 0;
  s.F[i] = side ? -1 : 1;
  s.PH[i] = rndi(s, 65536);
  s.PO[i] = 0;
  if (spot(s, elbOf(s), i)) s.ST[i] = 2;
  else {
    s.ST[i] = 3;
    s.TM[i] = 120 + rndi(s, 240);
    s.OX[i] = rndi(s, 52 << 8) - (26 << 8);
    s.OY[i] = rndi(s, 44 << 8) - (22 << 8);
  }
}

function settle(s, i) {
  s.ST[i] = 1;
  s.X[i] = s.PX[i];
  s.DW[i] = DWMIN + rndi(s, DWR);
  s.PO[i] = 2;
  s.PT[i] = 10 + rndi(s, 10);
  const w = s.WI[i];
  const m = at3(K_MASS, s.hr);
  const kick = (m * at3(S_KICK, s.sl)) >> 8;
  const x = s.PX[i] >> 8;
  s.VA[w] += (kick * PW[x]) >> 12;
  s.VB[w] += (kick * S2[x]) >> 12;
}

// a fright at x0 on wire w, or on every wire
function fright(s, w, x0, leaveAdd) {
  const ST = s.ST;
  for (let i = 0; i < NB; i++) {
    if ((ST[i] === 1 || ST[i] === 5) && (w < 0 || s.WI[i] === w)) {
      ST[i] = 6;
      s.TM[i] = (ab(s.X[i] - x0) >> 9) + rndi(s, 6);
      s.NX[i] = leaveAdd;
    }
  }
}

function wires(s) {
  const n = s.n;
  const sag = (at3(S_SAG, s.sl) * NSAG[n - 1]) >> 8;
  const k1 = at3(S_K1, s.sl), c1 = at3(S_C1, s.sl);
  const am = (((at3(S_TENT, s.sl) * at3(K_MASS, s.hr)) >> 8) * NSAG[n - 1]) >> 8;
  // each bird pulls its wire down to a corner where it sits, its weight easing on as it lands and
  // off as it goes; the string between two weights hangs straight
  const DEF = s.DEF, LD = s.LD;
  DEF.fill(0, 0, n * W);
  for (let i = 0; i < NB; i++) {
    const st = s.ST[i];
    const on = st === 1 || st === 5 || st === 6;
    const ld = LD[i];
    if (!on && ld === 0) continue;
    const nl = on ? ld + ((259 - ld) >> 2) : ld - ((ld + 3) >> 2);
    LD[i] = nl;
    const w = s.WI[i];
    if (w >= n) continue;
    // where it sits, or is hopping to
    let bx = (st === 5 ? s.X[i] : s.PX[i]) >> 8;
    bx = bx < 0 ? 0 : bx > W - 1 ? W - 1 : bx;
    const v = U[bx];
    // a change of weight moves where the wire rests, not where it is
    s.A[w] -= (((am * (nl - ld)) >> 8) * (2 * (v < 2048 ? v : 4096 - v))) >> 8;
    if (nl === 0) continue;
    const a = (am * nl) >> 8, o = w * W;
    for (let x = 0; x < W; x++) {
      const u = U[x];
      DEF[o + x] += (a * (u < v ? (4 * u * (4096 - v)) >> 12 : (4 * v * (4096 - u)) >> 12)) >> 12;
    }
  }
  for (let w = 0; w < n; w++) {
    s.VA[w] += -((s.A[w] * k1) >> 12) - ((s.VA[w] * c1) >> 12);
    s.A[w] += s.VA[w];
    s.VB[w] += -((s.B[w] * k1 * 4) >> 12) - ((s.VB[w] * c1 * 2) >> 12);
    s.B[w] += s.VB[w];
    const d = sag + s.A[w];
    const yc = 20 + Math.trunc(((2 * w + 1) * 92) / (2 * n)) + s.WO[w];
    const ya = (yc << 8) + (s.WT[w] << 8) - ((sag * 115) >> 12);
    const yb = (yc << 8) - (s.WT[w] << 8) - ((sag * 115) >> 12);
    const d8 = d >> 4, b8 = s.B[w] >> 4;
    for (let x = 0; x < W; x++)
      s.YW[w * W + x] = ya + (((yb - ya) * U[x]) >> 12) + ((d8 * PW[x]) >> 12) + ((b8 * S2[x]) >> 12) + DEF[w * W + x];
  }
}

function steer(s, i, tx, ty, vmax) {
  let dx = (tx - s.X[i]) >> 4, dy = (ty - s.Y[i]) >> 4;
  dx = dx > vmax ? vmax : dx < -vmax ? -vmax : dx;
  dy = dy > vmax ? vmax : dy < -vmax ? -vmax : dy;
  s.VX[i] += ((dx - s.VX[i]) * 40) >> 8;
  s.VY[i] += ((dy - s.VY[i]) * 40) >> 8;
  s.X[i] += s.VX[i];
  s.Y[i] += s.VY[i];
}

function tick(s) {
  s.tick++;
  const ST = s.ST, X = s.X, Y = s.Y, PX = s.PX, WI = s.WI;
  const elb = elbOf(s), vmax = at3(K_VMAX, s.hr), wb = at3(K_WB, s.hr);
  wires(s);
  const yw = (i) => s.YW[WI[i] * W + (PX[i] >> 8)];

  // the flock's path and turn
  s.fa = (s.fa + 30757) & 0xffffff;
  s.fb = (s.fb + 48373) & 0xffffff;
  s.fc = (s.fc + 8668) & 0xffffff;
  s.fr = (s.fr + 13981) & 0xffffff;
  const fcx = (32 << 8) + ((5120 * SN[s.fa >> 12]) >> 14) + ((1536 * SN[s.fc >> 12]) >> 14);
  const fcy = (34 << 8) + ((4096 * SN[s.fb >> 12]) >> 14) + ((1280 * SN[(s.fc >> 12) ^ 1024]) >> 14);
  const rc = SN[((s.fr >> 12) + 1024) & 4095], rs = SN[s.fr >> 12];

  // frights and the hawk
  if (--s.ft <= 0) {
    const fm = at3(F_FLUSH, s.fl);
    s.ft = (fm >> 1) + rndi(s, fm);
    if (rndi(s, 256) < ALL) fright(s, -1, rndi(s, 64 << 8), 0);
    else fright(s, rndi(s, s.n), rndi(s, 64 << 8), 0);
  }
  if (s.hk) {
    s.hx += s.hv;
    s.hp = (s.hp + 20000) & 0xffffff;
    s.hy += (SN[s.hp >> 12] * 3) >> 14;
    const hx = s.hx >> 8;
    if (s.hk === 1 && hx > -6 && hx < 70) {
      s.hk = 2;
      fright(s, -1, s.hx, 120);
      s.quiet = 600 + rndi(s, 600);
    }
    if ((s.hv > 0 && hx > 90) || (s.hv < 0 && hx < -26)) s.hk = 0;
  } else if (--s.ht <= 0) {
    s.ht = 4500 + rndi(s, 9000);
    s.hk = 1;
    const side = rnd(s) & 1;
    s.hx = side ? 92 << 8 : -28 << 8;
    s.hv = side ? -90 : 90;
    s.hy = (10 + rndi(s, 30)) << 8;
  }

  // how full the evening wants the wires, drifting
  if (--s.ot <= 0) {
    s.ot = 300;
    s.occ += rndi(s, 65) - 32;
    s.occ = s.occ < 170 ? 170 : s.occ > 340 ? 340 : s.occ;
  }
  let na = 0;
  for (let i = 0; i < NB; i++) if (ST[i] !== 0 && ST[i] !== 4) na++;
  const cap = Math.trunc((57 << 8) / elb) * s.n;
  const want = (cap * ((at3(F_OCC, s.fl) * s.occ) >> 8)) >> 8;
  if (s.quiet > 0) s.quiet--;
  else if (na < want && rndi(s, 65536) < (want - na) * 300) {
    let g = 1 + rndi(s, at3(K_GROUP, s.hr));
    for (let i = 0; i < NB && g > 0; i++)
      if (ST[i] === 0) {
        arrive(s, i);
        g--;
      }
  }

  for (let i = 0; i < NB; i++) {
    const st = ST[i];
    if (st === 0) continue;
    if (st === 1) {
      X[i] = PX[i];
      const y = yw(i);
      // a perch that suddenly drops or jumps under it, not one that sways: wings out to keep its balance
      const vy = y - Y[i];
      if (ab(vy - s.VY[i]) > 24 && s.PO[i] !== 2) {
        s.PO[i] = 2;
        s.PT[i] = 8 + rndi(s, 10);
      }
      s.VY[i] = vy;
      Y[i] = y;
      if (--s.DW[i] <= 0) {
        lift(s, i, rndi(s, 256) < 128);
        continue;
      }
      if (--s.PT[i] <= 0) {
        s.PO[i] = rndi(s, 5) === 0 ? 1 : 0;
        s.PT[i] = 60 + rndi(s, 300);
        if (rndi(s, 4) === 0) s.F[i] = -s.F[i];
      }
      if (((s.tick + i) & 15) === 0) {
        // too close to the next bird: hop aside, or go
        let best = 1 << 30, bd = 0;
        for (let q = 0; q < NB; q++) {
          if (q === i) continue;
          const sq = ST[q];
          if ((sq === 1 || sq === 5 || sq === 2) && WI[q] === WI[i]) {
            const d = PX[q] - PX[i];
            if (ab(d) < best) {
              best = ab(d);
              bd = d;
            }
          }
        }
        if (best < elb - 128) {
          const to = PX[i] + (bd > 0 ? -(elb - best + 64) : elb - best + 64);
          if (to < 3 << 8 || to > 60 << 8) lift(s, i, true);
          else {
            ST[i] = 5;
            s.HX0[i] = PX[i];
            PX[i] = to;
            s.TM[i] = 0;
          }
          continue;
        }
        // on a steep wire, hop down the slope now and then, the oftener the slacker
        if (s.sl > 0 && ((s.tick + i * 7) & 31) === 0 && rndi(s, 256) < s.sl) {
          const x = PX[i] >> 8;
          const xl = x < 3 ? 0 : x - 3, xr = x > 60 ? 63 : x + 3;
          const sl = s.YW[WI[i] * W + xr] - s.YW[WI[i] * W + xl];
          if (ab(sl) > 300 - s.sl) {
            const to = PX[i] + (sl > 0 ? elb >> 1 : -(elb >> 1));
            let ok = to >= 3 << 8 && to <= 60 << 8;
            for (let q = 0; q < NB && ok; q++) {
              if (q === i) continue;
              const sq = ST[q];
              if ((sq === 1 || sq === 5 || sq === 2) && WI[q] === WI[i] && ab(PX[q] - to) < elb) ok = false;
            }
            if (ok) {
              ST[i] = 5;
              s.HX0[i] = PX[i];
              PX[i] = to;
              s.TM[i] = 0;
              s.F[i] = sl > 0 ? 1 : -1;
            }
          }
        }
      }
    } else if (st === 5) {
      // a hop along the wire, sixteen ticks
      const t = ++s.TM[i];
      X[i] = s.HX0[i] + (((PX[i] - s.HX0[i]) * t) >> 4);
      Y[i] = s.YW[WI[i] * W + (X[i] >> 8)] - t * (16 - t) * 6;
      s.PO[i] = 2;
      if (t >= 16) {
        ST[i] = 1;
        s.PO[i] = 0;
        s.PT[i] = 30 + rndi(s, 120);
      }
    } else if (st === 6) {
      // put up: wings first, then off
      X[i] = PX[i];
      Y[i] = yw(i);
      if (s.TM[i] < 4) s.PO[i] = 2;
      if (--s.TM[i] <= 0) lift(s, i, rndi(s, 256) < at3(K_LEAVE, s.hr) + s.NX[i]);
    } else if (st === 2) {
      const ty = yw(i);
      const dx = PX[i] - X[i], dy = ty - Y[i];
      if (ab(dx) < 512 && ab(dy) < 512) {
        X[i] += dx >> 2;
        Y[i] += dy >> 2;
        s.VX[i] = 0;
        s.VY[i] = 0;
        if (ab(dx) < 48 && ab(dy) < 48) settle(s, i);
      } else {
        steer(s, i, PX[i], ty - 256, vmax);
        if (dx > 64) s.F[i] = 1;
        else if (dx < -64) s.F[i] = -1;
      }
      s.PH[i] = (s.PH[i] + wb + (i & 7) * 40) & 0xffffff;
    } else if (st === 3) {
      const ox = s.OX[i], oy = s.OY[i];
      const tx = fcx + ((ox * rc - oy * rs) >> 14);
      const ty = fcy + (((ox * rs + oy * rc) >> 14) >> 1);
      steer(s, i, tx, ty, vmax);
      s.PH[i] = (s.PH[i] + wb + (i & 7) * 40) & 0xffffff;
      if (--s.TM[i] <= 0) {
        if (spot(s, elb, i)) ST[i] = 2;
        else if (rndi(s, 4) === 0) lift(s, i, true);
        else s.TM[i] = 60 + rndi(s, 120);
      }
    } else if (st === 4) {
      steer(s, i, s.EX[i], s.EY[i], vmax);
      s.PH[i] = (s.PH[i] + wb + (i & 7) * 40) & 0xffffff;
      if (X[i] < -16 << 8 || X[i] > 80 << 8 || Y[i] < -14 << 8) ST[i] = 0;
    }
  }

  // the weather between the hour's two skies, and the sun's glow, drifting
  for (let c = 0; c < NC; c++) {
    s.CX[c] += s.cw * s.CV[c];
    if (s.CX[c] - s.CL[c] > W << 8 || s.CX[c] + s.CL[c] < 0) cloud(s, c, true);
  }
  s.pv = (s.pv + 4441) & 0xffffff;
  s.pw = (s.pw + 1847) & 0xffffff;
  s.sa = (s.sa + 2731) & 0xffffff;
}

export function update(dt, input, params) {
  if (!params.st) params.st = newState();
  const s = params.st;
  const kv = (input && input.knobValues) || [0, 2, 0, 0.06];
  const cl = (v, lo, hi) => {
    const q = Math.floor(v * 256);
    return q < lo ? lo : q > hi ? hi : q;
  };
  s.hr = cl(kv[0], -256, 256);
  let ni = (cl(kv[1], 0, 1024) + 128) >> 8;
  if (ni > 4) ni = 4;
  s.fl = cl(kv[2], -256, 256);
  s.sl = cl(kv[3], -256, 256);
  if (!s.init) {
    s.init = 1;
    s.rs = (rnd32() | 1) >>> 0;
    s.rs = (s.rs ^ (rnd32() & 0xffff0000)) >>> 0;
    if (s.rs === 0) s.rs = 1;
    s.ni = ni;
    s.n = ni + 1;
    for (let w = 0; w < NWM; w++) {
      s.WO[w] = rndi(s, 9) - 4;
      s.WT[w] = rndi(s, 11) - 5;
    }
    s.ft = 900 + rndi(s, 1800);
    s.ht = 3000 + rndi(s, 6000);
    s.pv = rndi(s, 65536) << 8;
    s.pw = rndi(s, 65536) << 8;
    s.sa = rndi(s, 65536) << 8;
    s.cw = rnd(s) & 1 ? 1 : -1;
    for (let c = 0; c < NC; c++) cloud(s, c, false);
    s.fa = rndi(s, 65536) << 8;
    s.fb = rndi(s, 65536) << 8;
    wires(s);
    // the opening: the evening's birds already sitting, and any the wires cannot hold overhead
    const elb = elbOf(s);
    const cap = Math.trunc((57 << 8) / elb) * s.n;
    const want = (cap * at3(F_OCC, s.fl)) >> 8;
    for (let i = 0; i < want && i < NB; i++) {
      s.F[i] = rnd(s) & 1 ? 1 : -1;
      s.PH[i] = rndi(s, 65536);
      if (i < cap) {
        if (!spot(s, elb, i)) continue;
        s.ST[i] = 1;
        s.X[i] = s.PX[i];
        s.Y[i] = s.YW[s.WI[i] * W + (s.PX[i] >> 8)];
        s.LD[i] = 256;
        s.DW[i] = rndi(s, DWMIN + DWR);
        s.PT[i] = rndi(s, 300);
      } else {
        s.ST[i] = 3;
        s.TM[i] = 60 + rndi(s, 240);
        s.OX[i] = rndi(s, 52 << 8) - (26 << 8);
        s.OY[i] = rndi(s, 44 << 8) - (22 << 8);
        s.X[i] = (32 << 8) + s.OX[i];
        s.Y[i] = (34 << 8) + (s.OY[i] >> 1);
      }
    }
    for (let t = 0; t < WARM; t++) tick(s);
  }
  if (ni !== s.ni) {
    // a wire taken away puts its birds up
    const n = ni + 1;
    for (let i = 0; i < NB; i++) {
      const st = s.ST[i];
      if ((st === 2 || st === 6 || st === 1 || st === 5) && s.WI[i] >= n) {
        if (st === 2) {
          s.ST[i] = 3;
          s.TM[i] = 60;
        } else lift(s, i, false);
      }
    }
    for (let w = s.n; w < n; w++) {
      s.A[w] = 0;
      s.VA[w] = 0;
      s.B[w] = 0;
      s.VB[w] = 0;
    }
    s.ni = ni;
    s.n = n;
  }
  let us = Math.round(dt * 1e6);
  us = us < 0 ? 0 : us > 100000 ? 100000 : us;
  s.acc += us;
  while (s.acc >= TICK) {
    s.acc -= TICK;
    tick(s);
  }
}

// ---- the picture ----
const SR = new Int32Array(H), SG = new Int32Array(H), SB = new Int32Array(H), DY2 = new Int32Array(H);
// each row's span of the sky's stops and how far along it, of 256
const SEG = new Int32Array(H), SF = new Int32Array(H);
for (let y = 0; y < H; y++) {
  let seg = 0;
  while (seg < 2 && y > STOP[seg + 1]) seg++;
  SEG[y] = seg;
  SF[y] = Math.trunc(((y - STOP[seg]) * 256) / (STOP[seg + 1] - STOP[seg]));
}

function sprite(FB, k, pose, bx, by, ay, flip) {
  const base = (k * NP + pose) * SH * SW;
  for (let j = 0; j < SH; j++) {
    const y = by - ay + j;
    if (y < 0 || y >= H) continue;
    for (let i = 0; i < SW; i++) {
      const c = SPR[base + j * SW + (flip ? SW - 1 - i : i)];
      if (!c) continue;
      const x = bx - AXP + i;
      if (x < 0 || x >= W) continue;
      const o = (y * W + x) * 3;
      FB[o] -= ((FB[o] - 12) * c) >> 4;
      FB[o + 1] -= ((FB[o + 1] - 10) * c) >> 4;
      FB[o + 2] -= ((FB[o + 2] - 14) * c) >> 4;
    }
  }
}

export function draw(display, params) {
  const s = params.st;
  if (!s || !s.init) return;
  const FB = s.FB;
  // the sky's rows: each hour's two weathers blended, then the hours by the knob
  const wv = 128 + ((80 * SN[s.pv >> 12] + 48 * SN[s.pw >> 12]) >> 14); // 0..256
  const HC = [0, 0, 0];
  const mix = (h, a, b) => {
    const P = SKY[h];
    return P[0][a][b] + (((P[1][a][b] - P[0][a][b]) * wv) >> 8);
  };
  for (let y = 0; y < H; y++) {
    const seg = SEG[y], f = SF[y];
    for (let c = 0; c < 3; c++) {
      for (let h = 0; h < 3; h++) {
        const a = mix(h, seg, c), b = mix(h, seg + 1, c);
        HC[h] = a + (((b - a) * f) >> 8);
      }
      const v = at3(HC, s.hr);
      if (c === 0) SR[y] = v;
      else if (c === 1) SG[y] = v;
      else SB[y] = v;
    }
    const dy = 150 - y;
    DY2[y] = dy * dy;
  }
  const GC = [0, 0, 0, 0];
  for (let c = 0; c < 4; c++) {
    for (let h = 0; h < 3; h++) HC[h] = mix(h, 4, c);
    GC[c] = at3(HC, s.hr);
  }
  const gr = (GC[0] * GC[3]) >> 8, gg = (GC[1] * GC[3]) >> 8, gb = (GC[2] * GC[3]) >> 8;
  const sunx = 32 + ((30 * SN[s.sa >> 12]) >> 14);
  for (let y = 0; y < H; y++) {
    const r0 = SR[y], g0 = SG[y], b0 = SB[y], dy2 = DY2[y];
    let o = y * W * 3;
    for (let x = 0; x < W; x++) {
      const dx = x - sunx;
      let gi = (dx * dx + dy2) >> 4;
      if (gi > 1023) gi = 1023;
      const g = GLT[gi] - 15;
      let r = r0, gg2 = g0, b = b0;
      if (g > 0) {
        r += (gr * g) >> 8;
        gg2 += (gg * g) >> 8;
        b += (gb * g) >> 8;
      }
      FB[o] = r > 255 ? 255 : r;
      FB[o + 1] = gg2 > 255 ? 255 : gg2;
      FB[o + 2] = b > 255 ? 255 : b;
      o += 3;
    }
  }
  // the clouds, coloured like the hour from their tops to their undersides
  const CC = [0, 0, 0, 0, 0, 0];
  for (let c = 0; c < 6; c++) {
    const e = c < 3 ? 0 : 1, ch = c - e * 3;
    for (let h = 0; h < 3; h++) {
      const P = CLOUD[h];
      HC[h] = P[0][e][ch] + (((P[1][e][ch] - P[0][e][ch]) * wv) >> 8);
    }
    CC[c] = at3(HC, s.hr);
  }
  for (let c = 0; c < NC; c++) {
    const cx = s.CX[c], cl = s.CL[c], ct = s.CT[c], cy = s.CY[c], cp = s.CP[c];
    let x0 = (cx - cl) >> 8, x1 = (cx + cl) >> 8;
    if (x0 < 0) x0 = 0;
    if (x1 > W - 1) x1 = W - 1;
    for (let x = x0; x <= x1; x++) {
      const ux = Math.trunc((((x << 8) + 128 - cx) * 256) / cl);
      const e = 256 - ((ux * ux) >> 8);
      if (e <= 0) continue;
      // the top heaps up in lumps, the bottom stays nearly flat
      let lm = 160 + ((SN[(cp + x * 170) & 4095] + (SN[(cp * 3 + x * 430) & 4095] >> 1)) >> 7);
      if (lm < 40) lm = 40;
      const top = cy - ((((ct * e) >> 8) * lm) >> 8);
      const bot = cy + ((ct * e) >> 10);
      const span = bot - top;
      if (span < 64) continue;
      const inv = Math.trunc(16777216 / span);
      let y = top >> 8;
      if (y < 0) y = 0;
      for (; y << 8 < bot && y < H; y++) {
        const yc = (y << 8) + 128;
        let a = yc - top;
        if (bot - yc < a) a = bot - yc;
        a = a < 0 ? 0 : a > 256 ? 256 : a;
        a = (a * 200) >> 8;
        let t = ((yc - top) * inv) >> 16;
        t = t > 256 ? 256 : t;
        const o = (y * W + x) * 3;
        FB[o] += (((CC[0] + (((CC[3] - CC[0]) * t) >> 8)) - FB[o]) * a) >> 8;
        FB[o + 1] += (((CC[1] + (((CC[4] - CC[1]) * t) >> 8)) - FB[o + 1]) * a) >> 8;
        FB[o + 2] += (((CC[2] + (((CC[5] - CC[2]) * t) >> 8)) - FB[o + 2]) * a) >> 8;
      }
    }
  }
  // the wires, a dark band WT_ thick under the line, stretched in each column from halfway to the
  // column before to halfway to the next, so a steep stretch stays joined
  for (let w = 0; w < s.n; w++) {
    const YW = w * W;
    for (let x = 0; x < W; x++) {
      const yq = s.YW[YW + x];
      const yp = x > 0 ? s.YW[YW + x - 1] : yq + yq - s.YW[YW + x + 1];
      const yn = x < W - 1 ? s.YW[YW + x + 1] : yq + yq - s.YW[YW + x - 1];
      const a = (yp + yq) >> 1, b = (yq + yn) >> 1;
      let lo = a < b ? a : b, hi = a < b ? b : a;
      if (yq < lo) lo = yq;
      if (yq > hi) hi = yq;
      hi += WT_;
      let y = lo >> 8;
      if (y < 0) y = 0;
      for (; (y << 8) < hi && y < H; y++) {
        const top = y << 8, bot = top + 256;
        const c = (bot < hi ? bot : hi) - (top > lo ? top : lo);
        const al = (c * 230) >> 8;
        const o = (y * W + x) * 3;
        FB[o] -= ((FB[o] - 16) * al) >> 8;
        FB[o + 1] -= ((FB[o + 1] - 13) * al) >> 8;
        FB[o + 2] -= ((FB[o + 2] - 16) * al) >> 8;
      }
    }
  }
  // the birds
  const k = kindOf(s);
  const glide = at3(K_GLIDE, s.hr);
  for (let i = 0; i < NB; i++) {
    const st = s.ST[i];
    if (st === 0) continue;
    const bx = (s.X[i] + 128) >> 8, by = (s.Y[i] + 128) >> 8;
    if (st === 1 || st === 5 || st === 6) sprite(FB, k, s.PO[i], bx, by, AYP, s.F[i] < 0);
    else if (st === 2 && ab(s.PX[i] - s.X[i]) < 1024 && ab(s.YW[s.WI[i] * W + (s.PX[i] >> 8)] - s.Y[i]) < 1024)
      sprite(FB, k, 2, bx, by, AYP, s.F[i] < 0);
    else {
      const beat = s.PH[i] >> 14;
      const gl = (((beat >> 2) + i) & 3) < glide;
      sprite(FB, k, gl ? 7 : 3 + (beat & 3), bx, by, AYF, false);
    }
  }
  if (s.hk) {
    const hx = s.hx >> 8, hy = s.hy >> 8;
    for (let j = 0; j < HH; j++) {
      const y = hy - HAY + j;
      if (y < 0 || y >= H) continue;
      for (let i = 0; i < HW; i++) {
        const c = HAWK[j * HW + i];
        if (!c) continue;
        const x = hx - HAX + i;
        if (x < 0 || x >= W) continue;
        const o = (y * W + x) * 3;
        FB[o] -= ((FB[o] - 10) * c) >> 4;
        FB[o + 1] -= ((FB[o + 1] - 8) * c) >> 4;
        FB[o + 2] -= ((FB[o + 2] - 10) * c) >> 4;
      }
    }
  }
  for (let y = 0; y < H; y++) {
    let o = y * W * 3;
    for (let x = 0; x < W; x++) {
      display.setPixel(x, y, FB[o], FB[o + 1], FB[o + 2]);
      o += 3;
    }
  }
}
