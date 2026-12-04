// ===== Patternflow pattern =====
// Title:   Ball Race
// Family:  bearing
// Idea:    A radial ball bearing seen straight down its axis, a dark steel outer ring holding still while the inner ring turns, and between them a brass cage carries a ring of chrome balls round at half the inner ring's speed, each ball rolling on its own axis so its scratches and bands wheel across a mirror that holds a softbox, a warm lamp and a dark floor, with one to three bearings stacked down the panel.
// Author:  patternflow-lab
// Date:    2026-12-04
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: the radial ball bearing seen down its axis, the cage turning at half the inner ring's speed (standard bearing kinematics); the sphere shading, the eccentric clearance and the drawing original, pattern round 343
// Round:   343
// ===============================
// @matrix 64x128
// @knobs Balls=6..16, Rows=1..3, Skid=0..1, Squeeze=0..1
//
// Knob 1: Balls. How many chrome balls ride in each race, 6 at the opening up to 16. The balls are as big as the race lets them be for that count, so 6 balls are big and far apart (each 14 LED across at the opening) and 16 are a full complement 7 LED across that nearly touch, and the ring, the gaps and the cage rivets all change with it.
// Knob 2: Rows. How many bearings are stacked down the panel: 1 is one big bearing 62 LED across, 2, the opening, are two of the same size touching, 3 are three 41 LED across. The stacked bearings turn against each other, one clockwise, the next anticlockwise, each at a pace of its own.
// Knob 3: Skid. How far the cage slips. At 0, the opening, the balls are evenly spaced and roll without slip, each on a steady axis. Turned up the cage lags and surges, the balls bunch up on one side of the race and open on the other, and every ball's axis wobbles and its spin speeds up, slows and reverses, so it tumbles instead of rolling.
// Knob 4: Squeeze. How far the inner ring is thrown off centre. At 0.06, the opening, it is nearly true. Turned up the ring gets smaller and runs eccentric, touching the balls on one side of the race while a dark crescent of clearance opens on the other, and the touching side travels round the race once every 20 seconds or so.
//
// The picture. A housing plate of near-black graphite carries each bearing in a bore. The outer ring is dark blue steel with a bright lip on its inner edge, the inner ring is lighter, polished, with twelve pits and one amber notch round its face that turn with it, and a dark bore at its middle. The balls are chrome in a studio: a big softbox up on the left, a warm lamp low on the right, a pale sky over a dark floor, drawn from a table of the ball's surface normals, and each carries an equator band, two thin amber latitude lines, two scuffs and a dark stamp that roll with it. A brass cage band runs through the ball centres with a rivet between each pair of balls, and every ball throws a contact shadow down and to the right.
//
// The motion. The inner ring turns on a clock of 8.3, 9.7 or 7.1 s a turn, the cage at (inner radius over twice the pitch radius) of that, and a ball's spin is the roll it would have on the fixed outer ring, so a ball turns about three times in one lap of the cage. The balls' axes lean about 30 to 50 degrees off the bearing's own, as in an angular contact bearing, because a ball spinning exactly about the line of sight would only turn its marks in place. Every clock counts microseconds in 32 bits and the rates do not share factors, so the picture does not come back.
//
// The device twin, ball-race.h, draws the same frames: the state is clocks only (32-bit phases), the geometry is integers in eighths of an LED, the ball's surface and its mirror are tables read by cell, and the one rotation per ball per frame is a 3 by 3 matrix in Q14 built from a sine table. No random numbers are drawn.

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

// colour ramps: position 0..255 to RGB, linear between the control points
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
// blued steel, dark to bright
const STEEL = ramp([[0, 3, 4, 7], [40, 14, 20, 30], [90, 42, 58, 80], [150, 96, 120, 146], [210, 176, 198, 218], [255, 240, 246, 252]]);
// brass
const BRASS = ramp([[0, 6, 3, 1], [60, 70, 38, 8], [130, 160, 100, 24], [200, 236, 176, 66], [255, 255, 238, 172]]);

// the ball's surface: for each of 32 by 32 cells over the unit disc, the normal (Q14) and the colour a mirror there shows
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
      // reflect the line of sight (0, 0, 1) in this normal
      const rx = 2 * nz * u, ry = 2 * nz * v, rz = 2 * nz * nz - 1;
      // the room's up is tipped 24 degrees towards the viewer, so the horizon curves over the ball
      const cT = 0.9135, sT = 0.4067;
      const up = -ry * cT + rz * sT;
      const rz2 = rz * cT + ry * sT;
      const yaw = Math.atan2(rx, rz2) * (180 / Math.PI);
      const pitch = Math.asin(clamp(up, -1, 1)) * (180 / Math.PI);
      // the studio: a pale sky over a dark floor, behind the ball dimmer
      const front = 0.55 + 0.45 * sstep(-0.1, 0.28, rz2);
      let R, G, B;
      if (up > 0) {
        const t = Math.sqrt(up);
        R = mix(190, 70, t); G = mix(208, 88, t); B = mix(230, 120, t);
      } else {
        const s = sstep(0, 1.0, -up);
        R = mix(128, 34, s); G = mix(112, 30, s); B = mix(100, 32, s);
      }
      R *= front; G *= front; B *= front;
      // the softbox, up on the left: a rectangle in yaw and pitch with soft edges
      const bx = sstep(-100, -92, yaw) * (1 - sstep(-26, -18, yaw));
      const by = sstep(12, 20, pitch) * (1 - sstep(60, 68, pitch));
      const box = bx * by;
      R = mix(R, 255, box); G = mix(G, 252, box); B = mix(B, 244, box);
      // the lamp, low on the right: a warm core in a warm glow
      const dyaw = yaw - 62, dpit = pitch - 6;
      const dd = Math.sqrt(dyaw * dyaw + dpit * dpit);
      const core = 1 - sstep(5, 11, dd);
      const glow = (1 - sstep(8, 46, dd)) * 0.55;
      R = mix(R, 255, glow); G = mix(G, 150, glow); B = mix(B, 42, glow);
      R = mix(R, 255, core); G = mix(G, 236, core); B = mix(B, 176, core);
      // a pale rim all round, lighter up and to the left: the steel rings in the mirror
      const rim = Math.pow(1 - nz, 3) * 0.85;
      const lit = q > 0.01 ? 0.5 + (0.5 * (-0.57 * u - 0.82 * v)) / q : 0.5;
      R = mix(R, mix(44, 160, lit), rim); G = mix(G, mix(56, 180, lit), rim); B = mix(B, mix(78, 206, lit), rim);
      ENV[o] = clamp(Math.round(R), 0, 255);
      ENV[o + 1] = clamp(Math.round(G), 0, 255);
      ENV[o + 2] = clamp(Math.round(B), 0, 255);
    }
}

// how big a ball is, as a share of the outer ring's inner radius (Q14), for each count, and the angle (65536 a turn)
// a ball's radius subtends from the race's centre, and the room two neighbours leave each other
const RBF = new Int32Array(17);
const GAP16 = new Int32Array(17);
const AMP16 = new Int32Array(17);
for (let n = 5; n <= 16; n++) {
  const s = Math.sin(Math.PI / n);
  const f = Math.min(0.3, (0.8 * s) / (1 + s));
  RBF[n] = Math.round(f * 16384);
  const ha = Math.asin(f / (1 - f)) / (2 * Math.PI);
  const gap = 1 / n - 2 * ha;
  GAP16[n] = Math.round(gap * 65536);
  AMP16[n] = Math.round((0.7 * gap * 65536) / (2 * s));
}

// the shadow a ball throws: darkness from the ball's edge outwards (0..63)
const AOT = new Uint8Array(64);
for (let i = 0; i < 64; i++) {
  const t = 1 - i / 63;
  AOT[i] = Math.round(228 * t * t);
}
const CHP = new Uint8Array(16); // a chamfer's glint by distance from the edge, eighths of an LED
for (let i = 0; i < 16; i++) CHP[i] = i < 12 ? Math.round(130 * (1 - i / 12) * (1 - i / 12)) : 0;
// a brass band's cross-section by position across it (0..63): the brightness, and the lean of its normal
const BRA = new Uint8Array(64);
const BRL = new Int16Array(64);
for (let i = 0; i < 64; i++) {
  const t = (i - 31.5) / 31.5;
  BRA[i] = Math.round(56 + 80 * Math.sqrt(Math.max(0, 1 - t * t)));
  BRL[i] = Math.round(70 * t);
}
// the light on the plate and the faces: brighter up and to the left
const GX = new Int16Array(64);
const GY = new Int16Array(128);
for (let x = 0; x < 64; x++) GX[x] = 10 - ((x * 20) >> 6);
for (let y = 0; y < 128; y++) GY[y] = 12 - ((y * 24) >> 7);
// each column's squared offset from the bearings' centre line, in 1/64 LED squared
const DXS = new Int32Array(64);
for (let x = 0; x < 64; x++) DXS[x] = (8 * x + 4 - 256) * (8 * x + 4 - 256);

const LX = -9339, LY = -13435; // towards the lamp, Q14

// ---------------------------------------------------------------- state
const RING_K = [517, -443, 605]; // inner ring, per microsecond, 2^32 a turn: 8.3, -9.7 and 7.1 s a turn
const WHIRL_K = [187, -148, 226]; // the eccentric ring's lean, 23, -29 and 19 s a turn
const AUX_K = [222, -328, 1161, 367, 810, 240]; // bunching, its second mode, jitter, cage slip, spin wobble, axis wobble

function newState() {
  return {
    n: 0, rows: 0, skid16: 0, sq16: 0,
    pR: new Uint32Array([0x2545f491, 0x7a3b9c15, 0x1d872b41]),
    pC: new Uint32Array([0x13579bdf, 0x6c8e2f10, 0x3a4b5c6d]),
    pS: new Uint32Array([0x0badf00d, 0x5eed1234, 0x2f1e3d4c]),
    pW: new Uint32Array([0x40000000, 0xb0000000, 0x78000000]),
    aux: new Uint32Array([0x31415926, 0x27182818, 0x16180339, 0x14142135, 0x17320508, 0x22360679]),
    cx8: 256, cy8: new Int32Array([512, 0, 0]),
    roo8: 0, roi8: 0, rb8: 0, rc8: 0, ri8: 0, e8max: 0, tc8: 0, rq8: 0, kcr: 0,
    rowk: new Uint8Array(128), dys: new Int32Array(128),
    kc: new Int32Array(3), ks: new Int32Array(3),
    // per frame
    bx: new Int32Array(48), by: new Int32Array(48), mat: new Int32Array(48 * 9),
    ecx: new Int32Array(3), ecy: new Int32Array(3), ring: new Int32Array(3),
    fb: new Uint8Array(W * H * 3),
  };
}

function geom(st, n, rows) {
  st.n = n;
  st.rows = rows;
  const cy8 = rows === 1 ? [512] : rows === 2 ? [256, 768] : [171, 512, 853];
  for (let k = 0; k < rows; k++) st.cy8[k] = cy8[k];
  st.roo8 = rows === 3 ? 164 : rows === 2 ? 240 : 480;
  const wo = rows === 3 ? 16 : rows === 2 ? 24 : 28;
  st.roi8 = st.roo8 - wo;
  st.rb8 = (st.roi8 * RBF[n]) >> 14;
  st.rc8 = st.roi8 - st.rb8;
  st.ri8 = st.roi8 - 2 * st.rb8;
  st.e8max = st.rb8;
  st.tc8 = Math.max(4, (st.rb8 * 5) >> 5);
  // cage turns at (inner radius over twice the pitch radius) of the inner ring; a ball spins pitch over radius times the cage
  st.kcr = Math.floor((st.ri8 * 65536) / (2 * st.rc8));
  st.rq8 = Math.floor((st.rc8 * 256) / st.rb8);
  // which bearing each row of LEDs belongs to
  for (let y = 0; y < H; y++) {
    const yc = 8 * y + 4;
    let k = 0;
    for (let j = 1; j < rows; j++) if (Math.abs(yc - st.cy8[j]) < Math.abs(yc - st.cy8[k])) k = j;
    st.rowk[y] = k;
    const dy = yc - st.cy8[k];
    st.dys[y] = dy * dy;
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
  // the cage slips: it runs between about half and nine tenths of its true rate at full Skid, and the spin is thrown about
  const slip = st.skid16 * (22000 + ((13000 * SIN[aux[3] >>> 20]) >> 14));
  const f16 = 65536 - Math.floor(slip / 65536);
  const g16 = 65536 + (((st.skid16 * ((SIN[aux[4] >>> 20] * 52000) >> 14)) / 65536) | 0);
  for (let k = 0; k < st.rows; k++) {
    st.pR[k] = (st.pR[k] + Math.imul(us, RING_K[k])) >>> 0;
    st.pW[k] = (st.pW[k] + Math.imul(us, WHIRL_K[k])) >>> 0;
    const kc0 = (RING_K[k] * st.kcr) >> 16;
    const kc = (kc0 * f16) >> 16;
    st.pC[k] = (st.pC[k] + Math.imul(us, kc)) >>> 0;
    const ks0 = (kc * st.rq8) >> 8;
    const ks = -((ks0 * g16) >> 16);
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
  const skid16 = st.skid16, sq16 = st.sq16;
  const cx8 = st.cx8;
  const roo8 = st.roo8, roi8 = st.roi8, rb8 = st.rb8, rc8 = st.rc8;
  const e8 = (st.e8max * sq16) >> 16;
  const ri8 = st.ri8 - ((e8 * 3) >> 2);
  const bore8 = Math.max(10, (ri8 * 6) >> 4);
  const tc8 = st.tc8;
  const aux = st.aux;

  // ----- per bearing: the inner ring's centre and the balls
  const AMP = AMP16[n];
  const GAP = GAP16[n];
  const step16 = 65536 / n;
  for (let k = 0; k < rows; k++) {
    const psi = st.pW[k] >>> 20;
    st.ecx[k] = cx8 + ((e8 * COS(psi)) >> 14);
    st.ecy[k] = st.cy8[k] + ((e8 * SIN[psi]) >> 14);
    const cage = st.pC[k] >>> 16;
    const spin = st.pS[k] >>> 20;
    for (let i = 0; i < n; i++) {
      const o = k * 16 + i;
      const nom = ((i * 65536) / n) | 0;
      // bunching: two slow modes round the race, and a jitter of each ball's own
      const x1 = (nom - (aux[0] >>> 16) - k * 11000) & 0xffff;
      const x2 = ((2 * nom) - (aux[1] >>> 16) - k * 7000) & 0xffff;
      const c = (SIN[x1 >> 4] * 9830 + SIN[x2 >> 4] * 4915) >> 14;
      let del = (c * AMP) >> 14;
      const h = Math.imul(i + 1 + 17 * k, 0x9e3779b1) >>> 0;
      del += (SIN[((aux[2] >>> 20) + (h >>> 20)) & 4095] * ((GAP * 3) >> 6)) >> 14;
      del = (del * skid16) >> 16;
      const th = (cage + nom + k * 20000 + del) & 0xffff;
      const ix = th >> 4;
      st.bx[o] = cx8 + ((rc8 * COS(ix)) >> 14);
      st.by[o] = st.cy8[k] + ((rc8 * SIN[ix]) >> 14);
      // the ball's axis, leaning off the bearing's own, and its turn about it
      let al = 330 + ((h >>> 12) & 255);
      al += (((SIN[((aux[5] >>> 20) + (h >>> 3)) & 4095] * skid16) >> 16) * 250) >> 14;
      let ga = ix + ((((SIN[((aux[4] >>> 20) + (h >>> 7)) & 4095] * skid16) >> 16) * 1500) >> 14);
      ga &= 4095;
      al &= 4095;
      const sa = SIN[al], ca = COS(al);
      const ax = (sa * COS(ga)) >> 14, ay = (sa * SIN[ga]) >> 14, az = ca;
      const ph = (spin + (h & 0xfff)) & 4095;
      const cc = COS(ph), ss = SIN[ph], tt = 16384 - cc;
      const axy = (ax * ay) >> 14, axz = (ax * az) >> 14, ayz = (ay * az) >> 14;
      const m = o * 9;
      const mat = st.mat;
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
  const OUT2 = (roo8 + 4) * (roo8 + 4);
  const INN2 = (roi8 - 4) * (roi8 - 4);
  const invOO = Math.floor(65536 / (2 * roo8));
  const invOI = Math.floor(65536 / (2 * roi8));
  const rmid = (roo8 + roi8) >> 1;
  const invMid = Math.floor(1048576 / rmid);
  const RIN2 = ri8 * ri8, RB2 = bore8 * bore8;
  const invRN = Math.floor(65536 / (2 * ri8));
  const invRB = Math.floor(65536 / (2 * bore8));
  const invRI8 = Math.floor(1048576 / ri8);
  const invRBo = Math.floor(1048576 / bore8);
  const RC2 = rc8 * rc8;
  const invRC = Math.floor(65536 / (2 * rc8));
  const invRCl = Math.floor(1048576 / rc8);
  const tcK = Math.floor((63 * 65536) / (2 * tc8));

  for (let y = 0; y < H; y++) {
    const k = st.rowk[y];
    const dy2 = st.dys[y];
    const py = 8 * y + 4;
    const dy = py - st.cy8[k];
    const ecx = st.ecx[k], ecy = st.ecy[k];
    const dyi = py - ecy;
    const dyi2 = dyi * dyi;
    let o = y * W * 3;
    for (let x = 0; x < W; x++) {
      const px = 8 * x + 4;
      const lg = GX[x] + GY[y];
      let r, g, b;
      // the plate
      {
        const v = clampi(16 + lg, 0, 255) * 3;
        r = STEEL[v]; g = STEEL[v + 1]; b = STEEL[v + 2];
      }
      const R2 = DXS[x] + dy2;
      if (R2 < OUT2) {
        const dx = px - cx8;
        const dO = (((ROO2 - R2) * invOO) >> 16);
        // the ring's glint depends on which way the face looks
        const lr = ((((dx * LX + dy * LY) >> 6) * invMid) >> 20);
        // the outer ring, or what lies inside it
        let rr, gg, bb;
        const dI = (((R2 - ROI2) * invOI) >> 16);
        if (dI > -4) {
          let v = 70 + (lg << 1) + ((lr * 18) >> 8);
          const i0 = dO < 0 ? 0 : dO;
          if (i0 < 12) v += (CHP[i0] * clampi(lr + 70, 0, 330)) >> 8;
          const i1 = dI < 0 ? 0 : dI;
          if (i1 < 12) v += (CHP[i1] * clampi(70 - lr, 0, 330)) >> 8;
          if ((dO >= 12 && dO < 16) || (dO >= 22 && dO < 25)) v -= 10;
          v = clampi(v, 0, 255) * 3;
          rr = STEEL[v]; gg = STEEL[v + 1]; bb = STEEL[v + 2];
        } else {
          rr = 0; gg = 0; bb = 0;
        }
        if (dI < 4) {
          // inside the outer ring: the race floor, the cage, the inner ring
          let ir, ig, ib;
          {
            const v = clampi(10 + lg, 0, 255) * 3;
            ir = STEEL[v]; ig = STEEL[v + 1]; ib = STEEL[v + 2];
          }
          // the brass cage band
          {
            const dd = ((R2 - RC2) * invRC) >> 16;
            const ad = dd < 0 ? -dd : dd;
            let cov = tc8 + 4 - ad;
            if (cov > 0) {
              cov = cov > 8 ? 8 : cov;
              let ti = ((dd + tc8) * tcK) >> 16;
              ti = ti < 0 ? 0 : ti > 63 ? 63 : ti;
              const lc = ((((dx * LX + dy * LY) >> 6) * invRCl) >> 20);
              const v = clampi(BRA[ti] + ((BRL[ti] * lc) >> 8) + lg, 0, 255) * 3;
              ir += ((BRASS[v] - ir) * cov) >> 3;
              ig += ((BRASS[v + 1] - ig) * cov) >> 3;
              ib += ((BRASS[v + 2] - ib) * cov) >> 3;
            }
          }
          // the inner ring, off centre by the squeeze
          const dxi = px - ecx;
          const Ri2 = dxi * dxi + dyi2;
          const dN = ((RIN2 - Ri2) * invRN) >> 16;
          if (dN > -4) {
            const lri = ((((dxi * LX + dyi * LY) >> 6) * invRI8) >> 20);
            let fr, fg, fbl;
            const dB = ((Ri2 - RB2) * invRB) >> 16;
            if (dB > -4) {
              let v = 112 + (lg << 1) + ((lri * 28) >> 8);
              const gv = dN - (ri8 >> 2);
              const ag = gv < 0 ? -gv : gv;
              if (ag < 8) v -= (8 - ag) * 2;
              const i0 = dN < 0 ? 0 : dN;
              if (i0 < 12) v += (CHP[i0] * clampi(lri + 70, 0, 330)) >> 8;
              const i1 = dB < 0 ? 0 : dB;
              if (i1 < 12) v += (CHP[i1] * clampi(70 - lri, 0, 330)) >> 8;
              v = clampi(v, 0, 255) * 3;
              fr = STEEL[v]; fg = STEEL[v + 1]; fbl = STEEL[v + 2];
            } else {
              fr = 0; fg = 0; fbl = 0;
            }
            if (dB < 4) {
              // the bore
              const lrb = ((((dxi * LX + dyi * LY) >> 6) * invRBo) >> 20);
              let v = 6 + (lg >> 1);
              const i1 = dB < 0 ? -dB : dB;
              if (dB > -12 && dB < 0) v += (CHP[i1] * clampi(70 - lrb, 0, 330)) >> 9;
              v = clampi(v, 0, 255) * 3;
              const br = STEEL[v], bg = STEEL[v + 1], bbl = STEEL[v + 2];
              if (dB > -4) {
                const a = dB + 4;
                fr = br + (((fr - br) * a) >> 3);
                fg = bg + (((fg - bg) * a) >> 3);
                fbl = bbl + (((fbl - bbl) * a) >> 3);
              } else {
                fr = br; fg = bg; fbl = bbl;
              }
            }
            if (dN < 4) {
              const a = dN + 4;
              ir += ((fr - ir) * a) >> 3;
              ig += ((fg - ig) * a) >> 3;
              ib += ((fbl - ib) * a) >> 3;
            } else {
              ir = fr; ig = fg; ib = fbl;
            }
          }
          if (dI > -4) {
            const a = dI + 4;
            rr += ((ir - rr) * (8 - a)) >> 3;
            gg += ((ig - gg) * (8 - a)) >> 3;
            bb += ((ib - bb) * (8 - a)) >> 3;
          } else {
            rr = ir; gg = ig; bb = ib;
          }
        }
        // the ring against the plate
        if (dO < 4) {
          const a = dO + 4;
          r += ((rr - r) * a) >> 3;
          g += ((gg - g) * a) >> 3;
          b += ((bb - b) * a) >> 3;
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
      const a = (pr + Math.floor((t * 65536) / ntick)) & 0xffff;
      const cx = st.ecx[k] + ((rtick * COS(a >> 4)) >> 14);
      const cy = st.ecy[k] + ((rtick * SIN[a >> 4]) >> 14);
      sprite(fb, cx, cy, t === 0 ? pit + (pit >> 1) : pit, t === 0 ? 1 : 0);
    }
    const cage = st.pC[k] >>> 16;
    for (let i = 0; i < n; i++) {
      const a = (cage + (((2 * i + 1) * 32768) / n | 0) + k * 20000) & 0xffff;
      const cx = cx8 + ((rc8 * COS(a >> 4)) >> 14);
      const cy = st.cy8[k] + ((rc8 * SIN[a >> 4]) >> 14);
      sprite(fb, cx, cy, riv, 2);
    }
  }

  // ----- every ball's shadow, then the balls
  const AOM = ((rb8 * 13) >> 4) + 6;
  const rb2 = rb8 * rb8;
  const sx = (rb8 * 3) >> 4, sy = (rb8 * 5) >> 4;
  const aoK = Math.floor((63 * 65536) / AOM);
  const rr0 = rb8 + AOM + sy;
  for (let k = 0; k < rows; k++)
    for (let i = 0; i < n; i++) {
      const o = k * 16 + i;
      const bcx = st.bx[o], bcy = st.by[o];
      const x0 = Math.max(0, (bcx - rr0) >> 3), x1 = Math.min(W - 1, (bcx + rr0) >> 3);
      const y0 = Math.max(0, (bcy - rr0) >> 3), y1 = Math.min(H - 1, (bcy + rr0) >> 3);
      for (let y = y0; y <= y1; y++) {
        const dy = 8 * y + 4 - bcy;
        const dys = dy - sy;
        for (let x = x0; x <= x1; x++) {
          const dx = 8 * x + 4 - bcx;
          const dxs = dx - sx;
          const d2 = dxs * dxs + dys * dys;
          if (d2 >= (rb8 + AOM) * (rb8 + AOM)) continue;
          let dl = ((d2 - rb2) * Math.floor(65536 / (2 * rb8))) >> 16;
          dl = dl < 0 ? 0 : dl;
          const ix = (dl * aoK) >> 16;
          if (ix > 63) continue;
          let a = AOT[ix];
          // and a thin dark line right at the ball's edge
          const d2c = dx * dx + dy * dy;
          const dc = ((d2c - rb2) * Math.floor(65536 / (2 * rb8))) >> 16;
          if (dc < 8) a += ((255 - a) * (8 - (dc < 0 ? 0 : dc)) * 5) >> 8;
          if (a > 240) a = 240;
          const p = (y * W + x) * 3;
          fb[p] = (fb[p] * (256 - a)) >> 8;
          fb[p + 1] = (fb[p + 1] * (256 - a)) >> 8;
          fb[p + 2] = (fb[p + 2] * (256 - a)) >> 8;
        }
      }
    }
  const mk = (rb8 * 7) >> 3;
  const inv2rb = Math.floor(65536 / (2 * rb8));
  const RK = Math.floor((16 * 65536) / rb8);
  const RRB = (rb8 + 4) * (rb8 + 4);
  const mat = st.mat;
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
          // the equator band
          let a = 2400 - (bz < 0 ? -bz : bz);
          if (a > 0) {
            a = (a * mk) >> 8;
            a = a > 255 ? 255 : a;
            a = (a * 170) >> 8;
            r += ((14 - r) * a) >> 8;
            g += ((18 - g) * a) >> 8;
            b += ((26 - b) * a) >> 8;
          }
          // two amber latitude lines
          const abz = bz < 0 ? -bz : bz;
          let l = abz - 10200;
          l = l < 0 ? -l : l;
          a = 800 - l;
          if (a > 0) {
            a = (a * mk) >> 8;
            a = a > 255 ? 255 : a;
            a = (a * 150) >> 8;
            r += ((238 - r) * a) >> 8;
            g += ((168 - g) * a) >> 8;
            b += ((58 - b) * a) >> 8;
          }
          // two scuffs
          l = bx - 4900;
          l = l < 0 ? -l : l;
          a = 700 - l;
          if (a > 0) {
            a = (a * mk) >> 8;
            a = a > 255 ? 255 : a;
            a = (a * 150) >> 8;
            r += ((104 - r) * a) >> 8;
            g += ((114 - g) * a) >> 8;
            b += ((130 - b) * a) >> 8;
          }
          l = by + 8500;
          l = l < 0 ? -l : l;
          a = 700 - l;
          if (a > 0) {
            a = (a * mk) >> 8;
            a = a > 255 ? 255 : a;
            a = (a * 150) >> 8;
            r += ((104 - r) * a) >> 8;
            g += ((114 - g) * a) >> 8;
            b += ((130 - b) * a) >> 8;
          }
          // the stamp: a dark pit
          const dot = (bx * 4000 + by * -7400 + bz * 12700) >> 14;
          a = dot - 15200;
          if (a > 0) {
            a = a * 3;
            a = a > 255 ? 255 : a;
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
        let v = (mode === 1 ? 170 : 150) + 100 - (((hx * hx + hy * hy) * 160) / (rad2 * 2) | 0);
        v = v < 40 ? 40 : v > 255 ? 255 : v;
        v *= 3;
        fb[p] += ((BRASS[v] - fb[p]) * cov) >> 3;
        fb[p + 1] += ((BRASS[v + 1] - fb[p + 1]) * cov) >> 3;
        fb[p + 2] += ((BRASS[v + 2] - fb[p + 2]) * cov) >> 3;
      }
    }
  }
}
