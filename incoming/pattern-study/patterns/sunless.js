// ===== Patternflow pattern =====
// Title:   Sunless
// Family:  nearlamp
// Idea:    An icy planet adrift between the stars with no sun of its own, lit only by a molten moon that circles it at two of its radii: because the lamp is that close it lights a cap smaller than half the globe, bright under the moon and falling off fast toward a horizon ring, the grooves and craters of the ice catch the light where it rakes, and the cap slides round the globe as the moon swings over it, in front of it and behind it; on the night side the moon still shows, because the oxygen it knocks off the ice glows green round the limb, the planet's field rings the pole with an aurora that has a bright spot where the moon's own field line comes down, and the gas the moon loses lies along its orbit as a faint red ring in clouds the field sweeps round; now and then a lava lake founders or a fountain flares, the cap blooms and a few seconds later the aurora storms.
// Author:  patternflow-lab
// Date:    2026-12-11
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: free-floating planets that keep warm under hydrogen (Stevenson, 1999, from memory) and the moons a planet can carry out of its system with it; Io's tidal heating, kept up by an orbit Europa forces eccentric (Peale, Cassen and Reynolds, 1979, from memory), its lava fountains and the lava lake of Loki Patera that founders and brightens every year or so (from memory); the spot Io's field line lights in Jupiter's aurora (Connerney and others, 1993, from memory) and the torus of gas Io leaves along its orbit (Voyager, 1979, from memory); a point lamp's light falling as the cosine over the distance squared, which leaves a cap of half-angle acos(R/d) lit; Ganymede's bright grooved ice and dark old regions for the ground (from memory); the planet, its moon and their numbers are invented: the moon 0.165 of the planet across at 1.4 to 2.9 radii, an orbit pressed into 26 seconds at 2 radii, the moon's crust near 1300 K, a field 14 degrees off the spin axis, and the gas glowing in oxygen's red line because no sun lights it; original, pattern round 421
// Round:   421
// ===============================
// @matrix 64x128
// @knobs Reach=-1..1, Incline=0..4, Tides=-1..1, Haze=-1..1
//
// Knob 1: Reach. How far out the moon circles. At -1 it is 1.4 radii from the planet's centre and goes round in 15 seconds, the planet kneads it so hard that it burns yellow, and it lights a hot cap 89 degrees across; at 0 it is 2 radii out, the cap is 120 degrees across and an orbit takes 26 seconds; at 1 it is 2.9 radii out, the moon cools to a dull red, a soft cap reaches 140 degrees, an orbit takes 45 seconds and the ends of the gas ring leave the panel.
// Knob 2: Incline. How the moon's orbit lies across the sky. At 2 it runs over the planet's poles, so the moon rises over the top of the globe, crosses in front of it and passes behind; at 0 and 4 the orbit's line leans 50 degrees to one side or the other, the moon swings out past the panel's edges and the cap sweeps the globe on a slant.
// Knob 3: Tides. How eccentric the moon's orbit is, and so how hard the planet kneads it. At -1 the orbit is round, the moon is a calm dark red and its light swells only when a lava lake founders; at 0 it is 0.12 eccentric, the moon swoops in and out and fountains flare every ten seconds or so; at 1 it is as eccentric as it can be without grazing the planet, the moon burns pale yellow, the light swells at every close pass and fountains go up every few seconds.
// Knob 4: Haze. How much haze the planet holds. At -1 there is none, the cap ends sharp and the grooves stand out to its edge; at 0 a thin haze softens the edge and rims the lit side; at 1 the haze carries the light well past the horizon, veils the ground and lights a ring round the globe when the moon is behind it. The green airglow and the aurora stay at every setting.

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
// the planet's field: its north pole 14 degrees off the spin axis, cos and sin, Q12
const CB = 3974;
const SB = 991;
const KC3 = 116080; // the aurora's rays drift round one way over 37 s
const KC5 = 72796; // and the finer ones the other way over 59 s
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

// exp(-u) by 1 / (1 + u + u^2 / 2 + u^3 / 6) for u up to 2 or so, Q12 in and out
function expn(u) {
  const u2 = (u * u) >> 12;
  const u3 = (u2 * u) >> 12;
  return Math.floor(16777216 / (4096 + u + (u2 >> 1) + ((u3 * 683) >> 12)));
}
// a bell, exp(-x^2 / 2) out of 256, x in 64ths to 4, taken as the fourth power of exp(-x^2 / 8)
const GAU = new Int32Array(256);
for (let i = 0; i < 256; i++) {
  const e1 = expn((i * i) >> 3);
  const e2 = (e1 * e1) >> 12;
  GAU[i] = (((e2 * e2) >> 12) * 256) >> 12;
}
// the moon's footprint in the aurora by its distance squared (index i is 1024 i in Q24, 0.041 i LEDs squared): a core
// 1.2 LEDs wide and a halo, out of 256, eased to nothing at 4.6 LEDs
const SPT = new Int32Array(512);
for (let i = 0; i < 512; i++) {
  const e1 = expn((i * 29) >> 2);
  const core = (e1 * e1) >> 12; // exp(-r^2 / 1.44)
  const q = Math.floor(16777216 / (4096 + i * 42));
  const halo = (q * q) >> 12; // (1 + r^2 / 4)^-2
  const v = (core * 200 + halo * 56) >> 12;
  SPT[i] = i > 384 ? (v * (512 - i)) >> 7 : v;
}
// how the aurora stands above the limb by height (index h >> 4): green to 1.5 LEDs, red to 3.3, out of 256
const AUG = new Int32Array(64);
const AUR = new Int32Array(64);
for (let i = 0; i < 64; i++) {
  const h = i * 16 + 8;
  const ug = h < 240 ? 4096 - ((h * 4096) / 240 | 0) : 0;
  const ur = h < 520 ? 4096 - ((h * 4096) / 520 | 0) : 0;
  AUG[i] = (((ug * ug) >> 12) * 256) >> 12;
  AUR[i] = (ur * 256) >> 12;
}

// the panel's columns and rows in planet radii from the globe's centre, Q12
const GXT = new Int32Array(W);
const GYT = new Int32Array(H);
for (let x = 0; x < W; x++) GXT[x] = ((((x * 16 + 8) - CX) * 4096) / RQ) | 0;
for (let y = 0; y < H; y++) GYT[y] = (((CY - (y * 16 + 8)) * 4096) / RQ) | 0;
// one over the square root of w, for w from 1 to 8 in 128ths (index w >> 7), Q12
const WI = new Int32Array(257);
for (let i = 0; i <= 256; i++) {
  const w = i < 32 ? 4096 : i * 128;
  WI[i] = Math.floor(16777216 / isqrt(w * 4096));
}
// the gas ring brightest beside the moon, ((1 + cos) / 2)^6 by (cos + 4096) >> 5, Q12
const RIB = new Int32Array(257);
for (let i = 0; i <= 256; i++) {
  const h = i * 16; // (1 + cos) / 2, Q12
  const h2 = (h * h) >> 12;
  const h3 = (h2 * h) >> 12;
  RIB[i] = (h3 * h3) >> 12;
}
// the angle round the gas ring by where you are in its plane, for the first quarter: 64 by 64 cells of 1/32 of the
// orbit's size, the angle in 256ths of a turn
const RANG = new Uint8Array(4096);
for (let i = 0; i < 64; i++) for (let j = 0; j < 64; j++) RANG[i * 64 + j] = atan2i(j * 128 + 64, i * 128 + 64) >> 10;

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
      ter[v * TW_ + u] = 128;
    }
  }
  // old dark terrain in wide patches, the rest pale: each patch a cap 30 to 55 degrees across with a ragged edge
  const NR = 6;
  for (let g = 0; g < NR; g++) {
    const cv = [0, 0, 0];
    unitVec(((rnd() & 8191) - 4096), rnd() & 262143, cv);
    const h = rnd();
    const cr = 3300 + (h & 511); // the cosine of its radius: 0.81 to 0.93
    const rg = (h >>> 9) & 262143; // the edge's raggedness, as a phase
    for (let i = 0; i < TW_ * TH_; i++) {
      const dt = (P[i * 3] * cv[0] + P[i * 3 + 1] * cv[1] + P[i * 3 + 2] * cv[2]) >> 12;
      if (dt < cr - 500) continue;
      const wob = (sinA(P[i * 3] * 9 + rg) + sinA(P[i * 3 + 1] * 13 - rg) + sinA(P[i * 3 + 2] * 11 + (rg >> 1))) >> 6; // +-768
      const e = dt - cr + (wob >> 2);
      if (e <= -120) continue;
      const tv = e >= 120 ? 30 : 128 - (((e + 120) * 98) / 240 | 0);
      if (tv < ter[i]) ter[i] = tv;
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
    // the aurora: the field's pole on the ground, the storm in it and the next one, all ms
    mlon: 0, sub: 0, nextSub: 0, subDly: 0, c30: 0, c50: 0,
    mp: new Int32Array(3), m1: new Int32Array(3), m2: new Int32Array(3), // the pole and two directions round it
    cg: 0, cr: 0, gk: 0, rk: 0, aG: 0, aR: 0, isn: 0, cs3: 0, sn3: 0, cs5: 0, sn5: 0,
    fN: new Int32Array(3), fS: new Int32Array(3), fA: 0, // the moon's footprints north and south
    // the gas ring along the moon's orbit: how much gas, its plane, and per column the plane's terms
    hc: new Int32Array(5), hs: new Int32Array(5), // the ring's gas round it, harmonics 0 to 4 in the planet's turning frame, Q16
    RAT: new Int32Array(256), // how bright the ring is by its angle this frame: its clouds and the moon's side, Q12
    gU0: 0, gU1: 0, gV2: 0, iNz: 0, ga2: 0, giha: 0, gia: 0, gcot: 0, gisig: 0, gcut: 0, gAmp: 0,
    gy0: 0, gy1: 0,
    NXG: new Int32Array(W), UXG: new Int32Array(W), VXG: new Int32Array(W),
    gNy: 0, gUy: 0, gVy: 0,
    ag0: [0, 0, 0],
    // the haze, by knob
    hzk: -99999,
    hzAmt: 0, hzH: 0, hzDip: 0, bumpK: 256,
    TRN: new Int32Array(64), // ground seen through the haze by slant
    HZV: new Int32Array(64), // haze along the view by slant
    HZR: new Int32Array(64), // haze of the ring by height
    // the lakes and fountains, in the moon's own frame (x toward the planet, z along its orbit's pole), Q12
    lx: new Int32Array(NL), ly: new Int32Array(NL), lz: new Int32Array(NL), lT: new Int32Array(NL), lE: new Int32Array(NL), lD: new Int32Array(NL),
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
    let x = (tau * sl) >> 3; // optical depth along the view, Q12, held at 4 where little is left to see
    if (x > 16384) x = 16384;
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
  st.mlon = rnd() & 32767;
  st.c30 = rnd() & 262143;
  st.c50 = rnd() & 262143;
  st.nextSub = 9000 + (rnd() & 16383);
  const v3 = [0, 0, 0];
  for (let i = 0; i < NL; i++) {
    unitVec((rnd() & 8191) - 4096, rnd() & 262143, v3);
    st.lx[i] = v3[0];
    st.ly[i] = v3[1];
    st.lz[i] = v3[2];
    st.lT[i] = 2000 + (rnd() % 20000); // the first time its crust founders
    st.lE[i] = -1;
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
const RG = new Int16Array((H >> 1) * W); // the gas ring on every other row, worked out before the rows are drawn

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
    const great = (rnd() % 5) === 0;
    spawnFountain(s, slot, great);
    // a great fountain fills the moon's torus and a few seconds later the aurora storms
    if (great && s.subDly <= 0) s.subDly = 2500 + (rnd() & 2047);
    const base = 14000 - ((heat * 10000) >> 12);
    s.nextE = ((base * (300 + (rnd() & 1023))) >> 10) + 600;
  }
  for (let i = 0; i < NE; i++) {
    if (!s.eOn[i]) continue;
    s.eAge[i] += ms;
    if (s.eAge[i] >= s.eLife[i]) s.eOn[i] = 0;
  }
  // the gas the moon loses into its ring: a little from the hot crust, most from the fountains, and it drains away
  // over eight seconds
  {
    let dep = ((200 + (heat >> 3)) * ms) >> 8; // the crust's steady loss, Q16
    for (let i = 0; i < NE; i++) {
      if (!s.eOn[i]) continue;
      const ag = s.eAge[i];
      const u = 4096 - (((ag * 4096) / s.eLife[i]) | 0);
      const fo = (s.eAmp[i] * u) >> 12;
      dep += ((fo * ms) / 375) | 0;
    }
    // what it loses goes where the moon is, in the frame that turns with the planet: the planet's field catches the
    // gas once it is charged and sweeps it round at the planet's own rate, so the moon laps its old clouds. Each
    // spreads and fades, the fine detail first
    const psi = (o[4] - (s.rot << 3)) & 262143;
    for (let k = 0; k < 5; k++) {
      const tau = k === 0 ? 20000 : 18000 - k * 2500;
      s.hc[k] -= ((s.hc[k] * ms) / tau) | 0;
      s.hs[k] -= ((s.hs[k] * ms) / tau) | 0;
      const pk = (psi * k) & 262143;
      s.hc[k] += (dep * c12(pk)) >> 12;
      s.hs[k] += (dep * s12(pk)) >> 12;
    }
    // drawn with Fejer's weights, so one cloud stays a single smooth hump, round the ring by angle; brighter beside
    // the moon
    const rA = [0, 0, 0, 0, 0];
    const rB = [0, 0, 0, 0, 0];
    for (let k = 1; k < 5; k++) {
      const fk = 2 * (5 - k); // 2 (1 - k / 5), in fifths
      rA[k] = ((s.hc[k] >> 4) * fk) / 5 | 0;
      rB[k] = ((s.hs[k] >> 4) * fk) / 5 | 0;
    }
    const h0 = s.hc[0] >> 4;
    const ps = (s.rot << 3) & 262143;
    for (let j = 0; j < 256; j++) {
      const an = j * 1024;
      let sum = 0;
      for (let k = 1; k < 5; k++) {
        const pk = (k * (an - ps)) & 262143;
        sum += rA[k] * c12(pk) + rB[k] * s12(pk);
      }
      let h = h0 + (sum >> 12);
      if (h < 0) h = 0;
      const cm = c12(an - o[4]);
      s.RAT[j] = 1229 + h + ((RIB[(cm + 4096) >> 5] * 3072) >> 12);
    }
  }

  // light: the crust, the lakes, the fountains. Each is a colour times how much of it faces the planet
  // (lamp share toward the planet) and how much faces you (for the glow)
  const cl = (TLU[ti] * 2867) >> 12; // the crust 0.7
  let Lr = (cl * TCR[ti]) >> 8;
  let Lg = (cl * TCG[ti]) >> 8;
  let Lb = (cl * TCB[ti]) >> 8;
  let Vl = cl;
  const tl = ti + 12;
  s.cR = TCR[ti];
  s.cG = (TCG[ti] * 230) >> 8;
  s.cB = (TCB[ti] * 160) >> 8;
  // the lava lakes: each one's crust founders now and then, every 6 to 24 seconds, and the lake brightens for 4 to 9
  // as the fresh lava shows, then crusts over again. Only the ones facing the planet light it
  let lsum = 0;
  let lvis = 0;
  for (let i = 0; i < NL; i++) {
    if (s.lE[i] >= 0) {
      s.lE[i] += ms;
      if (s.lE[i] >= s.lD[i]) s.lE[i] = -1;
    } else {
      s.lT[i] -= ms;
      if (s.lT[i] <= 0) {
        s.lE[i] = 0;
        s.lD[i] = 4000 + (rnd() % 5000);
        s.lT[i] = 6000 + (rnd() % 18000);
      }
    }
    const le = s.lE[i];
    let env = 0;
    if (le >= 0) {
      if (le < 700) env = ((le * 4096) / 700) | 0;
      else {
        const u = 4096 - ((((le - 700) * 4096) / (s.lD[i] - 700)) | 0);
        env = (u * u) >> 12;
      }
    }
    const wl = 410 + ((env * 2867) >> 12); // 0.1 crusted to 0.8 at the overturn
    const wp = s.lx[i] < -819 ? 0 : ((s.lx[i] + 819) * 3413) >> 12;
    lsum += (wl * wp) >> 12;
    const j = i;
    s.scx[j] = (s.lx[i] * bx[0] + s.ly[i] * by[0] + s.lz[i] * bz[0]) >> 12;
    s.scy[j] = (s.lx[i] * bx[1] + s.ly[i] * by[1] + s.lz[i] * bz[1]) >> 12;
    s.scz[j] = (s.lx[i] * bx[2] + s.ly[i] * by[2] + s.lz[i] * bz[2]) >> 12;
    const wv = s.scz[j] < -819 ? 0 : ((s.scz[j] + 819) * 3413) >> 12;
    lvis += (wl * wv) >> 12;
    s.scos[j] = 400 + ((env * 300) >> 12); // 0.1 to 0.17
    const th = tl + ((env * 10) >> 12);
    s.sR[j] = TCR[th];
    s.sG[j] = (TCG[th] * (400 + ((env * 100) >> 12))) >> 8;
    s.sB[j] = (TCB[th] * 400) >> 8;
  }
  const ll = (((TLU[tl] * lsum) >> 12) * 4915) >> 12; // 0.3 when all are crusted, about 1 more for an overturn
  Lr += (ll * TCR[tl]) >> 8;
  Lg += (ll * TCG[tl]) >> 8;
  Lb += (ll * TCB[tl]) >> 8;
  Vl += (((TLU[tl] * lvis) >> 12) * 4915) >> 12;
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
  s.Lr = Lr > 32767 ? 32767 : Lr;
  s.Lg = Lg > 32767 ? 32767 : Lg;
  s.Lb = Lb > 32767 ? 32767 : Lb;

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
  // the aurora. The field is a dipole tilted 14 degrees off the spin axis and turning with the planet
  {
    const ph = ((s.mlon - s.rot) & 32767) << 3;
    const cph = c12(ph);
    const sph = s12(ph);
    for (let i = 0; i < 3; i++) {
      const qd = (cph * E1[i] + sph * E2[i]) >> 12;
      s.mp[i] = (CB * AX[i] + SB * qd) >> 12;
      s.m1[i] = (CB * qd - SB * AX[i]) >> 12;
      s.m2[i] = (cph * E2[i] - sph * E1[i]) >> 12;
    }
    // storms: one every half minute to a minute and a quarter on their own, and after great fountains; each dies
    // away over five seconds
    s.sub -= ((s.sub * ms + 4999) / 5000) | 0;
    if (s.sub < 0) s.sub = 0;
    let onset = false;
    s.nextSub -= ms;
    if (s.nextSub <= 0) {
      onset = true;
      s.nextSub = 30000 + (rnd() % 45000);
    }
    if (s.subDly > 0) {
      s.subDly -= ms;
      if (s.subDly <= 0) onset = true;
    }
    if (onset) {
      s.sub += 3000 + (rnd() & 2047);
      if (s.sub > 6144) s.sub = 6144;
    }
    // the oval: green at 22 degrees from the pole, swelling out to 30 in a storm, with a dimmer red fringe 5 degrees
    // nearer the pole
    const ex = s.sub > 4096 ? 4096 : s.sub;
    const thg = 16020 + ((ex * 5825) >> 12);
    s.cg = c12(thg);
    s.cr = c12(thg - 3641);
    s.isn = (16777216 / s12(thg)) | 0;
    s.gk = (262144 / (70 + ((ex * 50) >> 12))) | 0;
    s.rk = 1638;
    s.aG = 1229 + ((heat * 819) >> 12) + ((s.sub * 3) >> 2);
    s.aR = (s.aG * 1434) >> 12;
    const p3 = (Math.imul(t, KC3) >>> 14) + s.c30;
    const p5 = s.c50 - (Math.imul(t, KC5) >>> 14);
    s.cs3 = c12(p3);
    s.sn3 = s12(p3);
    s.cs5 = c12(p5);
    s.sn5 = s12(p5);
    // the moon's footprint, where its field line comes down: at its magnetic longitude, as far from the pole as
    // sin^2 = cos^2 of its latitude over its distance
    const mh = [-bx[0], -bx[1], -bx[2]];
    const mc = (mh[0] * s.mp[0] + mh[1] * s.mp[1] + mh[2] * s.mp[2]) >> 12;
    const qv = [mh[0] - ((mc * s.mp[0]) >> 12), mh[1] - ((mc * s.mp[1]) >> 12), mh[2] - ((mc * s.mp[2]) >> 12)];
    const ql = isqrt(qv[0] * qv[0] + qv[1] * qv[1] + qv[2] * qv[2]);
    const qh = [0, 0, 0];
    for (let i = 0; i < 3; i++) qh[i] = ql < 64 ? s.m1[i] : ((qv[i] * 4096) / ql) | 0;
    const sir = isqrt(((16777216 / r) | 0) * 4096); // 1 / sqrt(r), Q12
    let sf = (ql * sir) >> 12;
    if (sf > 4096) sf = 4096;
    const cf = isqrt(16777216 - sf * sf);
    for (let i = 0; i < 3; i++) {
      s.fN[i] = (cf * s.mp[i] + sf * qh[i]) >> 12;
      s.fS[i] = (sf * qh[i] - cf * s.mp[i]) >> 12;
    }
    s.fA = 2048 + (heat >> 1) + (s.sub >> 2);
  }
  // the gas ring, a circle of the orbit's size in its plane, 0.06 of that thick. Where you look across the ring's
  // plane you cross it in a band; the band is narrow and bright at the two ends, where you look along it
  {
    const a = o[6];
    const Nx = (U[1] * V[2] - U[2] * V[1]) >> 12;
    const Ny = (U[2] * V[0] - U[0] * V[2]) >> 12;
    const Nz = (U[0] * V[1] - U[1] * V[0]) >> 12; // minus the sine of the orbit's opening, never near 0
    const aNz = Nz < 0 ? -Nz : Nz;
    s.iNz = (16777216 / Nz) | 0;
    s.gU0 = U[0];
    s.gU1 = U[1];
    s.gV2 = V[2];
    s.ga2 = (a * a) >> 12;
    s.giha = (16777216 / (2 * a)) | 0;
    s.gia = (16777216 / a) | 0;
    s.gcot = ((V[2] * V[2]) / ((Nz * Nz) >> 12)) | 0;
    const sig = (a * 246) >> 12;
    s.gisig = (262144 / sig) | 0;
    // past four widths at the widest, nothing
    s.gcut = (((2 * a) >> 6) * ((sig * 4 * 3) >> 6)) >> 0;
    s.gAmp = ((((3300 * 1024) / aNz) | 0) * 8192 / a) | 0;
    for (let x = 0; x < W; x++) {
      s.NXG[x] = Nx * GXT[x];
      s.UXG[x] = U[0] * GXT[x];
      s.VXG[x] = V[0] * GXT[x];
    }
    s.gNy = Ny;
    s.gUy = U[1];
    s.gVy = V[1];
    // the rows it can reach
    const ext = (a * isqrt(U[1] * U[1] + V[1] * V[1])) >> 12;
    const pad = (sig * 6) >> 0;
    s.gy0 = CY - (((ext + pad) * RQ) >> 12) >> 4;
    s.gy1 = (CY + (((ext + pad) * RQ) >> 12) >> 4) + 1;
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

// the aurora's oval where the cosine from the field's pole is c, on the point n: green in the high 16 bits and red in
// the low, each out of 256 before slant; the rays run round the oval as the third and fifth harmonics of its longitude
function auroraAt(s, c, nx, ny, nz) {
  const ac = c < 0 ? -c : c;
  let dg = ac - s.cg;
  dg = dg < 0 ? -dg : dg;
  let dr = ac - s.cr;
  dr = dr < 0 ? -dr : dr;
  const ig = (dg * s.gk) >> 12;
  const ir = (dr * s.rk) >> 12;
  if (ig > 255 && ir > 255) return 0;
  let a = (nx * s.m1[0] + ny * s.m1[1] + nz * s.m1[2]) >> 12;
  let b = (nx * s.m2[0] + ny * s.m2[1] + nz * s.m2[2]) >> 12;
  a = (a * s.isn) >> 12;
  b = (b * s.isn) >> 12;
  a = a > 6144 ? 6144 : a < -6144 ? -6144 : a;
  b = b > 6144 ? 6144 : b < -6144 ? -6144 : b;
  const re2 = (a * a - b * b) >> 12;
  const im2 = (2 * a * b) >> 12;
  const re3 = (re2 * a - im2 * b) >> 12;
  const im3 = (re2 * b + im2 * a) >> 12;
  const re5 = (re3 * re2 - im3 * im2) >> 12;
  const im5 = (re3 * im2 + im3 * re2) >> 12;
  let c3 = (im3 * s.cs3 + re3 * s.sn3) >> 12;
  let c5 = (im5 * s.cs5 + re5 * s.sn5) >> 12;
  c3 = c3 > 4096 ? 4096 : c3 < -4096 ? -4096 : c3;
  c5 = c5 > 4096 ? 4096 : c5 < -4096 ? -4096 : c5;
  let cur = 4096 + ((c3 * 1843 + c5 * 1229) >> 12); // 0.25 to 1.75
  const g = ig > 255 ? 0 : (((GAU[ig] * s.aG) >> 12) * cur) >> 12;
  const rr = ir > 255 ? 0 : (((GAU[ir] * s.aR) >> 12) * (4096 + (cur >> 1))) >> 13;
  return ((g > 4095 ? 4095 : g) << 16) | (rr > 4095 ? 4095 : rr);
}

// the gas ring's glow on column x of a row, out of 256 and more, as if the globe were not there
function ringAt(s, x, rowN, rowU, rowV, iNz, gV2, ga2, gcut) {
  // where the line of sight crosses the ring's plane, and that point in the plane's own axes
  const z0 = ((-((s.NXG[x] + rowN) >> 12)) * iNz) >> 12;
  const cu = (s.UXG[x] + rowU) >> 12;
  if (cu > 16384 || cu < -16384) return 0;
  const cv = (s.VXG[x] + rowV + gV2 * z0) >> 12;
  if (cv > 16384 || cv < -16384) return 0;
  const dq = ((cu * cu + cv * cv) >> 12) - ga2;
  if (dq >= gcut || dq <= -gcut) return 0;
  // how far off the ring, and how wide the band is there: as wide as the ring is thick where you look along it,
  // wider and fainter where you look across it
  const d = (dq * s.giha) >> 12;
  const u = (cv * s.gia) >> 12;
  const w = 4096 + ((((u * u) >> 12) * s.gcot) >> 12);
  let wi = w >> 7;
  wi = wi > 256 ? 256 : wi;
  const ad = d < 0 ? -d : d;
  const idx = (((ad * s.gisig) >> 12) * WI[wi]) >> 12;
  if (idx > 255) return 0;
  // where round the ring: its clouds turning with the planet, and brighter beside the moon
  const ua = (cu * s.gia) >> 12;
  const au = ua < 0 ? -ua : ua;
  const av = u < 0 ? -u : u;
  let an = RANG[(au > 8191 ? 63 : au >> 7) * 64 + (av > 8191 ? 63 : av >> 7)];
  if (ua < 0) an = 128 - an;
  if (u < 0) an = 256 - an;
  const v = (((((GAU[idx] * WI[wi]) >> 12) * s.gAmp) >> 12) * s.RAT[an & 255]) >> 12;
  return v > 32767 ? 32767 : v;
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
  // the aurora
  const mp0 = s.mp[0];
  const mp1 = s.mp[1];
  const mp2 = s.mp[2];
  const cg = s.cg;
  const cr = s.cr;
  const gk = s.gk;
  const rk = s.rk;
  const aG = s.aG;
  const aR = s.aR;
  const fN = s.fN;
  const fS = s.fS;
  const fA = s.fA;
  const showN = fN[2] > -400;
  const showS = fS[2] > -400;
  // the gas ring
  const ry0 = s.gy0 < 0 ? 0 : s.gy0;
  const ry1 = s.gy1 > H - 1 ? H - 1 : s.gy1;
  const iNz = s.iNz;
  const gV2 = s.gV2;
  const ga2 = s.ga2;
  const gcut = s.gcut;
  // the ring is soft, so every other row and column is enough: the even rows here, the odd ones take the mean of
  // the two beside them as they are drawn, and the odd columns the mean of theirs
  if (ry0 <= ry1) {
    const g1 = (ry1 + 1) >> 1 > (H >> 1) - 1 ? (H >> 1) - 1 : (ry1 + 1) >> 1;
    for (let gi = ry0 >> 1; gi <= g1; gi++) {
      const gyy = GYT[gi * 2];
      const rowN = s.gNy * gyy;
      const rowU = s.gUy * gyy;
      const rowV = s.gVy * gyy;
      const o = gi * W;
      for (let x = 0; x < W; x += 2) RG[o + x] = ringAt(s, x, rowN, rowU, rowV, iNz, gV2, ga2, gcut);
      RG[o + W - 1] = ringAt(s, W - 1, rowN, rowU, rowV, iNz, gV2, ga2, gcut);
      for (let x = 1; x < W - 1; x += 2) RG[o + x] = (RG[o + x - 1] + RG[o + x + 1]) >> 1;
    }
  }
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
    const inR = y >= ry0 && y <= ry1;
    if (inR) {
      xa = 0;
      xb = W - 1;
    }
    const rowN = s.gNy * GYT[y];
    // the ring's rows in the grid: the row itself, or the two beside it
    const ra = (y >> 1) * W;
    const rb = (y & 1) && y < H - 1 ? ra + W : ra;
    for (let x = xa; x <= xb; x++) {
      if ((x < sx0 || x > sx1) && !(inG && x >= gx0 && x <= gx1)) {
        // off the globe and its haze and away from the moon: only the ring
        const gr = (RG[ra + x] + RG[rb + x]) >> 1;
        if (gr > 0) display.setPixel(x, y, gr > 255 ? 255 : gr, (gr * 40) >> 8 > 255 ? 255 : (gr * 40) >> 8, (gr * 56) >> 8 > 255 ? 255 : (gr * 56) >> 8);
        continue;
      }
      let vr = 0;
      let vg = 0;
      let vb = 0;
      let disc = false;
      let agl = 0;
      let zs = -99999; // the near surface's depth, on the globe
      let ag = 0; // the aurora's green, red and the footprint, out of 256
      let ar = 0;
      let af = 0;
      if (x >= sx0 && x <= sx1) {
        const k = s.BASE[y] + x - sx0;
        if (s.AG[k] > 0) agl = (s.AG[k] * s.PAT[s.AZ[k]]) >> 8;
        if (s.KIND[k] === 1) {
          disc = true;
          const nx = s.NX[k];
          const ny = s.NY[k];
          const nz = s.NZ[k];
          zs = nz;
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
              let gl = (((((tw * HGT[ci]) >> 8) * s.HZV[s.SL[k]]) >> 8) * ((il2 * hzAmt) >> 12)) >> 12; // Q8
              gl = gl > 65535 ? 65535 : gl;
              vr += (gl * (hr >> 4)) >> 4;
              vg += (gl * (hg >> 4)) >> 4;
              vb += (gl * (hb >> 4)) >> 4;
            }
          }
          // the aurora on the disc, brighter toward the limb where you look along its curtains
          const c = (nx * mp0 + ny * mp1 + nz * mp2) >> 12;
          const w = auroraAt(s, c, nx, ny, nz);
          if (w > 0) {
            let sl = s.SL[k];
            sl = sl > 32 ? 32 : sl;
            ag = ((w >> 16) * sl) >> 3;
            ar = (((w & 65535) * sl) >> 3);
          }
          if (showN) {
            const dx = nx - fN[0];
            const dy = ny - fN[1];
            const dz = nz - fN[2];
            const e2 = (dx * dx + dy * dy + dz * dz) >> 10;
            if (e2 < 512) af += SPT[e2];
          }
          if (showS) {
            const dx = nx - fS[0];
            const dy = ny - fS[1];
            const dz = nz - fS[2];
            const e2 = (dx * dx + dy * dy + dz * dz) >> 10;
            if (e2 < 512) af += SPT[e2];
          }
          if (af > 0) af = (af * fA) >> 12;
        } else {
          // the aurora standing above the limb
          const ux = s.NX[k];
          const uy = s.NY[k];
          const hi = s.SL[k];
          if (AUR[hi] > 0) {
            const c = (ux * mp0 + uy * mp1) >> 12;
            const w = auroraAt(s, c, ux, uy, 0);
            if (w > 0) {
              ag = ((w >> 16) * AUG[hi]) >> 6;
              ar = ((w & 65535) * AUR[hi]) >> 6;
            }
          }
        }
        if (s.KIND[k] === 2 && hzAmt > 0) {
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
            let gl = (((((tw * HGT[ci]) >> 8) * dens) >> 8) * ((il2 * hzAmt) >> 12)) >> 12;
            gl = gl > 65535 ? 65535 : gl;
            vr = (gl * (hr >> 4)) >> 4;
            vg = (gl * (hg >> 4)) >> 4;
            vb = (gl * (hb >> 4)) >> 4;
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
      if (ag > 0 || ar > 0 || af > 0) {
        // the same oxygen lit by the moon's plasma: green low down, red higher, the footprint near white
        r += ((ag * 50) >> 8) + ar + ((af * 190) >> 8);
        g += ag + ((ar * 40) >> 8) + af;
        b += ((ag * 110) >> 8) + ((ar * 60) >> 8) + ((af * 220) >> 8);
      }
      if (inR) {
        let gr = (RG[ra + x] + RG[rb + x]) >> 1;
        if (gr > 0 && disc) {
          // hidden where the globe stands in front of it
          const z0 = ((-((s.NXG[x] + rowN) >> 12)) * iNz) >> 12;
          if (z0 < zs) gr = 0;
        }
        if (gr > 0) {
          // oxygen's red line, from the gas the moon has lost
          r += gr;
          g += (gr * 40) >> 8;
          b += (gr * 56) >> 8;
        }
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
