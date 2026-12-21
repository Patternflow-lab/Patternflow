// ===== Patternflow pattern =====
// Title:   Pond Skaters
// Family:  dimplelens
// Idea:    Water striders row across a sunlit shallow and are seen only on the bottom, where the dimple each foot presses into the surface throws a dark disc ringed with light, so every insect is a cluster of six shadows that surges with each stroke of its middle legs, sends rings of light out from its oars and gathers with the others on anything that falls in and struggles.
// Author:  patternflow-lab
// Date:    2026-12-14
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: the bright-rimmed shadows that water striders' leg dimples throw on the bottom of shallow water, each dimple bending the sunlight aside like a small diverging lens; the rowing stroke of the middle legs after Hu, Chan and Bush, The hydrodynamics of water strider locomotion (Nature, 2003); original code, pattern round 488
// Round:   488
// ===============================
// @matrix 64x128
// @knobs Skaters=-1..1, Dimple=0..4, Chop=-1..1, Prey=-1..1
//
// Knob 1: Skaters. How many striders share the water: three at -1, nine at the opening, sixteen at 1; a new one lands with a ring and one that goes takes off with another, so turning it never makes a shadow pop.
// Knob 2: Dimple. How hard each foot presses on the surface: at 0 the shadows are small grey dots with a faint rim, at the opening dark discs ringed with light, at 4 wide black pools with a hot bright rim, the feet nearly through the skin.
// Knob 3: Chop. Wind on the water: at -1 glassy calm and the floor lies evenly lit under the shadows, at the opening a soft web of light drifts over it, at 1 a sharp bright net races across and the gusts come harder.
// Knob 4: Prey. How often an insect falls in: never at -1, so the striders keep their distance; about every fifteen seconds at the opening; about every two seconds at 1, when the water is full of struggling insects and the striders crowd round them.
//
// What the picture is. The sandy bottom of a clear shallow under a high sun, seen from above. The water itself is invisible; what shows is how it bends the light. Small waves gather the sunlight into a moving web, and each foot of a strider presses a dimple into the surface that throws the light outward, a dark disc with a bright rim on the bottom below. A strider is six of them, the two short front feet, the two long middle legs it rows with and the two hind legs it steers with, with the faint spindle of its body between. It rows in strokes: the middle feet hold still on the water while the body surges forward, they press deeper and shed a ring from each foot, then swing forward and it glides to a stop. Striders keep apart, and one that comes too close to another turns and rows away. When an insect falls in, its struggling sends rings out across the water and the striders within reach row toward it. Only the nearest goes all the way in; it holds the insect and feeds while the others circle a little way off until it is gone. Now and then a gust roughens the water and the web of light sharpens and runs.
// The model. Everything is integers, 60 steps a second. Positions are in 256ths of an LED. What lights the bottom is the curvature of the surface: the light there is 1 / (1 + D lap h), where lap h is the Laplacian of the surface height, so a hollow throws the light aside and a crest gathers it. The waves are five travelling sines whose Laplacian is summed on a grid of every other LED and spread between its points row by row; each dimple adds the Laplacian of a Gaussian hollow from a baked table; each ring adds a wave packet a baked table gives by distance from its centre, its height falling with age and spread. A table turns 1 + D lap h into brightness and folds it back where the light crosses over. The striders are a little rowing model: a stroke adds its push over six steps, drag takes 8% of the speed each step, and the heading turns toward a wanted direction made of a random wander, the panel's edges, the nearest strider and the nearest insect. Before the first frame the water runs for fifteen seconds.

const W = 64;
const H = 128;
const N = W * H;
const TICK = 16667; // microseconds a step, 60 a second
const PRESTEPS = 900; // steps run before the first frame
const NS = 16; // striders at most
const NP = 6; // fallen insects at most
const NR = 64; // rings at most
const COUNTS = [3, 4, 5, 7, 9, 11, 12, 14, 16, 16];
const PRATE = [0, 6, 14, 30, 60, 110, 190, 320, 520, 520]; // insects a step in 65536ths, by Prey
const NW = 5;
const WK = [2114, 2849, 3855, 5041, 1598]; // wave numbers, 65536ths of a turn an LED: 31, 23, 17, 13 and 41 LEDs long
const WOM = [423, 475, 578, 672, 373]; // their phase steps, 65536ths of a turn a step
const WOFF = [-587, -228, 65, 358, 684]; // their headings off the wind, 4096ths of a turn
const WAMP = [62, 56, 50, 40, 46]; // their curvature at full chop, 256ths
const RV = 45; // a ring grows 45/8 sixteenths of an LED a step, 21 LEDs a second
const RLIFE = 50; // steps a ring lasts
const DRAG = 236; // speed kept a step, 256ths
const LEGD = 170; // a leg's shadow on the curvature, 256ths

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

// exp(-i/64) in Q12, i = 0..767, by repeated multiplication in Q24
const EX = new Int32Array(768);
{
  let e = 16777216;
  for (let i = 0; i < 768; i++) {
    EX[i] = e >> 12;
    e = Math.floor((e * 16517109) / 16777216);
  }
}

// the Laplacian of a Gaussian hollow, (1 - u) e^-u for u = r^2 / sigma^2 in 64ths, Q12, eased to 0 from 2.25 to 2.5 sigma
const DSH = new Int32Array(400);
for (let u = 0; u < 400; u++) {
  DSH[u] = ((64 - u) * EX[u]) >> 6;
  if (u > 324) DSH[u] = (DSH[u] * (400 - u)) / 76 | 0;
}

// a ring's wave packet across its crest, d in 16ths of an LED from -40 to 40, Q12
const RB = 40;
const RP = new Int32Array(2 * RB + 1);
for (let i = 0; i <= RB; i++) {
  const s = SIN[Math.floor((i * 4096) / 72) & 4095];
  const g = EX[(i * i) >> 3];
  RP[RB + i] = (s * g) >> 14;
  RP[RB - i] = -RP[RB + i];
}

// a ring's height by age: decay with a time constant of 40 steps, spread as it grows, and a fade over its last 16
const RA = new Int32Array(RLIFE);
for (let a = 0; a < RLIFE; a++) {
  const r4 = 24 + ((a * RV) >> 3);
  const sp = isqrt(Math.floor(1610612736 / (96 + r4))); // 4096 sqrt(96 / (96 + r4)), r4 in 16ths
  RA[a] = (EX[Math.floor((a * 8) / 5)] * sp) >> 12;
  if (a > RLIFE - 16) RA[a] = (RA[a] * ((RLIFE - a) << 4)) >> 8;
}
const RT = new Int32Array(512); // one ring's push on the curvature, by squared distance in whole LEDs

// square roots in 16ths of an LED, by the square in whole LEDs
const NSQ = 2304;
const SQ = new Int32Array(NSQ + 1);
for (let i = 0; i <= NSQ; i++) SQ[i] = isqrt(i * 256);

// 1 + D lap h, offset by 512 in 256ths, to brightness in 256ths; folded where the light crosses over
const RECIP = new Int32Array(2048);
for (let q = 0; q < 2048; q++) {
  const c = q - 512;
  let b = c >= 46 ? Math.floor(65536 / c) : Math.floor(65536 / (92 - c));
  if (b > 1280) b = 1280;
  RECIP[q] = b;
}

// light on the sand by brightness/4: sky plus sun on the albedo, and a warm white on the hottest lines
const AMB = [14, 24, 40];
const SUN = [256, 240, 200];
const HOT = [255, 236, 190];
const LR = [new Int32Array(321), new Int32Array(321), new Int32Array(321)];
const ADD = [new Int32Array(321), new Int32Array(321), new Int32Array(321)];
for (let b = 0; b <= 320; b++)
  for (let c = 0; c < 3; c++) {
    LR[c][b] = AMB[c] + ((SUN[c] * b) >> 6);
    ADD[c][b] = b > 96 ? ((b - 96) * HOT[c] * 140) >> 16 : 0;
  }

// the body's spindle: its shade by the squared distance across it in 256ths, added to the curvature
const BODY = new Int32Array(257);
for (let e = 0; e <= 256; e++) BODY[e] = ((256 - e) * 218) >> 8;

const LAP = new Int32Array(N); // the surface's curvature this frame and the shade of bodies, 256ths
const GW = W / 2 + 1; // the waves are summed at every second LED and filled in between
const GH = H / 2 + 1;
const WG = new Int32Array(GW * GH);
const WT = new Int32Array(GW);
const WROW = new Int32Array(W); // the waves' curvature along one row
const ALB = new Uint8Array(N * 3); // the sand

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

function hash2(x, y) {
  let h = (Math.imul(x, 374761393) + Math.imul(y, 668265263)) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  h ^= h >>> 16;
  return h >>> 0;
}

// value noise, 0..255, cells of s LEDs
function vnoise(x, y, s, salt) {
  const ix = Math.floor(x / s);
  const iy = Math.floor(y / s);
  let fx = Math.floor(((x - ix * s) * 256) / s);
  let fy = Math.floor(((y - iy * s) * 256) / s);
  fx = (fx * fx * (768 - 2 * fx)) >> 16;
  fy = (fy * fy * (768 - 2 * fy)) >> 16;
  const a = hash2(ix + salt, iy) >>> 24;
  const b = hash2(ix + 1 + salt, iy) >>> 24;
  const c = hash2(ix + salt, iy + 1) >>> 24;
  const d = hash2(ix + 1 + salt, iy + 1) >>> 24;
  const top = a + (((b - a) * fx) >> 8);
  const bot = c + (((d - c) * fx) >> 8);
  return top + (((bot - top) * fy) >> 8);
}

// the sand: mottled, faintly rippled, strewn with pebbles
function makeFloor() {
  for (let y = 0; y < H; y++)
    for (let x = 0; x < W; x++) {
      const m = (vnoise(x, y, 19, 11) * 5 + vnoise(x, y, 7, 57) * 3) >> 3;
      let t = 206 + ((m * 56) >> 8);
      const rip = SIN[(x * 90 + y * 300 + m * 6) & 4095];
      t += rip >> 11;
      // pebbles on a jittered grid of 10 LEDs
      const cx = Math.floor(x / 10);
      const cy = Math.floor(y / 10);
      for (let j = -1; j <= 1; j++)
        for (let i = -1; i <= 1; i++) {
          const h = hash2(cx + i + 301, cy + j + 77);
          if ((h & 255) > 56) continue;
          const px = (cx + i) * 160 + ((h >>> 8) & 127) + 16;
          const py = (cy + j) * 160 + ((h >>> 15) & 127) + 16;
          const pr = 26 + ((h >>> 22) & 31); // radius in 16ths
          const dx = x * 16 + 8 - px;
          const dy = y * 16 + 8 - py;
          const d2 = dx * dx + dy * dy;
          if (d2 >= pr * pr) continue;
          const e = 256 - Math.floor((d2 * 256) / (pr * pr));
          const tone = (h >>> 27) & 1 ? 222 : 284;
          const k = e > 96 ? 256 : Math.floor((e * 256) / 96);
          t = (t * (256 - ((k * (256 - tone)) >> 8))) >> 8;
        }
      const k = (y * W + x) * 3;
      ALB[k] = Math.min(255, (170 * t) >> 8);
      ALB[k + 1] = Math.min(255, (146 * t) >> 8);
      ALB[k + 2] = Math.min(255, (108 * t) >> 8);
    }
}

// -------- the water and its striders --------

function newState() {
  return {
    init: false,
    seed: 1,
    tacc: 0,
    t: 0, // steps, kept below 2^24 so the slow wind never jumps
    k1: 0,
    k2: 4096,
    k3: 0,
    k4: 246,
    cc: 0, // steps until the next lands or takes off
    // striders
    on: new Int32Array(NS), // 1 on the water
    fade: new Int32Array(NS), // 256ths, rising as it lands and falling as it leaves
    leave: new Int32Array(NS),
    x: new Int32Array(NS), // body centre, 256ths of an LED
    y: new Int32Array(NS),
    a: new Int32Array(NS), // heading, 4096ths of a turn
    vx: new Int32Array(NS), // 256ths of an LED a step
    vy: new Int32Array(NS),
    dx: new Int32Array(NS), // the way it wants to go, 256ths
    dy: new Int32Array(NS),
    cool: new Int32Array(NS), // steps to its next stroke
    ph: new Int32Array(NS), // 0 gliding, 1-6 stroking, 7-18 swinging the oars forward
    pw: new Int32Array(NS), // this stroke's push a step
    size: new Int32Array(NS), // 256ths
    mx0: new Int32Array(NS), // where its middle feet hold the water during a stroke
    my0: new Int32Array(NS),
    mx1: new Int32Array(NS),
    my1: new Int32Array(NS),
    hold: new Int32Array(NS), // the insect it holds, or -1
    feed: new Int32Array(NS),
    // fallen insects
    ps: new Int32Array(NP), // 0 none, 1 struggling, 2 held
    px: new Int32Array(NP),
    py: new Int32Array(NP),
    life: new Int32Array(NP),
    en: new Int32Array(NP), // its strength, 256ths
    rt: new Int32Array(NP), // steps to its next kick
    who: new Int32Array(NP),
    jx: new Int32Array(NP * 4), // its legs' twitch
    jy: new Int32Array(NP * 4),
    // rings
    ra: new Int32Array(NR), // age in steps, -1 none
    rx: new Int32Array(NR),
    ry: new Int32Array(NR),
    rh: new Int32Array(NR), // height, 256ths
    // wind and waves
    wph: new Int32Array(NW), // 65536ths of a turn
    gust: 0, // 256ths
    gs: 0, // 0 calm, 1 rising, 2 holding, 3 falling
    gt: 0,
  };
}

function readKnobs(st, kv) {
  st.k1 = Math.max(-4096, Math.min(4096, Math.floor(kv[0] * 4096)));
  st.k2 = Math.max(0, Math.min(8192, Math.floor(kv[1] * 2048)));
  st.k3 = Math.max(-4096, Math.min(4096, Math.floor(kv[2] * 4096)));
  st.k4 = Math.max(-4096, Math.min(4096, Math.floor(kv[3] * 4096)));
}

const countOf = (st) => COUNTS[((st.k1 + 4096) * 9) >> 13];
const sigOf = (st) => 11 + ((st.k2 * 35) >> 13); // a big dimple's radius, 16ths of an LED
const ampOf = (st) => 60 + ((st.k2 * 2300) >> 13); // its curvature in the middle, 256ths
function chopOf(st) {
  const q = (st.k3 + 4096) >> 4; // 0..512
  return 16 + ((q * q * 3) >> 11);
}
function preyRate(st) {
  const q = st.k4 + 4096;
  const i = q >> 10;
  return PRATE[i] + (((PRATE[i + 1] - PRATE[i]) * (q & 1023)) >> 10);
}
const windOf = (st) =>
  (1024 + ((SIN[((st.t * 7) >> 4) & 4095] * 340) >> 14) + ((SIN[((st.t * 11) >> 5) & 4095] * 220) >> 14)) & 4095;

function ring(st, x, y, h) {
  let k = -1;
  for (let i = 0; i < NR; i++)
    if (st.ra[i] < 0) {
      k = i;
      break;
    }
  if (k < 0) {
    k = 0;
    for (let i = 1; i < NR; i++) if (st.ra[i] > st.ra[k]) k = i;
  }
  st.ra[k] = 0;
  st.rx[k] = x;
  st.ry[k] = y;
  st.rh[k] = h;
}

// a point on a strider's body, f forward and l to its left in 16ths of an LED at size 256
let FX = 0;
let FY = 0;
function onBody(st, i, f, l) {
  const c = SIN[(st.a[i] + 1024) & 4095];
  const s = SIN[st.a[i]];
  const fs = (f * st.size[i]) >> 8;
  const ls = (l * st.size[i]) >> 8;
  FX = st.x[i] + ((fs * c - ls * s) >> 10);
  FY = st.y[i] + ((fs * s + ls * c) >> 10);
}

function land(st, i) {
  st.on[i] = 1;
  st.fade[i] = 0;
  st.leave[i] = 0;
  st.x[i] = 2048 + rndInt(st, 12288);
  st.y[i] = 2560 + rndInt(st, 27648);
  st.a[i] = rndInt(st, 4096);
  st.vx[i] = 0;
  st.vy[i] = 0;
  st.dx[i] = SIN[(st.a[i] + 1024) & 4095] >> 6;
  st.dy[i] = SIN[st.a[i]] >> 6;
  st.cool[i] = 10 + rndInt(st, 60);
  st.ph[i] = 0;
  st.pw[i] = 0;
  st.size[i] = 216 + rndInt(st, 64);
  st.hold[i] = -1;
  st.feed[i] = 0;
}

function stroke(st, i) {
  const x = st.x[i];
  const y = st.y[i];
  const wa = (st.a[i] + rndInt(st, 1121) - 560) & 4095;
  let dx = SIN[(wa + 1024) & 4095] >> 6;
  let dy = SIN[wa] >> 6;
  let cool = 40 + rndInt(st, 50);
  let pow = 150 + rndInt(st, 60);
  // the edges of the panel push it back in
  if (x < 3584) dx += (3584 - x) >> 4;
  if (x > 12800) dx -= (x - 12800) >> 4;
  if (y < 4096) dy += (4096 - y) >> 4;
  if (y > 28672) dy -= (y - 28672) >> 4;
  // it rows away from the nearest strider within 20 LEDs
  let nb = -1;
  let nd = 26214400;
  for (let j = 0; j < NS; j++) {
    if (j === i || !st.on[j] || st.leave[j]) continue;
    const ex = st.x[j] - x;
    const ey = st.y[j] - y;
    const d2 = ex * ex + ey * ey;
    if (d2 < nd) {
      nd = d2;
      nb = j;
    }
  }
  if (nb >= 0) {
    const len = Math.max(1, isqrt(nd));
    const ux = (((st.x[nb] - x) * 256) / len) | 0;
    const uy = (((st.y[nb] - y) * 256) / len) | 0;
    const w = (5120 - len) >> 3;
    dx -= (ux * w) >> 8;
    dy -= (uy * w) >> 8;
    cool = 14 + rndInt(st, 12);
    pow += 40;
  }
  // toward the nearest struggling insect within 64 LEDs, all the way only for the strider nearest
  // it, the others keeping 14 LEDs off and circling; one another holds draws those within 30
  let nk = -1;
  let nh = -1;
  nd = 268435456;
  let hd = 58982400;
  for (let k = 0; k < NP; k++) {
    if (!st.ps[k] || st.who[k] === i) continue;
    const ex = st.px[k] - x;
    const ey = st.py[k] - y;
    const d2 = ex * ex + ey * ey;
    if (st.ps[k] === 1 && d2 < nd) {
      nd = d2;
      nk = k;
    } else if (st.ps[k] === 2 && d2 < hd) {
      hd = d2;
      nh = k;
    }
  }
  if (nk >= 0) {
    let first = true;
    for (let j = 0; j < NS && first; j++) {
      if (j === i || !st.on[j] || st.leave[j] || st.hold[j] >= 0) continue;
      const ex = st.px[nk] - st.x[j];
      const ey = st.py[nk] - st.y[j];
      if (ex * ex + ey * ey < nd) first = false;
    }
    const len = Math.max(1, isqrt(nd));
    const ux = (((st.px[nk] - x) * 256) / len) | 0;
    const uy = (((st.py[nk] - y) * 256) / len) | 0;
    if (first) {
      dx += ux * 3;
      dy += uy * 3;
    } else if (len < 3584) {
      dx += (uy - ux) >> 1;
      dy -= (ux + uy) >> 1;
    } else {
      dx += ux;
      dy += uy;
    }
    cool = 18 + rndInt(st, 14);
  } else if (nh >= 0) {
    const len = Math.max(1, isqrt(hd));
    const ux = (((st.px[nh] - x) * 256) / len) | 0;
    const uy = (((st.py[nh] - y) * 256) / len) | 0;
    if (len < 3072) {
      dx += (uy - ux) >> 1;
      dy -= (ux + uy) >> 1;
    } else {
      dx += ux;
      dy += uy;
    }
  }
  const len = Math.max(1, isqrt(dx * dx + dy * dy));
  st.dx[i] = ((dx * 256) / len) | 0;
  st.dy[i] = ((dy * 256) / len) | 0;
  st.cool[i] = cool;
  st.ph[i] = 1;
  st.pw[i] = (((pow * st.size[i]) >> 8) * 43) >> 8;
  onBody(st, i, 8, 152);
  st.mx0[i] = FX;
  st.my0[i] = FY;
  onBody(st, i, 8, -152);
  st.mx1[i] = FX;
  st.my1[i] = FY;
  const h = ((120 + (pow >> 1)) * (64 + ((st.k2 * 3) >> 6))) >> 8; // a foot pressed deeper throws a bigger wave
  ring(st, st.mx0[i], st.my0[i], h);
  ring(st, st.mx1[i], st.my1[i], h);
}

function stepStrider(st, i, drift) {
  if (st.leave[i]) {
    st.fade[i] -= 6;
    if (st.fade[i] <= 0) {
      st.on[i] = 0;
      st.leave[i] = 0;
      st.fade[i] = 0;
      return;
    }
  } else if (st.fade[i] < 256) st.fade[i] = Math.min(256, st.fade[i] + 6);
  let a = st.a[i];
  const c = SIN[(a + 1024) & 4095];
  const s = SIN[a];
  if (st.hold[i] >= 0) {
    // feeding: it drifts and turns a little with its catch
    a += (st.hold[i] & 1) * 2 - 1;
    st.feed[i]--;
    if (st.feed[i] <= 0) {
      const k = st.hold[i];
      ring(st, st.px[k], st.py[k], 60);
      st.ps[k] = 0;
      st.hold[i] = -1;
      st.cool[i] = 20 + rndInt(st, 30);
    }
  } else {
    const cr = (c * st.dy[i] - s * st.dx[i]) >> 14;
    const dt = (c * st.dx[i] + s * st.dy[i]) >> 14;
    const rate = st.ph[i] >= 1 && st.ph[i] <= 6 ? 48 : 10;
    if (dt < 0 || cr > 24 || cr < -24) a += cr >= 0 ? rate : -rate;
  }
  st.a[i] = a & 4095;
  // speeds round toward zero both ways, or every strider would creep up and to the left
  if (st.ph[i] >= 1 && st.ph[i] <= 6) {
    st.vx[i] += ((c * st.pw[i]) / 16384) | 0;
    st.vy[i] += ((s * st.pw[i]) / 16384) | 0;
  }
  if (st.ph[i] > 0) {
    st.ph[i]++;
    if (st.ph[i] > 18) st.ph[i] = 0;
  }
  st.x[i] += st.vx[i] + drift[0];
  st.y[i] += st.vy[i] + drift[1];
  st.vx[i] = ((st.vx[i] * DRAG) / 256) | 0;
  st.vy[i] = ((st.vy[i] * DRAG) / 256) | 0;
  if (st.x[i] < 768) {
    st.x[i] = 768;
    st.vx[i] = 0;
  } else if (st.x[i] > 15616) {
    st.x[i] = 15616;
    st.vx[i] = 0;
  }
  if (st.y[i] < 768) {
    st.y[i] = 768;
    st.vy[i] = 0;
  } else if (st.y[i] > 32000) {
    st.y[i] = 32000;
    st.vy[i] = 0;
  }
  if (st.hold[i] >= 0) {
    onBody(st, i, 104, 0);
    st.px[st.hold[i]] = FX;
    st.py[st.hold[i]] = FY;
    return;
  }
  if (st.leave[i] || st.fade[i] < 256) return;
  // its front feet close on a struggling insect
  onBody(st, i, 96, 0);
  for (let k = 0; k < NP; k++) {
    if (st.ps[k] !== 1) continue;
    const ex = st.px[k] - FX;
    const ey = st.py[k] - FY;
    if (ex * ex + ey * ey < 1638400) {
      st.ps[k] = 2;
      st.who[k] = i;
      st.hold[i] = k;
      st.feed[i] = 360 + rndInt(st, 360);
      st.vx[i] = (st.vx[i] / 2) | 0;
      st.vy[i] = (st.vy[i] / 2) | 0;
      return;
    }
  }
  if (st.ph[i] === 0) {
    st.cool[i]--;
    // one that glides within 10 LEDs of another darts off in a step or three
    if (st.cool[i] > 3)
      for (let j = 0; j < NS; j++) {
        if (j === i || !st.on[j] || st.leave[j]) continue;
        const ex = st.x[j] - st.x[i];
        const ey = st.y[j] - st.y[i];
        if (ex * ex + ey * ey < 6553600) {
          st.cool[i] = 1 + rndInt(st, 3);
          break;
        }
      }
    if (st.cool[i] <= 0) stroke(st, i);
  }
}

const DRIFT = [0, 0];
function step(st) {
  st.t = (st.t + 1) & 16777215;
  // the gusts
  if (st.gs === 0) {
    st.gt--;
    if (st.gt <= 0) st.gs = 1;
  } else if (st.gs === 1) {
    st.gust += 5;
    if (st.gust >= 256) {
      st.gust = 256;
      st.gs = 2;
      st.gt = 180 + rndInt(st, 240);
    }
  } else if (st.gs === 2) {
    st.gt--;
    if (st.gt <= 0) st.gs = 3;
  } else {
    st.gust -= 2;
    if (st.gust <= 0) {
      st.gust = 0;
      st.gs = 0;
      st.gt = 2400 + rndInt(st, 3600);
    }
  }
  const wa = windOf(st);
  DRIFT[0] = ((SIN[(wa + 1024) & 4095] * (st.gust >> 4)) / 16384) | 0;
  DRIFT[1] = ((SIN[wa] * (st.gust >> 4)) / 16384) | 0;
  const sp = 256 + (st.gust >> 1);
  for (let w = 0; w < NW; w++) st.wph[w] = (st.wph[w] + ((WOM[w] * sp) >> 8)) & 65535;
  // striders land and take off as the knob asks
  if (st.cc > 0) st.cc--;
  else {
    let present = 0;
    for (let i = 0; i < NS; i++) if (st.on[i] && !st.leave[i]) present++;
    const want = countOf(st);
    if (present < want) {
      for (let i = 0; i < NS; i++)
        if (!st.on[i]) {
          land(st, i);
          ring(st, st.x[i], st.y[i], 120);
          break;
        }
      st.cc = 8;
    } else if (present > want) {
      for (let i = NS - 1; i >= 0; i--)
        if (st.on[i] && !st.leave[i]) {
          st.leave[i] = 1;
          if (st.hold[i] >= 0) {
            st.ps[st.hold[i]] = 1;
            st.who[st.hold[i]] = -1;
            st.hold[i] = -1;
          }
          ring(st, st.x[i], st.y[i], 100);
          break;
        }
      st.cc = 8;
    }
  }
  for (let i = 0; i < NS; i++) if (st.on[i]) stepStrider(st, i, DRIFT);
  // insects fall in, kick and tire
  if (next(st) >>> 16 < preyRate(st))
    for (let k = 0; k < NP; k++)
      if (!st.ps[k]) {
        st.ps[k] = 1;
        st.px[k] = 2560 + rndInt(st, 11264);
        st.py[k] = 3072 + rndInt(st, 26624);
        st.life[k] = 900 + rndInt(st, 600);
        st.en[k] = 256;
        st.rt[k] = 4;
        st.who[k] = -1;
        ring(st, st.px[k], st.py[k], 320);
        break;
      }
  for (let k = 0; k < NP; k++) {
    if (!st.ps[k]) continue;
    if ((st.t & 3) === 0) {
      for (let j = 0; j < 4; j++) {
        st.jx[k * 4 + j] = rndInt(st, 97) - 48;
        st.jy[k * 4 + j] = rndInt(st, 97) - 48;
      }
      if (st.en[k] > 30) st.en[k]--;
    }
    if (st.ps[k] === 1) {
      st.life[k]--;
      if (st.life[k] <= 0) {
        st.ps[k] = 0;
        ring(st, st.px[k], st.py[k], 40);
        continue;
      }
    }
    st.rt[k]--;
    if (st.rt[k] <= 0) {
      ring(st, st.px[k] + st.jx[k * 4], st.py[k] + st.jy[k * 4], 80 + ((st.en[k] * 220) >> 8));
      st.rt[k] = 4 + rndInt(st, 6) + ((256 - st.en[k]) >> 5);
    }
  }
  for (let r = 0; r < NR; r++)
    if (st.ra[r] >= 0) {
      st.ra[r]++;
      if (st.ra[r] >= RLIFE) st.ra[r] = -1;
    }
}

function begin(st) {
  st.seed = rnd32() | 1;
  st.ra.fill(-1);
  st.ps.fill(0);
  st.who.fill(-1);
  st.on.fill(0);
  st.hold.fill(-1);
  for (let w = 0; w < NW; w++) st.wph[w] = rndInt(st, 65536);
  st.gt = 600 + rndInt(st, 1800);
  const n = countOf(st);
  for (let i = 0; i < n; i++) {
    land(st, i);
    st.fade[i] = 256;
  }
  for (let s = 0; s < PRESTEPS; s++) step(st);
}

export function update(dt, input, params) {
  if (!params.st) params.st = newState();
  const st = params.st;
  readKnobs(st, (input && input.knobValues) || [0, 2, 0, 0.06]);
  let us = Math.round(dt * 1e6);
  if (us > 100000) us = 100000;
  if (!st.init) {
    st.init = true;
    makeFloor();
    begin(st);
  }
  st.tacc += us;
  while (st.tacc >= TICK) {
    st.tacc -= TICK;
    step(st);
  }
}

// -------- drawing --------

const KX = new Int32Array(NW);
const KY = new Int32Array(NW);
const AM = new Int32Array(NW);
const PH = new Int32Array(NW);

// a dimple's hollow: the Laplacian of a Gaussian, sig in 16ths of an LED
function dimple(fx, fy, sig, amp) {
  if (amp <= 0) return;
  const inv = Math.floor(4194304 / (sig * sig));
  const r = ((sig * 5) >> 5) + 1; // 2.5 sigma, where the rim has faded out
  const cx = fx >> 8;
  const cy = fy >> 8;
  const x0 = Math.max(0, cx - r);
  const x1 = Math.min(W - 1, cx + r);
  const y0 = Math.max(0, cy - r);
  const y1 = Math.min(H - 1, cy + r);
  const f4x = fx >> 4;
  const f4y = fy >> 4;
  for (let y = y0; y <= y1; y++) {
    const dy = y * 16 + 8 - f4y;
    const dy2 = dy * dy;
    if ((dy2 * inv) >> 16 >= 400) continue;
    const row = y * W;
    for (let x = x0; x <= x1; x++) {
      const dx = x * 16 + 8 - f4x;
      const u = ((dx * dx + dy2) * inv) >> 16;
      if (u >= 400) continue;
      LAP[row + x] += (amp * DSH[u]) >> 12;
    }
  }
}

// a sharper shade over a round spot, r in 16ths of an LED, depth added to the curvature
function spot(fx, fy, r, depth) {
  const rr = (r >> 4) + 1;
  const cx = fx >> 8;
  const cy = fy >> 8;
  const f4x = fx >> 4;
  const f4y = fy >> 4;
  const r2 = r * r;
  for (let y = Math.max(0, cy - rr); y <= Math.min(H - 1, cy + rr); y++) {
    const dy = y * 16 + 8 - f4y;
    for (let x = Math.max(0, cx - rr); x <= Math.min(W - 1, cx + rr); x++) {
      const dx = x * 16 + 8 - f4x;
      const d2 = dx * dx + dy * dy;
      if (d2 >= r2) continue;
      const e = Math.floor((d2 * 256) / r2);
      LAP[y * W + x] += ((256 - e) * depth) >> 8;
    }
  }
}

// a ring about the LED nearest where it started: its push on the curvature by squared distance into
// a table, then the rows it crosses, each from its inner edge to its outer on both sides
function drawRing(st, r) {
  const age = st.ra[r];
  const h = (st.rh[r] * RA[age]) >> 12;
  if (h < 10) return;
  const r4 = 24 + ((age * RV) >> 3);
  const cx = st.rx[r] >> 8;
  const cy = st.ry[r] >> 8;
  const lo = r4 - RB;
  const hi = r4 + RB;
  const s0 = lo > 0 ? (lo * lo) >> 8 : 0;
  const s1 = Math.min(NSQ - 1, (hi * hi) >> 8);
  for (let q = s0; q <= s1; q++) {
    const d = SQ[q] - r4;
    RT[q - s0] = d <= -RB || d >= RB ? 0 : (h * RP[d + RB]) >> 11;
  }
  const R = (hi >> 4) + 1;
  for (let y = Math.max(0, cy - R); y <= Math.min(H - 1, cy + R); y++) {
    const dy2 = (y - cy) * (y - cy);
    if (dy2 > s1) continue;
    const xo = SQ[s1 - dy2] >> 4;
    let xi = 0;
    if (s0 > dy2) {
      const m = s0 - dy2;
      xi = SQ[m] >> 4;
      if (xi * xi < m) xi++;
    }
    const row = y * W;
    const base = dy2 - s0;
    let xa = Math.max(0, cx + xi);
    let xb = Math.min(W - 1, cx + xo);
    for (let x = xa; x <= xb; x++) LAP[row + x] += RT[(x - cx) * (x - cx) + base];
    xa = Math.max(0, cx - xo);
    xb = Math.min(W - 1, cx - (xi > 0 ? xi : 1));
    for (let x = xa; x <= xb; x++) LAP[row + x] += RT[(x - cx) * (x - cx) + base];
  }
}

// a leg's faint shadow from (x0, y0) to (x1, y1) in 256ths of an LED, one LED a step along its
// longer side, shared between the two LEDs it passes across the other
function leg(x0, y0, x1, y1, depth) {
  x0 -= 128;
  y0 -= 128;
  x1 -= 128;
  y1 -= 128;
  const dx = x1 - x0;
  const dy = y1 - y0;
  if (Math.abs(dx) >= Math.abs(dy)) {
    if (dx === 0) return;
    if (dx < 0) return leg(x1 + 128, y1 + 128, x0 + 128, y0 + 128, depth);
    const xa = Math.max(0, (x0 + 255) >> 8);
    const xb = Math.min(W - 1, x1 >> 8);
    const sl = ((dy * 256) / dx) | 0;
    let y = y0 + ((((xa << 8) - x0) * dy) / dx | 0);
    for (let x = xa; x <= xb; x++, y += sl) {
      const iy = y >> 8;
      const fy = y & 255;
      if (iy >= 0 && iy < H) LAP[iy * W + x] += (depth * (256 - fy)) >> 8;
      if (iy + 1 >= 0 && iy + 1 < H) LAP[(iy + 1) * W + x] += (depth * fy) >> 8;
    }
  } else {
    if (dy < 0) return leg(x1 + 128, y1 + 128, x0 + 128, y0 + 128, depth);
    const ya = Math.max(0, (y0 + 255) >> 8);
    const yb = Math.min(H - 1, y1 >> 8);
    const sl = ((dx * 256) / dy) | 0;
    let x = x0 + ((((ya << 8) - y0) * dx) / dy | 0);
    for (let y = ya; y <= yb; y++, x += sl) {
      const ix = x >> 8;
      const fx = x & 255;
      if (ix >= 0 && ix < W) LAP[y * W + ix] += (depth * (256 - fx)) >> 8;
      if (ix + 1 >= 0 && ix + 1 < W) LAP[y * W + ix + 1] += (depth * fx) >> 8;
    }
  }
}

function drawStrider(st, i, sig, amp) {
  const f = st.fade[i];
  const sz = st.size[i];
  const ph = st.ph[i];
  const big = (sig * sz) >> 8;
  const small = (big * 180) >> 8;
  const a0 = (((amp * sz) >> 8) * f) >> 8;
  const ld = (LEGD * f) >> 8;
  // front feet
  for (let side = 0; side < 2; side++) {
    const l = side ? -1 : 1;
    onBody(st, i, 80, 42 * l);
    const fx = FX;
    const fy = FY;
    dimple(fx, fy, small, a0 >> 1);
    onBody(st, i, 56, 10 * l);
    leg(FX, FY, fx, fy, ld);
  }
  // middle feet: held on the water while it strokes, skimming forward after
  let am = a0;
  if (ph >= 1 && ph <= 6) am = (a0 * 384) >> 8;
  else if (ph >= 7) am = (a0 * 160) >> 8;
  for (let side = 0; side < 2; side++) {
    onBody(st, i, 8, side ? -152 : 152);
    let mx = FX;
    let my = FY;
    if (ph >= 1) {
      const hx = side ? st.mx1[i] : st.mx0[i];
      const hy = side ? st.my1[i] : st.my0[i];
      if (ph <= 6) {
        mx = hx;
        my = hy;
      } else {
        const u = ((ph - 6) * 256) / 12;
        mx = hx + (((mx - hx) * (u | 0)) >> 8);
        my = hy + (((my - hy) * (u | 0)) >> 8);
      }
    }
    dimple(mx, my, big, am);
    onBody(st, i, 8, side ? -10 : 10);
    leg(FX, FY, mx, my, ld);
  }
  // hind feet
  for (let side = 0; side < 2; side++) {
    const l = side ? -1 : 1;
    onBody(st, i, -136, 96 * l);
    const fx = FX;
    const fy = FY;
    dimple(fx, fy, (big * 230) >> 8, (a0 * 230) >> 8);
    onBody(st, i, -8, 8 * l);
    leg(FX, FY, fx, fy, ld);
  }
  // the body's spindle
  onBody(st, i, -24, 0);
  const c = SIN[(st.a[i] + 1024) & 4095];
  const s = SIN[st.a[i]];
  const hl = (112 * sz) >> 8;
  const invl = Math.floor(16777216 / (hl * hl));
  const cx = FX >> 8;
  const cy = FY >> 8;
  const f4x = FX >> 4;
  const f4y = FY >> 4;
  const bx = ((((hl * Math.abs(c)) >> 14) + 18) >> 4) + 1; // the tilted spindle's box
  const by = ((((hl * Math.abs(s)) >> 14) + 18) >> 4) + 1;
  for (let y = Math.max(0, cy - by); y <= Math.min(H - 1, cy + by); y++) {
    const dy = y * 16 + 8 - f4y;
    for (let x = Math.max(0, cx - bx); x <= Math.min(W - 1, cx + bx); x++) {
      const dx = x * 16 + 8 - f4x;
      const al = (dx * c + dy * s) >> 14;
      const ac = (dy * c - dx * s) >> 14;
      if (al >= hl || al <= -hl || ac >= 18 || ac <= -18) continue;
      const e = ((al * al * invl) >> 16) + ((ac * ac * 51781) >> 16);
      if (e >= 256) continue;
      LAP[y * W + x] += (BODY[e] * f) >> 8;
    }
  }
}

function drawInsect(st, k) {
  const x = st.px[k];
  const y = st.py[k];
  dimple(x, y, 56, 1300);
  for (let j = 0; j < 4; j++) {
    const ox = (j & 1 ? 640 : -640) + st.jx[k * 4 + j] * 4;
    const oy = (j & 2 ? 448 : -448) + st.jy[k * 4 + j] * 4;
    dimple(x + ox, y + oy, 14, 260 + (st.en[k] >> 1));
  }
  spot(x, y, 34, 420);
}

export function draw(display, params) {
  const st = params.st;
  if (!st || !st.init) {
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) display.setPixel(x, y, 0, 0, 0);
    return;
  }
  LAP.fill(0);
  for (let r = 0; r < NR; r++) if (st.ra[r] >= 0) drawRing(st, r);
  for (let k = 0; k < NP; k++) if (st.ps[k]) drawInsect(st, k);
  const sig = sigOf(st);
  const amp = ampOf(st);
  for (let i = 0; i < NS; i++) if (st.on[i]) drawStrider(st, i, sig, amp);
  const wa = windOf(st);
  const chop = (chopOf(st) * (256 + ((st.gust * 230) >> 8))) >> 8;
  for (let w = 0; w < NW; w++) {
    const ang = (wa + WOFF[w]) & 4095;
    KX[w] = (WK[w] * SIN[(ang + 1024) & 4095]) >> 13; // a step of two LEDs
    KY[w] = (WK[w] * SIN[ang]) >> 13;
    AM[w] = (WAMP[w] * chop) >> 8;
  }
  for (let gy = 0; gy < GH; gy++) {
    for (let w = 0; w < NW; w++) PH[w] = st.wph[w] + KY[w] * gy;
    for (let gx = 0; gx < GW; gx++) {
      let acc = 0;
      for (let w = 0; w < NW; w++) {
        acc += (AM[w] * SIN[(PH[w] >> 4) & 4095]) >> 14;
        PH[w] += KX[w];
      }
      WG[gy * GW + gx] = acc;
    }
  }
  for (let y = 0; y < H; y++) {
    const g0 = (y >> 1) * GW;
    if (y & 1) for (let j = 0; j < GW; j++) WT[j] = (WG[g0 + j] + WG[g0 + GW + j]) >> 1;
    else for (let j = 0; j < GW; j++) WT[j] = WG[g0 + j];
    for (let j = 0; j < GW - 1; j++) {
      WROW[2 * j] = WT[j];
      WROW[2 * j + 1] = (WT[j] + WT[j + 1]) >> 1;
    }
    const row = y * W;
    for (let x = 0; x < W; x++) {
      const i = row + x;
      let q = 768 + LAP[i] - WROW[x];
      if (q < 0) q = 0;
      else if (q > 2047) q = 2047;
      const b = RECIP[q] >> 2;
      const k = i * 3;
      let r = ((ALB[k] * LR[0][b]) >> 8) + ADD[0][b];
      let g = ((ALB[k + 1] * LR[1][b]) >> 8) + ADD[1][b];
      let bl = ((ALB[k + 2] * LR[2][b]) >> 8) + ADD[2][b];
      if (r > 255) r = 255;
      if (g > 255) g = 255;
      if (bl > 255) bl = 255;
      display.setPixel(x, y, r, g, bl);
    }
  }
}
