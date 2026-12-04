// ===== Patternflow pattern =====
// Title:   Gimbal
// Family:  gimbal
// Idea:    Three nested rings hold a spinning rotor and a slow drifting attitude swings the rig, and when the middle ring turns to ninety degrees the outer and inner rings fold onto one axis, the rotor can only turn about one axis, the two rings whirl in opposite senses to catch up, and below it the rotor's nose draws a fading comet on a globe that straightens into a great circle at the lock.
// Author:   patternflow-lab
// Date:     2026-12-04
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage:  gimbal lock of the three-ring Euler rig (the Apollo inertial platform, 1960s, year from memory); the drifting attitude, the rate-limited rings and the drawing original, pattern round 344
// Round:   344
// ===============================
// @matrix 64x128
// @knobs Rings=-1..1, Lock=0..4, Trail=8..128, Sway=0.06..1
//
// Knob 1: Rings. How many gimbals hold the rotor: two below -1/3, three from there to 1/3 (the opening, 0), four above. Two rings can point the rotor's shaft anywhere but cannot turn it about its own axis, and the shaft locks whenever it points up the outer axis. Three rings reach every attitude and lock when the middle ring stands at ninety degrees. Four rings add a spare outer ring about the horizontal axis that is driven to keep the middle ring at zero, so the rig never folds. The rings come and go by growing out of the next one, and the rotor's shaft turns from the middle ring's axis to the inner one's.
// Knob 2: Lock. Where the swing of the middle ring is centred, 30 degrees at 0 (free, wide open rings), 60 degrees at 2, the opening, and 90 degrees at 4 (the rings hang folded onto one axis nearly all the time and every pass of the sway is a flip).
// Knob 3: Trail. How many of the rotor nose's last positions the comet on the globe keeps, eight samples a sixth of a second apart at 8, the opening (a short comet), up to 128 at 128 (a ribbon of nineteen seconds that wraps the globe three times over).
// Knob 4: Sway. How far the attitude command swings, from a nodding of about 30 degrees at 0.06, the opening, to a full tumble through every attitude at 1. Past Lock 2 a calm sway also tightens, so at Lock 4 the nose hovers a few degrees from the vertical axis instead of circling it.
//
// The rig. A rotation held as a quaternion is driven by angular velocities made of two sines of unrelated periods on each of its three axes (6.4 and 16.7 s, 9.7 and 23.3 s, 4.9 and 13.7 s, the third axis, the roll of the rotor, swinging three times as far as the other two), with a faint pull back to the base attitude so it never drifts off. Lock turns the base about the middle axis, and the first update runs 19 s ahead so the comet is already drawn. Each frame the commanded attitude is solved into the three Euler angles (outer about the vertical, middle about the horizontal, inner about the middle ring's own axis) with the integer arctangent, so the lock is not painted in: where the middle ring nears ninety degrees the outer and inner angles of the same attitude come out half a turn apart and the solved angles jump. The rings are motors, so each follows its target with a limited speed and acceleration (3.4 rad/s, 30 rad/s squared). In the open the rings follow it exactly. At the lock the two rings that must jump whirl in opposite senses for a second and the rotor falls off the command.
//
// The picture. The rings are drawn as 40-segment hoops in perspective with a soft three-LED line, far halves dim and near halves bright: outer blue, middle amber, inner coral, the spare ring ice. Beads sit where one ring hangs on the next, the rotor is a wheel of rim and spokes turning on its shaft, and the nose is white hot. Below, a lit globe carries the nose's path as a lime to teal comet and a thin equator, so at the lock the comet is a circle round it, and the same path is drawn thin inside the rig on the shell the nose moves over. The camera yaw swings 30 degrees either way on a 61 s clock and the sway breathes on an 83 s one, so no stretch of the minute shows the same rig twice.
//
// The device twin, gimbal.h, draws the same frames: the quaternion, the angle follower and every line are integer arithmetic on a 4096-step sine and an arctangent table, the clocks count microseconds, and nothing draws a random number.

const W = 64;
const H = 128;
const fl = Math.floor;

// ---------- tables ----------
const SIN = new Int16Array(4096);
for (let i = 0; i < 4096; i++) SIN[i] = Math.round(Math.sin((i * 2 * Math.PI) / 4096) * 16384);
const ATAN = new Int32Array(1026);
for (let i = 0; i < 1026; i++) ATAN[i] = Math.round((Math.atan(i / 1024) / (2 * Math.PI)) * 65536);
const SIN40 = new Int16Array(40);
const COS40 = new Int16Array(40);
for (let i = 0; i < 40; i++) {
  SIN40[i] = Math.round(Math.sin((i * 2 * Math.PI) / 40) * 16384);
  COS40[i] = Math.round(Math.cos((i * 2 * Math.PI) / 40) * 16384);
}
const SIN96 = new Int16Array(96);
const COS96 = new Int16Array(96);
for (let i = 0; i < 96; i++) {
  SIN96[i] = Math.round(Math.sin((i * 2 * Math.PI) / 96) * 16384);
  COS96[i] = Math.round(Math.cos((i * 2 * Math.PI) / 96) * 16384);
}
// a view: screen right, screen up and depth away from the viewer, Q14 rows, for a yaw (a 2^32 turn) and a pitch (sin, cos in Q14)
function viewQ(yaw, sp, cp) {
  const cy = cosq(yaw), sy = sinq(yaw);
  return [-sy, cy, 0, -((sp * cy) >> 14), -((sp * sy) >> 14), cp, -((cp * cy) >> 14), -((cp * sy) >> 14), -sp];
}
let VRIG = null, VGLOBE = null;
// perspective scale Q12 by depth Q4 (-512..511)
const PERSP = new Int32Array(1024);
for (let i = 0; i < 1024; i++) PERSP[i] = Math.round((4096 * 240) / (240 + (i - 512) / 16));
// brightness by depth: near 255, far 52
const BRI = new Int32Array(128);
for (let i = 0; i < 128; i++) {
  const u = i / 127;
  BRI[i] = Math.round(255 - 203 * Math.pow(u, 0.85));
}
// soft line and bead profiles, indexed by squared distance
function profile(r0, r1, shift) {
  const t = new Uint8Array(256);
  for (let i = 0; i < 256; i++) {
    const r = Math.sqrt(((i << shift) + (1 << (shift - 1))) / 256);
    let u = (r1 - r) / (r1 - r0);
    u = u < 0 ? 0 : u > 1 ? 1 : u;
    t[i] = Math.round(255 * u * u * (3 - 2 * u));
  }
  return t;
}
const PWIDE = profile(0.8, 1.75, 3);
const PTHIN = profile(0.4, 1.4, 3);
function profile1(r0, r1, n) {
  const t = new Uint8Array(n);
  for (let i = 0; i < n; i++) {
    let u = (r1 - (i + 0.5) / 16) / (r1 - r0);
    u = u < 0 ? 0 : u > 1 ? 1 : u;
    t[i] = Math.round(255 * u * u * (3 - 2 * u));
  }
  return t;
}
const P1WIDE = profile1(0.8, 1.75, 32);
const P1THIN = profile1(0.4, 1.4, 32);
const P1RIB = profile1(1.2, 2.8, 45);
const PBEAD = profile(1.3, 2.4, 4);
const PNOSE = profile(1.7, 2.9, 4);
const PHALO = profile(0.4, 3.9, 4);
// the globe, lit from the upper left: a 45 by 45 table of 0..255, 0 outside
const GR = 22;
const BALL = new Uint8Array(45 * 45);
for (let j = 0; j < 45; j++)
  for (let i = 0; i < 45; i++) {
    const x = (i - 22) / 22.6, y = (22 - j) / 22.6;
    const r2 = x * x + y * y;
    if (r2 > 1) continue;
    const z = Math.sqrt(1 - r2);
    let l = x * -0.48 + y * 0.52 + z * 0.7;
    l = l < 0 ? 0 : l;
    let v = 0.18 + 0.82 * Math.pow(l, 1.3);
    v *= 0.55 + 0.45 * z;
    let cover = (1 - Math.sqrt(r2)) * 22.6;
    cover = cover > 1 ? 1 : cover;
    BALL[j * 45 + i] = Math.max(1, Math.round(255 * v * (0.35 + 0.65 * cover)));
  }
// rates for the attitude clocks: ticks of a 2^32 turn per microsecond, and the angular
// velocity (Q16 rad/s) one radian of excursion needs
const PER = [[6.4, 16.7], [9.7, 23.3], [4.9, 13.7]];
const RATE = PER.map((p) => p.map((t) => Math.round(4294967296 / (t * 1e6))));
const AXW = [0.6, 0.6, 2.2];
const OM1 = PER.map((p, i) => Math.round(AXW[i] * ((2 * Math.PI) / p[0]) * 65536));
const OM2 = PER.map((p, i) => Math.round(AXW[i] * 0.45 * ((2 * Math.PI) / p[1]) * 65536));
const RING_COL = [[170, 215, 255], [24, 120, 255], [255, 168, 16], [255, 60, 110]];

// ---------- integer maths ----------
const cosq = (a) => SIN[((a >>> 20) + 1024) & 4095];
const sinq = (a) => SIN[(a >>> 20) & 4095];

function isqrt(n) {
  let r = 0, b = 1 << 30;
  while (b > n) b >>= 2;
  while (b) {
    if (n >= r + b) { n -= r + b; r = (r >> 1) + b; } else r >>= 1;
    b >>= 2;
  }
  return r;
}
function atanq(t) {
  const i = t >> 4, f = t & 15;
  return ATAN[i] + (((ATAN[i + 1] - ATAN[i]) * f) >> 4);
}
// angle of (x, y) in 65536ths of a turn, 0..65535
function atan2t(y, x) {
  if (x === 0 && y === 0) return 0;
  const ax = x < 0 ? -x : x, ay = y < 0 ? -y : y;
  let a;
  if (ay <= ax) a = atanq(fl((ay * 16384) / ax));
  else a = 16384 - atanq(fl((ax * 16384) / ay));
  if (x < 0) a = 32768 - a;
  if (y < 0) a = (65536 - a) & 65535;
  return a;
}
const rotZ = (a) => { const c = cosq(a), s = sinq(a); return [c, -s, 0, s, c, 0, 0, 0, 16384]; };
const rotY = (a) => { const c = cosq(a), s = sinq(a); return [c, 0, s, 0, 16384, 0, -s, 0, c]; };
const rotX = (a) => { const c = cosq(a), s = sinq(a); return [16384, 0, 0, 0, c, -s, 0, s, c]; };
function mul(A, B) {
  const o = new Array(9);
  for (let i = 0; i < 3; i++)
    for (let j = 0; j < 3; j++) o[i * 3 + j] = (A[i * 3] * B[j] + A[i * 3 + 1] * B[3 + j] + A[i * 3 + 2] * B[6 + j]) >> 14;
  return o;
}
// quaternion in Q26: products summed then shifted once
const Q = 67108864;
const q26 = (n) => fl(n / Q);
function qmul(a, b) {
  return [
    q26(a[0] * b[0] - a[1] * b[1] - a[2] * b[2] - a[3] * b[3]),
    q26(a[0] * b[1] + a[1] * b[0] + a[2] * b[3] - a[3] * b[2]),
    q26(a[0] * b[2] - a[1] * b[3] + a[2] * b[0] + a[3] * b[1]),
    q26(a[0] * b[3] + a[1] * b[2] - a[2] * b[1] + a[3] * b[0]),
  ];
}
function qmat(q) {
  const w = q[0], x = q[1], y = q[2], z = q[3], S = 137438953472; // 2^37
  return [
    16384 - fl((y * y + z * z) / S), fl((x * y - w * z) / S), fl((x * z + w * y) / S),
    fl((x * y + w * z) / S), 16384 - fl((x * x + z * z) / S), fl((y * z - w * x) / S),
    fl((x * z - w * y) / S), fl((y * z + w * x) / S), 16384 - fl((x * x + y * y) / S),
  ];
}

// ---------- state ----------
function newState() {
  return {
    ready: false, rings: 3, lock16: 0, trailLen: 8, swayQ: 154, base: 0, b0: 0,
    q: [Q, 0, 0, 0],
    ph: [0x92eb28f5, 0xd1bcbf10, 0x87d06189, 0x99d8b59f, 0xa370d77a, 0x8156cf77, 0xd1f823e7, 0x6760266f, 0x26c46520, 0xfd865378],
    spin: 0, aHold: 0,
    tgt: [0, 0, 0, 0], ang: [0, 0, 0, 0], vel: [0, 0, 0, 0],
    pres: [0, 65536, 65536, 65536], rad: [28 * 16, 28 * 16, 21 * 16, 14 * 16], rotor: 8 * 16,
    trail: new Int16Array(128 * 3), head: 0, acc: 0,
    fb: new Uint8Array(W * H * 3),
  };
}

const RADII = {
  2: { r: [28, 28, 20, 20], pres: [0, 1, 1, 0], rotor: 10 },
  3: { r: [28, 28, 21, 14], pres: [0, 1, 1, 1], rotor: 7 },
  4: { r: [28, 23, 18, 13], pres: [1, 1, 1, 1], rotor: 7.5 },
};

function readKnobs(st, kv) {
  const k1 = kv[0], lk = kv[1], tl = kv[2], sw = kv[3];
  st.rings = k1 < -0.33 ? 2 : k1 > 0.33 ? 4 : 3;
  const lq = fl((lk < 0 ? 0 : lk > 4 ? 4 : lk) * 256);
  const degQ8 = 7680 + lq * 15;
  st.base = fl((degQ8 * 32) / 45);
  st.trailLen = fl((tl < 8 ? 8 : tl > 128 ? 128 : tl) + 0.5);
  const sq = fl((sw < 0.06 ? 0.06 : sw > 1 ? 1 : sw) * 1024);
  const sw0 = 141 + fl(((sq - 61) * 679) / 963);
  // past Lock 2 a calm sway tightens, so the nose hovers near the axis and the rings hang folded
  const calm = 1024 - fl(((sw0 - 141) * 1024) / 679);
  const tight = lq > 512 ? fl(((lq - 512) * calm * 614) / (512 * 1024)) : 0;
  st.swayQ = fl((sw0 * (1024 - tight)) / 1024);
}

// the commanded attitude as a matrix
function cmdMatrix(st) {
  const half = (st.b0 << 15) >>> 0; // half the base angle, in 2^32 turns
  const bq = [SIN[((half >>> 20) + 1024) & 4095] * 4096, 0, SIN[(half >>> 20) & 4095] * 4096, 0];
  return qmat(qmul(st.q, bq));
}

function solve(st, R) {
  const k = st.rings;
  let W2 = R;
  let p = 0;
  if (k === 4) {
    const ps = (atan2t(-R[6], R[0]) << 16) >>> 0;
    const alt = (ps + 2147483648) >>> 0;
    const d1 = Math.abs((ps - st.ang[0]) | 0), d2 = Math.abs((alt - st.ang[0]) | 0);
    p = d1 <= d2 ? ps : alt;
    const c = cosq(p), s = sinq(p);
    W2 = [
      (c * R[0] - s * R[6]) >> 14, (c * R[1] - s * R[7]) >> 14, (c * R[2] - s * R[8]) >> 14,
      R[3], R[4], R[5],
      (s * R[0] + c * R[6]) >> 14, (s * R[1] + c * R[7]) >> 14, (s * R[2] + c * R[8]) >> 14,
    ];
  }
  const cb = isqrt(W2[0] * W2[0] + W2[3] * W2[3]);
  const b = atan2t(-W2[6], cb);
  let a, c;
  if (cb > 40) {
    a = atan2t(W2[3], W2[0]);
    c = atan2t(W2[7], W2[8]);
    st.aHold = a;
  } else {
    a = st.aHold;
    if (W2[6] < 0) c = (a + atan2t(W2[1], W2[4])) & 65535;
    else c = (65536 - a + atan2t(-W2[1], W2[4])) & 65535;
  }
  st.tgt[0] = p;
  st.tgt[1] = (a << 16) >>> 0;
  st.tgt[2] = (b << 16) >>> 0;
  st.tgt[3] = k === 2 ? 0 : (c << 16) >>> 0;
}

function step(st, us, first) {
  // clocks
  for (let i = 0; i < 3; i++) {
    st.ph[i] = (st.ph[i] + Math.imul(us, RATE[i][0])) >>> 0;
    st.ph[3 + i] = (st.ph[3 + i] + Math.imul(us, RATE[i][1])) >>> 0;
  }
  st.ph[6] = (st.ph[6] + Math.imul(us, 52)) >>> 0;
  st.ph[7] = (st.ph[7] + Math.imul(us, 70)) >>> 0;
  st.ph[8] = (st.ph[8] + Math.imul(us, 100)) >>> 0;
  st.ph[9] = (st.ph[9] + Math.imul(us, 44)) >>> 0;
  st.spin = (st.spin + Math.imul(us, 1718)) >>> 0;
  // the base attitude eases to the Lock knob
  const bd = st.base + ((sinq(st.ph[9]) * 2185) >> 14) - st.b0;
  st.b0 += fl((bd * us) / 600000);
  // angular velocity (Q16 rad/s, body frame) and the faint pull back
  const e = st.q[0] < 0 ? -1 : 1;
  const w = [0, 0, 0];
  const sw = fl((st.swayQ * (208 + ((48 * cosq(st.ph[6])) >> 14))) / 256);
  for (let i = 0; i < 3; i++) {
    const w1 = fl((fl((OM1[i] * sw) / 256) * cosq(st.ph[i])) / 16384);
    const w2 = fl((fl((OM2[i] * sw) / 256) * cosq(st.ph[3 + i])) / 16384);
    w[i] = w1 + w2 - fl((e * st.q[1 + i] * 3277) / Q);
  }
  const wd = w.map((v) => fl((v * us * 1024) / 1000000));
  const [qw, qx, qy, qz] = st.q;
  const dq = [
    fl((-qx * wd[0] - qy * wd[1] - qz * wd[2]) / 134217728),
    fl((qw * wd[0] + qy * wd[2] - qz * wd[1]) / 134217728),
    fl((qw * wd[1] + qz * wd[0] - qx * wd[2]) / 134217728),
    fl((qw * wd[2] + qx * wd[1] - qy * wd[0]) / 134217728),
  ];
  let q = [qw + dq[0], qx + dq[1], qy + dq[2], qz + dq[3]];
  const n2 = q26(q[0] * q[0] + q[1] * q[1] + q[2] * q[2] + q[3] * q[3]);
  const f = fl((3 * Q - n2) / 2);
  st.q = q.map((v) => q26(v * f));
  // targets and the rings that follow them
  solve(st, cmdMatrix(st));
  const amax = fl((80530636 * us) / 1000000);
  for (let j = 0; j < 4; j++) {
    if (first) { st.ang[j] = st.tgt[j]; st.vel[j] = 0; continue; }
    const diff = (st.tgt[j] - st.ang[j]) | 0;
    let vd = (diff >> 8) * 6;
    vd = vd > 9059696 ? 9059696 : vd < -9059696 ? -9059696 : vd;
    let dv = vd - st.vel[j];
    dv = dv > amax ? amax : dv < -amax ? -amax : dv;
    st.vel[j] += dv;
    st.ang[j] = (st.ang[j] + fl((st.vel[j] * us * 256) / 1000000)) >>> 0;
  }
  // rings coming and going
  const rd = RADII[st.rings];
  const pstep = fl((65536 * us) / 700000);
  for (let j = 0; j < 4; j++) {
    const target = rd.pres[j] ? 65536 : 0;
    if (st.pres[j] < target) st.pres[j] = Math.min(target, st.pres[j] + pstep);
    else if (st.pres[j] > target) st.pres[j] = Math.max(target, st.pres[j] - pstep);
    const rt = rd.r[j] * 16;
    st.rad[j] += fl(((rt - st.rad[j]) * us) / 400000);
  }
  st.rotor += fl(((rd.rotor * 16 - st.rotor) * us) / 400000);
  // the nose, kept every third of a second
  st.acc += us;
  if (st.acc >= 150000) {
    st.acc -= 150000;
    const M = chain(st);
    const n = noseVec(st, M[3]);
    const h = st.head & 127;
    st.trail[h * 3] = n[0];
    st.trail[h * 3 + 1] = n[1];
    st.trail[h * 3 + 2] = n[2];
    st.head = (st.head + 1) & 127;
  }
}

function chain(st) {
  const M0 = rotY(st.ang[0]);
  const M1 = mul(M0, rotZ(st.ang[1]));
  const M2 = mul(M1, rotY(st.ang[2]));
  const M3 = mul(M2, rotX(st.ang[3]));
  return [M0, M1, M2, M3];
}
// the shaft's direction in the rotor's frame turns from x to z as the inner ring comes in
function noseAng(st) {
  return (st.pres[3] << 14) >>> 0;
}
function noseVec(st, M3) {
  const t = noseAng(st);
  const c = cosq(t), s = sinq(t);
  return [
    (M3[0] * c + M3[2] * s) >> 14,
    (M3[3] * c + M3[5] * s) >> 14,
    (M3[6] * c + M3[8] * s) >> 14,
  ];
}

function advance(st, us, first) {
  let f = first;
  while (us > 0) {
    const h = us > 16667 ? 16667 : us;
    step(st, h, f);
    f = false;
    us -= h;
  }
}

export function setup(params) {
  params.st = newState();
}

function ensure(params) {
  if (!params.st) params.st = newState();
  return params.st;
}

export function update(dt, input, params) {
  const st = ensure(params);
  const kv = (input && input.knobValues) || [0, 2, 8, 0.06];
  readKnobs(st, kv);
  if (!st.ready) {
    st.ready = true;
    st.b0 = st.base;
    const rd = RADII[st.rings];
    for (let j = 0; j < 4; j++) {
      st.pres[j] = rd.pres[j] ? 65536 : 0;
      st.rad[j] = rd.r[j] * 16;
    }
    st.rotor = rd.rotor * 16;
    advance(st, 16667, true);
    advance(st, 19200000, false);
  }
  advance(st, Math.round(dt * 1e6), false);
}

// ---------- drawing ----------
function maxPix(fb, x, y, r, g, b) {
  const i = (y * W + x) * 3;
  if (r > fb[i]) fb[i] = r;
  if (g > fb[i + 1]) fb[i + 1] = g;
  if (b > fb[i + 2]) fb[i + 2] = b;
}

// a soft line between two points (Q4 LED), brightness b0 to b1 (0..255) along it
function seg(fb, x0, y0, x1, y1, b0, b1, cr, cg, cb, prof) {
  if (b0 <= 0 && b1 <= 0) return;
  const ex = x1 - x0, ey = y1 - y0, len2 = ex * ex + ey * ey;
  const inv = len2 > 3 ? fl(1048576 / len2) : 0;
  const len = inv ? isqrt(len2) : 0;
  const nxq = len ? fl((-ey * 256) / len) : 0, nyq = len ? fl((ex * 256) / len) : 0;
  let xa = ((x0 < x1 ? x0 : x1) - 28) >> 4, xb = ((x0 < x1 ? x1 : x0) + 28) >> 4;
  let ya = ((y0 < y1 ? y0 : y1) - 28) >> 4, yb = ((y0 < y1 ? y1 : y0) + 28) >> 4;
  xa = xa < 0 ? 0 : xa; xb = xb > W - 1 ? W - 1 : xb;
  ya = ya < 0 ? 0 : ya; yb = yb > H - 1 ? H - 1 : yb;
  for (let y = ya; y <= yb; y++) {
    const dy = y * 16 + 8 - y0;
    for (let x = xa; x <= xb; x++) {
      const dx = x * 16 + 8 - x0;
      if (len) {
        const perp = (dx * nxq + dy * nyq) >> 8;
        if (perp > 28 || perp < -28) continue;
      }
      let t = 0;
      if (inv) {
        t = ((dx * ex + dy * ey) * inv) >> 12;
        t = t < 0 ? 0 : t > 256 ? 256 : t;
      }
      const ddx = dx - ((ex * t) >> 8), ddy = dy - ((ey * t) >> 8);
      const i = (ddx * ddx + ddy * ddy) >> 3;
      if (i > 255) continue;
      const w = prof[i];
      if (!w) continue;
      const b = b0 + (((b1 - b0) * t) >> 8);
      const f = (w * b) >> 8;
      maxPix(fb, x, y, (cr * f) >> 8, (cg * f) >> 8, (cb * f) >> 8);
    }
  }
}

// a long soft line, stepped along its longer axis: one profile lookup a LED across, the perpendicular distance from the line
function lseg(fb, x0, y0, x1, y1, b0, b1, cr, cg, cb, p1, pad) {
  if (b0 <= 0 && b1 <= 0) return;
  const ax = x1 < x0 ? x0 - x1 : x1 - x0, ay = y1 < y0 ? y0 - y1 : y1 - y0;
  if (ax === 0 && ay === 0) return;
  const major = ax >= ay;
  let a0 = major ? x0 : y0, c0 = major ? y0 : x0, a1 = major ? x1 : y1, c1 = major ? y1 : x1;
  if (a1 < a0) {
    let t = a0; a0 = a1; a1 = t;
    t = c0; c0 = c1; c1 = t;
    t = b0; b0 = b1; b1 = t;
  }
  const da = a1 - a0, dc = c1 - c0;
  const slope = fl((dc * 4096) / da);
  const len = isqrt(da * da + dc * dc);
  const cs = fl((da * 256) / len);
  const invd = fl(65536 / da);
  const amax = major ? W - 1 : H - 1, cmax = major ? H - 1 : W - 1;
  let ia = (a0 - 8) >> 4, ib = (a1 + 8) >> 4;
  ia = ia < 0 ? 0 : ia; ib = ib > amax ? amax : ib;
  for (let i = ia; i <= ib; i++) {
    const ac = i * 16 + 8;
    let t = ((ac - a0) * invd) >> 8;
    t = t < 0 ? 0 : t > 256 ? 256 : t;
    const cl = c0 + ((slope * (ac - a0)) >> 12);
    const b = b0 + (((b1 - b0) * t) >> 8);
    if (b <= 0) continue;
    let ja = (cl - pad) >> 4, jb = (cl + pad) >> 4;
    ja = ja < 0 ? 0 : ja; jb = jb > cmax ? cmax : jb;
    for (let j = ja; j <= jb; j++) {
      const dd = j * 16 + 8 - cl;
      const dp = ((dd < 0 ? -dd : dd) * cs) >> 8;
      if (dp >= pad) continue;
      const w = p1[dp];
      if (!w) continue;
      const f = (w * b) >> 8;
      if (major) maxPix(fb, i, j, (cr * f) >> 8, (cg * f) >> 8, (cb * f) >> 8);
      else maxPix(fb, j, i, (cr * f) >> 8, (cg * f) >> 8, (cb * f) >> 8);
    }
  }
}

function bead(fb, x0, y0, b, cr, cg, cb, prof) {
  if (b <= 0) return;
  const xa = Math.max(0, (x0 - 64) >> 4), xb = Math.min(W - 1, (x0 + 64) >> 4);
  const ya = Math.max(0, (y0 - 64) >> 4), yb = Math.min(H - 1, (y0 + 64) >> 4);
  for (let y = ya; y <= yb; y++) {
    const dy = y * 16 + 8 - y0;
    for (let x = xa; x <= xb; x++) {
      const dx = x * 16 + 8 - x0;
      const i = (dx * dx + dy * dy) >> 4;
      if (i > 255) continue;
      const w = prof[i];
      if (!w) continue;
      const f = (w * b) >> 8;
      maxPix(fb, x, y, (cr * f) >> 8, (cg * f) >> 8, (cb * f) >> 8);
    }
  }
}

// a world vector (Q14 components) seen through V: [right, up, depth] in Q14
function vview(V, a, b, c) {
  return [
    (V[0] * a + V[1] * b + V[2] * c) >> 14,
    (V[3] * a + V[4] * b + V[5] * c) >> 14,
    (V[6] * a + V[7] * b + V[8] * c) >> 14,
  ];
}
let PX = 0, PY = 0, PB = 0;
// a view-space point (Q4 LED) to the panel with perspective; sets PX, PY and the depth brightness PB
function persp(xs, ys, zf) {
  let zi = zf + 512;
  zi = zi < 0 ? 0 : zi > 1023 ? 1023 : zi;
  const s = PERSP[zi];
  PX = 512 + ((xs * s) >> 12);
  PY = 592 - ((ys * s) >> 12);
  PB = BRI[zi >> 3];
}

const CX16 = 512, CY16 = 592;

function drawRig(st, fb) {
  const M = chain(st);
  const colsOf = [[1, 2], [2, 1], [1, 0], [0, 2]];
  const vx = new Int32Array(41), vy = new Int32Array(41), vb = new Int32Array(41);
  for (let s = 0; s < 4; s++) {
    const pr = st.pres[s];
    if (pr <= 0) continue;
    const r = st.rad[s];
    const Mi = M[s];
    const ca = colsOf[s][0], cb = colsOf[s][1];
    const A = vview(VRIG, Mi[ca], Mi[3 + ca], Mi[6 + ca]);
    const B = vview(VRIG, Mi[cb], Mi[3 + cb], Mi[6 + cb]);
    const A0 = (r * A[0]) >> 7, A1 = (r * A[1]) >> 7, A2 = (r * A[2]) >> 7;
    const B0 = (r * B[0]) >> 7, B1 = (r * B[1]) >> 7, B2 = (r * B[2]) >> 7;
    for (let j = 0; j < 40; j++) {
      const c = COS40[j], sn = SIN40[j];
      persp((A0 * c + B0 * sn) >> 21, (A1 * c + B1 * sn) >> 21, (A2 * c + B2 * sn) >> 21);
      vx[j] = PX; vy[j] = PY; vb[j] = (PB * (pr >> 8)) >> 8;
    }
    vx[40] = vx[0]; vy[40] = vy[0]; vb[40] = vb[0];
    const col = RING_COL[s];
    for (let j = 0; j < 40; j++) lseg(fb, vx[j], vy[j], vx[j + 1], vy[j + 1], vb[j], vb[j + 1], col[0], col[1], col[2], P1WIDE, 28);
  }
  // axles and beads where a ring hangs on the next
  const stubs = (axis, rIn, rOut, bright, col) => {
    // axis: world vector in Q14; from +-rIn to +-rOut
    const v = vview(VRIG, axis[0], axis[1], axis[2]);
    for (let sgn = -1; sgn <= 1; sgn += 2) {
      persp(sgn * ((rIn * v[0]) >> 14), sgn * ((rIn * v[1]) >> 14), sgn * ((rIn * v[2]) >> 14));
      const xa = PX, ya = PY, ba = PB;
      persp(sgn * ((rOut * v[0]) >> 14), sgn * ((rOut * v[1]) >> 14), sgn * ((rOut * v[2]) >> 14));
      if (rOut !== rIn) seg(fb, xa, ya, PX, PY, (ba * bright) >> 8, (PB * bright) >> 8, 235, 240, 255, PWIDE);
      bead(fb, PX, PY, (PB * bright) >> 8, 240, 244, 255, PBEAD);
    }
  };
  const p0 = st.pres[0] >> 8, p1 = st.pres[1] >> 8, p2 = st.pres[2] >> 8, p3 = st.pres[3] >> 8;
  // ring 0 hangs on the frame along y; ring 1 hangs on ring 0 (or the frame) along its own pole
  stubs([0, 16384, 0], st.rad[0], st.rad[0], p0, 0);
  const z0 = [M[0][2], M[0][5], M[0][8]];
  stubs(z0, st.rad[1], st.rad[0] > st.rad[1] ? st.rad[0] : st.rad[1], p1, 0);
  const y1 = [M[1][1], M[1][4], M[1][7]];
  stubs(y1, st.rad[2], st.rad[1], p2, 0);
  const x2 = [M[2][0], M[2][3], M[2][6]];
  stubs(x2, st.rad[3], st.rad[2], (p3 * p2) >> 8, 0);
  // the rotor
  const t = noseAng(st);
  const c = cosq(t), s = sinq(t);
  const M3 = M[3];
  const n = [(M3[0] * c + M3[2] * s) >> 14, (M3[3] * c + M3[5] * s) >> 14, (M3[6] * c + M3[8] * s) >> 14];
  const e2 = [(M3[0] * s - M3[2] * c) >> 14, (M3[3] * s - M3[5] * c) >> 14, (M3[6] * s - M3[8] * c) >> 14];
  const e1 = [M3[1], M3[4], M3[7]];
  const ve1 = vview(VRIG, e1[0], e1[1], e1[2]);
  const ve2 = vview(VRIG, e2[0], e2[1], e2[2]);
  const vn = vview(VRIG, n[0], n[1], n[2]);
  const rho = st.rotor;
  const sp = st.spin;
  const E10 = (rho * ve1[0]) >> 7, E11 = (rho * ve1[1]) >> 7, E12 = (rho * ve1[2]) >> 7;
  const E20 = (rho * ve2[0]) >> 7, E21 = (rho * ve2[1]) >> 7, E22 = (rho * ve2[2]) >> 7;
  const rimx = new Int32Array(17), rimy = new Int32Array(17), rimb = new Int32Array(17);
  for (let j = 0; j < 16; j++) {
    const cj = COS96[j * 6], sj = SIN96[j * 6];
    persp((E10 * cj + E20 * sj) >> 21, (E11 * cj + E21 * sj) >> 21, (E12 * cj + E22 * sj) >> 21);
    rimx[j] = PX; rimy[j] = PY; rimb[j] = PB;
  }
  rimx[16] = rimx[0]; rimy[16] = rimy[0]; rimb[16] = rimb[0];
  for (let j = 0; j < 16; j++) lseg(fb, rimx[j], rimy[j], rimx[j + 1], rimy[j + 1], rimb[j], rimb[j + 1], 250, 226, 190, P1WIDE, 28);
  persp(0, 0, 0);
  const hx = PX, hy = PY, hb = PB;
  for (let j = 0; j < 4; j++) {
    const ph = (sp + j * 1073741824) >>> 0;
    const cj = cosq(ph), sj = sinq(ph);
    persp((E10 * cj + E20 * sj) >> 21, (E11 * cj + E21 * sj) >> 21, (E12 * cj + E22 * sj) >> 21);
    seg(fb, hx, hy, PX, PY, hb, PB, 230, 200, 160, PTHIN);
  }
  // the nose's last positions again, on the shell it moves over inside the inner ring, every second sample
  {
    const Ls = st.rad[3] - 24;
    let lx = 0, ly = 0, lb = 0, have = false;
    for (let a = 0; a < st.trailLen; a += 3) {
      const idx = (st.head - 1 - a) & 127;
      const v = vview(VRIG, st.trail[idx * 3], st.trail[idx * 3 + 1], st.trail[idx * 3 + 2]);
      persp((Ls * v[0]) >> 14, (Ls * v[1]) >> 14, (Ls * v[2]) >> 14);
      const ta = fl((a * 255) / st.trailLen);
      const bb = (PB * (60 + ((((255 - ta) * (255 - ta)) >> 8) * 120 >> 8))) >> 8;
      if (have) lseg(fb, lx, ly, PX, PY, lb, bb, 200 - ((200 * ta) >> 8), 255 - ((65 * ta) >> 8), 40 + ((130 * ta) >> 8), P1THIN, 28);
      lx = PX; ly = PY; lb = bb; have = true;
    }
  }
  // the shaft, pinned in the inner ring, and the nose
  const L = st.rad[3] - 24;
  persp(-((L * vn[0]) >> 14), -((L * vn[1]) >> 14), -((L * vn[2]) >> 14));
  const bx = PX, by = PY, bb = PB;
  persp((L * vn[0]) >> 14, (L * vn[1]) >> 14, (L * vn[2]) >> 14);
  seg(fb, bx, by, PX, PY, bb, PB, 240, 220, 190, PTHIN);
  bead(fb, bx, by, bb, 240, 244, 255, PBEAD);
  bead(fb, PX, PY, 255, 255, 190, 90, PHALO);
  bead(fb, PX, PY, 255, 255, 255, 255, PNOSE);
}

function drawGlobe(st, fb) {
  const GX = 32 * 16 + 8, GY = 101 * 16 + 8, G16 = 21 * 16;
  // the lit ball
  for (let j = 0; j < 45; j++)
    for (let i = 0; i < 45; i++) {
      const v = BALL[j * 45 + i];
      if (!v) continue;
      const x = 32 - 22 + i, y = 101 - 22 + j;
      const o = (y * W + x) * 3;
      fb[o] = 5 + ((v * 22) >> 8);
      fb[o + 1] = 10 + ((v * 52) >> 8);
      fb[o + 2] = 22 + ((v * 80) >> 8);
    }
  const gp = (a, b, c) => {
    const v = vview(VGLOBE, a, b, c);
    return [GX + ((G16 * v[0]) >> 14), GY - ((G16 * v[1]) >> 14), (G16 * v[2]) >> 14];
  };
  const df = (z) => 102 + fl(((336 - z) * 153) / 672);
  // the equator
  let prev = null;
  const eq = [];
  for (let j = 0; j <= 96; j++) {
    const p = gp(COS96[j % 96], SIN96[j % 96], 0);
    eq.push(p);
  }
  for (let j = 0; j < 96; j++) {
    const a = eq[j], b = eq[j + 1];
    lseg(fb, a[0], a[1], b[0], b[1], (df(a[2]) * 190) >> 8, (df(b[2]) * 190) >> 8, 110, 150, 200, P1THIN, 28);
  }
  // the comet
  const len = st.trailLen;
  let last = null;
  last = null;
  for (let a = 0; a < len; a += 2) {
    const idx = (st.head - 1 - a) & 127;
    const p = gp(st.trail[idx * 3], st.trail[idx * 3 + 1], st.trail[idx * 3 + 2]);
    if (last) {
      const ta = fl(((a - 2) * 255) / len), tb = fl((a * 255) / len);
      const ba = 110 + ((((255 - ta) * (255 - ta)) >> 8) * 145 >> 8);
      const bb = 110 + ((((255 - tb) * (255 - tb)) >> 8) * 145 >> 8);
      const cr = 200 - ((200 * ta) >> 8), cg = 255 - ((65 * ta) >> 8), cbb = 40 + ((130 * ta) >> 8);
      lseg(fb, last[0], last[1], p[0], p[1], (ba * df(last[2])) >> 8, (bb * df(p[2])) >> 8, cr, cg, cbb, P1RIB, 45);
    }
    last = p;
  }
  const hi = (st.head - 1) & 127;
  const h = gp(st.trail[hi * 3], st.trail[hi * 3 + 1], st.trail[hi * 3 + 2]);
  const hb = df(h[2]);
  bead(fb, h[0], h[1], hb, 200, 255, 60, PHALO);
  bead(fb, h[0], h[1], hb, 255, 255, 235, PBEAD);
}

export function draw(display, params) {
  if (!params.st || !params.st.ready) update(0, null, params);
  const st = params.st;
  const fb = st.fb;
  for (let i = 0; i < W * H; i++) {
    fb[i * 3] = 4;
    fb[i * 3 + 1] = 6;
    fb[i * 3 + 2] = 14;
  }
  const yaw = (334053012 + sinq(st.ph[7]) * 21845 + sinq(st.ph[8]) * 5800) >>> 0;
  VRIG = viewQ(yaw, 4516, 15749);
  VGLOBE = viewQ(yaw, 7182, 14726);
  drawGlobe(st, fb);
  drawRig(st, fb);
  for (let y = 0; y < H; y++)
    for (let x = 0; x < W; x++) {
      const i = (y * W + x) * 3;
      display.setPixel(x, y, fb[i], fb[i + 1], fb[i + 2]);
    }
}
