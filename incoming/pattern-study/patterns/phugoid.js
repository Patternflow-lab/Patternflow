// ===== Patternflow pattern =====
// Title:   Phugoid
// Family:  phugoid
// Idea:    Paper planes are thrown from the left into lanes of a dusk sky and fly Lanchester's phugoid, speed and height trading places in a slow wave that drag wears down, a throw that is too fast loops, one that is too slow stalls and tumbles, and each flight leaves a ribbon that scrolls away behind it, amber when it cruises, white when it climbs slow and rose in a stall.
// Author:  patternflow-lab
// Date:    2026-12-04
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: the phugoid, the long oscillation of a glider's speed and height (Frederick Lanchester, 1908, year from memory), in his reduced equations dv/dt = -sin(theta) - c v^2, dtheta/dt = (v^2 - cos(theta)) / v; the stall branch, the lanes and the drawing original, pattern round 345
// Round:   345
// ===============================
// @matrix 64x128
// @knobs Launch=-1..1, Drag=0..4, Trim=-1..1, Fleet=-1..1
//
// Knob 1: Launch. How fast a plane leaves the hand, as a share of the speed it glides at. At -1 the throw is 0.14 to 0.26 of the glide speed, under the stall line, so the dart tumbles nose over at once and swoops up out of the dive; at 0, the opening, each throw is drawn from 1.2 to 2.1 times, the easy swells and the ones with a sharp crest where the plane stalls; at 1 the throws are 1.7 to 3.1 times and go over the top in loops. A change takes the planes in flight out, one lane after another, and throws new ones.
// Knob 2: Drag. The drag coefficient c in the equations, 0 at 0, 0.09 at 2 (the opening) and 0.31 at 4. With none the wave never wears down; at the opening a plane glides down at about 5 degrees, the angle whose tangent is c over the lift; at 4 it is 17 degrees and the swells wear down fast. It acts on planes in flight at once.
// Knob 3: Trim. The lift a plane makes at a given speed, 0.72 times at -1, 1.38 times at 1, 1 at 0. More lift lowers the glide speed, so the same throw is relatively faster and rises higher, into loops; less lift raises it and the same throw becomes a gentle wave. It acts on planes in flight at once.
// Knob 4: Fleet. How many planes fly at once, one to a lane: 4 lanes of 32 LEDs at -1, 6 of 21 or 22 at 0.06 (the opening), 7 of 18 or 19 at 1. Fewer lanes are drawn larger, 9.6 LEDs to a unit of length against 7. A change of count throws all the planes again, each already some way into its flight, one lane to a frame.
//
// The picture. The panel is cut into lanes, a plane to each, under one dusk sky that runs from blue-violet at the top to rose at the foot, with a faint warm line for the ground at the foot of each lane and a few slow streaks of cloud. A plane is a white dart about 5 LEDs long, pointing along its heading, thrown in from the left edge. The camera follows it sideways and keeps it 44 LEDs from the left, and what it has flown scrolls away behind as a ribbon about 3 LEDs thick with a soft halo that fades over 7 s. The ribbon is amber at the glide speed, cream where the plane is slow, orange where it dives and rose while it is stalled. A flight ends on the ground or after 13 to 21 s, when the dart fades out; the next is thrown 0.25 to 1.5 s later, at a speed drawn again. Lanes keep no step with each other, so some plane is always at the start of a swell and another at its end.
//
// The model. A plane is a point with speed v, in units of the glide speed of Lanchester's reduced equations, and flight-path angle theta: dv/dt = -sin(theta) - (c + k) v^2 and dtheta/dt = (lift v^2 - cos(theta)) / v - w (1 - s) (cos(theta) + 0.12), stepped 120 times a second, theta first and v from the new theta. The stall is a switch with memory. Under 0.30 the lift s fades to 0 in 0.17 s, the drag gains k = 1, the term in w (3.0) noses the plane over and the dart spins; the lift comes back above 0.72. A floor of 0.10 on v keeps the division finite. Each throw is fitted to its lane: 9 s are flown at once to find how high the first swell goes, and the plane starts as high as lets that swell reach the top of the lane.
//
// The device twin, phugoid.h, draws the same frames. The model is integer arithmetic in Q16 with the heading in 2^32 steps a turn and a 1024-step sine read with one interpolation, the clocks count 8333 us steps, the ribbons are points set down as sprites cut from two tables, and every random number is one 32-bit draw, so a .h that calls esp_random() where this calls Math.random() matches it frame for frame.

const W = 64;
const H = 128;
const MAXL = 7;
const NT = 128; // ribbon points a lane keeps
const STEP_US = 8333;
const H16 = 643; // one 1/120 s step in the model's time unit (0.85 s), Q16
const KA = 6706733; // H16 * 65536 / 2 pi: rate in Q16 rad per unit -> heading steps (2^32 a turn), >> 16
const RLIFE = 840; // ribbon life, steps (7 s)
const LS = 32; // fields a lane has in LN

// fields of a lane in LN (the scratch lane for the fitting run is MAXL)
const F_MODE = 0, F_V = 1, F_TH = 2, F_PH = 3, F_SL = 4, F_STL = 5, F_XW = 6, F_YW = 7, F_VX = 8, F_VY = 9, F_CAM = 10,
  F_KU = 11, F_AGE = 12, F_CAP = 13, F_FADE = 14, F_REST = 15, F_RET = 16, F_END = 17, F_LX = 18, F_LY = 19, F_LT = 20, F_LNCH = 21;

const VFL = 6554, VIN = 19661, VOUT = 47186, VMAX = 235930; // 0.10, 0.30, 0.72, 3.6 of the glide speed, Q16
const WS16 = 196608, CS16 = 65536, BIAS14 = 1966, TUM16 = 524288; // nose-over 3.0, stall drag 1.0, 0.12, spin 8.0 (Q16 rad per unit)
const KF = 3858; // how fast the dart's nose follows the heading, 6 per unit, Q16 a step
const X0 = 44 * 65536; // where the camera keeps the plane, LEDs Q16
const KC = 246; // the camera's pull on the plane's place, Q16 a step
const FLOOR = 117965; // 1.8 LED, where a plane touches down
const SIDE = 4 * 65536;

const mulsh = (a, b, n) => Math.floor((a * b) / 2 ** n);
const mulr = (a, b, n) => Math.floor((a * b + 2 ** (n - 1)) / 2 ** n);

// sine in Q14, 1024 steps a turn
const SIN = new Int16Array(1024);
for (let i = 0; i < 1024; i++) SIN[i] = Math.round(Math.sin((i * 2 * Math.PI) / 1024) * 16384);
function sinq(a) {
  const u = a >>> 0, i = u >>> 22, f = (u >>> 12) & 1023;
  const s0 = SIN[i];
  return s0 + (((SIN[(i + 1) & 1023] - s0) * f) >> 10);
}
const cosq = (a) => sinq((a + 1073741824) | 0);

// the ribbon splat: weight against squared distance (Q8 LED^2 over 8), a bell 2.8 LEDs to the edge and 3 across at
// half height, and the halo round it, 3.6 LEDs to the edge (the distance over 32)
const WT = new Uint8Array(252);
for (let i = 0; i < 252; i++) WT[i] = (((2007 - 8 * i) * (2007 - 8 * i) * 240) / 4028049) | 0;
const HT = new Uint8Array(106);
for (let i = 0; i < 106; i++) HT[i] = (((3364 - 32 * i) * (3364 - 32 * i) * 84) / 11316496) | 0;
// how much of a ribbon is left at an age (8 steps to a place)
// each bell cut into sprites, for the 8 by 8 places a point can sit within an LED: the core 6 by 6, the halo 8 by 8
const SC = new Uint8Array(64 * 36), SH = new Uint8Array(64 * 64);
for (let q = 0; q < 64; q++) {
  const qx = q & 7, qy = q >> 3;
  for (let ky = 0; ky < 6; ky++)
    for (let kx = 0; kx < 6; kx++) {
      const dx = 16 * kx + 8 - (46 + 2 * qx), dy = 16 * ky + 8 - (46 + 2 * qy), d2 = dx * dx + dy * dy;
      SC[q * 36 + ky * 6 + kx] = d2 >= 2007 ? 0 : WT[d2 >> 3];
    }
  for (let ky = 0; ky < 8; ky++)
    for (let kx = 0; kx < 8; kx++) {
      const dx = 16 * kx + 8 - (59 + 2 * qx), dy = 16 * ky + 8 - (59 + 2 * qy), d2 = dx * dx + dy * dy;
      SH[q * 64 + ky * 8 + kx] = d2 >= 3364 ? 0 : HT[d2 >> 5];
    }
}
const FADE = new Uint8Array(105);
for (let i = 0; i < 105; i++) {
  const u = (i * 256 / 105) | 0;
  FADE[i] = 255 - ((255 * u * u) >> 16);
}

// colours: 12 speeds x 4 stall levels for the ribbon, then the dart in white and in rose
const PAL = new Uint8Array(64 * 3);
{
  const SP = [[0, 255, 246, 232], [3, 255, 226, 168], [5, 255, 186, 64], [8, 255, 142, 36], [11, 255, 104, 46]];
  const ROSE = [255, 72, 140];
  for (let sc = 0; sc < 12; sc++) {
    let a = 0;
    while (a < 3 && SP[a + 1][0] <= sc) a++;
    const t = (((sc - SP[a][0]) * 256) / (SP[a + 1][0] - SP[a][0])) | 0;
    for (let st = 0; st < 4; st++)
      for (let c = 0; c < 3; c++) {
        const base = SP[a][c + 1] + (((SP[a + 1][c + 1] - SP[a][c + 1]) * t) >> 8);
        PAL[(sc * 4 + st) * 3 + c] = base + (((ROSE[c] - base) * (st * 85)) >> 8);
      }
  }
  const DW = [255, 252, 240], DR = [255, 208, 224];
  for (let c = 0; c < 3; c++) {
    PAL[60 * 3 + c] = DW[c];
    PAL[61 * 3 + c] = DR[c];
  }
}

// the dusk sky, row by row
const GRAD = new Uint8Array(H * 3);
{
  const S = [[0, 12, 8, 44], [50, 46, 18, 84], [96, 100, 28, 98], [127, 178, 60, 104]];
  for (let y = 0; y < H; y++) {
    let a = 0;
    while (a < 2 && S[a + 1][0] <= y) a++;
    const t = (((y - S[a][0]) * 256) / (S[a + 1][0] - S[a][0])) | 0;
    for (let c = 0; c < 3; c++) GRAD[y * 3 + c] = S[a][c + 1] + (((S[a + 1][c + 1] - S[a][c + 1]) * t) >> 8);
  }
}

// high cloud in streaks, a strip that wraps in x (128) and in y (32), made once from a small generator
const CLOUD = new Uint8Array(128 * 32);
{
  let g = 0x2545f491;
  const nx = () => {
    g = (Math.imul(g, 1664525) + 1013904223) >>> 0;
    return g >>> 16;
  };
  for (let k = 0; k < 22; k++) {
    const cx = nx() & 127, cy = nx() & 31, rx = 9 + (nx() % 18), ry = 1 + (nx() % 3), amp = 110 + (nx() % 146);
    for (let dy = -ry; dy <= ry; dy++)
      for (let dx = -rx; dx <= rx; dx++) {
        const tx = 256 - ((dx * dx * 256 / (rx * rx)) | 0), ty = 256 - ((dy * dy * 256 / ((ry + 1) * (ry + 1))) | 0);
        const v = (((amp * tx * tx) >> 16) * ty * ty) >> 16;
        const i = ((cy + dy) & 31) * 128 + ((cx + dx) & 127);
        if (v > CLOUD[i]) CLOUD[i] = v;
      }
  }
}

// how far the ground's glow reaches up a lane, row by row from the ground line (of 256)
const GLOW = [90, 34, 26, 20, 15, 11, 8, 5, 3, 1];

// one 32-bit random draw; the twin's esp_random()
const rnd32 = () => Math.floor(Math.random() * 4294967296);

function newState() {
  return {
    ready: false, n: 0, booted: 0, tick: 4000, acc: 0,
    lam: 65536, c16: 0, lq: 4096, uq: 4096, dq: 2048, tq: 4096,
    ln: new Int32Array((MAXL + 1) * LS),
    tx: new Int32Array(MAXL * NT), ty: new Int16Array(MAXL * NT), tc: new Uint8Array(MAXL * NT), tb: new Uint16Array(MAXL * NT),
    hd: new Int32Array(MAXL), cn: new Int32Array(MAXL), r0: new Int32Array(MAXL), r1: new Int32Array(MAXL), rl: new Uint8Array(H),
    bg: new Uint8Array(H * 3), cov: new Uint8Array(W * H), col: new Uint8Array(W * H),
  };
}

// The model, stepped m steps' worth at a time. Reads and writes v, theta, the lift left (sl, Q12) and the stall
// switch of the lane at base b, and leaves the speed along and across the path (Q16 units) in F_VX and F_VY.
function phys(st, b, m) {
  const a = st.ln, h = H16 * m, ka = KA * m;
  let v = a[b + F_V], th = a[b + F_TH], sl = a[b + F_SL], stl = a[b + F_STL];
  if (!stl) {
    if (v < VIN) stl = 1;
  } else if (v > VOUT) stl = 0;
  sl = stl ? sl - 205 * m : sl + 137 * m;
  sl = sl < 0 ? 0 : sl > 4096 ? 4096 : sl;
  const cs0 = cosq(th);
  const vv = mulsh(v, v, 16);
  const lift = mulsh(mulsh(st.lam, vv, 16), sl, 12);
  let rate = Math.trunc(((lift - (cs0 << 2)) * 65536) / v);
  rate -= mulsh(mulsh(WS16, 4096 - sl, 12), cs0 + BIAS14, 14);
  th = (th + mulsh(rate, ka, 16)) | 0;
  const sn = sinq(th), cs = cosq(th);
  const dv = -(sn << 2) - mulsh(st.c16 + mulsh(CS16, 4096 - sl, 12), vv, 16);
  v += mulr(dv, h, 16);
  v = v < VFL ? VFL : v > VMAX ? VMAX : v;
  a[b + F_V] = v;
  a[b + F_TH] = th;
  a[b + F_SL] = sl;
  a[b + F_STL] = stl;
  a[b + F_VX] = mulsh(v, cs, 14);
  a[b + F_VY] = mulsh(v, sn, 14);
}

// a new plane in lane l: speed and angle drawn, fitted to the lane by flying 9 s of the throw at once
function throwPlane(st, l) {
  const a = st.ln, b = l * LS, s = MAXL * LS;
  const ra = rnd32() >>> 16, rb = rnd32() >>> 16, rc = rnd32() >>> 16, rd = rnd32() >>> 16;
  // the centre of the throw: 0.2 of the glide speed at Launch -1, 1.55 at 0, 2.35 at 1
  const lq = st.lq;
  const v0c = lq < 4096 ? 108134 - (((4096 - lq) * 95027) >> 12) : 108134 + (((lq - 4096) * 49152) >> 12);
  const v0 = mulsh(v0c, 47186 + ((ra * 36700) >> 16), 16);
  const th0 = -59652323 + rb * 5097;
  a[s + F_V] = v0;
  a[s + F_TH] = th0;
  a[s + F_SL] = 4096;
  a[s + F_STL] = 0;
  let y = 0, ymax = 0, ymin = 0;
  for (let i = 0; i < 360; i++) {
    phys(st, s, 3);
    y += mulsh(a[s + F_VY], H16 * 3, 16);
    if (y > ymax) ymax = y;
    if (y < ymin) ymin = y;
  }
  const hl = st.r1[l] - st.r0[l] + 1;
  const un = 458752 + 56797 * (7 - st.n); // LEDs to a unit of length: 7 with 7 lanes, 9.6 with 4
  const room = (hl - 5) * 65536;
  let uf = un;
  const rise = mulsh(ymax, un, 16);
  if (rise > room) uf = Math.floor((un * room) / rise);
  a[b + F_MODE] = 1;
  a[b + F_V] = v0;
  a[b + F_TH] = th0;
  a[b + F_PH] = th0;
  a[b + F_SL] = 4096;
  a[b + F_STL] = 0;
  a[b + F_XW] = a[b + F_CAM] - SIDE;
  // as high as lets the first swell reach the top of the lane, or lower by a draw, but never so low that the first 9 s touch down
  const hi = hl * 65536 - 209715 - mulsh(ymax, uf, 16);
  let lo = 196608 - mulsh(ymin, uf, 16);
  lo = lo > hi ? hi : lo;
  a[b + F_YW] = lo + mulsh(hi - lo, 20000 + ((rd * 45535) >> 16), 16);
  a[b + F_KU] = mulsh(uf, H16, 16);
  a[b + F_AGE] = 0;
  a[b + F_CAP] = 1560 + ((rc * 960) >> 16);
  a[b + F_FADE] = 255;
  a[b + F_RET] = 0;
  a[b + F_END] = 0;
  a[b + F_LX] = a[b + F_XW];
  a[b + F_LY] = a[b + F_YW];
  a[b + F_LT] = st.tick;
  a[b + F_LNCH] = lq;
}

function pushPoint(st, l, b) {
  const a = st.ln, i = l * NT + st.hd[l];
  const v = a[b + F_V], sl = a[b + F_SL];
  let sc = ((v - 19661) * 11) / 111411 | 0;
  sc = sc < 0 ? 0 : sc > 11 ? 11 : sc;
  const stl = ((4096 - sl) * 3 + 2048) >> 12;
  st.tx[i] = a[b + F_XW] >> 8;
  const y = a[b + F_YW] >> 8;
  st.ty[i] = y < 0 ? 0 : y > 20000 ? 20000 : y;
  st.tc[i] = sc * 4 + stl;
  st.tb[i] = st.tick & 0xffff;
  st.hd[l] = (st.hd[l] + 1) & (NT - 1);
  if (st.cn[l] < NT) st.cn[l]++;
}

function stepLane(st, l) {
  const a = st.ln, b = l * LS, m = a[b + F_MODE];
  if (a[b + F_CAM] >= 1073741824) {
    // the world's x is a 32-bit number: every 77 minutes or so it is moved back by 2^30 with all that stands in it
    a[b + F_CAM] -= 1073741824;
    a[b + F_XW] -= 1073741824;
    a[b + F_LX] -= 1073741824;
    for (let i = l * NT; i < l * NT + NT; i++) st.tx[i] -= 4194304;
  }
  if (m === 0) {
    a[b + F_CAM] += a[b + F_KU];
    if (--a[b + F_REST] <= 0) throwPlane(st, l);
    return;
  }
  if (m === 2) {
    a[b + F_CAM] += a[b + F_KU];
    a[b + F_FADE] -= 4;
    if (a[b + F_FADE] <= 0) {
      a[b + F_MODE] = 0;
      a[b + F_REST] = 30 + (((rnd32() >>> 16) * 150) >> 16);
    }
    return;
  }
  phys(st, b, 1);
  const sl = a[b + F_SL], ku = a[b + F_KU];
  // the dart's nose follows the heading, and spins while the lift is gone
  const diff = (a[b + F_TH] - a[b + F_PH]) | 0;
  a[b + F_PH] = (a[b + F_PH] + mulsh(mulsh(diff, KF, 16), sl, 12) - mulsh(mulsh(TUM16, 4096 - sl, 12), KA, 16)) | 0;
  a[b + F_XW] += mulsh(a[b + F_VX], ku, 16);
  a[b + F_YW] += mulsh(a[b + F_VY], ku, 16);
  // the camera keeps pace with the glide and leans on the plane's place
  let dc = ku + mulsh(a[b + F_XW] - a[b + F_CAM] - X0, KC, 16);
  dc = dc < 0 ? 0 : dc;
  a[b + F_CAM] += dc;
  const dx = Math.abs(a[b + F_XW] - a[b + F_LX]), dy = Math.abs(a[b + F_YW] - a[b + F_LY]);
  if ((dx > dy ? dx + (dy >> 1) : dy + (dx >> 1)) >= 65536 || st.tick - a[b + F_LT] >= 12) {
    pushPoint(st, l, b);
    a[b + F_LX] = a[b + F_XW];
    a[b + F_LY] = a[b + F_YW];
    a[b + F_LT] = st.tick;
  }
  a[b + F_AGE]++;
  if (a[b + F_YW] <= FLOOR) {
    a[b + F_YW] = FLOOR;
    a[b + F_MODE] = 2;
    return;
  }
  if (a[b + F_RET] > 0 && --a[b + F_RET] === 0) a[b + F_END] = 1;
  if (a[b + F_AGE] >= a[b + F_CAP] || a[b + F_XW] - a[b + F_CAM] < -10 * 65536) a[b + F_END] = 1;
  if (a[b + F_END]) {
    a[b + F_FADE] -= 5;
    if (a[b + F_FADE] <= 0) {
      a[b + F_MODE] = 0;
      a[b + F_REST] = 30 + (((rnd32() >>> 16) * 150) >> 16);
    }
  }
}

// the lanes, the ground lines, and every plane already some way into its flight
function layout(st, n) {
  st.n = n;
  for (let l = 0; l < n; l++) {
    st.r0[l] = Math.floor((l * H) / n);
    st.r1[l] = Math.floor(((l + 1) * H) / n) - 1;
  }
  for (let l = 0; l < n; l++) for (let y = st.r0[l]; y <= st.r1[l]; y++) st.rl[y] = l;
  st.bg.set(GRAD);
  for (let l = 0; l < n; l++)
    for (let d = 0; d < GLOW.length; d++) {
      const row = st.r1[l] - d;
      if (row < st.r0[l]) break;
      for (let c = 0; c < 3; c++) {
        const f = [255, 150, 110][c], p = row * 3 + c;
        st.bg[p] += ((f - st.bg[p]) * GLOW[d]) >> 8;
      }
    }
  st.booted = 0;
  st.acc = 0;
  st.ready = true;
}

// one lane, thrown and flown some way (0.5 to 6.5 s) into its flight, a lane to each update so that no frame is long
function bootLane(st, l) {
  const a = st.ln, b = l * LS, t0 = st.tick;
  a.fill(0, b, b + LS);
  st.hd[l] = 0;
  st.cn[l] = 0;
  throwPlane(st, l);
  const steps = 60 + (((rnd32() >>> 16) * 640) >> 16);
  st.tick = t0 - steps;
  for (let k = 0; k < steps; k++) {
    st.tick++;
    stepLane(st, l);
  }
  st.tick = t0;
}

export function setup(params) {
  params.st = newState();
}

export function update(dt, input, params) {
  if (!params.st) params.st = newState();
  const st = params.st;
  const kv = (input && input.knobValues) || [0, 2, 0, 0.06];
  const clamp = (x, lo, hi) => (x < lo ? lo : x > hi ? hi : x);
  st.lq = Math.floor((clamp(kv[0], -1, 1) + 1) * 4096 + 0.5);
  st.dq = Math.floor(clamp(kv[1], 0, 4) * 1024 + 0.5);
  st.tq = Math.floor((clamp(kv[2], -1, 1) + 1) * 4096 + 0.5);
  const n = 4 + Math.floor((clamp(kv[3], -1, 1) + 1) * 1.5 + 0.5);
  st.c16 = ((st.dq * st.dq * 9) >> 13) + ((st.dq * 524) >> 10);
  st.lam = st.tq >= 4096 ? 65536 + (((st.tq - 4096) * 24904) >> 12) : 65536 - (((4096 - st.tq) * 18350) >> 12);
  if (!st.ready || n !== st.n) layout(st, n);
  if (st.booted < st.n) bootLane(st, st.booted++);
  const a = st.ln;
  // a Launch that has moved takes the planes in flight out, one lane after another
  for (let l = 0; l < st.booted; l++) {
    const b = l * LS;
    if (a[b + F_MODE] === 1 && !a[b + F_END] && a[b + F_RET] === 0 && Math.abs(a[b + F_LNCH] - st.lq) > 600) a[b + F_RET] = 36 + 30 * l;
  }
  st.acc += Math.round(dt * 1e6);
  while (st.acc >= STEP_US) {
    st.acc -= STEP_US;
    st.tick++;
    for (let l = 0; l < st.booted; l++) stepLane(st, l);
  }
}

// a dart at (sx, sy) in Q4 LEDs, pointing along heading ph, into lane rows r0..r1
function drawDart(st, sx, sy, ph, r0, r1, alpha, idx) {
  const c = cosq(ph), s = sinq(ph);
  const px0 = (sx >> 4) - 4, py0 = (sy >> 4) - 4;
  for (let py = py0; py <= py0 + 8; py++) {
    if (py < r0 || py > r1) continue;
    for (let px = px0; px <= px0 + 8; px++) {
      if (px < 0 || px >= W) continue;
      const wx = px * 16 + 8 - sx, wy = sy - (py * 16 + 8);
      const u = (wx * c + wy * s) >> 14, w = (-wx * s + wy * c) >> 14;
      const aw = w < 0 ? -w : w;
      // eight times the distance inside the front edges and the back edge, in Q4 LEDs
      let mg = 3 * (48 - u) - 8 * aw;
      const m2 = 8 * (u + 40);
      if (m2 < mg) mg = m2;
      let cv = 128 + 2 * mg;
      cv = cv < 0 ? 0 : cv > 255 ? 255 : cv;
      cv = (cv * alpha) >> 8;
      const p = py * W + px;
      if (cv >= st.cov[p] && cv > 0) {
        st.cov[p] = cv;
        st.col[p] = idx;
      }
    }
  }
}

// a sprite of n by n LEDs set down with its corner at (x, y) in Q4, kept inside the lane rows r0..r1
function splat(st, sp, n, x, y, al, idx, r0, r1) {
  const px0 = x >> 4, py0 = y >> 4, cov = st.cov, col = st.col;
  const kx0 = px0 < 0 ? -px0 : 0, kx1 = px0 > W - n ? W - px0 : n;
  const ky0 = py0 < r0 ? r0 - py0 : 0, ky1 = py0 + n > r1 + 1 ? r1 + 1 - py0 : n;
  const base = ((((y & 15) >> 1) << 3) | ((x & 15) >> 1)) * n * n;
  for (let ky = ky0; ky < ky1; ky++) {
    const row = (py0 + ky) * W + px0, s0 = base + ky * n;
    for (let kx = kx0; kx < kx1; kx++) {
      const v = (sp[s0 + kx] * al) >> 8;
      if (v > cov[row + kx]) {
        cov[row + kx] = v;
        col[row + kx] = idx;
      }
    }
  }
}

export function draw(display, params) {
  if (!params.st || !params.st.ready) update(0, null, params);
  const st = params.st, a = st.ln;
  st.cov.fill(0);
  for (let pass = 0; pass < 2; pass++)
  for (let l = 0; l < st.booted; l++) {
    const b = l * LS, r0 = st.r0[l], r1 = st.r1[l], cam = a[b + F_CAM] >> 8;
    let i = st.hd[l];
    for (let k = 0; k < st.cn[l]; k++) {
      i = (i - 1) & (NT - 1);
      const j = l * NT + i;
      const age = (st.tick - st.tb[j]) & 0xffff;
      if (age >= RLIFE) break;
      const sx = (st.tx[j] - cam) >> 4;
      if (sx < -48 || sx > (W + 3) * 16) continue;
      const sy = (r1 + 1) * 16 - (st.ty[j] >> 4);
      let al = FADE[age >> 3];
      if (age < 24) al = (al * age) / 24 | 0;
      const idx = st.tc[j];
      if (pass === 0) {
        if (k % 3) continue;
        splat(st, SH, 8, sx - 58, sy - 58, al, idx, r0, r1);
        continue;
      }
      splat(st, SC, 6, sx - 45, sy - 45, al, idx, r0, r1);
    }
  }
  for (let l = 0; l < st.booted; l++) {
    const b = l * LS, md = a[b + F_MODE];
    if (md === 0) continue;
    const sx = (a[b + F_XW] - a[b + F_CAM]) >> 12;
    if (sx < -80 || sx > (W + 5) * 16) continue;
    const sy = (st.r1[l] + 1) * 16 - (a[b + F_YW] >> 12);
    const tumble = 4096 - a[b + F_SL] > 1500;
    drawDart(st, sx, sy, md === 2 ? a[b + F_TH] : a[b + F_PH], st.r0[l], st.r1[l], a[b + F_FADE], tumble ? 61 : 60);
  }
  const bg = st.bg, cov = st.cov, col = st.col;
  for (let y = 0; y < H; y++) {
    const l = st.rl[y], off = a[l * LS + F_CAM] >> 18, crow = ((y - st.r0[l] + 5 * l) & 31) * 128;
    const r0 = bg[y * 3], g0 = bg[y * 3 + 1], b0 = bg[y * 3 + 2];
    for (let x = 0; x < W; x++) {
      const p = y * W + x, c = cov[p], cl = (CLOUD[crow + ((x + off) & 127)] * 56) >> 8;
      if (c === 0 && cl === 0) {
        display.setPixel(x, y, r0, g0, b0);
        continue;
      }
      // the sky here, with a streak of cloud over it
      const br = r0 + (((255 - r0) * cl) >> 8), bgc = g0 + (((170 - g0) * cl) >> 8), bb = b0 + (((200 - b0) * cl) >> 8);
      if (c === 0) {
        display.setPixel(x, y, br, bgc, bb);
      } else {
        const k = col[p] * 3, c2 = c + (c >> 7);
        display.setPixel(x, y, br + (((PAL[k] - br) * c2) >> 8), bgc + (((PAL[k + 1] - bgc) * c2) >> 8), bb + (((PAL[k + 2] - bb) * c2) >> 8));
      }
    }
  }
}
