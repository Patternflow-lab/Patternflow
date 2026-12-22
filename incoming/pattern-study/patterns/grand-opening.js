// ===== Patternflow pattern =====
// Title:   Grand Opening
// Family:  airdancer
// Idea:    Fabric tubes stand on blowers in a parking lot, held up only by the air running through them, and wherever one bends past what its pressure can hold it folds shut, the air above the fold runs out and that part falls, until the pressure building below pushes the fold open and the top springs up again, so each tube keeps flinging itself about.
// Author:  patternflow-lab
// Date:    2026-12-20
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: original, pattern round 630
// Round:   630
// ===============================
// @matrix 64x128
// @knobs Blower=-1..1, Dancers=0..4, Gust=-1..1, Slender=-1..1
//
// Knob 1: Blower. How hard the fans blow. At -1 the tubes cannot hold themselves up: they fold
// over in arches, sink into heaps and struggle halfway up again; in the middle they stand and fling
// themselves about; at 1 they stand taut and tall and only their heads and arms whip.
// Knob 2: Dancers. How many tubes stand on the lot: one at 0, three at 2, five at 4.
// Knob 3: Gust. The wind across the lot. At -1 it blows hard from the right and every tube bows
// left and fights its way back up between gusts; in the middle only stray gusts come; at 1 it blows
// from the left.
// Knob 4: Slender. The shape of the tubes. At -1 they are short and fat and bob; in the middle they
// fling; at 1 they are tall and thin and whip over from high up.
//
// A dancer is a chain of twenty segments with an arm of six sewn on at each side two thirds of the
// way up, moved sixty times a second by Verlet steps. Each segment holds an amount of air. The fan
// pushes air in at the bottom, a little more or less from tick to tick; air passes up through each
// joint that is open and leaks out through the cloth and, more, through the open top and the ends
// of the arms. A joint holds itself straight as hard as the square of the pressure below it, and
// the air lifts the cloth a little less than its weight. When a joint bends further than its
// pressure can hold, it folds shut: no air passes, and it holds itself straight only weakly, until
// it has been pushed nearly straight again. So a fold starves the tube above it, which sags and
// falls, while the air trapped below fills up and pushes the fold open, and the top shoots up.
// Now and then a fan cuts out for two to four seconds and its dancer sinks to a heap on the lot
// and rises again. The wind wanders between calm and gusts, and bends each joint a little the way
// it blows. A tube is drawn segment by segment as a band across its radius, with a round end where
// the next joint bends more than about 25 degrees, shaded as a cylinder lit from the upper left,
// narrower and creased where its air is low; the arms and the head are drawn in a second colour at
// their ends. It is dusk. Thin streaks of cloud hang low over a line of trees, lit from below by a
// sun already down, each row of them drifting at its own pace. Two searchlights behind the trees
// swing toward aims they pick now and then, brighter where they cross a cloud. Each blower's lamp
// lights the asphalt around it, where painted lines run off toward the horizon.

const W = 64, H = 128, N = W * H;
const TICK = 16667; // 60 ticks a second
const PRE = 480; // ticks run before the panel opens: eight seconds
const ND = 5; // most dancers
const NB = 21; // nodes up a body, twenty segments
const NA = 7; // nodes along an arm, six segments
const NN = NB + 2 * NA; // nodes a dancer
const SH = 14; // the body node the arms are sewn to
const GY = 106; // the first row of the lot
const SBY = 100; // the row the searchlights shine up from, behind the trees
const SBX = [18, 46]; // and where across

// where each dancer stands: across, and how far back, 0 near to 255 far; drawn far to near
const SLX = [32, 13, 51, 23, 43];
const SLZ = [40, 150, 110, 225, 250];
const ORD = [4, 3, 1, 2, 0];
// the knobs' anchors at -1, 0 and 1
const BLA = [560, 820, 1024]; // the fan, of 1024
const WNA = [-11, 0, 11]; // the wind at the top of a tube, Q8 LED a tick
const HTA = [62, 92, 116]; // a near tube's height, LEDs
const RAA = [1850, 1300, 880]; // and its radius, Q8
// the cloth: how air moves and how the tube holds
const GRAV = 24; // Q8 LED a tick
const LIFT = 23; // the air's lift at full pressure, Q8 LED a tick
const STF = 50; // how hard a full joint holds straight, of 256 a pass at full pressure
const UNK = 30; // how hard a folded one does, of 256 at full pressure
const FLW = 160; // how much of the difference an open joint passes, of 256
const LKS = 8; // the cloth's leak a tick, of 1024
const LKT = 200; // the open end's
const KCA = 230, KCB = 130; // a joint folds below cosine KCA - KCB x pressure, Q8
const KU = 240; // and opens again above this cosine
const NOI = 40; // the fan's buffeting across the tube, Q8 LED at the top
const SUPN = 120; // and in the air it gives, of 1024
// fabric: the body, then the bands at the head and the cuffs
const COL = [
  230, 28, 24, 255, 196, 0,
  250, 186, 8, 24, 96, 236,
  22, 92, 236, 240, 40, 30,
  36, 196, 64, 250, 230, 40,
  226, 40, 170, 40, 210, 220,
];

const tdiv = (a, b) => Math.trunc(a / b);
const iabs = (v) => (v < 0 ? -v : v);
const at3 = (T, v) => (v < 0 ? T[0] + tdiv((T[1] - T[0]) * (v + 256), 256) : T[1] + tdiv((T[2] - T[1]) * v, 256));
const rnd32 = () => Math.floor(Math.random() * 4294967296);

// the square root of a non-negative integer, rounded down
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

// a fixed xorshift for the scenery, the same on every panel
function xs(h) {
  h ^= h << 13;
  h >>>= 0;
  h ^= h >>> 17;
  h ^= h << 5;
  return h >>> 0;
}

// how far a point across a tube faces the eye, Q8
const NZT = new Int32Array(257);
for (let a = 0; a <= 256; a++) NZT[a] = isqrt(65536 - a * a);

// the sky, the trees and the lot, row by row
const SKY = new Int32Array(H * 3);
for (let y = 0; y < H; y++) {
  let r, g, b;
  if (y < GY) {
    const t = tdiv(y * 256, GY), u = (t * t) >> 8, v = (u * u) >> 8;
    r = 12 + ((u * 40) >> 8) + ((v * 170) >> 8);
    g = 16 + ((u * 40) >> 8) + ((v * 60) >> 8);
    b = 50 + ((t * 50) >> 8) - ((v * 20) >> 8);
  } else {
    const t = y - GY;
    r = 40 - (t >> 1);
    g = 38 - (t >> 1);
    b = 44 - (t >> 1);
  }
  SKY[y * 3] = r;
  SKY[y * 3 + 1] = g;
  SKY[y * 3 + 2] = b;
}

// the clouds at dusk: thin streaks low in the sky, lit from below by a sun already down. A tile 128
// wide whose rows are the sky's rows from CY0 down, each drifting at its own pace, the high ones
// faster; the low byte is how thick, the high how lit
const CW = 128, CR = 64, CY0 = 36;
const CLD = new Uint16Array(CW * CR);
const CSP = new Int32Array(CR); // a row's pace, Q12 LED a tick
for (let r = 0; r < CR; r++) CSP[r] = 22 + tdiv((CR - 1 - r) * 44, CR - 1);
{
  let h = 0x2545f491;
  for (let c = 0; c < 18; c++) {
    h = xs(h);
    const cx = h >>> 25;
    h = xs(h);
    const hb = h >>> 24;
    const cy = 56 - ((((hb * hb) >> 8) * 48) >> 8); // most hang low
    h = xs(h);
    const hl = 8 + (((h >>> 24) * 28) >> 8); // half its length, texels
    h = xs(h);
    const th = 180 + (((h >>> 24) * 300) >> 8); // half its depth, Q8 rows
    for (let dy = -4; dy <= 4; dy++) {
      const y = cy + dy;
      if (y < 0 || y >= CR) continue;
      const e = tdiv(dy * 65536, th);
      const v = 256 - ((e * e) >> 8);
      if (v <= 0) continue;
      const lit = dy < -1 ? 40 : dy > 1 ? 255 : 150 + dy * 60;
      for (let dx = -hl; dx <= hl; dx++) {
        const ax = tdiv(iabs(dx) * 256, hl);
        let val = ax < 140 ? v : (v * tdiv((256 - ax) * 256, 116)) >> 8;
        if (val > 255) val = 255;
        const o = y * CW + ((cx + dx) & (CW - 1));
        if (val > (CLD[o] & 255)) CLD[o] = val | (lit << 8);
      }
    }
  }
}
// the tree line on the horizon, its top row in each column
const TRE = new Int32Array(W);
const LOT = new Int32Array(W).fill(-1); // where a painted line crosses the lot row last drawn
{
  let h = 0x1b873593;
  for (let x = 0; x < W; x++) {
    h = xs(h);
    TRE[x] = 98 + ((h >>> 28) & 3) + (x % 7 === 3 ? -2 : 0);
  }
}

function newState() {
  return {
    X: new Int32Array(ND * NN), // nodes, Q8 LEDs
    Y: new Int32Array(ND * NN),
    PX: new Int32Array(ND * NN), // where they were a tick ago
    PY: new Int32Array(ND * NN),
    P: new Int32Array(ND * NN), // the air in the segment from that node up, of 1024
    KN: new Uint8Array(ND * NN), // whether the joint at that node has folded shut
    BX: new Int32Array(ND), // the fan, Q8
    BY: new Int32Array(ND),
    SC: new Int32Array(ND), // how large, Q8
    LS: new Int32Array(ND), // a segment, Q8
    RA: new Int32Array(ND), // the tube's radius, Q8
    OFF: new Int32Array(ND), // ticks the fan stays off
    NXT: new Int32Array(ND), // ticks to the next time it cuts out
    SB: new Uint8Array(N * 3), // the sky as last drawn
    CA: new Int32Array(CR), // how far each row of clouds has drifted, Q12 LEDs
    ROF: new Int32Array(CR).fill(-1), // and where it was last drawn
    F: new Uint8Array(N * 3),
    rs: 1, tk: 0, acc: 0, nd: 0, init: 0, sbx: -1,
    gw: 0, gt: 0, gn: 0, // the wandering wind, where it is heading, and ticks until it turns
    SA: new Int32Array(2), // each searchlight's lean, Q16 LEDs across a row up
    SV: new Int32Array(2), // how fast it swings
    ST: new Int32Array(2), // where it is swinging to
    SN: new Int32Array(2), // ticks until it picks another aim
    k1: 0, k2: 512, k3: 0, k4: 15,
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

// a dancer's segment and radius from its size and the Slender knob
function sizes(s, i) {
  const sc = s.SC[i];
  const ht = (at3(HTA, s.k4) * sc) >> 8;
  s.LS[i] = tdiv(ht << 8, NB - 1);
  s.RA[i] = (at3(RAA, s.k4) * sc) >> 8;
}

// a dancer stands up straight on its fan in slot i
function spawn(s, i) {
  const z = SLZ[i];
  s.SC[i] = 256 - ((z * 100) >> 8);
  s.BX[i] = SLX[i] << 8;
  s.BY[i] = (123 - ((z * 14) >> 8)) << 8;
  sizes(s, i);
  const b = i * NN, ls = s.LS[i];
  for (let k = 0; k < NB; k++) {
    s.X[b + k] = s.PX[b + k] = s.BX[i];
    s.Y[b + k] = s.PY[b + k] = s.BY[i] - k * ls;
    s.P[b + k] = 900;
    s.KN[b + k] = 0;
  }
  for (let a = 0; a < 2; a++) {
    const o = b + NB + a * NA, sd = a ? 1 : -1;
    for (let k = 0; k < NA; k++) {
      s.X[o + k] = s.PX[o + k] = s.BX[i] + sd * k * ls;
      s.Y[o + k] = s.PY[o + k] = s.BY[i] - SH * ls;
      s.P[o + k] = 900;
      s.KN[o + k] = 0;
    }
  }
  s.OFF[i] = 0;
  s.NXT[i] = 900 + rndi(s, 2400);
}

// the cosine of the bend at node k, Q8
function cosAt(s, o, k, ls2) {
  const ax = s.X[o + k] - s.X[o + k - 1], ay = s.Y[o + k] - s.Y[o + k - 1];
  const bx = s.X[o + k + 1] - s.X[o + k], by = s.Y[o + k + 1] - s.Y[o + k];
  return tdiv(ax * bx + ay * by, ls2);
}

// one tube, body or arm: n nodes from o, its root held in place and pointing (dx0, dy0)
function chain(s, o, n, ls, dx0, dy0, wind) {
  const X = s.X, Y = s.Y, PX = s.PX, PY = s.PY, P = s.P, KN = s.KN;
  const ls2 = (ls * ls) >> 8;
  const bend = (wind * ls) >> 10;
  // the air moves up through every joint that is open, and leaks out of the cloth and the end;
  // a joint bent further than its pressure holds folds shut until it is nearly straight again
  for (let k = 1; k < n - 1; k++) {
    const c = cosAt(s, o, k, ls2), pb = P[o + k - 1];
    if (KN[o + k]) {
      if (c > KU) KN[o + k] = 0;
    } else if (c < KCA - ((pb * KCB) >> 10)) KN[o + k] = 1;
    if (!KN[o + k]) P[o + k] += ((pb - P[o + k]) * FLW) >> 8;
    P[o + k] -= (P[o + k] * (k === n - 2 ? LKT : LKS)) >> 10;
  }
  // gravity less the air's lift, the wind higher up, and the fan's buffeting
  for (let k = 1; k < n; k++) {
    const p = P[o + k - 1];
    const vx = tdiv((X[o + k] - PX[o + k]) * 250, 256), vy = tdiv((Y[o + k] - PY[o + k]) * 250, 256);
    PX[o + k] = X[o + k];
    PY[o + k] = Y[o + k];
    X[o + k] += vx + tdiv(wind * k, n);
    Y[o + k] += vy + GRAV - ((p * LIFT) >> 10);
    const j = rndi(s, 2 * NOI + 1);
    X[o + k] += tdiv((j - NOI) * k, n);
  }
  for (let it = 0; it < 3; it++) {
    // the root points the way it is sewn on
    X[o + 1] += tdiv((X[o] + dx0 - X[o + 1]) * 200, 256);
    Y[o + 1] += tdiv((Y[o] + dy0 - Y[o + 1]) * 200, 256);
    // each joint holds the next segment in line with the one below it, bent a little by the wind
    for (let k = 1; k < n - 1; k++) {
      const p = P[o + k - 1];
      const st = KN[o + k] ? (p * UNK) >> 10 : (((p * p) >> 10) * STF) >> 10;
      const tx = 2 * X[o + k] - X[o + k - 1] + bend, ty = 2 * Y[o + k] - Y[o + k - 1];
      X[o + k + 1] += tdiv((tx - X[o + k + 1]) * st, 256);
      Y[o + k + 1] += tdiv((ty - Y[o + k + 1]) * st, 256);
    }
    // the cloth does not stretch
    for (let k = 0; k < n - 1; k++) {
      // how far it is stretched, without a square root: (d2 - ls2) / (d2 + ls2) of its length
      const dx = X[o + k + 1] - X[o + k], dy = Y[o + k + 1] - Y[o + k];
      const d2 = (dx * dx + dy * dy) >> 8;
      const q = tdiv((d2 - ls2) * 256, d2 + ls2);
      const cx = tdiv(dx * q, 256), cy = tdiv(dy * q, 256);
      if (k === 0) {
        X[o + 1] -= cx;
        Y[o + 1] -= cy;
      } else {
        const hx = tdiv(cx, 2), hy = tdiv(cy, 2);
        X[o + k] += hx;
        Y[o + k] += hy;
        X[o + k + 1] -= cx - hx;
        Y[o + k + 1] -= cy - hy;
      }
    }
  }
}

function tick(s) {
  // the wind wanders between calm and gusts
  if (--s.gn <= 0) {
    s.gt = rndi(s, 41) - 20;
    s.gn = 60 + rndi(s, 200);
  }
  s.gw += tdiv((s.gt - s.gw) * 4, 256);
  // each searchlight swings toward an aim of its own and picks another now and then
  for (let b = 0; b < 2; b++) {
    if (--s.SN[b] <= 0) {
      s.ST[b] = (rndi(s, 221) - 110) << 8;
      s.SN[b] = 120 + rndi(s, 300);
    }
    s.SV[b] += tdiv(s.ST[b] - s.SA[b], 1200) - tdiv(s.SV[b], 20);
    s.SA[b] += s.SV[b];
  }
  const wb = at3(WNA, s.k3);
  const blow = at3(BLA, s.k1);
  for (let i = 0; i < s.nd; i++) {
    const b = i * NN, sc = s.SC[i], ls = s.LS[i];
    // now and then a fan cuts out
    if (s.OFF[i] > 0) s.OFF[i]--;
    else if (--s.NXT[i] <= 0) {
      s.OFF[i] = 120 + rndi(s, 121);
      s.NXT[i] = 1500 + rndi(s, 3000);
    }
    let sup = 0;
    if (s.OFF[i] === 0) sup = blow - SUPN + rndi(s, 2 * SUPN + 1);
    s.P[b] += (sup - s.P[b]) >> 2;
    const wind = ((wb + s.gw) * sc) >> 8;
    chain(s, b, NB, ls, 0, -ls, wind);
    // the arms are sewn on at the shoulder, out to the side and a little up
    const ux = s.X[b + SH] - s.X[b + SH - 1], uy = s.Y[b + SH] - s.Y[b + SH - 1];
    for (let a = 0; a < 2; a++) {
      const o = b + NB + a * NA, sd = a ? 1 : -1;
      s.X[o] = s.PX[o] = s.X[b + SH];
      s.Y[o] = s.PY[o] = s.Y[b + SH];
      s.P[o] = (s.P[b + SH] * 230) >> 8;
      const dx = tdiv(-uy * sd * 230 + ux * 90, 256), dy = tdiv(ux * sd * 230 + uy * 90, 256);
      chain(s, o, NA, ls, dx, dy, (wind * 3) >> 1);
    }
    // nothing goes through the lot, and what lies on it does not slide
    for (let k = 1; k < NN; k++) {
      if (s.Y[b + k] > s.BY[i]) {
        s.Y[b + k] = s.BY[i];
        s.PX[b + k] = s.X[b + k];
      }
    }
  }
  for (let r = 0; r < CR; r++) s.CA[r] = (s.CA[r] + CSP[r]) & 0x7ffff;
  s.tk++;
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
  const k4 = cl(kv[3], -256, 256);
  const nd = 1 + ((s.k2 + 128) >> 8);
  if (!s.init) {
    s.k4 = k4;
    s.rs = (rnd32() | 1) >>> 0;
    s.rs = (s.rs ^ (rnd32() & 0xffff0000)) >>> 0;
    if (s.rs === 0) s.rs = 1;
    for (let i = 0; i < nd; i++) spawn(s, i);
    s.nd = nd;
    s.init = 1;
    for (let t = 0; t < PRE; t++) tick(s);
  }
  if (k4 !== s.k4) {
    s.k4 = k4;
    for (let i = 0; i < s.nd; i++) sizes(s, i);
  }
  if (nd !== s.nd) {
    for (let i = s.nd; i < nd; i++) spawn(s, i);
    s.nd = nd;
  }
  let us = Math.floor(dt * 1000000 + 0.5);
  us = us < 0 ? 0 : us > 100000 ? 100000 : us;
  s.acc += us;
  while (s.acc >= TICK) {
    s.acc -= TICK;
    tick(s);
  }
}

// the blower's lamp lights the asphalt around it, warm and tinted by the cloth above it
function pool(F, cx, cy, rx, fr, fg, fb) {
  const ry = rx >> 2;
  let x0 = (cx - rx) >> 8, x1 = (cx + rx) >> 8, y0 = (cy - ry) >> 8, y1 = (cy + ry) >> 8;
  if (y0 < GY) y0 = GY;
  if (y1 > H - 1) y1 = H - 1;
  if (x0 < 0) x0 = 0;
  if (x1 > W - 1) x1 = W - 1;
  const ir = tdiv(1 << 24, (rx * rx) >> 8);
  const pr = (255 + fr) >> 1, pg = (214 + fg) >> 1, pb = (160 + fb) >> 1;
  for (let y = y0; y <= y1; y++) {
    const qy = ((y << 8) + 128 - cy) * 4, qy2 = (qy * qy) >> 8;
    for (let x = x0; x <= x1; x++) {
      const qx = (x << 8) + 128 - cx;
      const f = 256 - (((((qx * qx) >> 8) + qy2) * ir) >> 16);
      if (f <= 0) continue;
      const v = (f * f) >> 9;
      const q = (y * W + x) * 3;
      const v0 = F[q] + ((pr * v) >> 8), v1 = F[q + 1] + ((pg * v) >> 8), v2 = F[q + 2] + ((pb * v) >> 8);
      F[q] = v0 > 255 ? 255 : v0;
      F[q + 1] = v1 > 255 ? 255 : v1;
      F[q + 2] = v2 > 255 ? 255 : v2;
    }
  }
}

// a tube's segments: their length and their direction, Q8
const TL = new Int32Array(NB), TUX = new Int32Array(NB), TUY = new Int32Array(NB);
const LUT = new Uint8Array(17 * 3); // a segment's colour across it

// one tube, n nodes from o, drawn segment by segment as a band across its radius, with a round end
// where the next joint bends more than about 25 degrees and at the top; the last two segments in
// the second colour when band is set
function tube(s, F, o, n, ra, ci, band) {
  const X = s.X, Y = s.Y, P = s.P;
  for (let k = 0; k < n - 1; k++) {
    const dx = X[o + k + 1] - X[o + k], dy = Y[o + k + 1] - Y[o + k];
    const l = isqrt(dx * dx + dy * dy);
    TL[k] = l;
    TUX[k] = TUY[k] = 0;
    if (l < 16) continue;
    const inv = tdiv(1 << 24, l);
    TUX[k] = (dx * inv) >> 16;
    TUY[k] = (dy * inv) >> 16;
  }
  for (let k = 0; k < n - 1; k++) {
    const l = TL[k];
    if (l < 16) continue;
    const ax = X[o + k], ay = Y[o + k], dx = X[o + k + 1] - ax, dy = Y[o + k + 1] - ay;
    const ux = TUX[k], uy = TUY[k];
    const p = P[o + k] > 1024 ? 1024 : P[o + k] < 0 ? 0 : P[o + k];
    const r = (ra * (150 + ((p * 106) >> 10))) >> 8;
    const il = tdiv(1 << 20, l), ir = tdiv(1 << 24, r);
    const cap = k === n - 2 || (TUX[k + 1] * ux + TUY[k + 1] * uy) >> 8 < 230;
    const le = cap ? l : l + (r >> 2); // a straighter joint is covered by running on a quarter radius
    const pl = (uy * 115 - ux * 90) >> 8; // how much the light falls across the tube, Q8
    const cb = ci * 6 + (band && k >= n - 3 ? 3 : 0);
    const fr = COL[cb], fg = COL[cb + 1], fb = COL[cb + 2];
    const sl = p < 760 ? 760 - p : 0; // how slack, for the creases
    // the box around the band and its round end, from the start of the segment
    const rx = (r * iabs(uy)) >> 8, ry = (r * iabs(ux)) >> 8;
    const ex = (le * ux) >> 8, ey = (le * uy) >> 8;
    let bx0 = (ex < 0 ? ex : 0) - rx, bx1 = (ex > 0 ? ex : 0) + rx;
    let by0 = (ey < 0 ? ey : 0) - ry, by1 = (ey > 0 ? ey : 0) + ry;
    if (cap) {
      if (dx - r < bx0) bx0 = dx - r;
      if (dx + r > bx1) bx1 = dx + r;
      if (dy - r < by0) by0 = dy - r;
      if (dy + r > by1) by1 = dy + r;
    }
    let x0 = (ax + bx0) >> 8, x1 = (ax + bx1) >> 8, y0 = (ay + by0) >> 8, y1 = (ay + by1) >> 8;
    if (x0 < 0) x0 = 0;
    if (x1 > W - 1) x1 = W - 1;
    if (y0 < 0) y0 = 0;
    if (y1 > H - 1) y1 = H - 1;
    const r2 = (r * r) >> 8;
    // the colour across the tube in seventeen steps from edge to edge; a slack tube is flatter
    for (let j = 0; j <= 16; j++) {
      const a = (j << 5) - 256;
      let ndl = ((a * pl) >> 8) + ((NZT[iabs(a)] * 210) >> 8);
      if (ndl < 0) ndl = 0;
      const lum = 140 + (((60 + ((ndl * 200) >> 8) - 140) * p) >> 10);
      const sh = ndl > 200 ? (ndl - 200) * 3 : 0;
      const v0 = ((fr * lum) >> 8) + sh, v1 = ((fg * lum) >> 8) + sh, v2 = ((fb * lum) >> 8) + sh;
      LUT[j * 3] = v0 > 255 ? 255 : v0;
      LUT[j * 3 + 1] = v1 > 255 ? 255 : v1;
      LUT[j * 3 + 2] = v2 > 255 ? 255 : v2;
    }
    for (let y = y0; y <= y1; y++) {
      const qy = (y << 8) + 128 - ay, qx0 = (x0 << 8) + 128 - ax;
      let t = (qx0 * ux + qy * uy) >> 8; // along, Q8 LEDs
      let c = (qy * ux - qx0 * uy) >> 8; // across
      for (let x = x0; x <= x1; x++, t += ux, c -= uy) {
        if (t < 0 || t > le) continue;
        let d2;
        if (t > l) {
          const qx = (x << 8) + 128 - ax - dx, qe = qy - dy;
          d2 = (qx * qx + qe * qe) >> 8;
        } else d2 = (c * c) >> 8;
        if (d2 >= r2) continue;
        let j = (((c * ir) >> 16) + 272) >> 5;
        if (j > 16) j = 16;
        if (j < 0) j = 0;
        const q = (y * W + x) * 3, o = j * 3;
        if (sl > 0) {
          // a slack tube is creased across
          const cre = iabs((((k << 8) + ((t * il) >> 12)) & 127) - 64);
          const m = 1024 - ((sl * (64 - cre)) >> 7);
          F[q] = (LUT[o] * m) >> 10;
          F[q + 1] = (LUT[o + 1] * m) >> 10;
          F[q + 2] = (LUT[o + 2] * m) >> 10;
        } else {
          F[q] = LUT[o];
          F[q + 1] = LUT[o + 1];
          F[q + 2] = LUT[o + 2];
        }
      }
    }
  }
}

// a row of the sky with its clouds, the trees and the lot, the clouds drifted off across
function skyRow(F, y, off) {
  // the lot's painted lines run toward a point above the horizon; LOT marks this row's
  if (y >= GY) for (let i = 0; i < 6; i++) {
    const x = 32 + tdiv((i * 20 - 56) * (y - 70), 57);
    if (x >= 0 && x < W) LOT[x] = y;
  }
  const r = SKY[y * 3], g = SKY[y * 3 + 1], b = SKY[y * 3 + 2];
  const cr = y - CY0, cl = cr >= 0 && cr < CR;
  // the streaks' undersides are warmer the lower they hang
  const k = cl ? cr : 0;
  const lr = 190 + ((k * 50) >> 6), lg = 80 + ((k * 60) >> 6), lv = 150 - ((k * 70) >> 6);
  for (let x = 0; x < W; x++) {
    const q = (y * W + x) * 3;
    if (y < GY && y >= TRE[x]) {
      F[q] = 8;
      F[q + 1] = 10;
      F[q + 2] = 12;
    } else if (!cl) {
      const st = y >= GY && LOT[x] === y;
      F[q] = st ? 64 : r;
      F[q + 1] = st ? 64 : g;
      F[q + 2] = st ? 70 : b;
    } else {
      const t = CLD[cr * CW + ((x + off) & (CW - 1))], c = t & 255, l = t >> 8;
      const wr = 50 + (((lr - 50) * l) >> 8), wg = 40 + (((lg - 40) * l) >> 8), wb = 80 + (((lv - 80) * l) >> 8);
      F[q] = r + (((wr - r) * c) >> 8);
      F[q + 1] = g + (((wg - g) * c) >> 8);
      F[q + 2] = b + (((wb - b) * c) >> 8);
    }
  }
}

// a searchlight from behind the trees at bx, leaning sa, added to F; brighter where it meets a cloud
function beam(s, F, bx, sa) {
  const sl = sa >> 8;
  for (let y = SBY - 1; y >= 0; y--) {
    const h = SBY - y;
    const cx = (bx << 8) + h * sl, hw = 130 + h * 13; // its middle and half its width, Q8
    const lv = 120 - ((h * 70) >> 7); // how bright down its middle
    let x0 = (cx - hw) >> 8, x1 = (cx + hw) >> 8;
    if (x0 < 0) x0 = 0;
    if (x1 > W - 1) x1 = W - 1;
    if (x0 > x1) continue;
    const ih = tdiv(1 << 16, hw);
    const cr = y - CY0, cl = cr >= 0 && cr < CR, off = cl ? s.ROF[cr] : 0;
    for (let x = x0; x <= x1; x++) {
      if (y >= TRE[x]) continue;
      const e = (((x << 8) + 128 - cx) * ih) >> 8;
      const f = 256 - ((e * e) >> 8);
      if (f <= 0) continue;
      let v = (lv * f) >> 8;
      if (cl) v = (v * (256 + 2 * (CLD[cr * CW + ((x + off) & (CW - 1))] & 255))) >> 8;
      const q = (y * W + x) * 3;
      const v0 = F[q] + v, v1 = F[q + 1] + ((v * 240) >> 8), v2 = F[q + 2] + ((v * 200) >> 8);
      F[q] = v0 > 255 ? 255 : v0;
      F[q + 1] = v1 > 255 ? 255 : v1;
      F[q + 2] = v2 > 255 ? 255 : v2;
    }
  }
}

export function draw(display, params) {
  const s = params.st;
  const F = s.F;
  // the sky, the trees and the lot, each row of clouds drawn again only when it has drifted
  if (s.sbx < 0) {
    s.sbx = 0;
    for (let y = 0; y < H; y++) if (y < CY0 || y >= CY0 + CR) skyRow(s.SB, y, 0);
  }
  for (let r = 0; r < CR; r++) {
    const off = s.CA[r] >> 12;
    if (off !== s.ROF[r]) {
      s.ROF[r] = off;
      skyRow(s.SB, CY0 + r, off);
    }
  }
  F.set(s.SB);
  for (let b = 0; b < 2; b++) beam(s, F, SBX[b], s.SA[b]);
  // the lamps in the blowers light the lot
  for (let i = 0; i < s.nd; i++) pool(F, s.BX[i], s.BY[i], s.RA[i] * 4, COL[i * 6], COL[i * 6 + 1], COL[i * 6 + 2]);
  // the dancers, far ones first, each on its fan, arms behind the body
  for (let j = 0; j < ND; j++) {
    const i = ORD[j];
    if (i >= s.nd) continue;
    const b = i * NN, ra = s.RA[i];
    const bw = (ra * 3) >> 9, bh = (ra * 2) >> 8;
    const bx = s.BX[i] >> 8, by = s.BY[i] >> 8;
    for (let y = by - bh; y <= by + 1; y++)
      for (let x = bx - bw; x <= bx + bw; x++) {
        if (x < 0 || x >= W || y < 0 || y >= H) continue;
        const q = (y * W + x) * 3, v = y === by - bh ? 58 : 22;
        F[q] = v;
        F[q + 1] = v;
        F[q + 2] = v + 6;
      }
    tube(s, F, b + NB, NA, (ra * 180) >> 8, i, 1);
    tube(s, F, b + NB + NA, NA, (ra * 180) >> 8, i, 1);
    tube(s, F, b, NB, ra, i, 1);
  }
  for (let p = 0; p < N; p++) {
    const o = p * 3;
    display.setPixel(p & 63, p >> 6, F[o], F[o + 1], F[o + 2]);
  }
}
