// ===== Patternflow pattern =====
// Title:   Ball Race
// Family:  bearing
// Idea:    A radial ball bearing seen straight down its axis, its dark steel outer ring holding still while the inner ring turns, and between them a brass cage carrying a ring of chrome balls round at about half the inner ring's speed, each ball rolling on its own axis so the scratches and bands on it wheel across a mirror that holds a softbox, a warm lamp and a dark floor, with one to three bearings stacked down the panel.
// Author:  patternflow-lab
// Date:    2026-12-04
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: the radial ball bearing seen down its axis, the cage turning at half the inner ring's speed (standard bearing kinematics); the sphere shading, the eccentric clearance and the drawing original, pattern round 343
// Round:   343
// ===============================
// @matrix 64x128
// @knobs Balls=6..16, Rows=1..3, Skid=0..1, Squeeze=0..1
//
// Knob 1: Balls. How many chrome balls ride in each race, 6 at the opening up to 16. Each is as big as the race lets it be for that count: 6 are big and far apart (14 LED across at 2 Rows), 16 are a full complement 7 LED across that nearly touch, and the rivets, the gaps and the pace of the spin change with them (the balls spin about 3 times a lap of the cage at 6 and 7 times at 16).
// Knob 2: Rows. How many bearings stand on the panel: 1 is one giant bearing, 120 LED across, cut off by the sides of the panel so only two or three balls are in view; 2, the opening, are two whole ones one above the other; 3 are three small ones 41 LED across. Neighbouring bearings turn against each other, each at a pace of its own.
// Knob 3: Skid. How far the cage slips. At 0, the opening, the balls are evenly spaced and roll without slip, each on a steady axis. Turned up, the cage lags and surges, the balls bunch up on one side of the race and open out on the other (nearly touching at the tight end), and every ball's axis wobbles and its spin speeds up, slows and at the top turns back, so it tumbles instead of rolling.
// Knob 4: Squeeze. How far the inner ring runs off centre. At 0.06, the opening, it is nearly true. Turned up the inner ring shrinks by the same amount and its centre goes up to 0.8 of a ball radius to one side, so it touches the balls on one side of the race while a crescent of clearance opens on the other, the cage's ring of balls follows it half way, and the touching side travels round the race once every 19 to 29 seconds.
//
// The picture. A housing plate of near-black graphite carries each bearing in a bore. The outer ring is dark blue steel with a bright chamfer on each edge, the inner ring is lighter, dished, with a groove, a ring of pits (8, 12 or 24 by size) and one amber notch that turn with it, and a dark bore. The balls are chrome in a studio: a big softbox up on the left, a warm lamp low on the right, a pale sky over a brown floor with the horizon curving over the ball, and a pale rim of steel all round, read from a table of the ball's surface normals. Each ball carries an equator band, two thin amber latitude lines, two scuffs and a dark stamp that roll with it, and throws a contact shadow down and to the right. A brass band runs through the ball centres with a rivet between each pair.
//
// The motion. The inner ring turns once in 8.3, 9.7 or 7.1 s, the cage at inner radius over twice the pitch radius of that (a lap in 20 to 40 s), and a ball spins as it would rolling on the fixed outer ring, turned about an axis that leans 30 to 50 degrees off the bearing's own, as in an angular contact bearing: a ball spinning exactly about the line of sight would only turn its marks in place. Everything is a clock counting microseconds in 32 bits, the rates share no factors, and nothing is stored but the clocks, so no scene comes back and nothing can run away.
//
// The device twin, ball-race.h, draws the same frames: the clocks are 32-bit integers, the geometry is integers in eighths of an LED, the ball's surface and its mirror are tables read by cell, the one rotation per ball per frame is a 3 by 3 matrix in Q14 built from a sine table, and no random number is drawn.

const W = 64;
const H = 128;

// ---------------------------------------------------------------- tables
// sine in Q14, 4096 steps a turn
const SIN = new Int16Array(4096);
for (let i = 0; i < 4096; i++) SIN[i] = Math.round(Math.sin((i * 2 * Math.PI) / 4096) * 16384);
const COS = (i) => SIN[(i + 1024) & 4095];

const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const sstep = (a, b, x) => {
  const t = clamp((x - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};

// colour ramps, position 0..255 to RGB, linear between the control points
function ramp(pts) {
  const out = new Uint8Array(768);
  for (let i = 0; i < 256; i++) {
    let k = 0;
    while (k < pts.length - 2 && i > pts[k + 1][0]) k++;
    const a = pts[k], b = pts[k + 1];
    const t = clamp((i - a[0]) / (b[0] - a[0]), 0, 1);
    for (let c = 0; c < 3; c++) out[i * 3 + c] = Math.round(a[c + 1] + (b[c + 1] - a[c + 1]) * t);
  }
  return out;
}
const STEEL = ramp([[0, 3, 4, 7], [40, 14, 20, 30], [90, 42, 58, 80], [150, 96, 120, 146], [210, 176, 198, 218], [255, 240, 246, 252]]);
const BRASS = ramp([[0, 6, 3, 1], [60, 70, 38, 8], [130, 160, 100, 24], [200, 236, 176, 66], [255, 255, 238, 172]]);

// the ball: for each of 32 by 32 cells over its disc, the surface normal (Q14) and what a mirror there shows
const NRM = new Int16Array(32 * 32 * 3);
const ENV = new Uint8Array(32 * 32 * 3);
{
  const mix = (a, b, t) => a + (b - a) * t;
  for (let j = 0; j < 32; j++)
    for (let i = 0; i < 32; i++) {
      let u = (i + 0.5) / 16 - 1;
      let v = (j + 0.5) / 16 - 1;
      const q = Math.sqrt(u * u + v * v);
      if (q > 0.996) {
        u *= 0.996 / q;
        v *= 0.996 / q;
      }
      const nz = Math.sqrt(Math.max(0, 1 - u * u - v * v));
      const o = (j * 32 + i) * 3;
      NRM[o] = Math.round(u * 16384);
      NRM[o + 1] = Math.round(v * 16384);
      NRM[o + 2] = Math.round(nz * 16384);
      // the line of sight (0, 0, 1) reflected in this normal; the room's up is tipped 24 degrees towards the viewer
      const rx = 2 * nz * u, ry = 2 * nz * v, rz = 2 * nz * nz - 1;
      const up = -ry * 0.9135 + rz * 0.4067;
      const rz2 = rz * 0.9135 + ry * 0.4067;
      const yaw = Math.atan2(rx, rz2) * (180 / Math.PI);
      const pitch = Math.asin(clamp(up, -1, 1)) * (180 / Math.PI);
      // a pale sky over a brown floor, dimmer behind the ball
      const front = 0.55 + 0.45 * sstep(-0.1, 0.28, rz2);
      let R, G, B;
      if (up > 0) {
        const t = Math.sqrt(up);
        R = mix(190, 70, t); G = mix(208, 88, t); B = mix(230, 120, t);
      } else {
        const s = sstep(0, 1, -up);
        R = mix(128, 34, s); G = mix(112, 30, s); B = mix(100, 32, s);
      }
      R *= front; G *= front; B *= front;
      // the softbox up on the left, a rectangle in yaw and pitch with soft edges
      const box = sstep(-100, -92, yaw) * (1 - sstep(-26, -18, yaw)) * sstep(12, 20, pitch) * (1 - sstep(60, 68, pitch));
      R = mix(R, 255, box); G = mix(G, 252, box); B = mix(B, 244, box);
      // the lamp low on the right, a warm core in a warm glow
      const dyaw = yaw - 62, dpit = pitch - 6;
      const dd = Math.sqrt(dyaw * dyaw + dpit * dpit);
      const core = 1 - sstep(5, 11, dd);
      const glow = (1 - sstep(8, 46, dd)) * 0.55;
      R = mix(R, 255, glow); G = mix(G, 150, glow); B = mix(B, 42, glow);
      R = mix(R, 255, core); G = mix(G, 236, core); B = mix(B, 176, core);
      // a pale rim all round, lighter up and to the left: the steel rings in the mirror
      const rim = (1 - nz) * (1 - nz) * (1 - nz) * 0.85;
      const lit = q > 0.01 ? 0.5 + (0.5 * (-0.57 * u - 0.82 * v)) / q : 0.5;
      R = mix(R, mix(44, 160, lit), rim); G = mix(G, mix(56, 180, lit), rim); B = mix(B, mix(78, 206, lit), rim);
      ENV[o] = clamp(Math.round(R), 0, 255);
      ENV[o + 1] = clamp(Math.round(G), 0, 255);
      ENV[o + 2] = clamp(Math.round(B), 0, 255);
    }
}

// by the number of balls: how big a ball is as a share of the outer ring's inner radius (Q14), and how far the
// balls can bunch (a turn is 65536): AMP16 is the swing of a slow wave round the race that closes a neighbouring pair to 0.85 of its gap
const RBF = new Int32Array(17);
const AMP16 = new Int32Array(17);
const GAP16 = new Int32Array(17);
for (let n = 6; n <= 16; n++) {
  const s = Math.sin(Math.PI / n);
  const f = Math.min(0.3, (0.8 * s) / (1 + s));
  RBF[n] = Math.round(f * 16384);
  const gap = 1 / n - Math.asin(f / (1 - f)) / Math.PI;
  GAP16[n] = Math.round(gap * 65536);
  AMP16[n] = Math.round((0.7 * gap * 65536) / (2 * s));
}

// a ball's shadow, 64 by 64 cells over a box 2.2 radii each way from its centre: thrown down and to the right, darkest at the ball's edge
const AOS = new Uint8Array(64 * 64);
for (let j = 0; j < 64; j++)
  for (let i = 0; i < 64; i++) {
    const x = ((i + 0.5) / 32 - 1) * 2.2, y = ((j + 0.5) / 32 - 1) * 2.2;
    const d = Math.sqrt(x * x + y * y);
    const t = clamp((Math.sqrt((x - 0.1875) * (x - 0.1875) + (y - 0.3125) * (y - 0.3125)) - 1) / 0.8, 0, 1);
    AOS[j * 64 + i] = d < 0.85 ? 0 : Math.round(228 * (1 - t) * (1 - t));
  }
const AOL = new Uint8Array(64).fill(63); // where each row of the shadow starts and stops, and which rows it spans
const AOR = new Uint8Array(64);
let AOJ0 = 63, AOJ1 = 0;
for (let j = 0; j < 64; j++) {
  for (let i = 0; i < 64; i++)
    if (AOS[j * 64 + i]) {
      if (i < AOL[j]) AOL[j] = i;
      AOR[j] = i;
      if (j < AOJ0) AOJ0 = j;
      AOJ1 = j;
    }
}
const CHP = new Uint8Array(16); // a chamfer's glint by distance from the edge, in eighths of an LED
for (let i = 0; i < 12; i++) CHP[i] = Math.round(130 * (1 - i / 12) * (1 - i / 12));
const BRA = new Uint8Array(64); // across the brass band: how bright, and how its surface leans
const BRL = new Int16Array(64);
for (let i = 0; i < 64; i++) {
  const t = (i - 31.5) / 31.5;
  BRA[i] = Math.round(56 + 80 * Math.sqrt(Math.max(0, 1 - t * t)));
  BRL[i] = Math.round(70 * t);
}
const GX = new Int16Array(64); // the light on the housing and the faces, stronger up and to the left
const GY = new Int16Array(128);
for (let x = 0; x < 64; x++) GX[x] = 10 - ((x * 20) >> 6);
for (let y = 0; y < 128; y++) GY[y] = 12 - ((y * 24) >> 7);
const DXS = new Int32Array(64); // each column's squared offset from the centre line, in 1/64 LED squared
for (let x = 0; x < 64; x++) DXS[x] = (8 * x + 4 - 256) * (8 * x + 4 - 256);

const LX = -9339, LY = -13435; // towards the lamp, Q14
const RING_K = [517, -443, 605]; // the inner ring, per microsecond with 2^32 a turn: 8.3, -9.7 and 7.1 s a turn
const WHIRL_K = [187, -148, 226]; // the lean of the eccentric ring: 23, -29 and 19 s a turn
const AUX_K = [222, -328, 1161, 367, 810, 240]; // bunching, its second mode, jitter, cage slip, spin wobble, axis wobble

// ---------------------------------------------------------------- state
function newState() {
  return {
    n: 0, rows: 0, skid16: 0, sq16: 0,
    pR: new Uint32Array([0x2545f491, 0x7a3b9c15, 0x1d872b41]),
    pC: new Uint32Array([0x13579bdf, 0x6c8e2f10, 0x3a4b5c6d]),
    pS: new Uint32Array([0x0badf00d, 0x5eed1234, 0x2f1e3d4c]),
    pW: new Uint32Array([0x40000000, 0xb0000000, 0x78000000]),
    aux: new Uint32Array([0x31415926, 0x27182818, 0x16180339, 0x14142135, 0x17320508, 0x22360679]),
    cy8: new Int32Array(3),
    roo8: 0, roi8: 0, rb8: 0, rc8: 0, ri8: 0, kcr: 0, rq8: 0,
    rowk: new Uint8Array(128), dys: new Int32Array(128),
    bx: new Int32Array(48), by: new Int32Array(48), mat: new Int32Array(48 * 9),
    ecx: new Int32Array(3), ecy: new Int32Array(3), ccx: new Int32Array(3), ccy: new Int32Array(3),
    fb: new Uint8Array(W * H * 3),
  };
}

// a count of balls and of bearings: the sizes (eighths of an LED), the centres, and which bearing each row of LEDs is in
function geom(st, n, rows) {
  st.n = n;
  st.rows = rows;
  const cy8 = rows === 1 ? [512] : rows === 2 ? [256, 768] : [171, 512, 853];
  for (let k = 0; k < rows; k++) st.cy8[k] = cy8[k];
  st.roo8 = rows === 3 ? 164 : rows === 2 ? 240 : 480;
  st.roi8 = st.roo8 - (rows === 3 ? 16 : rows === 2 ? 24 : 28);
  st.rb8 = (st.roi8 * RBF[n]) >> 14;
  st.rc8 = st.roi8 - st.rb8;
  st.ri8 = st.roi8 - 2 * st.rb8;
  // the cage turns at inner radius over twice the pitch radius of the inner ring; a ball spins pitch over its radius times the cage
  st.kcr = Math.floor((st.ri8 * 65536) / (2 * st.rc8));
  st.rq8 = Math.floor((st.rc8 * 256) / st.rb8);
  for (let y = 0; y < H; y++) {
    const yc = 8 * y + 4;
    let k = 0;
    for (let j = 1; j < rows; j++) if (Math.abs(yc - st.cy8[j]) < Math.abs(yc - st.cy8[k])) k = j;
    st.rowk[y] = k;
    st.dys[y] = (yc - st.cy8[k]) * (yc - st.cy8[k]);
  }
}

export function setup(params) {
  params.st = newState();
}

export function update(dt, input, params) {
  if (!params.st) params.st = newState();
  const st = params.st;
  const kv = (input && input.knobValues) || [6, 2, 0, 0.06];
  let n = Math.floor(kv[0] + 0.5);
  n = n < 6 ? 6 : n > 16 ? 16 : n;
  let rows = Math.floor(kv[1] + 0.5);
  rows = rows < 1 ? 1 : rows > 3 ? 3 : rows;
  const skid = kv[2] < 0 ? 0 : kv[2] > 1 ? 1 : kv[2];
  const sq = kv[3] < 0 ? 0 : kv[3] > 1 ? 1 : kv[3];
  st.skid16 = Math.floor(skid * 65536);
  st.sq16 = Math.floor(sq * 65536);
  if (n !== st.n || rows !== st.rows) geom(st, n, rows);

  const us = Math.round(dt * 1e6);
  const aux = st.aux;
  for (let i = 0; i < 6; i++) aux[i] = (aux[i] + Math.imul(us, AUX_K[i])) >>> 0;
  // the cage slips, to between 0.47 and 0.87 of its true rate at full Skid, and the spin is thrown about
  const f16 = 65536 - ((st.skid16 * ((22000 + ((13000 * SIN[aux[3] >>> 20]) >> 14)) >> 1)) >> 15);
  const g16 = 65536 + ((st.skid16 * ((26000 * SIN[aux[4] >>> 20]) >> 14)) >> 15);
  for (let k = 0; k < rows; k++) {
    st.pR[k] = (st.pR[k] + Math.imul(us, RING_K[k])) >>> 0;
    st.pW[k] = (st.pW[k] + Math.imul(us, WHIRL_K[k])) >>> 0;
    const kc = (((RING_K[k] * st.kcr) >> 16) * f16) >> 16;
    st.pC[k] = (st.pC[k] + Math.imul(us, kc)) >>> 0;
    const ks = -((((kc * st.rq8) >> 8) * g16) >> 16);
    st.pS[k] = (st.pS[k] + Math.imul(us, ks)) >>> 0;
  }
}

// ---------------------------------------------------------------- draw
const clampi = (v, a, b) => (v < a ? a : v > b ? b : v);

export function draw(display, params) {
  if (!params.st || !params.st.n) update(0, null, params);
  const st = params.st;
  const fb = st.fb;
  const n = st.n, rows = st.rows;
  const skid16 = st.skid16, aux = st.aux, mat = st.mat;
  const roo8 = st.roo8, roi8 = st.roi8, rb8 = st.rb8, rc8 = st.rc8;
  const e8 = (((st.rb8 * 13) >> 4) * st.sq16) >> 16; // how far the inner ring is off centre
  const ri8 = st.ri8 - e8; // and how much smaller it has grown
  const bore8 = Math.max(10, (ri8 * 6) >> 4);
  const rcc8 = rc8 - (e8 >> 1); // the balls' circle runs half way off centre
  const tc8 = Math.max(4, (rb8 * 5) >> 5);
  const AMP = (AMP16[n] * (65536 - ((st.sq16 * 23) >> 6))) >> 16;
  const GAP3 = (GAP16[n] * 3) >> 6;

  // ----- the inner rings' centres, the balls, and each ball's turn
  for (let k = 0; k < rows; k++) {
    const psi = st.pW[k] >>> 20;
    st.ecx[k] = 256 + ((e8 * COS(psi)) >> 14);
    st.ecy[k] = st.cy8[k] + ((e8 * SIN[psi]) >> 14);
    st.ccx[k] = 256 + (((e8 >> 1) * COS(psi)) >> 14);
    st.ccy[k] = st.cy8[k] + (((e8 >> 1) * SIN[psi]) >> 14);
    const cage = st.pC[k] >>> 16;
    const spin = st.pS[k] >>> 20;
    for (let i = 0; i < n; i++) {
      const o = k * 16 + i;
      const nom = ((i * 65536) / n) | 0;
      // bunching: two slow waves round the race and a jitter of each ball's own
      const c = (SIN[((nom - (aux[0] >>> 16) - k * 11000) & 0xffff) >> 4] * 9830 + SIN[((2 * nom - (aux[1] >>> 16) - k * 7000) & 0xffff) >> 4] * 4915) >> 14;
      const h = Math.imul(i + 1 + 17 * k, 0x9e3779b1) >>> 0;
      let del = ((c * AMP) >> 14) + ((SIN[((aux[2] >>> 20) + (h >>> 20)) & 4095] * GAP3) >> 14);
      del = (del * skid16) >> 16;
      const ix = ((cage + nom + k * 20000 + del) & 0xffff) >> 4;
      st.bx[o] = st.ccx[k] + ((rcc8 * COS(ix)) >> 14);
      st.by[o] = st.ccy[k] + ((rcc8 * SIN[ix]) >> 14);
      // the ball's axis leans off the bearing's own, and the ball turns about it
      const al = (330 + ((h >>> 12) & 255) + ((((SIN[((aux[5] >>> 20) + (h >>> 3)) & 4095] * skid16) >> 16) * 250) >> 14)) & 4095;
      const ga = (ix + ((((SIN[((aux[4] >>> 20) + (h >>> 7)) & 4095] * skid16) >> 16) * 1500) >> 14)) & 4095;
      const sa = SIN[al];
      const ax = (sa * COS(ga)) >> 14, ay = (sa * SIN[ga]) >> 14, az = COS(al);
      const ph = (spin + (h & 0xfff)) & 4095;
      const cc = COS(ph), ss = SIN[ph], tt = 16384 - cc;
      const axy = (ax * ay) >> 14, axz = (ax * az) >> 14, ayz = (ay * az) >> 14;
      const m = o * 9;
      mat[m] = ((tt * ((ax * ax) >> 14)) >> 14) + cc;
      mat[m + 1] = ((tt * axy) >> 14) - ((ss * az) >> 14);
      mat[m + 2] = ((tt * axz) >> 14) + ((ss * ay) >> 14);
      mat[m + 3] = ((tt * axy) >> 14) + ((ss * az) >> 14);
      mat[m + 4] = ((tt * ((ay * ay) >> 14)) >> 14) + cc;
      mat[m + 5] = ((tt * ayz) >> 14) - ((ss * ax) >> 14);
      mat[m + 6] = ((tt * axz) >> 14) - ((ss * ay) >> 14);
      mat[m + 7] = ((tt * ayz) >> 14) + ((ss * ax) >> 14);
      mat[m + 8] = ((tt * ((az * az) >> 14)) >> 14) + cc;
    }
  }

  // ----- the housing, the rings and the race, a LED at a time
  const ROO2 = roo8 * roo8, ROI2 = roi8 * roi8;
  const OUT2 = (roo8 + 4) * (roo8 + 4), RLO2 = (roi8 - 4) * (roi8 - 4), RHI2 = (roi8 + 4) * (roi8 + 4);
  const invOO = Math.floor(65536 / (2 * roo8)), invOI = Math.floor(65536 / (2 * roi8));
  const invMid = Math.floor(1048576 / ((roo8 + roi8) >> 1));
  const RIN2 = ri8 * ri8, RB2 = bore8 * bore8, HUB2 = (ri8 + 4) * (ri8 + 4);
  const invRN = Math.floor(65536 / (2 * ri8)), invRB = Math.floor(65536 / (2 * bore8));
  const invRI8 = Math.floor(1048576 / ri8), invRBo = Math.floor(1048576 / bore8);
  const RCC2 = rcc8 * rcc8, invRC = Math.floor(65536 / (2 * rcc8)), invRCl = Math.floor(1048576 / rcc8);
  const BLO2 = (rcc8 - tc8 - 4) * (rcc8 - tc8 - 4), BHI2 = (rcc8 + tc8 + 4) * (rcc8 + tc8 + 4);
  const tcK = Math.floor((63 * 65536) / (2 * tc8));

  for (let y = 0; y < H; y++) {
    const k = st.rowk[y];
    const dy2 = st.dys[y];
    const py = 8 * y + 4;
    const dy = py - st.cy8[k];
    const ecx = st.ecx[k];
    const dyi = py - st.ecy[k], dyi2 = dyi * dyi;
    const dyc = py - st.ccy[k], dyc2 = dyc * dyc;
    let o = y * W * 3;
    for (let x = 0; x < W; x++) {
      const lg = GX[x] + GY[y];
      const R2 = DXS[x] + dy2;
      let r, g, b;
      if (R2 >= OUT2) {
        const v = clampi(16 + lg, 0, 255) * 3;
        r = STEEL[v]; g = STEEL[v + 1]; b = STEEL[v + 2];
      } else {
        const px = 8 * x + 4;
        const dx = px - 256;
        let rr = 0, gg = 0, bb = 0;
        let dO = 8, dI = -8;
        if (R2 >= RLO2) {
          // the outer ring, with a glint on each edge by which way the edge faces
          dO = ((ROO2 - R2) * invOO) >> 16;
          dI = ((R2 - ROI2) * invOI) >> 16;
          if (dI > -4) {
            const lr = ((((dx * LX + dy * LY) >> 6) * invMid) >> 20);
            let v = 70 + (lg << 1) + ((lr * 18) >> 8);
            const i0 = dO < 0 ? 0 : dO, i1 = dI < 0 ? 0 : dI;
            if (i0 < 12) v += (CHP[i0] * clampi(lr + 70, 0, 330)) >> 8;
            if (i1 < 12) v += (CHP[i1] * clampi(70 - lr, 0, 330)) >> 8;
            if ((dO >= 12 && dO < 16) || (dO >= 22 && dO < 25)) v -= 10;
            v = clampi(v, 0, 255) * 3;
            rr = STEEL[v]; gg = STEEL[v + 1]; bb = STEEL[v + 2];
          }
        }
        if (dI < 4) {
          // inside the outer ring: the race floor, the brass band, the inner ring
          let v = clampi(10 + lg, 0, 255) * 3;
          let ir = STEEL[v], ig = STEEL[v + 1], ib = STEEL[v + 2];
          const dxc = px - st.ccx[k];
          const Rc2 = dxc * dxc + dyc2;
          if (Rc2 > BLO2 && Rc2 < BHI2) {
            const dd = ((Rc2 - RCC2) * invRC) >> 16;
            let cov = tc8 + 4 - (dd < 0 ? -dd : dd);
            if (cov > 0) {
              cov = cov > 8 ? 8 : cov;
              const ti = clampi(((dd + tc8) * tcK) >> 16, 0, 63);
              const lc = ((((dxc * LX + dyc * LY) >> 6) * invRCl) >> 20);
              v = clampi(BRA[ti] + ((BRL[ti] * lc) >> 8) + lg, 0, 255) * 3;
              ir += ((BRASS[v] - ir) * cov) >> 3;
              ig += ((BRASS[v + 1] - ig) * cov) >> 3;
              ib += ((BRASS[v + 2] - ib) * cov) >> 3;
            }
          }
          const dxi = px - ecx;
          const Ri2 = dxi * dxi + dyi2;
          if (Ri2 < HUB2) {
            // the inner ring: dished, with a groove, a chamfer outside and a lip on the bore
            const dN = ((RIN2 - Ri2) * invRN) >> 16;
            const lri = ((((dxi * LX + dyi * LY) >> 6) * invRI8) >> 20);
            const dB = ((Ri2 - RB2) * invRB) >> 16;
            let fr = 0, fg = 0, fb2 = 0;
            if (dB > -4) {
              v = 112 + (lg << 1) + ((lri * 28) >> 8);
              const gv = dN - (ri8 >> 2);
              const ag = gv < 0 ? -gv : gv;
              if (ag < 8) v -= (8 - ag) * 2;
              const i0 = dN < 0 ? 0 : dN, i1 = dB < 0 ? 0 : dB;
              if (i0 < 12) v += (CHP[i0] * clampi(lri + 70, 0, 330)) >> 8;
              if (i1 < 12) v += (CHP[i1] * clampi(70 - lri, 0, 330)) >> 8;
              v = clampi(v, 0, 255) * 3;
              fr = STEEL[v]; fg = STEEL[v + 1]; fb2 = STEEL[v + 2];
            }
            if (dB < 4) {
              // the bore
              const lrb = ((((dxi * LX + dyi * LY) >> 6) * invRBo) >> 20);
              v = 6 + (lg >> 1);
              if (dB > -12 && dB < 0) v += (CHP[-dB] * clampi(70 - lrb, 0, 330)) >> 9;
              v = clampi(v, 0, 255) * 3;
              if (dB > -4) {
                const a = dB + 4;
                fr = STEEL[v] + (((fr - STEEL[v]) * a) >> 3);
                fg = STEEL[v + 1] + (((fg - STEEL[v + 1]) * a) >> 3);
                fb2 = STEEL[v + 2] + (((fb2 - STEEL[v + 2]) * a) >> 3);
              } else {
                fr = STEEL[v]; fg = STEEL[v + 1]; fb2 = STEEL[v + 2];
              }
            }
            if (dN < 4) {
              const a = dN + 4;
              ir += ((fr - ir) * a) >> 3;
              ig += ((fg - ig) * a) >> 3;
              ib += ((fb2 - ib) * a) >> 3;
            } else {
              ir = fr; ig = fg; ib = fb2;
            }
          }
          if (dI > -4) {
            const a = dI + 4;
            rr += ((ir - rr) * a) >> 3;
            gg += ((ig - gg) * a) >> 3;
            bb += ((ib - bb) * a) >> 3;
          } else {
            rr = ir; gg = ig; bb = ib;
          }
        }
        if (dO < 4) {
          const v = clampi(16 + lg, 0, 255) * 3;
          const a = dO + 4;
          r = STEEL[v] + (((rr - STEEL[v]) * a) >> 3);
          g = STEEL[v + 1] + (((gg - STEEL[v + 1]) * a) >> 3);
          b = STEEL[v + 2] + (((bb - STEEL[v + 2]) * a) >> 3);
        } else {
          r = rr; g = gg; b = bb;
        }
      }
      fb[o++] = r;
      fb[o++] = g;
      fb[o++] = b;
    }
  }

  // ----- the inner rings' pits and notch, the cage rivets
  const rtick = (ri8 * 13) >> 4;
  const ntick = st.ri8 >= 180 ? 24 : st.ri8 >= 72 ? 12 : 8;
  const pit = Math.max(6, ri8 >> 4);
  const riv = Math.max(7, (rb8 >> 3) + 4);
  for (let k = 0; k < rows; k++) {
    const pr = st.pR[k] >>> 16;
    for (let t = 0; t < ntick; t++) {
      const a = ((pr + Math.floor((t * 65536) / ntick)) & 0xffff) >> 4;
      sprite(fb, st.ecx[k] + ((rtick * COS(a)) >> 14), st.ecy[k] + ((rtick * SIN[a]) >> 14), t === 0 ? pit + (pit >> 1) : pit, t === 0 ? 1 : 0);
    }
    const cage = st.pC[k] >>> 16;
    for (let i = 0; i < n; i++) {
      const a = ((cage + (((2 * i + 1) * 32768) / n | 0) + k * 20000) & 0xffff) >> 4;
      sprite(fb, st.ccx[k] + ((rcc8 * COS(a)) >> 14), st.ccy[k] + ((rcc8 * SIN[a]) >> 14), riv, 2);
    }
  }

  // ----- every ball's shadow, then the balls
  const rb2 = rb8 * rb8;
  const inv2rb = Math.floor(65536 / (2 * rb8));
  const aoK = Math.floor(953251 / rb8);
  const aoY0 = ((AOJ0 - 32) * 65536 / aoK) | 0, aoY1 = ((AOJ1 - 31) * 65536 / aoK | 0) + 1;
  for (let k = 0; k < rows; k++)
    for (let i = 0; i < n; i++) {
      const o = k * 16 + i;
      const bcx = st.bx[o], bcy = st.by[o];
      const y0 = Math.max(0, (bcy + aoY0 - 4) >> 3), y1 = Math.min(H - 1, (bcy + aoY1 - 4) >> 3);
      for (let y = y0; y <= y1; y++) {
        const iv = (((8 * y + 4 - bcy) * aoK) >> 16) + 32;
        if (iv < 0 || iv > 63) continue;
        const c0 = AOL[iv], c1 = AOR[iv];
        if (c0 > c1) continue;
        const x0 = Math.max(0, (bcx + (((c0 - 32) * 65536 / aoK) | 0) - 4) >> 3);
        const x1 = Math.min(W - 1, (bcx + (((c1 - 31) * 65536 / aoK | 0) + 1) - 4) >> 3);
        for (let x = x0; x <= x1; x++) {
          const iu = (((8 * x + 4 - bcx) * aoK) >> 16) + 32;
          if (iu < 0 || iu > 63) continue;
          const a = AOS[iv * 64 + iu];
          if (a === 0) continue;
          const p = (y * W + x) * 3;
          fb[p] = (fb[p] * (256 - a)) >> 8;
          fb[p + 1] = (fb[p + 1] * (256 - a)) >> 8;
          fb[p + 2] = (fb[p + 2] * (256 - a)) >> 8;
        }
      }
    }
  const mk = (rb8 * 7) >> 3;
  const RK = Math.floor((16 * 65536) / rb8);
  const RRB = (rb8 + 4) * (rb8 + 4);
  for (let k = 0; k < rows; k++)
    for (let i = 0; i < n; i++) {
      const o = k * 16 + i;
      const bcx = st.bx[o], bcy = st.by[o];
      const pu = ((bcx - 256) * 3) >> 8, pv = ((bcy - 512) * 3) >> 9;
      const m = o * 9;
      const m0 = mat[m], m1 = mat[m + 1], m2 = mat[m + 2], m3 = mat[m + 3], m4 = mat[m + 4], m5 = mat[m + 5], m6 = mat[m + 6], m7 = mat[m + 7], m8 = mat[m + 8];
      const x0 = Math.max(0, (bcx - rb8 - 4) >> 3), x1 = Math.min(W - 1, (bcx + rb8 + 4) >> 3);
      const y0 = Math.max(0, (bcy - rb8 - 4) >> 3), y1 = Math.min(H - 1, (bcy + rb8 + 4) >> 3);
      for (let y = y0; y <= y1; y++) {
        const dy = 8 * y + 4 - bcy;
        for (let x = x0; x <= x1; x++) {
          const dx = 8 * x + 4 - bcx;
          const d2 = dx * dx + dy * dy;
          if (d2 >= RRB) continue;
          let cov = (((rb2 - d2) * inv2rb) >> 16) + 4;
          if (cov <= 0) continue;
          cov = cov > 8 ? 8 : cov;
          const iu = clampi(((dx * RK) >> 16) + 16, 0, 31);
          const iv = clampi(((dy * RK) >> 16) + 16, 0, 31);
          const c = (iv * 32 + iu) * 3;
          const nx = NRM[c], ny = NRM[c + 1], nz = NRM[c + 2];
          const e = (clampi(iv + pv, 0, 31) * 32 + clampi(iu + pu, 0, 31)) * 3;
          let r = ENV[e], g = ENV[e + 1], b = ENV[e + 2];
          // the body's own coordinates under this LED
          const bx = (m0 * nx + m3 * ny + m6 * nz) >> 14;
          const by = (m1 * nx + m4 * ny + m7 * nz) >> 14;
          const bz = (m2 * nx + m5 * ny + m8 * nz) >> 14;
          let a = 2400 - (bz < 0 ? -bz : bz); // the equator band
          if (a > 0) {
            a = (((a * mk) >> 8 > 255 ? 255 : (a * mk) >> 8) * 170) >> 8;
            r += ((14 - r) * a) >> 8;
            g += ((18 - g) * a) >> 8;
            b += ((26 - b) * a) >> 8;
          }
          let l = (bz < 0 ? -bz : bz) - 10200;
          a = 800 - (l < 0 ? -l : l); // two amber latitude lines
          if (a > 0) {
            a = (((a * mk) >> 8 > 255 ? 255 : (a * mk) >> 8) * 150) >> 8;
            r += ((238 - r) * a) >> 8;
            g += ((168 - g) * a) >> 8;
            b += ((58 - b) * a) >> 8;
          }
          l = bx - 4900;
          a = 700 - (l < 0 ? -l : l); // two scuffs
          if (a > 0) {
            a = (((a * mk) >> 8 > 255 ? 255 : (a * mk) >> 8) * 150) >> 8;
            r += ((104 - r) * a) >> 8;
            g += ((114 - g) * a) >> 8;
            b += ((130 - b) * a) >> 8;
          }
          l = by + 8500;
          a = 700 - (l < 0 ? -l : l);
          if (a > 0) {
            a = (((a * mk) >> 8 > 255 ? 255 : (a * mk) >> 8) * 150) >> 8;
            r += ((104 - r) * a) >> 8;
            g += ((114 - g) * a) >> 8;
            b += ((130 - b) * a) >> 8;
          }
          a = ((bx * 4000 + by * -7400 + bz * 12700) >> 14) - 15200; // the stamp, a dark pit
          if (a > 0) {
            a = a * 3 > 255 ? 255 : a * 3;
            r += ((8 - r) * a) >> 8;
            g += ((9 - g) * a) >> 8;
            b += ((12 - b) * a) >> 8;
          }
          const p = (y * W + x) * 3;
          if (cov < 8) {
            r = fb[p] + (((r - fb[p]) * cov) >> 3);
            g = fb[p + 1] + (((g - fb[p + 1]) * cov) >> 3);
            b = fb[p + 2] + (((b - fb[p + 2]) * cov) >> 3);
          }
          fb[p] = r;
          fb[p + 1] = g;
          fb[p + 2] = b;
        }
      }
    }

  // ----- to the panel
  let q = 0;
  for (let y = 0; y < H; y++)
    for (let x = 0; x < W; x++) {
      display.setPixel(x, y, fb[q], fb[q + 1], fb[q + 2]);
      q += 3;
    }
}

// a small round thing at (cx, cy) in eighths of an LED, radius rad: mode 0 a dark pit, 1 an amber notch, 2 a brass rivet
function sprite(fb, cx, cy, rad, mode) {
  const rad2 = rad * rad;
  const x0 = Math.max(0, (cx - rad - 4) >> 3), x1 = Math.min(W - 1, (cx + rad + 4) >> 3);
  const y0 = Math.max(0, (cy - rad - 4) >> 3), y1 = Math.min(H - 1, (cy + rad + 4) >> 3);
  const inv = Math.floor(65536 / (2 * rad));
  for (let y = y0; y <= y1; y++) {
    const dy = 8 * y + 4 - cy;
    for (let x = x0; x <= x1; x++) {
      const dx = 8 * x + 4 - cx;
      const d2 = dx * dx + dy * dy;
      let cov = (((rad2 - d2) * inv) >> 16) + 4;
      if (cov <= 0) continue;
      cov = cov > 8 ? 8 : cov;
      const p = (y * W + x) * 3;
      if (mode === 0) {
        const a = (cov * 190) >> 3;
        fb[p] = (fb[p] * (256 - a)) >> 8;
        fb[p + 1] = (fb[p + 1] * (256 - a)) >> 8;
        fb[p + 2] = (fb[p + 2] * (256 - a)) >> 8;
      } else {
        const hx = dx + (rad >> 2), hy = dy + (rad >> 2);
        const v = clampi((mode === 1 ? 270 : 250) - (((hx * hx + hy * hy) * 160) / (rad2 * 2) | 0), 40, 255) * 3;
        fb[p] += ((BRASS[v] - fb[p]) * cov) >> 3;
        fb[p + 1] += ((BRASS[v + 1] - fb[p + 1]) * cov) >> 3;
        fb[p + 2] += ((BRASS[v + 2] - fb[p + 2]) * cov) >> 3;
      }
    }
  }
}
