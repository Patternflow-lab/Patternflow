// ===== Patternflow pattern =====
// Title:   Lofted
// Family:  lofting
// Idea:    A dark rubble-pile asteroid of two lobes tumbles with the Sun almost behind it, so all that shows of it is a ragged crescent where boulders on the rim catch the light, and now and then a patch of its sunlit ground throws off a fan of pebbles that glitter in the light scattered forward, arc away and fall back, loop once or twice round the two lobes or escape, and blink out each time they cross into the body's shadow or pass behind it.
// Author:  patternflow-lab
// Date:    2026-12-14
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: original, pattern round 470; the particle ejections OSIRIS-REx photographed round Bennu in January 2019, pebbles thrown from the sunlit ground at tens of centimetres a second that hop, orbit or escape (Lauretta and others, Science, 2019); a torque-free rigid body by Euler's equations and the flips about its middle axis that Dzhanibekov filmed in orbit in 1985 and that the tumbling of asteroids like Toutatis follows; Lommel-Seeliger scattering for dark regolith and Henyey-Greenstein forward scattering for the pebbles; all from memory
// Round:   470
// ===============================
// @matrix 64x128
// @knobs Phase=0..1, Elongation=1..3, Spin=-1..1, Launch=-1..1
//
// Knob 1: Phase. Where the Sun stands. At 0 it is 155 degrees round, almost behind the asteroid: the body is a black shape
// with a thin ragged rim and the pebbles shine brightest; turned up the Sun comes round beside us, the lit side swells to a
// broad gibbous rock and the pebbles, no longer lit from behind, fade to sparks.
// Knob 2: Elongation. The asteroid's build. At 1 one rounded lobe; at 2 a smaller lobe leans out of the bigger one; at 3 two
// lobes touch at a narrow neck, each throwing its shadow on the other and pulling the pebbles round in figures of eight.
// Knob 3: Spin. How it tumbles, from the same push. At -1 it rolls round its long axis with a slow wobble; at 0 it turns
// round its middle axis, which cannot last, so every so often it flips end over end and settles again; at 1 it turns end
// over end like a spit.
// Knob 4: Launch. How hard the ground throws. At -1 the pebbles hop a few LEDs and drop back; near 0 they arc out and some
// go into orbit; at 1 they leave for good in straight streaks.

const W = 64;
const H = 128;
const NPIX = W * H;
const TICK = 16667; // microseconds a step, 60 steps a second
const PRE = 600; // steps run before the first frame, 10 s
const NP = 640; // pebbles at most
const CXL = 32; // the asteroid's centre of mass on the panel, LEDs from the left and from the top
const CYL = 62;
const P2 = [];
for (let i = 0, v = 1; i <= 52; i++, v *= 2) P2.push(v);
// a product that may pass 2^31, shifted down: the twin does it in 64 bits
const fl = (a, k) => Math.floor(a / P2[k]);

// sine in Q14, 4096 steps a turn, from a Taylor series in Q24 integers, so the twin builds the same table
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
const COS = (a) => SIN[(a + 1024) & 4095];

// the floor of a square root by bisection, the same answer as the twin's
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
// bit length of a non-negative integer below 2^53
const blen = (n) => (n < 4294967296 ? 32 - Math.clz32(n) : 64 - Math.clz32(Math.floor(n / 4294967296)));
// sqrt(m) in Q9 for m from 1024 to 4095: a square root to one part in two thousand from a 12-bit mantissa
const SQT = new Int32Array(3072);
for (let j = 0; j < 3072; j++) SQT[j] = isqrt((j + 1024) * 262144);
function fsqrt(d) {
  if (d <= 0) return 0;
  let sh = blen(d) - 12;
  if (sh & 1) sh++;
  if (sh >= 0) return Math.floor((SQT[Math.floor(d / P2[sh]) - 1024] * P2[sh >> 1]) / 512);
  return SQT[d * P2[-sh] - 1024] >> (9 - (sh >> 1));
}
// 2^20 / i for i from 512 to 1023, for the Lommel-Seeliger ratio
const RCP = new Int32Array(512);
for (let i = 0; i < 512; i++) RCP[i] = Math.floor(1048576 / (512 + i));
// 2^24 / L1 for the octahedral index, L1 in sixteenths of Q12
const RL1 = new Int32Array(512);
for (let k = 0; k < 512; k++) RL1[k] = Math.floor(16777216 / (k * 16 + 8));

// tone: light to a level that tops out near 190, and a ramp of sunlight from warm grey to pale gold
const TONE = new Uint8Array(4096);
for (let i = 0; i < 4096; i++) TONE[i] = (200 * isqrt(Math.floor((65536 * i) / (i + 600)))) >> 8;
const RR = new Uint8Array(256);
const RG = new Uint8Array(256);
const RB = new Uint8Array(256);
{
  const st = [
    [0, 255, 212, 176],
    [96, 255, 222, 184],
    [160, 255, 232, 196],
    [255, 255, 242, 214],
  ];
  for (let k = 0; k < 3; k++) {
    const a = st[k][0];
    const b = st[k + 1][0];
    for (let i = a; i <= b; i++) {
      RR[i] = st[k][1] + Math.floor(((st[k + 1][1] - st[k][1]) * (i - a)) / (b - a));
      RG[i] = st[k][2] + Math.floor(((st[k + 1][2] - st[k][2]) * (i - a)) / (b - a));
      RB[i] = st[k][3] + Math.floor(((st[k + 1][3] - st[k][3]) * (i - a)) / (b - a));
    }
  }
}
// the dust's glow by how far past the limb the ray passes, (1 - x)^4, Q12
const GL = new Int32Array(256);
for (let i = 0; i < 256; i++) {
  const x = 256 - i;
  GL[i] = Math.floor((((x * x) >> 4) * ((x * x) >> 4)) / 4096);
}
// a box two LEDs wide at 1/8 LED steps, weights summing to 256
const KW = new Uint8Array(64 * 9);
for (let fy = 0; fy < 8; fy++)
  for (let fx = 0; fx < 8; fx++) {
    const wx = [8 - fx, 8, fx];
    const wy = [8 - fy, 8, fy];
    for (let j = 0; j < 3; j++) for (let i = 0; i < 3; i++) KW[(fy * 8 + fx) * 9 + j * 3 + i] = wx[i] * wy[j];
  }
// forward scattering by the pebbles, Henyey-Greenstein with g = 0.45, by the Sun's angle round in eighths of the sine
// table's steps, Q12 of its value at 140 degrees
const PF = new Int32Array(257);
{
  const g2 = 3318; // g^2 in Q14
  const xs = (a) => 16384 + g2 + Math.floor((2 * 7373 * COS(a)) / 16384); // 1 + g^2 + 2g cos(alpha), Q14
  const p15 = (x) => x * isqrt(x * 16384); // x^1.5 in Q28
  const ref = p15(xs(1593));
  for (let k = 0; k <= 256; k++) PF[k] = Math.floor((4096 * ref) / p15(xs(Math.min(2048, k * 8))));
}
// gravity of one unit of mass, mu / r^3 in Q30 per step squared, by r^2 in bins of 8 LED^2: a circular orbit 22 LEDs out
// takes 9 s
const MU = 1509949; // 1.44 LED^3 per step^2, Q20
const NGT = 3201;
const GT = new Int32Array(NGT + 1);
for (let k = 0; k <= NGT; k++) {
  const r2 = Math.max(36, k * 8);
  const r8 = isqrt(r2 * 65536);
  GT[k] = Math.floor((MU * 262144) / (r2 * r8));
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

// boulders: an octahedral map, 64 x 64 over the directions of a lobe, of the tilt each puts in the ground, so the rim of
// the crescent breaks into knobs that catch the light past the line where the smooth ground goes dark. Q12 / 32 a step
const NBMAP = 4096;
function buildBoulders(st, BG) {
  const NB = 60;
  const bx = new Int32Array(NB);
  const by = new Int32Array(NB);
  const bz = new Int32Array(NB);
  const br = new Int32Array(NB);
  const br2 = new Int32Array(NB);
  const bh = new Int32Array(NB);
  for (let i = 0; i < NB; i++) {
    let x;
    let y;
    let z;
    let r2;
    do {
      x = rndInt(st, 32769) - 16384;
      y = rndInt(st, 32769) - 16384;
      z = rndInt(st, 32769) - 16384;
      r2 = x * x + y * y + z * z;
    } while (r2 <= 16777216 || r2 > 268435456);
    const len = isqrt(r2);
    bx[i] = Math.trunc((x * 16384) / len);
    by[i] = Math.trunc((y * 16384) / len);
    bz[i] = Math.trunc((z * 16384) / len);
    br[i] = 2200 + ((rndInt(st, 64) * rndInt(st, 64) * rndInt(st, 64)) >> 6); // chord radius, Q14
    br2[i] = (br[i] * br[i]) >> 14;
    bh[i] = 2458 + rndInt(st, 1639);
  }
  for (let j = 0; j < 64; j++)
    for (let i = 0; i < 64; i++) {
      let u = (2 * i + 1 - 64) * 256;
      let v = (2 * j + 1 - 64) * 256;
      let z = 16384 - Math.abs(u) - Math.abs(v);
      if (z < 0) {
        const u0 = u;
        u = (16384 - Math.abs(v)) * (u0 < 0 ? -1 : 1);
        v = (16384 - Math.abs(u0)) * (v < 0 ? -1 : 1);
      }
      const len = isqrt(u * u + v * v + z * z);
      const dx = Math.trunc((u * 16384) / len);
      const dy = Math.trunc((v * 16384) / len);
      const dz = Math.trunc((z * 16384) / len);
      let best = 0;
      let bi = -1;
      let bq = 0;
      let bd = 0;
      for (let k = 0; k < NB; k++) {
        const dot = (dx * bx[k] + dy * by[k] + dz * bz[k]) >> 14;
        const c2 = 2 * (16384 - dot);
        if (c2 >= br2[k]) continue;
        const q = Math.floor((c2 * 4096) / br2[k]);
        const hq = (((((4096 - q) * (4096 - q)) >> 12) * bh[k]) >> 12) * br[k];
        if (hq > best) {
          best = hq;
          bi = k;
          bq = q;
          bd = dot;
        }
      }
      const o = (j * 64 + i) * 3;
      if (bi < 0) {
        BG[o] = 0;
        BG[o + 1] = 0;
        BG[o + 2] = 0;
        continue;
      }
      // the ground tilts away from the boulder's top: minus the tangent toward its centre, scaled by the slope
      const gs = (((9011 * bh[bi]) >> 12) * (4096 - bq)) >> 12;
      const tx = bx[bi] - ((bd * dx) >> 14);
      const ty = by[bi] - ((bd * dy) >> 14);
      const tz = bz[bi] - ((bd * dz) >> 14);
      const cl = (g) => (g > 127 ? 127 : g < -127 ? -127 : g);
      BG[o] = cl(Math.trunc(-Math.trunc((gs * tx) / br[bi]) / 32));
      BG[o + 1] = cl(Math.trunc(-Math.trunc((gs * ty) / br[bi]) / 32));
      BG[o + 2] = cl(Math.trunc(-Math.trunc((gs * tz) / br[bi]) / 32));
    }
}

function newState() {
  return {
    seed: 1,
    // the body: rotation body to world, Q16, rows first; angular momentum in the body, Q24 rad per step at the middle axis
    R: new Int32Array([65536, 0, 0, 0, 65536, 0, 0, 0, 65536]),
    L: new Int32Array(3),
    w: new Int32Array(3), // angular velocity this step, Q24 rad per step
    // the lobes' axes in sixteenths of an LED, the offsets of their centres along the long axis, Q16 LEDs, and the shares
    // of the mass, Q14
    ax: new Int32Array(6),
    off: new Int32Array(2),
    mf: new Int32Array(2),
    it: new Int32Array(3), // moments of inertia over the middle one, Q14
    iv: new Int32Array(3), // 2^30 over them
    eT: 16629, // the energy the tumble is held to, Q14 of the middle axis's
    shapeK: -1,
    // the pebbles: position Q16 LEDs, velocity Q16 LEDs a step, light, glint phase and rate, age in steps
    n: 0,
    px: new Int32Array(NP),
    py: new Int32Array(NP),
    pz: new Int32Array(NP),
    vx: new Int32Array(NP),
    vy: new Int32Array(NP),
    vz: new Int32Array(NP),
    pb: new Int32Array(NP),
    pg: new Int32Array(NP),
    pw: new Int32Array(NP),
    pa: new Int32Array(NP),
    // the burst under way: the lobe and the direction of its site in that lobe, Q14, pebbles left, its speed, Q12; steps to
    // the next
    bk: 0,
    bu: new Int32Array(3),
    bleft: 0,
    bsp: 4096,
    bnext: 0,
    BG: new Int8Array(NBMAP * 3),
    k1: 0,
    k2: 8192,
    k3: 0,
    k4: 245,
    step: 0,
    tacc: 0,
    init: false,
  };
}

function readKnobs(st, kv) {
  st.k1 = Math.max(0, Math.min(4096, Math.floor(kv[0] * 4096)));
  st.k2 = Math.max(4096, Math.min(12288, Math.floor(kv[1] * 4096)));
  st.k3 = Math.max(-4096, Math.min(4096, Math.floor(kv[2] * 4096)));
  st.k4 = Math.max(-4096, Math.min(4096, Math.floor(kv[3] * 4096)));
}

// the build from Elongation: two lobes, the small one inside the big at 1 and leaning out to touch at a neck at 3
function shape(st) {
  if (st.shapeK === st.k2) return;
  st.shapeK = st.k2;
  const e = (st.k2 - 4096) >> 1; // 0 to 4096
  const a = st.ax;
  a[0] = 320 - ((32 * e) >> 12);
  a[1] = 288 - ((40 * e) >> 12);
  a[2] = 256 - ((48 * e) >> 12);
  a[3] = 240 - ((32 * e) >> 12);
  a[4] = 224 - ((40 * e) >> 12);
  a[5] = 200 - ((40 * e) >> 12);
  const m0 = (a[0] * a[1] * a[2]) >> 8;
  const m1 = (a[3] * a[4] * a[5]) >> 8;
  const sep = 416 * e; // 26 LEDs at 3, in sixteenths times 4096
  // the centre of mass stays at the middle of the panel
  const x0 = -Math.floor((sep * m1) / ((m0 + m1) * 4096)); // sixteenths of an LED
  const x1 = Math.floor((sep * m0) / ((m0 + m1) * 4096));
  st.off[0] = x0 * 4096;
  st.off[1] = x1 * 4096;
  st.mf[0] = Math.floor((16384 * m0) / (m0 + m1));
  st.mf[1] = 16384 - st.mf[0];
  // moments of inertia of two solid ellipsoids, times 5, in sixteenths: each lobe's own and its offset's
  const ixx = m0 * (a[1] * a[1] + a[2] * a[2]) + m1 * (a[4] * a[4] + a[5] * a[5]);
  const iyy = m0 * (a[0] * a[0] + a[2] * a[2] + 5 * x0 * x0) + m1 * (a[3] * a[3] + a[5] * a[5] + 5 * x1 * x1);
  const izz = m0 * (a[0] * a[0] + a[1] * a[1] + 5 * x0 * x0) + m1 * (a[3] * a[3] + a[4] * a[4] + 5 * x1 * x1);
  st.it[0] = Math.floor((ixx * 16384) / iyy);
  st.it[1] = 16384;
  st.it[2] = Math.floor((izz * 16384) / iyy);
  for (let k = 0; k < 3; k++) st.iv[k] = Math.floor(1073741824 / st.it[k]);
}

// the energy Spin holds the tumble to, Q14 of a turn round the middle axis: just past the flip at 0, most of the way to a
// roll round the long axis at -1 and to a turn end over end at 1
function spinTarget(st) {
  const eL = Math.floor(268435456 / st.it[0]);
  const eS = Math.floor(268435456 / st.it[2]);
  const mid = 16629;
  if (st.k3 < 0) st.eT = mid + Math.floor((-st.k3 * Math.floor(((eL - mid) * 7) / 8)) / 4096);
  else st.eT = mid - Math.floor((st.k3 * Math.floor(((mid - eS) * 7) / 8)) / 4096);
}

const L0 = 58562; // the push: a turn in 30 s round the middle axis
function omega(st, L, w) {
  for (let k = 0; k < 3; k++) w[k] = fl(L[k] * st.iv[k], 16);
}
const TT = new Array(9).fill(0);
const SS = new Array(9).fill(0);
const LH = new Int32Array(3);
const WH = new Int32Array(3);
// one step of the tumble: Euler's equations by the midpoint rule, then a gentle pull back to the energy Spin asks for and
// to the size of the push, then the rotation
function tumble(st) {
  const L = st.L;
  const w = st.w;
  omega(st, L, w);
  LH[0] = L[0] + fl(L[1] * w[2] - L[2] * w[1], 25);
  LH[1] = L[1] + fl(L[2] * w[0] - L[0] * w[2], 25);
  LH[2] = L[2] + fl(L[0] * w[1] - L[1] * w[0], 25);
  omega(st, LH, WH);
  L[0] += fl(LH[1] * WH[2] - LH[2] * WH[1], 24);
  L[1] += fl(LH[2] * WH[0] - LH[0] * WH[2], 24);
  L[2] += fl(LH[0] * WH[1] - LH[1] * WH[0], 24);
  omega(st, L, w);
  const s2 = L[0] * L[0] + L[1] * L[1] + L[2] * L[2];
  if (s2 > 0) {
    const slw = L[0] * w[0] + L[1] * w[1] + L[2] * w[2];
    const eQ = Math.floor((slw * 16384) / s2);
    const de = eQ - st.eT;
    for (let k = 0; k < 3; k++) {
      const g = w[k] - fl(eQ * L[k], 14);
      L[k] -= fl(de * g, 17);
    }
  }
  const s3 = L[0] * L[0] + L[1] * L[1] + L[2] * L[2];
  const L02 = L0 * L0;
  const f = Math.floor(((3 * L02 - s3) * 8192) / L02);
  for (let k = 0; k < 3; k++) L[k] = fl(L[k] * f, 14);
  omega(st, L, w);
  // R += R [w]x, then R <- R (3I - R^T R) / 2
  const R = st.R;
  const T = TT;
  for (let i = 0; i < 3; i++) {
    const r0 = R[i * 3];
    const r1 = R[i * 3 + 1];
    const r2 = R[i * 3 + 2];
    T[i * 3] = r0 + fl(r1 * w[2] - r2 * w[1], 24);
    T[i * 3 + 1] = r1 + fl(r2 * w[0] - r0 * w[2], 24);
    T[i * 3 + 2] = r2 + fl(r0 * w[1] - r1 * w[0], 24);
  }
  const S = SS;
  for (let a = 0; a < 3; a++)
    for (let b = 0; b < 3; b++) S[a * 3 + b] = fl(T[a] * T[b] + T[3 + a] * T[3 + b] + T[6 + a] * T[6 + b], 16);
  for (let i = 0; i < 3; i++)
    for (let j = 0; j < 3; j++) {
      let v = 0;
      for (let k = 0; k < 3; k++) v += T[i * 3 + k] * ((k === j ? 196608 : 0) - S[k * 3 + j]);
      R[i * 3 + j] = fl(v, 17);
    }
}

// a site on the sunlit ground: a lobe and a direction in it, Q14. The Sun is st.sx, sy, sz, Q14
function pickSite(st, out) {
  for (let tries = 0; tries < 8; tries++) {
    const k = rndInt(st, 3) < 2 ? 0 : 1;
    let x;
    let y;
    let z;
    let r2;
    do {
      x = rndInt(st, 32769) - 16384;
      y = rndInt(st, 32769) - 16384;
      z = rndInt(st, 32769) - 16384;
      r2 = x * x + y * y + z * z;
    } while (r2 <= 16777216 || r2 > 268435456);
    const len = isqrt(r2);
    out[0] = Math.trunc((x * 16384) / len);
    out[1] = Math.trunc((y * 16384) / len);
    out[2] = Math.trunc((z * 16384) / len);
    const n = siteNormal(st, k, out);
    if (n[0] * st.sx + n[1] * st.sy + n[2] * st.sz > 67108864) return k; // lit by more than a quarter
  }
  return -1;
}
const SN = new Int32Array(3);
const SP = new Int32Array(3);
// the world normal, Q14, and the world point, Q16 LEDs, of direction u on lobe k
function siteNormal(st, k, u) {
  const a = st.ax;
  const ax = a[k * 3];
  const ay = a[k * 3 + 1];
  const az = a[k * 3 + 2];
  // point in the body, Q16 LEDs: the lobe's axes times u, plus its offset
  const bx = ((ax * u[0]) >> 2) + st.off[k];
  const by = (ay * u[1]) >> 2;
  const bz = (az * u[2]) >> 2;
  // normal in the body: u over the axes, made unit
  let nx = Math.trunc((u[0] * 4096) / ax);
  let ny = Math.trunc((u[1] * 4096) / ay);
  let nz = Math.trunc((u[2] * 4096) / az);
  const nl = isqrt(nx * nx + ny * ny + nz * nz);
  nx = Math.trunc((nx * 16384) / nl);
  ny = Math.trunc((ny * 16384) / nl);
  nz = Math.trunc((nz * 16384) / nl);
  const R = st.R;
  for (let i = 0; i < 3; i++) {
    SN[i] = fl(R[i * 3] * nx + R[i * 3 + 1] * ny + R[i * 3 + 2] * nz, 16);
    SP[i] = fl(R[i * 3] * bx + R[i * 3 + 1] * by + R[i * 3 + 2] * bz, 16);
  }
  return SN;
}

// throw one pebble from direction u on lobe k at speed sp, Q12 of the escape speed, in a cone of half-width cone, Q14
function launch(st, k, u, sp, cone) {
  if (st.n >= NP) return;
  siteNormal(st, k, u);
  const i = st.n++;
  // the direction: the normal and a random lean, made unit
  let dx = SN[0] + rndInt(st, 2 * cone + 1) - cone;
  let dy = SN[1] + rndInt(st, 2 * cone + 1) - cone;
  let dz = SN[2] + rndInt(st, 2 * cone + 1) - cone;
  const dl = Math.max(1, isqrt(dx * dx + dy * dy + dz * dz));
  dx = Math.trunc((dx * 16384) / dl);
  dy = Math.trunc((dy * 16384) / dl);
  dz = Math.trunc((dz * 16384) / dl);
  // a little above the ground
  const x = SP[0] + SN[0] * 4 + (rndInt(st, 129) - 64) * 512;
  const y = SP[1] + SN[1] * 4 + (rndInt(st, 129) - 64) * 512;
  const z = SP[2] + SN[2] * 4 + (rndInt(st, 129) - 64) * 512;
  st.px[i] = x;
  st.py[i] = y;
  st.pz[i] = z;
  // escape speed from here, Q16 LEDs a step: sqrt(2 mu / r)
  const r8 = Math.max(256, isqrt(fl(x, 8) * fl(x, 8) + fl(y, 8) * fl(y, 8) + fl(z, 8) * fl(z, 8)));
  const ve = isqrt(Math.floor((2 * MU * 1048576) / r8));
  const v = fl(fl(ve * sp, 12) * (3277 + rndInt(st, 1639)), 12);
  // and the ground's own speed, w x r
  const w = st.w;
  const R = st.R;
  const wx = fl(R[0] * w[0] + R[1] * w[1] + R[2] * w[2], 16);
  const wy = fl(R[3] * w[0] + R[4] * w[1] + R[5] * w[2], 16);
  const wz = fl(R[6] * w[0] + R[7] * w[1] + R[8] * w[2], 16);
  st.vx[i] = fl(v * dx, 14) + fl(wy * z - wz * y, 24);
  st.vy[i] = fl(v * dy, 14) + fl(wz * x - wx * z, 24);
  st.vz[i] = fl(v * dz, 14) + fl(wx * y - wy * x, 24);
  st.pb[i] = 450 + ((rndInt(st, 41) * rndInt(st, 41) * rndInt(st, 41)) >> 4);
  st.pg[i] = rndInt(st, 4096);
  st.pw[i] = 20 + rndInt(st, 41);
  st.pa[i] = 0;
}

function kill(st, i) {
  const j = --st.n;
  st.px[i] = st.px[j];
  st.py[i] = st.py[j];
  st.pz[i] = st.pz[j];
  st.vx[i] = st.vx[j];
  st.vy[i] = st.vy[j];
  st.vz[i] = st.vz[j];
  st.pb[i] = st.pb[j];
  st.pg[i] = st.pg[j];
  st.pw[i] = st.pw[j];
  st.pa[i] = st.pa[j];
}

// the Sun from Phase: 140 degrees round at 0, 65 at 1, standing up and to the left of the asteroid on the panel
function sun(st) {
  const al = 1593 - Math.floor((853 * st.k1) / 4096);
  st.al = al;
  const ps = 1400;
  const sa = SIN[al & 4095];
  st.sx = (sa * COS(ps)) >> 14;
  st.sy = (sa * SIN[ps]) >> 14;
  st.sz = COS(al);
}

// the lobes' centres in the world, Q16 LEDs, and their inverse scaled rotations: T maps world offsets to the lobe's unit
// sphere, Q16 per LED
const LC = new Int32Array(6);
const TM = new Int32Array(18);
function lobes(st) {
  const R = st.R;
  for (let k = 0; k < 2; k++) {
    const o = st.off[k];
    LC[k * 3] = fl(R[0] * o, 16);
    LC[k * 3 + 1] = fl(R[3] * o, 16);
    LC[k * 3 + 2] = fl(R[6] * o, 16);
    for (let i = 0; i < 3; i++) {
      const a = st.ax[k * 3 + i];
      for (let j = 0; j < 3; j++) TM[k * 9 + i * 3 + j] = Math.trunc((R[j * 3 + i] * 16) / a);
    }
  }
}

const TU = new Int32Array(3);
// one step: the tumble, the pebbles under the two lobes' pull, landings and escapes, and the ground's throws
function step(st) {
  tumble(st);
  lobes(st);
  const sp = 2950 + Math.floor((st.k4 * 2048) / 4096); // Launch: 0.72 of escape speed at 0, from 0.22 to 1.22
  // the burst: when one is due, a sunlit site throws 70 to 200 pebbles over the next steps, one in five twice as many and
  // faster; the asteroid recoils a little
  st.bnext--;
  if (st.bnext <= 0) {
    st.bnext = 480 + rndInt(st, 1500);
    const k = pickSite(st, st.bu);
    if (k >= 0) {
      st.bk = k;
      const big = rndInt(st, 5) === 0;
      st.bleft = big ? 220 + rndInt(st, 120) : 70 + rndInt(st, 130);
      st.bsp = big ? 4710 : 4096;
      const kick = (L0 * st.bleft) >> 13;
      for (let c = 0; c < 3; c++) st.L[c] += rndInt(st, 2 * kick + 1) - kick;
    }
  }
  if (st.bleft > 0) {
    for (let e = 0; e < 5 && st.bleft > 0; e++, st.bleft--) launch(st, st.bk, st.bu, fl(sp * st.bsp, 12), 5000);
  }
  // the trickle: a pebble from anywhere on the sunlit ground about four times a second
  if (rndInt(st, 14) === 0) {
    const k = pickSite(st, TU);
    if (k >= 0) launch(st, k, TU, fl(sp * (2867 + rndInt(st, 1639)), 12), 7000);
  }
  for (let i = 0; i < st.n; ) {
    let x = st.px[i];
    let y = st.py[i];
    let z = st.pz[i];
    let ax = 0;
    let ay = 0;
    let az = 0;
    let land = false;
    for (let k = 0; k < 2; k++) {
      const dx = x - LC[k * 3];
      const dy = y - LC[k * 3 + 1];
      const dz = z - LC[k * 3 + 2];
      const ex = dx >> 10;
      const ey = dy >> 10;
      const ez = dz >> 10;
      const r2 = ex * ex + ey * ey + ez * ez; // Q12 LED^2
      let b = r2 >> 15;
      if (b >= NGT) b = NGT - 1;
      const g0 = GT[b];
      const g = g0 + fl((GT[b + 1] - g0) * (r2 & 32767), 15);
      const gk = fl(g * st.mf[k], 14);
      ax -= fl(dx * gk, 30);
      ay -= fl(dy * gk, 30);
      az -= fl(dz * gk, 30);
      // inside the lobe? only near enough to be
      const am = st.ax[k * 3] >> 4;
      if (r2 < (am + 1) * (am + 1) * 4096) {
        const T = k * 9;
        const ox = fl(TM[T] * dx + TM[T + 1] * dy + TM[T + 2] * dz, 20);
        const oy = fl(TM[T + 3] * dx + TM[T + 4] * dy + TM[T + 5] * dz, 20);
        const oz = fl(TM[T + 6] * dx + TM[T + 7] * dy + TM[T + 8] * dz, 20);
        if (ox * ox + oy * oy + oz * oz < 16777216) land = true;
      }
    }
    st.vx[i] += ax;
    st.vy[i] += ay;
    st.vz[i] += az;
    x += st.vx[i];
    y += st.vy[i];
    z += st.vz[i];
    st.px[i] = x;
    st.py[i] = y;
    st.pz[i] = z;
    st.pa[i]++;
    const far = Math.abs(x) > 9830400 || Math.abs(y) > 9830400 || Math.abs(z) > 9830400; // 150 LEDs
    if (land || far || st.pa[i] > 5400) kill(st, i);
    else i++;
  }
}

export function update(dt, input, params) {
  if (!params.st) params.st = newState();
  const st = params.st;
  readKnobs(st, (input && input.knobValues) || [0, 2, 0, 0.06]);
  shape(st);
  spinTarget(st);
  sun(st);
  let us = Math.round(dt * 1e6);
  if (us > 100000) us = 100000;
  if (!st.init) {
    st.init = true;
    st.seed = (rnd32() | 1) >>> 0;
    buildBoulders(st, st.BG);
    // a push in a random direction; the pull brings it to the tumble Spin asks for within the run-in
    for (let c = 0; c < 3; c++) st.L[c] = rndInt(st, 2 * L0 + 1) - L0;
    st.L[1] += L0;
    const ll = Math.max(1, isqrt(st.L[0] * st.L[0] + st.L[1] * st.L[1] + st.L[2] * st.L[2]));
    for (let c = 0; c < 3; c++) st.L[c] = Math.trunc((st.L[c] * L0) / ll);
    st.bnext = 360 + rndInt(st, 120); // a burst in the run-in, so the fan is in the air at the opening
    for (let k = 0; k < PRE; k++) {
      step(st);
      st.step = (st.step + 1) % 1048576;
    }
  }
  st.tacc += us;
  while (st.tacc >= TICK) {
    st.tacc -= TICK;
    step(st);
    st.step = (st.step + 1) % 1048576;
  }
}

const LL = new Int32Array(NPIX); // light on the LEDs
const XLO = new Int16Array(H).fill(W);
const XHI = new Int16Array(H).fill(-1);
function touch(y, x0, x1) {
  if (x0 < XLO[y]) XLO[y] = x0;
  if (x1 > XHI[y]) XHI[y] = x1;
}

// per frame, per lobe: Q12 copies of the ray's direction and the Sun's in the lobe's sphere, their products, the silhouette's
// box, and the place of the row start
const LD = new Int32Array(6);
const LS = new Int32Array(6);
const LA = new Int32Array(2);
const LIA = [0, 0];
const LDS = new Int32Array(2);
const LSS = new Int32Array(2);
const LTH = [0, 0];
const LDG = [0, 0]; // -D below this is near enough the limb to glow
const LDGS = [0, 0];
const LRS = [0, 0]; // 2^40 over the Sun's length in the sphere times 4096
const BX0 = new Int32Array(2);
const BX1 = new Int32Array(2);
const BY0 = new Int32Array(2);
const BY1 = new Int32Array(2);
const OR = new Int32Array(6); // o at the row's start, Q17
const OX = new Int32Array(6); // o's step along a row, Q17
const OC = new Int32Array(6); // -2 T c, Q17

export function draw(display, params) {
  const st = params.st;
  if (!st) return;
  lobes(st);
  const twoLobes = st.k2 > 4300;
  const sx16 = st.sx * 4;
  const sy16 = st.sy * 4;
  const sz16 = st.sz * 4;
  let y0 = H;
  let y1 = -1;
  for (let k = 0; k < (twoLobes ? 2 : 1); k++) {
    const T = k * 9;
    // the ray along z and the Sun in the lobe's sphere, Q12 per LED
    for (let i = 0; i < 3; i++) {
      LD[k * 3 + i] = TM[T + i * 3 + 2] >> 4;
      LS[k * 3 + i] = (TM[T + i * 3] * sx16 + TM[T + i * 3 + 1] * sy16 + TM[T + i * 3 + 2] * sz16) >> 20;
    }
    const dx = LD[k * 3];
    const dy = LD[k * 3 + 1];
    const dz = LD[k * 3 + 2];
    LA[k] = dx * dx + dy * dy + dz * dz;
    LIA[k] = Math.floor(1099511627776 / LA[k]);
    LDS[k] = dx * LS[k * 3] + dy * LS[k * 3 + 1] + dz * LS[k * 3 + 2];
    const ssx = LS[k * 3];
    const ssy = LS[k * 3 + 1];
    const ssz = LS[k * 3 + 2];
    LSS[k] = ssx * ssx + ssy * ssy + ssz * ssz;
    LTH[k] = isqrt(LSS[k]) * 4064; // the most a boulder's tilt can add to the lit side
    // the dust glows out to where the ray passes 1.56 times the lobe's radius squared from its centre
    LDG[k] = LA[k] * 9395241;
    LDGS[k] = Math.max(1, Math.floor(LDG[k] / 256));
    LRS[k] = Math.floor(1099511627776 / Math.max(1, isqrt(LSS[k]) * 4096));
    // o = T (p - c): its step along a row and at the row's start, Q17
    const cx = LC[k * 3];
    const cy = LC[k * 3 + 1];
    const cz = LC[k * 3 + 2];
    for (let i = 0; i < 3; i++) {
      OX[k * 3 + i] = 2 * TM[T + i * 3];
      OC[k * 3 + i] = -2 * fl(TM[T + i * 3] * cx + TM[T + i * 3 + 1] * cy + TM[T + i * 3 + 2] * cz, 16);
    }
    // the silhouette's box: half widths sqrt(sum R_ik^2 a_k^2)
    const R = st.R;
    let ex = 0;
    let ey = 0;
    for (let i = 0; i < 3; i++) {
      const a = st.ax[k * 3 + i];
      ex += fl(R[i] * R[i], 16) * a * a;
      ey += fl(R[3 + i] * R[3 + i], 16) * a * a;
    }
    const hw = (isqrt(Math.floor(ex / 65536)) >> 4) + 2;
    const hh = (isqrt(Math.floor(ey / 65536)) >> 4) + 2;
    const scx = CXL + fl(cx, 16);
    const scy = CYL - fl(cy, 16);
    BX0[k] = Math.max(0, scx - hw);
    BX1[k] = Math.min(W - 1, scx + hw);
    BY0[k] = Math.max(0, scy - hh);
    BY1[k] = Math.min(H - 1, scy + hh);
    if (BY0[k] < y0) y0 = BY0[k];
    if (BY1[k] > y1) y1 = BY1[k];
  }
  const nl = twoLobes ? 2 : 1;
  const BG = st.BG;
  const BI = 3600;
  const GB = (2200 * PF[st.al >> 3]) >> 12; // the dust over the limb scatters forward like the pebbles
  for (let py = y0; py <= y1; py++) {
    let x0 = W;
    let x1 = -1;
    for (let k = 0; k < nl; k++) {
      if (py < BY0[k] || py > BY1[k]) continue;
      if (BX0[k] < x0) x0 = BX0[k];
      if (BX1[k] > x1) x1 = BX1[k];
    }
    if (x1 < x0) continue;
    const Yh = 123 - 2 * py;
    for (let k = 0; k < nl; k++) {
      const T = k * 9;
      for (let i = 0; i < 3; i++) OR[k * 3 + i] = TM[T + i * 3] * (2 * x0 - 63) + TM[T + i * 3 + 1] * Yh + OC[k * 3 + i];
    }
    for (let px = x0; px <= x1; px++) {
      let best = -1;
      let bz = -2147483647;
      let bD = 0;
      let glow = 0;
      for (let k = 0; k < nl; k++) {
        if (px < BX0[k] || px > BX1[k] || py < BY0[k] || py > BY1[k]) continue;
        const ox = OR[k * 3] >> 5;
        const oy = OR[k * 3 + 1] >> 5;
        const oz = OR[k * 3 + 2] >> 5;
        const Bq = ox * LD[k * 3] + oy * LD[k * 3 + 1] + oz * LD[k * 3 + 2];
        const Cq = ox * ox + oy * oy + oz * oz - 16777216;
        const D = Bq * Bq - LA[k] * Cq;
        if (D < 0) {
          // just off the limb: fine dust hanging over the ground, lit where the ray passes the sunward side
          if (-D < LDG[k]) {
            const gi = Math.floor(-D / LDGS[k]);
            const zc = -fl(Bq * LIA[k], 32);
            const sc = ox * LS[k * 3] + oy * LS[k * 3 + 1] + oz * LS[k * 3 + 2] + ((zc * (LDS[k] >> 2)) >> 6);
            if (sc > 0) glow += fl(GL[gi > 255 ? 255 : gi] * fl(sc * LRS[k], 28), 12);
          }
          continue;
        }
        const sd = fsqrt(D);
        const z8 = fl((sd - Bq) * LIA[k], 32);
        if (z8 > bz) {
          bz = z8;
          best = k;
          bD = sd;
        }
      }
      if (best < 0 && glow > 0) {
        const g = (glow * GB) >> 12;
        if (g > 0) LL[py * W + px] = g;
      }
      if (best >= 0) {
        const k = best;
        const ox = OR[k * 3] >> 5;
        const oy = OR[k * 3 + 1] >> 5;
        const oz = OR[k * 3 + 2] >> 5;
        let mu = bD;
        let m0 = ox * LS[k * 3] + oy * LS[k * 3 + 1] + oz * LS[k * 3 + 2] + ((bz * (LDS[k] >> 2)) >> 6);
        if (m0 + LTH[k] > 0) {
          // the point on the lobe's sphere, Q12
          let hx = ox + ((bz * LD[k * 3]) >> 8);
          const hy = oy + ((bz * LD[k * 3 + 1]) >> 8);
          let hz = oz + ((bz * LD[k * 3 + 2]) >> 8);
          if (k === 1) {
            hx = -hx;
            hz = -hz;
          }
          // the boulders' tilt from the octahedral map
          const l1 = Math.abs(hx) + Math.abs(hy) + Math.abs(hz);
          const rl = RL1[Math.min(511, l1 >> 4)];
          let u = (hx * rl) >> 12;
          let v = (hy * rl) >> 12;
          if (hz < 0) {
            const u0 = u;
            u = u0 < 0 ? -(4096 - Math.abs(v)) : 4096 - Math.abs(v);
            v = v < 0 ? -(4096 - Math.abs(u0)) : 4096 - Math.abs(u0);
          }
          let iu = (u + 4096) >> 7;
          let iv = (v + 4096) >> 7;
          iu = iu < 0 ? 0 : iu > 63 ? 63 : iu;
          iv = iv < 0 ? 0 : iv > 63 ? 63 : iv;
          const o = (iv * 64 + iu) * 3;
          let gx = BG[o] * 32;
          const gy = BG[o + 1] * 32;
          let gz = BG[o + 2] * 32;
          if (k === 1) {
            gx = -gx;
            gz = -gz;
          }
          m0 += gx * LS[k * 3] + gy * LS[k * 3 + 1] + gz * LS[k * 3 + 2];
          mu += gx * LD[k * 3] + gy * LD[k * 3 + 1] + gz * LD[k * 3 + 2];
          if (mu < 1) mu = 1;
          if (m0 > 0 && nl === 2) {
            // the other lobe's shadow
            const j = 1 - k;
            const qx = (OR[j * 3] >> 5) + ((bz * LD[j * 3]) >> 8);
            const qy = (OR[j * 3 + 1] >> 5) + ((bz * LD[j * 3 + 1]) >> 8);
            const qz = (OR[j * 3 + 2] >> 5) + ((bz * LD[j * 3 + 2]) >> 8);
            const tau = qx * LS[j * 3] + qy * LS[j * 3 + 1] + qz * LS[j * 3 + 2];
            if (tau < 0) {
              const cj = qx * qx + qy * qy + qz * qz - 16777216;
              if (cj <= 0 || tau * tau >= LSS[j] * cj) m0 = 0;
            }
          }
          if (m0 > 0 && m0 + mu >= 1024) {
            const tot = m0 + mu;
            const sh = blen(tot) - 10;
            const r10 = Math.floor((Math.floor(m0 / P2[sh]) * RCP[Math.floor(tot / P2[sh]) - 512]) / 1024);
            const p = py * W + px;
            LL[p] = (r10 * BI) >> 10;
          }
        }
      }
      for (let k = 0; k < nl; k++) {
        OR[k * 3] += OX[k * 3];
        OR[k * 3 + 1] += OX[k * 3 + 1];
        OR[k * 3 + 2] += OX[k * 3 + 2];
      }
    }
    touch(py, x0, x1);
  }
  // the pebbles: hidden behind a lobe, dark in a lobe's shadow, otherwise a glint of the forward-scattered Sun
  const pf = PF[st.al >> 3];
  for (let i = 0; i < st.n; i++) {
    const x = st.px[i];
    const y = st.py[i];
    const z = st.pz[i];
    const X8 = CXL * 8 + (x >> 13);
    const Y8 = CYL * 8 - (y >> 13);
    const cx = (X8 >> 3) - 1;
    const cy = (Y8 >> 3) - 1;
    if (cx < -2 || cx > W || cy < -2 || cy > H) continue;
    let dark = false;
    for (let k = 0; k < nl && !dark; k++) {
      const T = k * 9;
      const dx = x - LC[k * 3];
      const dy = y - LC[k * 3 + 1];
      const dz = z - LC[k * 3 + 2];
      const ox = fl(TM[T] * dx + TM[T + 1] * dy + TM[T + 2] * dz, 20);
      const oy = fl(TM[T + 3] * dx + TM[T + 4] * dy + TM[T + 5] * dz, 20);
      const oz = fl(TM[T + 6] * dx + TM[T + 7] * dy + TM[T + 8] * dz, 20);
      const c = ox * ox + oy * oy + oz * oz - 16777216;
      if (c <= 0) {
        dark = true;
        break;
      }
      const tv = ox * LD[k * 3] + oy * LD[k * 3 + 1] + oz * LD[k * 3 + 2];
      if (tv < 0 && tv * tv >= LA[k] * c) dark = true;
      const ts = ox * LS[k * 3] + oy * LS[k * 3 + 1] + oz * LS[k * 3 + 2];
      if (ts < 0 && ts * ts >= LSS[k] * c) dark = true;
    }
    if (dark) continue;
    const tw = 3072 + (SIN[(st.pg[i] + st.pw[i] * st.step) & 4095] >> 4);
    const l = (((st.pb[i] * pf) >> 12) * tw) >> 12;
    const kw = ((Y8 & 7) * 8 + (X8 & 7)) * 9;
    for (let j = 0; j < 3; j++) {
      const yy = cy + j;
      if (yy < 0 || yy >= H) continue;
      let lo = W;
      let hi = -1;
      for (let ii = 0; ii < 3; ii++) {
        const xx = cx + ii;
        if (xx < 0 || xx >= W) continue;
        const wgt = KW[kw + j * 3 + ii];
        if (wgt === 0) continue;
        LL[yy * W + xx] += (l * wgt) >> 8;
        if (xx < lo) lo = xx;
        hi = xx;
      }
      if (hi >= lo) touch(yy, lo, hi);
    }
  }
  for (let y = 0; y < H; y++) {
    const a = XLO[y];
    const b = XHI[y];
    if (b < a) continue;
    for (let x = a; x <= b; x++) {
      const p = y * W + x;
      const v = LL[p];
      if (v <= 0) continue;
      LL[p] = 0;
      const t = TONE[v > 4095 ? 4095 : v];
      if (t < 6) continue;
      display.setPixel(x, y, (RR[t] * t) >> 8, (RG[t] * t) >> 8, (RB[t] * t) >> 8);
    }
    XLO[y] = W;
    XHI[y] = -1;
  }
}
