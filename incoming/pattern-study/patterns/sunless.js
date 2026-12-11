// ===== Patternflow pattern =====
// Title:   Sunless
// Family:  nearlamp
// Idea:    An icy planet adrift between the stars with no sun of its own, lit only by a molten moon that circles it at two of its radii: because the lamp is that close, it lights a cap smaller than half the globe, bright as a lamp held to a ball under the moon and falling off fast toward a horizon ring, the grooves and craters of the ice catch the light where it rakes, the cap slides round the globe as the moon swings in front of it, beside it and behind it, the moon's own glowing cloud shows the dark globe in silhouette as it passes behind, its far orbit bends with a slow wobble, and now and then a lava fountain flares on the moon and the whole cap blooms white.
// Author:  patternflow-lab
// Date:    2026-12-11
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: free-floating planets that keep warm under thick hydrogen (Stevenson, 1999, from memory) and the moons a planet can carry out of its system with it; Io's tidal heating, kept up by an orbit Europa forces eccentric, and its lava fountains (Peale, Cassen and Reynolds, 1979, from memory); a point lamp's light falling as the cosine over the distance squared, which leaves a cap of half-angle acos(R/d) lit; Ganymede's grooved and cratered ice for the ground (from memory); the planet, its moon and their numbers are invented: the moon 0.165 of the planet across at 1.5 to 2.9 radii, an orbit pressed into 26 seconds at 2 radii, the moon's crust near 1300 K; original, pattern round 421
// Round:   421
// ===============================
// @matrix 64x128
// @knobs Reach=-1..1, Incline=0..4, Tides=-1..1, Haze=-1..1
//
// Knob 1: Reach. How far out the moon circles. At -1 it is 1.5 radii from the planet's centre, the lit cap is a small hot spot 48 degrees across under it and the moon goes round in 17 seconds; at 0 it is 2 radii out, the cap reaches 60 degrees and an orbit takes 26 seconds; at 1 it is 2.9 radii out, nearly half the globe is lit, softly, and the moon sweeps the top and bottom of the panel every 45 seconds.
// Knob 2: Tilt. How open the moon's orbit is to you. At 0 it is edge on and the moon crosses the middle of the globe in front, then disappears behind it; at 2 it is 22 degrees open and the crossings run across one side; at 4 it is 44 degrees open, the moon passes wide of the globe and out past the panel's sides, and the lit cap wheels round the rim.
// Knob 3: Tides. How eccentric the moon's orbit is, and so how hard the planet's pull kneads it. At -1 the orbit is round, the moon is a calm dark red and its light is steady; at 0 the orbit is 0.12 eccentric, the moon swoops in and out and fountains flare every ten seconds or so; at 1 it is as eccentric as it can be without grazing the planet, the moon burns yellow, the light swells at every close pass and fountains go up every few seconds.
// Knob 4: Haze. How much hydrogen haze the planet holds. At -1 it is airless, the cap ends sharp and the grooves stand out to its edge; at 0 a thin haze softens the edge and rims the lit side; at 1 the haze carries the light well past the horizon, veils the ground and lights a ring round the globe when the moon is behind it.

const W = 64;
const H = 128;
const CX = 512; // the globe's centre in 16ths of an LED
const CY = 1024;
const RQ = 416; // its radius, 26 LEDs in 16ths
const OUTR = 5079; // the haze ring runs out to 1.24 radii (Q12)
const RM = 676; // the moon's radius, 0.165 of the planet's (Q12)
const KROT = 28444; // the planet turns in 151 s (2^32 / ms)
const KOM = 20355; // the moon's orbit turns its long axis round in 211 s
const KWOB = 44278; // the orbit's tilt wobbles over 97 s
const KSWY = 24826; // and its line sways over 173 s
const KBR = [184332, 102999, 63253]; // the moon's crust breathes over 23.3, 41.7 and 67.9 s
const NL = 6; // lava lakes on the moon
const NE = 4; // fountains at once
const KAG = [33554, 21474, 13421]; // the airglow's patches drift over 128, 200 and 320 s
// the spin axis and the equator's two directions in screen space (x right, y up, z toward you), Q12
const AX = [-825, 3711, 1526];
const E1 = [4012, 763, 314];
const E2 = [0, 1557, -3788];
// CORDIC: atan(2^-i) in 1/262144 of a turn
const ATN = [32768, 19344, 10221, 5188, 2604, 1303, 652, 326, 163, 81, 41, 20, 10, 5, 3, 1];

// sine in Q14, 1024 steps a turn, from Bhaskara's rational approximation in integers
const SIN = new Int32Array(1024);
for (let i = 0; i < 512; i++) {
  const v = i * (512 - i);
  const q = Math.floor((v * 262144) / (1310720 - 4 * v));
  SIN[i] = q;
  SIN[i + 512] = -q;
}
// the sine of an angle in 1/262144 of a turn, interpolated, Q14
function sinA(a8) {
  const i = (a8 >> 8) & 1023;
  const f = a8 & 255;
  const s0 = SIN[i];
  const s1 = SIN[(i + 1) & 1023];
  return s0 + (((s1 - s0) * f) >> 8);
}
function cosA(a8) {
  return sinA(a8 + 65536);
}
function s12(a8) {
  return sinA(a8) >> 2;
}
function c12(a8) {
  return sinA(a8 + 65536) >> 2;
}

let rs = 1;
const rnd = () => {
  rs = (rs ^ (rs << 13)) >>> 0;
  rs = (rs ^ (rs >>> 17)) >>> 0;
  rs = (rs ^ (rs << 5)) >>> 0;
  return rs;
};
const rnd32 = () => Math.floor(Math.random() * 4294967296);

function isqrt(n) {
  if (n <= 0) return 0;
  let x = 1;
  while (x * x <= n) x <<= 1;
  let lo = x >> 1;
  let hi = x;
  while (hi - lo > 1) {
    const m = (lo + hi) >> 1;
    if (m * m <= n) lo = m;
    else hi = m;
  }
  return lo;
}

// the angle of (x, y) in 1/262144 of a turn, by CORDIC in integers
function atan2i(y, x) {
  let X = x * 256;
  let Y = y * 256;
  let z = 0;
  if (X < 0) {
    X = -X;
    Y = -Y;
    z = 131072;
  }
  for (let i = 0; i < 16; i++) {
    const nx = Y > 0 ? X + (Y >> i) : X - (Y >> i);
    const ny = Y > 0 ? Y - (X >> i) : Y + (X >> i);
    z += Y > 0 ? ATN[i] : -ATN[i];
    X = nx;
    Y = ny;
  }
  return z & 262143;
}

// a unit vector from the sine of its latitude and its longitude, Q12
function unitVec(s, lon, out) {
  const c = isqrt(16777216 - s * s);
  out[0] = (c * c12(lon)) >> 12;
  out[1] = (c * s12(lon)) >> 12;
  out[2] = s;
}

// the globe's height z (Q12) by radius squared (Q24 >> 13)
const ZT = new Int32Array(2048);
for (let i = 0; i < 2048; i++) ZT[i] = isqrt((2048 - i) * 8192 - 4096);

// a smooth step 0 to 256 over 0 to 256
const SMOOTH = new Int32Array(257);
for (let i = 0; i <= 256; i++) SMOOTH[i] = (i * i * (768 - 2 * i)) >> 16;

// one over the distance to the moon, cubed and plain, by its square (Q12 >> 5), Q12 and capped at 8
const TI3 = new Int32Array(2048);
const TI1 = new Int32Array(2048);
for (let i = 0; i < 2048; i++) {
  const l2 = i * 32 + 16;
  const l = isqrt(l2 * 4096); // Q12
  const l3 = (((l * l) >> 12) * l) >> 12;
  let v = Math.floor(16777216 / l3);
  TI3[i] = v > 32767 ? 32767 : v;
  v = Math.floor(16777216 / l);
  TI1[i] = v > 32767 ? 32767 : v;
}

// the moon is a lamp 0.165 radii across, so near the horizon only part of it is up: the light by n.L over the
// band where it sets, (n.L + rm)^2 / 4rm, and how much of the ground's relief still shows, out of 256 (index (n.L + rm) >> 2)
const NQS = (2 * RM) >> 2;
const QS = new Int32Array(NQS + 1);
const VS = new Int32Array(NQS + 1);
for (let k = 0; k <= NQS; k++) {
  const m = k * 4;
  QS[k] = Math.floor((m * m) / (4 * RM));
  VS[k] = SMOOTH[(k * 256 / NQS) | 0];
}

// the eye's curve: a channel's light (in 16ths) to a level, 300 x / (x + 60), to 255
const TM = new Int32Array(1024);
for (let i = 0; i < 1024; i++) {
  const v = Math.floor((i * 300) / (i + 60));
  TM[i] = v > 255 ? 255 : v;
}

// the haze's phase function, Henyey-Greenstein with g = 0.55, by the cosine of the scattering angle ((cos + 4096) >> 5),
// 256 at a right angle
const HGT = new Int32Array(257);
{
  // (1 + g^2 - 2 g cos)^1.5, g = 0.55: 1.3025 - 1.1 cos
  const den0 = 5335; // 1.3025 in Q12
  const r0 = isqrt(den0 * 4096);
  const d0 = (den0 * r0) >> 12; // (1.3025)^1.5 in Q12
  for (let i = 0; i <= 256; i++) {
    const c = i * 32 - 4096;
    const den = den0 - ((4506 * c) >> 12);
    const rt = isqrt(den * 4096);
    const d15 = (den * rt) >> 12;
    HGT[i] = Math.floor((d0 * 256) / d15);
  }
}

// the moon's glow round it by distance squared in quarter LEDs squared (index < 512), out of 256: (1 + r^2 / 4)^-2,
// eased to nothing at 5.6 LEDs
const GLW = new Int32Array(512);
for (let i = 0; i < 512; i++) {
  const q = Math.floor((256 * 16) / (16 + i));
  const v = (q * q) >> 8;
  const cut = i > 256 ? Math.floor(((512 - i) * 256) / 256) : 256;
  GLW[i] = (v * cut) >> 8;
}

// colour and light of molten rock by temperature, 20 K a step from 1000 K (index 0 to 63), eyes adapted to it
const TA = [
  [255, 72, 8],
  [255, 92, 14],
  [255, 112, 24],
  [255, 130, 40],
  [255, 148, 62],
  [255, 165, 86],
  [255, 182, 112],
  [255, 198, 140],
];
const LUA = [2090, 2990, 4096, 5370, 6770, 8360, 10120, 12040]; // (T / 1400)^2, Q12
const TCR = new Int32Array(64);
const TCG = new Int32Array(64);
const TCB = new Int32Array(64);
const TLU = new Int32Array(64);
for (let i = 0; i < 64; i++) {
  const j = i / 10 | 0;
  const f = i - j * 10;
  const j1 = j < 7 ? j + 1 : 7;
  TCR[i] = (TA[j][0] * (10 - f) + TA[j1][0] * f) / 10 | 0;
  TCG[i] = (TA[j][1] * (10 - f) + TA[j1][1] * f) / 10 | 0;
  TCB[i] = (TA[j][2] * (10 - f) + TA[j1][2] * f) / 10 | 0;
  TLU[i] = (LUA[j] * (10 - f) + LUA[j1] * f) / 10 | 0;
}

// the ground's colour by terrain, dark old ice to bright grooved ice and fresh ejecta, out of 256
const ALR = new Int32Array(256);
const ALG = new Int32Array(256);
const ALB = new Int32Array(256);
for (let i = 0; i < 256; i++) {
  if (i < 128) {
    ALR[i] = 64 + (((150 - 64) * i) >> 7);
    ALG[i] = 48 + (((146 - 48) * i) >> 7);
    ALB[i] = 42 + (((150 - 42) * i) >> 7);
  } else {
    const k = i - 128;
    ALR[i] = 150 + (((236 - 150) * k) >> 7);
    ALG[i] = 146 + (((240 - 146) * k) >> 7);
    ALB[i] = 150 + (((255 - 150) * k) >> 7);
  }
}

// a crater's profile by distance over its radius (index q * 32, to 2.5 radii): a bowl, a raised rim, an apron.
// heights in 1/65536 of the planet's radius for a crater of depth 1024
const CRP = new Int32Array(81);
for (let i = 0; i <= 80; i++) {
  const q = i * 128; // Q12
  let h;
  if (q < 4096) h = -1024 + ((((q * q) >> 12) * 1300) >> 12); // bowl, up to +276 at the rim
  else if (q < 6144) {
    const u = q - 4096; // 0 to 2048
    const w = 2048 - u;
    h = (((w * w) >> 11) * 276) >> 11;
  } else h = 0;
  CRP[i] = h;
}

const TW_ = 128; // texture: 128 longitudes
const TH_ = 64; // 64 rows even in the sine of latitude

function buildGround(s) {
  const hgt = new Int32Array(TW_ * TH_);
  const ter = new Int32Array(TW_ * TH_);
  const P = new Int32Array(TW_ * TH_ * 3);
  const v3 = [0, 0, 0];
  for (let v = 0; v < TH_; v++) {
    const sv = ((v * 2 + 1) * 4096) / TH_ - 4096 | 0;
    for (let u = 0; u < TW_; u++) {
      unitVec(sv, (u * 2 + 1) * 1024, v3);
      const k = (v * TW_ + u) * 3;
      P[k] = v3[0];
      P[k + 1] = v3[1];
      P[k + 2] = v3[2];
      ter[v * TW_ + u] = 40;
    }
  }
  // broad lanes of young grooved ice along small circles, each scored with parallel ridges
  const NG = 4;
  for (let g = 0; g < NG; g++) {
    const gv = [0, 0, 0];
    unitVec(((rnd() & 8191) - 4096), rnd() & 262143, gv);
    const off = (rnd() & 2047) - 1024; // the lane's circle, the sine of its offset from a great circle
    const hw = 420 + (rnd() & 511); // half width, 6 to 13 degrees
    const fr = 30 + (rnd() & 15); // ridges: one every 0.18 to 0.27 radians
    const amp = 500 + (rnd() & 511);
    for (let i = 0; i < TW_ * TH_; i++) {
      const d = ((P[i * 3] * gv[0] + P[i * 3 + 1] * gv[1] + P[i * 3 + 2] * gv[2]) >> 12) - off;
      const ad = d < 0 ? -d : d;
      if (ad >= hw + 120) continue;
      // edge taper over 120
      const tp = ad <= hw ? 256 : 256 - (((ad - hw) * 256) / 120 | 0);
      const rid = sinA(d * fr * 8);
      hgt[i] += (((rid * amp) >> 14) * tp) >> 8;
      const tv = 150 + (((rid + 16384) * 50) >> 15); // 150 to 200 across the ridges
      const nt = ter[i] + (((tv - ter[i]) * tp) >> 8);
      if (nt > ter[i]) ter[i] = nt;
    }
  }
  // craters: a few old wide ones, many small; a third fresh, ringed with bright ejecta
  const NC = 60;
  for (let c = 0; c < NC; c++) {
    const cv = [0, 0, 0];
    unitVec(((rnd() & 8191) - 4096), rnd() & 262143, cv);
    const h = rnd();
    const big = c < 7;
    const rad = big ? 600 + (h & 511) : 250 + (h & 255); // radius as a chord, Q12: 0.15 to 0.27 or 0.06 to 0.12
    const dep = big ? 1400 + ((h >>> 8) & 1023) : 1000 + ((h >>> 8) & 767);
    const fresh = !big && (h >>> 20) % 3 === 0;
    const r25 = (rad * 5) >> 1;
    const rf = fresh ? rad * 4 : r25;
    const lim = 2 * 4096 - ((rf * rf) >> 12); // 2 - chord^2, i.e. 2 cos
    const sp = (h >>> 24) & 63; // the rays' twist
    for (let i = 0; i < TW_ * TH_; i++) {
      const dt = (P[i * 3] * cv[0] + P[i * 3 + 1] * cv[1] + P[i * 3 + 2] * cv[2]) >> 12;
      if (dt * 2 <= lim) continue;
      const ch = isqrt((4096 - dt) * 8192); // the chord to the crater's centre, Q12
      const q = ((ch * 4096) / rad) | 0;
      if (q < 10240) hgt[i] += (CRP[q >> 7] * dep) >> 10;
      if (q < 4096) ter[i] = ter[i] < 120 ? 120 : ter[i];
      if (fresh && q < 16384) {
        // rays: bright streaks by direction from the centre, fading out to four radii
        const ex = P[i * 3] - cv[0];
        const ey = P[i * 3 + 1] - cv[1];
        const ez = P[i * 3 + 2] - cv[2];
        const az = atan2i(ex + ez, ey - ez);
        const ray = sinA((az * 7) + sp * 4096) + sinA((az * 13) + sp * 9000);
        const fall = q < 4096 ? 256 : 256 - (((q - 4096) * 256) / 12288 | 0);
        let b = q < 5000 ? 230 : 120 + ((ray > 0 ? ray : 0) * 130 >> 15);
        b = 40 + (((b - 40) * fall) >> 8);
        if (b > ter[i]) ter[i] = b > 255 ? 255 : b;
      }
    }
  }
  // the slopes east and north, Q7, from differences two texels apart
  for (let v = 0; v < TH_; v++) {
    const sv = ((v * 2 + 1) * 4096) / TH_ - 4096 | 0;
    let cl = isqrt(16777216 - sv * sv);
    if (cl < 400) cl = 400;
    for (let u = 0; u < TW_; u++) {
      const i = v * TW_ + u;
      const de = hgt[v * TW_ + ((u + 1) & 127)] - hgt[v * TW_ + ((u + 127) & 127)];
      const vn = v < TH_ - 1 ? v + 1 : v;
      const vs = v > 0 ? v - 1 : v;
      const dn = (hgt[vn * TW_ + u] - hgt[vs * TW_ + u]) * 2 / (vn - vs) | 0;
      let ge = ((de * 163) / (cl * 2)) | 0;
      let gn = (dn * cl) >> 17;
      ge = ge > 127 ? 127 : ge < -127 ? -127 : ge;
      gn = gn > 127 ? 127 : gn < -127 ? -127 : gn;
      s.GE[i] = ge;
      s.GN[i] = gn;
      s.TT[i] = ter[i] > 255 ? 255 : ter[i];
    }
  }
}

// state
let st = null;

function newState() {
  return {
    built: false,
    first: true,
    place: false,
    tms: 0,
    tr: 0,
    k1s: 0,
    k2s: 0,
    k3s: 0,
    k4s: 0,
    mph: 0, // the moon's mean anomaly, 2^32 a turn
    om0: 0,
    wob0: 0,
    swy0: 0,
    br0: [0, 0, 0],
    // the ground
    TT: new Uint8Array(TW_ * TH_),
    GE: new Int8Array(TW_ * TH_),
    GN: new Int8Array(TW_ * TH_),
    // the LEDs of the globe and its haze, row by row
    SX0: new Int32Array(H),
    SX1: new Int32Array(H),
    BASE: new Int32Array(H),
    KIND: null,
    NX: null, NY: null, NZ: null, EX: null, EY: null, EZ: null, TX: null, TY: null, TZ: null,
    U0: null, VV: null, SL: null, AG: null, AZ: null,
    PAT: new Int32Array(256), // the airglow round the limb this frame, out of 256
    ag0: [0, 0, 0],
    // the haze, by knob
    hzk: -99999,
    hzAmt: 0, hzH: 0, hzDip: 0, bumpK: 256,
    TRN: new Int32Array(64), // ground seen through the haze by slant
    HZV: new Int32Array(64), // haze along the view by slant
    HZR: new Int32Array(64), // haze of the ring by height
    // the lakes and fountains, in the moon's own frame (x toward the planet, z along its orbit's pole), Q12
    lx: new Int32Array(NL), ly: new Int32Array(NL), lz: new Int32Array(NL), lph: new Int32Array(NL), lk: new Int32Array(NL),
    eOn: new Uint8Array(NE), eAge: new Int32Array(NE), eLife: new Int32Array(NE), eAmp: new Int32Array(NE),
    ex: new Int32Array(NE), ey: new Int32Array(NE), ez: new Int32Array(NE),
    nextE: 0,
    // the frame
    mx: 0, my: 0, mz: 0, mm: 0,
    Lr: 0, Lg: 0, Lb: 0, // the moon's light on the planet
    rot: 0,
    mpx: 0, mpy: 0, mq: 0, invq: 0,
    haloS: 0, hR: 0, hG: 0, hB: 0,
    cR: 0, cG: 0, cB: 0, // the crust's colour as drawn
    scx: new Int32Array(NL + NE), scy: new Int32Array(NL + NE), scz: new Int32Array(NL + NE), // spots in screen space
    scos: new Int32Array(NL + NE), // 1 - cos of each spot's radius, Q12
    sinv: new Int32Array(NL + NE), // 256 * 65536 over it
    sR: new Int32Array(NL + NE), sG: new Int32Array(NL + NE), sB: new Int32Array(NL + NE),
  };
}

function buildGlobe(s) {
  // count the LEDs first
  let n = 0;
  const r2o = (OUTR * OUTR);
  for (let y = 0; y < H; y++) {
    let x0 = W;
    let x1 = -1;
    const gy = (((CY - (y * 16 + 8)) * 4096) / RQ) | 0;
    for (let x = 0; x < W; x++) {
      const gx = ((((x * 16 + 8) - CX) * 4096) / RQ) | 0;
      if (gx * gx + gy * gy < r2o) {
        if (x < x0) x0 = x;
        x1 = x;
      }
    }
    s.SX0[y] = x0;
    s.SX1[y] = x1;
    s.BASE[y] = n;
    if (x1 >= x0) n += x1 - x0 + 1;
  }
  s.KIND = new Uint8Array(n);
  s.NX = new Int16Array(n);
  s.NY = new Int16Array(n);
  s.NZ = new Int16Array(n);
  s.EX = new Int16Array(n);
  s.EY = new Int16Array(n);
  s.EZ = new Int16Array(n);
  s.TX = new Int16Array(n);
  s.TY = new Int16Array(n);
  s.TZ = new Int16Array(n);
  s.U0 = new Uint16Array(n);
  s.VV = new Uint8Array(n);
  s.SL = new Uint8Array(n);
  s.AG = new Uint8Array(n);
  s.AZ = new Uint8Array(n);
  for (let y = 0; y < H; y++) {
    const gy = (((CY - (y * 16 + 8)) * 4096) / RQ) | 0;
    for (let x = s.SX0[y]; x <= s.SX1[y]; x++) {
      const k = s.BASE[y] + x - s.SX0[y];
      const gx = ((((x * 16 + 8) - CX) * 4096) / RQ) | 0;
      const r2 = gx * gx + gy * gy;
      // the airglow: a layer 0.015 radii up, seen edge on as a line round the limb about 1.4 LEDs wide
      {
        const rr = isqrt(r2);
        let d = rr - 4158;
        d = d < 0 ? -d : d;
        const w = 300;
        if (d < w) {
          const u = 4096 - ((d * d * 4096) / (w * w) | 0);
          s.AG[k] = (((u * u) >> 12) * 255) >> 12;
        }
        s.AZ[k] = atan2i(gy, gx) >> 10;
      }
      if (r2 < 16777216) {
        s.KIND[k] = 1;
        const nz = ZT[r2 >> 13];
        s.NX[k] = gx;
        s.NY[k] = gy;
        s.NZ[k] = nz;
        // latitude row and longitude on the ground
        const sl = (gx * AX[0] + gy * AX[1] + nz * AX[2]) >> 12;
        const p = (gx * E1[0] + gy * E1[1] + nz * E1[2]) >> 12;
        const q = (gx * E2[0] + gy * E2[1] + nz * E2[2]) >> 12;
        let vi = ((sl + 4096) * TH_) >> 13;
        s.VV[k] = vi < 0 ? 0 : vi > TH_ - 1 ? TH_ - 1 : vi;
        s.U0[k] = atan2i(q, p) >> 3;
        // east = axis x n, north = n x east, normalised
        let ex = (AX[1] * nz - AX[2] * gy) >> 12;
        let ey = (AX[2] * gx - AX[0] * nz) >> 12;
        let ez = (AX[0] * gy - AX[1] * gx) >> 12;
        let el = isqrt(ex * ex + ey * ey + ez * ez);
        if (el < 64) {
          ex = E1[0];
          ey = E1[1];
          ez = E1[2];
          el = 4096;
        }
        ex = ((ex * 4096) / el) | 0;
        ey = ((ey * 4096) / el) | 0;
        ez = ((ez * 4096) / el) | 0;
        s.EX[k] = ex;
        s.EY[k] = ey;
        s.EZ[k] = ez;
        s.TX[k] = (gy * ez - nz * ey) >> 12;
        s.TY[k] = (nz * ex - gx * ez) >> 12;
        s.TZ[k] = (gx * ey - gy * ex) >> 12;
        // the slant through the haze: 1 / cos of the view angle, in eighths to 8 (index 8 to 63)
        let sli = nz < 520 ? 63 : ((4096 * 8) / nz) | 0;
        if (sli > 63) sli = 63;
        s.SL[k] = sli;
      } else {
        s.KIND[k] = 2;
        const r = isqrt(r2); // Q12
        s.NX[k] = ((gx * 4096) / r) | 0;
        s.NY[k] = ((gy * 4096) / r) | 0;
        const h = r - 4096;
        s.NZ[k] = h;
        // how far past its own horizon a point at that height sees: sqrt(1 - 1 / (1 + h)^2)
        const ih = Math.floor(16777216 / r); // 1 / (1 + h), Q12
        s.EX[k] = isqrt(16777216 - ih * ih);
        s.SL[k] = (h >> 4) > 63 ? 63 : h >> 4;
      }
    }
  }
}

function buildHaze(s, k4) {
  // amount: none at -1, 0.35 at the opening, 1 at the top; vertical depth tau 0, 0.2, 0.8
  const f = k4 + 4096; // 0 to 8192
  s.hzAmt = k4 <= -4096 ? 0 : k4 < 0 ? (f * 1434) >> 12 : 1434 + ((k4 * 5734) >> 12);
  const tau = k4 < 0 ? (f * 819) >> 12 : 819 + ((k4 * 2458) >> 12); // Q12
  // the haze layer's height and how far past the ground's horizon it sees
  s.hzH = 80 + ((f * 290) >> 13); // 0.02 to 0.09
  s.hzDip = isqrt(s.hzH * 2 * 4096);
  s.bumpK = 256 - ((f * 150) >> 13);
  // exp(-x) by quarters, Q12
  for (let i = 0; i < 64; i++) {
    const sl = i < 8 ? 8 : i; // slant in eighths
    const x = (tau * sl) >> 3; // optical depth along the view, Q12
    // exp(-x) ~ 1 / (1 + x + x^2/2 + x^3/6)
    const x2 = (x * x) >> 12;
    const x3 = (x2 * x) >> 12;
    const den = 4096 + x + (x2 >> 1) + ((x3 * 683) >> 12);
    const e = Math.floor(16777216 / den);
    s.TRN[i] = (e * 256) >> 12;
    s.HZV[i] = 256 - s.TRN[i];
  }
  // the ring: haze along a line of sight that grazes at height h, thinning as (1 - h / top)^2 up to a top 1.6 to
  // 4.4 LEDs up, so it never breaks into single LEDs
  const top = 290 + ((f * 500) >> 13); // Q12 of the radius
  const dmax = tau < 2400 ? 64 + ((tau * 180) / 2400 | 0) : 244; // out of 256
  for (let i = 0; i < 64; i++) {
    const h = i * 16 + 8;
    if (h >= top) {
      s.HZR[i] = 0;
      continue;
    }
    const u = 4096 - ((h * 4096) / top | 0);
    s.HZR[i] = (((u * u) >> 12) * dmax) >> 12;
  }
  s.hzk = k4;
}

function spawnFountain(s, i, great) {
  const v3 = [0, 0, 0];
  // fountains break out more often on the side that faces the planet, where the kneading is hardest
  let sv = (rnd() & 8191) - 4096;
  const lon = rnd() & 262143;
  unitVec(sv, lon, v3);
  if (v3[0] < 0 && (rnd() & 3) !== 0) v3[0] = -v3[0];
  s.ex[i] = v3[0];
  s.ey[i] = v3[1];
  s.ez[i] = v3[2];
  s.eOn[i] = 1;
  s.eAge[i] = 0;
  const h = rnd();
  s.eLife[i] = great ? 6000 + (h % 3000) : 1800 + (h % 2600);
  s.eAmp[i] = great ? 3400 + ((h >>> 12) & 1023) : 900 + ((h >>> 12) & 1023);
}

export function setup(params) {
  st = newState();
  params.st = st;
  rs = (rnd32() | 1) >>> 0;
  for (let i = 0; i < 8; i++) rnd();
  st.tms = 30000 + (rnd() & 8191);
  buildGround(st);
  buildGlobe(st);
  st.om0 = rnd() & 262143;
  st.wob0 = rnd() & 262143;
  st.swy0 = rnd() & 262143;
  for (let i = 0; i < 3; i++) st.br0[i] = rnd() & 262143;
  for (let i = 0; i < 3; i++) st.ag0[i] = rnd() & 262143;
  const v3 = [0, 0, 0];
  for (let i = 0; i < NL; i++) {
    unitVec((rnd() & 8191) - 4096, rnd() & 262143, v3);
    st.lx[i] = v3[0];
    st.ly[i] = v3[1];
    st.lz[i] = v3[2];
    st.lph[i] = rnd() & 262143;
    st.lk[i] = 60000 + (rnd() & 65535); // flicker, 2^32 / ms: 23 to 34 s
  }
  // one fountain already up, so the moon opens alive
  spawnFountain(st, 0, false);
  st.eAge[0] = 400;
  st.eLife[0] = 4200;
  st.nextE = 2500 + (rnd() & 4095);
  st.built = true;
}

const U = [0, 0, 0];
const V = [0, 0, 0];

// where the moon is at time t with the knobs as they stand, with its mean anomaly; fills U, V and returns
// [x, y, z, r, theta]
function orbit(s, t, mph) {
  // Reach: the orbit's size, 1.4 to 2 to 2.9 radii
  const a = 8192 + (s.k1s < 0 ? (s.k1s * 2458) >> 12 : (s.k1s * 3686) >> 12);
  // Tides: eccentricity, up to 0.3 or as far as keeps the periapsis 1.36 radii out
  let emax = 4096 - ((5571 * 4096) / a | 0);
  if (emax > 1229) emax = 1229;
  if (emax < 0) emax = 0;
  const fe = s.k3s < 0 ? ((s.k3s + 4096) * 1638) >> 12 : 1638 + ((s.k3s * 2458) >> 12);
  const e = (emax * fe) >> 12;
  const mu = mph >>> 14;
  // the true anomaly by the equation of the centre, to e^2
  const nu = mu + ((((e * 83443) >> 12) * sinA(mu)) >> 14) + (((((e * e) >> 12) * 52152 >> 12) * sinA(mu * 2)) >> 14);
  const r = ((a * (4096 - ((e * e) >> 12))) / (4096 + ((e * cosA(nu)) >> 14))) | 0;
  const om = (Math.imul(t, KOM) >>> 14) + s.om0;
  const th = (nu + om) & 262143;
  // the orbit is open 22 degrees to you, wobbling 6 degrees either way. Incline: it runs over the planet's poles at 2
  // and leans 50 degrees either way at 0 and 4; and its line sways 12 degrees on its own
  const inc = 16020 + ((4369 * sinA((Math.imul(t, KWOB) >>> 14) + s.wob0)) >> 14);
  const psi = (((s.k2s - 2048) * 18204) >> 10) + ((8738 * sinA((Math.imul(t, KSWY) >>> 14) + s.swy0)) >> 14);
  const sp = s12(psi);
  const cp = c12(psi);
  const si = s12(inc);
  const ci = c12(inc);
  U[0] = -sp;
  U[1] = cp;
  U[2] = 0;
  V[0] = (si * cp) >> 12;
  V[1] = (si * sp) >> 12;
  V[2] = ci;
  const ct = c12(th);
  const stt = s12(th);
  const x = (r * ((ct * U[0] + stt * V[0]) >> 12)) >> 12;
  const y = (r * ((ct * U[1] + stt * V[1]) >> 12)) >> 12;
  const z = (r * ((ct * U[2] + stt * V[2]) >> 12)) >> 12;
  return [x, y, z, r, th, e, a];
}

export function update(dt, input, params) {
  if (!params.st || !params.st.built) setup(params);
  st = params.st;
  const s = st;
  const kv = (input && input.knobValues) || [0, 2, 0, 0.06];
  const k1 = kv[0] < -1 ? -1 : kv[0] > 1 ? 1 : kv[0];
  const k2 = kv[1] < 0 ? 0 : kv[1] > 4 ? 4 : kv[1];
  const k3 = kv[2] < -1 ? -1 : kv[2] > 1 ? 1 : kv[2];
  const k4 = kv[3] < -1 ? -1 : kv[3] > 1 ? 1 : kv[3];
  s.tr += Math.round(dt * 1e6);
  let ms = Math.floor(s.tr / 1000);
  if (ms > 250) ms = 250;
  s.tr -= Math.floor(s.tr / 1000) * 1000;
  s.tms = (s.tms + ms) >>> 0;
  const t = s.tms;
  const t1 = Math.floor(k1 * 4096);
  const t2 = Math.floor(k2 * 1024);
  const t3 = Math.floor(k3 * 4096);
  const t4 = Math.floor(k4 * 4096);
  if (s.first) {
    s.first = false;
    s.k1s = t1;
    s.k2s = t2;
    s.k3s = t3;
    s.k4s = t4;
    s.place = true;
  } else {
    s.k1s += (((t1 - s.k1s) * ms) / 300) | 0;
    s.k2s += (((t2 - s.k2s) * ms) / 300) | 0;
    s.k3s += (((t3 - s.k3s) * ms) / 300) | 0;
    s.k4s += (((t4 - s.k4s) * ms) / 300) | 0;
  }
  if (s.hzk !== s.k4s) buildHaze(s, s.k4s);

  // the moon's period by its orbit's size, 26 s at 2 radii, as (a/2)^1.5
  const a = 8192 + (s.k1s < 0 ? (s.k1s * 2458) >> 12 : (s.k1s * 3686) >> 12);
  const xa = a >> 1;
  const x15 = (xa * isqrt(xa * 4096)) >> 12;
  const kp = (676622336 / x15) | 0; // 2^32 / (26000 ms x15)
  if (s.place) {
    // the moon opens up and to the right in front of the globe, 45 degrees round from the top, two and a half seconds in
    s.place = false;
    const t25 = (t + 2500) >>> 0;
    // and its orbit's sway and wobble near the middle of their swings then, so it opens inside the panel
    s.swy0 = ((rnd() & 16383) - 8192 + ((rnd() & 1) << 17) - (Math.imul(t25, KSWY) >>> 14)) & 262143;
    s.wob0 = ((rnd() & 16383) - 8192 + ((rnd() & 1) << 17) - (Math.imul(t25, KWOB) >>> 14)) & 262143;
    // at its closest, so the tides show at once
    s.om0 = (32768 - (Math.imul(t25, KOM) >>> 14)) & 262143;
    s.mph = (0 - Math.imul(2500, kp)) >>> 0;
  }
  s.mph = (s.mph + Math.imul(ms, kp)) >>> 0;
  const o = orbit(s, t, s.mph);
  s.mx = o[0];
  s.my = o[1];
  s.mz = o[2];
  const r = o[3];
  const e = o[5];
  s.mm = (s.mx * s.mx + s.my * s.my + s.mz * s.mz) >> 12;
  s.rot = (Math.imul(t, KROT) >>> 17) & 32767;

  // the moon's frame: x toward the planet, z its orbit's pole
  const bx = [-((s.mx * 4096) / r | 0), -((s.my * 4096) / r | 0), -((s.mz * 4096) / r | 0)];
  const bz = [(U[1] * V[2] - U[2] * V[1]) >> 12, (U[2] * V[0] - U[0] * V[2]) >> 12, (U[0] * V[1] - U[1] * V[0]) >> 12];
  const by = [(bz[1] * bx[2] - bz[2] * bx[1]) >> 12, (bz[2] * bx[0] - bz[0] * bx[2]) >> 12, (bz[0] * bx[1] - bz[1] * bx[0]) >> 12];

  // how hot: tidal heat goes as e^2 and as the distance to the -7.5, 1 at e = 0.3 and 2 radii; a little heat of
  // its own besides. The kneading peaks as the moon passes closest
  let heat = ((((e * e) >> 12) * 4096) / 369 | 0) + 205; // e^2 / 0.09 + 0.05
  {
    const y = (33554432 / o[6]) | 0; // 2 / a, Q12
    const y2 = (y * y) >> 12;
    const y4 = (y2 * y2) >> 12;
    const y7 = (((y4 * y2) >> 12) * y) >> 12;
    const g = (y7 * isqrt(y * 4096)) >> 12; // (2 / a)^7.5
    heat = ((heat >> 2) * g) >> 10;
  }
  if (heat > 4096) heat = 4096;
  const near = cosA(s.mph >>> 14); // 1 at the periapsis, Q14
  // the crust breathes on three slow clocks
  const br = sinA((Math.imul(t, KBR[0]) >>> 14) + s.br0[0]) + (sinA((Math.imul(t, KBR[1]) >>> 14) + s.br0[1]) >> 1) + (sinA((Math.imul(t, KBR[2]) >>> 14) + s.br0[2]) >> 1); // -2 to 2 (Q14)
  let ti = 4 + ((heat * 32) >> 12) + ((br * 3) >> 15) + (((near * e) >> 14) * 10 >> 12);
  ti = ti < 0 ? 0 : ti > 40 ? 40 : ti;
  // fountains: more of them with more heat, and near the close pass
  s.nextE -= ms + ((((near > 0 ? near : 0) * e) >> 14) * ms >> 11);
  if (s.nextE <= 0) {
    let slot = -1;
    let oldest = -1;
    for (let i = 0; i < NE; i++) {
      if (!s.eOn[i]) {
        slot = i;
        break;
      }
      if (s.eAge[i] > oldest) {
        oldest = s.eAge[i];
        slot = i;
      }
    }
    spawnFountain(s, slot, (rnd() % 6) === 0);
    const base = 14000 - ((heat * 10000) >> 12);
    s.nextE = ((base * (300 + (rnd() & 1023))) >> 10) + 600;
  }
  for (let i = 0; i < NE; i++) {
    if (!s.eOn[i]) continue;
    s.eAge[i] += ms;
    if (s.eAge[i] >= s.eLife[i]) s.eOn[i] = 0;
  }

  // light: the crust, the lakes, the fountains. Each is a colour times how much of it faces the planet
  // (lamp share toward the planet) and how much faces you (for the glow)
  const cl = (TLU[ti] * 2867) >> 12; // the crust 0.7
  let Lr = (cl * TCR[ti]) >> 8;
  let Lg = (cl * TCG[ti]) >> 8;
  let Lb = (cl * TCB[ti]) >> 8;
  let Vl = cl;
  const tl = ti + 12;
  const ll = (TLU[tl] * 1229) >> 12; // the lakes 0.3
  Lr += (ll * TCR[tl]) >> 8;
  Lg += (ll * TCG[tl]) >> 8;
  Lb += (ll * TCB[tl]) >> 8;
  Vl += ll;
  s.cR = TCR[ti];
  s.cG = (TCG[ti] * 230) >> 8;
  s.cB = (TCB[ti] * 160) >> 8;
  for (let i = 0; i < NL; i++) {
    const fl = sinA((Math.imul(t, s.lk[i]) >>> 14) + s.lph[i]);
    const j = i;
    s.scx[j] = (s.lx[i] * bx[0] + s.ly[i] * by[0] + s.lz[i] * bz[0]) >> 12;
    s.scy[j] = (s.lx[i] * bx[1] + s.ly[i] * by[1] + s.lz[i] * bz[1]) >> 12;
    s.scz[j] = (s.lx[i] * bx[2] + s.ly[i] * by[2] + s.lz[i] * bz[2]) >> 12;
    s.scos[j] = 400 + ((fl + 16384) * 160 >> 15); // 0.1 to 0.14
    s.sR[j] = TCR[tl];
    s.sG[j] = (TCG[tl] * (400 + ((fl + 16384) >> 8))) >> 8;
    s.sB[j] = (TCB[tl] * 400) >> 8;
  }
  const te = ti + 35 > 63 ? 63 : ti + 35;
  for (let i = 0; i < NE; i++) {
    const j = NL + i;
    if (!s.eOn[i]) {
      s.scos[j] = 0;
      continue;
    }
    // swells in 250 ms, then dies away as (1 - age/life)^2
    const ag = s.eAge[i];
    let env;
    if (ag < 250) env = (ag * 4096) / 250 | 0;
    else {
      const u = 4096 - ((((ag - 250) * 4096) / (s.eLife[i] - 250)) | 0);
      env = (u * u) >> 12;
    }
    const amp = (s.eAmp[i] * env) >> 12; // Q12
    // the share of it the planet sees: its spot's x in the moon's frame
    const wp = s.ex[i] < -819 ? 0 : ((s.ex[i] + 819) * 3413) >> 12; // 0 to 1
    const lu = (((TLU[te] * amp) >> 12) * wp) >> 12;
    Lr += (lu * TCR[te]) >> 8;
    Lg += (lu * TCG[te]) >> 8;
    Lb += (lu * TCB[te]) >> 8;
    s.scx[j] = (s.ex[i] * bx[0] + s.ey[i] * by[0] + s.ez[i] * bz[0]) >> 12;
    s.scy[j] = (s.ex[i] * bx[1] + s.ey[i] * by[1] + s.ez[i] * bz[1]) >> 12;
    s.scz[j] = (s.ex[i] * bx[2] + s.ey[i] * by[2] + s.ez[i] * bz[2]) >> 12;
    s.scos[j] = 200 + ((amp * 200) >> 12); // a hot patch that grows with the fountain
    s.sR[j] = 255;
    s.sG[j] = 150 + ((amp * 90) >> 12) > 250 ? 250 : 150 + ((amp * 90) >> 12);
    s.sB[j] = 60 + ((amp * 110) >> 12) > 220 ? 220 : 60 + ((amp * 110) >> 12);
    const wv = s.scz[j] < -819 ? 0 : ((s.scz[j] + 819) * 3413) >> 12;
    Vl += (((TLU[te] * amp) >> 12) * wv) >> 12;
  }
  for (let j = 0; j < NL + NE; j++) s.sinv[j] = s.scos[j] > 0 ? (16777216 / s.scos[j]) | 0 : 0;
  s.Lr = Lr;
  s.Lg = Lg;
  s.Lb = Lb;

  // the airglow's patches round the limb, drifting on their own clocks: 0.45 to 1
  {
    const p0 = (Math.imul(t, KAG[0]) >>> 14) + s.ag0[0];
    const p1 = s.ag0[1] - (Math.imul(t, KAG[1]) >>> 14);
    const p2 = (Math.imul(t, KAG[2]) >>> 14) + s.ag0[2];
    for (let i = 0; i < 256; i++) {
      const az = i * 1024;
      const w = sinA(az * 2 + p0) + ((sinA(az * 3 + p1) * 3) >> 2) + (sinA(az * 5 + p2) >> 1); // -2.25 to 2.25 (Q14)
      s.PAT[i] = 166 + ((w * 40) >> 14);
    }
  }
  // the moon on the panel, with a touch of perspective
  const pz = 4096 + ((s.mz * 205) >> 12);
  s.mpx = CX + ((((s.mx * RQ) >> 12) * pz) >> 12);
  s.mpy = CY - ((((s.my * RQ) >> 12) * pz) >> 12);
  s.mq = (((RM * RQ) >> 12) * pz) >> 12;
  s.invq = (268435456 / s.mq) | 0;
  // its glow, by how much of it faces you, in its own colour
  s.haloS = Vl * 3;
  s.hR = TCR[ti];
  s.hG = TCG[ti];
  s.hB = TCB[ti];
}

export function draw(display, params) {
  if (!params.st || !params.st.built) return;
  const s = params.st;
  const mx = s.mx;
  const my = s.my;
  const mz = s.mz;
  const mm = s.mm;
  const Lr = s.Lr;
  const Lg = s.Lg;
  const Lb = s.Lb;
  const rot = s.rot;
  const hzAmt = s.hzAmt;
  const hzH = s.hzH;
  const hzDip = s.hzDip;
  const bumpK = s.bumpK;
  const behind = mz < 0;
  // the haze's light, by its tint
  const hr = (Lr * 255) >> 8;
  const hg = (Lg * 228) >> 8;
  const hb = (Lb * 205) >> 8;
  // the moon and its glow
  const gx0 = (s.mpx - 160) >> 4;
  const gx1 = (s.mpx + 160) >> 4;
  const gy0 = (s.mpy - 160) >> 4;
  const gy1 = (s.mpy + 160) >> 4;
  const mpx = s.mpx;
  const mpy = s.mpy;
  const mq = s.mq;
  const invq = s.invq;
  const NSP = NL + NE;
  for (let y = 0; y < H; y++) {
    const sx0 = s.SX0[y];
    const sx1 = s.SX1[y];
    const inG = y >= gy0 && y <= gy1;
    let xa = sx1 >= sx0 ? sx0 : W;
    let xb = sx1 >= sx0 ? sx1 : -1;
    if (inG) {
      if (gx0 < xa) xa = gx0 < 0 ? 0 : gx0;
      if (gx1 > xb) xb = gx1 > W - 1 ? W - 1 : gx1;
    }
    for (let x = xa; x <= xb; x++) {
      let vr = 0;
      let vg = 0;
      let vb = 0;
      let disc = false;
      let agl = 0;
      if (x >= sx0 && x <= sx1) {
        const k = s.BASE[y] + x - sx0;
        if (s.AG[k] > 0) agl = (s.AG[k] * s.PAT[s.AZ[k]]) >> 8;
        if (s.KIND[k] === 1) {
          disc = true;
          const nx = s.NX[k];
          const ny = s.NY[k];
          const nz = s.NZ[k];
          const ad = (nx * mx + ny * my + nz * mz) >> 12;
          const ndl = ad - 4096;
          let l2 = mm - 2 * ad + 4096;
          let li = l2 >> 5;
          li = li < 0 ? 0 : li > 2047 ? 2047 : li;
          if (ndl > -RM) {
            const qi = (ndl + RM) >> 2;
            const q = qi >= NQS ? ndl : QS[qi];
            const vis = qi >= NQS ? 256 : VS[qi];
            const u = (s.U0[k] + rot) & 32767;
            const iu = u >> 8;
            const f = u & 255;
            const row = s.VV[k] * TW_;
            const t0 = row + iu;
            const t1 = row + ((iu + 1) & 127);
            const ter = (s.TT[t0] * (256 - f) + s.TT[t1] * f) >> 8;
            const ge = (s.GE[t0] * (256 - f) + s.GE[t1] * f) >> 8;
            const gn = (s.GN[t0] * (256 - f) + s.GN[t1] * f) >> 8;
            const edl = (s.EX[k] * mx + s.EY[k] * my + s.EZ[k] * mz) >> 12;
            const tdl = (s.TX[k] * mx + s.TY[k] * my + s.TZ[k] * mz) >> 12;
            const bump = (((ge * edl + gn * tdl) >> 6) * bumpK) >> 8;
            let sh = q - ((bump * vis) >> 8);
            if (sh < 0) sh = 0;
            let eg = (sh * TI3[li]) >> 12;
            eg = (eg * s.TRN[s.SL[k]]) >> 8;
            vr = (((eg * Lr) >> 12) * ALR[ter]) >> 8;
            vg = (((eg * Lg) >> 12) * ALG[ter]) >> 8;
            vb = (((eg * Lb) >> 12) * ALB[ter]) >> 8;
          }
          if (hzAmt > 0) {
            const il = TI1[li];
            const se = ((ndl - hzH) * il) >> 12;
            const xx = se + hzDip;
            if (xx > 0) {
              const tw = xx >= 512 ? 256 : SMOOTH[xx >> 1];
              let ci = (((nz - mz) * il) >> 17) + 128;
              ci = ci < 0 ? 0 : ci > 256 ? 256 : ci;
              const il2 = (il * il) >> 12;
              const gl = (((((tw * HGT[ci]) >> 8) * s.HZV[s.SL[k]]) >> 8) * ((il2 * hzAmt) >> 12)) >> 12; // Q8
              vr += (gl * hr) >> 8;
              vg += (gl * hg) >> 8;
              vb += (gl * hb) >> 8;
            }
          }
        } else if (hzAmt > 0) {
          // the haze ring past the limb
          const ux = s.NX[k];
          const uy = s.NY[k];
          const h = s.NZ[k];
          const um = (ux * mx + uy * my) >> 12;
          const hp = 4096 + h;
          const l2 = mm - 2 * ((um * hp) >> 12) + ((hp * hp) >> 12);
          let li = l2 >> 5;
          li = li < 0 ? 0 : li > 2047 ? 2047 : li;
          const il = TI1[li];
          const se = ((um - hp) * il) >> 12;
          const xx = se + s.EX[k];
          const dens = s.HZR[s.SL[k]];
          if (xx > 0 && dens > 0) {
            const tw = xx >= 512 ? 256 : SMOOTH[xx >> 1];
            let ci = ((-mz * il) >> 17) + 128;
            ci = ci < 0 ? 0 : ci > 256 ? 256 : ci;
            const il2 = (il * il) >> 12;
            const gl = (((((tw * HGT[ci]) >> 8) * dens) >> 8) * ((il2 * hzAmt) >> 12)) >> 12;
            vr = (gl * hr) >> 8;
            vg = (gl * hg) >> 8;
            vb = (gl * hb) >> 8;
          }
        }
      }
      let r = 0;
      let g = 0;
      let b = 0;
      if (vr > 0 || vg > 0 || vb > 0) {
        r = TM[(vr >> 4) > 1023 ? 1023 : vr >> 4];
        g = TM[(vg >> 4) > 1023 ? 1023 : vg >> 4];
        b = TM[(vb >> 4) > 1023 ? 1023 : vb >> 4];
      }
      if (agl > 0) {
        // the airglow, green from oxygen knocked off the ice
        r += (agl * 22) >> 8;
        g += (agl * 92) >> 8;
        b += (agl * 52) >> 8;
      }
      if (inG && x >= gx0 && x <= gx1 && !(behind && disc)) {
        const dx = x * 16 + 8 - mpx;
        const dy = y * 16 + 8 - mpy;
        const d2 = (dx * dx + dy * dy) >> 6;
        if (d2 < 512) {
          const gw = (GLW[d2] * s.haloS) >> 12;
          r += (gw * s.hR) >> 8;
          g += (gw * s.hG) >> 8;
          b += (gw * s.hB) >> 8;
          // the moon itself
          const ox = (dx * invq) >> 16;
          const oy = (-dy * invq) >> 16;
          const e2 = ox * ox + oy * oy;
          if (e2 < 16777216) {
            const oz = ZT[e2 >> 13];
            const lf = 1600 + ((oz * 2496) >> 12); // the crust darkens to its limb
            let cr = (s.cR * lf) >> 12;
            let cg = (s.cG * lf) >> 12;
            let cb = (s.cB * lf) >> 12;
            for (let j = 0; j < NSP; j++) {
              const sc = s.scos[j];
              if (sc === 0) continue;
              const dd = 4096 - ((ox * s.scx[j] + oy * s.scy[j] + oz * s.scz[j]) >> 12);
              if (dd >= sc) continue;
              const w = 256 - ((dd * s.sinv[j]) >> 16);
              const w2 = (w * w) >> 8;
              cr += (s.sR[j] * w2) >> 8;
              cg += (s.sG[j] * w2) >> 8;
              cb += (s.sB[j] * w2) >> 8;
            }
            r = cr;
            g = cg;
            b = cb;
          }
        }
      }
      if (r > 0 || g > 0 || b > 0) display.setPixel(x, y, r > 255 ? 255 : r, g > 255 ? 255 : g, b > 255 ? 255 : b);
    }
  }
}
